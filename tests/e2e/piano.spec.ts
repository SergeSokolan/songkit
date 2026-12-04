import { expect, test } from '@playwright/test';
test('запись мелодии с клавиатуры и экранных клавиш', async ({ page }) => {
  await page.goto('?view=welcome');
  await page.getByRole('link', { name: 'Пианино' }).click();
  await page.getByRole('button', { name: '● Запись' }).click();
  await page.keyboard.press('a');
  await page.keyboard.press('d');
  await page.getByRole('button', { name: 'G4 · соль первой октавы (G)', exact: true }).click();
  await expect(page.getByText('C4 · E4 · G4', { exact: true })).toBeVisible();
  await expect(
    page.getByText('до первой октавы · ми первой октавы · соль первой октавы', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/C мажор \/ A минор/)).toBeVisible();
  await page.getByRole('button', { name: '■ Стоп' }).click();
  await page.getByRole('button', { name: 'Октавой выше' }).click();
  await expect(page.getByText('Вторая октава', { exact: true })).toBeVisible();
  await page.keyboard.press('w');
  await expect(page.locator('.piano-tools strong')).toHaveText('C♯5 · до-диез второй октавы');
  await expect(page.getByText('C4 · E4 · G4', { exact: true })).toBeVisible();
  await page.getByLabel('Написание чёрных клавиш').selectOption('flat');
  await expect(page.locator('.piano-tools strong')).toHaveText('D♭5 · ре-бемоль второй октавы');
  await expect(page.locator('.piano-keys [data-active=true]')).toHaveCount(0);
});
test.describe('сенсорное пианино', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });
  test('все клавиши доступны пальцем без горизонтальной прокрутки', async ({ page }) => {
    await page.goto('?view=piano');
    await page.getByRole('button', { name: '● Запись' }).tap();
    const keys = page.locator('.piano-keys button');
    for (const key of await keys.all()) {
      const rect = await key.boundingBox();
      expect(rect!.width).toBeGreaterThanOrEqual(44);
      const black = await key.evaluate((el) => el.classList.contains('black'));
      await key.tap({
        position: { x: Math.floor(rect!.width / 2), y: black ? 20 : Math.floor(rect!.height) - 12 },
      });
    }
    await expect(
      page.getByText('C4 · C♯4 · D4 · D♯4 · E4 · F4 · F♯4 · G4 · G♯4 · A4 · A♯4 · B4 · C5', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.locator('.piano-keys [data-active=true]')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.getByRole('button', { name: '■ Стоп' }).tap();
    await page.getByRole('button', { name: 'Октавой выше' }).tap();
    await expect(page.getByText('Вторая октава', { exact: true })).toBeVisible();
  });
});
