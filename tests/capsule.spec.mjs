import { test, expect, chromium } from '@playwright/test';
import path from 'path';

const extensionPath = path.resolve(process.cwd());

test.describe('Moetran Helper Extension - Capsule Drag and Extension Reload', () => {
  let context;
  let worker;
  let page;
  const errors = [];

  test.beforeAll(async () => {
    context = await chromium.launchPersistentContext('', {
      headless: false,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`
      ]
    });
    worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    // Without developer mode Chrome disables an unpacked extension when it reloads
    const settings = await context.newPage();
    await settings.goto('chrome://extensions');
    await settings.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
    await settings.close();
    await context.route('https://moetran.com/**', (route) => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>page</title><textarea id="editor"></textarea>'
    }));
    page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('https://moetran.com/dashboard');
    await expect(capsule()).toBeVisible();
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-mt-jsym-ready'));
    await page.waitForTimeout(400); // entry position and hover transitions
  });

  test.afterAll(async () => {
    if (context) await context.close();
  });

  const capsule = () => page.locator('#mt-floating-trigger-btn');
  const menu = () => page.locator('#mt-sub-menu');
  const notice = () => page.locator('#mt-reload-notice');
  const position = () => capsule().evaluate((el) => ({ left: parseFloat(el.style.left), top: parseFloat(el.style.top) }));

  const dragIcon = async (dx, dy) => {
    const box = await capsule().locator('.mt-icon-box').boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 10 });
    await page.mouse.up();
  };

  test('Dragging by the icon moves the capsule and is remembered', async () => {
    const before = await position();
    await dragIcon(-200, -150);
    const after = await position();
    expect(after.left).toBeCloseTo(before.left - 200, 0);
    expect(after.top).toBeCloseTo(before.top - 150, 0);
    await expect(menu()).not.toHaveClass(/mt-open/);

    await expect.poll(() => worker.evaluate(async () => (await chrome.storage.local.get('mt-widget-pos'))['mt-widget-pos'])).toEqual(after);
    await page.reload();
    await expect.poll(position).toEqual(after);
  });

  test('Clicking the icon opens the menu, even with a slight hand movement', async () => {
    await page.waitForTimeout(400);
    await capsule().locator('.mt-icon-box').click();
    await expect(menu()).toHaveClass(/mt-open/);
    await capsule().locator('.mt-icon-box').click();
    await expect(menu()).not.toHaveClass(/mt-open/);
    await dragIcon(2, 2);
    await expect(menu()).toHaveClass(/mt-open/);
  });

  test('After an extension reload the old page asks for a refresh', async () => {
    // Leave a panel open, as a user would
    await page.reload();
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-mt-jsym-ready'));
    await page.waitForTimeout(400);
    await capsule().click();
    await page.locator('#mt-action-jsym').click();
    await expect(page.locator('#mt-jsym-modal-box')).toHaveClass(/mt-active/);
    await expect(notice()).toHaveCount(0);

    const restarted = context.waitForEvent('serviceworker', { timeout: 10000 });
    await worker.evaluate(() => { setTimeout(() => chrome.runtime.reload(), 50); });
    await restarted;
    await page.waitForTimeout(1000); // the new version injects its script into open pages
    errors.length = 0;

    await capsule().click();
    await expect(notice()).toBeVisible();
    await expect(notice()).toContainText('刷新');
    await expect(page.locator('#mt-floating-widget-root')).toHaveCount(1);
  });

  test('The old page stays usable and throws no errors', async () => {
    await notice().evaluate((el) => el.remove());
    await dragIcon(-60, -40);
    await expect(notice()).toBeVisible();

    await notice().evaluate((el) => el.remove());
    await page.locator('#editor').focus();
    await page.keyboard.press('Alt+Shift+1');
    await expect(notice()).toBeVisible();
    await expect(page.locator('#editor')).toHaveValue('');

    // An open panel can still be closed
    await page.locator('#mt-jsym-close-btn').click();
    await expect(page.locator('#mt-jsym-modal-box')).not.toHaveClass(/mt-active/);

    // System theme changes are still followed
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-mt-theme', 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-mt-theme', 'light');
    expect(errors).toEqual([]);
  });

  test('The refresh button brings the features back', async () => {
    await notice().locator('button').click();
    await expect(notice()).toHaveCount(0);
    await expect(capsule()).toBeVisible();
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-mt-jsym-ready'));
    await page.locator('#editor').focus();
    await page.keyboard.press('Alt+Shift+1');
    await expect(page.locator('#editor')).toHaveValue('♥');
    expect(errors).toEqual([]);
  });
});
