import { isIP } from 'net';
import { Logger } from '@nestjs/common';
import type { Request } from 'express';

/**
 * Adresse IP du visiteur, utilisée comme clé par toutes les limites de débit.
 *
 * En production, l'API est derrière DEUX intermédiaires : Cloudflare, puis le répartiteur de
 * Render. `request.ip` (TRUST_PROXY) désignait donc un nœud Cloudflare partagé par des milliers de
 * visiteurs : quelques inconnus épuisaient la limite « Essayer sans compte » de tout le monde.
 *
 * L'adresse du visiteur est dans `CF-Connecting-IP`, écrit par Cloudflare. On ne le lit que si :
 *  1. `CLIENT_IP_HEADER=cf-connecting-ip` est défini, c'est-à-dire que l'exploitant affirme que
 *     l'API n'est joignable qu'à travers Cloudflare (absent en local et sous Docker) ;
 *  2. la connexion vient d'un réseau privé (le répartiteur) : si l'API était un jour exposée
 *     directement, l'en-tête, alors libre, serait ignoré ;
 *  3. sa valeur est UNE adresse IP (deux en-têtes sont fusionnés par Node en « a, b » : refusé).
 * Un visiteur ne peut pas le forger : Cloudflare rejette (403, « error code: 1000 ») toute requête
 * qui l'apporte déjà. `X-Forwarded-For` n'est jamais lu ici, car Cloudflare et Render se
 * contentent d'y ajouter leur entrée après celles du client ; `True-Client-IP` non plus, il n'est
 * pas rejeté. Sinon, repli sur `request.ip`.
 */
export const CLIENT_IP_HEADERS = ['cf-connecting-ip'] as const;

type HeaderRequest = Pick<Request, 'ip' | 'headers' | 'socket'>;

const logger = new Logger('ClientIp');
let publicPeerReported = false;

/** IPv4 encapsulée dans une IPv6 (`::ffff:203.0.113.7`) → IPv4. */
function unwrapIpv4(ip: string): string {
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  return mapped ? mapped[1] : ip;
}

/** Réseaux non routables sur Internet : boucle locale, RFC 1918, CGNAT, lien local, ULA. */
export function isPrivateAddress(address: string | undefined): boolean {
  if (!address) return false;
  const ip = unwrapIpv4(address);
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  return isIP(ip) === 6 && /^(::1$|f[cd]|fe[89ab])/i.test(ip);
}

/** Adresse du visiteur (cf. ci-dessus), ou `null` si elle est inconnue. */
export function clientIp(request: HeaderRequest): string | null {
  const configured = process.env.CLIENT_IP_HEADER?.trim().toLowerCase();
  if (
    configured &&
    (CLIENT_IP_HEADERS as readonly string[]).includes(configured)
  ) {
    const raw = request.headers?.[configured];
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (isIP(value)) {
      if (isPrivateAddress(request.socket?.remoteAddress))
        return unwrapIpv4(value);
      if (!publicPeerReported) {
        publicPeerReported = true;
        logger.warn(
          'CLIENT_IP_HEADER ignoré : la connexion ne vient pas d’un répartiteur en réseau privé. ' +
            'Les limites de débit utilisent request.ip.',
        );
      }
    }
  }
  const fallback = request.ip || request.socket?.remoteAddress;
  return fallback ? unwrapIpv4(fallback) : null;
}

/** Les huit groupes d'une IPv6, `::` développé (adresse déjà validée par `isIP`). */
function expandIpv6(ip: string): string[] {
  const [head, tail] = ip.split('%')[0].split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const missing = Math.max(0, 8 - left.length - right.length);
  const groups = ip.includes('::')
    ? [...left, ...Array<string>(missing).fill('0'), ...right]
    : left;
  return groups.map((group) => parseInt(group, 16).toString(16));
}

/**
 * Clé de limitation d'une requête. Une IPv6 est ramenée à son préfixe /64 : un abonné en reçoit un
 * entier et pourrait sinon changer d'adresse à chaque essai.
 */
export function clientRateLimitKey(request: HeaderRequest): string {
  const ip = clientIp(request);
  if (!ip) return 'unknown';
  if (isIP(ip) !== 6) return ip;
  return `${expandIpv6(ip).slice(0, 4).join(':')}::/64`;
}
