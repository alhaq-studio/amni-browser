const { app, session } = require('electron');
const path = require('path');
const fs = require('fs');
const assert = require('assert');

app.whenReady().then(async () => {
  try {
    console.log('[INFO] Starting AmniHaze Firefox Package Load Test...');
    const extensionManager = require('../main/extensionManager.js');

    // Initialize extensionManager with persist:webcontent session
    await extensionManager.initialize(null);

    const zipPackagePath = 'D:\\PROJECTS\\Amni\\AmniBlur & AmniHaze\\AmniHaze-Extention\\dist\\amnihaze-Firefox.zip';
    assert(fs.existsSync(zipPackagePath), 'amnihaze-Firefox.zip must exist at path');

    console.log('[INFO] Loading extension package via extensionManager.loadExtensionPackage()...');
    const loadResult = await extensionManager.loadExtensionPackage(zipPackagePath);
    console.log('[INFO] loadExtensionPackage result:', loadResult);

    assert(loadResult && loadResult.success, 'loadExtensionPackage must succeed');
    assert(loadResult.id, 'Loaded extension must have an ID');
    assert(loadResult.name && loadResult.name.includes('AmniHaze'), 'Loaded extension name must match AmniHaze');

    console.log('[PASS] Extension successfully loaded and registered:', loadResult.name, loadResult.id);

    // Verify registry
    const registryEntry = extensionManager.extensionRegistry.get(loadResult.id);
    assert(registryEntry, 'Extension must be in extensionRegistry');
    console.log('[PASS] Extension found in extensionManager.extensionRegistry');

    // Verify actions
    const allActions = extensionManager.getAllActions();
    const hazeAction = allActions.find(a => a.extensionId === loadResult.id);
    assert(hazeAction, 'Action bar must contain AmniHaze action');
    assert.strictEqual(hazeAction.title, 'AmniHaze', 'Action title must be AmniHaze');
    console.log('[PASS] AmniHaze action registered in action bar:', hazeAction.title);

    // Verify manifest normalization artifacts
    const extDir = loadResult.path || (registryEntry && registryEntry.path);
    assert(extDir, 'Extension directory path must be resolved');
    assert(fs.existsSync(path.join(extDir, 'manifest.json')), 'manifest.json must exist');
    assert(fs.existsSync(path.join(extDir, 'amni-content-bridge.js')), 'amni-content-bridge.js must be generated');
    assert(fs.existsSync(path.join(extDir, 'amni-moz-sw-bridge.js')), 'amni-moz-sw-bridge.js must be generated');
    console.log('[PASS] Generated bridge files exist in staged directory');

    const normManifest = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'));
    assert(normManifest.background.service_worker === 'amni-moz-sw-bridge.js', 'Service worker bridge must be configured');
    assert(normManifest.content_scripts[0].js.includes('amni-content-bridge.js'), 'content_scripts must include amni-content-bridge.js');
    console.log('[PASS] Manifest content_scripts and service_worker normalized correctly');

    // Wait a brief moment for background page instantiation
    await new Promise(r => setTimeout(r, 2000));

    console.log('[SUCCESS] AmniHaze Firefox extension package end-to-end verification PASSED!');
    app.quit();
  } catch (err) {
    console.error('[FAIL] Test failed with error:', err);
    process.exit(1);
  }
});
