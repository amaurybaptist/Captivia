#!/usr/bin/env node
/**
 * Contrôle de l'app sur un appareil Android branché en USB : `npm run tablet:check` (depuis `frontend/`).
 * Mode d'emploi, préparation et contrôles à faire à l'œil : docs/TEST-TABLETTE.md.
 *
 * Le script pilote la WebView de l'app de debug par ADB (Playwright, `_android`), fait le parcours
 * d'une personne sans compte, ouvre toutes les pages, mesure la 3D, coupe le réseau, tourne l'écran,
 * ferme l'app et la rouvre. Il écrit un rapport et des captures, et continue après un échec.
 *
 * Il ne désinstalle rien, n'efface que les données de l'app de debug (avec --neuf), et remet
 * l'appareil comme il l'a trouvé : mode avion, rotation, thème, délai de veille.
 *
 *   --serial <id>        appareil, s'il y en a plusieurs (`adb devices`)
 *   --out <dossier>      rapport et captures (défaut : <tmp>/captivia-tablette)
 *   --only <a,b>         groupes : parcours, pages, atelier, jeux, systeme, horsligne
 *   --neuf               vide d'abord les données de l'app de debug (premier lancement)
 *   --navigateur <url>   essai du script sans appareil, sur l'export servi par e2e/support/serve-mobile.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _android, chromium, expect } from '@playwright/test';

const APP = 'app.captivia';
const API = 'http://localhost:3001';
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const OUT = path.resolve(opt('out') ?? path.join(os.tmpdir(), 'captivia-tablette'));
const ONLY = opt('only')?.split(',');
const BROWSER = opt('navigateur');
const STEP_MS = 20_000;
mkdirSync(OUT, { recursive: true });

const adbPath = process.env.ANDROID_HOME ? path.join(process.env.ANDROID_HOME, 'platform-tools', 'adb') : 'adb';
let serial = opt('serial');
const adb = (...a) => execFileSync(adbPath, [...(serial ? ['-s', serial] : []), ...a], { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
const shell = (...a) => adb('shell', ...a);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// --- Rapport -------------------------------------------------------------------------------------
const results = [];
const measures = {};
let page;
let origin = 'https://localhost';
let shots = 0;

async function capture(name) {
  const file = path.join(OUT, `${String(++shots).padStart(3, '0')}-${name.normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase()}.png`);
  try {
    // Sur l'appareil : l'écran entier, barres du système comprises.
    if (BROWSER) await page.screenshot({ path: file });
    else writeFileSync(file, execFileSync(adbPath, ['-s', serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }));
    return path.basename(file);
  } catch {
    return null;
  }
}

/** Un contrôle. `needsDevice` : sans objet dans un navigateur. */
async function check(name, run, { needsDevice = false, shot = true } = {}) {
  if (needsDevice && BROWSER) {
    results.push({ name, state: 'non testé', detail: 'demande un appareil' });
    return;
  }
  const entry = { name, state: 'réussi', detail: '' };
  try {
    let timer;
    const late = new Promise((_, fail) => (timer = setTimeout(() => fail(new Error('délai dépassé')), 120_000)));
    entry.detail = (await Promise.race([run(), late]).finally(() => clearTimeout(timer))) ?? '';
  } catch (error) {
    entry.state = 'échoué';
    entry.detail = String(error?.message ?? error).replace(/\u001b\[\d+m/g, '').split('\n').slice(0, 6).join(' ').slice(0, 500);
  }
  if (shot || entry.state === 'échoué') entry.shot = await capture(name);
  results.push(entry);
  console.log(`${entry.state === 'réussi' ? '  ok ' : ' NON '} ${name}${entry.detail ? ` : ${entry.detail}` : ''}`);
}
const group = async (name, run) => {
  if (ONLY && !ONLY.includes(name)) return;
  console.log(`\n[${name}]`);
  try {
    await run();
  } catch (error) {
    results.push({ name: `groupe ${name}`, state: 'échoué', detail: String(error?.message ?? error).slice(0, 500) });
  }
};

// --- App -----------------------------------------------------------------------------------------
const problems = [];
function listen(target) {
  target.setDefaultTimeout(STEP_MS);
  target.on('pageerror', (error) => problems.push(`exception : ${error.message.slice(0, 200)}`));
  target.on('console', (message) => {
    // Les réponses en erreur sont relevées plus bas, avec leur adresse.
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) problems.push(message.text().slice(0, 200));
  });
  target.on('response', (response) => {
    // Une espèce sans fiche de reproduction répond 404 : la page le sait.
    if (response.status() >= 400 && !/\/species\/\d+\/reproduction(\?|$)/.test(response.url())) problems.push(`${response.status()} ${response.url().slice(0, 160)}`);
  });
}

let device;
let browser;
async function attach() {
  const webview = await device.webView({ pkg: APP }, { timeout: 30_000 });
  page = await webview.page();
  listen(page);
}
async function launch() {
  shell('am', 'start', '-W', '-n', `${APP}/.MainActivity`);
  await attach();
}
const go = async (route) => {
  await page.goto(`${origin}${route}`, { waitUntil: 'load' });
  await page.locator('h1').first().waitFor();
};
const heading = (name) => page.getByRole('heading', { level: 1, name });

/** Défauts visibles d'une page : débordement, texte non traduit, image cassée. */
const audit = () =>
  page.evaluate(() => {
    const found = [];
    const root = document.documentElement;
    if (root.scrollWidth > innerWidth + 1) found.push(`déborde de ${root.scrollWidth - innerWidth} px`);
    const keys = document.body.innerText.match(/(?:^|\s)[a-z][A-Za-z]+(?:\.[a-z][A-Za-z0-9]+){2,}(?=\s|$)/g);
    const raw = keys?.filter((key) => !/\.(org|com|net|uk|fr|de|be|ch|eu|au|gov|edu)$/.test(key));
    if (raw?.length) found.push(`texte brut : ${raw.slice(0, 3).join(', ').trim()}`);
    const broken = [...document.images].filter((i) => i.complete && !i.naturalWidth && i.getClientRects().length);
    if (broken.length) found.push(`${broken.length} image(s) cassée(s)`);
    return found;
  });

/** Images par seconde pendant `ms`, et plus longue attente entre deux images. */
const fluidity = (ms) =>
  page.evaluate(
    (duration) =>
      new Promise((done) => {
        const start = performance.now();
        let last = start;
        let frames = 0;
        let longest = 0;
        const tick = (now) => {
          frames += 1;
          longest = Math.max(longest, now - last);
          last = now;
          if (now - start < duration) requestAnimationFrame(tick);
          else done({ fps: Math.round((frames * 1000) / (now - start)), longest: Math.round(longest) });
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );

const airplane = (on) => shell('cmd', 'connectivity', 'airplane-mode', on ? 'enable' : 'disable');
const setting = (space, key) => shell('settings', 'get', space, key);
const restore = [];

// --- Démarrage -----------------------------------------------------------------------------------
if (BROWSER) {
  origin = BROWSER.replace(/\/$/, '');
  browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
  page = await browser.newPage({ viewport: { width: 800, height: 1280 }, locale: 'fr-FR', hasTouch: true });
  listen(page);
  await page.goto(origin);
} else {
  const devices = await _android.devices();
  device = serial ? devices.find((d) => d.serial() === serial) : devices[0];
  if (!device) throw new Error('Aucun appareil : vérifiez `adb devices` (câble, débogage USB autorisé sur la tablette).');
  if (!serial && devices.length > 1) throw new Error(`Plusieurs appareils (${devices.map((d) => d.serial()).join(', ')}) : choisissez avec --serial.`);
  serial = device.serial();
  if (!shell('pm', 'list', 'packages', APP).includes(APP)) throw new Error(`${APP} n'est pas installée.`);
  if (!shell('dumpsys', 'package', APP).includes('DEBUGGABLE')) throw new Error("L'app installée n'est pas la version de debug : ne rien faire dessus.");
  Object.assign(measures, {
    appareil: `${shell('getprop', 'ro.product.manufacturer')} ${shell('getprop', 'ro.product.model')}`,
    android: shell('getprop', 'ro.build.version.release'),
    ecran: `${shell('wm', 'size')} ; ${shell('wm', 'density')}`.replace(/\n/g, ' '),
    webview: /versionName=(\S+)/.exec(shell('dumpsys', 'package', 'com.google.android.webview'))?.[1] ?? 'inconnue',
  });
  const before = {
    accelerometer: setting('system', 'accelerometer_rotation'),
    rotation: setting('system', 'user_rotation'),
    timeout: setting('system', 'screen_off_timeout'),
    airplane: setting('global', 'airplane_mode_on'),
    night: /yes/.test(shell('cmd', 'uimode', 'night')) ? 'yes' : 'no',
  };
  restore.push(() => {
    adb('reverse', 'tcp:3001', 'tcp:3001');
    if (before.airplane !== '1') airplane(false);
    shell('settings', 'put', 'system', 'user_rotation', before.rotation);
    shell('settings', 'put', 'system', 'accelerometer_rotation', before.accelerometer);
    shell('settings', 'put', 'system', 'screen_off_timeout', before.timeout);
    shell('cmd', 'uimode', 'night', before.night);
  });
  shell('settings', 'put', 'system', 'screen_off_timeout', '1800000');
  adb('reverse', 'tcp:3001', 'tcp:3001');
  adb('logcat', '-c');
  shell('am', 'force-stop', APP);
  if (args.includes('--neuf')) shell('pm', 'clear', APP);
  const started = Date.now();
  await launch();
  await page.locator('h1').first().waitFor();
  measures['premier écran (ms, connexion comprise)'] = Date.now() - started;
}
console.log(`Rapport : ${OUT}`);

let animalId;
try {
  await check('API joignable depuis l’app', async () => {
    const status = await page.evaluate((api) => fetch(`${api}/health`).then((r) => r.status), API);
    expect(status).toBe(200);
  }, { shot: false });

  // --- Une personne découvre l'app, sans compte --------------------------------------------------
  await group('parcours', async () => {
    await check('essai sans compte', async () => {
      await go('/fr/mes-animaux/');
      const start = page.getByRole('button', { name: 'Essayer sans compte' }).first();
      await start.or(heading("Aujourd'hui")).first().waitFor();
      if (await start.isVisible()) await start.click();
      await expect(heading("Aujourd'hui")).toBeVisible({ timeout: STEP_MS });
    });
    await check('ajout d’un animal, soins conseillés', async () => {
      if (await page.getByRole('link', { name: /Rubis/ }).count()) return 'Rubis existe déjà (relancer avec --neuf pour repartir de zéro)';
      await page.locator('#animal-species').fill('gecko leopard');
      await page.getByRole('option', { name: /Gecko léopard/i }).first().click();
      await page.getByRole('button', { name: 'Suivant' }).click();
      await page.locator('#animal-name').fill('Rubis');
      if (!BROWSER) await capture('clavier ouvert');
      await page.getByRole('button', { name: 'Enregistrer' }).click();
      await page.getByRole('button', { name: /^Ajouter|^Voir ma journée/ }).first().click();
      await expect(page.getByRole('link', { name: /Rubis/ }).first()).toBeVisible({ timeout: STEP_MS });
    });
    await check('fiche de l’animal', async () => {
      const link = await page.getByRole('link', { name: /Rubis/ }).first().getAttribute('href');
      animalId = new URL(link, origin).searchParams.get('id') ?? link.split('/').filter(Boolean).pop();
      await go(`/fr/mes-animaux/detail/?id=${animalId}`);
      await expect(heading('Rubis')).toBeVisible();
      return (await audit()).join(' ; ');
    });
    await check('relecture après rechargement', async () => {
      await page.reload();
      await expect(heading('Rubis')).toBeVisible();
    }, { shot: false });
  });

  // --- Toutes les pages ----------------------------------------------------------------------------
  await group('pages', async () => {
    const own = animalId ? [`/mes-animaux/detail/?id=${animalId}`, `/mes-animaux/carnet/?id=${animalId}`, `/mes-animaux/releves/?id=${animalId}`, `/mes-animaux/affiche/?id=${animalId}`] : [];
    const routes = [
      '/mes-animaux/', '/mes-animaux/liste/', '/mes-animaux/garde/', ...own, '/agenda/', '/depenses/',
      '/especes/', '/species/?id=2447103', '/guides/', '/dangers/', '/habitat/', '/jeu/', '/magasin/',
      '/parametres/', '/parametres/compte/', '/parametres/notifications/', '/parametres/abonnement/', '/parametres/grade/',
      '/sauvegarder/', '/login/', '/register/', '/confidentialite/', '/cgu/', '/mentions-legales/', '/accessibilite/',
    ];
    const visit = async (label, locale, list) => {
      for (const route of list) {
        await check(`${label} ${route}`, async () => {
          problems.length = 0;
          await go(`/${locale}${route}`);
          await page.waitForTimeout(700);
          const found = [...(await audit()), ...problems];
          if (found.length) throw new Error(found.join(' ; '));
        });
      }
    };
    await visit('portrait', 'fr', routes);
    if (!BROWSER) {
      shell('settings', 'put', 'system', 'accelerometer_rotation', '0');
      shell('settings', 'put', 'system', 'user_rotation', '1');
      shell('cmd', 'uimode', 'night', 'yes');
    } else {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.emulateMedia({ colorScheme: 'dark' });
    }
    await wait(1500);
    await visit('paysage sombre', 'de', routes);
    if (!BROWSER) {
      shell('settings', 'put', 'system', 'user_rotation', '0');
      shell('cmd', 'uimode', 'night', 'no');
    } else {
      await page.setViewportSize({ width: 800, height: 1280 });
      await page.emulateMedia({ colorScheme: 'light' });
    }
    await wait(1500);
  });

  // --- Atelier 3D ----------------------------------------------------------------------------------
  await group('atelier', async () => {
    for (const species of ['Poisson rouge', 'Gecko léopard']) {
      await check(`atelier 3D : ${species}`, async () => {
        problems.length = 0;
        await go('/fr/habitat/');
        const scene = page.getByRole('group', { name: 'Affichage de la scène' });
        await scene.waitFor();
        const select = page.getByRole('complementary', { name: 'Réglages de la cuve' }).getByLabel('Espèce');
        const label = (await select.locator('option').allInnerTexts()).find((text) => text.includes(species));
        await select.selectOption({ label });
        await page.waitForTimeout(3000);
        if (await page.getByText('La vue 3D ne fonctionne pas sur cet appareil.').count()) throw new Error('vue 3D indisponible (WebGL)');
        const box = await page.locator('canvas').first().boundingBox();
        await page.locator('canvas').first().scrollIntoViewIfNeeded();
        // Un doigt fait tourner la scène pendant la mesure.
        const measuring = fluidity(4000);
        if (BROWSER) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        else {
          const ratio = await page.evaluate(() => devicePixelRatio);
          const x = Math.round((box.x + box.width / 2) * ratio);
          const y = Math.round((box.y + box.height / 2) * ratio);
          for (let i = 0; i < 3; i++) shell('input', 'swipe', String(x - 200), String(y), String(x + 200), String(y), '1000');
        }
        const speed = await measuring;
        measures[`3D ${species}`] = `${speed.fps} images/s, plus longue attente ${speed.longest} ms`;
        if (problems.length) throw new Error(problems.join(' ; '));
        if (!BROWSER && speed.fps < 24) throw new Error(`trop lent : ${speed.fps} images/s`);
        return measures[`3D ${species}`];
      });
    }
  });

  // --- Jeux ------------------------------------------------------------------------------------------
  await group('jeux', async () => {
    for (const [route, start] of [
      ['/jeu/', /Jouer|Commencer|Partie/],
      ['/jeu/habitat/', /Jouer|Commencer|du jour/],
      ['/jeu/dangers/', /Jouer|Commencer/],
      ['/jeu/qui-suis-je/', /Jouer|Commencer|du jour/],
    ]) {
      await check(`jeu ${route}`, async () => {
        problems.length = 0;
        await go(`/fr${route}`);
        const button = page.getByRole('main').getByRole('button', { name: start }).first();
        const animal = page.getByLabel('Pour quel animal ?');
        if (await animal.count()) await animal.selectOption('cat');
        if (await button.isVisible()) await button.click();
        await page.waitForTimeout(2500);
        const found = [...(await audit()), ...problems];
        if (found.length) throw new Error(found.join(' ; '));
      });
    }
  });

  // --- Android --------------------------------------------------------------------------------------
  await group('systeme', async () => {
    const native = { needsDevice: true };
    await check('fermée puis rouverte : session et animal retrouvés', async () => {
      shell('am', 'force-stop', APP);
      await wait(1000);
      const started = Date.now();
      await launch();
      await expect(page.getByRole('link', { name: /Rubis/ }).first()).toBeVisible({ timeout: STEP_MS });
      measures['réouverture (ms)'] = Date.now() - started;
      return `${measures['réouverture (ms)']} ms`;
    }, native);
    await check('bouton retour : d’une page vers la précédente', async () => {
      await go('/fr/mes-animaux/');
      await page.getByRole('link', { name: 'Agenda' }).first().click();
      await expect(page).toHaveURL(/agenda/);
      shell('input', 'keyevent', 'KEYCODE_BACK');
      await expect(page).toHaveURL(/mes-animaux/);
    }, native);
    await check('rotation : la page garde sa place', async () => {
      await go('/fr/dangers/');
      const search = page.getByRole('searchbox').or(page.getByRole('combobox')).first();
      await search.fill('chocolat');
      shell('settings', 'put', 'system', 'accelerometer_rotation', '0');
      shell('settings', 'put', 'system', 'user_rotation', '1');
      await wait(2000);
      await expect(search).toHaveValue('chocolat');
      shell('settings', 'put', 'system', 'user_rotation', '0');
      await wait(1500);
    }, native);
    await check('lien captivia.net ouvert dans l’app', async () => {
      shell('am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', 'https://captivia.net/de/dangers', APP);
      await expect(page).toHaveURL(/\/de\/dangers/, { timeout: STEP_MS });
      await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    }, native);
    await check('rappels programmés par le téléphone', async () => {
      const allowed = /POST_NOTIFICATIONS: granted=true/.test(shell('dumpsys', 'package', APP));
      const alarms = (shell('dumpsys', 'alarm').match(new RegExp(`${APP}[^\\n]*TimedNotificationPublisher`, 'g')) ?? []).length;
      if (!allowed) return 'autorisation non donnée : voir docs/TEST-TABLETTE.md, étape 5';
      return `${alarms} alarme(s) en attente`;
    }, { ...native, shot: false });
  });

  // --- Sans réseau ---------------------------------------------------------------------------------
  await group('horsligne', async () => {
    const cut = async (on) => {
      if (BROWSER) return page.context().setOffline(on);
      if (on) adb('reverse', '--remove', 'tcp:3001');
      else adb('reverse', 'tcp:3001', 'tcp:3001');
      airplane(on);
      await wait(2500);
    };
    if (!animalId) {
      await go('/fr/mes-animaux/');
      const link = await page.getByRole('link', { name: /Rubis/ }).first().getAttribute('href');
      animalId = new URL(link, origin).searchParams.get('id');
    }
    // Déjà ouvertes une fois avec du réseau : c'est ce que l'app promet de garder.
    for (const route of ['/fr/agenda/', '/fr/dangers/', `/fr/mes-animaux/detail/?id=${animalId}`]) await go(route);
    try {
      await cut(true);
      await check('hors ligne : la fiche reste lisible', async () => {
        if (!BROWSER) await page.reload();
        await expect(heading('Rubis')).toBeVisible();
      });
      await check('hors ligne : dangers et numéro d’urgence', async () => {
        if (BROWSER) return 'export servi par un serveur : à voir sur l’appareil';
        await go('/fr/dangers/');
        await expect(page.locator('a[href^="tel:"]').first()).toBeVisible();
      });
    } finally {
      await cut(false);
    }
    await check('retour du réseau', async () => {
      await go('/fr/mes-animaux/');
      await expect(page.getByRole('link', { name: /Rubis/ }).first()).toBeVisible({ timeout: STEP_MS });
    });
  });
} finally {
  for (const undo of restore) {
    try {
      undo();
    } catch (error) {
      console.error(`Réglage de l'appareil non remis : ${error.message}`);
    }
  }
  if (!BROWSER) {
    const log = adb('logcat', '-d', '-v', 'time');
    writeFileSync(path.join(OUT, 'logcat.txt'), log);
    const crashes = log.split('\n').filter((line) => /FATAL EXCEPTION|ANR in app\.captivia|chromium.*(crash|Uncaught)/i.test(line));
    results.push({ name: 'journal du téléphone', state: crashes.length ? 'échoué' : 'réussi', detail: crashes.slice(0, 5).join(' ; ') || 'aucun plantage' });
  }
  const count = (state) => results.filter((r) => r.state === state).length;
  const cell = (text) => String(text ?? '').replace(/\|/g, '/').replace(/\n/g, ' ');
  writeFileSync(
    path.join(OUT, 'rapport.md'),
    [
      `# Captivia sur ${measures.appareil ?? 'navigateur'}`, '',
      `${count('réussi')} réussis, ${count('échoué')} échoués, ${count('non testé')} non testés.`, '',
      ...Object.entries(measures).map(([name, value]) => `- ${name} : ${value}`), '',
      '| Contrôle | Résultat | Détail | Capture |', '|---|---|---|---|',
      ...results.map((r) => `| ${cell(r.name)} | ${r.state} | ${cell(r.detail)} | ${r.shot ?? ''} |`), '',
    ].join('\n'),
  );
  writeFileSync(path.join(OUT, 'rapport.json'), JSON.stringify({ measures, results }, null, 2));
  console.log(`\n${count('réussi')} réussis, ${count('échoué')} échoués, ${count('non testé')} non testés. ${path.join(OUT, 'rapport.md')}`);
  await browser?.close();
  await device?.close();
  process.exitCode = count('échoué') ? 1 : 0;
}
