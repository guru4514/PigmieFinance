import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  envDir: false,
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    pool: "threads",
    maxWorkers: 1,
    include: ["src/**/*.test.{ts,tsx}"],
    clearMocks: true,
  },
});
