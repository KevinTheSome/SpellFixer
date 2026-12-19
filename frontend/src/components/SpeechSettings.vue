<script setup lang="ts">
import { useSpellingApp } from '../appContext'
import { speechLocales } from '../composables/speechModels'

const { speech, speechError, t, langName, locale } = useSpellingApp()
const { compatible, models, deviceVoice, preferDevice, askDownload, removeVoice, testVoice, failed } = speech
const { installed, manifest, download, issue, removing } = models

function storageUsed() {
  const assets = new Map<string, number>()
  for (const language of speechLocales) {
    const model = installed.value[language]
    if (!model) continue
    for (const asset of [...model.shared, ...model.models[language]]) assets.set(`${model.version}/${asset.path}`, asset.bytes)
  }
  return new Intl.NumberFormat(locale.value, { style:'unit', unit:'megabyte', maximumFractionDigits:2 })
    .format([...assets.values()].reduce((sum, bytes) => sum + bytes, 0) / 1_000_000)
}
</script>

<template>
  <section class="panel speech-settings">
    <h3>{{ t('speechSettings') }}</h3>
    <p v-if="!compatible">{{ t('speechUnsupported') }}</p>
    <p v-else-if="!manifest && !Object.keys(installed).length">{{ t('speechNotOffered') }}</p>
    <template v-else>
      <label class="speech-preference">
        <input type="checkbox" :checked="deviceVoice" @change="preferDevice(($event.target as HTMLInputElement).checked)">
        {{ t('speechAlwaysDevice') }}
      </label>
      <p class="muted">{{ t('speechStored') }}: {{ storageUsed() }}</p>
      <div v-for="language in speechLocales" :key="language" class="voice-row">
        <div><strong>{{ langName(language) }}</strong> · {{ t(failed.has(language) ? 'speechVoiceFailed' : installed[language] ? 'speechReady' : 'speechNotInstalled') }}</div>
        <div class="voice-actions">
          <button v-if="manifest && (installed[language]?.version !== manifest.version || failed.has(language))" type="button" class="small"
            :disabled="!!download || removing" @click="askDownload(language)">{{ t(issue?.locale === language || failed.has(language) ? 'retry' : installed[language] ? 'speechUpdate' : 'speechDownload') }}</button>
          <button v-if="installed[language]" type="button" class="small secondary" @click="testVoice(language)">{{ t('speechTest') }}</button>
          <button v-if="installed[language]" type="button" class="small secondary" :disabled="!!download || removing" @click="removeVoice(language)">{{ t('speechRemove') }}</button>
        </div>
      </div>
      <button type="button" class="small secondary" :disabled="!!download || removing" @click="removeVoice()">{{ t('speechRemoveAll') }}</button>
    </template>
    <p v-if="speechError" role="status">{{ t(speechError) }}</p>
  </section>
</template>

<style scoped>
.voice-row { padding-block:8px; border-top:1px solid var(--border); }
.voice-actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:6px; }
.speech-preference { display:flex; align-items:center; gap:8px; min-height:44px; }
.small { min-height:44px; }
</style>
