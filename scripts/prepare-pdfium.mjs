#!/usr/bin/env node
/**
 * Ensure the native PDFium runtime is present before Tauri starts or bundles.
 *
 * The binary is intentionally not committed to git (see .gitignore). We pin
 * the same upstream build used by CI/release.yml so local Windows builds do
 * not silently ship without PDF support.
 */
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, copyFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PDFIUM_VERSION = "7763";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const resourcesDir = path.join(root, "src-tauri", "resources");

const targets = {
  win32: { archive: "pdfium-win-x64.tgz", member: path.join("bin", "pdfium.dll"), output: "pdfium.dll", magic: [0x4d, 0x5a] },
  darwin: { archive: "pdfium-mac-univ.tgz", member: path.join("lib", "libpdfium.dylib"), output: "libpdfium.dylib", magic: null },
  linux: { archive: "pdfium-linux-x64.tgz", member: path.join("lib", "libpdfium.so"), output: "libpdfium.so", magic: [0x7f, 0x45, 0x4c, 0x46] },
};

const target = targets[process.platform];
if (!target) {
  console.error(`PDFium automatic setup does not support platform "${process.platform}".`);
  process.exit(1);
}
if (process.platform === "win32" && process.arch !== "x64") {
  console.error(`PDFium Windows binary is x64, but this Node process is ${process.arch}.`);
  process.exit(1);
}
if (process.platform === "linux" && process.arch !== "x64") {
  console.error(`PDFium Linux binary is x64, but this Node process is ${process.arch}.`);
  process.exit(1);
}

const destination = path.join(resourcesDir, target.output);
const force = process.env.FORCE_DOWNLOAD_PDFIUM === "1";

async function isUsable(file) {
  try {
    const info = await stat(file);
    if (!info.isFile() || info.size < 1_000_000) return false;
    if (target.magic) {
      const bytes = await readFile(file);
      return target.magic.every((value, index) => bytes[index] === value);
    }
    return true;
  } catch {
    return false;
  }
}

await mkdir(resourcesDir, { recursive: true });
if (!force && await isUsable(destination)) {
  console.log(`PDFium is ready: ${destination}`);
  process.exit(0);
}

const tag = encodeURIComponent(`chromium/${PDFIUM_VERSION}`);
const url = `https://github.com/bblanchon/pdfium-binaries/releases/download/${tag}/${target.archive}`;
const tempDir = await mkdtemp(path.join(os.tmpdir(), "leitor-pdfium-"));
const archivePath = path.join(tempDir, target.archive);

try {
  console.log(`Downloading PDFium ${PDFIUM_VERSION} for ${process.platform}-${process.arch}...`);
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok) {
    throw new Error(`Download failed: HTTP ${response.status} from ${url}`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 1_000_000) {
    throw new Error(`Downloaded PDFium archive is unexpectedly small (${bytes.length} bytes).`);
  }
  const { writeFile } = await import("node:fs/promises");
  await writeFile(archivePath, bytes);

  const extractedDir = path.join(tempDir, "extracted");
  await mkdir(extractedDir, { recursive: true });
  const extraction = spawnSync("tar", ["-xzf", archivePath, "-C", extractedDir], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (extraction.error || extraction.status !== 0) {
    throw new Error(`Could not extract PDFium archive with tar: ${extraction.error?.message ?? extraction.stderr ?? extraction.status}`);
  }

  const extractedFile = path.join(extractedDir, target.member);
  if (!await isUsable(extractedFile)) {
    throw new Error(`The archive did not contain a valid ${target.member} binary.`);
  }
  await copyFile(extractedFile, destination);
  console.log(`PDFium installed: ${destination}`);
} catch (error) {
  console.error("PDFium setup failed. PDF import and reading will remain unavailable until the native library is installed.");
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
