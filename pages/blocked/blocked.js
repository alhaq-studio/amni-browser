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

  // 4. Apply Active Theme
  function applyTheme (theme, uiMode) {
    document.body.classList.remove('dark-mode', 'islamic-mode')

    if (uiMode === 'islamic' || theme === 'islamic') {
      document.body.classList.add('islamic-mode')
    } else if (theme === 'dark') {
      document.body.classList.add('dark-mode')
    } else if (theme === 'light') {
      // default light
    } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      document.body.classList.add('dark-mode')
    }
  }

  if (typeof settings !== 'undefined' && settings.get) {
    settings.get('theme', function (theme) {
      settings.get('uiMode', function (uiMode) {
        applyTheme(theme, uiMode)
      })
    })
  } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    document.body.classList.add('dark-mode')
  }
})()
