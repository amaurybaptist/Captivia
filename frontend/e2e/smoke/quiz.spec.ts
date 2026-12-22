import { expect, runAxe, test } from '../support/test';

/** Quiz (`/jeu`) : une partie libre se joue sans compte et sans l'API, classement mis à part. */
const QUESTIONS = 20;

async function noSeriousViolations(page: import('@playwright/test').Page) {
  // Un fondu d'entrée en cours fausserait la mesure des contrastes.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished)));
  const violations = await runAxe(page);
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
}

test.describe('Quiz', () => {
  test('partie complète sans compte : une explication après chaque réponse, puis le résultat', async ({ page, api }) => {
    test.slow();
    await page.goto('/jeu');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await noSeriousViolations(page);

    await page.getByRole('button', { name: 'Commencer la partie' }).click();
    const answers = page.getByRole('group', { name: 'Réponses possibles' });
    const feedback = page.getByRole('region', { name: 'Explication de la réponse' });
    let score = 0;
    for (let question = 1; question <= QUESTIONS; question += 1) {
      await expect(page.getByText(`Question ${question} sur ${QUESTIONS}`, { exact: true })).toBeVisible();
      await expect(feedback).toHaveCount(0);
      await answers.getByRole('button').first().click();
      await expect(feedback).toBeVisible();
      // La bonne réponse est toujours montrée, et une réponse donnée ne se change plus.
      await expect(answers.getByText('Bonne réponse')).toHaveCount(1);
      await expect(answers.getByRole('button').last()).toBeDisabled();
      if ((await answers.getByText('Votre réponse').count()) === 0) score += 1;
      if (question === 1) await noSeriousViolations(page);
      await feedback.getByRole('button', { name: question === QUESTIONS ? 'Voir mon résultat' : 'Question suivante' }).click();
    }

    await expect(page.locator('.quiz-result-score')).toHaveText(`${score} / ${QUESTIONS}`);
    await expect(page.locator('details.quiz-review')).toHaveCount(QUESTIONS);
    await noSeriousViolations(page);
    // Partie libre : rien n'est envoyé.
    expect(api.calls.filter((call) => call.method === 'POST')).toEqual([]);

    // Le record reste sur l'appareil.
    await page.reload();
    await expect(page.getByText(`Record sur cet appareil : ${score}`)).toBeVisible();
  });

  test('classement : liste, panne expliquée, nouvel essai', async ({ page, api }) => {
    api.quizLeaderboard = null;
    await page.goto('/jeu');
    const board = page.getByRole('region', { name: 'Classement' });
    await expect(board.getByRole('status')).toContainText('Le classement n’a pas pu être chargé.');

    api.quizLeaderboard = { entries: [{ rank: 1, alias: 'Loutre curieuse', score: 19, total: 20 }], totalPlayers: 1 };
    await board.getByRole('button', { name: 'Réessayer' }).click();
    await expect(board.getByRole('row', { name: /Loutre curieuse/ })).toContainText('19 / 20');
  });
});
