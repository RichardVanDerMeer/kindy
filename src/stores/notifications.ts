import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'

import { describeAgendaItem, firstName, primaryPerson } from '@/composables/agendaText'
import type { AgendaFilter, AgendaItem } from '@/domain/agenda'
import type { Person } from '@/domain/model'
import {
  normalizeNotificationPreferences,
  notificationText,
  planNotifications,
  type NotificationPreferences,
  type NotificationRule,
} from '@/domain/notifications'
import type { LocalNotice, NotificationPermission } from '@/domain/ports'
import { getNotificationScheduler } from '@/infrastructure/notifications/notificationGateway'
import { i18n } from '@/locales'

import { useKindyStore } from './kindy'
import { useSecurityStore } from './security'

const PREFERENCES_KEY = 'kindy.notifications'

function readPreferences(): NotificationPreferences {
  try {
    return normalizeNotificationPreferences(
      JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? 'null'),
    )
  } catch {
    return normalizeNotificationPreferences(null)
  }
}

/**
 * Keeps the phone's scheduled notifications in step with Kindy: after every
 * change to the data or the settings, and whenever Kindy comes back to the
 * front, the planned notifications are replaced. With the app lock on, they
 * never contain names.
 */
export const useNotificationsStore = defineStore('notifications', () => {
  const kindy = useKindyStore()
  const security = useSecurityStore()
  const scheduler = getNotificationScheduler()
  const preferences = ref(readPreferences())
  const permission = ref<NotificationPermission>('prompt')
  /** Whether appointment reminders can go off on the minute. */
  const exactAlarms = ref<NotificationPermission>('prompt')
  /** Moves on when Kindy returns to the front, so passed moments drop out. */
  const now = ref(Date.now())
  const namesForcedHidden = computed(() => security.enabled)
  const hideNames = computed(() => namesForcedHidden.value || preferences.value.hideNames)

  const planned = computed(() => {
    // Locked or still loading: keep what the phone has planned.
    if (kindy.account && !kindy.data) return null
    if (!kindy.account) return []
    return planNotifications(kindy.agenda, preferences.value, {
      now: now.value,
      close: kindy.closePeopleIds,
    })
  })

  function describe(item: AgendaItem): { title: string; detail: string } {
    const { t } = i18n.global
    const people = item.personIds
      .map((id) => kindy.personById(id))
      .filter((person): person is Person => Boolean(person))
    const primary = primaryPerson(people)
    // A birthday says the age straight away: "Emma turns 12".
    if (item.kind === 'birthday' && item.years && primary) {
      return {
        title: t('widget.turns', { name: firstName(primary), count: item.years }),
        detail: '',
      }
    }
    return describeAgendaItem(item, people, t, i18n.global.locale.value)
  }

  const notices = computed<LocalNotice[] | null>(() => {
    if (!planned.value) return null
    const { t } = i18n.global
    return planned.value.map((notification) => {
      const text = notificationText(notification, {
        hideNames: hideNames.value,
        describe,
        typeLabel: (filter: AgendaFilter) => t(`widget.generic.${filter}`),
        countLabel: (filter: AgendaFilter, count: number) =>
          t(`notifications.count.${filter}`, { count }, count),
        when: (days: number) => t('notifications.when', { count: days }, days),
        openKindy: t('notifications.openKindy'),
      })
      // One person opens their profile; anything else opens Upcoming.
      const [only] = notification.items
      const personId =
        notification.items.length === 1 && !hideNames.value ? only?.personIds[0] : undefined
      return {
        id: notification.id,
        at: notification.at,
        ...text,
        link: personId ? `kindy://people/${personId}` : 'kindy://upcoming',
        exact: notification.exact,
      }
    })
  })

  async function refreshPermission(): Promise<void> {
    permission.value = await scheduler.permission().catch(() => 'unavailable' as const)
    exactAlarms.value = await scheduler.exactAlarms().catch(() => 'unavailable' as const)
  }

  /** Sends the user to Android's "Alarms & reminders" setting, for appointments on time. */
  async function requestExactAlarms(): Promise<NotificationPermission> {
    exactAlarms.value = await scheduler.requestExactAlarms().catch(() => exactAlarms.value)
    return exactAlarms.value
  }

  async function requestPermission(): Promise<NotificationPermission> {
    permission.value = await scheduler.requestPermission().catch(() => permission.value)
    return permission.value
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  function schedule(next: LocalNotice[] | null): void {
    if (!next || permission.value !== 'granted') return
    clearTimeout(timer)
    timer = setTimeout(() => {
      scheduler.reconcile(next, i18n.global.t('notifications.channel')).catch(() => {
        // The phone keeps its previous notifications; the next change retries.
      })
    }, 1_500)
  }
  watch([notices, permission, exactAlarms], ([next]) => schedule(next))

  let started = false
  /** Starts keeping notifications planned; a tap on one hands its kindy:// link to `open`. */
  async function start(open: (link: string | undefined) => void): Promise<void> {
    if (started) return
    started = true
    await refreshPermission()
    schedule(notices.value)
    await scheduler.onOpen(open)
    if (Capacitor.isNativePlatform()) {
      await CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) return
        now.value = Date.now()
        // The user may have allowed or blocked notifications in Android's settings.
        void refreshPermission()
      })
    }
  }

  function save(next: NotificationPreferences): void {
    preferences.value = next
    try {
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify(next))
    } catch {
      // Applies for this session.
    }
  }

  /** Changes one type; turning one on asks Android's permission the first time. */
  async function setRule(filter: AgendaFilter, change: Partial<NotificationRule>): Promise<void> {
    const rules = {
      ...preferences.value.rules,
      [filter]: { ...preferences.value.rules[filter], ...change },
    }
    save({ ...preferences.value, rules })
    if (change.enabled && permission.value === 'prompt') await requestPermission()
  }

  function setOptions(change: Partial<Omit<NotificationPreferences, 'rules'>>): void {
    save({ ...preferences.value, ...change })
  }

  return {
    preferences,
    permission,
    exactAlarms,
    namesForcedHidden,
    hideNames,
    planned,
    notices,
    start,
    refreshPermission,
    requestPermission,
    requestExactAlarms,
    setRule,
    setOptions,
  }
})
