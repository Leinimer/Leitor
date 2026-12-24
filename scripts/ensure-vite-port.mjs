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
  if (process.platform === "win32") {
    // A TCP probe bound only to 127.0.0.1 can miss a listener bound to
    // localhost/IPv6. Ask Windows for every listener on this port first.
    const escapedRoot = root.replace(/'/g, "''");
    const ps = [
      `$root = '${escapedRoot}'`,
      `$owners = @(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique)`,
      "foreach ($ownerId in $owners) {",
      "  if ($ownerId -eq 0) { continue }",
      "  $proc = Get-CimInstance Win32_Process -Filter \"ProcessId = $ownerId\"",
      "  $commandLine = if ($null -eq $proc) { '' } else { [string]$proc.CommandLine }",
      "  $isThisVite = ($commandLine -match 'vite') -and ($commandLine.IndexOf($root, [StringComparison]::OrdinalIgnoreCase) -ge 0)",
      "  if (-not $isThisVite) {",
      "    Write-Error \"Port ${port} is occupied by another process (PID $ownerId). It was not stopped. Close that app or choose another port.\"",
      "    exit 2",
      "  }",
      "  Stop-Process -Id $ownerId -Force -ErrorAction Stop",
      "  Write-Output \"Stopped stale Leitor Vite process PID $ownerId\"",
      "}",
    ].join("; ");
    const result = run("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps]);
    if (result.status !== 0) {
      throw new Error(result.stderr.trim() || `PowerShell exited with code ${result.status}`);
    }
    if (result.stdout.trim()) console.log(result.stdout.trim());
  } else if (await checkPort()) {
    const owners = run("lsof", ["-ti", `tcp:${port}`, "-sTCP:LISTEN"]);
    const pids = owners.stdout.split(/\\s+/).filter(Boolean);
    for (const pid of pids) {
      const cmd = run("ps", ["-p", pid, "-o", "command="]).stdout.trim();
      if (!cmd.includes("vite") || !cmd.includes(root)) {
        throw new Error(`Port ${port} is held by a process that is not this checkout's Vite server (PID ${pid}). It was not stopped.`);
      }
      run("kill", ["-TERM", pid]);
      console.log(`Stopped old Vite process PID ${pid}`);
    }
  }

  // Confirm the port is free after removing a stale project-owned Vite listener.
  for (let attempt = 0; attempt < 40; attempt++) {
    if (!(await checkPort())) {
      console.log(`Development port ${port} is available.`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Port ${port} is still occupied. Close the process using it and run ABRIR-LEITOR.bat again.`);
}
main().catch((error) => {
  console.error(`Could not prepare the Tauri development port: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
