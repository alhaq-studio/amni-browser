# Project: amni-browser Remediation

## Architecture
- **Host Application**: Electron 43 desktop application (`main/`, `js/`, `css/`, `pages/`).
- **Two-Tier Chrome**: Tier 1 (`#tab-strip-tier`, tabs and window controls, 36px) and Tier 2 (`#nav-action-bar`, navigation buttons, URL bar, action icons, 40px) totaling 76px in `standard` and `islamic` modes; single-tier (36px) in `minimalist` mode; bottom-docked Tier 2 (44px) at `<= 640px` compact mobile viewport.
- **Web Content Layer**: Electron `WebContentsView` positioned in `#webviews` container via `js/webviews.js` `getViewBounds()`, with placeholder occlusion control (`requestPlaceholder` / `hidePlaceholder`).
- **Internal Pages**: Served via custom `min://` protocol (`main/minInternalProtocol.js`) mapping to `pages/welcome/`, `pages/settings/`, `pages/blocked/`, `pages/newtab/`.
- **Content Blocking Engine**: `amniBlockerCore` (zero-dependency UMD module) shared between Node.js main process (`main/amniBlocker.js`) and isolated renderer preload (`js/preload/amniBlockerPreload.js`), with IPC navigation redirect under `contextIsolation`.
- **Themes & UI Layouts**: Three layout modes (`standard`, `minimalist`/`minimal`, `islamic`) with dynamic light/dark theming, coordinated via `settings` store (`darkThemeIsActive`, `uiLayoutMode`).

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | R1.1 Dynamic Viewport Height | CSS custom properties `--chrome-top-height` (36px/76px) and `--chrome-bottom-height` (0px/44px) in `layouts.css` and `webviews.css`; `getViewBounds()` bounds calculation | M1 | ORIGINAL_REQUEST §R1.1 |
| 2 | R1.2 New Tab Page & Home Button | Route `#home-button` to clear tab URL and show `#ntp-content`/searchbar; populate `pages/newtab/index.html` with themed dashboard | M1 | ORIGINAL_REQUEST §R1.2 |
| 3 | R1.3 Shorthand `min://` Links | Normalize `min://welcome`, `min://settings`, `min://blocked`, `min://newtab` in `minInternalProtocol.js` and `urlParser.js`; fix settings links | M1 | ORIGINAL_REQUEST §R1.3 |
| 4 | R1.4 Session Restore Safeguard | Persist `firstRunCompleted` immediately on welcome creation and preserve existing `savedStringData` on restart in `sessionRestore.js` | M1 | ORIGINAL_REQUEST §R1.4 |
| 5 | R1.5 SPA Blocker & Preload IPC | Attach `did-navigate-in-page` and `will-navigate` listeners in `viewManager.js`; dispatch `amniBlocker-redirect` IPC from `amniBlockerPreload.js` | M1 | ORIGINAL_REQUEST §R1.5 |
| 6 | R2.1 `darkMode` Enum Synchronization | Align `welcome.js` theme values with `themeMain.js` (`2` = system, `1` = dark, `-1` = light, `0` = night) | M2 | ORIGINAL_REQUEST §R2.1 |
| 7 | R2.2 Theme & Layout in `blocked.js` | Read `darkThemeIsActive` and `uiLayoutMode` with `settings.listen` in `blocked.js` | M2 | ORIGINAL_REQUEST §R2.2 |
| 8 | R2.3 Blocked Lock Icon & Allow Domain | Display shield icon on blocked pages in `navigationButtons.js`; parse `?url=` in `amniBlockerButton.js` and enable "Allow domain" | M2 | ORIGINAL_REQUEST §R2.3 |
| 9 | R2.4 Custom Domain Sanitization & Sync | Add `normalizeDomain` in `settings.js`; add `settings.listen` for blocker toggles/domains; live strictness slider | M2 | ORIGINAL_REQUEST §R2.4 |
| 10 | R2.5 Two-Tier Chrome Overlaps & Tab Colour | Position `#password-capture-bar` & `#findinpage-bar` below `--chrome-top-height`; dark-mode tab fallbacks; searchbar bounds; task overlay z-index; macOS padding | M2 | ORIGINAL_REQUEST §R2.5 |
| 11 | R3.1 Islamic Mode Completion | Unified canonical tokens (`--islamic-bg-primary`, etc.); propagate `data-ui-mode="islamic"` to ntp, settings, welcome, modal, download bar | M3 | ORIGINAL_REQUEST §R3.1 |
| 12 | R3.2 DOM Shield Popover | Replace `remoteMenu.open()` with styled in-DOM popover card anchored to `#amni-shield-button` with `requestPlaceholder` | M3 | ORIGINAL_REQUEST §R3.2 |
| 13 | R3.3 "Min" to "Amni Browser" Rebranding | Update user-facing strings in `index.html`, `settings`, `menu.js`, `package.json`, and `en-US.json` while keeping `min://` scheme | M3 | ORIGINAL_REQUEST §R3.3 |
| 14 | R4.1 Touch & Coarse-Pointer Ergonomics | Enlarge interactive targets to `>= 40px x 40px` under `pointer: coarse` / `body.touch`; keep active tab close button visible; horizontal card scroll-snap | M4 | ORIGINAL_REQUEST §R4.1 |
| 15 | R4.2 Responsive Mobile Breakpoint | Support `<= 640px` bottom-docked `#nav-action-bar` (44px); update `minWidth: 320` in `main.js`; deduct bottom height in `getViewBounds()` | M4 | ORIGINAL_REQUEST §R4.2 |
| 16 | R4.3 Reusable `amniBlockerCore` Module | Extract pure domain/keyword matching logic into `js/util/amniBlockerCore.js` UMD module bundled into `main.build.js` and `dist/preload.js` | M4 | ORIGINAL_REQUEST §R4.3 |
| 17 | R5.1 Build Verification | Ensure all 4 build steps (`npm run build`) in `amni-browser` succeed with zero errors | M5 | ORIGINAL_REQUEST §R5.1 |
| 18 | R5.2 Automated Verification Tests | Automated test suite verifying blocker core evaluation, URL resolution, and bundle artefact non-empty sizes | M5 | ORIGINAL_REQUEST §R5.2 |
| 19 | R5.3 Zero-Emoji Compliance | Enforce zero UTF-8 emojis or emoji-based unicode characters across all files | M5 | ORIGINAL_REQUEST §R5.3 |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | P0 Critical Functional & Layout Fixes | R1.1, R1.2, R1.3, R1.4, R1.5 | none | DONE |
| M2 | P1 Theme, Blocker UI & Two-Tier Chrome | R2.1, R2.2, R2.3, R2.4, R2.5 | M1 | IN_PROGRESS |
| M3 | P2 Islamic Theme, DOM Popover & Rebranding | R3.1, R3.2, R3.3 | M2 | PLANNED |
| M4 | Cross-Device Ergonomics & amniBlockerCore | R4.1, R4.2, R4.3 | M1, M2, M3 | PLANNED |
| M5 | Final Build, Automated Test Suite & Forensic Integrity Audit | R5.1, R5.2, R5.3 | M1, M2, M3, M4 | PLANNED |

## Interface Contracts

### Chrome Dimensions & WebContentsView Bounds Contract
- `css/layouts.css`: Defines `:root { --chrome-top-height: 76px; --chrome-bottom-height: 0px; }`.
- `body[data-ui-mode="minimalist"]`: `--chrome-top-height: 36px; --chrome-bottom-height: 0px;`.
- `@media (max-width: 640px)`: `--chrome-top-height: 36px; --chrome-bottom-height: 44px;`.
- `js/webviews.js:getViewBounds()`: Must match `#webviews.getBoundingClientRect()` exactly, accounting for top offset and bottom docked bar.

### Internal URL Resolution Contract
- Internal pages: `min://app/pages/<name>/index.html`.
- Shorthand forms supported in `minInternalProtocol.js` and `urlParser.js`: `min://welcome`, `min://settings`, `min://blocked`, `min://newtab`.
- All shorthand forms resolve transparently to `min://app/pages/<name>/index.html`.

### amniBlocker IPC & Preload Contract
- Preload IPC call: `ipc.send('amniBlocker-redirect', { url, reason, group, blockedUrl })`.
- Main process handler: `main/viewManager.js` and `main/amniBlocker.js` receive IPC and call `event.sender.loadURL(data.blockedUrl)` or `view.webContents.loadURL(data.blockedUrl)`.

### amniBlockerCore Contract
- Export: UMD module (`root.amniBlockerCore` in browsers, `module.exports` in Node.js).
- Functions: `cleanHostname(url)`, `isDomainMatch(domain, candidate)`, `extractSearchQueryText(url)`, `evaluate(url, options)`, `evaluateText(text, options)`.

### Islamic Palette Contract
- Variables: `--islamic-bg-primary`, `--islamic-bg-elevated`, `--islamic-surface`, `--islamic-surface-hover`, `--islamic-accent-gold`, `--islamic-accent-hover`, `--islamic-border-gold`, `--islamic-border-subtle`, `--islamic-text-primary`, `--islamic-text-muted`.

## Code Layout
- `css/`: `layouts.css`, `webviews.css`, `islamicTheme.css`, `newTabPage.css`, `modal.css`, `downloadManager.css`, `passwordCapture.css`, `findinpage.css`, `taskOverlay.css`, `searchbar.css`.
- `js/`: `webviews.js`, `sessionRestore.js`, `default.js`, `browserUI.js`.
- `js/navbar/`: `navigationButtons.js`, `amniBlockerButton.js`, `tabColor.js`.
- `js/util/`: `urlParser.js`, `amniBlockerCore.js` (new).
- `js/preload/`: `amniBlockerPreload.js`.
- `main/`: `main.js`, `viewManager.js`, `minInternalProtocol.js`, `filtering.js`, `themeMain.js`, `amniBlocker.js`, `menu.js`.
- `pages/welcome/`: `index.html`, `welcome.css`, `welcome.js`.
- `pages/settings/`: `index.html`, `settings.css`, `settings.js`.
- `pages/blocked/`: `index.html`, `blocked.css`, `blocked.js`.
- `pages/newtab/`: `index.html`, `newtab.css`, `newtab.js` (new).
- `scripts/`: `buildBrowserStyles.js`, `buildMain.js`, `buildBrowser.js`, `buildPreload.js`, `testVerification.js` (new).
