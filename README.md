# FrameGenius

[![CI](https://github.com/amirwf3-pixel/FrameGenius/actions/workflows/ci.yml/badge.svg)](https://github.com/amirwf3-pixel/FrameGenius/actions/workflows/ci.yml)

میزکار تحلیل دوبعدی قاب و خرپا با روش سختی مستقیم (Direct Stiffness Method).

[دموی زنده](https://amirwf3-pixel.github.io/framegenius/) · [اعتبارسنجی و بنچمارک‌ها](docs/verification.md) · [ورودی‌ها و محدوده‌ها](docs/inputs.md) · [مثال‌های JSON](examples/)

![نمای میزکار FrameGenius](docs/screenshots/workbench.png)

## مسئله

FrameGenius برای تحلیل خطی–الاستیک سازه‌های دوبعدی قاب و خرپا ساخته شده است: تعریف گره‌ها و اعضا، تکیه‌گاه‌ها (مهار مستقل، تکیه‌گاه مایل و نشست اجباری)، بارهای گرهی و بارهای عضو (گستردهٔ یکنواخت، ذوزنقه‌ای یا جزئی و متمرکز)، حالت‌ها و ترکیب‌های بار، و استخراج تغییرمکان‌ها، واکنش‌ها، نیروهای انتهایی و نمودارهای M/V/N.

دو پیاده‌سازی هم‌ارز وجود دارد:

- هستهٔ پایتون (`src/framegenius`) برای خط فرمان، گزارش متنی/Markdown/JSON و خروجی CSV و DXF.
- اپ وب فارسی راست‌به‌چپ (`web/`) با حل‌کنندهٔ TypeScript، بوم SVG، پنل بارها، مسیر محاسبه، گزارش قابل چاپ و خروجی‌ها.

## روش

1. **ماتریس سختی محلی:** برای عضو قاب ماتریس ۶×۶ محوری + خمشی بر پایهٔ تیر اویلر–برنولی و برای خرپا فقط جملهٔ محوری ساخته می‌شود.
2. **مفصل:** درجات آزادی دورانی آزادشده با کندانس استاتیکی حذف و پس از حل بازیابی می‌شوند.
3. **بارهای عضو:** بار گستردهٔ خطی (یکنواخت، ذوزنقه‌ای یا جزئی) و بار متمرکز به بار معادل گرهی و نیروهای انتهایی گیردار تبدیل می‌شوند؛ بارهای محلی با ماتریس دوران عضو به سراسری تبدیل می‌شوند.
4. **مونتاژ و تکیه‌گاه:** `K = Tᵀ k T` برای همهٔ اعضا جمع می‌شود؛ تکیه‌گاه‌های مایل با ماتریس دوران خود می‌چرخند، درجات مهارشده حذف و نشست‌ها به سمت راست منتقل می‌شوند.
5. **حل:** تجزیهٔ LU با محوربندی جزئی برای ماتریس‌های کوچک و تجزیهٔ باندی LDLᵀ برای ماتریس‌های نواری بزرگ؛ در صورت تکین‌بودن، سازوکار با پیام خوانا گزارش می‌شود.
6. **حالت‌ها و ترکیب‌ها:** هر حالت مستقل حل می‌شود؛ ترکیب‌ها با جمع خطی نتایج حالت‌ها ساخته می‌شوند و پوش حداقل/حداکثر با منبع حاکم در هر ایستگاه محاسبه می‌شود.
7. **پس‌پردازش:** واکنش‌ها (`R = K d − F`)، نیروهای انتهایی اعضا، نمونه‌برداری نمودارها و تغییرشکل با تیرمور-هرمیت به‌اضافهٔ پاسخ بار داخل عضو.

## فرض‌ها

- تحلیل **خطی–الاستیک** با تغییرشکل کوچک.
- عضو قاب بر پایهٔ **تیر اویلر–برنولی** است؛ **تغییرشکل برشی** لحاظ نمی‌شود.
- اثر مرتبهٔ دوم (**P-Δ**) و ناپایداری هندسی لحاظ نمی‌شود.
- بارهای گسترده خطی‌اند (یکنواخت، ذوزنقه‌ای یا جزئی روی بازه) و بار متمرکز روی عضو پشتیبانی می‌شود.
- تکیه‌گاه‌ها دوبعدی‌اند: مهار مستقل `ux`، `uy`، `rz`، زاویهٔ محورهای محلی و نشست اجباری.
- ترکیب‌ها خطی‌اند و اثر مرتبهٔ دوم یا ضریب رفتار در آن‌ها لحاظ نمی‌شود.
- واحدها: نیرو **kN**، طول **m**، لنگر **kN·m**، تنش **MPa** و جابه‌جایی **mm**.

## مقایسه با حل دستی

مقادیر مرجع ۱۵ بنچمارک از حل تحلیلی مستقل به‌دست آمده‌اند (مقاومت مصالح، روش گره‌ها، قضیهٔ کاستیلیانو و جمع خطی) و هر دو حل‌کنندهٔ پایتون و TypeScript آن‌ها را بازتولید می‌کنند. جزئیات کامل در [docs/verification.md](docs/verification.md) آمده است.

| مسئله | مرجع تحلیلی | نتیجه |
|---|---|---|
| تیر ساده، بار گسترده | `Mmax = wL²/8 = 90`، `δmid = 5wL⁴/(384EI) = 2.083 mm` | منطبق |
| تیر طره‌ای، بار نوک | `δ = PL³/(3EI) = 5.333 mm`، `M = PL = 40` | منطبق |
| تیر دو سر گیردار | `M_end = −wL²/12 = −60`، `δmid = 0.4167 mm` | منطبق |
| تیر مهارشده با مفصل | `R = 3wL/8 و 5wL/8`، `M_fixed = −90`، `δ(L/2) = 0.8333 mm` | منطبق |
| خرپای وارن | وترها `±13.33`، مورب‌های انتهایی `−24.04`، مورب‌های میانی `0` | منطبق |
| قاب پرتال، بار جانبی | `Δ = 256/(3EI) = 0.5267 mm`، `M_base = −24`، `M_beam = ±16` | منطبق |
| بار متمرکز عضو | `R1 = Pb/L`، `Mmax = Pab/L = 26.667` در `x = a` | منطبق |
| بار ذوزنقه‌ای جزئی | `W = (w1+w2)h/2`، ریشهٔ برش صفر، `Mmax = 50.639` | منطبق |
| بار محلی روی عضو مایل | تبدیل به سراسری `(6, −8) kN/m`، `Mmax = wL²/8 = 31.25` | منطبق |
| نشست تکیه‌گاه | `|M_end| = 6EIδ/L² = 270`، `|R| = 12EIδ/L³ = 90` | منطبق |
| غلتک مایل ۳۰° | واکنش در راستای نرمال، `Rx/Ry = −tan30°`، `Mmax = 10` | منطبق |
| حالت‌ها، ترکیب‌ها و پوش | `1.25D+1.6W`: `Mmin = −81.85`، `Mmax = +66.525`؛ پوش با منبع حاکم | منطبق |
| قاب مرجع با مقطع ۳۰×۶۰ و `E = 25.743 GPa` | `Rx1 = 1.641`، `Ry1 = 52.021`، `M1 = 14.231`، `M4 = 57.896`، `M_span = 46.858` در `x = 2.601`، `δmax = 1.394 mm` | منطبق |

تعادل کلی (ΣF = 0، ΣM = 0) در هر تحلیل، هر حالت و هر ترکیب به‌صورت عددی کنترل و در رابط وب نمایش داده می‌شود.

### راستی‌آزمایی مستقل با PyNiteFEA 3.4.0

اسکریپت [`docs/verification/pynite_portal.py`](docs/verification/pynite_portal.py) همان قاب نمونه را با PyNiteFEA 3.4.0 مستقل حل می‌کند. مدل شامل `H=4 m`، `L=6 m`، پایه‌های گیردار، `w=20 kN/m`، `P=30 kN`، مقطع `300×600 mm` (`A=0.18 m²`، `I=0.0054 m⁴`) و `E=25.742960… GPa` است. تحلیل خطی تیر اویلر–برنولی بدون تغییرشکل برشی است و PyNite وابستگی اصلی برنامه نیست.

| کمیت | FrameGenius | PyNite | اختلاف (FG−PyNite) |
|---|---:|---:|---:|
| Rx1 [kN] | 1.641397 | 1.641397 | -7.97e-14 |
| Ry1 [kN] | 52.021277 | 52.021277 | -3.55e-14 |
| M1 [kN·m] | 14.231266 | 14.231266 | +1.81e-13 |
| Rx4 [kN] | -31.641397 | -31.641397 | -6.75e-14 |
| Ry4 [kN] | 67.978723 | 67.978723 | +2.84e-14 |
| M4 [kN·m] | 57.896394 | 57.896394 | +1.63e-13 |
| δmax [mm] | 1.394333 | 1.394333 | -1.95e-12 |
| Mspan (FG sign) [kN·m] | +46.858475 | +46.858475 | 0 |
| x(Mspan) [m] | 2.601064 | 2.601064 | -1.27e-08 |

این مقادیر با مرجع‌های گرد‌شدهٔ `Rx1=1.64`، `Ry1=52.02`، `M1=14.23`، `Rx4=-31.64`، `Ry4=67.98`، `M4=57.90`، `δmax=1.39 mm` و `Mspan=46.86 kN·m` در `x=2.601 m` سازگارند.[^sign]

[^sign]: برای عضو ۲، `Mspan_PyNite,FG = −Mspan_PyNite,raw`؛ مقدار خام `−46.858474970` به `+46.858474970 kN·m` تبدیل و اختلاف تبدیل‌شده `0` می‌شود. مقدار خام در JSON نگهداری شده است.

```bash
python -m venv /tmp/framegenius-pynite
/tmp/framegenius-pynite/bin/python -m pip install -r docs/verification/requirements.txt
PYTHONPATH=src /tmp/framegenius-pynite/bin/python docs/verification/pynite_portal.py
```

## تصاویر

![خرپای وارن با نمودار نیروی محوری](docs/screenshots/truss.png)

![مسیر محاسبه با ماتریس‌ها و مراحل شماره‌دار](docs/screenshots/trace.png)

![گزارش قابل چاپ](docs/screenshots/report.png)

[گزارش PDF واقعی قاب پرتال (دو صفحهٔ A4)](docs/reports/portal-frame-report.pdf)

![قرارداد علامت و فرمول `dM/dx = V` در گزارش](docs/screenshots/formulas.png)

![جدول درجات آزادی](docs/screenshots/free-dof-table.png)

![نمای موبایل ۳۹۰ پیکسلی](docs/screenshots/mobile.png)

![نمای موبایل خرپا](docs/screenshots/mobile-truss.png)

## اجرا

### وب

```bash
cd web
npm install
npm run dev        # http://127.0.0.1:5175
npm test           # ۱۲۰ تست vitest
npm run typecheck
npm run build      # خروجی استاتیک در web/dist
npm run preview    # http://127.0.0.1:4175
node scripts/smoke.mjs   # ۱۷۷ بررسی تعاملی مرورگر
```

### هستهٔ پایتون (Python 3.10+، بدون وابستگی اجرایی)

```bash
python -m pip install -e ".[dev]"

framegenius examples
framegenius validate examples/frame-combinations.json
framegenius analyze examples/portal-frame.json
framegenius analyze examples/frame-combinations.json --format md
framegenius analyze examples/warren-truss.json --format json
framegenius csv examples/frame-combinations.json --out out/
framegenius dxf examples/frame-combinations.json --source 1.2D+1.0L+1.6W --diagrams moment,shear --out out/model.dxf
framegenius dxf examples/frame-combinations.json --envelope --out out/envelope.dxf
framegenius trace examples/portal-frame.json --source D

python -m pytest -o addopts="" -q   # ۱۶۳ تست pytest
python -m mypy                      # ۱۲ فایل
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
print(full.primary.max_moment, "kN·m")
for cr in full.results:
    print(cr.name, cr.kind, round(cr.result.max_moment, 2))
print(full.envelope.summary.moment.max)
trace = calculation_trace(model, "1.2D+1.0L+1.6W")
print(trace.ndof, trace.equilibrium.ok)
```

## ورودی و خروجی

قالب فایل مدل JSON (Schema v2)، واحدها، محدوده‌های مجاز و قواعد اعتبارسنجی در [docs/inputs.md](docs/inputs.md) آمده است. فایل‌های v1 بدون تغییر خوانده می‌شوند و خروجی‌ها با `schema_version: 2` نوشته می‌شوند.

- **ورودی وب:** ساخت مدل روی بوم، ویرایش در پنل‌ها، بارگذاری مثال‌ها یا ورود فایل JSON.
- **خروجی وب:** گزارش قابل چاپ A4 سیاه‌وسفید، مدل JSON، پنج فایل CSV (اعضا، ایستگاه‌ها، واکنش‌ها، تغییرمکان‌ها، پوش) و نقشهٔ DXF (R12 ASCII).
- **خروجی CLI:** خلاصهٔ متنی، گزارش Markdown/JSON، CSV، DXF و مسیر محاسبه.

## ساختار مخزن

```text
framegenius/
├── src/framegenius/        هستهٔ پایتون: مدل، عنصر، حل‌کننده، I/O، گزارش، خروجی‌ها، CLI
├── tests/                  ۱۶۳ تست pytest + mypy سخت‌گیرانه
├── examples/               ۱۱ مدل JSON نمونه
├── benchmarks/             ۱۵ فایل بنچمارک مشترک (مدل + انتظار)
├── web/
│   ├── src/solver/         حل‌کنندهٔ TypeScript هم‌ارز (سختی مستقیم، بارها، حالت‌ها، پوش، مسیر محاسبه، CSV/DXF)
│   ├── src/model/          مثال‌ها و عملیات مدل (بارها، حالت‌ها، ترکیب‌ها، پیش‌تنظیم‌ها، پاک‌سازی JSON)
│   ├── src/ui/             بوم SVG، بازرس مدل، پنل بارها، پنل نتایج، مسیر محاسبه، گزارش، میان‌برها
│   ├── src/solver/*.test.ts  ۱۲۰ تست vitest
│   └── scripts/            اسکرین‌شات و آزمون تعاملی مرورگر (playwright-core)
├── docs/                   اعتبارسنجی، ورودی‌ها و محدوده‌ها، اسکرین‌شات‌ها
└── .github/workflows/      CI (پایتون + وب) و استقرار Pages
```

## محدودیت‌ها

- تحلیل **خطی–الاستیک** است: اثر درجه دوم (P-Δ)، جابه‌جایی بزرگ، رفتار غیرخطی مصالح، رهاسازی زمان‌مند و تحلیل دینامیکی پشتیبانی نمی‌شود.
- تغییرشکل برشی و اثر پیچش لحاظ نمی‌شود (تیر اویلر–برنولی).
- بار گسترده به‌صورت **خطی** (یکنواخت، ذوزنقه‌ای یا جزئی روی بازه) پشتیبانی می‌شود؛ توابع بار دلخواه غیرخطی وارد نیست.
- تکیه‌گاه‌ها در صفحهٔ دوبعدی تعریف می‌شوند: مهار مستقل `ux`، `uy`، `rz`، چرخش محورهای محلی و نشست اجباری؛ تکیه‌گاه فنری و سه‌بعدی پشتیبانی نمی‌شود.
- ترکیب‌ها خطی‌اند و اثر مرتبهٔ دوم یا ضریب رفتار در آن‌ها لحاظ نمی‌شود؛ ده قالب پیش‌فرض بسط‌یافته برای حالت‌های `D/L/W/E` بر پایهٔ مبحث نهم مقررات ملی ساختمان (ویرایش پنجم، جدول ۹-۷-۱) هستند و ضرایب آن‌ها قابل ویرایش است. **ساده‌شدهٔ جدول ۹-۷-۱ برای حالت‌های D، L، W و E؛ بارهای Lr، S و R پوشش داده نمی‌شوند.** فهرست کامل با ضرایب دقیق و تطبیق با جدول در [`docs/load-combinations.md`](docs/load-combinations.md) آمده است.
- عضوی که یک‌سر یا دو‌سر مفصل است و بار جانبی می‌گیرد باید شرایط پایداری آن در مدل تأمین شود.
- اپ وب برای **آموزش، مقایسه و ارائهٔ مهندسی** است و جایگزین نرم‌افزار طراحی یا تأییدیهٔ مهندس دارای صلاحیت نیست.

## مجوز

[MIT](LICENSE) © 2026 Amir Ahmad
