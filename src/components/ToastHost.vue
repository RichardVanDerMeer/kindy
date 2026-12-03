<script setup lang="ts">
import { CircleAlert, CircleCheck } from '@lucide/vue'

import { useToastStore, type Toast } from '@/stores/toast'

const toast = useToastStore()

function tap(item: Toast): void {
  item.action?.run()
  toast.dismiss(item.id)
}
</script>

<template>
  <div class="toast-host" aria-live="polite">
    <TransitionGroup name="toast">
      <button
        v-for="item in toast.toasts"
        :key="item.id"
        type="button"
        class="toast"
        :class="`toast--${item.tone}`"
        :role="item.tone === 'error' ? 'alert' : 'status'"
        @click="tap(item)"
      >
        <CircleAlert v-if="item.tone === 'error'" :size="18" aria-hidden="true" />
        <CircleCheck v-else :size="18" aria-hidden="true" />
        <span>{{ item.message }}</span>
        <strong v-if="item.action" class="toast__action">{{ item.action.label }}</strong>
      </button>
    </TransitionGroup>
  </div>
</template>
