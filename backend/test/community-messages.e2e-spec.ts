import { randomUUID } from 'crypto';
import { AccountService } from '../src/account/account.service';
import { CommunityDataService } from '../src/community/community-data.service';
import type { MessageView } from '../src/community/community-messages.service';
import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { CommunityWorld, Member, PASSWORD } from './utils/community-world';
import type { Page } from './utils/http';

jest.setTimeout(180000);

const DAY_MS = 24 * 60 * 60 * 1000;

interface Conversation {
  state: 'none' | 'open' | 'sent' | 'received';
  canWrite: boolean;
  asRequest: boolean;
  items: MessageView[];
  nextCursor: string | null;
}

interface ConversationItem {
  handle: string;
  lastMessage: { body: string; sentByMe: boolean } | null;
  unread: boolean;
}

interface ReportedMessage {
  id: string;
  body: string;
  context: { fromReporter: boolean; body: string }[];
  senderHandle: string | null;
}

/** Messages privés : demandes, réglage, blocage, suppression, signalement, effacement. */
describe('Communauté : messages privés (E2E)', () => {
  const w = new CommunityWorld('messages');

  const route = (m: Member) => `/messages/with/${m.handle}`;
  const say = (from: Member, to: Member, body: string, clientKey?: string) =>
    w.call<MessageView>('post', from, route(to), 201, {
      body,
      clientKey: clientKey ?? randomUUID(),
    });
  const cannotSay = (from: Member, to: Member, status: number) =>
    w.refused('post', from, route(to), status, {
      body: 'Bonjour',
      clientKey: randomUUID(),
    });
  const open = (a: Member, b: Member) =>
    w.call<Conversation>('get', a, route(b));
  const inbox = async (a: Member, box = 'inbox') =>
    (await w.call<Page<ConversationItem>>('get', a, `/messages?box=${box}`))
      .items;
  const counts = (a: Member) => w.call('get', a, '/messages/unread');
  const follow = (a: Member, b: Member) =>
    w.call('put', a, `/users/${b.handle}/follow`);
  const policy = (a: Member, messagePolicy: string) =>
    w.call('patch', a, '/profile', 200, { messagePolicy });
  const stored = (a: Member, b: Member) =>
    w.prisma.communityConversation.count({
      where: {
        AND: [
          { members: { some: { userId: a.userId } } },
          { members: { some: { userId: b.userId } } },
        ],
      },
    });
  const pair = async (): Promise<[Member, Member]> => [
    await w.member('ann'),
    await w.member('ben'),
  ];
  /** Deux membres dont la conversation est déjà ouverte. */
  const talking = async (): Promise<[Member, Member]> => {
    const [ann, ben] = await pair();
    await follow(ben, ann);
    await say(ann, ben, 'Un');
    return [ann, ben];
  };

  beforeAll(() => w.start());
  afterAll(() => w.stop());

  describe('demandes', () => {
    it('un inconnu envoie un seul message, en demande ; répondre l’accepte', async () => {
      const [ann, ben] = await pair();
      expect(await open(ann, ben)).toMatchObject({
        state: 'none',
        canWrite: true,
        asRequest: true,
        items: [],
      });
      // Suivre quelqu'un ne donne pas le droit de lui écrire librement.
      await follow(ann, ben);
      const sent = await say(ann, ben, 'Bonjour, une question ?');
      expect(sent).toMatchObject({ sentByMe: true });
      expect(await cannotSay(ann, ben, 409)).toBe(
        'COMMUNITY_MESSAGE_REQUEST_PENDING',
      );
      expect(await open(ann, ben)).toMatchObject({
        state: 'sent',
        canWrite: false,
      });
      expect(await inbox(ben)).toEqual([]);
      expect(await inbox(ben, 'requests')).toMatchObject([
        { handle: ann.handle, unread: true },
      ]);
      expect(await counts(ben)).toEqual({ unread: 0, requests: 1 });
      expect((await open(ben, ann)).state).toBe('received');

      await say(ben, ann, 'Bien sûr.');
      expect(await inbox(ben, 'requests')).toEqual([]);
      expect(await inbox(ann)).toMatchObject([
        {
          handle: ben.handle,
          unread: true,
          lastMessage: { body: 'Bien sûr.', sentByMe: false },
        },
      ]);
      await say(ann, ben, 'Merci !');
      const conversation = await open(ann, ben);
      expect(conversation.state).toBe('open');
      expect(conversation.items.map((m) => [m.body, m.sentByMe])).toEqual([
        ['Merci !', true],
        ['Bien sûr.', false],
        ['Bonjour, une question ?', true],
      ]);
      const raw = JSON.stringify([conversation, await inbox(ann)]);
      for (const secret of [ann.userId, ben.userId, ben.email])
        expect(raw).not.toContain(secret);
    });

    it('une demande s’accepte sans répondre, et se refuse sans que l’autre le sache', async () => {
      const [ann, ben] = await pair();
      await say(ann, ben, 'Bonjour');
      await w.call('post', ann, `${route(ben)}/accept`, 200);
      expect((await open(ann, ben)).state).toBe('sent');
      await w.call('post', ben, `${route(ann)}/accept`, 200);
      expect((await open(ann, ben)).state).toBe('open');

      const [cleo, dan] = await pair();
      await say(cleo, dan, 'Bonjour');
      await w.call('delete', dan, route(cleo), 204);
      expect(await inbox(dan, 'requests')).toEqual([]);
      expect(await counts(dan)).toEqual({ unread: 0, requests: 0 });
      expect(await open(cleo, dan)).toMatchObject({
        state: 'sent',
        canWrite: false,
        items: [{ body: 'Bonjour' }],
      });
      expect(await cannotSay(cleo, dan, 409)).toBe(
        'COMMUNITY_MESSAGE_REQUEST_PENDING',
      );
      await w.refused('post', dan, `${route(cleo)}/accept`, 404);
    });

    it('le destinataire suit l’expéditeur : conversation ouverte d’emblée', async () => {
      const [ann, ben] = await talking();
      await say(ann, ben, 'Deux');
      expect(await inbox(ben)).toHaveLength(1);
      expect(await counts(ben)).toEqual({ unread: 1, requests: 0 });
    });

    it('deux premiers messages croisés font une seule conversation', async () => {
      const [ann, ben] = await pair();
      await Promise.all([say(ann, ben, 'De Ann'), say(ben, ann, 'De Ben')]);
      expect(await stored(ann, ben)).toBe(1);
      expect((await open(ann, ben)).items).toHaveLength(2);
      expect((await open(ann, ben)).state).toBe('open');
    });

    it('deux demandes envoyées en même temps : un seul message passe', async () => {
      const [ann, ben] = await pair();
      const post = () =>
        w
          .http()
          .post(`/community${route(ben)}`)
          .set('Authorization', `Bearer ${ann.token}`)
          .send({ body: 'Bonjour', clientKey: randomUUID() });
      const statuses = (await Promise.all([post(), post(), post()])).map(
        (r) => r.status,
      );
      expect(statuses.sort()).toEqual([201, 409, 409]);
    });
  });

  describe('qui peut m’écrire', () => {
    it('les membres que je suis, ou personne ; une conversation ouverte continue', async () => {
      const [ann, ben] = await pair();
      await policy(ben, 'FOLLOWING');
      expect(await cannotSay(ann, ben, 403)).toBe('COMMUNITY_MESSAGES_CLOSED');
      expect(await w.call('get', ann, `/users/${ben.handle}`)).toMatchObject({
        canMessage: false,
      });
      await follow(ben, ann);
      await say(ann, ben, 'Merci de me suivre');
      await policy(ben, 'NOBODY');
      await say(ann, ben, 'Toujours là ?');
      expect(await w.call('get', ann, `/users/${ben.handle}`)).toMatchObject({
        canMessage: true,
      });

      const cleo = await w.member('cleo');
      await follow(ben, cleo);
      expect(await cannotSay(cleo, ben, 403)).toBe('COMMUNITY_MESSAGES_CLOSED');
      expect(await open(cleo, ben)).toMatchObject({
        state: 'none',
        canWrite: false,
      });
    });

    it('refuse un membre suspendu, sans profil, invisible, ou soi-même', async () => {
      const [ann, ben] = await talking();
      expect(await cannotSay(ann, ann, 400)).toBe(
        'COMMUNITY_CANNOT_MESSAGE_SELF',
      );
      await w.refused('get', ann, '/messages/with/personne_ici', 404);
      const visitor = await w.member('visitor', { profile: false });
      expect(await cannotSay(visitor, ben, 403)).toBe(
        'COMMUNITY_PROFILE_REQUIRED',
      );
      const op = await w.operator('op');
      await w.call('post', op, `/moderation/users/${ann.handle}/suspend`, 200, {
        reason: 'SPAM',
        statement: 'Messages répétés.',
        days: 3,
      });
      expect(await cannotSay(ann, ben, 403)).toBe('COMMUNITY_SUSPENDED');
      // Lire reste possible, et l'autre peut écrire.
      await say(ben, ann, 'Tu vas bien ?');
      expect((await open(ann, ben)).items).toHaveLength(2);
    });

    it('texte vide, trop long, lien d’un compte récent, limites de débit', async () => {
      const [ann, ben] = await talking();
      const send = (body: string, from = ann) =>
        w.refused('post', from, route(ben), 400, {
          body,
          clientKey: randomUUID(),
        });
      expect(await send('\u200b \u2800')).toBe('COMMUNITY_BODY_REQUIRED');
      await send('a'.repeat(1001));
      const young = await w.member('young', { ageDays: 1 });
      expect(await send('Voir promo.com', young)).toBe(
        'COMMUNITY_LINKS_NOT_ALLOWED',
      );
      process.env.COMMUNITY_MESSAGES_PER_MINUTE = '2';
      process.env.COMMUNITY_MESSAGE_REQUESTS_PER_DAY = '1';
      try {
        await say(ann, ben, 'Deux');
        expect(await cannotSay(ann, ben, 429)).toBe('COMMUNITY_RATE_LIMITED');
        const cleo = await w.member('cleo');
        await say(cleo, ann, 'Bonjour');
        expect(await cannotSay(cleo, ben, 429)).toBe('COMMUNITY_RATE_LIMITED');
        expect(await stored(cleo, ben)).toBe(0);
      } finally {
        process.env.COMMUNITY_MESSAGES_PER_MINUTE = '1000';
        process.env.COMMUNITY_MESSAGE_REQUESTS_PER_DAY = '1000';
      }
    });
  });

  describe('lecture, renvoi, suppression', () => {
    it('renvoyer le même message ne le crée pas deux fois', async () => {
      const [ann, ben] = await talking();
      const key = randomUUID();
      const sent = await Promise.all([
        say(ann, ben, 'Une seule fois', key),
        say(ann, ben, 'Une seule fois', key),
      ]);
      expect(sent[0].id).toBe(sent[1].id);
      expect((await open(ben, ann)).items).toHaveLength(2);
      const cleo = await w.member('cleo');
      await follow(cleo, ann);
      await w.refused('post', ann, route(cleo), 400, {
        body: 'Une seule fois',
        clientKey: key,
      });
    });

    it('non-lus : lue jusqu’au message affiché, sans le dire à l’autre', async () => {
      const [ann, ben] = await talking();
      const seen = (await open(ben, ann)).items[0];
      await say(ann, ben, 'Arrivé entre-temps');
      await w.call('post', ben, `${route(ann)}/read`, 204, {
        messageId: seen.id,
      });
      expect(await counts(ben)).toEqual({ unread: 1, requests: 0 });
      await w.call('post', ben, `${route(ann)}/read`, 204, {
        messageId: (await open(ben, ann)).items[0].id,
      });
      expect(await counts(ben)).toEqual({ unread: 0, requests: 0 });
      expect(JSON.stringify(await open(ann, ben))).not.toMatch(/read/i);
      const cleo = await w.member('cleo');
      await w.refused('post', cleo, `${route(ann)}/read`, 404, {
        messageId: seen.id,
      });
    });

    it('supprimer de son côté, puis des deux : rien ne reste en base', async () => {
      const [ann, ben] = await talking();
      await say(ben, ann, 'Deux');
      await w.call('delete', ann, route(ben), 204);
      expect(await inbox(ann)).toEqual([]);
      expect((await open(ann, ben)).items).toEqual([]);
      expect((await open(ben, ann)).items).toHaveLength(2);
      // Un nouveau message rouvre la conversation, sans l'ancien texte.
      await say(ben, ann, 'Trois');
      expect((await open(ann, ben)).items.map((m) => m.body)).toEqual([
        'Trois',
      ]);
      await w.call('delete', ben, route(ann), 204);
      expect(await stored(ann, ben)).toBe(1);
      expect((await open(ann, ben)).items).toHaveLength(1);
      await w.call('delete', ann, route(ben), 204);
      expect(await stored(ann, ben)).toBe(0);
    });

    it('pagine du plus récent au plus ancien', async () => {
      const [ann, ben] = await talking();
      for (const body of ['Deux', 'Trois', 'Quatre']) await say(ann, ben, body);
      const first = await w.call<Conversation>(
        'get',
        ben,
        `${route(ann)}?limit=3`,
      );
      expect(first.items.map((m) => m.body)).toEqual([
        'Quatre',
        'Trois',
        'Deux',
      ]);
      const second = await w.call<Conversation>(
        'get',
        ben,
        `${route(ann)}?limit=3&cursor=${first.nextCursor}`,
      );
      expect(second.items.map((m) => m.body)).toEqual(['Un']);
      expect(second.nextCursor).toBeNull();
    });
  });

  describe('notification', () => {
    it('annonce l’auteur, jamais le texte ; une fois par lecture ; jamais une demande', async () => {
      const [ann, ben] = await pair();
      await w.call('patch', ben, '/profile', 200, { notifyPush: true });
      await say(ann, ben, 'Secret un');
      expect(await w.pushesTo(ben)).toHaveLength(0);
      await w.call('post', ben, `${route(ann)}/accept`, 200);
      await w.call('post', ben, `${route(ann)}/read`, 204, {
        messageId: (await open(ben, ann)).items[0].id,
      });
      await say(ann, ben, 'Secret deux');
      await say(ann, ben, 'Secret trois');
      const pushes = await w.pushesTo(ben);
      expect(pushes).toHaveLength(1);
      expect(pushes[0]).toMatchObject({
        title: `Nouveau message de @${ann.handle}`,
        data: { communityMessageFrom: ann.handle },
      });
      expect(JSON.stringify(pushes)).not.toContain('Secret');
      expect(await w.activity(ben)).toHaveLength(0);

      await w.call('patch', ben, '/profile', 200, { notifyMessages: false });
      await w.call('post', ben, `${route(ann)}/read`, 204, {
        messageId: (await open(ben, ann)).items[0].id,
      });
      await say(ann, ben, 'Secret quatre');
      expect(await w.pushesTo(ben)).toHaveLength(1);
    });
  });

  describe('blocage', () => {
    it('ferme la conversation aussitôt, dans les deux sens', async () => {
      for (const blocker of ['first', 'second']) {
        const [ann, ben] = await talking();
        const [a, b] = blocker === 'first' ? [ann, ben] : [ben, ann];
        await w.call('put', a, `/blocks/${b.handle}`);
        for (const [x, y] of [
          [ann, ben],
          [ben, ann],
        ]) {
          await cannotSay(x, y, 404);
          await w.refused('get', x, route(y), 404);
          await w.refused('delete', x, route(y), 404);
          expect(await inbox(x)).toEqual([]);
          expect(await counts(x)).toEqual({ unread: 0, requests: 0 });
        }
      }
    });
  });

  describe('signalement', () => {
    it('l’opérateur lit le message signalé et ce qui le précède, rien de plus', async () => {
      const [ann, ben] = await talking();
      for (const body of ['Deux', 'Trois', 'Quatre', 'Insulte', 'Après']) {
        await say(ann, ben, body);
      }
      const [cleo, op] = [await w.member('cleo'), await w.operator('op')];
      const bad = (await open(ben, ann)).items.find(
        (m) => m.body === 'Insulte',
      )!;
      const report = { reason: 'HARASSMENT', details: 'Troisième fois.' };
      const url = `/messages/${bad.id}/report`;
      // Ni un tiers, ni l'opérateur, ni l'auteur.
      await w.refused('post', cleo, url, 404, report);
      await w.refused('post', op, url, 404, report);
      expect(await w.refused('post', ann, url, 400, report)).toBe(
        'COMMUNITY_CANNOT_REPORT_OWN',
      );
      // Bloquer d'abord n'empêche pas de signaler ensuite.
      await w.call('put', ben, `/blocks/${ann.handle}`);
      expect(await w.call('post', ben, url, 200, report)).toEqual({
        reported: true,
        alreadyReported: false,
      });
      expect(await w.call('post', ben, url, 200, report)).toMatchObject({
        alreadyReported: true,
      });

      await w.refused('get', ben, '/moderation/messages', 403);
      const queue = await w.call<{ items: ReportedMessage[] }>(
        'get',
        op,
        '/moderation/messages?limit=50',
      );
      const item = queue.items.find((r) => r.senderHandle === ann.handle)!;
      expect(item).toMatchObject({
        body: 'Insulte',
        context: [
          { fromReporter: false, body: 'Deux' },
          { fromReporter: false, body: 'Trois' },
          { fromReporter: false, body: 'Quatre' },
        ],
      });
      const raw = JSON.stringify(item);
      for (const hidden of ['"Un"', 'Après', ben.handle, ben.userId, bad.id])
        expect(raw).not.toContain(hidden);
      await w.refused('get', op, route(ann) + '?limit=60', 400);
      expect((await open(op, ann)).items).toEqual([]);

      const dto = {
        reason: 'HARASSMENT',
        statement: 'Insulte envers un membre.',
      };
      await w.call(
        'post',
        op,
        `/moderation/messages/${item.id}/delete`,
        200,
        dto,
      );
      await w.refused(
        'post',
        op,
        `/moderation/messages/${item.id}/delete`,
        404,
        dto,
      );
      expect((await w.mailsTo(ann)).at(-1)!.text).toContain(
        'Un de vos messages privés',
      );
      expect((await w.mailsTo(ben)).at(-1)!.text).toContain(
        'a supprimé ce contenu',
      );
      await w.call('delete', ben, `/blocks/${ann.handle}`);
      expect((await open(ann, ben)).items.map((m) => m.body)).not.toContain(
        'Insulte',
      );
      const mine = await w.call<
        Page<{ targetType: string; targetExists: boolean; status: string }>
      >('get', ben, '/me/reports');
      expect(mine.items[0]).toMatchObject({
        targetType: 'MESSAGE',
        targetExists: false,
        status: 'ACTIONED',
      });

      // Recours de l'auteur : un autre opérateur relit la même copie.
      const [decision] = (
        await w.call<Page<{ id: string; targetType: string }>>(
          'get',
          ann,
          '/me/decisions',
        )
      ).items;
      expect(decision).toMatchObject({ targetType: 'MESSAGE' });
      await w.call('post', ann, `/me/decisions/${decision.id}/appeal`, 201, {
        text: 'Le message était une plaisanterie entre nous.',
      });
      const op2 = await w.operator('op2');
      const appeals = await w.call<{
        items: { id: string; message: { body: string } | null }[];
      }>('get', op2, '/moderation/appeals?limit=50');
      expect(
        appeals.items.find((a) => a.id === decision.id)?.message?.body,
      ).toBe('Insulte');
      await w.call(
        'post',
        op2,
        `/moderation/appeals/${decision.id}/resolve`,
        200,
        { outcome: 'UPHELD', statement: 'La décision est confirmée.' },
      );
    });

    it('partir n’efface pas le dossier : suspension, suppression et classement restent possibles', async () => {
      const [ann, ben] = await talking();
      await say(ann, ben, 'Insulte');
      const op = await w.operator('op');
      for (const message of (await open(ben, ann)).items) {
        await w.call('post', ben, `/messages/${message.id}/report`, 200, {
          reason: 'HARASSMENT',
          details: `Dossier ${ann.handle}`,
        });
      }
      await w.call('delete', ann, '/profile', 204);

      const queue = async () =>
        (
          await w.call<{ items: (ReportedMessage & { details: string })[] }>(
            'get',
            op,
            '/moderation/messages?limit=50',
          )
        ).items.filter((r) => r.details === `Dossier ${ann.handle}`);
      const items = await queue();
      expect(items.map((r) => r.body).sort()).toEqual(['Insulte', 'Un']);
      expect(items.every((r) => r.senderHandle === null)).toBe(true);
      const insult = items.find((r) => r.body === 'Insulte')!;
      const other = items.find((r) => r.body === 'Un')!;

      const decision = {
        reason: 'HARASSMENT',
        statement: 'Insulte envers un membre.',
      };
      const suspend = `/moderation/messages/${insult.id}/suspend`;
      await w.refused('post', ben, suspend, 403, { ...decision, days: 7 });
      await w.refused('post', op, suspend, 400, decision);
      await w.call('post', op, suspend, 200, { ...decision, days: 7 });
      const account = await w.prisma.user.findUniqueOrThrow({
        where: { id: ann.userId },
        select: { communitySuspendedUntil: true },
      });
      expect(account.communitySuspendedUntil!.getTime()).toBeGreaterThan(
        Date.now() + 6 * DAY_MS,
      );
      // Suspendre ne tranche pas le signalement.
      expect(await queue()).toHaveLength(2);

      await w.call(
        'post',
        op,
        `/moderation/messages/${insult.id}/delete`,
        200,
        decision,
      );
      expect((await w.mailsTo(ann)).at(-1)!.text).toContain(
        'Un de vos messages privés',
      );
      await w.call(
        'post',
        op,
        `/moderation/messages/${other.id}/dismiss`,
        200,
        { statement: 'Aucun manquement dans ce message.' },
      );
      expect(await queue()).toEqual([]);
      // Sans profil, l'auteur lit toujours les deux décisions prises contre lui.
      const mine = await w.call<
        Page<{ action: string; targetType: string; canAppeal: boolean }>
      >('get', ann, '/me/decisions');
      expect(mine.items).toMatchObject([
        { action: 'DELETE', targetType: 'MESSAGE', canAppeal: true },
        { action: 'SUSPEND', targetType: 'USER', canAppeal: true },
      ]);

      // Compte supprimé : plus personne à suspendre, et les copies sont parties.
      await w.app.get(AccountService).deleteAccount(ann.userId, PASSWORD);
      await w.refused('post', op, suspend, 404, { ...decision, days: 7 });
    });

    it('classé sans suite : le message reste, seul l’auteur du signalement est prévenu', async () => {
      const [ann, ben] = await talking();
      const op = await w.operator('op');
      const [message] = (await open(ben, ann)).items;
      await w.call('post', ben, `/messages/${message.id}/report`, 200, {
        reason: 'OTHER',
      });
      const queue = await w.call<{ items: ReportedMessage[] }>(
        'get',
        op,
        '/moderation/messages?limit=50',
      );
      const item = queue.items.find((r) => r.senderHandle === ann.handle)!;
      const before = (await w.mailsTo(ann)).length;
      await w.call('post', op, `/moderation/messages/${item.id}/dismiss`, 200, {
        statement: 'Aucun manquement dans ce message.',
      });
      expect((await open(ben, ann)).items).toHaveLength(1);
      expect(await w.mailsTo(ann)).toHaveLength(before);
      expect((await w.mailsTo(ben)).at(-1)!.text).toContain(
        "n'a pas retenu de manquement",
      );
    });
  });

  describe('données personnelles', () => {
    it('export : mes messages, et ceux reçus que je n’ai pas supprimés', async () => {
      const [ann, ben] = await talking();
      await say(ben, ann, 'Reçu puis supprimé');
      await w.call('delete', ann, route(ben), 204);
      await say(ben, ann, 'Reçu et gardé');
      const data = await w.app.get(CommunityDataService).exportFor(ann.userId);
      expect(data.conversations).toMatchObject([
        {
          with: ben.handle,
          openedByMe: true,
          messages: [
            { sentByMe: true, body: 'Un' },
            { sentByMe: false, body: 'Reçu et gardé' },
          ],
        },
      ]);
      expect(JSON.stringify(data.conversations)).not.toContain(ben.userId);
    });

    it('le départ de l’un efface la conversation pour les deux ; le signalement reste ouvert', async () => {
      const [ann, ben] = await talking();
      const [message] = (await open(ben, ann)).items;
      await w.call('post', ben, `/messages/${message.id}/report`, 200, {
        reason: 'SPAM',
      });
      await w.call('delete', ann, '/profile', 204);
      expect(await stored(ann, ben)).toBe(0);
      expect(await inbox(ben)).toEqual([]);
      const mine = { where: { reporterId: ben.userId } };
      expect(
        await w.prisma.communityMessageReport.findMany(mine),
      ).toMatchObject([
        {
          status: 'OPEN',
          senderId: ann.userId,
          messageId: null,
          body: 'Un',
        },
      ]);
      // Compte supprimé : la copie part avec lui.
      await w.app.get(AccountService).deleteAccount(ann.userId, PASSWORD);
      expect(await w.prisma.communityMessageReport.count(mine)).toBe(0);
    });

    it('suppression du compte : ni conversation ni message ne survivent', async () => {
      const [ann, ben] = await talking();
      await say(ben, ann, 'Deux');
      await w.app.get(AccountService).deleteAccount(ann.userId, PASSWORD);
      expect(
        await w.prisma.communityMessage.count({
          where: { senderId: { in: [ann.userId, ben.userId] } },
        }),
      ).toBe(0);
      expect(await inbox(ben)).toEqual([]);
    });

    it('maintenance : une conversation sans message depuis un an est effacée', async () => {
      const [ann, ben] = await talking();
      const [cleo, dan] = await talking();
      await w.prisma.communityConversation.updateMany({
        where: { members: { some: { userId: ann.userId } } },
        data: { lastMessageAt: new Date(Date.now() - 366 * DAY_MS) },
      });
      const { deleted } = await w.app.get(MaintenanceService).runOnce();
      expect(deleted.communityConversations).toBeGreaterThanOrEqual(1);
      expect(await stored(ann, ben)).toBe(0);
      expect(await stored(cleo, dan)).toBe(1);
    });
  });
});
