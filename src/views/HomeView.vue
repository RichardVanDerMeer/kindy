<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronRight, ContactRound, Search } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import AgendaCard from '@/components/AgendaCard.vue'
import CircleCard from '@/components/CircleCard.vue'
import PersonAvatar from '@/components/PersonAvatar.vue'
import RestoreBackupDialog from '@/components/RestoreBackupDialog.vue'
import ViewHeader from '@/components/ViewHeader.vue'
import { bestFriends, newConnections, type NewConnection } from '@/domain/homeHighlights'
import type { Person } from '@/domain/model'
import { matchesAudience } from '@/domain/agenda'
import { useKindyStore } from '@/stores/kindy'
import { usePreferencesStore } from '@/stores/preferences'
import { useQuickActionsStore } from '@/stores/quickActions'

const store = useKindyStore()
const preferences = usePreferencesStore()
const quick = useQuickActionsStore()
const router = useRouter()
const { t } = useI18n()
const query = ref('')
const results = ref<Person[]>([])
const showRestore = ref(false)

watch(query, async (value) => {
  results.value = value.trim() ? await store.search(value) : []
})

const greeting = computed(() => {
  const name = store.selfPerson?.givenName
  if (!name) return t('home.greetingFallback')
  const hour = new Date().getHours()
  const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
  return t(`home.${part}`, { name })
})

/** Today plus the coming two weeks; the Upcoming view shows the rest. */
const upcoming = computed(() =>
  store.agenda
    .filter((item) => item.daysFromToday >= 0 && item.daysFromToday <= 14)
    .filter((item) => matchesAudience(item, preferences.agendaAudience, store.closePeopleIds))
    .slice(0, 4),
)

/** First names, with a last-name initial when two favourites share one ("Lotte B."). */
function favoriteName(person: Person): string {
  const first = person.givenName ?? person.displayName
  const shared = store.favoritePeople.some(
    (other) => other.id !== person.id && (other.givenName ?? other.displayName) === first,
  )
  const initial = person.familyName?.trim().split(/\s+/).at(-1)?.charAt(0)
  return shared && initial ? `${first} ${initial}.` : first
}

const friends = computed(() =>
  bestFriends(store.people, store.data?.relationships ?? []).filter((person) => !person.isSelf),
)
const recentConnections = computed(() =>
  newConnections(store.people, store.data?.relationships ?? [], Date.now()),
)

/** "Best friend of Emma", or "of you" when the connection is the user's own. */
function connectionLine(connection: NewConnection): string {
  const role = connection.label ?? (connection.role ? t(`roles.${connection.role}`) : undefined)
  const name = connection.subject.givenName ?? connection.subject.displayName
  if (!role) return t('home.connectedWith', { name })
  return connection.subject.isSelf
    ? t('home.connectionOfYou', { role })
    : t('home.connectionOf', { role, name })
}

function subtitle(person: Person): string {
  return store
    .circleMemberships(person.id)
    .map((membership) => membership.circle?.name)
    .filter(Boolean)
    .join(' · ')
}
</script>

<template>
  <section class="view home-view">
    <ViewHeader />
    <h1 class="home-greeting">{{ greeting }}</h1>

    <label class="search-field">
      <Search :size="22" aria-hidden="true" />
      <span class="sr-only">{{ $t('people.searchPlaceholder') }}</span>
      <input v-model="query" type="search" :placeholder="$t('people.searchPlaceholder')" />
    </label>

    <template v-if="query.trim()">
      <section class="home-section">
        <h2 class="section-title">{{ $t('home.results') }}</h2>
        <div v-if="results.length" class="person-list card">
          <button
            v-for="person in results"
            :key="person.id"
            v-long-press="() => quick.open(person.id)"
            class="person-row person-row--button"
            @click="router.push(`/people/${person.id}`)"
          >
            <PersonAvatar
              :name="person.displayName"
              :photo-ref="person.photoRef"
              :deceased="person.isDeceased"
            />
            <span class="person-row__copy">
              <strong>{{ person.displayName }}</strong>
              <span>{{ subtitle(person) }}</span>
            </span>
            <ChevronRight :size="21" />
          </button>
        </div>
        <p v-else class="empty-copy">{{ $t('search.noResults') }}</p>
      </section>
    </template>

    <template v-else>
      <!-- People come only from Google Contacts (ADR 0004): a new account starts with importing. -->
      <article v-if="!store.googleLinked" class="card welcome-card">
        <h2>{{ $t('home.importTitle') }}</h2>
        <p>{{ $t('home.importText', { email: store.account?.email }) }}</p>
        <button
          class="button button--primary settings-wide-button"
          @click="router.push({ path: '/people', query: { import: 'google' } })"
        >
          <ContactRound :size="18" /> {{ $t('google.importFromGoogle') }}
        </button>
        <button class="section-link welcome-card__alt" @click="showRestore = true">
          {{ $t('home.connectRestore') }}
        </button>
      </article>
      <RestoreBackupDialog
        :open="showRestore"
        connect
        @close="showRestore = false"
        @restored="showRestore = false"
      />
      <section class="home-section">
        <header class="section-header">
          <h2 class="section-title">{{ $t('home.upcoming') }}</h2>
          <RouterLink class="section-link" to="/upcoming">
            {{ $t('home.seeAll') }} <ChevronRight :size="16" />
          </RouterLink>
        </header>
        <div v-if="upcoming.length" class="timeline-list">
          <AgendaCard v-for="item in upcoming" :key="item.id" :item="item" compact />
        </div>
        <p v-else class="empty-copy card">{{ $t('home.noUpcoming') }}</p>
      </section>

      <section v-if="friends.length" class="home-section">
        <header class="section-header">
          <h2 class="section-title">{{ $t('home.bestFriends') }}</h2>
        </header>
        <div class="favorite-grid">
          <button
            v-for="person in friends"
            :key="person.id"
            v-long-press="() => quick.open(person.id)"
            class="favorite-person"
            @click="router.push(`/people/${person.id}`)"
          >
            <PersonAvatar
              :name="person.displayName"
              :photo-ref="person.photoRef"
              :deceased="person.isDeceased"
              size="medium"
            />
            <span>{{ person.givenName ?? person.displayName }}</span>
          </button>
        </div>
      </section>

      <section v-if="recentConnections.length" class="home-section">
        <header class="section-header">
          <h2 class="section-title">{{ $t('home.newConnections') }}</h2>
        </header>
        <div class="person-list card">
          <button
            v-for="connection in recentConnections"
            :key="connection.id"
            v-long-press="() => quick.open(connection.other.id)"
            class="person-row person-row--button"
            @click="router.push(`/people/${connection.other.id}`)"
          >
            <PersonAvatar
              :name="connection.other.displayName"
              :photo-ref="connection.other.photoRef"
              :deceased="connection.other.isDeceased"
            />
            <span class="person-row__copy">
              <strong>{{ connection.other.displayName }}</strong>
              <span>{{ connectionLine(connection) }}</span>
            </span>
            <ChevronRight :size="21" />
          </button>
        </div>
      </section>

      <section class="home-section">
        <header class="section-header">
          <h2 class="section-title">{{ $t('home.favoriteCircles') }}</h2>
          <RouterLink class="section-link" to="/circles">
            {{ $t('home.seeAll') }} <ChevronRight :size="16" />
          </RouterLink>
        </header>
        <div v-if="store.favoriteCircles.length" class="scroll-row">
          <CircleCard
            v-for="circle in store.favoriteCircles"
            :key="circle.id"
            :circle="circle"
            compact
            @open="router.push(`/circles/${circle.id}`)"
          />
        </div>
        <p v-else class="empty-copy card">{{ $t('home.noFavoriteCircles') }}</p>
      </section>

      <section class="home-section">
        <header class="section-header">
          <h2 class="section-title">{{ $t('home.favoritePeople') }}</h2>
          <RouterLink
            class="section-link"
            :to="{ path: '/people', query: { filter: 'favorites' } }"
          >
            {{ $t('home.seeAll') }} <ChevronRight :size="16" />
          </RouterLink>
        </header>
        <!-- All favourites at once, five per row: it is the last block, so it may grow. -->
        <div v-if="store.favoritePeople.length" class="favorite-grid">
          <button
            v-for="person in store.favoritePeople"
            :key="person.id"
            v-long-press="() => quick.open(person.id)"
            class="favorite-person"
            @click="router.push(`/people/${person.id}`)"
          >
            <PersonAvatar
              :name="person.displayName"
              :photo-ref="person.photoRef"
              :deceased="person.isDeceased"
              size="medium"
            />
            <span>{{ favoriteName(person) }}</span>
          </button>
        </div>
        <p v-else class="empty-copy card">{{ $t('home.noFavoritePeople') }}</p>
      </section>
    </template>
  </section>
</template>
