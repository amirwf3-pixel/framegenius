import { useMemo } from 'react';
import { fmt, fmtInt, fmtSci } from '../lib/format';
import { AnalysisError, calculationTrace, formatFactor } from '../solver/analyze';
import type { FModel, Trace } from '../solver/types';
import { IconAlert, IconCheck } from './Icons';

interface TracePanelProps {
  model: FModel;
  source: string;
}

function MatrixTable({
  title,
  labels,
  rows,
  rowLabels,
  open,
  note,
}: {
  title: string;
  labels: string[];
  rows: number[][];
  rowLabels?: string[];
  open?: boolean;
  note?: string;
}) {
  return (
    <details className="trace-block" open={open}>
      <summary>
        <span>{title}</span>
        <span className="trace-dim" dir="ltr">
          {fmtInt(rows.length)}×{fmtInt(rows[0]?.length ?? 0)}
        </span>
      </summary>
      {note ? <p className="note">{note}</p> : null}
      <div className="matrix-wrap">
        <table className="matrix-table">
          <thead>
            <tr>
              <th className="matrix-corner" />
              {labels.map((label, i) => (
                <th key={i} dir="ltr">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                <th dir="ltr">{rowLabels?.[r] ?? labels[r] ?? r + 1}</th>
                {row.map((v, c) => (
                  <td key={c} dir="ltr" className={Math.abs(v) < 1e-12 ? 'is-zero' : ''}>
                    {fmtSci(v, 2)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function VectorTable({
  title,
  labels,
  values,
  open,
  note,
}: {
  title: string;
  labels: string[];
  values: number[];
  open?: boolean;
  note?: string;
}) {
  return (
    <details className="trace-block" open={open}>
      <summary>
        <span>{title}</span>
        <span className="trace-dim" dir="ltr">
          {fmtInt(values.length)}
        </span>
      </summary>
      {note ? <p className="note">{note}</p> : null}
      <div className="matrix-wrap">
        <table className="matrix-table vector-table">
          <thead>
            <tr>
              <th>درجهٔ آزادی</th>
              <th>مقدار</th>
            </tr>
          </thead>
          <tbody>
            {values.map((v, i) => (
              <tr key={i}>
                <th dir="ltr">{labels[i] ?? i + 1}</th>
                <td dir="ltr" className={Math.abs(v) < 1e-12 ? 'is-zero' : ''}>
                  {fmtSci(v, 3)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function TracePanel({ model, source }: TracePanelProps) {
  const { trace, error } = useMemo<{ trace: Trace | null; error: string | null }>(() => {
    try {
      return { trace: calculationTrace(model, source, 33, 12), error: null };
    } catch (err) {
      return { trace: null, error: err instanceof AnalysisError || err instanceof Error ? err.message : 'خطای نامشخص' };
    }
  }, [model, source]);

  if (error) {
    return (
      <div className="error-card" role="alert">
        <div className="error-head">
          <IconAlert size={18} />
          <span>مسیر محاسبه در دسترس نیست</span>
        </div>
        <p>{error}</p>
      </div>
    );
  }
  if (!trace) return null;

  const activeLabels = trace.activeDofs.map((dof) => trace.dofLabels[dof]);
  const restrainedLabels = trace.restrainedDofs.map((dof) => trace.dofLabels[dof]);
  const eq = trace.equilibrium;

  return (
    <>
      <div className="trace-head">
        <div className="trace-title">
          <span className="trace-source" dir="ltr">
            {trace.source}
          </span>
          <span className={`kind-badge is-${trace.kind}`}>{trace.kind === 'combination' ? 'ترکیب بار' : 'حالت بار'}</span>
        </div>
        {trace.kind === 'combination' ? (
          <div className="trace-factors" dir="ltr">
            {trace.factors.map(([name, f]) => `${formatFactor(f)}${name}`).join(' + ')}
          </div>
        ) : null}
      </div>

      <div className={`status-banner ${eq.ok ? 'is-ok' : 'is-warn'}`}>
        <span className="status-icon">{eq.ok ? <IconCheck size={15} /> : <IconAlert size={15} />}</span>
        <div>
          <div className="status-title">{eq.ok ? 'تعادل کلی سازه برقرار است' : 'عدم تعادل در نیروهای خارجی'}</div>
          <div className="status-sub" dir="ltr">
            ΣFx = {fmt(eq.sumFx, 6)} · ΣFy = {fmt(eq.sumFy, 6)} · ΣM = {fmt(eq.sumMz, 6)}
          </div>
        </div>
      </div>

      <div className="trace-stats">
        <div>
          <span className="readout-label">درجات آزادی کل</span>
          <span className="readout-value">{fmtInt(trace.ndof)}</span>
        </div>
        <div>
          <span className="readout-label">درجات فعال</span>
          <span className="readout-value">{fmtInt(trace.activeDofs.length)}</span>
        </div>
        <div>
          <span className="readout-label">مهارشده</span>
          <span className="readout-value">{fmtInt(trace.restrainedDofs.length)}</span>
        </div>
        <div>
          <span className="readout-label">غیرفعال</span>
          <span className="readout-value">{fmtInt(trace.inactiveDofs.length)}</span>
        </div>
        <div>
          <span className="readout-label">درشت‌نمایی K</span>
          <span className="readout-value" dir="ltr">
            {fmtSci(trace.KStats.maxAbs, 2)}
          </span>
        </div>
        <div>
          <span className="readout-label">قطر K (کمینه/بیشینه)</span>
          <span className="readout-value" dir="ltr">
            {fmtSci(trace.KStats.minDiag, 2)} / {fmtSci(trace.KStats.maxDiag, 2)}
          </span>
        </div>
      </div>

      {trace.notes.length > 0 ? (
        <div className="trace-notes">
          {trace.notes.map((note, i) => (
            <p key={i} className="note">
              {note}
            </p>
          ))}
        </div>
      ) : null}

      <section className="group">
        <div className="group-head">
          <h3>گام ۱ — دستگاه معادلات</h3>
          <span className="group-hint">K·d = F</span>
        </div>
        <p className="note">
          ماتریس سختی سراسری از جمع ماتریس‌های محلی دوران‌یافتهٔ اعضا ساخته می‌شود؛ بارهای گسترده و متمرکز عضو به بار
          گرهی معادل تبدیل و به بردار F اضافه می‌شوند. درجات آزادی مهارشده حذف و نشست‌ها به سمت راست منتقل می‌شوند.
        </p>
        {trace.truncated ? (
          <p className="note">
            مدل بزرگ‌تر از حد نمایش ({fmtInt(trace.matrixLimit)} درجهٔ آزادی) است؛ ماتریس‌ها خلاصه شده‌اند. تعداد غیرصفرهای
            K: {fmtInt(trace.KStats.nonzeros)} از {fmtInt(trace.KStats.size * trace.KStats.size)}.
          </p>
        ) : (
          <>
            {trace.K && trace.F ? (
              <>
                <MatrixTable title="ماتریس سختی سراسری K" labels={trace.dofLabels} rows={trace.K} open />
                <VectorTable title="بردار بار گرهی معادل F" labels={trace.dofLabels} values={trace.F} open />
              </>
            ) : null}
            {trace.KReduced && trace.FReduced ? (
              <>
                <MatrixTable
                  title="ماتریس کاهش‌یافته K_ff"
                  labels={activeLabels}
                  rows={trace.KReduced}
                  note={`درجات آزادی فعال: ${activeLabels.join('، ')}`}
                />
                <VectorTable title="بردار بار کاهش‌یافته F_f" labels={activeLabels} values={trace.FReduced} />
              </>
            ) : null}
          </>
        )}
      </section>

      <section className="group">
        <div className="group-head">
          <h3>گام ۲ — حل دستگاه</h3>
          <span className="group-hint">تجزیهٔ LU با محوربندی جزئی</span>
        </div>
        {trace.truncated ? (
          <p className="note">حل کامل انجام شده است؛ بردارهای پاسخ برای مدل بزرگ نمایش داده نمی‌شوند.</p>
        ) : (
          <>
            {trace.dReduced ? <VectorTable title="جابه‌جایی درجات آزادی فعال d_f" labels={activeLabels} values={trace.dReduced} open /> : null}
            {trace.dFull ? <VectorTable title="بردار جابه‌جایی کامل d" labels={trace.dofLabels} values={trace.dFull} /> : null}
            {trace.reactions ? <VectorTable title="واکنش‌های تکیه‌گاهی R = K·d − F" labels={trace.dofLabels} values={trace.reactions} /> : null}
            {trace.prescribed && trace.prescribed.some((v) => Math.abs(v) > 1e-12) ? (
              <VectorTable title="جابه‌جایی‌های اجباری (نشست)" labels={trace.dofLabels} values={trace.prescribed} />
            ) : null}
          </>
        )}
        {trace.restrainedDofs.length > 0 ? (
          <p className="note">درجات مهارشده: {restrainedLabels.join('، ')}</p>
        ) : null}
      </section>

      <section className="group">
        <div className="group-head">
          <h3>گام ۳ — نیروهای انتهایی اعضا</h3>
          <span className="group-hint">
            {fmtInt(trace.members.length)} از {fmtInt(trace.memberCount)} عضو
          </span>
        </div>
        <div className="table-wrap">
          <table className="data-table compact">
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
              {trace.members.map((m) => (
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
        </div>
        <details className="trace-block">
          <summary>
            <span>بردارهای نیروی محلی و سراسری اعضا</span>
            <span className="trace-dim" dir="ltr">
              f = k·d + f0
            </span>
          </summary>
          <div className="table-wrap">
            <table className="data-table compact">
              <thead>
                <tr>
                  <th>عضو</th>
                  <th>f_local [N_i, V_i, M_i, N_j, V_j, M_j]</th>
                  <th>f_global [Fx_i, Fy_i, M_i, Fx_j, Fy_j, M_j]</th>
                </tr>
              </thead>
              <tbody>
                {trace.members.map((m) => (
                  <tr key={m.element}>
                    <td>{fmtInt(m.element)}</td>
                    <td dir="ltr" className="mono-cell">
                      {m.fLocal.map((v) => fmt(v, 2)).join(' · ')}
                    </td>
                    <td dir="ltr" className="mono-cell">
                      {m.fGlobal.map((v) => fmt(v, 2)).join(' · ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
        <p className="note">
          قرارداد علامت محلی: محور x از گرهٔ i به j، محور y عمود بر آن؛ کشش محوری مثبت، لنگر افتادگی مثبت. نیروها بر حسب
          kN و kN·m و جابه‌جایی‌ها بر حسب m و rad هستند.
        </p>
      </section>
    </>
  );
}
