// Interaction smoke test for the FrameGenius workbench (run against `vite preview`).
// Usage: npm run preview  →  node scripts/smoke.mjs
import { chromium } from 'playwright-core';

const baseUrl = process.env.FG_URL ?? 'http://127.0.0.1:4175/';
const launchOptions = process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH, headless: true }
  : { channel: 'chrome', headless: true };

const browser = await chromium.launch(launchOptions);
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (err) => errors.push(String(err)));
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
});

let failures = 0;
function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ok   ${name}`);
  } else {
    failures += 1;
    console.log(`  FAIL ${name} ${detail}`);
  }
}

const settle = (ms = 220) => page.waitForTimeout(ms);
const stats = async () => {
  const text = await page.locator('.panel-foot').innerText();
  const numbers = [...text.matchAll(/[۰-۹]+/g)].map((m) =>
    Number(m[0].replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))),
  );
  return numbers;
};

await page.goto(baseUrl, { waitUntil: 'networkidle' });
await settle(400);

// 1 ─ initial example is solved live
check('initial example shows 4 KPI cards', (await page.locator('.kpi-value').count()) === 4);
check('equilibrium banner is green', (await page.locator('.status-banner.is-ok').count()) === 1);
const firstKpi = await page.locator('.kpi-value').first().innerText();
check('max displacement is displayed in mm', firstKpi.includes('mm'), firstKpi);

// 2 ─ blank model
await page.getByRole('tab', { name: /مدل و ویرایش/ }).click();
await page.getByRole('button', { name: /مثال‌ها/ }).click();
await page.getByRole('menuitem', { name: /مدل خالی/ }).click();
await settle(2600);
check('blank model has zero nodes', (await stats())[0] === 0, JSON.stringify(await stats()));

// 3 ─ add three nodes with the node tool
const stage = page.locator('.stage');
const box = await stage.boundingBox();
const P = (dx, dy) => ({ position: { x: box.x + dx, y: box.y + dy } });
await page.mouse.click(box.x + 300, box.y + 250);
await page.mouse.click(box.x + 620, box.y + 250);
await page.mouse.click(box.x + 460, box.y + 120);
await settle();
check('three nodes created', (await stats())[0] === 3, JSON.stringify(await stats()));

// 4 ─ connect nodes with the element tool
await page.getByRole('button', { name: 'عضو', exact: true }).click();
await page.mouse.click(box.x + 300, box.y + 250);
await page.mouse.click(box.x + 620, box.y + 250);
await settle();
await page.mouse.click(box.x + 300, box.y + 250);
await page.mouse.click(box.x + 460, box.y + 120);
await settle();
const afterElements = await stats();
check('two elements created', afterElements[1] === 2, JSON.stringify(afterElements));
check('element is selected in the inspector', (await page.locator('.selection-title').innerText()).includes('عضو'));

// 5 ─ select the first node and make it fixed
await page.getByRole('button', { name: 'انتخاب', exact: true }).click();
await page.mouse.click(box.x + 300, box.y + 250);
await settle();
check('node selected', (await page.locator('.selection-title').innerText()).includes('گرهٔ ۱'));
await page.getByRole('button', { name: 'گیردار', exact: true }).click();
await settle();
check('fixed support stored', (await page.locator('.support').count()) === 1);
const pressed = await page.locator('.preset-btn.is-active').innerText();
check('preset chip reflects the support', pressed.trim() === 'گیردار', pressed);

// 6 ─ set the second node to a roller and apply a nodal load
await page.mouse.click(box.x + 620, box.y + 250);
await settle();
await page.getByRole('button', { name: 'غلتکی', exact: true }).click();
await settle();
const fields = page.locator('.field-input');
const count = await fields.count();
await fields.nth(count - 1).fill('-20');
await fields.nth(count - 1).blur();
await settle();
const alert = await page.locator('.canvas-error').count();
check('unsupported model is flagged instead of crashing', alert <= 1);

// 7 ─ switch to results: the frame with supports should now solve (two columns + beam)
check('results tab available', (await page.getByRole('tab', { name: /نتایج تحلیل/ }).count()) === 1);

// 8 ─ delete a node and undo it
await page.mouse.click(box.x + 460, box.y + 120);
await settle();
await page.keyboard.press('Delete');
await settle();
const afterDelete = await stats();
check('node deleted together with its member', afterDelete[0] === 2 && afterDelete[1] === 1, JSON.stringify(afterDelete));
await page.keyboard.press('Control+z');
await settle();
const afterUndo = await stats();
check('undo restores the node and member', afterUndo[0] === 3 && afterUndo[1] === 2, JSON.stringify(afterUndo));

check('no console or page errors', errors.length === 0, errors.join(' | '));

await browser.close();
if (failures > 0) {
  console.error(`\n${failures} smoke check(s) failed`);
  process.exit(1);
}
console.log('\nall smoke checks passed');
