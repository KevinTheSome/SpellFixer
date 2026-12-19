<script setup lang="ts">
import { ref, watch } from 'vue'
import { api, ApiError } from '../api'
import { useSpellingApp } from '../appContext'

const { t, langName, contentLocale, spellingLocale, wordSaving, wordMessage, wordError, resetting, saveWord } = useSpellingApp()
const language = ref(contentLocale.value)
const typed = ref('')
const corrected = ref('')
const suggestions = ref<string[]>([])
const searching = ref(false)
const notice = ref<Parameters<typeof t>[0]>()

watch([typed, language], () => {
  suggestions.value = []
  corrected.value = ''
  notice.value = undefined
  wordMessage.value = ''
  wordError.value = ''
}, { flush: 'sync' })

async function suggest() {
  const original = typed.value
  const word = original.trim()
  if (!/^\p{L}[\p{L}\p{M}’'-]*$/u.test(word)) {
    notice.value = 'misspellSingle'
    return
  }
  searching.value = true
  suggestions.value = []
  notice.value = undefined
  wordMessage.value = ''
  wordError.value = ''
  try {
    const result = await api.spellingSuggestions(word, language.value)
    if (typed.value!==original) return
    suggestions.value = result.suggestions
    if (result.correct) {
      if (!corrected.value) corrected.value = word
      notice.value = 'misspellKnown'
    } else if (!result.suggestions.length) {
      notice.value = 'misspellNone'
    }
  } catch (error) {
    if (typed.value===original) notice.value = error instanceof ApiError && error.retryAt ? 'misspellThrottled' : 'misspellUnavailable'
  } finally {
    searching.value = false
  }
}

async function save() {
  const selectedLanguage=language.value
  if (!await saveWord(corrected.value, selectedLanguage, true, true)) return
  spellingLocale.value=selectedLanguage
  typed.value = ''
  corrected.value = ''
  wordMessage.value = t('wordSaved')
}
</script>

<template>
  <div class="misspell-editor" :aria-busy="searching || wordSaving">
    <p class="muted">{{ t('misspellIntro') }}</p>
    <p class="collection-note">{{ t('suggestionPrivacyNote') }}
      <a href="/?legal=privacy#collection" hreflang="en" target="_blank" rel="noopener">{{ t('collectionNotice') }}</a>
    </p>
    <form class="misspell-form" @submit.prevent="suggest">
      <label>{{ t('customLanguage') }}
        <select v-model="language" class="add-input" :disabled="searching || wordSaving">
          <option v-for="lang in ['en','de','es']" :key="lang" :value="lang">{{ langName(lang) }}</option>
        </select>
      </label>
      <label>{{ t('misspellTyped') }}
        <input v-model="typed" class="add-input" :lang="language" maxlength="50" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" :disabled="searching || wordSaving" required />
      </label>
      <button class="small secondary" type="submit" :disabled="searching || wordSaving">{{ t(searching ? 'misspellSearching' : 'misspellFind') }}</button>
    </form>
    <p v-if="notice" class="muted" role="status">{{ t(notice) }}</p>
    <div v-if="suggestions.length" class="suggestions" role="group" :aria-label="t('misspellSuggestions')">
      <button v-for="word in suggestions" :key="word" class="small secondary" type="button" :lang="language"
        :aria-pressed="corrected===word" :disabled="wordSaving" @click="corrected=word">{{ word }}</button>
    </div>
    <form class="misspell-form" @submit.prevent="save">
      <label>{{ t('misspellCorrected') }}
        <input v-model="corrected" class="add-input" :lang="language" maxlength="50" autocomplete="off" :disabled="wordSaving" required />
      </label>
      <button class="small" type="submit" :disabled="!corrected.trim() || wordSaving || resetting">{{ t('misspellSave') }}</button>
    </form>
    <p v-if="wordError" class="err" role="alert">{{ wordError }}</p>
    <p v-if="wordMessage" class="muted" role="status">{{ wordMessage }}</p>
  </div>
</template>

<style scoped>
.misspell-editor { display: grid; gap: 12px; padding-block: 4px 16px; border-bottom: 1px solid var(--border); }
.misspell-form, .suggestions { display: flex; flex-wrap: wrap; align-items: end; gap: 8px; }
.misspell-form label { display: grid; gap: 4px; max-width: 100%; }
.misspell-form input, .misspell-form select { box-sizing: border-box; min-width: 0; max-width: 100%; font-size: 16px; }
.misspell-form button, .suggestions button { min-height: 44px; }
.suggestions button[aria-pressed="true"] { border-color: var(--accent); color: var(--accent); }
</style>
