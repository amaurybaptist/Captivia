export type DeviceOs =
  | 'ios'
  | 'android'
  | 'windows'
  | 'macos'
  | 'linux'
  | 'chromeos';
export type DeviceBrowser =
  | 'chrome'
  | 'safari'
  | 'firefox'
  | 'edge'
  | 'opera'
  | 'samsung';

export interface DeviceDescription {
  os: DeviceOs | null;
  browser: DeviceBrowser | null;
  /** Session ouverte dans l'application installée, et non dans un navigateur. */
  app: boolean;
}

/**
 * Système et navigateur lus dans l'en-tête User-Agent, pour que la personne reconnaisse ses
 * appareils. Indication d'affichage seulement : la valeur vient du client, rien n'en dépend.
 */
export function describeUserAgent(ua: string | null): DeviceDescription {
  const value = ua ?? '';
  const os: DeviceOs | null = /iPhone|iPad|iPod/.test(value)
    ? 'ios'
    : /Android/.test(value)
      ? 'android'
      : /Windows/.test(value)
        ? 'windows'
        : /CrOS/.test(value)
          ? 'chromeos'
          : /Macintosh|Mac OS X/.test(value)
            ? 'macos'
            : /Linux|X11/.test(value)
              ? 'linux'
              : null;
  // Vues web de l'application : « wv » sur Android, aucun « Safari/ » sur iOS.
  const app =
    (os === 'android' && /; wv\)/.test(value)) ||
    (os === 'ios' && /AppleWebKit/.test(value) && !/Safari\//.test(value));
  const browser: DeviceBrowser | null = app
    ? null
    : /Edg(e|A|iOS)?\//.test(value)
      ? 'edge'
      : /OPR\/|OPiOS|Opera/.test(value)
        ? 'opera'
        : /SamsungBrowser/.test(value)
          ? 'samsung'
          : /Firefox\/|FxiOS/.test(value)
            ? 'firefox'
            : /Chrome\/|CriOS/.test(value)
              ? 'chrome'
              : /Safari\//.test(value)
                ? 'safari'
                : null;
  return { os, browser, app };
}
