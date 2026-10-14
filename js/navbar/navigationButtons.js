const webviews = require('webviews.js')
const settings = require('util/settings/settings.js')
const urlParser = require('util/urlParser.js')
const tabEditor = require('navbar/tabEditor.js')

var navigationButtons = {
  tabsList: document.getElementById('tabs-inner'),
  container: document.getElementById('toolbar-navigation-buttons'),
  backButton: document.getElementById('back-button'),
  forwardButton: document.getElementById('forward-button'),
  reloadButton: document.getElementById('reload-button'),
  homeButton: document.getElementById('home-button'),
  urlBarBox: document.getElementById('url-bar-box'),
  urlBarText: document.getElementById('url-bar-text'),
  urlSecurityIcon: document.querySelector('.url-security-icon'),
  update: function () {
    var selectedTab = tabs.getSelected()
    if (!selectedTab || !tabs.get(selectedTab) || !tabs.get(selectedTab).url) {
      if (navigationButtons.backButton) navigationButtons.backButton.disabled = true
      if (navigationButtons.forwardButton) navigationButtons.forwardButton.disabled = true
      navigationButtons.updateURLBar()
      return
    }
    webviews.callAsync(selectedTab, 'canGoBack', function (err, canGoBack) {
      if (err) {
        return
      }
      if (navigationButtons.backButton) navigationButtons.backButton.disabled = !canGoBack
    })
    webviews.callAsync(selectedTab, 'canGoForward', function (err, canGoForward) {
      if (err) {
        return
      }
      if (navigationButtons.forwardButton) {
        navigationButtons.forwardButton.disabled = !canGoForward
        if (canGoForward) {
          navigationButtons.container.classList.add('can-go-forward')
        } else {
          navigationButtons.container.classList.remove('can-go-forward')
        }
      }
    })
    navigationButtons.updateURLBar()
  },
  updateURLBar: function () {
    if (!navigationButtons.urlBarText) return
    var selectedTab = tabs.getSelected()
    if (!selectedTab || !tabs.get(selectedTab)) {
      navigationButtons.urlBarText.textContent = ''
      return
    }

    var rawUrl = tabs.get(selectedTab).url || ''
    var currentUrl = urlParser.getSourceURL(rawUrl)
    if (!currentUrl || currentUrl === 'min://newtab' || currentUrl.startsWith('min://app/pages/newtab/')) {
      navigationButtons.urlBarText.textContent = ''
      navigationButtons.urlBarText.setAttribute('data-placeholder', l('searchbarPlaceholder') || 'Search or enter address')
      if (navigationButtons.urlSecurityIcon) {
        navigationButtons.urlSecurityIcon.className = 'i carbon:search url-security-icon'
      }
      return
    }

    navigationButtons.urlBarText.removeAttribute('data-placeholder')
    var displayUrl = urlParser.prettyURL(currentUrl) || currentUrl
    navigationButtons.urlBarText.textContent = displayUrl

    if (navigationButtons.urlSecurityIcon) {
      var isBlockedPage = rawUrl.startsWith('min://app/pages/blocked/') ||
        rawUrl.startsWith('min://blocked') ||
        (urlParser.isInternalURL(rawUrl) && rawUrl.includes('/pages/blocked/'))

      if (isBlockedPage) {
        navigationButtons.urlSecurityIcon.className = 'i carbon:security url-security-icon blocked'
        navigationButtons.urlSecurityIcon.setAttribute('title', 'Amni Blocker Protection')
      } else if (currentUrl.startsWith('https://')) {
        navigationButtons.urlSecurityIcon.className = 'i carbon:locked url-security-icon secure'
        navigationButtons.urlSecurityIcon.setAttribute('title', 'Connection is secure')
      } else if (currentUrl.startsWith('http://')) {
        navigationButtons.urlSecurityIcon.className = 'i carbon:warning url-security-icon insecure'
        navigationButtons.urlSecurityIcon.setAttribute('title', 'Connection is not secure')
      } else if (currentUrl.startsWith('min://')) {
        navigationButtons.urlSecurityIcon.className = 'i carbon:application url-security-icon internal'
        navigationButtons.urlSecurityIcon.setAttribute('title', 'Amni Internal Page')
      } else {
        navigationButtons.urlSecurityIcon.className = 'i carbon:globe url-security-icon'
        navigationButtons.urlSecurityIcon.setAttribute('title', '')
      }
    }
  },
  syncLayoutMode: function (mode) {
    var activeMode = mode || settings.get('uiLayoutMode') || 'standard'
    var tabEditorEl = document.getElementById('tab-editor')
    var tabsContainer = document.getElementById('tabs')
    var urlBarBox = document.getElementById('url-bar-box')
    var menuButton = document.getElementById('menu-button')
    var navRightActions = document.querySelector('.nav-right-actions')
    var navbar = document.getElementById('navbar')

    if (tabEditorEl && tabsContainer && urlBarBox) {
      if (activeMode === 'minimalist') {
        if (tabEditorEl.parentElement !== tabsContainer) {
          tabsContainer.insertBefore(tabEditorEl, tabsContainer.firstChild)
        }
        if (menuButton && navbar && menuButton.parentElement !== navbar) {
          navbar.insertBefore(menuButton, navbar.firstChild)
        }
      } else {
        if (tabEditorEl.parentElement !== urlBarBox) {
          urlBarBox.appendChild(tabEditorEl)
        }
        if (menuButton && navRightActions && menuButton.parentElement !== navRightActions) {
          navRightActions.appendChild(menuButton)
        }
      }
    }
  },
  initialize: function () {
    navigationButtons.container.hidden = false
    navigationButtons.syncLayoutMode()

    if (navigationButtons.backButton) {
      navigationButtons.backButton.addEventListener('click', function (e) {
        var selected = tabs.getSelected()
        if (selected) {
          webviews.goBackIgnoringRedirects(selected)
        }
      })
    }

    if (navigationButtons.forwardButton) {
      navigationButtons.forwardButton.addEventListener('click', function () {
        var selected = tabs.getSelected()
        if (selected) {
          webviews.callAsync(selected, 'goForward')
        }
      })
    }

    if (navigationButtons.reloadButton) {
      navigationButtons.reloadButton.addEventListener('click', function (e) {
        var selected = tabs.getSelected()
        if (selected) {
          if (e.shiftKey) {
            webviews.callAsync(selected, 'reloadIgnoringCache')
          } else {
            webviews.callAsync(selected, 'reload')
          }
        }
      })
    }

    if (navigationButtons.homeButton) {
      navigationButtons.homeButton.addEventListener('click', function () {
        var selected = tabs.getSelected()
        if (selected) {
          tabs.update(selected, { url: '', title: (typeof l === 'function' ? l('newTabLabel') : 'New Tab') || 'New Tab' })
          document.body.classList.add('is-ntp')
          tabEditor.show(selected)
          navigationButtons.update()
        }
      })
    }

    if (navigationButtons.urlBarBox) {
      navigationButtons.urlBarBox.addEventListener('click', function (e) {
        var selected = tabs.getSelected()
        if (selected && !tabEditor.isShown) {
          tabEditor.show(selected)
        }
      })
    }

    navigationButtons.container.addEventListener('mouseenter', function () {
      if (navigationButtons.tabsList && navigationButtons.tabsList.scrollWidth <= navigationButtons.tabsList.clientWidth) {
        navigationButtons.tabsList.classList.add('disable-scroll')
      }
    })

    navigationButtons.container.addEventListener('mouseleave', function () {
      if (navigationButtons.tabsList) {
        navigationButtons.tabsList.classList.remove('disable-scroll')
      }
    })

    tasks.on('tab-selected', this.update)
    tasks.on('tab-updated', this.update)
    webviews.bindEvent('did-navigate', this.update)
    webviews.bindEvent('did-navigate-in-page', this.update)
    webviews.bindEvent('did-finish-load', this.update)

    settings.listen('uiLayoutMode', navigationButtons.syncLayoutMode)
  }
}

module.exports = navigationButtons

