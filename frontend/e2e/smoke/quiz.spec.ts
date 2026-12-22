import { expect, runAxe, test } from '../support/test';

/** Une partie libre se joue sans compte, sans souris et sans réseau, et survit à un rechargement. */
test('une partie libre se joue au clavier, se reprend et se termine', async ({ page, api }) => {
  await page.goto('/jeu');
  await page.getByRole('button', { name: 'Commencer', exact: true }).click();
  await expect(page).toHaveURL(/partie=libre/);
  await expect(page.getByText('Question 1 sur 10')).toBeVisible();

  await page.keyboard.press('1');
  await expect(page.getByRole('button', { name: 'Question suivante' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Wikipédia/ })).toBeVisible();
  const violations = (await runAxe(page)).filter(({ impact }) => impact === 'critical' || impact === 'serious');
  expect(violations, 'correction : violations axe sérieuses ou critiques').toEqual([]);
  await page.keyboard.press('Enter');

  const question = await page.locator('#quiz-question').innerText();
  await expect(page.getByText('Question 2 sur 10')).toBeVisible();
  await page.reload();
  await expect(page.locator('#quiz-question')).toHaveText(question);

  for (let position = 2; position <= 10; position++) {
    await expect(page.getByText(`Question ${position} sur 10`)).toBeVisible();
    await page.locator('#quiz-question').focus();
    await page.keyboard.press('2');
    await expect(page.getByRole('button', { name: position === 10 ? 'Voir le résultat' : 'Question suivante' })).toBeVisible();
    await page.keyboard.press('Enter');
  }
  await expect(page.getByRole('heading', { name: /sur 10$|Aucune réponse/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nouvelle partie' })).toBeVisible();
  expect(api.calls.filter(({ method }) => method !== 'GET')).toEqual([]);
});

test('un joueur sans compte voit le classement et ce qu’il faut pour y entrer', async ({ page }) => {
  await page.goto('/jeu');
  const ranked = page.getByRole('region', { name: 'Partie classée' });
  await expect(ranked.getByRole('cell', { name: '17/20' })).toBeVisible();
  await expect(ranked.getByRole('link', { name: 'Créer un compte' })).toHaveAttribute('href', /\/register$/);
  await expect(ranked.getByRole('button', { name: /partie classée/ })).toHaveCount(0);
});

test('classement en panne : dit pourquoi, puis se recharge', async ({ page, api }) => {
  const board = api.quizLeaderboard;
  api.quizLeaderboard = null;
  await page.goto('/jeu');
  const ranked = page.getByRole('region', { name: 'Partie classée' });
  await ranked.getByRole('button', { name: 'Réessayer' }).waitFor();
  api.quizLeaderboard = board;
  await ranked.getByRole('button', { name: 'Réessayer' }).click();
  await expect(ranked.getByRole('cell', { name: '17/20' })).toBeVisible();
});
