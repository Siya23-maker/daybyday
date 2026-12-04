import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// `npm run build`            → normal app for your own server (dist/)
// `npm run build:artifact`   → one self-contained HTML file for a claude.ai link (dist-artifact/)
export default defineConfig(({ mode }) => ({
  plugins: mode === "artifact" ? [react(), viteSingleFile()] : [react()],
  server: {
    host: true,
    port: 5173,
    proxy: { "/api": "http://localhost:8787" },
  },
  base: "./",
  build: mode === "artifact" ? { outDir: "dist-artifact", copyPublicDir: false } : { outDir: "dist", sourcemap: false },
}));
