import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { searchForWorkspaceRoot } from "vite";
import { defineConfig } from "vitest/config";

const apiProxy = { "/api": "http://localhost:4000" };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@cs/shared": fileURLToPath(new URL("../shared/src/index.ts", import.meta.url)),
    },
  },
  build: {
    // The mock build's lazily loaded mockApi chunk carries a copy of the shop data in data/ (~0.9 MB,
    // ~120 kB gzipped). The real build keeps the default limit.
    chunkSizeWarningLimit: process.env.VITE_API_MOCK === "1" ? 1000 : 500,
  },
  server: {
    port: 5173,
    proxy: apiProxy,
    // The mock's tests read data/ (what the mock mirrors) as raw text, which Vite only serves from allowed dirs.
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), "../data"] },
  },
  preview: { port: 4173, proxy: apiProxy },
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    css: false,
  },
});
