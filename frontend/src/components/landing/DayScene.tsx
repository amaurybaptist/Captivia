'use client';

import { useState } from 'react';

export type Moment = 'morning' | 'day' | 'evening';

export interface DaySceneStop {
  moment: Moment;
  /** « Matin » */
  label: string;
  /** « 07:30 », écrit dans la langue de la page. */
  time: string;
  title: string;
  detail: string;
}

const srcSet = (moment: Moment) => `/images/places/moka-${moment}-800.webp 800w, /images/places/moka-${moment}-1600.webp 1600w`;
const SIZES = '(min-width: 1200px) 680px, (min-width: 1024px) 56vw, 100vw';

/**
 * Une journée de Moka en trois temps : le lieu, la lumière et ce qui l'attend changent ensemble.
 * Seul le matin est téléchargé d'emblée ; les autres vues viennent au premier geste.
 */
export function DayScene({ stops, legend, alt }: { stops: DaySceneStop[]; legend: string; alt: string }) {
  const [moment, setMoment] = useState<Moment>('morning');
  const [touched, setTouched] = useState(false);
  const wake = () => setTouched(true);

  return (
    <div data-place="dog" className="overflow-hidden rounded-card bg-tint" onPointerEnter={wake} onFocusCapture={wake}>
      <div className="relative aspect-[5/4] overflow-hidden sm:aspect-[8/5] lg:aspect-[5/4]" role="img" aria-label={alt}>
        {stops.map((stop) =>
          stop.moment === 'morning' || touched ? (
            // eslint-disable-next-line @next/next/no-img-element -- variantes produites à l'avance
            <img
              key={stop.moment}
              src={`/images/places/moka-${stop.moment}-800.webp`}
              srcSet={srcSet(stop.moment)}
              sizes={SIZES}
              alt=""
              fetchPriority={stop.moment === 'morning' ? 'high' : undefined}
              decoding="async"
              data-shown={stop.moment === moment}
              className="absolute inset-0 size-full object-cover object-bottom opacity-0 transition-opacity duration-700 data-[shown=true]:opacity-100"
            />
          ) : null,
        )}
      </div>
      <div className="grid gap-4 p-4 sm:p-6">
        <fieldset className="m-0 border-0 p-0">
          <legend className="sr-only">{legend}</legend>
          <div className="relative grid grid-cols-3 before:absolute before:inset-x-[16.66%] before:top-[1.375rem] before:h-0.5 before:bg-line">
            {stops.map((stop) => (
              <label key={stop.moment} className="group relative grid min-h-11 cursor-pointer justify-items-center text-ui font-medium text-ink-2 has-checked:text-ink">
                <input
                  type="radio"
                  name="moment"
                  value={stop.moment}
                  checked={stop.moment === moment}
                  onChange={() => {
                    wake();
                    setMoment(stop.moment);
                  }}
                  className="mt-3 mb-1.5 size-5! appearance-none rounded-full border-2 border-ink-2 bg-tint transition-shadow checked:border-ink checked:bg-ink checked:shadow-[0_0_0_4px_var(--lamp)]"
                />
                {stop.label}
              </label>
            ))}
          </div>
        </fieldset>
        {/* Les trois textes partagent la même case : la hauteur ne bouge pas d'un moment à l'autre. */}
        <div className="grid" aria-live="polite">
          {stops.map((stop) => (
            <p key={stop.moment} aria-hidden={stop.moment !== moment} data-shown={stop.moment === moment} className="invisible m-0 flex items-baseline gap-4 [grid-area:1/1] data-[shown=true]:visible">
              <span className="font-display text-h2 font-semibold tabular-nums text-ink">{stop.time}</span>
              <span className="min-w-0">
                <span className="block font-semibold text-ink">{stop.title}</span>
                <span className="block text-ui text-ink-2">{stop.detail}</span>
              </span>
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}
