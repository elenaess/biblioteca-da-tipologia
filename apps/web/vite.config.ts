import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
export default defineConfig({
  plugins: [react()],
  base: "./",
  build: {
    outDir: "../../dist", emptyOutDir: true,
    rollupOptions: { input: {
      app: fileURLToPath(new URL("./app.html", import.meta.url)),
      main: fileURLToPath(new URL("./index.html", import.meta.url)),
      privacidade: fileURLToPath(new URL("./privacidade.html", import.meta.url)),
      termos: fileURLToPath(new URL("./termos.html", import.meta.url)),
    } },
  },
  server: { host: "0.0.0.0", port: 4173, allowedHosts: true },
});
