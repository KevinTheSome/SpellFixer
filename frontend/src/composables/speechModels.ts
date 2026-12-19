import { ref } from 'vue'
import { speechStore } from '../speechStore'

export const speechLocales = ['en', 'de', 'es'] as const
export type SpeechLocale = typeof speechLocales[number]
export const speechSamples = { en: 'beautiful', de: 'Straße', es: 'mañana' }
type Asset = { path: string; bytes: number; sha256: string }
type Manifest = { version: string; shared: Asset[]; models: Record<SpeechLocale, Asset[]> }
type Audio = { samples: Float32Array; sampleRate: number }
type InstallIssue = 'speechDownloadFailed' | 'speechOffline' | 'speechStorage'
type WorkerClient = { worker: Worker; url: string; pending: Map<number, (audio?: Audio) => void> }

const storageLock = 'spellfixer-speech'
const marker = (locale: SpeechLocale) => `/speech/installed/${locale}`
const urlFor = (manifest: Manifest, path: string) => `/speech/${manifest.version}/${path}`
const assetsFor = (manifest: Manifest, locale: SpeechLocale) => [...manifest.shared, ...manifest.models[locale]]
export function speechSupported() {
  if (!window.isSecureContext || !window.crypto?.subtle || !window.indexedDB ||
      typeof window.Worker !== 'function' || typeof window.AudioContext !== 'function' ||
      typeof window.WebAssembly !== 'object' || typeof window.BigInt !== 'function' ||
      typeof window.fetch !== 'function' || typeof window.ReadableStream !== 'function' ||
      typeof AbortSignal.timeout !== 'function' || typeof AbortSignal.prototype.throwIfAborted !== 'function' ||
      typeof window.HTMLDialogElement?.prototype.showModal !== 'function') return false
  try {
    // The upstream model loader uses the raw DEFLATE format, which arrived after DecompressionStream.
    new DecompressionStream('deflate-raw')
    return true
  } catch { return false }
}

async function within<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted()
  let abort!: () => void
  try {
    return await Promise.race([promise, new Promise<never>((_, reject) => {
      abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort, { once: true })
    })])
  } finally {
    signal.removeEventListener('abort', abort)
  }
}

function validManifest(value: Manifest | null): value is Manifest {
  const validAsset = ({ path, bytes, sha256 }: Asset) => /^(?:(?:en|de|es)\/)?[\w-]+(?:\.[\w-]+)+$/.test(path) &&
    Number.isSafeInteger(bytes) && bytes > 0 && bytes <= 32_000_000 && /^[a-f0-9]{64}$/.test(sha256)
  return Boolean(value && /^[a-f0-9]{20}$/.test(value.version) && Array.isArray(value.shared) &&
    value.shared.some(asset => asset.path === 'worker.js') && value.shared.every(validAsset) &&
    speechLocales.every(locale => Array.isArray(value.models?.[locale]) && value.models[locale].length > 0 &&
      value.models[locale].every(asset => asset.path.startsWith(`${locale}/`) && validAsset(asset))))
}

async function verify(bytes: ArrayBuffer, asset: Asset) {
  if (bytes.byteLength !== asset.bytes) throw new Error('Incomplete speech asset')
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const hex = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('')
  if (hex !== asset.sha256) throw new Error('Invalid speech asset')
}

async function fetchAsset(url: string, asset: Asset, signal: AbortSignal, progress: (bytes: number) => void) {
  const response = await fetch(`${url}?download=1`, { signal, cache: 'no-store', credentials: 'omit', redirect: 'error' })
  if (!response.ok || !response.body) throw new Error('Speech download failed')
  const reader = response.body.getReader()
  const bytes = new Uint8Array(asset.bytes)
  let received = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      bytes.set(value, received)
      received += value.length
      progress(received)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  if (received !== bytes.length) throw new Error('Incomplete speech download')
  await verify(bytes.buffer, asset)
  return bytes.buffer
}

export function useSpeechModels() {
  const manifest = ref<Manifest>()
  const installed = ref<Partial<Record<SpeechLocale, Manifest>>>({})
  const download = ref<{ locale: SpeechLocale; bytes: number; total: number }>()
  const issue = ref<{ locale: SpeechLocale; message: InstallIssue }>()
  const lastReady = ref<SpeechLocale>()
  const removing = ref(false)
  const workerClients = new Map<string, Promise<WorkerClient>>()
  let requestId = 0
  let controller: AbortController | undefined

  function changeStorage<T>(action: () => Promise<T>, signal?: AbortSignal) {
    // Identical pinned files are safe to write twice; serialize installs/removals when locks are available.
    return navigator.locks ? navigator.locks.request(storageLock, { signal }, action) : action()
  }

  async function installedManifest(locale: SpeechLocale) {
    try {
      const value = await speechStore.get<Manifest>(marker(locale)) ?? null
      return validManifest(value) ? value : undefined
    } catch { return undefined }
  }

  async function prune(removed: SpeechLocale, keep?: string) {
    const active = await Promise.all(speechLocales.map(installedManifest))
    for (const path of await speechStore.keys()) {
      if (typeof path !== 'string') continue
      const match = /^\/speech\/([a-f0-9]{20})\/(?:(en|de|es)\/)?/.exec(path)
      if (!match) continue
      const [, version, language] = match
      if (version === keep) continue
      if (language === removed || !active.some(model => model?.version === version)) {
        await speechStore.delete(path)
        closeWorker(version)
      }
    }
  }

  function closeWorker(version: string) {
    const client = workerClients.get(version)
    if (!client) return
    workerClients.delete(version)
    void client.then(({ worker, url, pending }) => {
      worker.terminate()
      URL.revokeObjectURL(url)
      for (const complete of pending.values()) complete()
    }).catch(() => {})
  }

  async function createWorker(model: Manifest): Promise<WorkerClient> {
    const entry = model.shared.find(asset => asset.path === 'worker.js')
    const bytes = await speechStore.get<ArrayBuffer>(urlFor(model, 'worker.js'))
    if (!entry || !bytes) throw new Error('Speech worker missing')
    await verify(bytes, entry)
    // Load straight from the cache: WebKit can fail even cached URL worker loads when offline.
    const url = URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' }))
    try {
      const worker = new Worker(url)
      const pending = new Map<number, (audio?: Audio) => void>()
      worker.onmessage = ({ data }) => {
        URL.revokeObjectURL(url)
        pending.get(data.id)?.(data.samples ? data : undefined)
      }
      worker.onerror = () => closeWorker(model.version)
      return { worker, url, pending }
    } catch (error) {
      URL.revokeObjectURL(url)
      throw error
    }
  }

  async function render(model: Manifest, locale: SpeechLocale, text: string, signal = AbortSignal.timeout(6000)) {
    signal.throwIfAborted()
    let client = workerClients.get(model.version)
    if (!client) {
      client = createWorker(model)
      workerClients.set(model.version, client)
      client.catch(() => {
        if (workerClients.get(model.version) === client) workerClients.delete(model.version)
      })
    }
    const id = ++requestId
    let active: WorkerClient | undefined
    try {
      active = await within(client, signal)
      const { pending, worker } = active
      const audio = await within(new Promise<Audio>((resolve, reject) => {
        pending.set(id, audio => audio ? resolve(audio) : reject(new Error('Speech worker failed')))
        worker.postMessage({ id, base: urlFor(model, ''), locale, text })
      }), signal)
      return audio
    } catch (error) {
      if (signal.aborted) closeWorker(model.version)
      throw error
    } finally {
      active?.pending.delete(id)
    }
  }

  async function restore() {
    if (!speechSupported()) return
    await Promise.all([
      fetch('/speech/manifest.json', { cache: 'no-cache', signal: AbortSignal.timeout(5000) })
        .then(response => response.ok ? response.json() : null)
        .then(value => { if (validManifest(value)) manifest.value = value })
        .catch(() => {}),
      Promise.all(speechLocales.map(async locale => {
        const value = await installedManifest(locale)
        if (!value) return
        const assets = await Promise.all(assetsFor(value, locale).map(asset => speechStore.has(urlFor(value, asset.path))))
        if (assets.every(Boolean)) installed.value[locale] = value
      })).catch(() => {}),
    ])
  }

  async function bytesNeeded(locale: SpeechLocale) {
    const model = manifest.value
    if (!model) return 0
    const files = assetsFor(model, locale)
    try {
      const entries = await Promise.all(files.map(asset => speechStore.has(urlFor(model, asset.path))))
      return files.reduce((total, asset, index) => total + (entries[index] ? 0 : asset.bytes), 0)
    } catch {
      return files.reduce((total, asset) => total + asset.bytes, 0)
    }
  }

  async function install(locale: SpeechLocale) {
    const model = manifest.value
    if (!model || controller || removing.value) return
    controller = new AbortController()
    const { signal } = controller
    const timeout = window.setTimeout(() => controller?.abort(new DOMException('Speech download timed out', 'TimeoutError')), 300_000)
    issue.value = undefined
    lastReady.value = undefined
    download.value = { locale, bytes: 0, total: 0 }
    try {
      await changeStorage(async () => {
        const progress = download.value!
        const total = await bytesNeeded(locale)
        progress.total = total
        if (total && !navigator.onLine) { issue.value = { locale, message: 'speechOffline' }; return }
        const storage = await navigator.storage?.estimate?.().catch(() => undefined)
        if (storage?.quota !== undefined && storage.usage !== undefined && total > storage.quota - storage.usage) {
          issue.value = { locale, message: 'speechStorage' }
          return
        }
        for (const asset of assetsFor(model, locale)) {
          signal.throwIfAborted()
          const url = urlFor(model, asset.path)
          const cached = await speechStore.get<ArrayBuffer>(url)
          if (cached) {
            try { await verify(cached, asset); continue }
            catch { await speechStore.delete(url); progress.total += asset.bytes }
          }
          const start = progress.bytes
          const bytes = await fetchAsset(url, asset, signal, received => { progress.bytes = start + received })
          signal.throwIfAborted()
          await speechStore.put(url, bytes)
        }
        const initSignal = AbortSignal.timeout(15000)
        try {
          // Keep the installed version active until its replacement actually synthesizes.
          await within(render(model, locale, speechSamples[locale], initSignal), signal)
        } catch (error) {
          if (signal.aborted) closeWorker(model.version)
          throw error
        }
        signal.throwIfAborted()
        // A Vue proxy isn't structured-cloneable.
        await speechStore.put(marker(locale), JSON.parse(JSON.stringify(model)))
        installed.value[locale] = model
        lastReady.value = locale
        await prune(locale, model.version).catch(() => {})
      }, signal)
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        issue.value = { locale, message: error instanceof DOMException && error.name === 'QuotaExceededError'
          ? 'speechStorage' : !navigator.onLine ? 'speechOffline' : 'speechDownloadFailed' }
      }
    } finally {
      clearTimeout(timeout)
      controller = undefined
      download.value = undefined
    }
  }

  async function remove(locale?: SpeechLocale) {
    if (download.value || removing.value) return
    removing.value = true
    lastReady.value = undefined
    try {
      await changeStorage(async () => {
        if (!locale) {
          await speechStore.clear()
          installed.value = {}
          for (const version of workerClients.keys()) closeWorker(version)
          return
        }
        await speechStore.delete(marker(locale))
        delete installed.value[locale]
        await prune(locale)
      })
    } catch {
      issue.value = { locale: locale ?? 'en', message: 'speechStorage' }
    } finally {
      removing.value = false
    }
  }

  return {
    manifest, installed, download, issue, lastReady, removing, restore, bytesNeeded, install, remove, render,
    cancelDownload: () => controller?.abort(),
  }
}
