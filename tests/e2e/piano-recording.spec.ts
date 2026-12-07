import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
test('запись исполнения сохраняет ноту, паузу и включённый метроном в WAV', async ({ page }) => {
  // An audio device in CI can advance more slowly than the wall clock.
  // Time the simulated performance against the same sample clock as the file.
  await page.addInitScript(() => {
    if (typeof AudioContext !== 'function') return;
    window.AudioContext = new Proxy(AudioContext, {
      construct(target, args) {
        const ctx = new target(...args);
        Object.defineProperty(window, 'testAudioTime', {
          get: () => ctx.currentTime,
          configurable: true,
        });
        return ctx;
      },
    });
  });
  async function playFor(seconds: number) {
    const until = await page.evaluate((s) => Reflect.get(window, 'testAudioTime') + s, seconds);
    await page.waitForFunction((t) => Reflect.get(window, 'testAudioTime') >= t, until);
  }
  await page.goto('?view=piano');
  await page.getByLabel('Название записи').fill('Проба');
  await page.getByRole('spinbutton', { name: /Темп/ }).fill('240');
  await page.getByRole('button', { name: '● Записать исполнение' }).click();
  if (
    await page.evaluate(
      () => typeof AudioContext === 'undefined' || typeof AudioWorkletNode === 'undefined',
    )
  ) {
    await expect(page.getByRole('alert')).toContainText('Звук недоступен');
    await expect(page.getByRole('button', { name: '● Записать исполнение' })).toBeEnabled();
    await expect(page.getByRole('link', { name: 'Скачать WAV' })).toHaveCount(0);
    return;
  }
  const stop = page.getByRole('button', { name: '■ Остановить запись' });
  await expect(stop).toBeEnabled();
  await page.keyboard.down('z');
  await playFor(0.3);
  await page.keyboard.up('z');
  await playFor(0.3);
  await page.getByRole('button', { name: /Метроном/ }).click();
  await expect(page.getByRole('button', { name: /Метроном/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await playFor(0.87);
  await page.getByRole('button', { name: /Метроном/ }).click();
  await playFor(0.15);
  await stop.click();
  await expect(page.getByRole('link', { name: 'Скачать WAV' })).toBeVisible();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('option', { name: 'Проба' })).toBeAttached();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Скачать WAV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Проба.wav');
  const bytes = await readFile((await file.path())!);
  expect(bytes.toString('ascii', 0, 4)).toBe('RIFF');
  expect(bytes.toString('ascii', 8, 12)).toBe('WAVE');
  expect(bytes.readUInt32LE(40)).toBe(bytes.length - 44);
  const rate = bytes.readUInt32LE(24);
  let silent = 0;
  const bursts: number[] = [];
  for (let i = 44; i + 1 < bytes.length; i += 2) {
    if (Math.abs(bytes.readInt16LE(i)) > 300) {
      if (silent > rate * 0.065 || !bursts.length) bursts.push((i - 44) / (2 * rate));
      silent = 0;
    } else silent++;
  }
  expect(bursts.length).toBeGreaterThanOrEqual(4);
  expect(bursts[1] - bursts[0]).toBeGreaterThan(0.4);
  expect(bursts[2] - bursts[1]).toBeCloseTo(0.25, 1);
  await expect.poll(() => page.locator('audio').evaluate((el) => el.readyState)).toBeGreaterThan(0);
});
