/**
 * Liste pour le frigo : une page A4, en noir sur blanc. Injectée par la page (web) ou par le fichier
 * partagé (app mobile, où `window.print()` est sans effet) : aucune dépendance aux jetons de l'app.
 */
export const FRIDGE_CSS = `
.fridge{color:#1D2B24;font-family:var(--font-plex-sans,system-ui,-apple-system,'Segoe UI',sans-serif);font-size:9.5pt;line-height:1.35}
.fridge h1{margin:0;font-family:var(--font-fraunces,'Iowan Old Style',Georgia,serif);font-size:20pt;font-weight:600;line-height:1.15}
.fridge-call{display:flex;flex-wrap:wrap;gap:0 10pt;align-items:baseline;margin:6pt 0 8pt;padding:6pt 0;border-top:2pt solid #1D2B24;border-bottom:.75pt solid #1D2B24}
.fridge-call strong{font-size:15pt}
.fridge-list{columns:3;column-gap:16pt}
.fridge h2{margin:8pt 0 2pt;padding-bottom:2pt;border-bottom:.75pt solid #1D2B24;font-family:inherit;font-size:10.5pt;font-weight:600;break-after:avoid}
.fridge-list section:first-child h2{margin-top:0}
.fridge ul{margin:0;padding:0;list-style:none}
.fridge li{padding:1.4pt 0;break-inside:avoid;border-bottom:.5pt dotted #8C8576}
.fridge i{color:#444;font-size:8pt}
.fridge-note{margin:8pt 0 0;font-size:8pt}
@media screen and (max-width:640px){.fridge{padding:16px}.fridge-list{columns:1}}
`;
export const FRIDGE_PAGE_CSS = '@page{size:A4;margin:12mm}html,body{background:none}';
