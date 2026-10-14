/* Extension Manager: Native Clean-Room Extension Engine for Amni Browser */
/* 100% Apache-2.0 Compliant. Integrates with electron-chrome-web-store */
/* Zero-Emoji Policy strictly enforced. All tags use clean text formatting. */


var _path = typeof path !== 'undefined' ? path : require('path')
var _fs = typeof fs !== 'undefined' ? fs : require('fs')
var _pathToFileURL = typeof pathToFileURL !== 'undefined' ? pathToFileURL : require('url').pathToFileURL

var extensionManager = {
  initialized: false,
  session: null,
  extensionsPath: '',
  extensionRegistry: new Map(),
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

    const ses = session.fromPartition('persist:webcontent')
    extensionManager.session = ses

    extensionManager.extensionsPath = _path.join(app.getPath('userData'), 'Extensions')
    if (!_fs.existsSync(extensionManager.extensionsPath)) {
      try {
        _fs.mkdirSync(extensionManager.extensionsPath, { recursive: true })
      } catch (err) {
        console.error('[ERROR] Failed to create extensions directory:', err)
      }
    }

    // Register CRX protocol handler for loading extension assets
    extensionManager.registerCrxProtocol()

    // Register Preload Bridge Script
    extensionManager.registerBridgePreload(ses)

    // Register IPC Handlers for Tabs and Actions
    extensionManager.registerIPCHandlers()

    // Initialize Chrome Web Store integration
    try {
      const { installChromeWebStore } = require('electron-chrome-web-store')
      await installChromeWebStore({
        session: ses,
        extensionsPath: extensionManager.extensionsPath,
        loadExtensions: true,
        autoUpdate: true,
        allowUnpackedExtensions: true,
        minimumManifestVersion: 2
      })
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
    try {
      protocol.handle('crx', async function (request) {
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
            return await net.fetch(_pathToFileURL(targetFile).toString())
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
        console.log('[INFO] Extension bridge preload registered for persist:webcontent frames.')
      } catch (err) {
        console.warn('[WARN] registerPreloadScript frame warning:', err)
      }

      try {
        ses.registerPreloadScript({
          id: 'amni-extension-bridge-sw',
          type: 'service-worker',
          filePath: bridgePath
        })
        console.log('[INFO] Extension bridge preload registered for persist:webcontent service-workers.')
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

    const extensionEntry = {
      id: ext.id,
      name: manifest.name || ext.name,
      version: manifest.version || ext.version,
      description: manifest.description || '',
      path: ext.path,
      manifest: manifest,
      manifestVersion: manifest.manifest_version || 2,
      action: {
        id: ext.id,
        name: manifest.name || ext.name,
        title: title,
        popup: popup,
        icon: iconUrl,
        badgeText: '',
        badgeBackgroundColor: '#d9534f',
        badgeTextColor: '#ffffff',
        enabled: true
      }
    }

    extensionManager.extensionRegistry.set(ext.id, extensionEntry)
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
  },

  /**
   * Returns list of all extension action objects for UI rendering.
   */
  getAllActions: function () {
    const actions = []
    extensionManager.extensionRegistry.forEach(function (ext) {
      if (ext.action) {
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
      list.push({
        id: ext.id,
        name: ext.name || manifest.name,
        version: ext.version || manifest.version,
        description: ext.description || manifest.description || '',
        path: ext.path,
        manifestVersion: ext.manifestVersion || manifest.manifest_version || 2,
        hasOptions: hasOptions,
        icon: ext.action ? ext.action.icon : '',
        title: ext.action ? ext.action.title : (ext.name || manifest.name)
      })
    })
    return list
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

    // 4. Subdirectories in extensionsPath
    if (_fs.existsSync(extensionManager.extensionsPath)) {
      try {
        const subdirs = _fs.readdirSync(extensionManager.extensionsPath)
        for (const sub of subdirs) {
          const subPath = _path.join(extensionManager.extensionsPath, sub)
          if (_fs.statSync(subPath).isDirectory() && _fs.existsSync(_path.join(subPath, 'manifest.json'))) {
            if (!candidatePaths.includes(subPath)) {
              candidatePaths.push(subPath)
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
   * Loads a specific unpacked extension by folder path.
   */
  loadUnpackedExtension: async function (dirPath) {
    if (!dirPath || typeof dirPath !== 'string') {
      return { success: false, error: 'Directory path must be a valid string' }
    }
    dirPath = _path.resolve(dirPath.trim().replace(/^["']|["']$/g, ''))
    if (!_fs.existsSync(dirPath)) {
      return { success: false, error: 'Directory does not exist: ' + dirPath }
    }
    const manifestPath = _path.join(dirPath, 'manifest.json')
    if (!_fs.existsSync(manifestPath)) {
      return { success: false, error: 'manifest.json not found in ' + dirPath }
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
      const ext = await loadFn(dirPath, { allowFileAccess: true })
      extensionManager.registerExtension(ext)

      // Save to settings
      if (typeof settings !== 'undefined' && settings.get) {
        const list = settings.get('amniUnpackedExtensions') || []
        if (!list.includes(dirPath)) {
          list.push(dirPath)
          settings.set('amniUnpackedExtensions', list)
        }
      }

      extensionManager.broadcastExtensionList()
      return {
        success: true,
        id: ext.id,
        name: ext.name || (ext.manifest && ext.manifest.name)
      }
    } catch (err) {
      console.error('[ERROR] Failed to load unpacked extension:', dirPath, err)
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
      const allWebContents = electron.webContents.getAllWebContents()
      allWebContents.forEach(function (wc) {
        if (!wc.isDestroyed() && wc.session === extensionManager.session) {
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
    const popupHeight = 480

    let popupX = Math.round(winBounds.x + (bounds ? (bounds.x + bounds.width - popupWidth) : 100))
    let popupY = Math.round(winBounds.y + (bounds ? (bounds.y + bounds.height + 4) : 80))

    if (popupX < winBounds.x + 10) {
      popupX = winBounds.x + 10
    }
    if (popupX + popupWidth > winBounds.x + winBounds.width - 10) {
      popupX = winBounds.x + winBounds.width - popupWidth - 10
    }

    const popupUrl = `chrome-extension://${extensionId}/${ext.action.popup.replace(/^\//, '')}`
    const bridgePreloadPath = extensionManager.getBridgePreloadPath()

    const popup = new BrowserWindow({
      width: popupWidth,
      height: popupHeight,
      x: popupX,
      y: popupY,
      parent: parentWin,
      frame: false,
      show: false,
      skipTaskbar: true,
      resizable: true,
      alwaysOnTop: true,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: false,
        sandbox: false,
        partition: 'persist:webcontent',
        preload: bridgePreloadPath
      }
    })

    extensionManager.currentPopupWindow = popup
    extensionManager.currentPopupExtensionId = extensionId

    popup.loadURL(popupUrl).catch(function (err) {
      console.error('[ERROR] Failed to load popup URL:', popupUrl, err)
    })

    popup.once('ready-to-show', function () {
      if (!popup.isDestroyed()) {
        popup.show()
      }
    })

    popup.on('blur', function () {
      extensionManager.lastPopupCloseTime = Date.now()
      if (!popup.isDestroyed()) {
        popup.close()
      }
    })

    popup.on('closed', function () {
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

    ipc.handle('extension-unload', async function (e, extId) {
      return await extensionManager.unloadExtension(extId)
    })

    ipc.handle('extension-open-options', function (e, extId) {
      return extensionManager.openOptionsPage(extId)
    })
  }
}

if (typeof module !== 'undefined') {
  module.exports = extensionManager
}
