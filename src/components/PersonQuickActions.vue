<script setup lang="ts">
import { computed } from 'vue'
import { ChevronRight, Mail, MessageCircle, MessageSquareText, Phone } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import PersonAvatar from '@/components/PersonAvatar.vue'
import { isKnownLabel, normalizeContactLabel } from '@/domain/contactLabels'
import { whatsappLink } from '@/domain/phone'
import { useKindyStore } from '@/stores/kindy'
import { useQuickActionsStore } from '@/stores/quickActions'

/**
 * The sheet a long press on a person opens: call, WhatsApp, text or mail them
 * straight away, per number and address, or open their profile.
 */
const store = useKindyStore()
const quick = useQuickActionsStore()
const router = useRouter()
const { t } = useI18n()

const person = computed(() => (quick.personId ? store.personById(quick.personId) : undefined))
const name = computed(() => person.value?.givenName ?? person.value?.displayName ?? '')
const phones = computed(() =>
  (person.value?.contactPoints ?? [])
    .filter((point) => point.kind === 'phone' && point.value.trim())
    .sort((left, right) => Number(right.isPrimary) - Number(left.isPrimary)),
)
const emails = computed(() =>
  (person.value?.contactPoints ?? [])
    .filter((point) => point.kind === 'email' && point.value.trim())
    .sort((left, right) => Number(right.isPrimary) - Number(left.isPrimary)),
)
/** Someone who passed away is remembered here, not called. */
const reachable = computed(() => person.value && !person.value.isDeceased)

function whatsapp(value: string): string | undefined {
  return whatsappLink(value, store.homeCallingCode)
}

function smsHref(value: string): string {
  return `sms:${value.replace(/[^\d+]/g, '')}`
}

function label(value: string): string {
  const normalized = normalizeContactLabel(value)
  return isKnownLabel(normalized) ? t(`contactLabels.${normalized}`) : normalized
}

function openProfile(): void {
  const id = quick.personId
  quick.close()
  if (id) void router.push(`/people/${id}`)
}
</script>

<template>
  <Teleport to="body">
    <div v-if="person" class="dialog-backdrop" @click.self="quick.close()">
      <div
        v-swipe-dismiss="() => quick.close()"
        class="dialog quick-actions"
        role="dialog"
        aria-modal="true"
        :aria-label="$t('quickActions.title', { name })"
      >
        <div class="dialog__handle" aria-hidden="true"></div>
        <header class="quick-actions__header">
          <PersonAvatar
            :name="person.displayName"
            :photo-ref="person.photoRef"
            :deceased="person.isDeceased"
          />
          <h2>{{ person.displayName }}</h2>
        </header>

        <template v-if="reachable">
          <div v-for="point in phones" :key="point.id" class="quick-actions__group">
            <p class="quick-actions__value">
              <span>{{ label(point.label) }}</span> {{ point.value }}
            </p>
            <div class="quick-actions__buttons">
              <a class="quick-action" :href="`tel:${point.value}`" @click="quick.close()">
                <Phone :size="20" /> <span>{{ $t('quickActions.call') }}</span>
              </a>
              <a
                v-if="whatsapp(point.value)"
                class="quick-action quick-action--whatsapp"
                :href="whatsapp(point.value)"
                target="_blank"
                rel="noopener"
                @click="quick.close()"
              >
                <MessageCircle :size="20" /> <span>{{ $t('quickActions.whatsapp') }}</span>
              </a>
              <a class="quick-action" :href="smsHref(point.value)" @click="quick.close()">
                <MessageSquareText :size="20" /> <span>{{ $t('quickActions.sms') }}</span>
              </a>
            </div>
          </div>

          <div v-for="point in emails" :key="point.id" class="quick-actions__group">
            <p class="quick-actions__value">
              <span>{{ label(point.label) }}</span> {{ point.value }}
            </p>
            <div class="quick-actions__buttons">
              <a class="quick-action" :href="`mailto:${point.value}`" @click="quick.close()">
                <Mail :size="20" /> <span>{{ $t('quickActions.email') }}</span>
              </a>
            </div>
          </div>

          <p v-if="!phones.length && !emails.length" class="empty-copy">
            {{ $t('quickActions.noDetails', { name }) }}
          </p>
        </template>

        <button class="wide-action quick-actions__profile" @click="openProfile">
          {{ $t('quickActions.openProfile') }} <ChevronRight :size="18" />
        </button>
      </div>
    </div>
  </Teleport>
</template>
