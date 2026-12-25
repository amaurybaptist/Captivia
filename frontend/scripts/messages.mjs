#!/usr/bin/env node
/**
 * Textes de l'interface dans les six langues, sans ouvrir six fichiers (depuis frontend/) :
 *
 *   npm run messages -- show store.delivery
 *   npm run messages -- add store.delivery --fr "Livraison" --en "Delivery" --es "Entrega" \
 *                                          --de "Lieferung" --it "Consegna" --pt "Entrega"
 *   npm run messages -- set store.delivery --en "Shipping"   une ou plusieurs langues
 *   npm run messages -- remove store.delivery
 *   npm run messages -- check                                clés manquantes ou en trop, variables, syntaxe
 *
 * Refuse un texte illisible (accolade oubliée) ou dont les variables et balises diffèrent du français :
 * à l'écran, ce serait une erreur. Il ne juge pas la traduction. pt = portugais du Portugal.
 * MESSAGES_DIR : autre dossier de langues (tests).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@formatjs/icu-messageformat-parser';

const LOCALES = ['fr', 'en', 'es', 'de', 'it', 'pt'];
const KEY = /^[A-Za-z][\w-]*(\.[\w-]+)+$/;

const isBranch = (node) => typeof node === 'object' && node !== null;

function getMessage(messages, key) {
  return key.split('.').reduce((node, part) => (isBranch(node) && Object.hasOwn(node, part) ? node[part] : undefined), messages);
}

function setMessage(messages, key, value) {
  const parts = key.split('.');
  const last = parts.pop();
  let node = messages;
  for (const part of parts) {
    if (!Object.hasOwn(node, part)) node[part] = {};
    node = node[part];
    if (!isBranch(node)) throw new Error(`« ${key} » : « ${part} » est déjà un texte, pas un groupe.`);
  }
  node[last] = value;
}

function removeMessage(messages, key) {
  const cut = key.lastIndexOf('.');
  const parent = getMessage(messages, key.slice(0, cut));
  delete parent[key.slice(cut + 1)];
  if (Object.keys(parent).length === 0 && key.slice(0, cut).includes('.')) removeMessage(messages, key.slice(0, cut));
}

function flatten(messages, prefix = '', out = {}) {
  for (const [name, value] of Object.entries(messages)) {
    if (isBranch(value)) flatten(value, `${prefix}${name}.`, out);
    else out[prefix + name] = value;
  }
  return out;
}

/** Variables et balises d'un texte, triées : « <strong> », « count », « name ». */
function placeholders(text) {
  const names = new Set();
  const visit = (nodes) => {
    for (const node of nodes) {
      if (node.type === 8) {
        names.add(`<${node.value}>`);
        visit(node.children);
      } else if (node.type >= 1 && node.type <= 6) {
        names.add(node.value);
        for (const option of Object.values(node.options ?? {})) visit(option.value);
      }
    }
  };
  visit(parse(text));
  return [...names].sort().join(', ');
}

/** Problèmes d'une clé, `texts` = { fr: '…', en: '…', … }. */
function problemsOf(texts) {
  const read = (locale) => {
    try {
      return { names: placeholders(texts[locale]) };
    } catch (error) {
      return { error: `${locale} : texte illisible (${error.message})` };
    }
  };
  const found = [];
  const reference = read('fr');
  for (const locale of LOCALES) {
    if (typeof texts[locale] !== 'string' || texts[locale].trim() === '') {
      found.push(`${locale} : texte absent`);
      continue;
    }
    const { names, error } = read(locale);
    if (error) found.push(error);
    else if (!reference.error && names !== reference.names) {
      found.push(`${locale} : variables « ${names || 'aucune'} » au lieu de « ${reference.names || 'aucune'} »`);
    }
  }
  return found;
}

function check(all) {
  const flat = Object.fromEntries(LOCALES.map((locale) => [locale, flatten(all[locale])]));
  const keys = new Set(LOCALES.flatMap((locale) => Object.keys(flat[locale])));
  return [...keys].flatMap((key) => {
    if (!Object.hasOwn(flat.fr, key)) return [`${key} : absent du français`];
    return problemsOf(Object.fromEntries(LOCALES.map((locale) => [locale, flat[locale][key]]))).map((problem) => `${key} : ${problem}`);
  });
}

function readTexts(args) {
  const texts = {};
  for (let i = 0; i < args.length; i += 2) {
    const locale = args[i].replace(/^--/, '');
    if (!args[i].startsWith('--') || !LOCALES.includes(locale)) throw new Error(`Langue inconnue : ${args[i]}. Attendu : ${LOCALES.map((name) => `--${name}`).join(' ')}.`);
    if (args[i + 1] === undefined) throw new Error(`Texte absent après ${args[i]}.`);
    texts[locale] = args[i + 1];
  }
  return texts;
}

/** Applique une commande aux six fichiers ; renvoie les lignes à afficher. */
function run([command, key, ...rest], folder) {
  const file = (locale) => path.join(folder, `${locale}.json`);
  const all = Object.fromEntries(LOCALES.map((locale) => [locale, JSON.parse(readFileSync(file(locale), 'utf8'))]));
  const save = (locales) => locales.forEach((locale) => writeFileSync(file(locale), `${JSON.stringify(all[locale], null, 2)}\n`));

  if (command === 'check') {
    const problems = check(all);
    if (problems.length > 0) throw new Error(problems.join('\n'));
    return [`Six langues complètes : ${Object.keys(flatten(all.fr)).length} textes.`];
  }
  if (!['show', 'add', 'set', 'remove'].includes(command)) throw new Error("Commandes : show, add, set, remove, check. Voir l'en-tête de scripts/messages.mjs.");
  if (!key || !KEY.test(key)) throw new Error('Clé attendue, par exemple store.delivery.');
  const current = Object.fromEntries(LOCALES.map((locale) => [locale, getMessage(all[locale], key)]));

  if (command === 'show') {
    if (LOCALES.every((locale) => current[locale] === undefined)) throw new Error(`« ${key} » n'existe pas.`);
    return LOCALES.map((locale) => `${locale}  ${isBranch(current[locale]) ? JSON.stringify(current[locale], null, 2) : (current[locale] ?? '(absent)')}`);
  }
  if (isBranch(current.fr)) throw new Error(`« ${key} » est un groupe de textes : donner la clé d'un texte.`);
  if (command === 'remove') {
    if (LOCALES.every((locale) => current[locale] === undefined)) throw new Error(`« ${key} » n'existe pas.`);
    for (const locale of LOCALES) if (current[locale] !== undefined) removeMessage(all[locale], key);
    save(LOCALES);
    return [`« ${key} » retiré des six langues.`];
  }

  const texts = readTexts(rest);
  if (command === 'add' && current.fr !== undefined) throw new Error(`« ${key} » existe déjà : npm run messages -- set ${key} …`);
  if (command === 'set' && current.fr === undefined) throw new Error(`« ${key} » n'existe pas : npm run messages -- add ${key} …`);
  if (Object.keys(texts).length === 0) throw new Error('Aucun texte donné.');
  const problems = problemsOf({ ...current, ...texts });
  if (problems.length > 0) throw new Error(`Rien n'a été écrit.\n${problems.join('\n')}`);
  for (const [locale, text] of Object.entries(texts)) setMessage(all[locale], key, text);
  save(Object.keys(texts));
  return [`« ${key} » écrit : ${Object.keys(texts).join(', ')}.`];
}

try {
  const folder = process.env.MESSAGES_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../messages');
  console.log(run(process.argv.slice(2), folder).join('\n'));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
