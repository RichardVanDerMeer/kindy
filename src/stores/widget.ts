import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'

import { describeAgendaItem, firstName, primaryPerson } from '@/composables/agendaText'
import { agendaFilterFor, type AgendaFilter } from '@/domain/agenda'
import type { Person } from '@/domain/model'
import { buildPeopleSnapshot } from '@/domain/peopleWidget'
import {
  buildComingUpSnapshot,
  defaultComingUpPreferences,
  type ComingUpPreferences,
} from '@/domain/widget'
import { getWidgetGateway } from '@/infrastructure/widgets/widgetGateway'
import { i18n } from '@/locales'

import { useKindyStore } from './kindy'
import { useSecurityStore } from './security'

const PREFERENCES_KEY = 'kindy.widget.comingUp'

function readPreferences(): ComingUpPreferences {
  try {
    const stored = JSON.parse(
      localStorage.getItem(PREFERENCES_KEY) ?? 'null',
    ) as Partial<ComingUpPreferences> | null
    return {
      filters: Array.isArray(stored?.filters) ? stored.filters : [],
      hideNames: stored?.hideNames === true,
      audience: stored?.audience === 'everyone' ? 'everyone' : 'close',
    }
  } catch {
    return { ...defaultComingUpPreferences }
  }
}

/**
 * Keeps the "Coming up" widget in step with Kindy. The snapshot is rebuilt
 * after every change and only ever contains what the widget shows. With the
 * app lock on, names are always hidden: the widget sits outside the lock.
 */
export const useWidgetStore = defineStore('widget', () => {
  const kindy = useKindyStore()
  const security = useSecurityStore()
  const preferences = ref(readPreferences())
  const namesForcedHidden = computed(() => security.enabled)
  const hideNames = computed(() => namesForcedHidden.value || preferences.value.hideNames)

  const snapshot = computed(() => {
    // Without a Google account Kindy shows nothing, so the widget is emptied too (ADR 0005).
    if (kindy.account && !kindy.data) return null
    const { t } = i18n.global
    const locale = i18n.global.locale.value
    return buildComingUpSnapshot(kindy.account ? kindy.agenda : [], {
      preferences: preferences.value,
      hideNames: hideNames.value,
      close: kindy.closePeopleIds,
      describe: (item) => {
        const people = item.personIds
          .map((id) => kindy.personById(id))
          .filter((person): person is Person => Boolean(person))
        const primary = primaryPerson(people)
        const text = describeAgendaItem(item, people, t, locale)
        // A birthday says the age straight away: "Emma turns 12".
        if (item.kind === 'birthday' && item.years && primary) {
          return {
            title: t('widget.turns', { name: firstName(primary), count: item.years }),
            detail: '',
            personId: primary.id,
          }
        }
        return { ...text, personId: primary?.id }
      },
      genericTitle: (filter: AgendaFilter) => t(`widget.generic.${filter}`),
      heading: t('upcoming.title'),
      empty: t('widget.empty'),
      labels: { today: t('upcoming.today'), tomorrow: t('upcoming.tomorrow') },
      locale,
      now: Date.now(),
    })
  })

  let timer: ReturnType<typeof setTimeout> | undefined
  watch(
    snapshot,
    (next) => {
      if (!next) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        getWidgetGateway()
          .writeComingUp(next)
          .catch(() => {
            // The widget keeps its previous content; the next change retries.
          })
      }, 1_000)
    },
    { immediate: true },
  )

  /** Favourites, circles and one-person widgets, plus the people in launcher search. */
  const peopleSnapshot = computed(() => {
    if (kindy.account && !kindy.data) return null
    const { t } = i18n.global
    const locale = i18n.global.locale.value
    const day = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' })
    return buildPeopleSnapshot({
      people: kindy.people,
      circles: kindy.circles,
      members: (circleId) => kindy.circleMembers(circleId),
      agenda: kindy.agenda,
      close: kindy.closePeopleIds,
      // Without an account Kindy shows nothing; with the app lock, names stay inside.
      locked: !kindy.account || security.enabled,
      labels: {
        favorites: t('widget.people.favorites'),
        circles: t('widget.people.circles'),
        noFavorites: t('widget.people.noFavorites'),
        noCircles: t('widget.people.noCircles'),
        locked: t('widget.people.locked'),
        choosePerson: t('widget.people.choosePerson'),
        search: t('widget.people.search'),
        gone: t('widget.people.gone'),
      },
      memberCount: (count) => t('circles.members', { count }, count),
      describeNext: (item) =>
        `${t(`widget.generic.${agendaFilterFor(item.kind)}`)} · ${day.format(new Date(`${item.date}T12:00:00`))}`,
      locale,
      now: Date.now(),
    })
  })

  let peopleTimer: ReturnType<typeof setTimeout> | undefined
  watch(
    peopleSnapshot,
    (next) => {
      if (!next) return
      clearTimeout(peopleTimer)
      peopleTimer = setTimeout(() => {
        getWidgetGateway()
          .writePeople(next)
          .catch(() => {
            // The widgets and shortcuts keep their previous content; the next change retries.
          })
      }, 1_500)
    },
    { immediate: true },
  )

  function savePreferences(next: ComingUpPreferences): void {
    preferences.value = next
    try {
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify(next))
    } catch {
      // Applies for this session.
    }
  }

  return {
    preferences,
    namesForcedHidden,
    hideNames,
    snapshot,
    peopleSnapshot,
    savePreferences,
  }
})
