/**
 * What the saved files must look like. Checked by type only, not with the rules for new changes
 * (validation.ts): links and long texts saved by older versions must stay readable, and sanitize.ts
 * filters what leaves the server. Unknown fields are kept for people who switch between versions.
 *
 * Each function returns the usable part and whether something was wrong. What is unclear about
 * hiding counts as hidden.
 */
import type { DashboardSettings, ManualService, ServiceOverride, StackConfig } from './types.js';

export interface Checked<T> {
  value: T;
  ok: boolean;
}
export type Check<T> = (raw: unknown, fallback: T) => Checked<T>;

type Row = Record<string, unknown>;
type FieldCheck = (value: unknown) => boolean;

const isRecord = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v);
const isString: FieldCheck = (v) => typeof v === 'string';
const isBoolean: FieldCheck = (v) => typeof v === 'boolean';
const isNumber: FieldCheck = (v) => typeof v === 'number' && Number.isFinite(v);
const oneOf =
  (...values: string[]): FieldCheck =>
  (v) =>
    values.includes(v as string);

/** The fields of `row` without the ones that have a wrong type. */
function goodFields(row: Row, checks: Record<string, FieldCheck>): Checked<Row> {
  const entries = Object.entries(row);
  const good = entries.filter(([k, v]) => !Object.hasOwn(checks, k) || checks[k]!(v));
  return { value: Object.fromEntries(good), ok: good.length === entries.length };
}

/** Check every entry of an object; `fromEntries` also keeps a key like `__proto__` harmless. */
function eachEntry<T>(raw: unknown, check: (entry: unknown) => Checked<T>) {
  if (!isRecord(raw)) return { value: {}, ok: false };
  const entries = Object.entries(raw).map(([key, entry]) => [key, check(entry)] as const);
  return {
    value: Object.fromEntries(entries.map(([key, e]) => [key, e.value])),
    ok: entries.every(([, e]) => e.ok),
  };
}

const OVERRIDE_FIELDS = {
  displayName: isString,
  url: isString,
  icon: isString,
  category: isString,
  description: isString,
  hidden: isBoolean,
  sortOrder: isNumber,
  healthcheck: isBoolean,
  partOf: isString,
  containerId: isString,
  reported: isBoolean,
};

export const checkOverrides: Check<Record<string, ServiceOverride>> = (raw) =>
  eachEntry<ServiceOverride>(raw, (entry) => {
    if (!isRecord(entry)) return { value: { hidden: true }, ok: false };
    const { value, ok } = goodFields(entry, OVERRIDE_FIELDS);
    if (Object.hasOwn(entry, 'hidden') && !isBoolean(entry.hidden)) value.hidden = true;
    return { value, ok };
  });

export const checkStacks: Check<Record<string, StackConfig>> = (raw) =>
  eachEntry<StackConfig>(raw, (entry) => {
    if (!isRecord(entry)) return { value: { visible: false }, ok: false };
    const { value, ok } = goodFields(entry, {
      visible: isBoolean,
      icon: isString,
      displayName: isString,
    });
    const visible = value.visible === true;
    return { value: { ...value, visible }, ok: ok && isBoolean(value.visible) };
  });

const MANUAL_FIELDS = {
  url: isString,
  icon: isString,
  category: isString,
  description: isString,
  sortOrder: isNumber,
  healthcheck: isBoolean,
};
const MANUAL_DEFAULTS = { url: '#', icon: '', category: '', description: '', sortOrder: 0 };

export const checkManualServices: Check<ManualService[]> = (raw) => {
  if (!Array.isArray(raw)) return { value: [], ok: false };
  const usable = raw.filter(
    (m): m is Row => isRecord(m) && isString(m.id) && isString(m.displayName),
  );
  const checked = usable.map((m) => goodFields(m, MANUAL_FIELDS));
  return {
    value: checked.map((c) => ({ ...MANUAL_DEFAULTS, ...c.value }) as unknown as ManualService),
    ok: usable.length === raw.length && checked.every((c) => c.ok),
  };
};

/** A wrong setting gets its default; a missing one stays missing, as for files of older versions. */
export const checkSettings: Check<DashboardSettings> = (raw, fallback) => {
  if (!isRecord(raw)) return { value: fallback, ok: false };
  const { value, ok } = goodFields(raw, {
    dashboardTitle: isString,
    columns: isNumber,
    showStatus: isBoolean,
    layout: oneOf('grid', 'list'),
    showStopped: isBoolean,
    groupBy: oneOf('category', 'stack', 'host'),
    showHelpersSeparately: isBoolean,
  });
  const defaults = Object.entries(fallback).filter(
    ([key]) => Object.hasOwn(raw, key) && !Object.hasOwn(value, key),
  );
  return { value: { ...value, ...Object.fromEntries(defaults) } as DashboardSettings, ok };
};
