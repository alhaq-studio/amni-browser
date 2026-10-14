/* Amni Blocker: Toolbar Shield Status Button & Quick Control Menu */
/* Native component for Amni Browser */
/* Zero-Emoji Policy Enforced */

const settings = require('util/settings/settings.js')
const remoteMenu = require('remoteMenuRenderer.js')
const webviews = require('webviews.js')
const browserUI = require('browserUI.js')

function cleanHostname (urlStr) {
  try {
    const parsed = new URL(urlStr)
    return parsed.hostname.toLowerCase().replace(/^www\./, '')
  } catch (e) {
    return ''
  }
}

const amniBlockerButton = {
  button: null,
  badgeDot: null,

  updateState: function () {
    if (!amniBlockerButton.button) {
      amniBlockerButton.button = document.getElementById('amni-shield-button')
    }
    if (!amniBlockerButton.button) return

    if (!amniBlockerButton.badgeDot) {
      amniBlockerButton.badgeDot = amniBlockerButton.button.querySelector('.shield-badge-dot')
    }

    const adultEnabled = settings.get('amniAdultContentEnabled') !== false
    const harmfulEnabled = settings.get('amniHarmfulContentEnabled') !== false
    const blurEnabled = settings.get('amniBlurEnabled') !== false
    const isActive = adultEnabled || harmfulEnabled || blurEnabled

    if (isActive) {
      amniBlockerButton.button.style.opacity = '1'
      if (amniBlockerButton.badgeDot) {
        amniBlockerButton.badgeDot.style.display = 'block'
      }
    } else {
      amniBlockerButton.button.style.opacity = '0.45'
      if (amniBlockerButton.badgeDot) {
        amniBlockerButton.badgeDot.style.display = 'none'
      }
    }
  },

  showMenu: function () {
    if (!amniBlockerButton.button) return

    const navbar = document.getElementById('navbar')
    const rect = amniBlockerButton.button.getBoundingClientRect()
    const navbarRect = navbar ? navbar.getBoundingClientRect() : { bottom: rect.bottom }

    const adultEnabled = settings.get('amniAdultContentEnabled') !== false
    const harmfulEnabled = settings.get('amniHarmfulContentEnabled') !== false
    const blurEnabled = settings.get('amniBlurEnabled') !== false
    const isActive = adultEnabled || harmfulEnabled || blurEnabled
    const blockedCount = settings.get('amniBlockedCount') || 0
    const blurredCount = settings.get('amniBlurredImagesCount') || 0

    let currentDomain = ''
    let targetBlockedUrl = ''
    const selectedTabId = tabs.getSelected()
    if (selectedTabId && tabs.get(selectedTabId)) {
      const currentUrl = tabs.get(selectedTabId).url || ''
      if (currentUrl.startsWith('http://') || currentUrl.startsWith('https://')) {
        currentDomain = cleanHostname(currentUrl)
      } else if (currentUrl.includes('/pages/blocked/') || currentUrl.startsWith('min://blocked')) {
        try {
          const parsed = new URL(currentUrl)
          targetBlockedUrl = parsed.searchParams.get('url') || ''
          if (targetBlockedUrl) {
            currentDomain = cleanHostname(targetBlockedUrl)
          }
        } catch (e) {}
      }
    }

    const allowedDomains = settings.get('amniCustomAllowedDomains') || []
    const isAllowed = currentDomain && allowedDomains.includes(currentDomain)

    const blurWhitelist = settings.get('amniBlurWhitelist') || []
    const isBlurWhitelisted = currentDomain && blurWhitelist.includes(currentDomain)

    const menuTemplate = [
      [
        {
          label: `Amni Shield: ${isActive ? 'ACTIVE' : 'PAUSED'}`,
          enabled: false
        },
        {
          label: `Threats Guarded: ${blockedCount} | Blurred Media: ${blurredCount}`,
          enabled: false
        }
      ],
      [
        {
          type: 'checkbox',
          label: 'Adult & NSFW Protection',
          checked: adultEnabled,
          click: function () {
            settings.set('amniAdultContentEnabled', !adultEnabled)
            amniBlockerButton.updateState()
          }
        },
        {
          type: 'checkbox',
          label: 'Ethical Filter (Gambling, Usury)',
          checked: harmfulEnabled,
          click: function () {
            settings.set('amniHarmfulContentEnabled', !harmfulEnabled)
            amniBlockerButton.updateState()
          }
        },
        {
          type: 'checkbox',
          label: 'Visual Media Censoring (AmniBlur)',
          checked: blurEnabled,
          click: function () {
            settings.set('amniBlurEnabled', !blurEnabled)
            amniBlockerButton.updateState()
          }
        }
      ]
    ]

    // Domain-specific actions
    if (currentDomain) {
      const domainActions = []

      // Network Blocker domain action
      if (isAllowed) {
        domainActions.push({
          label: `Re-enable Network Protection on ${currentDomain}`,
          click: function () {
            const updated = allowedDomains.filter(d => d !== currentDomain)
            settings.set('amniCustomAllowedDomains', updated)
            webviews.callAsync(selectedTabId, 'reload')
          }
        })
      } else {
        domainActions.push({
          label: `Bypass Network Filter on ${currentDomain}`,
          click: function () {
            if (!allowedDomains.includes(currentDomain)) {
              allowedDomains.push(currentDomain)
              settings.set('amniCustomAllowedDomains', allowedDomains)
              if (targetBlockedUrl) {
                webviews.update(selectedTabId, targetBlockedUrl)
              } else {
                webviews.callAsync(selectedTabId, 'reload')
              }
            }
          }
        })
      }

      // Visual Blurring site action
      if (isBlurWhitelisted) {
        domainActions.push({
          label: `Re-enable Visual Blurring on ${currentDomain}`,
          click: function () {
            const updated = blurWhitelist.filter(d => d !== currentDomain)
            settings.set('amniBlurWhitelist', updated)
            webviews.callAsync(selectedTabId, 'reload')
          }
        })
      } else {
        domainActions.push({
          label: `Pause Visual Blurring on ${currentDomain}`,
          click: function () {
            if (!blurWhitelist.includes(currentDomain)) {
              blurWhitelist.push(currentDomain)
              settings.set('amniBlurWhitelist', blurWhitelist)
              webviews.callAsync(selectedTabId, 'reload')
            }
          }
        })
      }

      menuTemplate.push(domainActions)
    }

    // Settings Navigation
    menuTemplate.push([
      {
        label: 'Amni Shield & Visual Filter Settings...',
        click: function () {
          const newTab = tabs.add({ url: 'min://settings' })
          browserUI.addTab(newTab, { enterEditMode: false })
        }
      }
    ])

    remoteMenu.open(
      menuTemplate,
      Math.round(rect.left),
      Math.round(navbarRect.bottom)
    )
  },

  initialize: function () {
    amniBlockerButton.button = document.getElementById('amni-shield-button')
    if (!amniBlockerButton.button) return

    amniBlockerButton.badgeDot = amniBlockerButton.button.querySelector('.shield-badge-dot')

    amniBlockerButton.button.addEventListener('click', function (e) {
      e.stopPropagation()
      amniBlockerButton.showMenu()
    })

    // Listen to settings changes to update status
    settings.listen('amniAdultContentEnabled', amniBlockerButton.updateState)
    settings.listen('amniHarmfulContentEnabled', amniBlockerButton.updateState)
    settings.listen('amniBlurEnabled', amniBlockerButton.updateState)
    settings.listen('amniBlockedCount', amniBlockerButton.updateState)
    settings.listen('amniBlurredImagesCount', amniBlockerButton.updateState)

    amniBlockerButton.updateState()
  }
}

module.exports = amniBlockerButton
