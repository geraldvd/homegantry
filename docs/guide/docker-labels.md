# Docker Labels

HomeGantry reads Docker labels to determine how services appear on the dashboard. You can use HomeGantry-native labels, Homepage-compatible labels, or both.

## HomeGantry Labels

These take the highest priority and are the recommended way to configure services.

```yaml
labels:
  homegantry.name: 'My Service' # Display name
  homegantry.icon: 'plex' # Icon identifier
  homegantry.url: 'https://plex.lan' # Clickable URL
  homegantry.category: 'Media' # Category grouping
  homegantry.description: 'Media server' # Short description
  homegantry.exclude: 'true' # Leave out of the dashboard
  homegantry.hidden: 'true' # Same as exclude
  homegantry.healthcheck: 'false' # No health check for this service
  homegantry.healthcheck.url: 'http://plex:32400/identity' # Check this URL instead
  homegantry.partof: 'plex' # Show as a helper on the card of this container or Compose service
```

All labels are optional. If not provided, HomeGantry uses its knowledge base to auto-detect names, icons, and categories based on the Docker image.

## Homepage Labels

For easy migration from [Homepage](https://gethomepage.dev/), HomeGantry reads `homepage.*` labels when `HOMEGANTRY_HOMEPAGE_COMPAT` is enabled (default: `true`).

```yaml
labels:
  homepage.name: 'Sonarr'
  homepage.icon: 'sonarr'
  homepage.href: 'https://sonarr.example.com'
  homepage.group: 'Media'
  homepage.description: 'TV show manager'
```

HomeGantry-native labels always take precedence over Homepage labels when both are present.

## Hiding Containers

There are several ways to hide a container from the dashboard:

```yaml
labels:
  # Any of these will hide the container:
  homegantry.exclude: 'true'
  homegantry.hidden: 'true'
```

The container is then not on the dashboard at all, for editors either: no card, no helper on another card, no health
check. Any value counts, also an empty one, except `false`, `no`, `off` and `0`. `homegantry.hidden` always works;
`homegantry.exclude` needs `HOMEGANTRY_EXCLUDE_SELF=true` (the default). An edit in the dashboard cannot bring the
container back. Its helpers, such as its database or worker, are left out too, unless they have
`homegantry.partof: 'none'`; the log names them. To hide a service and still see it in the settings, use **Hide** on its card.

Infrastructure containers (Traefik, Docker socket proxies, etc.) are hidden by default. You can also toggle stack visibility in the Settings drawer.

## Helper Containers

Databases, caches, dump/backup sidecars and the other containers of a multi-container app fold into the card of the
app they belong to (see [Helper containers](/guide/knowledge-base#helper-containers) for the rules). To decide
yourself, use `homegantry.partof`:

```yaml
services:
  app:
    image: example/app:1
  worker:
    image: example/app-worker:1
    labels:
      homegantry.partof: 'app' # attach to the card of the container or Compose service "app"
  db-admin:
    image: adminer
    labels:
      homegantry.partof: 'none' # always a card of its own, even if it looks like a helper
```

The value is a container name, or a Compose service name (in the same project first). `none` keeps a separate card.
An override from the edit dialog beats the label. With the setting **Show helpers as separate cards** nothing is
folded at all.

## Label Priority

When multiple label sources are present, HomeGantry resolves them in this order:

1. **UI overrides** — Changes made through the HomeGantry web interface
2. **`homegantry.*` labels** — Native HomeGantry labels
3. **`homepage.*` labels** — Homepage-compatible labels
4. **[Knowledge base](/guide/knowledge-base)** — Built-in service database (250+ services)
5. **Docker metadata** — Container name as final fallback

This applies per field: `homegantry.icon` beats `homepage.icon` and `homegantry.category` beats the knowledge-base
category, even when no name label is set. See the
[full precedence table](/guide/knowledge-base#order-of-precedence).
