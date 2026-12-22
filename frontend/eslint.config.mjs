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
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Sauvegarde temporaire de scripts/build-mobile.mjs (fichiers web écartés le temps du build).
    "mobile/.build-stash/**",
    // Sorties de Gradle et copies de l'export par Capacitor (ignorées par git).
    "mobile/android/app/src/main/assets/**",
    "mobile/android/**/build/**",
    "mobile/ios/**",
  ]),
]);

export default eslintConfig;
