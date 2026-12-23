'use client';

import { useId, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { animalDetailPath } from '@/lib/platform';
import { Button, Card, Field } from '@/components/ui';

/** Longueur du titre d'un acte au carnet ; au-delà, le texte entier passe dans les notes. */
const TITLE_MAX = 80;
const TEXT_MAX = 1000;

interface Props {
  animals: { id: string; name: string }[];
  token: string;
  today: string;
}

/** Première ligne en titre ; le reste, s'il y en a, dans les notes. */
export function noteRecord(text: string): { title: string; notes?: string } {
  const clean = text.trim();
  const [first] = clean.split('\n');
  if (first === clean && clean.length <= TITLE_MAX) return { title: clean };
  const cut = first.length > TITLE_MAX ? `${first.slice(0, TITLE_MAX).replace(/\s+\S*$/, '')}…` : first;
  return { title: cut, notes: clean };
}

/** Une remarque du jour (« a peu mangé »), écrite au carnet de santé sans ouvrir la fiche. */
export function DayNote({ animals, token, today }: Props) {
  const t = useTranslations();
  const ids = useId();
  const [animalId, setAnimalId] = useState(animals[0].id);
  const animal = animals.find(({ id }) => id === animalId) ?? animals[0];
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [saved, setSaved] = useState<{ animal: { id: string; name: string }; title: string }[]>([]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!text.trim()) {
      setError(t('care.note.empty'));
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      const record = noteRecord(text);
      await api.createAnimalHealthRecord(animal.id, { type: 'medical_history', date: today, ...record }, token);
      setSaved((previous) => [{ animal, title: record.title }, ...previous]);
      setText('');
    } catch (err) {
      setError(t(errorKey(err, { fallback: 'care.note.failed' })));
    }
    setBusy(false);
  };

  return (
    <Card as="section" title={t('care.note.title')} titleId={`${ids}-title`}>
      <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-3">
        {animals.length > 1 ? (
          <Field label={t('agenda.animalFilter')} id={`${ids}-animal`}>
            <select value={animal.id} onChange={(e) => setAnimalId(e.target.value)}>
              {animals.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Field
          label={animals.length > 1 ? t('care.note.label') : t('care.note.labelOf', { name: animal.name })}
          hint={t('care.note.hint')}
          error={error}
          id={`${ids}-text`}
        >
          <textarea
            rows={2}
            value={text}
            maxLength={TEXT_MAX}
            onChange={(e) => {
              setText(e.target.value);
              setError(undefined);
            }}
            className="field-sizing-content min-h-16"
          />
        </Field>
        <div>
          <Button type="submit" variant="secondary" loading={busy}>
            {t('care.note.save')}
          </Button>
        </div>
      </form>
      <div role="status" aria-live="polite">
        {saved.length > 0 ? (
          <ul className="m-0 mt-4 grid list-none gap-2 border-t border-line p-0 pt-3">
            {saved.map(({ animal: owner, title }, index) => (
              <li key={saved.length - index} className="text-ui text-ink-2">
                <span className="font-medium text-ok">{t('care.note.saved')}</span> {title}{' '}
                <Link href={`${animalDetailPath(owner.id)}#sante`}>{t('today.openSheet', { name: owner.name })}</Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Card>
  );
}
