<script setup lang="ts">
import {
  ArrowDownAZ,
  ArrowLeft,
  CalendarDays,
  CloudUpload,
  DatabaseBackup,
  ContactRound,
  LayoutGrid,
  Languages,
  LockKeyhole,
  RotateCcw,
  ShieldCheck,
} from '@lucide/vue'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import AccountDialog from '@/components/AccountDialog.vue'
import NotificationSettings from '@/components/NotificationSettings.vue'
import RecentChanges from '@/components/RecentChanges.vue'
import RestoreBackupDialog from '@/components/RestoreBackupDialog.vue'
import WidgetPreview from '@/components/WidgetPreview.vue'
import { agendaFilters, toggleAgendaFilter, type AgendaFilter } from '@/domain/agenda'
import { useWidgetStore } from '@/stores/widget'
import { supportedLocales, useLocaleSetting } from '@/composables/useLocaleSetting'
import { useKindyStore } from '@/stores/kindy'
import { useSecurityStore } from '@/stores/security'
import type { NameOrder } from '@/domain/names'
import { usePreferencesStore } from '@/stores/preferences'

const router = useRouter()
const route = useRoute()

const settingsTabs = ['general', 'sources', 'notifications', 'widget', 'data', 'changes'] as const
type SettingsTab = (typeof settingsTabs)[number]
/** The open tab lives in the address (?tab=), so a link can open one directly. */
const activeTab = computed<SettingsTab>(() => {
  const tab = route.query.tab
  return settingsTabs.find((candidate) => candidate === tab) ?? 'general'
})
function openTab(tab: SettingsTab): void {
  void router.replace({ query: { ...route.query, tab: tab === 'general' ? undefined : tab } })
}
/** The tab row scrolls sideways; the open tab is always in view. */
const tabRow = ref<HTMLElement>()
watch(
  activeTab,
  async () => {
    await nextTick()
    tabRow.value
      ?.querySelector('.active')
      ?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  },
  { immediate: true },
)
const security = useSecurityStore()
const store = useKindyStore()
const { locale, setLocale } = useLocaleSetting()
const showRestore = ref(false)
/** Disconnect or wipe the connected Google account (ADR 0005). */
const accountAction = ref<'disconnect' | 'wipe' | null>(null)
const widget = useWidgetStore()

function toggleWidgetFilter(filter?: AgendaFilter): void {
  const filters = filter ? [...toggleAgendaFilter(new Set(widget.preferences.filters), filter)] : []
  widget.savePreferences({ ...widget.preferences, filters })
}

onMounted(() => void store.refreshCalendar())

function chooseCalendar(event: Event): void {
  store.setDefaultCalendar((event.target as HTMLSelectElement).value)
}

function formatBackupDate(value: number): string {
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(
    value,
  )
}
const savingLock = ref(false)
const isDev = import.meta.env.DEV

async function toggleLock(): Promise<void> {
  savingLock.value = true
  try {
    await security.setEnabled(!security.enabled)
  } finally {
    savingLock.value = false
  }
}

const preferences = usePreferencesStore()
const nameOrders: NameOrder[] = ['given-first', 'family-first']
</script>

<template>
  <section class="view settings-view">
    <header class="profile-toolbar settings-toolbar">
      <button class="icon-button" :aria-label="$t('common.back')" @click="router.back()">
        <ArrowLeft :size="24" />
      </button>
      <h1>{{ $t('settings.title') }}</h1>
      <span class="toolbar-spacer" />
    </header>

    <nav ref="tabRow" class="profile-tabs settings-tabs" :aria-label="$t('settings.title')">
      <button
        v-for="tab in settingsTabs"
        :key="tab"
        :class="{ active: activeTab === tab }"
        @click="openTab(tab)"
      >
        {{ $t(`settings.tabs.${tab}`) }}
      </button>
    </nav>

    <template v-if="activeTab === 'general'">
      <article class="card settings-card">
        <div class="settings-card__icon"><Languages :size="24" /></div>
        <div class="settings-card__copy">
          <h2>{{ $t('settings.language') }}</h2>
          <p>{{ $t('settings.languageHint') }}</p>
        </div>
        <div class="segmented" role="radiogroup" :aria-label="$t('settings.language')">
          <button
            v-for="option in supportedLocales"
            :key="option.code"
            role="radio"
            :aria-checked="locale === option.code"
            :class="{ active: locale === option.code }"
            @click="setLocale(option.code)"
          >
            {{ option.label }}
          </button>
        </div>
      </article>

      <article class="card settings-card">
        <div class="settings-card__icon"><ArrowDownAZ :size="24" /></div>
        <div class="settings-card__copy">
          <h2>{{ $t('settings.nameOrder') }}</h2>
          <p>{{ $t('settings.nameOrderHint') }}</p>
        </div>
        <div class="segmented" role="radiogroup" :aria-label="$t('settings.nameOrder')">
          <button
            v-for="order in nameOrders"
            :key="order"
            role="radio"
            :aria-checked="preferences.nameOrder === order"
            :class="{ active: preferences.nameOrder === order }"
            @click="preferences.setNameOrder(order)"
          >
            {{ $t(`settings.nameOrders.${order}`) }}
          </button>
        </div>
      </article>

      <h2 class="section-title">{{ $t('settings.security') }}</h2>
      <article class="card settings-card">
        <div class="settings-card__icon"><LockKeyhole :size="24" /></div>
        <div class="settings-card__copy">
          <h2>{{ $t('settings.appLock') }}</h2>
          <p>{{ $t('settings.appLockHint') }}</p>
        </div>
        <button
          class="switch"
          role="switch"
          :aria-checked="security.enabled"
          :aria-label="$t('settings.appLock')"
          :disabled="!security.available || savingLock"
          @click="toggleLock"
        >
          <span />
        </button>
        <div class="settings-card__footer">
          <ShieldCheck :size="17" />
          <span>{{ $t('settings.lockDelay') }}</span>
        </div>
      </article>

      <template v-if="isDev">
        <h2 class="section-title">{{ $t('settings.developer') }}</h2>
        <article class="card settings-card">
          <div class="settings-card__icon"><RotateCcw :size="24" /></div>
          <div class="settings-card__copy">
            <h2>{{ $t('settings.resetDemo') }}</h2>
            <p>{{ $t('settings.resetDemoHint') }}</p>
          </div>
          <button class="button button--ghost settings-wide-button" @click="store.resetDemoData">
            {{ $t('settings.resetDemo') }}
          </button>
        </article>
      </template>
    </template>

    <template v-else-if="activeTab === 'sources'">
      <article class="card settings-card settings-card--google">
        <div class="settings-card__icon settings-card__icon--google">
          <ContactRound :size="24" />
        </div>
        <div class="settings-card__copy">
          <div class="settings-title-row">
            <h2>{{ $t('settings.googleContacts') }}</h2>
          </div>
          <p>{{ $t('settings.googleContactsHint') }}</p>
          <p v-if="store.account" class="settings-account">
            {{ $t('account.connectedAs', { email: store.account.email }) }}
          </p>
        </div>
        <div v-if="store.googleLinked" class="settings-card__footer settings-card__footer--sync">
          <CloudUpload :size="17" />
          <span>{{
            $t('settings.pendingCount', { count: store.pendingSyncCount }, store.pendingSyncCount)
          }}</span>
          <button
            v-if="store.pendingSyncCount"
            class="section-link"
            :disabled="store.googleSyncing"
            v-async-click="() => store.retryContactSync()"
          >
            {{ $t('settings.syncNow') }}
          </button>
        </div>
        <button
          class="button button--ghost settings-wide-button"
          @click="router.push({ path: '/people', query: { import: 'google' } })"
        >
          {{ $t('google.importFromGoogle') }}
        </button>
        <div class="settings-account-actions">
          <button class="button button--ghost" @click="accountAction = 'disconnect'">
            {{ $t('account.disconnect') }}
          </button>
          <button class="button button--ghost button--danger" @click="accountAction = 'wipe'">
            {{ $t('account.wipe') }}
          </button>
          <small class="settings-note">{{ $t('account.wipeHint') }}</small>
        </div>
      </article>
      <AccountDialog
        :open="accountAction !== null"
        :mode="accountAction ?? 'disconnect'"
        @close="accountAction = null"
        @done="accountAction = null"
      />

      <h2 class="section-title">{{ $t('calendar.settingsTitle') }}</h2>
      <article class="card settings-card">
        <div class="settings-card__icon"><CalendarDays :size="24" /></div>
        <div class="settings-card__copy">
          <h2>{{ $t('calendar.settingsTitle') }}</h2>
          <p>{{ $t('calendar.settingsHint') }}</p>
        </div>
        <span />
        <p v-if="store.calendarPermission === 'granted'" class="settings-note settings-note--ok">
          {{ $t('calendar.connected') }}
        </p>
        <p v-else-if="store.calendarPermission === 'denied'" class="settings-note form-error">
          {{ $t('calendar.denied') }}
        </p>
        <button
          v-else
          class="button button--ghost settings-wide-button"
          @click="store.connectCalendar()"
        >
          {{ $t('calendar.connect') }}
        </button>
        <label v-if="store.calendars.length" class="field settings-wide-button">
          <span>{{ $t('calendar.defaultCalendar') }}</span>
          <select
            :value="
              store.defaultCalendarId ?? store.calendars.find((calendar) => calendar.isPrimary)?.id
            "
            @change="chooseCalendar"
          >
            <option v-for="calendar in store.calendars" :key="calendar.id" :value="calendar.id">
              {{ calendar.name }}{{ calendar.accountName ? ` · ${calendar.accountName}` : '' }}
            </option>
          </select>
        </label>
      </article>
    </template>

    <NotificationSettings v-else-if="activeTab === 'notifications'" />

    <template v-else-if="activeTab === 'widget'">
      <article class="card settings-card widget-settings">
        <div class="settings-card__icon"><LayoutGrid :size="24" /></div>
        <div class="settings-card__copy">
          <h2>{{ $t('widget.title') }}</h2>
          <p>{{ $t('widget.hint') }}</p>
        </div>
        <span />
        <div class="widget-settings__preview">
          <small class="generation-label">{{ $t('widget.preview') }}</small>
          <WidgetPreview :snapshot="widget.snapshot" />
        </div>
        <div class="segmented" role="radiogroup" :aria-label="$t('upcoming.audience')">
          <button
            v-for="audience in ['close', 'everyone'] as const"
            :key="audience"
            role="radio"
            :aria-checked="widget.preferences.audience === audience"
            :class="{ active: widget.preferences.audience === audience }"
            @click="widget.savePreferences({ ...widget.preferences, audience })"
          >
            {{ $t(`upcoming.audiences.${audience}`) }}
          </button>
        </div>
        <small class="settings-note">{{ $t('upcoming.audienceHint') }}</small>
        <div
          class="filter-row widget-settings__filters"
          role="group"
          :aria-label="$t('widget.title')"
        >
          <button
            class="chip chip--toggle"
            :class="{ 'chip--active': !widget.preferences.filters.length }"
            :aria-pressed="!widget.preferences.filters.length"
            @click="toggleWidgetFilter()"
          >
            {{ $t('upcoming.filters.all') }}
          </button>
          <button
            v-for="filter in agendaFilters"
            :key="filter"
            class="chip chip--toggle"
            :class="{ 'chip--active': widget.preferences.filters.includes(filter) }"
            :aria-pressed="widget.preferences.filters.includes(filter)"
            @click="toggleWidgetFilter(filter)"
          >
            {{ $t(`upcoming.filters.${filter}`) }}
          </button>
        </div>
        <div class="settings-subrow">
          <span class="settings-subrow__copy">
            <strong>{{ $t('widget.hideNames') }}</strong>
            <small>{{
              widget.namesForcedHidden ? $t('widget.forcedHidden') : $t('widget.hideNamesHint')
            }}</small>
          </span>
          <button
            class="switch"
            role="switch"
            :aria-checked="widget.hideNames"
            :aria-label="$t('widget.hideNames')"
            :disabled="widget.namesForcedHidden"
            @click="
              widget.savePreferences({
                ...widget.preferences,
                hideNames: !widget.preferences.hideNames,
              })
            "
          >
            <span />
          </button>
        </div>
        <p class="settings-note">{{ $t('widget.addHint') }}</p>
      </article>
    </template>

    <template v-else-if="activeTab === 'data'">
      <article class="card settings-card">
        <div class="settings-card__icon"><DatabaseBackup :size="24" /></div>
        <div class="settings-card__copy">
          <h2>{{ $t('backup.title') }}</h2>
          <p>{{ $t('backup.hint') }}</p>
        </div>
        <span />
        <div class="settings-card__footer settings-card__footer--sync" role="status">
          <CloudUpload :size="17" />
          <span v-if="store.backupState === 'running'">{{ $t('backup.running') }}</span>
          <span v-else-if="store.backupState === 'not-connected'">{{
            $t('backup.notConnected')
          }}</span>
          <span v-else-if="store.backupState === 'failed'" class="form-error">{{
            $t('backup.failed')
          }}</span>
          <span v-else-if="store.lastBackupAt">{{
            $t('backup.lastBackup', { date: formatBackupDate(store.lastBackupAt) })
          }}</span>
          <span v-else>{{ $t('backup.never') }}</span>
        </div>
        <p class="settings-note">{{ $t('backup.privacy') }}</p>
        <div class="settings-actions">
          <button
            class="button button--ghost"
            :disabled="store.backupState === 'running' || !store.people.length"
            v-async-click="() => store.backupNow()"
          >
            {{ $t('backup.backupNow') }}
          </button>
          <button class="button button--ghost" @click="showRestore = true">
            {{ $t('backup.restore') }}
          </button>
        </div>
      </article>
      <RestoreBackupDialog
        :open="showRestore"
        @close="showRestore = false"
        @restored="showRestore = false"
      />
    </template>

    <RecentChanges v-else />
  </section>
</template>
