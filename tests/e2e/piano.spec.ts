import { expect, test } from '@playwright/test';
test('запись мелодии с клавиатуры и экранных клавиш', async ({ page }) => {
  await page.goto('?view=welcome');
  await page.getByRole('link', { name: 'Пианино' }).click();
  await page.getByRole('button', { name: 'Начать подбор' }).click();
  await page.keyboard.press('Comma');
  await page.keyboard.press('Slash');
  await page.getByRole('button', { name: 'G4 · соль первой октавы (W)', exact: true }).click();
  await expect(page.getByText('C4 · E4 · G4', { exact: true })).toBeVisible();
  await expect(
    page.getByText('до первой октавы · ми первой октавы · соль первой октавы', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/C мажор \/ A минор/)).toBeVisible();
  await page.getByRole('button', { name: 'Остановить подбор' }).click();
  await page.getByRole('button', { name: 'Октавой выше' }).click();
  await expect(page.getByText('C4 – C7', { exact: true })).toBeVisible();
  await page.keyboard.press('l');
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
    await page.getByRole('button', { name: 'Начать подбор' }).tap();
    const keys = page.locator('.piano-keys button');
    await expect(keys).toHaveCount(37);
    for (const key of await keys.all()) {
      const rect = await key.boundingBox();
      expect(rect!.width).toBeGreaterThanOrEqual(44);
      const black = await key.evaluate((el) => el.classList.contains('black'));
      await key.tap({
        position: { x: Math.floor(rect!.width / 2), y: black ? 20 : Math.floor(rect!.height) - 12 },
      });
    }
    await expect(
      page.getByText(
        [3, 4, 5]
          .flatMap((oct) => 'C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split(' ').map((n) => n + oct))
          .concat('C6')
          .join(' · '),
        {
          exact: true,
        },
      ),
    ).toBeVisible();
    await expect(page.locator('.piano-keys [data-active=true]')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.getByRole('button', { name: 'Остановить подбор' }).tap();
    await page.getByRole('button', { name: 'Октавой выше' }).tap();
    await expect(page.getByText('C4 – C7', { exact: true })).toBeVisible();
  });
});

test('прямые клавиши всех трёх октав', async ({ page }) => {
  await page.goto('?view=piano');
  await page.getByRole('button', { name: 'Начать подбор' }).click();
  await page.keyboard.press('m');
  await page.keyboard.press('Comma');
  await page.keyboard.press('r');
  await page.keyboard.press('t');
  await page.keyboard.press('BracketRight');
  await expect(page.getByText('B3 · C4 · B4 · C5 · C6', { exact: true })).toBeVisible();
});
test('подсветка белой и чёрной клавиш держится до отпускания каждой ноты', async ({ page }) => {
  await page.goto('?view=piano');
  const white = page.locator('.piano-keys button').nth(0),
    black = page.locator('.piano-keys button').nth(1);
  const background = (key: typeof white) =>
    key.evaluate((el) => getComputedStyle(el).backgroundColor);
  const whiteRest = await background(white),
    blackRest = await background(black);
  await page.keyboard.down('z');
  await page.keyboard.down('s');
  await expect(white).not.toHaveCSS('background-color', whiteRest);
  await expect(black).not.toHaveCSS('background-color', blackRest);
  await page.keyboard.up('z');
  await expect(white).toHaveCSS('background-color', whiteRest);
  await expect(black).not.toHaveCSS('background-color', blackRest);
  await expect(black).toHaveCSS('box-shadow', 'none');
  await page.keyboard.up('s');
  await expect(black).toHaveCSS('background-color', blackRest);
});
