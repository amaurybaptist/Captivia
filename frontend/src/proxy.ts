import createMiddleware from 'next-intl/middleware';
import { NextRequest, NextResponse } from 'next/server';
import { routing } from '../i18n/routing';
import { ROOT_FILES } from './lib/root-files';

const intlMiddleware = createMiddleware(routing);

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip static files (public/, favicon, sw.js, images/*, ...) so they are
  // served as-is instead of being rewritten to /<locale>/... (404 otherwise).
  // Note: the extension exclusion cannot live in the matcher regex (crashes
  // Next.js build with "The string did not match the expected pattern"), so we
  // do it here with an early return.
  // /.well-known/* (apple-app-site-association, assetlinks.json…) ne doit jamais être localisé.
  // Exception : un pseudo de la communauté peut contenir un point (`/communaute/u/gecko.lea`,
  // `/communaute/messages/gecko.lea`).
  const isMemberPage = /^(\/[a-z]{2})?\/communaute\/(?:u|messages)\/[^/]+\/?$/.test(pathname);
  if (pathname.startsWith('/.well-known/') || (/\.[a-zA-Z0-9]+$/.test(pathname) && !isMemberPage)) {
    // Adresse à extension qui ne mène à aucun fichier : la 404 parle la langue de l'adresse. À la racine,
    // `/inconnu.png` passerait pour une langue : on le range sous la langue par défaut.
    const atRoot = /^\/[^/]+$/.test(pathname) && !ROOT_FILES.includes(pathname.slice(1));
    const locale = atRoot ? routing.defaultLocale : routing.locales.find((code) => pathname.startsWith(`/${code}/`));
    if (!locale) return NextResponse.next();
    const headers = new Headers(request.headers);
    headers.set('x-next-intl-locale', locale);
    if (!atRoot) return NextResponse.next({ request: { headers } });
    return NextResponse.rewrite(new URL(`/${locale}${pathname}`, request.url), { request: { headers } });
  }

  const response = intlMiddleware(request);
  // L'adaptateur Netlify oublie les en-têtes de requête du middleware quand l'adresse ne change pas
  // (`/de/…`) et que la réponse n'a aucun en-tête à elle : la 404 y perdrait sa langue.
  const locale = response.headers.get('x-middleware-request-x-next-intl-locale');
  if (locale) response.headers.set('Content-Language', locale);
  return response;
}

// Match all pathnames except api, _next, _vercel (path-to-regexp compatible for Next.js 16/Turbopack)
export const config = {
  matcher: ['/((?!api|_next|_vercel).*)'],
};
