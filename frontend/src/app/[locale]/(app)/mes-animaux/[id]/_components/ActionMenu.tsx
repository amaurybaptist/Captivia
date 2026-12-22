'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Button, cx, type ButtonProps } from '@/components/ui';

export interface MenuAction {
  key: string;
  label: string;
  icon?: LucideIcon;
  tone?: 'default' | 'danger';
  /** Destination (lien) ou action (bouton) : l'un ou l'autre. */
  href?: string;
  onSelect?: () => void;
}

interface ActionMenuProps {
  /** Nom du bouton et du menu, lu par les lecteurs d'écran. */
  label: string;
  actions: MenuAction[];
  /** Contenu du bouton : une icône seule, ou une icône et un mot. */
  children: ReactNode;
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  /** Bord du bouton sur lequel le menu s'aligne. */
  align?: 'start' | 'end';
  loading?: boolean;
  className?: string;
  buttonClassName?: string;
}

const ITEM =
  'flex min-h-11 w-full items-center gap-3 rounded-control px-3 py-2 text-left text-ui font-medium no-underline transition-colors hover:bg-sunken focus-visible:bg-sunken';

/** Hauteur d'une ligne et marges du menu, pour choisir son côté avant de l'afficher. */
const ITEM_HEIGHT = 46;
const MENU_PADDING = 14;

/**
 * Bouton qui ouvre une courte liste d'actions nommées. Flèches, Début et Fin parcourent la liste,
 * Échap la ferme et rend le focus au bouton, Tab en sort. Le menu s'ouvre du côté où il tient.
 */
export default function ActionMenu({ label, actions, children, variant = 'quiet', size = 'sm', align = 'end', loading, className, buttonClassName }: ActionMenuProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<'top' | 'bottom'>('bottom');
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) buttonRef.current?.focus();
  };

  const show = () => {
    const button = buttonRef.current?.getBoundingClientRect();
    if (button) {
      const height = actions.length * ITEM_HEIGHT + MENU_PADDING;
      // Barre d'onglets et barre d'actions comprises : 140 px réservés en bas d'écran sur téléphone.
      const below = window.innerHeight - button.bottom - (window.innerWidth < 1024 ? 140 : 16);
      setSide(below >= height || button.top < height ? 'bottom' : 'top');
    }
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (open) items()[0]?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const onMenuKeyDown = (event: KeyboardEvent) => {
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLElement);
    const moves: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: list.length - 1 };
    if (event.key in moves) {
      event.preventDefault();
      list[(moves[event.key] + list.length) % list.length]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  if (actions.length === 0) return null;

  return (
    <div ref={rootRef} className={cx('relative inline-flex', className)}>
      <Button
        ref={buttonRef}
        variant={variant}
        size={size}
        loading={loading}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        className={buttonClassName}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown') return;
          event.preventDefault();
          show();
        }}
      >
        {children}
      </Button>
      {open ? (
        <div
          ref={menuRef}
          id={id}
          role="menu"
          aria-label={label}
          tabIndex={-1}
          onKeyDown={onMenuKeyDown}
          className={cx(
            'absolute z-40 grid w-max min-w-52 max-w-[min(20rem,calc(100vw-2rem))] gap-0.5 rounded-card border border-line-strong bg-surface p-1.5 shadow-overlay',
            side === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
            align === 'end' ? 'right-0' : 'left-0',
          )}
        >
          {actions.map(({ key, label: text, icon: Icon, tone, href, onSelect }) => {
            const className = cx(ITEM, tone === 'danger' ? 'text-danger' : 'text-ink');
            const content = (
              <>
                {Icon ? <Icon size={18} strokeWidth={1.75} aria-hidden="true" className="shrink-0" /> : null}
                <span className="min-w-0">{text}</span>
              </>
            );
            return href ? (
              <Link key={key} href={href} role="menuitem" tabIndex={-1} className={className} onClick={() => setOpen(false)}>
                {content}
              </Link>
            ) : (
              <button
                key={key}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={className}
                onClick={() => {
                  // Le bouton du menu reprend le focus d'abord : une modale ouverte ensuite le lui rendra.
                  close(true);
                  onSelect?.();
                }}
              >
                {content}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
