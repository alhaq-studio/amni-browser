const { app, BrowserWindow, session, ipcMain } = require('electron');
const path = require('path');

app.whenReady().then(async () => {
  const ses = session.fromPartition('persist:test-full-bridge-' + Date.now());
  const extPath = 'D:\\PROJECTS\\Amni\\AmniBlur & AmniHaze\\AmniHaze-Extention';
  const bridgePath = path.resolve(__dirname, '../js/preload/extensionBridgePreload.js');

  // Register main IPC handlers
  ipcMain.on('extension-port-connect', (e, data) => {
    console.log('[MAIN IPC] extension-port-connect:', data.name, data.portId);
    const electron = require('electron');
    electron.webContents.getAllWebContents().forEach(wc => {
      if (wc !== e.sender && !wc.isDestroyed()) {
        wc.send('chrome-runtime-on-connect', data);
      }
    });
  });

  ipcMain.on('extension-port-post-message', (e, data) => {
    console.log('[MAIN IPC] extension-port-post-message:', data.portId, data.message?.type);
    const electron = require('electron');
    electron.webContents.getAllWebContents().forEach(wc => {
      if (wc !== e.sender && !wc.isDestroyed()) {
        wc.send('chrome-port-message-' + data.portId, data);
      }
    });
  });

  ipcMain.on('extension-port-disconnect', (e, data) => {
    console.log('[MAIN IPC] extension-port-disconnect:', data.portId);
    const electron = require('electron');
    electron.webContents.getAllWebContents().forEach(wc => {
      if (wc !== e.sender && !wc.isDestroyed()) {
        wc.send('chrome-port-disconnect-' + data.portId, data);
      }
    });
  });

  console.log('[TEST] Loading AmniHaze extension...');
  const ext = await ses.loadExtension(extPath, { allowFileAccess: true });
  console.log('[TEST] Extension loaded:', ext.name, ext.id);

  console.log('[TEST] Opening offscreen document with bridge preload...');
  const offscreenWin = new BrowserWindow({
    show: false,
    width: 800,
    height: 600,
    webPreferences: {
      session: ses,
      preload: bridgePath,
      nodeIntegration: false,
      contextIsolation: false,
      sandbox: false,
      backgroundThrottling: false
    }
  });

  offscreenWin.webContents.on('console-message', (e, level, msg) => {
    console.log('[OFFSCREEN]', msg);
  });

  const offscreenUrl = `chrome-extension://${ext.id}/dist/offscreen.html`;
  await offscreenWin.loadURL(offscreenUrl);

  console.log('[TEST] Waiting 4 seconds for AI model initialization...');
  await new Promise(r => setTimeout(r, 4000));

  console.log('[TEST] Opening test tab with bridge preload (contextIsolation: false)...');
  const tabWin = new BrowserWindow({
    show: false,
    webPreferences: {
      session: ses,
      preload: bridgePath,
      nodeIntegration: false,
      contextIsolation: false,
      sandbox: false
    }
  });

  tabWin.webContents.on('console-message', (e, level, msg) => {
    console.log('[TAB CONSOLE]', msg);
  });

  await tabWin.loadURL('https://example.com');

  console.log('[TEST] Executing imageDetection port test in tab...');
  const testResult = await tabWin.webContents.executeJavaScript(`
    new Promise((resolve) => {
      try {
        console.log('[TAB JS] Invoking chrome.runtime.connect...');
        const port = chrome.runtime.connect({ name: 'AmniHaze-img-det-port' });
        let resolved = false;

        port.onDisconnect.addListener(() => {
          if (!resolved) {
            resolved = true;
            resolve({ success: false, error: 'Port disconnected prematurely' });
          }
        });

        port.onMessage.addListener((msg) => {
          console.log('[TAB JS] Received reply on port:', JSON.stringify(msg));
          if (!resolved) {
            resolved = true;
            resolve({ success: true, message: msg });
          }
        });

        setTimeout(() => {
          console.log('[TAB JS] Sending imageDetection message...');
          port.postMessage({
            type: 'imageDetection',
            requestId: 77777,
            image: {
              src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
              formatSrc: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
              bx: null,
              width: 1,
              height: 1,
              pageUrl: 'https://example.com'
            }
          });
        }, 500);

        setTimeout(() => {
          if (!resolved) {
            resolved = true;
            resolve({ success: false, timeout: true });
          }
        }, 8000);
      } catch (e) {
        resolve({ success: false, error: e.message });
      }
    })
  `);

  console.log('[FINAL TEST RESULT]:', testResult);

  tabWin.close();
  offscreenWin.close();
  app.quit();
});
