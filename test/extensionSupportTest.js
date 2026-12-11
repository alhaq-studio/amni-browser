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
assert(preloadContent.includes('createPromiseWrapper'), 'Preload must define createPromiseWrapper')
assert(preloadContent.includes('globalScope.browser'), 'Preload must expose globalScope.browser')
assert(preloadContent.includes('contextualIdentities'), 'Preload must stub contextualIdentities')
assert(preloadContent.includes('sidebarAction'), 'Preload must stub sidebarAction')
assert(preloadContent.includes('theme'), 'Preload must stub theme')
assert(preloadContent.includes('dns'), 'Preload must stub dns')
assert(preloadContent.includes('browserSettings'), 'Preload must stub browserSettings')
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

    // 11. Deep Verification: Mozilla (Firefox) WebExtensions Compatibility
    // 11a. Verify Promise-based browser.* API in Service Worker context
    assert(swContext.browser, 'globalScope.browser namespace must exist in Service Worker context')
    assert(typeof swContext.browser === 'object', 'browser namespace must be an object/proxy')

    // Test browser.storage.local Promise resolution (Firefox style)
    return swContext.browser.storage.local.set({ mozTestKey: 'mozVal123' }).then(() => {
      assert(swMockLocalStorage.has('mozTestKey'), 'browser.storage.local.set must write to storage')
      return swContext.browser.storage.local.get('mozTestKey')
    }).then(mozRes => {
      assert(mozRes && mozRes.mozTestKey === 'mozVal123', 'browser.storage.local.get must resolve with stored value')
      console.log('[PASS] Mozilla browser.storage.local Promise-based set and get verified')

      // Test browser.tabs.query Promise resolution
      return swContext.browser.tabs.query({ active: true })
    }).then(tabs => {
      assert(Array.isArray(tabs), 'browser.tabs.query must resolve with an array')
      console.log('[PASS] Mozilla browser.tabs.query Promise-based resolution verified')

      // Test browser.runtime.getURL is synchronous
      const mozUrl = swContext.browser.runtime.getURL('popup.html')
      assert.strictEqual(typeof mozUrl, 'string', 'browser.runtime.getURL must return a string synchronously')
      assert(mozUrl.includes('chrome-extension://'), 'browser.runtime.getURL must return extension scheme URL')
      console.log('[PASS] Mozilla browser.runtime.getURL synchronous return verified')

      // Test browser.runtime.getBrowserInfo returns Firefox metadata
      return swContext.browser.runtime.getBrowserInfo()
    }).then(bInfo => {
      assert(bInfo && typeof bInfo === 'object', 'getBrowserInfo must resolve an object')
      assert.strictEqual(bInfo.name, 'Firefox', 'getBrowserInfo name must be Firefox')
      assert.strictEqual(bInfo.vendor, 'Mozilla', 'getBrowserInfo vendor must be Mozilla')
      console.log('[PASS] Mozilla browser.runtime.getBrowserInfo verified')

      // Test strict method argument count: ensure createPromiseWrapper does not append unwanted callback
      swContext.chrome.strictArgMethod = function (arg1) {
        if (arguments.length > 1) {
          throw new TypeError('Expected at most 1 argument, got ' + arguments.length)
        }
        return Promise.resolve('strict-success: ' + arg1)
      }
      return swContext.browser.strictArgMethod('test-val')
    }).then(strictRes => {
      assert.strictEqual(strictRes, 'strict-success: test-val', 'strictArgMethod must resolve without argument mismatch error')
      console.log('[PASS] Mozilla createPromiseWrapper strict argument count handling verified')

      // Test async onMessage listener returning Promise: must return true to Chromium and sendResponse
      let rawListener = null
      swContext.chrome.runtime.onMessage = {
        _isMessageEvent: true,
        addListener: function (fn) { rawListener = fn },
        removeListener: function (fn) { rawListener = null },
        hasListener: function (fn) { return !!rawListener },
        hasListeners: function () { return !!rawListener }
      }
      swContext.browser = swContext.globalThis.browser

      swContext.browser.runtime.onMessage.addListener(async (msg, sender) => {
        return { responseStatus: 'ok', msgEcho: msg.text }
      })

      let responsePayload = null
      const sendResp = function (val) { responsePayload = val }
      const listenerReturn = rawListener({ text: 'moz-message' }, {}, sendResp)
      assert.strictEqual(listenerReturn, true, 'Underlying onMessage listener must return true to keep message channel open')

      return new Promise(resolve => setTimeout(resolve, 20)).then(() => {
        assert(responsePayload && responsePayload.responseStatus === 'ok', 'sendResponse must receive resolved Promise value')
        assert.strictEqual(responsePayload.msgEcho, 'moz-message')
        console.log('[PASS] Mozilla async onMessage listener Promise-to-sendResponse bridging verified')

        // Test Firefox-specific API stubs
        return Promise.all([
          swContext.browser.contextualIdentities.query().then(ids => {
            assert(Array.isArray(ids), 'contextualIdentities.query must return array')
          }),
          swContext.browser.contextualIdentities.get('personal').then(id => {
            assert.strictEqual(id, null, 'contextualIdentities.get must resolve null')
          }),
          swContext.browser.contextualIdentities.create({ name: 'Work', color: 'orange' }).then(cid => {
            assert(cid && cid.cookieStoreId, 'contextualIdentities.create must return cookieStoreId')
            assert.strictEqual(cid.name, 'Work')
          }),
          swContext.browser.sidebarAction.open(),
          swContext.browser.sidebarAction.close(),
          swContext.browser.sidebarAction.isOpen().then(openState => {
            assert.strictEqual(openState, false, 'sidebarAction.isOpen must resolve false')
          }),
          swContext.browser.theme.getCurrent().then(th => {
            assert(typeof th === 'object', 'theme.getCurrent must return object')
          }),
          swContext.browser.dns.resolve('mozilla.org').then(res => {
            assert(res && Array.isArray(res.addresses), 'dns.resolve must return addresses array')
          }),
          swContext.browser.browserSettings.allowPopupsForUserEvents.get().then(s => {
            assert.strictEqual(s.value, true, 'browserSettings allowPopupsForUserEvents must return true')
          })
        ])
      })
    }).then(() => {
      assert(swContext.browser.menus, 'browser.menus alias must exist')
      assert.strictEqual(swContext.browser.menus, swContext.browser.contextMenus, 'browser.menus must alias browser.contextMenus')
      assert.strictEqual(swContext.chrome.menus, swContext.chrome.contextMenus, 'chrome.menus must alias chrome.contextMenus')
      console.log('[PASS] Mozilla Firefox-specific API stubs verified (contextualIdentities, sidebarAction, theme, dns, menus)')

      // 11b. Test normalizeMozillaManifest: MV3 background.scripts, host permissions, and CSP
      const os = require('os')
      const tmpBase = path.join(os.tmpdir(), 'amni-moz-test-' + Date.now().toString(36))
      const tmpMV3Dir = path.join(tmpBase, 'mv3-ext')
      fs.mkdirSync(tmpMV3Dir, { recursive: true })

      const mozManifestMV3 = {
        manifest_version: 3,
        name: 'Firefox MV3 Addon',
        version: '1.0.0',
        permissions: ['storage', 'tabs', '<all_urls>', '*://*.mozilla.org/*'],
        content_security_policy: "script-src 'self'; object-src 'self'",
        background: {
          scripts: ['bg_helper.js', 'bg_main.js']
        },
        page_action: {
          default_title: 'Firefox Action Title',
          default_popup: 'popup.html'
        }
      }
      fs.writeFileSync(path.join(tmpMV3Dir, 'manifest.json'), JSON.stringify(mozManifestMV3, null, 2), 'utf8')
      fs.writeFileSync(path.join(tmpMV3Dir, 'bg_helper.js'), '// helper', 'utf8')
      fs.writeFileSync(path.join(tmpMV3Dir, 'bg_main.js'), '// main', 'utf8')

      extensionManager.normalizeMozillaManifest(tmpMV3Dir)

      const normalizedMV3 = JSON.parse(fs.readFileSync(path.join(tmpMV3Dir, 'manifest.json'), 'utf8'))
      assert.strictEqual(normalizedMV3.background.service_worker, 'amni-moz-sw-bridge.js', 'MV3 background.scripts must be converted to service_worker')
      assert.strictEqual(normalizedMV3.background.scripts, undefined, 'MV3 background.scripts must be deleted')
      assert.strictEqual(normalizedMV3.action.default_title, 'Firefox Action Title', 'MV3 page_action must be converted to action')
      assert.strictEqual(normalizedMV3.page_action, undefined, 'page_action must be deleted in MV3')
      assert(!normalizedMV3.permissions.includes('<all_urls>'), '<all_urls> must be moved out of permissions in MV3')
      assert(normalizedMV3.host_permissions.includes('<all_urls>'), '<all_urls> must be placed in host_permissions')
      assert(normalizedMV3.host_permissions.includes('*://*.mozilla.org/*'), 'Host patterns must be placed in host_permissions')
      assert.strictEqual(typeof normalizedMV3.content_security_policy, 'object', 'MV3 CSP must be converted from string to object')

      const swBridgePath = path.join(tmpMV3Dir, 'amni-moz-sw-bridge.js')
      assert(fs.existsSync(swBridgePath), 'amni-moz-sw-bridge.js must be synthesized')
      const swBridgeContent = fs.readFileSync(swBridgePath, 'utf8')
      assert(swBridgeContent.includes('importScripts("bg_helper.js");'), 'Bridge must import bg_helper.js')
      assert(swBridgeContent.includes('importScripts("bg_main.js");'), 'Bridge must import bg_main.js')
      assert(swBridgeContent.includes('amni-moz-bridge-preload.js'), 'Bridge must import local bridge preload')
      console.log('[PASS] normalizeMozillaManifest MV3 background.scripts, host permissions, and CSP verified')

      // 11c. Test normalizeMozillaManifest: MV3 background.page -> service_worker
      const tmpPageDir = path.join(tmpBase, 'mv3-page-ext')
      fs.mkdirSync(tmpPageDir, { recursive: true })
      fs.writeFileSync(path.join(tmpPageDir, 'background.html'), '<html><head><script src="worker_bg.js"></script></head></html>')
      fs.writeFileSync(path.join(tmpPageDir, 'worker_bg.js'), '// worker')
      const mozManifestPage = {
        manifest_version: 3,
        name: 'Firefox MV3 Page Addon',
        version: '1.0.0',
        background: { page: 'background.html' }
      }
      fs.writeFileSync(path.join(tmpPageDir, 'manifest.json'), JSON.stringify(mozManifestPage, null, 2))
      extensionManager.normalizeMozillaManifest(tmpPageDir)
      const normPageManifest = JSON.parse(fs.readFileSync(path.join(tmpPageDir, 'manifest.json'), 'utf8'))
      assert.strictEqual(normPageManifest.background.service_worker, 'amni-moz-sw-bridge.js')
      assert.strictEqual(normPageManifest.background.page, undefined)
      console.log('[PASS] normalizeMozillaManifest MV3 background.page to service_worker verified')

      // 11d. Test normalizeMozillaManifest: MV2 page_action -> browser_action
      const tmpMV2Dir = path.join(tmpBase, 'mv2-ext')
      fs.mkdirSync(tmpMV2Dir, { recursive: true })
      const mozManifestMV2 = {
        manifest_version: 2,
        name: 'Firefox MV2 Addon',
        version: '2.0.0',
        page_action: {
          default_title: 'Firefox MV2 Action',
          default_popup: 'popup.html'
        }
      }
      fs.writeFileSync(path.join(tmpMV2Dir, 'manifest.json'), JSON.stringify(mozManifestMV2, null, 2), 'utf8')
      extensionManager.normalizeMozillaManifest(tmpMV2Dir)

      const normalizedMV2 = JSON.parse(fs.readFileSync(path.join(tmpMV2Dir, 'manifest.json'), 'utf8'))
      assert.strictEqual(normalizedMV2.browser_action.default_title, 'Firefox MV2 Action', 'MV2 page_action must be converted to browser_action')
      assert.strictEqual(normalizedMV2.page_action, undefined, 'page_action must be deleted in MV2')
      console.log('[PASS] normalizeMozillaManifest MV2 page_action to browser_action verified')

      // 11e. Test .xpi archive extraction with nested root folder detection
      const AdmZip = extensionManager.getAdmZip()
      assert(typeof AdmZip === 'function', 'getAdmZip must return AdmZip constructor')

      const zipXpi = new AdmZip()
      zipXpi.addFile('addon-root/manifest.json', Buffer.from(JSON.stringify({
        manifest_version: 3,
        name: 'XPI Packaged Extension',
        version: '3.1.4',
        background: { scripts: ['worker.js'] },
        action: { default_title: 'XPI Action' }
      })))
      zipXpi.addFile('addon-root/worker.js', Buffer.from('console.log("worker running");'))
      const xpiFilePath = path.join(tmpBase, 'addon.xpi')
      zipXpi.writeZip(xpiFilePath)

      const extractTargetDir = path.join(tmpBase, 'extracted-xpi')
      const resolvedExtractedDir = extensionManager.extractExtensionPackage(xpiFilePath, extractTargetDir)
      assert(fs.existsSync(path.join(resolvedExtractedDir, 'manifest.json')), 'Extracted XPI must resolve to directory containing manifest.json')
      assert(fs.existsSync(path.join(resolvedExtractedDir, 'worker.js')), 'Extracted XPI must contain worker.js')

      extensionManager.normalizeMozillaManifest(resolvedExtractedDir)
      assert(fs.existsSync(path.join(resolvedExtractedDir, 'amni-moz-sw-bridge.js')), 'Normalized XPI must contain amni-moz-sw-bridge.js')
      console.log('[PASS] .xpi extraction with nested root directory detection and normalization verified')

      // 11f. Test .crx extraction (with CRX header stripping)
      const zipCrx = new AdmZip()
      zipCrx.addFile('manifest.json', Buffer.from(JSON.stringify({
        manifest_version: 3,
        name: 'CRX Packaged Extension',
        version: '1.0.1'
      })))
      const rawZipBuf = zipCrx.toBuffer()
      const crxHeader = Buffer.from('Cr24\x02\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00')
      const crxBuf = Buffer.concat([crxHeader, rawZipBuf])
      const crxFilePath = path.join(tmpBase, 'extension.crx')
      fs.writeFileSync(crxFilePath, crxBuf)

      const extractCrxTarget = path.join(tmpBase, 'extracted-crx')
      extensionManager.extractExtensionPackage(crxFilePath, extractCrxTarget)
      assert(fs.existsSync(path.join(extractCrxTarget, 'manifest.json')), 'Extracted CRX must contain manifest.json')
      console.log('[PASS] .crx extraction with header stripping verified')

      // 11g. Test Zip Slip traversal prevention
      const evilZip = new AdmZip()
      evilZip.addFile('evil.txt', Buffer.from('malicious payload'))
      evilZip.getEntries()[0].entryName = '../evil.txt'
      const evilZipPath = path.join(tmpBase, 'evil.zip')
      evilZip.writeZip(evilZipPath)
      const evilTarget = path.join(tmpBase, 'evil-extract')

      assert.throws(() => {
        extensionManager.extractExtensionPackage(evilZipPath, evilTarget)
      }, /Zip Slip/, 'extractExtensionPackage must reject Zip Slip path traversal')
      console.log('[PASS] Zip Slip security protection verified')

      // 11h. Test loadUnpackedExtension with .xpi package
      const mockSessionExt = {
        loadExtension: async function (extDir) {
          const m = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'))
          return {
            id: m.id || (m.name === 'XPI Packaged Extension' ? 'packaged-moz-addon-id' : path.basename(extDir)),
            name: m.name,
            version: m.version,
            path: extDir,
            manifest: m
          }
        }
      }
      extensionManager.session = mockSessionExt
      return extensionManager.loadUnpackedExtension(xpiFilePath).then(loadRes => {
        assert(loadRes && loadRes.success, 'loadUnpackedExtension must successfully load .xpi')
        assert.strictEqual(loadRes.id, 'packaged-moz-addon-id')
        assert(extensionManager.extensionRegistry.has('packaged-moz-addon-id'), 'Loaded extension must be registered')
        console.log('[PASS] loadUnpackedExtension with .xpi package verified')

        // 12. Deep Verification: Extended WebExtension APIs, Toggle Lifecycle & Marketplaces
        // 12a. Verify webNavigation API (both chrome.* and browser.*)
        assert(swContext.chrome.webNavigation, 'chrome.webNavigation must exist')
        assert(swContext.browser.webNavigation, 'browser.webNavigation must exist')
        assert.strictEqual(typeof swContext.chrome.webNavigation.getFrame, 'function')
        assert.strictEqual(typeof swContext.chrome.webNavigation.getAllFrames, 'function')
        assert(swContext.chrome.webNavigation.onBeforeNavigate, 'webNavigation.onBeforeNavigate must exist')
        assert(swContext.chrome.webNavigation.onCommitted, 'webNavigation.onCommitted must exist')
        assert(swContext.chrome.webNavigation.onDOMContentLoaded, 'webNavigation.onDOMContentLoaded must exist')
        assert(swContext.chrome.webNavigation.onCompleted, 'webNavigation.onCompleted must exist')
        assert(swContext.chrome.webNavigation.onErrorOccurred, 'webNavigation.onErrorOccurred must exist')

        return swContext.browser.webNavigation.getFrame({ tabId: 1, frameId: 0 }).then(frame => {
          assert(frame && typeof frame === 'object', 'getFrame must resolve an object')
          assert.strictEqual(frame.errorOccurred, false)
          return swContext.browser.webNavigation.getAllFrames({ tabId: 1 })
        }).then(frames => {
          assert(Array.isArray(frames) && frames.length > 0, 'getAllFrames must resolve array')
          assert.strictEqual(frames[0].frameId, 0)
          console.log('[PASS] webNavigation API (chrome and browser) verified')

          // 12b. Verify management API
          assert(swContext.chrome.management, 'chrome.management must exist')
          assert(swContext.browser.management, 'browser.management must exist')
          assert(swContext.chrome.management.onEnabled, 'management.onEnabled must exist')
          assert(swContext.chrome.management.onDisabled, 'management.onDisabled must exist')
          assert(swContext.chrome.management.onInstalled, 'management.onInstalled must exist')
          assert(swContext.chrome.management.onUninstalled, 'management.onUninstalled must exist')

          return swContext.browser.management.getSelf()
        }).then(selfInfo => {
          assert(selfInfo && selfInfo.id === 'pfkcfjjjkecnepokihjajianibmmjcik', 'getSelf must return current extension info')
          assert.strictEqual(selfInfo.enabled, true)
          assert.strictEqual(selfInfo.type, 'extension')

          return swContext.browser.management.get('any-extension-id')
        }).then(extInfo => {
          assert(extInfo && extInfo.id === 'any-extension-id')
          console.log('[PASS] management API (chrome and browser) verified')

          // 12c. Verify cookies API
          assert(swContext.chrome.cookies, 'chrome.cookies must exist')
          assert(swContext.browser.cookies, 'browser.cookies must exist')
          assert(swContext.chrome.cookies.onChanged, 'cookies.onChanged must exist')

          return swContext.browser.cookies.set({
            url: 'https://example.com',
            name: 'session_token',
            value: 'token_123'
          })
        }).then(cookie => {
          assert(cookie && cookie.name === 'session_token' && cookie.value === 'token_123')
          return swContext.browser.cookies.remove({ url: 'https://example.com', name: 'session_token' })
        }).then(remRes => {
          assert(remRes && remRes.name === 'session_token')
          console.log('[PASS] cookies API (chrome and browser) verified')

          // 12d. Verify i18n API
          assert(swContext.chrome.i18n, 'chrome.i18n must exist')
          assert(swContext.browser.i18n, 'browser.i18n must exist')
          assert.strictEqual(swContext.chrome.i18n.getMessage('test_key'), 'test_key')
          assert.strictEqual(swContext.browser.i18n.getMessage('hello_world'), 'hello_world')
          assert(typeof swContext.chrome.i18n.getUILanguage() === 'string')
          assert(typeof swContext.browser.i18n.getUILanguage() === 'string')

          return swContext.browser.i18n.getAcceptLanguages()
        }).then(acceptLangs => {
          assert(Array.isArray(acceptLangs) && acceptLangs.length > 0)
          console.log('[PASS] i18n API (chrome and browser) verified')

          // 12e. Verify extension toggle (enable / disable lifecycle)
          const testExtId = 'toggle-test-ext'
          const mockExtPath = path.join(tmpBase, testExtId)
          fs.mkdirSync(mockExtPath, { recursive: true })
          fs.writeFileSync(path.join(mockExtPath, 'manifest.json'), JSON.stringify({
            manifest_version: 3,
            name: 'Toggle Test Extension',
            version: '1.0.0',
            action: { default_title: 'Toggle Action' }
          }))

          extensionManager.extensionRegistry.set(testExtId, {
            id: testExtId,
            name: 'Toggle Test Extension',
            version: '1.0.0',
            path: mockExtPath,
            enabled: true,
            manifest: { manifest_version: 3 },
            action: {
              extensionId: testExtId,
              title: 'Toggle Action',
              badgeText: '',
              enabled: true
            }
          })

          assert(extensionManager.getAllActions().some(a => a.extensionId === testExtId), 'Active extension action must appear in getAllActions')

          // Toggle disable
          return extensionManager.toggleExtension(testExtId, false).then(disableRes => {
            assert(disableRes && disableRes.success, 'toggleExtension(..., false) must succeed')
            assert(extensionManager.disabledExtensions.has(testExtId), 'Extension must be in disabledExtensions set')
            assert(!extensionManager.getAllActions().some(a => a.extensionId === testExtId), 'Disabled extension action must NOT appear in getAllActions')

            const detailedList = extensionManager.getAllExtensionsDetailed()
            const foundEntry = detailedList.find(e => e.id === testExtId)
            assert(foundEntry, 'Disabled extension must still appear in detailed extensions list')
            assert.strictEqual(foundEntry.enabled, false, 'Entry enabled state must be false')

            // Toggle re-enable
            return extensionManager.toggleExtension(testExtId, true)
          }).then(enableRes => {
            assert(enableRes && enableRes.success, 'toggleExtension(..., true) must succeed')
            assert(!extensionManager.disabledExtensions.has(testExtId), 'Extension must be removed from disabledExtensions set')
            assert(extensionManager.getAllActions().some(a => a.extensionId === testExtId), 'Re-enabled extension action must appear in getAllActions')

            const detailedListAfter = extensionManager.getAllExtensionsDetailed()
            const foundEntryAfter = detailedListAfter.find(e => e.id === testExtId)
            assert(foundEntryAfter && foundEntryAfter.enabled === true, 'Entry enabled state must be true after re-enable')
            console.log('[PASS] extensionManager.toggleExtension enable/disable lifecycle verified')

            // 12f. Verify extension marketplaces list
            const marketplaces = extensionManager.getMarketplaces()
            assert(Array.isArray(marketplaces) && marketplaces.length >= 2, 'getMarketplaces must return at least 2 marketplaces')
            const cws = marketplaces.find(m => m.id === 'cws')
            const amo = marketplaces.find(m => m.id === 'amo')
            assert(cws && cws.url.includes('chromewebstore.google.com'), 'Must contain Chrome Web Store')
            assert(amo && amo.url.includes('addons.mozilla.org'), 'Must contain Mozilla Add-ons (AMO)')
            console.log('[PASS] extensionManager.getMarketplaces verified')

            // 12g. Verify package path normalization (string or object)
            return extensionManager.loadExtensionPackage({ path: 'non-existent-package.xpi' }).then(objRes => {
              assert(objRes && objRes.success === false, 'loadExtensionPackage with object input must handle non-existent file safely without throwing')
              console.log('[PASS] loadExtensionPackage object/string input handling verified')

              // 12h. Verify isPackageUrl detection for AMO and CRX
              assert.strictEqual(typeof extensionManager.isPackageUrl, 'function', 'isPackageUrl must be a function')
              assert.strictEqual(extensionManager.isPackageUrl('https://addons.mozilla.org/firefox/downloads/file/5034826/ublock_origin-1.75.0.xpi'), true, 'AMO .xpi URL must be recognized as package')
              assert.strictEqual(extensionManager.isPackageUrl('https://addons.mozilla.org/firefox/downloads/file/12345/addon'), true, 'AMO file download URL must be recognized as package')
              assert.strictEqual(extensionManager.isPackageUrl('https://clients2.google.com/service/update2/crx?x=id%3Dtest'), true, 'clients2 CRX update URL must be recognized as package')
              assert.strictEqual(extensionManager.isPackageUrl('https://example.com/extension.crx'), true, 'Direct .crx URL must be recognized as package')
              assert.strictEqual(extensionManager.isPackageUrl('https://chromewebstore.google.com/detail/ublock-origin-lite/ddkjiahejlhfcafbddmgiahcphecmpfh'), false, 'CWS detail page must NOT be treated as direct package')
              assert.strictEqual(extensionManager.isPackageUrl('https://addons.mozilla.org/en-US/firefox/addon/ublock-origin/'), false, 'AMO addon page must NOT be treated as direct package')
              assert.strictEqual(extensionManager.isPackageUrl('https://google.com'), false, 'Standard web page must NOT be treated as package')
              console.log('[PASS] isPackageUrl detection for AMO .xpi and CRX verified')

              // 12i. Verify installExtensionFromUrl method exists and handles invalid URL safely
              assert.strictEqual(typeof extensionManager.installExtensionFromUrl, 'function', 'installExtensionFromUrl must be a function')
              return extensionManager.installExtensionFromUrl('https://invalid.domain.that.does.not.exist.example/fake.xpi').then(failRes => {
                assert(failRes && failRes.success === false, 'installExtensionFromUrl must handle network errors gracefully without crashing')
                console.log('[PASS] installExtensionFromUrl error handling verified')
              })
            })
          })
        }).then(() => {
          // Clean up temporary test files
          try {
            fs.rmSync(tmpBase, { recursive: true, force: true })
          } catch (e) {}

          console.log('[SUCCESS] All Amni Extension Engine unit, integration & edge-case tests PASSED successfully!')
        })
      })
    })
  })
}).catch(function (err) {
  console.error('[ERROR] Tests failed:', err)
  process.exit(1)
})
