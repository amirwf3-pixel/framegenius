import { useEffect } from 'react';
import { equilibriumDisplay, fmt, fmtInt, fmtTol, NUM_DECIMALS, resultTolerance } from '../lib/format';
import { formatFactor } from '../solver/analyze';
import type { AnalysisResult, Envelope, Extreme, FModel, FullAnalysis, Range } from '../solver/types';
import { CombinationName, SourceList } from './CombinationName';
import { IconClose, IconPrint, Logo } from './Icons';
import { ReportInputData } from './ReportInputData';

export interface ReportFigureMeta {
  chartType: string;
  unit: string;
  loadCase: string;
  deformed: boolean;
  deformationScale: number | null;
}

interface ReportModalProps {
  model: FModel;
  full: FullAnalysis | null;
  result: AnalysisResult | null;
  envelope: Envelope | null;
  viewSource: string;
  error: string | null;
  svgMarkup: string | null;
  figureMeta: ReportFigureMeta | null;
  onClose: () => void;
}

function persianDate(date: Date): string {
  const options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'long', day: 'numeric' };
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', options).format(date);
  } catch {
    return new Intl.DateTimeFormat('fa-IR', options).format(date);
  }
}

function loc(e: Extreme): string {
  if (e.element !== null) return `عضو ${fmtInt(e.element)}${e.x !== null ? ` در x=${fmt(e.x, NUM_DECIMALS.coord)} m` : ''}`;
  if (e.node !== null) return `گرهٔ ${fmtInt(e.node)}`;
  return '—';
}

function criticalExtreme(range: Range): Extreme {
  return Math.abs(range.min.value) > Math.abs(range.max.value) ? range.min : range.max;
}

function rangeRow(label: string, unit: string, range: Range, digits = 2, tol = 0) {
  return (
    <tr key={label}>
      <td>{label}</td>
      <td dir="ltr">{fmtTol(range.max.value, digits, tol)}</td>
      <td>{loc(range.max)}</td>
      <td dir="ltr">{range.max.case}</td>
      <td dir="ltr">{fmtTol(range.min.value, digits, tol)}</td>
      <td>{loc(range.min)}</td>
      <td dir="ltr">{range.min.case}</td>
      <td dir="ltr">{unit}</td>
    </tr>
  );
}

export function ReportModal({ model, full, result, envelope, viewSource, error, svgMarkup, figureMeta, onClose }: ReportModalProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const env = full?.envelope ?? envelope;
  const isEnvelope = viewSource === 'envelope' && env !== null;
  const activeResult = isEnvelope ? null : result ?? full?.primary ?? null;
  const summary = isEnvelope && env ? env.summary : activeResult?.summary ?? null;
  const reactions = activeResult
    ? activeResult.nodes.filter((n) => n.restrained[0] || n.restrained[1] || n.restrained[2])
    : [];
  const sources = full?.results ?? [];
  const equilibrium = activeResult ? equilibriumDisplay(activeResult.equilibrium) : null;
  const envScale = Math.max(1, ...sources.map((cr) => cr.result.equilibrium.scale));
  const envTol = resultTolerance(envScale);
  const activeTol = resultTolerance(activeResult?.equilibrium.scale ?? envScale);
  const summaryTol = isEnvelope ? envTol : activeTol;
  const axialCrit = summary ? criticalExtreme(summary.axial) : null;
  const axialLabel = axialCrit
    ? Math.abs(axialCrit.value) <= summaryTol.force
      ? 'صفر'
      : axialCrit.value < 0
        ? 'فشاری'
        : 'کششی'
    : '';
  const today = new Date();
  const allTruss = model.elements.length > 0 && model.elements.every((element) => element.type === 'truss');
  const singleSourceEnvelope = Boolean(env && full && full.cases.length === 1 && full.combinations.length === 0);
  const showMemberEnvelope = Boolean(env && !singleSourceEnvelope);
  const spanRows = singleSourceEnvelope && env
    ? env.members.flatMap((member) => {
        const extreme = member.momentMax;
        return extreme.value > 0 && extreme.x !== null && extreme.x > 1e-9 && extreme.x < member.length - 1e-9
          ? [{ element: member.element, extreme }]
          : [];
      })
    : [];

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
            <span className="sheet-brand-logo"><Logo size={36} /></span>
            <div>
              <div className="sheet-brand-name">FrameGenius</div>
              <div className="sheet-brand-sub">میزکار تحلیل قاب و خرپای دوبعدی · روش سختی مستقیم</div>
            </div>
          </div>
          <time className="sheet-date" dateTime={today.toISOString()}>{persianDate(today)}</time>
        </header>

        <h1 className="sheet-title">{model.name || 'مدل بدون عنوان'}</h1>
        {model.description ? <p className="sheet-desc">{model.description}</p> : null}

        <ReportInputData model={model} />

        {svgMarkup ? (
          <figure className="sheet-figure">
            <div className="sheet-figure-canvas" dangerouslySetInnerHTML={{ __html: svgMarkup }} />
            {figureMeta ? (
              <figcaption className="sheet-figure-caption">
                <span>نوع نمودار: {figureMeta.chartType}</span>
                <span>واحد: {figureMeta.unit}</span>
                <span>حالت بار: <span dir="ltr">{figureMeta.loadCase}</span></span>
                <span>
                  {figureMeta.deformed ? (
                    <>بزرگ‌نمایی شکل تغییریافته (خط‌چین): <span dir="ltr">×{fmt(figureMeta.deformationScale ?? 1, 0)}</span></>
                  ) : (
                    'شکل تغییریافته (خط‌چین): نمایش داده نشده است'
                  )}
                </span>
              </figcaption>
            ) : null}
          </figure>
        ) : null}

        {error ? (
          <div className="sheet-error">تحلیل انجام نشد: {error}</div>
        ) : activeResult || isEnvelope ? (
          <>
            <section className="sheet-section sheet-results-summary">
              <h2>خلاصهٔ نتایج {isEnvelope ? '(نمای پوش)' : `— ${activeResult?.loadCase ?? ''}`}</h2>
              {summary ? (
                <>
                  <div className="sheet-kpis">
                    <div>
                      <span>بیشینهٔ تغییرمکان</span>
                      <strong dir="ltr">{fmtTol(summary.displacement.value * 1000, NUM_DECIMALS.dispMm, summaryTol.disp * 1000)} mm</strong>
                      <small>{loc(summary.displacement)}</small>
                    </div>
                    <div>
                      <span>لنگر خمشی بحرانی</span>
                      <strong dir="ltr">{allTruss ? '—' : `${fmtTol(criticalExtreme(summary.moment).value, NUM_DECIMALS.moment, summaryTol.moment)} kN·m`}</strong>
                      <small>{allTruss ? 'مؤلفه در مدل خرپا اعمال نمی‌شود' : loc(criticalExtreme(summary.moment))}</small>
                    </div>
                    <div>
                      <span>برش بحرانی</span>
                      <strong dir="ltr">{allTruss ? '—' : `${fmtTol(criticalExtreme(summary.shear).value, NUM_DECIMALS.force, summaryTol.force)} kN`}</strong>
                      <small>{allTruss ? 'مؤلفه در مدل خرپا اعمال نمی‌شود' : loc(criticalExtreme(summary.shear))}</small>
                    </div>
                    <div>
                      <span>محوری بحرانی ({axialLabel})</span>
                      <strong dir="ltr">{fmtTol(criticalExtreme(summary.axial).value, NUM_DECIMALS.force, summaryTol.force)} kN</strong>
                      <small>{loc(criticalExtreme(summary.axial))}</small>
                    </div>
                  </div>
                  <div className="sheet-table-wrap"><table className="sheet-table">
                    <thead>
                      <tr>
                        <th>کمیت</th>
                        <th>بیشینه</th>
                        <th>موقعیت بیشینه</th>
                        <th>منبع</th>
                        <th>کمینه</th>
                        <th>موقعیت کمینه</th>
                        <th>منبع</th>
                        <th>واحد</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allTruss ? (
                        <tr><td>لنگر خمشی M</td><td colSpan={7}>—</td></tr>
                      ) : rangeRow('لنگر خمشی M', 'kN·m', summary.moment, NUM_DECIMALS.moment, summaryTol.moment)}
                      {allTruss ? (
                        <tr><td>برش V</td><td colSpan={7}>—</td></tr>
                      ) : rangeRow('برش V', 'kN', summary.shear, NUM_DECIMALS.force, summaryTol.force)}
                      {rangeRow('محوری N', 'kN', summary.axial, NUM_DECIMALS.force, summaryTol.force)}
                      {rangeRow('تغییرمکان افقی ux', 'mm', { max: { ...summary.ux.max, value: summary.ux.max.value * 1000 }, min: { ...summary.ux.min, value: summary.ux.min.value * 1000 } }, NUM_DECIMALS.dispMm, summaryTol.disp * 1000)}
                      {rangeRow('تغییرمکان عمودی uy', 'mm', { max: { ...summary.uy.max, value: summary.uy.max.value * 1000 }, min: { ...summary.uy.min, value: summary.uy.min.value * 1000 } }, NUM_DECIMALS.dispMm, summaryTol.disp * 1000)}
                      {rangeRow('دوران θ', 'mrad', { max: { ...summary.rz.max, value: summary.rz.max.value * 1000 }, min: { ...summary.rz.min, value: summary.rz.min.value * 1000 } }, NUM_DECIMALS.rotationMrad, summaryTol.rotation * 1000)}
                      {rangeRow('واکنش Rx', 'kN', summary.rx, NUM_DECIMALS.force, summaryTol.force)}
                      {rangeRow('واکنش Ry', 'kN', summary.ry, NUM_DECIMALS.force, summaryTol.force)}
                      {rangeRow('واکنش Mz', 'kN·m', summary.rm, NUM_DECIMALS.moment, summaryTol.moment)}
                    </tbody>
                  </table></div>
                </>
              ) : null}
              {activeResult && equilibrium ? (
                <p className={`sheet-eq ${equilibrium.ok ? 'is-ok' : 'is-warn'}`} data-equilibrium-ok={equilibrium.ok ? 'true' : 'false'}>
                  {equilibrium.ok ? 'تعادل کلی سازه برقرار است' : 'هشدار: عدم تعادل در نیروهای خارجی'} —
                  <span dir="ltr">
                    {' '}
                    ΣFx = {equilibrium.sumFx} kN · ΣFy = {equilibrium.sumFy} kN · ΣM = {equilibrium.sumMz} kN·m
                    {equilibrium.ok ? '' : ` · پسماند = ${equilibrium.residual}`}
                  </span>
                </p>
              ) : (
                <p className="sheet-muted">
                  پوش روی {fmtInt(env?.sources.length ?? 0)} منبع: <SourceList names={env?.sources ?? []} />
                </p>
              )}
              <p className="sheet-meta">
                تعداد گره‌ها: {fmtInt(model.nodes.length)} · تعداد اعضا: {fmtInt(model.elements.length)} · درجات آزادی:{' '}
                {fmtInt(model.nodes.length * 3)} · حالت‌های بار: {fmtInt(full?.cases.length ?? 1)} · ترکیب‌ها:{' '}
                {fmtInt(full?.combinations.length ?? 0)}
              </p>
            </section>

            {sources.length > 1 ? (
              <section className="sheet-section">
                <h2>حالت‌ها و ترکیب‌های بار</h2>
                <div className="sheet-table-wrap"><table className="sheet-table">
                  <thead>
                    <tr>
                      <th>منبع</th>
                      <th>نوع</th>
                      <th>ضرایب</th>
                      <th>δ max [mm]</th>
                      <th>M بحرانی [kN·m]</th>
                      <th>V بحرانی [kN]</th>
                      <th>N بحرانی [kN]</th>
                      <th>تعادل</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sources.map((cr) => {
                      const resTol = resultTolerance(cr.result.equilibrium.scale);
                      return (
                      <tr key={cr.name}>
                        <td className="sheet-source-cell"><CombinationName name={cr.name} /></td>
                        <td>{cr.kind === 'combination' ? 'ترکیب' : 'حالت'}</td>
                        <td dir="ltr">{cr.factors.map(([n, f]) => `${formatFactor(f)}${n}`).join(' + ')}</td>
                        <td dir="ltr">{fmtTol(cr.result.maxDisplacement * 1000, NUM_DECIMALS.dispMm, resTol.disp * 1000)}</td>
                        <td dir="ltr">{fmtTol(criticalExtreme(cr.result.summary.moment).value, NUM_DECIMALS.moment, resTol.moment)}</td>
                        <td dir="ltr">{fmtTol(criticalExtreme(cr.result.summary.shear).value, NUM_DECIMALS.force, resTol.force)}</td>
                        <td dir="ltr">{fmtTol(criticalExtreme(cr.result.summary.axial).value, NUM_DECIMALS.force, resTol.force)}</td>
                        <td>{cr.result.equilibrium.ok ? 'برقرار' : 'هشدار'}</td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table></div>
              </section>
            ) : null}

            {activeResult ? (
              <>
                <section className="sheet-section">
                  <h2>واکنش‌های تکیه‌گاهی</h2>
                  {reactions.length === 0 ? (
                    <p className="sheet-muted">تکیه‌گاهی تعریف نشده است.</p>
                  ) : (
                    <div className="sheet-table-wrap"><table className="sheet-table">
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
                            <td dir="ltr">{fmtTol(r.rx, NUM_DECIMALS.force, activeTol.force)}</td>
                            <td dir="ltr">{fmtTol(r.ry, NUM_DECIMALS.force, activeTol.force)}</td>
                            <td dir="ltr">{fmtTol(r.rm, NUM_DECIMALS.moment, activeTol.moment)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table></div>
                  )}
                </section>

                <section className="sheet-section">
                  <h2>تغییرمکان گره‌ها</h2>
                  <div className="sheet-table-wrap"><table className="sheet-table">
                    <thead>
                      <tr>
                        <th>گره</th>
                        <th>ux [mm]</th>
                        <th>uy [mm]</th>
                        <th>θ [mrad]</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeResult.nodes.map((n) => (
                        <tr key={n.node}>
                          <td>{fmtInt(n.node)}</td>
                          <td dir="ltr">{fmtTol(n.ux * 1000, NUM_DECIMALS.dispMm, activeTol.disp * 1000)}</td>
                          <td dir="ltr">{fmtTol(n.uy * 1000, NUM_DECIMALS.dispMm, activeTol.disp * 1000)}</td>
                          <td dir="ltr">{fmtTol(n.rz * 1000, NUM_DECIMALS.rotationMrad, activeTol.rotation * 1000)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table></div>
                </section>

                <section className="sheet-section">
                  <h2>نیروهای انتهایی اعضا</h2>
                  <div className="sheet-table-wrap"><table className="sheet-table">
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
                      {activeResult.members.map((m) => (
                        <tr key={m.element}>
                          <td>{fmtInt(m.element)}</td>
                          <td>{m.kind === 'frame' ? 'قاب' : 'خرپا'}</td>
                          <td dir="ltr">{fmt(m.length, NUM_DECIMALS.length)}</td>
                          <td dir="ltr">{fmtTol(m.axialI, NUM_DECIMALS.force, activeTol.force)}</td>
                          <td dir="ltr">{fmtTol(m.shearI, NUM_DECIMALS.force, activeTol.force)}</td>
                          <td dir="ltr">{fmtTol(m.momentI, NUM_DECIMALS.moment, activeTol.moment)}</td>
                          <td dir="ltr">{fmtTol(m.axialJ, NUM_DECIMALS.force, activeTol.force)}</td>
                          <td dir="ltr">{fmtTol(m.shearJ, NUM_DECIMALS.force, activeTol.force)}</td>
                          <td dir="ltr">{fmtTol(m.momentJ, NUM_DECIMALS.moment, activeTol.moment)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table></div>
                </section>
              </>
            ) : null}

            {singleSourceEnvelope ? (
              <section className="sheet-section sheet-span-moment">
                <h2>بیشینهٔ لنگر دهانه</h2>
                {spanRows.length > 0 ? (
                  <div className="sheet-table-wrap"><table className="sheet-table sheet-span-table">
                    <thead>
                      <tr><th>عضو</th><th>M max [kN·m]</th><th>x [m]</th><th>منبع</th></tr>
                    </thead>
                    <tbody>
                      {spanRows.map(({ element, extreme }) => (
                        <tr key={element}>
                          <td>{fmtInt(element)}</td>
                          <td dir="ltr">{fmtTol(extreme.value, NUM_DECIMALS.moment, envTol.moment)}</td>
                          <td dir="ltr">{fmt(extreme.x ?? 0, NUM_DECIMALS.coord)}</td>
                          <td dir="ltr">{extreme.case}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table></div>
                ) : (
                  <p className="sheet-muted">لنگر مثبت داخل دهانه یافت نشد.</p>
                )}
              </section>
            ) : null}

            {showMemberEnvelope ? (
              <section className="sheet-section sheet-member-envelope">
                <h2>پوش اعضا (حداکثر و حداقل)</h2>
                <div className="sheet-table-wrap"><table className="sheet-table">
                  <thead>
                    <tr>
                      <th>عضو</th>
                      <th>M max [kN·m]</th>
                      <th>x [m]</th>
                      <th>منبع</th>
                      <th>M min [kN·m]</th>
                      <th>x [m]</th>
                      <th>منبع</th>
                      <th>V max</th>
                      <th>V min</th>
                      <th>N max</th>
                      <th>N min</th>
                    </tr>
                  </thead>
                  <tbody>
                    {env?.members.map((em) => (
                      <tr key={em.element}>
                        <td>{fmtInt(em.element)}</td>
                        <td dir="ltr">{fmtTol(em.momentMax.value, NUM_DECIMALS.moment, envTol.moment)}</td>
                        <td dir="ltr">{fmt(em.momentMax.x ?? 0, NUM_DECIMALS.coord)}</td>
                        <td dir="ltr">{em.momentMax.case}</td>
                        <td dir="ltr">{fmtTol(em.momentMin.value, NUM_DECIMALS.moment, envTol.moment)}</td>
                        <td dir="ltr">{fmt(em.momentMin.x ?? 0, NUM_DECIMALS.coord)}</td>
                        <td dir="ltr">{em.momentMin.case}</td>
                        <td dir="ltr">{fmtTol(em.shearMax.value, NUM_DECIMALS.force, envTol.force)}</td>
                        <td dir="ltr">{fmtTol(em.shearMin.value, NUM_DECIMALS.force, envTol.force)}</td>
                        <td dir="ltr">{fmtTol(em.axialMax.value, NUM_DECIMALS.force, envTol.force)}</td>
                        <td dir="ltr">{fmtTol(em.axialMin.value, NUM_DECIMALS.force, envTol.force)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              </section>
            ) : null}

            <p className="sheet-muted sheet-sign-convention">
              واحدها: نیرو kN، طول m، لنگر kN·m، تنش MPa، جابه‌جایی mm. قرارداد علامت: کشش محوری مثبت، لنگر خمشی
              افتادگی مثبت، برش مثبت با <span className="sheet-formula" dir="ltr">dM/dx = V</span>. روش حل: سختی مستقیم برای قاب و خرپای دوبعدی، رفتار خطی-الاستیک.
              ترکیب‌ها با جمع خطی نتایج حالت‌ها ساخته می‌شوند.
            </p>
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
