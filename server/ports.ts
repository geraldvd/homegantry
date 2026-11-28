/**
 * #49: published ports that do not speak HTTP. HomeGantry builds no link to them and does not
 * send an HTTP health check (a TURN or SMTP server would show as Down); a TCP port is checked
 * with a TCP connect instead. An explicit URL (label, override, Traefik) is never affected.
 */
import type { KnownService, PortMapping } from './types.js';

/** Well-known ports of protocols other than HTTP (mail, TURN, MQTT, databases, file sharing, ...). */
export const NON_HTTP_PORTS: ReadonlySet<number> = new Set([
  // shell, file transfer and directory services
  20, 21, 22, 23, 69, 111, 135, 137, 138, 139, 389, 445, 548, 636, 873, 2049, 3389, 5900,
  // mail: SMTP, submission, POP3, IMAP, and the SMTP ports of mail testing tools
  25, 110, 143, 465, 587, 993, 995, 1025, 2525,
  // DNS, DNS over TLS, NTP, SNMP, syslog, mDNS, SSDP
  53, 853, 123, 161, 162, 514, 1900, 5353,
  // TURN/STUN, XMPP, SIP
  3478, 3479, 5349, 5222, 5269, 5060, 5061,
  // VPN
  500, 1194, 1701, 4500, 51820,
  // message brokers and coordination: MQTT, AMQP, NATS, Kafka, ZooKeeper
  1883, 8883, 5672, 4222, 9092, 2181,
  // databases and caches
  1433, 1521, 3306, 5432, 6379, 7687, 9042, 11211, 27017,
  // remote desktop gateway (guacd), game servers, BitTorrent
  4822, 25565, 27015, 6881,
]);

/** Ports that can carry HTTP: TCP and not a well-known non-HTTP port. */
function isWebPort(port: PortMapping): boolean {
  return port.protocol !== 'udp' && !NON_HTTP_PORTS.has(port.public);
}

/**
 * The published port to link to: the first TCP port that is not a well-known non-HTTP port.
 * None when the knowledge base says the service has no web UI (`protocol: tcp|udp`).
 */
export function webPort(
  ports: readonly PortMapping[],
  known?: Pick<KnownService, 'protocol'>,
): number | undefined {
  if (known?.protocol) return undefined;
  return ports.find(isWebPort)?.public;
}

/**
 * The published port to check with a TCP connect when the service has no link: the first TCP
 * port, if it is a non-HTTP one (or the knowledge base says `protocol: tcp`). UDP ports and
 * `protocol: udp` are not checked.
 */
export function tcpCheckPort(
  ports: readonly PortMapping[],
  known?: Pick<KnownService, 'protocol'>,
): number | undefined {
  if (known?.protocol === 'udp') return undefined;
  const tcp = ports.filter((p) => p.protocol !== 'udp');
  if (known?.protocol === 'tcp') return tcp[0]?.public;
  return tcp.find((p) => NON_HTTP_PORTS.has(p.public))?.public;
}
