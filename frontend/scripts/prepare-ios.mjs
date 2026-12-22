#!/usr/bin/env node
/**
 * Prépare le projet iOS après `npx cap add ios --packagemanager SPM` : `npm run ios:prepare`.
 *
 * Copie les gabarits de `mobile/ios-template/` et règle ce qui s'écrit sans Xcode : textes
 * d'autorisation en six langues, liens captivia.net, fichier de confidentialité, iPhone seul, version.
 * Relançable sans effet de bord. Le reste se fait dans Xcode sur un Mac (docs/MOBILE.md § 2.2).
 *
 * `--project <dossier>` : autre dossier iOS que `mobile/ios` (tests).
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const TEMPLATE = path.join(ROOT, 'mobile', 'ios-template');
const option = process.argv.indexOf('--project');
const PROJECT = option > 0 ? path.resolve(process.argv[option + 1]) : path.join(ROOT, 'mobile', 'ios');
const APP = path.join(PROJECT, 'App', 'App');
const PBXPROJ = path.join(PROJECT, 'App', 'App.xcodeproj', 'project.pbxproj');

if (!fs.existsSync(PBXPROJ)) {
  console.error(`[ios:prepare] projet absent : lancez d'abord npx cap add ios --packagemanager SPM (${PROJECT})`);
  process.exit(1);
}

for (const entry of fs.readdirSync(path.join(TEMPLATE, 'App'))) {
  if (entry !== 'Info.additions.plist') fs.cpSync(path.join(TEMPLATE, 'App', entry), path.join(APP, entry), { recursive: true });
}
fs.copyFileSync(path.join(TEMPLATE, 'PrivacyInfo.xcprivacy'), path.join(APP, 'PrivacyInfo.xcprivacy'));

/** Clés de premier niveau d'un Info.plist : [clé, bloc XML complet]. */
function plistEntries(xml) {
  const body = xml.slice(xml.indexOf('<dict>') + '<dict>'.length, xml.lastIndexOf('</dict>'));
  return [...body.matchAll(/[ \t]*<key>([^<]+)<\/key>\s*(?:<(string|array|integer)>[\s\S]*?<\/\2>|<(?:true|false)\/>)\n?/g)].map((m) => [m[1], m[0]]);
}

const additions = plistEntries(fs.readFileSync(path.join(TEMPLATE, 'App', 'Info.additions.plist'), 'utf8'));
const infoFile = path.join(APP, 'Info.plist');
let info = fs.readFileSync(infoFile, 'utf8');
// Une clé déjà présente est remplacée, jamais doublée ; l'app est réservée à l'iPhone en v1.
const replaced = new Set([...additions.map(([key]) => key), 'UISupportedInterfaceOrientations~ipad']);
for (const [key, block] of plistEntries(info)) if (replaced.has(key)) info = info.replace(block, '');
const end = info.lastIndexOf('</dict>');
info = info.slice(0, end) + additions.map(([, block]) => block).join('') + info.slice(end);
fs.writeFileSync(infoFile, info);

let project = fs.readFileSync(PBXPROJ, 'utf8');
project = project
  .replace(/TARGETED_DEVICE_FAMILY = "?[\d,]+"?;/g, 'TARGETED_DEVICE_FAMILY = 1;')
  .replace(/MARKETING_VERSION = [\d.]+;/g, 'MARKETING_VERSION = 1.0.0;');
if (!project.includes('CODE_SIGN_ENTITLEMENTS')) {
  project = project.replace(/^(\s*)CODE_SIGN_STYLE = Automatic;$/gm, '$1CODE_SIGN_ENTITLEMENTS = App/App.entitlements;\n$1CODE_SIGN_STYLE = Automatic;');
}
fs.writeFileSync(PBXPROJ, project);
console.log('[ios:prepare] terminé. Dans Xcode : ajouter PrivacyInfo.xcprivacy et les InfoPlist.strings à la cible App (docs/MOBILE.md § 2.2)');
