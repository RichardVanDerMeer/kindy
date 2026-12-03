<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { X } from '@lucide/vue'

import { largePhotoUrl } from '@/domain/photoSize'

/** Shows a profile photo as large as the screen allows; a tap or swipe down closes it. */
const props = defineProps<{ photoRef?: string; name: string }>()
const emit = defineEmits<{ close: [] }>()

/** The larger copy, or the photo as stored when that copy cannot load. */
const failedLarge = ref(false)
/** The large copy can take a moment over the network; a spinner shows until it is there. */
const loaded = ref(false)
const src = computed(() => {
  if (!props.photoRef) return undefined
  return failedLarge.value ? props.photoRef : largePhotoUrl(props.photoRef)
})

/** Falls back to the stored photo once; if that fails too, stop waiting. */
function onError(): void {
  if (failedLarge.value) loaded.value = true
  else failedLarge.value = true
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('close')
}

watch(
  () => props.photoRef,
  (photo) => {
    failedLarge.value = false
    loaded.value = false
    if (photo) document.addEventListener('keydown', onKeydown)
    else document.removeEventListener('keydown', onKeydown)
  },
  { immediate: true },
)
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div
      v-if="src"
      v-swipe-dismiss="() => emit('close')"
      class="dialog-backdrop photo-viewer"
      role="dialog"
      aria-modal="true"
      :aria-label="name"
      @click="emit('close')"
    >
      <button class="icon-button photo-viewer__close" :aria-label="$t('common.close')">
        <X :size="24" />
      </button>
      <span v-if="!loaded" class="loading-orbit photo-viewer__loading" role="status"></span>
      <img
        class="photo-viewer__image"
        :class="{ 'photo-viewer__image--loading': !loaded }"
        :src="src"
        :alt="name"
        @load="loaded = true"
        @error="onError"
      />
    </div>
  </Teleport>
</template>
