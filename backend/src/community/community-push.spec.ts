import { PUSHABLE_KINDS, renderCommunityPush } from './community-push';

const base = {
  groupKey: 'comment:p1',
  handle: 'gecko_lover',
  postId: '3f1b2c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  excerpt: 'Trente degrés.',
};

describe('renderCommunityPush', () => {
  it('a un texte propre à chaque langue, et la publication à ouvrir', () => {
    for (const kind of ['comment', 'reply', 'helpful'] as const) {
      const payloads = ['fr', 'en', 'de', 'es', 'it', 'pt'].map((locale) =>
        renderCommunityPush({ ...base, kind, locale }),
      );
      expect(new Set(payloads.map((p) => p.title)).size).toBe(6);
      for (const p of payloads) {
        expect(p.title).toContain('@gecko_lover');
        expect(p.body).not.toBe('');
        expect(p.data).toMatchObject({
          eventId: 'comment:p1',
          communityPostId: base.postId,
        });
      }
    }
  });

  it('ne fait pas sonner pour un « j’aime » ni pour une décision (déjà envoyée par e-mail)', () => {
    expect(PUSHABLE_KINDS).not.toContain('like');
    expect(PUSHABLE_KINDS).not.toContain('moderation');
  });
});
