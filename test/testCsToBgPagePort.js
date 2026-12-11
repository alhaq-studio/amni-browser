const { app, session, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.whenReady().then(async () => {
  const ses = session.fromPartition('persist:test-bgpage-port-' + Date.now());
  const extDir = path.join(app.getPath('temp'), 'dummy-bgpage-port-' + Date.now());
  fs.mkdirSync(extDir, { recursive: true });
  fs.writeFileSync(path.join(extDir, 'manifest.json'), JSON.stringify({
    manifest_version: 3,
    name: 'BgPage Port Test',
    version: '1.0',
    background: { service_worker: 'sw.js' },
    content_scripts: [{
      matches: ['<all_urls>'],
      js: ['cs.js'],
      run_at: 'document_start'
    }],
    web_accessible_resources: [{
      resources: ['bg.html', 'bg.js'],
      matches: ['<all_urls>']
    }]
  }));
  fs.writeFileSync(path.join(extDir, 'sw.js'), `// SW`);
  fs.writeFileSync(path.join(extDir, 'bg.html'), `
    <!DOCTYPE html>
    <html>
    <body>
      <script src="bg.js"></script>
    </body>
    </html>
  `);
  fs.writeFileSync(path.join(extDir, 'bg.js'), `
    console.log('[BG PAGE] loaded, setting onConnect');
    chrome.runtime.onConnect.addListener((port) => {
      console.log('[BG PAGE RECEIVED CONNECT]:', port.name);
      port.onMessage.addListener((msg) => {
        console.log('[BG PAGE PORT MSG]:', msg);
        port.postMessage({ reply: 'pong from bg.js port' });
      });
    });
  `);
  fs.writeFileSync(path.join(extDir, 'cs.js'), `
    console.log('[CS RUNNING]');
    try {
      const port = chrome.runtime.connect({ name: 'my-bg-port' });
      port.onMessage.addListener(msg => {
        console.log('[CS PORT RECEIVED]:', msg);
      });
      port.onDisconnect.addListener(() => {
        console.log('[CS PORT DISCONNECTED]:', chrome.runtime.lastError?.message);
      });
      port.postMessage({ ping: 'from cs port' });
    } catch (e) {
      console.error('[CS PORT ERROR]:', e);
    }
  `);

  const ext = await ses.loadExtension(extDir);

  const bgWin = new BrowserWindow({
    show: false,
    webPreferences: {
      session: ses,
      nodeIntegration: false,
      contextIsolation: false
    }
  });
  bgWin.webContents.on('console-message', (e, l, m) => console.log('[BG WIN CONSOLE]', m));
  await bgWin.loadURL(`chrome-extension://${ext.id}/bg.html`);

  const tabWin = new BrowserWindow({
    show: false,
    webPreferences: {
      session: ses,
      contextIsolation: true
    }
  });
  tabWin.webContents.on('console-message', (e, l, m) => console.log('[TAB WIN CONSOLE]', m));
  await tabWin.loadURL('https://example.com');

  await new Promise(r => setTimeout(r, 2000));
  tabWin.close();
  bgWin.close();
  app.quit();
});
