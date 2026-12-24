import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import releaseNotesPlugin from "./vite-plugin-release-notes";

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(async () => ({
  plugins: [react(), tailwindcss(), releaseNotesPlugin()],

  test: {
    setupFiles: ["./src/test-setup.ts"],
    exclude: ["e2e/**", "tests/e2e/**", "node_modules/**"],
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // Ignore native Rust/Tauri build output as well as the Tauri source tree.
      // Cargo writes and replaces DLLs under the root `target/` directory
      // while `tauri dev` is compiling. Watching those files makes Vite's
      // recursive watcher race with the linker on Windows (EBUSY on carrel_lib.dll).
      ignored: ["**/src-tauri/**", "**/target/**"],
    },
  },
}));
