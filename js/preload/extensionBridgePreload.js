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

  if (typeof globalScope.CustomEvent === 'undefined') {
    globalScope.CustomEvent = function CustomEvent (type, params) {
      params = params || { bubbles: false, cancelable: false, detail: null }
      var evt
      try {
        if (typeof Event !== 'undefined') {
          evt = new Event(type, params)
        } else {
          evt = { type: type }
        }
      } catch (e) {
        evt = { type: type }
      }
      evt.detail = params.detail
      return evt
    }
  }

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
      },
      dispatch: function () {
        var args = Array.prototype.slice.call(arguments)
        listeners.forEach(function (fn) {
          try {
            fn.apply(null, args)
          } catch (err) {
            console.error('[ERROR] Extension event listener threw:', err)
          }
        })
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

  function createWebNavigationApi () {
    return {
      getFrame: function (details, callback) {
        var frame = { errorOccurred: false, parentFrameId: -1, url: '' }
        if (typeof callback === 'function') callback(frame)
        return Promise.resolve(frame)
      },
      getAllFrames: function (details, callback) {
        var frames = [{ errorOccurred: false, frameId: 0, parentFrameId: -1, url: '' }]
        if (typeof callback === 'function') callback(frames)
        return Promise.resolve(frames)
      },
      onBeforeNavigate: createEventHub('extension-webnav-on-before-navigate'),
      onCommitted: createEventHub('extension-webnav-on-committed'),
      onDOMContentLoaded: createEventHub('extension-webnav-on-dom-content-loaded'),
      onCompleted: createEventHub('extension-webnav-on-completed'),
      onErrorOccurred: createEventHub('extension-webnav-on-error-occurred'),
      onCreatedNavigationTarget: createEventHub('extension-webnav-on-created-nav-target'),
      onReferenceFragmentUpdated: createEventHub('extension-webnav-on-ref-fragment-updated'),
      onHistoryStateUpdated: createEventHub('extension-webnav-on-history-state-updated')
    }
  }

  function createManagementApi () {
    return {
      getSelf: function (callback) {
        var id = getExtensionId()
        var selfInfo = {
          id: id,
          name: 'Extension',
          shortName: 'Extension',
          description: '',
          version: '1.0.0',
          enabled: true,
          mayDisable: true,
          installType: 'normal',
          type: 'extension',
          isApp: false,
          permissions: [],
          hostPermissions: []
        }
        if (typeof callback === 'function') callback(selfInfo)
        return Promise.resolve(selfInfo)
      },
      get: function (id, callback) {
        var info = { id: id, name: id, enabled: true, installType: 'normal', type: 'extension' }
        if (typeof callback === 'function') callback(info)
        return Promise.resolve(info)
      },
      getAll: function (callback) {
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-get-all-installed') : Promise.resolve([])
        if (typeof callback === 'function') {
          promise.then(function (list) { callback(list || []) }).catch(function () { callback([]) })
        }
        return promise
      },
      setEnabled: function (id, enabled, callback) {
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-toggle-enabled', { extId: id, enabled: enabled }) : Promise.resolve({ success: true })
        if (typeof callback === 'function') {
          promise.then(function (res) { callback(res) }).catch(function () { callback({ success: false }) })
        }
        return promise
      },
      uninstall: function (id, options, callback) {
        if (typeof options === 'function') {
          callback = options
          options = {}
        }
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-unload', id) : Promise.resolve({ success: true })
        if (typeof callback === 'function') {
          promise.then(function (res) { callback(res) }).catch(function () { callback({ success: false }) })
        }
        return promise
      },
      onEnabled: createEventHub('extension-management-on-enabled'),
      onDisabled: createEventHub('extension-management-on-disabled'),
      onInstalled: createEventHub('extension-management-on-installed'),
      onUninstalled: createEventHub('extension-management-on-uninstalled')
    }
  }

  function createCookiesApi () {
    return {
      get: function (details, callback) {
        var p = Promise.resolve(null)
        if (typeof callback === 'function') callback(null)
        return p
      },
      getAll: function (details, callback) {
        var p = Promise.resolve([])
        if (typeof callback === 'function') callback([])
        return p
      },
      set: function (details, callback) {
        var cookie = Object.assign({ name: '', value: '', domain: '', path: '/' }, details || {})
        var p = Promise.resolve(cookie)
        if (typeof callback === 'function') callback(cookie)
        return p
      },
      remove: function (details, callback) {
        var res = { url: (details && details.url) || '', name: (details && details.name) || '' }
        var p = Promise.resolve(res)
        if (typeof callback === 'function') callback(res)
        return p
      },
      onChanged: createEventHub('extension-cookies-on-changed')
    }
  }

  function createI18nApi () {
    return {
      getMessage: function (messageName, substitutions) {
        return messageName || ''
      },
      getUILanguage: function () {
        return (typeof navigator !== 'undefined' && navigator.language) ? navigator.language : 'en'
      },
      getAcceptLanguages: function (callback) {
        var langs = [(typeof navigator !== 'undefined' && navigator.language) ? navigator.language : 'en']
        if (typeof callback === 'function') callback(langs)
        return Promise.resolve(langs)
      }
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
        var store = readAllKeys()
        var changes = {}
        if (items && typeof items === 'object') {
          Object.keys(items).forEach(function (k) {
            changes[k] = { oldValue: store[k], newValue: items[k] }
            writeEntry(k, items[k])
          })
        }
        if (Object.keys(changes).length > 0) {
          if (chromeObj && chromeObj.storage && chromeObj.storage.onChanged && typeof chromeObj.storage.onChanged.dispatch === 'function') {
            chromeObj.storage.onChanged.dispatch(changes, areaName)
          }
          if (ipcRenderer) {
            ipcRenderer.send('extension-storage-changed', { changes: changes, area: areaName })
          }
        }
        if (typeof callback === 'function') callback()
        return Promise.resolve()
      },
      remove: function (keys, callback) {
        var store = readAllKeys()
        var changes = {}
        var keyList = Array.isArray(keys) ? keys : [keys]
        keyList.forEach(function (k) {
          changes[k] = { oldValue: store[k], newValue: undefined }
          removeEntry(k)
        })
        if (Object.keys(changes).length > 0) {
          if (chromeObj && chromeObj.storage && chromeObj.storage.onChanged && typeof chromeObj.storage.onChanged.dispatch === 'function') {
            chromeObj.storage.onChanged.dispatch(changes, areaName)
          }
          if (ipcRenderer) {
            ipcRenderer.send('extension-storage-changed', { changes: changes, area: areaName })
          }
        }
        if (typeof callback === 'function') callback()
        return Promise.resolve()
      },
      clear: function (callback) {
        var store = readAllKeys()
        var changes = {}
        Object.keys(store).forEach(function (k) {
          changes[k] = { oldValue: store[k], newValue: undefined }
          removeEntry(k)
        })
        if (Object.keys(changes).length > 0) {
          if (chromeObj && chromeObj.storage && chromeObj.storage.onChanged && typeof chromeObj.storage.onChanged.dispatch === 'function') {
            chromeObj.storage.onChanged.dispatch(changes, areaName)
          }
          if (ipcRenderer) {
            ipcRenderer.send('extension-storage-changed', { changes: changes, area: areaName })
          }
        }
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
   * Safe polyfill for chrome.offscreen backed by hidden Electron BrowserWindow.
   */
  function createOffscreenApi () {
    return {
      hasDocument: function (callback) {
        var extId = getExtensionId()
        var promise = ipcRenderer
          ? ipcRenderer.invoke('extension-offscreen-has-document', { extensionId: extId })
          : Promise.resolve(false)
        if (typeof callback === 'function') {
          promise.then(function (res) { callback(!!res) }).catch(function () { callback(false) })
        }
        return promise
      },
      createDocument: function (params, callback) {
        var extId = getExtensionId()
        var url = (params && params.url) || ''
        var promise = ipcRenderer
          ? ipcRenderer.invoke('extension-offscreen-create-document', {
            extensionId: extId,
            url: url,
            reasons: params && params.reasons,
            justification: params && params.justification
          }).then(function (res) {
            if (res && res.success === false) {
              throw new Error(res.error || 'Failed to create offscreen document')
            }
          })
          : Promise.resolve()
        if (typeof callback === 'function') {
          promise.then(function () { callback() }).catch(function (err) { callback(err) })
        }
        return promise
      },
      closeDocument: function (callback) {
        var extId = getExtensionId()
        var promise = ipcRenderer
          ? ipcRenderer.invoke('extension-offscreen-close-document', { extensionId: extId })
          : Promise.resolve()
        if (typeof callback === 'function') {
          promise.then(function () { callback() }).catch(function () { callback() })
        }
        return promise
      },
      Reason: {
        TESTING: 'TESTING',
        DOM_PARSER: 'DOM_PARSER',
        BLOBS: 'BLOBS',
        CLIPBOARD: 'CLIPBOARD',
        LOCAL_STORAGE: 'LOCAL_STORAGE',
        IFRAME_SCRIPTING: 'IFRAME_SCRIPTING',
        AUDIO_PLAYBACK: 'AUDIO_PLAYBACK',
        USER_MEDIA: 'USER_MEDIA',
        WEB_RTC: 'WEB_RTC',
        MATCH_MEDIA: 'MATCH_MEDIA'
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

    if (!chromeObj.runtime.getBrowserInfo) {
      chromeObj.runtime.getBrowserInfo = function (callback) {
        var info = {
          name: 'Firefox',
          vendor: 'Mozilla',
          version: '128.0',
          buildID: '20240101000000'
        }
        if (typeof callback === 'function') callback(info)
        return Promise.resolve(info)
      }
    }

    if (!chromeObj.runtime.openOptionsPage) {
      chromeObj.runtime.openOptionsPage = function (callback) {
        var id = getExtensionId()
        var promise = ipcRenderer ? ipcRenderer.invoke('extension-runtime-open-options-page', id) : Promise.resolve(false)
        if (typeof callback === 'function') {
          promise.then(function () { callback() }).catch(function () { callback() })
        }
        return promise
      }
    }

    if (!chromeObj.runtime.setUninstallURL) {
      chromeObj.runtime.setUninstallURL = function (url, callback) {
        if (typeof callback === 'function') callback()
        return Promise.resolve()
      }
    }

    if (!chromeObj.runtime.onInstalled) {
      chromeObj.runtime.onInstalled = createEventHub('extension-runtime-on-installed')
    }

    if (!chromeObj.runtime.onStartup) {
      chromeObj.runtime.onStartup = createEventHub('extension-runtime-on-startup')
    }

    var onConnectHub = createEventHub('extension-runtime-on-connect')
    var nativeOnConnect = chromeObj.runtime.onConnect
    chromeObj.runtime.onConnect = {
      addListener: function (fn) {
        onConnectHub.addListener(fn)
        if (nativeOnConnect && typeof nativeOnConnect.addListener === 'function') {
          try { nativeOnConnect.addListener(fn) } catch (e) {}
        }
      },
      removeListener: function (fn) {
        onConnectHub.removeListener(fn)
        if (nativeOnConnect && typeof nativeOnConnect.removeListener === 'function') {
          try { nativeOnConnect.removeListener(fn) } catch (e) {}
        }
      },
      hasListener: function (fn) {
        return onConnectHub.hasListener(fn) || (nativeOnConnect && nativeOnConnect.hasListener && nativeOnConnect.hasListener(fn))
      },
      hasListeners: function () {
        return onConnectHub.hasListeners() || (nativeOnConnect && nativeOnConnect.hasListeners && nativeOnConnect.hasListeners())
      },
      dispatch: function () {
        var args = Array.prototype.slice.call(arguments)
        onConnectHub.dispatch.apply(onConnectHub, args)
      }
    }

    if (ipcRenderer) {
      ipcRenderer.on('chrome-runtime-on-connect', function (evt, data) {
        if (!data || !data.portId) return
        var incomingPortListeners = new Set()
        var incomingDisconnectListeners = new Set()
        var isIncomingDisconnected = false

        var incomingPort = {
          name: data.name || '',
          sender: { id: data.extensionId || getExtensionId() },
          onMessage: {
            addListener: function (fn) { if (typeof fn === 'function') incomingPortListeners.add(fn) },
            removeListener: function (fn) { incomingPortListeners.delete(fn) },
            hasListener: function (fn) { return incomingPortListeners.has(fn) },
            hasListeners: function () { return incomingPortListeners.size > 0 }
          },
          onDisconnect: {
            addListener: function (fn) { if (typeof fn === 'function') incomingDisconnectListeners.add(fn) },
            removeListener: function (fn) { incomingDisconnectListeners.delete(fn) },
            hasListener: function (fn) { return incomingDisconnectListeners.has(fn) },
            hasListeners: function () { return incomingDisconnectListeners.size > 0 }
          },
          postMessage: function (msg) {
            if (isIncomingDisconnected) throw new Error('Attempt to use a disconnected port')
            ipcRenderer.send('extension-port-post-message', {
              portId: data.portId,
              extensionId: data.extensionId,
              message: msg
            })
          },
          disconnect: function () {
            if (isIncomingDisconnected) return
            isIncomingDisconnected = true
            ipcRenderer.send('extension-port-disconnect', { portId: data.portId, extensionId: data.extensionId })
            incomingDisconnectListeners.forEach(function (fn) { try { fn(incomingPort) } catch (e) {} })
          }
        }

        ipcRenderer.on('chrome-port-message-' + data.portId, function (mEvt, mData) {
          incomingPortListeners.forEach(function (fn) {
            try { fn(mData.message, incomingPort) } catch (err) { console.error('[ERROR] Port listener error:', err) }
          })
        })

        ipcRenderer.on('chrome-port-disconnect-' + data.portId, function () {
          if (isIncomingDisconnected) return
          isIncomingDisconnected = true
          incomingDisconnectListeners.forEach(function (fn) { try { fn(incomingPort) } catch (e) {} })
        })

        if (typeof onConnectHub.dispatch === 'function') {
          onConnectHub.dispatch(incomingPort)
        }
      })
    }

    var nativeConnect = (chromeObj.runtime.connect && typeof chromeObj.runtime.connect === 'function')
      ? chromeObj.runtime.connect.bind(chromeObj.runtime)
      : null

    function createBridgedPort (extensionId, connectInfo) {
      if (typeof extensionId === 'object' && extensionId !== null) {
        connectInfo = extensionId
        extensionId = getExtensionId()
      }
      var targetId = extensionId || getExtensionId()
      var portName = (connectInfo && connectInfo.name) || ''
      var portId = 'port-' + Math.random().toString(36).substring(2) + '-' + Date.now().toString(36)

      var portListeners = new Set()
      var disconnectListeners = new Set()
      var disconnected = false

      var port = {
        name: portName,
        sender: {
          id: getExtensionId(),
          url: (typeof location !== 'undefined' && location.href) ? location.href : ''
        },
        onMessage: {
          addListener: function (fn) { if (typeof fn === 'function') portListeners.add(fn) },
          removeListener: function (fn) { portListeners.delete(fn) },
          hasListener: function (fn) { return portListeners.has(fn) },
          hasListeners: function () { return portListeners.size > 0 }
        },
        onDisconnect: {
          addListener: function (fn) { if (typeof fn === 'function') disconnectListeners.add(fn) },
          removeListener: function (fn) { disconnectListeners.delete(fn) },
          hasListener: function (fn) { return disconnectListeners.has(fn) },
          hasListeners: function () { return disconnectListeners.size > 0 }
        },
        postMessage: function (msg) {
          if (disconnected) throw new Error('Attempt to use a disconnected port')
          if (ipcRenderer) {
            ipcRenderer.send('extension-port-post-message', {
              portId: portId,
              extensionId: targetId,
              message: msg
            })
          }
        },
        disconnect: function () {
          if (disconnected) return
          disconnected = true
          if (ipcRenderer) {
            ipcRenderer.send('extension-port-disconnect', { portId: portId, extensionId: targetId })
          }
          disconnectListeners.forEach(function (fn) { try { fn(port) } catch (e) {} })
        }
      }

      if (ipcRenderer) {
        ipcRenderer.on('chrome-port-message-' + portId, function (evt, data) {
          portListeners.forEach(function (fn) {
            try { fn(data.message, port) } catch (err) { console.error('[ERROR] Port onMessage listener threw:', err) }
          })
          if (typeof window !== 'undefined' && window.dispatchEvent) {
            try {
              window.dispatchEvent(new CustomEvent('__amni_cs_port_message_' + portId, { detail: data }))
            } catch (ceErr) {}
          }
        })
        ipcRenderer.on('chrome-port-disconnect-' + portId, function () {
          if (disconnected) return
          disconnected = true
          disconnectListeners.forEach(function (fn) { try { fn(port) } catch (e) {} })
          if (typeof window !== 'undefined' && window.dispatchEvent) {
            try {
              window.dispatchEvent(new CustomEvent('__amni_cs_port_disconnect_' + portId, { detail: { portId: portId } }))
            } catch (ceErr) {}
          }
        })
        ipcRenderer.send('extension-port-connect', {
          portId: portId,
          extensionId: targetId,
          name: portName
        })
      }

      return port
    }

    chromeObj.runtime.connect = function (extensionId, connectInfo) {
      if (nativeConnect) {
        try {
          return nativeConnect(extensionId, connectInfo)
        } catch (e) {
          console.warn('[WARN] Native chrome.runtime.connect failed, falling back to bridged port:', e)
        }
      }
      if (ipcRenderer) {
        return createBridgedPort(extensionId, connectInfo)
      }
      return createBridgedPort(extensionId, connectInfo)
    }

    // Cross-isolated-world bridge for content scripts (when running in page renderer with IPC)
    if (typeof window !== 'undefined' && window.addEventListener && ipcRenderer) {
      window.addEventListener('__amni_cs_port_connect', function (e) {
        if (!e.detail || !e.detail.portId) return
        var data = e.detail
        ipcRenderer.send('extension-port-connect', data)
        ipcRenderer.on('chrome-port-message-' + data.portId, function (mEvt, mData) {
          try {
            window.dispatchEvent(new CustomEvent('__amni_cs_port_message_' + data.portId, { detail: mData }))
          } catch (err) {}
        })
        ipcRenderer.on('chrome-port-disconnect-' + data.portId, function () {
          try {
            window.dispatchEvent(new CustomEvent('__amni_cs_port_disconnect_' + data.portId, { detail: { portId: data.portId } }))
          } catch (err) {}
        })
      })

      window.addEventListener('__amni_cs_port_post', function (e) {
        if (!e.detail || !e.detail.portId) return
        ipcRenderer.send('extension-port-post-message', e.detail)
      })

      window.addEventListener('__amni_cs_port_disconnect', function (e) {
        if (!e.detail || !e.detail.portId) return
        ipcRenderer.send('extension-port-disconnect', e.detail)
      })
    }

    var storageOnChangedHub = createEventHub('extension-storage-on-changed')
    if (ipcRenderer) {
      ipcRenderer.on('extension-storage-on-changed', function (evt, changes, area) {
        if (typeof storageOnChangedHub.dispatch === 'function') {
          storageOnChangedHub.dispatch(changes, area)
        }
      })
    }

    // Storage: Always provide working storage and redirect sync to local
    if (!chromeObj.storage) {
      var localArea = createStorageArea('local')
      chromeObj.storage = {
        local: localArea,
        sync: createSyncStorageWrapper(localArea),
        onChanged: storageOnChangedHub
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
      if (!chromeObj.storage.onChanged) {
        chromeObj.storage.onChanged = storageOnChangedHub
      }
    }

    // Context Menus: Safe stub for Electron environments
    if (!chromeObj.contextMenus) {
      chromeObj.contextMenus = {
        create: function () { return 1 },
        update: createAsyncStub(function () { return true }),
        remove: createAsyncStub(function () { return true }),
        removeAll: createAsyncStub(function () { return true }),
        onClicked: {
          addListener: function () {},
          removeListener: function () {},
          hasListener: function () { return false },
          hasListeners: function () { return false }
        }
      }
    }

    if (!chromeObj.alarms) {
      var alarmsMap = new Map()
      var alarmListeners = new Set()

      chromeObj.alarms = {
        create: function (name, alarmInfo) {
          if (typeof name === 'object' && name !== null) {
            alarmInfo = name
            name = ''
          }
          name = String(name || '')
          var delayInMinutes = (alarmInfo && alarmInfo.delayInMinutes) || (alarmInfo && alarmInfo.periodInMinutes) || 1
          var periodInMinutes = alarmInfo && alarmInfo.periodInMinutes
          var delayMs = Math.max(100, delayInMinutes * 60 * 1000)
          var scheduledTime = Date.now() + delayMs

          var alarmObj = {
            name: name,
            scheduledTime: scheduledTime,
            periodInMinutes: periodInMinutes
          }

          if (alarmsMap.has(name)) {
            var existing = alarmsMap.get(name)
            if (existing && existing.timer) {
              clearTimeout(existing.timer)
            }
          }

          function fire () {
            alarmListeners.forEach(function (listener) {
              try {
                listener(alarmObj)
              } catch (e) {
                console.error('[ERROR] onAlarm listener threw:', e)
              }
            })
            if (periodInMinutes) {
              alarmObj.scheduledTime = Date.now() + periodInMinutes * 60 * 1000
              alarmObj.timer = setTimeout(fire, Math.max(100, periodInMinutes * 60 * 1000))
            } else {
              alarmsMap.delete(name)
            }
          }

          alarmObj.timer = setTimeout(fire, delayMs)
          alarmsMap.set(name, alarmObj)
        },
        get: createAsyncStub(function (name) {
          name = String(name || '')
          var a = alarmsMap.get(name)
          return a ? { name: a.name, scheduledTime: a.scheduledTime, periodInMinutes: a.periodInMinutes } : null
        }),
        getAll: createAsyncStub(function () {
          var list = []
          alarmsMap.forEach(function (a) {
            list.push({ name: a.name, scheduledTime: a.scheduledTime, periodInMinutes: a.periodInMinutes })
          })
          return list
        }),
        clear: createAsyncStub(function (name) {
          name = String(name || '')
          if (alarmsMap.has(name)) {
            var a = alarmsMap.get(name)
            if (a && a.timer) clearTimeout(a.timer)
            alarmsMap.delete(name)
            return true
          }
          return false
        }),
        clearAll: createAsyncStub(function () {
          var had = alarmsMap.size > 0
          alarmsMap.forEach(function (a) {
            if (a && a.timer) clearTimeout(a.timer)
          })
          alarmsMap.clear()
          return had
        }),
        onAlarm: {
          addListener: function (fn) {
            if (typeof fn === 'function') alarmListeners.add(fn)
          },
          removeListener: function (fn) {
            alarmListeners.delete(fn)
          },
          hasListener: function (fn) {
            return alarmListeners.has(fn)
          },
          hasListeners: function () {
            return alarmListeners.size > 0
          }
        }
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

    if (!chromeObj.extension) {
      chromeObj.extension = {
        getURL: function (urlPath) {
          return chromeObj.runtime.getURL(urlPath)
        },
        inIncognitoContext: false
      }
    }

    if (!chromeObj.commands) {
      chromeObj.commands = {
        getAll: createAsyncStub([]),
        onCommand: createNoopEventHub()
      }
    }

    if (!chromeObj.webNavigation) {
      chromeObj.webNavigation = createWebNavigationApi()
    }

    if (!chromeObj.management) {
      chromeObj.management = createManagementApi()
    }

    if (!chromeObj.cookies) {
      chromeObj.cookies = createCookiesApi()
    }

    if (!chromeObj.i18n) {
      chromeObj.i18n = createI18nApi()
    }

    // Firefox WebExtension API Stubs for seamless Mozilla add-on compatibility
    function createAsyncStub (defaultVal) {
      return function () {
        var args = Array.prototype.slice.call(arguments)
        var cb = typeof args[args.length - 1] === 'function' ? args[args.length - 1] : null
        var val = typeof defaultVal === 'function' ? defaultVal.apply(null, args) : defaultVal
        if (cb) {
          try {
            cb(val)
          } catch (e) {}
        }
        return Promise.resolve(val)
      }
    }

    function createNoopEventHub () {
      return {
        addListener: function () {},
        removeListener: function () {},
        hasListener: function () { return false },
        hasListeners: function () { return false }
      }
    }

    var firefoxStubs = {
      contextualIdentities: {
        query: createAsyncStub([]),
        get: createAsyncStub(null),
        create: createAsyncStub(function (details) {
          return {
            cookieStoreId: 'firefox-container-' + Math.random().toString(36).substring(2, 8),
            name: (details && details.name) || 'Container',
            color: (details && details.color) || 'blue',
            icon: (details && details.icon) || 'circle'
          }
        }),
        update: createAsyncStub(function (id, details) {
          return Object.assign({ cookieStoreId: id }, details || {})
        }),
        remove: createAsyncStub(function (id) {
          return { cookieStoreId: id }
        }),
        onCreated: createNoopEventHub(),
        onRemoved: createNoopEventHub(),
        onUpdated: createNoopEventHub()
      },
      sidebarAction: {
        open: createAsyncStub(),
        close: createAsyncStub(),
        toggle: createAsyncStub(),
        isOpen: createAsyncStub(false),
        setPanel: createAsyncStub(),
        getPanel: createAsyncStub(''),
        setTitle: createAsyncStub(),
        getTitle: createAsyncStub(''),
        setIcon: createAsyncStub(),
        onClicked: createNoopEventHub()
      },
      theme: {
        getCurrent: createAsyncStub(function () { return {} }),
        update: createAsyncStub(),
        reset: createAsyncStub(),
        onUpdated: createNoopEventHub()
      },
      dns: {
        resolve: createAsyncStub(function () { return { addresses: [] } })
      },
      browserSettings: {
        allowPopupsForUserEvents: {
          get: createAsyncStub(function () { return { value: true } }),
          set: createAsyncStub()
        },
        cacheEnabled: {
          get: createAsyncStub(function () { return { value: true } }),
          set: createAsyncStub()
        },
        homepageOverride: {
          get: createAsyncStub(function () { return { value: '' } }),
          set: createAsyncStub()
        }
      },
      find: {
        find: createAsyncStub(function () { return { count: 0 } }),
        highlightResults: createAsyncStub(),
        removeHighlighting: createAsyncStub()
      },
      pkcs11: {
        isModuleInstalled: createAsyncStub(false),
        installModule: createAsyncStub(),
        uninstallModule: createAsyncStub()
      }
    }

    for (var stubKey in firefoxStubs) {
      if (Object.prototype.hasOwnProperty.call(firefoxStubs, stubKey)) {
        if (!chromeObj[stubKey]) {
          chromeObj[stubKey] = firefoxStubs[stubKey]
        }
      }
    }

    if (!chromeObj.menus && chromeObj.contextMenus) {
      chromeObj.menus = chromeObj.contextMenus
    }

    /**
     * Automatic callback-to-Promise wrapper bridging chrome.* into browser.*
     * Exposes standard W3C / Mozilla Promise-based WebExtension APIs.
     */
    function createPromiseWrapper (targetObj) {
      if (!targetObj || typeof targetObj !== 'object') {
        return targetObj
      }

      var syncMethods = new Set([
        'getURL',
        'getManifest',
        'getMessage',
        'getUILanguage',
        'connect',
        'connectNative',
        'getViews',
        'getBackgroundPage'
      ])

      var proxyCache = typeof WeakMap !== 'undefined' ? new WeakMap() : null
      var listenerMap = typeof WeakMap !== 'undefined' ? new WeakMap() : new Map()

      function wrap (obj, parentName) {
        if (!obj || typeof obj !== 'object') {
          return obj
        }
        if (proxyCache && proxyCache.has(obj)) {
          return proxyCache.get(obj)
        }

        var proxy = new Proxy(obj, {
          get: function (target, prop) {
            if (typeof prop === 'symbol') {
              return target[prop]
            }
            var value = target[prop]
            if (typeof value !== 'function') {
              return (typeof value === 'object' && value !== null)
                ? wrap(value, String(prop))
                : value
            }

            return function () {
              var args = Array.prototype.slice.call(arguments)

              // Handle addListener for message events: Firefox async listeners return a Promise
              if (prop === 'addListener' && args.length > 0 && typeof args[0] === 'function') {
                var originalListener = args[0]
                var isMessageEvent = parentName === 'onMessage' || (target && target._isMessageEvent)
                var wrappedListener = originalListener
                if (isMessageEvent) {
                  wrappedListener = function (message, sender, sendResponse) {
                    var result
                    try {
                      result = originalListener(message, sender, sendResponse)
                    } catch (err) {
                      console.error('[ERROR] Extension onMessage listener threw:', err)
                    }
                    if (result && typeof result.then === 'function') {
                      result.then(function (asyncRes) {
                        try {
                          if (typeof sendResponse === 'function') {
                            sendResponse(asyncRes)
                          }
                        } catch (e) {}
                      }, function () {
                        try {
                          if (typeof sendResponse === 'function') {
                            sendResponse(null)
                          }
                        } catch (e) {}
                      })
                      return true
                    }
                    return result
                  }
                  listenerMap.set(originalListener, wrappedListener)
                }
                var addArgs = [wrappedListener].concat(args.slice(1))
                return value.apply(target, addArgs)
              }

              if (prop === 'removeListener' && args.length > 0 && typeof args[0] === 'function') {
                var raw = listenerMap.get(args[0]) || args[0]
                var remArgs = [raw].concat(args.slice(1))
                return value.apply(target, remArgs)
              }

              if (prop === 'hasListener' && args.length > 0 && typeof args[0] === 'function') {
                var hRaw = listenerMap.get(args[0]) || args[0]
                var hasArgs = [hRaw].concat(args.slice(1))
                return value.apply(target, hasArgs)
              }

              // If caller already passed a callback or it is a known synchronous method/event
              if (
                (args.length > 0 && typeof args[args.length - 1] === 'function') ||
                prop === 'hasListeners' ||
                syncMethods.has(prop)
              ) {
                return value.apply(target, args)
              }

              // Try invoking natively without callback first: if it returns a Promise, use it directly!
              // Prevents argument count mismatch on strict native Chromium APIs that reject extra callbacks.
              try {
                var directRes = value.apply(target, args)
                if (directRes && typeof directRes.then === 'function') {
                  return directRes
                }
              } catch (invokeErr) {
                // If it threw because a callback is required (e.g. legacy Chrome MV2), fall through to callback wrapping
              }

              // Otherwise, wrap callback-style API into a Promise for Firefox browser.* compatibility
              return new Promise(function (resolve, reject) {
                try {
                  var settled = false
                  var cb = function (result) {
                    if (settled) return
                    settled = true
                    var err = (globalScope.chrome && globalScope.chrome.runtime) ? globalScope.chrome.runtime.lastError : null
                    if (err) {
                      reject(new Error(err.message || String(err)))
                    } else {
                      resolve(result)
                    }
                  }

                  var callArgs = args.concat([cb])
                  var maybePromise = value.apply(target, callArgs)

                  // If native MV3 Chrome API or polyfill also returned a Promise
                  if (maybePromise && typeof maybePromise.then === 'function') {
                    maybePromise.then(function (res) {
                      if (settled) return
                      settled = true
                      resolve(res)
                    }, function (err) {
                      if (settled) return
                      settled = true
                      reject(err)
                    })
                  }
                } catch (err) {
                  reject(err)
                }
              })
            }
          },
          has: function (target, prop) {
            return prop in target
          },
          set: function (target, prop, val) {
            target[prop] = val
            return true
          }
        })

        if (proxyCache) {
          proxyCache.set(obj, proxy)
        }
        return proxy
      }

      return wrap(targetObj, '')
    }

    // Expose globalScope.browser and alias to window / self
    if (globalScope.chrome) {
      if (!globalScope.browser) {
        globalScope.browser = createPromiseWrapper(globalScope.chrome)
      }
      if (typeof window !== 'undefined') {
        if (!window.browser) window.browser = globalScope.browser
        if (!window.chrome) window.chrome = globalScope.chrome
      }
      if (typeof self !== 'undefined') {
        if (!self.browser) self.browser = globalScope.browser
        if (!self.chrome) self.chrome = globalScope.chrome
      }
    }

    // Web Store Marketplaces Main World Compatibility Bridges
    if (typeof location !== 'undefined' && location.hostname) {
      try {
        var webFrame = electron ? electron.webFrame : null
        var isAMO = location.hostname === 'addons.mozilla.org' || location.hostname.endsWith('.mozilla.org')
        var isCWS = location.hostname === 'chromewebstore.google.com' || location.hostname === 'chrome.google.com'

        if (isAMO) {
          // Firefox Add-ons (AMO) compatibility bridge
          if (webFrame && typeof webFrame.executeJavaScript === 'function') {
            webFrame.executeJavaScript(`
              (function () {
                var fxUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0';
                try {
                  Object.defineProperty(navigator, 'userAgent', { get: function () { return fxUA; }, configurable: true });
                  Object.defineProperty(navigator, 'appVersion', { get: function () { return '5.0 (Windows)'; }, configurable: true });
                  Object.defineProperty(navigator, 'platform', { get: function () { return 'Win32'; }, configurable: true });
                  Object.defineProperty(navigator, 'oscpu', { get: function () { return 'Windows NT 10.0; Win64; x64'; }, configurable: true });
                  Object.defineProperty(navigator, 'buildID', { get: function () { return '20181001000000'; }, configurable: true });
                } catch (e) {}
                try {
                  delete navigator.userAgentData;
                  Object.defineProperty(navigator, 'userAgentData', { get: function () { return undefined; }, configurable: true });
                } catch (e) {}

                window.InstallTrigger = window.InstallTrigger || {
                  install: function (packages, callback) {
                    if (packages && typeof packages === 'object') {
                      var keys = Object.keys(packages);
                      if (keys.length > 0) {
                        var item = packages[keys[0]];
                        var url = (item && item.URL) || item;
                        if (typeof url === 'string') {
                          window.dispatchEvent(new CustomEvent('amni-install-extension-event', { detail: { url: url } }));
                        }
                      }
                    }
                    if (typeof callback === 'function') callback(null, 0);
                    return true;
                  },
                  enabled: function () { return true; },
                  updateEnabled: function () { return true; }
                };
                window.browser = window.browser || window.chrome;
              })();
            `, true).catch(function () {});
          }

          // DOM Click and Event Interception for Seamless One-Click AMO Installation
          function handleAmoInstallUrl (targetUrl, targetElement) {
            if (!targetUrl || typeof targetUrl !== 'string') return
            if (targetUrl.startsWith('//')) {
              targetUrl = 'https:' + targetUrl
            } else if (targetUrl.startsWith('/')) {
              targetUrl = location.origin + targetUrl
            }

            var originalText = ''
            if (targetElement) {
              originalText = targetElement.textContent || ''
              targetElement.textContent = 'Installing to Amni Browser...'
              targetElement.style.pointerEvents = 'none'
              targetElement.style.opacity = '0.85'
            }

            if (ipcRenderer && typeof ipcRenderer.invoke === 'function') {
              ipcRenderer.invoke('amni-install-extension-from-url', targetUrl).then(function (res) {
                if (targetElement) {
                  if (res && res.success) {
                    targetElement.textContent = 'Added to Amni Browser'
                    targetElement.style.backgroundColor = '#10b981'
                    targetElement.style.borderColor = '#10b981'
                    targetElement.style.color = '#ffffff'
                    targetElement.style.pointerEvents = 'auto'
                    targetElement.style.opacity = '1'
                  } else {
                    targetElement.textContent = originalText || 'Add to Firefox'
                    targetElement.style.pointerEvents = 'auto'
                    targetElement.style.opacity = '1'
                    alert('Installation failed: ' + ((res && res.error) || 'Unknown error'))
                  }
                }
              }).catch(function (err) {
                if (targetElement) {
                  targetElement.textContent = originalText || 'Add to Firefox'
                  targetElement.style.pointerEvents = 'auto'
                  targetElement.style.opacity = '1'
                  alert('Installation error: ' + (err.message || String(err)))
                }
              })
            }
          }

          // Listen for custom event from InstallTrigger
          window.addEventListener('amni-install-extension-event', function (e) {
            if (e && e.detail && e.detail.url) {
              handleAmoInstallUrl(e.detail.url, null)
            }
          })

          // Capture DOM clicks on any AMO install buttons or XPI links
          window.addEventListener('click', function (e) {
            var target = e.target
            if (!target) return
            var anchor = target.closest ? target.closest('a[href*="/firefox/downloads/file/"], a[href*=".xpi"], .AMOPositionedInstallButton-button, .InstallButton-button, .AMOPositionedInstallButton a') : null
            if (!anchor) {
              var btn = target.closest ? target.closest('.AMOPositionedInstallButton button, button.InstallButton-button') : null
              if (btn) {
                anchor = btn.closest ? btn.closest('.AMOPositionedInstallButton')?.querySelector('a[href*=".xpi"], a[href*="/firefox/downloads/file/"]') : null
                if (!anchor) anchor = btn
              }
            }

            if (anchor) {
              var href = anchor.getAttribute('href') || (anchor.dataset && anchor.dataset.url)
              if (!href && anchor.tagName && anchor.tagName.toLowerCase() !== 'a') {
                var candidate = anchor.closest ? anchor.closest('.AMOPositionedInstallButton')?.querySelector('a[href*=".xpi"], a[href*="/firefox/downloads/file/"]') : null
                if (candidate) href = candidate.getAttribute('href')
              }

              if (href && (href.includes('/firefox/downloads/file/') || href.includes('.xpi'))) {
                e.preventDefault()
                e.stopPropagation()
                e.stopImmediatePropagation()
                handleAmoInstallUrl(href, anchor)
              }
            }
          }, true)
        }

        if (isCWS && webFrame && typeof webFrame.executeJavaScript === 'function') {
          // Chrome Web Store compatibility bridge
          var chromeVer = (typeof process !== 'undefined' && process.versions && process.versions.chrome) || '133.0.6920.0'
          var majorVer = chromeVer.split('.')[0]
          var osStr = 'Windows NT 10.0; Win64; x64'
          var platStr = 'Windows'
          var fullUA = 'Mozilla/5.0 (' + osStr + ') AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + chromeVer + ' Safari/537.36'

          webFrame.executeJavaScript(`
            (function () {
              var cVer = ${JSON.stringify(chromeVer)};
              var mVer = ${JSON.stringify(majorVer)};
              var pStr = ${JSON.stringify(platStr)};
              var uaStr = ${JSON.stringify(fullUA)};

              try {
                Object.defineProperty(navigator, 'userAgent', { get: function () { return uaStr; }, configurable: true });
              } catch (e) {}

              try {
                var uad = {
                  brands: [
                    { brand: 'Google Chrome', version: mVer },
                    { brand: 'Chromium', version: mVer },
                    { brand: 'Not=A?Brand', version: '24' }
                  ],
                  mobile: false,
                  platform: pStr,
                  getHighEntropyValues: function (hints) {
                    var res = {
                      brands: [
                        { brand: 'Google Chrome', version: mVer },
                        { brand: 'Chromium', version: mVer },
                        { brand: 'Not=A?Brand', version: '24' }
                      ],
                      mobile: false,
                      platform: pStr
                    };
                    if (hints && hints.includes('platformVersion')) res.platformVersion = '15.0.0';
                    if (hints && hints.includes('architecture')) res.architecture = 'x86';
                    if (hints && hints.includes('bitness')) res.bitness = '64';
                    if (hints && hints.includes('model')) res.model = '';
                    if (hints && hints.includes('uaFullVersion')) res.uaFullVersion = cVer;
                    if (hints && hints.includes('fullVersionList')) {
                      res.fullVersionList = [
                        { brand: 'Google Chrome', version: cVer },
                        { brand: 'Chromium', version: cVer },
                        { brand: 'Not=A?Brand', version: '24.0.0.0' }
                      ];
                    }
                    return Promise.resolve(res);
                  }
                };
                Object.defineProperty(navigator, 'userAgentData', {
                  get: function () { return uad; },
                  configurable: true
                });
              } catch (e) {}

              window.chrome = window.chrome || {};
              window.chrome.runtime = window.chrome.runtime || {};
              window.chrome.runtime.lastError = window.chrome.runtime.lastError || null;
              if (!window.chrome.runtime.getManifest) {
                window.chrome.runtime.getManifest = function () { return Promise.resolve({}); };
              }

              window.chrome.management = window.chrome.management || {};
              if (!window.chrome.management.onInstalled) {
                window.chrome.management.onInstalled = { addListener: function () {}, removeListener: function () {} };
              }
              if (!window.chrome.management.onUninstalled) {
                window.chrome.management.onUninstalled = { addListener: function () {}, removeListener: function () {} };
              }
              if (!window.chrome.management.getAll) {
                window.chrome.management.getAll = function (cb) { if (cb) cb([]); return Promise.resolve([]); };
              }
              if (!window.chrome.management.setEnabled) {
                window.chrome.management.setEnabled = function () { return Promise.resolve(true); };
              }
              if (!window.chrome.management.uninstall) {
                window.chrome.management.uninstall = function (id, opts, cb) { if (cb) cb(); return Promise.resolve('success'); };
              }

              if (globalThis.electronWebstore) {
                window.chrome.webstorePrivate = globalThis.electronWebstore;
                if (globalThis.electronRuntime) Object.assign(window.chrome.runtime, globalThis.electronRuntime);
                if (globalThis.electronManagement) Object.assign(window.chrome.management, globalThis.electronManagement);
              }
            })();
          `, true).catch(function () {});

          // Provide direct fallback bridge for webstorePrivate if electronWebstore was not pre-injected
          if (ipcRenderer) {
            var bridgeWebstore = {
              beginInstallWithManifest3: function (details, callback) {
                return ipcRenderer.invoke('chromeWebstore.beginInstall', details).then(function (res) {
                  var outcome = (res && res.result) || 'success'
                  if (callback) callback(outcome)
                  return outcome
                })
              },
              completeInstall: function (id, callback) {
                return ipcRenderer.invoke('chromeWebstore.completeInstall', id).then(function (res) {
                  if (callback) callback(res)
                  return res
                })
              },
              getExtensionStatus: function (id, manifestJson, callback) {
                if (typeof manifestJson === 'function') {
                  callback = manifestJson
                  manifestJson = ''
                }
                return ipcRenderer.invoke('chromeWebstore.getExtensionStatus', id, manifestJson).then(function (res) {
                  var status = res || 'installable'
                  if (callback) callback(status)
                  return status
                })
              },
              getFullChromeVersion: function (callback) {
                return ipcRenderer.invoke('chromeWebstore.getFullChromeVersion').then(function (res) {
                  var info = res || { version_number: chromeVer }
                  if (callback) callback(info)
                  return info
                })
              },
              getIsLauncherEnabled: function (callback) {
                return ipcRenderer.invoke('chromeWebstore.getIsLauncherEnabled').then(function (res) {
                  var val = (res !== undefined) ? res : true
                  if (callback) callback(val)
                  return val
                })
              },
              getMV2DeprecationStatus: function (callback) {
                return ipcRenderer.invoke('chromeWebstore.getMV2DeprecationStatus').then(function (res) {
                  var status = res || 'inactive'
                  if (callback) callback(status)
                  return status
                })
              },
              getReferrerChain: function (callback) {
                return ipcRenderer.invoke('chromeWebstore.getReferrerChain').then(function (res) {
                  var chain = res || 'EgIIAA=='
                  if (callback) callback(chain)
                  return chain
                })
              },
              getStoreLogin: function (callback) {
                return ipcRenderer.invoke('chromeWebstore.getStoreLogin').then(function (res) {
                  var login = res || ''
                  if (callback) callback(login)
                  return login
                })
              },
              getWebGLStatus: function (callback) {
                return ipcRenderer.invoke('chromeWebstore.getWebGLStatus').then(function (res) {
                  var webgl = res || 'webgl_allowed'
                  if (callback) callback(webgl)
                  return webgl
                })
              },
              install: function (id, silentInstall, callback) {
                if (typeof silentInstall === 'function') {
                  callback = silentInstall
                  silentInstall = false
                }
                return ipcRenderer.invoke('chromeWebstore.install', id, silentInstall).then(function (res) {
                  var outcome = (res !== undefined) ? res : 'success'
                  if (callback) callback(outcome)
                  return outcome
                })
              },
              isInIncognitoMode: function (callback) {
                return ipcRenderer.invoke('chromeWebstore.isInIncognitoMode').then(function (res) {
                  var incog = res || false
                  if (callback) callback(incog)
                  return incog
                })
              },
              isPendingCustodianApproval: function (id, callback) {
                return ipcRenderer.invoke('chromeWebstore.isPendingCustodianApproval', id).then(function (res) {
                  var pending = res || false
                  if (callback) callback(pending)
                  return pending
                })
              },
              setStoreLogin: function (login, callback) {
                return ipcRenderer.invoke('chromeWebstore.setStoreLogin', login).then(function (res) {
                  if (callback) callback(true)
                  return true
                })
              }
            }

            try {
              var contextBridge = electron ? electron.contextBridge : null
              if (contextBridge && typeof contextBridge.exposeInMainWorld === 'function') {
                contextBridge.exposeInMainWorld('amniWebstoreFallback', bridgeWebstore)
                webFrame.executeJavaScript(`
                  (function () {
                    window.chrome = window.chrome || {};
                    window.chrome.runtime = window.chrome.runtime || {};
                    window.chrome.management = window.chrome.management || {};
                    if (!window.chrome.webstorePrivate && globalThis.amniWebstoreFallback) {
                      window.chrome.webstorePrivate = globalThis.amniWebstoreFallback;
                    }
                  })();
                `, true).catch(function () {});
              }
            } catch (bridgeErr) {}
          }
        }
      } catch (marketErr) {}
    }
  } catch (err) {
    console.warn('[WARN] Failed to attach extension polyfills:', err)
  }
})()
