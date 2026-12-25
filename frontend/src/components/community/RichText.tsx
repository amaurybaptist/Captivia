'use client';

import { Fragment, type ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { COMMUNITY_LIMITS } from '@/lib/community';
import { communityProfilePath } from '@/lib/platform';
import { PlainText } from './primitives';

/**
 * Mention (`@pseudo`, comme `mentionedKeys` de l'API) ou mot-clé (`#mue`), jamais au milieu d'un mot,
 * d'une adresse e-mail ou d'une adresse web. Le caractère qui précède est capturé : les WebView
 * anciennes ne lisent pas les assertions arrière.
 */
const TOKEN = /(^|[^\p{L}\p{N}_.@/#&])(?:@([A-Za-z0-9_.]+)|#([\p{L}\p{N}_]+))/gu;

function MemberLink({ href, children }: { href: string; children: ReactNode }) {
  // Au-dessus du lien étendu de la carte ; le texte garde sa hauteur de ligne.
  return (
    <Link href={href} className="relative z-10 text-accent-text underline underline-offset-2">
      {children}
    </Link>
  );
}

/** Mot-clé cherchable : au moins une lettre, et une longueur que la recherche accepte. */
function isTag(word: string): boolean {
  return /\p{L}/u.test(word) && word.length >= COMMUNITY_LIMITS.searchMin && word.length < COMMUNITY_LIMITS.searchMax;
}

/**
 * Découpe un texte de membre en morceaux de texte et liens internes. `mentions` : pseudos que l'API
 * reconnaît et dont le profil est visible ; les autres restent du texte.
 */
export function richParts(text: string, mentions: readonly string[]): ReactNode[] {
  const known = new Set(mentions.map((m) => m.toLowerCase()));
  const parts: ReactNode[] = [];
  let from = 0;
  for (const match of text.matchAll(TOKEN)) {
    const [, before, rawHandle, tag] = match;
    const at = match.index + before.length;
    // Le point d'une fin de phrase n'est pas dans le pseudo (« merci @lea. »).
    const handle = rawHandle?.replace(/[._]+$/, '');
    let href: string | null = null;
    if (handle && known.has(handle.toLowerCase())) href = communityProfilePath(handle);
    else if (tag && isTag(tag)) href = `/communaute?q=${encodeURIComponent(`#${tag}`)}`;
    if (!href) continue;
    const label = handle ? `@${handle}` : `#${tag}`;
    if (at > from) parts.push(text.slice(from, at));
    parts.push(
      <MemberLink key={at} href={href}>
        {label}
      </MemberLink>,
    );
    from = at + label.length;
  }
  if (from < text.length) parts.push(<Fragment key="end">{text.slice(from)}</Fragment>);
  return parts;
}

/**
 * Texte d'une publication ou d'une réponse : texte brut (`PlainText`), où seuls les pseudos connus et
 * les mots-clés deviennent des liens, toujours internes. Une adresse web reste du texte.
 */
export function RichText({ text, mentions = [], ...props }: { text: string; mentions?: readonly string[]; clamp?: boolean; className?: string }) {
  return <PlainText {...props} text={richParts(text, mentions)} />;
}
