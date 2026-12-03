<script setup lang="ts">
import { Settings, UserRound } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import { useKindyStore } from '@/stores/kindy'
import { useToastStore } from '@/stores/toast'

import BrandMark from './BrandMark.vue'
import PersonAvatar from './PersonAvatar.vue'

const store = useKindyStore()
const router = useRouter()
const { t } = useI18n()

/** Your own profile; until you marked one as "This is me", the people list to find it. */
function openMe(): void {
  if (store.selfPerson) {
    void router.push(`/people/${store.selfPerson.id}`)
    return
  }
  useToastStore().show(t('me.notSetHint'))
  void router.push('/people')
}
</script>

<template>
  <header class="view-header">
    <BrandMark compact />
    <div class="view-header__actions">
      <button
        class="me-button"
        :aria-label="store.selfPerson ? $t('me.myProfile') : $t('me.notSet')"
        @click="openMe"
      >
        <PersonAvatar
          v-if="store.selfPerson"
          :name="store.selfPerson.displayName"
          :photo-ref="store.selfPerson.photoRef"
          size="tiny"
        />
        <span v-else class="me-button__placeholder"><UserRound :size="18" /></span>
        <span class="me-button__name">{{ store.selfPerson?.givenName ?? $t('me.you') }}</span>
      </button>
      <button
        class="icon-button view-header__settings"
        :aria-label="$t('me.settings')"
        :title="$t('me.settings')"
        @click="router.push('/settings')"
      >
        <Settings :size="21" />
      </button>
    </div>
  </header>
</template>
