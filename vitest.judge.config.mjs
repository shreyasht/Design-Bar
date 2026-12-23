// For `npm run judge:check` only: the sample interviews against your real AI tool.
import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config.mjs";

export default mergeConfig(
  { ...base, test: { ...base.test, include: undefined } },
  defineConfig({ test: { include: ["test/judge/*.check.ts"], testTimeout: 40 * 60_000, disableConsoleIntercept: true } }),
);
