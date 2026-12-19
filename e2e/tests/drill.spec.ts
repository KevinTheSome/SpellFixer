import { test, expect, type Page } from '@playwright/test';
import { mockDeviceSpeech, waitForSpeech } from './speech-fixture';

// Drill loop against the docker stack (backend :3000, frontend :5173).
// Seeds guest localStorage with known words, then discovers the current
// (hidden) word from the test device voice.
const WORDS = ['apple', 'bridge', 'cactus', 'dolphin', 'engine'];

async function seedAndGoto(page: Page, words: string[] = WORDS, drill = 'seq') {
  await mockDeviceSpeech(page);
  await page.addInitScript(
    ({ words, drill }) => {
      localStorage.setItem('st-words', JSON.stringify(words));
      localStorage.setItem('st-drill', drill);
      for (const k of ['st-stats', 'st-days', 'st-hours', 'st-wstats']) localStorage.removeItem(k);
    },
    { words, drill },
  );
  await page.goto('/');
  await expect(page.locator('button.speak')).toBeVisible();
}

async function spokenWord(page: Page, action: () => Promise<void>, accept?: (w: string) => boolean): Promise<string> {
  const [spoken] = await Promise.all([waitForSpeech(page, ({ word }) => !accept || accept(word)), action()]);
  return spoken.word;
}

async function answer(page: Page, word: string) {
  await page.locator('input.spell').fill(word);
  await page.locator('button.cta').click();
}

test('practice word works: listen reveals a listed word, correct answer scores', async ({ page }) => {
  await seedAndGoto(page);
  const w = await spokenWord(page, () => page.locator('button.speak').click());
  expect(WORDS).toContain(w);

  await answer(page, w);
  await expect(page.locator('.ok')).toBeVisible();
  await expect(page.locator('header .stats')).toContainText('1/1');
});

test('sequential mode advances through the list in order', async ({ page }) => {
  await seedAndGoto(page, WORDS, 'seq');
  await page.getByRole('button', { name: 'In order' }).click();

  const w0 = await spokenWord(page, () => page.locator('button.speak').click());
  const i0 = WORDS.indexOf(w0);

  for (let step = 1; step <= 2; step++) {
    const cur = WORDS[(i0 + step - 1) % WORDS.length];
    const next = WORDS[(i0 + step) % WORDS.length];
    await answer(page, cur);
    await expect(page.locator('.ok')).toBeVisible();
    const got = await spokenWord(page, () => page.locator('button.cta').click(), (w) => w === next);
    expect(got).toBe(next);
  }
  await expect(page.locator('header .stats')).toContainText('2/2');
});

test('random mode advances to a different listed word', async ({ page }) => {
  await seedAndGoto(page, WORDS, 'rand');
  await page.getByRole('button', { name: 'Random' }).click();

  let cur = await spokenWord(page, () => page.locator('button.speak').click());
  for (let i = 0; i < 3; i++) {
    const prev = cur;
    await answer(page, cur);
    await expect(page.locator('.ok')).toBeVisible();
    cur = await spokenWord(page, () => page.locator('button.cta').click(),
      (w) => w !== prev && WORDS.includes(w));
    expect(WORDS).toContain(cur);
  }
});

test('statistics record correct and wrong attempts', async ({ page }) => {
  await seedAndGoto(page);
  const w0 = await spokenWord(page, () => page.locator('button.speak').click());

  await answer(page, w0);
  await expect(page.locator('.ok')).toBeVisible();
  const w1 = await spokenWord(page, () => page.locator('button.cta').click(),
    (w) => w !== w0 && WORDS.includes(w));

  await answer(page, 'zzz-wrong-answer');
  await expect(page.locator('.reveal strong')).toHaveText(w1);
  await expect(page.locator('header .stats')).toContainText('1/2');

  await page.getByRole('button', { name: 'Statistics' }).click();
  await expect(page.locator('main')).toContainText('50%');
  await expect(page.locator('main')).toContainText(w0);
});

test('a mistake explains the pattern and returns after two other words', async ({ page }) => {
  const words = ['accommodate', 'bridge', 'cactus', 'dolphin'];
  await seedAndGoto(page, words, 'seq');
  await expect(page.getByRole('button', { name: 'Show hint' })).toBeVisible();

  await answer(page, 'acommodate');
  await expect(page.locator('.correction')).toContainText('You wrote: acommodate');
  await expect(page.locator('.correction')).toContainText("2 c's, 2 m's");
  await expect(page.locator('.correction')).toContainText('Practice focus: double consonant');
  await expect(page.locator('.correction')).toContainText('This word will return soon.');

  for (const word of ['bridge', 'cactus']) {
    const next = await spokenWord(page, () => page.getByRole('button', {name:word==='bridge'?'Continue → review later':'Next →',exact:true}).click(), w => w === word);
    await answer(page, next);
    await expect(page.locator('.ok')).toBeVisible();
  }

  const review = await spokenWord(page, () => page.locator('button.cta').click(), w => w === 'accommodate');
  expect(review).toBe('accommodate');
});
