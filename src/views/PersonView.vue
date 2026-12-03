<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  ArrowLeft,
  Bell,
  BriefcaseBusiness,
  Cake,
  CalendarClock,
  ContactRound,
  Image as ImageIcon,
  CalendarDays,
  CalendarPlus,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Flower2,
  Heart,
  HeartCrack,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquareText,
  Navigation,
  NotebookPen,
  Pencil,
  Phone,
  Plus,
  Sparkles,
  Star,
  Trash2,
  UserRoundCheck,
  UserRoundPlus,
} from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'

import AddAgendaItemDialog from '@/components/AddAgendaItemDialog.vue'
import CoverPickerDialog from '@/components/CoverPickerDialog.vue'
import AddConnectionDialog, { type ConnectionDraft } from '@/components/AddConnectionDialog.vue'
import AgendaCard from '@/components/AgendaCard.vue'
import AddNoteDialog from '@/components/AddNoteDialog.vue'
import CirclePickerDialog from '@/components/CirclePickerDialog.vue'
import AppointmentsCard from '@/components/AppointmentsCard.vue'
import ContactSyncBadge from '@/components/ContactSyncBadge.vue'
import EditPersonDialog from '@/components/EditPersonDialog.vue'
import WishlistCard from '@/components/WishlistCard.vue'
import PersonAvatar from '@/components/PersonAvatar.vue'
import PhotoViewer from '@/components/PhotoViewer.vue'
import SocialIcon from '@/components/SocialIcon.vue'
import RelationshipDiagram from '@/components/RelationshipDiagram.vue'
import { calendarDay } from '@/domain/agenda'
import type { AgendaDraft } from '@/domain/agendaDraft'
import {
  inferGender,
  relationshipViewFor,
  siblingIds,
  siblingParentSuggestions,
  stepChildren,
  stepParents,
} from '@/domain/connections'
import { ageBetween, formatPartialDate } from '@/domain/dates'
import { isKnownLabel, normalizeContactLabel } from '@/domain/contactLabels'
import { isCurrentJob, jobLabel, jobsOf } from '@/domain/jobs'
import { divorceEnding } from '@/domain/marriage'
import { mapsUrl } from '@/domain/maps'
import { socialDisplay, socialUrl } from '@/domain/social'
import type { Note, PartialDate, Person, RelationshipRole } from '@/domain/model'
import { connectedPersonId } from '@/domain/relationships'
import { personTimeline, type TimelineEntry } from '@/domain/timeline'
import { whatsappLink } from '@/domain/phone'
import { useKindyStore } from '@/stores/kindy'
import { useToastStore } from '@/stores/toast'

type Tab = 'overview' | 'notes' | 'connections' | 'timeline'

const props = defineProps<{ id: string }>()
const store = useKindyStore()
const toast = useToastStore()
const router = useRouter()
const { locale, t } = useI18n()
const route = useRoute()
const tabs: Tab[] = ['overview', 'notes', 'connections', 'timeline']
/** The open tab lives in the address (?tab=), so Back returns to it. */
const activeTab = computed<Tab>(() => {
  const tab = route.query.tab
  return typeof tab === 'string' && tabs.includes(tab as Tab) ? (tab as Tab) : 'overview'
})
/** Switching tabs replaces the entry: Back leaves the profile, not the tab. */
function openTab(tab: Tab): void {
  void router.replace({ query: { ...route.query, tab: tab === 'overview' ? undefined : tab } })
}

/*
 * Swiping left or right on the profile opens the next or previous tab. Only a
 * clearly sideways swipe counts, and not on something that scrolls or slides
 * sideways by itself (a row of cards, a field, a swipeable row).
 */
const SWIPE_MIN_PX = 60
let swipeStart: { x: number; y: number; at: number } | undefined

function scrollsSideways(target: EventTarget | null): boolean {
  for (let node = target as HTMLElement | null; node; node = node.parentElement) {
    if (node.matches('input, textarea, select, [data-no-tab-swipe], .swipe-row')) return true
    const overflow = getComputedStyle(node).overflowX
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollWidth > node.clientWidth)
      return true
  }
  return false
}

function swipeStartAt(event: TouchEvent): void {
  const touch = event.touches[0]
  swipeStart =
    event.touches.length === 1 && touch && !scrollsSideways(event.target)
      ? { x: touch.clientX, y: touch.clientY, at: event.timeStamp }
      : undefined
}

function swipeCancel(): void {
  swipeStart = undefined
}

function swipeEndAt(event: TouchEvent): void {
  const start = swipeStart
  swipeStart = undefined
  const touch = event.changedTouches[0]
  if (!start || !touch || event.timeStamp - start.at > 700) return
  const dx = touch.clientX - start.x
  const dy = touch.clientY - start.y
  if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return
  const next = tabs[tabs.indexOf(activeTab.value) + (dx < 0 ? 1 : -1)]
  if (next) openTab(next)
}

const showCirclePicker = ref(false)
/** Tapping the profile photo shows it large; without a photo it opens editing to add one. */
const showPhoto = ref(false)
const showAddConnection = ref(false)
const showAddNote = ref(false)
/** The note being changed; tapping a note opens it in the note dialog. */
const editingNote = ref<Note>()

function openNewNote(): void {
  editingNote.value = undefined
  showAddNote.value = true
}

function editNote(note: Note): void {
  confirmingNote.value = undefined
  editingNote.value = note
  showAddNote.value = true
}

function closeNoteDialog(): void {
  showAddNote.value = false
  editingNote.value = undefined
}
/** Deleting a note takes two taps: the first asks for confirmation. */
const confirmingNote = ref<string>()

async function removeNote(noteId: string): Promise<void> {
  if (confirmingNote.value !== noteId) {
    confirmingNote.value = noteId
    return
  }
  confirmingNote.value = undefined
  await store.removeNote(noteId)
  toast.show(t('feedback.noteRemoved'))
}
const showEdit = ref(false)
const showCover = ref(false)

async function chooseCover(coverRef: string | undefined): Promise<void> {
  showCover.value = false
  await store.setCover(props.id, coverRef)
  toast.show(t('feedback.coverSaved'))
}
const showAddDate = ref(false)
const addDateError = ref<string>()
/** Removing a date takes two taps: the first asks for confirmation. */
const confirmingRemoval = ref<string>()

const person = computed(() => store.personById(props.id))
const notes = computed(() =>
  (store.data?.notes ?? [])
    .filter((note) => note.personIds.includes(props.id))
    .sort((left, right) => right.occurredAt - left.occurredAt),
)

const relationships = computed(() =>
  (store.data?.relationships ?? [])
    .filter(
      (relationship) =>
        !relationship.endedOn &&
        (relationship.fromPersonId === props.id || relationship.toPersonId === props.id),
    )
    .map((relationship) => {
      const view = relationshipViewFor(relationship, props.id)
      return {
        id: relationship.id,
        displayType: view.type,
        displayLabel: view.label ?? (view.role ? t(`roles.${view.role}`) : undefined),
        person: store.personById(connectedPersonId(relationship, props.id)),
      }
    }),
)

function siblingRole(personId: string): 'brother' | 'sister' | 'sibling' {
  const gender = inferGender(personId, store.data?.relationships ?? [])
  return gender === 'male' ? 'brother' : gender === 'female' ? 'sister' : 'sibling'
}

/** Brothers and sisters, including those derived from shared parents. */
const siblings = computed(() => {
  const explicit = new Map(
    relationships.value
      .filter((relationship) => relationship.displayType === 'sibling-of')
      .map((relationship) => [relationship.person?.id, relationship]),
  )
  return siblingIds(props.id, store.data?.relationships ?? [])
    .map((id) => {
      const existing = explicit.get(id)
      if (existing) return existing
      return {
        id: `derived-${id}`,
        displayType: 'sibling-of' as const,
        displayLabel: t(`roles.${siblingRole(id)}`),
        person: store.personById(id),
      }
    })
    .filter((relationship) => relationship.person)
})

/** Blended families: a partner's children and a parent's partner, marked as such. */
const stepRelationships = computed(() => {
  const all = store.data?.relationships ?? []
  const via = (id: string) => {
    const person = store.personById(id)
    return person?.givenName ?? person?.displayName ?? ''
  }
  return [
    ...stepChildren(props.id, all).map((entry) => ({
      id: `step-child-${entry.personId}`,
      displayType: 'parent-of' as const,
      displayLabel: t('connections.childOf', { name: via(entry.viaId) }),
      person: store.personById(entry.personId),
      step: true,
    })),
    ...stepParents(props.id, all).map((entry) => ({
      id: `step-parent-${entry.personId}`,
      displayType: 'child-of' as const,
      displayLabel: t('connections.partnerOf', { name: via(entry.viaId) }),
      person: store.personById(entry.personId),
      step: true,
    })),
  ].filter((relationship) => relationship.person)
})

/** A brother or sister whose parents are known but not yet linked here: one tap to complete. */
const siblingParents = computed(() =>
  siblingParentSuggestions(props.id, store.data?.relationships ?? [])
    .map((suggestion) => ({
      sibling: store.personById(suggestion.siblingId),
      parents: suggestion.parents
        .map((parent) => ({ ...parent, person: store.personById(parent.personId) }))
        .filter((parent) => parent.person),
    }))
    .filter((suggestion) => suggestion.sibling && suggestion.parents.length),
)

async function adoptSiblingParents(
  parents: Array<{ personId: string; role: RelationshipRole }>,
): Promise<void> {
  try {
    const { added } = await store.addConnections(
      props.id,
      parents.map(({ personId, role }) => ({ personId, role })),
    )
    toast.show(t('connections.added', { count: added }, added))
  } catch {
    toast.show(t('common.failed'), 'error')
  }
}

const diagramRelationships = computed(() => [
  ...relationships.value.filter((relationship) => relationship.displayType !== 'sibling-of'),
  ...stepRelationships.value,
  ...siblings.value,
])

const circles = computed(() => store.circleMemberships(props.id))
const reminder = computed(() =>
  store.data?.reminders.find(
    (candidate) => candidate.personId === props.id && !candidate.isCancelled,
  ),
)
const ageAtDeath = computed(() => {
  if (!person.value?.birthDate || !person.value.deathDate) return null
  return ageBetween(person.value.birthDate, person.value.deathDate)
})
const birthdayToday = computed(() => {
  const date = person.value?.birthDate
  if (!date || person.value?.isDeceased) return false
  const today = calendarDay(new Date())
  return date.month === today.month && date.day === today.day
})
const age = computed(() => {
  if (!person.value?.birthDate || person.value.isDeceased) return null
  return ageBetween(person.value.birthDate, calendarDay(new Date()))
})

const phones = computed(
  () => person.value?.contactPoints.filter((point) => point.kind === 'phone') ?? [],
)
const emails = computed(
  () => person.value?.contactPoints.filter((point) => point.kind === 'email') ?? [],
)
/** The number and address the quick buttons under the name use: the primary one first. */
function primary<T extends { isPrimary?: boolean; value: string }>(points: T[]): T | undefined {
  return (
    points.filter((point) => point.value.trim()).find((point) => point.isPrimary) ??
    points.find((point) => point.value.trim())
  )
}
const quickPhone = computed(() => primary(phones.value))
const quickEmail = computed(() => primary(emails.value))
/** Calling or writing yourself, or someone who passed away, makes no sense. */
const showQuick = computed(
  () =>
    person.value &&
    !person.value.isSelf &&
    !person.value.isDeceased &&
    Boolean(quickPhone.value || quickEmail.value),
)

const addresses = computed(
  () => person.value?.contactPoints.filter((point) => point.kind === 'address') ?? [],
)
const links = computed(
  () => person.value?.contactPoints.filter((point) => point.kind === 'url') ?? [],
)

/** Wedding days this person shares, with the partner(s) on the other side. */
const weddings = computed(() =>
  (store.data?.events ?? [])
    .filter((event) => event.type === 'wedding-anniversary' && event.personIds.includes(props.id))
    .map((event) => ({
      id: event.id,
      date: event.date,
      partners: event.personIds
        .filter((id) => id !== props.id)
        .map((id) => store.personById(id))
        .filter((partner): partner is Person => Boolean(partner)),
      endedBy: divorceEnding(event, store.data?.events ?? []),
    })),
)

/** Google's labels ("mobile", "work") in the user's language; custom labels as typed. */
function contactLabel(label: string): string {
  const normalized = normalizeContactLabel(label)
  return isKnownLabel(normalized) ? t(`contactLabels.${normalized}`) : normalized
}

function detailValue(definitionId: string): string | undefined {
  const value = person.value?.details.find((detail) => detail.definitionId === definitionId)?.value
  return value === undefined || value === '' ? undefined : String(value)
}
/** Current jobs only; the full history is in the edit screen. */
const currentJobs = computed(() =>
  person.value ? jobsOf(person.value).filter((job) => isCurrentJob(job, new Date())) : [],
)
function jobSince(startedOn: string | undefined): string {
  if (!startedOn) return ''
  const [year = '', month = '1'] = startedOn.split('-')
  return t('profile.since', {
    date: new Intl.DateTimeFormat(locale.value, { month: 'long', year: 'numeric' }).format(
      new Date(Number(year), Number(month) - 1, 1),
    ),
  })
}
/** Contact details are folded away to keep the overview short. */
const showContact = ref(false)
const contactCount = computed(
  () => phones.value.length + emails.value.length + addresses.value.length + links.value.length,
)
const otherDetails = computed(
  () =>
    person.value?.details.filter(
      (detail) => !['occupation', 'employer', 'interests'].includes(detail.definitionId),
    ) ?? [],
)

const hasDetails = computed(
  () =>
    Boolean(person.value?.details.length) ||
    Boolean(person.value?.contactPoints.length) ||
    Boolean(person.value?.birthDate && !person.value.isDeceased) ||
    weddings.value.length > 0,
)

const timeline = computed(() =>
  store.data ? personTimeline(props.id, store.data) : { dated: [], undated: [] },
)
/** What is coming for this person: birthday (and age), anniversaries, appointments, memos. */
const upcomingForPerson = computed(() =>
  store.agenda
    .filter((item) => item.daysFromToday >= 0 && item.personIds.includes(props.id))
    .slice(0, 6),
)
/** The life story so far; future moments are shown under "coming up" instead. */
const pastTimeline = computed(() => {
  const today = calendarDay(new Date())
  const todayKey = today.year * 10_000 + today.month * 100 + today.day
  return timeline.value.dated.filter(
    (entry) => (entry.date.year ?? 0) * 10_000 + entry.date.month * 100 + entry.date.day < todayKey,
  )
})
const removableKinds = new Set(['married', 'anniversary', 'divorced', 'custom'])

async function removeTimelineEvent(entry: TimelineEntry): Promise<void> {
  if (confirmingRemoval.value !== entry.id) {
    confirmingRemoval.value = entry.id
    return
  }
  confirmingRemoval.value = undefined
  await store.removeEvent(entry.id)
  toast.show(t('feedback.dateRemoved'))
}

async function addDate(draft: AgendaDraft): Promise<void> {
  addDateError.value = undefined
  try {
    await store.addFromDraft(draft)
    showAddDate.value = false
    toast.show(t('feedback.dateAdded'))
  } catch {
    addDateError.value = t('agendaAdd.appointment.failed')
  }
}

function formatDate(date: PartialDate): string {
  return formatPartialDate(date, locale.value)
}

/** Jobs are known by month: "April 2021"; one without a start date shows no date. */
function entryDate(entry: TimelineEntry): string {
  if (entry.kind !== 'job-started' && entry.kind !== 'job-ended') return formatDate(entry.date)
  if (entry.date.year === null) return ''
  return new Intl.DateTimeFormat(locale.value, { month: 'long', year: 'numeric' }).format(
    new Date(entry.date.year, entry.date.month - 1, 1),
  )
}

/** WhatsApp needs the number with its country code: "06 …" becomes "316 …". */
function whatsapp(value: string): string {
  return whatsappLink(value, store.homeCallingCode) ?? `https://wa.me/`
}

function timelineTitle(entry: TimelineEntry): string {
  const names = entry.otherPersonIds
    .map((id) => {
      const other = store.personById(id)
      return other?.givenName ?? other?.displayName
    })
    .filter(Boolean)
    .join(' & ')
  switch (entry.kind) {
    case 'born':
      return t('timeline.born')
    case 'died':
      return t('timeline.died')
    case 'married':
      return names ? t('timeline.marriedTo', { names }) : t('timeline.married')
    case 'divorced':
      return names ? t('timeline.divorcedFrom', { names }) : t('timeline.divorced')
    case 'job-started':
      return t('timeline.jobStarted', { job: entry.title })
    case 'job-ended':
      return t('timeline.jobEnded', { job: entry.title })
    default:
      return entry.title ?? t(`timeline.${entry.kind}`)
  }
}

function timelineIcon(entry: TimelineEntry) {
  switch (entry.kind) {
    case 'born':
      return Cake
    case 'married':
    case 'anniversary':
      return Heart
    case 'died':
      return Flower2
    case 'divorced':
      return HeartCrack
    case 'memo':
      return Bell
    case 'appointment':
      return CalendarClock
    case 'custom':
      return CalendarPlus
    case 'job-started':
    case 'job-ended':
      return BriefcaseBusiness
    default:
      return CalendarDays
  }
}

function timelinePeople(entry: TimelineEntry): Person[] {
  if (entry.kind !== 'married' && entry.kind !== 'anniversary' && entry.kind !== 'divorced') {
    return []
  }
  return [props.id, ...entry.otherPersonIds]
    .map((id) => store.personById(id))
    .filter((candidate): candidate is Person => Boolean(candidate))
}

async function saveCircles(circleIds: string[]): Promise<void> {
  await store.setPersonCircles(props.id, circleIds)
  showCirclePicker.value = false
  toast.show(t('feedback.circlesSaved'))
}

function openAddConnection(): void {
  showAddConnection.value = true
}

const savingConnections = ref(false)

/** Saves several connections at once; new names become real people (and Google contacts) first. */
async function addConnections(
  drafts: ConnectionDraft[],
  options: { alsoForPartnerId?: string; alsoForSiblings?: boolean },
): Promise<void> {
  savingConnections.value = true
  try {
    const connections: Array<{ personId: string; role: RelationshipRole }> = []
    for (const draft of drafts) {
      if (!draft.role) continue
      const personId =
        draft.personId ?? (draft.newPerson && (await store.addPerson(draft.newPerson)).id)
      if (personId) connections.push({ personId, role: draft.role })
    }
    const { added, skipped } = await store.addConnections(props.id, connections, options)
    showAddConnection.value = false
    toast.show(
      skipped && !added ? t('connections.exists') : t('connections.added', { count: added }, added),
    )
  } catch {
    toast.show(t('common.failed'), 'error')
  } finally {
    savingConnections.value = false
  }
}

async function saveNote(input: { body: string; occurredAt: number }): Promise<void> {
  if (editingNote.value) await store.updateNote(editingNote.value.id, input)
  else await store.addNote({ personIds: [props.id], ...input })
  closeNoteDialog()
  toast.show(t('feedback.noteSaved'))
}
</script>

<template>
  <section
    v-if="person"
    class="view profile-view"
    @touchstart.passive="swipeStartAt"
    @touchend.passive="swipeEndAt"
    @touchcancel.passive="swipeCancel"
  >
    <!-- The header picture spans toolbar and hero; it is Kindy's own, not Google's. -->
    <div
      class="profile-header"
      :class="{ 'profile-header--cover': person.coverRef }"
      :style="
        person.coverRef ? { '--cover': `url(${JSON.stringify(person.coverRef)})` } : undefined
      "
    >
      <header class="profile-toolbar">
        <button class="icon-button" :aria-label="$t('common.back')" @click="router.back()">
          <ArrowLeft :size="24" />
        </button>
        <span class="profile-toolbar__actions">
          <button
            class="icon-button"
            :aria-label="$t('cover.title')"
            :title="$t('cover.title')"
            @click="showCover = true"
          >
            <ImageIcon :size="21" />
          </button>
          <button
            v-if="store.linkedToGoogle(person.id)"
            class="icon-button"
            :aria-label="$t('profile.openInContacts')"
            :title="$t('profile.openInContacts')"
            v-async-click="() => store.openInContacts(person!.id)"
          >
            <ContactRound :size="21" />
          </button>
          <button class="icon-button" :aria-label="$t('profile.edit')" @click="showEdit = true">
            <Pencil :size="21" />
          </button>
        </span>
      </header>

      <div class="profile-hero">
        <button
          class="avatar-button"
          :aria-label="person.photoRef ? $t('profile.viewPhoto') : $t('edit.photo')"
          @click="person.photoRef ? (showPhoto = true) : (showEdit = true)"
        >
          <PersonAvatar
            :name="person.displayName"
            :photo-ref="person.photoRef"
            :deceased="person.isDeceased"
            size="large"
          />
        </button>
        <div class="profile-hero__copy">
          <div class="profile-name-row">
            <h1>{{ person.displayName }}</h1>
            <button
              v-if="!person.isSelf"
              class="icon-button icon-button--star"
              :aria-label="$t('profile.favorite')"
              :aria-pressed="person.isFavorite"
              @click="store.toggleFavorite(person.id)"
            >
              <Star :size="25" :fill="person.isFavorite ? 'currentColor' : 'none'" />
            </button>
          </div>
          <div v-if="person.isDeceased" class="memorial-status">
            <Sparkles :size="15" />
            <span>{{ $t('memorial.inMemory') }}</span>
            <template v-if="person.deathDate">
              <span aria-hidden="true">·</span>
              <span>{{ formatDate(person.deathDate) }}</span>
            </template>
          </div>
          <span v-if="birthdayToday" class="self-pill self-pill--birthday">
            <Cake :size="15" /> {{ $t('profile.birthdayToday') }}
          </span>
          <span v-else-if="person.isSelf" class="self-pill">
            <UserRoundCheck :size="15" /> {{ $t('profile.thisIsYou') }}
          </span>
          <button
            v-else-if="!store.selfPerson"
            class="self-pill self-pill--action"
            @click="store.setSelf(person.id)"
          >
            <UserRoundCheck :size="15" /> {{ $t('profile.markAsMe') }}
          </button>
          <div class="filter-row profile-circles">
            <RouterLink
              v-for="membership in circles"
              :key="membership.circleId"
              class="chip"
              :class="`chip--${membership.circle?.colorToken ?? 'neutral'}`"
              :to="`/circles/${membership.circleId}`"
            >
              {{ membership.circle?.name }}
            </RouterLink>
            <button class="chip chip--add" @click="showCirclePicker = true">
              <Plus :size="16" /> {{ $t('profile.addCircle') }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div v-if="showQuick" class="profile-quick">
      <template v-if="quickPhone">
        <a class="quick-action" :href="`tel:${quickPhone.value}`">
          <Phone :size="20" /> {{ $t('quickActions.call') }}
        </a>
        <a
          class="quick-action quick-action--whatsapp"
          :href="whatsapp(quickPhone.value)"
          target="_blank"
          rel="noopener"
        >
          <MessageCircle :size="20" /> {{ $t('quickActions.whatsapp') }}
        </a>
        <a class="quick-action" :href="`sms:${quickPhone.value.replace(/[^\d+]/g, '')}`">
          <MessageSquareText :size="20" /> {{ $t('quickActions.sms') }}
        </a>
      </template>
      <a v-if="quickEmail" class="quick-action" :href="`mailto:${quickEmail.value}`">
        <Mail :size="20" /> {{ $t('quickActions.email') }}
      </a>
    </div>

    <nav class="profile-tabs" :aria-label="$t('profile.sections')">
      <button
        v-for="tab in ['overview', 'notes', 'connections', 'timeline'] as const"
        :key="tab"
        :class="{ active: activeTab === tab }"
        @click="openTab(tab)"
      >
        {{ $t(`profile.${tab}`) }}
      </button>
    </nav>

    <div v-if="activeTab === 'overview'" class="profile-content">
      <article v-if="person.isDeceased" class="card memorial-card">
        <div class="memorial-card__heading">
          <span class="memorial-card__icon"><Sparkles :size="20" /></span>
          <span>
            <h2>
              {{ $t('memorial.remembering', { name: person.givenName || person.displayName }) }}
            </h2>
            <p v-if="person.memorialNote">{{ person.memorialNote }}</p>
          </span>
        </div>
        <div class="memorial-dates">
          <div v-if="person.birthDate">
            <CalendarDays :size="19" />
            <span>{{ $t('memorial.born') }}</span>
            <strong>{{ formatDate(person.birthDate) }}</strong>
          </div>
          <div v-if="person.deathDate">
            <CalendarDays :size="19" />
            <span>{{ $t('memorial.died') }}</span>
            <strong>{{ formatDate(person.deathDate) }}</strong>
          </div>
          <div v-if="ageAtDeath !== null">
            <Heart :size="19" />
            <span>{{ $t('memorial.age') }}</span>
            <strong>{{ $t('memorial.years', { count: ageAtDeath }) }}</strong>
          </div>
        </div>
      </article>

      <article class="card profile-card">
        <div class="card-heading-row card-heading-row--wrap">
          <h2>{{ $t('profile.details') }}</h2>
          <ContactSyncBadge :person-id="person.id" />
        </div>
        <p v-if="!hasDetails" class="muted">{{ $t('profile.noDetails') }}</p>

        <div v-if="person.birthDate && !person.isDeceased" class="detail-row">
          <Cake :size="20" />
          <span>{{ $t('profile.birthDate') }}</span>
          <strong>
            {{ formatDate(person.birthDate) }}
            <small v-if="age !== null" class="detail-meta">{{
              $t('memorial.years', { count: age })
            }}</small>
          </strong>
        </div>

        <div
          v-for="wedding in weddings"
          :key="wedding.id"
          class="detail-row"
          :class="{ 'detail-row--ended': wedding.endedBy }"
        >
          <Heart :size="20" />
          <span
            >{{ $t('profile.weddingDay') }}
            <template v-if="wedding.endedBy">
              · {{ $t('profile.divorcedOn', { date: formatDate(wedding.endedBy.date) }) }}
            </template></span
          >
          <strong class="detail-with-people">
            <span>{{ formatDate(wedding.date) }}</span>
            <span
              class="avatar-pair"
              :aria-label="wedding.partners.map((partner) => partner.displayName).join(', ')"
            >
              <PersonAvatar
                :name="person.displayName"
                :photo-ref="person.photoRef"
                :deceased="person.isDeceased"
                size="tiny"
              />
              <PersonAvatar
                v-for="partner in wedding.partners"
                :key="partner.id"
                :name="partner.displayName"
                :photo-ref="partner.photoRef"
                :deceased="partner.isDeceased"
                size="tiny"
              />
            </span>
          </strong>
        </div>

        <div v-for="job in currentJobs" :key="job.id" class="detail-row">
          <BriefcaseBusiness :size="20" />
          <span
            >{{ $t('edit.work')
            }}<template v-if="job.startedOn"> · {{ jobSince(job.startedOn) }}</template></span
          >
          <strong>{{ jobLabel(job) }}</strong>
        </div>

        <div v-if="detailValue('interests')" class="detail-row">
          <Sparkles :size="20" />
          <span>{{ $t('details.interests') }}</span>
          <strong>{{ detailValue('interests') }}</strong>
        </div>

        <div v-for="detail in otherDetails" :key="detail.id" class="detail-row">
          <Heart :size="20" />
          <span>{{ detail.label }}</span>
          <strong>{{ detail.value }}</strong>
        </div>

        <button
          v-if="contactCount"
          class="contact-toggle"
          :aria-expanded="showContact"
          @click="showContact = !showContact"
        >
          <Phone :size="18" />
          <span>{{ $t('profile.contactDetails') }}</span>
          <small>{{ contactCount }}</small>
          <component :is="showContact ? ChevronUp : ChevronDown" :size="18" />
        </button>
        <div v-if="showContact" class="contact-details">
          <div v-for="point in phones" :key="point.id" class="detail-row detail-row--contact">
            <Phone :size="20" />
            <span>{{ contactLabel(point.label) }}</span>
            <strong class="detail-with-actions">
              <a :href="`tel:${point.value}`">{{ point.value }}</a>
              <span v-if="!person.isDeceased" class="detail-actions">
                <a
                  class="contact-action"
                  :href="`tel:${point.value}`"
                  :aria-label="
                    $t('upcoming.call', { name: person.givenName ?? person.displayName })
                  "
                  ><Phone :size="17"
                /></a>
                <a
                  class="contact-action contact-action--whatsapp"
                  :href="whatsapp(point.value)"
                  target="_blank"
                  rel="noopener"
                  :aria-label="
                    $t('upcoming.whatsapp', { name: person.givenName ?? person.displayName })
                  "
                  ><MessageCircle :size="17"
                /></a>
              </span>
            </strong>
          </div>

          <div v-for="point in emails" :key="point.id" class="detail-row detail-row--contact">
            <Mail :size="20" />
            <span>{{ contactLabel(point.label) }}</span>
            <strong class="detail-with-actions">
              <a :href="`mailto:${point.value}`">{{ point.value }}</a>
            </strong>
          </div>

          <div v-for="point in addresses" :key="point.id" class="detail-row detail-row--contact">
            <MapPin :size="20" />
            <span>{{ $t('profile.address') }} · {{ contactLabel(point.label) }}</span>
            <strong class="detail-with-actions">
              <a :href="mapsUrl(point.value)" target="_blank" rel="noopener">{{ point.value }}</a>
              <span class="detail-actions">
                <a
                  class="contact-action"
                  :href="mapsUrl(point.value)"
                  target="_blank"
                  rel="noopener"
                  :aria-label="$t('profile.openInMaps')"
                  ><Navigation :size="17"
                /></a>
              </span>
            </strong>
          </div>

          <div v-for="point in links" :key="point.id" class="detail-row">
            <SocialIcon :platform="point.label" />
            <span>{{
              $te(`socials.${point.label}`) ? $t(`socials.${point.label}`) : point.label
            }}</span>
            <strong>
              <a
                v-if="socialUrl(point.label, point.value)"
                :href="socialUrl(point.label, point.value)"
                target="_blank"
                rel="noopener"
                >{{ socialDisplay(point.label, point.value) }}</a
              >
              <template v-else>{{ point.value }}</template>
            </strong>
          </div>
        </div>
      </article>

      <article class="card profile-card about-card">
        <h2>{{ $t('profile.aboutTitle', { name: person.givenName ?? person.displayName }) }}</h2>
        <p v-if="person.about" class="about-card__text">{{ person.about }}</p>
        <button v-else class="inline-action" @click="showEdit = true">
          <Pencil :size="16" />
          {{ $t('profile.aboutEmpty', { name: person.givenName ?? person.displayName }) }}
        </button>
      </article>

      <WishlistCard v-if="!person.isDeceased" :person-id="person.id" />

      <article class="card note-card note-card--preview">
        <div class="card-heading-row">
          <h2>{{ notes[0] ? $t('profile.latestNote') : $t('profile.notes') }}</h2>
          <time v-if="notes[0]">{{
            new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(notes[0].occurredAt)
          }}</time>
        </div>
        <button v-if="notes[0]" class="note-card__body" @click="editNote(notes[0])">
          <p>{{ notes[0].body }}</p>
        </button>
        <p v-else class="muted">{{ $t('profile.noNotes') }}</p>
        <button class="inline-action" @click="openTab('notes')">
          <NotebookPen :size="18" />
          {{
            notes.length ? $t('profile.allNotes', { count: notes.length }) : $t('profile.toNotes')
          }}
          <ChevronRight :size="16" />
        </button>
      </article>

      <AppointmentsCard v-if="!person.isDeceased" :person-id="person.id" />

      <article class="card profile-card">
        <h2>{{ $t('profile.closeConnections') }}</h2>
        <p v-if="!relationships.length" class="muted">{{ $t('profile.noConnections') }}</p>
        <button
          v-for="relationship in relationships.slice(0, 4)"
          :key="relationship.id"
          class="connection-row"
          @click="relationship.person && router.push(`/people/${relationship.person.id}`)"
        >
          <PersonAvatar
            v-if="relationship.person"
            :name="relationship.person.displayName"
            :photo-ref="relationship.person.photoRef"
            size="small"
            :deceased="relationship.person.isDeceased"
          />
          <span>
            <strong>{{ relationship.person?.displayName }}</strong>
            <small>{{ relationship.displayLabel || relationship.displayType }}</small>
          </span>
          <ChevronRight :size="19" />
        </button>
        <button class="inline-action" @click="openAddConnection">
          <UserRoundPlus :size="18" /> {{ $t('profile.addConnection') }}
        </button>
      </article>

      <RouterLink v-if="reminder && !person.isDeceased" class="reminder-callout" to="/upcoming">
        <Bell :size="20" />
        <span>{{ reminder.title }}</span>
        <ChevronRight :size="19" />
      </RouterLink>
    </div>

    <div v-else-if="activeTab === 'notes'" class="profile-content">
      <button class="wide-action wide-action--top" @click="openNewNote">
        <NotebookPen :size="21" /> {{ $t('profile.addNote') }}
      </button>
      <article v-for="note in notes" :key="note.id" class="card note-card note-card--removable">
        <button
          class="life-timeline__remove"
          :class="{ 'life-timeline__remove--confirm': confirmingNote === note.id }"
          :aria-label="$t('notes.remove')"
          @click="removeNote(note.id)"
        >
          <template v-if="confirmingNote === note.id">{{ $t('timeline.confirmRemove') }}</template>
          <Trash2 v-else :size="15" />
        </button>
        <time>{{
          new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(note.occurredAt)
        }}</time>
        <button class="note-card__body" @click="editNote(note)">
          <p>{{ note.body }}</p>
          <span class="note-card__edit"><Pencil :size="14" /> {{ $t('notes.edit') }}</span>
        </button>
      </article>
      <p v-if="!notes.length" class="empty-copy">{{ $t('profile.noNotes') }}</p>
    </div>

    <div v-else-if="activeTab === 'connections'" class="profile-content">
      <RelationshipDiagram
        v-if="diagramRelationships.length"
        :person="person"
        :relationships="diagramRelationships"
        @select="router.push({ path: `/people/${$event}`, query: { tab: 'connections' } })"
      />
      <p v-else class="empty-copy">{{ $t('profile.noConnections') }}</p>

      <article
        v-for="suggestion in siblingParents"
        :key="suggestion.sibling?.id"
        class="card profile-card sibling-parents"
      >
        <span class="avatar-stack" aria-hidden="true">
          <PersonAvatar
            v-for="parent in suggestion.parents"
            :key="parent.personId"
            :name="parent.person?.displayName ?? ''"
            :photo-ref="parent.person?.photoRef"
            size="tiny"
          />
        </span>
        <span class="sibling-parents__copy">
          <small>{{
            $t('connections.siblingParents', {
              name: suggestion.sibling?.givenName ?? suggestion.sibling?.displayName,
            })
          }}</small>
          <strong>{{
            suggestion.parents
              .map((parent) => parent.person?.givenName ?? parent.person?.displayName)
              .join(' & ')
          }}</strong>
        </span>
        <button
          class="button button--primary sibling-parents__action"
          @click="adoptSiblingParents(suggestion.parents)"
        >
          <Plus :size="16" />
          {{
            $t(
              'connections.siblingParentsAdd',
              { name: person.givenName ?? person.displayName },
              suggestion.parents.length,
            )
          }}
        </button>
      </article>

      <button class="button button--ghost settings-wide-button" @click="openAddConnection">
        <UserRoundPlus :size="18" /> {{ $t('profile.addConnection') }}
      </button>

      <article v-if="relationships.length" class="card profile-card">
        <h2>{{ $t('profile.manageConnections') }}</h2>
        <div v-for="relationship in relationships" :key="relationship.id" class="manage-row">
          <PersonAvatar
            v-if="relationship.person"
            :name="relationship.person.displayName"
            :photo-ref="relationship.person.photoRef"
            :deceased="relationship.person.isDeceased"
            size="tiny"
          />
          <span>
            <strong>{{ relationship.person?.displayName }}</strong>
            <small>{{ relationship.displayLabel || relationship.displayType }}</small>
          </span>
          <button
            class="icon-button icon-button--danger"
            :aria-label="
              $t('profile.removeConnection', { name: relationship.person?.displayName ?? '' })
            "
            @click="store.removeConnection(relationship.id)"
          >
            <Trash2 :size="18" />
          </button>
        </div>
      </article>
    </div>

    <div v-else class="profile-content">
      <button class="button button--ghost settings-wide-button" @click="showAddDate = true">
        <CalendarPlus :size="18" /> {{ $t('timeline.addDate') }}
      </button>

      <template v-if="upcomingForPerson.length">
        <h2 class="section-title">{{ $t('home.upcoming') }}</h2>
        <div class="timeline-list">
          <AgendaCard v-for="item in upcomingForPerson" :key="item.id" :item="item" compact />
        </div>
        <h2 class="section-title timeline-past-title">{{ $t('timeline.lifeSoFar') }}</h2>
      </template>

      <ol v-if="pastTimeline.length" class="life-timeline">
        <li
          v-for="entry in pastTimeline"
          :key="entry.id"
          class="life-timeline__entry"
          :class="`life-timeline__entry--${entry.kind}`"
        >
          <span class="life-timeline__dot" aria-hidden="true">
            <component :is="timelineIcon(entry)" :size="15" />
          </span>
          <div class="life-timeline__body card">
            <button
              v-if="removableKinds.has(entry.kind)"
              class="life-timeline__remove"
              :class="{ 'life-timeline__remove--confirm': confirmingRemoval === entry.id }"
              :aria-label="$t('timeline.remove')"
              @click="removeTimelineEvent(entry)"
            >
              <template v-if="confirmingRemoval === entry.id">{{
                $t('timeline.confirmRemove')
              }}</template>
              <Trash2 v-else :size="15" />
            </button>
            <time>{{ entryDate(entry) }}</time>
            <strong>{{ timelineTitle(entry) }}</strong>
            <span v-if="timelinePeople(entry).length > 1" class="avatar-pair">
              <PersonAvatar
                v-for="participant in timelinePeople(entry)"
                :key="participant.id"
                :name="participant.displayName"
                :photo-ref="participant.photoRef"
                :deceased="participant.isDeceased"
                size="tiny"
              />
            </span>
          </div>
        </li>
      </ol>
      <template v-if="timeline.undated.length">
        <h2 class="section-title">{{ $t('timeline.withoutYear') }}</h2>
        <article
          v-for="entry in timeline.undated"
          :key="entry.id"
          class="card life-timeline__body life-timeline__body--undated"
        >
          <time>{{ entryDate(entry) }}</time>
          <strong>{{ timelineTitle(entry) }}</strong>
        </article>
      </template>
      <p
        v-if="!pastTimeline.length && !timeline.undated.length && !upcomingForPerson.length"
        class="empty-copy"
      >
        {{ $t('timeline.empty') }}
      </p>
    </div>

    <CirclePickerDialog
      :open="showCirclePicker"
      :person-name="person.givenName ?? person.displayName"
      :circles="store.circles"
      :selected-ids="circles.map((membership) => membership.circleId)"
      @close="showCirclePicker = false"
      @save="saveCircles"
    />
    <CoverPickerDialog
      :open="showCover"
      :current="person.coverRef"
      @close="showCover = false"
      @choose="chooseCover"
    />
    <AddConnectionDialog
      :open="showAddConnection"
      :subject="person"
      :candidates="store.people"
      :relationships="store.data?.relationships ?? []"
      :busy="savingConnections"
      @close="showAddConnection = false"
      @save="addConnections"
    />
    <AddAgendaItemDialog
      :open="showAddDate"
      :candidates="store.people"
      :kinds="['birthday', 'wedding', 'divorce', 'death', 'custom', 'memo', 'appointment']"
      :initial-person-ids="[person.id]"
      :error="addDateError"
      @close="showAddDate = false"
      @save="addDate"
    />
    <PhotoViewer
      :photo-ref="showPhoto ? person.photoRef : undefined"
      :name="person.displayName"
      @close="showPhoto = false"
    />
    <EditPersonDialog
      :open="showEdit"
      :person="person"
      @close="showEdit = false"
      @saved="showEdit = false"
    />
    <AddNoteDialog
      :open="showAddNote"
      :person-name="person.givenName ?? person.displayName"
      :note="editingNote"
      @close="closeNoteDialog"
      @save="saveNote"
    />
  </section>
  <section v-else class="center-state">
    <p>{{ $t('search.noResults') }}</p>
    <button class="button button--primary" @click="router.push('/')">
      {{ $t('common.back') }}
    </button>
  </section>
</template>
