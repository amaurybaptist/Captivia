import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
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
  ]),
]);

export default eslintConfig;
