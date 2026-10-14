/* Extension Action Bar Controller for Amni Browser */
/* Manages rendering, badges, and click interaction for extension action buttons */
/* Zero-Emoji Policy strictly enforced. All tags use clean text formatting. */

var extensionActionBar = {
  container: null,
  actions: [],

  initialize: function () {
    extensionActionBar.container = document.getElementById('extension-action-bar')
    if (!extensionActionBar.container) {
      return
    }

    // Request initial extension actions
    if (typeof ipc !== 'undefined' && ipc.invoke) {
      ipc.invoke('extension-get-actions').then(function (actions) {
        if (Array.isArray(actions)) {
          extensionActionBar.render(actions)
        }
      }).catch(function (err) {
        console.error('[ERROR] Failed to fetch extension actions:', err)
      })

      // Listen for updates to extension list
      ipc.on('extension-list-updated', function (e, actions) {
        if (Array.isArray(actions)) {
          extensionActionBar.render(actions)
        }
      })

      // Listen for updates to specific extension action (badge, title, icon)
      ipc.on('extension-action-updated', function (e, actionData) {
        if (actionData && actionData.id) {
          extensionActionBar.updateAction(actionData)
        }
      })
    }
  },

  render: function (actions) {
    if (!extensionActionBar.container && typeof document !== 'undefined') {
      extensionActionBar.container = document.getElementById('extension-action-bar')
    }
    if (!extensionActionBar.container) {
      return
    }

    extensionActionBar.actions = actions
    extensionActionBar.container.innerHTML = ''

    if (!actions || actions.length === 0) {
      return
    }

    actions.forEach(function (action) {
      var button = extensionActionBar.createActionButton(action)
      extensionActionBar.container.appendChild(button)
    })
  },

  createActionButton: function (action) {
    var button = document.createElement('button')
    button.className = 'navbar-action-button extension-action-button'
    button.setAttribute('data-extension-id', action.id)
    button.setAttribute('title', action.title || action.name || 'Extension')
    button.setAttribute('aria-label', action.title || action.name || 'Extension')
    button.setAttribute('tabindex', '-1')

    // Extension Icon
    if (action.icon) {
      var img = document.createElement('img')
      img.className = 'extension-action-icon'
      img.src = action.icon
      img.alt = ''
      img.onerror = function () {
        img.style.display = 'none'
        var svgFallback = button.querySelector('.extension-action-fallback-icon')
        if (svgFallback) {
          svgFallback.style.display = 'inline-block'
        }
      }
      button.appendChild(img)
    }

    // SVG Fallback Icon (clean extension puzzle icon)
    var fallbackSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    fallbackSvg.setAttribute('class', 'extension-action-fallback-icon')
    fallbackSvg.setAttribute('viewBox', '0 0 24 24')
    fallbackSvg.setAttribute('fill', 'none')
    fallbackSvg.setAttribute('stroke', 'currentColor')
    fallbackSvg.setAttribute('stroke-width', '2')
    fallbackSvg.setAttribute('stroke-linecap', 'round')
    fallbackSvg.setAttribute('stroke-linejoin', 'round')
    fallbackSvg.setAttribute('aria-hidden', 'true')
    fallbackSvg.innerHTML = '<rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="9" y1="3" x2="9" y2="21"></line><line x1="15" y1="3" x2="15" y2="21"></line><line x1="3" y1="9" x2="21" y2="9"></line><line x1="3" y1="15" x2="21" y2="15"></line>'

    if (action.icon) {
      fallbackSvg.style.display = 'none'
    }
    button.appendChild(fallbackSvg)

    // Badge Counter
    var badge = document.createElement('span')
    badge.className = 'extension-action-badge' + (action.badgeText ? '' : ' hidden')
    badge.textContent = action.badgeText || ''
    if (action.badgeBackgroundColor) {
      badge.style.backgroundColor = action.badgeBackgroundColor
    }
    if (action.badgeTextColor) {
      badge.style.color = action.badgeTextColor
    }
    button.appendChild(badge)

    // Click handler: dispatches to main process with bounding rect
    button.addEventListener('click', function (e) {
      e.stopPropagation()
      var rect = button.getBoundingClientRect ? button.getBoundingClientRect() : { left: 0, top: 0, width: 30, height: 30 }
      if (typeof ipc !== 'undefined') {
        ipc.send('extension-action-clicked', {
          extensionId: action.id,
          bounds: {
            x: Math.round(rect.left),
            y: Math.round(rect.top),
            width: Math.round(rect.width),
            height: Math.round(rect.height)
          }
        })
      }
    })

    return button
  },

  updateAction: function (actionData) {
    if (!extensionActionBar.container && typeof document !== 'undefined') {
      extensionActionBar.container = document.getElementById('extension-action-bar')
    }
    if (!extensionActionBar.container) {
      return
    }

    var button = extensionActionBar.container.querySelector('[data-extension-id="' + actionData.id + '"]')
    if (!button) {
      return
    }

    // Update title
    if (actionData.title) {
      button.setAttribute('title', actionData.title)
      button.setAttribute('aria-label', actionData.title)
    }

    // Update badge
    var badge = button.querySelector('.extension-action-badge')
    if (badge) {
      if (actionData.badgeText) {
        badge.textContent = actionData.badgeText
        badge.classList.remove('hidden')
      } else {
        badge.textContent = ''
        badge.classList.add('hidden')
      }
      if (actionData.badgeBackgroundColor) {
        badge.style.backgroundColor = actionData.badgeBackgroundColor
      }
      if (actionData.badgeTextColor) {
        badge.style.color = actionData.badgeTextColor
      }
    }

    // Update icon if changed
    if (actionData.icon) {
      var img = button.querySelector('.extension-action-icon')
      if (img && img.src !== actionData.icon) {
        img.src = actionData.icon
        img.style.display = 'inline-block'
        var fallbackSvg = button.querySelector('.extension-action-fallback-icon')
        if (fallbackSvg) {
          fallbackSvg.style.display = 'none'
        }
      }
    }
  }
}

module.exports = extensionActionBar
