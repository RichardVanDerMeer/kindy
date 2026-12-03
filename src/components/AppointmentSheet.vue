<script setup lang="ts">
import { computed } from 'vue'
import { CalendarClock, ChevronRight, Clock, MapPin, Pencil } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import PersonAvatar from '@/components/PersonAvatar.vue'
import { mapsUrl } from '@/domain/maps'
import type { Person } from '@/domain/model'
import { useEditorsStore } from '@/stores/editors'
import { useKindyStore } from '@/stores/kindy'

/**
 * An appointment as a whole: when, where and with whom. Tapping an appointment
 * anywhere opens this; a person opens their profile on the timeline.
 */
const props = defineProps<{ linkId?: string }>()
const emit = defineEmits<{ close: [] }>()
const store = useKindyStore()
const editors = useEditorsStore()
const router = useRouter()
const { locale } = useI18n()

const link = computed(() => store.data?.calendarLinks.find((item) => item.id === props.linkId))
const people = computed(() =>
  (link.value?.personIds ?? [])
    .map((id) => store.personById(id))
    .filter((person): person is Person => Boolean(person && !person.deletedAt)),
)

const day = computed(() =>
  link.value
    ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'full' }).format(link.value.startsAt)
    : '',
)
/** "19:00 – 20:30", or nothing for a whole-day appointment. */
const hours = computed(() => {
  const current = link.value
  if (!current || current.allDay) return ''
  const time = new Intl.DateTimeFormat(locale.value, { timeStyle: 'short' })
  return current.endsAt
    ? `${time.format(current.startsAt)} – ${time.format(current.endsAt)}`
    : time.format(current.startsAt)
})

function openPerson(person: Person): void {
  emit('close')
  void router.push({ path: `/people/${person.id}`, query: { tab: 'timeline' } })
}

function edit(): void {
  const id = props.linkId
  emit('close')
  if (id) editors.editAppointment(id)
}
</script>

<template>
  <Teleport to="body">
    <div v-if="link" class="dialog-backdrop" @click.self="emit('close')">
      <section
        v-swipe-dismiss="() => emit('close')"
        class="dialog dialog--scroll appointment-sheet"
        role="dialog"
        aria-modal="true"
        :aria-label="link.title"
      >
        <div class="dialog__handle" aria-hidden="true"></div>
        <h2>{{ link.title }}</h2>

        <div class="detail-row">
          <CalendarClock :size="20" />
          <span>{{ day }}</span>
          <strong v-if="hours"><Clock :size="15" aria-hidden="true" /> {{ hours }}</strong>
          <strong v-else>{{ $t('appointment.allDay') }}</strong>
        </div>
        <div v-if="link.location" class="detail-row">
          <MapPin :size="20" />
          <span>{{ $t('appointment.where') }}</span>
          <strong>
            <a :href="mapsUrl(link.location)" target="_blank" rel="noopener">{{ link.location }}</a>
          </strong>
        </div>

        <h3 class="appointment-sheet__label">
          {{ $t('appointment.with', { count: people.length }, people.length) }}
        </h3>
        <div v-if="people.length" class="person-list card">
          <button
            v-for="person in people"
            :key="person.id"
            class="person-row person-row--button"
            @click="openPerson(person)"
          >
            <PersonAvatar
              :name="person.displayName"
              :photo-ref="person.photoRef"
              :deceased="person.isDeceased"
            />
            <span class="person-row__copy">
              <strong>{{ person.displayName }}</strong>
              <span>{{ $t('appointment.openTimeline') }}</span>
            </span>
            <ChevronRight :size="21" />
          </button>
        </div>
        <p v-else class="muted">{{ $t('appointment.nobody') }}</p>

        <div class="dialog__actions appointment-sheet__actions">
          <button type="button" class="button button--ghost" @click="edit">
            <Pencil :size="16" /> {{ $t('editors.edit') }}
          </button>
          <button
            type="button"
            class="button button--primary"
            v-async-click="() => store.openInCalendar(link!.id)"
          >
            <CalendarClock :size="16" /> {{ $t('calendar.openInCalendar') }}
          </button>
        </div>
      </section>
    </div>
  </Teleport>
</template>
