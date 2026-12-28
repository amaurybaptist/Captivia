'use client';

import { useEffect, useSyncExternalStore } from 'react';
import Script from 'next/script';

/** L'erreur touche le cadre racine : ni next-intl ni ses messages ne sont disponibles ici. */
const TEXTS = {
  fr: { title: 'Une erreur est survenue', body: "Un problème inattendu s'est produit. Réessayez dans un instant.", retry: 'Réessayer', home: 'Accueil', ref: 'Réf.' },
  en: { title: 'Something went wrong', body: 'An unexpected problem occurred. Try again in a moment.', retry: 'Try again', home: 'Home', ref: 'Ref.' },
  de: { title: 'Es ist ein Fehler aufgetreten', body: 'Ein unerwartetes Problem ist aufgetreten. Versuchen Sie es gleich noch einmal.', retry: 'Erneut versuchen', home: 'Startseite', ref: 'Ref.' },
  es: { title: 'Se ha producido un error', body: 'Ha surgido un problema inesperado. Inténtalo de nuevo dentro de un momento.', retry: 'Reintentar', home: 'Inicio', ref: 'Ref.' },
  it: { title: 'Si è verificato un errore', body: 'Si è verificato un problema imprevisto. Riprova tra un momento.', retry: 'Riprova', home: 'Home', ref: 'Rif.' },
  pt: { title: 'Ocorreu um erro', body: 'Ocorreu um problema inesperado. Tente novamente dentro de momentos.', retry: 'Tentar novamente', home: 'Início', ref: 'Ref.' },
} as const;
const noSubscription = () => () => {};
type Lang = keyof typeof TEXTS;
const isLang = (value: string | undefined): value is Lang => !!value && value in TEXTS;

/** Langue de l'adresse, sinon celle du cookie de next-intl, sinon le français. */
export function errorLang(pathname: string, cookie: string): Lang {
  const fromPath = pathname.split('/')[1];
  if (isLang(fromPath)) return fromPath;
  const fromCookie = /(?:^|;\s*)NEXT_LOCALE=(\w+)/.exec(cookie)?.[1];
  return isLang(fromCookie) ? fromCookie : 'fr';
}

/**
 * Dernier filet de sécurité : erreur dans le layout racine lui-même. Remplace tout le document,
 * donc <html>/<body> sont fournis ici, sans dépendre de next-intl ni de Tailwind (styles en ligne).
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const lang = useSyncExternalStore(
    noSubscription,
    () => errorLang(window.location.pathname, document.cookie),
    () => 'fr' as const,
  );
  const text = TEXTS[lang];

  useEffect(() => {
    import('@sentry/nextjs')
      .then((Sentry) => Sentry.captureException(error))
      .catch(() => {});
  }, [error]);

  return (
    <html lang={lang}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Captivia</title>
        <Script src="/theme-init.js?v=2" strategy="beforeInteractive" />
        <style>{`
          :root { color-scheme: light; --bg:#ffffff; --ink:#1d2b24; --muted:#5b655e; --accent:#2f5d46; --accent-hover:#234836; --on-accent:#ffffff; --border:#7d8b82; }
          :root[data-theme='natural'] { --bg:#f6f3ec; --on-accent:#fffdf8; --border:#8c8576; }
          :root[data-theme='dark'] { color-scheme: dark; --bg:#121714; --ink:#ece8de; --muted:#a9b0a8; --accent:#8cc5a2; --accent-hover:#a9d6ba; --on-accent:#10201a; --border:#6b776f; }
          body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center; padding:24px; box-sizing:border-box; background:var(--bg); color:var(--ink); font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
          main { max-width:520px; text-align:center; }
          h1 { margin:0 0 8px; font-family:Georgia,'Times New Roman',serif; font-weight:600; font-size:1.95rem; line-height:1.15; }
          p { margin:0 0 8px; color:var(--muted); line-height:1.5; }
          .ref { font-family:ui-monospace,monospace; font-size:.8rem; }
          .actions { margin-top:24px; display:flex; gap:12px; justify-content:center; flex-wrap:wrap; }
          button, a.btn { font:inherit; font-weight:600; font-size:.9rem; min-height:44px; padding:10px 20px; border-radius:6px; box-sizing:border-box; cursor:pointer; text-decoration:none; }
          button { border:0; background:var(--accent); color:var(--on-accent); }
          button:hover { background:var(--accent-hover); }
          a.btn { border:1px solid var(--border); color:var(--ink); }
          button:focus-visible, a.btn:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
        `}</style>
      </head>
      <body>
        <main role="alert">
          <h1>{text.title}</h1>
          <p>{text.body}</p>
          {error.digest ? (
            <p className="ref">
              {text.ref} {error.digest}
            </p>
          ) : null}
          <div className="actions">
            <button type="button" onClick={() => reset()}>
              {text.retry}
            </button>
            {/* Lien natif : le routeur Next peut lui-même être la cause de l'erreur. */}
            <a className="btn" href={lang === 'fr' ? '/' : `/${lang}`}>
              {text.home}
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
