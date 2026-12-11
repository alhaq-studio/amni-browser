const path = require('path')
const fs = require('fs')

const outFile = path.resolve(__dirname, '../main.build.js')

const modules = [
  'dist/localization.build.js',
  'main/windowManagement.js',
  'js/util/keyMap.js',
  'main/menu.js',
  'main/touchbar.js',
  'main/registryConfig.js',
  'js/util/settings/settingsMain.js',
  'main/main.js',
  'main/minInternalProtocol.js',
  'main/amniBlocker.js',
  'main/extensionManager.js',
  'main/filtering.js',
  'main/viewManager.js',
  'main/download.js',
  'main/UASwitcher.js',
  'main/permissionManager.js',
  'main/prompt.js',
  'main/remoteMenu.js',
  'main/remoteActions.js',
  'main/keychainService.js',
  'js/util/proxy.js',
  'main/themeMain.js'
]

function buildMain () {
  // build localization support first, since it is included in the bundle
  require('./buildLocalization.js')()

  /* concatenate modules */
  let output = ''
  modules.forEach(function (script) {
    output += fs.readFileSync(path.resolve(__dirname, '../', script)) + ';\n'
  })

  fs.writeFileSync(outFile, output, 'utf-8')

  // Ensure chrome-web-store preload scripts are synced to dist and root
  try {
    const cwsPreloadSrc = path.resolve(__dirname, '../node_modules/electron-chrome-web-store/dist/chrome-web-store.preload.js')
    if (fs.existsSync(cwsPreloadSrc)) {
      fs.copyFileSync(cwsPreloadSrc, path.resolve(__dirname, '../dist/chrome-web-store.preload.js'))
      fs.copyFileSync(cwsPreloadSrc, path.resolve(__dirname, '../chrome-web-store.preload.js'))
    }
  } catch (cwsSyncErr) {
    console.warn('[WARN] Failed to sync chrome-web-store preload script:', cwsSyncErr)
  }
}

if (module.parent) {
  module.exports = buildMain
} else {
  buildMain()
}
