/* Welcome Onboarding Logic */

var selectedMode = 'standard'
var selectedTheme = 'system'

var layoutCards = Array.from(document.querySelectorAll('.layout-card'))
var themeRadios = Array.from(document.querySelectorAll('input[name="welcomeTheme"]'))

var stepLayout = document.getElementById('step-layout')
var stepTour = document.getElementById('step-tour')

var btnToStep2 = document.getElementById('btn-to-step-2')
var btnQuickStart = document.getElementById('btn-quick-start')
var btnBackToStep1 = document.getElementById('btn-back-to-step-1')
var btnFinishSetup = document.getElementById('btn-finish-setup')

// Card selection handling
layoutCards.forEach(function (card) {
  card.addEventListener('click', function () {
    layoutCards.forEach(function (c) {
      c.classList.remove('selected')
      c.setAttribute('aria-checked', 'false')
    })
    card.classList.add('selected')
    card.setAttribute('aria-checked', 'true')
    selectedMode = card.getAttribute('data-mode')

    // Live update settings so the parent browser frame immediately updates
    if (typeof settings !== 'undefined' && settings.set) {
      settings.set('uiLayoutMode', selectedMode)
    }
  })

  card.addEventListener('keydown', function (e) {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      card.click()
    }
  })
})

// Theme selection handling
themeRadios.forEach(function (radio) {
  radio.addEventListener('change', function () {
    selectedTheme = radio.value
    var themeValue = 2 // follow system (default)
    if (selectedTheme === 'dark') {
      themeValue = 1 // always dark
    } else if (selectedTheme === 'light') {
      themeValue = -1 // always light
    }

    if (typeof settings !== 'undefined' && settings.set) {
      settings.set('darkMode', themeValue)
    }
  })
})

function completeSetupAndEnterBrowser () {
  if (typeof settings !== 'undefined' && settings.set) {
    settings.set('uiLayoutMode', selectedMode)
    settings.set('firstRunCompleted', true)
  }
  // Navigate away to the new tab page
  window.location.href = '../newtab/index.html'
}

btnToStep2.addEventListener('click', function () {
  stepLayout.hidden = true
  stepLayout.classList.remove('active')
  stepTour.hidden = false
  stepTour.classList.add('active')
})

btnBackToStep1.addEventListener('click', function () {
  stepTour.hidden = true
  stepTour.classList.remove('active')
  stepLayout.hidden = false
  stepLayout.classList.add('active')
})

btnQuickStart.addEventListener('click', completeSetupAndEnterBrowser)
btnFinishSetup.addEventListener('click', completeSetupAndEnterBrowser)

// Initialize with current settings if available
if (typeof settings !== 'undefined' && settings.get) {
  settings.get('uiLayoutMode', function (mode) {
    if (mode) {
      selectedMode = mode
      layoutCards.forEach(function (c) {
        if (c.getAttribute('data-mode') === mode) {
          c.classList.add('selected')
          c.setAttribute('aria-checked', 'true')
        } else {
          c.classList.remove('selected')
          c.setAttribute('aria-checked', 'false')
        }
      })
    }
  })

  settings.get('darkMode', function (value) {
    if (value === 1 || value === true) {
      selectedTheme = 'dark'
    } else if (value === -1) {
      selectedTheme = 'light'
    } else {
      selectedTheme = 'system'
    }
    themeRadios.forEach(function (radio) {
      radio.checked = (radio.value === selectedTheme)
    })
  })
}
