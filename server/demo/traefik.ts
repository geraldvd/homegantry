/**
 * Traefik's view of the example lab (see `containers.ts`): raw objects as the Traefik API returns
 * them from `/api/http/*`. Used by the Traefik tests (through a fake API server), by
 * `npm run dev:fixture` and by demo mode. Only example data.
 */

export interface TraefikFixture {
  routers: Array<Record<string, unknown>>;
  services: Array<Record<string, unknown>>;
  middlewares: Array<Record<string, unknown>>;
}

const router = (
  name: string,
  rule: string,
  opts: { middlewares?: string[]; tls?: boolean; service?: string; entryPoints?: string[] } = {},
) => {
  const [base, provider] = name.split('@') as [string, string];
  return {
    name,
    provider,
    rule,
    service: opts.service ?? base,
    status: 'enabled',
    entryPoints: opts.entryPoints ?? [opts.tls === false ? 'web' : 'websecure'],
    ...(opts.middlewares ? { middlewares: opts.middlewares } : {}),
    ...(opts.tls === false ? {} : { tls: {} }),
  };
};

/** Traefik view of the example lab: Docker routers, file-provider services, internal routers. */
export const exampleTraefik: TraefikFixture = {
  routers: [
    router('jellyfin@docker', 'Host(`jellyfin.example.com`)'),
    router('jellyfin-http@docker', 'Host(`jellyfin.example.com`)', {
      tls: false,
      service: 'jellyfin',
      middlewares: ['redirect-https@file'],
    }),
    router('sonarr@docker', 'Host(`sonarr.example.com`)', { middlewares: ['authelia@docker'] }),
    router('radarr@docker', 'Host(`radarr.example.com`)', { middlewares: ['secured@file'] }),
    router('grafana@docker', 'Host(`grafana.example.com`)', {
      middlewares: ['lan-ipallowlist@file'],
    }),
    router('nextcloud@docker', 'Host(`cloud.example.com`)', {
      middlewares: ['custom-plugin@file'],
    }),
    router('vault@docker', 'Host(`vault.example.com`)', {
      service: 'vaultwarden',
      middlewares: ['authelia@docker'],
    }),
    router('proxmox@file', 'Host(`proxmox.example.com`)', {
      middlewares: ['lan-ipallowlist@file'],
    }),
    router('nas@file', 'Host(`nas.example.com`) && PathPrefix(`/ui`)', { tls: false }),
    router('api@internal', 'PathPrefix(`/api`)', { service: 'api@internal' }),
    router('dashboard@internal', 'PathPrefix(`/dashboard`)', { service: 'dashboard@internal' }),
    router('acme-http@internal', 'PathPrefix(`/.well-known/acme-challenge/`)', {
      service: 'acme-http@internal',
    }),
    router('web-to-websecure@internal', 'HostRegexp(`.+`)', {
      tls: false,
      service: 'noop@internal',
      middlewares: ['redirect-web-to-websecure@internal'],
    }),
  ],
  services: [
    { name: 'jellyfin@docker', provider: 'docker', status: 'enabled' },
    { name: 'sonarr@docker', provider: 'docker', status: 'enabled' },
    { name: 'radarr@docker', provider: 'docker', status: 'enabled' },
    { name: 'grafana@docker', provider: 'docker', status: 'enabled' },
    { name: 'nextcloud@docker', provider: 'docker', status: 'enabled' },
    { name: 'vaultwarden@docker', provider: 'docker', status: 'enabled' },
    {
      name: 'proxmox@file',
      provider: 'file',
      status: 'enabled',
      loadBalancer: { servers: [{ url: 'https://192.168.1.100:8006' }] },
    },
    { name: 'nas@file', provider: 'file', status: 'enabled' },
  ],
  middlewares: [
    {
      name: 'authelia@docker',
      provider: 'docker',
      type: 'forwardauth',
      forwardAuth: { address: 'http://authelia:9091/api/authz/forward-auth' },
    },
    {
      name: 'secured@file',
      provider: 'file',
      type: 'chain',
      chain: { middlewares: ['gzip', 'authelia@docker'] },
    },
    { name: 'gzip@file', provider: 'file', type: 'compress' },
    {
      name: 'lan-ipallowlist@file',
      provider: 'file',
      type: 'ipallowlist',
      ipAllowList: { sourceRange: ['192.168.1.0/24'] },
    },
    { name: 'custom-plugin@file', provider: 'file', type: 'plugin-example' },
    { name: 'redirect-https@file', provider: 'file', type: 'redirectscheme' },
    {
      name: 'redirect-web-to-websecure@internal',
      provider: 'internal',
      type: 'redirectscheme',
    },
  ],
};

/** Routers of the demo-only containers (`demoExtras` in `containers.ts`). */
const demoExtraRouters = [
  router('paperless@docker', 'Host(`docs.example.com`)', { middlewares: ['authelia@docker'] }),
  router('git@docker', 'Host(`git.example.com`)', { service: 'forgejo' }),
  router('n8n@docker', 'Host(`n8n.example.com`)', { middlewares: ['secured@file'] }),
  router('mealie@docker', 'Host(`recipes.example.com`)', {
    middlewares: ['lan-ipallowlist@file'],
  }),
];

/** Everything `npm run dev:fixture` and demo mode serve as the Traefik API. */
export const demoTraefik: TraefikFixture = {
  routers: [...exampleTraefik.routers, ...demoExtraRouters],
  services: [
    ...exampleTraefik.services,
    ...['paperless', 'forgejo', 'n8n', 'mealie'].map((name) => ({
      name: `${name}@docker`,
      provider: 'docker',
      status: 'enabled',
    })),
  ],
  middlewares: exampleTraefik.middlewares,
};
