import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "dart/.next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // The iOS app has its own toolchain (Expo).
    "mobile/**",
    // The live rooms worker has its own toolchain (Wrangler).
    "infra/**",
  ]),
]);

export default eslintConfig;
