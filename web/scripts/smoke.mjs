// End-to-end smoke test for the FrameGenius workbench (run against `vite preview`).
// Usage: npm run preview  →  node scripts/smoke.mjs
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const baseUrl = process.env.FG_URL ?? 'http://127.0.0.1:4175/';
const launchOptions = process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH, headless: true }
  : { channel: 'chrome', headless: true };

const browser = await chromium.launch(launchOptions);
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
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
const faToEn = (text) => text.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const stats = async () => {
  const meta = await page.locator('.model-strip-meta').innerText();
  const foot = await page.locator('.panel-foot').innerText();
  return [...meta.matchAll(/[۰-۹]+/g), ...foot.matchAll(/[۰-۹]+/g)].map((m) => Number(faToEn(m[0])));
};
const openExamples = async () => {
  await page.getByRole('button', { name: /مثال‌ها/ }).click();
  await settle(120);
};
const pickExample = async (pattern) => {
  await openExamples();
  await page.getByRole('menuitem', { name: pattern }).click();
  await settle(420);
};
const openExport = async () => {
  await page.getByRole('button', { name: /خروجی/ }).click();
  await settle(120);
};
const downloadVia = async (pattern) => {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: pattern }).click()]);
  const path = await download.path();
  return { name: download.suggestedFilename(), text: readFileSync(path, 'utf-8') };
};
const group = (heading) => page.locator('.group').filter({ has: page.locator('h3', { hasText: heading }) });

await page.goto(baseUrl, { waitUntil: 'networkidle' });
await settle(500);

// 1 ─ initial example is solved live
check('initial example shows 4 KPI cards', (await page.locator('.kpi-value').count()) === 4);
check('brand has no v2 badge and status is not live-analysis wording', (await page.locator('.brand-version').count()) === 0 && (await page.locator('.brand-name').innerText()).trim() === 'FrameGenius' && !(await page.locator('.solver-pill').innerText()).includes('تحلیل زنده'));
check('panel header is short and node/member counts appear once', (await page.locator('.panel-sub').count()) === 0 && (await page.locator('.panel-title').innerText()).trim() === 'نتایج' && !(await page.locator('.panel-foot').innerText()).includes('گره') && !(await page.locator('.panel-foot').innerText()).includes('عضو') && (await page.locator('.model-strip-meta').innerText()).includes('گره') && (await page.locator('.model-strip-meta').innerText()).includes('عضو'));
const contrastCheck = await page.evaluate(() => {
  const parse = (value) => {
    const hex = value.trim();
    if (hex.startsWith('#')) {
      const h = hex.slice(1);
      const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
      return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
    }
    const m = value.match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [0, 0, 0];
    return m.slice(0, 3);
  };
  const lum = (rgb) => {
    const [r, g, b] = rgb.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const l1 = lum(a);
    const l2 = lum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  const root = getComputedStyle(document.documentElement);
  const surface = parse(root.getPropertyValue('--surface'));
  const muted = parse(root.getPropertyValue('--muted'));
  const ink2 = parse(root.getPropertyValue('--ink-2'));
  return { muted: ratio(muted, surface), ink2: ratio(ink2, surface) };
});
check('muted and secondary text meet contrast on the surface', contrastCheck.muted >= 4.5 && contrastCheck.ink2 >= 4.5, JSON.stringify(contrastCheck));
check('equilibrium banner is green', (await page.locator('.status-banner.is-ok').count()) === 1);
const eqText = await page.locator('.status-banner.is-ok .status-sub').innerText();
check('equilibrium sums inside solver tolerance display as zero', eqText.includes('ΣFx = ۰') && eqText.includes('ΣFy = ۰') && eqText.includes('ΣM = ۰') && !eqText.includes('×۱۰'), eqText);
const firstKpi = await page.locator('.kpi-value').first().innerText();
check('max displacement is displayed in mm', firstKpi.includes('mm'), firstKpi);
check('view selector shows the default case', (await page.locator('.view-select select').inputValue()) === 'D');
check('workflow tabs are present', (await page.getByRole('tab', { name: 'مدل', exact: true }).count()) === 1 && (await page.getByRole('tab', { name: 'بارها', exact: true }).count()) === 1 && (await page.getByRole('tab', { name: 'نتایج', exact: true }).count()) === 1);
check('diagram toolbar is on the canvas', (await page.locator('.hud-diagrams').isVisible()) && (await page.locator('.hud-diagrams .diagram-btn').count()) === 5);
const palette = await page.evaluate(() => {
  const s = getComputedStyle(document.documentElement);
  return { load: s.getPropertyValue('--load').trim(), moment: s.getPropertyValue('--moment').trim() };
});
check('load and moment colors are distinct', palette.load.length > 0 && palette.moment.length > 0 && palette.load !== palette.moment, JSON.stringify(palette));
const svgDir = await page.locator('.diagram-label').first().evaluate((el) => {
  const s = getComputedStyle(el);
  return { direction: s.direction, unicodeBidi: s.unicodeBidi };
});
check('SVG diagram labels are LTR isolated', svgDir.direction === 'ltr' && svgDir.unicodeBidi === 'isolate', JSON.stringify(svgDir));
const loadDir = await page.locator('.load-label').first().evaluate((el) => {
  const s = getComputedStyle(el);
  return { direction: s.direction, unicodeBidi: s.unicodeBidi };
});
check('SVG load labels are LTR isolated', loadDir.direction === 'ltr' && loadDir.unicodeBidi === 'isolate', JSON.stringify(loadDir));
const rigidNodeCheck = await page.evaluate(() => {
  const dots = [...document.querySelectorAll('.app-shell .node-dot')];
  const solid = dots.every((el) => {
    const fill = getComputedStyle(el).fill;
    return fill !== 'none' && fill !== 'rgba(0, 0, 0, 0)' && fill !== 'rgb(255, 255, 255)';
  });
  return { count: dots.length, solid, hinges: document.querySelectorAll('.app-shell .hinge').length };
});
check(
  'all rigid nodes are small solid dots and only real hinges are hollow',
  (await page.locator('.support-fixed').count()) === 2 && rigidNodeCheck.count === 4 && rigidNodeCheck.solid && rigidNodeCheck.hinges === 0,
  JSON.stringify(rigidNodeCheck),
);
check('small origin zero under the left support is removed', (await page.locator('.canvas-muted').count()) === 0);
const panelTableCheck = await page.evaluate(() => {
  const cells = [...document.querySelectorAll('.data-table th, .data-table td')];
  const aligned = cells.length > 0 && cells.every((el) => getComputedStyle(el).textAlign === 'center');
  const tabular = cells.every((el) => getComputedStyle(el).fontVariantNumeric.includes('tabular-nums'));
  const clipped = cells.filter((el) => el.scrollWidth > el.clientWidth + 1).length;
  const panelText = document.querySelector('.panel')?.innerText ?? '';
  const kpiText = [...document.querySelectorAll('.kpi-value')].map((el) => el.textContent ?? '').join(' ');
  return { count: cells.length, aligned, tabular, clipped, grouping: panelText.includes('٬') || kpiText.includes('٬') };
});
check(
  'panel table headers and cells are aligned with tabular Persian numbers',
  panelTableCheck.count > 0 && panelTableCheck.aligned && panelTableCheck.tabular && panelTableCheck.clipped === 0 && !panelTableCheck.grouping,
  JSON.stringify(panelTableCheck),
);
const refLabels = await page.locator('.diagram-label').allTextContents();
check(
  'important moment labels are all present',
  ['−۱۴٫۲', '۵۷٫۹', '−۲۰٫۸', '−۶۸٫۷', '۴۶٫۹'].every((label) => refLabels.includes(label)),
  refLabels.join(' | '),
);
const locatedLabels = await page.locator('.diagram-label').evaluateAll((els) =>
  els.map((el) => ({
    text: el.textContent ?? '',
    element: el.getAttribute('data-element'),
    station: Number(el.getAttribute('data-station-x')),
    position: el.getAttribute('data-label-position'),
    value: Number(el.getAttribute('data-value')),
  })),
);
const labelAt = (text, element, station) =>
  locatedLabels.find((label) => label.text === text && label.element === String(element) && Math.abs(label.station - station) < 1e-6);
const spanLabel = labelAt('۴۶٫۹', 2, 2.6010638297872335);
check(
  'diagram labels keep end and span values at their actual stations',
  Boolean(
    labelAt('−۱۴٫۲', 1, 0)?.position === 'start' &&
      labelAt('۵۷٫۹', 3, 4)?.position === 'end' &&
      labelAt('−۲۰٫۸', 2, 0)?.position === 'start' &&
      labelAt('−۶۸٫۷', 2, 6)?.position === 'end' &&
      spanLabel?.position === 'interior' &&
      Math.abs(spanLabel.value - 46.8584749704048) < 1e-6,
  ),
  JSON.stringify(locatedLabels),
);
const labelCheck = await page.evaluate(() => {
  const boxOf = (el, inset = 0) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + inset, y: r.top + inset, w: Math.max(0, r.width - inset * 2), h: Math.max(0, r.height - inset * 2) };
  };
  const overlaps = (a, b) => !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
  const boxes = [...document.querySelectorAll('.diagram-label')].map((el) => ({ text: el.textContent ?? '', ...boxOf(el, 1) }));
  let overlapsCount = 0;
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      if (overlaps(boxes[i], boxes[j])) overlapsCount += 1;
    }
  }
  let duplicates = 0;
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i];
      const b = boxes[j];
      if (a.text === b.text && Math.hypot(a.x + a.w / 2 - (b.x + b.w / 2), a.y + a.h / 2 - (b.y + b.h / 2)) < 18) duplicates += 1;
    }
  }
  const external = [
    ...[...document.querySelectorAll('.load-label')].map((el) => ({ kind: 'load-label', text: el.textContent ?? '', ...boxOf(el) })),
  ];
  let externalOverlaps = 0;
  const externalHits = [];
  for (const label of boxes) {
    for (const item of external) {
      if (overlaps(label, item)) {
        externalOverlaps += 1;
        if (externalHits.length < 6) externalHits.push(`${label.text}×${item.kind}${item.text ? `(${item.text})` : ''}`);
      }
    }
  }
  return { count: boxes.length, overlaps: overlapsCount, duplicates, externalOverlaps, externalHits };
});
check(
  'diagram labels do not overlap or duplicate, and avoid load text',
  labelCheck.overlaps === 0 && labelCheck.duplicates === 0 && labelCheck.externalOverlaps === 0,
  JSON.stringify(labelCheck),
);
const haloCheck = await page.evaluate(() => {
  const labels = [...document.querySelectorAll('.diagram-label, .load-label, .node-label, .settle-label')];
  return {
    count: labels.length,
    white: labels.filter((el) => getComputedStyle(el).stroke === 'rgb(255, 255, 255)').length,
    paint: labels.every((el) => getComputedStyle(el).paintOrder.includes('stroke')),
  };
});
check('all value labels have a white halo', haloCheck.count > 0 && haloCheck.white === haloCheck.count && haloCheck.paint, JSON.stringify(haloCheck));
const loadBounds = await page.evaluate(() => {
  const stage = document.querySelector('.stage')?.getBoundingClientRect();
  if (!stage) return false;
  return [...document.querySelectorAll('.load-label')].every((el) => {
    const r = el.getBoundingClientRect();
    return r.left >= stage.left - 1 && r.right <= stage.right + 1 && r.top >= stage.top - 1 && r.bottom <= stage.bottom + 1;
  });
});
check('load labels stay inside the canvas', loadBounds);
const member2Box = await page.locator('.member').nth(1).boundingBox();
if (member2Box) {
  await page.mouse.move(member2Box.x + member2Box.width / 2, member2Box.y + member2Box.height / 2);
  await page.waitForSelector('.hover-card', { timeout: 2000 });
}
const hoverText = (await page.locator('.hover-card').count()) ? await page.locator('.hover-card').innerText() : '';
check('hover on a member shows x, M, V, N and displacement', hoverText.includes('عضو ۲') && hoverText.includes('x =') && hoverText.includes('M') && hoverText.includes('V') && hoverText.includes('N') && hoverText.includes('δ'), hoverText.replace(/\n/g, ' | '));
await page.mouse.move(10, 10);
await settle(120);
check('hover card hides when leaving the member', (await page.locator('.hover-card').count()) === 0);
await page.locator('.hud-zoom button[title="تنظیم دید روی مدل"]').click();
await settle(250);
const fitCheck = await page.evaluate(() => {
  const boxOf = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  };
  const overlaps = (a, b) => !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
  const huds = [...document.querySelectorAll('.hud, .canvas-error')]
    .map((el) => boxOf(el))
    .filter((b) => b.w > 0 && b.h > 0);
  const model = [...document.querySelectorAll('.member, .node-label, .load-label, .diagram-label')]
    .map((el) => boxOf(el))
    .filter((b) => b.w > 0 && b.h > 0);
  let hits = 0;
  for (const item of model) for (const hud of huds) if (overlaps(item, hud)) hits += 1;
  return { huds: huds.length, model: model.length, hits };
});
check('fit to screen leaves margin around canvas HUD controls', fitCheck.huds > 0 && fitCheck.model > 0 && fitCheck.hits === 0, JSON.stringify(fitCheck));
const fitContent = await page.evaluate(() => {
  const svg = document.querySelector('.stage-svg')?.getBoundingClientRect();
  const content = document.querySelector('.fit-content')?.getBoundingClientRect();
  if (!svg || !content) return null;
  return {
    inside:
      content.left >= svg.left - 1 &&
      content.right <= svg.right + 1 &&
      content.top >= svg.top - 1 &&
      content.bottom <= svg.bottom + 1,
    margin: Math.round(Math.min(content.left - svg.left, svg.right - content.right, content.top - svg.top, svg.bottom - content.bottom)),
  };
});
check('fit to screen keeps diagram and label content inside the canvas', Boolean(fitContent) && fitContent.inside && fitContent.margin >= 0, JSON.stringify(fitContent));

// 2 ─ every bundled example loads and solves
const exampleChecks = [
  [/^قاب یک‌دهانه /, { nodes: 4, elements: 3 }],
  [/^تیر ساده /, { nodes: 3, elements: 2 }],
  [/^تیر طره‌ای /, { nodes: 2, elements: 1 }],
  [/^خرپای وارن /, { nodes: 5, elements: 7 }],
  [/^تیر مهارشده /, { nodes: 3, elements: 2 }],
  [/^قاب دو طبقه /, { nodes: 6, elements: 6 }],
  [/^بار متمرکز عضو /, { nodes: 2, elements: 1 }],
  [/^بار ذوزنقه‌ای جزئی /, { nodes: 2, elements: 1 }],
  [/^حالت‌ها و ترکیب‌های بار /, { nodes: 4, elements: 3 }],
  [/^نشست تکیه‌گاه /, { nodes: 2, elements: 1 }],
  [/^غلتک مایل /, { nodes: 3, elements: 2 }],
];
for (const [pattern, expected] of exampleChecks) {
  await pickExample(pattern);
  const s = await stats();
  const ok = (await page.locator('.solver-pill.is-ok').count()) === 1 && s[0] === expected.nodes && s[1] === expected.elements;
  check(`example ${pattern.source} loads and solves`, ok, JSON.stringify(s));
}

// 3 ─ feature-specific visuals
await pickExample(/^خرپای وارن /);
check('truss example uses only truss members without hinges', (await page.locator('.member-truss').count()) === 7 && (await page.locator('.hinge').count()) === 0);
const trussDrawingCheck = await page.evaluate(() => ({
  solid: [...document.querySelectorAll('.member-truss')].every((el) => getComputedStyle(el).strokeDasharray === 'none'),
  hollow: [...document.querySelectorAll('.node-dot.is-pin')].length === 5 &&
    [...document.querySelectorAll('.node-dot.is-pin')].every((el) => getComputedStyle(el).fill === 'rgb(255, 255, 255)'),
  rigid: document.querySelectorAll('.node-dot.is-rigid').length,
}));
check('truss members are solid and pin-joint nodes are hollow', trussDrawingCheck.solid && trussDrawingCheck.hollow && trussDrawingCheck.rigid === 0, JSON.stringify(trussDrawingCheck));
const trussCardText = await page.locator('.kpi').allInnerTexts();
check(
  'fully truss moment and shear cards show dashes instead of member zeroes',
  trussCardText.filter((text) => text.includes('لنگر خمشی') || text.includes('نیروی برشی')).every((text) => text.includes('—') && !text.includes('عضو ۱')),
  trussCardText.join(' | '),
);
const trussScaleCheck = await page.evaluate(() => {
  const scale = Number(document.querySelector('.stage-svg')?.getAttribute('data-deform-scale'));
  const note = document.querySelector('.hud-note')?.textContent ?? '';
  const latin = note.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
  const displayed = latin.match(/×\s*([0-9]+)/)?.[1];
  return { scale, displayed: displayed === undefined ? null : Number(displayed), deformed: document.querySelector('.stage-svg')?.getAttribute('data-deformed') };
});
check(
  'displayed deformation magnification is the actual uncapped drawing scale',
  trussScaleCheck.deformed === 'true' && Number.isFinite(trussScaleCheck.scale) && trussScaleCheck.scale > 0 && trussScaleCheck.displayed === Math.round(trussScaleCheck.scale),
  JSON.stringify(trussScaleCheck),
);
await page.getByRole('button', { name: /لنگر خمشی M/ }).click();
await page.getByRole('button', { name: /محوری N/ }).click();
await settle(350);
const axialLabels = await page.locator('.diagram-label').allTextContents();
check(
  'constant axial diagram labels nonzero members and marks zero-force members with ۰',
  axialLabels.length === 7 &&
    axialLabels.filter((text) => text === '۱۳٫۳').length === 2 &&
    axialLabels.filter((text) => text === '−۲۴٫۰').length === 2 &&
    axialLabels.filter((text) => text === '۰').length === 2,
  axialLabels.join(' | '),
);
await page.getByRole('button', { name: /محوری N/ }).click();
await page.getByRole('button', { name: /لنگر خمشی M/ }).click();
await settle(250);
const trussMemberBox = await page.locator('.member').first().boundingBox();
if (trussMemberBox) {
  await page.mouse.move(trussMemberBox.x + trussMemberBox.width / 2, trussMemberBox.y + trussMemberBox.height / 2);
  await page.waitForSelector('.hover-card', { timeout: 2000 });
}
const trussHoverText = (await page.locator('.hover-card').count()) ? await page.locator('.hover-card').innerText() : '';
check('truss hover shows axial force and displacement', trussHoverText.includes('N') && trussHoverText.includes('δ') && trussHoverText.includes('kN'), trussHoverText.replace(/\n/g, ' | '));
await page.mouse.move(10, 10);
await settle(100);
await pickExample(/^بار متمرکز عضو /);
check('member point load is drawn', (await page.locator('.point-load-dot').count()) === 1);
await pickExample(/^بار ذوزنقه‌ای جزئی /);
const trapLabel = (await page.locator('.load-label').first().textContent()) ?? '';
const trapKpis = await page.locator('.kpi-value').allInnerTexts();
check(
  'partial trapezoidal load shows both intensities and span',
  trapLabel.includes('→') && trapLabel.includes('۱۰٫۰') && trapLabel.includes('۲۰٫۰') && trapLabel.includes('۱٫۰–۴٫۰'),
  trapLabel,
);
check('partial trapezoidal load matches the analytical moment', trapKpis.some((text) => text.includes('۵۰٫۶۴')), trapKpis.join(' | '));
await page.getByRole('tab', { name: 'بارها', exact: true }).click();
await settle(200);
const trapInputs = await group('بارهای گسترده').locator('.load-card').first().locator('input').evaluateAll((els) => els.map((el) => el.value));
check('partial load card keeps a = 1 and b = 4', trapInputs.includes('1') && trapInputs.includes('4'), trapInputs.join(','));
await page.getByRole('tab', { name: 'نتایج', exact: true }).click();
await settle(200);
await pickExample(/^نشست تکیه‌گاه /);
const settleLabel = (await page.locator('.settle-label').textContent()) ?? '';
const settleKpis = await page.locator('.kpi-value').allInnerTexts();
check('settlement marker is drawn', (await page.locator('.settle-label').count()) === 1);
check(
  'settlement example shows 10 mm settlement and analytical moment',
  settleLabel.includes('Δ') && settleLabel.includes('۱۰٫۰') && settleKpis.some((text) => text.includes('۲۳۱٫۶۹')),
  `${settleLabel} | ${settleKpis.join(' | ')}`,
);
await pickExample(/^غلتک مایل /);
check('inclined support angle is drawn', (await page.locator('.support-angle-label').count()) === 1);

// hinge release, undo and local axes
await pickExample(/^تیر مهارشده /);
check('propped beam example draws one hinge release', (await page.locator('.hinge').count()) === 1);
await page.getByRole('tab', { name: 'جداول', exact: true }).click();
await settle(200);
await page.locator('.data-table tbody tr').nth(3).click();
await settle(200);
await page.getByRole('tab', { name: 'مدل', exact: true }).click();
await settle(200);
const hingeChecked = await page.locator('.check-chip').filter({ hasText: 'مفصل ابتدا' }).locator('input').isChecked();
check('hinge release is shown in the member inspector', hingeChecked);
await page.locator('.check-chip').filter({ hasText: 'مفصل ابتدا' }).click();
await settle(300);
check(
  'removing the hinge release updates the model and keeps it solvable',
  (await page.locator('.hinge').count()) === 0 && (await page.locator('.solver-pill.is-ok').count()) === 1,
);
await page.getByRole('button', { name: 'واگرد' }).click();
await settle(300);
check(
  'undo restores the hinge release',
  (await page.locator('.hinge').count()) === 1 && (await page.locator('.solver-pill.is-ok').count()) === 1,
);

const inclinedLocal = {
  name: 'تیر مایل با بار محلی',
  nodes: [
    { id: 1, x: 0, y: 0 },
    { id: 2, x: 4, y: 3 },
  ],
  elements: [{ id: 1, i: 1, j: 2, type: 'frame', E: 200e6, A: 0.01, I: 0.0002, hinge_i: false, hinge_j: false }],
  supports: [
    { node: 1, ux: true, uy: true, rz: false },
    { node: 2, ux: false, uy: true, rz: false },
  ],
  distributed_loads: [{ element: 1, wx: 0, wy: -10, axes: 'local' }],
};
await page.locator('input[type=file]').setInputFiles({
  name: 'inclined-local.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(inclinedLocal)),
});
await settle(600);
const localKpis = await page.locator('.kpi-value').allInnerTexts();
check(
  'inclined member with local load solves with analytical moment',
  (await page.locator('.solver-pill.is-ok').count()) === 1 && localKpis.some((text) => text.includes('۳۱٫۲۵')),
  localKpis.join(' | '),
);
await page.getByRole('tab', { name: 'بارها', exact: true }).click();
await settle(200);
const localCard = group('بارهای گسترده').locator('.load-card').first();
check(
  'local axes load is selected in the loads panel',
  (await localCard.getByRole('tab', { name: 'محورهای محلی' }).getAttribute('aria-selected')) === 'true',
);
await localCard.getByRole('tab', { name: 'محورهای سراسری' }).click();
await settle(350);
await page.getByRole('tab', { name: 'نتایج', exact: true }).click();
await settle(250);
const globalKpis = await page.locator('.kpi-value').allInnerTexts();
check('switching the load to global axes changes the response', globalKpis.some((text) => text.includes('۲۵٫۰۰')), globalKpis.join(' | '));
await page.getByRole('tab', { name: 'بارها', exact: true }).click();
await settle(200);
await group('بارهای گسترده').locator('.load-card').first().getByRole('tab', { name: 'محورهای محلی' }).click();
await settle(350);
await page.getByRole('tab', { name: 'نتایج', exact: true }).click();
await settle(250);
const localAgainKpis = await page.locator('.kpi-value').allInnerTexts();
check('switching back to local axes restores the local response', localAgainKpis.some((text) => text.includes('۳۱٫۲۵')), localAgainKpis.join(' | '));

// 4 ─ combinations, envelope and trace
await pickExample(/^حالت‌ها و ترکیب‌های بار /);
check('combinations example opens in envelope view', (await page.locator('.view-select select').inputValue()) === 'envelope');
check('source table lists 4 cases + 10 combinations', (await page.locator('.source-table tbody tr').count()) === 14);
const envReactionCheck = await page.evaluate(() => {
  const table = document.querySelector('.envelope-reactions-table');
  if (!table) return null;
  const rows = [...table.querySelectorAll('tbody tr')];
  const cells = [...table.querySelectorAll('th, td')];
  const wrap = table.closest('.table-wrap');
  return {
    cols: table.querySelectorAll('thead th').length,
    rows: rows.length,
    maxRows: rows.filter((r) => r.dataset.row === 'max').length,
    minRows: rows.filter((r) => r.dataset.row === 'min').length,
    clipped: cells.filter((el) => el.scrollWidth > el.clientWidth + 1).length,
    wrapScroll: wrap?.scrollWidth ?? 0,
    wrapClient: wrap?.clientWidth ?? 0,
  };
});
check(
  'envelope reactions table fits the panel with separate max/min rows',
  Boolean(envReactionCheck) &&
    envReactionCheck.cols === 5 &&
    envReactionCheck.maxRows === 2 &&
    envReactionCheck.minRows === 2 &&
    envReactionCheck.clipped === 0 &&
    envReactionCheck.wrapScroll <= envReactionCheck.wrapClient + 1,
  JSON.stringify(envReactionCheck),
);
const envSmooth = await page.evaluate(() => {
  const lines = [...document.querySelectorAll('[data-envelope-line]')];
  return {
    count: lines.length,
    minSegments: lines.length ? Math.min(...lines.map((el) => ((el.getAttribute('d') ?? '').match(/L/g) ?? []).length)) : 0,
  };
});
check('envelope diagram uses dense stations for smooth curves', envSmooth.count >= 2 && envSmooth.minSegments >= 100, JSON.stringify(envSmooth));
const envLabelLocations = await page.locator('.diagram-label').evaluateAll((els) =>
  els.map((el) => ({
    text: el.textContent ?? '',
    element: el.getAttribute('data-element'),
    station: Number(el.getAttribute('data-station-x')),
    position: el.getAttribute('data-label-position'),
  })),
);
const envLabelAt = (text, element, station) =>
  envLabelLocations.find((label) => label.text === text && label.element === String(element) && Math.abs(label.station - station) < 1e-6);
check(
  'envelope labels keep end and interior values at their actual stations',
  Boolean(
    envLabelAt('۷۳٫۷', 1, 0)?.position === 'start' &&
      envLabelAt('۷۳٫۴', 3, 4)?.position === 'end' &&
      envLabelAt('۱۲۰٫۲', 2, 3)?.position === 'interior',
  ),
  JSON.stringify(envLabelLocations),
);
const envButtons = await page.evaluate(() =>
  [...document.querySelectorAll('.hud-diagrams .diagram-btn')].map((b) => ({
    text: (b.textContent ?? '').trim(),
    disabled: b.disabled,
    title: b.title,
    aria: b.getAttribute('aria-label') ?? '',
  })),
);
const envDeformed = envButtons.find((b) => b.text === 'δ');
const envLoads = envButtons.find((b) => b.text === 'بار');
const envMoment = envButtons.find((b) => b.text === 'M');
check(
  'envelope view disables no-op deformed and load buttons with explanatory tooltips',
  Boolean(envDeformed && envLoads && envMoment) &&
    envDeformed.disabled &&
    envLoads.disabled &&
    !envMoment.disabled &&
    envDeformed.title.includes('نمای پوش') &&
    envLoads.title.includes('نمای پوش') &&
    envDeformed.aria.includes('نمای پوش') &&
    envLoads.aria.includes('نمای پوش'),
  JSON.stringify(envButtons),
);
const sourceFit = await page.evaluate(() => {
  const wrap = document.querySelector('.source-table-wrap');
  const table = document.querySelector('.source-table');
  const cells = [...document.querySelectorAll('.source-table th, .source-table td')];
  const clipped = cells.filter((el) => el.scrollWidth > el.clientWidth + 1).length;
  const aligned = cells.every((el) => getComputedStyle(el).textAlign === 'center');
  const terms = [...document.querySelectorAll('.source-table .combo-term')];
  const termsUnbroken = terms.length > 0 && terms.every((el) => getComputedStyle(el).whiteSpace === 'nowrap' && el.getClientRects().length === 1);
  return {
    wrapScroll: wrap?.scrollWidth ?? 0,
    wrapClient: wrap?.clientWidth ?? 0,
    tableScroll: table?.scrollWidth ?? 0,
    tableClient: table?.clientWidth ?? 0,
    clipped,
    aligned,
    terms: terms.length,
    termsUnbroken,
  };
});
check(
  'states and combinations table fits the panel without horizontal scroll',
  sourceFit.wrapScroll <= sourceFit.wrapClient + 1 && sourceFit.tableScroll <= sourceFit.tableClient + 1 && sourceFit.clipped === 0 && sourceFit.aligned && sourceFit.termsUnbroken,
  JSON.stringify(sourceFit),
);
check('envelope banner is shown', (await page.locator('.status-banner.is-info').count()) === 1);
const envMemberBox = await page.locator('.member').nth(1).boundingBox();
if (envMemberBox) {
  await page.mouse.move(envMemberBox.x + envMemberBox.width / 2, envMemberBox.y + envMemberBox.height / 2);
  await page.waitForSelector('.hover-card', { timeout: 2000 });
}
const envHoverText = (await page.locator('.hover-card').count()) ? await page.locator('.hover-card').innerText() : '';
check('envelope hover shows force ranges and max displacement', envHoverText.includes('…') && envHoverText.includes('بیشینه') && envHoverText.includes('M') && envHoverText.includes('δ'), envHoverText.replace(/\n/g, ' | '));
await page.mouse.move(10, 10);
await settle(100);
await page.getByRole('tab', { name: 'پوش', exact: true }).click();
await settle(200);
check('envelope sub-tab lists governing sources', (await page.locator('.data-table tbody tr').count()) >= 3);
await page.getByRole('tab', { name: 'مسیر محاسبه' }).click();
await settle(250);
check('trace shows the stiffness matrix', (await page.locator('.matrix-table').count()) >= 1);
check('trace shows the equilibrium check', (await page.locator('.status-banner.is-ok').count()) === 1);
const traceSteps = await page.evaluate(() => {
  const steps = [...document.querySelectorAll('.trace-step')];
  return {
    count: steps.length,
    titles: steps.map((el) => el.querySelector('summary')?.innerText ?? ''),
    formulas: steps.map((el) => el.querySelector('.trace-step-formula')?.textContent ?? ''),
    open: steps.filter((el) => el.open).length,
    dofRows: document.querySelectorAll('.trace-dof-table tbody tr').length,
    loadRows: document.querySelectorAll('.trace-load-table tbody tr').length,
    memberDetails: document.querySelectorAll('.member-trace').length,
    inlineMatrices: document.querySelectorAll('.trace-inline-matrix').length,
  };
});
check(
  'trace has four numbered collapsible steps with formulas and real data',
  traceSteps.count === 4 &&
    ['گام ۱', 'گام ۲', 'گام ۳', 'گام ۴'].every((label, index) => traceSteps.titles[index]?.includes(label)) &&
    traceSteps.formulas.every((text) => text.length > 0) &&
    traceSteps.open >= 1 &&
    traceSteps.dofRows >= 9 &&
    traceSteps.loadRows >= 1 &&
    traceSteps.memberDetails >= 2 &&
    traceSteps.inlineMatrices >= 4,
  JSON.stringify(traceSteps),
);
const formulaCheck = await page.evaluate(() => {
  const formulas = [...document.querySelectorAll('.formula')];
  return {
    count: formulas.length,
    ltr: formulas.every((el) => {
      const style = getComputedStyle(el);
      return style.direction === 'ltr' && style.unicodeBidi === 'isolate';
    }),
    subs: formulas.reduce((sum, el) => sum + el.querySelectorAll('sub').length, 0),
    sups: formulas.reduce((sum, el) => sum + el.querySelectorAll('sup').length, 0),
  };
});
check(
  'trace formulas are LTR with real subscripts and superscripts',
  formulaCheck.count >= 8 && formulaCheck.ltr && formulaCheck.subs >= 10 && formulaCheck.sups >= 2,
  JSON.stringify(formulaCheck),
);
const dofLabelCheck = await page.evaluate(() => {
  const cells = [...document.querySelectorAll('.trace-dof-table tbody tr')].slice(0, 4).map((tr) => tr.querySelector('td')?.textContent ?? '');
  return { cells, persian: cells.length > 0 && cells.every((text) => /^[۰-۹]+:/.test(text)), ascii: cells.some((text) => /[0-9]/.test(text)) };
});
check('trace DOF labels use Persian node numbers', dofLabelCheck.persian && !dofLabelCheck.ascii, JSON.stringify(dofLabelCheck));
const traceLayout = await page.evaluate(() => {
  const steps = [...document.querySelectorAll('.trace-step')];
  const blocks = [...document.querySelectorAll('.trace-block')];
  const first = steps[0];
  return {
    steps: steps.length,
    stepsClipped: steps.filter((el) => el.scrollHeight > el.clientHeight + 1).length,
    blocksClipped: blocks.filter((el) => el.scrollHeight > el.clientHeight + 1).length,
    firstStepHeight: first?.getBoundingClientRect().height ?? 0,
    firstBodyHeight: first?.querySelector('.trace-step-body')?.getBoundingClientRect().height ?? 0,
  };
});
check(
  'trace steps and blocks expand to show their full content',
  traceLayout.steps === 4 &&
    traceLayout.stepsClipped === 0 &&
    traceLayout.blocksClipped === 0 &&
    traceLayout.firstStepHeight > traceLayout.firstBodyHeight,
  JSON.stringify(traceLayout),
);
await page.locator('.trace-step summary').first().click();
await settle(120);
const collapsed = await page.locator('.trace-step').first().evaluate((el) => el.open);
await page.locator('.trace-step summary').first().click();
await settle(120);
const reopened = await page.locator('.trace-step').first().evaluate((el) => el.open);
check('trace steps collapse and expand', collapsed === false && reopened === true, `${collapsed}/${reopened}`);
const kffBlock = page.locator('.trace-block').filter({ hasText: 'K_ff' }).first();
if ((await kffBlock.count()) > 0) {
  await kffBlock.locator('summary').click();
  await settle(150);
}
const traceCheck = await page.evaluate(() => {
  const matrixTables = [...document.querySelectorAll('.matrix-table')];
  const vectorTables = [...document.querySelectorAll('.vector-table')];
  const wraps = [...document.querySelectorAll('.matrix-wrap')];
  const ltr = [...matrixTables, ...vectorTables, ...wraps].every((el) => getComputedStyle(el).direction === 'ltr');
  const firstMatrix = matrixTables[0];
  const headerCells = firstMatrix ? [...firstMatrix.querySelectorAll('thead th')] : [];
  const firstRow = firstMatrix?.querySelector('tbody tr');
  const rowHeader = firstRow?.querySelector('th');
  const firstData = firstRow?.querySelector('td');
  const headerOrder = Boolean(
    headerCells.length >= 3 &&
      headerCells[0].getBoundingClientRect().x < headerCells[1].getBoundingClientRect().x &&
      headerCells[1].getBoundingClientRect().x < headerCells[2].getBoundingClientRect().x &&
      rowHeader &&
      firstData &&
      rowHeader.getBoundingClientRect().x < firstData.getBoundingClientRect().x,
  );
  const scales = [...document.querySelectorAll('.matrix-scale')].map((el) => el.textContent ?? '');
  const scaleOk = scales.length >= 4 && scales.every((text) => text.includes('ضریب مشترک'));
  const scaleFormat = scales.length >= 4 && scales.every((text) => /ضریب مشترک:\s*(۱|×۱۰[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+)/.test(text.replace(/\s+/g, ' ')));
  const toEn = (text) => text.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  const sigDigits = (text) => {
    const mantissa = toEn(text).replace('−', '-').split('×')[0];
    return mantissa.replace(/[-.]/g, '').replace(/^0+/, '').length;
  };
  const cells = [...document.querySelectorAll('.matrix-table td')];
  const nonzeroCells = cells.filter((el) => !el.classList.contains('is-zero'));
  const significantOk = nonzeroCells.length > 0 && nonzeroCells.every((el) => sigDigits(el.textContent ?? '') >= 3);
  const sticky = [...document.querySelectorAll('.matrix-table thead th, .matrix-table tbody th')].every(
    (el) => getComputedStyle(el).position === 'sticky',
  );
  const corner = document.querySelector('.matrix-table thead th.matrix-corner');
  const cornerSticky = Boolean(corner && getComputedStyle(corner).position === 'sticky' && Number(getComputedStyle(corner).zIndex) >= 3);
  const zeroConsistent = cells.every(
    (el) => (el.classList.contains('is-zero') && el.textContent === '۰') || (!el.classList.contains('is-zero') && el.textContent !== '۰'),
  );
  const clipped = cells.filter((el) => el.scrollWidth > el.clientWidth + 1).length;
  const statsText = document.querySelector('.trace-stats')?.innerText ?? '';
  const statsCount = document.querySelectorAll('.trace-stats > div').length;
  const noGrouping = !(document.querySelector('.panel')?.innerText ?? '').includes('٬');
  return {
    matrixCount: matrixTables.length,
    vectorCount: vectorTables.length,
    ltr,
    headerOrder,
    scaleOk,
    scaleFormat,
    significantOk,
    scales: scales.slice(0, 4),
    sticky,
    cornerSticky,
    zeroConsistent,
    clipped,
    statsCount,
    noKZoomCard: !statsText.includes('درشت‌نمایی K'),
    noGrouping,
  };
});
check(
  'matrices K, K_ff and vectors are LTR with common scale labels',
  traceCheck.matrixCount >= 3 && traceCheck.vectorCount >= 2 && traceCheck.ltr && traceCheck.headerOrder && traceCheck.scaleOk && traceCheck.scaleFormat,
  JSON.stringify(traceCheck),
);
check(
  'matrix nonzero entries show at least three significant digits',
  traceCheck.significantOk,
  JSON.stringify(traceCheck),
);
check(
  'matrix headers and title column are sticky and cells are not clipped',
  traceCheck.sticky && traceCheck.cornerSticky && traceCheck.clipped === 0 && traceCheck.zeroConsistent,
  JSON.stringify(traceCheck),
);
check('K zoom card is removed and trace numbers have no grouping gaps', traceCheck.statsCount === 5 && traceCheck.noKZoomCard && traceCheck.noGrouping, JSON.stringify(traceCheck));
const stickyScroll = await page.evaluate(() => {
  const wrap = document.querySelector('.matrix-wrap');
  if (!wrap) return null;
  wrap.scrollLeft = 120;
  wrap.scrollTop = 80;
  const wr = wrap.getBoundingClientRect();
  const corner = wrap.querySelector('thead th.matrix-corner')?.getBoundingClientRect();
  const rowHead = wrap.querySelector('tbody th')?.getBoundingClientRect();
  const head = wrap.querySelector('thead th:nth-child(2)')?.getBoundingClientRect();
  return {
    cornerAtTopLeft: Boolean(corner && Math.abs(corner.left - wr.left) <= 2 && Math.abs(corner.top - wr.top) <= 2),
    rowHeadAtLeft: Boolean(rowHead && Math.abs(rowHead.left - wr.left) <= 2),
    headAtTop: Boolean(head && Math.abs(head.top - wr.top) <= 2),
  };
});
check(
  'sticky matrix headers stay in place while scrolling',
  Boolean(stickyScroll) && stickyScroll.cornerAtTopLeft && stickyScroll.rowHeadAtLeft && stickyScroll.headAtTop,
  JSON.stringify(stickyScroll),
);
await page.locator('.matrix-expand-btn').first().click();
await page.waitForSelector('.matrix-modal', { timeout: 2000 });
const modalCheck = await page.evaluate(() => {
  const modal = document.querySelector('.matrix-modal');
  const table = document.querySelector('.matrix-modal .matrix-table');
  const wrap = document.querySelector('.matrix-modal .matrix-wrap');
  const title = document.querySelector('.matrix-modal-title')?.textContent ?? '';
  const scale = document.querySelector('.matrix-modal-sub')?.textContent ?? '';
  const cells = [...document.querySelectorAll('.matrix-modal .matrix-table td')];
  return {
    width: modal?.getBoundingClientRect().width ?? 0,
    title,
    scale,
    ltr: Boolean(table && getComputedStyle(table).direction === 'ltr'),
    clipped: cells.filter((el) => el.scrollWidth > el.clientWidth + 1).length,
    scrollable: Boolean(wrap && wrap.scrollWidth >= wrap.clientWidth),
  };
});
check(
  'matrix maximize opens a wide LTR window with scale and no clipped numbers',
  modalCheck.width > 800 && modalCheck.title.includes('K') && modalCheck.scale.includes('ضریب مشترک') && modalCheck.ltr && modalCheck.clipped === 0,
  JSON.stringify(modalCheck),
);
await page.keyboard.press('Escape');
await settle(200);
check('matrix maximize closes with Escape', (await page.locator('.matrix-modal').count()) === 0);
await page.getByRole('tab', { name: 'خلاصه', exact: true }).click();
await settle(150);
await page.locator('.view-select select').selectOption('1.2D+1.0L+1.6W');
await settle(250);
check('switching to a combination updates the view', (await page.locator('.view-factors').innerText()).replace(/\s+/g, '').includes('1.2D+1.0L+1.6W'));
check('combination view stays in equilibrium', (await page.locator('.status-banner.is-ok').count()) === 1);

// 5 ─ blank model, drawing tools, supports, loads, undo
await openExamples();
await page.getByRole('menuitem', { name: /مدل خالی/ }).click();
await settle(400);
check('blank model has zero nodes', (await stats())[0] === 0, JSON.stringify(await stats()));
const errorBanner = await page.locator('.analysis-error').innerText();
const canvasError = await page.locator('.canvas-error').innerText();
check('analysis error is clear in panel and canvas', errorBanner.includes('تحلیل انجام نشد') && errorBanner.includes('گره') && canvasError.includes('تحلیل انجام نشد') && canvasError.includes('گره'), `${errorBanner} | ${canvasError}`);
const stage = page.locator('.stage');
const box = await stage.boundingBox();
const click = async (dx, dy) => {
  await page.mouse.click(box.x + dx, box.y + dy);
  await settle(120);
};
await click(300, 250);
await click(620, 250);
await click(460, 120);
check('three nodes created with the node tool', (await stats())[0] === 3, JSON.stringify(await stats()));
await page.getByRole('button', { name: 'عضو', exact: true }).click();
await click(300, 250);
await click(620, 250);
await click(300, 250);
await click(460, 120);
const afterElements = await stats();
check('two elements created with the element tool', afterElements[1] === 2, JSON.stringify(afterElements));
check('element is selected in the inspector', (await page.locator('.selection-title').innerText()).includes('عضو'));
await page.getByRole('button', { name: 'انتخاب', exact: true }).click();
await click(300, 250);
check('node selected', (await page.locator('.selection-title').innerText()).includes('گرهٔ ۱'));
await page.getByRole('button', { name: 'گیردار', exact: true }).click();
await settle(200);
check('fixed support stored', (await page.locator('.support').count()) === 1);
check('preset chip reflects the support', (await page.locator('.preset-btn.is-active').innerText()).trim() === 'گیردار');
await click(620, 250);
await page.getByRole('button', { name: 'غلتکی', exact: true }).click();
await settle(200);
check('roller support stored', (await page.locator('.support').count()) === 2);
await group('بارهای گرهی').getByRole('button', { name: /افزودن بار/ }).click();
await settle(200);
const fyField = group('بارهای گرهی').locator('.load-card .field').filter({ hasText: 'Fy' }).locator('input');
await fyField.fill('-20');
await fyField.blur();
await settle(350);
check('nodal load added through the inspector', (await stats())[2] === 1, JSON.stringify(await stats()));
check('model with fixed + roller supports solves', (await page.locator('.solver-pill.is-ok').count()) === 1);
await page.getByRole('tab', { name: 'نتایج', exact: true }).click();
await settle(250);
check('results tab shows 4 KPI cards', (await page.locator('.kpi-value').count()) === 4);
await page.getByRole('tab', { name: 'مدل', exact: true }).click();
await settle(150);
await click(460, 120);
await page.keyboard.press('Delete');
await settle(250);
const afterDelete = await stats();
check('node deleted together with its member', afterDelete[0] === 2 && afterDelete[1] === 1, JSON.stringify(afterDelete));
await page.keyboard.press('Control+z');
await settle(250);
const afterUndo = await stats();
check('undo restores the node and member', afterUndo[0] === 3 && afterUndo[1] === 2, JSON.stringify(afterUndo));
await page.keyboard.press('Control+Shift+z');
await settle(250);
const afterRedo = await stats();
check('redo restores the deleted node and member', afterRedo[0] === 2 && afterRedo[1] === 1, JSON.stringify(afterRedo));
await page.keyboard.press('Control+z');
await settle(250);
const undoIcons = await page.evaluate(() => ({
  undo: document.querySelector('button[aria-label="واگرد"] svg path')?.getAttribute('d') ?? '',
  redo: document.querySelector('button[aria-label="از نو"] svg path')?.getAttribute('d') ?? '',
}));
check('undo and redo icons point in the RTL direction', undoIcons.undo.startsWith('M15 7l5 5') && undoIcons.redo.startsWith('M9 7L4 12'), JSON.stringify(undoIcons));
const historyButtons = await page.evaluate(() => ({
  undoDisabled: document.querySelector('button[aria-label="واگرد"]')?.disabled ?? null,
  redoDisabled: document.querySelector('button[aria-label="از نو"]')?.disabled ?? null,
}));
check('undo and redo buttons reflect available history', historyButtons.undoDisabled === false && historyButtons.redoDisabled === false, JSON.stringify(historyButtons));
await page.getByRole('button', { name: 'از نو' }).click();
await settle(250);
const afterRedoButton = await stats();
check('redo button restores the deleted node and member', afterRedoButton[0] === 2 && afterRedoButton[1] === 1, JSON.stringify(afterRedoButton));
await page.getByRole('button', { name: 'واگرد' }).click();
await settle(250);
const afterUndoButton = await stats();
check('undo button restores the node and member', afterUndoButton[0] === 3 && afterUndoButton[1] === 2, JSON.stringify(afterUndoButton));
await page.getByRole('button', { name: 'گره', exact: true }).click();
await click(700, 300);
await settle(250);
const afterNewEdit = await stats();
const redoAfterEdit = await page.getByRole('button', { name: 'از نو' }).isDisabled();
check('a new edit clears the redo stack', afterNewEdit[0] === 4 && redoAfterEdit, JSON.stringify(afterNewEdit));
await page.getByRole('button', { name: 'واگرد' }).click();
await settle(250);
const afterUndoNewEdit = await stats();
check('undo after a new edit returns to the previous model', afterUndoNewEdit[0] === 3 && afterUndoNewEdit[1] === 2, JSON.stringify(afterUndoNewEdit));
await page.getByRole('button', { name: 'انتخاب', exact: true }).click();
await settle(150);

// 6 ─ loads tab: cases, combinations, distributed and point loads
await page.getByRole('tab', { name: 'بارها', exact: true }).click();
await settle(200);
await page.getByLabel('نام حالت بار جدید').fill('L');
await page.getByLabel('عنوان حالت بار جدید').fill('بار زنده');
await page.locator('.add-row').getByRole('button', { name: /افزودن/ }).click();
await settle(250);
check('new load case added', (await page.locator('.case-row').count()) === 2);
const caseRowCheck = await page.evaluate(() => {
  const row = document.querySelector('.case-row');
  const pick = row?.querySelector('.case-pick');
  const inputs = [...(row?.querySelectorAll('input') ?? [])].map((el) => el.value);
  return {
    pickText: (pick?.textContent ?? '').trim(),
    pickAria: pick?.getAttribute('aria-label') ?? '',
    inputs,
    countText: (row?.querySelector('.case-count')?.textContent ?? '').trim(),
  };
});
check('case row does not repeat D and count uses بار wording', caseRowCheck.pickText === '' && caseRowCheck.pickAria.includes('D') && caseRowCheck.inputs.includes('D') && caseRowCheck.countText.includes('بار'), JSON.stringify(caseRowCheck));
check('loads panel replaces wx2/wy2 with end-value wording', !(await page.locator('.panel').innerText()).includes('wx2') && !(await page.locator('.panel').innerText()).includes('wy2') && (await page.locator('.panel').innerText()).includes('مقدار انتها'));
await page.getByLabel('نام حالت بار جدید').fill('W');
await page.locator('.add-row').getByRole('button', { name: /افزودن/ }).click();
await settle(250);
check('third load case added', (await page.locator('.case-row').count()) === 3);
await page.getByRole('button', { name: /افزودن ترکیب/ }).click();
await settle(250);
check('combination added with a generated name', (await page.locator('.combo-name').first().innerText()).replace(/\s+/g, '') === '1.2D+1.6L');
await page.getByRole('button', { name: /ترکیب‌های پیش‌فرض/ }).click();
await settle(250);
check('default combination templates added', (await page.locator('.combo-card').count()) === 6, String(await page.locator('.combo-card').count()));
await group('بارهای گسترده').getByRole('button', { name: /افزودن/ }).click();
await settle(250);
const distCard = group('بارهای گسترده').locator('.load-card').first();
const wyInput = distCard.locator('.field').filter({ hasText: 'wy ابتدا' }).locator('input');
await wyInput.fill('abc');
await settle(150);
const invalidInput = await page.evaluate(() => {
  const field = document.querySelector('.load-card .field.is-invalid');
  const input = field?.querySelector('input');
  return { invalid: Boolean(field), aria: input?.getAttribute('aria-invalid') ?? '', error: field?.querySelector('.field-error')?.textContent ?? '' };
});
check('invalid numeric input shows a Persian error message', invalidInput.invalid && invalidInput.aria === 'true' && invalidInput.error.includes('عدد معتبر'), JSON.stringify(invalidInput));
await wyInput.fill('−۱۵');
await wyInput.blur();
await settle(300);
const validInput = await page.evaluate(() => {
  const field = [...document.querySelectorAll('.load-card .field')].find((el) => (el.textContent ?? '').includes('wy ابتدا'));
  const input = field?.querySelector('input');
  return { invalid: Boolean(document.querySelector('.load-card .field.is-invalid')), value: input?.value ?? '' };
});
check('Persian digits and minus sign are accepted and clear the error', !validInput.invalid && validInput.value === '-15', JSON.stringify(validInput));
check('distributed load added and drawn', (await page.locator('.load-label').count()) >= 1);
await group('بارهای متمرکز عضو').getByRole('button', { name: /افزودن/ }).click();
await settle(250);
const pointCard = group('بارهای متمرکز عضو').locator('.load-card').first();
const pointFy = pointCard.locator('.field').filter({ hasText: 'Fy' }).locator('input');
await pointFy.fill('-10');
await pointFy.blur();
await settle(300);
await page.locator('.view-select select').selectOption('W');
await settle(300);
check('member point load added and drawn', (await page.locator('.point-load-dot').count()) === 1);
check('distributed load of the active case is drawn', (await page.locator('.load-label').count()) >= 1);
check('model with cases and combinations still solves', (await page.locator('.solver-pill.is-ok').count()) === 1);

// 7 ─ inspector presets
await pickExample(/^تیر ساده /);
await page.getByRole('tab', { name: 'جداول', exact: true }).click();
await settle(200);
await page.locator('.data-table tbody tr').nth(4).click();
await settle(200);
await page.getByRole('tab', { name: 'مدل', exact: true }).click();
await settle(200);
check('member selected from the results table', (await page.locator('.selection-title').innerText()).includes('عضو'));
await page.getByRole('tab', { name: 'فولاد', exact: true }).click();
await settle(200);
const eAfterSteel = await group('مشخصات مقطع').locator('.field').first().locator('input').inputValue();
check('steel material preset sets E = 200 GPa', eAfterSteel === '200', eAfterSteel);
await page.getByRole('tab', { name: 'پروفیل فولادی', exact: true }).click();
await settle(200);
await group('مقطع').locator('select').selectOption('IPE 300');
await settle(250);
const aAfterProfile = await group('مشخصات مقطع').locator('.field').nth(1).locator('input').inputValue();
const iAfterProfile = await group('مشخصات مقطع').locator('.field').nth(2).locator('input').inputValue();
check('IPE 300 profile sets A = 53.8 cm² and I = 8356 cm⁴', aAfterProfile === '53.8' && iAfterProfile === '8356', `${aAfterProfile}/${iAfterProfile}`);
await page.getByRole('tab', { name: 'بتن', exact: true }).click();
await settle(200);
const fcInput = group('مصالح').locator('.field').first().locator('input');
await fcInput.fill('30');
await fcInput.blur();
await settle(250);
const eAfterConcrete = await group('مشخصات مقطع').locator('.field').first().locator('input').inputValue();
check('concrete preset computes E from f\'c', eAfterConcrete.startsWith('25.74'), eAfterConcrete);
await page.getByRole('tab', { name: 'مستطیلی', exact: true }).click();
await settle(250);
const aAfterRect = await group('مشخصات مقطع').locator('.field').nth(1).locator('input').inputValue();
check('rectangular preset computes A from b × h', aAfterRect === '1800', aAfterRect);

// 8 ─ support presets and settlement in the inspector
await page.getByRole('tab', { name: 'نتایج', exact: true }).click();
await settle(200);
await page.getByRole('tab', { name: 'جداول', exact: true }).click();
await settle(200);
await page.locator('.data-table tbody tr').first().click();
await settle(200);
await page.getByRole('tab', { name: 'مدل', exact: true }).click();
await settle(200);
await page.getByRole('button', { name: 'غلتک مایل', exact: true }).click();
await settle(250);
check('inclined roller preset sets a 30° angle', (await page.locator('.support-angle-label').count()) === 1);
await page.getByRole('button', { name: 'گیردار', exact: true }).click();
await settle(200);
const settleField = group('تکیه‌گاه').locator('.sub-block .field').nth(1).locator('input');
await settleField.fill('-5');
await settleField.blur();
await settle(300);
check('settlement field draws a settlement marker', (await page.locator('.settle-label').count()) === 1);
await settleField.fill('0');
await settleField.blur();
await settle(250);
await page.getByRole('button', { name: 'لولایی', exact: true }).click();
await settle(250);
check('support restored to pin', (await page.locator('.solver-pill.is-ok').count()) === 1);

// 9 ─ exports: JSON, CSV, DXF
await pickExample(/^قاب یک‌دهانه /);
await openExport();
const jsonFile = await downloadVia(/مدل JSON/);
check('JSON export downloads a valid model', jsonFile.name === 'framegenius-model.json' && JSON.parse(jsonFile.text).nodes.length === 4);
await openExport();
const membersFile = await downloadVia(/نیروهای انتهایی اعضا/);
check('members CSV export has the expected header', membersFile.name === 'members.csv' && membersFile.text.startsWith('source,kind,element,member_type,length_m'));
await openExport();
const envelopeFile = await downloadVia(/پوش اعضا/);
check('envelope CSV export has the expected header', envelopeFile.name === 'envelope.csv' && envelopeFile.text.startsWith('element,length_m,moment_max_kNm'));
await openExport();
const dxfModel = await downloadVia(/مدل و بارها/);
check('DXF model export is ASCII R12 with layers', dxfModel.name === 'framegenius-model.dxf' && dxfModel.text.startsWith('0\nSECTION\n2\nHEADER') && dxfModel.text.includes('\n8\nMODEL\n') && dxfModel.text.trimEnd().endsWith('EOF'));
await openExport();
const dxfDiagrams = await downloadVia(/نمودارها و تغییرشکل/);
check('DXF diagram export includes diagram and deformed layers', dxfDiagrams.text.includes('\n8\nDIAGRAM_M\n') && dxfDiagrams.text.includes('\n8\nDEFORMED\n'));
await openExport();
const dxfEnvelope = await downloadVia(/پوش نتایج/);
check('DXF envelope export uses the ENVELOPE layer', dxfEnvelope.text.includes('\n8\nENVELOPE\n'));
check(
  'CSV and DXF exports keep Latin digits',
  !/[۰-۹]/.test(membersFile.text) && !/[۰-۹]/.test(envelopeFile.text) && !/[۰-۹]/.test(dxfModel.text) && !/[۰-۹]/.test(dxfDiagrams.text),
);

// 10 ─ report and shortcuts
await page.getByRole('button', { name: /گزارش/ }).click();
await settle(450);
const reportText = await page.locator('.report-sheet').innerText();
check('report contains summary, reactions and member forces', reportText.includes('خلاصهٔ نتایج') && reportText.includes('واکنش‌های تکیه‌گاهی') && reportText.includes('نیروهای انتهایی اعضا'));
const reportEnhancementCheck = await page.evaluate(() => {
  const formula = document.querySelector('.sheet-formula');
  const formulaStyle = formula ? getComputedStyle(formula) : null;
  const date = document.querySelector('.sheet-date');
  const dateValue = date?.getAttribute('datetime') ?? '';
  const today = new Date();
  const parsedDate = dateValue ? new Date(dateValue) : null;
  return {
    inputs: (document.querySelector('.report-sheet')?.textContent ?? '').includes('داده‌های ورودی'),
    caption: (document.querySelector('.report-sheet')?.textContent ?? '').includes('بزرگ‌نمایی شکل تغییریافته'),
    reportGridLines: document.querySelectorAll('.sheet-figure .grid-minor, .sheet-figure .grid-major, .sheet-figure .grid-axis').length,
    canvasGridLines: document.querySelectorAll('.app-shell .stage-svg .grid-minor, .app-shell .stage-svg .grid-major, .app-shell .stage-svg .grid-axis').length,
    formulaLtr: formulaStyle?.direction === 'ltr' && formulaStyle.whiteSpace === 'nowrap',
    dateIsToday: parsedDate !== null && parsedDate.toDateString() === today.toDateString(),
  };
});
check(
  'report has input data, figure caption, no grid, LTR formula and current date',
  reportEnhancementCheck.inputs &&
    reportEnhancementCheck.caption &&
    reportEnhancementCheck.reportGridLines === 0 &&
    reportEnhancementCheck.canvasGridLines > 0 &&
    reportEnhancementCheck.formulaLtr &&
    reportEnhancementCheck.dateIsToday,
  JSON.stringify(reportEnhancementCheck),
);
const reportInputCheck = await page.evaluate(() => {
  const coordinateHeaders = [...document.querySelectorAll('.sheet-input-table:not(.sheet-member-table):not(.sheet-load-table) th')].map((el) => el.textContent);
  const memberHeaders = [...document.querySelectorAll('.sheet-member-table th')].map((el) => el.textContent);
  const memberRow = [...document.querySelectorAll('.sheet-member-table tbody tr')][0];
  const cells = memberRow ? [...memberRow.cells].map((el) => el.textContent) : [];
  const loadValues = [...document.querySelectorAll('.sheet-load-table tbody .sheet-load-value')].map((el) => el.textContent ?? '');
  return {
    coordinateHeaders,
    memberHeaders,
    cells,
    loadValues,
    span: document.querySelector('.sheet-span-moment')?.innerText ?? '',
    envelope: document.querySelectorAll('.sheet-member-envelope').length,
    note: document.querySelector('.sheet-input-note')?.textContent ?? '',
  };
});
const expectedReportNote = 'محور هر بار (سراسری یا محلی) در ستون مقدار آمده است.';
check(
  'report inputs use separate coordinates/connectivity, header units, load axes and span-only single-case results',
  reportInputCheck.coordinateHeaders.includes('x [m]') &&
    reportInputCheck.coordinateHeaders.includes('y [m]') &&
    reportInputCheck.memberHeaders.includes('گره i') &&
    reportInputCheck.memberHeaders.includes('گره j') &&
    reportInputCheck.memberHeaders.includes('b×h [cm]') &&
    reportInputCheck.memberHeaders.includes('A [cm²]') &&
    reportInputCheck.memberHeaders.includes('I [cm⁴]') &&
    reportInputCheck.cells.includes('۳۰×۶۰') &&
    reportInputCheck.cells.includes('۱۸۰۰') &&
    reportInputCheck.cells.includes('۵۴۰۰۰۰') &&
    reportInputCheck.span.includes('۴۶٫۸۶') &&
    reportInputCheck.span.includes('۲٫۶۰۱') &&
    reportInputCheck.envelope === 0 &&
    reportInputCheck.loadValues.some((value) => value.startsWith('سراسری · Fx=')) &&
    reportInputCheck.loadValues.some((value) => value.startsWith('سراسری · wx=')) &&
    reportInputCheck.note.trim() === expectedReportNote,
  JSON.stringify(reportInputCheck),
);
check('report tables show no scientific noise', !reportText.includes('×۱۰'), reportText.slice(0, 200));
const reportCheck = await page.evaluate(() => {
  const cells = [...document.querySelectorAll('.sheet-table th, .sheet-table td')];
  const aligned = cells.length > 0 && cells.every((el) => getComputedStyle(el).textAlign === 'center');
  const clipped = cells.filter((el) => el.scrollWidth > el.clientWidth + 1).length;
  const wraps = [...document.querySelectorAll('.sheet-table-wrap')];
  const fit = wraps.every((el) => el.scrollWidth <= el.clientWidth + 1);
  const grouping = (document.querySelector('.report-sheet')?.innerText ?? '').includes('٬');
  return { count: cells.length, aligned, clipped, fit, grouping };
});
check(
  'report tables align headers and cells with unclipped Persian numbers',
  reportCheck.count > 0 && reportCheck.aligned && reportCheck.clipped === 0 && reportCheck.fit && !reportCheck.grouping,
  JSON.stringify(reportCheck),
);
const stageViewBoxBeforePrint = (await page.locator('.app-shell .stage-svg').getAttribute('viewBox'))?.split(' ').map(Number) ?? [];
await page.emulateMedia({ media: 'print' });
const printCheck = await page.evaluate(() => {
  const pageRules = [];
  for (const sheet of document.styleSheets) {
    try {
      for (const rule of sheet.cssRules) {
        if (rule.cssText.startsWith('@page')) pageRules.push(rule.cssText);
      }
    } catch {
      // ignore inaccessible stylesheets
    }
  }
  const q = (sel) => document.querySelector(sel);
  const cs = (sel) => (q(sel) ? getComputedStyle(q(sel)) : null);
  const isGray = (value) => {
    const m = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    return !m || (m[1] === m[2] && m[2] === m[3]);
  };
  const textEls = [...document.querySelectorAll('.report-sheet h1, .report-sheet h2, .report-sheet p, .report-sheet th, .report-sheet td, .report-sheet span, .report-sheet strong, .report-sheet small')];
  const nonGrayText = textEls.filter((el) => !isGray(getComputedStyle(el).color)).length;
  const nonGrayBg = [...document.querySelectorAll('.report-sheet *')].filter((el) => {
    const bg = getComputedStyle(el).backgroundColor;
    return bg !== 'rgba(0, 0, 0, 0)' && !isGray(bg);
  }).length;
  const svgs = [...document.querySelectorAll('.report-sheet svg')];
  const cells = [...document.querySelectorAll('.sheet-table th, .sheet-table td')];
  const wraps = [...document.querySelectorAll('.sheet-table-wrap')];
  return {
    pageRules,
    toolbarDisplay: cs('.report-toolbar')?.display,
    overlayPosition: cs('.report-overlay')?.position,
    sheetColor: cs('.report-sheet')?.color,
    sheetBg: cs('.report-sheet')?.backgroundColor,
    thColor: cs('.sheet-table th')?.color,
    tdColor: cs('.sheet-table td')?.color,
    eqBg: cs('.sheet-eq')?.backgroundColor,
    eqColor: cs('.sheet-eq')?.color,
    svgFilters: svgs.map((el) => getComputedStyle(el).filter),
    nonGrayText,
    nonGrayBg,
    figureBreak: cs('.sheet-figure')?.breakInside,
    theadDisplay: cs('.sheet-table thead')?.display,
    clipped: cells.filter((el) => el.scrollWidth > el.clientWidth + 1).length,
    wrapOverflow: wraps.filter((el) => el.scrollWidth > el.clientWidth + 1).length,
  };
});
check(
  'print stylesheet defines A4 page size and margins',
  printCheck.pageRules.some((rule) => /size:\s*a4/i.test(rule) && /margin:\s*12mm 10mm 14mm/i.test(rule)),
  printCheck.pageRules.join(' | '),
);
const reportFigureCheck = await page.evaluate(() => {
  const svg = document.querySelector('.sheet-figure svg');
  const vb = svg?.getAttribute('viewBox')?.split(' ').map(Number) ?? [];
  const style = svg?.getAttribute('style') ?? '';
  const font = parseFloat(style.match(/--report-label-font:\s*([\d.]+)px/)?.[1] ?? '0');
  const scale = vb.length === 4 ? Math.min(718 / vb[2], 320 / vb[3]) : 0;
  const small = [...document.querySelectorAll('.report-sheet th, .report-sheet small')]
    .filter((el) => (el.textContent ?? '').trim())
    .map((el) => parseFloat(getComputedStyle(el).fontSize));
  return {
    viewBox: vb,
    labelPt: font * scale * 0.75,
    minSmallPx: small.length ? Math.min(...small) : 0,
  };
});
const reportFigureCropped =
  reportFigureCheck.viewBox.length === 4 &&
  stageViewBoxBeforePrint.length === 4 &&
  reportFigureCheck.viewBox[2] < stageViewBoxBeforePrint[2] &&
  reportFigureCheck.viewBox[3] < stageViewBoxBeforePrint[3];
check(
  'report figure is cropped to content and print labels are at least 8pt',
  reportFigureCropped && reportFigureCheck.labelPt >= 8 && reportFigureCheck.minSmallPx >= 10.66,
  JSON.stringify({ ...reportFigureCheck, stageViewBoxBeforePrint }),
);
check(
  'print report is black-and-white with hidden app chrome and grayscale figures',
  printCheck.toolbarDisplay === 'none' &&
    printCheck.overlayPosition === 'static' &&
    printCheck.sheetColor === 'rgb(0, 0, 0)' &&
    printCheck.sheetBg === 'rgb(255, 255, 255)' &&
    printCheck.thColor === 'rgb(0, 0, 0)' &&
    printCheck.tdColor === 'rgb(0, 0, 0)' &&
    printCheck.eqBg === 'rgb(255, 255, 255)' &&
    printCheck.eqColor === 'rgb(0, 0, 0)' &&
    printCheck.nonGrayText === 0 &&
    printCheck.nonGrayBg === 0 &&
    printCheck.svgFilters.length >= 2 &&
    printCheck.svgFilters.every((filter) => filter.includes('grayscale(1)')) &&
    printCheck.figureBreak === 'avoid' &&
    printCheck.theadDisplay === 'table-header-group',
  JSON.stringify(printCheck),
);
await page.setViewportSize({ width: 718, height: 1000 });
await settle(150);
const printFit = await page.evaluate(() => {
  const cells = [...document.querySelectorAll('.sheet-table th, .sheet-table td')];
  const wraps = [...document.querySelectorAll('.sheet-table-wrap')];
  return {
    sheetWidth: document.querySelector('.report-sheet')?.getBoundingClientRect().width ?? 0,
    clipped: cells.filter((el) => el.scrollWidth > el.clientWidth + 1).length,
    wrapOverflow: wraps.filter((el) => el.scrollWidth > el.clientWidth + 1).length,
  };
});
check(
  'print report tables fit A4 content width without clipping',
  printFit.sheetWidth <= 720 && printFit.clipped === 0 && printFit.wrapOverflow === 0,
  JSON.stringify(printFit),
);
await page.setViewportSize({ width: 1440, height: 900 });
const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
const pdfText = pdf.toString('latin1');
const mediaBox = pdfText.match(/\/MediaBox\s*\[([^\]]+)\]/);
const dims = mediaBox ? mediaBox[1].trim().split(/\s+/).map(Number) : [];
const pdfPages = (pdfText.match(/\/Type\s*\/Page\b/g) ?? []).length;
check(
  'print PDF uses A4 page size',
  pdfText.startsWith('%PDF') && dims.length === 4 && Math.abs(dims[2] - 595.28) < 2 && Math.abs(dims[3] - 841.89) < 2 && pdfPages >= 1,
  `${dims.join('x')} pages=${pdfPages}`,
);
await page.emulateMedia({ media: 'screen' });
await settle(200);
await page.keyboard.press('Escape');
await settle(250);
check('report closes with Escape', (await page.locator('.report-sheet').count()) === 0);

const axisReportPage = await context.newPage();
axisReportPage.on('pageerror', (err) => errors.push(String(err)));
axisReportPage.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
});
await axisReportPage.goto(baseUrl, { waitUntil: 'networkidle' });
const axisReportModel = JSON.parse(readFileSync(new URL('../../examples/portal-frame.json', import.meta.url), 'utf8'));
axisReportModel.distributed_loads[0].axes = 'local';
axisReportModel.point_loads = [
  { element: 2, a: 3, fx: 1, fy: -2, axes: 'local', load_case: 'D' },
  { element: 2, a: 4, fx: 3, fy: -4, load_case: 'D' },
];
await axisReportPage.locator('input[type=file]').setInputFiles({
  name: 'report-load-axes.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(axisReportModel)),
});
await axisReportPage.waitForTimeout(500);
await axisReportPage.getByRole('button', { name: /گزارش/ }).click();
await axisReportPage.locator('.sheet-load-table').waitFor();
const axisReportRows = await axisReportPage.locator('.sheet-load-table tbody tr').evaluateAll((rows) =>
  rows.map((row) => ({
    kind: row.cells[0]?.textContent ?? '',
    value: row.cells[2]?.textContent ?? '',
  })),
);
const nodalAxisRow = axisReportRows.find((row) => row.kind.includes('بار گرهی'));
const distributedAxisRow = axisReportRows.find((row) => row.kind.includes('بار گسترده'));
const pointAxisValues = axisReportRows.filter((row) => row.kind.includes('بار متمرکز عضو')).map((row) => row.value);
check(
  'report value column identifies axes for nodal, distributed and member point loads',
  axisReportRows.length === 4 &&
    nodalAxisRow?.value.startsWith('سراسری ·') &&
    distributedAxisRow?.value.startsWith('محلی ·') &&
    pointAxisValues.some((value) => value.startsWith('محلی ·')) &&
    pointAxisValues.some((value) => value.startsWith('سراسری ·')),
  JSON.stringify(axisReportRows),
);
await axisReportPage.close();

await page.keyboard.press('?');
await settle(250);
check('shortcuts modal opens with ?', (await page.locator('.modal-card').innerText()).includes('کلیدهای میان‌بر'));
await page.keyboard.press('Escape');
await settle(200);
check('shortcuts modal closes with Escape', (await page.locator('.modal-card').count()) === 0);

// 11 ─ keyboard shortcuts
await page.keyboard.press('1');
await settle(150);
check('key 1 opens the model tab', (await page.getByRole('tab', { name: 'مدل', exact: true }).getAttribute('aria-selected')) === 'true');
await page.keyboard.press('2');
await settle(150);
check('key 2 opens the loads tab', (await page.getByRole('tab', { name: 'بارها', exact: true }).getAttribute('aria-selected')) === 'true');
await page.keyboard.press('3');
await settle(150);
check('key 3 opens the results tab', (await page.getByRole('tab', { name: 'نتایج', exact: true }).getAttribute('aria-selected')) === 'true');
await page.keyboard.press('n');
await settle(120);
check('key N activates the node tool', (await page.getByRole('button', { name: 'گره', exact: true }).getAttribute('aria-pressed')) === 'true');
await page.keyboard.press('v');
await settle(120);

// 12 ─ large model import performance (10 stories × 4 bays = 90 members, 3 cases, 5 combinations)
function largeFrame(stories, bays) {
  const nodes = [];
  let nid = 0;
  for (let level = 0; level <= stories; level += 1) {
    for (let bay = 0; bay <= bays; bay += 1) {
      nid += 1;
      nodes.push({ id: nid, x: bay * 5, y: level * 3.2 });
    }
  }
  const elements = [];
  let eid = 0;
  for (let level = 0; level < stories; level += 1) {
    for (let bay = 0; bay <= bays; bay += 1) {
      eid += 1;
      elements.push({ id: eid, i: level * (bays + 1) + bay + 1, j: (level + 1) * (bays + 1) + bay + 1, type: 'frame', E: 30e6, A: 0.16, I: 0.002133, hinge_i: false, hinge_j: false });
    }
    for (let bay = 0; bay < bays; bay += 1) {
      eid += 1;
      elements.push({ id: eid, i: (level + 1) * (bays + 1) + bay + 1, j: (level + 1) * (bays + 1) + bay + 2, type: 'frame', E: 30e6, A: 0.12, I: 0.0016, hinge_i: false, hinge_j: false });
    }
  }
  const supports = [];
  for (let bay = 0; bay <= bays; bay += 1) supports.push({ node: bay + 1, ux: true, uy: true, rz: true });
  const nodal_loads = [];
  const distributed_loads = [];
  for (let level = 0; level < stories; level += 1) {
    nodal_loads.push({ node: (level + 1) * (bays + 1) + 1, fx: 10 + level * 2, fy: 0, mz: 0, load_case: 'W' });
    for (let bay = 0; bay < bays; bay += 1) {
      const beamId = level * (2 * bays + 1) + (bays + 1) + bay + 1;
      distributed_loads.push({ element: beamId, wx: 0, wy: -15, load_case: 'D' });
      distributed_loads.push({ element: beamId, wx: 0, wy: -8, load_case: 'L' });
    }
  }
  return {
    name: 'قاب ۱۰ طبقه ۴ دهانه',
    description: 'مدل بزرگ برای آزمون کارایی',
    load_cases: [{ name: 'D' }, { name: 'L' }, { name: 'W' }],
    combinations: [
      { name: '1.2D+1.6L', factors: { D: 1.2, L: 1.6 } },
      { name: '1.2D+1.0L+1.6W', factors: { D: 1.2, L: 1.0, W: 1.6 } },
      { name: '1.2D+1.0L-1.6W', factors: { D: 1.2, L: 1.0, W: -1.6 } },
      { name: '0.9D+1.6W', factors: { D: 0.9, W: 1.6 } },
      { name: '0.9D-1.6W', factors: { D: 0.9, W: -1.6 } },
    ],
    nodes,
    elements,
    supports,
    nodal_loads,
    distributed_loads,
  };
}
const large = largeFrame(10, 4);
const t0 = Date.now();
await page.locator('input[type=file]').setInputFiles({
  name: 'large-frame.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(large)),
});
await page.waitForFunction(() => document.querySelectorAll('.source-table tbody tr').length === 8, null, { timeout: 15000 });
const elapsed = Date.now() - t0;
const largeStats = await stats();
check('large 90-member model imports and solves', largeStats[0] === 55 && largeStats[1] === 90 && (await page.locator('.solver-pill.is-ok').count()) === 1, JSON.stringify(largeStats));
check(`large model solves quickly (${elapsed} ms)`, elapsed < 5000, `${elapsed} ms`);
check('large model opens in envelope view', (await page.locator('.view-select select').inputValue()) === 'envelope');
const largeMemberBox = await page.locator('.member').nth(20).boundingBox();
let largeHoverMs = -1;
if (largeMemberBox) {
  const hoverStart = Date.now();
  await page.mouse.move(largeMemberBox.x + largeMemberBox.width / 2, largeMemberBox.y + largeMemberBox.height / 2);
  await page.waitForSelector('.hover-card', { timeout: 3000 });
  largeHoverMs = Date.now() - hoverStart;
}
check(`large model hover responds quickly (${largeHoverMs} ms)`, largeHoverMs >= 0 && largeHoverMs < 1000, `${largeHoverMs} ms`);
await page.mouse.move(10, 10);
await settle(100);

// 12b ─ resizable panel
const panelBefore = await page.locator('.panel').boundingBox();
const resizerBox = await page.locator('.panel-resizer').boundingBox();
if (resizerBox) {
  await page.mouse.move(resizerBox.x + resizerBox.width / 2, resizerBox.y + resizerBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(resizerBox.x - 70, resizerBox.y + resizerBox.height / 2, { steps: 6 });
  await page.mouse.up();
  await settle(250);
}
const panelAfter = await page.locator('.panel').boundingBox();
check('panel resizer changes panel width', Boolean(panelBefore && panelAfter) && panelAfter.width > panelBefore.width + 30, `${panelBefore?.width} -> ${panelAfter?.width}`);
await page.locator('.panel-resizer').focus();
await page.keyboard.press('ArrowRight');
await page.keyboard.press('ArrowRight');
await settle(200);
const panelAfterKey = await page.locator('.panel').boundingBox();
check('panel resizer supports keyboard adjustment', Boolean(panelAfter && panelAfterKey) && panelAfterKey.width < panelAfter.width - 20, `${panelAfter?.width} -> ${panelAfterKey?.width}`);
const a11yCheck = await page.evaluate(() => {
  const buttons = [...document.querySelectorAll('button')];
  const unnamedButtons = buttons.filter((el) => !((el.getAttribute('aria-label') ?? '').trim() || (el.getAttribute('title') ?? '').trim() || (el.textContent ?? '').trim())).length;
  const controls = [...document.querySelectorAll('input:not([type="file"]), select, textarea')];
  const unnamedControls = controls.filter((el) => {
    const label = el.closest('label')?.textContent?.trim() ?? '';
    return !((el.getAttribute('aria-label') ?? '').trim() || (el.getAttribute('title') ?? '').trim() || label || (el.getAttribute('placeholder') ?? '').trim());
  }).length;
  return { buttons: buttons.length, unnamedButtons, controls: controls.length, unnamedControls };
});
check('all controls have tooltip or accessible label', a11yCheck.buttons > 0 && a11yCheck.controls > 0 && a11yCheck.unnamedButtons === 0 && a11yCheck.unnamedControls === 0, JSON.stringify(a11yCheck));

// 13 ─ mobile layout
const mobile = await context.newPage();
await mobile.setViewportSize({ width: 390, height: 844 });
const mobileErrors = [];
mobile.on('pageerror', (err) => mobileErrors.push(String(err)));
await mobile.goto(baseUrl, { waitUntil: 'networkidle' });
await mobile.evaluate(() => document.fonts.ready);
await mobile.waitForTimeout(500);
check('mobile shows workflow tabs', (await mobile.getByRole('tab', { name: 'نتایج', exact: true }).count()) === 1);
check('mobile shows the FrameGenius brand name', (await mobile.locator('.brand-name').isVisible()) && (await mobile.locator('.brand-name').innerText()).trim() === 'FrameGenius');
check('mobile shows the results panel', (await mobile.locator('.panel').isVisible()) && (await mobile.locator('.kpi-value').count()) === 4);
check('mobile hides the desktop panel resizer', (await mobile.locator('.panel-resizer').evaluate((el) => getComputedStyle(el).display)) === 'none');
check('mobile shows the diagram toolbar', await mobile.locator('.hud-diagrams').isVisible());
const mobileModelFit = await mobile.evaluate(() => {
  const union = (elements) => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const element of elements) {
      const box = element.getBBox();
      x0 = Math.min(x0, box.x);
      y0 = Math.min(y0, box.y);
      x1 = Math.max(x1, box.x + box.width);
      y1 = Math.max(y1, box.y + box.height);
    }
    return { width: x1 - x0, height: y1 - y0 };
  };
  const model = union([...document.querySelectorAll('.member')]);
  const drawing = union(
    [...document.querySelectorAll('.member, .deformed-line, .diagram-layer path')].filter(
      (element) => element.getAttribute('stroke') !== 'none',
    ),
  );
  const canvas = document.querySelector('.stage-svg')?.getBoundingClientRect();
  return {
    modelRatio: canvas ? model.width / canvas.width : 0,
    drawingWidthRatio: model.width ? drawing.width / model.width : 0,
    drawingHeightRatio: model.height ? drawing.height / model.height : 0,
  };
});
check(
  'mobile fit keeps the model large and the drawing domain close to the model',
  mobileModelFit.modelRatio >= 0.6 && mobileModelFit.drawingWidthRatio <= 1.25 && mobileModelFit.drawingHeightRatio <= 1.25,
  JSON.stringify(mobileModelFit),
);
const mobileHudOverlap = await mobile.evaluate(() => {
  const a = document.querySelector('.hud-diagrams')?.getBoundingClientRect();
  const b = document.querySelector('.hud-zoom')?.getBoundingClientRect();
  if (!a || !b) return true;
  return !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
});
check('mobile diagram toolbar does not overlap zoom controls', !mobileHudOverlap);
const mobileLoadBounds = await mobile.evaluate(() => {
  const stage = document.querySelector('.stage')?.getBoundingClientRect();
  if (!stage) return false;
  return [...document.querySelectorAll('.load-label')].every((el) => {
    const r = el.getBoundingClientRect();
    return r.left >= stage.left - 1 && r.right <= stage.right + 1 && r.top >= stage.top - 1 && r.bottom <= stage.bottom + 1;
  });
});
check('mobile load labels stay inside the canvas', mobileLoadBounds);
const mobileLabelCheck = await mobile.evaluate(() => {
  const boxOf = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  };
  const overlaps = (a, b) => !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
  const labels = [...document.querySelectorAll('.diagram-label')].map((el) => ({ text: el.textContent ?? '', ...boxOf(el) }));
  const external = [
    ...[...document.querySelectorAll('.load-label')].map((el) => ({ kind: 'load-label', ...boxOf(el) })),
  ];
  let overlapsCount = 0;
  const hits = [];
  for (const label of labels) {
    for (const item of external) {
      if (overlaps(label, item)) {
        overlapsCount += 1;
        if (hits.length < 6) hits.push(`${label.text}×${item.kind}`);
      }
    }
  }
  return { count: labels.length, overlaps: overlapsCount, hits };
});
check('mobile diagram labels avoid load text', mobileLabelCheck.count > 0 && mobileLabelCheck.overlaps === 0, JSON.stringify(mobileLabelCheck));
const mobileHaloCheck = await mobile.evaluate(() => {
  const labels = [...document.querySelectorAll('.diagram-label, .load-label, .node-label, .settle-label')];
  return labels.length > 0 && labels.every((el) => getComputedStyle(el).stroke === 'rgb(255, 255, 255)' && getComputedStyle(el).paintOrder.includes('stroke'));
});
check('mobile value labels have a white halo', mobileHaloCheck);
const mobileLabelHudCheck = () =>
  mobile.evaluate(() => {
    const boxOf = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    };
    const overlaps = (a, b) => !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
    const huds = [...document.querySelectorAll('.hud, .canvas-error')].map(boxOf).filter((b) => b.w > 0 && b.h > 0);
    const labels = [...document.querySelectorAll('.diagram-label, .load-label')].map((el) => ({ text: el.textContent ?? '', ...boxOf(el) }));
    const hits = [];
    for (const label of labels) for (const hud of huds) if (overlaps(label, hud)) hits.push(label.text);
    return { huds: huds.length, labels: labels.length, hits };
  });
const mobileHudCheck = await mobileLabelHudCheck();
check('mobile labels avoid HUD controls', mobileHudCheck.huds > 0 && mobileHudCheck.labels > 0 && mobileHudCheck.hits.length === 0, JSON.stringify(mobileHudCheck));
const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check('mobile has no horizontal overflow', overflow <= 1, `overflow ${overflow}px`);
await mobile.getByRole('button', { name: /مثال‌ها/ }).click();
await mobile.waitForTimeout(150);
await mobile.getByRole('menuitem', { name: /^تیر ساده / }).click();
await mobile.waitForTimeout(500);
check('mobile example switch works', (await mobile.locator('.kpi-value').count()) === 4 && (await mobile.locator('.solver-pill.is-ok').count()) === 1);
await mobile.getByRole('button', { name: /مثال‌ها/ }).click();
await mobile.waitForTimeout(150);
await mobile.getByRole('menuitem', { name: /^نشست تکیه‌گاه / }).click();
await mobile.waitForTimeout(500);
await mobile.locator('.hud-zoom button[title="تنظیم دید روی مدل"]').click();
await mobile.waitForTimeout(700);
const mobileFitContent = await mobile.evaluate(() => {
  const svg = document.querySelector('.stage-svg')?.getBoundingClientRect();
  const content = document.querySelector('.fit-content')?.getBoundingClientRect();
  const settle = document.querySelector('.settle-label')?.getBoundingClientRect();
  if (!svg || !content || !settle) return null;
  return {
    inside:
      content.left >= svg.left - 1 &&
      content.right <= svg.right + 1 &&
      content.top >= svg.top - 1 &&
      content.bottom <= svg.bottom + 1,
    settleInside: settle.left >= svg.left - 1 && settle.right <= svg.right + 1,
  };
});
check('mobile fit keeps diagram, labels and settlement text inside the canvas', Boolean(mobileFitContent) && mobileFitContent.inside && mobileFitContent.settleInside, JSON.stringify(mobileFitContent));
const mobileBeamHudCheck = await mobileLabelHudCheck();
check('mobile beam labels avoid HUD controls', mobileBeamHudCheck.labels > 0 && mobileBeamHudCheck.hits.length === 0, JSON.stringify(mobileBeamHudCheck));
await mobile.getByRole('button', { name: /مثال‌ها/ }).click();
await mobile.waitForTimeout(150);
await mobile.getByRole('menuitem', { name: /^حالت‌ها و ترکیب‌های بار / }).click();
await mobile.waitForTimeout(500);
const mobileSourceFit = await mobile.evaluate(() => {
  const wrap = document.querySelector('.source-table-wrap');
  const table = document.querySelector('.source-table');
  const cells = [...document.querySelectorAll('.source-table th, .source-table td')];
  return {
    wrapScroll: wrap?.scrollWidth ?? 0,
    wrapClient: wrap?.clientWidth ?? 0,
    tableScroll: table?.scrollWidth ?? 0,
    tableClient: table?.clientWidth ?? 0,
    clipped: cells.filter((el) => el.scrollWidth > el.clientWidth + 1).length,
    aligned: cells.every((el) => getComputedStyle(el).textAlign === 'center'),
  };
});
check(
  'mobile states and combinations table fits without horizontal scroll',
  mobileSourceFit.wrapScroll <= mobileSourceFit.wrapClient + 1 && mobileSourceFit.tableScroll <= mobileSourceFit.tableClient + 1 && mobileSourceFit.clipped === 0 && mobileSourceFit.aligned,
  JSON.stringify(mobileSourceFit),
);
await mobile.getByRole('tab', { name: 'مسیر محاسبه' }).click();
await mobile.waitForTimeout(350);
const mobileTrace = await mobile.evaluate(() => {
  const tables = [...document.querySelectorAll('.matrix-table, .vector-table')];
  const scales = [...document.querySelectorAll('.matrix-scale')];
  const cells = [...document.querySelectorAll('.matrix-table td')];
  return {
    count: tables.length,
    ltr: tables.length > 0 && tables.every((el) => getComputedStyle(el).direction === 'ltr'),
    scales: scales.length,
    scaleOk: scales.length >= 2 && scales.every((el) => (el.textContent ?? '').includes('ضریب مشترک')),
    clipped: cells.filter((el) => el.scrollWidth > el.clientWidth + 1).length,
  };
});
check(
  'mobile trace matrices are LTR with scale labels and unclipped numbers',
  mobileTrace.count >= 2 && mobileTrace.ltr && mobileTrace.scaleOk && mobileTrace.clipped === 0,
  JSON.stringify(mobileTrace),
);
check('mobile has no page errors', mobileErrors.length === 0, mobileErrors.join(' | '));

const tablet = await browser.newPage();
await tablet.setViewportSize({ width: 820, height: 1180 });
await tablet.goto(baseUrl, { waitUntil: 'networkidle' });
await tablet.evaluate(() => document.fonts.ready);
await tablet.waitForTimeout(500);
const tabletLayout = await tablet.evaluate(() => {
  const workspace = document.querySelector('.workspace');
  const canvas = document.querySelector('.canvas-area')?.getBoundingClientRect();
  const panel = document.querySelector('.panel')?.getBoundingClientRect();
  const resizer = document.querySelector('.panel-resizer');
  return {
    direction: workspace ? getComputedStyle(workspace).flexDirection : '',
    panelBelow: Boolean(canvas && panel && panel.top >= canvas.bottom - 20),
    panelWidth: panel?.width ?? 0,
    viewport: window.innerWidth,
    resizerHidden: resizer ? getComputedStyle(resizer).display === 'none' : true,
  };
});
check(
  'tablet layout stacks the panel below the canvas',
  tabletLayout.direction === 'column' && tabletLayout.panelBelow && tabletLayout.panelWidth >= tabletLayout.viewport - 2 && tabletLayout.resizerHidden,
  JSON.stringify(tabletLayout),
);
await tablet.close();

// 14 ─ touch interaction on mobile
const touchContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const touchPage = await touchContext.newPage();
const touchErrors = [];
touchPage.on('pageerror', (err) => touchErrors.push(String(err)));
await touchPage.goto(baseUrl, { waitUntil: 'networkidle' });
await touchPage.evaluate(() => document.fonts.ready);
await touchPage.waitForTimeout(600);
const touchMember = touchPage.locator('.member').nth(1);
let touchBox = await touchMember.boundingBox();
if (touchBox) {
  await touchPage.touchscreen.tap(touchBox.x + touchBox.width / 2, touchBox.y + touchBox.height / 2);
  await touchPage.waitForSelector('.hover-bar', { timeout: 2000 });
}
const touchHoverText = (await touchPage.locator('.hover-bar').count()) ? await touchPage.locator('.hover-bar').innerText() : '';
check('touch tap on a member shows x, M, V, N and displacement', touchHoverText.includes('x =') && touchHoverText.includes('M') && touchHoverText.includes('V') && touchHoverText.includes('N') && touchHoverText.includes('δ'), touchHoverText.replace(/\n/g, ' | '));
check('touch hover uses the compact bar, not a floating card', (await touchPage.locator('.hover-bar').count()) === 1 && (await touchPage.locator('.hover-card').count()) === 0);
const touchBarLayout = await touchPage.evaluate(() => {
  const bar = document.querySelector('.hover-bar')?.getBoundingClientRect();
  const canvas = document.querySelector('.stage-canvas')?.getBoundingClientRect();
  const panel = document.querySelector('.panel')?.getBoundingClientRect();
  const point = document.querySelector('.hover-point')?.getBoundingClientRect();
  const close = document.querySelector('.hover-bar-close');
  if (!bar || !canvas || !panel || !point) return null;
  const overlaps = (a, b) => !(a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left);
  return {
    barBelowCanvas: bar.top >= canvas.bottom - 1,
    overlapsCanvas: overlaps(bar, canvas),
    overlapsPanel: overlaps(bar, panel),
    selectedMembers: document.querySelectorAll('.member.is-selected').length,
    pointVisible: point.width > 0 && point.height > 0,
    hasCloseButton: Boolean(close),
  };
});
check(
  'touch info bar sits outside the drawing area with a close button',
  Boolean(touchBarLayout) &&
    touchBarLayout.barBelowCanvas &&
    !touchBarLayout.overlapsCanvas &&
    !touchBarLayout.overlapsPanel &&
    touchBarLayout.selectedMembers === 1 &&
    touchBarLayout.pointVisible &&
    touchBarLayout.hasCloseButton,
  JSON.stringify(touchBarLayout),
);
await touchPage.waitForTimeout(350);
check('touch hover stays visible after lifting the finger', (await touchPage.locator('.hover-bar').count()) === 1);
await touchPage.locator('.hover-bar-close').tap();
await touchPage.waitForTimeout(180);
check(
  'touch close button hides the bar and keeps the selected member',
  (await touchPage.locator('.hover-bar').count()) === 0 && (await touchPage.locator('.member.is-selected').count()) === 1,
);
touchBox = await touchMember.boundingBox();
if (touchBox) {
  await touchPage.touchscreen.tap(touchBox.x + touchBox.width / 2, touchBox.y + touchBox.height / 2);
  await touchPage.waitForSelector('.hover-bar', { timeout: 2000 });
}
const touchClient = await touchContext.newCDPSession(touchPage);
touchBox = await touchMember.boundingBox();
if (touchBox) {
  const sx = touchBox.x + touchBox.width / 2;
  const sy = touchBox.y + touchBox.height / 2;
  await touchClient.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sx, y: sy, id: 1 }] });
  for (let i = 1; i <= 5; i += 1) {
    await touchClient.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sx + i * 12, y: sy + i * 6, id: 1 }] });
    await touchPage.waitForTimeout(20);
  }
  await touchClient.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touchPage.waitForTimeout(250);
}
const touchAfterDrag = await touchMember.boundingBox();
check('touch drag on a member pans the canvas and hides hover', Boolean(touchBox && touchAfterDrag) && Math.abs(touchAfterDrag.x - touchBox.x) > 20 && (await touchPage.locator('.hover-bar').count()) === 0, `${touchBox?.x} -> ${touchAfterDrag?.x}`);
const touchStage = await touchPage.locator('.stage').boundingBox();
let pinchBefore = await touchMember.boundingBox();
if (touchStage) {
  const cx = touchStage.x + touchStage.width / 2;
  const cy = touchStage.y + touchStage.height / 2;
  await touchClient.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx - 30, y: cy, id: 1 }, { x: cx + 30, y: cy, id: 2 }] });
  for (let i = 1; i <= 5; i += 1) {
    await touchClient.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx - 30 - i * 10, y: cy, id: 1 }, { x: cx + 30 + i * 10, y: cy, id: 2 }] });
    await touchPage.waitForTimeout(20);
  }
  await touchClient.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touchPage.waitForTimeout(250);
}
const pinchAfter = await touchMember.boundingBox();
check('pinch zoom changes the view and hides hover', Boolean(pinchBefore && pinchAfter) && pinchAfter.width > pinchBefore.width * 1.2 && (await touchPage.locator('.hover-bar').count()) === 0, `${pinchBefore?.width} -> ${pinchAfter?.width}`);
const zoomBefore = await touchMember.boundingBox();
await touchPage.locator('.hud-zoom button[title="بزرگ‌نمایی"]').tap();
await touchPage.waitForTimeout(250);
const zoomAfter = await touchMember.boundingBox();
check('touch zoom button works', Boolean(zoomBefore && zoomAfter) && zoomAfter.width > zoomBefore.width * 1.1, `${zoomBefore?.width} -> ${zoomAfter?.width}`);
check('touch page has no page errors', touchErrors.length === 0, touchErrors.join(' | '));
await touchContext.close();

check('no console or page errors', errors.length === 0, errors.join(' | '));

await browser.close();
if (failures > 0) {
  console.error(`\n${failures} smoke check(s) failed`);
  process.exit(1);
}
console.log('\nall smoke checks passed');
