#!/usr/bin/env node
/**
 * Free the Tauri development port when it is held by an older Vite process
 * from this same checkout. Never terminate an unrelated application.
 */
import { spawnSync } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.TAURI_DEV_PORT || 1420);

function run(command, args) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.error) throw result.error;
  return { status: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function checkPort() {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", (error) => resolve(error.code === "EADDRINUSE"));
    server.once("listening", () => server.close(() => resolve(false)));
    server.listen(port, "127.0.0.1");
  });
}

async function main() {
  if (!(await checkPort())) {
    console.log(`Development port ${port} is available.`);
    return;
  }

  console.log(`Port ${port} is occupied. Checking whether it belongs to this project's Vite server...`);

  if (process.platform === "win32") {
    const escapedRoot = root.replace(/'/g, "''");
    const ps = [
      `$root = '${escapedRoot}'`,
      `$owners = @(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique)`,
      "if ($owners.Count -eq 0) { exit 0 }",
      "foreach ($ownerId in $owners) {",
      "  $proc = Get-CimInstance Win32_Process -Filter \"ProcessId = $ownerId\"",
      "  if ($null -eq $proc -or $proc.CommandLine -notmatch 'vite' -or $proc.CommandLine.IndexOf($root, [StringComparison]::OrdinalIgnoreCase) -lt 0) {",
      "    Write-Error \"Port is occupied by a process that is not this checkout's Vite server (PID $ownerId). It was not stopped.\"",
      "    exit 2",
      "  }",
      "  Stop-Process -Id $ownerId -Force -ErrorAction Stop",
      "  Write-Output \"Stopped old Vite process PID $ownerId\"",
      "}",
    ].join("; ");
    const result = run("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps]);
    if (result.status !== 0) {
      throw new Error(result.stderr.trim() || `PowerShell exited with code ${result.status}`);
    }
    if (result.stdout.trim()) console.log(result.stdout.trim());
  } else {
    const owners = run("lsof", ["-ti", `tcp:${port}`, "-sTCP:LISTEN"]);
    const pids = owners.stdout.split(/\s+/).filter(Boolean);
    for (const pid of pids) {
      const cmd = run("ps", ["-p", pid, "-o", "command="]).stdout.trim();
      if (!cmd.includes("vite") || !cmd.includes(root)) {
        throw new Error(`Port ${port} is held by a process that is not this checkout's Vite server (PID ${pid}). It was not stopped.`);
      }
      run("kill", ["-TERM", pid]);
      console.log(`Stopped old Vite process PID ${pid}`);
    }
  }

  // Give the OS time to release the listening socket before Vite binds it.
  for (let attempt = 0; attempt < 30; attempt++) {
    if (!(await checkPort())) {
      console.log(`Development port ${port} is ready.`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Port ${port} is still occupied. Close the process using it and run pnpm tauri dev again.`);
}

main().catch((error) => {
  console.error(`Could not prepare the Tauri development port: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
