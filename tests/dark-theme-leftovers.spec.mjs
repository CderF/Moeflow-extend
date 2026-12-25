import { test, expect, chromium } from '@playwright/test';
import path from 'path';

const extensionPath = path.resolve(process.cwd());

// The site's own markup and light-mode colors for the elements that used to stay light in dark mode
const SITE_PAGE = `<!doctype html><html><head><style>
  .ProjectSet__List { border-right: 1px solid #eee; }
  .ProjectTargetList__Header, .go-invite { border-bottom: 1px solid #eee; }
  .ContentTitle { border-top: 2px solid #eee; }
  .Source__StatusLine--translationOk { background: #eee; }
  .ant-select-multiple .ant-select-selection-item { background: #f5f5f5; border: 1px solid #f0f0f0; }
  .ListItem svg, .go-invite-icon, .ant-modal-close { color: rgba(0, 0, 0, 0.45); }
  .ListItem__RightButton { color: rgba(0, 0, 0, 0.15); }
</style></head><body><div id="root">
  <div class="ProjectSet__List">a</div>
  <div class="ProjectTargetList__Header">a</div>
  <div class="go-invite"><svg class="go-invite-icon"></svg></div>
  <div class="ContentTitle">a</div>
  <div class="Source__StatusLine Source__StatusLine--translationOk">a</div>
  <div class="ant-select ant-select-multiple"><span class="ant-select-selection-item">zh-TW</span></div>
  <div class="ListItem"><svg class="fa-layer-group"></svg><div class="ListItem__RightButton"><svg class="fa-times"></svg></div></div>
  <button class="ant-modal-close">x</button>
</div></body></html>`;

test.describe('Moetran Helper Extension - Dark Theme Leftovers', () => {
  let context;
  let worker;
  let page;

  test.beforeAll(async () => {
    context = await chromium.launchPersistentContext('', {
      headless: false,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`
      ]
    });
    worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    await context.route('https://moetran.com/**', (r) => r.fulfill({ contentType: 'text/html', body: SITE_PAGE }));
    page = await context.newPage();
  });

  test.afterAll(async () => {
    if (context) await context.close();
  });

  const open = async (mode) => {
    await worker.evaluate((m) => chrome.storage.local.set({ 'mt-theme-mode': m }), mode);
    await page.goto('https://moetran.com/dashboard');
    await expect(page.locator('html')).toHaveAttribute('data-mt-theme', mode);
  };

  // How bright a color looks (0-255) on top of the dark page background
  const brightness = (selector, property) => page.locator(selector).evaluate((el, prop) => {
    const [r, g, b, a = 1] = getComputedStyle(el)[prop].match(/[\d.]+/g).map(Number);
    return (0.299 * r + 0.587 * g + 0.114 * b) * a + 18 * (1 - a);
  }, property);

  const SURFACES = [
    ['.ProjectSet__List', 'borderRightColor'],
    ['.ProjectTargetList__Header', 'borderBottomColor'],
    ['.go-invite', 'borderBottomColor'],
    ['.ContentTitle', 'borderTopColor'],
    ['.Source__StatusLine--translationOk', 'backgroundColor'],
    ['.ant-select-selection-item', 'backgroundColor'],
    ['.ant-select-selection-item', 'borderTopColor']
  ];
  const ICONS = ['.fa-layer-group', '.fa-times', '.go-invite-icon', '.ant-modal-close'];

  test('Lines, tags and icons fit the dark theme', async () => {
    await open('dark');
    for (const [selector, property] of SURFACES) {
      expect.soft(await brightness(selector, property), `${selector} ${property}`).toBeLessThan(90);
    }
    for (const selector of ICONS) {
      expect.soft(await brightness(selector, 'color'), selector).toBeGreaterThan(120);
    }
  });

  test('The light theme keeps the site colors', async () => {
    await open('light');
    for (const [selector, property] of SURFACES) {
      expect.soft(await brightness(selector, property), `${selector} ${property}`).toBeGreaterThan(230);
    }
    for (const selector of ICONS) {
      expect.soft(await page.locator(selector).evaluate((el) => getComputedStyle(el).color), selector).toMatch(/^rgba\(0, 0, 0, 0\.(45|15)\)$/);
    }
  });
});
