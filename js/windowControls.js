var settings = require('util/settings/settings.js')

function initialize () {
  if (settings.get('useSeparateTitlebar') === true) {
    document.body.classList.add('separate-titlebar')
  }

  var windowIsMaximized = false
  var windowIsFullscreen = false

  var captionMinimize =
    document.querySelector('.windows-caption-buttons .caption-minimise, body.linux .titlebar-linux .caption-minimise')

  var captionMaximize =
    document.querySelector('.windows-caption-buttons .caption-maximize, body.linux .titlebar-linux .caption-maximize')

  var captionRestore =
    document.querySelector('.windows-caption-buttons .caption-restore, body.linux .titlebar-linux .caption-restore')

  var captionClose =
    document.querySelector('.windows-caption-buttons .caption-close, body.linux .titlebar-linux .caption-close')

  var linuxClose = document.querySelector('#linux-control-buttons #close-button')
  var linuxMinimize = document.querySelector('#linux-control-buttons #minimize-button')
  var linuxMaximize = document.querySelector('#linux-control-buttons #maximize-button')

  function updateCaptionButtons () {
    if (window.platformType === 'windows') {
      if (windowIsMaximized || windowIsFullscreen) {
        if (captionMaximize) captionMaximize.hidden = true
        if (captionRestore) captionRestore.hidden = false
      } else {
        if (captionMaximize) captionMaximize.hidden = false
        if (captionRestore) captionRestore.hidden = true
      }
    }
  }

  function syncWindowState () {
    if (window.platformType === 'windows') {
      ipc.invoke('isMaximized').then(function (isMax) {
        if (windowIsMaximized !== isMax) {
          windowIsMaximized = Boolean(isMax)
          document.body.classList.toggle('maximized', windowIsMaximized)
          updateCaptionButtons()
        }
      }).catch(function () {})

      ipc.invoke('isFullScreen').then(function (isFS) {
        if (windowIsFullscreen !== isFS) {
          windowIsFullscreen = Boolean(isFS)
          document.body.classList.toggle('fullscreen', windowIsFullscreen)
          updateCaptionButtons()
        }
      }).catch(function () {})
    }
  }

  if (window.platformType === 'windows') {
    updateCaptionButtons()
    syncWindowState()

    window.addEventListener('resize', syncWindowState)

    var switchTaskBtn = document.getElementById('switch-task-button')
    if (switchTaskBtn) {
      switchTaskBtn.addEventListener('mousedown', function (e) {
        e.stopPropagation()
      })
      switchTaskBtn.addEventListener('pointerdown', function (e) {
        e.stopPropagation()
      })
    }

    function setupCaptionBtn (btn, action) {
      if (!btn) return
      btn.addEventListener('mousedown', function (e) {
        e.stopPropagation()
      })
      btn.addEventListener('pointerdown', function (e) {
        e.stopPropagation()
      })
      btn.addEventListener('click', function (e) {
        e.preventDefault()
        e.stopPropagation()
        action()
      })
    }

    setupCaptionBtn(captionMinimize, function () {
      ipc.invoke('minimize')
    })

    setupCaptionBtn(captionMaximize, function () {
      ipc.invoke('maximize')
    })

    setupCaptionBtn(captionRestore, function () {
      if (windowIsFullscreen) {
        ipc.invoke('setFullScreen', false)
      } else {
        ipc.invoke('unmaximize')
      }
    })

    setupCaptionBtn(captionClose, function () {
      ipc.invoke('close')
    })

    // Double click to maximize/restore on draggable header regions
    function handleDblClick (e) {
      if (e.target.closest('#tabs-inner, .windows-caption-buttons, #nav-action-bar, .navbar-action-button, .url-bar-box, #switch-task-button, #add-tab-button')) {
        return
      }
      if (windowIsFullscreen) {
        ipc.invoke('setFullScreen', false)
      } else if (windowIsMaximized) {
        ipc.invoke('unmaximize')
      } else {
        ipc.invoke('maximize')
      }
    }

    var dragArea = document.querySelector('.window-drag-area')
    var tabTier = document.querySelector('.tab-strip-tier')
    if (dragArea) {
      dragArea.addEventListener('dblclick', handleDblClick)
    }
    if (tabTier) {
      tabTier.addEventListener('dblclick', handleDblClick)
    }
  }

  ipc.on('maximize', function (e) {
    windowIsMaximized = true
    document.body.classList.add('maximized')
    updateCaptionButtons()
  })

  ipc.on('unmaximize', function (e) {
    windowIsMaximized = false
    document.body.classList.remove('maximized')
    updateCaptionButtons()
  })

  ipc.on('restore', function (e) {
    syncWindowState()
  })

  ipc.on('enter-full-screen', function (e) {
    windowIsFullscreen = true
    document.body.classList.add('fullscreen')
    updateCaptionButtons()
  })

  ipc.on('leave-full-screen', function (e) {
    windowIsFullscreen = false
    document.body.classList.remove('fullscreen')
    updateCaptionButtons()
  })

  if (window.platformType === 'linux') {
    if (linuxClose) {
      linuxClose.addEventListener('click', function (e) {
        ipc.invoke('close')
      })
    }
    if (linuxMaximize) {
      linuxMaximize.addEventListener('click', function (e) {
        if (windowIsFullscreen) {
          ipc.invoke('setFullScreen', false)
        } else if (windowIsMaximized) {
          ipc.invoke('unmaximize')
        } else {
          ipc.invoke('maximize')
        }
      })
    }
    if (linuxMinimize) {
      linuxMinimize.addEventListener('click', function (e) {
        ipc.invoke('minimize')
      })
    }
  }
}

module.exports = { initialize }
