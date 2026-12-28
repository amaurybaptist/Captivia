/**
 * Amorce de l'app (`out/index.html`), isolée de `build-mobile.mjs` pour être testée
 * (`src/lib/__tests__/mobile-routes.test.ts`).
 *
 * Capacitor sert ce fichier pour toute URL sans extension : démarrage, rechargement, lien vers une
 * route dynamique du site. L'amorce pose le fond du thème, choisit la langue, puis recharge la page exportée correspondante.
 */

/** Accueil de l'app : la page de présentation du site n'y a pas sa place. */
export const APP_HOME = '/mes-animaux/';

/**
 * Routes dynamiques du site → routes à query de l'app (miroir de `src/lib/platform.ts`) :
 * [motif sans locale, route de l'app, paramètre qui reçoit le segment « * »].
 */
export const DYNAMIC_ROUTES = [
  ['mes-animaux/*', '/mes-animaux/detail/', 'id'],
  ['mes-animaux/*/carnet', '/mes-animaux/carnet/', 'id'],
  ['mes-animaux/*/releves', '/mes-animaux/releves/', 'id'],
  ['mes-animaux/*/affiche', '/mes-animaux/affiche/', 'id'],
  ['species/*', '/species/', 'id'],
  ['animal-public/*', '/animal-public/', 'slug'],
  ['communaute/publication/*', '/communaute/publication/', 'id'],
  ['communaute/u/*', '/communaute/u/', 'handle'],
  ['communaute/theme/*', '/communaute/theme/', 'id'],
  ['communaute/messages/*', '/communaute/messages/', 'handle'],
  ['communaute/decisions/*', '/communaute/decisions/', 'id'],
];

/** Script inline de l'amorce. `routes` : pages exportées, sans locale, avec barre finale. */
export function bootstrapScript({ locales, defaultLocale, routes }) {
  return `(function(){
var LOCALES=${JSON.stringify(locales)},DEF=${JSON.stringify(defaultLocale)},ROUTES=${JSON.stringify(routes)},DYN=${JSON.stringify(DYNAMIC_ROUTES)};
var t;try{t=localStorage.getItem('captivia.theme')}catch(e){}
try{document.documentElement.setAttribute('data-theme',t==='light'||t==='natural'||t==='dark'?t:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}catch(e){}
function pick(){try{var s=localStorage.getItem('captivia.locale');if(LOCALES.indexOf(s)>=0)return s}catch(e){}
var n=navigator.languages||[navigator.language||''];for(var i=0;i<n.length;i++){var c=String(n[i]).slice(0,2).toLowerCase();if(LOCALES.indexOf(c)>=0)return c}return DEF}
function match(p,seg){p=p.split('/');if(p.length!==seg.length)return null;var v=null;for(var i=0;i<p.length;i++){if(p[i]==='*')v=seg[i];else if(p[i]!==seg[i])return null}return v}
var l=location,seg=l.pathname.split('/').filter(Boolean);if(seg[seg.length-1]==='index.html')seg.pop();
var loc=LOCALES.indexOf(seg[0])>=0?seg.shift():pick(),q=new URLSearchParams(l.search),rest='/'+seg.join('/')+(seg.length?'/':'');
if(ROUTES.indexOf(rest)<0){for(var j=0;j<DYN.length;j++){var v=match(DYN[j][0],seg);if(v!==null){try{v=decodeURIComponent(v)}catch(e){}q.set(DYN[j][2],v);rest=DYN[j][1];break}}}
if(rest==='/'||ROUTES.indexOf(rest)<0)rest=${JSON.stringify(APP_HOME)};var s=q.toString();l.replace('/'+loc+rest+'index.html'+(s?'?'+s:'')+l.hash);
})();`;
}
