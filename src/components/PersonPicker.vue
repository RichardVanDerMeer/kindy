<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, Search, UserRoundPlus, X } from '@lucide/vue'

import { normalizeText } from '@/domain/duplicates'
import type { Person } from '@/domain/model'

import PersonAvatar from './PersonAvatar.vue'

/**
 * Searchable list to pick people. With `max` 1 it behaves like a radio group;
 * otherwise it toggles up to `max` people (unlimited when omitted).
 * With `searchToAdd` the list shows only the chosen people until a name is
 * typed, so a long contact list never has to be scrolled through.
 */
const props = defineProps<{
  candidates: Person[]
  max?: number
  allowCreate?: boolean
  searchToAdd?: boolean
}>()
const emit = defineEmits<{ create: [name: string] }>()
const selected = defineModel<string[]>({ required: true })
const query = ref('')

const single = computed(() => props.max === 1)
const filtered = computed(() => {
  const normalized = normalizeText(query.value)
  if (props.searchToAdd && !normalized) return chosen.value
  return props.candidates.filter(
    (person) => !normalized || normalizeText(person.displayName).includes(normalized),
  )
})
/** Shown above the list, so a selection is visible even when it is far down. */
const chosen = computed(() =>
  selected.value
    .map((id) => props.candidates.find((person) => person.id === id))
    .filter((person): person is Person => Boolean(person)),
)

/** Offer a new person when the typed name is not an existing one. */
const createName = computed(() => {
  const name = query.value.trim()
  if (!props.allowCreate || !name) return ''
  const exact = props.candidates.some(
    (person) => normalizeText(person.displayName) === normalizeText(name),
  )
  return exact ? '' : name
})

function create(): void {
  emit('create', createName.value)
  query.value = ''
}

function toggle(personId: string): void {
  if (single.value) {
    selected.value = [personId]
    return
  }
  if (selected.value.includes(personId)) {
    selected.value = selected.value.filter((id) => id !== personId)
  } else if (props.max === undefined || selected.value.length < props.max) {
    selected.value = [...selected.value, personId]
    // Found and added: ready for the next name.
    if (props.searchToAdd) query.value = ''
  }
}
</script>

<template>
  <div class="person-picker">
    <div v-if="chosen.length && !searchToAdd" class="picked-people">
      <button
        v-for="person in chosen"
        :key="person.id"
        type="button"
        class="chip chip--active picked-chip"
        :aria-label="$t('edit.remove') + ': ' + person.displayName"
        @click="toggle(person.id)"
      >
        <PersonAvatar :name="person.displayName" :photo-ref="person.photoRef" size="tiny" />
        {{ person.givenName ?? person.displayName }}
        <X :size="14" />
      </button>
    </div>
    <label class="search-field search-field--compact">
      <Search :size="18" aria-hidden="true" />
      <span class="sr-only">{{ $t('connections.searchPerson') }}</span>
      <input
        v-model="query"
        type="search"
        :placeholder="$t(searchToAdd ? 'connections.searchToAdd' : 'connections.searchPerson')"
      />
    </label>
    <p v-if="searchToAdd && !query.trim()" class="picker-hint">
      {{ $t('connections.chosenCount', { count: chosen.length }, chosen.length) }}
    </p>
    <div class="choice-list choice-list--people" :role="single ? 'radiogroup' : 'group'">
      <button
        v-if="createName"
        type="button"
        class="choice-row choice-row--create"
        @mousedown.prevent
        @click="create"
      >
        <span class="choice-row__icon surface--primary"><UserRoundPlus :size="18" /></span>
        <strong>{{ $t('connections.newPerson', { name: createName }) }}</strong>
      </button>
      <button
        v-for="person in filtered"
        :key="person.id"
        type="button"
        class="choice-row"
        :role="single ? 'radio' : 'checkbox'"
        :aria-checked="selected.includes(person.id)"
        :aria-label="person.displayName"
        @mousedown.prevent
        @click="toggle(person.id)"
      >
        <PersonAvatar
          :name="person.displayName"
          :photo-ref="person.photoRef"
          :deceased="person.isDeceased"
          size="tiny"
        />
        <strong>{{ person.displayName }}</strong>
        <span class="selection-check"
          ><Check v-if="selected.includes(person.id)" :size="16"
        /></span>
      </button>
    </div>
  </div>
</template>
