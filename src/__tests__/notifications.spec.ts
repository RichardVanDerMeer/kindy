import { describe, expect, it } from 'vitest'

import type { AgendaItem } from '@/domain/agenda'
import {
  defaultNotificationPreferences,
  normalizeNotificationPreferences,
  notificationText,
  planNotifications,
  type NotificationPreferences,
} from '@/domain/notifications'

/** 3 December 2026, 08:00 local time. */
const now = new Date(2026, 11, 3, 8, 0).getTime()
const at = (day: number, hours: number, minutes = 0) =>
  new Date(2026, 11, day, hours, minutes).getTime()

const emma: AgendaItem = {
  id: 'emma',
  kind: 'birthday',
  date: '2026-12-03',
  daysFromToday: 0,
  personIds: ['emma'],
  years: 12,
}
const lars: AgendaItem = { ...emma, id: 'lars', personIds: ['lars'], years: 40 }
const wedding: AgendaItem = {
  id: 'wedding',
  kind: 'wedding-anniversary',
  date: '2026-12-10',
  daysFromToday: 7,
  personIds: ['ann', 'bas'],
}
const memo: AgendaItem = {
  id: 'memo',
  kind: 'reminder',
  date: '2026-12-05',
  daysFromToday: 2,
  personIds: ['emma'],
  title: 'Cadeau kopen voor Emma',
}
const dinner: AgendaItem = {
  id: 'dinner',
  kind: 'appointment',
  date: '2026-12-04',
  daysFromToday: 1,
  personIds: ['robin'],
  title: 'Uit eten',
  startsAt: at(4, 19, 30),
}

function preferences(change: (draft: NotificationPreferences) => void = () => {}) {
  const draft = structuredClone(defaultNotificationPreferences)
  draft.audience = 'everyone'
  change(draft)
  return draft
}

describe('planNotifications', () => {
  it('reminds of dates on the day at the chosen time, and not of appointments by default', () => {
    const planned = planNotifications([emma, memo, dinner], preferences(), { now })
    expect(planned.map((notification) => [notification.filter, notification.at])).toEqual([
      ['birthday', at(3, 9)],
      ['reminder', at(5, 9)],
    ])
  })

  it('uses the time and the extra days before chosen per type', () => {
    const planned = planNotifications(
      [wedding, emma],
      preferences((draft) => {
        draft.rules.wedding = { enabled: true, time: '18:15', daysBefore: [0, 1, 7] }
        draft.rules.birthday.enabled = false
      }),
      { now },
    )
    // A week before falls on today at 18:15, still to come at 08:00.
    expect(planned.map((notification) => [notification.at, notification.daysBefore])).toEqual([
      [at(3, 18, 15), 7],
      [at(9, 18, 15), 1],
      [at(10, 18, 15), 0],
    ])
  })

  it('leaves out moments that have passed and memos that are done', () => {
    const later = at(3, 10)
    expect(planNotifications([emma], preferences(), { now: later })).toEqual([])
    expect(planNotifications([{ ...memo, done: true }], preferences(), { now })).toEqual([])
  })

  it('reminds of an appointment ahead of its start time, or at the set time if it lasts all day', () => {
    const allDay: AgendaItem = { ...dinner, id: 'fair', startsAt: undefined, date: '2026-12-06' }
    const planned = planNotifications(
      [dinner, allDay],
      preferences((draft) => {
        draft.rules.appointment = { enabled: true, time: '08:30', daysBefore: [0, 1] }
        draft.appointmentLeadMinutes = 60
      }),
      { now },
    )
    expect(planned.map((notification) => [notification.items[0]?.id, notification.at])).toEqual([
      ['dinner', at(3, 8, 30)],
      ['dinner', at(4, 18, 30)],
      ['fair', at(5, 8, 30)],
      ['fair', at(6, 8, 30)],
    ])
  })

  it('asks only appointment reminders to go off on the minute', () => {
    const planned = planNotifications(
      [dinner, memo],
      preferences((draft) => (draft.rules.appointment.enabled = true)),
      { now },
    )
    expect(planned.map((notification) => [notification.filter, notification.exact])).toEqual([
      ['appointment', true],
      ['reminder', false],
    ])
  })

  it('bundles items of one type that fall due together', () => {
    const planned = planNotifications([emma, lars], preferences(), { now })
    expect(planned).toHaveLength(1)
    expect(planned[0]?.items.map((item) => item.id)).toEqual(['emma', 'lars'])
  })

  it('keeps the same id for the same moment, and unique ids within a plan', () => {
    const first = planNotifications([emma, memo], preferences(), { now })
    const again = planNotifications([emma, memo], preferences(), { now: now + 1_000 })
    expect(again.map((notification) => notification.id)).toEqual(
      first.map((notification) => notification.id),
    )
    expect(new Set(first.map((notification) => notification.id)).size).toBe(first.length)
    for (const notification of first) {
      expect(notification.id).toBeGreaterThan(0)
      expect(notification.id).toBeLessThanOrEqual(0x7fffffff)
    }
  })

  it('only reminds of birthdays of close people when the audience is "close"', () => {
    const close = new Set(['me', 'emma'])
    const planned = planNotifications(
      [emma, lars, memo],
      preferences((draft) => (draft.audience = 'close')),
      { now, close },
    )
    expect(planned.flatMap((notification) => notification.items.map((item) => item.id))).toEqual([
      'emma',
      'memo',
    ])
  })

  it('stays within the horizon and the limit, soonest first', () => {
    const far: AgendaItem = { ...wedding, id: 'far', date: '2027-03-01' }
    expect(planNotifications([far], preferences(), { now, horizonDays: 45 })).toEqual([])
    const many = Array.from({ length: 10 }, (_, index) => ({
      ...memo,
      id: `memo-${index}`,
      date: `2026-12-${String(4 + index).padStart(2, '0')}`,
    }))
    const planned = planNotifications(many, preferences(), { now, limit: 3 })
    expect(planned.map((notification) => notification.items[0]?.id)).toEqual([
      'memo-0',
      'memo-1',
      'memo-2',
    ])
  })
})

describe('notificationText', () => {
  const options = {
    describe: (item: AgendaItem) => ({ title: `${item.id} title`, detail: `${item.id} detail` }),
    typeLabel: (filter: string) => `type ${filter}`,
    countLabel: (filter: string, count: number) => `${count} × ${filter}`,
    when: (days: number) => (days === 0 ? 'Vandaag' : `Over ${days} dagen`),
    openKindy: 'Open Kindy',
  }

  it('names the person and the details', () => {
    const [planned] = planNotifications([memo], preferences(), { now })
    expect(notificationText(planned!, { ...options, hideNames: false })).toEqual({
      title: 'memo title',
      body: 'Vandaag · memo detail',
    })
  })

  it('lists everyone in a bundled notification', () => {
    const [planned] = planNotifications([emma, lars], preferences(), { now })
    expect(notificationText(planned!, { ...options, hideNames: false })).toEqual({
      title: '2 × birthday · Vandaag',
      body: 'emma title, lars title',
    })
  })

  it('says only the type and the day while names are hidden', () => {
    const plan = planNotifications(
      [emma, lars, memo],
      preferences((draft) => (draft.rules.reminder.daysBefore = [2])),
      { now },
    )
    const texts = plan.map((planned) => notificationText(planned, { ...options, hideNames: true }))
    expect(texts).toEqual([
      { title: '2 × birthday · Vandaag', body: 'Open Kindy' },
      { title: 'type reminder · Over 2 dagen', body: 'Open Kindy' },
    ])
    for (const text of texts) expect(JSON.stringify(text)).not.toMatch(/emma|lars|Cadeau/i)
  })
})

describe('normalizeNotificationPreferences', () => {
  it('falls back to the defaults for missing or invalid values', () => {
    expect(normalizeNotificationPreferences(null)).toEqual(defaultNotificationPreferences)
    const read = normalizeNotificationPreferences({
      rules: {
        birthday: { enabled: false, time: '25:00', daysBefore: [7, 0, 7, -1, 'x'] },
        appointment: { enabled: true },
      },
      appointmentLeadMinutes: 'soon',
      audience: 'everyone',
      hideNames: true,
    })
    expect(read.rules.birthday).toEqual({ enabled: false, time: '09:00', daysBefore: [0, 7] })
    expect(read.rules.appointment).toEqual({ enabled: true, time: '09:00', daysBefore: [0] })
    expect(read.rules.wedding).toEqual(defaultNotificationPreferences.rules.wedding)
    expect(read.appointmentLeadMinutes).toBe(30)
    expect(read.audience).toBe('everyone')
    expect(read.hideNames).toBe(true)
  })
})
