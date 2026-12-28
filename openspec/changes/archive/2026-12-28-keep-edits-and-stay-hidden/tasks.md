## 1. Options and labels

- [x] 1.1 Yes/no options and the stop at start (`test/server/config-storage.test.ts`, `test/server/startup.test.ts`)
- [x] 1.2 `homegantry.hidden` (`test/server/hidden-label.test.ts`)

## 2. Saved files

- [x] 2.1 Missing tests: restart, failed save, whole-file save, hidden stack, hidden helper (`test/server/saved-files.test.ts`, `test/server/routes.test.ts`, `test/server/helpers.test.ts`)
- [x] 2.2 Damaged files and wrong shapes (`test/server/saved-files.test.ts`)
- [x] 2.3 Edits under the service, moving old ones (`test/server/override-keys.test.ts`)
- [x] 2.4 Notices for editors (`test/server/saved-files.test.ts`, `test/client/hidden-services.test.tsx`)

## 3. Dashboard

- [x] 3.1 Exposure of helpers and the warning (`test/server/helpers.test.ts`, `test/client/helper-exposure.test.tsx`)
- [x] 3.2 List of hidden services (`test/client/hidden-services.test.tsx`)
- [x] 3.3 Screenshots, desktop and phone

## 4. Finish

- [x] 4.1 Guides, upgrade notes, `docs/DECISIONS.md`
- [x] 4.2 Break the code for each new test; `docs/spec-coverage.md` and `docs/spec-doubts.md`
- [x] 4.3 Two reviews; full tests, type check, lint
