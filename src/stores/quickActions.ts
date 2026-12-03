import { ref } from 'vue'
import { defineStore } from 'pinia'

/** The person whose contact options are open after a long press, if any. */
export const useQuickActionsStore = defineStore('quickActions', () => {
  const personId = ref<string>()

  function open(id: string): void {
    personId.value = id
  }

  function close(): void {
    personId.value = undefined
  }

  return { personId, open, close }
})
