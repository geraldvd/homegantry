import { useId, useState } from 'react';
import type { HelperSummary, Service } from '../types';
import ServiceIcon from './ServiceIcon';
import { safeHref } from '../lib/url';

/** How each helper status reads, and whether it needs attention (the card's warning marker). */
export const HELPER_STATUS: Record<
  HelperSummary['status'],
  { label: string; dot: string; warn: boolean }
> = {
  running: { label: 'Running', dot: 'bg-emerald-400', warn: false },
  completed: { label: 'Finished', dot: 'bg-gray-400', warn: false },
  stopped: { label: 'Stopped', dot: 'bg-amber-400', warn: true },
  restarting: { label: 'Restarting', dot: 'bg-amber-400', warn: true },
  unhealthy: { label: 'Unhealthy', dot: 'bg-amber-400', warn: true },
};

/** Helpers that are stopped, restarting or unhealthy. */
export function helpersNeedingAttention(helpers: readonly HelperSummary[]): number {
  return helpers.filter((h) => HELPER_STATUS[h.status]?.warn).length;
}

/**
 * M7: "+N helpers" under an app card. Expanding it lists every helper container with its status;
 * a stopped, restarting or unhealthy helper puts a warning marker on the toggle (the app's own
 * status is not changed).
 */
export default function HelpersDisclosure({ service }: { service: Service }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const helpers = service.helpers ?? [];
  if (helpers.length === 0) return null;
  const warn = helpersNeedingAttention(helpers);
  const count = `+${helpers.length} helper${helpers.length === 1 ? '' : 's'}`;

  return (
    <div className="mt-1.5">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${count} of ${service.name}${warn ? `, ${warn} needs attention` : ''}`}
        title={
          warn
            ? `${warn} helper${warn === 1 ? ' is' : 's are'} stopped, restarting or unhealthy`
            : 'Containers that belong to this app'
        }
        className={`inline-flex items-center gap-1.5 min-h-8 touch:min-h-11 px-2 rounded-md text-xs transition-colors ${
          warn
            ? 'bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
            : 'text-gray-400 hover:text-gray-200 hover:bg-surface-700'
        }`}
      >
        <svg
          aria-hidden="true"
          className={`w-3 h-3 transition-transform ${open ? '' : '-rotate-90'}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
        {count}
        {warn > 0 && (
          <>
            <svg
              data-helper-warning=""
              aria-hidden="true"
              className="w-3.5 h-3.5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
              />
            </svg>
            <span className="sr-only">, {warn} needs attention</span>
          </>
        )}
      </button>

      {open && (
        <ul
          id={listId}
          aria-label={`Helpers of ${service.name}`}
          className="mt-1 space-y-1 rounded-lg bg-surface-800/80 border border-surface-600/40 p-2"
        >
          {helpers.map((h) => (
            <HelperRow key={h.id} helper={h} />
          ))}
        </ul>
      )}
    </div>
  );
}

function HelperRow({ helper }: { helper: HelperSummary }) {
  const status = HELPER_STATUS[helper.status] ?? HELPER_STATUS.stopped;
  const href = helper.url ? safeHref(helper.url) : undefined;
  return (
    <li className="flex items-center gap-2 min-w-0 text-xs">
      <ServiceIcon slug={helper.icon} name={helper.name} size={16} decorative />
      <span className="min-w-0 flex-1 truncate">
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-gray-200 underline decoration-surface-600 hover:decoration-gray-300"
          >
            {helper.name}
          </a>
        ) : (
          <span className="text-gray-200">{helper.name}</span>
        )}{' '}
        <span className="text-gray-500">{helper.containerName}</span>
      </span>
      <span className="inline-flex items-center gap-1 shrink-0 text-gray-300">
        <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
        {status.label}
      </span>
    </li>
  );
}
