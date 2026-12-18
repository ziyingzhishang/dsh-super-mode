# UI testing (Chrome headless shell)

`npm run test:ui` (and its alias `npm run verify:ui`) drives the real `client.js`
through Chrome DevTools Protocol and measures the SAM work-item dock from the
live DOM. It is kept **separate from `npm test`** on purpose: `npm test` runs the
pure Node unit/acceptance suites and never requires a browser, so it stays green
on machines without Chrome.

## What it needs

- Node.js >= 24 (built-in `WebSocket`; no network fetch at runtime).
- A Chrome-family browser. The React 18.3.1 UMD used by the harness is vendored
  under `tools/vendor/react`, so nothing is downloaded during the run.

The scripts that need a browser are:

```bash
npm run test:ui      # layout + interaction + a11y + scrollbar + state-table + acceptance-departure + receipt + radius-token audits
npm run verify:ui    # alias of test:ui
```

`test:ui` / `verify:ui` now run eight suites in order:

1. `tools/verify-ui-layout.mjs` — 8 viewports (including 699/700/701 px boundaries), 25 checks each.
2. `tools/verify-workitem-dock.mjs` — inbox/decision-bar interactions, theme, collapse, persistence and motion.
3. `tools/verify-ui-a11y.mjs --report docs/ui-a11y-report.json` — keyboard focus/ARIA matrix and
   `forced-colors: active` / `prefers-contrast: more` emulation, 43 checks.
4. `tools/verify-scrollbars.mjs` — real Chromium scrollbar gutter painting, token colours and a
   suppression control, 65 checks (temporary screenshots/report stay in the OS tmpdir).
5. `tools/verify-panel-state-table.mjs` — 15-step load/drag/collapse/reset/viewport/detail state
   transition table, 82 assertions.
6. `tools/verify-acceptance-departure.mjs` — real-timer verified-acceptance departure: in-place
   accepted styling, pointer/keyboard pause and remaining-time resume, focus restoration and the
   polite live region, 16 checks.
7. `tools/verify-receipt-ui.mjs` — real pointer-driven receipt states: captured snapshot and
   legacy acceptance variants, raw JSON disclosure at 1440px and 390px without overflow, id-only
   recheck, two-step void with cancel, and disabled busy labels that remain until the matching
   host projection arrives, 14 checks.
8. `tools/verify-radius-tokens.mjs` — live host `--dsw-radius-*` token scales (standard / sharp /
   soft) measured in the expanded and collapsed dock and in the list, detail and evidence views:
   semantic alias mapping, full-round exceptions, 2px indicator and 0px adjacent-row seam,
   tokenless fallback, and same-page/same-node stability, 25 checks (six screenshots and
   `report.json` stay in the OS tmpdir; pass `--screenshot-dir <dir>` to choose another directory).

## Browser discovery

`tools/ui-cdp.mjs` resolves the browser in this order:

1. `CHROME_HEADLESS_SHELL` — absolute path to `chrome-headless-shell`.
2. `CHROME_PATH` — absolute path to Chrome / Chrome for Testing.
3. Playwright browser caches, looking for `chromium_headless_shell-*`:
   - `~/Library/Caches/ms-playwright` (macOS)
   - `~/.cache/ms-playwright` (Linux)
   - `$PLAYWRIGHT_BROWSERS_PATH` (override for both)
4. Standard system locations:
   - macOS: `Google Chrome for Testing.app`, `Google Chrome.app`
   - Linux: `/usr/bin/chromium`, `/usr/bin/chromium-browser`, `/usr/bin/google-chrome`

The browser is always launched with `--no-sandbox`, `--disable-gpu`,
`--disable-dev-shm-usage`, and a throwaway `--user-data-dir`.

## Install the browser

Pick one:

```bash
# Playwright chrome-headless-shell (discovered automatically from the cache):
npx --yes playwright install --with-deps chromium-headless-shell

# Or use any Chrome-family binary and point to it explicitly:
export CHROME_HEADLESS_SHELL=/absolute/path/to/chrome-headless-shell
#   (or CHROME_PATH=/absolute/path/to/Google\ Chrome)
```

On a shared/CI machine where browsers live outside the default cache, set
`PLAYWRIGHT_BROWSERS_PATH` (or `CHROME_HEADLESS_SHELL`) before running
`npm run test:ui`.

## No browser installed

Running `npm run test:ui` without a discoverable browser exits non-zero with a
clear, actionable message:

```text
chrome-headless-shell not found.
Point to a browser with CHROME_HEADLESS_SHELL=<path> or CHROME_PATH=<path>,
or install one into the Playwright cache so it is discovered automatically:
  npx --yes playwright install --with-deps chromium-headless-shell
```

`npm test` is unaffected and still runs without Chrome.

## CI

GitHub Actions installs `chromium-headless-shell` via Playwright and runs
`npm run test:ui` on `pull_request`, `workflow_dispatch`, and `push` to `main`.
See `.github/workflows/ui.yml`.
