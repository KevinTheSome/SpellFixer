<script setup lang="ts">
import { ref, watch } from 'vue'
import { useSpellingApp } from '../appContext'

const { t, langName, locale, speech } = useSpellingApp()
const { offer, closeOffer, models } = speech
const { download, issue, lastReady } = models
const dialog = ref<HTMLDialogElement>()
const size = (bytes: number) => new Intl.NumberFormat(locale.value, {
  style: 'unit', unit: 'megabyte', maximumFractionDigits: 2,
}).format(bytes / 1_000_000)

watch(offer, value => {
  if (value && !dialog.value?.open) dialog.value?.showModal()
  if (!value && dialog.value?.open) dialog.value.close()
}, { flush: 'post' })
</script>

<template>
  <dialog ref="dialog" class="panel speech-dialog" aria-labelledby="speech-download-title" @cancel.prevent="closeOffer(false)">
    <template v-if="offer">
      <h2 id="speech-download-title">{{ t('speechDownload') }} · {{ langName(offer.locale) }}</h2>
      <p v-if="offer.bytes !== undefined"><strong>{{ size(offer.bytes) }}</strong></p>
      <p>{{ t('speechDownloadNote') }}</p>
      <div class="speech-actions">
        <button type="button" class="small" :disabled="offer.bytes === undefined" @click="closeOffer(true)">{{ t('speechDownload') }}</button>
        <button type="button" class="small secondary" autofocus @click="closeOffer(false)">{{ t(offer.fromSettings ? 'speechCancel' : 'speechUseDevice') }}</button>
      </div>
    </template>
  </dialog>
  <section v-if="download" class="panel shell-notice speech-download" :aria-label="t('speechDownload')">
    <p role="status">{{ t(download.total && download.bytes < download.total ? 'speechDownloading' : 'speechChecking') }} · {{ langName(download.locale) }}</p>
    <progress :value="download.total && download.bytes < download.total ? download.bytes : undefined" :max="download.total || 1" :aria-label="t('speechDownload')" />
    <span v-if="download.total">{{ size(download.bytes) }} / {{ size(download.total) }}</span>
    <button class="small secondary" type="button" @click="models.cancelDownload()">{{ t('speechCancel') }}</button>
  </section>
  <p v-else-if="issue" class="shell-notice err" role="status">{{ t(issue.message) }}</p>
  <p v-else-if="lastReady" class="shell-notice muted" role="status">{{ langName(lastReady) }} · {{ t('speechReadyNote') }}</p>
</template>

<style scoped>
.speech-dialog { box-sizing:border-box; width:min(440px, calc(100% - 32px)); max-height:calc(100% - 32px); margin:auto; color:var(--text); background:var(--surface, var(--bg)); }
.speech-dialog::backdrop { background:rgb(0 0 0 / 55%); }
.speech-dialog p { margin:12px 0; }
.speech-actions, .speech-download { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.speech-download p { flex-basis:100%; margin:0; }
.speech-download progress { max-width:100%; accent-color:var(--accent); }
.small { min-height:44px; }
</style>
