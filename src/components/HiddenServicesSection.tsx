import { useEffect, useRef, useState } from 'react';
import { getServices, updateOverride } from '../api/client';
import type { Service } from '../types';
import ServiceIcon from './ServiceIcon';

/** Editors only: the hidden services, each with a button to show it again. */
export default function HiddenServicesSection() {
  const [hidden, setHidden] = useState<Service[] | null>(null);
  const [error, setError] = useState('');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  /** The place of the row that was just shown: focus goes to the one that takes it. */
  const removedAt = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    getServices(true)
      .then((all) => {
        const rows = all.filter((s) => s.hidden).sort((a, b) => a.name.localeCompare(b.name));
        if (active) setHidden(rows);
      })
      .catch(() => {
        if (active) setError('Could not load the hidden services.');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (removedAt.current === null) return;
    const buttons = listRef.current?.querySelectorAll('button') ?? [];
    (buttons[Math.min(removedAt.current, buttons.length - 1)] ?? headingRef.current)?.focus();
    removedAt.current = null;
  }, [hidden]);

  const show = async (service: Service) => {
    setError('');
    try {
      await updateOverride(service.id, { hidden: false });
      setHidden((rows) => {
        removedAt.current = rows?.findIndex((s) => s.id === service.id) ?? null;
        return rows?.filter((s) => s.id !== service.id) ?? null;
      });
    } catch {
      setError(`${service.name} is still hidden: the change could not be saved.`);
    }
  };

  return (
    <div>
      <h3
        ref={headingRef}
        tabIndex={-1}
        className="text-sm font-semibold text-gray-300 mb-3 uppercase tracking-wider focus:outline-none"
      >
        Hidden services
      </h3>
      {error && (
        <p role="alert" className="text-sm text-red-400 mb-2">
          {error}
        </p>
      )}
      {hidden?.length === 0 && <p className="text-sm text-gray-400">No hidden services.</p>}
      {hidden && hidden.length > 0 && (
        <ul
          ref={listRef}
          aria-label="Hidden services"
          className="max-h-64 overflow-y-auto rounded-lg bg-surface-700/50 p-2 space-y-1"
        >
          {hidden.map((s) => (
            <li key={s.id} className="flex items-center gap-2 min-w-0">
              <ServiceIcon slug={s.icon} name={s.name} size={18} decorative />
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-gray-200 truncate">{s.name}</span>
                {s.container && (
                  <span className="block text-xs text-gray-400 truncate">{s.container.name}</span>
                )}
              </span>
              <button
                type="button"
                aria-label={`Show ${s.name}`}
                onClick={() => void show(s)}
                className="shrink-0 min-h-11 px-3 text-sm rounded-lg text-accent hover:bg-surface-700 transition-colors"
              >
                Show
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
