import { onMounted, ref, type Ref } from 'vue'
import type { LearningWord } from '../learning'
import { speechLocales, speechSamples, speechSupported, useSpeechModels, type SpeechLocale } from './speechModels'

const preferenceKey = 'st-device-voice'

export function useAudio(current: Ref<string>, currentWord: Ref<LearningWord>) {
  const models = useSpeechModels()
  const compatible = speechSupported()
  const deviceVoice = ref(localStorage.getItem(preferenceKey) === '1')
  const speechError = ref<'speechTap' | 'speechUnavailable'>()
  const offer = ref<{ locale: SpeechLocale; bytes?: number; fromSettings: boolean }>()
  const failed = ref(new Set<SpeechLocale>())
  let context: AudioContext | undefined
  let source: AudioBufferSourceNode | undefined
  let nativeTimer: number | undefined
  let sequence = 0
  let requestedWord: { text: string; language: string } | undefined

  function stopSpeech() {
    sequence++
    clearTimeout(nativeTimer)
    if (source) {
      source.stop()
      source.disconnect()
      source = undefined
    }
    window.speechSynthesis?.cancel()
    speechError.value = undefined
    models.lastReady.value = undefined
  }

  function browserSpeak(text: string, language: string, request: number) {
    if (sequence !== request) return
    function unavailable(blocked = false) {
      if (sequence !== request) return
      clearTimeout(nativeTimer)
      window.speechSynthesis?.cancel()
      speechError.value = blocked ? 'speechTap' : 'speechUnavailable'
    }
    try {
      const synth = window.speechSynthesis
      const voices = synth.getVoices()
      const matches = voices.filter(voice => voice.lang.toLowerCase().split('-')[0] === language.toLowerCase().split('-')[0])
      const voice = matches.find(voice => voice.localService) ?? matches[0]
      if (!voice && voices.length) { unavailable(); return }
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = voice?.lang || language
      if (voice) utterance.voice = voice
      utterance.rate = 0.8
      utterance.onstart = utterance.onend = () => { if (sequence === request) clearTimeout(nativeTimer) }
      utterance.onerror = event => {
        if (event.error !== 'canceled' && event.error !== 'interrupted') unavailable(event.error === 'not-allowed')
      }
      nativeTimer = window.setTimeout(() => unavailable(), 3500)
      synth.speak(utterance)
      synth.resume()
    } catch { unavailable() }
  }

  async function askDownload(locale: SpeechLocale, fromSettings = true) {
    const request = { locale, fromSettings }
    offer.value = request
    const active = offer.value
    const bytes = await models.bytesNeeded(locale)
    if (offer.value === active) offer.value.bytes = bytes
  }

  async function speak(automatic = false, word = current.value, wordLocale = currentWord.value.locale, testModel = false) {
    stopSpeech()
    const text = word?.trim()
    if (!text) return
    const request = sequence
    const locale = speechLocales.find(lang => lang === wordLocale.toLowerCase().split('-')[0])
    const model = locale && models.installed.value[locale]
    if ((!deviceVoice.value || testModel) && locale && model && !failed.value.has(locale) && text.length <= 200) {
      try {
        context ??= new AudioContext()
        if (context.state !== 'running') {
          // Resume from the click handler before awaiting the worker.
          const resume = context.resume()
          await Promise.race([resume, new Promise(resolve => setTimeout(resolve, 750))])
        }
        if (sequence !== request) return
        if (context.state !== 'running') {
          browserSpeak(text, wordLocale, request)
          return
        }
        const { samples, sampleRate } = await models.render(model, locale, text)
        if (sequence !== request) return
        if (context.state !== 'running') throw new Error('Audio playback suspended')
        const audio = context.createBuffer(1, samples.length, sampleRate)
        audio.getChannelData(0).set(samples)
        const node = context.createBufferSource()
        node.buffer = audio
        node.connect(context.destination)
        source = node
        node.onended = () => {
          node.disconnect()
          if (source === node) source = undefined
        }
        node.start()
        return
      } catch {
        if (sequence !== request) return
        failed.value.add(locale)
      }
    }
    if (!automatic && !deviceVoice.value && compatible && locale && !model && models.manifest.value &&
        !models.download.value && window.navigator.onLine && models.issue.value?.locale !== locale) {
      requestedWord = { text, language: wordLocale }
      void askDownload(locale, false)
      return
    }
    browserSpeak(text, wordLocale, request)
  }

  function preferDevice(value: boolean) {
    stopSpeech()
    deviceVoice.value = value
    try { localStorage.setItem(preferenceKey, value ? '1' : '0') } catch {}
  }

  function closeOffer(accept: boolean) {
    const pending = offer.value
    const word = requestedWord
    offer.value = undefined
    requestedWord = undefined
    if (!pending) return
    if (accept) {
      failed.value.delete(pending.locale)
      if (deviceVoice.value) preferDevice(false)
      void models.install(pending.locale)
    } else if (!pending.fromSettings) preferDevice(true)
    if (!pending.fromSettings && word) browserSpeak(word.text, word.language, sequence)
  }

  async function removeVoice(locale?: SpeechLocale) {
    stopSpeech()
    if (locale) failed.value.delete(locale)
    else failed.value.clear()
    await models.remove(locale)
  }

  onMounted(() => {
    if (compatible) void models.restore()
    window.speechSynthesis?.getVoices()
  })

  return {
    speak, stopSpeech, speechError, compatible, deviceVoice, offer, askDownload, closeOffer, failed,
    preferDevice, removeVoice, models,
    testVoice: (locale: SpeechLocale) => {
      failed.value.delete(locale)
      void speak(true, speechSamples[locale], locale, true)
    },
  }
}
