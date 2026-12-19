import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const output = fileURLToPath(new URL('../public/speech', import.meta.url))
if (process.env.SPELLFIXER_SANO_TTS !== '1') {
  await rm(output, { recursive: true, force: true })
  process.exit(0)
}

const upstream = 'https://huggingface.co/ampixa/sanoTTS/resolve/31d020e2232c142360cfd30ee3cf52b1e045ec81/web/voices'
const packageUrl = 'https://registry.npmjs.org/sanotts-web/-/sanotts-web-0.4.0.tgz'
const packageDigest = 'dmy9Wj+tHgPumSGTkdpZKwKlik3jVSEC9M9WwdLPR3sW2ycYSDuSQLqUh9060GOJtogDS9mZWXYCSVQ4FnAUBA=='
const licenseUrl = 'https://raw.githubusercontent.com/ampixa/sanoTTS/623627d0c99db8b8ecdaa3ba552830a1e138942d/LICENSE'
const runtimeNames = [
  'snt_g2p_piper18.js', 'snt_g2p_piper18.wasm', 'snt_g2p_piper18.data',
  'nano_piper_voice.js', 'nano_dsp.js', 'nano_front.js', 'piper_front.js',
]
// Order matches the asset filenames below. Digests are from the pinned voice cards.
const voices = {
  en: ['hfc-nano', 'cfa5d45a3748e375970fcf491db6100cf822c3dc3f31c84931b99a787f9ffa5d', [
    '17e20c047a8856852916b3f9c1685ec79713f452aacd38722d22f102a9ec6c72',
    'd38dba8a54e9b8d28c7eaeeded594dab41862beb1e0355d1c50c3f915539e247',
    'c5e6e753acafd59c1524deed77938ad44edad7e51766a0c176af81908cccf07b',
    '0a381ef4e994129b1b6fa0ed931975baef8233099254bcda95d2a6921a47331d',
    '4cb667204839513e03949dbd25e64192cf02573d0f585eb4fee5aa9bbac91a70',
  ]],
  de: ['german-nano', '3ecdfc28ef691449475cb05780197bd3ac79a299e92d47359a11075916dbdb46', [
    '21be2b40c47489e1d4edd353f5da2994585f68ea642b341b5a5fe5b665e9f33c',
    '33a0ef1676b94cc4a75f0f129058d16767378dc977d82642e23c1b145b8f0d48',
    '5758d1c667f048534fc25628367542eb027a32c9ac5f287a7ada1f1f1c4dc4ef',
    '0952a981910f7da26a3af93d06737c440e6340d2c82e47881166bba81756feab',
    '2ade2f85a9c8559bcfefdd5e9e69aa2588720de308056de916f7a9c139cc6c02',
  ]],
  es: ['spanish-nano', 'd184bd5e6c2bdd5160c3d7e50b593475a205639ba655777d346bd56e5d282664', [
    'b1e0e5113782373bb5e8b9f2d889dc450d14d7e5cf4cee3c85c3eb15f27a3483',
    '6b42ea504266c549d5720d01260bb11f50d465db3ddcadd6d09db58fb93cd09f',
    '94544dea918f2453947616dca571fb6d0782ab84643d325a9738435a7d0e7d8b',
    'e29cec1a4f5110e0fb3bfe5764f14ed477e76ee4fc5ab81e75b258ea80558066',
    'd8866d370ff1e36edb5d50490268a0d324cbe8420d38f40ce9c2c18058544ac1',
  ]],
}
const voiceNames = ['meta.json', 'front_q8.bin', 'nano_q8_meta.h', 'dsp_decoder.npz', 'piper-phoneme-config.json']
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

async function download(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(60000) })
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`)
      return Buffer.from(await response.arrayBuffer())
    } catch (error) {
      if (attempt === 3) throw error
    }
  }
}

async function verifiedDownload(url, digest) {
  const bytes = await download(url)
  if (sha256(bytes) !== digest) throw new Error(`Unexpected asset digest: ${url}`)
  return bytes
}

const temp = await mkdtemp(join(tmpdir(), 'spellfixer-speech-'))
try {
  const archive = await download(packageUrl)
  if (createHash('sha512').update(archive).digest('base64') !== packageDigest) throw new Error('Unexpected sanoTTS package digest')
  await writeFile(join(temp, 'package.tgz'), archive)
  execFileSync('tar', ['-xzf', join(temp, 'package.tgz'), '-C', temp, ...runtimeNames.map(name => `package/dist/${name}`)])

  const assets = new Map()
  function add(path, bytes) {
    assets.set(path, bytes)
    return { path, bytes: bytes.length, sha256: sha256(bytes) }
  }
  const runtime = join(temp, 'package/dist')
  const entry = join(runtime, 'worker-entry.js')
  await writeFile(entry, await readFile(new URL('./speech-worker.js', import.meta.url)))
  await writeFile(join(runtime, 'speechStore.ts'), await readFile(new URL('../src/speechStore.ts', import.meta.url)))
  const bundle = await Bun.build({ entrypoints: [entry], format: 'iife', target: 'browser' })
  if (!bundle.success || bundle.outputs.length !== 1) throw new Error('Could not bundle the speech worker')
  // Keep the upstream Emscripten factory as a classic script alongside the bundled modules.
  const worker = Buffer.concat([
    await readFile(join(runtime, 'snt_g2p_piper18.js')),
    Buffer.from('\n;\n'),
    Buffer.from(await bundle.outputs[0].arrayBuffer()),
  ])
  const shared = [add('worker.js', worker)]
  for (const name of ['snt_g2p_piper18.wasm', 'snt_g2p_piper18.data']) {
    shared.push(add(name, await readFile(join(runtime, name))))
  }
  const models = {}
  const notices = new Map([
    ['GPL-3.0.txt', await verifiedDownload(licenseUrl, '8ceb4b9ee5adedde47b31e975c1d90c73ad27b6b165a1dcd80c7c545eb65b903')],
  ])
  await Promise.all(Object.entries(voices).map(async ([locale, [voice, cardDigest, digests]]) => {
    models[locale] = await Promise.all(voiceNames.map(async (name, index) =>
      add(`${locale}/${name}`, await verifiedDownload(`${upstream}/${voice}/${name}`, digests[index])),
    ))
    notices.set(`voice-${locale}.txt`, await verifiedDownload(`${upstream}/${voice}/README.md`, cardDigest))
  }))
  const manifest = { shared, models: { en: models.en, de: models.de, es: models.es } }
  const version = sha256(JSON.stringify(manifest)).slice(0, 20)
  await rm(output, { recursive: true, force: true })
  for (const [path, bytes] of assets) {
    const destination = join(output, version, path)
    await mkdir(dirname(destination), { recursive: true })
    await writeFile(destination, bytes)
  }
  for (const [name, bytes] of notices) await writeFile(join(output, name), bytes)
  await writeFile(join(output, 'manifest.json'), JSON.stringify({ version, ...manifest }))
  console.log(`Prepared sanoTTS ${version} (${[...assets.values()].reduce((sum, file) => sum + file.length, 0)} bytes across three voices)`)
} finally {
  await rm(temp, { recursive: true, force: true })
}
