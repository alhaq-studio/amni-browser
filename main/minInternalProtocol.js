const { pathToFileURL } = require('url')

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'min',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
    }
  },
  {
    scheme: 'crx',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
])

function registerBundleProtocol (ses) {
  ses.protocol.handle('min', (req) => {
    let { host, pathname } = new URL(req.url)

    if (pathname.charAt(0) === '/') {
      pathname = pathname.substring(1)
    }

    // Shorthand host normalization for internal pages
    const knownInternalPages = ['welcome', 'settings', 'blocked', 'newtab', 'error', 'prompt', 'phishing']
    if (host !== 'app') {
      if (knownInternalPages.includes(host)) {
        if (/^(css|js|dist|ext|icons|reader|node_modules)\//.test(pathname)) {
          host = 'app'
        } else {
          const subPath = pathname && pathname !== '/' ? pathname : 'index.html'
          pathname = 'pages/' + host + '/' + (subPath.startsWith('/') ? subPath.slice(1) : subPath)
          host = 'app'
        }
      } else if (host === 'pages') {
        pathname = 'pages/' + (pathname.startsWith('/') ? pathname.slice(1) : pathname)
        host = 'app'
      } else if (['css', 'js', 'dist', 'ext', 'icons', 'reader', 'node_modules'].includes(host)) {
        pathname = host + '/' + (pathname.startsWith('/') ? pathname.slice(1) : pathname)
        host = 'app'
      } else {
        return new Response('bad', {
          status: 400,
          headers: { 'content-type': 'text/html' }
        })
      }
    }

    // NB, this checks for paths that escape the bundle, e.g.
    // app://bundle/../../secret_file.txt
    const pathToServe = path.resolve(__dirname, pathname)
    const relativePath = path.relative(__dirname, pathToServe)
    const isSafe = relativePath && !relativePath.startsWith('..') && !path.isAbsolute(relativePath)

    if (!isSafe) {
      return new Response('bad', {
        status: 400,
        headers: { 'content-type': 'text/html' }
      })
    }

    return net.fetch(pathToFileURL(pathToServe).toString())
  })
}

app.on('session-created', (ses) => {
  if (ses !== session.defaultSession) {
    registerBundleProtocol(ses)
  }
})
