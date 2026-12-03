import { ageBetween } from './dates'
import { jobsOf } from './jobs'
import { effectiveEvents } from './events'
import { divorceEnding } from './marriage'
import type { EntityId, ImportantEvent, Job, KindyData, PartialDate } from './model'

/** Work anniversaries worth a mention: the first year, 12½ years and every five years. */
const workMilestones = [1, 5, 10, 12.5, 15, 20, 25, 30, 35, 40, 45, 50]

export type AgendaKind =
  | 'birthday'
  | 'wedding-anniversary'
  | 'anniversary'
  | 'work-anniversary'
  | 'memorial-death'
  | 'memorial-birth'
  | 'custom'
  | 'reminder'
  | 'appointment'

/** Filter groups shown in the Upcoming view. */
export type AgendaFilter =
  'birthday' | 'wedding' | 'work' | 'memorial' | 'appointment' | 'reminder' | 'other'

export const agendaFilters: AgendaFilter[] = [
  'birthday',
  'wedding',
  'work',
  'memorial',
  'appointment',
  'reminder',
  'other',
]

export interface AgendaItem {
  id: string
  kind: AgendaKind
  /** Local calendar day, YYYY-MM-DD. */
  date: string
  /** Whole days from today: 0 is today, negative is in the past. */
  daysFromToday: number
  personIds: EntityId[]
  /** Age, years married, years at a job (12.5 included) or years since, when known. */
  years?: number
  /** On a death day: how old the person was when they died, when both dates are known. */
  ageAtDeath?: number
  /** A memo that was ticked off: still shown, marked as done. */
  done?: boolean
  /** Title for custom events, reminders and appointments; the employer for a work anniversary. */
  title?: string
  /** Start time of an appointment; absent for whole-day items. */
  startsAt?: number
  location?: string
}

export interface CalendarDay {
  year: number
  month: number
  day: number
}

export function calendarDay(date: Date): CalendarDay {
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() }
}

function dayNumber(day: CalendarDay): number {
  return Math.round(Date.UTC(day.year, day.month - 1, day.day) / 86_400_000)
}

function isoDay(day: CalendarDay): string {
  return `${day.year}-${String(day.month).padStart(2, '0')}-${String(day.day).padStart(2, '0')}`
}

function existsInYear(date: PartialDate, year: number): boolean {
  const candidate = new Date(Date.UTC(year, date.month - 1, date.day))
  return candidate.getUTCMonth() === date.month - 1
}

export function agendaFilterFor(kind: AgendaKind): AgendaFilter {
  switch (kind) {
    case 'birthday':
      return 'birthday'
    case 'wedding-anniversary':
      return 'wedding'
    case 'work-anniversary':
      return 'work'
    case 'memorial-birth':
    case 'memorial-death':
      return 'memorial'
    case 'reminder':
      return 'reminder'
    case 'appointment':
      return 'appointment'
    default:
      return 'other'
  }
}

/**
 * Collects every birthday, anniversary, memorial and reminder in the window
 * [today - daysBack, today + daysAhead], sorted by date. Annual dates repeat
 * every year; a leap-day date is only shown in leap years.
 */
export function buildAgenda(
  data: KindyData,
  today: CalendarDay,
  window: { daysBack: number; daysAhead: number },
): AgendaItem[] {
  const todayNumber = dayNumber(today)
  const items: AgendaItem[] = []
  const deceased = new Set(
    data.people.filter((person) => person.isDeceased).map((person) => person.id),
  )
  const activePeople = new Set(
    data.people
      .filter((person) => !person.deletedAt && !person.isArchived)
      .map((person) => person.id),
  )

  function addAnnual(
    id: string,
    kind: AgendaKind,
    date: PartialDate,
    personIds: EntityId[],
    title?: string,
  ): void {
    for (const year of [today.year - 1, today.year, today.year + 1]) {
      if (!existsInYear(date, year)) continue
      const occurrence = { year, month: date.month, day: date.day }
      const offset = dayNumber(occurrence) - todayNumber
      if (offset < -window.daysBack || offset > window.daysAhead) continue
      const years = date.year === null ? undefined : year - date.year
      if (years !== undefined && years < 0) continue
      items.push({
        id: `${id}:${year}`,
        kind,
        date: isoDay(occurrence),
        daysFromToday: offset,
        personIds,
        years: years || undefined,
        title,
      })
    }
  }

  const birthdayEventPeople = new Set<EntityId>()
  // Wedding days from Google and Kindy, shown once per couple.
  const events = effectiveEvents(data)
  for (const event of events) {
    const personIds = event.personIds.filter((id) => activePeople.has(id))
    if (event.personIds.length && !personIds.length) continue
    // A marriage that ended in divorce is no longer celebrated; other marriages still are.
    if (divorceEnding(event, events)) continue
    if (event.type === 'birthday') event.personIds.forEach((id) => birthdayEventPeople.add(id))
    addEventOccurrences(event, personIds)
  }

  function addEventOccurrences(event: ImportantEvent, personIds: EntityId[]): void {
    if (event.type === 'divorce') return
    if (event.type === 'custom' && event.date.year !== null) {
      const offset = dayNumber(event.date as CalendarDay) - todayNumber
      if (offset >= -window.daysBack && offset <= window.daysAhead) {
        items.push({
          id: event.id,
          kind: 'custom',
          date: isoDay(event.date as CalendarDay),
          daysFromToday: offset,
          personIds,
          title: event.title,
        })
      }
      return
    }
    const celebratesDeceased =
      event.type === 'birthday' && personIds.some((personId) => deceased.has(personId))
    const kind: AgendaKind = celebratesDeceased
      ? 'memorial-birth'
      : event.type === 'memorial'
        ? 'memorial-death'
        : event.type
    addAnnual(
      event.id,
      kind,
      event.date,
      personIds,
      event.type === 'custom' ? event.title : undefined,
    )
  }

  for (const person of data.people) {
    if (!activePeople.has(person.id)) continue
    if (person.birthDate && !birthdayEventPeople.has(person.id)) {
      addAnnual(
        `birth-${person.id}`,
        person.isDeceased ? 'memorial-birth' : 'birthday',
        person.birthDate,
        [person.id],
      )
    }
    if (person.isDeceased && person.deathDate) {
      addAnnual(`death-${person.id}`, 'memorial-death', person.deathDate, [person.id])
    }
  }

  for (const person of data.people) {
    if (!activePeople.has(person.id) || person.isDeceased) continue
    for (const job of jobsOf(person)) addWorkAnniversaries(person.id, job)
  }

  function addWorkAnniversaries(personId: EntityId, job: Job): void {
    const [startYear = 0, startMonth = 0] = (job.startedOn ?? '').split('-').map(Number)
    if (!startYear || !startMonth) return
    for (const years of workMilestones) {
      // Only the month is known, so the anniversary falls on the first of that month.
      const months = startYear * 12 + startMonth - 1 + years * 12
      const occurrence = { year: Math.floor(months / 12), month: (months % 12) + 1, day: 1 }
      const offset = dayNumber(occurrence) - todayNumber
      if (offset < -window.daysBack || offset > window.daysAhead) continue
      // Someone who left before the anniversary has nothing to celebrate there.
      if (job.endedOn && job.endedOn < isoDay(occurrence).slice(0, 7)) continue
      items.push({
        id: `job-${job.id}:${years}`,
        kind: 'work-anniversary',
        date: isoDay(occurrence),
        daysFromToday: offset,
        personIds: [personId],
        years,
        title: job.employer ?? job.title,
      })
    }
  }

  for (const occurrence of data.reminderOccurrences) {
    if (occurrence.state !== 'scheduled' && occurrence.state !== 'completed') continue
    const reminder = data.reminders.find((candidate) => candidate.id === occurrence.reminderId)
    if (!reminder || reminder.isCancelled) continue
    const due = calendarDay(new Date(occurrence.snoozedUntil ?? occurrence.dueAt))
    const offset = dayNumber(due) - todayNumber
    if (offset < -window.daysBack || offset > window.daysAhead) continue
    items.push({
      id: occurrence.id,
      kind: 'reminder',
      date: isoDay(due),
      daysFromToday: offset,
      personIds: reminder.personId ? [reminder.personId] : [],
      title: reminder.title,
      done: occurrence.state === 'completed' || undefined,
    })
  }

  for (const link of data.calendarLinks) {
    if (link.status !== 'linked') continue
    const day = calendarDay(new Date(link.startsAt))
    const offset = dayNumber(day) - todayNumber
    if (offset < -window.daysBack || offset > window.daysAhead) continue
    items.push({
      id: link.id,
      kind: 'appointment',
      date: isoDay(day),
      daysFromToday: offset,
      personIds: link.personIds.filter((id) => activePeople.has(id)),
      title: link.title,
      startsAt: link.allDay ? undefined : link.startsAt,
      location: link.location,
    })
  }

  // A death day also says how old the person became, as a birthday says their age.
  const peopleById = new Map(data.people.map((person) => [person.id, person]))
  for (const item of items) {
    if (item.kind !== 'memorial-death' || item.personIds.length !== 1) continue
    const person = peopleById.get(item.personIds[0] ?? '')
    if (!person?.birthDate) continue
    const [year = 0, month = 0, day = 0] = item.date.split('-').map(Number)
    const deathDate =
      person.deathDate ?? (item.years ? { year: year - item.years, month, day } : undefined)
    const age = deathDate ? ageBetween(person.birthDate, deathDate) : null
    if (age !== null) item.ageAtDeath = age
  }

  return items.sort(
    (left, right) =>
      left.daysFromToday - right.daysFromToday ||
      (left.startsAt ?? 0) - (right.startsAt ?? 0) ||
      left.id.localeCompare(right.id),
  )
}

/**
 * Filter selection for the Upcoming view. An empty selection means "all".
 * Picking a type while everything shows narrows to just that type; picking
 * more types adds them; clearing the last one returns to "all".
 */
export function toggleAgendaFilter(
  selected: ReadonlySet<AgendaFilter>,
  filter: AgendaFilter,
): Set<AgendaFilter> {
  const next = new Set(selected)
  if (next.has(filter)) next.delete(filter)
  else next.add(filter)
  return next.size === agendaFilters.length ? new Set() : next
}

export function matchesAgendaFilters(
  item: AgendaItem,
  selected: ReadonlySet<AgendaFilter>,
): boolean {
  return selected.size === 0 || selected.has(agendaFilterFor(item.kind))
}

/** Who Upcoming and the widget show dates for: the people close to you, or everyone. */
export type AgendaAudience = 'close' | 'everyone'

/**
 * The people close to the user: themselves, favourites, members of a circle,
 * and their own family and friends (everyone linked to "me"). With hundreds of
 * contacts, these are the dates that matter.
 */
export function closePeople(
  data: Pick<KindyData, 'people' | 'memberships' | 'relationships'>,
): Set<EntityId> {
  const close = new Set<EntityId>()
  const self = data.people.find((person) => person.isSelf && !person.deletedAt)
  for (const person of data.people) {
    if (person.isSelf || person.isFavorite) close.add(person.id)
  }
  for (const membership of data.memberships) {
    if (!membership.endedOn) close.add(membership.personId)
  }
  if (self) {
    for (const relationship of data.relationships) {
      if (relationship.endedOn) continue
      if (relationship.fromPersonId === self.id) close.add(relationship.toPersonId)
      if (relationship.toPersonId === self.id) close.add(relationship.fromPersonId)
    }
  }
  return close
}

/**
 * Appointments, memos and dates the user added always show; birthdays and
 * other contact dates only for close people. Without anyone marked close yet
 * (no favourites, circles or family), everyone is shown.
 */
export function matchesAudience(
  item: AgendaItem,
  audience: AgendaAudience,
  close: ReadonlySet<EntityId>,
): boolean {
  if (audience === 'everyone' || close.size <= 1) return true
  if (item.kind === 'appointment' || item.kind === 'reminder' || item.kind === 'custom') return true
  return item.personIds.some((personId) => close.has(personId))
}
