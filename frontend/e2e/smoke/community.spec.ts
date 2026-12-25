import path from 'node:path';
import {
  COMMUNITY_MEDIA_PREFIX,
  communityPost,
  expect,
  fixture,
  runAxe,
  signIn,
  signInAsGuest,
  test,
  type MockAnimal,
  type MockApi,
} from '../support/test';

/**
 * Communauté (phase 2, interface) face à l'API simulée : ouverture conditionnelle, fil →
 * publication → réponse → signalement, création d'une publication photo, états d'un invité.
 */

const QUESTION_ID = '30000000-0000-4000-8000-000000000001';
const PHOTO_ID = '30000000-0000-4000-8000-000000000002';
const HOSTILE = 'Mue difficile ? <script>alert(1)</script> voir https://promo.example/gecko';

const GECKO = { speciesId: 2445, species: 'Gecko léopard', scientificName: 'Eublepharis macularius', category: 'REPTILE' };

function seed(api: MockApi) {
  api.community.enabled = true;
  api.community.posts = [
    communityPost({
      id: QUESTION_ID,
      type: 'QUESTION',
      body: `${HOSTILE}\nMon gecko léopard garde des lambeaux de peau aux doigts depuis 3 jours.`,
      speciesCategory: 'REPTILE',
      author: { handle: 'gecko.lea', avatarUrl: null },
      topic: GECKO,
      mentions: ['moka_le_chat'],
      animal: { name: 'Pixel', species: 'Gecko léopard', scientificName: 'Eublepharis macularius' },
      likeCount: 4,
      commentCount: 0,
    }),
    communityPost({
      id: PHOTO_ID,
      type: 'PHOTO',
      body: 'Sieste au soleil après le bain.',
      speciesCategory: 'MAMMAL',
      author: { handle: 'moka_le_chat', avatarUrl: null },
      media: [{ id: 'm1', url: `${COMMUNITY_MEDIA_PREFIX}m1.webp`, width: 480, height: 320 }],
      likeCount: 12,
      commentCount: 3,
      createdAt: new Date(Date.now() - 26 * 3600_000).toISOString(),
    }),
  ];
}

async function expectNoSeriousA11y(page: import('@playwright/test').Page) {
  const violations = await runAxe(page);
  const blocking = violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(blocking, 'violations axe sérieuses ou critiques').toEqual([]);
}

test.describe('Communauté', () => {
  test('volet fermé côté serveur (404) : « Bientôt », sans lien mort', async ({ page, api }) => {
    await signIn(page);
    api.animals = [fixture<MockAnimal>('animal')];
    await page.goto('/mes-animaux');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect.poll(() => api.callsTo('GET', '/community/rules').length).toBeGreaterThan(0);
    await expect(page.getByRole('link', { name: /Communauté/ })).toHaveCount(0);
    await expect(page.locator('[data-soon]').first()).toContainText('Bientôt');

    // Accès direct : annonce, aucune page vide ni erreur.
    await page.goto('/communaute');
    await expect(page.getByRole('heading', { level: 1, name: 'La communauté ouvre bientôt' })).toBeVisible();
    await expectNoSeriousA11y(page);
  });

  test('fil → publication → réponse → signalement', async ({ page, api }) => {
    await signIn(page);
    seed(api);
    await page.goto('/mes-animaux');
    // L'API répond : la destination devient un lien.
    const tab = page.getByRole('link', { name: 'Communauté' }).filter({ visible: true });
    await expect(tab).toHaveCount(1);
    await tab.click();

    await expect(page).toHaveURL(/\/communaute$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Communauté' })).toBeVisible();
    const feed = page.getByRole('list', { name: 'Publications récentes' });
    await expect(feed.getByRole('article')).toHaveCount(2);
    // Texte brut : la balise reste du texte, l'adresse n'est pas un lien.
    await expect(feed).toContainText('<script>alert(1)</script>');
    await expect(feed.locator('a[href*="promo.example"]')).toHaveCount(0);
    // Photo d'un membre, servie par l'origine des médias autorisée (aucune violation CSP).
    await expect(feed.getByRole('img', { name: /Sieste au soleil/ })).toBeVisible();
    await expectNoSeriousA11y(page);

    // Filtre « Questions » : reflété dans l'URL.
    await page.getByRole('button', { name: 'Questions' }).click();
    await expect(page).toHaveURL(/type=questions/);
    await expect(feed.getByRole('article')).toHaveCount(1);

    // Détail.
    await feed.getByRole('link', { name: /ouvrir la publication/ }).first().click();
    await expect(page).toHaveURL(new RegExp(`/communaute/publication/${QUESTION_ID}$`));
    await expect(page.getByRole('heading', { level: 1, name: /@gecko\.lea/ })).toBeVisible();
    await expect(page.getByText('Pixel', { exact: true })).toBeVisible();
    await expectNoSeriousA11y(page);

    // Réponse.
    await page.getByLabel('Votre réponse à la question').fill('Un bain tiède de 10 minutes aide souvent. Si ça persiste, vétérinaire.');
    await page.getByRole('button', { name: 'Répondre', exact: true }).click();
    const replies = page.getByRole('region', { name: /réponse à la question/ });
    await expect(replies).toContainText('Un bain tiède de 10 minutes');
    const posted = api.callsTo('POST', `/community/posts/${QUESTION_ID}/comments`);
    expect(posted).toHaveLength(1);
    expect(posted[0].body).toEqual({ body: 'Un bain tiède de 10 minutes aide souvent. Si ça persiste, vétérinaire.' });

    // « J'aime ».
    const like = page.getByRole('button', { name: /J'aime/ });
    await like.click();
    await expect(like).toHaveAttribute('aria-pressed', 'true');

    // Signalement : modale, liste fermée des motifs.
    await page.getByRole('button', { name: 'Signaler cette publication' }).click();
    const dialog = page.getByRole('dialog', { name: 'Signaler cette publication' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Envoyer le signalement' }).click();
    await expect(dialog.getByRole('alert')).toContainText('Choisissez le motif le plus proche.');
    await dialog.getByRole('radio', { name: /Conseil dangereux/ }).check();
    await dialog.getByLabel('Précisions (facultatif)').fill('Recommande de retirer la peau à la pince.');
    await expectNoSeriousA11y(page);
    await dialog.getByRole('button', { name: 'Envoyer le signalement' }).click();
    await expect(dialog.getByRole('status')).toContainText('Signalement envoyé');
    const reports = api.callsTo('POST', `/community/posts/${QUESTION_ID}/report`);
    expect(reports).toHaveLength(1);
    expect(reports[0].body).toEqual({ reason: 'DANGEROUS_ADVICE', details: 'Recommande de retirer la peau à la pince.' });
    await dialog.getByRole('button', { name: 'Fermer' }).first().click();
    await expect(dialog).toBeHidden();
  });

  test('publication photo : compression, envoi, animal lié (nom et espèce seulement)', async ({ page, api }) => {
    await signIn(page);
    seed(api);
    api.animals = [fixture<MockAnimal>('animal')];
    await page.goto('/communaute/nouvelle');
    await expect(page.getByRole('heading', { level: 1, name: 'Nouvelle publication' })).toBeVisible();

    // Photo obligatoire pour une publication photo.
    await page.getByRole('button', { name: 'Publier', exact: true }).click();
    await expect(page.getByText('Ajoutez au moins une photo')).toBeVisible();

    const photo = path.join(__dirname, '..', '..', 'public', 'images', 'animals', 'bearded-dragon-480.webp');
    await page.locator('input[type="file"]').setInputFiles(photo);
    await expect(page.getByRole('img', { name: 'Aperçu de la photo 1' })).toBeVisible();

    await page.getByRole('textbox', { name: 'Légende' }).fill('Kaa a mué cette nuit.');
    // Texte alternatif facultatif, un champ par photo (libellé simple avec une seule photo).
    await expect(page.getByText("les lecteurs d'écran le lisent aux personnes malvoyantes")).toBeVisible();
    await page.getByRole('textbox', { name: 'Décrire la photo' }).fill('  Un dragon barbu orange sur une pierre chaude ');
    await page.getByLabel('Montrer un de mes animaux').selectOption({ index: 1 });
    await expect(page.getByText('Son carnet de santé, ses soins et ses rendez-vous restent privés.')).toBeVisible();
    await expectNoSeriousA11y(page);

    await page.getByRole('button', { name: 'Publier', exact: true }).click();
    await expect(page).toHaveURL(/\/communaute\/publication\/10000000-/);
    await expect(page.getByText('Kaa a mué cette nuit.')).toBeVisible();

    const uploads = api.callsTo('POST', '/community/media');
    expect(uploads).toHaveLength(1);
    // Multipart, champ « file », photo ré-encodée en JPEG par le navigateur.
    expect(String(uploads[0].headers['content-type'])).toContain('multipart/form-data');
    expect(String(uploads[0].body)).toContain('name="file"; filename="photo.jpg"');
    expect(String(uploads[0].body)).toContain('Content-Type: image/jpeg');
    const created = api.callsTo('POST', '/community/posts')[0].body as Record<string, unknown>;
    expect(created).toMatchObject({ type: 'PHOTO', body: 'Kaa a mué cette nuit.', animalId: 'animal-e2e-1' });
    expect(created.mediaIds).toHaveLength(1);
    expect(created.mediaAlts).toEqual(['Un dragon barbu orange sur une pierre chaude']);
    // Le détail utilise la description de l'auteur comme texte alternatif de l'image.
    await expect(page.getByRole('img', { name: 'Un dragon barbu orange sur une pierre chaude' })).toBeVisible();
  });

  test('publication photo sans description : champ facultatif, aucun texte alternatif envoyé', async ({ page, api }) => {
    await signIn(page);
    seed(api);
    await page.goto('/communaute/nouvelle');
    const photo = path.join(__dirname, '..', '..', 'public', 'images', 'animals', 'bearded-dragon-480.webp');
    await page.locator('input[type="file"]').setInputFiles(photo);
    await expect(page.getByRole('textbox', { name: 'Décrire la photo' })).toBeVisible();
    await page.getByRole('button', { name: 'Publier', exact: true }).click();
    await expect(page).toHaveURL(/\/communaute\/publication\/10000000-/);
    const created = api.callsTo('POST', '/community/posts')[0].body as Record<string, unknown>;
    expect(created).not.toHaveProperty('mediaAlts');
  });

  test('fil : la description de l’auteur sert de texte alternatif, sinon la légende', async ({ page, api }) => {
    await signIn(page);
    seed(api);
    api.community.posts[1].media = [
      { id: 'm1', url: `${COMMUNITY_MEDIA_PREFIX}m1.webp`, width: 480, height: 320, alt: 'Un chat roux endormi sur un rebord de fenêtre' },
    ];
    await page.goto('/communaute');
    await expect(page.getByRole('img', { name: 'Un chat roux endormi sur un rebord de fenêtre' })).toBeVisible();
    api.community.posts[1].media[0].alt = null;
    await page.reload();
    await expect(page.getByRole('img', { name: 'Sieste au soleil après le bain.' })).toBeVisible();
  });

  test('suspension sans profil : la date de fin vient du profil, pas d’un message d’erreur', async ({ page, api }) => {
    await signIn(page);
    seed(api);
    api.community.me = {
      ...api.community.me,
      profile: null,
      canPublish: false,
      reasons: ['COMMUNITY_PROFILE_REQUIRED', 'COMMUNITY_SUSPENDED'],
      suspendedUntil: '2031-11-02T10:00:00.000Z',
    };
    await page.goto('/communaute/profil');
    await expect(page.getByText('Droit de publier suspendu')).toBeVisible();
    await expect(page.getByText(/jusqu'au 2 nov\. 2031/)).toBeVisible();
    // Aucun appel d'activation : la date n'a pas besoin d'un refus de l'API.
    expect(api.callsTo('POST', '/community/profile')).toHaveLength(0);
    // Sans date annoncée : texte propre au compte, jamais le message brut de l'API.
    api.community.me = { ...api.community.me, suspendedUntil: null };
    await page.reload();
    await expect(page.getByText('même après un départ de la communauté')).toBeVisible();
  });

  test('décision sur un contenu supprimé : nature du contenu, sans lien ni extrait', async ({ page, api }) => {
    await signIn(page);
    seed(api);
    api.community.decisions = [
      {
        id: 'dec-1',
        action: 'DELETE',
        targetType: 'POST',
        targetId: null,
        target: { type: 'POST', exists: false },
        reason: 'SPAM',
        statement: 'Publicité répétée après avertissement.',
        automated: false,
        suspendedUntil: null,
        createdAt: '2026-10-02T09:00:00.000Z',
        appealStatus: 'NONE',
        appealDeadline: '2027-04-03T09:00:00.000Z',
        canAppeal: true,
        appealStatement: null,
        appealResolvedAt: null,
      },
    ];
    await page.goto('/communaute/decisions/dec-1');
    await expect(page.getByRole('heading', { level: 1, name: 'Publication supprimée' })).toBeVisible();
    await expect(page.getByText('Contenu concerné')).toBeVisible();
    await expect(page.getByText("Contenu supprimé. Il n'est plus affiché.")).toBeVisible();
    await expect(page.getByRole('link', { name: 'Voir le contenu concerné' })).toHaveCount(0);
    await expectNoSeriousA11y(page);
  });

  test('photo HEIC illisible : refus clair, rien n’est envoyé', async ({ page, api }) => {
    await signIn(page);
    seed(api);
    await page.goto('/communaute/nouvelle');
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic'), Buffer.alloc(64)]);
    await page.locator('input[type="file"]').setInputFiles({ name: 'IMG_4242.HEIC', mimeType: 'image/heic', buffer: heic });
    await expect(page.getByText(/IMG_4242\.HEIC\u00a0: ce format HEIC ne peut pas être lu/)).toBeVisible();
    expect(api.callsTo('POST', '/community/media')).toHaveLength(0);
  });

  test('invité : lecture du fil, invitation à créer un compte pour publier', async ({ page, api }) => {
    await signInAsGuest(page);
    seed(api);
    await page.goto('/communaute');
    await expect(page.getByRole('heading', { level: 1, name: 'Communauté' })).toBeVisible();
    await expect(page.getByText('Un compte pour participer').first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Créer mon compte' }).first()).toHaveAttribute('href', '/sauvegarder?next=%2Fcommunaute');
    // Pas de « j'aime » cliquable en invité.
    await expect(page.getByRole('button', { name: /J'aime/ })).toHaveCount(0);

    await page.goto('/communaute/nouvelle');
    await expect(page.getByText('Un compte pour participer')).toBeVisible();
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
  });

  test('sans session : invitation à créer un compte', async ({ page, api }) => {
    api.community.enabled = true;
    await page.goto('/communaute');
    await expect(page.getByRole('heading', { level: 1, name: 'Des passionnés vous attendent' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Créer un compte gratuit' })).toHaveAttribute('href', '/register?next=%2Fcommunaute');
  });

  test('recherche dans le fil : résultats, puis rien, puis retour au fil', async ({ page, api }) => {
    await signIn(page);
    seed(api);
    await page.goto('/communaute');
    const feed = page.getByRole('list', { name: 'Publications récentes' });
    await expect(feed.getByRole('article')).toHaveCount(2);
    const field = page.getByRole('searchbox', { name: 'Rechercher dans le fil' });
    // Téléphone : la recherche est repliée derrière son bouton.
    if (!(await field.isVisible())) await page.getByRole('button', { name: 'Rechercher', exact: true }).click();
    await field.fill('sieste');
    await field.press('Enter');
    await expect(page).toHaveURL(/q=sieste/);
    await expect(feed.getByRole('article')).toHaveCount(1);
    await expectNoSeriousA11y(page);
    await field.fill('axolotl');
    await field.press('Enter');
    await expect(page.getByRole('heading', { name: 'Rien pour « axolotl »' })).toBeVisible();
    await page.getByRole('button', { name: 'Voir tout le fil' }).click();
    await expect(feed.getByRole('article')).toHaveCount(2);
  });

  test('activité : pastille, ligne ouverte sur la publication, tout est lu', async ({ page, api }) => {
    await signIn(page);
    seed(api);
    const row = {
      kind: 'comment',
      count: 1,
      read: false,
      at: new Date().toISOString(),
      actor: { handle: 'gecko.lea', avatarUrl: null },
      commentId: null,
      excerpt: 'Quelle belle photo.',
      decision: null,
    };
    api.community.activity = [
      { ...row, id: 'a1', post: { id: PHOTO_ID, type: 'PHOTO', excerpt: 'Sieste au soleil', imageUrl: null } },
      { ...row, id: 'a2', kind: 'like', count: 3, excerpt: null, post: { id: QUESTION_ID, type: 'QUESTION', excerpt: 'Mue difficile', imageUrl: null } },
    ];
    await page.goto('/communaute');
    const nav = page.getByRole('navigation', { name: 'Pages de la communauté' });
    await nav.getByRole('link', { name: 'Activité 2 nouveautés à lire' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Activité' })).toBeVisible();
    const list = page.getByRole('list', { name: 'Activité récente' });
    await expect(list.getByRole('link')).toHaveCount(2);
    await expect(list).toContainText('@gecko.lea et 2 autres personnes aiment votre publication');
    await expectNoSeriousA11y(page);

    await list.getByRole('link', { name: /a répondu à votre publication/ }).click();
    await expect(page).toHaveURL(new RegExp(`/communaute/publication/${PHOTO_ID}`));
    await page.goto('/communaute/activite');
    await page.getByRole('button', { name: 'Tout marquer comme lu' }).click();
    await expect(page.getByText('Tout est lu.')).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Activité', exact: true })).toBeVisible();
  });

  test('retour au fil : filtre et position retrouvés', async ({ page, api }) => {
    await signIn(page);
    seed(api);
    api.community.posts = Array.from({ length: 8 }, (_, i) => communityPost({ ...api.community.posts[0], id: `${QUESTION_ID.slice(0, -1)}${i}`, body: `Question numéro ${i + 1}` }));
    await page.goto('/communaute?type=questions');
    const link = page.getByRole('article').nth(6).locator('a[href*="/publication/"]').first();
    await link.scrollIntoViewIfNeeded();
    const left = await page.evaluate(() => window.scrollY);
    expect(left).toBeGreaterThan(0);
    await link.click();
    await expect(page).toHaveURL(/\/publication\//);
    await page.getByRole('link', { name: 'Retour au fil' }).click();
    await expect(page).toHaveURL(/\/communaute\?type=questions$/);
    await expect.poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - left)).toBeLessThan(4);
  });

  test('ma publication : photo entière, puis texte modifié', async ({ page, api }) => {
    await signIn(page);
    seed(api);
    api.community.posts[1].isMine = true;
    await page.goto(`/communaute/publication/${PHOTO_ID}`);
    const thumbnail = page.getByRole('button', { name: /Voir en entier/ });
    await thumbnail.click();
    const viewer = page.getByRole('dialog', { name: 'Photo 1 sur 1' });
    await expect(viewer.getByRole('img')).toBeVisible();
    await expectNoSeriousA11y(page);
    // Agrandie, la photo déborde de son cadre, jamais de l'écran : réduire et fermer restent à portée.
    const zoom = viewer.getByRole('button', { name: 'Agrandir la photo' });
    await zoom.click();
    await expect(zoom).toHaveAttribute('aria-pressed', 'true');
    await expect(viewer.getByRole('button', { name: 'Fermer' })).toBeInViewport({ ratio: 1 });
    await expectNoSeriousA11y(page);
    await zoom.click();
    await expect(zoom).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Escape');
    await expect(viewer).toBeHidden();
    await expect(thumbnail).toBeFocused();

    await page.getByRole('button', { name: 'Modifier la publication', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Modifier la publication' });
    await dialog.getByLabel('Légende').fill('Sieste au soleil, encore.');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Sieste au soleil, encore.').first()).toBeVisible();
    await expect(page.getByText('modifié').first()).toBeVisible();
    expect(api.callsTo('PATCH', `/community/posts/${PHOTO_ID}`)[0].body).toEqual({ body: 'Sieste au soleil, encore.' });
  });

  test('profil public, profil communauté et règles : accessibles', async ({ page, api }) => {
    await signIn(page);
    seed(api);
    await page.goto('/communaute/u/gecko.lea');
    await expect(page.getByRole('heading', { level: 1, name: '@gecko.lea' })).toBeVisible();
    await expectNoSeriousA11y(page);
    await page.goto('/communaute/profil');
    await expect(page.getByRole('heading', { level: 1, name: 'Mon profil communauté' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Identité publique' })).toBeVisible();
    await expectNoSeriousA11y(page);
    await page.goto('/communaute/decisions');
    await expect(page.getByRole('heading', { level: 1, name: 'Décisions et signalements' })).toBeVisible();
    // « Mes signalements » : route absente (404) tolérée, la section n'apparaît pas.
    await expect.poll(() => api.callsTo('GET', '/community/me/reports').length).toBeGreaterThan(0);
    await expect(page.getByRole('heading', { name: 'Mes signalements' })).toHaveCount(0);
    // Route présente : statut et décision prise.
    api.community.reports = [
      {
        id: 'r1',
        targetType: 'POST',
        targetId: PHOTO_ID,
        reason: 'SPAM',
        status: 'ACTIONED',
        createdAt: '2026-10-01T09:00:00.000Z',
        resolvedAt: '2026-10-02T09:00:00.000Z',
        decision: { action: 'HIDE', contentRemoved: true, reason: 'SPAM', decidedAt: '2026-10-02T09:00:00.000Z' },
      },
    ];
    await page.reload();
    const reports = page.getByRole('region', { name: 'Mes signalements' });
    await expect(reports).toContainText('Mesure prise');
    await expect(reports).toContainText('Contenu retiré');
    await page.goto('/communaute/regles');
    await expect(page.getByRole('heading', { level: 1, name: 'Règles de la communauté' })).toBeVisible();
    await expectNoSeriousA11y(page);
  });

  test('premier passage : trois repères, refermés pour de bon', async ({ page, api }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signIn(page);
    seed(api);
    await page.goto('/communaute');
    const welcome = page.getByRole('region', { name: 'Bienvenue dans la communauté' });
    await expect(welcome).toBeVisible();
    await expectNoSeriousA11y(page);
    await welcome.getByRole('button', { name: "C'est compris" }).click();
    await expect(welcome).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('list', { name: 'Publications récentes' }).getByRole('article')).toHaveCount(2);
    await expect(welcome).toHaveCount(0);
  });

  test('abonnements : vide utile, suivre une espèce, fil, thème, enregistrer', async ({ page, api }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signIn(page);
    seed(api);
    api.community.topics = [GECKO];
    api.community.members = [{ handle: 'moka_le_chat', bio: 'Trois chats et un canapé' }];
    await page.goto('/communaute');
    await page.getByRole('group', { name: 'Choisir le fil' }).getByRole('button', { name: 'Abonnements' }).click();
    await expect(page.getByRole('heading', { name: 'Votre fil se compose ici' })).toBeVisible();
    await expect(page.getByText('Trois chats et un canapé')).toBeVisible();
    await expectNoSeriousA11y(page);
    await page.getByRole('button', { name: 'Suivre Gecko léopard' }).click();
    await page.getByRole('button', { name: 'Voir mon fil' }).click();
    const feed = page.getByRole('list', { name: 'Publications récentes' });
    await expect(feed.getByRole('article')).toHaveCount(1);
    expect(api.callsTo('PUT', '/community/topics/2445/follow')).toHaveLength(1);

    const save = feed.getByRole('button', { name: 'Enregistrer cette publication' });
    await save.click();
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    await page.goto('/communaute/enregistrements');
    await expect(page.getByRole('list', { name: 'Enregistrements' }).getByRole('article')).toHaveCount(1);
    await expectNoSeriousA11y(page);

    await page.goto('/communaute/theme/2445');
    await expect(page.getByRole('heading', { level: 1, name: /Gecko léopard/ })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Publications sur Gecko léopard' }).getByRole('article')).toHaveCount(1);
    await expectNoSeriousA11y(page);
    await page.goto('/communaute/abonnements?vue=themes');
    await expect(page.getByRole('button', { name: 'Suivi : ne plus suivre Gecko léopard' })).toBeVisible();
    await expectNoSeriousA11y(page);
  });

  test('320 px et libellés longs : les onglets défilent, la page ne déborde pas', async ({ page, api }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await signIn(page);
    api.community.enabled = true;
    api.community.members = [{ handle: 'gecko.lea', bio: null }];
    api.community.conversations = [
      { handle: 'gecko.lea', state: 'open', unread: 2, items: [{ id: '50000000-0000-4000-8000-000000000009', body: 'Hallo', sentByMe: false, createdAt: new Date(Date.now() - 3600_000).toISOString() }] },
    ];
    for (const path of ['/de/communaute', '/de/communaute/messages', '/de/communaute/profil']) {
      await page.goto(path);
      const tabs = page.getByRole('navigation', { name: 'Seiten der Community' });
      await expect(tabs.getByRole('link', { name: /Nachrichten 1 ungelesene/ })).toBeAttached();
      // Visible en entier, à la fraction de pixel du défilement près.
      await expect(tabs.locator('[aria-current="page"]')).toBeInViewport({ ratio: 0.99 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  });

  test('messages : demande envoyée une fois, demande reçue acceptée, signalement', async ({ page, api }) => {
    // Couleurs mesurées une fois posées, pas au milieu d'une transition.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signIn(page);
    seed(api);
    api.community.members = [
      { handle: 'gecko.lea', bio: null },
      { handle: 'moka_le_chat', bio: null },
    ];
    api.community.conversations = [
      {
        handle: 'moka_le_chat',
        state: 'received',
        unread: 1,
        items: [{ id: '50000000-0000-4000-8000-000000000001', body: 'Bonjour, votre serpent est superbe. <b>Quelle espèce ?</b>', sentByMe: false, createdAt: new Date(Date.now() - 3600_000).toISOString() }],
      },
    ];
    // Du profil à la première demande.
    await page.goto('/communaute/u/gecko.lea');
    await page.getByRole('link', { name: 'Écrire', exact: true }).click();
    await expect(page).toHaveURL(/\/communaute\/messages\/gecko\.lea$/);
    await expect(page.getByText(/votre premier message part en demande/)).toBeVisible();
    await page.getByLabel('Votre message à @gecko.lea').fill('Bonjour, comment va Pixel ?');
    await page.getByRole('button', { name: 'Envoyer', exact: true }).click();
    await expect(page.getByText('Demande envoyée')).toBeVisible();
    await expect(page.getByLabel('Votre message à @gecko.lea')).toHaveCount(0);
    expect(api.callsTo('POST', '/community/messages/with/gecko.lea')[0].body).toMatchObject({ body: 'Bonjour, comment va Pixel ?' });

    // Demande reçue.
    await page.goto('/communaute/messages');
    await expect(page.getByRole('link', { name: /@gecko\.lea/ })).toBeVisible();
    await page.getByRole('button', { name: 'Demandes 1 demande à voir' }).click();
    await expectNoSeriousA11y(page);
    await page.getByRole('link', { name: /@moka_le_chat/ }).click();
    const thread = page.getByRole('log');
    await expect(thread).toContainText('<b>Quelle espèce ?</b>');
    await expectNoSeriousA11y(page);
    await page.getByRole('button', { name: 'Accepter', exact: true }).click();
    await page.getByLabel('Votre message à @moka_le_chat').fill('Un python royal.');
    await page.getByRole('button', { name: 'Envoyer', exact: true }).click();
    await expect(thread).toContainText('Un python royal.');

    await thread.getByRole('button', { name: 'Signaler ce message' }).click();
    const dialog = page.getByRole('dialog', { name: 'Signaler ce message' });
    await expect(dialog).toContainText('les trois qui le précèdent au plus');
    await dialog.getByRole('radio').first().check();
    await expectNoSeriousA11y(page);
    await dialog.getByRole('button', { name: 'Envoyer le signalement' }).click();
    await expect(dialog.getByRole('status')).toContainText('Signalement envoyé');
    expect(api.callsTo('POST', '/community/messages/50000000-0000-4000-8000-000000000001/report')).toHaveLength(1);
  });

  test.describe('sombre', () => {
    test.use({ colorScheme: 'dark' });
    test('fil et détail (sombre) : aucune violation sérieuse', async ({ page, api }) => {
      await signIn(page);
      seed(api);
      await page.goto('/communaute');
      await expect(page.getByRole('list', { name: 'Publications récentes' }).getByRole('article')).toHaveCount(2);
      await expectNoSeriousA11y(page);
      await page.goto(`/communaute/publication/${PHOTO_ID}`);
      await expect(page.getByRole('heading', { level: 1, name: /@moka_le_chat/ })).toBeVisible();
      await expectNoSeriousA11y(page);
    });
  });
});
