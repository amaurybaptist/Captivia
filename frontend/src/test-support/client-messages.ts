import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const SRC = path.join(process.cwd(), 'src');
const APP = path.join(SRC, 'app/[locale]');

type Tree = { [key: string]: Tree | string };
type Options = { except?: string[]; roots?: string[]; skip?: string[]; messages: Tree };
type Module = { client: boolean; imports: string[]; keys: string[] };

export interface MessageUse {
  /** Espace de noms lu (`auth`, `landing.search`) ou début de clé complète. */
  key: string;
  file: string;
}

function resolveImport(from: string, specifier: string): string | null {
  const base = specifier.startsWith('@/')
    ? path.join(SRC, specifier.slice(2))
    : specifier.startsWith('.')
      ? path.resolve(path.dirname(from), specifier)
      : null;
  if (!base) return null;
  return [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')].find(
    (file) => /\.tsx?$/.test(file) && fs.existsSync(file),
  ) ?? null;
}

const isTypeOnly = (node: ts.ImportDeclaration): boolean => {
  const clause = node.importClause;
  if (!clause) return false;
  if (clause.isTypeOnly) return true;
  const named = clause.namedBindings;
  return !clause.name && !!named && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every((element) => element.isTypeOnly);
};

function resolves(messages: Tree, key: string): boolean {
  return key.split('.').reduce<Tree | string | undefined>((node, part) => (typeof node === 'object' ? node[part] : undefined), messages) !== undefined;
}

function readModule(file: string, messages: Tree): Module {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const first = source.statements[0];
  const client = !!first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === 'use client';
  const imports: string[] = [];
  const keys: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) {
      if (!isTypeOnly(node)) imports.push((node.moduleSpecifier as ts.StringLiteral).text);
      return;
    }
    if (ts.isExportDeclaration(node) && node.moduleSpecifier && !node.isTypeOnly) imports.push((node.moduleSpecifier as ts.StringLiteral).text);
    if (ts.isCallExpression(node)) {
      const [argument] = node.arguments;
      if (argument && ts.isStringLiteral(argument)) {
        if (node.expression.kind === ts.SyntaxKind.ImportKeyword) imports.push(argument.text);
        if (node.expression.getText() === 'useTranslations') keys.push(argument.text);
      }
    }
    // Clé complète (`t('auth.login')` sans espace de noms, ou table de clés) ; modèle `auth.${code}`.
    if (ts.isStringLiteral(node) && node.text.includes('.') && resolves(messages, node.text)) keys.push(node.text);
    if (node.kind === ts.SyntaxKind.TemplateHead) {
      const text = (node as ts.TemplateHead).text;
      const parent = text.slice(0, text.lastIndexOf('.'));
      if (parent && resolves(messages, parent)) keys.push(parent);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { client, imports: imports.map((specifier) => resolveImport(file, specifier)).filter((found): found is string => !!found), keys };
}

function routeFiles(entry: string, except: string[]): string[] {
  if (except.includes(path.relative(APP, entry))) return [];
  if (fs.statSync(entry).isFile()) return [entry];
  return fs.readdirSync(entry, { withFileTypes: true }).flatMap((item) => {
    const full = path.join(entry, item.name);
    if (item.isDirectory()) return item.name === '__tests__' ? [] : routeFiles(full, except);
    return /^(page|layout|template|loading|error|not-found)\.tsx$/.test(item.name) ? [full] : [];
  });
}

const cache = new Map<string, Module>();

/** Textes lus par les composants client atteints depuis des routes (`entries`) ou des modules (`roots`). */
export function clientMessageUses(entries: string[], { except = [], roots = [], skip = [], messages }: Options): MessageUse[] {
  const uses: MessageUse[] = [];
  const seen = new Set<string>();
  const skipped = new Set(skip.map((file) => path.join(SRC, file)));
  const follow = (file: string, fromClient: boolean) => {
    if (skipped.has(file)) return;
    let found = cache.get(file);
    if (!found) cache.set(file, (found = readModule(file, messages)));
    const client = fromClient || found.client;
    const visit = `${file}|${client}`;
    if (seen.has(visit)) return;
    seen.add(visit);
    if (client) uses.push(...found.keys.map((key) => ({ key, file: path.relative(SRC, file) })));
    for (const next of found.imports) follow(next, client);
  };
  for (const entry of entries) for (const file of routeFiles(path.join(APP, entry), except)) follow(file, false);
  for (const root of roots) follow(path.join(SRC, root), true);
  return uses;
}
