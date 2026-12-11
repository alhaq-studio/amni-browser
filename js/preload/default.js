/* imports common modules */

var electron = require('electron')
var ipc = electron.ipcRenderer

var propertiesToClone = ['deltaX', 'deltaY', 'metaKey', 'ctrlKey', 'defaultPrevented', 'clientX', 'clientY']

function cloneEvent (e) {
  var obj = {}

  for (var i = 0; i < propertiesToClone.length; i++) {
    obj[propertiesToClone[i]] = e[propertiesToClone[i]]
  }
  return JSON.stringify(obj)
}

// workaround for Electron bug
setTimeout(function () {
  /* Used for swipe gestures */
  window.addEventListener('wheel', function (e) {
    ipc.send('wheel-event', cloneEvent(e))
  })

  var scrollTimeout = null

  window.addEventListener('scroll', function () {
    clearTimeout(scrollTimeout)
    scrollTimeout = setTimeout(function () {
      ipc.send('scroll-position-change', Math.round(window.scrollY))
    }, 200)
  })
}, 0)

/* Used for picture in picture item in context menu */
ipc.on('getContextMenuData', function (event, data) {
  // check for video element to show picture-in-picture menu
  var hasVideo = Array.from(document.elementsFromPoint(data.x, data.y)).some(el => el.tagName === 'VIDEO')
  ipc.send('contextMenuData', { hasVideo })
})

ipc.on('enterPictureInPicture', function (event, data) {
  var videos = Array.from(document.elementsFromPoint(data.x, data.y)).filter(el => el.tagName === 'VIDEO')
  if (videos[0]) {
    videos[0].requestPictureInPicture()
  }
})

window.addEventListener('message', function (e) {
  if (!e.origin.startsWith('min://')) {
    return
  }

  if (e.data?.message === 'showCredentialList') {
    ipc.send('showCredentialList')
  }

  if (e.data?.message === 'showUserscriptDirectory') {
    ipc.send('showUserscriptDirectory')
  }

  if (e.data?.message === 'downloadFile') {
    ipc.send('downloadFile', e.data.url)
  }

  // Extension Management API bridge for internal pages (min://settings)
  if (e.data?.message === 'extension-get-all-installed') {
    ipc.invoke('extension-get-all-installed').then(function (res) {
      window.postMessage({ message: 'extension-get-all-installed-response', extensions: res, requestId: e.data.requestId }, window.location.toString())
    }).catch(function (err) {
      window.postMessage({ message: 'extension-get-all-installed-response', error: err.message, requestId: e.data.requestId }, window.location.toString())
    })
  }

  if (e.data?.message === 'extension-load-unpacked-dialog') {
    ipc.invoke('extension-load-unpacked-dialog').then(function (res) {
      window.postMessage({ message: 'extension-load-unpacked-dialog-response', result: res, requestId: e.data.requestId }, window.location.toString())
    }).catch(function (err) {
      window.postMessage({ message: 'extension-load-unpacked-dialog-response', error: err.message, requestId: e.data.requestId }, window.location.toString())
    })
  }

  if (e.data?.message === 'extension-load-unpacked-path') {
    ipc.invoke('extension-load-unpacked-path', e.data.path).then(function (res) {
      window.postMessage({ message: 'extension-load-unpacked-path-response', result: res, requestId: e.data.requestId }, window.location.toString())
    }).catch(function (err) {
      window.postMessage({ message: 'extension-load-unpacked-path-response', error: err.message, requestId: e.data.requestId }, window.location.toString())
    })
  }

  if (e.data?.message === 'extension-unload') {
    ipc.invoke('extension-unload', e.data.extId).then(function (res) {
      window.postMessage({ message: 'extension-unload-response', result: res, requestId: e.data.requestId }, window.location.toString())
    }).catch(function (err) {
      window.postMessage({ message: 'extension-unload-response', error: err.message, requestId: e.data.requestId }, window.location.toString())
    })
  }

  if (e.data?.message === 'extension-open-options') {
    ipc.invoke('extension-open-options', e.data.extId).then(function (res) {
      window.postMessage({ message: 'extension-open-options-response', result: res, requestId: e.data.requestId }, window.location.toString())
    }).catch(function (err) {
      window.postMessage({ message: 'extension-open-options-response', error: err.message, requestId: e.data.requestId }, window.location.toString())
    })
  }
})

// Safe contextBridge bridge for min:// pages
try {
  var _electron = electron || require('electron')
  if (_electron && _electron.contextBridge && typeof window !== 'undefined' && window.location && window.location.protocol === 'min:') {
    _electron.contextBridge.exposeInMainWorld('amniExtensionsBridge', {
      getAll: function () {
        return ipc.invoke('extension-get-all-installed')
      },
      loadUnpackedDialog: function () {
        return ipc.invoke('extension-load-unpacked-dialog')
      },
      loadUnpackedPath: function (dirPath) {
        return ipc.invoke('extension-load-unpacked-path', dirPath)
      },
      loadPackageDialog: function () {
        return ipc.invoke('extension-load-package-dialog')
      },
      loadPackage: function (packagePath) {
        return ipc.invoke('extension-load-package', packagePath)
      },
      toggleEnabled: function (data) {
        return ipc.invoke('extension-toggle-enabled', data)
      },
      getMarketplaces: function () {
        return ipc.invoke('extension-get-marketplaces')
      },
      unload: function (extId) {
        return ipc.invoke('extension-unload', extId)
      },
      openOptions: function (extId) {
        return ipc.invoke('extension-open-options', extId)
      }
    })
  }
} catch (e) {}
