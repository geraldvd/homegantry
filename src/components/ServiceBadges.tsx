import type { ExposureLevel, Service } from '../types';
import { EXPOSURE, openerHelpers } from '../lib/exposure';
import { serviceStatus, type StatusTone } from '../lib/status';
import WarningIcon from './WarningIcon';

const BADGE =
  'inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium leading-none whitespace-nowrap';

const TONE: Record<StatusTone, { badge: string; dot: string }> = {
  up: { badge: 'bg-emerald-500/15 text-emerald-300', dot: 'bg-emerald-400' },
  running: { badge: 'bg-surface-600/60 text-gray-300', dot: 'bg-emerald-400' },
  down: { badge: 'bg-red-500/15 text-red-300', dot: 'bg-red-400' },
  warning: { badge: 'bg-amber-500/15 text-amber-300', dot: 'bg-amber-400' },
  neutral: { badge: 'bg-gray-500/20 text-gray-300', dot: 'bg-gray-400' },
};

/** How a service or helper is exposed; the tooltip says what that is based on. */
export function ExposureBadge({ level, source }: { level: ExposureLevel; source?: string }) {
  const exposure = EXPOSURE[level];
  return (
    <span
      className={`${BADGE} ${exposure.className}`}
      title={`Exposure: ${exposure.meaning}. ${source ?? ''}`.trim()}
    >
      {exposure.label}
    </span>
  );
}

/** The card's one status (#33), the exposure badge and a warning about a more open helper. */
export default function ServiceBadges({
  service,
  showStatus,
}: {
  service: Service;
  showStatus: boolean;
}) {
  const status = showStatus ? serviceStatus(service) : undefined;
  const open = openerHelpers(service);
  if (!service.exposure && !status && open.length === 0) return null;

  return (
    <span className="inline-flex flex-wrap items-center gap-1 min-w-0">
      {status && (
        <span className={`${BADGE} ${TONE[status.tone].badge}`} title={status.detail}>
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full ${TONE[status.tone].dot}`}
          />
          {status.label}
        </span>
      )}
      {service.exposure && (
        <ExposureBadge level={service.exposure} source={service.exposureSource} />
      )}
      {open[0] && (
        <span
          className={`${BADGE} bg-amber-500/15 text-amber-300`}
          title={`Less protected than this app: ${open
            .map((h) => `${h.name} (${EXPOSURE[h.exposure].label})`)
            .join(', ')}`}
        >
          <WarningIcon className="w-3 h-3" />
          Helper: {EXPOSURE[open[0].exposure].label}
        </span>
      )}
    </span>
  );
}
