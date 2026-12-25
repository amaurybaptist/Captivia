import type { CommunityMessagePolicy } from '@prisma/client';

/**
 * Ce que peut faire un membre qui écrit à un autre pour la première fois :
 *  - `open` : la conversation s'ouvre, parce que le destinataire suit l'expéditeur ;
 *  - `request` : le message arrive en demande, à accepter ;
 *  - `closed` : le destinataire ne reçoit pas de nouvelles conversations de cette personne.
 * Suivre quelqu'un ne donne aucun droit de lui écrire : seul le choix du destinataire compte.
 */
export type MessageAccess = 'open' | 'request' | 'closed';

export function messageAccess(
  policy: CommunityMessagePolicy,
  recipientFollowsSender: boolean,
): MessageAccess {
  if (policy === 'NOBODY') return 'closed';
  if (recipientFollowsSender) return 'open';
  return policy === 'EVERYONE' ? 'request' : 'closed';
}
