import {
  agendaFilterFor,
  agendaFilters,
  matchesAudience,
  type AgendaAudience,
  type AgendaFilter,
  type AgendaItem,
} from './agenda'

/** When one type of date or item gets a notification. */
export interface NotificationRule {
  enabled: boolean
  /** Local time of day, HH:MM. */
  time: string
  /** Whole days before the date that get a notification; 0 is the day itself. */
  daysBefore: number[]
}

/** The user's notification choices; kept on this device. */
export interface NotificationPreferences {
  rules: Record<AgendaFilter, NotificationRule>
  /**
   * Minutes before an appointment with a start time; replaces the rule's time
   * on the day itself. Whole-day appointments use the rule's time.
   */
  appointmentLeadMinutes: number
  /** Contact dates for close people only, or for everyone. */
  audience: AgendaAudience
  /** Only the type of item and when; forced on by the app lock. */
  hideNames: boolean
}

/** The choices offered for "also remind me before". */
export const notificationLeadDays = [0, 1, 2, 3, 7, 14] as const
export const appointmentLeadOptions = [0, 15, 30, 60, 120] as const

const rule = (enabled: boolean, time = '09:00'): NotificationRule => ({
  enabled,
  time,
  daysBefore: [0],
})

/**
 * Dates and memos on the day itself at nine; appointments stay off, as the
 * phone's calendar usually reminds of those already.
 */
export const defaultNotificationPreferences: NotificationPreferences = {
  rules: {
    birthday: rule(true),
    wedding: rule(true),
    work: rule(true),
    memorial: rule(true),
    appointment: rule(false),
    reminder: rule(true),
    other: rule(true),
  },
  appointmentLeadMinutes: 30,
  audience: 'close',
  hideNames: false,
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/** Reads stored preferences, falling back to the defaults for anything missing or invalid. */
export function normalizeNotificationPreferences(stored: unknown): NotificationPreferences {
  const value = (stored && typeof stored === 'object' ? stored : {}) as Partial<
    Record<keyof NotificationPreferences, unknown>
  >
  const storedRules = (
    value.rules && typeof value.rules === 'object' ? value.rules : {}
  ) as Partial<Record<AgendaFilter, Partial<NotificationRule>>>
  const rules = {} as Record<AgendaFilter, NotificationRule>
  for (const filter of agendaFilters) {
    const fallback = defaultNotificationPreferences.rules[filter]
    const candidate = storedRules[filter] ?? {}
    const days = Array.isArray(candidate.daysBefore)
      ? candidate.daysBefore.filter(
          (day): day is number => Number.isInteger(day) && day >= 0 && day <= 31,
        )
      : fallback.daysBefore
    rules[filter] = {
      enabled: typeof candidate.enabled === 'boolean' ? candidate.enabled : fallback.enabled,
      time:
        typeof candidate.time === 'string' && TIME.test(candidate.time)
          ? candidate.time
          : fallback.time,
      daysBefore: [...new Set(days)].sort((left, right) => left - right),
    }
  }
  const lead = Number(value.appointmentLeadMinutes)
  return {
    rules,
    appointmentLeadMinutes:
      Number.isInteger(lead) && lead >= 0 && lead <= 24 * 60
        ? lead
        : defaultNotificationPreferences.appointmentLeadMinutes,
    audience: value.audience === 'everyone' ? 'everyone' : 'close',
    hideNames: value.hideNames === true,
  }
}

/** One notification: every item of one type that falls due at the same moment. */
export interface PlannedNotification {
  /** A positive 31-bit id, the same for the same moment and type. */
  id: number
  /** When it shows, in epoch milliseconds. */
  at: number
  filter: AgendaFilter
  /** How many days before the date this is; 0 is on the day. */
  daysBefore: number
  items: AgendaItem[]
  /**
   * Must show on the minute: an appointment reminder that came an hour late
   * could come after the start. Other dates may arrive a little later.
   */
  exact: boolean
}

/** Android allows an app 500 alarms; Kindy plans far fewer and tops up on every change. */
const DEFAULT_LIMIT = 64
const DEFAULT_HORIZON_DAYS = 45
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

/** The local moment `daysBefore` days before `date` (YYYY-MM-DD) at `time` (HH:MM). */
function localMoment(date: string, daysBefore: number, time: string): number {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number)
  const [hours = 0, minutes = 0] = time.split(':').map(Number)
  return new Date(year, month - 1, day - daysBefore, hours, minutes).getTime()
}

function notificationId(key: string): number {
  // FNV-1a: stable across runs, so an unchanged notification keeps its id.
  let hash = 0x811c9dc5
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 1 || 1
}

/**
 * Works out which notifications to schedule from the agenda: per type, at the
 * chosen time on the day and on the chosen days before. Items of the same type
 * that fall due together become one notification. Only moments after `now` and
 * within the horizon count, soonest first, at most `limit`.
 */
export function planNotifications(
  agenda: AgendaItem[],
  preferences: NotificationPreferences,
  options: {
    now: number
    /** The close people, for the "close" audience. */
    close?: ReadonlySet<string>
    horizonDays?: number
    limit?: number
  },
): PlannedNotification[] {
  const until = options.now + (options.horizonDays ?? DEFAULT_HORIZON_DAYS) * DAY
  const groups = new Map<string, PlannedNotification>()

  for (const item of agenda) {
    if (item.done) continue
    const filter = agendaFilterFor(item.kind)
    const current = preferences.rules[filter]
    if (!current?.enabled) continue
    if (!matchesAudience(item, preferences.audience, options.close ?? new Set())) continue

    for (const daysBefore of current.daysBefore) {
      const at =
        item.kind === 'appointment' && item.startsAt && daysBefore === 0
          ? item.startsAt - preferences.appointmentLeadMinutes * MINUTE
          : localMoment(item.date, daysBefore, current.time)
      if (at <= options.now || at > until) continue
      const key = `${filter}|${at}|${daysBefore}`
      const group = groups.get(key)
      if (group) group.items.push(item)
      else {
        groups.set(key, {
          id: notificationId(key),
          at,
          filter,
          daysBefore,
          items: [item],
          exact: filter === 'appointment',
        })
      }
    }
  }

  const planned = [...groups.values()]
    .sort(
      (left, right) =>
        left.at - right.at ||
        agendaFilters.indexOf(left.filter) - agendaFilters.indexOf(right.filter) ||
        left.daysBefore - right.daysBefore,
    )
    .slice(0, options.limit ?? DEFAULT_LIMIT)
  // Ids must be unique within one schedule; a rare hash collision moves up one.
  const used = new Set<number>()
  for (const notification of planned) {
    while (used.has(notification.id)) notification.id = (notification.id % 0x7fffffff) + 1
    used.add(notification.id)
  }
  return planned
}

/** Title and text of a notification as it appears on the phone. */
export interface NotificationText {
  title: string
  body: string
}

/**
 * The words of a planned notification. With `hideNames` (the user's choice, or
 * forced by the app lock) only the type and the day are said: no names, memo
 * texts, appointment titles or places leave the app.
 */
export function notificationText(
  notification: PlannedNotification,
  options: {
    hideNames: boolean
    describe: (item: AgendaItem) => { title: string; detail: string }
    /** "Birthday", "Memo". */
    typeLabel: (filter: AgendaFilter) => string
    /** "3 birthdays". */
    countLabel: (filter: AgendaFilter, count: number) => string
    /** "Today", "Tomorrow", "In 3 days", for the given days before. */
    when: (daysBefore: number) => string
    /** Shown instead of details while names are hidden. */
    openKindy: string
  },
): NotificationText {
  const { items, filter, daysBefore } = notification
  const when = options.when(daysBefore)
  const single = items.length === 1
  const label = single ? options.typeLabel(filter) : options.countLabel(filter, items.length)

  if (options.hideNames) return { title: `${label} · ${when}`, body: options.openKindy }

  if (single) {
    const text = options.describe(items[0] as AgendaItem)
    return { title: text.title, body: [when, text.detail].filter(Boolean).join(' · ') }
  }
  return {
    title: `${label} · ${when}`,
    body: items.map((item) => options.describe(item).title).join(', '),
  }
}
