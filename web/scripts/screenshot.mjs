import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const baseUrl = process.env.FG_URL ?? 'http://127.0.0.1:4175/';
const outDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/screenshots');
mkdirSync(outDir, { recursive: true });

const launchOptions = process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH, headless: true }
  : { channel: 'chrome', headless: true };

const browser = await chromium.launch(launchOptions);
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

const errors = [];
page.on('pageerror', (err) => errors.push(String(err)));
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
});

async function settle(ms = 450) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(ms);
}

async function waitToastGone() {
  await page
    .locator('.toast')
    .waitFor({ state: 'detached', timeout: 4000 })
    .catch(() => {});
}

async function pickExample(namePattern) {
  await page.getByRole('button', { name: /مثال‌ها/ }).click();
  await page.getByRole('menuitem', { name: namePattern }).click();
  await settle(500);
  await waitToastGone();
  await settle(200);
}

async function shot(name) {
  await page.screenshot({ path: resolve(outDir, name) });
  console.log('  wrote', name);
}

async function hoverMember(index) {
  const box = await page.locator('.member').nth(index).boundingBox();
  if (!box) return;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForSelector('.hover-card', { timeout: 2000 }).catch(() => {});
  await settle(200);
}

async function clearHover() {
  await page.mouse.move(5, 5);
  await settle(150);
}

await page.goto(baseUrl, { waitUntil: 'networkidle' });
await settle(600);
await waitToastGone();
await shot('workbench.png');
await hoverMember(1);
await shot('hover.png');
await clearHover();

await pickExample(/^تیر ساده /);
await shot('beam.png');

await pickExample(/^خرپای وارن /);
await page.getByRole('button', { name: /محوری N/ }).click();
await settle();
await shot('truss.png');
await hoverMember(0);
await shot('hover-truss.png');
await clearHover();

await pickExample(/^قاب دو طبقه /);
await page.getByRole('button', { name: /لنگر خمشی M/ }).click();
await page.getByRole('button', { name: /برش V/ }).click();
await settle();
await shot('frame-shear.png');

await pickExample(/^قاب یک‌دهانه /);
await page.getByRole('button', { name: /گزارش/ }).click();
await page.waitForTimeout(500);
await shot('report.png');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

await pickExample(/^حالت‌ها و ترکیب‌های بار /);
await shot('envelope.png');
await hoverMember(1);
await shot('hover-envelope.png');
await clearHover();
await page.getByRole('tab', { name: 'بارها', exact: true }).click();
await settle();
await shot('loads.png');
await page.getByRole('tab', { name: 'نتایج', exact: true }).click();
await settle(250);
await page.getByRole('tab', { name: 'مسیر محاسبه' }).click();
await settle();
await shot('trace.png');

await pickExample(/^نشست تکیه‌گاه /);
await shot('settlement.png');

await pickExample(/^غلتک مایل /);
await shot('inclined.png');

// editing view: select the first member from the results table, then open the model tab
await pickExample(/^تیر ساده /);
await page.getByRole('tab', { name: 'جداول', exact: true }).click();
await settle(250);
await page.locator('.data-table tbody tr').nth(4).click();
await settle(250);
await page.getByRole('tab', { name: 'مدل', exact: true }).click();
await settle();
await shot('editor.png');

// mobile
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
await mobile.goto(baseUrl, { waitUntil: 'networkidle' });
await mobile.evaluate(() => document.fonts.ready);
await mobile.waitForTimeout(700);
await mobile.locator('.toast').waitFor({ state: 'detached', timeout: 4000 }).catch(() => {});
await mobile.screenshot({ path: resolve(outDir, 'mobile.png') });
console.log('  wrote mobile.png');
const mobileMember = await mobile.locator('.member').nth(1).boundingBox();
if (mobileMember) {
  await mobile.touchscreen.tap(mobileMember.x + mobileMember.width / 2, mobileMember.y + mobileMember.height / 2);
  await mobile.waitForSelector('.hover-bar', { timeout: 2000 }).catch(() => {});
  await settle(200);
  await mobile.screenshot({ path: resolve(outDir, 'mobile-touch.png') });
  console.log('  wrote mobile-touch.png');
  await mobile.locator('.hover-bar-close').tap().catch(() => {});
  await settle(150);
}

async function mobilePickExample(namePattern) {
  await mobile.getByRole('button', { name: /مثال‌ها/ }).click();
  await mobile.getByRole('menuitem', { name: namePattern }).click();
  await mobile.evaluate(() => document.fonts.ready);
  await mobile.waitForTimeout(500);
  await mobile.locator('.toast').waitFor({ state: 'detached', timeout: 4000 }).catch(() => {});
  await mobile.waitForTimeout(200);
}

await mobilePickExample(/^حالت‌ها و ترکیب‌های بار /);
await mobile.screenshot({ path: resolve(outDir, 'mobile-envelope.png') });
console.log('  wrote mobile-envelope.png');

await mobilePickExample(/^خرپای وارن /);
await mobile.getByRole('button', { name: /محوری N/ }).click();
await mobile.waitForTimeout(450);
await mobile.screenshot({ path: resolve(outDir, 'mobile-truss.png') });
console.log('  wrote mobile-truss.png');

await browser.close();
if (errors.length) {
  console.error('page errors:', errors);
  process.exitCode = 1;
} else {
  console.log('screenshots written to', outDir);
}
