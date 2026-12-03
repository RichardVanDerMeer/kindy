import { describe, expect, it } from 'vitest'

import type { KindyData, Person } from '@/domain/model'
import { recentChanges } from '@/domain/recentChanges'

const DAY = 86_400_000
const NOW = 1_800_000_000_000

function person(id: string, createdAt: number, extra: Partial<Person> = {}): Person {
  return {
    id,
    displayName: id,
    givenName: id,
    isFavorite: false,
    isArchived: false,
    isDeceased: false,
    contactPoints: [],
    details: [],
    createdAt,
    updatedAt: createdAt,
    ...extra,
  }
}

function data(extra: Partial<KindyData>): KindyData {
  return {
    schemaVersion: 10,
    people: [],
    externalIdentities: [],
    circles: [],
    memberships: [],
    relationships: [],
    notes: [],
    events: [],
    reminders: [],
    reminderOccurrences: [],
    interactions: [],
    syncQueue: [],
    wishes: [],
    calendarLinks: [],
    ...extra,
  }
}

describe('recent changes', () => {
  it('folds an import into one line and keeps single additions apart', () => {
    const imported = Array.from({ length: 6 }, (_, index) =>
      person(`g${index}`, NOW - 10 * DAY + index * 1000),
    )
    const result = recentChanges(
      data({ people: [...imported, person('lotte', NOW - DAY), person('old', NOW - 60 * DAY)] }),
      NOW,
    )
    expect(result.map((change) => change.kind)).toEqual(['person-added', 'people-imported'])
    expect(result[1]).toMatchObject({ count: 6 })
  })

  it('lists edits, but not an edit right after adding', () => {
    const result = recentChanges(
      data({
        people: [
          person('edited', NOW - 40 * DAY, { updatedAt: NOW - 2 * DAY }),
          person('fresh', NOW - 3 * DAY, { updatedAt: NOW - 3 * DAY + 5_000 }),
        ],
      }),
      NOW,
    )
    expect(result.map((change) => [change.kind, change.id])).toEqual([
      ['person-updated', 'updated-edited'],
      ['person-added', 'added-fresh'],
    ])
  })

  it('shows new connections and notes, newest first', () => {
    const result = recentChanges(
      data({
        people: [person('me', 0, { isSelf: true }), person('emma', 0)],
        relationships: [
          {
            id: 'r',
            fromPersonId: 'me',
            toPersonId: 'emma',
            type: 'friend-of',
            fromPersonRole: 'best-friend',
            createdAt: NOW - DAY,
          },
        ],
        notes: [
          {
            id: 'n',
            body: 'Coffee',
            personIds: ['emma'],
            occurredAt: NOW,
            isPinned: false,
            createdAt: NOW - 1000,
            updatedAt: NOW - 1000,
          },
        ],
      }),
      NOW,
    )
    expect(result.map((change) => change.kind)).toEqual(['note-added', 'connection'])
  })
})
