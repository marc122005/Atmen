import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import prettier from "eslint-config-prettier";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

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
        { argsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/require-await": "off",
      "@typescript-eslint/no-misused-promises": [
        "error",
        { checksVoidReturn: { attributes: false } },
      ],
    },
  },
  {
    // UI-01: colors come from the tokens in globals.css only.
    files: ["src/**/*.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...["Literal[value=", "TemplateElement[value.raw="].map((node) => ({
          selector: `${node}/#([0-9a-f]{6}|[0-9a-f]{3})\\b/i]`,
          message:
            "Use a color token from globals.css, not a hex color (UI-01).",
        })),
      ],
    },
  },
  {
    linterOptions: { reportUnusedDisableDirectives: true },
    rules: {
      "import/no-anonymous-default-export": "off",
      // CODE-08: no console.log. Tighten to a full ban once the pino logger lands (task 0.6).
      "no-console": ["error", { allow: ["warn", "error"] }],
    },
  },
  prettier,
);
