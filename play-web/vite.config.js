import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Static build: everything (JS, CSS, fonts) is bundled into dist/; no CDN at runtime.
export default defineConfig({
  plugins: [react()],
  base: "/",
  build: { outDir: "dist", sourcemap: false, chunkSizeWarningLimit: 1300 },
  // Local dev only: proxy /status/* to a mock (see scripts/mock-status.mjs).
  server: { proxy: { "/status": "http://127.0.0.1:8099" } },
  preview: { proxy: { "/status": "http://127.0.0.1:8099" } },
});
