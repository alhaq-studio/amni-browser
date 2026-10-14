/* Extension Bridge Preload: WebExtension API Polyfills for Amni Browser */
/* Clean-room polyfill for chrome.tabs, chrome.action, chrome.browserAction, chrome.runtime, chrome.storage.sync, chrome.contextMenus, chrome.declarativeNetRequest, and chrome.offscreen */
/* Zero-Emoji Policy strictly enforced. All tags use clean text formatting. */

(function () {
  var globalScope = typeof globalThis !== 'undefined'
    ? globalThis
    : (typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : this))

  if (!globalScope) {
    return
  }
  if (globalScope.__amniExtensionBridgeInitialized) {
    return
  }
  globalScope.__amniExtensionBridgeInitialized = true

  var electron = null
  try {
    electron = require('electron')
  } catch (e) {}

  var ipcRenderer = (electron && electron.ipcRenderer)
    ? electron.ipcRenderer
    : (typeof ipc !== 'undefined' ? ipc : (typeof globalScope.ipc !== 'undefined' ? globalScope.ipc : null))

  function getExtensionId () {
    try {
      if (globalScope.chrome && globalScope.chrome.runtime && globalScope.chrome.runtime.id) {
        return globalScope.chrome.runtime.id
      }
    } catch (e) {}
    var loc = typeof location !== 'undefined' ? location : (globalScope.location || null)
    if (loc && loc.protocol && (loc.protocol === 'chrome-extension:' || loc.protocol === 'crx:')) {
      return loc.host || loc.hostname || ''
    }
    return ''
  }

  function createEventHub (ipcChannel) {
    var listeners = new Set()
    var isListening = false

    function ensureIPC () {
      if (!isListening && ipcRenderer && ipcChannel) {
        isListening = true
        ipcRenderer.on(ipcChannel, function (event) {
          var args = Array.prototype.slice.call(arguments, 1)
          listeners.forEach(function (fn) {
            try {
              fn.apply(null, args)
            } catch (err) {
              console.error('[ERROR] Extension listener error on ' + ipcChannel + ':', err)
            }
          })
        })
      }
    }

    return {
      addListener: function (fn) {
        if (typeof fn === 'function') {
          listeners.add(fn)
          ensureIPC()
        }
      },
      removeListener: function (fn) {
        listeners.delete(fn)
      },
      hasListener: function (fn) {
        return listeners.has(fn)
      },
      hasListeners: function () {
        return listeners.size > 0
      }
    }
  }

  function createTabsApi () {
    return {
      TabStatus: {
        LOADING: 'loading',
        COMPLETE: 'complete'
      },
      query: function (queryInfo, callback) {
        if (typeof queryInfo === 'function') {
          callback = queryInfo
          queryInfo = {}
        }
        queryInfo = queryInfo || {}
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-tabs-query', queryInfo) : Promise.resolve([])
        if (typeof callback === 'function') {
          promise.then(function (tabs) {
            callback(tabs || [])
          }).catch(function (err) {
            console.error('[ERROR] chrome.tabs.query failed:', err)
            callback([])
          })
        }
        return promise
      },
      get: function (tabId, callback) {
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-tabs-get', tabId) : Promise.reject(new Error('IPC unavailable'))
        if (typeof callback === 'function') {
          promise.then(function (tab) {
            callback(tab)
          }).catch(function (err) {
            console.error('[ERROR] chrome.tabs.get failed:', err)
            callback(null)
          })
        }
        return promise
      },
      getCurrent: function (callback) {
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-tabs-query', { active: true }) : Promise.resolve([])
        var resultPromise = promise.then(function (tabs) {
          return tabs && tabs.length > 0 ? tabs[0] : null
        })
        if (typeof callback === 'function') {
          resultPromise.then(function (tab) {
            callback(tab)
          })
        }
        return resultPromise
      },
      create: function (createProperties, callback) {
        createProperties = createProperties || {}
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-tabs-create', createProperties) : Promise.reject(new Error('IPC unavailable'))
        if (typeof callback === 'function') {
          promise.then(function (tab) {
            callback(tab)
          }).catch(function (err) {
            console.error('[ERROR] chrome.tabs.create failed:', err)
            callback(null)
          })
        }
        return promise
      },
      update: function (tabId, updateProperties, callback) {
        if (typeof tabId === 'object' && tabId !== null) {
          callback = updateProperties
          updateProperties = tabId
          tabId = null
        }
        updateProperties = updateProperties || {}
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-tabs-update', { tabId: tabId, updateProperties: updateProperties }) : Promise.reject(new Error('IPC unavailable'))
        if (typeof callback === 'function') {
          promise.then(function (tab) {
            callback(tab)
          }).catch(function (err) {
            console.error('[ERROR] chrome.tabs.update failed:', err)
            callback(null)
          })
        }
        return promise
      },
      remove: function (tabIds, callback) {
        var ids = Array.isArray(tabIds) ? tabIds : [tabIds]
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-tabs-remove', ids) : Promise.resolve()
        if (typeof callback === 'function') {
          promise.then(function () {
            callback()
          }).catch(function (err) {
            console.error('[ERROR] chrome.tabs.remove failed:', err)
            callback()
          })
        }
        return promise
      },
      reload: function (tabId, reloadProperties, callback) {
        if (typeof tabId === 'function') {
          callback = tabId
          tabId = null
          reloadProperties = {}
        } else if (typeof reloadProperties === 'function') {
          callback = reloadProperties
          reloadProperties = {}
        }
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-tabs-update', { tabId: tabId, updateProperties: {} }) : Promise.resolve()
        if (typeof callback === 'function') {
          promise.then(function () {
            callback()
          })
        }
        return promise
      },
      sendMessage: function (tabId, message, options, callback) {
        if (typeof options === 'function') {
          callback = options
          options = {}
        }
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-tabs-send-message', { tabId: tabId, message: message, options: options }) : Promise.resolve(null)
        if (typeof callback === 'function') {
          promise.then(function (res) {
            callback(res)
          }).catch(function (err) {
            console.error('[ERROR] chrome.tabs.sendMessage failed:', err)
            callback(null)
          })
        }
        return promise
      },
      onActivated: createEventHub('extension-tabs-on-activated'),
      onUpdated: createEventHub('extension-tabs-on-updated'),
      onCreated: createEventHub('extension-tabs-on-created'),
      onRemoved: createEventHub('extension-tabs-on-removed')
    }
  }

  function createActionApi () {
    var actionClickedListeners = new Set()
    var isListeningClicked = false

    function ensureActionClickedListener () {
      if (!isListeningClicked && ipcRenderer) {
        isListeningClicked = true
        ipcRenderer.on('extension-action-on-clicked', function (event, data) {
          var currentExtId = getExtensionId()
          if (!data || !currentExtId || data.extensionId === currentExtId) {
            var tab = data ? data.tab : null
            actionClickedListeners.forEach(function (fn) {
              try {
                fn(tab)
              } catch (err) {
                console.error('[ERROR] Extension action.onClicked listener threw:', err)
              }
            })
          }
        })

        var currentId = getExtensionId()
        if (currentId) {
          ipcRenderer.on('extension-action-on-clicked-' + currentId, function (event, tab) {
            actionClickedListeners.forEach(function (fn) {
              try {
                fn(tab)
              } catch (err) {
                console.error('[ERROR] Extension action.onClicked listener threw:', err)
              }
            })
          })
        }
      }
    }

    return {
      setIcon: function (details, callback) {
        details = details || {}
        var targetId = details.extensionId || getExtensionId()
        var payload = Object.assign({}, details)

        if (payload.imageData && typeof document !== 'undefined') {
          try {
            var imgData = payload.imageData
            if (imgData.data) {
              var canvas = document.createElement('canvas')
              canvas.width = imgData.width
              canvas.height = imgData.height
              var ctx = canvas.getContext('2d')
              ctx.putImageData(imgData, 0, 0)
              payload.path = canvas.toDataURL()
            } else if (typeof imgData === 'object') {
              var best = imgData['32'] || imgData['48'] || imgData['16'] || Object.values(imgData)[0]
              if (best && best.data) {
                var c = document.createElement('canvas')
                c.width = best.width
                c.height = best.height
                var cx = c.getContext('2d')
                cx.putImageData(best, 0, 0)
                payload.path = c.toDataURL()
              }
            }
          } catch (e) {}
        }

        var promise = ipcRenderer ? ipcRenderer.invoke('extension-action-set-icon', { extensionId: targetId, details: payload }) : Promise.resolve()
        if (typeof callback === 'function') {
          promise.then(function () { callback() })
        }
        return promise
      },
      setBadgeText: function (details, callback) {
        details = details || {}
        var targetId = details.extensionId || getExtensionId()
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-action-set-badge-text', { extensionId: targetId, details: details }) : Promise.resolve()
        if (typeof callback === 'function') {
          promise.then(function () { callback() })
        }
        return promise
      },
      getBadgeText: function (details, callback) {
        details = details || {}
        var targetId = details.extensionId || getExtensionId()
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-action-get-badge-text', { extensionId: targetId, details: details }) : Promise.resolve('')
        if (typeof callback === 'function') {
          promise.then(function (text) { callback(text) })
        }
        return promise
      },
      setBadgeBackgroundColor: function (details, callback) {
        details = details || {}
        var targetId = details.extensionId || getExtensionId()
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-action-set-badge-background-color', { extensionId: targetId, details: details }) : Promise.resolve()
        if (typeof callback === 'function') {
          promise.then(function () { callback() })
        }
        return promise
      },
      setTitle: function (details, callback) {
        details = details || {}
        var targetId = details.extensionId || getExtensionId()
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-action-set-title', { extensionId: targetId, details: details }) : Promise.resolve()
        if (typeof callback === 'function') {
          promise.then(function () { callback() })
        }
        return promise
      },
      getTitle: function (details, callback) {
        details = details || {}
        var targetId = details.extensionId || getExtensionId()
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-action-get-title', { extensionId: targetId, details: details }) : Promise.resolve('')
        if (typeof callback === 'function') {
          promise.then(function (title) { callback(title) })
        }
        return promise
      },
      setPopup: function (details, callback) {
        details = details || {}
        var targetId = details.extensionId || getExtensionId()
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-action-set-popup', { extensionId: targetId, details: details }) : Promise.resolve()
        if (typeof callback === 'function') {
          promise.then(function () { callback() })
        }
        return promise
      },
      getPopup: function (details, callback) {
        details = details || {}
        var targetId = details.extensionId || getExtensionId()
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-action-get-popup', { extensionId: targetId, details: details }) : Promise.resolve('')
        if (typeof callback === 'function') {
          promise.then(function (popup) { callback(popup) })
        }
        return promise
      },
      enable: function (tabId, callback) {
        if (typeof callback === 'function') callback()
        return Promise.resolve()
      },
      disable: function (tabId, callback) {
        if (typeof callback === 'function') callback()
        return Promise.resolve()
      },
      onClicked: {
        addListener: function (fn) {
          if (typeof fn === 'function') {
            actionClickedListeners.add(fn)
            ensureActionClickedListener()
          }
        },
        removeListener: function (fn) {
          actionClickedListeners.delete(fn)
        },
        hasListener: function (fn) {
          return actionClickedListeners.has(fn)
        },
        hasListeners: function () {
          return actionClickedListeners.size > 0
        }
      }
    }
  }

  function createWindowsApi () {
    return {
      WINDOW_ID_CURRENT: -2,
      WINDOW_ID_NONE: -1,
      get: function (windowId, getInfo, callback) {
        if (typeof getInfo === 'function') {
          callback = getInfo
          getInfo = {}
        }
        var winObj = { id: 1, focused: true, top: 0, left: 0, width: 1280, height: 800, type: 'normal', state: 'normal', incognito: false, alwaysOnTop: false }
        if (typeof callback === 'function') callback(winObj)
        return Promise.resolve(winObj)
      },
      getCurrent: function (getInfo, callback) {
        if (typeof getInfo === 'function') {
          callback = getInfo
          getInfo = {}
        }
        var winObj = { id: 1, focused: true, top: 0, left: 0, width: 1280, height: 800, type: 'normal', state: 'normal', incognito: false, alwaysOnTop: false }
        if (typeof callback === 'function') callback(winObj)
        return Promise.resolve(winObj)
      },
      getLastFocused: function (getInfo, callback) {
        return this.getCurrent(getInfo, callback)
      },
      getAll: function (getInfo, callback) {
        if (typeof getInfo === 'function') {
          callback = getInfo
          getInfo = {}
        }
        var winList = [{ id: 1, focused: true, top: 0, left: 0, width: 1280, height: 800, type: 'normal', state: 'normal', incognito: false, alwaysOnTop: false }]
        if (typeof callback === 'function') callback(winList)
        return Promise.resolve(winList)
      },
      create: function (createData, callback) {
        var winObj = { id: 1, focused: true }
        if (createData && createData.url && globalScope.chrome && globalScope.chrome.tabs) {
          globalScope.chrome.tabs.create({ url: createData.url })
        }
        if (typeof callback === 'function') callback(winObj)
        return Promise.resolve(winObj)
      },
      update: function (windowId, updateInfo, callback) {
        var winObj = { id: 1, focused: true }
        if (typeof callback === 'function') callback(winObj)
        return Promise.resolve(winObj)
      },
      remove: function (windowId, callback) {
        if (typeof callback === 'function') callback()
        return Promise.resolve()
      },
      onCreated: createEventHub('extension-windows-on-created'),
      onRemoved: createEventHub('extension-windows-on-removed'),
      onFocusChanged: createEventHub('extension-windows-on-focus-changed')
    }
  }

  function createStorageArea (areaName) {
    var inMemoryFallback = {}

    function getStoragePrefix () {
      var id = getExtensionId() || 'global'
      return '__amni_ext_store_' + id + '_' + areaName + '_'
    }

    function readAllKeys () {
      var store = Object.assign({}, inMemoryFallback)
      var localStore = (typeof localStorage !== 'undefined') ? localStorage : (globalScope.localStorage || null)
      if (localStore) {
        try {
          var prefix = getStoragePrefix()
          for (var i = 0; i < localStore.length; i++) {
            var k = localStore.key(i)
            if (k && k.startsWith(prefix)) {
              var actualKey = k.substring(prefix.length)
              store[actualKey] = JSON.parse(localStore.getItem(k))
            }
          }
        } catch (e) {}
      }
      return store
    }

    function writeEntry (k, v) {
      inMemoryFallback[k] = v
      var localStore = (typeof localStorage !== 'undefined') ? localStorage : (globalScope.localStorage || null)
      if (localStore) {
        try {
          localStore.setItem(getStoragePrefix() + k, JSON.stringify(v))
        } catch (e) {}
      }
    }

    function removeEntry (k) {
      delete inMemoryFallback[k]
      var localStore = (typeof localStorage !== 'undefined') ? localStorage : (globalScope.localStorage || null)
      if (localStore) {
        try {
          localStore.removeItem(getStoragePrefix() + k)
        } catch (e) {}
      }
    }

    return {
      get: function (keys, callback) {
        var store = readAllKeys()
        var result = {}
        if (typeof keys === 'string') {
          result[keys] = store[keys]
        } else if (Array.isArray(keys)) {
          keys.forEach(function (k) { result[k] = store[k] })
        } else if (keys && typeof keys === 'object') {
          Object.keys(keys).forEach(function (k) {
            result[k] = store[k] !== undefined ? store[k] : keys[k]
          })
        } else {
          result = Object.assign({}, store)
        }
        if (typeof callback === 'function') callback(result)
        return Promise.resolve(result)
      },
      set: function (items, callback) {
        if (items && typeof items === 'object') {
          Object.keys(items).forEach(function (k) {
            writeEntry(k, items[k])
          })
        }
        if (typeof callback === 'function') callback()
        return Promise.resolve()
      },
      remove: function (keys, callback) {
        var keyList = Array.isArray(keys) ? keys : [keys]
        keyList.forEach(function (k) {
          removeEntry(k)
        })
        if (typeof callback === 'function') callback()
        return Promise.resolve()
      },
      clear: function (callback) {
        var store = readAllKeys()
        Object.keys(store).forEach(function (k) {
          removeEntry(k)
        })
        if (typeof callback === 'function') callback()
        return Promise.resolve()
      },
      getBytesInUse: function (keys, callback) {
        if (typeof callback === 'function') callback(0)
        return Promise.resolve(0)
      },
      QUOTA_BYTES: 10485760
    }
  }

  /**
   * Sync Storage Wrapper that redirects to chrome.storage.local.
   * Completely solves Electron's "sync is not available in this instance of Chrome".
   */
  function createSyncStorageWrapper (localTarget) {
    return {
      get: function (keys, callback) {
        if (typeof callback === 'function') {
          return localTarget.get(keys, function (items) {
            callback(items || {})
          })
        }
        return localTarget.get(keys).then(function (res) {
          return res || {}
        })
      },
      set: function (items, callback) {
        return localTarget.set(items, callback)
      },
      remove: function (keys, callback) {
        return localTarget.remove(keys, callback)
      },
      clear: function (callback) {
        return localTarget.clear(callback)
      },
      getBytesInUse: function (keys, callback) {
        if (typeof localTarget.getBytesInUse === 'function') {
          return localTarget.getBytesInUse(keys, callback)
        }
        if (typeof callback === 'function') callback(0)
        return Promise.resolve(0)
      },
      QUOTA_BYTES: 102400,
      QUOTA_BYTES_PER_ITEM: 8192,
      MAX_ITEMS: 512,
      MAX_WRITE_OPERATIONS_PER_HOUR: 1800,
      MAX_WRITE_OPERATIONS_PER_MINUTE: 120
    }
  }

  /**
   * Safe polyfill for chrome.contextMenus.
   * Prevents crashes on undefined reading 'remove', 'create', 'onClicked'.
   */
  function createContextMenusApi () {
    var menuItems = new Map()
    var clickedListeners = new Set()

    return {
      create: function (createProperties, callback) {
        createProperties = createProperties || {}
        var id = createProperties.id || ('menu-' + Math.random().toString(36).substring(2))
        menuItems.set(id, createProperties)
        if (typeof callback === 'function') {
          callback()
        }
        return id
      },
      remove: function (menuItemId, callback) {
        menuItems.delete(menuItemId)
        if (typeof callback === 'function') {
          callback()
        }
        return Promise.resolve()
      },
      removeAll: function (callback) {
        menuItems.clear()
        if (typeof callback === 'function') {
          callback()
        }
        return Promise.resolve()
      },
      update: function (id, updateProperties, callback) {
        if (menuItems.has(id)) {
          Object.assign(menuItems.get(id), updateProperties || {})
        }
        if (typeof callback === 'function') {
          callback()
        }
        return Promise.resolve()
      },
      onClicked: {
        addListener: function (fn) {
          if (typeof fn === 'function') clickedListeners.add(fn)
        },
        removeListener: function (fn) {
          clickedListeners.delete(fn)
        },
        hasListener: function (fn) {
          return clickedListeners.has(fn)
        },
        hasListeners: function () {
          return clickedListeners.size > 0
        }
      },
      ACTION_MENU_TOP_LEVEL_LIMIT: 6
    }
  }

  /**
   * Safe polyfill for chrome.declarativeNetRequest.
   */
  function createDeclarativeNetRequestApi () {
    return {
      getDynamicRules: function (callback) {
        var p = Promise.resolve([])
        if (typeof callback === 'function') callback([])
        return p
      },
      updateDynamicRules: function (options, callback) {
        var p = Promise.resolve()
        if (typeof callback === 'function') callback()
        return p
      },
      getSessionRules: function (callback) {
        var p = Promise.resolve([])
        if (typeof callback === 'function') callback([])
        return p
      },
      updateSessionRules: function (options, callback) {
        var p = Promise.resolve()
        if (typeof callback === 'function') callback()
        return p
      },
      getMatchedRules: function (options, callback) {
        var p = Promise.resolve({ rulesMatchedInfo: [] })
        if (typeof callback === 'function') callback({ rulesMatchedInfo: [] })
        return p
      },
      onRuleMatchedDebug: {
        addListener: function () {},
        removeListener: function () {},
        hasListener: function () { return false },
        hasListeners: function () { return false }
      }
    }
  }

  /**
   * Safe polyfill for chrome.offscreen.
   */
  function createOffscreenApi () {
    return {
      hasDocument: function (callback) {
        var p = Promise.resolve(false)
        if (typeof callback === 'function') callback(false)
        return p
      },
      createDocument: function (params, callback) {
        var p = Promise.resolve()
        if (typeof callback === 'function') callback()
        return p
      },
      closeDocument: function (callback) {
        var p = Promise.resolve()
        if (typeof callback === 'function') callback()
        return p
      },
      Reason: {
        TESTING: 'TESTING',
        DOM_PARSER: 'DOM_PARSER',
        CLIPBOARD: 'CLIPBOARD',
        LOCAL_STORAGE: 'LOCAL_STORAGE'
      }
    }
  }

  // Runtime Message Hub for handling incoming messages from tabs and runtime
  var onMessageHub = (function () {
    var listeners = new Set()
    var isSubscribed = false

    function ensureSubscription () {
      if (!isSubscribed && ipcRenderer) {
        isSubscribed = true

        function handleIncomingMessage (data) {
          if (!data) return
          var loc = typeof location !== 'undefined' ? location : (globalScope.location || {})
          var sender = {
            id: data.extensionId || getExtensionId(),
            url: loc.href || '',
            frameId: 0
          }
          var sendResponseCalled = false
          var sendResponse = function (response) {
            if (sendResponseCalled) return
            sendResponseCalled = true
            if (data.responseChannel && ipcRenderer) {
              ipcRenderer.send(data.responseChannel, response)
            }
          }

          var listenerArray = Array.from(listeners)
          var willRespondAsync = false

          listenerArray.forEach(function (listener) {
            try {
              var result = listener(data.message, sender, sendResponse)
              if (result === true) {
                willRespondAsync = true
              } else if (result && typeof result.then === 'function') {
                willRespondAsync = true
                result.then(function (asyncRes) {
                  sendResponse(asyncRes)
                }).catch(function () {
                  sendResponse(null)
                })
              }
            } catch (err) {
              console.error('[ERROR] Extension onMessage listener threw:', err)
            }
          })

          if (!willRespondAsync && !sendResponseCalled && listenerArray.length === 0) {
            sendResponse(null)
          }
        }

        ipcRenderer.on('chrome-tabs-on-message', function (evt, data) {
          handleIncomingMessage(data)
        })

        ipcRenderer.on('chrome-runtime-on-message', function (evt, data) {
          var currentId = getExtensionId()
          if (!data || !currentId || data.extensionId === currentId) {
            handleIncomingMessage(data)
          }
        })
      }
    }

    return {
      addListener: function (fn) {
        if (typeof fn === 'function') {
          listeners.add(fn)
          ensureSubscription()
        }
      },
      removeListener: function (fn) {
        listeners.delete(fn)
      },
      hasListener: function (fn) {
        return listeners.has(fn)
      },
      hasListeners: function () {
        return listeners.size > 0
      },
      dispatch: function (message, sender, sendResponse) {
        listeners.forEach(function (fn) {
          try {
            fn(message, sender, sendResponse)
          } catch (e) {
            console.error('[ERROR] Extension onMessage dispatch error:', e)
          }
        })
      }
    }
  })()

  // Mount polyfills onto globalScope.chrome
  try {
    globalScope.chrome = globalScope.chrome || {}
    var chromeObj = globalScope.chrome

    if (!chromeObj.tabs) {
      chromeObj.tabs = createTabsApi()
    }
    if (!chromeObj.action) {
      chromeObj.action = createActionApi()
    }
    if (!chromeObj.browserAction) {
      chromeObj.browserAction = chromeObj.action
    }
    if (!chromeObj.windows) {
      chromeObj.windows = createWindowsApi()
    }

    chromeObj.runtime = chromeObj.runtime || {}
    if (!chromeObj.runtime.onMessage) {
      chromeObj.runtime.onMessage = onMessageHub
    }
    if (!chromeObj.runtime.sendMessage) {
      chromeObj.runtime.sendMessage = function (extensionId, message, options, callback) {
        if (typeof extensionId !== 'string') {
          callback = options
          options = message
          message = extensionId
          extensionId = getExtensionId()
        }
        if (typeof options === 'function') {
          callback = options
          options = {}
        }
        var targetId = extensionId || getExtensionId()
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-runtime-send-message', {
          extensionId: targetId,
          message: message
        }) : Promise.resolve(null)

        if (typeof callback === 'function') {
          promise.then(function (res) {
            callback(res)
          }).catch(function () {
            callback(null)
          })
        }
        return promise
      }
    }
    if (!chromeObj.runtime.getURL) {
      chromeObj.runtime.getURL = function (urlPath) {
        var id = getExtensionId()
        var cleanPath = (urlPath || '').replace(/^\//, '')
        return 'chrome-extension://' + id + '/' + cleanPath
      }
    }

    // Storage: Always provide working storage and redirect sync to local
    if (!chromeObj.storage) {
      var localArea = createStorageArea('local')
      chromeObj.storage = {
        local: localArea,
        sync: createSyncStorageWrapper(localArea)
      }
    } else {
      var targetLocal = chromeObj.storage.local || createStorageArea('local')
      if (!chromeObj.storage.local) {
        chromeObj.storage.local = targetLocal
      }
      var syncWrapper = createSyncStorageWrapper(targetLocal)
      try {
        Object.defineProperty(chromeObj.storage, 'sync', {
          value: syncWrapper,
          writable: true,
          configurable: true,
          enumerable: true
        })
      } catch (e) {
        chromeObj.storage.sync = syncWrapper
      }
    }

    // Safe polyfills for Electron-omitted extension APIs
    if (!chromeObj.contextMenus) {
      try {
        Object.defineProperty(chromeObj, 'contextMenus', {
          value: createContextMenusApi(),
          writable: true,
          configurable: true,
          enumerable: true
        })
      } catch (e) {
        chromeObj.contextMenus = createContextMenusApi()
      }
    }

    if (!chromeObj.declarativeNetRequest) {
      try {
        Object.defineProperty(chromeObj, 'declarativeNetRequest', {
          value: createDeclarativeNetRequestApi(),
          writable: true,
          configurable: true,
          enumerable: true
        })
      } catch (e) {
        chromeObj.declarativeNetRequest = createDeclarativeNetRequestApi()
      }
    }

    if (!chromeObj.offscreen) {
      try {
        Object.defineProperty(chromeObj, 'offscreen', {
          value: createOffscreenApi(),
          writable: true,
          configurable: true,
          enumerable: true
        })
      } catch (e) {
        chromeObj.offscreen = createOffscreenApi()
      }
    }
  } catch (err) {
    console.warn('[WARN] Failed to attach extension polyfills:', err)
  }
})()
