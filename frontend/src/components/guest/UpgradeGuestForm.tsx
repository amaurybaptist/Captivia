'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { upgradeGuestAccount } from '@/lib/guest';
import { useNextPath, withNext } from '@/lib/return-path';
import { AccountFields } from '@/components/auth/AccountFields';
import { useAccountForm } from '@/components/auth/useAccountForm';
import { Button } from '@/components/ui';

export interface UpgradeGuestFormProps {
  /** Appelé après la conversion (la session est déjà renouvelée dans AuthContext). */
  onUpgraded?: (email: string) => void;
}

/**
 * Conversion invité → compte (POST /auth/upgrade) : e-mail, mot de passe, CGU et âge, comme
 * l'inscription. Le même utilisateur est conservé (animaux, carnet, rappels) ; la nouvelle paire
 * de jetons remplace la session invité sans rechargement de la page. Adresse déjà prise : on se
 * connecte à ce compte, et l'animal y est rattaché (`handOverGuest`).
 */
export function UpgradeGuestForm({ onUpgraded }: UpgradeGuestFormProps) {
  const t = useTranslations('guest');
  const locale = useLocale();
  const { token, login } = useAuth();
  const next = useNextPath();
  const form = useAccountForm();
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.validate() || !token) return;
    setSubmitting(true);
    try {
      const email = form.email.trim();
      const session = await upgradeGuestAccount(token, {
        email,
        password: form.password,
        locale,
        acceptTerms: form.acceptTerms,
        ageConfirmed: form.ageConfirmed,
      });
      login(session.accessToken, session.user, session.refreshToken);
      onUpgraded?.(session.user.email ?? email);
    } catch (err) {
      form.showApiError(err, 'guest.upgradeError');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-5">
      <AccountFields form={form} loginHref={withNext('/login', next)} />
      <Button type="submit" size="lg" fullWidth loading={submitting}>
        {t('upgradeSubmit')}
      </Button>
    </form>
  );
}

export default UpgradeGuestForm;
