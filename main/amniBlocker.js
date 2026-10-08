/* Amni Blocker: Core Content Filtering and Protection Engine */
/* Native port of AmniShield-Extension for Amni Browser */
/* Zero-Emoji Policy strictly enforced. All tags use clean text formatting. */

/**
 * Default harmful keywords: gambling, betting, liquor, usury, and occult/astrology.
 * These are evaluated with word-boundary checks against URLs and search queries.
 */
const DEFAULT_HARMFUL_KEYWORDS = [
  'betting', 'casino', 'gambling', 'poker', 'roulette', 'lottery', 'sportsbook',
  'liquor', 'vodka', 'whiskey', 'alcohol', 'beer', 'tequila',
  'riba', 'astrology', 'horoscope', 'tarot', 'occult', 'pagan'
]

/**
 * Default adult keywords: explicit content, pornographic services, and adult platforms.
 */
const DEFAULT_ADULT_KEYWORDS = [
  'porn', 'xxx', 'erotic', 'naked', 'nude', 'nudity', 'lust', 'lewd',
  'nsfw', 'fetish', 'escort', 'hookup', 'camgirl', 'camguy', 'sugarbaby', 'sugardaddy',
  'anal', 'oral', 'bdsm', 'bondage', 'orgasm', 'orgy', 'sensual', 'seductive', 'provocative',
  'pornhub', 'xvideos', 'xhamster', 'xnxx', 'redtube', 'youporn', 'brazzers',
  'bangbros', 'pornstar', 'hentai', 'ecchi', 'jav', 'masturbat',
  'spankbang', 'onlyfans', 'chaturbate', 'cam4', 'bongacams', 'adultfriendfinder', 'tiktokporn'
]

/**
 * High-performance O(1) set of major adult tube, cam, and explicit domains.
 */
const DEFAULT_ADULT_DOMAINS_LIST = [
  // Major Tube & Video Sites
  'pornhub.com', 'xvideos.com', 'xhamster.com', 'xnxx.com', 'redtube.com',
  'youporn.com', 'brazzers.com', 'bangbros.com', 'spankbang.com', 'porn.com',
  'sex.com', 'tnaflix.com', 'eporner.com', 'tube8.com', 'xvideos2.com',
  'beeg.com', 'empflix.com', 'faphouse.com', 'heavy-r.com', 'vixen.com',
  'blacked.com', 'naughtyamerica.com', 'realitykings.com', 'mofos.com',
  'digitalplayground.com', 'wicked.com', 'txxx.com', 'hclips.com', 'upornia.com',
  'hdzog.com', 'vjav.com', 'xanimeporn.com', 'javhd.com', 'javmost.com',
  'r18.com', 'dromaeo.com',

  // Cam & Live Show Networks
  'chaturbate.com', 'cam4.com', 'bongacams.com', 'livejasmin.com', 'stripchat.com',
  'myfreecams.com', 'camster.com', 'camsoda.com', 'flirt4free.com', 'streamate.com',
  'imlive.com', 'jasmin.com',

  // Adult Creator & Subscription Platforms
  'onlyfans.com', 'fansly.com', 'manyvids.com', 'loyalfans.com', 'fanvue.com',
  'justfor.fans', 'nudestars.com', 'adultfriendfinder.com',

  // Hentai & Anime Adult Sites
  'hentaihaven.xxx', 'nhentai.net', 'gelbooru.com', 'rule34.xxx', 'rule34.paheal.net',
  'e-hentai.org', 'exhentai.org', 'hanime.tv', 'hentaidude.com', 'hentai2read.com',
  'tbib.org', 'hitomi.la', 'asmhentai.com', 'pururin.to',

  // Adult Image & Gallery Sites
  'imagefap.com', 'pornpics.com', 'fapdu.com', 'erome.com', 'bazoocam.org'
]

const ADULT_DOMAINS_SET = new Set(DEFAULT_ADULT_DOMAINS_LIST)

// Words that require exact start/end boundary isolation to avoid false-positives
const STRICT_BOUNDARIES = new Set(['anal', 'oral', 'jav', 'xxx', 'lust', 'beer'])

/**
 * Compiles keyword array into an optimized case-insensitive regex.
 */
function buildKeywordRegex (keywords) {
  const parts = keywords.map(function (kw) {
    if (STRICT_BOUNDARIES.has(kw)) {
      return '\\b' + kw + '\\b'
    }
    return '\\b' + kw
  })
  return new RegExp(parts.join('|'), 'i')
}

let adultRegex = null
let harmfulRegex = null

function getAdultRegex () {
  if (!adultRegex) {
    adultRegex = buildKeywordRegex(DEFAULT_ADULT_KEYWORDS)
  }
  return adultRegex
}

function getHarmfulRegex () {
  if (!harmfulRegex) {
    harmfulRegex = buildKeywordRegex(DEFAULT_HARMFUL_KEYWORDS)
  }
  return harmfulRegex
}

/**
 * Extracts normalized hostname from URL string without www prefix.
 */
function cleanHostname (urlStr) {
  try {
    const parsed = new URL(urlStr)
    return parsed.hostname.toLowerCase().replace(/^www\./, '')
  } catch (e) {
    return ''
  }
}

/**
 * Checks domain or sub-domain matching.
 */
function isDomainMatch (domain, candidate) {
  const c = candidate.toLowerCase().replace(/^www\./, '')
  return domain === c || domain.endsWith('.' + c)
}

/**
 * Extracts and decodes search query text if the URL represents a search engine query.
 */
function extractSearchQueryText (urlStr) {
  try {
    const parsed = new URL(urlStr)
    const searchParamKeys = ['q', 'query', 'p', 'search_query', 'wd', 'text']
    for (const key of searchParamKeys) {
      const val = parsed.searchParams.get(key)
      if (val) {
        return decodeURIComponent(val.replace(/\+/g, ' ')).toLowerCase()
      }
    }
  } catch (e) {
    // ignore
  }
  return ''
}

var amniBlocker = {
  /**
   * Fast O(1) domain match against known explicit adult domains.
   */
  isAdultDomain: function (domain) {
    if (!domain) return false
    if (ADULT_DOMAINS_SET.has(domain)) return true
    for (const d of ADULT_DOMAINS_SET) {
      if (domain.endsWith('.' + d)) return true
    }
    return false
  },

  /**
   * Checks if user has explicitly allowed this domain in settings.
   */
  isAllowedByUser: function (domain) {
    const allowed = settings.get('amniCustomAllowedDomains') || []
    return allowed.some(function (d) {
      return isDomainMatch(domain, d)
    })
  },

  /**
   * Checks if user has explicitly added this domain to their custom blocklist.
   */
  isBlockedByUser: function (domain) {
    const blocked = settings.get('amniCustomBlockedDomains') || []
    return blocked.some(function (d) {
      return isDomainMatch(domain, d)
    })
  },

  /**
   * Primary evaluation function called before any network request or navigation.
   * Returns:
   *   { blocked: boolean, reason?: string, groupName?: string, domain?: string, message?: string }
   */
  evaluate: function (urlStr) {
    if (!urlStr || typeof urlStr !== 'string') {
      return { blocked: false }
    }

    // Skip internal browser schemes and non-web protocols
    if (
      urlStr.startsWith('min://') ||
      urlStr.startsWith('about:') ||
      urlStr.startsWith('file://') ||
      urlStr.startsWith('chrome://') ||
      urlStr.startsWith('devtools://')
    ) {
      return { blocked: false }
    }

    const domain = cleanHostname(urlStr)
    if (!domain) {
      return { blocked: false }
    }

    // Check user allowlist first (bypass all filters for allowed domain)
    if (amniBlocker.isAllowedByUser(domain)) {
      return { blocked: false }
    }

    // 1. User custom blocked domains
    if (amniBlocker.isBlockedByUser(domain)) {
      return {
        blocked: true,
        reason: 'custom-block',
        groupName: 'Custom Blocklist',
        domain: domain,
        message: 'This domain is restricted by your custom blocking rules.'
      }
    }

    // Safe decoding of URL path and queries to inspect %-encoded attempts
    let decodedUrl = urlStr
    try {
      decodedUrl = decodeURI(urlStr)
    } catch (e) {
      decodedUrl = urlStr
    }

    const searchQuery = extractSearchQueryText(urlStr)

    // 2. Adult / NSFW Content Protection (Enabled by default)
    const adultEnabled = settings.get('amniAdultContentEnabled') !== false
    if (adultEnabled) {
      const isAdultHost = amniBlocker.isAdultDomain(domain)
      const matchesAdultKw = getAdultRegex().test(decodedUrl) || (searchQuery && getAdultRegex().test(searchQuery))

      if (isAdultHost || matchesAdultKw) {
        return {
          blocked: true,
          reason: 'adult-content',
          groupName: 'Adult / NSFW Content',
          domain: domain,
          message: 'Blocked by AmniShield Adult Content Protection to guard your gaze and well-being.'
        }
      }
    }

    // 3. Harmful Content Protection (Gambling, Usury, Paganism/Horoscopes - Enabled by default)
    const harmfulEnabled = settings.get('amniHarmfulContentEnabled') !== false
    if (harmfulEnabled) {
      const matchesHarmfulKw = getHarmfulRegex().test(decodedUrl) || (searchQuery && getHarmfulRegex().test(searchQuery))
      if (matchesHarmfulKw) {
        return {
          blocked: true,
          reason: 'harmful-content',
          groupName: 'Ethical & Harmful Filter',
          domain: domain,
          message: 'Blocked by AmniShield Ethical Filter (Gambling, Usury, or Prohibited Distraction).'
        }
      }
    }

    return { blocked: false }
  },

  /**
   * Persistently increments blocked item counter for user statistics.
   */
  incrementBlockedCount: function () {
    const current = settings.get('amniBlockedCount') || 0
    settings.set('amniBlockedCount', current + 1)
  }
}

// Register IPC handlers for renderer queries
if (typeof ipc !== 'undefined' && ipc && ipc.handle) {
  ipc.handle('amni-blocker-get-stats', function () {
    return {
      blockedCount: settings.get('amniBlockedCount') || 0,
      adultEnabled: settings.get('amniAdultContentEnabled') !== false,
      harmfulEnabled: settings.get('amniHarmfulContentEnabled') !== false,
      customBlockedCount: (settings.get('amniCustomBlockedDomains') || []).length,
      customAllowedCount: (settings.get('amniCustomAllowedDomains') || []).length
    }
  })
}

if (typeof module !== 'undefined') {
  module.exports = amniBlocker
}
