#!/bin/sh
# Local acceptance only. Uses a temporary PostgreSQL cluster and synthetic data.
set -eu
cd "$(dirname "$0")/../.."
node --input-type=module -e "import {chromium,webkit} from 'playwright'; import {existsSync} from 'node:fs'; for(const b of [chromium,webkit])if(!existsSync(b.executablePath()))throw Error('required browser not installed: '+b.name())"
npm run typecheck
npm run check:contracts
node scripts/check-v3-ui-parity.mjs
npm test
node --import=tsx --test tests/v3/local.test.mjs tests/v3/scale.test.mjs tests/v3/feature-recovery-r7.test.mjs tests/v3/backup-r704.test.mjs tests/v3/backup-gates.test.mjs tests/v3/backup-capacity.test.mjs tests/v3/backup-restore.test.mjs tests/v3/conflict-resolution-r704.test.mjs tests/v3/conflict-decision-r704.test.mjs tests/v3/isolated-overwrite-r705.test.mjs tests/v3/isolated-merge-r705.test.mjs
node --test tests/v3/planning-ui.test.mjs tests/v3/snapshot-stage-browser.test.mjs tests/v3/detail-interaction-ui.test.mjs tests/v3/multitab-ui.test.mjs tests/v3/index-lifecycle-browser.test.mjs tests/v3/analysis-workspaces-ui.test.mjs tests/v3/statistics-evidence-ui.test.mjs tests/v3/review-partitions-ui.test.mjs tests/v3/preferences-goals-workflow-ui.test.mjs tests/v3/template-presence-ui.test.mjs tests/v3/navigation-continuity-ui.test.mjs tests/v3/touch-interaction-ui.test.mjs tests/v3/task-row-geometry-ui.test.mjs tests/v3/calendar-touch-r6.test.mjs tests/v3/secondary-workspaces-ui.test.mjs tests/v3/visual-consistency-ui.test.mjs tests/v3/entry-loading-ui.test.mjs tests/v3/demo-build-ui.test.mjs tests/v3/usability-continuity-ui.test.mjs tests/v3/next-action-ui.test.mjs tests/v3/plan-baseline-ui.test.mjs tests/v3/relative-reminder-ui.test.mjs tests/v3/running-recovery-ui.test.mjs tests/v3/focus-habit-binding-ui.test.mjs tests/v3/project-goals-ui.test.mjs tests/v3/bundle-template-ui.test.mjs tests/v3/project-forecast-ui.test.mjs tests/v3/project-archive-ui.test.mjs tests/v3/recovery-r7-ui.test.mjs tests/v3/backup-gates-browser.test.mjs tests/v3/backup-restore-browser.test.mjs tests/v3/conflict-decision-browser.test.mjs tests/v3/isolated-overwrite-browser.test.mjs tests/v3/isolated-merge-browser.test.mjs
node --import=tsx --test tests/v3/backup-encryption.test.mjs tests/v3/disaster-recovery.test.mjs
node --test tests/v3/parity-attachment-ui.test.mjs tests/v3/backup-webkit-stream-fence.test.mjs
sh tests/v3/check-postgres.sh
deno check --cached-only --no-lock supabase/functions/todo-v3-sync/index.ts
npm run build
(cd src-tauri && cargo +stable test --offline --locked --lib)

node --test tests/v3/demo-server.test.mjs tests/v3/pages-recovery.test.mjs
