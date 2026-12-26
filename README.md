# FrameGenius

**میزکار تحلیل قاب و خرپای دوبعدی — روش سختی مستقیم (Direct Stiffness Method)**

[![CI](https://github.com/amirwf3-pixel/framegenius/actions/workflows/ci.yml/badge.svg)](https://github.com/amirwf3-pixel/framegenius/actions/workflows/ci.yml)
[![Live demo](https://github.com/amirwf3-pixel/framegenius/actions/workflows/pages.yml/badge.svg)](https://amirwf3-pixel.github.io/framegenius/)
[![License: MIT](https://img.shields.io/badge/license-MIT-0f766e.svg)](LICENSE)
[![Python 3.10+](https://img.shields.io/badge/python-3.10%2B-0f766e.svg)](pyproject.toml)

**[دموی زنده](https://amirwf3-pixel.github.io/framegenius/)** · [اعتبارسنجی و بنچمارک‌ها](docs/verification.md) · [مثال‌های JSON](examples/)

<a href="https://amirwf3-pixel.github.io/framegenius/">
  <img src="docs/screenshots/workbench.png" alt="میزکار FrameGenius — تحلیل قاب پرتال با نمودار لنگر خمشی و شکل تغییرشکل‌یافته" width="100%">
</a>

<p dir="rtl">
FrameGenius یک میزکار تحلیل سازه‌های دوبعدی است: مدل قاب یا خرپا را روی شبکه گرافیکی بسازید، تحلیل سختی مستقیم را به‌صورت زنده ببینید و نتیجه را با نمودارهای لنگر خمشی (M)، برش (V)، نیروی محوری (N)، شکل تغییرشکل‌یافته، واکنش‌های تکیه‌گاهی و جدول نیروهای انتهایی اعضا بازبینی کنید. یک هستهٔ پایتون بدون وابستگی برای کار خط فرمان و یک اپ وب فارسی راست‌به‌چپ با حل‌کنندهٔ TypeScript هم‌ارز، هر دو با یک مجموعهٔ بنچمارک مشترک آزموده می‌شوند.
</p>

---

## آنچه FrameGenius انجام می‌دهد

| قابلیت | توضیح |
|---|---|
| قاب و خرپای دوبعدی | اعضای قاب (محوری + خمشی) و خرپا (فقط محوری)، با ماتریس سختی ۶×۶ و ماتریس دوران |
| مفصل در انتهای عضو | آزادسازی لنگر انتهایی با کندانس استاتیکی (static condensation) و بازیابی دوران آزادشده |
| بارگذاری | بار متمرکز گرهی (`Fx`، `Fy`، `Mz`) و بار گستردهٔ یکنواخت در راستای سراسری روی کل عضو |
| تکیه‌گاه‌ها | مهار مستقل `ux`، `uy`، `rz` با پیش‌تنظیم‌های گیردار، لولایی، غلتکی و آزاد |
| نتایج | تغییرمکان گره‌ها، واکنش‌ها، نیروهای انتهایی اعضا و ایستگاه‌های نمودار N/V/M روی هر عضو |
| کنترل تعادل | بررسی خودکار تعادل کلی (ΣFx، ΣFy، ΣM) با نمایش مانده |
| تشخیص سازوکار | ماتریس تکین و درجات آزادی بدون سختی (مثلاً دوران گره در خرپا) به‌صورت کنترل‌شده گزارش می‌شوند |
| میزکار وب | ویرایش ترسیمی روی شبکه، جابه‌جایی گره، زوم/پن، واگرد/از نو، ورود و خروجی JSON، گزارش قابل چاپ |
| خروجی خط فرمان | گزارش متنی، Markdown و JSON کامل نتایج |
| آزمون‌پذیری | ۸ بنچمارک تحلیلی مشترک، ۴۵ تست پایتون، ۲۱ تست TypeScript، mypy سخت‌گیرانه و تست تعاملی مرورگر |

## دموی زنده

اپ کامل به‌صورت استاتیک روی GitHub Pages اجرا می‌شود و هیچ سروری لازم ندارد:

**https://amirwf3-pixel.github.io/framegenius/**

شش مثال آماده در منوی «مثال‌ها» بارگذاری می‌شود:

1. **قاب پرتال** — بار جانبی ۳۰ kN و بار گستردهٔ ۲۰ kN/m روی تیر
2. **تیر ساده** — دهانهٔ ۶ متری با بار گستردهٔ یکنواخت
3. **تیر طره‌ای** — کنسول فولادی با بار متمرکز در نوک
4. **خرپای وارن** — خرپای دو دهانه با بار در گره‌های بالایی
5. **تیر مهارشده** — تیر طره‌ای با مفصل در تکیه‌گاه و بار گسترده
6. **قاب دو طبقه** — قاب یک‌دهانه با تیرها و بارهای جانبی دو تراز

![نمای ویرایش عضو](docs/screenshots/editor.png)

<table>
<tr>
<td width="50%"><img src="docs/screenshots/truss.png" alt="خرپای وارن با نمودار نیروی محوری"></td>
<td width="50%"><img src="docs/screenshots/report.png" alt="گزارش قابل چاپ تحلیل"></td>
</tr>
<tr>
<td align="center"><sub>نمودار نیروی محوری در خرپای وارن</sub></td>
<td align="center"><sub>گزارش قابل چاپ با تصویر مدل و جدول‌ها</sub></td>
</tr>
</table>

## شروع سریع

### وب (بدون نصب)

```bash
cd web
npm install
npm run dev        # http://127.0.0.1:5175
npm test           # ۲۱ تست حل‌کننده و بنچمارک‌ها
npm run build      # خروجی استاتیک در web/dist
```

### هستهٔ پایتون (Python 3.10+، بدون وابستگی اجرایی)

```bash
python -m pip install -e ".[dev]"

framegenius examples                                   # فهرست مثال‌ها
framegenius validate examples/portal-frame.json        # بررسی صحت فایل مدل
framegenius analyze examples/portal-frame.json         # خلاصهٔ متنی نتایج
framegenius analyze examples/warren-truss.json --format md   # گزارش Markdown
framegenius analyze examples/warren-truss.json --format json # نتایج کامل JSON
```

نمونهٔ خروجی `framegenius analyze examples/simply-supported-beam.json`:

```text
FrameGenius — تیر ساده با بار گسترده
  nodes: 3   elements: 2
  max |u| = 0.000 mm   max |θ| = 1.111e-03 rad
  max |M| = 90.000 kN·m   max |V| = 60.000 kN   max |N| = 0.000 kN
  equilibrium: OK (residual ΣFx=0.00e+00, ΣFy=0.00e+00, ΣM=0.00e+00)

Reactions
  node      Rx [kN]      Ry [kN]    Mz [kN·m]
     1        0.000       60.000        0.000
     3        0.000       60.000        0.000
```

استفاده در کد پایتون:

```python
from framegenius import analyze, load_model

model = load_model("examples/portal-frame.json")
result = analyze(model)
print(result.max_moment, "kN·m")        # 68.34
print(result.equilibrium.ok)             # True
for m in result.members:
    print(m.element, m.moment_i, m.moment_j)
```

## قالب فایل مدل (JSON)

واحدها: نیرو **kN**، طول **m**، لنگر **kN·m**؛ `E` بر حسب kN/m²، `A` بر حسب m² و `I` بر حسب m⁴. محور `x` به راست، `y` به بالا و دوران پادساعتگرد مثبت است.

```json
{
  "name": "قاب پرتال یک‌دهانه",
  "description": "بار جانبی + بار گسترده",
  "nodes": [
    { "id": 1, "x": 0, "y": 0 },
    { "id": 2, "x": 0, "y": 4 },
    { "id": 3, "x": 6, "y": 4 },
    { "id": 4, "x": 6, "y": 0 }
  ],
  "elements": [
    { "id": 1, "i": 1, "j": 2, "type": "frame", "E": 30000000, "A": 0.09, "I": 0.0054, "hinge_i": false, "hinge_j": false },
    { "id": 2, "i": 2, "j": 3, "type": "frame", "E": 30000000, "A": 0.09, "I": 0.0054, "hinge_i": false, "hinge_j": false },
    { "id": 3, "i": 3, "j": 4, "type": "frame", "E": 30000000, "A": 0.09, "I": 0.0054, "hinge_i": false, "hinge_j": false }
  ],
  "supports": [
    { "node": 1, "ux": true, "uy": true, "rz": true },
    { "node": 4, "ux": true, "uy": true, "rz": true }
  ],
  "nodal_loads": [
    { "node": 2, "fx": 30, "fy": 0, "mz": 0 }
  ],
  "distributed_loads": [
    { "element": 2, "wx": 0, "wy": -20 }
  ]
}
```

| فیلد | معنا |
|---|---|
| `type` | `"frame"` (قاب) یا `"truss"` (خرپا) |
| `hinge_i` / `hinge_j` | مفصل در انتهای ابتدا یا انتهای عضو قاب |
| `supports` | هر گره حداکثر یک تکیه‌گاه؛ هر مؤلفهٔ `true` درجهٔ آزادی را مهار می‌کند |
| `nodal_loads` | نیروها بر حسب kN و لنگر بر حسب kN·m |
| `distributed_loads` | بار یکنواخت بر حسب kN/m در راستای سراسری، روی کل طول عضو (فقط عضو قاب) |

فایل‌های خروجی وب (دکمهٔ «خروجی») و ورودی آن (دکمهٔ «ورود JSON») دقیقاً همین قالب است.

## اعتبارسنجی

مقادیر مرجع بنچمارک‌ها از حل تحلیلی مستقل به‌دست آمده‌اند (مقاومت مصالح، روش گره‌ها و قضیهٔ کاستیلیانو با محاسبهٔ دقیق کسری) و هر دو حل‌کنندهٔ پایتون و TypeScript باید آن‌ها را بازتولید کنند. جزئیات کامل در [docs/verification.md](docs/verification.md) آمده است.

| مسئله | مرجع تحلیلی | نتیجه | پایتون | TypeScript |
|---|---|---|:---:|:---:|
| تیر ساده، بار گسترده | `Mmax = wL²/8 = 90`، `δmid = 5wL⁴/(384EI) = 2.083 mm` | منطبق | ✅ | ✅ |
| تیر طره‌ای، بار نوک | `δ = PL³/(3EI) = 5.333 mm`، `M = PL = 40` | منطبق | ✅ | ✅ |
| تیر دو سر گیردار | `M_end = −wL²/12 = −60`، `δmid = 0.4167 mm` | منطبق | ✅ | ✅ |
| تیر مهارشده با مفصل | `R = 3wL/8 و 5wL/8`، `M_fixed = −90`، `δ(L/2) = 0.8333 mm` | منطبق | ✅ | ✅ |
| خرپای دو عضوی | `N = −P√13/6 = −60.09 kN`، `δv = 1.302 mm` | منطبق | ✅ | ✅ |
| خرپای وارن | وترها `±13.33`، مورب‌های انتهایی `−24.04`، مورب‌های میانی `0` | منطبق | ✅ | ✅ |
| قاب پرتال، بار جانبی | `Δ = 256/(3EI) = 0.5267 mm`، `M_base = −24`، `M_beam = ±16` | منطبق | ✅ | ✅ |
| قاب پرتال، بار تیر | `H = 16.875 kN`، `M_base = ∓22.5`، `M_beam = −45/+45` | منطبق | ✅ | ✅ |

تعادل کلی (ΣF = 0، ΣM = 0) در هر تحلیل به‌صورت عددی کنترل و در رابط وب نمایش داده می‌شود.

## ساختار مخزن

```text
framegenius/
├── src/framegenius/        هستهٔ پایتون (بدون وابستگی): مدل، عنصر، حل‌کننده، I/O، گزارش، CLI
├── tests/                  ۴۵ تست pytest + mypy سخت‌گیرانه
├── examples/               ۶ مدل JSON نمونه
├── benchmarks/             ۸ فایل بنچمارک مشترک (مدل + انتظار)
├── web/
│   ├── src/solver/         حل‌کنندهٔ TypeScript هم‌ارز (سختی مستقیم، مفصل، ایستگاه‌های نمودار)
│   ├── src/model/          مثال‌ها و عملیات مدل
│   ├── src/ui/             بوم SVG، بازرس مدل، پنل نتایج، گزارش قابل چاپ
│   ├── src/solver/*.test.ts  ۲۱ تست vitest روی همان بنچمارک‌ها
│   └── scripts/            اسکرین‌شات و تست تعاملی مرورگر (playwright-core)
├── docs/                   اعتبارسنجی و اسکرین‌شات‌ها
└── .github/workflows/      CI (پایتون + وب) و استقرار Pages
```

## معماری حل‌کننده

1. **ماتریس سختی محلی:** برای عضو قاب ماتریس ۶×۶ الاستیک (محوری + خمشی با تیر اویلر–برنولی) و برای خرپا فقط جملهٔ محوری ساخته می‌شود.
2. **مفصل:** درجات آزادی دورانی آزادشده با کندانس استاتیکی حذف و پس از حل بازیابی می‌شوند: `d_r = −k_rr⁻¹(k_rc d_c + f_r)`.
3. **بار گسترده:** بار معادل گرهی (consistent nodal loads) و نیروهای انتهایی گیردار (fixed-end forces) محاسبه و به بردار بار سراسری اضافه می‌شود.
4. **مونتاژ:** `K = Tᵀ k T` برای همهٔ اعضا جمع می‌شود؛ درجات آزادی مهارشده حذف و درجات بدون سختی (مثلاً دوران گره خرپایی) خودکار غیرفعال می‌شوند.
5. **حل:** حذف گاوسی با محوربندی جزئی؛ در صورت تکین‌بودن، سازوکار با پیام خوانا گزارش می‌شود.
6. **پس‌پردازش:** نیروهای انتهایی اعضا، واکنش‌ها (`R = K d − F`) و نمونه‌برداری نمودارها در ۴۱ ایستگاه هر عضو.

## تست‌ها و CI

```bash
# پایتون
python -m pytest -q      # 45 passed
python -m mypy           # Success: no issues found

# وب
cd web
npm run typecheck
npm test                 # 21 passed (Solver + shared benchmarks + examples parity)
npm run build
```

گردش‌کارهای GitHub Actions:

- `.github/workflows/ci.yml` — پایتون (3.11 و 3.13): pytest، mypy و آزمون خط فرمان؛ وب: typecheck، vitest و build
- `.github/workflows/pages.yml` — ساخت و استقرار اپ استاتیک روی GitHub Pages

## محدودیت‌ها و سلب مسئولیت

- تحلیل **خطی–الاستیک** است: اثر درجه دوم (P-Δ)، جابه‌جایی بزرگ، رفتار غیرخطی مصالح، رهاسازی زمان‌مند و تحلیل دینامیکی پشتیبانی نمی‌شود.
- بار گسترده فقط **یکنواخت روی کل طول عضو** پشتیبانی می‌شود؛ بار مثلثی یا جزئی وارد نیست.
- تکیه‌گاه‌ها فقط در راستاهای سراسری `x`، `y` و دوران تعریف می‌شوند (تکیه‌گاه مورب پشتیبانی نمی‌شود).
- عضوی که یک‌سر یا دو‌سر مفصل است و بارجانبی می‌گیرد باید شرایط پایداری آن در مدل تأمین شود.
- اپ وب برای **آموزش، مقایسه و ارائهٔ مهندسی** است و جایگزین نرم‌افزار طراحی یا تأییدیهٔ مهندس دارای صلاحیت نیست.

## English overview

**FrameGenius** is a 2D frame and truss analysis workbench based on the direct stiffness method. It ships two equivalent implementations:

- **Python core** (`src/framegenius`) — zero runtime dependencies, typed with strict mypy, CLI (`framegenius analyze|validate|examples|export`), JSON model files, Markdown/text/JSON reports.
- **Persian RTL web app** (`web/`) — React + TypeScript + Vite. Interactive SVG canvas (snap grid, tools for nodes/members, drag, zoom/pan, undo/redo), live analysis on every edit, N/V/M diagrams and deformed shape, tables for reactions, displacements and member end forces, JSON import/export, printable report.

Supported: frame elements (axial + Euler–Bernoulli bending), truss elements, hinge releases by static condensation, nodal forces/moments, uniform distributed loads, independent `ux`/`uy`/`rz` restraints, equilibrium check, mechanism detection.

Both solvers are verified against the same eight analytical benchmarks in [`benchmarks/`](benchmarks) (simply supported, cantilever, fixed–fixed, propped cantilever with hinge, two-bar truss, Warren truss, portal frame under sway and gravity — derived independently via mechanics of materials, method of joints and Castigliano's theorem). See [docs/verification.md](docs/verification.md).

**Live demo:** https://amirwf3-pixel.github.io/framegenius/

**Limitations:** linear–elastic only; uniform full-span distributed loads; global-axis restraints; educational and review use, not a substitute for licensed design software.

## مجوز

[MIT](LICENSE) © 2026 Amir Ahmad
