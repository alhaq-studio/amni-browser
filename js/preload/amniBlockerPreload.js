/* Amni Blocker Preload Guard */
/* Intercepts explicit search submissions and SPA route changes before rendering */
/* Zero-Emoji Policy Enforced */

(function () {
  'use strict'

  // Prohibited explicit adult keywords
  const ADULT_TERMS = [
    'porn', 'xxx', 'erotic', 'naked', 'nude', 'nudity', 'lust', 'lewd',
    'nsfw', 'fetish', 'escort', 'hookup', 'camgirl', 'camguy', 'sugarbaby',
    'anal', 'oral', 'bdsm', 'bondage', 'orgasm', 'orgy',
    'pornhub', 'xvideos', 'xhamster', 'xnxx', 'redtube', 'youporn', 'brazzers',
    'bangbros', 'pornstar', 'hentai', 'ecchi', 'jav', 'masturbat',
    'spankbang', 'onlyfans', 'chaturbate', 'cam4'
  ]

  // Prohibited harmful & unethical keywords
  const HARMFUL_TERMS = [
    'betting', 'casino', 'gambling', 'poker', 'roulette', 'sportsbook',
    'vodka', 'whiskey', 'alcohol',
    'riba', 'astrology', 'horoscope', 'tarot', 'occult'
  ]

  const STRICT_TERMS = new Set(['anal', 'oral', 'jav', 'xxx', 'lust'])

  function compileRegex (terms) {
    const parts = terms.map(function (kw) {
      if (STRICT_TERMS.has(kw)) {
        return '\\b' + kw + '\\b'
      }
      return '\\b' + kw
    })
    return new RegExp(parts.join('|'), 'i')
  }

  const adultRegex = compileRegex(ADULT_TERMS)
  const harmfulRegex = compileRegex(HARMFUL_TERMS)

  function evaluateText (text) {
    if (!text || typeof text !== 'string') return null
    let decoded = text
    try {
      decoded = decodeURIComponent(text.replace(/\+/g, ' '))
    } catch (e) {
      // ignore
    }

    if (adultRegex.test(decoded)) {
      return { reason: 'adult-content', group: 'Adult / NSFW Content' }
    }
    if (harmfulRegex.test(decoded)) {
      return { reason: 'harmful-content', group: 'Ethical & Harmful Filter' }
    }
    return null
  }

  function redirectBlocked (url, decision) {
    const blockedUrl = `min://app/pages/blocked/index.html?url=${encodeURIComponent(url)}&reason=${encodeURIComponent(decision.reason)}&group=${encodeURIComponent(decision.group)}`
    if (typeof ipc !== 'undefined' && ipc && ipc.send) {
      ipc.send('amniBlocker-redirect', {
        url: url,
        reason: decision.reason,
        group: decision.group,
        blockedUrl: blockedUrl
      })
    } else {
      window.location.href = blockedUrl
    }
  }

  function checkUrl (urlStr) {
    if (!urlStr || urlStr.startsWith('min://') || urlStr.startsWith('about:')) return

    try {
      const parsed = new URL(urlStr)
      const searchKeys = ['q', 'query', 'p', 'search_query', 'wd', 'text']
      for (const key of searchKeys) {
        const val = parsed.searchParams.get(key)
        if (val) {
          const decision = evaluateText(val)
          if (decision) {
            redirectBlocked(urlStr, decision)
            return true
          }
        }
      }
    } catch (e) {
      // ignore
    }
    return false
  }

  // 1. Immediate check on current location
  checkUrl(window.location.href)

  // 2. Intercept SPA navigation (e.g. YouTube, social platforms)
  const originalPushState = history.pushState
  history.pushState = function () {
    const res = originalPushState.apply(this, arguments)
    checkUrl(window.location.href)
    return res
  }

  const originalReplaceState = history.replaceState
  history.replaceState = function () {
    const res = originalReplaceState.apply(this, arguments)
    checkUrl(window.location.href)
    return res
  }

  window.addEventListener('popstate', function () {
    checkUrl(window.location.href)
  })

  // 3. Intercept search form submissions on search engine pages
  document.addEventListener('submit', function (e) {
    const form = e.target
    if (!form || !form.elements) return

    for (let i = 0; i < form.elements.length; i++) {
      const el = form.elements[i]
      if (el.name && ['q', 'query', 'p', 'search_query', 'wd', 'text'].includes(el.name.toLowerCase())) {
        const val = el.value
        const decision = evaluateText(val)
        if (decision) {
          e.preventDefault()
          e.stopPropagation()
          redirectBlocked(window.location.href, decision)
          return false
        }
      }
    }
  }, true)
})()
