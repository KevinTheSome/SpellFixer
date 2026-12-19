import type { Page } from '@playwright/test';

type Spoken = { word: string; locale: string };
const prefix = '[speech fixture] ';

export async function mockDeviceSpeech(page: Page, preferDevice = true) {
  await page.addInitScript(({ prefix, preferDevice }) => {
    if (preferDevice) localStorage.setItem('st-device-voice', '1');
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [],
      cancel() {},
      resume() {},
      speak(utterance: SpeechSynthesisUtterance) {
        console.debug(prefix + JSON.stringify({ word: utterance.text, locale: utterance.lang }));
        utterance.dispatchEvent(new Event('start'));
        utterance.dispatchEvent(new Event('end'));
      },
    } });
  }, { prefix, preferDevice });
}

export async function waitForSpeech(page: Page, accept: (spoken: Spoken) => boolean = () => true): Promise<Spoken> {
  const message = await page.waitForEvent('console', message =>
    message.text().startsWith(prefix) && accept(JSON.parse(message.text().slice(prefix.length))),
  );
  return JSON.parse(message.text().slice(prefix.length));
}

export function collectSpeech(page: Page) {
  const speech: Spoken[] = [];
  page.on('console', message => {
    if (message.text().startsWith(prefix)) speech.push(JSON.parse(message.text().slice(prefix.length)));
  });
  return speech;
}
