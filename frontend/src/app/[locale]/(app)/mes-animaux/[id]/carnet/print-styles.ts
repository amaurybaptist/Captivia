/**
 * Feuille de style du carnet imprimable. Injectée par la page (balise <style>) : elle disparaît
 * avec la page, donc `@page` et le masquage de la coquille de l'app ne touchent aucune autre route.
 *
 * La même feuille accompagne le fichier HTML autonome partagé depuis l'app mobile : la planche
 * ne dépend donc d'aucun jeton de l'app. Ses couleurs reprennent la palette « papier / encre »
 * (DESIGN.md § 3.1) en valeurs fixes ; les polices de l'app sont utilisées si elles sont chargées,
 * sinon leurs équivalents système. La feuille reste claire en mode sombre : c'est un document.
 */
export const CARNET_CSS = `
.carnet-page{max-width:calc(210mm + 3rem);margin:0 auto;padding-top:1.5rem;padding-bottom:3rem}
.carnet-sheet{--c-paper:#FFFDF8;--c-ink:#1D2B24;--c-ink-2:#5B655E;--c-line:#E2DCCF;--c-line-strong:#CDC5B4;--c-accent:#2F5D46;--c-warn:#8A5A00;
  --c-serif:var(--font-fraunces,'Iowan Old Style','Palatino Linotype',Georgia,serif);
  --c-sans:var(--font-plex-sans,system-ui,-apple-system,'Segoe UI',sans-serif);
  --c-mono:var(--font-plex-sans,ui-sans-serif,system-ui,sans-serif);
  background:var(--c-paper);color:var(--c-ink);font-family:var(--c-sans);font-size:.9375rem;line-height:1.5;
  border:1px solid var(--c-line-strong);border-radius:10px;padding:1.25rem}
@media (min-width:640px){.carnet-sheet{padding:2.25rem 2.5rem}}
.carnet-sheet *{box-sizing:border-box}
.carnet-header{border-top:5px solid var(--c-accent);padding-top:1rem;display:grid;grid-template-columns:1fr auto;align-items:end;gap:.25rem 1rem;padding-bottom:.6rem}
.carnet-brand{margin:0;font-family:var(--c-serif);font-size:1rem;font-weight:600;color:var(--c-accent)}
.carnet-title{margin:0;font-family:var(--c-serif);font-size:1.9rem;font-weight:500;line-height:1.15;letter-spacing:-.01em}
.carnet-edited{margin:0;font-family:var(--c-mono);font-size:.75rem;color:var(--c-ink-2);text-align:right;font-variant-numeric:tabular-nums}
@media (max-width:479px){.carnet-header{grid-template-columns:1fr}.carnet-edited{text-align:left}}
.carnet-rule{height:5px;border-top:2px solid var(--c-ink);border-bottom:1px solid var(--c-ink);margin:0 0 1.25rem}
.carnet-subject{display:flex;align-items:center;gap:1rem;margin:1rem 0;padding:1rem;border:1px solid var(--c-line);border-radius:8px}
/* Fiches de vaccination structurées : lisibles sur écran et document A4. */
.carnet-vaccines{display:grid;gap:.8rem}
.carnet-vaccine{border:1px solid var(--c-line-strong);border-radius:8px;padding:.9rem;break-inside:avoid}
.carnet-vaccine-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:.35rem 1rem;border-bottom:1px solid var(--c-line);padding-bottom:.55rem;margin-bottom:.6rem}
.carnet-vaccine-head h3{margin:0;color:var(--c-accent);font-family:var(--c-serif);font-size:1.2rem}
.carnet-vaccine-status{font-size:.75rem;color:var(--c-ink-2);font-weight:600}
.carnet-vaccine-verified{color:var(--c-accent);border:1px solid var(--c-accent);padding:.15rem .4rem;border-radius:4px}
.carnet-vaccine-main{display:flex;flex-wrap:wrap;gap:.8rem;align-items:start}
.carnet-vaccine-facts{flex:1 1 17rem;display:grid;grid-template-columns:repeat(auto-fit,minmax(7.5rem,1fr));gap:.5rem 1rem;margin:0;min-width:0}
.carnet-vaccine-facts>div{min-width:0}
.carnet-vaccine-facts dt{color:var(--c-ink-2);font-size:.75rem}
.carnet-vaccine-facts dd{margin:0;font-weight:500;overflow-wrap:anywhere}
.carnet-vaccine-due dd{color:var(--c-accent);font-weight:700}
.carnet-vaccine-label{margin:0;max-width:100%;font-size:.75rem;color:var(--c-ink-2)}
.carnet-vaccine-label img{display:block;width:9rem;max-width:100%;max-height:6rem;object-fit:contain;border:1px solid var(--c-line);border-radius:4px}
.carnet-vaccine-facts .carnet-wide{grid-column:1/-1}
.carnet-label-photo { max-width: 100px; max-height: 65px; object-fit: contain; }
.carnet-photo{flex:none;width:5.5rem;height:5.5rem;object-fit:cover;border:1px solid var(--c-line-strong);border-radius:6px}
.carnet-status{margin:.15rem 0 0;font-size:.8125rem;color:var(--c-ink-2)}
.carnet-allergies{margin:0 0 1rem;padding:.6rem .85rem;border:1.5px solid var(--c-warn);border-left-width:5px;border-radius:4px;break-inside:avoid}
.carnet-allergies dt{font-size:.8125rem;font-weight:600;color:var(--c-warn)}
.carnet-allergies dd{margin:.1rem 0 0;font-weight:600;white-space:pre-line;overflow-wrap:anywhere}
.carnet-name{margin:0;font-family:var(--c-serif);font-size:1.5rem;font-weight:600}
.carnet-latin{font-family:var(--c-serif);font-style:italic;color:var(--c-ink-2)}
.carnet-section{margin-top:1.5rem}
.carnet-h2{display:flex;align-items:baseline;gap:.6rem;margin:0 0 .5rem;padding-bottom:.3rem;border-bottom:1px solid var(--c-ink);font-family:var(--c-serif);font-size:1.15rem;font-weight:600}
.carnet-num{font-family:var(--c-mono);font-size:.75rem;font-weight:400;color:var(--c-ink-2)}
.carnet-identity{display:grid;grid-template-columns:repeat(auto-fit,minmax(10rem,1fr));gap:0 1.5rem;margin:0}
.carnet-identity>div{padding:.45rem 0;border-bottom:1px dotted var(--c-line-strong)}
.carnet-identity dt{font-size:.75rem;color:var(--c-ink-2)}
.carnet-identity dd{margin:0;font-weight:500;white-space:pre-line;overflow-wrap:anywhere}
.carnet-identity .carnet-wide{grid-column:1/-1}
.carnet-mono{font-family:var(--c-mono);font-variant-numeric:tabular-nums slashed-zero}
.carnet-table-wrap{overflow-x:auto}
.carnet-table{width:100%;border-collapse:collapse;font-size:.85rem}
.carnet-table th,.carnet-table td{padding:.4rem .9rem .4rem 0;text-align:left;vertical-align:top;overflow-wrap:anywhere}
.carnet-table th{overflow-wrap:normal;white-space:nowrap;font-size:.72rem;font-weight:500;color:var(--c-ink-2);border-bottom:1px solid var(--c-line-strong)}
.carnet-table td{border-bottom:1px dotted var(--c-line-strong)}
.carnet-table tr:last-child td{border-bottom:0}
.carnet-table .carnet-mono{white-space:nowrap}
.carnet-table .carnet-notes{white-space:pre-line}
.carnet-table .carnet-nowrap{white-space:nowrap}
.carnet-table td{min-width:5.5rem}
.carnet-table td:has(.carnet-mono),.carnet-table td:has(.carnet-nowrap){min-width:0}
.carnet-h3{margin:1rem 0 .25rem;font-size:.875rem;font-weight:600}
.carnet-more{margin:.4rem 0 0;font-size:.75rem;color:var(--c-ink-2)}
.carnet-curve{display:block;width:100%;max-width:40rem;height:auto;margin:.25rem 0 .75rem;font-family:var(--c-mono);font-size:11px;break-inside:avoid}
.carnet-curve-narrow{display:none}
.carnet-curve text{fill:var(--c-ink-2)}
.carnet-curve .carnet-curve-last{fill:var(--c-ink);font-size:12px;font-weight:500}
.carnet-empty{margin:0;font-size:.85rem;font-style:italic;color:var(--c-ink-2)}
.carnet-contacts{margin:0;padding-left:1.1rem;font-size:.875rem}
.carnet-disclaimer{margin:2rem 0 0;padding-top:.6rem;border-top:1px solid var(--c-line-strong);font-size:.75rem;color:var(--c-ink-2)}

/* Téléphone : six colonnes illisibles deviennent un bloc par ligne, intitulé à gauche, valeur à droite.
   Écran seulement : le papier garde le tableau. */
@media screen and (max-width:639px){
  .carnet-header{grid-template-columns:1fr}
  .carnet-edited{text-align:left}
  .carnet-table thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .carnet-table,.carnet-table tbody,.carnet-table tr{display:block}
  .carnet-table{font-size:.9375rem}
  .carnet-table tr{padding:.65rem 0;border-bottom:1px dotted var(--c-line-strong)}
  .carnet-table tr:last-child{border-bottom:0;padding-bottom:0}
  .carnet-table td{display:grid;grid-template-columns:minmax(0,7.5rem) minmax(0,1fr);gap:.75rem;padding:.1rem 0;border:0}
  .carnet-table td::before{content:attr(data-label);content:attr(data-label) / "";font-size:.8125rem;line-height:1.7;color:var(--c-ink-2)}
  .carnet-table td:first-child{display:block;font-weight:600}
  .carnet-table td:first-child::before{content:none}
  .carnet-table td[data-empty]{display:none}
  .carnet-table .carnet-mono{white-space:normal}
  .carnet-table.carnet-compact tr{display:grid;grid-template-columns:minmax(0,7.5rem) minmax(0,1fr);gap:0 .75rem}
  .carnet-table.carnet-compact td:not([data-empty]){display:block}
  .carnet-table.carnet-compact td:first-child{grid-row:1/span 9}
  .carnet-table.carnet-compact td:not(:first-child){grid-column:2}
  .carnet-table.carnet-compact td::before{content:none}
  .carnet-curve-wide{display:none}
  .carnet-curve-narrow{display:block}
}

@page{size:A4;margin:14mm}
@media print{
  /* Thème sombre : sans cela le navigateur peint les marges de la page en noir. */
  html{color-scheme:light!important}
  html,body{background:#fff!important;color:#000!important;min-height:0!important;height:auto!important}
  body{display:block!important;font-size:10pt}
  body>header,body>footer,a[href="#main-content"],.skip-link,.carnet-noprint,.noprint{display:none!important}
  .app-shell{display:block!important;min-height:0!important}
  main,.app-shell__content{display:block!important;flex:none!important;padding:0!important}
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .carnet-page{max-width:none;margin:0;padding:0}
  .carnet-sheet{padding:0;border:0;border-radius:0;background:#fff}
  .carnet-section{margin-top:6mm}
  .carnet-keep{break-inside:avoid}
  .carnet-h2{break-after:avoid}
  .carnet-table-wrap{overflow:visible}
  .carnet-table th,.carnet-table td{overflow-wrap:anywhere}
  .carnet-table{font-size:9pt}
  .carnet-photo{width:26mm;height:26mm}
  .carnet-table thead{display:table-header-group}
  .carnet-table tr{break-inside:avoid}
  .carnet-disclaimer{margin:6mm 0 0;color:#333;font-size:8pt;break-inside:avoid}
}
`;
