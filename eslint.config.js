import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import prettier from "eslint-config-prettier";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

/** Tailwind classes tied to the left or right side, with any variant: "md:hover:-ml-2". */
const PHYSICAL_CLASS =
  /(^|[\s:!])-?((scroll-)?[mp][lr]-|(left|right)-(\d|\[|\(|auto|full|px)|(text|float|clear)-(left|right)\b|border-[lr]\b|rounded-([lr]|[tb][lr])\b)/;

/**
 * Rejects a pattern in plain strings and template strings, which is where class names live.
 *
 * @param {RegExp} pattern
 * @param {string} message
 */
const forbidInStrings = (pattern, message) =>
  ["Literal[value=", "TemplateElement[value.raw="].map((node) => ({
    selector: `${node}${pattern}]`,
    message,
  }));

export default defineConfig(
  globalIgnores([
    ".next",
    "generated",
    "coverage",
    "playwright-report",
    "test-results",
    "next-env.d.ts",
  ]),
  ...nextCoreWebVitals,
  {
    files: ["**/*.ts", "**/*.tsx"],
    extends: [
      ...tseslint.configs.recommendedTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      "@typescript-eslint/array-type": "off",
      "@typescript-eslint/consistent-type-definitions": "off",
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "separate-type-imports" },
      ],
      // `import { type X }` still loads the module at runtime, which can pull server code into the client.
      "@typescript-eslint/no-import-type-side-effects": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", ignoreRestSiblings: true },
      ],
      "@typescript-eslint/require-await": "off",
      "@typescript-eslint/no-misused-promises": [
        "error",
        { checksVoidReturn: { attributes: false } },
      ],
    },
  },
  {
    files: ["src/**/*.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...forbidInStrings(
          /#([0-9a-f]{6}|[0-9a-f]{3})\b/i,
          "Use a color token from globals.css, not a hex color (UI-01).",
        ),
        ...forbidInStrings(
          PHYSICAL_CLASS,
          "This class does not flip in Arabic. Use ms/me, ps/pe, start/end, text-start/end, border-s/e or rounded-s/e (UI-08).",
        ),
      ],
    },
  },
  {
    linterOptions: { reportUnusedDisableDirectives: true },
    rules: {
      "import/no-anonymous-default-export": "off",
      // CODE-08: use the logger in src/server/lib/logger.ts.
      "no-console": "error",
    },
  },
  {
    // The one place that touches the console, to keep private data out of it.
    files: ["src/server/lib/console-guard*.ts"],
    rules: { "no-console": "off" },
  },
  prettier,
);
