const { app, session, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.whenReady().then(async () => {
  const ses = session.fromPartition('persist:test-bgpage-' + Date.now());
  const extDir = path.join(app.getPath('temp'), 'dummy-bgpage-' + Date.now());
  fs.mkdirSync(extDir, { recursive: true });
  fs.writeFileSync(path.join(extDir, 'manifest.json'), JSON.stringify({
    manifest_version: 3,
    name: 'BgPage Test',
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
    console.log('[BG PAGE] loaded');
    chrome.runtime.onMessage.addListener((m, s, r) => {
      console.log('[BG PAGE RECEIVED MSG]:', m);
      r({ reply: 'pong from bg.js' });
      return true;
    });
  `);
  fs.writeFileSync(path.join(extDir, 'cs.js'), `
    console.log('[CS RUNNING]');
    chrome.runtime.sendMessage({ test: 'hello from cs' }, res => {
      console.log('[CS RECEIVED RESPONSE]:', res);
    });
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
