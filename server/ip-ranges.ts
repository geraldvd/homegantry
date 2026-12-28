/** Does a list of address ranges let everybody in? Compared as numbers, nothing is kept. */
import net from 'node:net';

type Range = [first: bigint, last: bigint];

/** Private, reserved and multicast: a list without them still lets the internet in. */
const NOT_PUBLIC = [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.88.99.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/3',
  '2001::/23',
  '2001:db8::/32',
  '2002::/16',
  '3fff::/20',
];
const ALL_V4: Range = [0n, (1n << 32n) - 1n];
/** All public IPv6 addresses: `2000::/3`. */
const PUBLIC_V6: Range = [1n << 125n, (1n << 126n) - 1n];
/** `::ffff:0:0/96`: IPv4 written as IPv6. */
const MAPPED_V4 = 0xffffn;

function parseV4(address: string): bigint {
  return address.split('.').reduce((n, part) => (n << 8n) | BigInt(part), 0n);
}

function parseV6(address: string): bigint {
  // A dotted tail (`::ffff:192.0.2.1`) becomes two groups.
  const hex = address.replace(/[\d.]+\.\d+$/, (v4) => {
    const n = parseV4(v4);
    return `${(n >> 16n).toString(16)}:${(n & 0xffffn).toString(16)}`;
  });
  const [head, tail] = hex.split('::').map((half) => half.split(':').filter(Boolean));
  const groups =
    tail === undefined
      ? head!
      : [...head!, ...Array<string>(8 - head!.length - tail.length).fill('0'), ...tail];
  return groups.reduce((n, group) => (n << 16n) | BigInt(`0x${group}`), 0n);
}

/** `address` or `address/bits`; `undefined` when it is neither. */
function parseRange(entry: unknown): { family: 4 | 6; range: Range } | undefined {
  if (typeof entry !== 'string') return undefined;
  const match = /^([^/%]+)(?:\/(\d{1,3}))?$/.exec(entry.trim());
  const family = net.isIP(match?.[1] ?? '');
  if (!match || (family !== 4 && family !== 6)) return undefined;
  const size = family === 4 ? 32 : 128;
  const bits = match[2] === undefined ? size : Number(match[2]);
  if (bits > size) return undefined;

  const address = family === 4 ? parseV4(match[1]!) : parseV6(match[1]!);
  const hostBits = BigInt(size - bits);
  const first = (address >> hostBits) << hostBits;
  const last = first + (1n << hostBits) - 1n;
  if (family === 6 && bits >= 96 && first >> 32n === MAPPED_V4) {
    return { family: 4, range: [first & ALL_V4[1], last & ALL_V4[1]] };
  }
  return { family, range: [first, last] };
}

function covers(ranges: Range[], [first, last]: Range): boolean {
  let next = first;
  for (const [from, to] of [...ranges].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (from > next) break;
    if (to >= next) next = to + 1n;
  }
  return next > last;
}

/**
 * `everybody`: every public IPv4 address, or every public IPv6 address, is in one of the ranges.
 * `unknown`: there is no list, or part of it cannot be read.
 */
export function whoGetsIn(list: unknown): 'everybody' | 'some' | 'unknown' {
  if (!Array.isArray(list) || list.length === 0) return 'unknown';
  const parsed = list.map(parseRange);
  const known = [...parsed, ...NOT_PUBLIC.map(parseRange)].filter((r) => r !== undefined);
  const of = (family: 4 | 6) => known.filter((r) => r.family === family).map((r) => r.range);
  if (covers(of(4), ALL_V4) || covers(of(6), PUBLIC_V6)) return 'everybody';
  return parsed.includes(undefined) ? 'unknown' : 'some';
}
