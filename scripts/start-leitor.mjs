#!/usr/bin/env node
/**
 * One-click Windows launcher for the Leitor desktop development build.
 *
 * Safe behavior:
 * - Only updates the local main branch by fast-forward.
 * - Refuses to pull over tracked local modifications.
 * - Installs JS dependencies only when package.json/pnpm-lock.yaml changed.
 * - Starts the real Tauri desktop app (not a browser-only preview).
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const markerDir = path.join(root, "node_modules");
const markerFile = path.join(markerDir, ".leitor-deps-hash");

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    stdio: options.stdio ?? "pipe",
    windowsHide: true,
    shell: process.platform === "win32",
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const details = [result.stdout, result.stderr].filter(Boolean).join("\n").trim();
    throw new Error(details || `${command} ${args.join(" ")} terminou com código ${result.status ?? "desconhecido"}.`);
  }
  return result;
}

function git(args, options = {}) {
  return run("git", args, options);
}

function printStep(message) {
  console.log("\n" + "=".repeat(66));
  console.log(message);
  console.log("=".repeat(66));
}

async function dependencyHash() {
  const packageJson = await readFile(path.join(root, "package.json"));
  const lockfile = await readFile(path.join(root, "pnpm-lock.yaml"));
  return createHash("sha256").update(packageJson).update(lockfile).digest("hex");
}

async function main() {
  console.log("LEITOR — ATUALIZAR E ABRIR");
  console.log("Pasta: " + root);

  if (process.platform !== "win32") {
    throw new Error("Este inicializador .bat foi preparado para Windows.");
  }
  if (Number(process.versions.node.split(".")[0]) < 20) {
    throw new Error("O Leitor requer Node.js 20 ou superior. Instale a versão LTS atual em https://nodejs.org/.");
  }

  printStep("1/4 — Verificando o repositório e buscando atualizações do GitHub");
  const branch = git(["branch", "--show-current"]).stdout.trim();
  if (branch !== "main") {
    throw new Error(`A pasta local está na branch "${branch || "(sem branch)"}". Abra a branch main no GitHub Desktop ou execute git switch main uma única vez.`);
  }

  const dirty = git(["status", "--porcelain", "--untracked-files=no"]).stdout.trim();
  if (dirty) {
    throw new Error("Existem alterações locais ainda não salvas em commit. Para não sobrescrevê-las, o Leitor não foi atualizado. Faça commit/stash ou descarte essas alterações e tente novamente.");
  }

  git(["fetch", "origin", "main"], { stdio: "inherit" });
  const merge = git(["merge", "--ff-only", "origin/main"], { stdio: "inherit" });
  console.log(merge.stdout?.trim() || "Código local sincronizado com origin/main.");

  printStep("2/4 — Conferindo dependências");
  if (!existsSync(path.join(root, "pnpm-lock.yaml"))) {
    throw new Error("pnpm-lock.yaml não foi encontrado. Verifique se esta é a pasta raiz do projeto Leitor.");
  }
  const hash = await dependencyHash();
  let previousHash = "";
  try { previousHash = (await readFile(markerFile, "utf8")).trim(); } catch {}

  if (!existsSync(markerDir) || previousHash !== hash) {
    console.log("Instalando/atualizando dependências JavaScript (isso só acontece quando necessário)...");
    run("pnpm", ["install", "--frozen-lockfile"], { stdio: "inherit" });
    await mkdir(markerDir, { recursive: true });
    await writeFile(markerFile, hash + "\n", "utf8");
  } else {
    console.log("Dependências já estão atualizadas.");
  }

  printStep("3/4 — Verificando ferramentas nativas");
  console.log("Node.js: " + process.version);
  console.log("pnpm: " + run("pnpm", ["--version"]).stdout.trim());
  console.log("Rust: " + run("rustc", ["--version"]).stdout.trim());
  console.log("Cargo: " + run("cargo", ["--version"]).stdout.trim());

  printStep("4/4 — Abrindo o Leitor desktop");
  console.log("A primeira compilação após mudanças em Rust pode demorar.");
  console.log("Feche esta janela para encerrar o ambiente de desenvolvimento.");
  const result = run("pnpm", ["tauri", "dev"], { stdio: "inherit" });
  if (result.status !== 0) {
    throw new Error(`O Tauri encerrou com código ${result.status}.`);
  }
}

main().catch((error) => {
  console.error("\nFALHA AO ABRIR O LEITOR");
  console.error(error instanceof Error ? error.message : String(error));
  console.error("\nNenhum arquivo de banco de dados ou livro foi apagado por este inicializador.");
  process.exitCode = 1;
});
