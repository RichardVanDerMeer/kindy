import type { EntityId, Relationship, RelationshipRole, RelationshipType } from './model'
import { assertRelationshipParticipants, relationshipTypeForPerson } from './relationships'

export type RoleGroup = 'family' | 'friends'

/** Roles a user can pick, phrased from the profile being edited: "<other> is my <role>". */
export const connectionRoles: Array<{ group: RoleGroup; roles: RelationshipRole[] }> = [
  {
    group: 'family',
    roles: [
      'father',
      'mother',
      'parent',
      'husband',
      'wife',
      'partner',
      'son',
      'daughter',
      'child',
      'brother',
      'sister',
      'sibling',
    ],
  },
  { group: 'friends', roles: ['best-friend', 'friend'] },
]

type Gender = 'male' | 'female' | null

const roleGender: Partial<Record<RelationshipRole, Exclude<Gender, null>>> = {
  father: 'male',
  son: 'male',
  husband: 'male',
  brother: 'male',
  mother: 'female',
  daughter: 'female',
  wife: 'female',
  sister: 'female',
}

/**
 * Kindy does not ask for gender. When other relationships already describe a
 * person with a gendered role (for example "father"), reuse that for the
 * reciprocal label; otherwise fall back to a neutral role.
 */
export function inferGender(personId: EntityId, relationships: Relationship[]): Gender {
  for (const relationship of relationships) {
    const role =
      relationship.toPersonId === personId
        ? relationship.fromPersonRole
        : relationship.fromPersonId === personId
          ? relationship.toPersonRole
          : undefined
    const gender = role ? roleGender[role] : undefined
    if (gender) return gender
  }
  return null
}

function gendered(
  gender: Gender,
  male: RelationshipRole,
  female: RelationshipRole,
  neutral: RelationshipRole,
) {
  if (gender === 'male') return male
  if (gender === 'female') return female
  return neutral
}

/** Canonical relationship type from the subject's perspective for a chosen role. */
export function relationshipTypeForRole(role: RelationshipRole): RelationshipType {
  switch (role) {
    case 'father':
    case 'mother':
    case 'parent':
      return 'child-of'
    case 'son':
    case 'daughter':
    case 'child':
      return 'parent-of'
    case 'husband':
    case 'wife':
    case 'spouse':
    case 'partner':
      return 'partner-of'
    case 'brother':
    case 'sister':
    case 'sibling':
      return 'sibling-of'
    case 'best-friend':
    case 'friend':
      return 'friend-of'
  }
}

function reciprocalRole(role: RelationshipRole, subjectGender: Gender): RelationshipRole {
  switch (relationshipTypeForRole(role)) {
    case 'child-of':
      return gendered(subjectGender, 'son', 'daughter', 'child')
    case 'parent-of':
      return gendered(subjectGender, 'father', 'mother', 'parent')
    case 'partner-of':
      return role === 'partner' ? 'partner' : gendered(subjectGender, 'husband', 'wife', 'spouse')
    case 'sibling-of':
      return gendered(subjectGender, 'brother', 'sister', 'sibling')
    default:
      return role
  }
}

/**
 * Creates one canonical relationship for "<otherId> is <subjectId>'s <role>".
 * Parent links are always stored as parent-of from the parent, so a family
 * tree can be derived from a single direction.
 */
export function createConnection(
  id: EntityId,
  subjectId: EntityId,
  otherId: EntityId,
  role: RelationshipRole,
  existing: Relationship[],
): Relationship {
  assertRelationshipParticipants(subjectId, otherId)
  const type = relationshipTypeForRole(role)
  const duplicate = existing.some(
    (relationship) =>
      !relationship.endedOn &&
      ((relationship.fromPersonId === subjectId && relationship.toPersonId === otherId) ||
        (relationship.fromPersonId === otherId && relationship.toPersonId === subjectId)) &&
      relationshipTypeForPerson(relationship, subjectId) === type,
  )
  if (duplicate) throw new Error('This connection already exists')

  const back = reciprocalRole(role, inferGender(subjectId, existing))
  if (type === 'child-of') {
    return {
      id,
      fromPersonId: otherId,
      toPersonId: subjectId,
      type: 'parent-of',
      fromPersonRole: back,
      toPersonRole: role,
    }
  }
  return {
    id,
    fromPersonId: subjectId,
    toPersonId: otherId,
    type,
    fromPersonRole: role,
    toPersonRole: back,
  }
}

/** The role and free label the given person sees for this relationship. */
export function relationshipViewFor(relationship: Relationship, personId: EntityId) {
  const isFrom = relationship.fromPersonId === personId
  return {
    type: relationshipTypeForPerson(relationship, personId),
    role: isFrom ? relationship.fromPersonRole : relationship.toPersonRole,
    label:
      (isFrom ? relationship.fromPersonLabel : relationship.toPersonLabel) ??
      relationship.customLabel,
  }
}

/**
 * Siblings stored explicitly plus people who share at least one parent with
 * the subject. The latter are derived, so the family tree stays consistent.
 */
export function siblingIds(personId: EntityId, relationships: Relationship[]): EntityId[] {
  const active = relationships.filter((relationship) => !relationship.endedOn)
  const parents = active
    .filter(
      (relationship) => relationship.type === 'parent-of' && relationship.toPersonId === personId,
    )
    .map((relationship) => relationship.fromPersonId)
  const viaParents = active
    .filter(
      (relationship) =>
        relationship.type === 'parent-of' &&
        parents.includes(relationship.fromPersonId) &&
        relationship.toPersonId !== personId,
    )
    .map((relationship) => relationship.toPersonId)
  const explicit = active
    .filter(
      (relationship) =>
        relationship.type === 'sibling-of' &&
        (relationship.fromPersonId === personId || relationship.toPersonId === personId),
    )
    .map((relationship) =>
      relationship.fromPersonId === personId ? relationship.toPersonId : relationship.fromPersonId,
    )
  return [...new Set([...explicit, ...viaParents])]
}

/** Roles grouped as the connection picker shows them: "Parent: father, mother, parent". */
export const connectionRoleGroups: Array<{ group: string; roles: RelationshipRole[] }> = [
  { group: 'parent', roles: ['father', 'mother', 'parent'] },
  { group: 'partner', roles: ['husband', 'wife', 'partner'] },
  { group: 'child', roles: ['son', 'daughter', 'child'] },
  { group: 'sibling', roles: ['brother', 'sister', 'sibling'] },
  { group: 'friend', roles: ['best-friend', 'friend'] },
]

export function isChildRole(role: RelationshipRole): boolean {
  return relationshipTypeForRole(role) === 'parent-of'
}

/** Current partners of a person. */
export function partnerIds(personId: EntityId, relationships: Relationship[]): EntityId[] {
  return relationships
    .filter(
      (relationship) =>
        !relationship.endedOn &&
        relationship.type === 'partner-of' &&
        (relationship.fromPersonId === personId || relationship.toPersonId === personId),
    )
    .map((relationship) =>
      relationship.fromPersonId === personId ? relationship.toPersonId : relationship.fromPersonId,
    )
}

/** A person's children, with the role the parent sees ("son", "daughter", "child"). */
export function childrenOf(
  personId: EntityId,
  relationships: Relationship[],
): Array<{ personId: EntityId; role: RelationshipRole }> {
  return relationships
    .filter(
      (relationship) =>
        !relationship.endedOn &&
        relationship.type === 'parent-of' &&
        relationship.fromPersonId === personId,
    )
    .map((relationship) => ({
      personId: relationship.toPersonId,
      role: relationship.fromPersonRole ?? 'child',
    }))
}

/**
 * Children of the subject's partner who are not yet the subject's children:
 * likely the subject's children too, offered as a one-tap suggestion.
 */
export function partnerChildSuggestions(
  subjectId: EntityId,
  relationships: Relationship[],
): Array<{ personId: EntityId; role: RelationshipRole; viaPartnerId: EntityId }> {
  const own = new Set(childrenOf(subjectId, relationships).map((child) => child.personId))
  const seen = new Set<EntityId>()
  return partnerIds(subjectId, relationships).flatMap((partnerId) =>
    childrenOf(partnerId, relationships)
      .filter((child) => child.personId !== subjectId && !own.has(child.personId))
      .filter((child) => !seen.has(child.personId) && Boolean(seen.add(child.personId)))
      .map((child) => ({ ...child, viaPartnerId: partnerId })),
  )
}

/** A person's parents. */
export function parentIds(personId: EntityId, relationships: Relationship[]): EntityId[] {
  return relationships
    .filter(
      (relationship) =>
        !relationship.endedOn &&
        relationship.type === 'parent-of' &&
        relationship.toPersonId === personId,
    )
    .map((relationship) => relationship.fromPersonId)
}

export function isSiblingRole(role: RelationshipRole): boolean {
  return relationshipTypeForRole(role) === 'sibling-of'
}

/** "Brother" seen from a parent is "son", and so on. */
export function childRoleForSibling(role: RelationshipRole): RelationshipRole {
  if (role === 'brother') return 'son'
  if (role === 'sister') return 'daughter'
  return 'child'
}

/** Brothers and sisters stored as such, not derived from shared parents. */
export function explicitSiblingIds(personId: EntityId, relationships: Relationship[]): EntityId[] {
  return relationships
    .filter(
      (relationship) =>
        !relationship.endedOn &&
        relationship.type === 'sibling-of' &&
        (relationship.fromPersonId === personId || relationship.toPersonId === personId),
    )
    .map((relationship) =>
      relationship.fromPersonId === personId ? relationship.toPersonId : relationship.fromPersonId,
    )
}

export function isParentRole(role: RelationshipRole): boolean {
  return relationshipTypeForRole(role) === 'child-of'
}

/**
 * Parents of the subject's brothers and sisters who are not yet the subject's
 * parents: offered as a one-tap way to complete the family. Grouped per sibling,
 * with the role the sibling sees ("father", "mother"). Siblings derived from a
 * shared parent are left out, since their other parent may be a step-parent.
 */
export function siblingParentSuggestions(
  subjectId: EntityId,
  relationships: Relationship[],
): Array<{ siblingId: EntityId; parents: Array<{ personId: EntityId; role: RelationshipRole }> }> {
  const own = new Set([subjectId, ...parentIds(subjectId, relationships)])
  return explicitSiblingIds(subjectId, relationships)
    .map((siblingId) => ({
      siblingId,
      parents: relationships
        .filter(
          (relationship) =>
            !relationship.endedOn &&
            relationship.type === 'parent-of' &&
            relationship.toPersonId === siblingId &&
            !own.has(relationship.fromPersonId),
        )
        .map((relationship) => ({
          personId: relationship.fromPersonId,
          role: relationship.toPersonRole ?? ('parent' as RelationshipRole),
        })),
    }))
    .filter((suggestion) => suggestion.parents.length)
}

/**
 * Where a new sibling of the subject also belongs: with the subject's parents
 * when they are known (siblings then follow from the family tree), otherwise
 * next to the subject's other siblings.
 */
export function siblingTargets(
  subjectId: EntityId,
  relationships: Relationship[],
): { kind: 'parents' | 'siblings'; personIds: EntityId[] } | null {
  const parents = parentIds(subjectId, relationships)
  if (parents.length) return { kind: 'parents', personIds: parents }
  const siblings = siblingIds(subjectId, relationships)
  return siblings.length ? { kind: 'siblings', personIds: siblings } : null
}

/**
 * Blended families: the partner's children who are not the subject's own.
 * Shown with the children, marked as the partner's.
 */
export function stepChildren(
  subjectId: EntityId,
  relationships: Relationship[],
): Array<{ personId: EntityId; viaId: EntityId }> {
  const own = new Set(childrenOf(subjectId, relationships).map((child) => child.personId))
  const seen = new Set<EntityId>()
  return partnerIds(subjectId, relationships).flatMap((partnerId) =>
    childrenOf(partnerId, relationships)
      .filter((child) => child.personId !== subjectId && !own.has(child.personId))
      .filter((child) => !seen.has(child.personId) && Boolean(seen.add(child.personId)))
      .map((child) => ({ personId: child.personId, viaId: partnerId })),
  )
}

/** A parent's partner who is not the subject's parent: shown with the parents, marked as such. */
export function stepParents(
  subjectId: EntityId,
  relationships: Relationship[],
): Array<{ personId: EntityId; viaId: EntityId }> {
  const parents = parentIds(subjectId, relationships)
  const seen = new Set<EntityId>(parents)
  return parents.flatMap((parentId) =>
    partnerIds(parentId, relationships)
      .filter((partnerId) => partnerId !== subjectId && !seen.has(partnerId))
      .filter((partnerId) => Boolean(seen.add(partnerId)))
      .map((partnerId) => ({ personId: partnerId, viaId: parentId })),
  )
}
