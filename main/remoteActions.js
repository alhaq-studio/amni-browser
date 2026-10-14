/*
Wraps APIs that are only available in the main process in IPC messages, so that the BrowserWindow can use them
*/

ipc.handle('startFileDrag', function (e, path) {
  app.getFileIcon(path, {}).then(function (icon) {
    e.sender.startDrag({
      file: path,
      icon: icon
    })
  })
})

function showFocusModeDialog1() {
  dialog.showMessageBox({
    type: 'info',
    buttons: [l('closeDialog')],
    message: l('isFocusMode'),
    detail: l('focusModeExplanation1') + ' ' + l('focusModeExplanation2')
  })
}

function showFocusModeDialog2() {
  dialog.showMessageBox({
    type: 'info',
    buttons: [l('closeDialog')],
    message: l('isFocusMode'),
    detail: l('focusModeExplanation2')
  })
}

ipc.handle('showFocusModeDialog2', showFocusModeDialog2)

ipc.handle('showOpenDialog', async function (e, options) {
  const result = await dialog.showOpenDialog(windows.windowFromContents(e.sender).win, options)
  return result.filePaths
})

ipc.handle('showSaveDialog', async function (e, options) {
  const result = await dialog.showSaveDialog(windows.windowFromContents(e.sender).win, options)
  return result.filePath
})

ipc.handle('addWordToSpellCheckerDictionary', function (e, word) {
  session.fromPartition('persist:webcontent').addWordToSpellCheckerDictionary(word)
})

ipc.handle('clearStorageData', function () {
  return session.fromPartition('persist:webcontent').clearStorageData()
  /* It's important not to delete data from file:// from the default partition, since that would also remove internal browser data (such as bookmarks). However, HTTP data does need to be cleared, as there can be leftover data from loading external resources in the browser UI */
    .then(function () {
      return session.defaultSession.clearStorageData({ origin: 'http://' })
    })
    .then(function () {
      return session.defaultSession.clearStorageData({ origin: 'https://' })
    })
    .then(function () {
      return session.fromPartition('persist:webcontent').clearCache()
    })
    .then(function () {
      return session.fromPartition('persist:webcontent').clearHostResolverCache()
    })
    .then(function () {
      return session.fromPartition('persist:webcontent').clearAuthCache()
    })
    .then(function () {
      return session.defaultSession.clearCache()
    })
    .then(function () {
      return session.defaultSession.clearHostResolverCache()
    })
    .then(function () {
      return session.defaultSession.clearAuthCache()
    })
})

/* window actions */

function getWindowForEvent (e) {
  const winObj = windows.windowFromContents(e.sender)
  if (winObj && winObj.win) {
    return winObj.win
  }
  if (typeof BaseWindow !== 'undefined' && BaseWindow.fromWebContents) {
    const nativeWin = BaseWindow.fromWebContents(e.sender)
    if (nativeWin) return nativeWin
  }
  return windows.getCurrent()
}

ipc.handle('minimize', function (e) {
  const win = getWindowForEvent(e)
  if (win) {
    win.minimize()
    // workaround for https://github.com/minbrowser/min/issues/1662
    e.sender.send('minimize')
  }
})

ipc.handle('maximize', function (e) {
  const win = getWindowForEvent(e)
  if (win) {
    win.maximize()
    // workaround for https://github.com/minbrowser/min/issues/1662
    e.sender.send('maximize')
  }
})

ipc.handle('unmaximize', function (e) {
  const win = getWindowForEvent(e)
  if (win) {
    win.unmaximize()
    // workaround for https://github.com/minbrowser/min/issues/1662
    e.sender.send('unmaximize')
  }
})

ipc.handle('close', function (e) {
  const win = getWindowForEvent(e)
  if (win) {
    win.close()
  }
})

ipc.handle('setFullScreen', function (e, fullScreen) {
  const win = getWindowForEvent(e)
  if (win) {
    win.setFullScreen(Boolean(fullScreen))
  }
})

ipc.handle('isMaximized', function (e) {
  const win = getWindowForEvent(e)
  return win ? win.isMaximized() : false
})

ipc.handle('isFullScreen', function (e) {
  const win = getWindowForEvent(e)
  return win ? win.isFullScreen() : false
})

//workaround for https://github.com/electron/electron/issues/38540
ipc.handle('showItemInFolder', function (e, path) {
  shell.showItemInFolder(path)
})

ipc.on('newWindow', function (e, customArgs) {
  createWindow(customArgs)
})
