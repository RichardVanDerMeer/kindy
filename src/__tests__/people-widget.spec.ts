import { describe, expect, it } from 'vitest'

import type { AgendaItem } from '@/domain/agenda'
import type { Circle, Person } from '@/domain/model'
import { buildPeopleSnapshot, initialsOf } from '@/domain/peopleWidget'

function person(id: string, name: string, extra: Partial<Person> = {}): Person {
  const [givenName, ...rest] = name.split(' ')
  return {
    id,
    displayName: name,
    givenName,
    familyName: rest.join(' ') || undefined,
    isFavorite: false,
    isArchived: false,
    contactPoints: [],
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  } as Person
}

const people = [
  person('me', 'Richard van der Meer', { isSelf: true, isFavorite: true }),
  person('emma', 'Emma van der Meer', {
    isFavorite: true,
    photoRef: 'https://lh3.googleusercontent.com/emma',
  }),
  person('sanne', 'Sanne de Jong', { photoRef: 'data:image/png;base64,AAAA' }),
  person('henk', 'Henk van der Meer', { isDeceased: true, isFavorite: true }),
  person('verre', 'Verre Kennis'),
]
const circles: Circle[] = [
  {
    id: 'family',
    name: 'Familie',
    colorToken: 'family',
    iconKey: 'home',
    isFavorite: true,
    isArchived: false,
  },
  {
    id: 'old',
    name: 'Oud',
    colorToken: 'neutral',
    iconKey: 'home',
    isFavorite: false,
    isArchived: true,
  },
]
const agenda: AgendaItem[] = [
  { id: 'past', kind: 'birthday', date: '2026-10-10', daysFromToday: -8, personIds: ['emma'] },
  { id: 'emma', kind: 'birthday', date: '2026-10-30', daysFromToday: 12, personIds: ['emma'] },
]

function build(locked = false) {
  return buildPeopleSnapshot({
    people,
    circles,
    members: (circleId) => (circleId === 'family' ? [people[0]!, people[1]!] : []),
    agenda,
    close: new Set(['me', 'emma', 'sanne', 'henk']),
    locked,
    labels: {
      favorites: 'Favorieten',
      circles: 'Kringen',
      noFavorites: '',
      noCircles: '',
      locked: 'Open Kindy',
      choosePerson: '',
      search: '',
      gone: '',
    },
    memberCount: (count) => `${count} leden`,
    describeNext: (item) => `Verjaardag · ${item.date}`,
    locale: 'nl',
    now: 1,
  })
}

describe('people widgets and shortcuts', () => {
  it('lists people with their next date and only web photos', () => {
    const snapshot = build()
    const emma = snapshot.people.find((entry) => entry.id === 'emma')
    expect(emma).toMatchObject({
      firstName: 'Emma',
      initials: 'EM',
      favorite: true,
      next: 'Verjaardag · 2026-10-30',
      nextKind: 'birthday',
      photo: 'https://lh3.googleusercontent.com/emma',
    })
    expect(snapshot.people.find((entry) => entry.id === 'sanne')?.photo).toBeUndefined()
  })

  it('offers favourites first, then close people, never yourself or the deceased', () => {
    expect(build().shortcuts).toEqual(['emma', 'sanne'])
  })

  it('shows active circles, favourites first, with a member count', () => {
    expect(build().circles).toEqual([
      {
        id: 'family',
        name: 'Familie',
        color: 'family',
        subtitle: '2 leden',
        favorite: true,
        members: ['RM', 'EM'],
      },
    ])
  })

  it('keeps every name off the home screen when locked', () => {
    const snapshot = build(true)
    expect(snapshot.locked).toBe(true)
    expect(snapshot.people).toEqual([])
    expect(snapshot.circles).toEqual([])
    expect(snapshot.shortcuts).toEqual([])
    expect(JSON.stringify(snapshot)).not.toMatch(/Emma|Familie/)
  })

  it('makes initials from the capitalised parts of a name', () => {
    expect(initialsOf('Richard van der Meer')).toBe('RM')
    expect(initialsOf('Noor')).toBe('N')
  })
})
