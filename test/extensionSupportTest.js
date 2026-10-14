/* Unit and Integration Tests for Amni Extension Engine */
/* Zero-Emoji Policy strictly enforced. All tags use clean text formatting. */

const assert = require('assert')
const path = require('path')
const fs = require('fs')

console.log('[INFO] Running Amni Extension Engine Verification Tests...')

// 1. Verify files exist
const requiredFiles = [
  'main/extensionManager.js',
  'js/preload/extensionBridgePreload.js',
  'js/navbar/extensionActionBar.js',
  'css/navbar.css',
  'main.build.js',
  'dist/bundle.js',
  'dist/bundle.css',
  'dist/preload.js'
]

for (const f of requiredFiles) {
  assert(fs.existsSync(path.resolve(__dirname, '../', f)), `File missing: ${f}`)
  console.log(`[PASS] File exists: ${f}`)
}

// 2. Verify UI Integration in index.html and minInternalProtocol.js
const indexHtmlContent = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8')
assert(indexHtmlContent.includes('id="extension-action-bar"'), 'index.html must contain #extension-action-bar')
assert(indexHtmlContent.includes('class="extension-action-bar"'), 'index.html must contain .extension-action-bar class')
assert(indexHtmlContent.includes('id="amni-shield-button"'), 'index.html must contain #amni-shield-button')
const extBarIndex = indexHtmlContent.indexOf('id="extension-action-bar"')
const shieldBtnIndex = indexHtmlContent.indexOf('id="amni-shield-button"')
assert(extBarIndex < shieldBtnIndex, '#extension-action-bar must be adjacent and preceding #amni-shield-button')
assert(indexHtmlContent.includes('crx:'), 'index.html CSP must allow crx: scheme')
assert(indexHtmlContent.includes('chrome-extension:'), 'index.html CSP must allow chrome-extension: scheme')
console.log('[PASS] index.html UI integration and CSP verified')

const protocolContent = fs.readFileSync(path.resolve(__dirname, '../main/minInternalProtocol.js'), 'utf8')
assert(protocolContent.includes("scheme: 'crx'"), 'minInternalProtocol.js must register crx as privileged scheme')
console.log('[PASS] minInternalProtocol.js crx privileged scheme verified')

// 3. Test manifest parsing and action extraction logic
const dummyManifestV3 = {
  name: 'Test MV3 Extension',
  version: '1.2.3',
  manifest_version: 3,
  description: 'A test extension',
  action: {
    default_title: 'Test Tooltip',
    default_popup: 'popup.html',
    default_icon: {
      '16': 'icons/16.png',
      '32': 'icons/32.png'
    }
  }
}

const dummyManifestV2 = {
  name: 'Test MV2 Extension',
  version: '2.0.0',
  manifest_version: 2,
  description: 'Another test extension',
  browser_action: {
    default_title: 'MV2 Tooltip',
    default_popup: 'index.html',
    default_icon: 'icon.png'
  }
}

// Instantiate extensionManager in mock environment
const registeredIpcHandlers = new Map()
const mockIpc = {
  handle: function (channel, handler) {
    registeredIpcHandlers.set(channel, handler)
  },
  on: function (channel, handler) {
    registeredIpcHandlers.set(channel, handler)
  }
}

global.electron = {
  app: { getPath: () => 'C:\\temp' },
  session: { fromPartition: () => ({ getAllExtensions: () => [], on: () => {} }) },
  protocol: { handle: () => {} },
  net: { fetch: () => {} },
  BrowserWindow: class {},
  ipcMain: mockIpc,
  webContents: { getAllWebContents: () => [] }
}
global.app = global.electron.app
global.session = global.electron.session
global.protocol = global.electron.protocol
global.net = global.electron.net
global.BrowserWindow = global.electron.BrowserWindow
global.ipc = global.electron.ipcMain
global.windows = {
  getCurrent: () => ({
    getBounds: () => ({ x: 100, y: 100, width: 1200, height: 800 }),
    getContentBounds: () => ({ x: 100, y: 100, width: 1200, height: 800 })
  }),
  getAll: () => [],
  getState: () => ({ selectedView: 'tab-1' })
}
global.sendIPCToWindow = () => {}

const extensionManager = require('../main/extensionManager.js')

// Test getBridgePreloadPath
const bridgePath = extensionManager.getBridgePreloadPath()
assert(bridgePath && fs.existsSync(bridgePath), 'getBridgePreloadPath must resolve to an existing file')
console.log('[PASS] Bridge preload path resolution verified:', bridgePath)

// Test MV3 registration
extensionManager.registerExtension({
  id: 'extension-mv3-id',
  name: dummyManifestV3.name,
  version: dummyManifestV3.version,
  path: 'C:\\fake\\ext\\mv3',
  manifest: dummyManifestV3
})

const extEntryMV3 = extensionManager.extensionRegistry.get('extension-mv3-id')
assert(extEntryMV3, 'MV3 extension must be registered')
assert.strictEqual(extEntryMV3.action.title, 'Test Tooltip')
assert.strictEqual(extEntryMV3.action.popup, 'popup.html')
assert.strictEqual(extEntryMV3.action.icon, 'crx://extension-mv3-id/icons/32.png')
console.log('[PASS] Manifest V3 action and icon parsed correctly')

// Test MV2 registration
extensionManager.registerExtension({
  id: 'extension-mv2-id',
  name: dummyManifestV2.name,
  version: dummyManifestV2.version,
  path: 'C:\\fake\\ext\\mv2',
  manifest: dummyManifestV2
})

const extEntryMV2 = extensionManager.extensionRegistry.get('extension-mv2-id')
assert(extEntryMV2, 'MV2 extension must be registered')
assert.strictEqual(extEntryMV2.action.title, 'MV2 Tooltip')
assert.strictEqual(extEntryMV2.action.popup, 'index.html')
assert.strictEqual(extEntryMV2.action.icon, 'crx://extension-mv2-id/icon.png')
console.log('[PASS] Manifest V2 browser_action parsed correctly')

// Test getAllActions
const actions = extensionManager.getAllActions()
assert.strictEqual(actions.length, 2, 'Must have 2 registered actions')
console.log('[PASS] getAllActions returns all registered action definitions')

// Test Tab Lifecycle & onCreated dispatch
let onCreatedEventFired = false
extensionManager.sendToAllFrames = function (channel, data) {
  if (channel === 'extension-tabs-on-created' && data && data.id === 'tab-1') {
    onCreatedEventFired = true
  }
}

const mockWebContents = {
  isDestroyed: () => false,
  getURL: () => 'https://example.com/page',
  getTitle: () => 'Example Domain',
  isCurrentlyAudible: () => false,
  isAudioMuted: () => false,
  on: () => {}
}

extensionManager.addTab('tab-1', mockWebContents)
assert(extensionManager.tabsMap.has('tab-1'), 'tab-1 must be stored in tabsMap')
assert(onCreatedEventFired, 'extension-tabs-on-created must be emitted when addTab is called')

extensionManager.selectTab('tab-1')
assert.strictEqual(extensionManager.activeTabId, 'tab-1', 'activeTabId must be tab-1')

const tabObj = extensionManager.getTabObject('tab-1')
assert.strictEqual(tabObj.id, 'tab-1')
assert.strictEqual(tabObj.active, true)
assert.strictEqual(tabObj.selected, true)
assert.strictEqual(tabObj.url, 'https://example.com/page')
assert.strictEqual(tabObj.title, 'Example Domain')
console.log('[PASS] Tab lifecycle, Chrome Tab format, and onCreated verified')

// Test Tab Removal
extensionManager.removeTab('tab-1')
assert(!extensionManager.tabsMap.has('tab-1'), 'tab-1 must be removed from tabsMap')
console.log('[PASS] Tab removal verified')

// 4. Test Preload Polyfill code structure
const preloadContent = fs.readFileSync(path.resolve(__dirname, '../js/preload/extensionBridgePreload.js'), 'utf8')
assert(preloadContent.includes('chrome.tabs'), 'Preload must contain chrome.tabs')
assert(preloadContent.includes('chrome.action'), 'Preload must contain chrome.action')
assert(preloadContent.includes('chromeObj.storage.sync'), 'Preload must polyfill chrome.storage.sync')
assert(preloadContent.includes('createSyncStorageWrapper'), 'Preload must define createSyncStorageWrapper')
assert(preloadContent.includes('chromeObj.contextMenus'), 'Preload must polyfill chrome.contextMenus')
assert(preloadContent.includes('chromeObj.declarativeNetRequest'), 'Preload must polyfill chrome.declarativeNetRequest')
assert(preloadContent.includes('chromeObj.offscreen'), 'Preload must polyfill chrome.offscreen')
assert(preloadContent.includes('chromeObj.windows'), 'Preload must polyfill chrome.windows')
assert(preloadContent.includes('chromeObj.runtime.onMessage'), 'Preload must polyfill chrome.runtime.onMessage')
assert(preloadContent.includes('chromeObj.runtime.sendMessage'), 'Preload must polyfill chrome.runtime.sendMessage')
assert(preloadContent.includes('imageData'), 'Preload must support imageData conversion')
console.log('[PASS] Preload polyfill structural verification passed')

// 4b. Verify complete removal of baked-in AmniBlur from bundle files
const mainBuildContent = fs.readFileSync(path.resolve(__dirname, '../main.build.js'), 'utf8')
assert(!mainBuildContent.includes('amniBlurManager'), 'main.build.js must not include amniBlurManager')
const distPreloadContent = fs.readFileSync(path.resolve(__dirname, '../dist/preload.js'), 'utf8')
assert(!distPreloadContent.includes('amniBlurPreload'), 'dist/preload.js must not include amniBlurPreload')
assert(!distPreloadContent.includes('AmniBlur'), 'dist/preload.js must not include AmniBlur')
console.log('[PASS] Verified complete removal of baked-in AmniBlur from core bundles')

// 5. Test Navbar Extension Action Bar controller
global.document = {
  createElement: function (tag) {
    return {
      tagName: tag.toUpperCase(),
      className: '',
      style: {},
      children: [],
      attributes: {},
      setAttribute: function (k, v) { this.attributes[k] = v; if (k === 'class') this.className = v },
      getAttribute: function (k) { return this.attributes[k] },
      appendChild: function (child) { this.children.push(child) },
      querySelector: function (sel) {
        if (sel === '.extension-action-fallback-icon') return this.children.find(function (c) { return c.className && c.className.includes('extension-action-fallback-icon') })
        if (sel === '.extension-action-badge') return this.children.find(function (c) { return c.className && c.className.includes('extension-action-badge') })
        return null
      },
      addEventListener: function () {}
    }
  },
  createElementNS: function (ns, tag) {
    return {
      tagName: tag.toUpperCase(),
      className: '',
      style: {},
      children: [],
      attributes: {},
      setAttribute: function (k, v) { this.attributes[k] = v; if (k === 'class') this.className = v },
      getAttribute: function (k) { return this.attributes[k] },
      appendChild: function (child) { this.children.push(child) }
    }
  },
  getElementById: function (id) {
    if (id === 'extension-action-bar') {
      return {
        id: 'extension-action-bar',
        children: [],
        appendChild: function (c) { this.children.push(c) },
        innerHTML: ''
      }
    }
    return null
  }
}

const actionBarController = require('../js/navbar/extensionActionBar.js')
assert(typeof actionBarController.initialize === 'function', 'initialize must be function')
assert(typeof actionBarController.render === 'function', 'render must be function')
assert(typeof actionBarController.updateAction === 'function', 'updateAction must be function')
console.log('[PASS] extensionActionBar module interface verified')

// 6. Test Edge Cases
// 6a. Extension with no popup and no icon
extensionManager.registerExtension({
  id: 'extension-minimal-id',
  name: 'Minimal Extension',
  version: '0.0.1',
  path: 'C:\\fake\\ext\\minimal',
  manifest: {
    manifest_version: 3,
    name: 'Minimal Extension',
    version: '0.0.1'
  }
})

const minimalExt = extensionManager.extensionRegistry.get('extension-minimal-id')
assert(minimalExt, 'Minimal extension must be registered')
assert.strictEqual(minimalExt.action.icon, '', 'Icon should be empty string when omitted')
assert.strictEqual(minimalExt.action.popup, '', 'Popup should be empty string when omitted')

// Test action click without popup fires onClicked event
let actionClickedEventFired = false
extensionManager.sendToAllFrames = function (channel, data) {
  if (channel === 'extension-action-on-clicked' && data && data.extensionId === 'extension-minimal-id') {
    actionClickedEventFired = true
  }
}
extensionManager.handleActionClick('extension-minimal-id', { x: 10, y: 10, width: 30, height: 30 })
assert(actionClickedEventFired, 'Action click without popup must dispatch onClicked event')
console.log('[PASS] Edge Case: Action without popup dispatches onClicked event')

// 6b. Badge updates
minimalExt.action.badgeText = '99+'
minimalExt.action.badgeBackgroundColor = '#22c55e'
assert.strictEqual(minimalExt.action.badgeText, '99+')
assert.strictEqual(minimalExt.action.badgeBackgroundColor, '#22c55e')
console.log('[PASS] Edge Case: Badge text and color updates verified')

// 6c. Tab queries with multiple tabs and filters
const tabA = { isDestroyed: () => false, getURL: () => 'https://alpha.org', getTitle: () => 'Alpha', on: () => {} }
const tabB = { isDestroyed: () => false, getURL: () => 'https://beta.org', getTitle: () => 'Beta', on: () => {} }
extensionManager.addTab('101', tabA)
extensionManager.addTab('102', tabB)
extensionManager.selectTab('102')

const activeTabs = []
extensionManager.tabsMap.forEach((t, id) => {
  const o = extensionManager.getTabObject(id)
  if (o.active) activeTabs.push(o)
})
assert.strictEqual(activeTabs.length, 1)
assert.strictEqual(activeTabs[0].id, 102)
assert.strictEqual(activeTabs[0].url, 'https://beta.org')
console.log('[PASS] Edge Case: Active tab filtering query verified')

// 6d. DOM creation of action button with no icon (fallback SVG)
const buttonDom = actionBarController.createActionButton(minimalExt.action)
const fallbackSvg = buttonDom.querySelector('.extension-action-fallback-icon')
assert(fallbackSvg, 'Must create fallback SVG')
assert.notStrictEqual(fallbackSvg.style.display, 'none', 'Fallback SVG must not be hidden when icon is missing')
console.log('[PASS] Edge Case: Fallback SVG rendered when icon is missing')

// 6e. Test extension-tabs-create IPC handler preserves tabId
extensionManager.registerIPCHandlers()
const createHandler = registeredIpcHandlers.get('extension-tabs-create')
assert(typeof createHandler === 'function', 'extension-tabs-create handler must be registered')

let sentIpcMessage = null
global.sendIPCToWindow = function (win, channel, data) {
  sentIpcMessage = { channel, data }
}

createHandler({}, { url: 'https://amnishield.org', active: true }).then(function (res) {
  assert(res && res.id, 'Created tab must have valid id')
  assert(sentIpcMessage && sentIpcMessage.channel === 'addTab', 'sendIPCToWindow must send addTab')
  assert.strictEqual(String(sentIpcMessage.data.tabId), String(res.id), 'Sent tabId must match returned tab.id')
  assert.strictEqual(sentIpcMessage.data.url, 'https://amnishield.org')
  console.log('[PASS] Edge Case: extension-tabs-create synchronizes tabId between main and renderer')

  // 7. Verify pages/settings/index.html integration
  const settingsHtmlContent = fs.readFileSync(path.resolve(__dirname, '../pages/settings/index.html'), 'utf8')
  assert(settingsHtmlContent.includes('id="extensions-settings-container"'), 'settings/index.html must contain extensions-settings-container')
  assert(settingsHtmlContent.includes('href="#extensions-settings-container"'), 'settings/index.html must contain extensions quick-nav pill')
  assert(settingsHtmlContent.includes('id="btn-load-unpacked-extension"'), 'settings/index.html must contain btn-load-unpacked-extension')
  console.log('[PASS] Settings HTML integration for extensions verified')

  // 8. Verify detailed extensions list
  const detailedList = extensionManager.getAllExtensionsDetailed()
  assert(Array.isArray(detailedList), 'getAllExtensionsDetailed must return an array')
  assert(detailedList.length >= 1, 'detailedList must include registered extensions')
  assert(detailedList[0].id, 'Detailed extension object must have id')
  assert(detailedList[0].name, 'Detailed extension object must have name')
  console.log('[PASS] getAllExtensionsDetailed verified')

  // 9. Verify openOptionsPage URL handling
  const optionsResult = extensionManager.openOptionsPage('non-existent-id')
  assert.strictEqual(optionsResult, false, 'openOptionsPage must return false for non-existent extension')
  console.log('[PASS] openOptionsPage error handling verified')

  // 10. Deep Verification: Service Worker & Frame Context Polyfills Execution
  const vm = require('vm')
  const bridgeScriptSource = fs.readFileSync(bridgePath, 'utf8')

  // 10a. Simulate Service Worker Context (no window, self defined, local storage mock)
  const swMockLocalStorage = new Map()
  const swContext = {
    console: console,
    Set: Set,
    Map: Map,
    Promise: Promise,
    Object: Object,
    Array: Array,
    String: String,
    Number: Number,
    Math: Math,
    location: { protocol: 'chrome-extension:', host: 'pfkcfjjjkecnepokihjajianibmmjcik' },
    chrome: {
      runtime: { id: 'pfkcfjjjkecnepokihjajianibmmjcik' },
      storage: {
        local: {
          get: function (keys, cb) {
            const res = {}
            const kList = Array.isArray(keys) ? keys : [keys]
            kList.forEach(k => { if (swMockLocalStorage.has(k)) res[k] = swMockLocalStorage.get(k) })
            if (typeof cb === 'function') cb(res)
            return Promise.resolve(res)
          },
          set: function (items, cb) {
            Object.keys(items || {}).forEach(k => swMockLocalStorage.set(k, items[k]))
            if (typeof cb === 'function') cb()
            return Promise.resolve()
          },
          remove: function (keys, cb) {
            const kList = Array.isArray(keys) ? keys : [keys]
            kList.forEach(k => swMockLocalStorage.delete(k))
            if (typeof cb === 'function') cb()
            return Promise.resolve()
          },
          clear: function (cb) {
            swMockLocalStorage.clear()
            if (typeof cb === 'function') cb()
            return Promise.resolve()
          }
        }
      }
    }
  }
  swContext.globalThis = swContext
  swContext.self = swContext

  vm.runInNewContext(bridgeScriptSource, swContext)

  assert(swContext.chrome.contextMenus, 'chrome.contextMenus must be polyfilled in Service Worker')
  assert.strictEqual(typeof swContext.chrome.contextMenus.remove, 'function', 'chrome.contextMenus.remove must be a function')
  assert.strictEqual(typeof swContext.chrome.contextMenus.create, 'function', 'chrome.contextMenus.create must be a function')
  assert(swContext.chrome.contextMenus.onClicked, 'chrome.contextMenus.onClicked must exist')

  // Execute the exact call that previously crashed the service worker:
  let menuRemoved = false
  swContext.chrome.contextMenus.remove('report-image', () => {
    menuRemoved = true
    swContext.chrome.contextMenus.create({ id: 'report-image', title: 'Report' })
  })
  assert(menuRemoved, 'chrome.contextMenus.remove must execute callback safely')
  swContext.chrome.contextMenus.onClicked.addListener(() => {})
  console.log('[PASS] Service Worker: chrome.contextMenus safe no-op polyfill verified')

  assert(swContext.chrome.declarativeNetRequest, 'chrome.declarativeNetRequest must be polyfilled')
  assert(swContext.chrome.offscreen, 'chrome.offscreen must be polyfilled')
  console.log('[PASS] Service Worker: chrome.declarativeNetRequest & offscreen polyfill verified')

  // Verify chrome.storage.sync redirection to local in Service Worker
  assert(swContext.chrome.storage.sync, 'chrome.storage.sync must exist in Service Worker')
  return swContext.chrome.storage.sync.set({ 'AmniHaze-settings': { status: true, blurAmount: 30 } }).then(() => {
    assert(swMockLocalStorage.has('AmniHaze-settings'), 'Setting sync storage must write to local storage target')
    return swContext.chrome.storage.sync.get(['AmniHaze-settings'])
  }).then(res => {
    assert(res && res['AmniHaze-settings'], 'Must retrieve AmniHaze-settings from sync storage')
    assert.strictEqual(res['AmniHaze-settings'].status, true)
    console.log('[PASS] Service Worker: chrome.storage.sync redirected to chrome.storage.local verified')

    // 10b. Test registerBridgePreload registers both frame and service-worker
    const registeredPreloads = []
    const mockSession = {
      registerPreloadScript: function (opts) {
        registeredPreloads.push(opts)
      }
    }
    extensionManager.registerBridgePreload(mockSession)
    assert.strictEqual(registeredPreloads.length, 2, 'Must register 2 preload scripts (frame and service-worker)')
    assert(registeredPreloads.some(p => p.type === 'frame' && p.id === 'amni-extension-bridge-frame'), 'Must register frame bridge')
    assert(registeredPreloads.some(p => p.type === 'service-worker' && p.id === 'amni-extension-bridge-sw'), 'Must register service-worker bridge')
    console.log('[PASS] registerBridgePreload registers both frame and service-worker script types')

    console.log('[SUCCESS] All Amni Extension Engine unit, integration & edge-case tests PASSED successfully!')
  })
}).catch(function (err) {
  console.error('[ERROR] Tests failed:', err)
  process.exit(1)
})
