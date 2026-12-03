<script setup lang="ts">
import { Bell } from '@lucide/vue'
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'

import type { AgendaFilter } from '@/domain/agenda'
import { appointmentLeadOptions, notificationLeadDays } from '@/domain/notifications'
import { useNotificationsStore } from '@/stores/notifications'

const notifications = useNotificationsStore()
const { t, locale } = useI18n()

/** People's dates first, then memos and other events; appointments last, as they are off by default. */
const types: AgendaFilter[] = [
  'birthday',
  'wedding',
  'work',
  'memorial',
  'other',
  'reminder',
  'appointment',
]

onMounted(() => void notifications.refreshPermission())

function leadLabel(days: number): string {
  if (days === 0) return t('notifications.onTheDay')
  if (days % 7 === 0) return t('notifications.weeksBefore', { count: days / 7 }, days / 7)
  return t('notifications.daysBefore', { count: days }, days)
}

function appointmentLeadLabel(minutes: number): string {
  if (minutes === 0) return t('notifications.atStart')
  if (minutes % 60 === 0)
    return t('notifications.hoursBefore', { count: minutes / 60 }, minutes / 60)
  return t('notifications.minutesBefore', { count: minutes })
}

/** Turns a "days before" choice on or off; the last one stays, else nothing would remind. */
function toggleLead(filter: AgendaFilter, days: number): void {
  const current = notifications.preferences.rules[filter].daysBefore
  const next = current.includes(days)
    ? current.filter((day) => day !== days)
    : [...current, days].sort((left, right) => left - right)
  if (next.length) void notifications.setRule(filter, { daysBefore: next })
}

function setTime(filter: AgendaFilter, event: Event): void {
  const value = (event.target as HTMLInputElement).value
  if (/^\d{2}:\d{2}$/.test(value)) void notifications.setRule(filter, { time: value })
}

const anyEnabled = computed(() =>
  types.some((filter) => notifications.preferences.rules[filter].enabled),
)

/** The next few, so the user can see what Kindy has planned. */
const upcoming = computed(() => (notifications.notices ?? []).slice(0, 3))
const moment = computed(
  () =>
    new Intl.DateTimeFormat(locale.value, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }),
)
</script>

<template>
  <h2 class="section-title">{{ $t('notifications.title') }}</h2>
  <article class="card settings-card notification-settings">
    <div class="settings-card__icon"><Bell :size="24" /></div>
    <div class="settings-card__copy">
      <h2>{{ $t('notifications.title') }}</h2>
      <p>{{ $t('notifications.hint') }}</p>
    </div>
    <span />

    <template v-if="anyEnabled">
      <button
        v-if="notifications.permission === 'prompt'"
        class="button button--ghost settings-wide-button"
        v-async-click="() => notifications.requestPermission()"
      >
        {{ $t('notifications.allow') }}
      </button>
      <p v-else-if="notifications.permission === 'denied'" class="settings-note form-error">
        {{ $t('notifications.denied') }}
      </p>
      <p v-else-if="notifications.permission === 'unavailable'" class="settings-note">
        {{ $t('notifications.unavailable') }}
      </p>
    </template>

    <div v-for="filter in types" :key="filter" class="notification-rule" :data-type="filter">
      <div class="settings-subrow">
        <span class="settings-subrow__copy">
          <strong>{{ $t(`notifications.types.${filter}`) }}</strong>
          <small v-if="filter === 'appointment'">{{ $t('notifications.appointmentHint') }}</small>
        </span>
        <button
          class="switch"
          role="switch"
          :aria-checked="notifications.preferences.rules[filter].enabled"
          :aria-label="$t(`notifications.types.${filter}`)"
          @click="
            notifications.setRule(filter, {
              enabled: !notifications.preferences.rules[filter].enabled,
            })
          "
        >
          <span />
        </button>
      </div>
      <div
        v-if="notifications.preferences.rules[filter].enabled"
        class="notification-rule__options"
      >
        <div
          v-if="filter === 'appointment'"
          class="filter-row notification-rule__chips"
          role="radiogroup"
          :aria-label="$t('notifications.appointmentLead')"
        >
          <button
            v-for="minutes in appointmentLeadOptions"
            :key="minutes"
            class="chip chip--toggle"
            role="radio"
            :class="{
              'chip--active': notifications.preferences.appointmentLeadMinutes === minutes,
            }"
            :aria-checked="notifications.preferences.appointmentLeadMinutes === minutes"
            @click="notifications.setOptions({ appointmentLeadMinutes: minutes })"
          >
            {{ appointmentLeadLabel(minutes) }}
          </button>
        </div>
        <template v-if="filter === 'appointment' && notifications.permission === 'granted'">
          <p v-if="notifications.exactAlarms === 'granted'" class="settings-note settings-note--ok">
            {{ $t('notifications.exactOn') }}
          </p>
          <template v-else-if="notifications.exactAlarms !== 'unavailable'">
            <p class="settings-note">{{ $t('notifications.exactHint') }}</p>
            <button
              class="button button--ghost"
              v-async-click="() => notifications.requestExactAlarms()"
            >
              {{ $t('notifications.exactAllow') }}
            </button>
          </template>
        </template>
        <label class="notification-rule__time">
          <span>{{
            filter === 'appointment' ? $t('notifications.timeAllDay') : $t('notifications.time')
          }}</span>
          <input
            type="time"
            :value="notifications.preferences.rules[filter].time"
            @change="setTime(filter, $event)"
          />
        </label>
        <div
          class="filter-row notification-rule__chips"
          role="group"
          :aria-label="$t('notifications.leadLabel')"
        >
          <button
            v-for="days in notificationLeadDays"
            :key="days"
            class="chip chip--toggle"
            :class="{
              'chip--active': notifications.preferences.rules[filter].daysBefore.includes(days),
            }"
            :aria-pressed="notifications.preferences.rules[filter].daysBefore.includes(days)"
            @click="toggleLead(filter, days)"
          >
            {{ leadLabel(days) }}
          </button>
        </div>
      </div>
    </div>

    <div class="settings-subrow notification-settings__audience">
      <span class="settings-subrow__copy">
        <strong>{{ $t('notifications.audience') }}</strong>
        <small>{{ $t('notifications.audienceHint') }}</small>
      </span>
    </div>
    <div
      class="segmented notification-settings__wide"
      role="radiogroup"
      :aria-label="$t('notifications.audience')"
    >
      <button
        v-for="audience in ['close', 'everyone'] as const"
        :key="audience"
        role="radio"
        :aria-checked="notifications.preferences.audience === audience"
        :class="{ active: notifications.preferences.audience === audience }"
        @click="notifications.setOptions({ audience })"
      >
        {{ $t(`upcoming.audiences.${audience}`) }}
      </button>
    </div>

    <div class="settings-subrow">
      <span class="settings-subrow__copy">
        <strong>{{ $t('notifications.hideNames') }}</strong>
        <small>{{
          notifications.namesForcedHidden
            ? $t('notifications.forcedHidden')
            : $t('notifications.hideNamesHint')
        }}</small>
      </span>
      <button
        class="switch"
        role="switch"
        :aria-checked="notifications.hideNames"
        :aria-label="$t('notifications.hideNames')"
        :disabled="notifications.namesForcedHidden"
        @click="notifications.setOptions({ hideNames: !notifications.preferences.hideNames })"
      >
        <span />
      </button>
    </div>

    <div v-if="anyEnabled" class="notification-settings__wide notification-preview">
      <small class="generation-label">{{ $t('notifications.next') }}</small>
      <ul v-if="upcoming.length" class="notification-preview__list">
        <li v-for="notice in upcoming" :key="notice.id" class="notification-preview__item">
          <time :datetime="new Date(notice.at).toISOString()">{{ moment.format(notice.at) }}</time>
          <strong>{{ notice.title }}</strong>
          <span>{{ notice.body }}</span>
        </li>
      </ul>
      <p v-else class="settings-note">{{ $t('notifications.nothingPlanned') }}</p>
    </div>
  </article>
</template>
