import type { PostView } from '../src/community/community.presenter';
import type { MemberView } from '../src/community/community-social.service';
import type { TopicItem } from '../src/community/community-topics.service';
import { CommunityDataService } from '../src/community/community-data.service';
import { AccountService } from '../src/account/account.service';
import { CommunityWorld, Member, PASSWORD } from './utils/community-world';
import type { Page } from './utils/http';

jest.setTimeout(180000);

interface PublicProfile {
  handle: string;
  bio: string | null;
  followerCount: number;
  followingCount: number;
  followedByMe: boolean;
  followsMe: boolean;
  canMessage: boolean;
  animals: { name: string; species: string; photoUrl: string | null }[];
}

interface Topic extends TopicItem {
  postCount: number;
  followerCount: number;
}

/**
 * Réseau social : suivi, fil « Abonnements », thèmes, recherche, mentions, publications enregistrées,
 * profil public. Chaque liste est vérifiée des deux côtés d'un blocage.
 */
describe('Communauté : réseau social (E2E)', () => {
  const w = new CommunityWorld('social');
  let gecko: number;
  let dog: number;

  const profile = (viewer: Member, m: Member) =>
    w.call<PublicProfile>('get', viewer, `/users/${m.handle}`);
  const handles = async (viewer: Member, route: string) =>
    (await w.call<Page<MemberView>>('get', viewer, route)).items.map(
      (m) => m.handle,
    );
  const bodies = async (viewer: Member, route: string) =>
    (await w.call<Page<PostView>>('get', viewer, route)).items.map(
      (p) => p.body,
    );
  const follow = (a: Member, b: Member) =>
    w.call('put', a, `/users/${b.handle}/follow`);
  const block = (a: Member, b: Member) =>
    w.call('put', a, `/blocks/${b.handle}`);

  beforeAll(async () => {
    await w.start();
    const species = (name: string) =>
      w.prisma.speciesProfile.findFirstOrThrow({
        where: { commonNameFr: name },
        select: { speciesId: true },
      });
    gecko = (await species('Gecko léopard')).speciesId;
    dog = (await species('Chien')).speciesId;
  });

  afterAll(() => w.stop());

  // ---------------------------------------------------------------------------
  describe('suivre un membre', () => {
    it('suit, compte, liste et cesse de suivre ; deux fois ne change rien', async () => {
      const [ann, ben] = [await w.member('ann'), await w.member('ben')];
      expect(await follow(ann, ben)).toEqual({ following: true });
      await follow(ann, ben);
      expect(await profile(ann, ben)).toMatchObject({
        followerCount: 1,
        followingCount: 0,
        followedByMe: true,
        followsMe: false,
      });
      expect(await profile(ben, ann)).toMatchObject({
        followingCount: 1,
        followedByMe: false,
        followsMe: true,
      });
      expect(await handles(ann, '/me/following')).toEqual([ben.handle]);
      expect(await handles(ben, '/me/followers')).toEqual([ann.handle]);

      const activity = await w.activity(ben);
      expect(activity).toHaveLength(1);
      expect(activity[0]).toMatchObject({
        kind: 'follow',
        count: 1,
        actor: { handle: ann.handle },
        post: null,
      });
      expect(JSON.stringify(activity)).not.toContain(ann.userId);
      expect(await w.pushesTo(ben)).toHaveLength(0);

      await w.call('delete', ann, `/users/${ben.handle}/follow`);
      await w.call('delete', ann, `/users/${ben.handle}/follow`);
      expect((await profile(ann, ben)).followerCount).toBe(0);
      expect(await w.activity(ben)).toHaveLength(0);
    });

    it('regroupe les nouveaux abonnés et respecte la préférence', async () => {
      const [ann, ben, cleo, dan] = await members('ann', 'ben', 'cleo', 'dan');
      await follow(ben, ann);
      await follow(cleo, ann);
      expect((await w.activity(ann))[0]).toMatchObject({
        kind: 'follow',
        count: 2,
        actor: { handle: cleo.handle },
      });
      await w.call('delete', cleo, `/users/${ann.handle}/follow`);
      expect((await w.activity(ann))[0]).toMatchObject({
        count: 1,
        actor: { handle: ben.handle },
      });
      await w.call('patch', ann, '/profile', 200, { notifyFollows: false });
      await follow(dan, ann);
      expect((await w.activity(ann))[0]).toMatchObject({ count: 1 });
    });

    it('retire un abonné sans le bloquer', async () => {
      const [ann, ben] = await members('ann', 'ben');
      await follow(ben, ann);
      await w.call('delete', ann, `/me/followers/${ben.handle}`, 204);
      expect(await handles(ann, '/me/followers')).toEqual([]);
      expect((await profile(ben, ann)).followedByMe).toBe(false);
      await follow(ben, ann);
    });

    it('refuse soi-même, un inconnu, un compte sans profil', async () => {
      const ann = await w.member('ann');
      const visitor = await w.member('visitor', { profile: false });
      expect(
        await w.refused('put', ann, `/users/${ann.handle}/follow`, 400),
      ).toBe('COMMUNITY_CANNOT_FOLLOW_SELF');
      await w.refused('put', ann, '/users/personne_ici/follow', 404);
      expect(
        await w.refused('put', visitor, `/users/${ann.handle}/follow`, 403),
      ).toBe('COMMUNITY_PROFILE_REQUIRED');
    });

    it('un blocage rompt le suivi dans les deux sens, et le lever ne le rétablit pas', async () => {
      const [ann, ben] = await members('ann', 'ben');
      await follow(ann, ben);
      await follow(ben, ann);
      await block(ann, ben);
      for (const [a, b] of [
        [ann, ben],
        [ben, ann],
      ]) {
        await w.refused('put', a, `/users/${b.handle}/follow`, 404);
        expect(await handles(a, '/me/followers')).toEqual([]);
        expect(await handles(a, '/me/following')).toEqual([]);
        expect(await w.activity(a)).toHaveLength(0);
      }
      await w.call('delete', ann, `/blocks/${ben.handle}`);
      expect(await profile(ann, ben)).toMatchObject({
        followedByMe: false,
        followsMe: false,
      });
    });

    it('courses : dix suivis simultanés font une ligne ; un blocage simultané l’emporte', async () => {
      const [ann, ben] = await members('ann', 'ben');
      await Promise.all(Array.from({ length: 10 }, () => follow(ann, ben)));
      expect((await profile(ann, ben)).followerCount).toBe(1);
      expect((await w.activity(ben))[0].count).toBe(1);

      for (let i = 0; i < 5; i++) {
        const [cleo, dan] = await members('cleo', 'dan');
        await Promise.all([
          w
            .http()
            .put(`/community/users/${dan.handle}/follow`)
            .set('Authorization', `Bearer ${cleo.token}`),
          block(dan, cleo),
        ]);
        const left = await w.prisma.communityFollow.count({
          where: { followedId: dan.userId },
        });
        expect(left).toBe(0);
      }
    });

    it('pagine sans doublon ni trou, et refuse un curseur illisible', async () => {
      const ann = await w.member('ann');
      const fans = await members('fa', 'fb', 'fc', 'fd', 'fe');
      for (const f of fans) await follow(f, ann);
      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const page: Page<MemberView> = await w.call(
          'get',
          ann,
          `/me/followers?limit=2${cursor ? `&cursor=${cursor}` : ''}`,
        );
        seen.push(...page.items.map((m) => m.handle));
        cursor = page.nextCursor;
      } while (cursor);
      expect(seen).toEqual(fans.map((f) => f.handle).reverse());
      expect(await w.refused('get', ann, '/me/followers?cursor=xx', 400)).toBe(
        'INVALID_CURSOR',
      );
    });
  });

  // ---------------------------------------------------------------------------
  describe('fil « Abonnements » et thèmes', () => {
    it('réunit membres et thèmes suivis, du plus récent au plus ancien', async () => {
      const [ann, ben, cleo, dan] = await members('ann', 'ben', 'cleo', 'dan');
      await w.question(ben, 'De Ben, sans thème.');
      await w.question(cleo, 'De Cléo, sur le gecko.', { speciesId: gecko });
      await w.question(dan, 'De Dan, ailleurs.');
      expect(await bodies(ann, '/posts?scope=following')).toEqual([]);
      await follow(ann, ben);
      await w.call('put', ann, `/topics/${gecko}/follow`);
      await w.question(ben, 'De Ben, sur le gecko.', { speciesId: gecko });
      const feed = await bodies(ann, '/posts?scope=following&limit=50');
      expect(feed.filter((b) => b.startsWith('De '))).toEqual([
        'De Ben, sur le gecko.',
        'De Cléo, sur le gecko.',
        'De Ben, sans thème.',
      ]);
      await block(ann, cleo);
      expect(await bodies(ann, '/posts?scope=following')).not.toContain(
        'De Cléo, sur le gecko.',
      );
    });

    it('déduit le thème de l’animal montré, qui l’emporte sur le thème choisi', async () => {
      const ann = await w.member('ann');
      const animalId = await w.animal(ann, 'Zelda', gecko);
      const p = await w.photo(ann, 'Zelda ce matin.', {
        animalId,
        speciesId: dog,
      });
      expect(p.topic).toMatchObject({
        speciesId: gecko,
        species: 'Gecko léopard',
      });
      expect(p.speciesCategory).toBe('REPTILE');
      await w.refused('post', ann, '/posts', 404, {
        type: 'QUESTION',
        body: 'Thème inconnu.',
        speciesId: 2_000_000_000,
      });
    });

    it('page de thème : compteurs, fil, suivi ; sans les publications bloquées', async () => {
      const [ann, ben] = await members('ann', 'ben');
      const before = await w.call<Topic>('get', ann, `/topics/${dog}`);
      expect(before).toMatchObject({ species: 'Chien', followedByMe: false });
      await w.question(ben, 'Une question de chien.', { speciesId: dog });
      await w.call('put', ann, `/topics/${dog}/follow`);
      await w.call('put', ann, `/topics/${dog}/follow`);
      const after = await w.call<Topic>('get', ann, `/topics/${dog}`);
      expect(after).toMatchObject({
        postCount: before.postCount + 1,
        followerCount: before.followerCount + 1,
        followedByMe: true,
      });
      expect(await bodies(ann, `/posts?speciesId=${dog}`)).toContain(
        'Une question de chien.',
      );
      const mine = await w.call<{ items: TopicItem[] }>(
        'get',
        ann,
        '/me/topics',
      );
      expect(mine.items.map((t) => t.speciesId)).toEqual([dog]);
      await block(ben, ann);
      expect(
        (await w.call<Topic>('get', ann, `/topics/${dog}`)).postCount,
      ).toBe(before.postCount);
      await w.call('delete', ann, `/topics/${dog}/follow`);
      expect(
        (await w.call<Topic>('get', ann, `/topics/${dog}`)).followedByMe,
      ).toBe(false);
      await w.refused('get', ann, '/topics/2000000000', 404);
      await w.refused('put', ann, '/topics/2000000000/follow', 404);
      await w.refused('get', ann, '/topics/chien', 400);
    });

    it('propose des membres actifs et les espèces de mes animaux, sans ceux que je suis ou bloque', async () => {
      const [ann, ben, cleo, dan] = await members('ann', 'ben', 'cleo', 'dan');
      await w.animal(ann, 'Rex', dog);
      for (const m of [ben, cleo, dan]) await w.question(m, 'Une question.');
      type Suggestions = { members: MemberView[]; topics: TopicItem[] };
      const read = () => w.call<Suggestions>('get', ann, '/suggestions');
      const first = await read();
      expect(first.members.slice(0, 3).map((m) => m.handle)).toEqual([
        dan.handle,
        cleo.handle,
        ben.handle,
      ]);
      expect(first.topics[0].speciesId).toBe(dog);
      await follow(ann, dan);
      await block(cleo, ann);
      await w.call('put', ann, `/topics/${dog}/follow`);
      const second = await read();
      const names = second.members.map((m) => m.handle);
      expect(names[0]).toBe(ben.handle);
      for (const m of [ann, cleo, dan]) expect(names).not.toContain(m.handle);
      expect(second.topics.map((t) => t.speciesId)).not.toContain(dog);
    });
  });

  // ---------------------------------------------------------------------------
  describe('recherche', () => {
    it('trouve un membre par un morceau de pseudo, sans les bloqués, par pages', async () => {
      const [ann, ...lea] = await members('ann', 'zleaa', 'zleab', 'zleac');
      const first = await w.call<Page<MemberView>>(
        'get',
        ann,
        '/search/members?q=@ZLEA&limit=2',
      );
      expect(first.items).toHaveLength(2);
      const rest = await handles(
        ann,
        `/search/members?q=zlea&limit=50&cursor=${first.nextCursor}`,
      );
      const all = [...first.items.map((m) => m.handle), ...rest];
      for (const m of lea) expect(all).toContain(m.handle);
      expect(all).toEqual([...all].sort());
      await block(lea[0], ann);
      expect(await handles(ann, `/search/members?q=${lea[0].handle}`)).toEqual(
        [],
      );
      // « _ » et « % » se cherchent tels quels.
      expect(await handles(ann, '/search/members?q=%25%25')).toEqual([]);
      await w.refused('get', ann, '/search/members?q=a', 400);
    });

    it('trouve un thème au pluriel et dans une autre langue', async () => {
      const ann = await w.member('ann');
      const ids = async (q: string) =>
        (
          await w.call<{ items: TopicItem[] }>('get', ann, `/topics?q=${q}`)
        ).items.map((t) => t.speciesId);
      expect(await ids('chiens')).toContain(dog);
      expect(await ids('leopard%20gecko')).toContain(gecko);
    });

    it('un mot-clé se cherche avec son dièse, le nom du thème aussi', async () => {
      const ann = await w.member('ann');
      await w.question(ann, 'Première mue #mue_facile', { speciesId: gecko });
      expect(await bodies(ann, '/posts?q=%23mue_facile')).toEqual([
        'Première mue #mue_facile',
      ]);
      expect(await bodies(ann, '/posts?q=%23mue_facile%20gecko')).toHaveLength(
        1,
      );
    });
  });

  // ---------------------------------------------------------------------------
  describe('mentions', () => {
    it('prévient les membres cités, une fois, et ne lie que des profils visibles', async () => {
      const [ann, ben, cleo] = await members('ann', 'ben', 'cleo');
      await w.call('patch', ben, '/profile', 200, { notifyPush: true });
      const p = await w.question(
        ann,
        `Un avis, @${ben.handle.toUpperCase()} ? Et @${cleo.handle}, @inconnu_total.`,
      );
      expect([...p.mentions].sort()).toEqual([ben.handle, cleo.handle].sort());
      expect(await w.activity(ben)).toMatchObject([
        { kind: 'mention', count: 1, actor: { handle: ann.handle } },
      ]);
      expect((await w.pushesTo(ben)).map((x) => x.title)).toEqual([
        `@${ann.handle} vous a mentionné`,
      ]);
      expect(await w.pushesTo(cleo)).toHaveLength(0);

      // Corriger le texte ne prévient que les nouveaux.
      const dan = await w.member('dan');
      await w.call('patch', ann, `/posts/${p.id}`, 200, {
        body: `Un avis, @${ben.handle} ou @${dan.handle} ?`,
      });
      expect(await w.activity(ben)).toHaveLength(1);
      expect(await w.activity(dan)).toMatchObject([{ kind: 'mention' }]);
    });

    it('ne prévient ni un membre bloqué, ni deux fois pour la même réponse, ni contre son gré', async () => {
      const [ann, ben, cleo, dan] = await members('ann', 'ben', 'cleo', 'dan');
      const q = await w.question(ann, 'Quel substrat ?');
      // Ben ne voit pas Ann : une mention dans sa publication ne le concerne pas.
      await block(ben, ann);
      await w.call('patch', dan, '/profile', 200, { notifyMentions: false });
      await w.reply(
        cleo,
        q.id,
        `@${ann.handle} comme @${ben.handle} et @${dan.handle}`,
      );
      expect(await w.activity(ben)).toHaveLength(0);
      expect(await w.activity(dan)).toHaveLength(0);
      expect((await w.activity(ann)).map((a) => a.kind)).toEqual(['comment']);
      // Le lien vers un membre bloqué n'est pas proposé à son lecteur.
      const page = await w.call<Page<{ mentions: string[] }>>(
        'get',
        ann,
        `/posts/${q.id}/comments`,
      );
      expect(page.items[0].mentions).not.toContain(ben.handle);
      expect(page.items[0].mentions).toContain(dan.handle);
    });

    it('plafonne les mentions d’un texte', async () => {
      const ann = await w.member('ann');
      const body = Array.from({ length: 6 }, (_, i) => `@membre_${i}`).join(
        ' ',
      );
      expect(
        await w.refused('post', ann, '/posts', 400, { type: 'QUESTION', body }),
      ).toBe('COMMUNITY_TOO_MANY_MENTIONS');
    });
  });

  // ---------------------------------------------------------------------------
  describe('publications enregistrées', () => {
    it('garde une liste privée, sans les publications devenues invisibles', async () => {
      const [ann, ben] = await members('ann', 'ben');
      const one = await w.question(ben, 'À relire un.');
      const two = await w.question(ben, 'À relire deux.');
      for (const p of [one, two, one]) {
        await w.call('put', ann, `/posts/${p.id}/save`);
      }
      const saved = await w.call<Page<PostView>>('get', ann, '/me/saved');
      expect(saved.items.map((p) => p.body)).toEqual([
        'À relire deux.',
        'À relire un.',
      ]);
      expect(saved.items[0].savedByMe).toBe(true);
      // Ni l'auteur ni personne d'autre n'en sait rien.
      expect(await w.activity(ben)).toHaveLength(0);
      expect(
        (await w.call<PostView>('get', ben, `/posts/${one.id}`)).savedByMe,
      ).toBe(false);
      await w.call('delete', ann, `/posts/${two.id}/save`);
      expect(await bodies(ann, '/me/saved')).toEqual(['À relire un.']);
      await block(ben, ann);
      expect(await bodies(ann, '/me/saved')).toEqual([]);
      await w.refused('put', ann, `/posts/${two.id}/save`, 404);
    });
  });

  // ---------------------------------------------------------------------------
  describe('profil public', () => {
    it('montre présentation et animaux choisis, jamais le carnet', async () => {
      const [ann, ben] = await members('ann', 'ben');
      const zelda = await w.animal(ann, 'Zelda', gecko);
      const rex = await w.animal(ann, 'Rex', dog);
      await w.prisma.animal.update({
        where: { id: rex },
        data: { photos: ['https://prive.example/carnet.jpg'] },
      });
      await w.photo(ann, 'Zelda au soleil', { animalId: zelda });
      const mine = await w.call<{ bio: string }>(
        'patch',
        ann,
        '/profile',
        200,
        {
          bio: '  Deux geckos\n et un chien  ',
          shownAnimalIds: [rex, zelda],
        },
      );
      expect(mine.bio).toBe('Deux geckos et un chien');
      const seen = await profile(ben, ann);
      expect(seen.bio).toBe('Deux geckos et un chien');
      expect(seen.animals).toMatchObject([
        { name: 'Rex', species: 'Chien', photoUrl: null },
        { name: 'Zelda', species: 'Gecko léopard' },
      ]);
      expect(seen.animals[1].photoUrl).toContain('/community/media/');
      const raw = JSON.stringify(seen);
      for (const secret of ['prive.example', rex, zelda, ann.userId, ann.email])
        expect(raw).not.toContain(secret);

      const grid = await w.call<Page<PostView>>(
        'get',
        ben,
        `/users/${ann.handle}/posts?type=PHOTO`,
      );
      expect(grid.items).toHaveLength(1);

      await w.call('patch', ann, '/profile', 200, {
        bio: null,
        shownAnimalIds: [],
      });
      expect(await profile(ben, ann)).toMatchObject({ bio: null, animals: [] });
    });

    it('refuse l’animal d’un autre, un texte trop long, un lien d’un compte récent', async () => {
      const [ann, ben] = await members('ann', 'ben');
      const rex = await w.animal(ben, 'Rex', dog);
      await w.refused('patch', ann, '/profile', 404, { shownAnimalIds: [rex] });
      await w.refused('patch', ann, '/profile', 400, { bio: 'a'.repeat(161) });
      const young = await w.member('young', { ageDays: 1 });
      expect(
        await w.refused('patch', young, '/profile', 400, {
          bio: 'Voir promo.com',
        }),
      ).toBe('COMMUNITY_LINKS_NOT_ALLOWED');
    });

    it('un opérateur retire une présentation : décision motivée, e-mail, recours', async () => {
      const [ann, ben] = await members('ann', 'ben');
      const op = await w.operator('op');
      await w.call('patch', ann, '/profile', 200, { bio: 'Texte déplacé.' });
      await w.call('post', ben, `/users/${ann.handle}/report`, 200, {
        reason: 'HATE',
      });
      const queue = await w.call<{ items: { handle: string; bio: string }[] }>(
        'get',
        op,
        '/moderation/members?limit=50',
      );
      expect(queue.items.find((m) => m.handle === ann.handle)?.bio).toBe(
        'Texte déplacé.',
      );
      const route = `/moderation/users/${ann.handle}/bio/remove`;
      const dto = {
        reason: 'HATE',
        statement: 'Propos contraires aux règles.',
      };
      await w.refused('post', ben, route, 403, dto);
      await w.call('post', op, route, 200, dto);
      await w.refused('post', op, route, 404, dto);
      expect((await profile(ben, ann)).bio).toBeNull();
      const mail = (await w.mailsTo(ann)).at(-1)!;
      expect(mail.text).toContain('Votre présentation a été retirée');
      expect(mail.text).toContain('Texte déplacé.');
      const decisions = await w.call<
        Page<{ id: string; targetType: string; targetId: string | null }>
      >('get', ann, '/me/decisions');
      expect(decisions.items[0]).toMatchObject({
        targetType: 'BIO',
        targetId: null,
      });
      await w.call(
        'post',
        ann,
        `/me/decisions/${decisions.items[0].id}/appeal`,
        201,
        { text: 'Je conteste ce retrait, le texte était anodin.' },
      );
      await w.call(
        'post',
        await w.operator('op2'),
        `/moderation/appeals/${decisions.items[0].id}/resolve`,
        200,
        { outcome: 'REVERSED', statement: 'Le texte ne posait pas problème.' },
      );
    });
  });

  // ---------------------------------------------------------------------------
  describe('données personnelles', () => {
    it('export, départ puis suppression du compte couvrent les nouvelles tables', async () => {
      const [ann, ben] = await members('ann', 'ben');
      const rex = await w.animal(ann, 'Rex', dog);
      const p = await w.question(ben, 'Une question.');
      const fill = async () => {
        await follow(ann, ben);
        await follow(ben, ann);
        await w.call('put', ann, `/topics/${dog}/follow`);
        await w.call('put', ann, `/posts/${p.id}/save`);
        await w.call('patch', ann, '/profile', 200, {
          bio: 'Bonjour',
          shownAnimalIds: [rex],
        });
      };
      await fill();
      const data = await w.app.get(CommunityDataService).exportFor(ann.userId);
      expect(data).toMatchObject({
        profile: { bio: 'Bonjour', messagePolicy: 'EVERYONE' },
        following: [{ handle: ben.handle }],
        followers: [{ handle: ben.handle }],
        topicsFollowed: [{ speciesId: dog }],
        savedPosts: [{ postId: p.id }],
        shownAnimalIds: [rex],
      });
      expect(JSON.stringify(data)).not.toContain(ben.userId);

      const rows = async () => {
        const mine = { where: { userId: ann.userId } };
        const counts = await Promise.all([
          w.prisma.communityFollow.count({
            where: {
              OR: [{ followerId: ann.userId }, { followedId: ann.userId }],
            },
          }),
          w.prisma.communityTopicFollow.count(mine),
          w.prisma.communitySavedPost.count(mine),
          w.prisma.communityShownAnimal.count(mine),
        ]);
        return counts;
      };
      expect(await rows()).toEqual([2, 1, 1, 1]);
      await w.call('delete', ann, '/profile', 204);
      expect(await rows()).toEqual([0, 0, 0, 0]);
      // Revenir ne rétablit rien.
      await w.join(ann);
      expect((await profile(ben, ann)).followerCount).toBe(0);

      await fill();
      await w.app.get(AccountService).deleteAccount(ann.userId, PASSWORD);
      expect(await rows()).toEqual([0, 0, 0, 0]);
      expect((await profile(ben, ben)).followerCount).toBe(0);
    });
  });

  it('volet fermé : chaque nouvelle route répond 404', async () => {
    const ann = await w.member('ann');
    process.env.COMMUNITY_ENABLED = 'false';
    try {
      for (const route of [
        '/me/followers',
        '/me/following',
        '/me/saved',
        '/me/topics',
        '/suggestions',
        '/search/members?q=ann',
        '/topics?q=chien',
        `/topics/${dog}`,
        '/messages',
        '/messages/unread',
        `/messages/with/${ann.handle}`,
      ]) {
        await w.refused('get', ann, route, 404);
      }
    } finally {
      process.env.COMMUNITY_ENABLED = 'true';
    }
  });

  function members(...names: string[]): Promise<Member[]> {
    return names.reduce<Promise<Member[]>>(
      async (all, name) => [...(await all), await w.member(name)],
      Promise.resolve([]),
    );
  }
});
