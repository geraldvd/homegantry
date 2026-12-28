import { defineConfig } from 'vitepress';

export default defineConfig({
  title: 'HomeGantry',
  description: 'Auto-discovering Docker homelab dashboard',
  // GitHub Pages serves the project site under /homegantry/ (CI sets DOCS_BASE); self-hosted builds use "/".
  base: process.env.DOCS_BASE ?? '/',
  ignoreDeadLinks: [/^https?:\/\/localhost/],
  // Internal launch material and the notes on the specs are not part of the public docs.
  srcExclude: ['launch/**', 'spec-*.md'],
  head: [
    [
      'link',
      {
        rel: 'icon',
        href: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🏗️</text></svg>",
      },
    ],
  ],

  themeConfig: {
    nav: [
      { text: 'Guide', link: '/guide/getting-started' },
      { text: 'GitHub', link: 'https://github.com/geraldvd/homegantry' },
    ],

    sidebar: [
      {
        text: 'Introduction',
        items: [
          { text: 'What is HomeGantry?', link: '/guide/what-is-homegantry' },
          { text: 'Getting Started', link: '/guide/getting-started' },
          { text: 'Using the Dashboard', link: '/guide/using-the-dashboard' },
          { text: 'Demo Mode', link: '/guide/demo' },
          { text: 'Comparison', link: '/guide/comparison' },
          { text: 'Migrating from Homepage', link: '/guide/migrating-from-homepage' },
        ],
      },
      {
        text: 'Configuration',
        items: [
          { text: 'Environment Variables', link: '/guide/configuration' },
          { text: 'Docker Labels', link: '/guide/docker-labels' },
          { text: 'Knowledge Base', link: '/guide/knowledge-base' },
          { text: 'Traefik Discovery', link: '/guide/traefik' },
          { text: 'Health Checks', link: '/guide/health-checks' },
          { text: 'Stack Management', link: '/guide/stacks' },
        ],
      },
      {
        text: 'Deployment',
        items: [
          { text: 'Docker Compose', link: '/guide/deployment' },
          { text: 'Releases and Upgrading', link: '/guide/releases' },
          { text: 'Reverse Proxy', link: '/guide/reverse-proxy' },
          { text: 'Security Model', link: '/guide/security' },
        ],
      },
      {
        text: 'Development',
        items: [{ text: 'Contributing', link: '/guide/contributing' }],
      },
    ],

    socialLinks: [{ icon: 'github', link: 'https://github.com/geraldvd/homegantry' }],

    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © 2025-present HomeGantry Contributors',
    },

    search: {
      provider: 'local',
    },
  },
});
