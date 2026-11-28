/** Manual services of the example lab (demo mode and `npm run dev:fixture`). Only example data. */
import type { ManualService } from '../types.js';

export const demoManualServices: readonly ManualService[] = [
  {
    id: 'demo-router',
    displayName: 'Router',
    url: 'http://192.168.1.1',
    icon: 'openwrt',
    category: 'Network',
    description: 'Home router admin page',
    sortOrder: 0,
  },
  {
    id: 'demo-switch',
    displayName: 'Core switch',
    url: 'http://192.168.1.2',
    icon: '',
    category: 'Network',
    description: 'Managed switch',
    sortOrder: 0,
    healthcheck: false,
  },
  {
    id: 'demo-printer',
    displayName: 'Printer',
    url: 'http://192.168.1.20',
    icon: '',
    // #53: a manual service without a category lands in "Other".
    category: '',
    description: 'Office printer',
    sortOrder: 0,
  },
];
