import { newConnections, type NewConnection } from './homeHighlights'
import type { CalendarLink, KindyData, Note, Person } from './model'

const DAY_MS = 86_400_000

/** How far back the list of recent changes reaches. */
export const RECENT_CHANGE_DAYS = 30
const MAX_CHANGES = 80
/** People created this close together came in as one import, not one by one. */
const IMPORT_WINDOW_MS = 60_000
const IMPORT_MIN_PEOPLE = 5
/** An edit within this time of creating something is part of creating it. */
const SAME_MOMENT_MS = 60_000

export type RecentChange =
  | { kind: 'person-added'; id: string; at: number; person: Person }
  | { kind: 'people-imported'; id: string; at: number; count: number }
  | { kind: 'person-updated'; id: string; at: number; person: Person }
  | { kind: 'connection'; id: string; at: number; connection: NewConnection }
  | { kind: 'note-added' | 'note-edited'; id: string; at: number; note: Note; person?: Person }
  | { kind: 'appointment'; id: string; at: number; link: CalendarLink; person?: Person }

function visible(person: Person | undefined): person is Person {
  return Boolean(person && !person.deletedAt)
}

/**
 * What changed in Kindy lately, newest first: people added or edited, new
 * connections, notes and appointments planned from Kindy. Many people added
 * within a minute (an import from Google) show as one line.
 */
export function recentChanges(data: KindyData, now: number): RecentChange[] {
  const since = now - RECENT_CHANGE_DAYS * DAY_MS
  const inWindow = (at: number | undefined): at is number =>
    at !== undefined && at >= since && at <= now
  const byId = new Map(data.people.map((person) => [person.id, person]))
  const changes: RecentChange[] = []

  // People added, with imports folded into one line.
  const added = data.people
    .filter((person) => visible(person) && inWindow(person.createdAt))
    .sort((left, right) => left.createdAt - right.createdAt)
  const batches: Person[][] = []
  for (const person of added) {
    const batch = batches[batches.length - 1]
    const last = batch?.[batch.length - 1]
    if (batch && last && person.createdAt - last.createdAt <= IMPORT_WINDOW_MS) batch.push(person)
    else batches.push([person])
  }
  for (const batch of batches) {
    const first = batch[0]
    const last = batch[batch.length - 1]
    if (!first || !last) continue
    if (batch.length >= IMPORT_MIN_PEOPLE) {
      changes.push({
        kind: 'people-imported',
        id: `import-${first.id}`,
        at: last.createdAt,
        count: batch.length,
      })
    } else {
      for (const person of batch) {
        changes.push({
          kind: 'person-added',
          id: `added-${person.id}`,
          at: person.createdAt,
          person,
        })
      }
    }
  }

  for (const person of data.people) {
    if (!visible(person) || !inWindow(person.updatedAt)) continue
    if (person.updatedAt - person.createdAt <= SAME_MOMENT_MS) continue
    changes.push({
      kind: 'person-updated',
      id: `updated-${person.id}`,
      at: person.updatedAt,
      person,
    })
  }

  for (const connection of newConnections(data.people, data.relationships, now, {
    days: RECENT_CHANGE_DAYS,
    limit: MAX_CHANGES,
  })) {
    changes.push({
      kind: 'connection',
      id: `connection-${connection.id}`,
      at: connection.createdAt,
      connection,
    })
  }

  for (const note of data.notes) {
    const person = note.personIds.map((id) => byId.get(id)).find(visible)
    if (inWindow(note.createdAt)) {
      changes.push({ kind: 'note-added', id: `note-${note.id}`, at: note.createdAt, note, person })
    }
    if (inWindow(note.updatedAt) && note.updatedAt - note.createdAt > SAME_MOMENT_MS) {
      changes.push({
        kind: 'note-edited',
        id: `note-edit-${note.id}`,
        at: note.updatedAt,
        note,
        person,
      })
    }
  }

  for (const link of data.calendarLinks) {
    if (link.status !== 'linked' || link.createdBy !== 'kindy' || !inWindow(link.createdAt))
      continue
    const person = link.personIds.map((id) => byId.get(id)).find(visible)
    changes.push({
      kind: 'appointment',
      id: `appointment-${link.id}`,
      at: link.createdAt,
      link,
      person,
    })
  }

  return changes.sort((left, right) => right.at - left.at).slice(0, MAX_CHANGES)
}
