import { agendaFilterFor, type AgendaFilter, type AgendaItem } from './agenda'
import type { Circle, CircleColor, EntityId, Person } from './model'

/**
 * What the people widgets (favourites, circles, one person) and the launcher
 * search shortcuts show; written by the app, read by Android. With the app lock
 * on it is empty: the home screen and launcher search sit outside the lock.
 */
export interface PeopleSnapshot {
  version: 1
  generatedAt: number
  locale: string
  /** True when the app lock (or a missing account) keeps people off the home screen. */
  locked: boolean
  labels: PeopleWidgetLabels
  people: PeopleWidgetPerson[]
  circles: PeopleWidgetCircle[]
  /** People offered in launcher search and the app icon's menu, most important first. */
  shortcuts: EntityId[]
}

export interface PeopleWidgetLabels {
  favorites: string
  circles: string
  noFavorites: string
  noCircles: string
  locked: string
  choosePerson: string
  search: string
  gone: string
}

export interface PeopleWidgetPerson {
  id: EntityId
  name: string
  firstName: string
  initials: string
  /** A web address of the photo; pictures stored inside Kindy are not shared. */
  photo?: string
  favorite: boolean
  /** The next date for this person, e.g. "Verjaardag · 30 okt". */
  next?: string
  nextKind?: AgendaFilter
}

export interface PeopleWidgetCircle {
  id: EntityId
  name: string
  color: CircleColor
  /** "6 leden", already in the user's language. */
  subtitle: string
  favorite: boolean
  /** The first few members' initials, as a hint of who is in it. */
  members: string[]
}

/** Android allows about fifteen dynamic shortcuts; a few more leaves room to choose. */
const MAX_SHORTCUTS = 20
const MAX_PEOPLE = 1_000

export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter((part) => part && part.charAt(0) === part.charAt(0).toLocaleUpperCase())
    .slice(0, 2)
    .map((part) => part.charAt(0).toLocaleUpperCase())
    .join('')
}

function webPhoto(ref: string | undefined): string | undefined {
  return ref && /^https:\/\/[^\s]+$/.test(ref) && ref.length <= 1_000 ? ref : undefined
}

export function buildPeopleSnapshot(input: {
  people: Person[]
  circles: Circle[]
  members: (circleId: EntityId) => Person[]
  agenda: AgendaItem[]
  close: ReadonlySet<EntityId>
  locked: boolean
  labels: PeopleWidgetLabels
  memberCount: (count: number) => string
  /** "Verjaardag · 30 okt" for a person's next date. */
  describeNext: (item: AgendaItem) => string
  locale: string
  now: number
}): PeopleSnapshot {
  const base = {
    version: 1 as const,
    generatedAt: input.now,
    locale: input.locale,
    labels: input.labels,
  }
  if (input.locked) return { ...base, locked: true, people: [], circles: [], shortcuts: [] }

  const nextFor = new Map<EntityId, AgendaItem>()
  for (const item of input.agenda) {
    if (item.daysFromToday < 0 || item.done) continue
    for (const personId of item.personIds) {
      if (!nextFor.has(personId)) nextFor.set(personId, item)
    }
  }

  const alive = input.people.filter((person) => !person.deletedAt && !person.isArchived)
  const people = alive.slice(0, MAX_PEOPLE).map((person): PeopleWidgetPerson => {
    const next = nextFor.get(person.id)
    return {
      id: person.id,
      name: person.displayName,
      firstName: person.givenName?.trim() || person.displayName,
      initials: initialsOf(person.displayName),
      photo: webPhoto(person.photoRef),
      favorite: person.isFavorite,
      next: next ? input.describeNext(next) : undefined,
      nextKind: next ? agendaFilterFor(next.kind) : undefined,
    }
  })

  const circles = input.circles
    .filter((circle) => !circle.isArchived)
    .sort(
      (left, right) =>
        Number(right.isFavorite) - Number(left.isFavorite) ||
        left.name.localeCompare(right.name, input.locale),
    )
    .map((circle): PeopleWidgetCircle => {
      const members = input.members(circle.id)
      return {
        id: circle.id,
        name: circle.name,
        color: circle.colorToken,
        subtitle: input.memberCount(members.length),
        favorite: circle.isFavorite,
        members: members.slice(0, 4).map((person) => initialsOf(person.displayName)),
      }
    })

  // Favourites first, then the other close people; never the user themselves.
  const rank = (person: Person) => (person.isFavorite ? 0 : input.close.has(person.id) ? 1 : 2)
  const shortcuts = alive
    .filter((person) => !person.isSelf && !person.isDeceased && rank(person) < 2)
    .sort((left, right) => rank(left) - rank(right))
    .slice(0, MAX_SHORTCUTS)
    .map((person) => person.id)

  return { ...base, locked: false, people, circles, shortcuts }
}
