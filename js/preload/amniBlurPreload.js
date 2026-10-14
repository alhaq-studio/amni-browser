/* AmniBlur (AmniHaze): On-Device Visual Media Moderation & Screen Masking Engine */
/* Native component for Amni Browser */
/* Zero-Emoji Policy strictly enforced across all code, comments, logs, and UI. */

(function () {
  'use strict'

  // Avoid running in internal browser pages
  const currentUrl = window.location.href || ''
  if (currentUrl.startsWith('min://') || currentUrl.startsWith('chrome:')) {
    return
  }

  if (window.__amniblur_injected) return
  window.__amniblur_injected = true

  // Dimension thresholds: Ignore tiny icons, avatars, badges, and layout spacers
  const MIN_MEDIA_WIDTH = 60
  const MIN_MEDIA_HEIGHT = 60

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

  let activeConfig = {
    enabled: true,
    blurAmount: 25,
    blurryStart: false,
    allowClickToReveal: true,
    grayscale: false,
    blurVideos: true,
    pageShield: true,
    whitelisted: false,
    whitelist: []
  }

  let styleSheetElement = null
  let isShieldToastShown = false
  let analysisCanvas = null
  let analysisCtx = null
  let activeVideoObserver = null

  function cleanHostname (urlStr) {
    if (!urlStr || typeof urlStr !== 'string') return ''
    try {
      const parsed = new URL(urlStr)
      return parsed.hostname.toLowerCase().replace(/^www\./, '')
    } catch (e) {
      return ''
    }
  }

  function isCurrentSiteWhitelisted () {
    const host = cleanHostname(window.location.href)
    if (!host) return false
    const list = activeConfig.whitelist || []
    return list.some(item => {
      const clean = cleanHostname(item) || item.toLowerCase().replace(/^www\./, '')
      return host === clean || host.endsWith('.' + clean)
    })
  }

  function getAnalysisContext () {
    if (!analysisCanvas) {
      analysisCanvas = document.createElement('canvas')
      analysisCanvas.width = 64
      analysisCanvas.height = 64
      analysisCtx = analysisCanvas.getContext('2d', { willReadFrequently: true })
    }
    return analysisCtx
  }

  /**
   * Computer Vision Skin-Tone and Chromatic Geometry Evaluation
   * Runs natively in-page using YCbCr color space analysis
   */
  function evaluatePixelBuffer (rawBuffer, width, height, isBGRA = false) {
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

  function injectOrUpdateStyles (config) {
    if (!styleSheetElement) {
      styleSheetElement = document.createElement('style')
      styleSheetElement.id = 'amniblur-styles'
      const target = document.head || document.documentElement
      if (target) {
        target.appendChild(styleSheetElement)
      } else {
        document.addEventListener('DOMContentLoaded', () => {
          (document.head || document.documentElement).appendChild(styleSheetElement)
        }, { once: true })
      }
    }

    if (!config || !config.enabled || config.whitelisted) {
      styleSheetElement.textContent = ''
      return
    }

    const blurAmount = Math.max(15, parseInt(config.blurAmount, 10) || 25)
    const grayFilter = config.grayscale ? 'grayscale(100%)' : ''

    styleSheetElement.textContent = `
      img.amniblur-masked, video.amniblur-masked, canvas.amniblur-masked, [style*='background-image'].amniblur-masked,
      img.amngaze-blur, video.amngaze-blur, canvas.amngaze-blur, [style*='background-image'].amngaze-blur,
      html[data-amniblur-lockdown='true'] img, html[data-amniblur-lockdown='true'] video, html[data-amniblur-lockdown='true'] canvas,
      html[data-amniblur-lockdown='true'] [style*='background-image'], html[data-amniblur-lockdown='true'] picture,
      html[data-amngaze-nsfw-lockdown='true'] img, html[data-amngaze-nsfw-lockdown='true'] video, html[data-amngaze-nsfw-lockdown='true'] canvas,
      html[data-amngaze-nsfw-lockdown='true'] [style*='background-image'], html[data-amngaze-nsfw-lockdown='true'] picture {
        filter: blur(${blurAmount}px) ${grayFilter} !important;
        transition: filter 0.2s cubic-bezier(0.16, 1, 0.3, 1) !important;
        cursor: pointer !important;
        user-select: none !important;
        opacity: unset !important;
      }

      .amniblur-masked.amniblur-masked-gray, .amngaze-blur.amniblur-masked-gray {
        filter: blur(${blurAmount}px) grayscale(100%) !important;
      }

      .amniblur-temp, .amngaze-blur-temp {
        animation: amniblur-blur-temp 14000ms ease-in-out forwards !important;
      }

      @keyframes amniblur-blur-temp {
        0% { visibility: hidden; }
        25% { visibility: hidden; }
        30% { visibility: visible; filter: blur(${blurAmount}px) ${grayFilter}; }
        95% { filter: blur(${blurAmount}px) ${grayFilter}; }
        100% { visibility: visible; filter: unset; }
      }

      .amniblur-revealed, .amngaze-revealed {
        filter: none !important;
        transition: filter 0.25s cubic-bezier(0.16, 1, 0.3, 1) !important;
      }

      #amniblur-shield-toast, .amngaze-shield-toast {
        position: fixed !important;
        bottom: 24px !important;
        right: 24px !important;
        z-index: 2147483647 !important;
        max-width: 380px !important;
        width: calc(100vw - 48px) !important;
        background: rgba(15, 23, 42, 0.95) !important;
        backdrop-filter: blur(16px) !important;
        -webkit-backdrop-filter: blur(16px) !important;
        border: 1px solid rgba(56, 189, 248, 0.35) !important;
        border-radius: 12px !important;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5), 0 0 15px rgba(56, 189, 248, 0.2) !important;
        color: #f8fafc !important;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important;
        font-size: 13px !important;
        line-height: 1.5 !important;
        padding: 14px 16px !important;
        box-sizing: border-box !important;
        pointer-events: auto !important;
        animation: amniblur-slide-in 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards !important;
      }

      @keyframes amniblur-slide-in {
        from { transform: translateY(20px); opacity: 0; }
        to { transform: translateY(0); opacity: 1; }
      }

      .amniblur-toast-header {
        display: flex !important;
        align-items: center !important;
        justify-content: space-between !important;
        margin-bottom: 6px !important;
      }

      .amniblur-toast-title {
        display: flex !important;
        align-items: center !important;
        gap: 8px !important;
        font-weight: 600 !important;
        font-size: 13px !important;
        color: #38bdf8 !important;
      }

      .amniblur-toast-close {
        background: transparent !important;
        border: none !important;
        color: #94a3b8 !important;
        font-size: 16px !important;
        cursor: pointer !important;
        padding: 2px 6px !important;
        border-radius: 4px !important;
        line-height: 1 !important;
      }

      .amniblur-toast-close:hover {
        color: #f8fafc !important;
        background: rgba(255, 255, 255, 0.1) !important;
      }

      .amniblur-toast-body {
        color: #cbd5e1 !important;
        font-size: 12px !important;
        margin-bottom: 12px !important;
      }

      .amniblur-toast-actions {
        display: flex !important;
        gap: 8px !important;
        justify-content: flex-end !important;
      }

      .amniblur-btn-unshield {
        background: rgba(239, 68, 68, 0.18) !important;
        border: 1px solid rgba(239, 68, 68, 0.45) !important;
        color: #fca5a5 !important;
        font-weight: 600 !important;
        font-size: 12px !important;
        padding: 5px 12px !important;
        border-radius: 6px !important;
        cursor: pointer !important;
        transition: all 0.2s !important;
      }

      .amniblur-btn-unshield:hover {
        background: rgba(239, 68, 68, 0.35) !important;
        color: #fff !important;
      }

      .amniblur-btn-dismiss {
        background: rgba(255, 255, 255, 0.1) !important;
        border: 1px solid rgba(255, 255, 255, 0.18) !important;
        color: #e2e8f0 !important;
        font-size: 12px !important;
        padding: 5px 12px !important;
        border-radius: 6px !important;
        cursor: pointer !important;
        transition: all 0.2s !important;
      }

      .amniblur-btn-dismiss:hover {
        background: rgba(255, 255, 255, 0.2) !important;
        color: #fff !important;
      }
    `
  }

  function showShieldToast () {
    if (isShieldToastShown || !activeConfig || !activeConfig.pageShield) return
    if (!document.body || document.getElementById('amniblur-shield-toast')) return
    isShieldToastShown = true

    const toast = document.createElement('div')
    toast.id = 'amniblur-shield-toast'
    toast.className = 'amniblur-shield-toast'

    const shieldSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>'

    toast.innerHTML = `
      <div class="amniblur-toast-header">
        <div class="amniblur-toast-title">
          ${shieldSvg}
          <span>AmniHaze Page Shield Active</span>
        </div>
        <button class="amniblur-toast-close" id="amniblur-toast-close-btn" aria-label="Dismiss">&times;</button>
      </div>
      <div class="amniblur-toast-body">
        Explicit content detected. All media on this page is shielded for your protection.
      </div>
      <div class="amniblur-toast-actions">
        <button class="amniblur-btn-unshield" id="amniblur-toast-unshield-btn">Unshield Page</button>
        <button class="amniblur-btn-dismiss" id="amniblur-toast-dismiss-btn">Dismiss</button>
      </div>
    `
    document.body.appendChild(toast)

    function dismiss () {
      toast.style.transition = 'opacity 0.25s, transform 0.25s'
      toast.style.opacity = '0'
      toast.style.transform = 'translateY(20px)'
      setTimeout(() => { if (toast.parentNode) toast.remove() }, 260)
    }

    const closeBtn = document.getElementById('amniblur-toast-close-btn')
    const dismissBtn = document.getElementById('amniblur-toast-dismiss-btn')
    const unshieldBtn = document.getElementById('amniblur-toast-unshield-btn')

    if (closeBtn) closeBtn.addEventListener('click', dismiss)
    if (dismissBtn) dismissBtn.addEventListener('click', dismiss)
    if (unshieldBtn) {
      unshieldBtn.addEventListener('click', () => {
        unshieldCurrentPage()
        dismiss()
      })
    }

    setTimeout(() => {
      if (document.body && document.body.contains(toast)) dismiss()
    }, 12000)
  }

  function triggerPageWideNsfwProtection () {
    if (!document.documentElement) return
    if (!activeConfig || !activeConfig.pageShield) return
    if (document.documentElement.dataset.amniblurLockdown === 'true') return

    document.documentElement.dataset.amniblurLockdown = 'true'
    document.documentElement.dataset.amngazeNsfwLockdown = 'true'

    document.querySelectorAll('img, video, canvas, [style*="background-image"]').forEach(el => {
      el.classList.add('amniblur-masked')
      el.classList.add('amngaze-blur')
    })

    showShieldToast()
  }

  function unshieldCurrentPage () {
    if (document.documentElement) {
      document.documentElement.dataset.amniblurLockdown = 'false'
      document.documentElement.removeAttribute('data-amniblur-lockdown')
      document.documentElement.dataset.amngazeNsfwLockdown = 'false'
      document.documentElement.removeAttribute('data-amngaze-nsfw-lockdown')
    }

    document.querySelectorAll('.amniblur-masked, .amngaze-blur').forEach((el) => {
      el.classList.remove('amniblur-masked')
      el.classList.remove('amngaze-blur')
      el.classList.remove('amniblur-masked-gray')
      el.classList.remove('amniblur-temp')
      el.classList.remove('amngaze-blur-temp')
      el.dataset.amniblurStatus = 'unshielded'
    })
  }

  function extractMediaUrl (element) {
    if (element.tagName === 'IMG') {
      return element.currentSrc || element.src || ''
    }
    if (element.tagName === 'VIDEO') {
      return element.poster || element.currentSrc || element.src || ''
    }
    if (element.tagName === 'CANVAS') {
      return ''
    }
    const bg = window.getComputedStyle(element).backgroundImage || ''
    const match = bg.match(/url\(['"]?([^'"]+)['"]?\)/i)
    return match ? match[1] : ''
  }

  function evaluateElementDimensions (element) {
    const rect = element.getBoundingClientRect()
    const w = rect.width || element.clientWidth || element.naturalWidth || element.videoWidth || 0
    const h = rect.height || element.clientHeight || element.naturalHeight || element.videoHeight || 0
    return { width: Math.round(w), height: Math.round(h) }
  }

  function notifyIncrementBlurCount () {
    if (typeof ipc !== 'undefined' && ipc) {
      if (ipc.send) {
        ipc.send('amniblur-increment-blur-count')
      } else if (ipc.invoke) {
        ipc.invoke('amniblur-increment-blur-count').catch(() => {})
      }
    }
  }

  function applyMaskToElement (element, reason = 'detected') {
    element.classList.add('amniblur-masked')
    element.classList.add('amngaze-blur')
    element.classList.remove('amniblur-temp')
    element.classList.remove('amngaze-blur-temp')

    if (activeConfig && activeConfig.grayscale) {
      element.classList.add('amniblur-masked-gray')
    }
    element.dataset.amniblurStatus = 'masked'
    element.dataset.amniblurReason = reason

    notifyIncrementBlurCount()

    // Attach click-to-reveal handler if enabled
    if (activeConfig && activeConfig.allowClickToReveal && !element.dataset.amniblurRevealAttached) {
      element.dataset.amniblurRevealAttached = 'true'
      element.addEventListener('click', function onMaskClick (e) {
        if (element.classList.contains('amniblur-masked') || element.classList.contains('amngaze-blur')) {
          e.preventDefault()
          e.stopPropagation()
          element.classList.toggle('amniblur-revealed')
          element.classList.toggle('amngaze-revealed')
        }
      }, true)
    }
  }

  /**
   * Evaluates media element:
   * 1. Fast URL / CDN / keyword matching
   * 2. In-page 64x64 canvas pixel sampling (instant local computer vision)
   * 3. IPC fallback to main process if canvas is cross-origin tainted
   */
  async function processMediaElement (element) {
    if (!element || !element.isConnected) return
    if (element.dataset.amniblurStatus === 'masked' || element.dataset.amniblurStatus === 'clear' || element.dataset.amniblurStatus === 'unshielded') return
    if (!activeConfig || !activeConfig.enabled || isCurrentSiteWhitelisted()) return

    // If page is currently in lockdown, mask immediately
    if (document.documentElement?.dataset?.amniblurLockdown === 'true' || document.documentElement?.dataset?.amngazeNsfwLockdown === 'true') {
      applyMaskToElement(element, 'page-lockdown')
      return
    }

    const dims = evaluateElementDimensions(element)

    const mediaUrl = extractMediaUrl(element)

    // Fast-path 1: Check explicit CDN domains immediately
    if (mediaUrl) {
      const mediaHost = cleanHostname(mediaUrl)
      if (mediaHost) {
        for (const cdn of EXPLICIT_CDN_DOMAINS) {
          if (mediaHost === cdn || mediaHost.endsWith('.' + cdn)) {
            applyMaskToElement(element, 'explicit-cdn')
            triggerPageWideNsfwProtection()
            return
          }
        }
      }

      // Fast-path 2: Check explicit keywords in URL / path immediately
      if (EXPLICIT_MEDIA_PATH_REGEX.test(mediaUrl)) {
        applyMaskToElement(element, 'explicit-path')
        triggerPageWideNsfwProtection()
        return
      }
    }

    // Blurry-Start mode: apply temporary blur immediately while loading/evaluating
    if (activeConfig.blurryStart) {
      element.classList.add('amniblur-temp')
      element.classList.add('amngaze-blur-temp')
    }

    // If element is an image not yet loaded, wait for load event
    if (element.tagName === 'IMG' && !element.complete) {
      if (!element.dataset.amniblurWaitingLoad) {
        element.dataset.amniblurWaitingLoad = 'true'
        element.addEventListener('load', () => {
          delete element.dataset.amniblurWaitingLoad
          processMediaElement(element)
        }, { once: true })
        element.addEventListener('error', () => {
          delete element.dataset.amniblurWaitingLoad
          element.classList.remove('amniblur-temp')
          element.classList.remove('amngaze-blur-temp')
        }, { once: true })
      }
      return
    }

    // Skip tiny icons, spacers, tracking pixels
    if (dims.width > 0 && dims.height > 0 && (dims.width < MIN_MEDIA_WIDTH || dims.height < MIN_MEDIA_HEIGHT)) {
      element.classList.remove('amniblur-temp')
      element.classList.remove('amngaze-blur-temp')
      element.dataset.amniblurStatus = 'skipped'
      return
    }

    element.dataset.amniblurStatus = 'evaluating'

    // Attempt Fast-Path 3: Local In-Page Canvas Analysis for IMG elements
    if (element.tagName === 'IMG') {
      try {
        const ctx = getAnalysisContext()
        ctx.clearRect(0, 0, 64, 64)
        ctx.drawImage(element, 0, 0, 64, 64)
        const imgData = ctx.getImageData(0, 0, 64, 64)
        const verdict = evaluatePixelBuffer(imgData.data, 64, 64, false)

        element.classList.remove('amniblur-temp')
        element.classList.remove('amngaze-blur-temp')

        if (verdict && verdict.isSensitive) {
          applyMaskToElement(element, 'visual-exposure')
          if (verdict.skinRatio > 0.45 && activeConfig.pageShield) {
            triggerPageWideNsfwProtection()
          }
        } else {
          element.dataset.amniblurStatus = 'clear'
        }
        return
      } catch (corsErr) {
        // Canvas is cross-origin tainted: proceed to IPC fallback below
      }
    }

    // Video handling: register with video frame observer
    if (element.tagName === 'VIDEO') {
      if (activeConfig.blurVideos && activeVideoObserver) {
        activeVideoObserver.observe(element)
      }
      element.classList.remove('amniblur-temp')
      element.classList.remove('amngaze-blur-temp')
      element.dataset.amniblurStatus = 'clear'
      return
    }

    // Fallback: IPC Classification in Main Process
    try {
      if (typeof ipc === 'undefined' || !ipc || !ipc.invoke) {
        element.classList.remove('amniblur-temp')
        element.classList.remove('amngaze-blur-temp')
        element.dataset.amniblurStatus = 'clear'
        return
      }

      const verdict = await ipc.invoke('amniblur-classify-media', {
        mediaUrl: mediaUrl,
        pageUrl: window.location.href,
        tagName: element.tagName,
        width: dims.width,
        height: dims.height
      })

      element.classList.remove('amniblur-temp')
      element.classList.remove('amngaze-blur-temp')

      if (verdict && verdict.isSensitive) {
        applyMaskToElement(element, verdict.reason || 'classified-sensitive')
        if (verdict.confidence && verdict.confidence >= 0.95 && activeConfig.pageShield) {
          triggerPageWideNsfwProtection()
        }
      } else {
        element.dataset.amniblurStatus = 'clear'
      }
    } catch (e) {
      element.classList.remove('amniblur-temp')
      element.classList.remove('amngaze-blur-temp')
      element.dataset.amniblurStatus = 'clear'
    }
  }

  function sampleVideoFrame (video) {
    if (!video || !video.isConnected || video.paused || video.ended) return
    if (video.dataset.amniblurStatus === 'masked' || video.dataset.amniblurStatus === 'unshielded') return
    if (!activeConfig || !activeConfig.enabled || !activeConfig.blurVideos || isCurrentSiteWhitelisted()) return

    try {
      const ctx = getAnalysisContext()
      ctx.clearRect(0, 0, 64, 64)
      ctx.drawImage(video, 0, 0, 64, 64)
      const imgData = ctx.getImageData(0, 0, 64, 64)
      const verdict = evaluatePixelBuffer(imgData.data, 64, 64, false)

      if (verdict && verdict.isSensitive) {
        applyMaskToElement(video, 'video-exposure')
        if (verdict.skinRatio > 0.45 && activeConfig.pageShield) {
          triggerPageWideNsfwProtection()
        }
      }
    } catch (e) {
      // Ignored: video canvas may be cross-origin
    }
  }

  function setupVideoMonitoring () {
    if (typeof IntersectionObserver === 'undefined') return

    activeVideoObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        const video = entry.target
        if (entry.isIntersecting && !video.paused && !video.ended) {
          scheduleVideoSampling(video)
        }
      })
    }, { threshold: [0, 0.25] })
  }

  function scheduleVideoSampling (video) {
    if (!video || !video.isConnected || video.paused || video.ended) return
    if (video.dataset.amniblurStatus === 'masked') return

    if (typeof video.requestVideoFrameCallback === 'function') {
      video.requestVideoFrameCallback(() => {
        sampleVideoFrame(video)
        setTimeout(() => scheduleVideoSampling(video), 400)
      })
    } else {
      sampleVideoFrame(video)
      setTimeout(() => scheduleVideoSampling(video), 500)
    }
  }

  function scanExistingElements () {
    const imgs = document.getElementsByTagName('img')
    for (let i = 0; i < imgs.length; i++) {
      processMediaElement(imgs[i])
    }

    if (activeConfig && activeConfig.blurVideos) {
      const vids = document.getElementsByTagName('video')
      for (let i = 0; i < vids.length; i++) {
        const vid = vids[i]
        processMediaElement(vid)
        if (!vid.dataset.amniblurPlayListenerAttached) {
          vid.dataset.amniblurPlayListenerAttached = 'true'
          vid.addEventListener('play', () => scheduleVideoSampling(vid))
          vid.addEventListener('playing', () => scheduleVideoSampling(vid))
        }
      }
    }
  }

  function setupMutationObserver () {
    let scanTimeout = null
    const pendingNodes = new Set()

    const observer = new MutationObserver(function (mutations) {
      for (let i = 0; i < mutations.length; i++) {
        const mutation = mutations[i]
        if (mutation.type === 'childList') {
          for (let j = 0; j < mutation.addedNodes.length; j++) {
            const node = mutation.addedNodes[j]
            if (node.nodeType === 1) { // ELEMENT_NODE
              pendingNodes.add(node)
            }
          }
        } else if (mutation.type === 'attributes') {
          const target = mutation.target
          if (target && target.nodeType === 1) {
            target.dataset.amniblurStatus = ''
            pendingNodes.add(target)
          }
        }
      }

      if (pendingNodes.size > 0 && !scanTimeout) {
        scanTimeout = setTimeout(function () {
          scanTimeout = null
          pendingNodes.forEach(function (node) {
            if (node.tagName === 'IMG' || node.tagName === 'VIDEO') {
              processMediaElement(node)
            } else if (typeof node.getElementsByTagName === 'function') {
              const subImgs = node.getElementsByTagName('img')
              for (let k = 0; k < subImgs.length; k++) {
                processMediaElement(subImgs[k])
              }
              if (activeConfig && activeConfig.blurVideos) {
                const subVids = node.getElementsByTagName('video')
                for (let k = 0; k < subVids.length; k++) {
                  processMediaElement(subVids[k])
                }
              }
            }
          })
          pendingNodes.clear()
        }, 50)
      }
    })

    observer.observe(document.documentElement || document, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src', 'srcset', 'style']
    })
  }

  // Intercept Single Page App navigations (YouTube, Twitter/X, Reddit, Instagram)
  function hookHistoryEvents () {
    const handleUrlChange = () => {
      setTimeout(() => {
        if (isCurrentSiteWhitelisted()) {
          unshieldCurrentPage()
        } else {
          scanExistingElements()
        }
      }, 100)
    }

    const originalPushState = history.pushState
    history.pushState = function () {
      const res = originalPushState.apply(this, arguments)
      handleUrlChange()
      return res
    }

    const originalReplaceState = history.replaceState
    history.replaceState = function () {
      const res = originalReplaceState.apply(this, arguments)
      handleUrlChange()
      return res
    }

    window.addEventListener('popstate', handleUrlChange)
    window.addEventListener('hashchange', handleUrlChange)
  }

  // Initialize AmniBlur in page
  async function initialize () {
    try {
      setupVideoMonitoring()

      if (typeof ipc !== 'undefined' && ipc && ipc.invoke) {
        const config = await ipc.invoke('amniblur-get-config', { url: window.location.href })
        if (config) {
          activeConfig = Object.assign({}, activeConfig, config)
        }

        // Live settings update listener from main process
        if (ipc.on) {
          ipc.on('amniblur-config-changed', (event, updatedConfig) => {
            if (updatedConfig) {
              activeConfig = Object.assign({}, activeConfig, updatedConfig)
              injectOrUpdateStyles(activeConfig)
              if (!activeConfig.enabled || isCurrentSiteWhitelisted()) {
                unshieldCurrentPage()
              } else {
                scanExistingElements()
              }
            }
          })
        }
      }

      injectOrUpdateStyles(activeConfig)

      if (activeConfig.enabled && !isCurrentSiteWhitelisted()) {
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', function () {
            scanExistingElements()
            setupMutationObserver()
            hookHistoryEvents()
          }, { once: true })
        } else {
          scanExistingElements()
          setupMutationObserver()
          hookHistoryEvents()
        }
      }
    } catch (e) {
      // Fail-open: prevent page interruption
    }
  }

  initialize()
})()
