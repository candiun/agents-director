import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  root: "ui",
  plugins: [react(), tailwindcss()],
  resolve: { alias: [{ find: /^decode-named-character-reference$/, replacement: fileURLToPath(new URL("./node_modules/decode-named-character-reference/index.js", import.meta.url)) }] },
  server: { host: "127.0.0.1", port: 1420, strictPort: true },
  build: { outDir: "../dist", emptyOutDir: true },
});
