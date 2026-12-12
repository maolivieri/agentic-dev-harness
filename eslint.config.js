import js from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "data/**",
      "app/data/**",
      "coverage/**",
      "app/.next/**",
      "app/next-env.d.ts",
      "app/test-results/**",
      "app/playwright-report/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { globals: globals.node } },
);
