/* Amni Blocker - Guard Page Controller */
/* Zero-Emoji Policy Enforced */

(function () {
  'use strict'

  const params = new URLSearchParams(window.location.search)
  const rawUrl = params.get('url') || ''
  const reason = params.get('reason') || 'content-policy'
  const group = params.get('group') || 'Protected Content'

  // 1. Populate Target Domain
  const domainEl = document.getElementById('blocked-domain')
  if (domainEl) {
    let hostname = 'restricted destination'
    if (rawUrl) {
      try {
        hostname = new URL(rawUrl).hostname.replace(/^www\./i, '')
      } catch (e) {
        hostname = rawUrl
      }
    }
    domainEl.textContent = hostname
  }

  // 2. Populate Badge
  const badgeEl = document.getElementById('block-badge')
  if (badgeEl) {
    if (reason === 'adult-content') {
      badgeEl.textContent = '[ADULT CONTENT GUARD]'
    } else if (reason === 'harmful-content') {
      badgeEl.textContent = '[ETHICAL CONTENT RESTRICTION]'
    } else if (reason === 'custom-block') {
      badgeEl.textContent = '[CUSTOM POLICY RULE]'
    } else {
      badgeEl.textContent = `[${group.toUpperCase()}]`
    }
  }

  // 3. Action Button Handlers
  const btnReturn = document.getElementById('btn-return')
  if (btnReturn) {
    btnReturn.addEventListener('click', function () {
      if (window.history.length > 1) {
        window.history.back()
      } else {
        window.location.href = 'min://app/pages/newtab/index.html'
      }
    })
  }

  const btnNewTab = document.getElementById('btn-newtab')
  if (btnNewTab) {
    btnNewTab.addEventListener('click', function () {
      window.location.href = 'min://app/pages/newtab/index.html'
    })
  }

  // 4. Apply Active Theme and Layout Mode
  let currentDarkTheme = false
  let currentLayoutMode = 'standard'

  function updateTheme () {
    document.body.classList.remove('dark-mode', 'islamic-mode')
    document.body.setAttribute('data-ui-mode', currentLayoutMode)

    if (currentLayoutMode === 'islamic') {
      document.body.classList.add('islamic-mode')
    } else if (currentDarkTheme) {
      document.body.classList.add('dark-mode')
    }
  }

  if (typeof settings !== 'undefined' && settings.listen) {
    settings.listen('darkThemeIsActive', function (value) {
      currentDarkTheme = (value === true)
      updateTheme()
    })
    settings.listen('uiLayoutMode', function (value) {
      currentLayoutMode = value || 'standard'
      updateTheme()
    })
  } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    document.body.classList.add('dark-mode')
  }
})()
