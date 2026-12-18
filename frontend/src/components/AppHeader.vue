<script setup lang="ts">
import { ref } from 'vue'
import { useSpellingApp } from '../appContext'

const {
  t, view, currentXp, levelInfo, xpPct, stats, dayStreak, bestDayStreak, accuracy,
  resetting, mode, authUser, authForm, authLoading, importGuest, login, register, logout,
} = useSpellingApp()

const pages = [
  { id: 'practice', label: 'practice', icon: 'M12 20h8M4 20l4-.8L20 7l-4-4L4.8 15zM13.5 5.5l4 4' },
  { id: 'words', label: 'myWords', icon: 'M12 6v14M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1z' },
  { id: 'test', label: 'selfTest', icon: 'M8 5H5v16h14V5h-3M8 3h8v4H8zM8 13l3 3 5-6' },
  { id: 'stats', label: 'statistics', icon: 'M4 20V4m0 16h16M8 16v-3m5 3V9m5 7V5' },
  { id: 'settings', label: 'settings', icon: 'M4 6h7m4 0h5M4 12h2m4 0h10M4 18h10m4 0h2M11 4v4M6 10v4m8 2v4' },
] as const

const accountTrigger = ref<HTMLButtonElement|null>(null)
const accountPanel = ref<HTMLDialogElement|null>(null)
let pressedBackdrop = false

function openAccount() {
  accountTrigger.value?.focus({ preventScroll: true })
  accountPanel.value?.showModal()
}

function isBackdrop(event: MouseEvent) {
  const panel = accountPanel.value
  if (!panel || event.target !== panel) return false
  const { left, right, top, bottom } = panel.getBoundingClientRect()
  return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom
}

function rememberBackdropPress(event: PointerEvent) {
  pressedBackdrop = isBackdrop(event)
}
</script>

<template>
  <header class="top">
    <nav class="app-nav" :aria-label="t('mainNavigation')">
      <button v-for="page in pages" :key="page.id" :aria-current="view===page.id ? 'page' : undefined" @click="view=page.id">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="page.icon" /></svg>
        <span>{{ t(page.label) }}</span>
      </button>
    </nav>
    <div class="stats">
      <span :title="`${currentXp} ${t('xp')} (${currentXp - levelInfo.prev}/${levelInfo.next - levelInfo.prev} ${t('toNext')})`">⭐ {{ t('level') }} {{ levelInfo.level }} <em>{{ currentXp }} {{ t('xp') }}</em></span>
      <span class="xpbar" :title="`${currentXp} / ${levelInfo.next} ${t('xp')}`"><span :style="{ width: xpPct + '%' }" /></span>
      <span title="streak">🔥 {{ stats.streak }} <em>{{ t('best') }} {{ stats.best }}</em></span>
      <span :title="t('dayStreak')">📅 {{ dayStreak }} <em>{{ t('best') }} {{ bestDayStreak }}</em></span>
      <span>{{ stats.correct }}/{{ stats.total }} <em>{{ accuracy }}%</em></span>
    </div>
    <button ref="accountTrigger" type="button" class="small account-trigger" aria-haspopup="dialog" aria-controls="account-panel" :title="mode==='guest' ? t('login') : authUser" @click="openAccount">{{ t('account') }}</button>
  </header>

  <dialog id="account-panel" ref="accountPanel" class="authbar" aria-labelledby="account-title"
    @pointerdown="rememberBackdropPress"
    @click.self="pressedBackdrop && isBackdrop($event) && accountPanel?.close()"
  >
    <div class="account-heading">
      <h2 id="account-title">{{ t('account') }}</h2>
      <button type="button" class="link" autofocus :aria-label="t('close')" @click="accountPanel?.close()">×</button>
    </div>
    <template v-if="mode==='guest'">
      <p class="muted">{{ t('guestNote') }}</p>
      <form @submit.prevent="login" class="auth-row">
        <label>{{ t('username') }}<input v-model="authForm.username" :placeholder="t('username')" autocomplete="username" class="add-input" /></label>
        <label>{{ t('password') }}<input v-model="authForm.password" type="password" :placeholder="t('password')" autocomplete="current-password" class="add-input" /></label>
        <div>
          <label class="import-choice"><input type="checkbox" v-model="importGuest" :disabled="authLoading" aria-describedby="account-import-note" /> {{ t('importGuest') }}</label>
          <p id="account-import-note" class="muted">{{ t('importNote') }}</p>
        </div>
        <p class="collection-note">{{ t('accountPrivacyNote') }}
          <a href="/?legal=privacy#collection" hreflang="en" target="_blank" rel="noopener">{{ t('collectionNotice') }}</a> ·
          <a href="/?legal=terms" hreflang="en" target="_blank" rel="noopener">{{ t('termsOfUse') }}</a>
        </p>
        <div class="auth-actions">
          <button type="submit" :disabled="authLoading" class="small">{{ t('login') }}</button>
          <button type="button" @click="register" :disabled="authLoading" class="small secondary">{{ t('register') }}</button>
        </div>
      </form>
    </template>
    <template v-else>
      <p class="muted">{{ t('synced') }} <strong>{{ authUser }}</strong> — {{ t('wordsAndStats') }}</p>
      <button @click="logout" class="small" :disabled="resetting">{{ t('logout') }}</button>
    </template>
    <p v-if="authForm.error" class="err" role="alert">{{ authForm.error }}</p>
  </dialog>
</template>
