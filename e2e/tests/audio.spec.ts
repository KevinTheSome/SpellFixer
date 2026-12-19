import { test, expect, type Page } from '@playwright/test';
import { collectSpeech, mockDeviceSpeech, waitForSpeech } from './speech-fixture';

const assets = /\/speech\/[a-f0-9]{20}\/.*\?download=1$/;
const speakButton = (page: Page) => page.getByRole('button', { name: 'Speak word', exact: true });

function countStoredAssets(page: Page) {
  return page.evaluate(() => new Promise<number>((resolve, reject) => {
    const open = indexedDB.open('spellfixer-speech');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const count = db.transaction('files').objectStore('files').count();
      count.onsuccess = () => { resolve(count.result); db.close(); };
      count.onerror = () => { reject(count.error); db.close(); };
    };
  }));
}

async function settings(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  return page.locator('.speech-settings');
}

async function downloadVoice(page: Page, row: ReturnType<Page['locator']>) {
  await row.getByRole('button', { name: /Download voice|Try again|Update voice/ }).click();
  const consent = page.getByRole('dialog');
  await expect(consent).toContainText('may take a few minutes');
  await expect(consent).toContainText(/[\d.]+ MB/);
  await consent.getByRole('button', { name: 'Download voice' }).click();
}

test('unsupported device uses native speech and the recordings endpoint is gone', async ({ page, request }) => {
  await mockDeviceSpeech(page, false);
  await page.addInitScript(() => { Object.defineProperty(window, 'WebAssembly', { value: undefined }); });
  const requested: string[] = [];
  page.on('request', req => requested.push(req.url()));
  await page.goto('/');
  const [spoken] = await Promise.all([waitForSpeech(page), speakButton(page).click()]);
  expect(spoken.locale).toBe('en');
  expect(requested.some(url => url.includes('/speech/') || url.includes('/api/audio/'))).toBe(false);
  expect((await request.get('http://localhost:3000/api/audio/en/beautiful')).status()).toBe(404);
});

test('a dictation test can be ended without a score when neither engine can play', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined });
    Object.defineProperty(window, 'WebAssembly', { value: undefined });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Test', exact: true }).click();
  await page.getByRole('button', { name: 'Start test' }).click();
  await expect(page.getByText('No voice could play this word.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'End test without a score' }).click();
  await expect(page.getByRole('button', { name: 'Start test' })).toBeVisible();
  await expect(page.getByText('No tests completed yet.')).toBeVisible();
});

test.describe('sanoTTS enabled', () => {
  test.beforeEach(async ({ request }) => {
    const response = await request.get('/speech/manifest.json');
    expect(response.ok() && response.headers()['content-type']?.includes('application/json'),
      'Build Docker with SPELLFIXER_SANO_TTS=1').toBe(true);
  });

  test('first Listen asks before downloading, and declining persists the device voice', async ({ page }) => {
    await mockDeviceSpeech(page, false);
    const downloads: string[] = [];
    page.on('request', req => { if (assets.test(req.url())) downloads.push(req.url()); });
    const manifest = page.waitForResponse('**/speech/manifest.json');
    await page.goto('/');
    await manifest;
    await speakButton(page).click();
    const consent = page.getByRole('dialog');
    await expect(consent).toContainText('may take a few minutes');
    expect(downloads).toEqual([]);
    await Promise.all([waitForSpeech(page), consent.getByRole('button', { name: 'Use device voice' }).click()]);
    await page.reload();
    await Promise.all([waitForSpeech(page), speakButton(page).click()]);
    await expect(consent).not.toBeVisible();
    expect(downloads).toEqual([]);
  });

  test('install verifies real voices, reuses shared files, plays offline after reload and removes assets', async ({ page, context, browserName }) => {
    test.setTimeout(60_000);
    await mockDeviceSpeech(page, false);
    const fallback = collectSpeech(page);
    await page.addInitScript(() => {
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        start.apply(this, args);
        const samples = this.buffer?.getChannelData(0);
        if (samples?.some(sample => Math.abs(sample) > 0.001)) console.debug('[sano playback] ' + samples.length);
      };
    });
    const downloaded: string[] = [];
    page.on('request', req => { if (assets.test(req.url())) downloaded.push(req.url()); });
    await page.goto('/');
    let panel = await settings(page);
    for (const language of ['English', 'German', 'Spanish']) {
      const row = panel.locator('.voice-row').filter({ hasText: language });
      await downloadVoice(page, row);
      await expect(row).toContainText('Ready', { timeout: 15_000 });
      const playback = page.waitForEvent('console', { predicate: message => message.text().startsWith('[sano playback]'), timeout: 10_000 });
      await row.getByRole('button', { name: 'Test voice' }).click();
      await playback;
    }
    expect(downloaded.filter(url => url.includes('snt_g2p_piper18.data'))).toHaveLength(1);
    expect(fallback).toEqual([]);

    await page.reload();
    panel = await settings(page);
    const english = panel.locator('.voice-row').filter({ hasText: 'English' });
    await expect(english).toContainText('Ready');
    // WebKit's offline emulation also rejects local blob workers. Block all HTTP(S) instead.
    if (browserName === 'webkit') await context.route(/^https?:/, route => route.abort('internetdisconnected'));
    else await context.setOffline(true);
    const playback = page.waitForEvent('console', { predicate: message => message.text().startsWith('[sano playback]'), timeout: 10_000 });
    await english.getByRole('button', { name: 'Test voice' }).click();
    await playback;
    expect(fallback).toEqual([]);
    for (const language of ['English', 'German', 'Spanish']) {
      const row = panel.locator('.voice-row').filter({ hasText: language });
      await row.getByRole('button', { name: 'Remove voice' }).click();
      await expect(row).toContainText('Not installed');
    }
    await expect(panel.getByText('Not installed', { exact: false })).toHaveCount(3);
    await expect.poll(() => countStoredAssets(page)).toBe(0);
  });

  test('a corrupt download falls back so practice can continue, then retry installs the voice', async ({ page }) => {
    test.setTimeout(40_000);
    await mockDeviceSpeech(page, false);
    const corrupt = /\/speech\/[a-f0-9]{20}\/en\/front_q8\.bin\?download=1$/;
    await page.route(corrupt, route => route.fulfill({ body: Buffer.alloc(99216) }));
    await page.goto('/');
    let panel = await settings(page);
    let english = panel.locator('.voice-row').filter({ hasText: 'English' });
    await downloadVoice(page, english);
    await expect(page.getByText('Could not prepare the voice.', { exact: false })).toBeVisible({ timeout: 15_000 });
    await expect(english).toContainText('Not installed');
    await page.getByRole('button', { name: 'Practice', exact: true }).click();
    await Promise.all([waitForSpeech(page), speakButton(page).click()]);
    await page.unroute(corrupt);
    panel = await settings(page);
    english = panel.locator('.voice-row').filter({ hasText: 'English' });
    await downloadVoice(page, english);
    await expect(english).toContainText('Ready', { timeout: 15_000 });
  });

  test('canceling an in-flight download keeps the voice uninstalled and a retry can finish', async ({ page }) => {
    test.setTimeout(40_000);
    const data = /\/snt_g2p_piper18\.data\?download=1$/;
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route(data, async route => {
      await held;
      await route.abort().catch(() => {});
    });
    await page.goto('/');
    const panel = await settings(page);
    const english = panel.locator('.voice-row').filter({ hasText: 'English' });
    const pending = page.waitForRequest(data);
    await downloadVoice(page, english);
    await pending;
    await page.getByRole('region', { name: 'Download voice' }).getByRole('button', { name: 'Cancel' }).click();
    release();
    await page.unroute(data);
    await expect(english).toContainText('Not installed');
    await downloadVoice(page, english);
    await expect(english).toContainText('Ready', { timeout: 15_000 });
  });

  test('an installed model falls back if its worker cannot start', async ({ page }) => {
    test.setTimeout(40_000);
    await mockDeviceSpeech(page, false);
    await page.addInitScript(() => {
      if (localStorage.getItem('test-block-speech-worker')) {
        Object.defineProperty(window, 'Worker', { value: class {
          constructor() { throw new Error('Test worker startup failure'); }
        } });
      }
    });
    await page.goto('/');
    const panel = await settings(page);
    const english = panel.locator('.voice-row').filter({ hasText: 'English' });
    await downloadVoice(page, english);
    await expect(english).toContainText('Ready', { timeout: 15_000 });
    await page.evaluate(() => localStorage.setItem('test-block-speech-worker', '1'));
    await page.reload();
    await settings(page);
    await expect(english).toContainText('Ready');
    const [spoken] = await Promise.all([waitForSpeech(page), english.getByRole('button', { name: 'Test voice' }).click()]);
    expect(spoken).toEqual({ word: 'beautiful', locale: 'en' });
    await expect(english).toContainText('Voice unavailable');
  });

  test('a failed update leaves the last working version installed', async ({ page, request }) => {
    test.setTimeout(40_000);
    await page.goto('/');
    const english = (await settings(page)).locator('.voice-row').filter({ hasText: 'English' });
    await downloadVoice(page, english);
    await expect(english).toContainText('Ready', { timeout: 15_000 });
    const manifest = await (await request.get('/speech/manifest.json')).json();
    const update = '0'.repeat(20);
    await page.addInitScript(manifest => {
      const fetch = window.fetch;
      window.fetch = (input, init) => input === '/speech/manifest.json'
        ? Promise.resolve(Response.json(manifest))
        : fetch(input, init);
    }, { ...manifest, version: update });
    await page.route(`**/speech/${update}/**`, route => route.abort());
    await page.reload();
    await settings(page);
    await downloadVoice(page, english);
    await expect(page.getByText('Could not prepare the voice.', { exact: false })).toBeVisible();
    await expect(english).toContainText('Ready');
    await expect(english.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('insufficient storage is reported before fetching model assets', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'storage', { value: { estimate: async () => ({ quota: 4, usage: 0 }) } });
    });
    const downloads: string[] = [];
    page.on('request', req => { if (assets.test(req.url())) downloads.push(req.url()); });
    await page.goto('/');
    const english = (await settings(page)).locator('.voice-row').filter({ hasText: 'English' });
    await downloadVoice(page, english);
    await expect(page.getByText('There is not enough browser storage', { exact: false })).toBeVisible();
    await expect(english).toContainText('Not installed');
    expect(downloads).toEqual([]);
  });
});
