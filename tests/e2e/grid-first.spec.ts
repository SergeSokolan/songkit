import { expect, test } from '@playwright/test';

test.use({ hasTouch: true, viewport: { width: 390, height: 664 } });

test('first screen exposes the editor and retains access to library and files', async ({
  page,
}) => {
  await page.goto('./?view=editor');
  const firstCell = page.locator('.step').first();
  await expect(firstCell).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Играть у сетки' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Новая партия' })).toBeInViewport({ ratio: 1 });
  console.log(
    'First cell document Y:',
    await firstCell.evaluate((element) =>
      Math.round(element.getBoundingClientRect().top + scrollY),
    ),
  );

  await expect(firstCell).toHaveAccessibleName(/Обычный/);
  await firstCell.tap();
  await expect(firstCell).toHaveAccessibleName(/Тихий/);
  await page.getByRole('button', { name: 'Отменить', exact: true }).tap();
  await expect(firstCell).toHaveAccessibleName(/Обычный/);

  await page.getByRole('link', { name: 'Ритмы и брейки' }).tap();
  await expect(page.getByRole('heading', { name: 'Ритмы и брейки' })).toBeInViewport();
  await page.getByRole('button', { name: 'Базовые ритмы', exact: true }).tap();
  await page
    .getByRole('button', { name: /Послушать:/ })
    .first()
    .tap();
  await expect(page.getByRole('button', { name: 'Применить ритм' })).toBeVisible();
  await page.getByRole('link', { name: 'К сетке' }).tap();
  await expect(firstCell).toBeInViewport({ ratio: 1 });
  await expect(firstCell).toBeDisabled();

  await page.getByRole('link', { name: 'Файлы' }).tap();
  await expect(page.getByRole('button', { name: 'Открыть проект' })).toBeInViewport();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Проект', exact: true }).tap();
  await expect.poll(async () => (await download).suggestedFilename()).toMatch(/\.json$/);
});

test('phone keeps instruments together, settings in the menu and the ruler scrollable', async ({
  page,
}) => {
  await page.goto('./?view=editor');
  const guitar = page.getByRole('link', { name: 'Гитара', exact: true });
  const piano = page.getByRole('link', { name: 'Пианино', exact: true });
  const menu = page.getByLabel('Меню', { exact: true });
  await expect(guitar).toBeHidden();
  await expect(piano).toBeHidden();
  await menu.tap();
  await expect(guitar).toBeInViewport({ ratio: 1 });
  await expect(piano).toBeInViewport({ ratio: 1 });
  const guitarBox = await guitar.boundingBox();
  const pianoBox = await piano.boundingBox();
  expect(Math.abs(guitarBox!.y - pianoBox!.y)).toBeLessThan(8);
  const theme = page.getByLabel('Тема', { exact: true });
  await expect(theme).toBeVisible();
  await expect(page.getByLabel('Язык', { exact: true })).toBeVisible();
  await menu.tap();
  await expect(theme).toBeHidden();
  await expect(page.getByRole('button', { name: /Перейти к доле/ })).toHaveCount(0);
  await page.getByRole('button', { name: '1/32', exact: true }).tap();
  const grid = page.locator('.grid-scroll');
  const cells = grid.locator('.track-row .hit-dot');
  await expect(cells.first()).toBeVisible();
  const hits = await cells.count();
  const fourth = grid.locator('.beat-number').last();
  await expect(fourth).not.toBeInViewport();
  await grid.evaluate((el) => el.scrollTo(el.scrollWidth, 0));
  const lastCell = grid.locator('.track-row').first().locator('.step').last();
  await lastCell.scrollIntoViewIfNeeded();
  await expect(lastCell).toBeInViewport({ ratio: 1 });
  await expect.poll(() => grid.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  expect(await cells.count()).toBe(hits);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(menu).toBeHidden();
  await expect(theme).toBeVisible();
});
