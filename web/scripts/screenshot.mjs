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

async function settle() {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
}

async function pickExample(namePattern) {
  await page.getByRole('button', { name: /مثال‌ها/ }).click();
  await page.getByRole('menuitem', { name: namePattern }).click();
  await settle();
  await page.waitForTimeout(2600); // let the toast fade before the shot
}

await page.goto(baseUrl, { waitUntil: 'networkidle' });
await settle();
await page.screenshot({ path: resolve(outDir, 'workbench.png') });

await pickExample(/تیر ساده/);
await page.screenshot({ path: resolve(outDir, 'beam.png') });

await pickExample(/خرپای وارن/);
await page.getByRole('button', { name: /محوری N/ }).click();
await settle();
await page.screenshot({ path: resolve(outDir, 'truss.png') });

await pickExample(/قاب دو طبقه/);
await page.getByRole('button', { name: /لنگر خمشی M/ }).click();
await page.getByRole('button', { name: /برش V/ }).click();
await settle();
await page.screenshot({ path: resolve(outDir, 'frame-shear.png') });

await pickExample(/قاب پرتال/);
await page.getByRole('button', { name: /گزارش/ }).click();
await page.waitForTimeout(450);
await page.screenshot({ path: resolve(outDir, 'report.png') });
await page.keyboard.press('Escape');
await page.waitForTimeout(250);

// editing view: select the beam (element 2) from the results table, then open the model tab
await page.locator('table.data-table.compact tbody tr').nth(1).click();
await page.getByRole('tab', { name: /مدل و ویرایش/ }).click();
await settle();
await page.screenshot({ path: resolve(outDir, 'editor.png') });

// mobile
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await mobile.goto(baseUrl, { waitUntil: 'networkidle' });
await mobile.evaluate(() => document.fonts.ready);
await mobile.waitForTimeout(500);
await mobile.screenshot({ path: resolve(outDir, 'mobile.png') });

await browser.close();
if (errors.length) {
  console.error('page errors:', errors);
  process.exitCode = 1;
} else {
  console.log('screenshots written to', outDir);
}
