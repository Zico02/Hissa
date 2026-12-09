import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  // Each DB test file boots its own in-memory Postgres (~1 GB of address space): run them one at a time.
  test: { fileParallelism: false, environment: "node", testTimeout: 60000, hookTimeout: 60000, env: { HISSA_DB: "memory" } },
});
