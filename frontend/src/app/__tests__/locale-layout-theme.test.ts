import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as ts from 'typescript';

const layoutPath = path.resolve(__dirname, '..', '[locale]', 'layout.tsx');
const source = readFileSync(layoutPath, 'utf8');
const sourceFile = ts.createSourceFile(layoutPath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function jsxTag(element: ts.JsxElement | ts.JsxSelfClosingElement): string {
  return (ts.isJsxElement(element) ? element.openingElement.tagName : element.tagName).getText(sourceFile);
}

describe('LocaleLayout theme bootstrap', () => {
  it('leaves <head> to Next and runs the theme script before anything is painted', () => {
    const elements: Array<ts.JsxElement | ts.JsxSelfClosingElement> = [];
    const visit = (node: ts.Node) => {
      if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) elements.push(node);
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);

    const html = elements.find((element) => jsxTag(element) === 'html');
    expect(html && ts.isJsxElement(html)).toBe(true);
    if (!html || !ts.isJsxElement(html)) throw new Error('LocaleLayout doit rendre un élément <html>.');

    const htmlChildren = html.children.filter((child): child is ts.JsxElement | ts.JsxSelfClosingElement =>
      ts.isJsxElement(child) || ts.isJsxSelfClosingElement(child),
    );
    expect(htmlChildren.map(jsxTag)).not.toContain('head');
    const body = htmlChildren.find((element) => jsxTag(element) === 'body');
    expect(body && ts.isJsxElement(body)).toBe(true);
    if (!body || !ts.isJsxElement(body)) throw new Error('LocaleLayout doit rendre un élément <body>.');

    const bodyChildren = body.children.filter((child): child is ts.JsxElement | ts.JsxSelfClosingElement =>
      ts.isJsxElement(child) || ts.isJsxSelfClosingElement(child),
    );
    // Second script : invitation d'installation captée tôt et démarrage de l'app installée.
    expect(bodyChildren.slice(0, 3).map(jsxTag)).toEqual(['script', 'Script', 'IntlProvider']);

    const script = bodyChildren[0];
    const attributes = ts.isJsxSelfClosingElement(script) ? script.attributes.properties : script.openingElement.attributes.properties;
    const attribute = (name: string) => attributes.find((property): property is ts.JsxAttribute =>
      ts.isJsxAttribute(property) && property.name.getText(sourceFile) === name,
    );
    expect(attribute('src')?.initializer?.getText(sourceFile)).toBe('"/theme-init.js?v=2"');
    // Bloquant : ni différé, ni asynchrone, ni confié à la file d'attente de Next.
    expect(attribute('async')?.initializer?.getText(sourceFile)).toBe('{false}');
    expect(attribute('defer')).toBeUndefined();

    const htmlAttributes = html.openingElement.attributes.properties.map((property) => property.getText(sourceFile));
    expect(htmlAttributes).toContain('suppressHydrationWarning');
  });
});
