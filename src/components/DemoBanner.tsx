import { useDemoMode } from '../context/IconSourceContext';

export const REPO_URL = 'https://github.com/geraldvd/homegantry';

/** Shown in demo mode only: says the lab is made up and links to the repository. */
export default function DemoBanner() {
  if (!useDemoMode()) return null;
  return (
    <aside
      aria-label="Demo"
      className="bg-accent/15 border-b border-accent/30 text-sm text-gray-200"
    >
      <div className="max-w-screen-2xl mx-auto px-4 py-1 flex flex-wrap items-center justify-center gap-x-3">
        <span className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-full bg-accent text-surface-900 text-xs font-semibold uppercase tracking-wide">
            Demo
          </span>
          <span>Made-up example lab: fake containers, editing is disabled.</span>
        </span>
        <a
          href={REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-11 flex items-center font-medium text-accent underline underline-offset-2 hover:text-accent/80"
        >
          Get HomeGantry on GitHub
        </a>
      </div>
    </aside>
  );
}
