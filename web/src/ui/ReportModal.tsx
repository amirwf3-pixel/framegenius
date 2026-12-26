import { useEffect } from 'react';
import { fmt, fmtInt } from '../lib/format';
import type { AnalysisResult, FModel } from '../solver/types';
import { IconClose, IconPrint, Logo } from './Icons';

interface ReportModalProps {
  model: FModel;
  result: AnalysisResult | null;
  error: string | null;
  svgMarkup: string | null;
  onClose: () => void;
}

function persianDate(): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date());
  } catch {
    return '';
  }
}

export function ReportModal({ model, result, error, svgMarkup, onClose }: ReportModalProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const reactions = result ? result.nodes.filter((n) => n.restrained[0] || n.restrained[1] || n.restrained[2]) : [];

  return (
    <div className="report-overlay" role="dialog" aria-modal="true" aria-label="گزارش تحلیل">
      <div className="report-toolbar no-print">
        <span className="report-toolbar-title">پیش‌نمایش گزارش تحلیل</span>
        <div className="report-toolbar-actions">
          <button type="button" className="btn primary" onClick={() => window.print()}>
            <IconPrint size={16} />
            <span>چاپ یا ذخیرهٔ PDF</span>
          </button>
          <button type="button" className="btn ghost" onClick={onClose}>
            <IconClose size={16} />
            <span>بستن</span>
          </button>
        </div>
      </div>

      <article className="report-sheet">
        <header className="sheet-head">
          <div className="sheet-brand">
            <Logo size={36} />
            <div>
              <div className="sheet-brand-name">FrameGenius</div>
              <div className="sheet-brand-sub">میزکار تحلیل قاب و خرپای دوبعدی · روش سختی مستقیم</div>
            </div>
          </div>
          <div className="sheet-date">{persianDate()}</div>
        </header>

        <h1 className="sheet-title">{model.name || 'مدل بدون عنوان'}</h1>
        {model.description ? <p className="sheet-desc">{model.description}</p> : null}

        {svgMarkup ? <div className="sheet-figure" dangerouslySetInnerHTML={{ __html: svgMarkup }} /> : null}

        {error ? (
          <div className="sheet-error">تحلیل انجام نشد: {error}</div>
        ) : result ? (
          <>
            <section className="sheet-section">
              <h2>خلاصهٔ نتایج</h2>
              <div className="sheet-kpis">
                <div>
                  <span>بیشینهٔ تغییرمکان</span>
                  <strong dir="ltr">{fmt(result.maxDisplacement * 1000, 2)} mm</strong>
                </div>
                <div>
                  <span>بیشینهٔ لنگر خمشی</span>
                  <strong dir="ltr">{fmt(result.maxMoment, 2)} kN·m</strong>
                </div>
                <div>
                  <span>بیشینهٔ برش</span>
                  <strong dir="ltr">{fmt(result.maxShear, 2)} kN</strong>
                </div>
                <div>
                  <span>بیشینهٔ محوری</span>
                  <strong dir="ltr">{fmt(result.maxAxial, 2)} kN</strong>
                </div>
              </div>
              <p className={`sheet-eq ${result.equilibrium.ok ? 'is-ok' : 'is-warn'}`}>
                {result.equilibrium.ok ? 'تعادل کلی سازه برقرار است' : 'هشدار: عدم تعادل در نیروهای خارجی'} —
                <span dir="ltr">
                  {' '}
                  ΣFx = {fmt(result.equilibrium.sumFx, 6)} kN · ΣFy = {fmt(result.equilibrium.sumFy, 6)} kN · ΣM ={' '}
                  {fmt(result.equilibrium.sumMz, 6)} kN·m
                </span>
              </p>
              <p className="sheet-meta">
                تعداد گره‌ها: {fmtInt(model.nodes.length)} · تعداد اعضا: {fmtInt(model.elements.length)} · درجات آزادی:{' '}
                {fmtInt(model.nodes.length * 3)} · تعداد ایستگاه‌های نمودار در هر عضو: {fmtInt(result.members[0]?.stations.length ?? 0)}
              </p>
            </section>

            <section className="sheet-section">
              <h2>واکنش‌های تکیه‌گاهی</h2>
              {reactions.length === 0 ? (
                <p className="sheet-muted">تکیه‌گاهی تعریف نشده است.</p>
              ) : (
                <table className="sheet-table">
                  <thead>
                    <tr>
                      <th>گره</th>
                      <th>Rx [kN]</th>
                      <th>Ry [kN]</th>
                      <th>Mz [kN·m]</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reactions.map((r) => (
                      <tr key={r.node}>
                        <td>{fmtInt(r.node)}</td>
                        <td dir="ltr">{fmt(r.rx, 3)}</td>
                        <td dir="ltr">{fmt(r.ry, 3)}</td>
                        <td dir="ltr">{fmt(r.rm, 3)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="sheet-section">
              <h2>تغییرمکان گره‌ها</h2>
              <table className="sheet-table">
                <thead>
                  <tr>
                    <th>گره</th>
                    <th>ux [mm]</th>
                    <th>uy [mm]</th>
                    <th>θ [mrad]</th>
                  </tr>
                </thead>
                <tbody>
                  {result.nodes.map((n) => (
                    <tr key={n.node}>
                      <td>{fmtInt(n.node)}</td>
                      <td dir="ltr">{fmt(n.ux * 1000, 3)}</td>
                      <td dir="ltr">{fmt(n.uy * 1000, 3)}</td>
                      <td dir="ltr">{fmt(n.rz * 1000, 3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="sheet-section">
              <h2>نیروهای انتهایی اعضا</h2>
              <table className="sheet-table">
                <thead>
                  <tr>
                    <th>عضو</th>
                    <th>نوع</th>
                    <th>L [m]</th>
                    <th>N ابتدا</th>
                    <th>V ابتدا</th>
                    <th>M ابتدا</th>
                    <th>N انتها</th>
                    <th>V انتها</th>
                    <th>M انتها</th>
                  </tr>
                </thead>
                <tbody>
                  {result.members.map((m) => (
                    <tr key={m.element}>
                      <td>{fmtInt(m.element)}</td>
                      <td>{m.kind === 'frame' ? 'قاب' : 'خرپا'}</td>
                      <td dir="ltr">{fmt(m.length, 2)}</td>
                      <td dir="ltr">{fmt(m.axialI, 2)}</td>
                      <td dir="ltr">{fmt(m.shearI, 2)}</td>
                      <td dir="ltr">{fmt(m.momentI, 2)}</td>
                      <td dir="ltr">{fmt(m.axialJ, 2)}</td>
                      <td dir="ltr">{fmt(m.shearJ, 2)}</td>
                      <td dir="ltr">{fmt(m.momentJ, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="sheet-muted">
                واحدها: نیرو kN، طول m، لنگر kN·m. قرارداد علامت: کشش محوری مثبت، لنگر خمشی افتادگی مثبت. روش حل:
                سختی مستقیم برای قاب و خرپای دوبعدی، رفتار خطی-الاستیک.
              </p>
            </section>
          </>
        ) : (
          <p className="sheet-muted">هنوز مدلی تحلیل نشده است.</p>
        )}

        <footer className="sheet-footer">
          <span>FrameGenius · نوشتهٔ امیر احمد</span>
          <span>github.com/amirwf3-pixel/framegenius</span>
        </footer>
      </article>
    </div>
  );
}
