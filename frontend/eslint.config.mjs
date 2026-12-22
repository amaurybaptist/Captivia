import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Un lien ou une redirection sans langue boucle avec le proxy et ne mène nulle part dans l'app.
    files: ["src/app/[[]locale[]]/**", "src/components/**"],
    ignores: ["**/__tests__/**", "src/components/native/NativeBridge.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "next/link", message: "Utilisez Link de @/i18n/navigation." },
            {
              name: "next/navigation",
              importNames: ["useRouter", "usePathname", "redirect", "permanentRedirect"],
              message: "Utilisez @/i18n/navigation.",
            },
          ],
        },
      ],
    },
  },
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
