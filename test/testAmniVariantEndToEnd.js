const { app, BrowserWindow, WebContentsView, session } = require('electron');
const path = require('path');
const fs = require('fs');

app.whenReady().then(async () => {
  const ses = session.fromPartition('persist:test-amni-variant-e2e-' + Date.now());
  const extPath = 'D:\\PROJECTS\\Amni\\AmniHaze-Extention\\build\\amni';

  console.log('[TEST] Checking build/amni exists...');
  if (!fs.existsSync(extPath)) {
    console.error('[TEST FAIL] build/amni does not exist at:', extPath);
    app.quit();
    process.exit(1);
  }

  // Require extensionManager
  const extensionManager = require('../main/extensionManager.js');
  extensionManager.session = ses;

  console.log('[TEST] Loading unpacked build/amni via extensionManager...');
  const loadResult = await extensionManager.loadExtensionPackage(extPath);
  console.log('[TEST] loadExtensionPackage result:', loadResult);

  if (!loadResult.success) {
    console.error('[TEST FAIL] Failed to load extension:', loadResult.error);
    app.quit();
    process.exit(1);
  }

  // Verify background page window was spawned
  const bgWin = extensionManager.backgroundPages.get(loadResult.id);
  console.log('[TEST] Background page window spawned:', !!bgWin);

  if (!bgWin) {
    console.error('[TEST FAIL] Background window was not spawned by extensionManager!');
    app.quit();
    process.exit(1);
  }

  bgWin.webContents.on('console-message', (e, level, msg) => {
    console.log('[BG LOG]', msg);
  });

  console.log('[TEST] Waiting for TFJS / Human AI model initialization in background window...');
  for (let i = 1; i <= 30; i++) {
    await new Promise(r => setTimeout(r, 1000));
    try {
      const ready = await bgWin.webContents.executeJavaScript('!!window.__amni_offscreen_ready');
      if (ready) {
        console.log(`[TEST] Background AI host ready at T+${i}s`);
        break;
      }
    } catch (e) {}
  }

  // Create real tab with standard viewManager webPreferences (sandbox: true, contextIsolation: true)
  console.log('[TEST] Creating WebContentsView browser tab...');
  const win = new BrowserWindow({ show: false, width: 1000, height: 800 });
  const view = new WebContentsView({
    webPreferences: {
      session: ses,
      preload: path.join(__dirname, '..', 'dist', 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });
  win.contentView.addChildView(view);
  view.setBounds({ x: 0, y: 0, width: 1000, height: 800 });

  view.webContents.on('console-message', (e, level, msg) => {
    console.log('[TAB LOG]', msg);
  });

  console.log('[TEST] Navigating tab to sample page...');
  await view.webContents.loadURL('https://example.com');

  console.log('[TEST] Injecting test image element into page DOM...');
  await view.webContents.executeJavaScript(`
    const canvas = document.createElement('canvas');
    canvas.width = 300;
    canvas.height = 300;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ff3333';
    ctx.fillRect(0, 0, 300, 300);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(60, 60, 180, 180);

    const img = document.createElement('img');
    img.id = 'e2e-test-img';
    img.src = canvas.toDataURL('image/jpeg', 0.9);
    img.width = 300;
    img.height = 300;
    document.body.appendChild(img);
  `);

  console.log('[TEST] Polling for content script detection and background processing...');
  let isProcessed = false;
  let hasStylesheet = false;
  let pageState = null;

  for (let s = 1; s <= 20; s++) {
    await new Promise(r => setTimeout(r, 1000));
    pageState = await view.webContents.executeJavaScript(`
      ({
        imgSrc: document.getElementById('e2e-test-img')?.src?.substring(0, 35) + '...',
        imgClasses: document.getElementById('e2e-test-img')?.className,
        imgDataset: Object.assign({}, document.getElementById('e2e-test-img')?.dataset),
        hasAmniStylesheet: !!document.getElementById('amngaze-stylesheet'),
        stylesheetLength: document.getElementById('amngaze-stylesheet')?.textContent?.length || 0
      })
    `);

    const status = pageState.imgDataset ? pageState.imgDataset.AmnGazestatus : 'none';
    console.log(`[T+${s}s] Status=${status}, Classes="${pageState.imgClasses}"`);

    if (status === '5PROCESSED') {
      isProcessed = true;
      hasStylesheet = pageState.hasAmniStylesheet && pageState.stylesheetLength > 0;
      console.log(`[SUCCESS] Image status transitioned to 5PROCESSED at T+${s}s!`);
      break;
    }
  }

  console.log('[TEST RESULT PAGE STATE]:', pageState);

  if (isProcessed && hasStylesheet) {
    console.log('[TEST PASS] End-to-end AmniHaze AI visual moderation verified successfully in Amni Browser!');
  } else {
    console.error('[TEST FAIL] Verification failed. Expected AmnGazestatus=5PROCESSED and hasAmniStylesheet=true.');
  }

  if (bgWin && !bgWin.isDestroyed()) bgWin.close();
  win.close();
  app.quit();

  process.exit(isProcessed && hasStylesheet ? 0 : 1);
});
