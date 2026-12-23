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
  {
    // Un `fetch` direct vers l'API ne renouvelle pas la session : au bout de 30 minutes, l'écran
    // disait « session expirée » ou « réservé à Premium » à une personne connectée. Le client commun
    // (`request` / `authFetch`, src/lib/api.ts) renouvelle le jeton, applique le délai et rejoue.
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      "src/lib/api.ts",
      "src/lib/session.ts",
      "src/contexts/AuthContext.tsx",
      // Rendu côté serveur, sans session.
      "src/app/*/*/species/*/layout.tsx",
      "src/app/sitemap.ts",
      "src/**/__tests__/**",
    ],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.name='fetch'] Property[key.name='Authorization']",
          message: "Appel authentifié : utilisez `request` ou `authFetch` (src/lib/api.ts), qui renouvellent la session.",
        },
        {
          selector: "CallExpression[callee.name='fetch'] TemplateLiteral > Identifier[name='API_URL']",
          message: "Appel à l'API : utilisez `request` ou `authFetch` (src/lib/api.ts).",
        },
        {
          selector: "CallExpression[callee.name='fetch'] TemplateLiteral > CallExpression[callee.name=/ApiBase$|^apiBase$/]",
          message: "Appel à l'API : utilisez `request` ou `authFetch` (src/lib/api.ts).",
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
