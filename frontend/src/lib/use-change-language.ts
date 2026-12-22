'use client';

import { useCallback, useState } from 'react';
import { getPathname, usePathname, useRouter } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import type { Locale } from '../../i18n/routing';
import { api } from './api';
import { setFlash } from './flash';
import { hardNavigate } from './hard-navigate';
import { IS_MOBILE_BUILD } from './platform';

/** Attente maximale de l'enregistrement : la langue de l'écran change de toute façon. */
export const SAVE_TIMEOUT_MS = 4_000;

/**
 * Change la langue du site ET celle du compte (e-mails, notifications, calendrier). L'enregistrement
 * précède la navigation, qui recharge la page et annulerait une requête encore en route. S'il échoue,
 * l'écran change quand même et la personne sait que ses e-mails n'ont pas suivi.
 */
export function useChangeLanguage({ confirm = false }: { confirm?: boolean } = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, token, saveUser } = useAuth();
  const [saving, setSaving] = useState(false);

  const navigate = useCallback(
    (target: Locale) => {
      // Le fragment suit : la page de garde y porte son lien, sans lequel elle ne s'ouvre plus.
      const search = typeof window !== 'undefined' ? window.location.search + window.location.hash : '';
      if (IS_MOBILE_BUILD) {
        // App (export statique, `localePrefix: 'always'`) : pas de middleware, la navigation client suffit.
        router.replace(`${pathname}${search}`, { locale: target });
        return;
      }
      // Web (`localePrefix: 'as-needed'`) : la locale par défaut n'a pas de préfixe, c'est le cookie
      // NEXT_LOCALE qui la départage côté middleware. Une navigation client vers `/` gardait l'ancien
      // cookie (ex. `en`) et donc le contenu anglais : on écrit le cookie puis on recharge la page cible.
      document.cookie = `NEXT_LOCALE=${target}; path=/; max-age=31536000; samesite=lax`;
      hardNavigate(`${getPathname({ href: pathname, locale: target })}${search}`);
    },
    [pathname, router],
  );

  const changeLanguage = useCallback(
    async (target: Locale): Promise<void> => {
      if (user && token) {
        setSaving(true);
        try {
          const profile = await Promise.race([
            api.updateProfile(token, { locale: target }),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), SAVE_TIMEOUT_MS)),
          ]);
          saveUser(profile);
          if (confirm) setFlash({ key: 'account.languageSaved' });
        } catch {
          setFlash({ key: 'account.languageNotSaved', tone: 'info' });
        }
        setSaving(false);
      }
      navigate(target);
    },
    [user, token, saveUser, confirm, navigate],
  );

  return { changeLanguage, saving };
}
