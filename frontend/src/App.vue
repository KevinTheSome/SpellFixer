<script setup lang="ts">
import { provideSpellingApp } from './appContext'
import AppHeader from './components/AppHeader.vue'
import PracticePage from './pages/PracticePage.vue'
import WordsPage from './pages/WordsPage.vue'
import TestPage from './pages/TestPage.vue'
import StatisticsPage from './pages/StatisticsPage.vue'
import SettingsPage from './pages/SettingsPage.vue'

const { t, view, mode, saveState, localSaveFailed, pendingCount, syncLearning, resetting, syncError, historyNotice } = provideSpellingApp()

navigator.serviceWorker?.addEventListener('message', event => {
  if (event.data === 'open-practice') view.value = 'practice'
})
</script>

<template>
  <AppHeader />
  <div class="save-status" role="status" aria-live="polite">
    {{ localSaveFailed || saveState==='failed' ? 'Could not save on this device. Keep this page open and free browser storage.' : saveState==='saving' ? t('saving') : mode==='auth' && pendingCount ? t('unsaved') : t('saved') }}
    <button v-if="mode==='auth' || localSaveFailed" class="link" @click="syncLearning" :disabled="saveState==='saving' || resetting">{{ t('retrySave') }}</button>
  </div>
  <p v-if="syncError" class="err" role="alert">{{ syncError }}</p>
  <p v-if="historyNotice" class="muted" role="status">{{ historyNotice }}</p>

  <PracticePage v-if="view==='practice'" />
  <WordsPage v-else-if="view==='words'" />
  <TestPage v-else-if="view==='test'" />
  <StatisticsPage v-else-if="view==='stats'" />
  <SettingsPage v-else />

  <footer class="foot">
    <span>{{ t(mode === 'auth' ? 'accountSyncNote' : 'guestStorageNote') }}</span>
    <nav :aria-label="t('footerLinks')">
      <a href="/?legal=privacy" hreflang="en">{{ t('privacyPolicy') }}</a>
      <a href="/?legal=privacy#collection" hreflang="en">{{ t('collectionNotice') }}</a>
      <a href="/?legal=terms" hreflang="en">{{ t('termsOfUse') }}</a>
      <a href="https://github.com/KevinTheSome/SpellFixer" aria-label="SpellFixer on GitHub" rel="noreferrer">
        <svg width="24" height="24" aria-hidden="true"><use href="/icons.svg#github-icon" /></svg>
      </a>
    </nav>
  </footer>
</template>

<style src="./styles/app.css"></style>
