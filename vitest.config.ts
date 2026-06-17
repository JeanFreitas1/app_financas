import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["./test/global-setup.ts"],
    setupFiles: ["./test/setup.ts"],
    hookTimeout: 120_000,   // startup do container no Windows
    fileParallelism: false, // 1 DB compartilhado -> sem corrida de TRUNCATE
  },
});
