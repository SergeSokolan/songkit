import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

// Model the cached 0.13.0 shell and its deployed immutable bundle path.
test('a recovery link upgrades a legacy offline editor without reloading the other tab', async ({
  page,
  context,
}) => {
  const legacy = '/songkit/assets/index-Bz9zZIy8.js';
  let upgraded = false;
  const server = createServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (!path.startsWith('/songkit/')) {
      res.writeHead(404).end();
      return;
    }
    const name = path.slice('/songkit/'.length) || 'index.html';
    res.setHeader(
      'content-type',
      name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : 'text/html',
    );
    if (!upgraded) {
      if (name === 'sw.js') {
        res.end(
          `self.addEventListener('install', e=>e.waitUntil(caches.open('fixture').then(c=>c.addAll(['./','${legacy}']))));self.addEventListener('fetch', e=>{if(e.request.mode==='navigate') e.respondWith(caches.match(new URL('./',self.registration.scope).href));});`,
        );
        return;
      }
      if (path === legacy) {
        res.end('');
        return;
      }
      res.end('<b>v0.13.0</b><script>navigator.serviceWorker.register("./sw.js")</script>');
      return;
    }
    try {
      res.end(await readFile('dist/' + name));
    } catch {
      res.writeHead(404).end();
    }
  });
  try {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing port');
    const editor = 'http://127.0.0.1:' + address.port + '/songkit/?view=editor';
    await page.goto(editor);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect(page.getByText('v0.13.0')).toBeVisible();
    upgraded = true;
    const recovery = await context.newPage();
    await recovery.goto(editor + '&update=1');
    await expect(recovery.locator('.app-version')).toBeAttached({ timeout: 20000 });
    await expect(page.getByText('v0.13.0')).toBeVisible();
    await page.reload();
    await expect(page.locator('.app-version')).toHaveText(
      (await recovery.locator('.app-version').textContent())!,
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
