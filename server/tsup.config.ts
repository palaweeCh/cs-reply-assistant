import { cp } from "node:fs/promises";
import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    main: "src/main.ts",
    migrate: "src/scripts/migrate.ts",
    seed: "src/scripts/seed.ts",
    eval: "src/scripts/eval.ts",
    "warm-cache": "src/scripts/warm-cache.ts",
  },
  format: ["esm"],
  platform: "node",
  target: "node22",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  splitting: true,
  // Bundle the shared contract (path alias) but keep npm packages external.
  noExternal: ["@cs/shared"],
  async onSuccess() {
    // Migrations are read from disk at runtime, next to the bundled chunks.
    await cp("src/db/migrations", "dist/migrations", { recursive: true });
  },
});
