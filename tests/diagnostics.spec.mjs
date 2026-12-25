import { test, expect, chromium } from '@playwright/test';
import path from 'path';

const extensionPath = path.resolve(process.cwd());

test.describe('Moetran Helper Extension - Diagnostics', () => {
  let context;
  let worker;
  let popup;

  test.beforeAll(async () => {
    context = await chromium.launchPersistentContext('', {
      headless: false,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`
      ]
    });
    worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    // Fake Moetran API: self.answer decides how every request ends
    await worker.evaluate(() => {
      self.requests = 0;
      self.fetch = async () => {
        self.requests++;
        if (self.answer === 'offline') throw new TypeError('Failed to fetch');
        if (self.answer === 401 || self.answer === 500) return new Response('{}', { status: self.answer });
        if (self.answer === 'html') return new Response('<html><body>Maintenance</body></html>', { headers: { 'content-type': 'text/html' } });
        if (self.answer === 'null') return new Response('null');
        return new Response(JSON.stringify({ id: '1', name: 'live-user' }));
      };
    });
  });

  test.afterAll(async () => {
    if (context) await context.close();
  });

  // The cache always looks healthy, so only a real request can tell the cases apart
  const diagnose = async ({ signedIn, answer }) => {
    await worker.evaluate((a) => { self.answer = a; }, answer);
    await context.clearCookies();
    if (signedIn) await context.addCookies([{ name: 'token', value: 'eyJhbGciOiJub25lIn0.secret.sig', domain: 'moetran.com', path: '/' }]);
    await worker.evaluate(() => new Promise((r) => setTimeout(r, 400)));
    await worker.evaluate(async () => {
      await chrome.storage.local.set({
        workStats: { totalProjects: 7, projectList: [] },
        userProfile: { name: 'cached-user' },
        lastSyncTime: new Date(2026, 0, 2, 3, 4).getTime()
      });
      self.requests = 0;
    });
    if (popup) await popup.close();
    popup = await context.newPage();
    await popup.goto(worker.url().replace('background.js', 'popup.html'));
    await popup.locator('#btn-toggle-diagnostic').click();
    await popup.locator('#btn-run-diagnostic').click();
    const output = popup.locator('.diag-output');
    await expect(output).toContainText('诊断完成');
    await expect(output).not.toContainText('eyJ');
    await expect(output).not.toContainText('secret');
    return {
      login: output.locator('[data-check="login"]'),
      api: output.locator('[data-check="api"]'),
      cache: output.locator('[data-check="cache"]'),
      requests: await worker.evaluate(() => self.requests)
    };
  };

  test('Signed in and reachable', async () => {
    const { login, api, cache, requests } = await diagnose({ signedIn: true, answer: 'ok' });
    await expect(login).toHaveClass(/diag-pass/);
    await expect(login).toContainText('live-user');
    await expect(api).toHaveClass(/diag-pass/);
    await expect(cache).toContainText('7 个项目');
    await expect(cache).toContainText(/2026\D+1\D+2\D+0?3:04/);
    expect(requests).toBe(1);
  });

  test('Signed out', async () => {
    const { login, api, requests } = await diagnose({ signedIn: false, answer: 'ok' });
    await expect(login).toHaveClass(/diag-fail/);
    await expect(login).toContainText('未登录');
    await expect(api).not.toHaveClass(/diag-pass/);
    expect(requests).toBe(0);
  });

  test('Rejected token', async () => {
    const { login, api } = await diagnose({ signedIn: true, answer: 401 });
    await expect(login).toHaveClass(/diag-fail/);
    await expect(login).toContainText('登录已失效');
    await expect(api).toHaveClass(/diag-pass/);
  });

  test('Network error', async () => {
    const { login, api, cache } = await diagnose({ signedIn: true, answer: 'offline' });
    await expect(login).toHaveClass(/diag-info/);
    await expect(login).toContainText('无法确认');
    await expect(api).toHaveClass(/diag-fail/);
    await expect(api).toContainText('网络错误');
    await expect(cache).toContainText('7 个项目');
  });

  for (const answer of ['html', 'null']) {
    test(`Unexpected content with status 200: ${answer}`, async () => {
      const { login, api } = await diagnose({ signedIn: true, answer });
      await expect(login).toHaveClass(/diag-info/);
      await expect(login).toContainText('无法确认');
      await expect(api).toHaveClass(/diag-fail/);
      await expect(api).toContainText('内容异常');
      await expect(api).not.toContainText('网络错误');
    });
  }

  test('Server error', async () => {
    const { login, api } = await diagnose({ signedIn: true, answer: 500 });
    await expect(login).toContainText('无法确认');
    await expect(api).toHaveClass(/diag-fail/);
    await expect(api).toContainText('HTTP 500');
  });
});
