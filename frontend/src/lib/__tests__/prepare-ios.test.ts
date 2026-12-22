import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const TEMPLATE = path.join(process.cwd(), 'node_modules/@capacitor/cli/assets/ios-spm-template.tar.gz');

describe('scripts/prepare-ios.mjs, sur le gabarit iOS de Capacitor', () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'captivia-ios-'));
  const read = (file: string) => fs.readFileSync(path.join(project, 'App', file), 'utf8');
  const prepare = () => execFileSync(process.execPath, ['scripts/prepare-ios.mjs', '--project', project], { stdio: 'pipe' });

  beforeAll(() => {
    execFileSync('tar', ['xzf', TEMPLATE, '-C', project]);
    prepare();
  });
  afterAll(() => fs.rmSync(project, { recursive: true, force: true }));

  it('chaque autorisation est expliquée en six langues', () => {
    const info = read('App/Info.plist');
    const keys = ['NSCameraUsageDescription', 'NSPhotoLibraryUsageDescription', 'NSPhotoLibraryAddUsageDescription'];
    for (const key of keys) expect(info).toContain(`<key>${key}</key>`);
    for (const locale of ['fr', 'en', 'de', 'es', 'it', 'pt-PT']) {
      const strings = read(`App/${locale}.lproj/InfoPlist.strings`);
      for (const key of keys) expect(strings).toMatch(new RegExp(`^${key} = ".+";$`, 'm'));
    }
  });

  it('liens captivia.net, iPhone seul, ni doublon ni changement à la relance', () => {
    expect(read('App/App.entitlements')).toContain('applinks:captivia.net');
    const xcode = read('App.xcodeproj/project.pbxproj');
    expect(xcode.match(/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/g)).toHaveLength(2);
    expect(xcode).not.toContain('TARGETED_DEVICE_FAMILY = "1,2"');
    const before = read('App/Info.plist');
    expect(before.match(/<key>CFBundleDisplayName<\/key>/g)).toHaveLength(1);
    prepare();
    expect(read('App/Info.plist')).toBe(before);
    expect(read('App.xcodeproj/project.pbxproj')).toBe(xcode);
  });
});
