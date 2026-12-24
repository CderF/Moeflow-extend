import { test, expect, chromium } from '@playwright/test';
import path from 'path';

const extensionPath = path.resolve(process.cwd());
const PROJECT_ID = 'a'.repeat(24);
const tokenOf = (user) => `eyJhbGciOiJub25lIn0.${user}.sig`;

test.describe('Moetran Helper Extension - Login State', () => {
  let context;
  let worker;
  let site;

  test.beforeEach(async () => {
    context = await chromium.launchPersistentContext('', {
      headless: false,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`
      ]
    });
    await context.route('https://moetran.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<html><body><div id="root"></div></body></html>' }));
    worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');

    // Fake Moetran API: the user is taken from the token, "expired*" tokens are rejected with 401
    await worker.evaluate((projectId) => {
      self.apiTokens = [];
      self.apiDelay = {};
      self.on401 = null;
      self.fetch = async (input, init = {}) => {
        const url = new URL(String(input));
        if (url.hostname !== 'api.moetran.com') return new Response('', { status: 404 });
        const token = init.headers.Authorization.replace('Bearer ', '');
        const user = token.split('.')[1];
        self.apiTokens.push(user);
        if (self.apiDelay[user]) await new Promise((r) => setTimeout(r, self.apiDelay[user]));
        if (user.startsWith('expired')) {
          if (self.on401) await self.on401();
          return new Response('{"code":1004}', { status: 401 });
        }
        const project = { id: projectId, name: `${user}-project`, source_count: 1, team: { id: '1', name: 'team' } };
        const body = url.pathname === '/v1/user/info' ? { id: user, name: `user-${user}` }
          : url.pathname === '/v1/user/projects' ? [project]
          : url.pathname === `/v1/projects/${projectId}` ? project : [];
        return new Response(JSON.stringify(body), { status: 200 });
      };
    }, PROJECT_ID);

    site = await context.newPage();
    await site.goto('https://moetran.com/dashboard');
    await expect(site.locator('#mt-floating-trigger-btn')).toBeVisible({ timeout: 10000 });
  });

  test.afterEach(async () => {
    if (context) await context.close();
  });

  const setToken = (user) => context.addCookies([{ name: 'token', value: tokenOf(user), domain: 'moetran.com', path: '/' }]);
  const storedName = () => worker.evaluate(async () => (await chrome.storage.local.get('userProfile')).userProfile?.name ?? null);
  const openPopup = async () => {
    const popup = await context.newPage();
    await popup.goto(worker.url().replace('background.js', 'popup.html'));
    return popup;
  };

  test('Signing in is picked up without reloading the page', async () => {
    let popup = await openPopup();
    await expect(popup.locator('#project-list-container')).toContainText('登录');
    await popup.close();

    await setToken('A');
    popup = await openPopup();
    await expect(popup.locator('#user-name-text')).toContainText('user-A');
    await expect(popup.locator('.project-name')).toContainText('- A - project');
  });

  test('Signing out clears the account and stops using the old token', async () => {
    await setToken('A');
    await site.reload();
    await expect.poll(storedName).toBe('user-A');

    await context.clearCookies();
    await expect.poll(storedName).toBe(null);
    const stored = await worker.evaluate(() => chrome.storage.local.get(null));
    expect(stored.workStats).toBeUndefined();
    expect(JSON.stringify(stored)).not.toContain('eyJ');

    await worker.evaluate(() => { self.apiTokens = []; });
    const popup = await openPopup();
    await expect(popup.locator('#project-list-container')).toContainText('登录');
    await popup.locator('#btn-refresh-popup').click();
    await expect(popup.locator('#project-list-container')).toContainText('登录');
    expect(await worker.evaluate(() => self.apiTokens)).toEqual([]);
  });

  test('Switching accounts replaces the data, even while a refresh is running', async () => {
    await setToken('A');
    await site.reload();
    await expect.poll(storedName).toBe('user-A');

    await worker.evaluate(() => { self.apiDelay.A = 700; self.apiTokens = []; });
    const popup = await openPopup();
    await popup.locator('#btn-refresh-popup').click();
    await expect.poll(() => worker.evaluate(() => self.apiTokens.length)).toBeGreaterThan(0);
    await setToken('B');

    await expect(popup.locator('#user-name-text')).toContainText('user-B', { timeout: 10000 });
    await expect(popup.locator('.project-name')).toContainText('- B - project');
    await popup.waitForTimeout(2500);
    expect(await storedName()).toBe('user-B');
  });

  test('A rejected token asks the user to sign in again', async () => {
    await setToken('A');
    await site.reload();
    await expect.poll(storedName).toBe('user-A');

    await setToken('expired');
    const popup = await openPopup();
    await popup.locator('#btn-refresh-popup').click();
    await expect(popup.locator('#project-list-container')).toContainText('重新登录');
    expect(await storedName()).toBe(null);

    await site.evaluate((id) => history.pushState({}, '', `/dashboard/projects/${id}`), PROJECT_ID);
    await site.locator('#mt-floating-trigger-btn').click();
    await site.locator('#mt-action-stats').click();
    await expect(site.locator('#mt-modal-body-content')).toContainText('重新登录');
  });

  test('A rejected token is replaced once when the site already has a newer one', async () => {
    await worker.evaluate((token) => {
      self.on401 = () => chrome.cookies.set({ url: 'https://moetran.com', name: 'token', value: token, path: '/' });
    }, tokenOf('A'));
    await setToken('expired');
    const popup = await openPopup();
    await expect(popup.locator('#user-name-text')).toContainText('user-A', { timeout: 10000 });
  });
});
