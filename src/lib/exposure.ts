import type { ExposureLevel, HelperSummary, Service } from '../types';

export const EXPOSURE: Record<
  ExposureLevel,
  { label: string; className: string; meaning: string; strictness: number }
> = {
  public: {
    label: 'Public',
    className: 'bg-amber-500/15 text-amber-300',
    meaning: 'reachable without a login',
    strictness: 0,
  },
  unknown: {
    label: 'Unknown',
    className: 'bg-gray-500/20 text-gray-300',
    meaning: 'could not be determined',
    strictness: 1,
  },
  sso: {
    label: 'SSO',
    className: 'bg-sky-500/15 text-sky-300',
    meaning: 'behind a login',
    strictness: 2,
  },
  private: {
    label: 'Private',
    className: 'bg-emerald-500/15 text-emerald-300',
    meaning: 'only reachable from allowed networks (e.g. LAN or VPN)',
    strictness: 3,
  },
};

type ExposedHelper = HelperSummary & { exposure: ExposureLevel };

/**
 * Helpers that are less protected than their app, the most open one first. An app without a route
 * shows no badge, so there a public or unknown helper counts.
 */
export function openerHelpers(service: Service): ExposedHelper[] {
  const own = EXPOSURE[service.exposure ?? 'sso'].strictness;
  return (service.helpers ?? [])
    .filter((h): h is ExposedHelper => !!h.exposure && EXPOSURE[h.exposure].strictness < own)
    .sort((a, b) => EXPOSURE[a.exposure].strictness - EXPOSURE[b.exposure].strictness);
}
