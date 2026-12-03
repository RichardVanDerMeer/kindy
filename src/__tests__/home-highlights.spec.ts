import { describe, expect, it } from 'vitest'

import { bestFriends, newConnections } from '@/domain/homeHighlights'
import type { Person, Relationship } from '@/domain/model'

const DAY = 86_400_000
const NOW = 1_800_000_000_000

function person(id: string, extra: Partial<Person> = {}): Person {
  return {
    id,
    displayName: id,
    givenName: id,
    isFavorite: false,
    isArchived: false,
    isDeceased: false,
    contactPoints: [],
    details: [],
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  }
}

const people = [
  person('me', { isSelf: true }),
  person('lotte'),
  person('emma'),
  person('anna'),
  person('gone', { deletedAt: 1 }),
]

function rel(id: string, extra: Partial<Relationship>): Relationship {
  return { id, fromPersonId: 'me', toPersonId: 'lotte', type: 'friend-of', ...extra }
}

describe('best friends on the start page', () => {
  it('lists people the user marked as best friend, from either side', () => {
    const relationships = [
      rel('a', { fromPersonRole: 'best-friend', toPersonRole: 'best-friend' }),
      rel('b', {
        fromPersonId: 'emma',
        toPersonId: 'me',
        fromPersonRole: 'friend',
        toPersonRole: 'best-friend',
      }),
      rel('c', { toPersonId: 'anna', fromPersonRole: 'friend' }),
      rel('d', { toPersonId: 'gone', fromPersonRole: 'best-friend' }),
      rel('e', { toPersonId: 'anna', fromPersonRole: 'best-friend', endedOn: '2020-01-01' }),
    ]
    expect(bestFriends(people, relationships).map((p) => p.id)).toEqual(['lotte', 'emma'])
  })

  it('has none without a "me"', () => {
    const others = people.filter((p) => !p.isSelf)
    expect(
      bestFriends(others, [rel('a', { fromPersonId: 'emma', fromPersonRole: 'best-friend' })]),
    ).toEqual([])
  })
})

describe('new connections on the start page', () => {
  it('shows connections from the last month, newest first', () => {
    const relationships = [
      rel('old', { createdAt: NOW - 40 * DAY, fromPersonRole: 'friend' }),
      rel('legacy', { toPersonId: 'anna' }),
      rel('week', { fromPersonId: 'lotte', toPersonId: 'emma', createdAt: NOW - 7 * DAY }),
      rel('today', { toPersonId: 'anna', createdAt: NOW - 60_000, fromPersonRole: 'best-friend' }),
      rel('deleted', { toPersonId: 'gone', createdAt: NOW - DAY }),
    ]
    const result = newConnections(people, relationships, NOW)
    expect(result.map((c) => c.id)).toEqual(['today', 'week'])
    expect(result[0]).toMatchObject({ role: 'best-friend' })
    expect(result[0]?.subject.id).toBe('me')
    expect(result[0]?.other.id).toBe('anna')
  })

  it('reads a parent connection from the child', () => {
    const [connection] = newConnections(
      people,
      [
        rel('parent', {
          type: 'parent-of',
          fromPersonId: 'anna',
          toPersonId: 'emma',
          fromPersonRole: 'daughter',
          toPersonRole: 'mother',
          createdAt: NOW - DAY,
        }),
      ],
      NOW,
    )
    expect(connection?.subject.id).toBe('emma')
    expect(connection?.other.id).toBe('anna')
    expect(connection?.role).toBe('mother')
  })
})
