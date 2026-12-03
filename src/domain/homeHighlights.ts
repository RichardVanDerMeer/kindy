import { relationshipViewFor } from './connections'
import type { EntityId, Person, Relationship, RelationshipRole } from './model'

const DAY_MS = 86_400_000

/** How long a connection counts as new. */
export const NEW_CONNECTION_DAYS = 30
const MAX_NEW_CONNECTIONS = 6

function visible(person: Person | undefined): person is Person {
  return Boolean(person && !person.deletedAt && !person.isArchived)
}

/**
 * The people the user marked as their best friend, i.e. connected to the user
 * themselves ("Mij") with the role best friend. Without a "Mij" there are none.
 */
export function bestFriends(people: Person[], relationships: Relationship[]): Person[] {
  const self = people.find((person) => person.isSelf && !person.deletedAt)
  if (!self) return []
  const byId = new Map(people.map((person) => [person.id, person]))
  const ids = new Set<EntityId>()
  for (const relationship of relationships) {
    if (relationship.endedOn) continue
    if (relationship.fromPersonId !== self.id && relationship.toPersonId !== self.id) continue
    if (relationshipViewFor(relationship, self.id).role !== 'best-friend') continue
    ids.add(
      relationship.fromPersonId === self.id ? relationship.toPersonId : relationship.fromPersonId,
    )
  }
  return [...ids].map((id) => byId.get(id)).filter(visible)
}

export interface NewConnection {
  id: EntityId
  /** The person the connection was added for. */
  subject: Person
  /** Who they are now connected with. */
  other: Person
  /** How the subject sees the other person ("best friend", "sister"). */
  role?: RelationshipRole
  label?: string
  createdAt: number
}

/**
 * Connections made in the last month, newest first. A connection is stored
 * once, from one person to the other; it is shown from the from-person's side.
 */
export function newConnections(
  people: Person[],
  relationships: Relationship[],
  now: number,
  { days = NEW_CONNECTION_DAYS, limit = MAX_NEW_CONNECTIONS } = {},
): NewConnection[] {
  const byId = new Map(people.map((person) => [person.id, person]))
  const since = now - days * DAY_MS
  return relationships
    .filter(
      (relationship) =>
        !relationship.endedOn &&
        relationship.createdAt !== undefined &&
        relationship.createdAt >= since &&
        relationship.createdAt <= now,
    )
    .sort((left, right) => (right.createdAt ?? 0) - (left.createdAt ?? 0))
    .flatMap((relationship): NewConnection[] => {
      // Parents are stored as parent → child; read them from the child's side.
      const subjectId =
        relationship.type === 'parent-of' ? relationship.toPersonId : relationship.fromPersonId
      const otherId =
        subjectId === relationship.fromPersonId
          ? relationship.toPersonId
          : relationship.fromPersonId
      const subject = byId.get(subjectId)
      const other = byId.get(otherId)
      if (!visible(subject) || !visible(other)) return []
      const view = relationshipViewFor(relationship, subjectId)
      return [
        {
          id: relationship.id,
          subject,
          other,
          role: view.role,
          label: view.label,
          createdAt: relationship.createdAt ?? now,
        },
      ]
    })
    .slice(0, limit)
}
