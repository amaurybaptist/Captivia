'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import type { Animal, LostNoticeInput, LostNoticeState, PublicAnimalProfile, PublicContact } from '@/lib/api';
import { localDayKey } from '@/lib/dates';
import { Alert, Button, Field, Modal } from '@/components/ui';
import { PublicAnimalView } from './PublicAnimalView';
import { isValidContact, sexKey } from './format';

type ContactChoice = 'phone' | 'email' | 'relay';

export interface LostNoticeFormProps {
  open: boolean;
  onClose: () => void;
  animal: Animal;
  notice: LostNoticeState;
  /** Adresse du compte : proposée par un bouton, jamais remplie d'office (elle deviendrait publique). */
  accountEmail?: string | null;
  submitting: boolean;
  error?: string;
  onSubmit: (input: LostNoticeInput) => void;
}

interface Errors {
  since?: string;
  contact?: string;
}

/** Avis de recherche en deux temps : remplir, puis voir exactement ce qui sera public avant de publier. */
export function LostNoticeForm({ open, onClose, animal, notice, accountEmail, submitting, error, onSubmit }: LostNoticeFormProps) {
  const t = useTranslations('lostNotice');
  const [step, setStep] = useState<1 | 2>(1);
  const [since, setSince] = useState(() => notice.since ?? localDayKey(new Date()));
  const [place, setPlace] = useState(notice.place ?? '');
  const [marks, setMarks] = useState(notice.distinctiveMarks ?? '');
  const [message, setMessage] = useState(notice.message ?? '');
  const [choice, setChoice] = useState<ContactChoice>(notice.contact?.kind ?? ((notice.active || notice.lapsed) && notice.relay ? 'relay' : 'phone'));
  const [phone, setPhone] = useState(notice.contact?.kind === 'phone' ? notice.contact.value : '');
  const [email, setEmail] = useState(notice.contact?.kind === 'email' ? notice.contact.value : '');
  const [errors, setErrors] = useState<Errors>({});
  const sinceRef = useRef<HTMLInputElement>(null);
  const contactRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const contactName = useId();

  const now = new Date();
  const today = localDayKey(now);
  // Par le calendrier, pas « moins 24 h » : un jour de changement d'heure en compte 23 ou 25.
  const yesterday = localDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const contact: PublicContact | null = choice === 'relay' ? null : { kind: choice, value: (choice === 'phone' ? phone : email).trim() };

  const goToPreview = (event: FormEvent) => {
    event.preventDefault();
    const next: Errors = {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || since > today || since < '2000-01-01') next.since = t('sinceError');
    if (choice === 'relay' ? !notice.relay : !contact?.value) next.contact = t('contactError');
    else if (contact && !isValidContact(contact)) next.contact = t(choice === 'phone' ? 'phoneError' : 'emailError');
    setErrors(next);
    if (next.since) return sinceRef.current?.focus();
    if (next.contact) return contactRef.current?.focus();
    setStep(2);
    // Le contenu change sous le focus : on le porte sur l'aperçu, en haut de la modale.
    requestAnimationFrame(() => previewRef.current?.focus());
  };

  const input: LostNoticeInput = {
    since,
    place: place.trim(),
    message: message.trim(),
    distinctiveMarks: marks.trim(),
    ...(contact ? { contact: contact.value } : {}),
  };

  const preview: PublicAnimalProfile = {
    name: animal.name,
    species: notice.species,
    sex: animal.sex ?? null,
    birthYear: animal.birthDate ? new Date(animal.birthDate).getUTCFullYear() : null,
    photo: animal.photos?.[0] ?? null,
    lost: {
      since,
      place: input.place || null,
      message: input.message || null,
      distinctiveMarks: input.distinctiveMarks || null,
      contact,
      sterilized: notice.sterilized,
      identified: notice.identified,
      relay: notice.relay,
    },
  };

  const choices: { value: ContactChoice; label: string; help?: string; disabled?: boolean }[] = [
    { value: 'phone', label: t('contactPhone') },
    { value: 'email', label: t('contactEmail') },
    // Serveur sans envoi d'e-mails : confirmer son adresse n'y changerait rien, le choix disparaît.
    ...(notice.relayOffered
      ? [{ value: 'relay' as const, label: t('contactRelay'), help: t(notice.relay ? 'contactRelayHelp' : 'contactRelayUnavailable'), disabled: !notice.relay }]
      : []),
  ];

  const phoneField = (
    <Field label={t('phoneLabel')} hint={t('contactHint')} error={errors.contact} required>
      <input ref={contactRef} type="tel" inputMode="tel" autoComplete="tel" maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} />
    </Field>
  );
  const emailField = (
    <div className="grid justify-items-start gap-1">
      <Field label={t('emailLabel')} hint={t('contactHint')} error={errors.contact} required className="w-full">
        <input ref={contactRef} type="email" inputMode="email" autoComplete="email" maxLength={120} value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      {accountEmail && email.trim() !== accountEmail ? (
        <Button variant="quiet" size="sm" onClick={() => setEmail(accountEmail)}>
          {t('useAccountEmail')}
        </Button>
      ) : null}
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={step === 2 ? t('previewTitle') : notice.active || notice.lapsed ? t('editTitle') : t('formTitle', { name: animal.name })}
      size="lg"
      dismissible={!submitting}
      closeOnOverlayClick={false}
    >
      <p className="m-0 -mt-3 mb-4 font-mono text-meta text-ink-2">{t('step', { step: String(step) })}</p>
      {step === 1 ? (
        <form onSubmit={goToPreview} noValidate className="grid gap-5">
          {animal.photos?.[0] ? null : <Alert severity="info" title={t('photoMissing')} />}
          <Field label={t('sinceLabel', { sex: sexKey(animal.sex) })} error={errors.since} required>
            <input ref={sinceRef} type="date" max={today} min="2000-01-01" value={since} onChange={(e) => setSince(e.target.value)} />
          </Field>
          <div className="-mt-3 flex flex-wrap gap-2">
            {[
              { day: today, label: t('today') },
              { day: yesterday, label: t('yesterday') },
            ].map(({ day, label }) => (
              <Button key={day} variant={since === day ? 'secondary' : 'quiet'} size="sm" aria-pressed={since === day} onClick={() => setSince(day)}>
                {label}
              </Button>
            ))}
          </div>
          <Field label={t('placeLabel')} hint={t('placeHint')}>
            <input type="text" maxLength={200} autoComplete="off" value={place} onChange={(e) => setPlace(e.target.value)} />
          </Field>
          <fieldset className="m-0 grid min-w-0 gap-3 border-0 p-0">
            <legend className="mb-2 p-0 text-ui font-medium text-ink">{t('contactLegend')}</legend>
            <div className="grid gap-1">
              {choices.map((option) => (
                <div key={option.value} className="grid gap-2">
                  <label className={`flex min-h-11 items-start gap-3 py-2 ${option.disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
                    <input
                      type="radio"
                      name={contactName}
                      value={option.value}
                      checked={choice === option.value}
                      disabled={option.disabled}
                      onChange={() => {
                        setChoice(option.value);
                        setErrors((current) => ({ ...current, contact: undefined }));
                      }}
                      className="mt-0.5 size-5 shrink-0"
                    />
                    <span className="grid gap-0.5">
                      <span className={option.disabled ? 'text-body text-ink-2' : 'text-body text-ink'}>{option.label}</span>
                      {option.help ? <span className="text-meta text-ink-2">{option.help}</span> : null}
                    </span>
                  </label>
                  {option.value === 'phone' && choice === 'phone' ? phoneField : null}
                  {option.value === 'email' && choice === 'email' ? emailField : null}
                </div>
              ))}
            </div>
          </fieldset>

          <Field label={t('marksLabel')} hint={t('marksHint')}>
            <textarea rows={2} maxLength={500} value={marks} onChange={(e) => setMarks(e.target.value)} />
          </Field>
          <Field label={t('messageLabel')} hint={t('messageHint')}>
            <textarea rows={3} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} />
          </Field>

          <div className="flex flex-wrap gap-3 border-t border-line pt-4">
            <Button type="submit">{t('preview')}</Button>
          </div>
        </form>
      ) : (
        <div className="grid gap-4">
          <div ref={previewRef} tabIndex={-1} className="grid gap-1 outline-none">
            <p className="m-0 text-body text-ink">{t('previewIntro')}</p>
            <p className="m-0 text-ui text-ink-2">{t('previewPrivate')}</p>
          </div>
          <div className="rounded-control border border-line-strong bg-paper p-4">
            <PublicAnimalView profile={preview} preview />
          </div>
          {error ? (
            <p role="alert" className="m-0 text-ui font-medium text-danger">
              {error}
            </p>
          ) : null}
          {/* Toujours sous le pouce : l'aperçu est plus haut que l'écran d'un téléphone. */}
          <div className="sticky -bottom-6 -mb-6 flex flex-wrap gap-3 border-t border-line bg-surface py-4">
            <Button onClick={() => onSubmit(input)} loading={submitting}>
              {t(notice.active ? 'update' : 'publish')}
            </Button>
            <Button variant="secondary" onClick={() => setStep(1)} disabled={submitting}>
              {t('back')}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
