<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronRight, Plus, Search, Star } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import AddPersonDialog from '@/components/AddPersonDialog.vue'
import GoogleContactsDialog from '@/components/GoogleContactsDialog.vue'
import PersonAvatar from '@/components/PersonAvatar.vue'
import ViewHeader from '@/components/ViewHeader.vue'
import { formatPartialDate } from '@/domain/dates'
import type { Person } from '@/domain/model'
import { listName, sortByName, sortLetter } from '@/domain/names'
import { useKindyStore } from '@/stores/kindy'
import { usePreferencesStore } from '@/stores/preferences'
import { useQuickActionsStore } from '@/stores/quickActions'
import { useToastStore } from '@/stores/toast'
import type { ExternalContactsConnection, ExternalContactSnapshot } from '@/domain/ports'

const store = useKindyStore()
const preferences = usePreferencesStore()
const router = useRouter()
const route = useRoute()
const { locale, t } = useI18n()
const toast = useToastStore()
const quick = useQuickActionsStore()
const query = ref('')
const filter = ref<'all' | 'favorites' | string>(
  typeof route.query.circle === 'string'
    ? route.query.circle
    : route.query.filter === 'favorites'
      ? 'favorites'
      : 'all',
)
const showAddPerson = ref(false)
const showGoogleContacts = ref(route.query.import === 'google')

/** Same search as on the start page: names, details, notes and circles. */
const matchingIds = ref<Set<string>>()
let searchRun = 0
watch(query, async (value) => {
  const run = ++searchRun
  const ids = value.trim()
    ? new Set((await store.search(value)).map((person) => person.id))
    : undefined
  // Only the latest search counts; an earlier, slower one must not overwrite it.
  if (run === searchRun) matchingIds.value = ids
})

const filteredPeople = computed(() => {
  const memberships = store.data?.memberships ?? []
  return sortByName(store.people, preferences.nameOrder, locale.value).filter((person) => {
    const matchesFilter =
      filter.value === 'all' ||
      (filter.value === 'favorites' && person.isFavorite) ||
      memberships.some(
        (membership) => membership.circleId === filter.value && membership.personId === person.id,
      )
    return matchesFilter && (!matchingIds.value || matchingIds.value.has(person.id))
  })
})

/** The list in sections per letter, as in the phone's own contacts. */
const sections = computed(() => {
  const result: Array<{ letter: string; people: Person[] }> = []
  for (const person of filteredPeople.value) {
    const letter = sortLetter(person, preferences.nameOrder)
    const last = result.at(-1)
    if (last?.letter === letter) last.people.push(person)
    else result.push({ letter, people: [person] })
  }
  return result
})
/** A letter rail only helps in a long list. */
const showRail = computed(() => filteredPeople.value.length >= 30 && sections.value.length > 1)

function jumpTo(letter: string): void {
  document.getElementById(`letter-${letter}`)?.scrollIntoView({ block: 'start' })
}

/** Sliding a thumb along the rail jumps through the letters. */
function scrub(event: PointerEvent): void {
  if (event.type === 'pointermove' && !event.buttons && event.pointerType === 'mouse') return
  const target = document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null
  const letter = target?.dataset.letter
  if (letter) jumpTo(letter)
}

function personSubtitle(person: Person): string {
  if (person.isDeceased) {
    const date = person.deathDate ? formatPartialDate(person.deathDate, locale.value) : ''
    return date ? t('memorial.listSubtitle', { date }) : t('memorial.inMemory')
  }
  return store
    .circleMemberships(person.id)
    .map((membership) => membership.circle?.name)
    .filter(Boolean)
    .join(' · ')
}

async function addPerson(input: { givenName: string; familyName?: string }): Promise<void> {
  const person = await store.addPerson(input)
  showAddPerson.value = false
  toast.show(t('feedback.personAdded', { name: person.displayName }))
  await router.push({ name: 'person', params: { id: person.id } })
}

function chooseGoogle(): void {
  showAddPerson.value = false
  showGoogleContacts.value = true
}

const importing = ref(false)

async function importGoogleContacts(
  connection: ExternalContactsConnection,
  contacts: ExternalContactSnapshot[],
): Promise<void> {
  importing.value = true
  try {
    const { imported } = await store.importExternalContacts(connection, contacts)
    toast.show(t('google.imported', { count: imported }, imported))
    showGoogleContacts.value = false
    await router.replace({ name: 'people', query: {} })
  } catch {
    toast.show(t('common.failed'), 'error')
  } finally {
    importing.value = false
  }
}
</script>

<template>
  <section class="view people-view">
    <ViewHeader />
    <h1>{{ $t('people.title') }}</h1>

    <label class="search-field">
      <Search :size="22" aria-hidden="true" />
      <span class="sr-only">{{ $t('people.searchPlaceholder') }}</span>
      <input v-model="query" type="search" :placeholder="$t('people.searchPlaceholder')" />
    </label>

    <div class="filter-row" role="group" :aria-label="$t('people.filters')">
      <button class="chip" :class="{ 'chip--active': filter === 'all' }" @click="filter = 'all'">
        {{ $t('people.all') }}
      </button>
      <button
        class="chip"
        :class="{ 'chip--active': filter === 'favorites' }"
        @click="filter = 'favorites'"
      >
        <Star :size="16" /> {{ $t('people.favorites') }}
      </button>
      <button
        v-for="circle in store.circles"
        :key="circle.id"
        class="chip"
        :class="[`chip--${circle.colorToken}`, { 'chip--active': filter === circle.id }]"
        @click="filter = circle.id"
      >
        {{ circle.name }}
      </button>
    </div>

    <nav
      v-if="showRail"
      class="letter-rail"
      :aria-label="$t('people.letters')"
      @pointerdown="scrub"
      @pointermove="scrub"
    >
      <button
        v-for="section in sections"
        :key="section.letter"
        type="button"
        :data-letter="section.letter"
        @click="jumpTo(section.letter)"
      >
        {{ section.letter }}
      </button>
    </nav>

    <div
      v-if="filteredPeople.length"
      class="person-list"
      :class="{ 'person-list--rail': showRail }"
    >
      <template v-for="section in sections" :key="section.letter">
        <h2 :id="`letter-${section.letter}`" class="letter-heading">{{ section.letter }}</h2>
        <article
          v-for="person in section.people"
          :key="person.id"
          class="person-row"
          :class="{ 'person-row--deceased': person.isDeceased }"
        >
          <button
            v-long-press="() => quick.open(person.id)"
            class="person-row__main"
            @click="router.push(`/people/${person.id}`)"
          >
            <PersonAvatar
              :name="person.displayName"
              :photo-ref="person.photoRef"
              :deceased="person.isDeceased"
            />
            <span class="person-row__copy">
              <strong>{{ listName(person, preferences.nameOrder) }}</strong>
              <span>{{ person.isSelf ? $t('me.you') : personSubtitle(person) }}</span>
            </span>
          </button>
          <button
            class="icon-button icon-button--star"
            :aria-label="$t('profile.favorite')"
            @click="store.toggleFavorite(person.id)"
          >
            <Star :size="23" :fill="person.isFavorite ? 'currentColor' : 'none'" />
          </button>
          <ChevronRight :size="21" aria-hidden="true" />
        </article>
      </template>
    </div>

    <div v-else class="empty-state card">
      <h2>{{ $t('people.empty') }}</h2>
      <p>{{ $t('people.emptyHint') }}</p>
    </div>

    <button class="floating-action" :aria-label="$t('people.add')" @click="showAddPerson = true">
      <Plus :size="32" />
    </button>
    <AddPersonDialog
      :open="showAddPerson"
      @close="showAddPerson = false"
      @google="chooseGoogle"
      @save="addPerson"
    />
    <GoogleContactsDialog
      :open="showGoogleContacts"
      :busy="importing"
      @close="showGoogleContacts = false"
      @import="importGoogleContacts"
    />
  </section>
</template>
