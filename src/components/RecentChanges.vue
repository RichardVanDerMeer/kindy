<script setup lang="ts">
import { computed } from 'vue'
import { CalendarPlus, ChevronRight, NotebookPen, UsersRound } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import PersonAvatar from '@/components/PersonAvatar.vue'
import type { Person } from '@/domain/model'
import { recentChanges, type RecentChange } from '@/domain/recentChanges'
import { useKindyStore } from '@/stores/kindy'

/** What was added or changed in Kindy lately, grouped per day; a line opens its person. */
const store = useKindyStore()
const router = useRouter()
const { t, locale } = useI18n()

const changes = computed(() => (store.data ? recentChanges(store.data, Date.now()) : []))

function dayKey(at: number | Date): string {
  const date = new Date(at)
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
}

const days = computed(() => {
  const groups: { day: string; label: string; changes: RecentChange[] }[] = []
  for (const change of changes.value) {
    const day = dayKey(change.at)
    const group = groups.at(-1)
    if (group?.day === day) group.changes.push(change)
    else groups.push({ day, label: dayLabel(change.at), changes: [change] })
  }
  return groups
})

function dayLabel(at: number): string {
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  const day = dayKey(at)
  if (day === dayKey(today)) return t('changes.today')
  if (day === dayKey(yesterday)) return t('changes.yesterday')
  return new Intl.DateTimeFormat(locale.value, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(at)
}

function time(at: number): string {
  return new Intl.DateTimeFormat(locale.value, { timeStyle: 'short' }).format(at)
}

function firstName(person: Person): string {
  return person.givenName ?? person.displayName
}

/** The person a line is about, whose profile it opens. */
function personOf(change: RecentChange): Person | undefined {
  switch (change.kind) {
    case 'person-added':
    case 'person-updated':
      return change.person
    case 'connection':
      return change.connection.other
    case 'note-added':
    case 'note-edited':
    case 'appointment':
      return change.person
    default:
      return undefined
  }
}

/** The name a line is about, or what it is when it concerns no one person. */
function title(change: RecentChange): string {
  const person = personOf(change)
  if (person) return person.displayName
  if (change.kind === 'people-imported') return t('changes.peopleImported', { count: change.count })
  if (change.kind === 'appointment') return change.link.title
  return t('changes.noteNobody')
}

/** What happened: "New connection · Best friend of Emma", "Note · Coffee at…", "Updated · 17:16". */
function subtitle(change: RecentChange): string {
  switch (change.kind) {
    case 'connection': {
      const { connection } = change
      const role = connection.label ?? (connection.role ? t(`roles.${connection.role}`) : undefined)
      const name = firstName(connection.subject)
      const line = !role
        ? t('changes.connectedWith', { name })
        : connection.subject.isSelf
          ? t('changes.connectionOfYou', { role })
          : t('changes.connectionOf', { role, name })
      return `${t('changes.connection')} · ${line}`
    }
    case 'note-added':
    case 'note-edited': {
      const what = t(change.kind === 'note-added' ? 'changes.noteAdded' : 'changes.noteEdited')
      return `${what} · ${change.note.body.split('\n')[0] ?? ''}`
    }
    case 'appointment':
      return `${t('changes.appointment')} · ${change.link.title}`
    case 'person-updated':
      return `${t('changes.personUpdated')} · ${time(change.at)}`
    default:
      return `${t('changes.personAdded')} · ${time(change.at)}`
  }
}

function open(change: RecentChange): void {
  const person = personOf(change)
  if (!person) return
  const tab =
    change.kind === 'connection'
      ? 'connections'
      : change.kind.startsWith('note')
        ? 'notes'
        : undefined
  void router.push({ path: `/people/${person.id}`, query: tab ? { tab } : undefined })
}
</script>

<template>
  <p class="settings-note recent-changes__hint">{{ $t('changes.hint') }}</p>
  <p v-if="!days.length" class="empty-copy card">{{ $t('changes.empty') }}</p>
  <section v-for="group in days" :key="group.day" class="recent-changes__day">
    <h2 class="section-title">{{ group.label }}</h2>
    <div class="person-list card">
      <button
        v-for="change in group.changes"
        :key="change.id"
        class="person-row person-row--button"
        :disabled="!personOf(change)"
        @click="open(change)"
      >
        <PersonAvatar
          v-if="personOf(change)"
          :name="personOf(change)!.displayName"
          :photo-ref="personOf(change)!.photoRef"
          :deceased="personOf(change)!.isDeceased"
        />
        <span v-else class="recent-changes__icon" aria-hidden="true">
          <UsersRound v-if="change.kind === 'people-imported'" :size="20" />
          <CalendarPlus v-else-if="change.kind === 'appointment'" :size="20" />
          <NotebookPen v-else :size="20" />
        </span>
        <span class="person-row__copy">
          <strong>{{ title(change) }}</strong>
          <span>{{ subtitle(change) }}</span>
        </span>
        <ChevronRight v-if="personOf(change)" :size="21" />
      </button>
    </div>
  </section>
</template>
