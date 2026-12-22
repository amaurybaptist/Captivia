/**
 * Feuille de l'affiche et des étiquettes, injectée par la page : `@page` et le masquage de la coquille
 * disparaissent avec elle. La même feuille accompagne le fichier HTML partagé depuis l'app.
 *
 * Toutes les cotes sont en `--u` : 1 mm à l'impression, 1/210 de la largeur à l'écran. L'aperçu est
 * donc la feuille elle-même, réduite, sur un téléphone comme sur un ordinateur. Encre foncée sur
 * papier blanc, sans aplat (le texte libre est le seul bloc qui cède de la place : le contact reste entier) : lisible en noir et blanc et par des navigateurs qui n'impriment pas les fonds.
 */
export const POSTER_CSS = `
.poster-page{container-type:inline-size;width:100%;max-width:210mm;margin:0 auto}
.poster-sheet{--u:calc(100cqw / 210);--p-ink:#16201b;--p-soft:#4d5650;--p-red:#a3271a;
  box-sizing:border-box;width:calc(var(--u)*210);height:calc(var(--u)*297);overflow:hidden;background:#fff;color:var(--p-ink);
  font-family:var(--font-plex-sans,system-ui,-apple-system,'Segoe UI',sans-serif);line-height:1.3;
  display:flex;flex-direction:column;gap:calc(var(--u)*4);padding:calc(var(--u)*11) calc(var(--u)*12) calc(var(--u)*9)}
.poster-sheet *{box-sizing:border-box;margin:0}
.poster-title{font-size:calc(var(--u)*31);font-weight:700;line-height:.86;letter-spacing:.02em;text-align:center;color:var(--p-red);white-space:nowrap}
.poster-title[data-long]{font-size:calc(var(--u)*25)}
.poster-photo{flex:1 1 0;min-height:calc(var(--u)*58);display:flex;align-items:center;justify-content:center;border-top:calc(var(--u)*1) solid var(--p-ink);border-bottom:calc(var(--u)*1) solid var(--p-ink);padding:calc(var(--u)*3) 0}
.poster-photo img{display:block;width:100%;height:100%;object-fit:contain}
.poster-photo .poster-photo-spot{display:flex;align-items:center;justify-content:center;height:100%;aspect-ratio:1;border:calc(var(--u)*.4) dashed var(--p-soft);font-size:calc(var(--u)*5);text-align:center;color:var(--p-soft)}
.poster-photo>div{position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center}
.poster-photo>div>img{position:absolute;inset:0}
.poster-name{font-family:var(--font-fraunces,'Iowan Old Style','Palatino Linotype',Georgia,serif);font-size:calc(var(--u)*17);font-weight:600;line-height:1;text-align:center;overflow-wrap:anywhere}
.poster-name[data-long]{font-size:calc(var(--u)*10)}
.poster-facts{margin-top:calc(var(--u)*2)!important;font-size:calc(var(--u)*5);text-align:center;color:var(--p-soft)}
.poster-since{font-size:calc(var(--u)*7);font-weight:600;text-align:center;overflow-wrap:anywhere}
.poster-place{font-size:calc(var(--u)*6);text-align:center;overflow-wrap:anywhere}
.poster-sheet>*{flex-shrink:0}
.poster-sheet>.poster-text{flex-shrink:1;min-height:0;overflow:hidden}
.poster-text{display:grid;align-content:start;gap:calc(var(--u)*2);font-size:calc(var(--u)*5*var(--fit,1));overflow-wrap:anywhere}
.poster-text p{white-space:pre-line}
.poster-text strong{font-weight:600}
.poster-sheet[data-density=medium] .poster-text{font-size:calc(var(--u)*4.2*var(--fit,1))}
.poster-sheet[data-density=high] .poster-text{font-size:calc(var(--u)*3.6*var(--fit,1));line-height:1.25}
.poster-sheet[data-flow] .poster-text p{white-space:normal}
.poster-sheet[data-density=high] .poster-place{font-size:calc(var(--u)*4.4)}
.poster-sheet[data-density=high] .poster-photo{min-height:calc(var(--u)*48)}
.poster-sheet[data-density=high]{gap:calc(var(--u)*3)}
.poster-contact{display:grid;grid-template-columns:minmax(0,1fr) calc(var(--u)*36);align-items:center;gap:calc(var(--u)*6);border-top:calc(var(--u)*.5) solid var(--p-ink);padding-top:calc(var(--u)*4)}
.poster-contact-label{font-size:calc(var(--u)*6);color:var(--p-soft)}
.poster-contact-value{font-size:calc(var(--u)*13);font-weight:700;line-height:1.05;font-variant-numeric:tabular-nums}
.poster-contact-value[data-length=medium]{font-size:calc(var(--u)*9.5)}
.poster-contact-value[data-length=long]{font-size:calc(var(--u)*6);overflow-wrap:anywhere}
.poster-scan{margin-top:calc(var(--u)*2)!important;font-size:calc(var(--u)*4.2);color:var(--p-soft)}
.poster-scan[data-alone]{margin:0!important;font-size:calc(var(--u)*8);font-weight:600;line-height:1.2;color:var(--p-ink)}
.poster-contact svg{width:calc(var(--u)*36);height:calc(var(--u)*36)}
.poster-strips{display:grid;grid-template-columns:repeat(9,minmax(0,1fr));height:calc(var(--u)*42);margin:0 calc(var(--u)*-12) calc(var(--u)*-9)!important;border-top:calc(var(--u)*.3) dashed var(--p-soft)}
.poster-strips span{display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*.6);justify-content:center;writing-mode:vertical-rl;font-size:calc(var(--u)*4.4);font-weight:600;line-height:1.25;text-align:center;white-space:nowrap;overflow:hidden;border-left:calc(var(--u)*.3) dashed var(--p-soft)}
.poster-strips span[data-length=medium],.poster-strips span[data-length=long]{font-size:calc(var(--u)*3.3)}
.poster-strips span:first-child{border-left:0}
.poster-strips small{font-size:calc(var(--u)*3.4);font-weight:400;max-height:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

.label-sheet{align-items:center;justify-content:flex-start;gap:calc(var(--u)*10);padding-top:calc(var(--u)*16)}
.label-group{display:grid;gap:calc(var(--u)*3);justify-items:center;width:100%}
.label-size{font-size:calc(var(--u)*4);color:var(--p-soft)}
.label-row{display:flex;flex-wrap:wrap;justify-content:center;gap:calc(var(--u)*5)}
.label-tag{--s:calc(var(--u)*30);width:var(--s);height:calc(var(--s)*1.32);display:flex;flex-direction:column;align-items:center;justify-content:center;border:calc(var(--u)*.25) dashed var(--p-soft);border-radius:calc(var(--u)*2);overflow:hidden;text-align:center}
.label-tag[data-size='35']{--s:calc(var(--u)*35)}
.label-tag .label-qr{flex:none;width:calc(var(--s)*.96);height:calc(var(--s)*.96)}
.label-tag strong{display:block;font-size:calc(var(--s)*.115);max-width:92%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;line-height:1.1}
.label-tag span{display:block;font-size:calc(var(--s)*.075);line-height:1.15;max-width:94%}

@page{size:A4;margin:0}
@media print{
  html,body{background:#fff!important;color:#000!important;min-height:0!important;height:auto!important}
  body{display:block!important}
  body>header,body>footer,a[href="#main-content"],.skip-link,.noprint{display:none!important}
  .app-shell{display:block!important;min-height:0!important}
  main,.app-shell__content{display:block!important;flex:none!important;padding:0!important;margin:0!important}
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .poster-frame{display:block!important;width:auto!important;max-width:none!important;margin:0!important;padding:0!important;border:0!important}
  .poster-page{container-type:normal;max-width:none;width:210mm;margin:0}
  .poster-sheet{--u:1mm;height:296.5mm;break-inside:avoid;break-after:avoid}
}
`;
