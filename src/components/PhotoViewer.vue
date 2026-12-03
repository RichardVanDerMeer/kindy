<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { X } from '@lucide/vue'

import { largePhotoUrl } from '@/domain/photoSize'

/** Shows a profile photo as large as the screen allows; a tap or swipe down closes it. */
const props = defineProps<{ photoRef?: string; name: string }>()
const emit = defineEmits<{ close: [] }>()

/** The larger copy, or the photo as stored when that copy cannot load. */
const failedLarge = ref(false)
const src = computed(() => {
  if (!props.photoRef) return undefined
  return failedLarge.value ? props.photoRef : largePhotoUrl(props.photoRef)
})

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('close')
}

watch(
  () => props.photoRef,
  (photo) => {
    failedLarge.value = false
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
      <img class="photo-viewer__image" :src="src" :alt="name" @error="failedLarge = true" />
    </div>
  </Teleport>
</template>
