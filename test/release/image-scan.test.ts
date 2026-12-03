import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

interface IgnoreRule {
  vulnerability?: string;
  reason?: string;
  package?: { name?: string };
}

const config = parse(fs.readFileSync(path.resolve('.grype.yaml'), 'utf-8')) as {
  ignore?: IgnoreRule[];
};

/** What is wrong with an ignore rule, or `null`. */
function problem(rule: IgnoreRule): string | null {
  if (!/^(CVE-\d{4}-\d+|GHSA-[\w-]+)$/.test(rule.vulnerability ?? '')) {
    return 'names no CVE or GHSA id';
  }
  if ((rule.reason?.trim().length ?? 0) < 20) return 'gives no reason';
  return null;
}

describe('.grype.yaml', () => {
  it('has an ignore list', () => {
    expect(Array.isArray(config.ignore)).toBe(true);
  });

  it('gives every accepted finding an id and a reason', () => {
    const problems = (config.ignore ?? [])
      .map((rule) => [rule.vulnerability, problem(rule)])
      .filter(([, p]) => p !== null);
    expect(problems).toEqual([]);
  });

  it('rejects rules without a reason or id', () => {
    expect(problem({ vulnerability: 'CVE-2026-00000' })).toBe('gives no reason');
    expect(problem({ vulnerability: 'CVE-2026-00000', reason: 'ok' })).toBe('gives no reason');
    expect(problem({ reason: 'A long enough reason for the test.' })).toBe(
      'names no CVE or GHSA id',
    );
    expect(
      problem({
        vulnerability: 'GHSA-abcd-efgh-ijkl',
        reason: 'Only reachable through a CLI the image never runs.',
      }),
    ).toBeNull();
  });
});

describe('image build', () => {
  const dockerfile = fs.readFileSync(path.resolve('Dockerfile'), 'utf-8');
  const ci = fs.readFileSync(path.resolve('.github/workflows/ci.yml'), 'utf-8');

  it('re-runs apk upgrade on every CI build instead of reusing a cached layer', () => {
    const runtime = dockerfile.slice(dockerfile.lastIndexOf('\nFROM '));
    const arg = runtime.indexOf('ARG APK_REFRESH');
    const upgrade = runtime.search(/^RUN .*apk upgrade/m);
    expect(arg).toBeGreaterThan(-1);
    expect(upgrade).toBeGreaterThan(arg);
  });

  it('passes a per-run APK_REFRESH to every image build', () => {
    const builds = ci.split('uses: docker/build-push-action@').slice(1);
    expect(builds.length).toBeGreaterThan(0);
    for (const build of builds) {
      const step = build.split('\n      - ')[0];
      expect(step).toContain('build-args: APK_REFRESH=${{ github.run_id }}');
    }
  });
});
