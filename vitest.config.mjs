import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.{mjs,ts}"],
    environment: "node",
    testTimeout: 20_000,
    hookTimeout: 30_000,
    // The server test changes process.env and listens on a port; keep files apart.
    pool: "forks",
    coverage: {
      provider: "v8",
      include: [
        "server/**/*.mjs",
        "src/shared/lib/storage/**/*.ts",
        "src/shared/lib/ai/**/*.ts",
        "src/features/judge/**/*.ts",
        "src/features/questions/model/**/*.ts",
        "src/entities/**/*.ts",
      ],
      exclude: ["**/*.d.ts", "**/index.ts", "**/model/types.ts"],
      reporter: ["text-summary", "text", "json-summary", "html"],
      reportsDirectory: "coverage",
    },
  },
});
