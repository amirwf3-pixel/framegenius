# FrameGenius

**میزکار تحلیل قاب و خرپای دوبعدی — روش سختی مستقیم (Direct Stiffness Method)**

[![CI](https://github.com/amirwf3-pixel/framegenius/actions/workflows/ci.yml/badge.svg)](https://github.com/amirwf3-pixel/framegenius/actions/workflows/ci.yml)
[![Live demo](https://github.com/amirwf3-pixel/framegenius/actions/workflows/pages.yml/badge.svg)](https://amirwf3-pixel.github.io/framegenius/)
[![License: MIT](https://img.shields.io/badge/license-MIT-0f766e.svg)](LICENSE)
[![Python 3.10+](https://img.shields.io/badge/python-3.10%2B-0f766e.svg)](pyproject.toml)

**[دموی زنده](https://amirwf3-pixel.github.io/framegenius/)** · [اعتبارسنجی و بنچمارک‌ها](docs/verification.md) · [ورودی‌ها، محدوده‌ها و قراردادها](docs/inputs.md) · [مثال‌های JSON](examples/)

<a href="https://amirwf3-pixel.github.io/framegenius/">
  <img src="docs/screenshots/workbench.png" alt="میزکار FrameGenius v2 — تحلیل قاب پرتال با نمودار لنگر خمشی و شکل تغییرشکل‌یافته" width="100%">
</a>

<p dir="rtl">
FrameGenius v2 یک میزکار تحلیل سازه‌های دوبعدی است: مدل قاب یا خرپا را روی شبکهٔ گرافیکی بسازید، بارهای گرهی، گستردهٔ یکنواخت/ذوزنقه‌ای/جزئی و متمرکز عضو را با حالت‌ها و ترکیب‌های بار تعریف کنید، تحلیل سختی مستقیم را به‌صورت زنده ببینید و نتیجه را با خلاصهٔ دارای موقعیت، نمودارهای M/V/N، پوش حداقل/حداکثر، شکل تغییرشکل‌یافته، واکنش‌ها، مسیر محاسبه، گزارش قابل چاپ و خروجی‌های JSON/CSV/DXF بازبینی کنید. یک هستهٔ پایتون بدون وابستگی برای خط فرمان و یک اپ وب فارسی راست‌به‌چپ با حل‌کنندهٔ TypeScript هم‌ارز، هر دو با یک مجموعهٔ ۱۵ بنچمارک مشترک آزموده می‌شوند.
</p>

---

## آنچه FrameGenius انجام می‌دهد

| قابلیت | توضیح |
|---|---|
| قاب و خرپای دوبعدی | اعضای قاب (محوری + خمشی) و خرپا (فقط محوری)، با ماتریس سختی ۶×۶ و ماتریس دوران |
| مفصل در انتهای عضو | آزادسازی لنگر انتهایی با کندانس استاتیکی (static condensation) و بازیابی دوران آزادشده |
| بارگذاری کامل | بار گرهی (`Fx`، `Fy`، `Mz`)، بار گستردهٔ یکنواخت/ذوزنقه‌ای/جزئی با بازهٔ `a` تا `b`، و بار متمرکز روی عضو در موقعیت `a` — در محورهای سراسری یا محلی |
| حالت‌ها و ترکیب‌های بار | حالت‌های نام‌دار (مثلاً `D`، `L`، `W`، `E`)، ترکیب‌های خطی با ضرایب، نتایج هر ترکیب و پوش حداقل/حداکثر با منبع حاکم |
| تکیه‌گاه‌ها | مهار مستقل `ux`، `uy`، `rz`، تکیه‌گاه مایل با زاویهٔ `angle` و نشست اجباری (`settle_ux`، `settle_uy`، `settle_rz`) |
| پیش‌تنظیم‌های مصالح و مقطع | فولاد (`E = 200 GPa`)، بتن (`E = 4.7√f'c GPa` مطابق ACI 318 / مبحث ۹)، مستطیل `b×h`، پروفیل‌های IPE/HEA (EN 10365) |
| نتایج | خلاصهٔ کمیت‌ها با موقعیت (گره/عضو و `x`) و منبع حاکم، تغییرمکان گره‌ها، واکنش‌ها، نیروهای انتهایی و ایستگاه‌های N/V/M هر عضو |
| پوش (Envelope) | حداقل و حداکثر M، V، N، تغییرمکان‌ها و واکنش‌ها روی ترکیب‌ها (یا حالت‌ها) با منبع حاکم در هر ایستگاه |
| مسیر محاسبه | ماتریس سختی `K`، بردار بار `F`، سیستم کاهش‌یافته `K_ff`/`F_f`، پاسخ `d`، واکنش‌ها و نیروهای اعضا — با خلاصه‌سازی خودکار مدل‌های بزرگ |
| کنترل تعادل | بررسی خودکار تعادل کلی (ΣFx، ΣFy، ΣM) با نمایش مانده در هر حالت و ترکیب |
| تشخیص سازوکار | ماتریس تکین و درجات آزادی بدون سختی (مثلاً دوران گره در خرپا) به‌صورت کنترل‌شده گزارش می‌شوند |
| میزکار وب ۲۰۲۷ | سه تب گردش‌کار «مدل / بارها / نتایج»، بوم SVG با انتخاب نما (حالت/ترکیب/پوش)، پنل بارها، مسیر محاسبه، گزارش کامل‌تر، میان‌برها، منوی خروجی JSON/CSV/DXF و چیدمان موبایل |
| خروجی‌ها | گزارش متنی/Markdown/JSON، پنج فایل CSV (اعضا، ایستگاه‌ها، واکنش‌ها، تغییرمکان‌ها، پوش) و نقشهٔ DXF (R12 ASCII) با لایه‌های مدل، بار، نمودار، تغییرشکل و پوش |
| اعتبارسنجی یکپارچه | محدوده‌های مجاز ورودی در پایتون، TypeScript و رابط وب به‌صورت یکسان اعمال می‌شوند ([docs/inputs.md](docs/inputs.md)) |
| آزمون‌پذیری | ۱۵ بنچمارک تحلیلی مشترک، ۱۶۳ تست پایتون، ۱۰۹ تست TypeScript، mypy سخت‌گیرانه، ۱۰۲ بررسی تعاملی مرورگر و آزمون کارایی قاب‌های ۹۰ و ۱۸۰ عضوی |

## دموی زنده

اپ کامل به‌صورت استاتیک روی GitHub Pages اجرا می‌شود و هیچ سروری لازم ندارد:

**https://amirwf3-pixel.github.io/framegenius/**

یازده مثال آماده در منوی «مثال‌ها» بارگذاری می‌شود:

1. **قاب یک‌دهانه با پایه‌های گیردار** — مقطع ۳۰×۶۰ بتنی، بار جانبی ۳۰ kN و بار گستردهٔ ۲۰ kN/m روی تیر
2. **تیر ساده** — دهانهٔ ۶ متری با بار گستردهٔ یکنواخت
3. **تیر طره‌ای** — کنسول فولادی با بار متمرکز در نوک
4. **خرپای وارن** — خرپای دو دهانه با بار در گره‌های بالایی
5. **تیر مهارشده** — تیر طره‌ای با مفصل در تکیه‌گاه و بار گسترده
6. **قاب دو طبقه** — قاب یک‌دهانه با تیرها و بارهای جانبی دو تراز
7. **بار متمرکز عضو** — تیر ساده با بار ۲۰ kN در فاصلهٔ ۲ متری از تکیه‌گاه
8. **بار ذوزنقه‌ای جزئی** — بار ۱۰ تا ۲۰ kN/m روی بازهٔ ۱ تا ۴ متری عضو
9. **حالت‌ها و ترکیب‌های بار** — قاب فولادی IPE 300 با حالت‌های D/L/W/E، ده ترکیب بسط‌یافته بر پایهٔ مبحث نهم (ویرایش پنجم، جدول ۹-۷-۱) و پوش
10. **نشست تکیه‌گاه** — تیر دو سر گیردار بتنی با نشست ۱۰ میلی‌متری تکیه‌گاه راست
11. **غلتک مایل** — تیر فولادی IPE 200 با تکیه‌گاه غلتکی ۳۰ درجه

![نمای ویرایش عضو](docs/screenshots/editor.png)

<table>
<tr>
<td width="50%"><img src="docs/screenshots/envelope.png" alt="نمای پوش قاب فولادی با حالت‌ها و ترکیب‌های بار"></td>
<td width="50%"><img src="docs/screenshots/loads.png" alt="پنل بارها: حالت‌ها، ترکیب‌ها، بارهای گرهی و گسترده"></td>
</tr>
<tr>
<td align="center"><sub>نمای پوش (max/min) با منبع حاکم در هر کمیت</sub></td>
<td align="center"><sub>پنل بارها: حالت‌ها، ترکیب‌ها و بارگذاری کامل</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/trace.png" alt="مسیر محاسبه: ماتریس سختی و بردار بار"></td>
<td width="50%"><img src="docs/screenshots/settlement.png" alt="تیر گیردار با نشست تکیه‌گاه"></td>
</tr>
<tr>
<td align="center"><sub>مسیر محاسبه: ماتریس K، بردار F و سیستم کاهش‌یافته</sub></td>
<td align="center"><sub>نشست تکیه‌گاه و نمودار لنگر ناشی از آن</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/truss.png" alt="خرپای وارن با نمودار نیروی محوری"></td>
<td width="50%"><img src="docs/screenshots/report.png" alt="گزارش قابل چاپ تحلیل"></td>
</tr>
<tr>
<td align="center"><sub>نمودار نیروی محوری در خرپای وارن</sub></td>
<td align="center"><sub>گزارش قابل چاپ با تصویر مدل، خلاصهٔ دارای موقعیت و جدول‌ها</sub></td>
</tr>
</table>

## شروع سریع

### وب (بدون نصب)

```bash
cd web
npm install
npm run dev        # http://127.0.0.1:5175
npm test           # ۱۰۹ تست حل‌کننده، بنچمارک‌ها و مدل
npm run build      # خروجی استاتیک در web/dist

# آزمون تعاملی مرورگر (Chrome + سرور preview)
npm run preview
node scripts/smoke.mjs   # ۱۰۲ بررسی
```

### هستهٔ پایتون (Python 3.10+، بدون وابستگی اجرایی)

```bash
python -m pip install -e ".[dev]"

framegenius examples                                         # فهرست مثال‌ها
framegenius validate examples/frame-combinations.json        # بررسی صحت فایل مدل
framegenius analyze examples/portal-frame.json               # خلاصهٔ متنی نتایج
framegenius analyze examples/frame-combinations.json --format md    # گزارش Markdown
framegenius analyze examples/warren-truss.json --format json        # نتایج کامل JSON
framegenius csv examples/frame-combinations.json --out out/         # پنج فایل CSV
framegenius dxf examples/frame-combinations.json --source 1.2D+1.0L+1.6W --diagrams moment,shear --out out/model.dxf
framegenius dxf examples/frame-combinations.json --envelope --out out/envelope.dxf
framegenius trace examples/portal-frame.json --source D             # مسیر محاسبه
```

نمونهٔ خروجی `framegenius analyze examples/simply-supported-beam.json`:

```text
FrameGenius — تیر ساده با بار گسترده
  nodes: 3   elements: 2
  max |u| = 2.083 mm   max |θ| = 1.111e-03 rad
  max |M| = 90.000 kN·m   max |V| = 60.000 kN   max |N| = 0.000 kN
  equilibrium: OK (residual ΣFx=0.00e+00, ΣFy=0.00e+00, ΣM=0.00e+00)

Reactions
  node      Rx [kN]      Ry [kN]    Mz [kN·m]
     1        0.000       60.000        0.000
     3        0.000       60.000        0.000
```

استفاده در کد پایتون:

```python
from framegenius import analyze, analyze_full, calculation_trace, load_model

model = load_model("examples/frame-combinations.json")
full = analyze_full(model)
print(full.primary.max_moment, "kN·m")          # حالت اول (D)
for cr in full.results:
    print(cr.name, cr.kind, round(cr.result.max_moment, 2))
print(full.envelope.summary.moment.max)          # Extreme(value, element, x, case)
trace = calculation_trace(model, "1.2D+1.0L+1.6W")
print(trace.ndof, trace.equilibrium.ok)
```

## قالب فایل مدل (JSON — Schema v2)

واحدها: نیرو **kN**، طول **m**، لنگر **kN·m**؛ `E` بر حسب kN/m²، `A` بر حسب m² و `I` بر حسب m⁴. محور `x` به راست، `y` به بالا و دوران پادساعتگرد مثبت است. فایل‌های v1 بدون تغییر خوانده می‌شوند و خروجی‌ها با `schema_version: 2` نوشته می‌شوند.

```json
{
  "name": "قاب پرتال فولادی با حالت‌ها و ترکیب‌های بار",
  "load_cases": [
    { "name": "D", "title": "بار مرده" },
    { "name": "L", "title": "بار زنده" },
    { "name": "W", "title": "باد" }
  ],
  "combinations": [
    { "name": "1.2D+1.6L", "factors": { "D": 1.2, "L": 1.6 } },
    { "name": "1.2D+1.0L-1.6W", "factors": { "D": 1.2, "L": 1.0, "W": -1.6 } }
  ],
  "nodes": [
    { "id": 1, "x": 0, "y": 0 },
    { "id": 2, "x": 0, "y": 4 },
    { "id": 3, "x": 6, "y": 4 },
    { "id": 4, "x": 6, "y": 0 }
  ],
  "elements": [
    {
      "id": 1, "i": 1, "j": 2, "type": "frame", "E": 200000000, "A": 0.00538, "I": 0.00008356,
      "hinge_i": false, "hinge_j": false,
      "material": { "preset": "steel" },
      "section": { "preset": "steel", "profile": "IPE 300" }
    }
  ],
  "supports": [
    { "node": 1, "ux": true, "uy": true, "rz": true },
    { "node": 4, "ux": true, "uy": true, "rz": true, "settle_uy": -0.01 }
  ],
  "nodal_loads": [
    { "node": 2, "fx": 12, "fy": 0, "mz": 0, "load_case": "W" }
  ],
  "distributed_loads": [
    { "element": 2, "wx": 0, "wy": -10, "wy2": -20, "a": 1, "b": 4, "axes": "global", "load_case": "D" }
  ],
  "point_loads": [
    { "element": 2, "a": 3, "fx": 0, "fy": -20, "axes": "global", "load_case": "L" }
  ]
}
```

| فیلد | معنا |
|---|---|
| `type` | `"frame"` (قاب) یا `"truss"` (خرپا) |
| `hinge_i` / `hinge_j` | مفصل در انتهای ابتدا یا انتهای عضو قاب |
| `material` / `section` | مشخصات توصیفی مصالح و مقطع (پیش‌تنظیم‌ها `E`، `A` و `I` را تنظیم می‌کنند) |
| `supports` | هر گره حداکثر یک تکیه‌گاه؛ `angle` چرخش پادساعتگرد محورهای محلی و `settle_*` نشست اجباری |
| `nodal_loads` | نیروها بر حسب kN و لنگر بر حسب kN·m با `load_case` اختیاری (پیش‌فرض `D`) |
| `distributed_loads` | بار خطی روی بازهٔ `a` تا `b` با شدت ابتدا/انتها (`wx`، `wy`، `wx2`، `wy2`) در محورهای سراسری یا محلی |
| `point_loads` | بار متمرکز روی عضو در فاصلهٔ `a` از گرهٔ `i` (`0 < a < L`) در محورهای سراسری یا محلی |
| `load_cases` / `combinations` | حالت‌های بار و ترکیب‌های خطی با ضرایب |

جزئیات کامل محدوده‌های مجاز، فرمول‌های پیش‌تنظیم‌ها و قواعد اعتبارسنجی در [docs/inputs.md](docs/inputs.md) آمده است. فایل‌های خروجی وب (دکمهٔ «خروجی») و ورودی آن (دکمهٔ «ورود JSON») دقیقاً همین قالب است.

## اعتبارسنجی

مقادیر مرجع ۱۵ بنچمارک از حل تحلیلی مستقل به‌دست آمده‌اند (مقاومت مصالح، روش گره‌ها، قضیهٔ کاستیلیانو و جمع خطی) و هر دو حل‌کنندهٔ پایتون و TypeScript باید آن‌ها را بازتولید کنند. جزئیات کامل در [docs/verification.md](docs/verification.md) آمده است.

| مسئله | مرجع تحلیلی | نتیجه |
|---|---|---|
| تیر ساده، بار گسترده | `Mmax = wL²/8 = 90`، `δmid = 5wL⁴/(384EI) = 2.083 mm` | منطبق |
| تیر طره‌ای، بار نوک | `δ = PL³/(3EI) = 5.333 mm`، `M = PL = 40` | منطبق |
| تیر دو سر گیردار | `M_end = −wL²/12 = −60`، `δmid = 0.4167 mm` | منطبق |
| تیر مهارشده با مفصل | `R = 3wL/8 و 5wL/8`، `M_fixed = −90`، `δ(L/2) = 0.8333 mm` | منطبق |
| خرپای دو عضوی | `N = −P√13/6 = −60.09 kN`، `δv = 1.302 mm` | منطبق |
| خرپای وارن | وترها `±13.33`، مورب‌های انتهایی `−24.04`، مورب‌های میانی `0` | منطبق |
| قاب پرتال، بار جانبی | `Δ = 256/(3EI) = 0.5267 mm`، `M_base = −24`، `M_beam = ±16` | منطبق |
| قاب پرتال، بار تیر | `H = 16.875 kN`، `M_base = ∓22.5`، `M_beam = −45/+45` | منطبق |
| بار متمرکز عضو | `R1 = Pb/L`، `Mmax = Pab/L = 26.667` در `x = a`، دوران‌های انتهایی | منطبق |
| بار ذوزنقه‌ای سراسری/جزئی | `W = (w1+w2)h/2`، ریشهٔ برش صفر، `Mmax = 67.707` / `50.639` | منطبق |
| بار محلی روی عضو مایل | تبدیل به سراسری `(6, −8) kN/m`، `Mmax = wL²/8 = 31.25` | منطبق |
| نشست تکیه‌گاه | `|M_end| = 6EIδ/L² = 270`، `|R| = 12EIδ/L³ = 90` | منطبق |
| غلتک مایل ۳۰° | واکنش در راستای نرمال، `Rx/Ry = −tan30°`، `Mmax = 10` | منطبق |
| حالت‌ها، ترکیب‌ها و پوش | `1.25D+1.6W`: `Mmin = −81.85`، `Mmax = +66.525`؛ پوش با منبع حاکم | منطبق |
| قاب مرجع با مقطع ۳۰×۶۰ و `E = 25.743 GPa` | `Rx1 = 1.641`، `Ry1 = 52.021`، `M1 = 14.231`، `M4 = 57.896`، `M_span = 46.858` در `x = 2.601`، `δmax = 1.394 mm` | منطبق |

تعادل کلی (ΣF = 0، ΣM = 0) در هر تحلیل، هر حالت و هر ترکیب به‌صورت عددی کنترل و در رابط وب نمایش داده می‌شود.

## ساختار مخزن

```text
framegenius/
├── src/framegenius/        هستهٔ پایتون (بدون وابستگی): مدل، عنصر، حل‌کننده، I/O، گزارش، خروجی‌ها، CLI
├── tests/                  ۱۶۳ تست pytest + mypy سخت‌گیرانه
├── examples/               ۱۱ مدل JSON نمونه
├── benchmarks/             ۱۵ فایل بنچمارک مشترک (مدل + انتظار)
├── web/
│   ├── src/solver/         حل‌کنندهٔ TypeScript هم‌ارز (سختی مستقیم، بارها، حالت‌ها، پوش، مسیر محاسبه، CSV/DXF)
│   ├── src/model/          مثال‌ها و عملیات مدل (بارها، حالت‌ها، ترکیب‌ها، پیش‌تنظیم‌ها، پاک‌سازی JSON)
│   ├── src/ui/             بوم SVG، بازرس مدل، پنل بارها، پنل نتایج، مسیر محاسبه، گزارش، میان‌برها
│   ├── src/solver/*.test.ts  ۱۰۹ تست vitest روی همان بنچمارک‌ها و قابلیت‌های v2
│   └── scripts/            اسکرین‌شات و آزمون تعاملی مرورگر (playwright-core)
├── docs/                   اعتبارسنجی، ورودی‌ها و محدوده‌ها، اسکرین‌شات‌ها
└── .github/workflows/      CI (پایتون + وب) و استقرار Pages
```

## معماری حل‌کننده

1. **ماتریس سختی محلی:** برای عضو قاب ماتریس ۶×۶ الاستیک (محوری + خمشی با تیر اویلر–برنولی) و برای خرپا فقط جملهٔ محوری ساخته می‌شود.
2. **مفصل:** درجات آزادی دورانی آزادشده با کندانس استاتیکی حذف و پس از حل بازیابی می‌شوند: `d_r = −k_rr⁻¹(k_rc d_c + f_r)`.
3. **بارهای عضو:** بار گستردهٔ خطی (یکنواخت، ذوزنقه‌ای یا جزئی) با انتگرال‌گیری دقیق (قاعدهٔ ۳ نقطه‌ای گاوس) و بار متمرکز با فرمول بسته به بار معادل گرهی و نیروهای انتهایی گیردار تبدیل می‌شوند؛ محورهای محلی با ماتریس دوران عضو به سراسری تبدیل می‌شوند.
4. **مونتاژ و تکیه‌گاه:** `K = Tᵀ k T` برای همهٔ اعضا جمع می‌شود؛ تکیه‌گاه‌های مایل ماتریس سختی را با ماتریس دوران خود می‌چرخانند، درجات مهارشده حذف و نشست‌ها به سمت راست منتقل می‌شوند و درجات بدون سختی (مثلاً دوران گره خرپایی) خودکار غیرفعال می‌شوند.
5. **حل:** تجزیهٔ LU با محوربندی جزئی برای ماتریس‌های کوچک و تجزیهٔ باندی LDLᵀ برای ماتریس‌های نواری بزرگ؛ در صورت تکین‌بودن، سازوکار با پیام خوانا گزارش می‌شود.
6. **حالت‌ها و ترکیب‌ها:** هر حالت مستقل حل می‌شود؛ ترکیب‌ها با جمع خطی دقیق نتایج حالت‌ها ساخته می‌شوند و پوش حداقل/حداکثر با منبع حاکم در هر ایستگاه محاسبه می‌شود.
7. **پس‌پردازش:** نیروهای انتهایی اعضا، واکنش‌ها (`R = K d − F`) و نمونه‌برداری نمودارها در ایستگاه‌های هر عضو؛ نقاط صفر برش (ریشهٔ معادلهٔ درجه دوم/خطی برش) به شبکهٔ ایستگاه‌ها اضافه می‌شوند تا لنگر حداکثر دقیق باشد. تغییرشکل داخل عضو از تیرمور-هرمیت به‌اضافهٔ پاسخ بار داخل عضو روی عضو گیردار-گیردار (`v_p(x) = ∫₀ˣ (x−t) M_p(t)/(EI) dt` و `u_p(x) = ∫₀ˣ N_p(t)/(EA) dt`) ساخته می‌شود و بیشینهٔ تغییرمکان در طول همهٔ اعضا جست‌وجو می‌شود.

## تست‌ها و CI

```bash
# پایتون
python -m pytest -q      # ۱۶۳ passed
python -m mypy           # Success: no issues found

# وب
cd web
npm run typecheck
npm test                 # ۱۰۹ passed (Solver + benchmarks + examples parity + model utils)
npm run build
```

گردش‌کارهای GitHub Actions:

- `.github/workflows/ci.yml` — پایتون (3.11 و 3.13): pytest، mypy و آزمون خط فرمان (شامل `csv`، `dxf` و `trace`)؛ وب: typecheck، vitest و build
- `.github/workflows/pages.yml` — ساخت و استقرار اپ استاتیک روی GitHub Pages

## محدودیت‌ها و سلب مسئولیت

- تحلیل **خطی–الاستیک** است: اثر درجه دوم (P-Δ)، جابه‌جایی بزرگ، رفتار غیرخطی مصالح، رهاسازی زمان‌مند و تحلیل دینامیکی پشتیبانی نمی‌شود.
- بار گسترده به‌صورت **خطی** (یکنواخت، ذوزنقه‌ای یا جزئی روی بازه) پشتیبانی می‌شود؛ توابع بار دلخواه غیرخطی وارد نیست.
- تکیه‌گاه‌ها در صفحهٔ دوبعدی تعریف می‌شوند: مهار مستقل `ux`، `uy`، `rz`، چرخش محورهای محلی و نشست اجباری؛ تکیه‌گاه فنری و تکیه‌گاه سه‌بعدی پشتیبانی نمی‌شود.
- ترکیب‌ها خطی‌اند و اثر مرتبهٔ دوم یا ضریب رفتار در آن‌ها لحاظ نمی‌شود؛ ده قالب پیش‌فرض بسط‌یافته برای حالت‌های `D/L/W/E` بر پایهٔ مبحث نهم مقررات ملی ساختمان (ویرایش پنجم، جدول ۹-۷-۱) هستند و ضرایب آن‌ها قابل ویرایش است. **ساده‌شدهٔ جدول ۹-۷-۱ برای حالت‌های D، L، W و E؛ بارهای Lr، S و R پوشش داده نمی‌شوند.** فهرست کامل با ضرایب دقیق و تطبیق با جدول در [`docs/load-combinations.md`](docs/load-combinations.md) آمده است.
- عضوی که یک‌سر یا دو‌سر مفصل است و بارجانبی می‌گیرد باید شرایط پایداری آن در مدل تأمین شود.
- اپ وب برای **آموزش، مقایسه و ارائهٔ مهندسی** است و جایگزین نرم‌افزار طراحی یا تأییدیهٔ مهندس دارای صلاحیت نیست.

## English overview

**FrameGenius v2** is a 2D frame and truss analysis workbench based on the direct stiffness method. It ships two equivalent implementations:

- **Python core** (`src/framegenius`) — zero runtime dependencies, typed with strict mypy, CLI (`framegenius analyze|csv|dxf|trace|validate|examples|export`), JSON model files (schema v2), Markdown/text/JSON reports, CSV and ASCII DXF exports.
- **Persian RTL web app** (`web/`) — React + TypeScript + Vite. Interactive SVG canvas (snap grid, node/member tools, drag, zoom/pan, undo/redo), live analysis on every edit, load cases and combinations with envelope view, N/V/M diagrams and deformed shape, summary with governing locations, calculation trace, tables for reactions, displacements and member end forces, JSON/CSV/DXF exports, printable report, keyboard shortcuts and a mobile bottom-sheet layout.

Supported: frame elements (axial + Euler–Bernoulli bending), truss elements, hinge releases by static condensation, nodal forces/moments, uniform/trapezoidal/partial distributed loads (global or local axes), member point loads, load cases and linear combinations, envelope, independent `ux`/`uy`/`rz` restraints, inclined supports, support settlements, material/section presets (steel, concrete ACI 318, rectangular, IPE/HEA EN 10365), consistent input ranges, equilibrium check, mechanism detection, calculation trace.

Both solvers are verified against the same fifteen analytical benchmarks in [`benchmarks/`](benchmarks) (simply supported, cantilever, fixed–fixed, propped cantilever with hinge, two-bar truss, Warren truss, portal frame under sway and gravity, member point load, full/partial trapezoidal loads, local load on an inclined member, support settlement, inclined roller, load combinations and envelope — derived independently via mechanics of materials, method of joints, Castigliano's theorem and linear superposition). See [docs/verification.md](docs/verification.md) and [docs/inputs.md](docs/inputs.md).

**Live demo:** https://amirwf3-pixel.github.io/framegenius/

**Limitations:** linear–elastic only; linear distributed loads (uniform/trapezoidal/partial); 2D supports with optional inclination and settlement; linear load combinations; educational and review use, not a substitute for licensed design software.

## مجوز

[MIT](LICENSE) © 2026 Amir Ahmad
