import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { isPremiumLocked, sectionErrorKey } from './sectionErrors';

export type Notify = (message: string, type?: 'success' | 'error' | 'info') => void;

type Errors<V> = Partial<Record<keyof V, string>>;

/** Fonction à ouvrir quand la fiche le demande (menu « Ajouter ») ; honorée même avant le montage. */
export function useCreateRequest(request: number, open: () => void) {
  // Départ à 0 : une demande faite pendant le téléchargement de la section est honorée au montage.
  const handled = useRef(0);
  const latest = useRef(open);
  useEffect(() => {
    latest.current = open;
  });
  useEffect(() => {
    if (request === handled.current) return;
    handled.current = request;
    latest.current();
  }, [request]);
}

/**
 * État d'un formulaire de section : ouverture en création ou en modification, valeurs gardées en
 * chaîne, erreurs par champ, envoi. Après un enregistrement, la section seule est relue.
 */
export function useRecordForm<V extends object>({
  blank,
  reload,
  notify,
  lockedKey,
}: {
  blank: () => V;
  reload: () => Promise<void>;
  notify: Notify;
  /** Message d'un refus 403, pour une rubrique réservée à l'abonnement. */
  lockedKey?: string;
}) {
  const t = useTranslations();
  const [state, setState] = useState<{ open: boolean; id: string | null; values: V }>(() => ({ open: false, id: null, values: blank() }));
  const [errors, setErrors] = useState<Errors<V>>({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const start = (id: string | null, values: V) => {
    setErrors({});
    setError('');
    setState({ open: true, id, values });
  };

  return {
    open: state.open,
    /** Identifiant de l'entrée modifiée ; `null` pour une création. */
    id: state.id,
    editing: state.id !== null,
    values: state.values,
    errors,
    error,
    submitting,
    setError,
    create: (initial?: Partial<V>) => start(null, { ...blank(), ...initial }),
    edit: (id: string, values: V) => start(id, values),
    close: () => setState((previous) => ({ ...previous, open: false })),
    /** Modifie des champs ; leurs erreurs et le message général s'effacent, la saisie a changé. */
    set: (patch: Partial<V>) => {
      setState((previous) => ({ ...previous, values: { ...previous.values, ...patch } }));
      setErrors((previous) => {
        const next = { ...previous };
        for (const key of Object.keys(patch) as (keyof V)[]) delete next[key];
        return next;
      });
      setError('');
    },
    /** Pose les erreurs de champ ; `true` s'il n'y en a aucune. */
    validate: (found: Errors<V>): boolean => {
      const kept = Object.fromEntries(Object.entries(found).filter(([, message]) => message)) as Errors<V>;
      setErrors(kept);
      setError('');
      return Object.keys(kept).length === 0;
    },
    save: async (send: () => Promise<unknown>, message = t('animals.forms.saved')) => {
      setSubmitting(true);
      setError('');
      try {
        await send();
      } catch (err) {
        console.error('Error saving animal record:', err);
        setError(t(lockedKey && isPremiumLocked(err) ? lockedKey : sectionErrorKey(err)));
        return;
      } finally {
        setSubmitting(false);
      }
      setState((previous) => ({ ...previous, open: false }));
      notify(message, 'success');
      await reload();
    },
  };
}

/** Suppression confirmée d'une entrée ; l'échec se dit dans la fenêtre, qui reste ouverte. */
export function useRemoval({ remove, reload, notify }: { remove: (id: string) => Promise<unknown>; reload: () => Promise<void>; notify: Notify }) {
  const t = useTranslations();
  const [target, setTarget] = useState<{ id: string; name: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  return {
    ask: (id: string, name: string) => {
      setError('');
      setTarget({ id, name });
      setOpen(true);
    },
    dialog: {
      open,
      // Le nom reste en place pendant la fermeture animée.
      title: t('animals.forms.deleteTitle', { name: target?.name ?? '' }),
      message: t('animals.forms.deleteText'),
      busy,
      error,
      onCancel: () => setOpen(false),
      onConfirm: async () => {
        if (!target) return;
        setBusy(true);
        setError('');
        try {
          await remove(target.id);
        } catch (err) {
          console.error('Error deleting animal record:', err);
          setError(t(sectionErrorKey(err, 'animals.sectionErrors.deleteFailed')));
          return;
        } finally {
          setBusy(false);
        }
        setOpen(false);
        notify(t('animals.forms.deleted'), 'success');
        await reload();
      },
    },
  };
}

/** Action directe sur une entrée (arrêter, reprendre, annuler) : son échec se dit, jamais avalé. */
export function useDirectAction({ reload, notify }: { reload: () => Promise<void>; notify: Notify }) {
  const t = useTranslations();
  const [busyId, setBusyId] = useState<string | null>(null);
  return {
    busyId,
    run: async (id: string, send: () => Promise<unknown>, message?: string) => {
      setBusyId(id);
      try {
        await send();
        if (message) notify(message, 'success');
        await reload();
      } catch (err) {
        console.error('Error updating animal record:', err);
        notify(t(sectionErrorKey(err)), 'error');
      } finally {
        setBusyId(null);
      }
    },
  };
}
