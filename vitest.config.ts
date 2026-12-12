import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

const fromRoot = (path: string) =>
  fileURLToPath(new URL(path, import.meta.url));

const INTEGRATION_TESTS = "src/**/*.integration.test.ts";

export default defineConfig({
  resolve: {
    alias: {
      "~": fromRoot("./src"),
      // Vitest is not a React Server environment, so the guard would always throw here.
      "server-only": fromRoot("./node_modules/server-only/empty.js"),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["{src,prisma}/**/*.test.ts"],
          exclude: [INTEGRATION_TESTS],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: [INTEGRATION_TESTS],
          setupFiles: ["src/server/test/setup.ts"],
          // All files share one database, so they run one after another.
          fileParallelism: false,
        },
      },
    ],
  },
});
