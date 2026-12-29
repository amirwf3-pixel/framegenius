import { Fragment, useState } from 'react';
import { equilibriumDisplay, fmt, fmtInt, fmtTol, NUM_DECIMALS, resultTolerance, type ResultTolerance } from '../lib/format';
import type { Selection } from '../model/modelUtils';
import type { AnalysisResult, Extreme, FModel, FullAnalysis, Range, Summary } from '../solver/types';
import type { ViewSource } from './CanvasView';
import { IconAlert, IconCheck, IconEnvelope } from './Icons';
import { CombinationName, SourceList } from './CombinationName';
import { TracePanel } from './TracePanel';

interface ResultsPanelProps {
  model: FModel;
  full: FullAnalysis | null;
  result: AnalysisResult | null;
  error: string | null;
  viewSource: string;
  sources: ViewSource[];
  onSelect: (selection: Selection) => void;
  selection: Selection;
  onViewSourceChange: (value: string) => void;
}

type SubTab = 'summary' | 'tables' | 'envelope' | 'trace';

function locationText(e: Extreme): string {
  if (e.element !== null) {
    return `عضو ${fmtInt(e.element)}${e.x !== null ? ` · x = ${fmt(e.x, NUM_DECIMALS.coord)} m` : ''}`;
  }
  if (e.node !== null) return `گرهٔ ${fmtInt(e.node)}`;
  return '—';
}

function Kpi({
  label,
  value,
  unit,
  tone,
  location,
  secondary,
  tag,
}: {
  label: string;
  value: string;
  unit?: string;
  tone: string;
  location: string;
  secondary?: string;
  tag?: string;
}) {
  return (
    <div className="kpi" style={{ '--kpi-tone': tone } as React.CSSProperties}>
      <span className="kpi-label">{label}</span>
      <span className="kpi-value" dir="ltr">
        {value}
        {unit ? <small>{unit}</small> : null}
      </span>
      {tag ? <span className="kpi-tag">{tag}</span> : null}
      <span className="kpi-loc">{location}</span>
      {secondary ? (
        <span className="kpi-sub" dir="ltr">
          {secondary}
        </span>
      ) : null}
    </div>
  );
}

function criticalExtreme(range: Range): Extreme {
  return Math.abs(range.min.value) > Math.abs(range.max.value) ? range.min : range.max;
}

function SummaryKpis({ summary, isEnvelope, tol, allTruss }: { summary: Summary; isEnvelope: boolean; tol: ResultTolerance; allTruss: boolean }) {
  const disp = summary.displacement;
  const moment = criticalExtreme(summary.moment);
  const shear = criticalExtreme(summary.shear);
  const axial = criticalExtreme(summary.axial);
  const momentOther = moment === summary.moment.min ? summary.moment.max : summary.moment.min;
  const shearOther = shear === summary.shear.min ? summary.shear.max : summary.shear.min;
  const axialOther = axial === summary.axial.min ? summary.axial.max : summary.axial.min;
  const axialTag = axial.value < 0 ? 'فشاری' : axial.value > 0 ? 'کششی' : 'صفر';
  return (
    <div className="kpi-grid">
      <Kpi
        label="بیشینهٔ تغییرمکان"
        value={fmtTol(disp.value * 1000, NUM_DECIMALS.dispMm, tol.disp * 1000)}
        unit="mm"
        tone="var(--accent)"
        location={`${locationText(disp)}${isEnvelope ? ` · ${disp.case}` : ''}`}
      />
      <Kpi
        label="لنگر خمشی"
        value={allTruss ? '—' : fmtTol(moment.value, NUM_DECIMALS.moment, tol.moment)}
        unit={allTruss ? undefined : 'kN·m'}
        tone="var(--moment)"
        location={allTruss ? 'مؤلفه در مدل خرپا اعمال نمی‌شود' : `${locationText(moment)}${isEnvelope ? ` · ${moment.case}` : ''}`}
        secondary={allTruss ? undefined : `${moment === summary.moment.min ? 'max' : 'min'}: ${fmtTol(momentOther.value, NUM_DECIMALS.moment, tol.moment)}`}
      />
      <Kpi
        label="نیروی برشی"
        value={allTruss ? '—' : fmtTol(shear.value, NUM_DECIMALS.force, tol.force)}
        unit={allTruss ? undefined : 'kN'}
        tone="var(--shear)"
        location={allTruss ? 'مؤلفه در مدل خرپا اعمال نمی‌شود' : `${locationText(shear)}${isEnvelope ? ` · ${shear.case}` : ''}`}
        secondary={allTruss ? undefined : `${shear === summary.shear.min ? 'max' : 'min'}: ${fmtTol(shearOther.value, NUM_DECIMALS.force, tol.force)}`}
      />
      <Kpi
        label="نیروی محوری"
        value={fmtTol(axial.value, NUM_DECIMALS.force, tol.force)}
        unit="kN"
        tone="var(--axial)"
        location={`${locationText(axial)}${isEnvelope ? ` · ${axial.case}` : ''}`}
        tag={axialTag}
        secondary={`${axial === summary.axial.min ? 'max' : 'min'}: ${fmtTol(axialOther.value, NUM_DECIMALS.force, tol.force)}`}
      />
    </div>
  );
}

export function ResultsPanel({
  model,
  full,
  result,
  error,
  viewSource,
  sources,
  onSelect,
  selection,
  onViewSourceChange,
}: ResultsPanelProps) {
  const [subTab, setSubTab] = useState<SubTab>('summary');

  if (error) return null;
  if (!full) return null;

  const env = full.envelope;
  const isEnvelope = viewSource === 'envelope';
  const activeSummary = isEnvelope ? env.summary : result?.summary ?? full.primary.summary;
  const activeResult = isEnvelope ? null : result ?? full.primary;
  const envScale = Math.max(1, ...full.results.map((cr) => cr.result.equilibrium.scale));
  const envTol = resultTolerance(envScale);
  const activeTol = resultTolerance(activeResult?.equilibrium.scale ?? envScale);
  const traceSource = isEnvelope
    ? (full.combinations[0]?.name ?? full.cases[0]?.name ?? 'D')
    : result?.loadCase ?? full.primary.loadCase;

  const reactions = activeResult
    ? activeResult.nodes.filter((n) => n.restrained[0] || n.restrained[1] || n.restrained[2])
    : [];
  const equilibrium = activeResult ? equilibriumDisplay(activeResult.equilibrium) : null;

  return (
    <>
      <div className="sub-tabs" role="tablist" aria-label="بخش‌های نتایج">
        <button type="button" role="tab" aria-selected={subTab === 'summary'} className={subTab === 'summary' ? 'is-active' : ''} onClick={() => setSubTab('summary')}>
          خلاصه
        </button>
        <button type="button" role="tab" aria-selected={subTab === 'tables'} className={subTab === 'tables' ? 'is-active' : ''} onClick={() => setSubTab('tables')}>
          جداول
        </button>
        <button type="button" role="tab" aria-selected={subTab === 'envelope'} className={subTab === 'envelope' ? 'is-active' : ''} onClick={() => setSubTab('envelope')}>
          پوش
        </button>
        <button type="button" role="tab" aria-selected={subTab === 'trace'} className={subTab === 'trace' ? 'is-active' : ''} onClick={() => setSubTab('trace')}>
          مسیر محاسبه
        </button>
      </div>

      {subTab === 'summary' ? (
        <>
          {isEnvelope ? (
            <div className="status-banner is-info">
              <span className="status-icon">
                <IconEnvelope size={15} />
              </span>
              <div>
                <div className="status-title">نمای پوش (حداکثر و حداقل)</div>
                <div className="status-sub">
                  روی {fmtInt(env.sources.length)} منبع: <SourceList names={env.sources} />
                </div>
              </div>
            </div>
          ) : activeResult && equilibrium ? (
            <div
              className={`status-banner ${equilibrium.ok ? 'is-ok' : 'is-warn'}`}
              data-equilibrium-ok={equilibrium.ok ? 'true' : 'false'}
            >
              <span className="status-icon">{equilibrium.ok ? <IconCheck size={15} /> : <IconAlert size={15} />}</span>
              <div>
                <div className="status-title">
                  {equilibrium.ok ? 'تعادل کلی سازه برقرار است' : 'هشدار: عدم تعادل در نیروهای خارجی'}
                </div>
                <div className="status-sub" dir="ltr">
                  ΣFx = {equilibrium.sumFx} · ΣFy = {equilibrium.sumFy} · ΣM = {equilibrium.sumMz}
                  {equilibrium.ok ? null : ` · پسماند = ${equilibrium.residual}`}
                </div>
              </div>
            </div>
          ) : null}

          <SummaryKpis
            summary={activeSummary}
            isEnvelope={isEnvelope}
            tol={isEnvelope ? envTol : activeTol}
            allTruss={model.elements.length > 0 && model.elements.every((element) => element.type === 'truss')}
          />

          <section className="group">
            <div className="group-head">
              <h3>واکنش‌های تکیه‌گاهی</h3>
              <span className="group-hint">{isEnvelope ? 'بازهٔ پوش · kN · kN·m' : 'kN · kN·m'}</span>
            </div>
            {isEnvelope ? (
              env.reactions.length === 0 ? (
                <p className="note">تکیه‌گاهی تعریف نشده است.</p>
              ) : (
                <div className="table-wrap envelope-reactions-wrap">
                  <table className="data-table compact envelope-reactions-table">
                    <thead>
                      <tr>
                        <th>گره</th>
                        <th>حالت</th>
                        <th>Rx [kN]</th>
                        <th>Ry [kN]</th>
                        <th>Mz [kN·m]</th>
                      </tr>
                    </thead>
                    <tbody>
                      {env.reactions.map((r) => (
                        <Fragment key={r.node}>
                          <tr data-row="max" onClick={() => onSelect({ kind: 'node', id: r.node })}>
                            <td rowSpan={2} className="envelope-node-cell">{fmtInt(r.node)}</td>
                            <td><span className="kind-badge is-case">بیشینه</span></td>
                            <td dir="ltr">{fmtTol(r.rxMax.value, NUM_DECIMALS.force, envTol.force)}</td>
                            <td dir="ltr">{fmtTol(r.ryMax.value, NUM_DECIMALS.force, envTol.force)}</td>
                            <td dir="ltr">{fmtTol(r.rmMax.value, NUM_DECIMALS.moment, envTol.moment)}</td>
                          </tr>
                          <tr data-row="min" onClick={() => onSelect({ kind: 'node', id: r.node })}>
                            <td><span className="kind-badge is-combination">کمینه</span></td>
                            <td dir="ltr">{fmtTol(r.rxMin.value, NUM_DECIMALS.force, envTol.force)}</td>
                            <td dir="ltr">{fmtTol(r.ryMin.value, NUM_DECIMALS.force, envTol.force)}</td>
                            <td dir="ltr">{fmtTol(r.rmMin.value, NUM_DECIMALS.moment, envTol.moment)}</td>
                          </tr>
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : reactions.length === 0 ? (
              <p className="note">تکیه‌گاهی تعریف نشده است.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>گره</th>
                      <th>Rx</th>
                      <th>Ry</th>
                      <th>Mz</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reactions.map((r) => (
                      <tr
                        key={r.node}
                        className={selection?.kind === 'node' && selection.id === r.node ? 'is-selected' : ''}
                        onClick={() => onSelect({ kind: 'node', id: r.node })}
                      >
                        <td>{fmtInt(r.node)}</td>
                        <td dir="ltr">{fmtTol(r.rx, NUM_DECIMALS.force, activeTol.force)}</td>
                        <td dir="ltr">{fmtTol(r.ry, NUM_DECIMALS.force, activeTol.force)}</td>
                        <td dir="ltr">{fmtTol(r.rm, NUM_DECIMALS.moment, activeTol.moment)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="group">
            <div className="group-head">
              <h3>حالت‌ها و ترکیب‌ها</h3>
              <span className="group-hint">برای تغییر نما کلیک کنید</span>
            </div>
            <div className="table-wrap source-table-wrap">
              <table className="data-table compact source-table">
                <thead>
                  <tr>
                    <th>منبع</th>
                    <th>نوع</th>
                    <th>
                      <span className="th-main">δ max</span>
                      <span className="th-unit">[mm]</span>
                    </th>
                    <th>
                      <span className="th-main">M بحرانی</span>
                      <span className="th-unit">[kN·m]</span>
                    </th>
                    <th>
                      <span className="th-main">V بحرانی</span>
                      <span className="th-unit">[kN]</span>
                    </th>
                    <th>
                      <span className="th-main">N بحرانی</span>
                      <span className="th-unit">[kN]</span>
                    </th>
                    <th>تعادل</th>
                  </tr>
                </thead>
                <tbody>
                  {sources.map((src) => {
                    const res = full.results.find((cr) => cr.name === src.name)?.result;
                    if (!res) return null;
                    const resTol = resultTolerance(res.equilibrium.scale);
                    return (
                      <tr
                        key={src.name}
                        className={viewSource === src.name ? 'is-selected' : ''}
                        onClick={() => onViewSourceChange(src.name)}
                      >
                        <td className="source-name-cell"><CombinationName name={src.name} /></td>
                        <td>
                          <span className={`kind-badge is-${src.kind}`}>{src.kind === 'combination' ? 'ترکیب' : 'حالت'}</span>
                        </td>
                        <td dir="ltr">{fmtTol(res.maxDisplacement * 1000, NUM_DECIMALS.dispMm, resTol.disp * 1000)}</td>
                        <td dir="ltr">{fmtTol(criticalExtreme(res.summary.moment).value, NUM_DECIMALS.moment, resTol.moment)}</td>
                        <td dir="ltr">{fmtTol(criticalExtreme(res.summary.shear).value, NUM_DECIMALS.force, resTol.force)}</td>
                        <td dir="ltr">{fmtTol(criticalExtreme(res.summary.axial).value, NUM_DECIMALS.force, resTol.force)}</td>
                        <td>{res.equilibrium.ok ? <IconCheck size={14} /> : <IconAlert size={14} />}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <button
              type="button"
              className={`wide-btn ${viewSource === 'envelope' ? 'is-active' : ''}`}
              onClick={() => onViewSourceChange('envelope')}
            >
              <IconEnvelope size={16} />
              <span>نمای پوش روی {fmtInt(env.sources.length)} منبع</span>
            </button>
          </section>

          <p className="note">
            روش حل: سختی مستقیم، خطی-الاستیک ({fmtInt(model.nodes.length * 3)} درجهٔ آزادی). قرارداد علامت: کشش محوری
            مثبت، لنگر خمشی افتادگی مثبت، برش مثبت با dM/dx = V.
          </p>
        </>
      ) : null}

      {subTab === 'tables' ? (
        <>
          {isEnvelope ? (
            <>
              <section className="group">
                <div className="group-head">
                  <h3>پوش تغییرمکان گره‌ها</h3>
                  <span className="group-hint">mm · mrad</span>
                </div>
                <div className="table-wrap">
                  <table className="data-table compact">
                    <thead>
                      <tr>
                        <th>گره</th>
                        <th>ux بیشینه</th>
                        <th>ux کمینه</th>
                        <th>uy بیشینه</th>
                        <th>uy کمینه</th>
                        <th>θ بیشینه</th>
                        <th>θ کمینه</th>
                      </tr>
                    </thead>
                    <tbody>
                      {env.nodes.map((n) => (
                        <tr key={n.node} onClick={() => onSelect({ kind: 'node', id: n.node })}>
                          <td>{fmtInt(n.node)}</td>
                          <td dir="ltr">{fmtTol(n.uxMax.value * 1000, NUM_DECIMALS.dispMm, envTol.disp * 1000)}</td>
                          <td dir="ltr">{fmtTol(n.uxMin.value * 1000, NUM_DECIMALS.dispMm, envTol.disp * 1000)}</td>
                          <td dir="ltr">{fmtTol(n.uyMax.value * 1000, NUM_DECIMALS.dispMm, envTol.disp * 1000)}</td>
                          <td dir="ltr">{fmtTol(n.uyMin.value * 1000, NUM_DECIMALS.dispMm, envTol.disp * 1000)}</td>
                          <td dir="ltr">{fmtTol(n.rzMax.value * 1000, NUM_DECIMALS.rotationMrad, envTol.rotation * 1000)}</td>
                          <td dir="ltr">{fmtTol(n.rzMin.value * 1000, NUM_DECIMALS.rotationMrad, envTol.rotation * 1000)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="group">
                <div className="group-head">
                  <h3>پوش نیروهای اعضا</h3>
                  <span className="group-hint">kN · kN·m</span>
                </div>
                <div className="table-wrap">
                  <table className="data-table compact">
                    <thead>
                      <tr>
                        <th>عضو</th>
                        <th>M بیشینه</th>
                        <th>x [m]</th>
                        <th>منبع</th>
                        <th>M کمینه</th>
                        <th>x [m]</th>
                        <th>منبع</th>
                      </tr>
                    </thead>
                    <tbody>
                      {env.members.map((em) => (
                        <tr key={em.element} onClick={() => onSelect({ kind: 'element', id: em.element })}>
                          <td>{fmtInt(em.element)}</td>
                          <td dir="ltr">{fmtTol(em.momentMax.value, NUM_DECIMALS.moment, envTol.moment)}</td>
                          <td dir="ltr">{fmt(em.momentMax.x ?? 0, NUM_DECIMALS.coord)}</td>
                          <td dir="ltr">{em.momentMax.case}</td>
                          <td dir="ltr">{fmtTol(em.momentMin.value, NUM_DECIMALS.moment, envTol.moment)}</td>
                          <td dir="ltr">{fmt(em.momentMin.x ?? 0, NUM_DECIMALS.coord)}</td>
                          <td dir="ltr">{em.momentMin.case}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : activeResult ? (
            <>
              <section className="group">
                <div className="group-head">
                  <h3>تغییرمکان گره‌ها</h3>
                  <span className="group-hint">mm · mrad</span>
                </div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>گره</th>
                        <th>ux</th>
                        <th>uy</th>
                        <th>θ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeResult.nodes.map((n) => (
                        <tr
                          key={n.node}
                          className={selection?.kind === 'node' && selection.id === n.node ? 'is-selected' : ''}
                          onClick={() => onSelect({ kind: 'node', id: n.node })}
                        >
                          <td>{fmtInt(n.node)}</td>
                          <td dir="ltr">{fmtTol(n.ux * 1000, NUM_DECIMALS.dispMm, activeTol.disp * 1000)}</td>
                          <td dir="ltr">{fmtTol(n.uy * 1000, NUM_DECIMALS.dispMm, activeTol.disp * 1000)}</td>
                          <td dir="ltr">{fmtTol(n.rz * 1000, NUM_DECIMALS.rotationMrad, activeTol.rotation * 1000)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="group">
                <div className="group-head">
                  <h3>نیروهای انتهایی اعضا</h3>
                  <span className="group-hint">kN · kN·m</span>
                </div>
                <div className="table-wrap">
                  <table className="data-table compact">
                    <thead>
                      <tr>
                        <th>عضو</th>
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
                        <tr
                          key={m.element}
                          className={selection?.kind === 'element' && selection.id === m.element ? 'is-selected' : ''}
                          onClick={() => onSelect({ kind: 'element', id: m.element })}
                        >
                          <td>{fmtInt(m.element)}</td>
                          <td dir="ltr">{fmtTol(m.axialI, NUM_DECIMALS.force, activeTol.force)}</td>
                          <td dir="ltr">{fmtTol(m.shearI, NUM_DECIMALS.force, activeTol.force)}</td>
                          <td dir="ltr">{fmtTol(m.momentI, NUM_DECIMALS.moment, activeTol.moment)}</td>
                          <td dir="ltr">{fmtTol(m.axialJ, NUM_DECIMALS.force, activeTol.force)}</td>
                          <td dir="ltr">{fmtTol(m.shearJ, NUM_DECIMALS.force, activeTol.force)}</td>
                          <td dir="ltr">{fmtTol(m.momentJ, NUM_DECIMALS.moment, activeTol.moment)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="group">
                <div className="group-head">
                  <h3>ایستگاه‌های عضو</h3>
                  <span className="group-hint">
                    {selection?.kind === 'element' ? `عضو ${fmtInt(selection.id)}` : 'یک عضو را انتخاب کنید'}
                  </span>
                </div>
                {selection?.kind === 'element' ? (
                  (() => {
                    const member = activeResult.members.find((m) => m.element === selection.id);
                    if (!member) return <p className="note">عضو انتخاب‌شده در این نما وجود ندارد.</p>;
                    return (
                      <div className="table-wrap table-tall">
                        <table className="data-table compact">
                          <thead>
                            <tr>
                              <th>x [m]</th>
                              <th>N [kN]</th>
                              <th>V [kN]</th>
                              <th>M [kN·m]</th>
                            </tr>
                          </thead>
                          <tbody>
                            {member.stations.map((s, i) => (
                              <tr key={i}>
                                <td dir="ltr">{fmt(s.x, NUM_DECIMALS.coord)}</td>
                                <td dir="ltr">{fmtTol(s.axial, NUM_DECIMALS.force, activeTol.force)}</td>
                                <td dir="ltr">{fmtTol(s.shear, NUM_DECIMALS.force, activeTol.force)}</td>
                                <td dir="ltr">{fmtTol(s.moment, NUM_DECIMALS.moment, activeTol.moment)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()
                ) : (
                  <p className="note">برای مشاهدهٔ جدول N، V و M در طول عضو، آن را روی صفحه یا از جدول بالا انتخاب کنید.</p>
                )}
              </section>
            </>
          ) : null}
        </>
      ) : null}

      {subTab === 'envelope' ? (
        <>
          <div className="status-banner is-info">
            <span className="status-icon">
              <IconEnvelope size={15} />
            </span>
            <div>
              <div className="status-title">پوش نتایج</div>
              <div className="status-sub">
                منابع: <SourceList names={env.sources} /> — {full.combinations.length > 0 ? 'ترکیب‌های بار' : 'حالت‌های بار'}
              </div>
            </div>
          </div>
          <section className="group">
            <div className="group-head">
              <h3>حداکثر و حداقل‌های پوش</h3>
              <span className="group-hint">با منبع حاکم</span>
            </div>
            <div className="table-wrap">
              <table className="data-table compact">
                <thead>
                  <tr>
                    <th>کمیت</th>
                    <th>بیشینه</th>
                    <th>موقعیت</th>
                    <th>منبع</th>
                    <th>کمینه</th>
                    <th>موقعیت</th>
                    <th>منبع</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ['لنگر M [kN·m]', env.summary.moment, NUM_DECIMALS.moment, 'moment', 1],
                      ['برش V [kN]', env.summary.shear, NUM_DECIMALS.force, 'force', 1],
                      ['محوری N [kN]', env.summary.axial, NUM_DECIMALS.force, 'force', 1],
                      ['ux [mm]', env.summary.ux, NUM_DECIMALS.dispMm, 'disp', 1000],
                      ['uy [mm]', env.summary.uy, NUM_DECIMALS.dispMm, 'disp', 1000],
                      ['θ [mrad]', env.summary.rz, NUM_DECIMALS.rotationMrad, 'rotation', 1000],
                      ['Rx [kN]', env.summary.rx, NUM_DECIMALS.force, 'force', 1],
                      ['Ry [kN]', env.summary.ry, NUM_DECIMALS.force, 'force', 1],
                      ['Mz [kN·m]', env.summary.rm, NUM_DECIMALS.moment, 'moment', 1],
                    ] as Array<[string, Range, number, keyof ResultTolerance, number]>
                  ).map(([label, range, digits, kind, factor]) => (
                    <tr key={label}>
                      <td>{label}</td>
                      <td dir="ltr">{fmtTol(range.max.value * factor, digits, envTol[kind] * factor)}</td>
                      <td className="loc-cell">{locationText(range.max)}</td>
                      <td dir="ltr">{range.max.case}</td>
                      <td dir="ltr">{fmtTol(range.min.value * factor, digits, envTol[kind] * factor)}</td>
                      <td className="loc-cell">{locationText(range.min)}</td>
                      <td dir="ltr">{range.min.case}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="note">
              بیشینهٔ تغییرمکان: {fmtTol(env.summary.displacement.value * 1000, NUM_DECIMALS.dispMm, envTol.disp * 1000)} mm در{' '}
              {locationText(env.summary.displacement)} (منبع {env.summary.displacement.case}).
            </p>
          </section>
          <section className="group">
            <div className="group-head">
              <h3>پوش اعضا</h3>
              <span className="group-hint">M · V · N</span>
            </div>
            <div className="table-wrap">
              <table className="data-table compact">
                <thead>
                  <tr>
                    <th>عضو</th>
                    <th>M بیشینه</th>
                    <th>M کمینه</th>
                    <th>V بیشینه</th>
                    <th>V کمینه</th>
                    <th>N بیشینه</th>
                    <th>N کمینه</th>
                  </tr>
                </thead>
                <tbody>
                  {env.members.map((em) => (
                    <tr
                      key={em.element}
                      className={selection?.kind === 'element' && selection.id === em.element ? 'is-selected' : ''}
                      onClick={() => onSelect({ kind: 'element', id: em.element })}
                    >
                      <td>{fmtInt(em.element)}</td>
                      <td dir="ltr">{fmtTol(em.momentMax.value, NUM_DECIMALS.moment, envTol.moment)}</td>
                      <td dir="ltr">{fmtTol(em.momentMin.value, NUM_DECIMALS.moment, envTol.moment)}</td>
                      <td dir="ltr">{fmtTol(em.shearMax.value, NUM_DECIMALS.force, envTol.force)}</td>
                      <td dir="ltr">{fmtTol(em.shearMin.value, NUM_DECIMALS.force, envTol.force)}</td>
                      <td dir="ltr">{fmtTol(em.axialMax.value, NUM_DECIMALS.force, envTol.force)}</td>
                      <td dir="ltr">{fmtTol(em.axialMin.value, NUM_DECIMALS.force, envTol.force)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}

      {subTab === 'trace' ? <TracePanel model={model} source={traceSource} /> : null}
    </>
  );
}
