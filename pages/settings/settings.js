document.title = l('settingsPreferencesHeading') + ' | Min'

var contentTypeBlockingContainer = document.getElementById('content-type-blocking')
var banner = document.getElementById('restart-required-banner')
var siteThemeCheckbox = document.getElementById('checkbox-site-theme')
var showDividerCheckbox = document.getElementById('checkbox-show-divider')
var userscriptsCheckbox = document.getElementById('checkbox-userscripts')
var userscriptsShowDirectorySection = document.getElementById('userscripts-show-directory')
var separateTitlebarCheckbox = document.getElementById('checkbox-separate-titlebar')
var openTabsInForegroundCheckbox = document.getElementById('checkbox-open-tabs-in-foreground')
var autoPlayCheckbox = document.getElementById('checkbox-enable-autoplay')
var userAgentCheckbox = document.getElementById('checkbox-user-agent')
var userAgentInput = document.getElementById('input-user-agent')

function showRestartRequiredBanner () {
  banner.hidden = false
  settings.set('restartNow', true)
}
settings.get('restartNow', (value) => {
  if (value === true) {
    showRestartRequiredBanner()
  }
})

/* content blocking settings */

var trackingLevelContainer = document.getElementById('tracking-level-container')
var trackingLevelOptions = Array.from(trackingLevelContainer.querySelectorAll('input[name=blockingLevel]'))
var blockingExceptionsContainer = document.getElementById('content-blocking-information')
var blockingExceptionsInput = document.getElementById('content-blocking-exceptions')
var blockedRequestCount = document.querySelector('#content-blocking-blocked-requests strong')

settings.listen('filteringBlockedCount', function (value) {
  var count = value || 0
  var valueStr
  if (count > 50000) {
    valueStr = new Intl.NumberFormat(navigator.locale, { notation: 'compact', maximumSignificantDigits: 4 }).format(count)
  } else {
    valueStr = new Intl.NumberFormat().format(count)
  }
  blockedRequestCount.textContent = valueStr
})

function updateBlockingLevelUI (level) {
  var radio = trackingLevelOptions[level]
  radio.checked = true

  if (level === 0) {
    blockingExceptionsContainer.hidden = true
  } else {
    blockingExceptionsContainer.hidden = false
    radio.parentNode.appendChild(blockingExceptionsContainer)
  }

  if (document.querySelector('#tracking-level-container .setting-option.selected')) {
    document.querySelector('#tracking-level-container .setting-option.selected').classList.remove('selected')
  }
  radio.parentNode.classList.add('selected')
}

function changeBlockingLevelSetting (level) {
  settings.get('filtering', function (value) {
    if (!value) {
      value = {}
    }
    value.blockingLevel = level
    settings.set('filtering', value)
    updateBlockingLevelUI(level)
  })
}

function setExceptionInputSize () {
  blockingExceptionsInput.style.height = (blockingExceptionsInput.scrollHeight + 2) + 'px'
}

settings.get('filtering', function (value) {
  // migrate from old settings (<v1.9.0)
  if (value && typeof value.trackers === 'boolean') {
    if (value.trackers === true) {
      value.blockingLevel = 2
    } else if (value.trackers === false) {
      value.blockingLevel = 0
    }
    delete value.trackers
    settings.set('filtering', value)
  }

  if (value && value.blockingLevel !== undefined) {
    updateBlockingLevelUI(value.blockingLevel)
  } else {
    updateBlockingLevelUI(1)
  }

  if (value && value.exceptionDomains && value.exceptionDomains.length > 0) {
    blockingExceptionsInput.value = value.exceptionDomains.join(', ') + ', '
    setExceptionInputSize()
  }
})

trackingLevelOptions.forEach(function (item, idx) {
  item.addEventListener('change', function () {
    changeBlockingLevelSetting(idx)
  })
})

blockingExceptionsInput.addEventListener('input', function () {
  setExceptionInputSize()

  // remove protocols because of https://github.com/minbrowser/min/issues/1428
  var newValue = this.value.split(',').map(i => i.trim().replace('http://', '').replace('https://', '')).filter(i => !!i)

  settings.get('filtering', function (value) {
    if (!value) {
      value = {}
    }
    value.exceptionDomains = newValue
    settings.set('filtering', value)
  })
})

/* content type settings */

var contentTypes = {
  // humanReadableName: contentType
  scripts: 'script',
  images: 'image'
}

// used for showing localized strings
var contentTypeSettingNames = {
  scripts: 'settingsBlockScriptsToggle',
  images: 'settingsBlockImagesToggle'
}

for (var contentType in contentTypes) {
  (function (contentType) {
    settings.get('filtering', function (value) {
      // create the settings section for blocking each content type

      var section = document.createElement('div')
      section.classList.add('setting-section')

      var id = 'checkbox-block-' + contentTypes[contentType]

      var checkbox = document.createElement('input')
      checkbox.type = 'checkbox'
      checkbox.id = id

      if (value && value.contentTypes) {
        checkbox.checked = value.contentTypes.indexOf(contentTypes[contentType]) != -1
      }

      var label = document.createElement('label')
      label.setAttribute('for', id)
      label.textContent = l(contentTypeSettingNames[contentType])

      section.appendChild(checkbox)
      section.appendChild(label)

      contentTypeBlockingContainer.appendChild(section)

      checkbox.addEventListener('change', function (e) {
        settings.get('filtering', function (value) {
          if (!value) {
            value = {}
          }
          if (!value.contentTypes) {
            value.contentTypes = []
          }

          if (e.target.checked) { // add the item to the array
            value.contentTypes.push(contentTypes[contentType])
          } else { // remove the item from the array
            var idx = value.contentTypes.indexOf(contentTypes[contentType])
            value.contentTypes.splice(idx, 1)
          }

          settings.set('filtering', value)
        })
      })
    })
  })(contentType)
}

/* browser layout mode setting */
var layoutCards = Array.from(document.querySelectorAll('.settings-layout-card'))
var layoutModeStandard = document.getElementById('layout-mode-standard')
var layoutModeIslamic = document.getElementById('layout-mode-islamic')
var layoutModeMinimalist = document.getElementById('layout-mode-minimalist')

function selectLayoutMode (mode) {
  var activeMode = mode || 'standard'
  layoutCards.forEach(function (card) {
    if (card.getAttribute('data-mode') === activeMode) {
      card.classList.add('selected')
      card.setAttribute('aria-checked', 'true')
    } else {
      card.classList.remove('selected')
      card.setAttribute('aria-checked', 'false')
    }
  })
  if (layoutModeStandard) layoutModeStandard.checked = (activeMode === 'standard')
  if (layoutModeIslamic) layoutModeIslamic.checked = (activeMode === 'islamic')
  if (layoutModeMinimalist) layoutModeMinimalist.checked = (activeMode === 'minimalist')
}

settings.get('uiLayoutMode', function (value) {
  selectLayoutMode(value || 'standard')
})

layoutCards.forEach(function (card) {
  card.addEventListener('click', function () {
    var mode = card.getAttribute('data-mode')
    selectLayoutMode(mode)
    settings.set('uiLayoutMode', mode)
  })

  card.addEventListener('keydown', function (e) {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      card.click()
    }
  })
})

/* dark mode setting */
var darkModeNever = document.getElementById('dark-mode-never')
var darkModeNight = document.getElementById('dark-mode-night')
var darkModeAlways = document.getElementById('dark-mode-always')
var darkModeSystem = document.getElementById('dark-mode-system')

// -1 - off ; 0 - auto ; 1 - on
settings.get('darkMode', function (value) {
  darkModeNever.checked = (value === -1)
  darkModeNight.checked = (value === 0)
  darkModeAlways.checked = (value === 1 || value === true)
  darkModeSystem.checked = (value === 2 || value === undefined || value === false)
})

darkModeNever.addEventListener('change', function (e) {
  if (this.checked) {
    settings.set('darkMode', -1)
  }
})
darkModeNight.addEventListener('change', function (e) {
  if (this.checked) {
    settings.set('darkMode', 0)
  }
})
darkModeAlways.addEventListener('change', function (e) {
  if (this.checked) {
    settings.set('darkMode', 1)
  }
})
darkModeSystem.addEventListener('change', function (e) {
  if (this.checked) {
    settings.set('darkMode', 2)
  }
})

/* site theme setting */

settings.get('siteTheme', function (value) {
  if (value === true || value === undefined) {
    siteThemeCheckbox.checked = true
  } else {
    siteThemeCheckbox.checked = false
  }
})

siteThemeCheckbox.addEventListener('change', function (e) {
  settings.set('siteTheme', this.checked)
})

/* startup settings */

var startupSettingInput = document.getElementById('startup-options')

settings.get('startupTabOption', function(value = 2) {
  startupSettingInput.value = value
})

startupSettingInput.addEventListener('change', function() {
  settings.set('startupTabOption', parseInt(this.value))
})

/* new window settings */

var newWindowSettingInput = document.getElementById('new-window-options')

settings.get('newWindowOption', function(value = 1) {
  newWindowSettingInput.value = value
})

newWindowSettingInput.addEventListener('change', function() {
  settings.set('newWindowOption', parseInt(this.value))
})

/* userscripts setting */

settings.get('userscriptsEnabled', function (value) {
  if (value === true) {
    userscriptsCheckbox.checked = true
    userscriptsShowDirectorySection.hidden = false
  }
})

userscriptsCheckbox.addEventListener('change', function (e) {
  settings.set('userscriptsEnabled', this.checked)
  userscriptsShowDirectorySection.hidden = !this.checked
})

userscriptsShowDirectorySection.getElementsByTagName('a')[0].addEventListener('click', function() {
  postMessage({ message: 'showUserscriptDirectory' })
})

/* show divider between tabs setting */

settings.get('showDividerBetweenTabs', function (value) {
  if (value === true) {
    showDividerCheckbox.checked = true
  }
})

showDividerCheckbox.addEventListener('change', function (e) {
  settings.set('showDividerBetweenTabs', this.checked)
})

/* language setting*/

var languagePicker = document.getElementById('setting-language-picker')

for (var language in languages) { //from localization.build.js
  var item = document.createElement('option')
  item.textContent = languages[language].name
  item.value = languages[language].identifier
  languagePicker.appendChild(item)
}

languagePicker.value = getCurrentLanguage()

languagePicker.addEventListener('change', function () {
  settings.set('userSelectedLanguage', this.value)
  showRestartRequiredBanner()
})

/* separate titlebar setting */

settings.get('useSeparateTitlebar', function (value) {
  if (value === true) {
    separateTitlebarCheckbox.checked = true
  }
})

separateTitlebarCheckbox.addEventListener('change', function (e) {
  settings.set('useSeparateTitlebar', this.checked)
  showRestartRequiredBanner()
})

/* tabs in foreground setting */

settings.get('openTabsInForeground', function (value) {
  if (value === true) {
    openTabsInForegroundCheckbox.checked = true
  }
})

openTabsInForegroundCheckbox.addEventListener('change', function (e) {
  settings.set('openTabsInForeground', this.checked)
})

/* media autoplay setting */

settings.get('enableAutoplay', function (value) {
  autoPlayCheckbox.checked = value
})

autoPlayCheckbox.addEventListener('change', function (e) {
  settings.set('enableAutoplay', this.checked)
})

/* user agent settting */

settings.get('customUserAgent', function (value) {
  if (value) {
    userAgentCheckbox.checked = true
    userAgentInput.style.visibility = 'visible'
    userAgentInput.value = value
  }
})

userAgentCheckbox.addEventListener('change', function (e) {
  if (this.checked) {
    userAgentInput.style.visibility = 'visible'
  } else {
    settings.set('customUserAgent', null)
    userAgentInput.style.visibility = 'hidden'
    showRestartRequiredBanner()
  }
})

userAgentInput.addEventListener('input', function (e) {
  const value = this.value.slice(0, 200)
  if (value !== this.value) {
    this.value = value
  }
  if (value) {
    settings.set('customUserAgent', value)
  } else {
    settings.set('customUserAgent', null)
  }
  showRestartRequiredBanner()
})

/* update notifications setting */

var updateNotificationsCheckbox = document.getElementById('checkbox-update-notifications')

settings.get('updateNotificationsEnabled', function (value) {
  if (value === false) {
    updateNotificationsCheckbox.checked = false
  } else {
    updateNotificationsCheckbox.checked = true
  }
})

updateNotificationsCheckbox.addEventListener('change', function (e) {
  settings.set('updateNotificationsEnabled', this.checked)
})

/* usage statistics setting */

var usageStatisticsCheckbox = document.getElementById('checkbox-usage-statistics')

settings.get('collectUsageStats', function (value) {
  if (value === false) {
    usageStatisticsCheckbox.checked = false
  } else {
    usageStatisticsCheckbox.checked = true
  }
})

usageStatisticsCheckbox.addEventListener('change', function (e) {
  settings.set('collectUsageStats', this.checked)
})

/* default search engine setting */

var searchEngineDropdown = document.getElementById('default-search-engine')
var searchEngineInput = document.getElementById('custom-search-engine')

searchEngineInput.setAttribute('placeholder', l('customSearchEngineDescription'))

settings.onLoad(function () {
  if (currentSearchEngine.custom) {
    searchEngineInput.hidden = false
    searchEngineInput.value = currentSearchEngine.searchURL
  }

  for (var searchEngine in searchEngines) {
    var item = document.createElement('option')
    item.textContent = searchEngines[searchEngine].name

    if (searchEngines[searchEngine].name == currentSearchEngine.name) {
      item.setAttribute('selected', 'true')
    }

    searchEngineDropdown.appendChild(item)
  }

  // add custom option
  item = document.createElement('option')
  item.textContent = 'custom'
  if (currentSearchEngine.custom) {
    item.setAttribute('selected', 'true')
  }
  searchEngineDropdown.appendChild(item)
})

searchEngineDropdown.addEventListener('change', function (e) {
  if (this.value === 'custom') {
    searchEngineInput.hidden = false
  } else {
    searchEngineInput.hidden = true
    settings.set('searchEngine', { name: this.value })
  }
})

searchEngineInput.addEventListener('input', function (e) {
  settings.set('searchEngine', { url: this.value })
})

/* key map settings */

settings.get('keyMap', function (keyMapSettings) {
  var keyMap = userKeyMap(keyMapSettings)

  var keyMapList = document.getElementById('key-map-list')

  Object.keys(keyMap).forEach(function (action) {
    var li = createKeyMapListItem(action, keyMap)
    keyMapList.appendChild(li)
  })
})

function formatCamelCase (text) {
  var result = text.replace(/([a-z])([A-Z])/g, '$1 $2')
  return result.charAt(0).toUpperCase() + result.slice(1)
}

function createKeyMapListItem (action, keyMap) {
  var li = document.createElement('li')
  var label = document.createElement('label')
  var input = document.createElement('input')
  label.innerText = formatCamelCase(action)
  label.htmlFor = action

  input.type = 'text'
  input.id = input.name = action
  input.value = formatKeyValue(keyMap[action])
  input.addEventListener('input', onKeyMapChange)

  li.appendChild(label)
  li.appendChild(input)

  return li
}

function formatKeyValue (value) {
  // multiple shortcuts should be separated by commas
  if (value instanceof Array) {
    value = value.join(', ')
  }
  // use either command or ctrl depending on the platform
  if (navigator.platform === 'MacIntel') {
    value = value.replace(/\bmod\b/g, 'command')
  } else {
    value = value.replace(/\bmod\b/g, 'ctrl')
    value = value.replace(/\boption\b/g, 'alt')
  }
  if (navigator.platform === 'Win32') {
    value = value.replace(/\bsuper\b/g, 'win')
  }
  return value
}

function parseKeyInput (input) {
  // input may be a single mapping or multiple mappings comma separated.
  var parsed = input.toLowerCase().split(',')
  parsed = parsed.map(function (e) { return e.trim() })
  // Remove empty
  parsed = parsed.filter(Boolean)
  // convert key names back to generic equivalents
  parsed = parsed.map(function (e) {
    if (navigator.platform === 'MacIntel') {
      e = e.replace(/\b(command)|(cmd)\b/g, 'mod')
    } else {
      e = e.replace(/\b(control)|(ctrl)\b/g, 'mod')
      e = e.replace(/\balt\b/g, 'option')
      e = e.replace(/\bwin\b/g, 'super')
    }
    return e
  })
  return parsed.length > 1 ? parsed : parsed[0]
}

function onKeyMapChange (e) {
  var action = this.name
  var newValue = this.value

  settings.get('keyMap', function (keyMapSettings) {
    if (!keyMapSettings) {
      keyMapSettings = {}
    }

    keyMapSettings[action] = parseKeyInput(newValue)
    settings.set('keyMap', keyMapSettings)
    showRestartRequiredBanner()
  })
}

/* Password auto-fill settings  */

var passwordManagersDropdown = document.getElementById('selected-password-manager')
for (var manager in passwordManagers) {
  var item = document.createElement('option')
  item.textContent = passwordManagers[manager].name
  passwordManagersDropdown.appendChild(item)
}

settings.listen('passwordManager', function (value) {
  passwordManagersDropdown.value = currentPasswordManager.name
})

passwordManagersDropdown.addEventListener('change', function (e) {
  if (this.value === 'none') {
    settings.set('passwordManager', { name: 'none' })
  } else {
    settings.set('passwordManager', { name: this.value })
  }
})

var keychainViewLink = document.getElementById('keychain-view-link')

keychainViewLink.addEventListener('click', function () {
  postMessage({ message: 'showCredentialList' })
})

settings.listen('passwordManager', function (value) {
  keychainViewLink.hidden = !(currentPasswordManager.name === 'Built-in password manager')
})

/* proxy settings */

const proxyTypeInput = document.getElementById('selected-proxy-type')
const proxyInputs = Array.from(document.querySelectorAll('#proxy-settings-container input'))

const toggleProxyOptions = proxyType => {
  document.getElementById('manual-proxy-section').hidden = proxyType != 1
  document.getElementById('pac-option').hidden = proxyType != 2
}

const setProxy = (key, value) => {
  settings.get('proxy', (proxy = {}) => {
    proxy[key] = value
    settings.set('proxy', proxy)
  })
}

settings.get('proxy', (proxy = {}) => {
  toggleProxyOptions(proxy.type)

  proxyTypeInput.options.selectedIndex = proxy.type || 0
  proxyInputs.forEach(item => item.value = proxy[item.name] || '')
})

proxyTypeInput.addEventListener('change', e => {
  const proxyType = e.target.options.selectedIndex
  setProxy('type', proxyType)
  toggleProxyOptions(proxyType)
})

proxyInputs.forEach(item => item.addEventListener('change', e => setProxy(e.target.name, e.target.value)))

settings.get('customBangs', (value) => {
  const bangslist = document.getElementById('custom-bangs')

  if (value) {
    value.forEach(function (bang) {
      bangslist.appendChild(createBang(bang.phrase, bang.snippet, bang.redirect))
    })
  }
})

document.getElementById('add-custom-bang').addEventListener('click', function () {
  const bangslist = document.getElementById('custom-bangs')
  const newListItem = createBang()
  bangslist.appendChild(newListItem)
  document.body.scrollBy(0, Math.round(newListItem.getBoundingClientRect().height))
})

function createBang (bang, snippet, redirect) {
  var li = document.createElement('li')
  var bangInput = document.createElement('input')
  var snippetInput = document.createElement('input')
  var redirectInput = document.createElement('input')
  var xButton = document.createElement('button')
  var current = { phrase: bang ?? '', snippet: snippet ?? '', redirect: redirect ?? '' }
  function update (key, input) {
    settings.get('customBangs', function (d) {
      const filtered = d ? d.filter((bang) => bang.phrase !== current.phrase && (key !== 'phrase' || bang.phrase !== input.value)) : []
      filtered.push({ phrase: bangInput.value, snippet: snippetInput.value, redirect: redirectInput.value })
      settings.set('customBangs', filtered)
      current[key] = input.value
    })
  }

  bangInput.type = 'text'
  snippetInput.type = 'text'
  redirectInput.type = 'text'
  bangInput.value = bang ?? ''
  snippetInput.value = snippet ?? ''
  redirectInput.value = redirect ?? ''
  xButton.className = 'i carbon:close custom-bang-delete-button'

  bangInput.placeholder = l('settingsCustomBangsPhrase')
  snippetInput.placeholder = l('settingsCustomBangsSnippet')
  redirectInput.placeholder = l('settingsCustomBangsRedirect')
  xButton.addEventListener('click', function () {
    li.remove()
    settings.get('customBangs', (d) => {
      settings.set('customBangs', d.filter((bang) => bang.phrase !== bangInput.value))
    })
    showRestartRequiredBanner()
  })

  bangInput.addEventListener('change', function () {
    if (this.value.startsWith('!')) {
      this.value = this.value.slice(1)
    }
    update('phrase', bangInput)
    showRestartRequiredBanner()
  })
  snippetInput.addEventListener('change', function () {
    update('snippet', snippetInput)
    showRestartRequiredBanner()
  })
  redirectInput.addEventListener('change', function () {
    update('redirect', redirectInput)
    showRestartRequiredBanner()
  })

  li.appendChild(bangInput)
  li.appendChild(snippetInput)
  li.appendChild(redirectInput)
  li.appendChild(xButton)

  return li
}

/* Amni Blocker Settings Management */
var checkboxAmniAdult = document.getElementById('checkbox-amni-adult')
var checkboxAmniHarmful = document.getElementById('checkbox-amni-harmful')
var amniBlockedRequestsCount = document.getElementById('amni-blocked-requests-count')
var amniCustomBlocklistInput = document.getElementById('amni-custom-blocklist-input')
var amniCustomAllowlistInput = document.getElementById('amni-custom-allowlist-input')
var amniProtectionStatusTag = document.getElementById('amni-protection-status-tag')
var strictnessInput = document.getElementById('amni-blocker-strictness')
var strictnessLabel = document.getElementById('amni-blocker-strictness-label')

function normalizeDomain (input) {
  if (!input || typeof input !== 'string') return ''
  let clean = input.trim().toLowerCase()
  clean = clean.replace(/^[a-z0-9]+:\/\//i, '')
  clean = clean.split('/')[0].split('?')[0].split('#')[0]
  clean = clean.split(':')[0]
  clean = clean.replace(/^www\./i, '')
  clean = clean.replace(/\.+$/, '')
  return clean
}

function updateAmniProtectionStatusTag () {
  if (!amniProtectionStatusTag) return
  var adult = checkboxAmniAdult ? checkboxAmniAdult.checked : true
  var harmful = checkboxAmniHarmful ? checkboxAmniHarmful.checked : true
  if (adult || harmful) {
    amniProtectionStatusTag.textContent = '[PROTECTION ACTIVE]'
    amniProtectionStatusTag.classList.remove('inactive')
  } else {
    amniProtectionStatusTag.textContent = '[PROTECTION PAUSED]'
    amniProtectionStatusTag.classList.add('inactive')
  }
}

if (checkboxAmniAdult) {
  settings.listen('amniAdultContentEnabled', function (val) {
    checkboxAmniAdult.checked = val !== false
    updateAmniProtectionStatusTag()
  })
  checkboxAmniAdult.addEventListener('change', function () {
    settings.set('amniAdultContentEnabled', this.checked)
    updateAmniProtectionStatusTag()
  })
}

if (checkboxAmniHarmful) {
  settings.listen('amniHarmfulContentEnabled', function (val) {
    checkboxAmniHarmful.checked = val !== false
    updateAmniProtectionStatusTag()
  })
  checkboxAmniHarmful.addEventListener('change', function () {
    settings.set('amniHarmfulContentEnabled', this.checked)
    updateAmniProtectionStatusTag()
  })
}

if (amniBlockedRequestsCount) {
  settings.listen('amniBlockedCount', function (val) {
    var count = val || 0
    amniBlockedRequestsCount.textContent = new Intl.NumberFormat().format(count)
  })
}

if (amniCustomBlocklistInput) {
  settings.listen('amniCustomBlockedDomains', function (list) {
    if (Array.isArray(list)) {
      amniCustomBlocklistInput.value = list.join(', ')
    }
  })
  amniCustomBlocklistInput.addEventListener('change', function () {
    var raw = this.value || ''
    var domains = Array.from(new Set(
      raw.split(/[\n,]+/).map(normalizeDomain).filter(Boolean)
    ))
    settings.set('amniCustomBlockedDomains', domains)
    settings.set('amniBlockerCustomBlocked', domains)
  })
}

if (amniCustomAllowlistInput) {
  settings.listen('amniCustomAllowedDomains', function (list) {
    if (Array.isArray(list)) {
      amniCustomAllowlistInput.value = list.join(', ')
    }
  })
  amniCustomAllowlistInput.addEventListener('change', function () {
    var raw = this.value || ''
    var domains = Array.from(new Set(
      raw.split(/[\n,]+/).map(normalizeDomain).filter(Boolean)
    ))
    settings.set('amniCustomAllowedDomains', domains)
    settings.set('amniBlockerCustomAllowed', domains)
  })
}

function updateStrictnessLabel (level) {
  if (!strictnessLabel) return
  var labels = ['Low (Explicit Domains Only)', 'Standard (Recommended)', 'Strict (Aggressive Filter)']
  strictnessLabel.textContent = labels[level] || labels[1]
}

if (strictnessInput) {
  settings.listen('amniBlockerStrictness', function (val) {
    var level = (typeof val === 'number') ? val : 1
    strictnessInput.value = level
    updateStrictnessLabel(level)
  })
  strictnessInput.addEventListener('input', function () {
    updateStrictnessLabel(parseInt(this.value, 10))
  })
  strictnessInput.addEventListener('change', function () {
    var level = parseInt(this.value, 10)
    settings.set('amniBlockerStrictness', level)
  })
}

/* Browser Extensions Management Settings */
var btnLoadUnpacked = document.getElementById('btn-load-unpacked-extension')
var btnReloadExtensions = document.getElementById('btn-reload-extensions')
var btnLoadPath = document.getElementById('btn-load-extension-path')
var inputExtensionPath = document.getElementById('input-unpacked-extension-path')
var extensionsCardsList = document.getElementById('extensions-cards-list')
var extensionsEmptyMsg = document.getElementById('extensions-empty-msg')
var extensionsStatusTag = document.getElementById('extensions-status-tag')
var extensionsFeedbackBanner = document.getElementById('extensions-feedback-banner')

var extensionAPI = {
  invoke: function (message, payload) {
    // 1. Direct contextBridge API
    if (window.amniExtensionsBridge) {
      try {
        if (message === 'extension-get-all-installed') return window.amniExtensionsBridge.getAll()
        if (message === 'extension-load-unpacked-dialog') return window.amniExtensionsBridge.loadUnpackedDialog()
        if (message === 'extension-load-package-dialog') return window.amniExtensionsBridge.loadPackageDialog ? window.amniExtensionsBridge.loadPackageDialog() : (ipc ? ipc.invoke('extension-load-package-dialog') : null)
        if (message === 'extension-load-unpacked-path') return window.amniExtensionsBridge.loadUnpackedPath(payload ? payload.path : '')
        if (message === 'extension-load-package') return window.amniExtensionsBridge.loadPackage ? window.amniExtensionsBridge.loadPackage(payload ? payload.path : '') : (ipc ? ipc.invoke('extension-load-package', payload ? payload.path : '') : null)
        if (message === 'extension-toggle-enabled') return window.amniExtensionsBridge.toggleEnabled ? window.amniExtensionsBridge.toggleEnabled(payload) : (ipc ? ipc.invoke('extension-toggle-enabled', payload) : null)
        if (message === 'extension-unload') return window.amniExtensionsBridge.unload(payload ? payload.extId : '')
        if (message === 'extension-open-options') return window.amniExtensionsBridge.openOptions(payload ? payload.extId : '')
      } catch (err) {
        console.warn('[WARN] amniExtensionsBridge call failed, falling back:', err)
      }
    }

    // 2. Direct ipcRenderer API if available
    if (typeof ipc !== 'undefined' && ipc && typeof ipc.invoke === 'function') {
      try {
        if (message === 'extension-load-unpacked-path' || message === 'extension-load-package') return ipc.invoke(message, payload ? payload.path : '')
        if (message === 'extension-unload' || message === 'extension-open-options') return ipc.invoke(message, payload ? payload.extId : '')
        if (message === 'extension-toggle-enabled') return ipc.invoke(message, payload)
        return ipc.invoke(message)
      } catch (err) {
        console.warn('[WARN] ipc.invoke failed, falling back to postMessage:', err)
      }
    }

    // 3. PostMessage bridge (context-isolated WebContentsView fallback)
    return new Promise(function (resolve) {
      var requestId = 'req_' + Math.random().toString(36).substring(2)
      var timer = null

      function messageHandler (e) {
        if (e.data && e.data.message === message + '-response' && e.data.requestId === requestId) {
          clearTimeout(timer)
          window.removeEventListener('message', messageHandler)
          if (e.data.extensions) {
            resolve(e.data.extensions)
          } else if (e.data.result) {
            resolve(e.data.result)
          } else if (e.data.error) {
            resolve({ success: false, error: e.data.error })
          } else {
            resolve({ success: true })
          }
        }
      }

      window.addEventListener('message', messageHandler)

      timer = setTimeout(function () {
        window.removeEventListener('message', messageHandler)
        resolve({ success: false, error: 'Request timed out' })
      }, 5000)

      var postData = Object.assign({ message: message, requestId: requestId }, payload || {})
      window.postMessage(postData, window.location.toString())
    })
  }
}

function showFeedback (text, type) {
  if (!extensionsFeedbackBanner) return
  extensionsFeedbackBanner.textContent = text
  extensionsFeedbackBanner.className = 'extensions-feedback-banner ' + (type || 'success')
  extensionsFeedbackBanner.style.display = 'block'

  clearTimeout(showFeedback._timer)
  showFeedback._timer = setTimeout(function () {
    if (extensionsFeedbackBanner) {
      extensionsFeedbackBanner.style.display = 'none'
      extensionsFeedbackBanner.textContent = ''
    }
  }, 6000)
}

function renderExtensionsList (extensions) {
  if (!extensionsCardsList) return
  extensionsCardsList.innerHTML = ''

  if (!extensions || extensions.length === 0) {
    if (extensionsEmptyMsg) extensionsEmptyMsg.style.display = 'block'
    if (extensionsStatusTag) {
      extensionsStatusTag.textContent = '[0 EXTENSIONS]'
      extensionsStatusTag.classList.add('inactive')
    }
    return
  }

  if (extensionsEmptyMsg) extensionsEmptyMsg.style.display = 'none'
  if (extensionsStatusTag) {
    extensionsStatusTag.textContent = `[${extensions.length} EXTENSION${extensions.length > 1 ? 'S' : ''} ACTIVE]`
    extensionsStatusTag.classList.remove('inactive')
  }

  extensions.forEach(function (ext) {
    var card = document.createElement('div')
    card.className = 'extension-card'

    var isEnabled = ext.enabled !== false
    if (!isEnabled) {
      card.classList.add('disabled')
    }

    var leftSection = document.createElement('div')
    leftSection.style.cssText = 'display: flex; align-items: center; gap: 14px; flex: 1; min-width: 0;'

    var iconImg = document.createElement('img')
    iconImg.src = ext.icon || ''
    iconImg.style.cssText = 'width: 36px; height: 36px; border-radius: 6px; object-fit: contain; flex-shrink: 0;'
    iconImg.onerror = function () {
      this.style.display = 'none'
    }

    var details = document.createElement('div')
    details.style.cssText = 'flex: 1; min-width: 0;'

    var titleRow = document.createElement('div')
    titleRow.style.cssText = 'display: flex; align-items: center; gap: 8px;'

    var nameSpan = document.createElement('strong')
    nameSpan.textContent = ext.name || ext.title || ext.id
    nameSpan.style.fontSize = '14px'

    var versionSpan = document.createElement('span')
    versionSpan.textContent = `v${ext.version || '1.0'}`
    versionSpan.style.cssText = 'font-size: 11px; opacity: 0.7;'

    var badgeSpan = document.createElement('span')
    badgeSpan.className = 'extension-badge'
    badgeSpan.textContent = 'MV' + (ext.manifestVersion || 2)

    var statusTag = document.createElement('span')
    statusTag.style.cssText = 'font-size: 10px; font-weight: 600; padding: 2px 5px; border-radius: 3px; ' +
      (isEnabled ? 'background: rgba(16, 185, 129, 0.15); color: #10b981;' : 'background: rgba(107, 114, 128, 0.15); color: #6b7280;')
    statusTag.textContent = isEnabled ? '[ACTIVE]' : '[DISABLED]'

    titleRow.appendChild(nameSpan)
    titleRow.appendChild(versionSpan)
    titleRow.appendChild(badgeSpan)
    titleRow.appendChild(statusTag)

    var descDiv = document.createElement('div')
    descDiv.textContent = ext.description || 'No description provided.'
    descDiv.style.cssText = 'font-size: 12px; opacity: 0.8; margin-top: 3px; max-width: 580px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;'

    var idDiv = document.createElement('div')
    idDiv.textContent = `ID: ${ext.id}`
    idDiv.style.cssText = 'font-size: 11px; opacity: 0.55; margin-top: 2px; font-family: monospace;'

    details.appendChild(titleRow)
    details.appendChild(descDiv)
    details.appendChild(idDiv)

    if (ext.icon) {
      leftSection.appendChild(iconImg)
    }
    leftSection.appendChild(details)

    var rightSection = document.createElement('div')
    rightSection.style.cssText = 'display: flex; align-items: center; gap: 8px; flex-shrink: 0;'

    // Enable/Disable switch
    var switchLabel = document.createElement('label')
    switchLabel.className = 'extension-switch'
    switchLabel.title = isEnabled ? 'Disable extension' : 'Enable extension'

    var switchInput = document.createElement('input')
    switchInput.type = 'checkbox'
    switchInput.checked = isEnabled
    switchInput.onchange = async function () {
      var willEnable = this.checked
      switchInput.disabled = true
      var res = await extensionAPI.invoke('extension-toggle-enabled', { extId: ext.id, enabled: willEnable })
      switchInput.disabled = false
      if (res && res.success) {
        showFeedback(`[SUCCESS] Extension ${willEnable ? 'enabled' : 'disabled'}: ${ext.name || ext.id}`, 'success')
        loadExtensionsList()
      } else {
        switchInput.checked = !willEnable
        showFeedback(`[ERROR] Failed to toggle extension: ${(res && res.error) || 'Unknown error'}`, 'error')
      }
    }

    var switchSlider = document.createElement('span')
    switchSlider.className = 'extension-slider'

    switchLabel.appendChild(switchInput)
    switchLabel.appendChild(switchSlider)
    rightSection.appendChild(switchLabel)

    if (ext.hasOptions) {
      var optionsBtn = document.createElement('button')
      optionsBtn.className = 'action-button secondary'
      optionsBtn.textContent = 'Options'
      optionsBtn.style.cssText = 'padding: 6px 12px; font-size: 12px;'
      optionsBtn.onclick = async function () {
        await extensionAPI.invoke('extension-open-options', { extId: ext.id })
      }
      rightSection.appendChild(optionsBtn)
    }

    var removeBtn = document.createElement('button')
    removeBtn.className = 'action-button secondary'
    removeBtn.textContent = 'Remove'
    removeBtn.style.cssText = 'padding: 6px 12px; font-size: 12px; color: #ef4444; border-color: rgba(239, 68, 68, 0.3);'
    removeBtn.onclick = async function () {
      if (confirm(`Are you sure you want to remove "${ext.name || ext.id}"?`)) {
        var res = await extensionAPI.invoke('extension-unload', { extId: ext.id })
        if (res && res.success !== false) {
          showFeedback(`[SUCCESS] Removed extension "${ext.name || ext.id}"`, 'success')
          loadExtensionsList()
        } else {
          showFeedback(`[ERROR] Failed to remove extension: ${res ? res.error : 'Unknown error'}`, 'error')
        }
      }
    }
    rightSection.appendChild(removeBtn)

    card.appendChild(leftSection)
    card.appendChild(rightSection)
    extensionsCardsList.appendChild(card)
  })
}

async function loadExtensionsList () {
  try {
    var extensions = await extensionAPI.invoke('extension-get-all-installed')
    if (Array.isArray(extensions)) {
      renderExtensionsList(extensions)
    }
  } catch (err) {
    console.warn('[WARN] Could not load installed extensions:', err)
  }
}

if (btnLoadUnpacked) {
  btnLoadUnpacked.addEventListener('click', async function () {
    btnLoadUnpacked.disabled = true
    var originalText = btnLoadUnpacked.innerHTML
    btnLoadUnpacked.innerHTML = '<span>Selecting folder...</span>'

    try {
      var res = await extensionAPI.invoke('extension-load-unpacked-dialog')
      if (res && res.success) {
        showFeedback(`[SUCCESS] Extension loaded: ${res.name || res.id}`, 'success')
        loadExtensionsList()
      } else if (res && res.error) {
        showFeedback(`[ERROR] Failed to load extension: ${res.error}`, 'error')
      }
    } catch (err) {
      showFeedback(`[ERROR] Dialog error: ${err.message}`, 'error')
    } finally {
      btnLoadUnpacked.disabled = false
      btnLoadUnpacked.innerHTML = originalText
    }
  })
}

if (btnLoadPath && inputExtensionPath) {
  async function handleLoadPath () {
    var dirPath = inputExtensionPath.value ? inputExtensionPath.value.trim() : ''
    if (!dirPath) {
      showFeedback('[ERROR] Please enter an unpacked extension directory path', 'error')
      inputExtensionPath.focus()
      return
    }

    btnLoadPath.disabled = true
    var originalText = btnLoadPath.innerHTML
    btnLoadPath.innerHTML = '<span>Loading...</span>'

    try {
      var res = await extensionAPI.invoke('extension-load-unpacked-path', { path: dirPath })
      if (res && res.success) {
        showFeedback(`[SUCCESS] Extension loaded: ${res.name || res.id}`, 'success')
        inputExtensionPath.value = ''
        loadExtensionsList()
      } else if (res && res.error) {
        showFeedback(`[ERROR] Failed to load extension: ${res.error}`, 'error')
      }
    } catch (err) {
      showFeedback(`[ERROR] Error loading path: ${err.message}`, 'error')
    } finally {
      btnLoadPath.disabled = false
      btnLoadPath.innerHTML = originalText
    }
  }

  btnLoadPath.addEventListener('click', handleLoadPath)
  inputExtensionPath.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      handleLoadPath()
    }
  })
}

if (btnReloadExtensions) {
  btnReloadExtensions.addEventListener('click', async function () {
    btnReloadExtensions.disabled = true
    var originalText = btnReloadExtensions.innerHTML
    btnReloadExtensions.innerHTML = '<span>Refreshing...</span>'

    await loadExtensionsList()
    showFeedback('[INFO] Extensions refreshed', 'success')

    setTimeout(function () {
      btnReloadExtensions.disabled = false
      btnReloadExtensions.innerHTML = originalText
    }, 400)
  })
}

// Marketplace Links & Discovery
var btnOpenChromeWebStore = document.getElementById('btn-open-chrome-webstore')
var btnOpenMozillaAddons = document.getElementById('btn-open-mozilla-addons')
var btnLoadPackageFile = document.getElementById('btn-load-package-file')
var extensionsDropzone = document.getElementById('extensions-dropzone')

function openExternalMarketplace (url) {
  try {
    window.open(url, '_blank')
  } catch (e) {
    window.location.href = url
  }
}

if (btnOpenChromeWebStore) {
  btnOpenChromeWebStore.addEventListener('click', function () {
    openExternalMarketplace('https://chromewebstore.google.com/')
  })
}

if (btnOpenMozillaAddons) {
  btnOpenMozillaAddons.addEventListener('click', function () {
    openExternalMarketplace('https://addons.mozilla.org/')
  })
}

// Curated Extensions Shelf Buttons
var curatedButtons = document.querySelectorAll('.btn-curated-install')
curatedButtons.forEach(function (btn) {
  btn.addEventListener('click', function () {
    var storeUrl = this.getAttribute('data-store-url')
    if (storeUrl) {
      openExternalMarketplace(storeUrl)
    }
  })
})

// Package File Dialog (.xpi / .crx / .zip)
if (btnLoadPackageFile) {
  btnLoadPackageFile.addEventListener('click', async function () {
    btnLoadPackageFile.disabled = true
    var originalText = btnLoadPackageFile.innerHTML
    btnLoadPackageFile.innerHTML = '<span>Selecting package...</span>'

    try {
      var res = await extensionAPI.invoke('extension-load-package-dialog')
      if (res && res.success) {
        showFeedback(`[SUCCESS] Package installed: ${res.name || res.id}`, 'success')
        loadExtensionsList()
      } else if (res && res.error) {
        showFeedback(`[ERROR] Failed to install package: ${res.error}`, 'error')
      }
    } catch (err) {
      showFeedback(`[ERROR] Package install error: ${err.message}`, 'error')
    } finally {
      btnLoadPackageFile.disabled = false
      btnLoadPackageFile.innerHTML = originalText
    }
  })
}

// Drag and Drop Extension Packages (.xpi / .crx / .zip)
if (extensionsDropzone) {
  extensionsDropzone.addEventListener('dragover', function (e) {
    e.preventDefault()
    e.stopPropagation()
    extensionsDropzone.classList.add('dragover')
  })

  extensionsDropzone.addEventListener('dragleave', function (e) {
    e.preventDefault()
    e.stopPropagation()
    extensionsDropzone.classList.remove('dragover')
  })

  extensionsDropzone.addEventListener('drop', async function (e) {
    e.preventDefault()
    e.stopPropagation()
    extensionsDropzone.classList.remove('dragover')

    var files = e.dataTransfer ? e.dataTransfer.files : []
    if (!files || files.length === 0) return

    for (var i = 0; i < files.length; i++) {
      var file = files[i]
      if (file && file.path) {
        var lower = file.path.toLowerCase()
        if (lower.endsWith('.xpi') || lower.endsWith('.crx') || lower.endsWith('.zip')) {
          showFeedback(`[INFO] Installing package: ${file.name}...`, 'success')
          try {
            var res = await extensionAPI.invoke('extension-load-package', { path: file.path })
            if (res && res.success) {
              showFeedback(`[SUCCESS] Package installed: ${res.name || res.id}`, 'success')
              loadExtensionsList()
            } else {
              showFeedback(`[ERROR] Failed to install ${file.name}: ${(res && res.error) || 'Unknown error'}`, 'error')
            }
          } catch (err) {
            showFeedback(`[ERROR] Install error: ${err.message}`, 'error')
          }
        } else {
          showFeedback(`[ERROR] Unsupported file: ${file.name} (must be .xpi, .crx, or .zip)`, 'error')
        }
      }
    }
  })

  extensionsDropzone.addEventListener('click', function () {
    if (btnLoadPackageFile) btnLoadPackageFile.click()
  })
}

// Listen for downloaded extension packages from Web Stores (e.g. AMO direct downloads)
if (typeof ipc !== 'undefined' && ipc && typeof ipc.on === 'function') {
  ipc.on('extension-package-downloaded', async function (e, data) {
    var pkgPath = data && (data.path || data.filePath)
    var pkgName = (data && (data.name || data.filename)) || (pkgPath ? pkgPath.split(/[/\\]/).pop() : '')
    if (pkgPath && pkgName) {
      if (confirm(`Install Extension: Would you like to add "${pkgName}" to Amni Browser?`)) {
        var res = await extensionAPI.invoke('extension-load-package', { path: pkgPath })
        if (res && res.success) {
          showFeedback(`[SUCCESS] Extension installed: ${res.name || res.id}`, 'success')
          loadExtensionsList()
        } else {
          showFeedback(`[ERROR] Failed to install extension: ${(res && res.error) || 'Unknown error'}`, 'error')
        }
      }
    }
  })
}

loadExtensionsList()


