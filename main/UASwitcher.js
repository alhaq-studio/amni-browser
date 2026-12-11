/* Use the same user agent as Chrome to improve site compatibility and increase fingerprinting resistance
see https://github.com/minbrowser/min/issues/657 for more information */

const defaultUserAgent = app.userAgentFallback
let hasCustomUserAgent = false
let newUserAgent

if (settings.get('customUserAgent')) {
  newUserAgent = settings.get('customUserAgent')
  hasCustomUserAgent = true
} else {
  newUserAgent = defaultUserAgent.replace(/Min\/\S+\s/, '').replace(/Electron\/\S+\s/, '').replace(process.versions.chrome, process.versions.chrome.split('.').map((v, idx) => (idx === 0) ? v : '0').join('.'))
}
app.userAgentFallback = newUserAgent

function getFirefoxUA () {
  const rootUAs = {
    mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:FXVERSION.0) Gecko/20100101 Firefox/FXVERSION.0',
    windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:FXVERSION.0) Gecko/20100101 Firefox/FXVERSION.0',
    linux: 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:FXVERSION.0) Gecko/20100101 Firefox/FXVERSION.0'
  }

  let rootUA
  if (process.platform === 'win32') {
    rootUA = rootUAs.windows
  } else if (process.platform === 'darwin') {
    rootUA = rootUAs.mac
  } else {
    // 'aix', 'freebsd', 'linux', 'openbsd', 'sunos'
    rootUA = rootUAs.linux
  }

  /*
  Firefox version calculation. Ensure stable modern Firefox ESR/release version (minimum 128).
  */
  const calculatedVersion = 91 + Math.floor((Date.now() - 1628553600000) / (4.1 * 7 * 24 * 60 * 60 * 1000))
  const fxVersion = Math.max(128, Math.min(133, calculatedVersion))

  return rootUA.replace(/FXVERSION/g, fxVersion)
}

/*
Google blocks signin in some cases unless a custom UA is used.
Mozilla Add-ons (AMO) requires Firefox UA and absence of Chromium Client Hints.
Chrome Web Store requires Google Chrome brand in Client Hints.
*/
function enableGoogleUASwitcher (ses) {
  ses.webRequest.onBeforeSendHeaders((details, callback) => {
    // Firefox Add-ons marketplace (AMO)
    if (details.url.includes('addons.mozilla.org') || details.url.includes('services.addons.mozilla.org')) {
      details.requestHeaders['User-Agent'] = getFirefoxUA()
      // Remove all Chromium Client Hints headers
      for (const headerKey of Object.keys(details.requestHeaders)) {
        if (/^sec-ch-ua/i.test(headerKey)) {
          delete details.requestHeaders[headerKey]
        }
      }
      callback({ cancel: false, requestHeaders: details.requestHeaders })
      return
    }

    if (!hasCustomUserAgent && details.url.includes('accounts.google.com')) {
      const url = new URL(details.url)

      if (url.hostname === 'accounts.google.com') {
        details.requestHeaders['User-Agent'] = getFirefoxUA()
        for (const headerKey of Object.keys(details.requestHeaders)) {
          if (/^sec-ch-ua/i.test(headerKey)) {
            delete details.requestHeaders[headerKey]
          }
        }
        callback({ cancel: false, requestHeaders: details.requestHeaders })
        return
      }
    }

    if (details.url.includes('chromewebstore.google.com') || details.url.includes('chrome.google.com')) {
      const fullChrome = process.versions.chrome
      const chromiumVersion = fullChrome.split('.')[0]
      const osString = process.platform === 'win32'
        ? 'Windows NT 10.0; Win64; x64'
        : (process.platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15_7' : 'X11; Linux x86_64')
      const platformString = process.platform === 'win32' ? '"Windows"' : (process.platform === 'darwin' ? '"macOS"' : '"Linux"')

      // Clean any uppercase or existing client hints to prevent duplicate HTTP/2 headers
      for (const key of Object.keys(details.requestHeaders)) {
        if (/^sec-ch-ua/i.test(key)) {
          delete details.requestHeaders[key]
        }
      }

      details.requestHeaders['User-Agent'] = `Mozilla/5.0 (${osString}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${fullChrome} Safari/537.36`
      details.requestHeaders['sec-ch-ua'] = `"Google Chrome";v="${chromiumVersion}", "Chromium";v="${chromiumVersion}", "Not=A?Brand";v="24"`
      details.requestHeaders['sec-ch-ua-mobile'] = '?0'
      details.requestHeaders['sec-ch-ua-platform'] = platformString
      details.requestHeaders['sec-ch-ua-full-version-list'] = `"Google Chrome";v="${fullChrome}", "Chromium";v="${fullChrome}", "Not=A?Brand";v="24.0.0.0"`
      callback({ cancel: false, requestHeaders: details.requestHeaders })
      return
    }

    const chromiumVersion = process.versions.chrome.split('.')[0]
    details.requestHeaders['SEC-CH-UA'] = `"Chromium";v="${chromiumVersion}", " Not A;Brand";v="99"`
    details.requestHeaders['SEC-CH-UA-MOBILE'] = '?0'

    callback({ cancel: false, requestHeaders: details.requestHeaders })
  })
}

app.once('ready', function () {
  enableGoogleUASwitcher(session.defaultSession)
})

app.on('session-created', enableGoogleUASwitcher)
