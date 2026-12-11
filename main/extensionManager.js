/* Extension Manager: Native Clean-Room Extension Engine for Amni Browser */
/* 100% Apache-2.0 Compliant. Integrates with electron-chrome-web-store */
/* Zero-Emoji Policy strictly enforced. All tags use clean text formatting. */


var _path = typeof path !== 'undefined' ? path : require('path')
var _fs = typeof fs !== 'undefined' ? fs : require('fs')
var _pathToFileURL = typeof pathToFileURL !== 'undefined' ? pathToFileURL : require('url').pathToFileURL
var _AdmZip = null
try {
  _AdmZip = require('adm-zip')
} catch (e) {}

var _electron = null
try {
  var _reqElectron = require('electron')
  if (typeof _reqElectron === 'object' && _reqElectron !== null) {
    _electron = _reqElectron
  }
} catch (e) {}

function getApp () {
  if (typeof app !== 'undefined' && app) return app
  if (typeof global !== 'undefined' && global.app) return global.app
  if (_electron && _electron.app) return _electron.app
  return null
}

function getSession () {
  if (typeof session !== 'undefined' && session) return session
  if (typeof global !== 'undefined' && global.session) return global.session
  if (_electron && _electron.session) return _electron.session
  return null
}

function getProtocol () {
  if (typeof protocol !== 'undefined' && protocol) return protocol
  if (typeof global !== 'undefined' && global.protocol) return global.protocol
  if (_electron && _electron.protocol) return _electron.protocol
  return null
}

function getBrowserWindow () {
  if (typeof BrowserWindow !== 'undefined' && BrowserWindow) return BrowserWindow
  if (typeof global !== 'undefined' && global.BrowserWindow) return global.BrowserWindow
  if (_electron && _electron.BrowserWindow) return _electron.BrowserWindow
  return null
}

function getNet () {
  if (typeof net !== 'undefined' && net) return net
  if (typeof global !== 'undefined' && global.net) return global.net
  if (_electron && _electron.net) return _electron.net
  return null
}

function getIpc () {
  if (typeof global !== 'undefined' && global.ipc && typeof global.ipc.handle === 'function') {
    return global.ipc
  }
  if (typeof ipc !== 'undefined' && ipc && typeof ipc.handle === 'function') {
    return ipc
  }
  if (_electron && (_electron.ipcMain || _electron.ipcRenderer)) {
    return _electron.ipcMain || _electron.ipcRenderer
  }
  if (typeof global !== 'undefined' && global.electron && (global.electron.ipcMain || global.electron.ipcRenderer)) {
    return global.electron.ipcMain || global.electron.ipcRenderer
  }
  return null
}

var extensionManager = {
  initialized: false,
  session: null,
  extensionsPath: '',
  extensionRegistry: new Map(),
  disabledExtensions: new Set(),
  disabledExtensionPaths: new Map(),
  offscreenDocuments: new Map(),
  backgroundPages: new Map(),
  tabsMap: new Map(),
  activeTabId: null,
  currentPopupWindow: null,
  currentPopupExtensionId: null,
  lastPopupCloseTime: 0,

  /**
   * Initializes the native extension engine.
   * Bound to partition 'persist:webcontent'.
   */
  initialize: async function (initialWin) {
    if (extensionManager.initialized) {
      return
    }
    extensionManager.initialized = true

    console.log('[INFO] Initializing Amni Extension Manager...')

    // Restore disabled extensions and paths from settings
    if (typeof settings !== 'undefined' && settings.get) {
      const savedDisabled = settings.get('amniDisabledExtensions') || []
      savedDisabled.forEach(function (id) {
        extensionManager.disabledExtensions.add(id)
      })
      const savedPaths = settings.get('amniExtensionPaths') || {}
      Object.keys(savedPaths).forEach(function (id) {
        extensionManager.disabledExtensionPaths.set(id, savedPaths[id])
      })
    }

    const currentSession = getSession()
    const defaultSes = (currentSession && currentSession.defaultSession) ? currentSession.defaultSession : null
    const partitionSes = (currentSession && typeof currentSession.fromPartition === 'function')
      ? currentSession.fromPartition('persist:webcontent')
      : null
    const ses = defaultSes || partitionSes
    extensionManager.session = ses

    const currentApp = getApp()
    const userDataPath = (currentApp && typeof currentApp.getPath === 'function')
      ? currentApp.getPath('userData')
      : _path.join(process.cwd(), 'userData')
    extensionManager.extensionsPath = _path.join(userDataPath, 'Extensions')
    if (!_fs.existsSync(extensionManager.extensionsPath)) {
      try {
        _fs.mkdirSync(extensionManager.extensionsPath, { recursive: true })
      } catch (err) {
        console.error('[ERROR] Failed to create extensions directory:', err)
      }
    }

    // Register CRX protocol handler for loading extension assets
    extensionManager.registerCrxProtocol()

    // Preload and Protocol handlers (headers handled centrally by UASwitcher)

    // Register Preload Bridge Script
    extensionManager.registerBridgePreload(ses)
    if (partitionSes && partitionSes !== ses) {
      extensionManager.registerBridgePreload(partitionSes)
    }

    // Register IPC Handlers for Tabs and Actions
    extensionManager.registerIPCHandlers()

    // Initialize Chrome Web Store integration
    try {
      const { installChromeWebStore } = require('electron-chrome-web-store')
      let modulePath = _path.resolve(__dirname, 'node_modules/electron-chrome-web-store')
      if (!_fs.existsSync(modulePath)) {
        modulePath = _path.resolve(__dirname, '../node_modules/electron-chrome-web-store')
      }
      await installChromeWebStore({
        session: ses,
        extensionsPath: extensionManager.extensionsPath,
        loadExtensions: true,
        autoUpdate: true,
        allowUnpackedExtensions: true,
        minimumManifestVersion: 2,
        modulePath: modulePath
      })
      if (partitionSes && partitionSes !== ses) {
        await installChromeWebStore({
          session: partitionSes,
          extensionsPath: extensionManager.extensionsPath,
          loadExtensions: false,
          autoUpdate: false,
          allowUnpackedExtensions: true,
          minimumManifestVersion: 2,
          modulePath: modulePath
        })
      }
      console.log('[SUCCESS] electron-chrome-web-store initialized successfully.')
    } catch (err) {
      console.error('[ERROR] Failed to initialize electron-chrome-web-store:', err)
    }

    // Populate registry with currently loaded extensions
    try {
      const extApi = (ses.extensions && typeof ses.extensions.getAllExtensions === 'function') ? ses.extensions : ses
      const existingExtensions = (typeof extApi.getAllExtensions === 'function') ? extApi.getAllExtensions() : []
      for (const ext of existingExtensions) {
        extensionManager.registerExtension(ext)
      }
    } catch (err) {
      console.error('[ERROR] Failed to load existing extensions:', err)
    }

    // Listen for dynamically loaded/unloaded extensions
    const extensionsTarget = (ses.extensions && typeof ses.extensions.on === 'function') ? ses.extensions : ses
    extensionsTarget.on('extension-loaded', function (event, ext) {
      console.log('[INFO] Extension loaded:', ext.name, `(${ext.id})`)
      extensionManager.registerExtension(ext)
      extensionManager.broadcastExtensionList()
    })

    extensionsTarget.on('extension-unloaded', function (event, ext) {
      console.log('[INFO] Extension unloaded:', ext.name, `(${ext.id})`)
      extensionManager.unregisterExtension(ext.id)
      extensionManager.broadcastExtensionList()
    })

    // Auto-load default or configured unpacked extensions
    try {
      await extensionManager.loadDefaultUnpackedExtensions()
    } catch (loadErr) {
      console.warn('[WARN] Error loading default unpacked extensions:', loadErr)
    }

    // Broadcast initial extension list to UI windows
    extensionManager.broadcastExtensionList()
  },

  /**
   * Resolves the absolute path to extensionBridgePreload.js.
   * Handles both bundled run (main.build.js at repo root) and unbundled tests (in main/).
   */
  getBridgePreloadPath: function () {
    const candidate1 = _path.resolve(__dirname, 'js/preload/extensionBridgePreload.js')
    if (_fs.existsSync(candidate1)) {
      return candidate1
    }
    const candidate2 = _path.resolve(__dirname, '../js/preload/extensionBridgePreload.js')
    if (_fs.existsSync(candidate2)) {
      return candidate2
    }
    return candidate1
  },

  /**
   * Registers custom protocol handler for 'crx://<extensionId>/<filePath>'.
   */
  registerCrxProtocol: function () {
    const proto = getProtocol()
    if (!proto || typeof proto.handle !== 'function') return
    try {
      proto.handle('crx', async function (request) {
        try {
          const url = new URL(request.url)
          const extensionId = url.hostname || url.host
          let pathname = decodeURIComponent(url.pathname)
          if (pathname.startsWith('/')) {
            pathname = pathname.substring(1)
          }

          const ext = extensionManager.extensionRegistry.get(extensionId)
          if (!ext || !ext.path) {
            return new Response('Extension not found', { status: 404 })
          }

          const targetFile = _path.resolve(ext.path, pathname)
          // Security path traversal check
          const relative = _path.relative(ext.path, targetFile)
          if (!relative || relative.startsWith('..') || _path.isAbsolute(relative)) {
            return new Response('Access denied', { status: 403 })
          }

          if (!_fs.existsSync(targetFile)) {
            return new Response('File not found', { status: 404 })
          }

          try {
            const currentNet = getNet()
            if (currentNet && typeof currentNet.fetch === 'function') {
              return await currentNet.fetch(_pathToFileURL(targetFile).toString())
            }
            return await fetch(_pathToFileURL(targetFile).toString())
          } catch (fetchErr) {
            const content = _fs.readFileSync(targetFile)
            return new Response(content, { status: 200 })
          }
        } catch (err) {
          console.error('[ERROR] crx protocol request error:', err)
          return new Response('Protocol error', { status: 500 })
        }
      })
    } catch (err) {
      console.warn('[WARN] protocol.handle for crx error:', err)
    }
  },

  /**
   * Registers the Preload Bridge Script via session.registerPreloadScript().
   */
  registerBridgePreload: function (ses) {
    const bridgePath = extensionManager.getBridgePreloadPath()
    if (_fs.existsSync(bridgePath) && typeof ses.registerPreloadScript === 'function') {
      try {
        ses.registerPreloadScript({
          id: 'amni-extension-bridge-frame',
          type: 'frame',
          filePath: bridgePath
        })
        console.log('[INFO] Extension bridge preload registered for frames.')
      } catch (err) {
        console.warn('[WARN] registerPreloadScript frame warning:', err)
      }

      try {
        ses.registerPreloadScript({
          id: 'amni-extension-bridge-sw',
          type: 'service-worker',
          filePath: bridgePath
        })
        console.log('[INFO] Extension bridge preload registered for service-workers.')
      } catch (err) {
        console.warn('[WARN] registerPreloadScript service-worker warning:', err)
      }
    }
  },

  /**
   * Parses extension manifest and extracts action metadata.
   */
  registerExtension: function (ext) {
    if (!ext || !ext.manifest) {
      return
    }

    const manifest = ext.manifest
    const actionDef = manifest.action || manifest.browser_action || manifest.page_action || {}

    const title = actionDef.default_title || manifest.name || ext.name || ext.id
    let popup = actionDef.default_popup || ''

    let iconPath = ''
    if (typeof actionDef.default_icon === 'string') {
      iconPath = actionDef.default_icon
    } else if (actionDef.default_icon && typeof actionDef.default_icon === 'object') {
      const icons = actionDef.default_icon
      iconPath = icons['32'] || icons['48'] || icons['16'] || Object.values(icons)[0] || ''
    } else if (manifest.icons && typeof manifest.icons === 'object') {
      const icons = manifest.icons
      iconPath = icons['32'] || icons['48'] || icons['16'] || Object.values(icons)[0] || ''
    }

    let iconUrl = ''
    if (iconPath) {
      iconPath = iconPath.replace(/^\//, '')
      iconUrl = `crx://${ext.id}/${iconPath}`
    }

    const isExplicitlyDisabled = extensionManager.disabledExtensions.has(ext.id)
    const extensionEntry = {
      id: ext.id,
      name: manifest.name || ext.name,
      version: manifest.version || ext.version,
      description: manifest.description || '',
      path: ext.path,
      manifest: manifest,
      manifestVersion: manifest.manifest_version || 2,
      enabled: !isExplicitlyDisabled,
      action: {
        id: ext.id,
        extensionId: ext.id,
        name: manifest.name || ext.name,
        title: title,
        popup: popup,
        icon: iconUrl,
        badgeText: '',
        badgeBackgroundColor: '#d9534f',
        badgeTextColor: '#ffffff',
        enabled: !isExplicitlyDisabled
      }
    }

    if (ext.path) {
      extensionManager.disabledExtensionPaths.set(ext.id, ext.path)
      if (typeof settings !== 'undefined' && settings.get) {
        const pathMap = settings.get('amniExtensionPaths') || {}
        pathMap[ext.id] = ext.path
        settings.set('amniExtensionPaths', pathMap)
      }
    }

    extensionManager.extensionRegistry.set(ext.id, extensionEntry)

    // Detect background page entrypoint (e.g. Amni build variant dist/background.html or background.page)
    const bgPageCand = (ext && ext.manifest && ext.manifest.__amni_background_page)
      || (ext && ext.manifest && ext.manifest.background && ext.manifest.background.page)
      || (ext && ext.path && _fs.existsSync(_path.join(ext.path, 'dist/background.html')) && 'dist/background.html')
      || (ext && ext.path && _fs.existsSync(_path.join(ext.path, 'background.html')) && 'background.html')

    if (bgPageCand) {
      extensionManager.openBackgroundPage(ext.id, bgPageCand)
    } else if (ext && ext.path) {
      // Auto-spawn offscreen document host if extension requires offscreen document (e.g. TFJS / ML)
      const candidates = ['dist/offscreen.html', 'offscreen.html']
      for (const cand of candidates) {
        if (_fs.existsSync(_path.join(ext.path, cand))) {
          extensionManager.openOffscreenDocument(ext.id, cand)
          break
        }
      }
    }
  },

  /**
   * Opens an offscreen document window for extensions requiring DOM/Canvas/WebGPU/WASM execution in background.
   */
  openOffscreenDocument: function (extId, offscreenPath) {
    if (extensionManager.offscreenDocuments.has(extId)) {
      const existing = extensionManager.offscreenDocuments.get(extId)
      if (existing && !existing.isDestroyed()) return existing
    }
    const cleanPath = (offscreenPath || 'dist/offscreen.html').replace(/^\//, '')
    const pageUrl = `chrome-extension://${extId}/${cleanPath}`
    const _electron = typeof electron !== 'undefined' ? electron : require('electron')
    const _BrowserWindow = (typeof BrowserWindow !== 'undefined') ? BrowserWindow : (_electron && _electron.BrowserWindow)
    if (!_BrowserWindow) return null

    try {
      console.log('[INFO] Spawning offscreen document host for extension:', extId, pageUrl)
      const offscreenWin = new _BrowserWindow({
        show: false,
        width: 800,
        height: 600,
        skipTaskbar: true,
        webPreferences: {
          sandbox: false,
          session: extensionManager.session,
          nodeIntegration: false,
          contextIsolation: false,
          backgroundThrottling: false
        }
      })

      offscreenWin.webContents.on('console-message', function (e, level, message) {
        console.log(`[EXTENSION-OFFSCREEN:${extId}] ${message}`)
      })

      extensionManager.offscreenDocuments.set(extId, offscreenWin)
      offscreenWin.on('closed', function () {
        extensionManager.offscreenDocuments.delete(extId)
      })

      offscreenWin.loadURL(pageUrl).catch(function (err) {
        console.warn('[WARN] Could not load offscreen document:', pageUrl, err)
      })

      return offscreenWin
    } catch (err) {
      console.warn('[WARN] Failed to instantiate offscreen document window:', err)
      return null
    }
  },

  /**
   * Opens a background page for extensions requiring full DOM background execution (e.g. Mozilla MV3 background.page or Amni build variant).
   */
  openBackgroundPage: function (extId, bgPagePath) {
    if (extensionManager.backgroundPages.has(extId)) {
      const existing = extensionManager.backgroundPages.get(extId)
      if (existing && !existing.isDestroyed()) return existing
    }
    const cleanPath = (bgPagePath || '').replace(/^\//, '')
    const pageUrl = `chrome-extension://${extId}/${cleanPath}`
    const _electron = typeof electron !== 'undefined' ? electron : require('electron')
    const _BrowserWindow = (typeof BrowserWindow !== 'undefined') ? BrowserWindow : (_electron && _electron.BrowserWindow)
    if (!_BrowserWindow) return null

    try {
      console.log('[INFO] Spawning background page host for extension:', extId, pageUrl)
      const bgWin = new _BrowserWindow({
        show: false,
        width: 800,
        height: 600,
        skipTaskbar: true,
        webPreferences: {
          sandbox: false,
          session: extensionManager.session,
          nodeIntegration: false,
          contextIsolation: false,
          backgroundThrottling: false
        }
      })
      bgWin.webContents.on('console-message', function (e, level, message) {
        console.log(`[EXTENSION-BG:${extId}] ${message}`)
      })
      extensionManager.backgroundPages.set(extId, bgWin)
      bgWin.on('closed', function () {
        extensionManager.backgroundPages.delete(extId)
      })
      bgWin.loadURL(pageUrl).catch(function (err) {
        console.warn('[WARN] Could not load background page:', pageUrl, err)
      })
      return bgWin
    } catch (err) {
      console.warn('[WARN] Failed to instantiate background page window:', err)
      return null
    }
  },

  /**
   * Removes extension from registry.
   */
  unregisterExtension: function (extId) {
    extensionManager.extensionRegistry.delete(extId)
    if (extensionManager.currentPopupExtensionId === extId && extensionManager.currentPopupWindow) {
      try {
        extensionManager.currentPopupWindow.close()
      } catch (e) {}
    }
    if (extensionManager.offscreenDocuments.has(extId)) {
      try {
        const offWin = extensionManager.offscreenDocuments.get(extId)
        if (offWin && !offWin.isDestroyed()) offWin.destroy()
      } catch (e) {}
      extensionManager.offscreenDocuments.delete(extId)
    }
    if (extensionManager.backgroundPages.has(extId)) {
      try {
        const bgWin = extensionManager.backgroundPages.get(extId)
        if (bgWin && !bgWin.isDestroyed()) bgWin.destroy()
      } catch (e) {}
      extensionManager.backgroundPages.delete(extId)
    }
  },

  /**
   * Returns list of all active extension action objects for UI rendering.
   */
  getAllActions: function () {
    const actions = []
    extensionManager.extensionRegistry.forEach(function (ext) {
      if (ext.action && ext.enabled !== false && ext.action.enabled !== false) {
        actions.push(ext.action)
      }
    })
    return actions
  },

  /**
   * Returns complete detailed extension information for settings and dashboards.
   */
  getAllExtensionsDetailed: function () {
    const list = []
    extensionManager.extensionRegistry.forEach(function (ext) {
      const manifest = ext.manifest || {}
      const hasOptions = !!((manifest.options_ui && manifest.options_ui.page) || manifest.options_page)
      const isEnabled = ext.enabled !== false && !extensionManager.disabledExtensions.has(ext.id)
      list.push({
        id: ext.id,
        name: ext.name || manifest.name,
        version: ext.version || manifest.version,
        description: ext.description || manifest.description || '',
        path: ext.path,
        manifestVersion: ext.manifestVersion || manifest.manifest_version || 2,
        hasOptions: hasOptions,
        enabled: isEnabled,
        icon: ext.action ? ext.action.icon : '',
        title: ext.action ? ext.action.title : (ext.name || manifest.name)
      })
    })
    return list
  },

  /**
   * Enables or disables an extension.
   * If disabled, extension is unloaded from the active session while retaining its unpacked path.
   */
  toggleExtension: async function (extId, enabled) {
    const ses = extensionManager.session
    if (!ses) return { success: false, error: 'Session not initialized' }

    if (enabled === false) {
      const ext = extensionManager.extensionRegistry.get(extId)
      let extPath = ext ? ext.path : null
      if (!extPath && typeof settings !== 'undefined' && settings.get) {
        const pathMap = settings.get('amniExtensionPaths') || {}
        extPath = pathMap[extId]
      }
      if (extPath) {
        extensionManager.disabledExtensionPaths.set(extId, extPath)
        if (typeof settings !== 'undefined' && settings.get) {
          const pathMap = settings.get('amniExtensionPaths') || {}
          pathMap[extId] = extPath
          settings.set('amniExtensionPaths', pathMap)
        }
      }

      try {
        const removeFn = (ses.extensions && typeof ses.extensions.removeExtension === 'function')
          ? ses.extensions.removeExtension.bind(ses.extensions)
          : (typeof ses.removeExtension === 'function' ? ses.removeExtension.bind(ses) : null)
        if (removeFn) {
          await removeFn(extId)
        }
      } catch (err) {
        console.warn('[WARN] Unload during extension disable:', err)
      }

      extensionManager.disabledExtensions.add(extId)
      if (typeof settings !== 'undefined' && settings.get) {
        const disabledList = Array.from(extensionManager.disabledExtensions)
        settings.set('amniDisabledExtensions', disabledList)
      }

      if (extensionManager.extensionRegistry.has(extId)) {
        const entry = extensionManager.extensionRegistry.get(extId)
        entry.enabled = false
        if (entry.action) entry.action.enabled = false
      }

      extensionManager.broadcastExtensionList()
      return { success: true, id: extId, enabled: false }
    } else {
      let extPath = extensionManager.disabledExtensionPaths.get(extId)
      if (!extPath && typeof settings !== 'undefined' && settings.get) {
        const pathMap = settings.get('amniExtensionPaths') || {}
        extPath = pathMap[extId]
      }
      if (!extPath && extensionManager.extensionRegistry.has(extId)) {
        extPath = extensionManager.extensionRegistry.get(extId).path
      }

      if (!extPath || !_fs.existsSync(extPath)) {
        return { success: false, error: 'Extension directory not found to re-enable' }
      }

      extensionManager.disabledExtensions.delete(extId)
      if (typeof settings !== 'undefined' && settings.get) {
        const disabledList = Array.from(extensionManager.disabledExtensions)
        settings.set('amniDisabledExtensions', disabledList)
      }

      const res = await extensionManager.loadUnpackedExtension(extPath)
      if (res && res.success) {
        if (extensionManager.extensionRegistry.has(extId)) {
          const entry = extensionManager.extensionRegistry.get(extId)
          entry.enabled = true
          if (entry.action) entry.action.enabled = true
        }
        extensionManager.broadcastExtensionList()
        return { success: true, id: extId, enabled: true }
      } else {
        extensionManager.disabledExtensions.add(extId)
        if (typeof settings !== 'undefined' && settings.get) {
          const disabledList = Array.from(extensionManager.disabledExtensions)
          settings.set('amniDisabledExtensions', disabledList)
        }
        return { success: false, error: (res && res.error) || 'Failed to re-enable extension' }
      }
    }
  },

  /**
   * Opens file dialog for user to select an extension package file (.xpi, .crx, .zip).
   */
  loadPackageDialog: async function () {
    try {
      const parentWin = typeof windows !== 'undefined' && windows.getCurrent ? windows.getCurrent() : null
      const _electron = typeof electron !== 'undefined' ? electron : require('electron')
      const _dialog = _electron.dialog || (typeof dialog !== 'undefined' ? dialog : null)
      if (!_dialog) {
        return { success: false, error: 'Dialog API not available' }
      }

      const win = (parentWin && typeof parentWin.isDestroyed === 'function' && !parentWin.isDestroyed()) ? parentWin : null
      const options = {
        title: 'Select Extension Package File (.xpi, .crx, .zip)',
        filters: [
          { name: 'Extension Packages (*.xpi, *.crx, *.zip)', extensions: ['xpi', 'crx', 'zip'] },
          { name: 'All Files (*.*)', extensions: ['*'] }
        ],
        properties: ['openFile', 'dontAddToRecent']
      }

      const res = win ? await _dialog.showOpenDialog(win, options) : await _dialog.showOpenDialog(options)
      if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
        return { success: false, canceled: true }
      }

      const selectedPath = res.filePaths[0]
      return await extensionManager.loadExtensionPackage(selectedPath)
    } catch (err) {
      console.error('[ERROR] loadPackageDialog failed:', err)
      return { success: false, error: err.message || String(err) }
    }
  },

  /**
   * Loads default unpacked extensions (e.g. AmniHaze/AmniBlur or configured paths).
   */
  loadDefaultUnpackedExtensions: async function () {
    const ses = extensionManager.session
    if (!ses) return

    const candidatePaths = []

    // 1. AmniHaze Extension in sibling directory
    const amniHazeSibling = _path.resolve('D:/PROJECTS/Amni/AmniBlur & AmniHaze/AmniHaze-Extention')
    if (_fs.existsSync(amniHazeSibling)) {
      candidatePaths.push(amniHazeSibling)
    }

    // 2. ext/amniHaze or ext/amniBlur inside app path
    const appDir = typeof app !== 'undefined' && app.getAppPath ? app.getAppPath() : _path.resolve(__dirname, '..')
    const appExtAmniHaze = _path.join(appDir, 'ext/amniHaze')
    if (_fs.existsSync(appExtAmniHaze) && !candidatePaths.includes(appExtAmniHaze)) {
      candidatePaths.push(appExtAmniHaze)
    }

    // 3. User configured unpacked extensions from settings
    if (typeof settings !== 'undefined' && settings.get) {
      const configured = settings.get('amniUnpackedExtensions') || []
      configured.forEach(p => {
        if (_fs.existsSync(p) && !candidatePaths.includes(p)) {
          candidatePaths.push(p)
        }
      })
    }

    // 4. Subdirectories in extensionsPath (including unpacked packages)
    if (_fs.existsSync(extensionManager.extensionsPath)) {
      try {
        const subdirs = _fs.readdirSync(extensionManager.extensionsPath)
        for (const sub of subdirs) {
          const subPath = _path.join(extensionManager.extensionsPath, sub)
          if (_fs.statSync(subPath).isDirectory()) {
            if (_fs.existsSync(_path.join(subPath, 'manifest.json'))) {
              if (!candidatePaths.includes(subPath)) {
                candidatePaths.push(subPath)
              }
            } else if (sub === 'unpacked') {
              try {
                const unpackedSubs = _fs.readdirSync(subPath)
                for (const uSub of unpackedSubs) {
                  const uPath = _path.join(subPath, uSub)
                  if (_fs.statSync(uPath).isDirectory()) {
                    if (_fs.existsSync(_path.join(uPath, 'manifest.json'))) {
                      if (!candidatePaths.includes(uPath)) candidatePaths.push(uPath)
                    } else {
                      const nestedEntries = _fs.readdirSync(uPath, { withFileTypes: true })
                      for (const n of nestedEntries) {
                        if (n.isDirectory() && _fs.existsSync(_path.join(uPath, n.name, 'manifest.json'))) {
                          const nPath = _path.join(uPath, n.name)
                          if (!candidatePaths.includes(nPath)) candidatePaths.push(nPath)
                        }
                      }
                    }
                  }
                }
              } catch (uErr) {}
            }
          }
        }
      } catch (e) {}
    }

    for (const p of candidatePaths) {
      try {
        await extensionManager.loadUnpackedExtension(p)
      } catch (err) {
        console.warn('[WARN] Could not load candidate unpacked extension:', p, err)
      }
    }
  },

  /**
   * Lazily resolves and returns adm-zip library instance.
   */
  getAdmZip: function () {
    if (_AdmZip) return _AdmZip
    try {
      _AdmZip = require('adm-zip')
      return _AdmZip
    } catch (err) {
      console.error('[ERROR] adm-zip is not available:', err)
      throw new Error('adm-zip library is required for archive unpacking')
    }
  },

  /**
   * Synchronously and recursively copies a directory.
   */
  copyDirSync: function (srcDir, destDir) {
    if (!_fs.existsSync(destDir)) {
      _fs.mkdirSync(destDir, { recursive: true })
    }
    const entries = _fs.readdirSync(srcDir, { withFileTypes: true })
    for (const entry of entries) {
      const srcPath = _path.join(srcDir, entry.name)
      const destPath = _path.join(destDir, entry.name)
      if (entry.isDirectory()) {
        extensionManager.copyDirSync(srcPath, destPath)
      } else {
        _fs.copyFileSync(srcPath, destPath)
      }
    }
  },

  /**
   * Pre-flight normalizer for modern Mozilla (Firefox) WebExtension manifests.
   * Synthesizes __amni_moz_sw_bridge.js for MV3 background.scripts, migrates host permissions,
   * converts string CSP to object, and maps page_action/browser_action.
   */
  normalizeMozillaManifest: function (extPath, options) {
    const manifestPath = _path.join(extPath, 'manifest.json')
    if (!_fs.existsSync(manifestPath)) {
      return extPath
    }

    let manifest = null
    try {
      manifest = JSON.parse(_fs.readFileSync(manifestPath, 'utf8'))
    } catch (err) {
      console.error('[ERROR] Failed to parse manifest.json at ' + extPath + ':', err)
      return extPath
    }

    let targetPath = extPath

    // Optional staging support: copy to isolated directory to preserve read-only source
    if (options && options.stage) {
      const userPath = (typeof app !== 'undefined' && app.getPath) ? app.getPath('userData') : _path.resolve('userData')
      const stagedRoot = _path.join(userPath, 'extensions-staged')
      if (!_fs.existsSync(stagedRoot)) {
        _fs.mkdirSync(stagedRoot, { recursive: true })
      }
      const folderName = _path.basename(extPath) + '-' + Date.now().toString(36)
      targetPath = _path.join(stagedRoot, folderName)
      extensionManager.copyDirSync(extPath, targetPath)
      return extensionManager.normalizeMozillaManifest(targetPath)
    }

    let modified = false

    // 1. Convert Firefox MV3 background.scripts / background.page -> Chromium background.service_worker
    if (
      manifest.manifest_version === 3 &&
      manifest.background &&
      (Array.isArray(manifest.background.scripts) || manifest.background.page)
    ) {
      const scripts = Array.isArray(manifest.background.scripts) ? manifest.background.scripts.slice() : []

      // If background.page is used in MV3, extract script src files from background HTML
      if (scripts.length === 0 && manifest.background.page) {
        manifest.__amni_background_page = manifest.background.page
        const bgHtmlRel = manifest.background.page.replace(/^\//, '')
        const bgHtmlPath = _path.join(targetPath, bgHtmlRel)
        const htmlDir = _path.dirname(bgHtmlRel)
        if (_fs.existsSync(bgHtmlPath)) {
          try {
            const html = _fs.readFileSync(bgHtmlPath, 'utf8')
            const scriptMatches = html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)
            for (const match of scriptMatches) {
              if (match[1]) {
                const rawSrc = match[1].trim()
                if (rawSrc.startsWith('/') || rawSrc.startsWith('\\')) {
                  scripts.push(rawSrc.replace(/^[/\\]+/, '').replace(/\\/g, '/'))
                } else if (htmlDir && htmlDir !== '.') {
                  const candidateRel = _path.join(htmlDir, rawSrc).replace(/\\/g, '/')
                  if (_fs.existsSync(_path.join(targetPath, candidateRel))) {
                    scripts.push(candidateRel)
                  } else {
                    scripts.push(rawSrc.replace(/\\/g, '/'))
                  }
                } else {
                  scripts.push(rawSrc.replace(/\\/g, '/'))
                }
              }
            }
          } catch (e) {}
        }
        delete manifest.background.page
        modified = true
      }

      if (scripts.length > 0 && !manifest.background.service_worker) {
        const swFilename = 'amni-moz-sw-bridge.js'
        const swPath = _path.join(targetPath, swFilename)
        const isModule = manifest.background.type === 'module'

        // Ensure bridge preload is present locally for guaranteed Service Worker bootstrap
        const bridgePreloadSrc = extensionManager.getBridgePreloadPath()
        const bridgePreloadLocal = 'amni-moz-bridge-preload.js'
        if (_fs.existsSync(bridgePreloadSrc)) {
          try {
            _fs.copyFileSync(bridgePreloadSrc, _path.join(targetPath, bridgePreloadLocal))
          } catch (e) {}
        }

        const lines = []
        if (_fs.existsSync(_path.join(targetPath, bridgePreloadLocal))) {
          if (isModule) {
            lines.push('import "./' + bridgePreloadLocal + '";')
          } else {
            lines.push('importScripts("./' + bridgePreloadLocal + '");')
          }
        }

        if (!manifest.__amni_background_page) {
          scripts.forEach(function (s) {
            const cleanScript = s.replace(/^\//, '').replace(/\\/g, '/')
            if (isModule) {
              const rel = cleanScript.startsWith('.') ? cleanScript : './' + cleanScript
              lines.push('try {')
              lines.push('  await import(' + JSON.stringify(rel) + ');')
              lines.push('} catch (e) {')
              lines.push('  console.warn("[WARN] Service worker script import non-critical warning:", e);')
              lines.push('}')
            } else {
              lines.push('try {')
              lines.push('  importScripts(' + JSON.stringify(cleanScript) + ');')
              lines.push('} catch (e) {')
              lines.push('  console.warn("[WARN] Service worker script import non-critical warning:", e);')
              lines.push('}')
            }
          })
        }
        lines.push('self.addEventListener("install", function (e) { self.skipWaiting(); });')
        lines.push('self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });')

        _fs.writeFileSync(swPath, lines.join('\n'), 'utf8')
        manifest.background.service_worker = swFilename
        delete manifest.background.scripts
        modified = true
      } else if (manifest.background.service_worker && manifest.background.scripts) {
        delete manifest.background.scripts
        modified = true
      }
    }

    // 2. Convert Firefox MV3 permissions: Move host permission match patterns into host_permissions
    // Chromium MV3 rejects URL match patterns and <all_urls> inside permissions
    if (manifest.manifest_version === 3 && Array.isArray(manifest.permissions)) {
      manifest.host_permissions = manifest.host_permissions || []
      const remainingPermissions = []
      for (const perm of manifest.permissions) {
        if (typeof perm === 'string' && (perm === '<all_urls>' || perm.includes('://'))) {
          if (!manifest.host_permissions.includes(perm)) {
            manifest.host_permissions.push(perm)
          }
          modified = true
        } else {
          remainingPermissions.push(perm)
        }
      }
      manifest.permissions = remainingPermissions
    }

    // 3. Convert Firefox MV3 string content_security_policy to object
    if (manifest.manifest_version === 3 && typeof manifest.content_security_policy === 'string') {
      manifest.content_security_policy = {
        extension_pages: manifest.content_security_policy
      }
      modified = true
    }

    // 4. Convert Firefox page_action and browser_action
    if (manifest.manifest_version === 3) {
      if (manifest.page_action) {
        manifest.action = Object.assign({}, manifest.page_action, manifest.action || {})
        delete manifest.page_action
        modified = true
      }
      if (manifest.browser_action) {
        manifest.action = Object.assign({}, manifest.browser_action, manifest.action || {})
        delete manifest.browser_action
        modified = true
      }
    } else {
      if (manifest.page_action && !manifest.browser_action) {
        manifest.browser_action = manifest.page_action
        delete manifest.page_action
        modified = true
      }
    }

    // 5. Clean up any obsolete content script bridges to ensure native WebExtension port messaging operates cleanly
    if (Array.isArray(manifest.content_scripts) && manifest.content_scripts.length > 0) {
      const csBridgePath = _path.join(targetPath, 'amni-content-bridge.js')
      if (_fs.existsSync(csBridgePath)) {
        try { _fs.unlinkSync(csBridgePath) } catch (e) {}
      }
      manifest.content_scripts.forEach(function (cs) {
        if (Array.isArray(cs.js)) {
          const beforeLen = cs.js.length
          cs.js = cs.js.filter(function (f) {
            return typeof f === 'string' && !f.startsWith('__amni_') && f !== 'amni-content-bridge.js'
          })
          if (cs.js.length !== beforeLen) modified = true
        }
      })
    }

    if (modified) {
      const targetManifestPath = _path.join(targetPath, 'manifest.json')
      try {
        _fs.writeFileSync(targetManifestPath, JSON.stringify(manifest, null, 2), 'utf8')
      } catch (writeErr) {
        if (!options || !options.stage) {
          return extensionManager.normalizeMozillaManifest(extPath, { stage: true })
        }
      }
    }

    return targetPath
  },

  /**
   * Extracts extension package archive (.xpi or .crx) into a destination directory.
   * Automatically strips CRX headers when present, handles nested root folders, and prevents Zip Slip.
   */
  extractExtensionPackage: function (packageFilePath, destDir) {
    const AdmZip = extensionManager.getAdmZip()
    if (!_fs.existsSync(packageFilePath)) {
      throw new Error('Package file does not exist: ' + packageFilePath)
    }

    if (!destDir) {
      const baseName = _path.basename(packageFilePath, _path.extname(packageFilePath))
      const userPath = (typeof app !== 'undefined' && app.getPath) ? app.getPath('userData') : _path.resolve('userData')
      const targetRoot = extensionManager.extensionsPath || _path.join(userPath, 'Extensions')
      destDir = _path.join(targetRoot, 'unpacked', baseName + '-' + Date.now().toString(36))
    }

    if (!_fs.existsSync(destDir)) {
      _fs.mkdirSync(destDir, { recursive: true })
    }

    const buffer = _fs.readFileSync(packageFilePath)
    // Find ZIP magic signature PK\x03\x04 (0x50, 0x4B, 0x03, 0x04)
    // Handles pure ZIP (.xpi) and header-prepended (.crx / CRX2 / CRX3)
    let zipOffset = -1
    for (let i = 0; i <= buffer.length - 4; i++) {
      if (buffer[i] === 0x50 && buffer[i + 1] === 0x4b && buffer[i + 2] === 0x03 && buffer[i + 3] === 0x04) {
        zipOffset = i
        break
      }
    }

    if (zipOffset === -1) {
      throw new Error('Invalid archive: ZIP payload signature (PK\\x03\\x04) not found')
    }

    const zipPayload = (zipOffset === 0) ? buffer : buffer.slice(zipOffset)
    const zip = new AdmZip(zipPayload)

    // Security check: Guard against Zip Slip path traversal vulnerabilities
    const zipEntries = zip.getEntries()
    for (const entry of zipEntries) {
      const resolvedEntry = _path.resolve(destDir, entry.entryName)
      const relative = _path.relative(destDir, resolvedEntry)
      if (relative.startsWith('..') || _path.isAbsolute(relative)) {
        throw new Error('Security violation: Zip Slip detected in archive entry ' + entry.entryName)
      }
    }

    zip.extractAllTo(destDir, true)

    // Handle nested root directory: if manifest.json is inside a subfolder, locate and return it
    let effectiveDir = destDir
    if (!_fs.existsSync(_path.join(destDir, 'manifest.json'))) {
      const dirEntries = _fs.readdirSync(destDir, { withFileTypes: true })
      for (const entry of dirEntries) {
        if (entry.isDirectory()) {
          const candidateSub = _path.join(destDir, entry.name)
          if (_fs.existsSync(_path.join(candidateSub, 'manifest.json'))) {
            effectiveDir = candidateSub
            break
          }
        }
      }
    }

    return effectiveDir
  },

  /**
   * Convenience alias for extracting .xpi archives.
   */
  unpackXpi: function (packageFilePath, destDir) {
    return extensionManager.extractExtensionPackage(packageFilePath, destDir)
  },

  /**
   * Convenience alias for extracting .crx archives.
   */
  unpackCrx: function (packageFilePath, destDir) {
    return extensionManager.extractExtensionPackage(packageFilePath, destDir)
  },

  /**
   * Returns list of supported extension marketplaces.
   */
  getMarketplaces: function () {
    return [
      {
        id: 'cws',
        name: 'Chrome Web Store',
        description: 'Explore millions of extensions from Google Chrome Web Store.',
        url: 'https://chromewebstore.google.com/'
      },
      {
        id: 'amo',
        name: 'Mozilla Add-ons (Firefox)',
        description: 'Browse privacy-first and open-source add-ons from Mozilla.',
        url: 'https://addons.mozilla.org/'
      }
    ]
  },

  /**
   * Extracts and loads an extension package archive (.xpi or .crx).
   */
  loadExtensionPackage: async function (packageFilePath, destDir) {
    try {
      if (typeof packageFilePath === 'object' && packageFilePath !== null && packageFilePath.path) {
        packageFilePath = packageFilePath.path
      }
      if (!packageFilePath || typeof packageFilePath !== 'string') {
        return { success: false, error: 'Package file path must be a valid string' }
      }
      packageFilePath = _path.resolve(packageFilePath.trim().replace(/^["']|["']$/g, ''))
      if (!_fs.existsSync(packageFilePath)) {
        return { success: false, error: 'Package file does not exist: ' + packageFilePath }
      }

      if (_fs.statSync(packageFilePath).isDirectory()) {
        return await extensionManager.loadUnpackedExtension(packageFilePath)
      }

      const extractedDir = extensionManager.extractExtensionPackage(packageFilePath, destDir)
      return await extensionManager.loadUnpackedExtension(extractedDir)
    } catch (err) {
      console.error('[ERROR] Failed to load extension package:', packageFilePath, err)
      return { success: false, error: err.message || String(err) }
    }
  },

  /**
   * Checks if a URL represents an installable extension package archive (.xpi or .crx).
   */
  isPackageUrl: function (url) {
    if (!url || typeof url !== 'string') return false
    const lower = url.toLowerCase()
    if (lower.includes('/firefox/downloads/file/') || lower.endsWith('.xpi') || lower.includes('.xpi?')) {
      return true
    }
    if (lower.includes('clients2.google.com/service/update2/crx') || (lower.endsWith('.crx') && !lower.includes('chromewebstore.google.com'))) {
      return true
    }
    return false
  },

  /**
   * Downloads and installs an extension package (.xpi or .crx) directly from a URL.
   */
  installExtensionFromUrl: async function (url) {
    try {
      console.log('[INFO] Installing extension package from URL:', url)
      const parsed = new URL(url)
      const isAmo = parsed.hostname.includes('mozilla.org')
      const isXpi = url.toLowerCase().includes('.xpi') || isAmo
      const headers = {}
      if (isAmo) {
        headers['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0'
      } else {
        const fullChrome = (typeof process !== 'undefined' && process.versions && process.versions.chrome) || '133.0.6920.0'
        headers['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + fullChrome + ' Safari/537.36'
      }

      const fetchFn = (typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function')
        ? globalThis.fetch
        : (typeof fetch === 'function' ? fetch : null)
      if (!fetchFn) {
        throw new Error('Global fetch is not available')
      }

      const res = await fetchFn(url, { headers: headers, redirect: 'follow' })
      if (!res.ok) {
        throw new Error('Failed to download extension package: HTTP ' + res.status + ' ' + res.statusText)
      }
      const arrayBuf = await res.arrayBuffer()
      const buffer = Buffer.from(arrayBuf)
      if (buffer.length < 32) {
        throw new Error('Downloaded package file is too small or invalid')
      }

      const extSuffix = isXpi ? '.xpi' : '.crx'
      const osModule = (typeof os !== 'undefined') ? os : require('os')
      const tmpDir = (osModule && typeof osModule.tmpdir === 'function') ? osModule.tmpdir() : _path.resolve('userData')
      const tempPath = _path.join(tmpDir, 'amni_ext_dl_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2) + extSuffix)
      _fs.writeFileSync(tempPath, buffer)

      const result = await extensionManager.loadExtensionPackage(tempPath)
      try {
        if (_fs.existsSync(tempPath)) {
          _fs.unlinkSync(tempPath)
        }
      } catch (cleanupErr) {}

      if (result && result.success) {
        console.log('[SUCCESS] Successfully installed extension from URL:', result.name || result.id)
      } else {
        console.error('[ERROR] Failed to install extension from package:', result ? result.error : 'Unknown error')
      }
      return result
    } catch (err) {
      console.error('[ERROR] installExtensionFromUrl error:', err)
      return { success: false, error: err.message || String(err) }
    }
  },

  /**
   * Loads a specific extension by folder path or package archive (.xpi / .crx / .zip).
   * Automatically normalizes Mozilla WebExtension manifests prior to loading.
   */
  loadUnpackedExtension: async function (dirPath) {
    if (typeof dirPath === 'object' && dirPath !== null && dirPath.path) {
      dirPath = dirPath.path
    }
    if (!dirPath || typeof dirPath !== 'string') {
      return { success: false, error: 'Directory path must be a valid string' }
    }
    dirPath = _path.resolve(dirPath.trim().replace(/^["']|["']$/g, ''))
    if (!_fs.existsSync(dirPath)) {
      return { success: false, error: 'Directory does not exist: ' + dirPath }
    }

    const stat = _fs.statSync(dirPath)
    if (stat.isFile()) {
      const ext = _path.extname(dirPath).toLowerCase()
      if (ext === '.xpi' || ext === '.crx' || ext === '.zip') {
        return await extensionManager.loadExtensionPackage(dirPath)
      }
      return { success: false, error: 'Unsupported extension package file: ' + dirPath }
    }

    // Pre-flight check: normalize Mozilla-style manifests (background.scripts -> service_worker, etc.)
    const normalizedDirPath = extensionManager.normalizeMozillaManifest(dirPath)

    const manifestPath = _path.join(normalizedDirPath, 'manifest.json')
    if (!_fs.existsSync(manifestPath)) {
      return { success: false, error: 'manifest.json not found in ' + normalizedDirPath }
    }

    const ses = extensionManager.session
    if (!ses) {
      return { success: false, error: 'Session not initialized' }
    }

    const loadFn = (ses.extensions && typeof ses.extensions.loadExtension === 'function')
      ? ses.extensions.loadExtension.bind(ses.extensions)
      : (typeof ses.loadExtension === 'function' ? ses.loadExtension.bind(ses) : null)

    if (!loadFn) {
      return { success: false, error: 'loadExtension API not available on session' }
    }

    try {
      const ext = await loadFn(normalizedDirPath, { allowFileAccess: true })
      extensionManager.registerExtension(ext)

      // Save to settings
      if (typeof settings !== 'undefined' && settings.get) {
        const list = settings.get('amniUnpackedExtensions') || []
        if (!list.includes(normalizedDirPath)) {
          list.push(normalizedDirPath)
          settings.set('amniUnpackedExtensions', list)
        }
      }

      extensionManager.broadcastExtensionList()
      return {
        success: true,
        id: ext.id,
        name: ext.name || (ext.manifest && ext.manifest.name),
        path: ext.path || normalizedDirPath
      }
    } catch (err) {
      console.error('[ERROR] Failed to load unpacked extension:', normalizedDirPath, err)
      return { success: false, error: err.message }
    }
  },

  /**
   * Unloads an extension by ID.
   */
  unloadExtension: async function (extensionId) {
    const ses = extensionManager.session
    const ext = extensionManager.extensionRegistry.get(extensionId)
    const extPath = ext ? ext.path : null

    try {
      if (ses) {
        const removeFn = (ses.extensions && typeof ses.extensions.removeExtension === 'function')
          ? ses.extensions.removeExtension.bind(ses.extensions)
          : (typeof ses.removeExtension === 'function' ? ses.removeExtension.bind(ses) : null)

        if (removeFn) {
          await removeFn(extensionId)
        }
      }

      extensionManager.unregisterExtension(extensionId)

      if (extPath && typeof settings !== 'undefined' && settings.get) {
        const list = settings.get('amniUnpackedExtensions') || []
        const updated = list.filter(p => p !== extPath)
        settings.set('amniUnpackedExtensions', updated)
      }

      extensionManager.broadcastExtensionList()
      return { success: true }
    } catch (err) {
      console.error('[ERROR] Failed to unload extension:', extensionId, err)
      return { success: false, error: err.message }
    }
  },

  /**
   * Opens the extension options page in a new browser tab.
   */
  openOptionsPage: function (extensionId) {
    const ext = extensionManager.extensionRegistry.get(extensionId)
    if (!ext || !ext.manifest) return false
    const optionsPage = (ext.manifest.options_ui && ext.manifest.options_ui.page) || ext.manifest.options_page
    if (!optionsPage) return false

    const optionsUrl = `chrome-extension://${extensionId}/${optionsPage.replace(/^\//, '')}`
    const win = typeof windows !== 'undefined' && windows.getCurrent ? windows.getCurrent() : null
    if (win && typeof sendIPCToWindow === 'function') {
      sendIPCToWindow(win, 'addTab', { url: optionsUrl })
      return true
    }
    return false
  },

  /**
   * Broadcasts updated extension actions list to all main browser windows.
   */
  broadcastExtensionList: function () {
    const actions = extensionManager.getAllActions()
    if (typeof windows !== 'undefined' && windows.getAll) {
      windows.getAll().forEach(function (win) {
        if (typeof sendIPCToWindow === 'function') {
          sendIPCToWindow(win, 'extension-list-updated', actions)
        }
      })
    }
  },

  /**
   * Broadcasts single action update (badge text/color/title/icon) to UI windows.
   */
  broadcastActionUpdated: function (actionData) {
    if (typeof windows !== 'undefined' && windows.getAll) {
      windows.getAll().forEach(function (win) {
        if (typeof sendIPCToWindow === 'function') {
          sendIPCToWindow(win, 'extension-action-updated', actionData)
        }
      })
    }
  },

  /**
   * Dispatches an event to all extension frame contexts in persist:webcontent.
   */
  sendToAllFrames: function (channel, ...args) {
    try {
      const _wc = (_electron && _electron.webContents)
        ? _electron.webContents
        : (typeof webContents !== 'undefined' ? webContents : (typeof electron !== 'undefined' && electron ? electron.webContents : null))
      if (!_wc || typeof _wc.getAllWebContents !== 'function') return
      const allWebContents = _wc.getAllWebContents()
      allWebContents.forEach(function (wc) {
        if (!wc.isDestroyed() && (!extensionManager.session || wc.session === extensionManager.session)) {
          try {
            wc.send(channel, ...args)
          } catch (e) {}
        }
      })
    } catch (err) {
      console.warn('[WARN] sendToAllFrames error:', err)
    }
  },

  /**
   * Tab Lifecycle: Called when a view is created.
   */
  addTab: function (id, webContents) {
    const idStr = String(id)
    extensionManager.tabsMap.set(idStr, {
      id: idStr,
      webContents: webContents,
      url: (webContents && !webContents.isDestroyed() && webContents.getURL) ? (webContents.getURL() || '') : '',
      title: (webContents && !webContents.isDestroyed() && webContents.getTitle) ? (webContents.getTitle() || '') : '',
      status: 'loading'
    })
    const tabObject = extensionManager.getTabObject(idStr)
    extensionManager.sendToAllFrames('extension-tabs-on-created', tabObject)
  },

  /**
   * Tab Lifecycle: Called when a view is destroyed.
   */
  removeTab: function (id) {
    const idStr = String(id)
    extensionManager.tabsMap.delete(idStr)
    if (String(extensionManager.activeTabId) === idStr) {
      extensionManager.activeTabId = null
    }
    extensionManager.sendToAllFrames('extension-tabs-on-removed', Number(id) || id, {
      windowId: 1,
      isWindowClosing: false
    })
  },

  /**
   * Tab Lifecycle: Called when a view is focused/selected.
   */
  selectTab: function (id) {
    extensionManager.activeTabId = String(id)
    extensionManager.sendToAllFrames('extension-tabs-on-activated', {
      tabId: Number(id) || id,
      windowId: 1
    })
  },

  /**
   * Tab Lifecycle: Updates title/url/status for tab.
   */
  updateTabInfo: function (id, info) {
    const idStr = String(id)
    const tab = extensionManager.tabsMap.get(idStr)
    if (!tab) {
      return
    }
    if (info.url !== undefined) tab.url = info.url
    if (info.title !== undefined) tab.title = info.title
    if (info.status !== undefined) tab.status = info.status

    const tabObject = extensionManager.getTabObject(idStr)
    extensionManager.sendToAllFrames('extension-tabs-on-updated', Number(id) || id, info, tabObject)
  },

  /**
   * Converts internal tab data to standard Chrome Extension Tab object.
   */
  getTabObject: function (id) {
    const idStr = String(id)
    const tab = extensionManager.tabsMap.get(idStr)
    const currentWin = typeof windows !== 'undefined' && windows.getCurrent ? windows.getCurrent() : null
    const curSelected = extensionManager.activeTabId
      ? String(extensionManager.activeTabId)
      : (currentWin && windows.getState && windows.getState(currentWin) && windows.getState(currentWin).selectedView
        ? String(windows.getState(currentWin).selectedView)
        : null)
    const isSelected = curSelected === idStr
    const wc = tab ? tab.webContents : null

    return {
      id: Number(id) || id,
      index: Array.from(extensionManager.tabsMap.keys()).indexOf(idStr),
      windowId: 1,
      selected: isSelected,
      highlighted: isSelected,
      active: isSelected,
      pinned: false,
      audible: wc && !wc.isDestroyed() && wc.isCurrentlyAudible ? wc.isCurrentlyAudible() : false,
      mutedInfo: {
        muted: wc && !wc.isDestroyed() && wc.isAudioMuted ? wc.isAudioMuted() : false
      },
      url: (wc && !wc.isDestroyed() && wc.getURL ? wc.getURL() : '') || (tab ? tab.url : '') || '',
      title: (wc && !wc.isDestroyed() && wc.getTitle ? wc.getTitle() : '') || (tab ? tab.title : '') || '',
      favIconUrl: '',
      status: tab ? tab.status : 'complete',
      incognito: false,
      width: 1280,
      height: 800
    }
  },

  /**
   * Returns current active tab object.
   */
  getActiveTabObject: function () {
    const currentWin = typeof windows !== 'undefined' && windows.getCurrent ? windows.getCurrent() : null
    const selectedViewId = extensionManager.activeTabId || (currentWin && windows.getState && windows.getState(currentWin) ? windows.getState(currentWin).selectedView : null)
    if (selectedViewId && extensionManager.tabsMap.has(String(selectedViewId))) {
      return extensionManager.getTabObject(String(selectedViewId))
    }
    const firstKey = extensionManager.tabsMap.keys().next().value
    return firstKey ? extensionManager.getTabObject(firstKey) : null
  },

  /**
   * Handles user click on extension toolbar action button.
   */
  handleActionClick: function (extensionId, bounds) {
    const ext = extensionManager.extensionRegistry.get(extensionId)
    if (!ext) {
      return
    }

    if (ext.action && ext.action.popup) {
      extensionManager.openActionPopup(extensionId, bounds)
    } else {
      const activeTab = extensionManager.getActiveTabObject()
      extensionManager.sendToAllFrames(`extension-action-on-clicked-${extensionId}`, activeTab)
      extensionManager.sendToAllFrames('extension-action-on-clicked', {
        extensionId: extensionId,
        tab: activeTab
      })
    }
  },

  /**
   * Opens action popup window anchored beneath the toolbar button.
   */
  openActionPopup: function (extensionId, bounds) {
    const now = Date.now()
    if (now - extensionManager.lastPopupCloseTime < 250 && extensionManager.currentPopupExtensionId === extensionId) {
      return
    }

    if (extensionManager.currentPopupWindow && !extensionManager.currentPopupWindow.isDestroyed()) {
      const wasSame = extensionManager.currentPopupExtensionId === extensionId
      extensionManager.currentPopupWindow.close()
      extensionManager.currentPopupWindow = null
      extensionManager.currentPopupExtensionId = null
      if (wasSame) {
        return
      }
    }

    const ext = extensionManager.extensionRegistry.get(extensionId)
    if (!ext || !ext.action || !ext.action.popup) {
      return
    }

    const parentWin = typeof windows !== 'undefined' && windows.getCurrent ? windows.getCurrent() : null
    if (!parentWin) {
      return
    }

    const winBounds = parentWin.getContentBounds ? parentWin.getContentBounds() : parentWin.getBounds()
    const popupWidth = 360
    let popupHeight = 520

    let popupX = Math.round(winBounds.x + (bounds ? (bounds.x + bounds.width - popupWidth) : 100))
    let popupY = Math.round(winBounds.y + (bounds ? (bounds.y + bounds.height + 4) : 80))

    if (popupX < winBounds.x + 10) {
      popupX = winBounds.x + 10
    }
    if (popupX + popupWidth > winBounds.x + winBounds.width - 10) {
      popupX = winBounds.x + winBounds.width - popupWidth - 10
    }
    if (popupY + popupHeight > winBounds.y + winBounds.height - 10) {
      popupHeight = Math.max(300, winBounds.y + winBounds.height - 10 - popupY)
    }

    const popupUrl = `chrome-extension://${extensionId}/${ext.action.popup.replace(/^\//, '')}`
    const BW = getBrowserWindow()
    if (!BW) return

    const bridgePath = extensionManager.getBridgePreloadPath()
    const popup = new BW({
      width: popupWidth,
      height: popupHeight,
      x: popupX,
      y: popupY,
      frame: false,
      show: false,
      skipTaskbar: true,
      resizable: false,
      alwaysOnTop: true,
      focusable: true,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: false,
        sandbox: false,
        session: extensionManager.session,
        preload: bridgePath
      }
    })

    extensionManager.currentPopupWindow = popup
    extensionManager.currentPopupExtensionId = extensionId

    popup.loadURL(popupUrl).catch(function (err) {
      console.error('[ERROR] Failed to load popup URL:', popupUrl, err)
    })

    popup.webContents.on('console-message', function (e, level, message) {
      console.log(`[EXTENSION-POPUP:${extensionId}] ${message}`)
    })

    popup.webContents.on('before-input-event', function (event, input) {
      if (input.key === 'Escape' && !popup.isDestroyed()) {
        popup.close()
      }
    })

    popup.once('ready-to-show', function () {
      if (!popup.isDestroyed()) {
        popup.show()
        popup.focus()
      }
    })

    let canCloseOnBlur = false
    setTimeout(function () {
      canCloseOnBlur = true
    }, 400)

    popup.on('blur', function () {
      if (!canCloseOnBlur) return
      extensionManager.lastPopupCloseTime = Date.now()
      if (!popup.isDestroyed()) {
        popup.close()
      }
    })

    const closePopup = function () {
      if (!popup.isDestroyed()) {
        popup.close()
      }
    }
    if (parentWin && typeof parentWin.once === 'function') {
      parentWin.once('closed', closePopup)
    }

    popup.on('closed', function () {
      if (parentWin && typeof parentWin.removeListener === 'function') {
        parentWin.removeListener('closed', closePopup)
      }
      if (extensionManager.currentPopupWindow === popup) {
        extensionManager.currentPopupWindow = null
        extensionManager.currentPopupExtensionId = null
      }
    })

    popup.webContents.setWindowOpenHandler(function (details) {
      if (details.url && details.url !== 'about:blank') {
        if (typeof sendIPCToWindow === 'function') {
          sendIPCToWindow(parentWin, 'addTab', { url: details.url })
        }
      }
      return { action: 'deny' }
    })
  },

  /**
   * Registers all IPC handlers for tabs and actions.
   */
  registerIPCHandlers: function () {
    var ipc = getIpc()
    if (!ipc || typeof ipc.handle !== 'function') return

    // Action query and clicks
    ipc.handle('extension-get-actions', function () {
      return extensionManager.getAllActions()
    })

    ipc.on('extension-action-clicked', function (e, data) {
      if (data && data.extensionId) {
        extensionManager.handleActionClick(data.extensionId, data.bounds)
      }
    })

    // Action setters
    ipc.handle('extension-action-set-icon', function (e, { extensionId, details }) {
      const ext = extensionManager.extensionRegistry.get(extensionId)
      if (!ext) return false
      if (details && details.path) {
        let iconPath = typeof details.path === 'string'
          ? details.path
          : (details.path['32'] || details.path['48'] || details.path['16'] || Object.values(details.path)[0])
        if (iconPath) {
          ext.action.icon = `crx://${extensionId}/${iconPath.replace(/^\//, '')}`
          extensionManager.broadcastActionUpdated(ext.action)
        }
      }
      return true
    })

    ipc.handle('extension-action-set-badge-text', function (e, { extensionId, details }) {
      const ext = extensionManager.extensionRegistry.get(extensionId)
      if (!ext) return false
      ext.action.badgeText = (details && details.text != null) ? String(details.text) : ''
      extensionManager.broadcastActionUpdated(ext.action)
      return true
    })

    ipc.handle('extension-action-get-badge-text', function (e, { extensionId }) {
      const ext = extensionManager.extensionRegistry.get(extensionId)
      return ext ? ext.action.badgeText : ''
    })

    ipc.handle('extension-action-set-badge-background-color', function (e, { extensionId, details }) {
      const ext = extensionManager.extensionRegistry.get(extensionId)
      if (!ext) return false
      if (details && details.color) {
        if (Array.isArray(details.color)) {
          ext.action.badgeBackgroundColor = `rgba(${details.color.join(',')})`
        } else {
          ext.action.badgeBackgroundColor = String(details.color)
        }
        extensionManager.broadcastActionUpdated(ext.action)
      }
      return true
    })

    ipc.handle('extension-action-set-title', function (e, { extensionId, details }) {
      const ext = extensionManager.extensionRegistry.get(extensionId)
      if (!ext) return false
      if (details && details.title != null) {
        ext.action.title = String(details.title)
        extensionManager.broadcastActionUpdated(ext.action)
      }
      return true
    })

    ipc.handle('extension-action-get-title', function (e, { extensionId }) {
      const ext = extensionManager.extensionRegistry.get(extensionId)
      return ext ? ext.action.title : ''
    })

    ipc.handle('extension-action-set-popup', function (e, { extensionId, details }) {
      const ext = extensionManager.extensionRegistry.get(extensionId)
      if (!ext) return false
      if (details && details.popup != null) {
        ext.action.popup = String(details.popup)
        extensionManager.broadcastActionUpdated(ext.action)
      }
      return true
    })

    ipc.handle('extension-action-get-popup', function (e, { extensionId }) {
      const ext = extensionManager.extensionRegistry.get(extensionId)
      return ext ? ext.action.popup : ''
    })

    // Tabs API
    ipc.handle('extension-tabs-query', function (e, queryInfo) {
      queryInfo = queryInfo || {}
      const results = []
      const currentWin = typeof windows !== 'undefined' && windows.getCurrent ? windows.getCurrent() : null

      extensionManager.tabsMap.forEach(function (tab, tabId) {
        const tabObj = extensionManager.getTabObject(tabId)

        if (queryInfo.active !== undefined && tabObj.active !== queryInfo.active) {
          return
        }
        if (queryInfo.currentWindow && currentWin) {
          // Tabs in Amni-Browser belong to the current window
        }
        if (queryInfo.windowId !== undefined && queryInfo.windowId !== 1 && queryInfo.windowId !== -2) {
          return
        }
        if (queryInfo.highlighted !== undefined && tabObj.highlighted !== queryInfo.highlighted) {
          return
        }
        if (queryInfo.pinned !== undefined && tabObj.pinned !== queryInfo.pinned) {
          return
        }
        if (queryInfo.url && !tabObj.url.includes(queryInfo.url)) {
          return
        }
        if (queryInfo.title && !tabObj.title.includes(queryInfo.title)) {
          return
        }
        if (queryInfo.status && tabObj.status !== queryInfo.status) {
          return
        }

        results.push(tabObj)
      })

      return results
    })

    ipc.handle('extension-tabs-get', function (e, tabId) {
      const idStr = String(tabId)
      if (extensionManager.tabsMap.has(idStr)) {
        return extensionManager.getTabObject(idStr)
      }
      for (const [key] of extensionManager.tabsMap.entries()) {
        if (String(key) === idStr) {
          return extensionManager.getTabObject(key)
        }
      }
      throw new Error('No tab with id: ' + tabId)
    })

    ipc.handle('extension-tabs-create', async function (e, createProperties) {
      createProperties = createProperties || {}
      const targetWin = typeof windows !== 'undefined' && windows.getCurrent ? windows.getCurrent() : null
      if (!targetWin) {
        throw new Error('No window available')
      }

      const url = createProperties.url || ''
      const openInBackground = createProperties.active === false
      const tabId = String(Math.round(Math.random() * 100000000000000000))

      if (typeof sendIPCToWindow === 'function') {
        sendIPCToWindow(targetWin, 'addTab', {
          tabId: tabId,
          url: url,
          openInBackground: openInBackground
        })
      }

      return {
        id: Number(tabId) || tabId,
        index: extensionManager.tabsMap.size,
        windowId: 1,
        active: !openInBackground,
        url: url,
        title: '',
        status: 'loading'
      }
    })

    ipc.handle('extension-tabs-update', async function (e, { tabId, updateProperties }) {
      updateProperties = updateProperties || {}
      const targetWin = typeof windows !== 'undefined' && windows.getCurrent ? windows.getCurrent() : null
      const effectiveTabId = tabId ? String(tabId) : (targetWin && windows.getState(targetWin) ? windows.getState(targetWin).selectedView : extensionManager.activeTabId)

      if (!effectiveTabId) {
        throw new Error('Tab not found')
      }

      const view = (typeof getView === 'function' ? getView(effectiveTabId) : null)
      if (updateProperties.url && view && view.webContents) {
        view.webContents.loadURL(updateProperties.url)
      }

      if (updateProperties.active === true && targetWin && typeof sendIPCToWindow === 'function') {
        sendIPCToWindow(targetWin, 'select-tab', { id: effectiveTabId })
      }

      return extensionManager.getTabObject(effectiveTabId)
    })

    ipc.handle('extension-tabs-remove', async function (e, tabIds) {
      const targetWin = typeof windows !== 'undefined' && windows.getCurrent ? windows.getCurrent() : null
      const ids = Array.isArray(tabIds) ? tabIds : [tabIds]
      for (const id of ids) {
        if (targetWin && typeof sendIPCToWindow === 'function') {
          sendIPCToWindow(targetWin, 'close-tab', { id: String(id) })
        }
      }
      return true
    })

    ipc.handle('extension-tabs-send-message', async function (e, { tabId, message, options }) {
      const view = (typeof getView === 'function' ? getView(String(tabId)) : null)
      if (!view || !view.webContents) {
        return null
      }

      return new Promise(function (resolve) {
        const timeout = setTimeout(function () {
          resolve(null)
        }, 3000)

        const responseChannel = 'extension-response-' + Math.random().toString(36).substring(2)
        ipc.once(responseChannel, function (evt, response) {
          clearTimeout(timeout)
          resolve(response)
        })

        view.webContents.send('chrome-tabs-on-message', {
          message: message,
          responseChannel: responseChannel
        })
      })
    })

    // Extension Runtime Messaging
    ipc.handle('extension-runtime-send-message', async function (e, { extensionId, message }) {
      return new Promise(function (resolve) {
        const timeout = setTimeout(function () {
          resolve(null)
        }, 3000)

        const responseChannel = 'extension-runtime-resp-' + Math.random().toString(36).substring(2)
        ipc.once(responseChannel, function (evt, response) {
          clearTimeout(timeout)
          resolve(response)
        })

        extensionManager.sendToAllFrames('chrome-runtime-on-message', {
          extensionId: extensionId,
          message: message,
          responseChannel: responseChannel
        })
      })
    })

    // Extended extension management IPC handlers for settings and dashboard
    ipc.handle('extension-get-all-installed', function () {
      return extensionManager.getAllExtensionsDetailed()
    })

    ipc.handle('extension-load-unpacked-dialog', async function () {
      try {
        const parentWin = typeof windows !== 'undefined' && windows.getCurrent ? windows.getCurrent() : null
        const _electron = typeof electron !== 'undefined' ? electron : require('electron')
        const _dialog = _electron.dialog || (typeof dialog !== 'undefined' ? dialog : null)
        if (!_dialog) {
          return { success: false, error: 'Dialog API not available' }
        }

        const win = (parentWin && typeof parentWin.isDestroyed === 'function' && !parentWin.isDestroyed()) ? parentWin : null
        const options = {
          title: 'Select Unpacked Extension Folder',
          properties: ['openDirectory', 'dontAddToRecent']
        }

        const res = win ? await _dialog.showOpenDialog(win, options) : await _dialog.showOpenDialog(options)

        if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
          return { success: false, canceled: true }
        }

        const selectedPath = res.filePaths[0]
        return await extensionManager.loadUnpackedExtension(selectedPath)
      } catch (err) {
        console.error('[ERROR] extension-load-unpacked-dialog failed:', err)
        return { success: false, error: err.message || String(err) }
      }
    })

    ipc.handle('extension-load-unpacked-path', async function (e, dirPath) {
      return await extensionManager.loadUnpackedExtension(dirPath)
    })

    ipc.handle('extension-load-package', async function (e, packagePath) {
      return await extensionManager.loadExtensionPackage(packagePath)
    })

    ipc.handle('extension-load-package-dialog', async function () {
      return await extensionManager.loadPackageDialog()
    })

    ipc.handle('amni-install-extension-from-url', async function (e, url) {
      return await extensionManager.installExtensionFromUrl(url)
    })

    ipc.handle('extension-install-from-url', async function (e, url) {
      return await extensionManager.installExtensionFromUrl(url)
    })

    ipc.handle('extension-toggle-enabled', async function (e, data) {
      if (!data || !data.extId) return { success: false, error: 'Extension ID required' }
      return await extensionManager.toggleExtension(data.extId, data.enabled)
    })

    ipc.handle('extension-get-marketplaces', function () {
      return extensionManager.getMarketplaces()
    })

    ipc.handle('extension-unload', async function (e, extId) {
      return await extensionManager.unloadExtension(extId)
    })

    ipc.handle('extension-open-options', function (e, extId) {
      return extensionManager.openOptionsPage(extId)
    })

    // Offscreen Documents API
    ipc.handle('extension-offscreen-create-document', async function (e, details) {
      if (!details || !details.url) {
        return { success: false, error: 'URL is required' }
      }
      const extId = details.extensionId || ''
      const win = extensionManager.openOffscreenDocument(extId, details.url)
      return { success: !!win }
    })

    ipc.handle('extension-offscreen-close-document', function (e, details) {
      const extId = (details && details.extensionId) || ''
      const win = extensionManager.offscreenDocuments.get(extId)
      if (win && !win.isDestroyed()) {
        win.destroy()
        extensionManager.offscreenDocuments.delete(extId)
        return true
      }
      return false
    })

    ipc.handle('extension-offscreen-has-document', function (e, details) {
      const extId = (details && details.extensionId) || ''
      const win = extensionManager.offscreenDocuments.get(extId)
      return !!(win && !win.isDestroyed())
    })

    // Port-based messaging (chrome.runtime.connect / onConnect)
    ipc.on('extension-port-connect', function (e, data) {
      if (!data || !data.portId) return
      const extId = data.extensionId || ''
      const targetWin = extensionManager.offscreenDocuments.get(extId) || extensionManager.backgroundPages.get(extId)
      if (targetWin && !targetWin.isDestroyed() && targetWin.webContents !== e.sender) {
        targetWin.webContents.send('chrome-runtime-on-connect', data)
      }
      const curElectron = (typeof electron !== 'undefined' && typeof electron === 'object') ? electron : ((typeof global !== 'undefined' && global.electron) ? global.electron : _electron)
      if (curElectron && curElectron.webContents && curElectron.webContents.getAllWebContents) {
        curElectron.webContents.getAllWebContents().forEach(wc => {
          if (wc !== e.sender && !wc.isDestroyed()) {
            wc.send('chrome-runtime-on-connect', data)
          }
        })
      }
    })

    ipc.on('extension-port-post-message', function (e, data) {
      if (!data || !data.portId) return
      const curElectron = (typeof electron !== 'undefined' && typeof electron === 'object') ? electron : ((typeof global !== 'undefined' && global.electron) ? global.electron : _electron)
      if (curElectron && curElectron.webContents && curElectron.webContents.getAllWebContents) {
        curElectron.webContents.getAllWebContents().forEach(wc => {
          if (wc !== e.sender && !wc.isDestroyed()) {
            wc.send('chrome-port-message-' + data.portId, data)
          }
        })
      }
    })

    ipc.on('extension-port-disconnect', function (e, data) {
      if (!data || !data.portId) return
      const curElectron = (typeof electron !== 'undefined' && typeof electron === 'object') ? electron : ((typeof global !== 'undefined' && global.electron) ? global.electron : _electron)
      if (curElectron && curElectron.webContents && curElectron.webContents.getAllWebContents) {
        curElectron.webContents.getAllWebContents().forEach(wc => {
          if (wc !== e.sender && !wc.isDestroyed()) {
            wc.send('chrome-port-disconnect-' + data.portId, data)
          }
        })
      }
    })

    ipc.on('extension-storage-changed', function (e, data) {
      if (!data) return
      const curElectron = (typeof electron !== 'undefined' && typeof electron === 'object') ? electron : ((typeof global !== 'undefined' && global.electron) ? global.electron : _electron)
      if (curElectron && curElectron.webContents && curElectron.webContents.getAllWebContents) {
        curElectron.webContents.getAllWebContents().forEach(wc => {
          if (wc !== e.sender && !wc.isDestroyed()) {
            wc.send('extension-storage-on-changed', data.changes, data.area)
          }
        })
      }
    })
  }
}

if (typeof module !== 'undefined') {
  module.exports = extensionManager
}
