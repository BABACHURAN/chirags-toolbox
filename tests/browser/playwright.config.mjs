// Development-only browser integration tests. Not part of the offline pack.
import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '.',
  timeout: 60000,
  // List reporter prints to the CI log; the JSON file (gitignored,
  // uploaded with test-results/ on failure) records per-test durations
  // and failure messages so a CI-only failure can be diagnosed without
  // the log. Added after PR #10's CI runs failed at test:browser with
  // no downloadable log (see V1.3.5_REPORT.md, "CI failure diagnosis").
  // The path is relative to this config file, so ../../ reaches the
  // repo-root test-results/ that the workflow uploads.
  reporter: [['list'], ['json', { outputFile: '../../test-results/results.json' }]],
  use: { baseURL: 'http://127.0.0.1:8765' },
  webServer: {
    command: 'python3 -m http.server 8765 --bind 127.0.0.1',
    cwd: '../..',
    url: 'http://127.0.0.1:8765/index.html',
    reuseExistingServer: true,
    timeout: 30000,
  },
});
