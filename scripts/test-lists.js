'use strict';

// Which test files each kind of run takes (docs/QUALITY.md, "The checks"). One list, so the
// npm scripts, coverage and the proof can't drift apart.
var UNIT = [
  'tests/core.test.js',
  'tests/spellcheck.test.js',
  'tests/storage-policy.test.js',
  'tests/toolbar.test.js',
  'tests/drafts.test.js',
  'tests/commands.test.js',
  'tests/find.test.js',
  'tests/alternatives.test.js',
  'tests/settings-view.test.js',
  'tests/lab-view.test.js',
  'tests/lab-trust.test.js',
  'tests/consistency.test.js',
  'tests/slips.test.js',
  'tests/phrase-lists.test.js',
  'tests/watch-list.test.js',
  'tests/brief.test.js',
  'tests/claims.test.js',
  'tests/focus-view.test.js',
  'tests/line-nav.test.js',
  'tests/view-mode.test.js',
  'tests/writing-log.test.js',
  'tests/writing-chain.test.js',
  'tests/electron-navigation.test.js',
  'tests/window-options.test.js',
  'tests/architecture.test.js',
  'tests/prove.test.js',
  'tests/import-build.test.js',
  'tools/crap.test.mjs',
  'tools/gated.test.mjs',
  'tools/quality-baseline.test.mjs',
  // The hosted app's server (docs/adr/0006): its own package, its tests beside it.
  'server/test/architecture.test.js',
  'server/test/config.test.js',
  'server/test/log.test.js',
  'server/test/headers.test.js',
  'server/test/app.test.js',
  'server/test/main.test.js',
  'server/test/tokens.test.js',
  'server/test/rate-limit.test.js',
  'server/test/http.test.js',
  'server/test/db.test.js',
  'server/test/sessions.test.js',
  'server/test/provider-passkey.test.js',
  'server/test/providers.test.js',
  'server/test/accounts.test.js',
  'server/test/auth-routes.test.js',
  'server/test/invite.test.js',
  'server/test/encryption.test.js',
  'server/test/drafts.test.js',
  'server/test/drafts-routes.test.js',
  'server/test/account-routes.test.js',
  'server/test/rekey.test.js',
  'server/test/backup.test.js',
  'server/test/backup-restore.test.js',
  // The deploy files (deploy/): pinned images, no secret, the runbook's commands.
  'tests/deploy.test.js'
];

// The app in jsdom: the built write_on.html by default, the source files under coverage.
var DOM = [
  'tests/ui.e2e.test.js',
  'tests/user-journey.e2e.test.js',
  'tests/mobile-actions.e2e.test.js',
  'tests/toolbar.e2e.test.js',
  'tests/drafts.e2e.test.js',
  'tests/palette.e2e.test.js',
  'tests/find.e2e.test.js',
  'tests/alternatives.e2e.test.js',
  'tests/shortcuts.e2e.test.js',
  'tests/settings.e2e.test.js',
  'tests/lab.e2e.test.js',
  'tests/brief.e2e.test.js',
  'tests/claims.e2e.test.js',
  'tests/focus.e2e.test.js',
  'tests/window.e2e.test.js',
  'tests/view-mode.e2e.test.js',
  'tests/writing-log.e2e.test.js'
];

module.exports = {
  UNIT: UNIT,
  DOM: DOM,
  COVERED: UNIT.concat(DOM),
  BROWSER: ['tests/browser.journey.test.js', 'tests/ipad.journey.test.js', 'tests/midnight.journey.test.js', 'tests/keep-writing.journey.test.js', 'tests/server.journey.test.js', 'tests/server-auth.journey.test.js'],
  ELECTRON: ['tests/electron.journey.test.js'],
  PACKAGE: ['tests/package.test.js'],
  VISUAL: ['tests/visual.playwright.test.js']
};
