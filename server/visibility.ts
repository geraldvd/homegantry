/**
 * What a visitor may see of the services: one place for the REST API, the live updates (which are
 * the same for everybody) and the question whether a card changed.
 */
import { getStackConfig } from './storage.js';
import type { Service } from './types.js';

export function stackVisible(stack: string | undefined): boolean {
  return !stack || getStackConfig(stack).visible;
}

export function isVisible(s: Service): boolean {
  return !s.hidden && stackVisible(s.stack);
}

/** The card without the helpers that come from a hidden stack. */
export function visitorCard(s: Service): Service {
  if (!s.helpers?.some((h) => !stackVisible(h.stack))) return s;
  return { ...s, helpers: s.helpers.filter((h) => stackVisible(h.stack)) };
}
