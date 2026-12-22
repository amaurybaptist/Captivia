'use client';

import { useCallback, useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Button, Field, Modal } from '@/components/ui';
import { errorKey } from '@/lib/api-errors';
import { habitatProjects, type HabitatProject } from '@/lib/habitat/studio/projects';
import type { HabitatSnapshot } from '@/lib/habitat/studio/snapshot';

export interface StudioProjectsProps {
  token: string;
  snapshot: HabitatSnapshot;
  suggestedName: string;
  onOpen: (snapshot: HabitatSnapshot) => void;
  /** Abonnement terminé : ouvrir et supprimer, pas enregistrer. Sans projet, rien ne s'affiche. */
  readOnly?: boolean;
}

const ERRORS = { statuses: { 403: 'habitatStudio.projects.premiumOnly', 404: 'habitatStudio.projects.missing', 409: 'habitatStudio.projects.conflict' } };

/** Projets enregistrés dans le compte : enregistrer (Premium), rouvrir, supprimer. */
export function StudioProjects({ token, snapshot, suggestedName, onOpen, readOnly = false }: StudioProjectsProps) {
  const t = useTranslations();
  const format = useFormatter();
  const [projects, setProjects] = useState<HabitatProject[] | null>(null);
  const [name, setName] = useState('');
  const [current, setCurrent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState<HabitatProject | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    habitatProjects
      .list(token)
      .then((list) => {
        if (!cancelled) {
          setProjects(list);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(errorKey(err, ERRORS));
      });
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  const run = useCallback(async (action: () => Promise<string>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setNotice(await action());
      setAttempt((n) => n + 1);
    } catch (err) {
      setError(errorKey(err, ERRORS));
    } finally {
      setBusy(false);
    }
  }, []);

  const open = projects?.find((p) => p.id === current) ?? null;
  const title = name.trim() || open?.name || suggestedName;
  if (readOnly && !projects?.length && !notice) return null;
  return (
    <section aria-labelledby="habitat-projects" className="noprint grid gap-4">
      <h2 id="habitat-projects" className="m-0 text-h3">
        {t('habitatStudio.projects.title')}
      </h2>
      {readOnly ? (
        <p className="m-0 text-ui text-ink-2">{t('habitatStudio.projects.kept')}</p>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t('habitatStudio.projects.name')} className="min-w-0 flex-1 basis-60">
            <input type="text" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          {open ? (
            <Button
              loading={busy}
              onClick={() =>
                void run(async () => {
                  await habitatProjects.update(token, open, title.slice(0, 80), snapshot);
                  return t('habitatStudio.projects.saved', { name: title });
                })
              }
            >
              {t('common.save')}
            </Button>
          ) : null}
          <Button
            variant={open ? 'secondary' : 'primary'}
            loading={busy && !open}
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const created = await habitatProjects.create(token, title.slice(0, 80), snapshot);
                setCurrent(created?.id ?? null);
                setName('');
                return t('habitatStudio.projects.saved', { name: title });
              })
            }
          >
            {open ? t('habitatStudio.projects.saveCopy') : t('habitatStudio.projects.saveNew')}
          </Button>
        </div>
      )}
      <p role="status" className="m-0 min-h-5 text-ui text-ink-2">
        {notice}
      </p>
      {error ? (
        <p role="alert" className="m-0 flex flex-wrap items-center gap-3 text-ui text-danger">
          {t(error)}
          <Button size="sm" variant="quiet" onClick={() => setAttempt((n) => n + 1)}>
            {t('common.retry')}
          </Button>
        </p>
      ) : null}
      {projects && projects.length > 0 ? (
        <ul className="m-0 grid list-none p-0">
          {projects.map((project) => (
            <li key={project.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line py-2.5">
              <span className="min-w-0">
                <span className="block font-medium wrap-anywhere text-ink">{project.name}</span>
                <time dateTime={project.updatedAt} className="text-meta text-ink-2">
                  {format.dateTime(new Date(project.updatedAt), { dateStyle: 'medium' })}
                </time>
              </span>
              <span className="flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setCurrent(project.id);
                    setName(project.name);
                    onOpen(project.snapshot);
                  }}
                >
                  {t('habitatStudio.projects.open')}
                </Button>
                <Button size="sm" variant="quiet" aria-label={t('habitatStudio.projects.removeNamed', { name: project.name })} onClick={() => setRemoving(project)}>
                  {t('common.delete')}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : projects ? (
        <p className="m-0 text-ui text-ink-2">{t('habitatStudio.projects.empty')}</p>
      ) : null}
      <Modal open={removing !== null} onClose={() => setRemoving(null)} variant="alertdialog" size="md" hideCloseButton title={t('habitatStudio.projects.removeTitle', { name: removing?.name ?? '' })} description={t('common.confirmDelete')}>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => setRemoving(null)}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={() => {
              const project = removing;
              if (!project) return;
              void run(async () => {
                await habitatProjects.remove(token, project);
                if (current === project.id) setCurrent(null);
                setRemoving(null);
                return t('habitatStudio.projects.removed', { name: project.name });
              });
            }}
          >
            {t('common.delete')}
          </Button>
        </div>
      </Modal>
    </section>
  );
}
