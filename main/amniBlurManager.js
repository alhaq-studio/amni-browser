/* AmniBlur (AmniHaze): On-Device Visual Media Moderation & Screen Masking Manager */
/* Native component for Amni Browser */
/* Zero-Emoji Policy strictly enforced across all code, comments, logs, and UI. */

var amniBlurManager;

(function () {
  'use strict'

  const _electron = typeof electron !== 'undefined' ? electron : require('electron')
  const _ipc = typeof ipc !== 'undefined' ? ipc : _electron.ipcMain
  const _net = typeof net !== 'undefined' ? net : _electron.net
  const _nativeImage = typeof nativeImage !== 'undefined' ? nativeImage : _electron.nativeImage

// Explicit Adult Media CDNs & Platforms
const EXPLICIT_CDN_DOMAINS = new Set([
  'phncdn.com',
  'xvideos-cdn.com',
  'xhcdn.com',
  'eporner.com',
  'erome.com',
  'spankbang.com',
  'redtube.com',
  'youporn.com',
  'brazzers.com',
  'bangbros.com',
  'pornpics.com',
  'imagefap.com',
  'fapdu.com',
  'hentaihaven.xxx',
  'nhentai.net',
  'luscious.net',
  'bonga.com',
  'bongacams.com',
  'stripchat.com',
  'chaturbate.com',
  'onlyfans.com',
  'fansly.com',
  'camsoda.com',
  'livejasmin.com',
  'myfreecams.com',
  'flirt4free.com',
  'imlive.com',
  'coomer.party',
  'coomer.su',
  'kemono.party',
  'kemono.su',
  'porntrex.com',
  'vporn.com',
  'tubegalore.com',
  'sunporno.com',
  'thumbzilla.com',
  'fuq.com',
  'hqporner.com',
  'daftsex.com',
  'motherless.com',
  'naughtyamerica.com',
  'realitykings.com',
  'blacked.com',
  'vixen.com',
  'tnaflix.com',
  'beeg.com',
  'tube8.com',
  'heavy-r.com',
  'empflix.com',
  'txxx.com'
])

// Boundary-checked regex for explicit media filenames, tags, and paths
const EXPLICIT_MEDIA_PATH_REGEX = /(?:[\b_/-]|^)(?:porn|xxx|nsfw|nude|nudity|erotic|hentai|ecchi|lewd|camgirl|fetish|anal|boobs|tits|pussy|vagina|penis|dildo|masturbat|gangbang|hardcore|blowjob|shemale|femdom|incest|creampie|orgy|stripper|topless|naked|playboy|babe|milf)(?:[\b_/-]|$)/i

// Simple LRU Cache implementation
class LRUCache {
  constructor (maxSize = 5000) {
    this.maxSize = maxSize
    this.cache = new Map()
  }

  get (key) {
    if (!this.cache.has(key)) return undefined
    const value = this.cache.get(key)
    this.cache.delete(key)
    this.cache.set(key, value)
    return value
  }

  set (key, value) {
    if (this.cache.has(key)) {
      this.cache.delete(key)
    } else if (this.cache.size >= this.maxSize) {
      const oldestKey = this.cache.keys().next().value
      this.cache.delete(oldestKey)
    }
    this.cache.set(key, value)
  }

  has (key) {
    return this.cache.has(key)
  }

  clear () {
    this.cache.clear()
  }
}

// Media verdict cache
const verdictCache = new LRUCache(5000)

// Active concurrency queue for buffer classification
let activeTasks = 0
const MAX_CONCURRENT_TASKS = 3
const taskQueue = []

function queueTask (fn) {
  return new Promise((resolve, reject) => {
    taskQueue.push({ fn, resolve, reject })
    processQueue()
  })
}

function processQueue () {
  if (activeTasks >= MAX_CONCURRENT_TASKS || taskQueue.length === 0) return
  activeTasks++
  const task = taskQueue.shift()

  // Enforce a hard 2000ms timeout per classification task
  let completed = false
  const timer = setTimeout(() => {
    if (!completed) {
      completed = true
      activeTasks--
      // Fail-open: return non-sensitive if timeout occurs
      task.resolve({ isSensitive: false, reason: 'timeout' })
      processQueue()
    }
  }, 2000)

  task.fn()
    .then((result) => {
      if (!completed) {
        completed = true
        clearTimeout(timer)
        activeTasks--
        task.resolve(result)
        processQueue()
      }
    })
    .catch((err) => {
      if (!completed) {
        completed = true
        clearTimeout(timer)
        activeTasks--
        // Fail-open on unexpected errors
        task.resolve({ isSensitive: false, reason: 'error', error: err.message })
        processQueue()
      }
    })
}

function cleanHostname (urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return ''
  try {
    const parsed = new URL(urlStr)
    return parsed.hostname.toLowerCase().replace(/^www\./, '')
  } catch (e) {
    return ''
  }
}

function isWhitelisted (pageUrl, mediaUrl) {
  const pageHost = cleanHostname(pageUrl)
  const mediaHost = cleanHostname(mediaUrl)

  const blurWhitelist = settings.get('amniBlurWhitelist') || []
  const customAllowed = settings.get('amniCustomAllowedDomains') || []

  const allowedSet = new Set([...blurWhitelist, ...customAllowed].map(d => d.toLowerCase().replace(/^www\./, '')))

  if (pageHost && allowedSet.has(pageHost)) return true
  if (mediaHost && allowedSet.has(mediaHost)) return true

  for (const allowed of allowedSet) {
    if (pageHost && (pageHost === allowed || pageHost.endsWith('.' + allowed))) return true
    if (mediaHost && (mediaHost === allowed || mediaHost.endsWith('.' + allowed))) return true
  }

  return false
}

/**
 * Computer Vision Skin-Tone and Chromatic Geometry Evaluation
 * Utilizes YCbCr and HSV color space analysis on native decoded bitmap
 */
/**
 * Computer Vision Skin-Tone and Chromatic Geometry Evaluation
 * Utilizes YCbCr and RGB color space analysis on native decoded bitmap
 * Handles BGRA (Electron Windows/macOS native bitmap) and RGBA buffer orders
 */
function analyzeSkinTone (rawBuffer, width, height, isBGRA = true) {
  if (!rawBuffer || rawBuffer.length < width * height * 4) {
    return { isSensitive: false, skinRatio: 0, centralRatio: 0 }
  }

  const totalPixels = width * height
  let skinPixels = 0
  let centralSkinPixels = 0

  const minX = Math.floor(width * 0.2)
  const maxX = Math.floor(width * 0.8)
  const minY = Math.floor(height * 0.2)
  const maxY = Math.floor(height * 0.8)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4
      const r = isBGRA ? rawBuffer[idx + 2] : rawBuffer[idx]
      const g = rawBuffer[idx + 1]
      const b = isBGRA ? rawBuffer[idx] : rawBuffer[idx + 2]

      // YCbCr Color Space Transformation
      const Y = 0.299 * r + 0.587 * g + 0.114 * b
      const Cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
      const Cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b

      // Standard human skin color bounds in YCbCr
      const isSkinYCbCr = (Y >= 45) && (Cr >= 133 && Cr <= 175) && (Cb >= 77 && Cb <= 128)

      // Secondary RGB rule for skin detection: R > G > B and (R - G) >= 12
      const isSkinRGB = (r > g) && (g > b) && ((r - g) >= 12) && (r > 60)

      if (isSkinYCbCr && isSkinRGB) {
        skinPixels++
        if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
          centralSkinPixels++
        }
      }
    }
  }

  const skinRatio = skinPixels / totalPixels
  const centralRegionPixels = (maxX - minX + 1) * (maxY - minY + 1)
  const centralRatio = centralSkinPixels / centralRegionPixels

  // Thresholds: High skin density (>28%) and high central body concentration (>38%)
  const isSensitive = (skinRatio >= 0.28 && centralRatio >= 0.38) || (skinRatio >= 0.40)

  return {
    isSensitive,
    skinRatio: Math.round(skinRatio * 100) / 100,
    centralRatio: Math.round(centralRatio * 100) / 100
  }
}

amniBlurManager = {
  /**
   * Evaluates a media item and returns a filtering decision.
   * Runs in sub-millisecond time for cached or pattern-matched items.
   */
  classifyMedia: async function ({ mediaUrl, pageUrl, tagName, width, height, dataUrl }) {
    // 1. Check if visual blur protection is enabled
    const isEnabled = settings.get('amniBlurEnabled') !== false
    if (!isEnabled) {
      return { isSensitive: false, reason: 'disabled' }
    }

    // 2. Check whitelist exceptions
    if (isWhitelisted(pageUrl, mediaUrl)) {
      return { isSensitive: false, reason: 'whitelisted' }
    }

    // 3. Fast LRU Cache Check
    const cacheKey = mediaUrl || dataUrl || (pageUrl + '#' + width + 'x' + height)
    if (cacheKey && verdictCache.has(cacheKey)) {
      return verdictCache.get(cacheKey)
    }

    // 4. Fast Pattern & CDN Heuristics
    const mediaHost = cleanHostname(mediaUrl)
    if (mediaHost) {
      for (const cdn of EXPLICIT_CDN_DOMAINS) {
        if (mediaHost === cdn || mediaHost.endsWith('.' + cdn)) {
          const verdict = {
            isSensitive: true,
            reason: 'explicit-cdn',
            confidence: 0.99
          }
          if (cacheKey) verdictCache.set(cacheKey, verdict)
          amniBlurManager.incrementBlurredCount()
          return verdict
        }
      }
    }

    // Check media path / filename regex
    if (mediaUrl && EXPLICIT_MEDIA_PATH_REGEX.test(mediaUrl)) {
      const verdict = {
        isSensitive: true,
        reason: 'explicit-path-keywords',
        confidence: 0.95
      }
      if (cacheKey) verdictCache.set(cacheKey, verdict)
      amniBlurManager.incrementBlurredCount()
      return verdict
    }

    // Check adult domain context from Phase 1 AmniBlocker
    if (typeof amniBlocker !== 'undefined' && mediaHost && amniBlocker.isAdultDomain(mediaHost)) {
      const verdict = {
        isSensitive: true,
        reason: 'adult-host',
        confidence: 0.98
      }
      if (cacheKey) verdictCache.set(cacheKey, verdict)
      amniBlurManager.incrementBlurredCount()
      return verdict
    }

    // 5. If dataUrl or data: URI is provided (e.g. from in-page canvas grab), decode instantly without network
    const rawDataUri = dataUrl || (mediaUrl && mediaUrl.startsWith('data:image') ? mediaUrl : null)
    if (rawDataUri) {
      try {
        const img = _nativeImage.createFromDataURL(rawDataUri)
        if (!img.isEmpty()) {
          const resized = img.resize({ width: 64, height: 64, quality: 'good' })
          const rawBitmap = typeof resized.toBitmap === 'function' ? resized.toBitmap() : resized.getBitmap()
          const analysis = analyzeSkinTone(rawBitmap, 64, 64, true)
          const verdict = {
            isSensitive: analysis.isSensitive,
            reason: analysis.isSensitive ? 'visual-exposure-detected' : 'clear',
            skinRatio: analysis.skinRatio,
            confidence: analysis.isSensitive ? 0.88 : 0.12
          }
          if (cacheKey) verdictCache.set(cacheKey, verdict)
          if (verdict.isSensitive) {
            amniBlurManager.incrementBlurredCount()
          }
          return verdict
        }
      } catch (e) {
        // Fall through
      }
    }

    // 6. If URL is external HTTP/HTTPS, perform on-device image analysis via network fetch
    if (mediaUrl && (mediaUrl.startsWith('http://') || mediaUrl.startsWith('https://'))) {
      return queueTask(async () => {
        try {
          const controller = new AbortController()
          const fetchTimeout = setTimeout(() => controller.abort(), 3500)

          const response = await _net.fetch(mediaUrl, {
            signal: controller.signal,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AmniBrowser/1.35',
              Referer: pageUrl || mediaUrl
            }
          })
          clearTimeout(fetchTimeout)

          if (!response.ok) {
            return { isSensitive: false, reason: 'fetch-failed' }
          }

          const arrayBuf = await response.arrayBuffer()
          const buffer = Buffer.from(arrayBuf)

          // Decode and downscale image to 64x64 for instant pixel distribution analysis
          const img = _nativeImage.createFromBuffer(buffer)
          if (img.isEmpty()) {
            return { isSensitive: false, reason: 'decode-empty' }
          }

          const resized = img.resize({ width: 64, height: 64, quality: 'good' })
          const rawBitmap = typeof resized.toBitmap === 'function' ? resized.toBitmap() : resized.getBitmap()

          const analysis = analyzeSkinTone(rawBitmap, 64, 64, true)
          const verdict = {
            isSensitive: analysis.isSensitive,
            reason: analysis.isSensitive ? 'visual-exposure-detected' : 'clear',
            skinRatio: analysis.skinRatio,
            confidence: analysis.isSensitive ? 0.85 : 0.15
          }

          if (cacheKey) verdictCache.set(cacheKey, verdict)
          if (verdict.isSensitive) {
            amniBlurManager.incrementBlurredCount()
          }
          return verdict
        } catch (e) {
          // Fail-open: allow image to display if analysis fails
          return { isSensitive: false, reason: 'analysis-fallback' }
        }
      })
    }

    // Default verdict: safe
    const defaultVerdict = { isSensitive: false, reason: 'clean' }
    if (cacheKey) verdictCache.set(cacheKey, defaultVerdict)
    return defaultVerdict
  },

  /**
   * Persistently increments blurred media count
   */
  incrementBlurredCount: function () {
    const current = settings.get('amniBlurredImagesCount') || 0
    settings.set('amniBlurredImagesCount', current + 1)
  },

  /**
   * Returns current configuration object for preloads
   */
  getConfig: function (pageUrl) {
    const enabled = settings.get('amniBlurEnabled') !== false
    const blurAmount = settings.get('amniBlurAmount') || 25
    const blurryStart = settings.get('amniBlurryStartMode') === true
    const allowClickToReveal = settings.get('amniBlurAllowClickToReveal') !== false
    const grayscale = settings.get('amniBlurGray') === true
    const blurVideos = settings.get('amniBlurVideos') !== false
    const pageShield = settings.get('amniBlurPageShield') !== false
    const whitelist = settings.get('amniBlurWhitelist') || []
    const whitelisted = pageUrl ? isWhitelisted(pageUrl, '') : false

    return {
      enabled,
      blurAmount,
      blurryStart,
      allowClickToReveal,
      grayscale,
      blurVideos,
      pageShield,
      whitelisted,
      whitelist
    }
  }
}

  // Register IPC handlers safely
  if (_ipc && _ipc.handle) {
    _ipc.handle('amniblur-get-config', (event, data) => {
      const url = (data && data.url) || ''
      return amniBlurManager.getConfig(url)
    })

    _ipc.handle('amniblur-classify-media', async (event, data) => {
      return amniBlurManager.classifyMedia(data || {})
    })

    _ipc.handle('amniblur-increment-blur-count', () => {
      amniBlurManager.incrementBlurredCount()
      return { success: true }
    })

    if (_ipc.on) {
      _ipc.on('amniblur-increment-blur-count', () => {
        amniBlurManager.incrementBlurredCount()
      })
    }

    _ipc.handle('amniblur-get-stats', () => {
      return {
        blurredCount: settings.get('amniBlurredImagesCount') || 0,
        enabled: settings.get('amniBlurEnabled') !== false,
        blurAmount: settings.get('amniBlurAmount') || 25,
        blurryStart: settings.get('amniBlurryStartMode') === true,
        allowClickToReveal: settings.get('amniBlurAllowClickToReveal') !== false,
        whitelistCount: (settings.get('amniBlurWhitelist') || []).length
      }
    })

    _ipc.handle('amniblur-toggle-site-whitelist', (event, hostname) => {
      const clean = cleanHostname(hostname)
      if (!clean) return { success: false }

      const list = settings.get('amniBlurWhitelist') || []
      const idx = list.indexOf(clean)
      let isWhitelistedNow = false

      if (idx >= 0) {
        list.splice(idx, 1)
        isWhitelistedNow = false
      } else {
        list.push(clean)
        isWhitelistedNow = true
      }

      settings.set('amniBlurWhitelist', list)
      return { success: true, whitelisted: isWhitelistedNow, list }
    })
  }

  if (typeof module !== 'undefined') {
    module.exports = amniBlurManager
  }
})()
