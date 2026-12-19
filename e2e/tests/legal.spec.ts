import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('the footer and account form link to public legal notices', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route('http://localhost:3000/**', route => route.abort());
  await page.goto('/');
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('link', { name: 'SpellFixer on GitHub' })).toHaveAttribute('href', 'https://github.com/KevinTheSome/SpellFixer');
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  const account = page.getByRole('dialog', { name: 'Account' });
  await expect(account.getByRole('link', { name: 'Notice at Collection' })).toHaveAttribute('href', '/?legal=privacy#collection');
  await account.getByRole('button', { name: 'Close' }).click();
  await footer.getByRole('link', { name: 'Notice at Collection' }).click();
  await expect(page.getByRole('heading', { name: 'Privacy Policy' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Notice at Collection' })).toBeInViewport();
  await expect(page.getByText('Abuse-prevention data:', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Español' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Back to SpellFixer' }).click();
  await footer.getByRole('link', { name: 'Terms of Use' }).click();
  await expect(page.getByRole('heading', { name: 'Terms of Use' })).toBeVisible();
  await expect(page.getByText(/temporarily limit requests to keep SpellFixer available/)).toBeVisible();
});

test('reminder clicks prefer Practice over legal tabs and open it when needed', async () => {
  const worker = readFileSync(new URL('../../frontend/public/service-worker.js', import.meta.url), 'utf8');
  const actions: string[] = [];
  const tab = (path: string) => ({
    url: `http://localhost:5173${path}`,
    postMessage: (message: string) => actions.push(message),
    focus: () => actions.push(`focus ${path}`),
  });
  const windows = [tab('/?legal=privacy#collection'), tab('/?legal=terms')];
  const handlers = new Map<string, (event: { notification: { close: () => void }; waitUntil: (pending: Promise<void>) => void }) => void>();
  runInNewContext(worker, { URL, self: {
    addEventListener: handlers.set.bind(handlers),
    clients: { matchAll: async () => windows, openWindow: (path: string) => actions.push(`open ${path}`) },
  } });
  const clickReminder = () => new Promise<void>(resolve => {
    handlers.get('notificationclick')!({ notification: { close() {} }, waitUntil: resolve });
  });
  await clickReminder();
  expect(actions).toEqual(['open /']);
  windows.push(tab('/'));
  await clickReminder();
  expect(actions).toEqual(['open /', 'open-practice', 'focus /']);
});
