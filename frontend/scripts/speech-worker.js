import { loadPiperNanoVoice } from './nano_piper_voice.js'
import { speechStore } from './speechStore'

let runtime
const voices = new Map()

async function loadVoice(base, locale) {
  async function readAsset(name) {
    const bytes = await speechStore.get(base + name)
    if (!(bytes instanceof ArrayBuffer)) throw new Error('Voice asset missing')
    return bytes
  }
  if (!runtime) {
    runtime = Promise.all([readAsset('snt_g2p_piper18.wasm'), readAsset('snt_g2p_piper18.data')])
      .then(([wasmBinary, data]) => SaanoG2PPiper18({
        wasmBinary,
        getPreloadedPackage: () => data,
        print() {},
      }))
    runtime.catch(() => { runtime = undefined })
  }
  async function readFile(name) {
    if (!/^[\w.-]+$/.test(name) || name.startsWith('.')) throw new Error('Invalid voice filename')
    return new Uint8Array(await readAsset(`${locale}/${name}`))
  }
  const meta = JSON.parse(new TextDecoder().decode(await readFile('meta.json')))
  return loadPiperNanoVoice({ meta, readFile, g2p: await runtime })
}

onmessage = async ({ data: { id, base, locale, text } }) => {
  try {
    if (!['en', 'de', 'es'].includes(locale) || !text || text.length > 200) throw new Error('Invalid speech input')
    if (!/^\/speech\/[a-f0-9]{20}\/$/.test(base)) throw new Error('Invalid asset base')
    if (!voices.has(locale)) {
      const loading = loadVoice(base, locale)
      voices.set(locale, loading)
      loading.catch(() => voices.delete(locale))
    }
    const voice = await voices.get(locale)
    const samples = new Float32Array(voice.sampleRate * 6)
    let length = 0
    let audible = false
    for (const { samples: piece } of voice.stream(text, { lengthScale: 1.15 })) {
      if (length + piece.length > samples.length) throw new Error('Speech exceeds duration limit')
      for (const sample of piece) {
        if (!Number.isFinite(sample)) throw new Error('Invalid speech sample')
        if (Math.abs(sample) > 0.001) audible = true
      }
      samples.set(piece, length)
      length += piece.length
    }
    if (!audible) throw new Error('No speech generated')
    postMessage({ id, samples: samples.subarray(0, length), sampleRate: voice.sampleRate }, [samples.buffer])
  } catch {
    postMessage({ id })
  }
}
