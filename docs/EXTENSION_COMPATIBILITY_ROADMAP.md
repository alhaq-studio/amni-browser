# Amni Browser Extension Compatibility Roadmap and Architecture

## 1. Executive Summary

Amni Browser is engineered to provide a private, high-performance web experience with native WebExtension support. Because standard Electron runtimes do not implement full Google Chrome proprietary backends (such as Google Account cloud sync for `chrome.storage.sync` or the headless `chrome.offscreen` API), extensions utilizing advanced web capabilities—specifically on-device AI models requiring WebGPU, Canvas, and persistent long-lived port connections—require deterministic runtime adaptations.

This document establishes:
1. The **Isolated Build Variant Architecture**, allowing extensions (like AmniHaze) to compile optimised distributions for Amni Browser without altering upstream source trees or standard store packages (`build/chrome`, `build/firefox`).
2. The **Root Cause Analysis** and resolution of the AmniHaze visual blur stall in Amni Browser.
3. The **Phased Compatibility Roadmap** for achieving complete, friction-free extension support across the Chromium and Mozilla Firefox ecosystems.

---

## 2. The Isolated Build Variant Architecture

### 2.1 The Invariant
Upstream extension sources (`src/`), Chrome Web Store builds (`build/chrome/`), and Mozilla Firefox builds (`build/firefox/`) must remain pristine and standard-compliant. Any platform-specific adaptations required for Amni Browser must be generated strictly into an isolated target:
`build/amni/`

### 2.2 Generator Architecture (`scripts/build-amni.js`)
The build variant generator copies production distribution files and injects deterministic shims:

```
AmniHaze-Extention/
├── src/                      # Untouched canonical source code
├── build/
│   ├── chrome/               # Standard Chrome Web Store distribution
│   ├── firefox/              # Standard Mozilla AMO distribution
│   └── amni/                 # Isolated Amni Browser Variant
│       ├── amni-compat.js    # Browser runtime shims (storage, contextMenus, benchmarks)
│       ├── manifest.json     # Clean MV3 manifest configured for Amni Browser
│       ├── dist/
│       │   ├── background.html # Hidden DOM/WebGPU host for offscreen AI models
│       │   ├── offscreen.js    # Hardened worker with neutralized debug loops
│       │   └── content.js      # Clean native port messaging script
│       └── BUILD_NOTES.md    # Documentation of applied adaptations
```

---

## 3. AmniHaze Blur Failure: Root Cause Analysis and Resolution

### 3.1 Problem Description
In standard Chromium and Mozilla Firefox, AmniHaze successfully detects sensitive imagery and applies blur filters. However, in Amni Browser, target images remained obscured under `.amngaze-hide-temp` with `dataset.AmnGazestatus = '4PROCESSING'` indefinitely.

### 3.2 Root Causes Identified
1. **Content Script Port Hijacking (`amni-content-bridge.js`)**:
   - `normalizeMozillaManifest` in `main/extensionManager.js` was automatically injecting an experimental `amni-content-bridge.js` into every loaded extension's `content_scripts`.
   - This bridge script overrode `chrome.runtime.connect` with custom DOM events (`__amni_cs_port_connect` / `__amni_cs_port_post`).
   - Because real browser tabs operate inside sandboxed, isolated execution contexts, these custom events were never received by the background host, completely severing port communication.
   - **Resolution**: Removed `amni-content-bridge.js` injection from `normalizeMozillaManifest`. Content scripts now communicate directly through Chromium's native `chrome.runtime.connect` channel.

2. **Absence of `chrome.offscreen` in Electron**:
   - AmniHaze MV3 uses `chrome.offscreen.createDocument` to load TensorFlow.js and Human AI models inside a DOM context. In Electron, `chrome.offscreen` is not natively implemented.
   - When `background.js` failed to spawn an offscreen document, image detection requests had no consumer.
   - **Resolution**: Created `dist/background.html` to host `offscreen.js` inside a dedicated, hidden `BrowserWindow`. Amni Browser's `extensionManager` automatically launches this background page host upon extension registration.

3. **Double Execution Collision in Background**:
   - Initially, `background.html` loaded both `background.js` and `offscreen.js`. Because Chromium MV3 already runs `background.js` as the Service Worker, loading it a second time caused duplicate offscreen requests and port handler collisions.
   - **Resolution**: Configured `dist/background.html` to exclusively host `offscreen.js` and `amni-compat.js`, allowing `background.js` to operate solely as the standard Service Worker.

4. **WebGPU Shader Compilation Anti-Debugging Freeze**:
   - An obfuscated protection loop `function NMe() { for(;;) debugger; }` in `dist/offscreen.js` triggered an infinite freeze when WebGPU shader compilation took longer than 3 seconds on cold start.
   - **Resolution**: Patched `NMe()` to a clean no-op during the `build:amni` build step.

5. **Cold-Start 30-Sample Benchmark Stall**:
   - AmniHaze runs a 30-sample performance benchmark on first boot that took 25 seconds before initializing AI detection pipelines.
   - **Resolution**: Pre-seeded `AmnGaze-benchmark-result` with optimal model weights (`mcDNsuzfxMHy`) in `amni-compat.js`.

---

## 4. Phased Compatibility Roadmap

```mermaid
graph TD
    P1[Phase 1: Native Chromium MV3 Runtime & Build Variants] --> P2[Phase 2: Chrome Web Store Direct Install & Engine Maturation]
    P2 --> P3[Phase 3: Mozilla Add-ons AMO Interception & XPI Engine]
```

### Phase 1: Native Chromium MV3 Runtime & Build Variants [COMPLETED]
- **Goal**: Enable full on-device AI moderation and standard WebExtension execution in Amni Browser.
- **Milestones Achieved**:
  - Validated native `chrome.runtime.connect` and `onConnect` message passing across sandboxed `WebContentsView` tabs.
  - Implemented hidden `BrowserWindow` background page hosting for DOM/WebGPU workloads (`__amni_background_page`).
  - Added transparent `chrome.storage.sync` to `chrome.storage.local` aliasing.
  - Provided safe lifecycle stubs for `chrome.contextMenus`.
  - Established `scripts/build-amni.js` in `AmniHaze-Extention` for automated, non-invasive variant generation.
  - Verified end-to-end AI image detection transitioning from `0OBSERVED` -> `4PROCESSING` -> `5PROCESSED` with active blur stylesheets in `test/testAmniVariantEndToEnd.js`.

### Phase 2: Chrome Web Store (CWS) Direct Install & Engine Maturation [IN PROGRESS]
- **Goal**: Allow users to browse `chromewebstore.google.com` and install extensions with one click without manual unpacking or build steps.
- **Key Deliverables**:
  1. **Web Store Inline Installation API Interception**:
     - Handle `chrome.webstore.install()` and modern inline installation headers.
     - Intercept CRX3 binary downloads and automatically route them to `loadExtensionPackage`.
  2. **Action Badges & Popups**:
     - Implement proper anchor positioning for extension popup windows relative to browser toolbar action icons.
     - Support dynamic badge text, badge background colour, and icon state changes via `chrome.action` API.
  3. **DeclarativeNetRequest Rule Enforcement**:
     - Ensure static rulesets (`ruleset_1`, regex filters) and dynamic session rules from extensions like ad blockers (e.g., uBlock Origin) are applied to network requests in `persist:webcontent`.

### Phase 3: Mozilla Add-ons (AMO) Interception & Firefox Extension Engine [PLANNED]
- **Goal**: Full support for installing and running Mozilla Firefox `.xpi` add-ons directly from `addons.mozilla.org`.
- **Key Deliverables**:
  1. **AMO Download Interception**:
     - Intercept `.xpi` package download navigation events from `addons.mozilla.org` in `viewManager.js` / `session.on('will-download')`.
     - Prevent file saving dialogs and instead pass the downloaded XPI stream directly to `extensionManager.loadExtensionPackage()`.
  2. **Automated Manifest Translation**:
     - Translate Firefox MV3 `background.scripts` / `background.page` to Amni background page hosts.
     - Normalize Firefox `browser_specific_settings` (`gecko.id`) to valid extension IDs.
     - Move match patterns from `permissions` into `host_permissions`.
  3. **Browser Promise API Polyfill**:
     - Provide the `browser.*` Promise-based namespace alongside `chrome.*` callback APIs in content scripts and background contexts.
  4. **Dynamic Verification Pipeline**:
     - Automated test suite validating popular Firefox extensions installed side-by-side with Chromium variants.

---

## 5. Architectural Standards and Zero-Emoji Policy

1. **Zero-Emoji Policy**:
   - In accordance with Amni Ecosystem guidelines, no UTF-8 emojis or unicode emoticons are permitted in code, UI elements, logs, comments, or documentation. Clean text tags (`[INFO]`, `[SUCCESS]`, `[WARN]`, `[ERROR]`) must be used exclusively.
2. **Deterministic Sandboxing**:
   - Tab views must remain strictly sandboxed (`sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`). Under no circumstances may Node.js integration be exposed to tab renderers or untrusted extension content scripts.
3. **FOSS Separation**:
   - Core filtering and extension management must remain free of proprietary dependencies, enabling clean builds across Play Store, F-Droid, and desktop platforms.
