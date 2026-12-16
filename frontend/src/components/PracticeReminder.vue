<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { api } from '../api'
import { useSpellingApp } from '../appContext'

const { t } = useSpellingApp()
const canSubscribe = import.meta.env.PROD && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const settings = ref<Awaited<ReturnType<typeof api.practiceReminder>>>()
const time = ref('19:00')
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
const busy = ref(false)
const message = ref<Parameters<typeof t>[0]>()
const error = ref('')
const session = api.getToken()

async function load() {
  busy.value = true
  error.value = ''
  try {
    settings.value = await api.practiceReminder()
    time.value = settings.value.time ?? '19:00'
  } catch {
    error.value = t('reminderError')
  } finally {
    busy.value = false
  }
}

onMounted(load)

async function save() {
  const key = settings.value?.publicKey
  if (!canSubscribe || !key || busy.value || !time.value) return
  busy.value = true
  error.value = ''
  message.value = undefined
  try {
    if (await Notification.requestPermission() !== 'granted') {
      error.value = t('reminderPermission')
      return
    }
    const registration = await navigator.serviceWorker.register('/service-worker.js')
    await navigator.serviceWorker.ready
    const subscription = await registration.pushManager.getSubscription()
      ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    if (session !== api.getToken()) return
    await api.saveReminder(time.value, timezone, subscription.toJSON())
    settings.value = { publicKey: key, time: time.value, timezone }
    message.value = 'reminderSaved'
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : t('reminderError')
  } finally {
    busy.value = false
  }
}

async function disable() {
  if (!settings.value || busy.value || session !== api.getToken()) return
  busy.value = true
  error.value = ''
  message.value = undefined
  try {
    await api.deleteReminder()
    settings.value = { ...settings.value, time: null, timezone: null }
    message.value = 'reminderOff'
  } catch {
    error.value = t('reminderError')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="panel" :aria-busy="busy">
    <h3>{{ t('practiceReminder') }}</h3>
    <p v-if="!settings && busy" role="status">{{ t('reminderLoading') }}</p>
    <button v-else-if="!settings" class="small" type="button" @click="load">{{ t('reminderRetry') }}</button>
    <template v-else>
      <p v-if="settings.time">{{ settings.time }} · {{ settings.timezone }}</p>
      <p v-if="!settings.publicKey">{{ t('reminderUnavailable') }}</p>
      <p v-else-if="!canSubscribe">{{ t('reminderUnsupported') }}</p>
      <form v-else class="reminder-form" @submit.prevent="save">
        <p>{{ t('reminderNote') }}</p>
        <p>{{ t('reminderPrivacyNote') }} <a href="/?legal=privacy#collection" hreflang="en">{{ t('collectionNotice') }}</a></p>
        <label>{{ t('reminderTime') }} <input v-model="time" type="time" class="add-input" required :disabled="busy" /></label>
        <button class="small" type="submit" :disabled="busy">{{ t('reminderSave') }}</button>
      </form>
      <button v-if="settings.time" class="small secondary" type="button" :disabled="busy" @click="disable">{{ t('reminderDisable') }}</button>
    </template>
    <p v-if="message" role="status">{{ t(message) }}</p>
    <p v-if="error" class="err" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.reminder-form { display: grid; justify-items: start; gap: 8px; margin: 8px 0; }
.reminder-form input { font-size: 16px; }
.reminder-form input, .panel button { min-height: 44px; }
</style>
