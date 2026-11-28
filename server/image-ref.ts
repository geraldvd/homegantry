/**
 * Docker image references and the knowledge base's image patterns (see
 * docs/guide/knowledge-base.md). A pattern matches whole path segments, so `redis` matches
 * `bitnami/redis:7` but never `redis-exporter`.
 */

export interface ImageRef {
  /** Lower-case registry host; `undefined` for Docker Hub. */
  registry?: string;
  /** Lower-case repository path without tag, digest or Docker Hub's `library/`. */
  path: string;
}

const DOCKER_HUB = new Set(['docker.io', 'index.docker.io', 'registry-1.docker.io']);
const BARE_IMAGE_ID = /^(sha256:)?[0-9a-f]{12,64}$/;

/** Parse an image reference, ignoring case, tag and digest. */
export function parseImageRef(image: string): ImageRef {
  const lower = image.trim().toLowerCase().split('@')[0]!;
  const segments = lower.split('/');
  // A tag can only follow the last slash; an earlier colon is a registry port.
  segments[segments.length - 1] = segments[segments.length - 1]!.split(':')[0]!;

  const first = segments[0]!;
  const hasRegistry =
    segments.length > 1 && (first.includes('.') || first.includes(':') || first === 'localhost');
  const registry = hasRegistry ? segments.shift() : undefined;
  const onHub = registry === undefined || DOCKER_HUB.has(registry);
  if (onHub && segments.length > 1 && segments[0] === 'library') segments.shift();
  return { registry: onHub ? undefined : registry, path: segments.join('/') };
}

/** The repository of an image, without tag or digest: all the coverage report shows. */
export function repositoryName(image: string): string {
  const trimmed = image.trim().toLowerCase();
  if (!trimmed || BARE_IMAGE_ID.test(trimmed)) return '(untagged image)';
  const { registry, path } = parseImageRef(trimmed);
  return registry ? `${registry}/${path}` : path;
}

function globToRegExp(glob: string): RegExp {
  const source = glob
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^/]*');
  return new RegExp(`^${source}$`);
}

/**
 * Words a vendor adds to its organisation name on a registry (`nextcloud-releases`,
 * `immich-app`, `nginxinc`). Two organisations are the same vendor when they are equal after
 * dropping separators and at most one of these suffixes.
 */
export const VENDOR_SUFFIXES = [
  'releases',
  'release',
  'apps',
  'app',
  'io',
  'hq',
  'org',
  'inc',
  'labs',
  'dev',
  'oss',
  'official',
  'team',
  'project',
  'community',
  'tech',
] as const;

function vendorStems(org: string): string[] {
  const plain = org.replace(/[-_.]/g, '');
  const stems = [plain];
  for (const suffix of VENDOR_SUFFIXES) {
    if (plain.length > suffix.length + 1 && plain.endsWith(suffix)) {
      stems.push(plain.slice(0, -suffix.length));
    }
  }
  return stems;
}

/** True when two organisation (namespace) segments name the same vendor. */
export function sameVendor(a: string, b: string): boolean {
  if (a === b) return true;
  const stemsB = new Set(vendorStems(b));
  return vendorStems(a).some((stem) => stemsB.has(stem));
}

/** A one-word bundle prefix in front of a library image name (`aio-redis`, `docker-redis`). */
const BUNDLE_PREFIX = /^[a-z0-9]+-(.+)$/;

/**
 * How well `image` matches `pattern`:
 *
 * - `exact`: the repository named by the pattern. A pattern with a registry only matches that
 *   registry; without one it matches on any registry and below any namespace or mirror prefix.
 * - `variant`: the same repository published under a variant of the vendor's organisation name
 *   (`nextcloud-releases/all-in-one` for `nextcloud/all-in-one`), or a one-segment library
 *   pattern behind a one-word bundle prefix below a namespace (`nextcloud-releases/aio-redis` for
 *   `redis`). The image name itself never varies otherwise: `redis-exporter` is not Redis.
 * - `glob`: `*` matches within one path segment.
 *
 * `undefined` when it does not match.
 */
export function imageMatchQuality(
  pattern: string,
  image: string,
  /** `bundlePrefix: false` turns the bundle-prefix variant off (the knowledge base does so for apps). */
  options: { bundlePrefix?: boolean } = {},
): 'exact' | 'variant' | 'glob' | undefined {
  const ref = parseImageRef(image);
  const want = parseImageRef(pattern);
  if (want.registry !== undefined && want.registry !== ref.registry) return undefined;
  // A pattern naming Docker Hub explicitly is pinned to it, like any other registry.
  const namesHub = DOCKER_HUB.has(pattern.trim().toLowerCase().split('/')[0]!);
  if (namesHub && ref.registry !== undefined) return undefined;
  const pinned = want.registry !== undefined || namesHub;

  const segments = ref.path.split('/');
  const wanted = want.path.split('/');
  if (pattern.includes('*')) {
    const regex = globToRegExp(want.path);
    if (want.registry !== undefined) return regex.test(ref.path) ? 'glob' : undefined;
    const depth = wanted.length;
    const tail = segments.slice(-depth).join('/');
    return segments.length >= depth && regex.test(tail) ? 'glob' : undefined;
  }

  if (want.registry !== undefined ? ref.path === want.path : exactTail(ref.path, want.path)) {
    return 'exact';
  }

  // Same image name, vendor organisation spelled differently.
  if (wanted.length > 1 && (want.registry === undefined || segments.length === wanted.length)) {
    const tail = segments.slice(-wanted.length);
    if (
      tail.length === wanted.length &&
      tail[tail.length - 1] === wanted[wanted.length - 1] &&
      tail.slice(0, -1).every((org, i) => sameVendor(org, wanted[i]!))
    ) {
      return 'variant';
    }
  }

  // A library image (one segment, any registry) behind a bundle prefix, below a namespace.
  if (options.bundlePrefix !== false && wanted.length === 1 && !pinned && segments.length > 1) {
    const rest = BUNDLE_PREFIX.exec(segments[segments.length - 1]!)?.[1];
    if (rest === want.path) return 'variant';
  }
  return undefined;
}

function exactTail(path: string, want: string): boolean {
  return path === want || path.endsWith(`/${want}`);
}

/** True when `image` matches `pattern` at all (see `imageMatchQuality`). */
export function imageMatches(pattern: string, image: string): boolean {
  return imageMatchQuality(pattern, image) !== undefined;
}
