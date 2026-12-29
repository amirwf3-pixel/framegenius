import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const baseUrl = process.env.FG_URL ?? 'http://127.0.0.1:4175/';
const outDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/screenshots');
const reportDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/reports');
mkdirSync(outDir, { recursive: true });
mkdirSync(reportDir, { recursive: true });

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
await page.locator('.sheet-inputs').screenshot({ path: resolve(outDir, 'report-table.png') });
console.log('  wrote report-table.png');
await page.locator('.sheet-sign-convention').screenshot({ path: resolve(outDir, 'formulas.png') });
console.log('  wrote formulas.png');
await page.emulateMedia({ media: 'print' });
await page.pdf({
  path: resolve(reportDir, 'portal-frame-report.pdf'),
  format: 'A4',
  printBackground: true,
  preferCSSPageSize: true,
});
await page.emulateMedia({ media: 'screen' });
console.log('  wrote ../reports/portal-frame-report.pdf');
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
await page.locator('.trace-table-wrap').first().screenshot({ path: resolve(outDir, 'free-dof-table.png') });
console.log('  wrote free-dof-table.png');
await page.locator('.matrix-expand-btn').first().click();
await page.waitForSelector('.matrix-modal', { timeout: 2000 }).catch(() => {});
await settle(200);
await shot('matrix-modal.png');
await page.keyboard.press('Escape');
await settle(200);
await page.getByRole('tab', { name: 'خلاصه', exact: true }).click();
await settle(200);
await page.locator('.source-table-wrap').scrollIntoViewIfNeeded();
await settle(200);
await shot('source-table.png');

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

async function scrollMobilePanelTo(selector) {
  await mobile.evaluate((sel) => {
    const el = document.querySelector(sel);
    const scroller = el?.closest('.panel-body');
    if (!el || !scroller) return;
    const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 8;
    scroller.scrollTop = top;
  }, selector);
  await mobile.waitForTimeout(200);
}

await mobilePickExample(/^حالت‌ها و ترکیب‌های بار /);
await mobile.getByRole('tab', { name: 'مسیر محاسبه' }).click();
await mobile.waitForTimeout(450);
await scrollMobilePanelTo('.matrix-toolbar');
await mobile.screenshot({ path: resolve(outDir, 'mobile-trace.png') });
console.log('  wrote mobile-trace.png');
await mobile.locator('.matrix-expand-btn').first().tap();
await mobile.waitForSelector('.matrix-modal', { timeout: 2000 }).catch(() => {});
await mobile.waitForTimeout(250);
await mobile.screenshot({ path: resolve(outDir, 'mobile-matrix-modal.png') });
console.log('  wrote mobile-matrix-modal.png');
await mobile.locator('.matrix-modal .icon-btn').tap().catch(() => {});
await mobile.waitForTimeout(200);
await mobile.getByRole('tab', { name: 'خلاصه', exact: true }).tap();
await mobile.waitForTimeout(250);
await scrollMobilePanelTo('.source-table-wrap');
await mobile.screenshot({ path: resolve(outDir, 'mobile-source-table.png') });
console.log('  wrote mobile-source-table.png');
await mobilePickExample(/^قاب یک‌دهانه /);
await mobile.getByRole('button', { name: /گزارش/ }).tap();
await mobile.waitForTimeout(500);
await mobile.screenshot({ path: resolve(outDir, 'mobile-report.png') });
console.log('  wrote mobile-report.png');
await mobile.locator('.sheet-member-table').evaluate((el) => {
  const overlay = el.closest('.report-overlay');
  if (!overlay) return;
  overlay.scrollTop = el.getBoundingClientRect().top - overlay.getBoundingClientRect().top + overlay.scrollTop - 80;
});
await mobile.waitForTimeout(200);
await mobile.screenshot({ path: resolve(outDir, 'mobile-report-table.png') });
console.log('  wrote mobile-report-table.png');
await mobile.locator('.report-toolbar .btn.ghost').tap().catch(() => {});
await mobile.waitForTimeout(200);

await browser.close();
if (errors.length) {
  console.error('page errors:', errors);
  process.exitCode = 1;
} else {
  console.log('screenshots written to', outDir);
}
