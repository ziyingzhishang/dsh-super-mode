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
npm run test:ui      # layout + interaction + theme + persistence + motion
npm run verify:ui    # same two tools, alias of test:ui
```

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
