import { defineConfig } from "vitest/config";

export default defineConfig({
  envDir: false,
  resolve: { tsconfigPaths: true },
  test: { include: ["tests/**/*.test.{ts,tsx}"] },
});
