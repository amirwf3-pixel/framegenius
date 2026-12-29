# راستی‌آزمایی مستقل قاب پرتال با PyNiteFEA

اسکریپت [`pynite_portal.py`](pynite_portal.py) مدل `examples/portal-frame.json` را با PyNiteFEA **3.4.0** مستقل حل می‌کند و نتایج را با هستهٔ FrameGenius مقایسه می‌کند. PyNite فقط در این محیطِ راستی‌آزمایی نصب می‌شود و وابستگی اجرایی FrameGenius یا برنامهٔ وب نیست.

## مدل و فرض‌ها

- قاب دوبعدی با ارتفاع ستون `H=4 m`، دهانهٔ تیر `L=6 m` و پایه‌های گیردار در گره‌های ۱ و ۴.
- بار گستردهٔ یکنواخت `w=20 kN/m` روی عضو ۲ و نیروی افقی `P=30 kN` در گره ۲.
- مقطع مستطیلی `300×600 mm`؛ بنابراین `A=0.18 m²` و `I=0.30×0.60³/12=0.0054 m⁴`.
- `E=4.7√30 MPa = 25.742960… GPa` (مقدار دقیق همان ورودی نمونه).
- تحلیل خطی و تیر اویلر–برنولی بدون تغییرشکل برشی. در API سه‌بعدی PyNite، درجات آزادی خارج از صفحه در همهٔ گره‌ها مهار شده‌اند.
- `δmax` بزرگ‌ترین **اندازهٔ بردار جابه‌جایی** در طول اعضا است، نه فقط مؤلفهٔ قائم.

## اجرا

از ریشهٔ مخزن:

```bash
python -m venv /tmp/framegenius-pynite
/tmp/framegenius-pynite/bin/python -m pip install -r docs/verification/requirements.txt
PYTHONPATH=src /tmp/framegenius-pynite/bin/python docs/verification/pynite_portal.py
```

برای ذخیرهٔ مقادیر با دقت کامل:

```bash
PYTHONPATH=src /tmp/framegenius-pynite/bin/python docs/verification/pynite_portal.py \
  --json docs/verification/portal-pynite-results.json
```

## مقایسهٔ نتایج

اختلاف به‌صورت `FrameGenius − PyNite` است. اعداد جدول با شش رقم اعشار نمایش داده شده‌اند؛ اختلاف‌های بسیار کوچک به صورت علمی نوشته شده‌اند.

| کمیت | FrameGenius | PyNite | اختلاف |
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

این نتایج با مقادیر مرجع گرد‌شدهٔ درخواست‌شده (`Rx1=1.64`، `Ry1=52.02`، `M1=14.23`، `Rx4=-31.64`، `Ry4=67.98`، `M4=57.90`، `δmax=1.39 mm` و `Mspan=46.86 kN·m` در `x=2.601 m`) سازگارند.[^sign]

مکان بیشینهٔ جابه‌جایی نیز `x=2.729033 m` در FrameGenius و `x=2.729029 m` در PyNite است.

[^sign]: برای عضو ۲، `Mspan_PyNite,FG = −Mspan_PyNite,raw`؛ مقدار خام `−46.858474970` به `+46.858474970 kN·m` تبدیل و اختلاف تبدیل‌شده `0` می‌شود. مقدار خام در JSON نگهداری شده است.

فایل [`portal-pynite-results.json`](portal-pynite-results.json) مقادیر کاملِ خروجی این اجرا را نگه می‌دارد.
