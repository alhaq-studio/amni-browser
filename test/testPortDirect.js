const { app, BrowserWindow, session, ipcMain } = require('electron');
const path = require('path');

app.whenReady().then(async () => {
  const ses = session.fromPartition('persist:test-port-direct-2-' + Date.now());
  const extPath = 'D:\\PROJECTS\\Amni\\AmniBlur & AmniHaze\\AmniHaze-Extention';
  const bridgePath = path.resolve(__dirname, '../js/preload/extensionBridgePreload.js');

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
    console.log('[MAIN IPC] extension-port-post-message for portId:', data.portId, data.message?.type);
    const electron = require('electron');
    electron.webContents.getAllWebContents().forEach(wc => {
      if (wc !== e.sender && !wc.isDestroyed()) {
        wc.send('chrome-port-message-' + data.portId, data);
      }
    });
  });

  ipcMain.on('extension-port-disconnect', (e, data) => {
    console.log('[MAIN IPC] extension-port-disconnect for portId:', data.portId);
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

  console.log('[TEST] Opening offscreen document...');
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

  // Hook into offscreenWin's chrome.runtime.onConnect with our bridged handler
  await offscreenWin.webContents.executeJavaScript(`
    (() => {
      const origOnConnect = chrome.runtime.onConnect;
      const listeners = new Set();
      // Listen to IPC 'chrome-runtime-on-connect'
      const { ipcRenderer } = require('electron');
      ipcRenderer.on('chrome-runtime-on-connect', (evt, data) => {
        console.log('[OFFSCREEN JS] Received chrome-runtime-on-connect for port:', data.name, data.portId);
        const incomingPortListeners = new Set();
        const incomingDisconnectListeners = new Set();
        let isDisconnected = false;

        const port = {
          name: data.name,
          sender: { id: data.extensionId },
          onMessage: {
            addListener: fn => incomingPortListeners.add(fn),
            removeListener: fn => incomingPortListeners.delete(fn)
          },
          onDisconnect: {
            addListener: fn => incomingDisconnectListeners.add(fn),
            removeListener: fn => incomingDisconnectListeners.delete(fn)
          },
          postMessage: msg => {
            if (isDisconnected) return;
            ipcRenderer.send('extension-port-post-message', {
              portId: data.portId,
              message: msg
            });
          },
          disconnect: () => {
            if (isDisconnected) return;
            isDisconnected = true;
            ipcRenderer.send('extension-port-disconnect', { portId: data.portId });
          }
        };

        ipcRenderer.on('chrome-port-message-' + data.portId, (mEvt, mData) => {
          incomingPortListeners.forEach(fn => fn(mData.message, port));
        });

        // Dispatch to all listeners that called chrome.runtime.onConnect.addListener
        listeners.forEach(fn => fn(port));
      });

      // Wrap addListener
      const origAddListener = origOnConnect.addListener.bind(origOnConnect);
      origOnConnect.addListener = function (fn) {
        listeners.add(fn);
        origAddListener(fn);
      };
      console.log('[OFFSCREEN JS] Hooked onConnect in offscreen successfully.');
    })()
  `);

  console.log('[TEST] Waiting 4 seconds for AI model initialization in offscreen window...');
  await new Promise(r => setTimeout(r, 4000));

  console.log('[TEST] Opening caller window with bridge preload...');
  const callerWin = new BrowserWindow({
    show: false,
    webPreferences: {
      session: ses,
      preload: bridgePath,
      nodeIntegration: false,
      contextIsolation: false,
      sandbox: false
    }
  });

  callerWin.webContents.on('console-message', (e, level, msg) => {
    console.log('[CALLER]', msg);
  });

  await callerWin.loadURL(`chrome-extension://${ext.id}/dist/popup/popup.html`);

  console.log('[TEST] Testing port message round-trip from caller to offscreen...');
  const testResult = await callerWin.webContents.executeJavaScript(`
    new Promise((resolve) => {
      try {
        const { ipcRenderer } = require('electron');
        const portId = 'test-port-' + Date.now();
        const portName = 'AmniHaze-img-det-port';

        console.log('[CALLER JS] Connecting bridged port:', portName, portId);
        ipcRenderer.send('extension-port-connect', {
          portId: portId,
          name: portName,
          extensionId: chrome.runtime.id
        });

        ipcRenderer.on('chrome-port-message-' + portId, (evt, data) => {
          console.log('[CALLER JS] Received reply on port:', JSON.stringify(data.message));
          resolve({ success: true, response: data.message });
        });

        // Send dummy image detection
        setTimeout(() => {
          console.log('[CALLER JS] Sending imageDetection message via IPC...');
          ipcRenderer.send('extension-port-post-message', {
            portId: portId,
            message: {
              type: 'imageDetection',
              requestId: 88888,
              image: {
                src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
                formatSrc: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
                bx: null,
                width: 1,
                height: 1,
                pageUrl: 'https://example.com'
              }
            }
          });
        }, 1000);

        setTimeout(() => {
          resolve({ success: false, timeout: true });
        }, 8000);
      } catch (e) {
        resolve({ success: false, error: e.message });
      }
    })
  `);

  console.log('[TEST RESULT]:', testResult);

  callerWin.close();
  offscreenWin.close();
  app.quit();
});
