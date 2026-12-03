<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowLeft, ChevronRight, Pencil, Star, UserRoundPlus } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import AgendaCard from '@/components/AgendaCard.vue'
import CircleEditDialog from '@/components/CircleEditDialog.vue'
import { circleIcon } from '@/components/circleIcons'
import PersonAvatar from '@/components/PersonAvatar.vue'
import PersonPicker from '@/components/PersonPicker.vue'
import SwipeRow from '@/components/SwipeRow.vue'
import { useImageFallback } from '@/composables/imageFallback'
import type { Circle } from '@/domain/model'
import { listName, sortByName } from '@/domain/names'
import { useKindyStore } from '@/stores/kindy'
import { usePreferencesStore } from '@/stores/preferences'
import { useQuickActionsStore } from '@/stores/quickActions'
import { useToastStore } from '@/stores/toast'

const props = defineProps<{ id: string }>()
const store = useKindyStore()
const preferences = usePreferencesStore()
const toast = useToastStore()
const quick = useQuickActionsStore()
const router = useRouter()
const { t, locale } = useI18n()
const showEditor = ref(false)
const showMembers = ref(false)
const memberSelection = ref<string[]>([])

const circle = computed(() => store.circles.find((candidate) => candidate.id === props.id))
const { src: backgroundSrc, onError: onBackgroundError } = useImageFallback(
  () => circle.value?.backgroundImageRef,
)

/** Favourites first, then everyone else, each alphabetical; the user themselves goes last. */
const members = computed(() => {
  const roles = new Map(
    (store.data?.memberships ?? [])
      .filter((membership) => membership.circleId === props.id && !membership.endedOn)
      .map((membership) => [membership.personId, membership.role]),
  )
  const group = (person: { isSelf?: boolean; isFavorite: boolean }) =>
    person.isSelf ? 2 : person.isFavorite ? 0 : 1
  const byName = sortByName(store.circleMembers(props.id), preferences.nameOrder, locale.value)
  return byName
    .map((person, index) => ({ person, role: roles.get(person.id), index }))
    .sort((left, right) => group(left.person) - group(right.person) || left.index - right.index)
})

/** Swiped away: out of the circle at once, with a moment to undo. */
async function removeMember(personId: string): Promise<void> {
  const person = store.personById(personId)
  const removed = await store.removeCircleMember(props.id, personId)
  if (!removed) return
  toast.show(
    t('circles.memberRemoved', { name: person?.givenName ?? person?.displayName ?? '' }),
    'info',
    { label: t('common.undo'), run: () => void store.restoreCircleMember(removed) },
  )
}

const upcoming = computed(() => {
  const ids = new Set(members.value.map((member) => member.person.id))
  return store.agenda
    .filter(
      (item) =>
        item.daysFromToday >= 0 &&
        item.daysFromToday <= 30 &&
        item.personIds.some((personId) => ids.has(personId)),
    )
    .slice(0, 3)
})

function openMembers(): void {
  memberSelection.value = members.value.map((member) => member.person.id)
  showMembers.value = true
}

async function saveMembers(): Promise<void> {
  await store.setCircleMembers(props.id, memberSelection.value)
  showMembers.value = false
  toast.show(t('feedback.membersSaved'))
}

async function saveCircle(updated: Circle): Promise<void> {
  await store.saveCircle(updated)
  showEditor.value = false
  toast.show(t('feedback.circleSaved'))
}
</script>

<template>
  <section v-if="circle" class="view circle-view">
    <header class="profile-toolbar">
      <button class="icon-button" :aria-label="$t('common.back')" @click="router.back()">
        <ArrowLeft :size="24" />
      </button>
      <span class="header-actions">
        <button class="icon-button" :aria-label="$t('circles.edit')" @click="showEditor = true">
          <Pencil :size="21" />
        </button>
        <button
          class="icon-button icon-button--star"
          :aria-label="$t('circles.favorite')"
          :aria-pressed="circle.isFavorite"
          @click="store.toggleCircleFavorite(circle.id)"
        >
          <Star :size="24" :fill="circle.isFavorite ? 'currentColor' : 'none'" />
        </button>
      </span>
    </header>

    <div
      class="circle-hero"
      :class="[`surface--${circle.colorToken}`, { 'circle-card--image': backgroundSrc }]"
    >
      <img
        v-if="backgroundSrc"
        class="circle-card__image"
        :src="backgroundSrc"
        alt=""
        @error="onBackgroundError"
      />
      <span class="circle-card__icon" aria-hidden="true">
        <component :is="circleIcon(circle.iconKey)" :size="26" />
      </span>
      <div class="circle-hero__copy">
        <h1>{{ circle.name }}</h1>
        <p>
          {{ $t('circles.members', { count: members.length }, members.length) }}
          <template v-if="circle.description"> · {{ circle.description }}</template>
        </p>
      </div>
    </div>

    <section v-if="upcoming.length" class="home-section">
      <h2 class="section-title">{{ $t('circles.upcomingHere') }}</h2>
      <div class="timeline-list">
        <AgendaCard v-for="item in upcoming" :key="item.id" :item="item" compact />
      </div>
    </section>

    <section class="home-section">
      <header class="section-header">
        <h2 class="section-title">{{ $t('circles.membersTitle') }}</h2>
        <button class="section-link" @click="openMembers">
          <UserRoundPlus :size="16" /> {{ $t('circles.manageMembers') }}
        </button>
      </header>
      <div v-if="members.length" class="person-list card">
        <SwipeRow
          v-for="member in members"
          :key="member.person.id"
          :label="$t('circles.removeMember')"
          @remove="removeMember(member.person.id)"
        >
          <button
            v-long-press="() => quick.open(member.person.id)"
            class="person-row person-row--button"
            :class="{ 'person-row--deceased': member.person.isDeceased }"
            @click="router.push(`/people/${member.person.id}`)"
          >
            <PersonAvatar
              :name="member.person.displayName"
              :photo-ref="member.person.photoRef"
              :deceased="member.person.isDeceased"
            />
            <span class="person-row__copy">
              <strong>{{ listName(member.person, preferences.nameOrder) }}</strong>
              <span>{{
                member.person.isSelf
                  ? $t('me.you')
                  : member.person.isDeceased
                    ? $t('memorial.inMemory')
                    : member.role
              }}</span>
            </span>
            <Star
              v-if="member.person.isFavorite"
              class="member-star"
              :size="18"
              fill="currentColor"
              :aria-label="$t('profile.favorite')"
            />
            <ChevronRight :size="21" aria-hidden="true" />
          </button>
        </SwipeRow>
      </div>
      <p v-if="members.length" class="swipe-hint">{{ $t('circles.swipeHint') }}</p>
      <p v-else class="empty-copy card">{{ $t('circles.noMembers') }}</p>
    </section>

    <CircleEditDialog
      :open="showEditor"
      :circle="circle"
      @close="showEditor = false"
      @save="saveCircle"
    />
    <Teleport to="body">
      <div
        v-if="showMembers"
        class="dialog-backdrop dialog-backdrop--top"
        @click.self="showMembers = false"
      >
        <div class="dialog dialog--members" role="dialog" aria-modal="true">
          <div class="dialog__handle" aria-hidden="true"></div>
          <h2>{{ $t('circles.manageMembersOf', { name: circle.name }) }}</h2>
          <PersonPicker v-model="memberSelection" :candidates="store.people" search-to-add />
          <div class="dialog__actions">
            <button type="button" class="button button--ghost" @click="showMembers = false">
              {{ $t('people.cancel') }}
            </button>
            <button type="button" class="button button--primary" @click="saveMembers">
              {{ $t('circles.pickSave') }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
  <section v-else class="center-state">
    <p>{{ $t('circles.empty') }}</p>
    <button class="button button--primary" @click="router.push('/circles')">
      {{ $t('common.back') }}
    </button>
  </section>
</template>
