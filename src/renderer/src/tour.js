import 'driver.js/dist/driver.css'
import { driver } from 'driver.js'

import { i18n } from './i18n'

// Set once the tour was finished or closed, so it is only shown automatically once.
const SEEN_KEY = 'onboardingTourSeen'

export const hasSeenTour = () => localStorage.getItem(SEEN_KEY) === 'true'

// Steps point at elements marked with data-tour="..." in the project page and
// LayoutTibava; a step without element is shown in the middle of the screen.
const buildSteps = (t) => [
  {
    popover: {
      description: t('tour.welcome.description'),
      title: t('tour.welcome.title')
    }
  },
  {
    element: '[data-tour="video"]',
    popover: {
      description: t('tour.video.description'),
      title: t('tour.video.title')
    }
  },
  {
    element: '[data-tour="inspector"]',
    popover: {
      description: t('tour.inspector.description'),
      title: t('tour.inspector.title')
    }
  },
  {
    element: '[data-tour="timelines"]',
    popover: {
      description: t('tour.timelines.description'),
      title: t('tour.timelines.title')
    }
  },
  {
    element: '[data-tour="tools"]',
    popover: {
      description: t('tour.tools.description'),
      side: 'left',
      title: t('tour.tools.title')
    }
  },
  {
    element: '[data-tour="restart-tour"]',
    popover: {
      description: t('tour.restart.description'),
      side: 'left',
      title: t('tour.restart.title')
    }
  }
]

export const startTour = () => {
  const { t } = i18n.global

  const tour = driver({
    doneBtnText: t('tour.buttons.done'),
    nextBtnText: t('tour.buttons.next'),
    onDestroyed: () => localStorage.setItem(SEEN_KEY, 'true'),
    popoverClass: 'vian-tour',
    prevBtnText: t('tour.buttons.back'),
    // {{current}} and {{total}} are filled in by driver.js.
    progressText: t('tour.progress', { current: '{{current}}', total: '{{total}}' }),
    showProgress: true,
    steps: buildSteps(t)
  })
  tour.drive()
}
