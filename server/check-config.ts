/**
 * Imported first by the entry points: stops before anything else is loaded when a yes/no option has
 * an unknown value. A typo in `HOMEGANTRY_READONLY` must not quietly mean "no". The value itself is
 * not printed.
 */
import { configErrors } from './config.js';
import { YES_NO_HINT } from './yes-no.js';

if (configErrors.length > 0) {
  for (const key of configErrors) {
    console.error(`[homegantry] ${key} has an unknown value. Use ${YES_NO_HINT}.`);
  }
  console.error('[homegantry] not started: fix the options above.');
  process.exit(1);
}
