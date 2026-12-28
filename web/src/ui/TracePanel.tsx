import { useEffect, useMemo, useState } from 'react';
import { equilibriumDisplay, fmt, fmtInt, fmtScaled, fmtSci, matrixScale, NUM_DECIMALS, type MatrixScale } from '../lib/format';
import { AnalysisError, calculationTrace, formatFactor } from '../solver/analyze';
import type { FModel, Trace } from '../solver/types';
import { CombinationName } from './CombinationName';
import { IconAlert, IconCheck, IconClose, IconFit } from './Icons';

interface TracePanelProps {
  model: FModel;
  source: string;
}

interface MatrixData {
  title: string;
  labels: string[];
  rows: number[][];
  rowLabels?: string[];
  note?: string;
}

interface VectorData {
  title: string;
  labels: string[];
  values: number[];
  note?: string;
}

type ExpandedTable = ({ kind: 'matrix' } & MatrixData) | ({ kind: 'vector' } & VectorData);

function MatrixGrid({
  labels,
  rows,
  rowLabels,
  scale,
}: {
  labels: string[];
  rows: number[][];
  rowLabels?: string[];
  scale: MatrixScale;
}) {
  return (
    <div className="matrix-wrap" dir="ltr">
      <table className="matrix-table" dir="ltr">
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
                <td key={c} dir="ltr" className={v === 0 ? 'is-zero' : ''}>
                  {fmtScaled(v, scale.factor, NUM_DECIMALS.matrix)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function VectorGrid({ labels, values, scale }: { labels: string[]; values: number[]; scale: MatrixScale }) {
  return (
    <div className="matrix-wrap" dir="ltr">
      <table className="matrix-table vector-table" dir="ltr">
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
              <td dir="ltr" className={v === 0 ? 'is-zero' : ''}>
                {fmtScaled(v, scale.factor, NUM_DECIMALS.matrix)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MatrixToolbar({ scale, title, onExpand }: { scale: MatrixScale; title: string; onExpand?: () => void }) {
  return (
    <div className="matrix-toolbar">
      <span className="matrix-scale" title="مقادیر جدول بر ضریب مشترک تقسیم شده‌اند؛ قالب ضریب: ×۱۰ با توان فارسی">
        ضریب مشترک: <span dir="ltr">{scale.label}</span>
      </span>
      {onExpand ? (
        <button
          type="button"
          className="matrix-expand-btn"
          title="بزرگ‌نمایی ماتریس در پنجرهٔ عریض"
          aria-label={`بزرگ‌نمایی ${title}`}
          onClick={onExpand}
        >
          <IconFit size={14} />
          <span>بزرگ‌نمایی</span>
        </button>
      ) : null}
    </div>
  );
}

function MatrixTable({
  title,
  labels,
  rows,
  rowLabels,
  open,
  note,
  onExpand,
}: MatrixData & { open?: boolean; onExpand?: () => void }) {
  const scale = useMemo(() => matrixScale(rows), [rows]);
  return (
    <details className="trace-block" open={open}>
      <summary>
        <span>{title}</span>
        <span className="trace-dim" dir="ltr">
          {fmtInt(rows.length)}×{fmtInt(rows[0]?.length ?? 0)}
        </span>
      </summary>
      {note ? <p className="note">{note}</p> : null}
      <MatrixToolbar scale={scale} title={title} onExpand={onExpand} />
      <MatrixGrid labels={labels} rows={rows} rowLabels={rowLabels} scale={scale} />
    </details>
  );
}

function VectorTable({
  title,
  labels,
  values,
  open,
  note,
  onExpand,
}: VectorData & { open?: boolean; onExpand?: () => void }) {
  const scale = useMemo(() => matrixScale([values]), [values]);
  return (
    <details className="trace-block" open={open}>
      <summary>
        <span>{title}</span>
        <span className="trace-dim" dir="ltr">
          {fmtInt(values.length)}
        </span>
      </summary>
      {note ? <p className="note">{note}</p> : null}
      <MatrixToolbar scale={scale} title={title} onExpand={onExpand} />
      <VectorGrid labels={labels} values={values} scale={scale} />
    </details>
  );
}

function MatrixModal({ table, onClose }: { table: ExpandedTable; onClose: () => void }) {
  const scale = useMemo(
    () => (table.kind === 'matrix' ? matrixScale(table.rows) : matrixScale([table.values])),
    [table],
  );
  return (
    <div className="matrix-modal-overlay" role="dialog" aria-modal="true" aria-label={table.title} onClick={onClose}>
      <div className="matrix-modal" onClick={(event) => event.stopPropagation()}>
        <div className="matrix-modal-head">
          <div>
            <div className="matrix-modal-title">{table.title}</div>
            <div className="matrix-modal-sub">
              ضریب مشترک: <span dir="ltr">{scale.label}</span> · مقادیر جدول تقسیم بر ضریب
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            title="بستن (Esc)"
            aria-label="بستن بزرگ‌نمایی ماتریس"
            onClick={onClose}
            autoFocus
          >
            <IconClose size={18} />
          </button>
        </div>
        {table.note ? <p className="note matrix-modal-note">{table.note}</p> : null}
        {table.kind === 'matrix' ? (
          <MatrixGrid labels={table.labels} rows={table.rows} rowLabels={table.rowLabels} scale={scale} />
        ) : (
          <VectorGrid labels={table.labels} values={table.values} scale={scale} />
        )}
      </div>
    </div>
  );
}

export function TracePanel({ model, source }: TracePanelProps) {
  const [expanded, setExpanded] = useState<ExpandedTable | null>(null);
  const { trace, error } = useMemo<{ trace: Trace | null; error: string | null }>(() => {
    try {
      return { trace: calculationTrace(model, source, 33, 12), error: null };
    } catch (err) {
      return { trace: null, error: err instanceof AnalysisError || err instanceof Error ? err.message : 'خطای نامشخص' };
    }
  }, [model, source]);

  useEffect(() => {
    if (!expanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [expanded]);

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
  const eqView = equilibriumDisplay(eq);
  const openMatrix = (title: string, labels: string[], rows: number[][], rowLabels?: string[], note?: string) =>
    setExpanded({ kind: 'matrix', title, labels, rows, rowLabels, note });
  const openVector = (title: string, labels: string[], values: number[], note?: string) =>
    setExpanded({ kind: 'vector', title, labels, values, note });

  return (
    <>
      <div className="trace-head">
        <div className="trace-title">
          <CombinationName name={trace.source} className="trace-source" />
          <span className={`kind-badge is-${trace.kind}`}>{trace.kind === 'combination' ? 'ترکیب بار' : 'حالت بار'}</span>
        </div>
        {trace.kind === 'combination' ? (
          <div className="trace-factors" dir="ltr">
            {trace.factors.map(([name, f]) => `${formatFactor(f)}${name}`).join(' + ')}
          </div>
        ) : null}
      </div>

      <div className={`status-banner ${eqView.ok ? 'is-ok' : 'is-warn'}`} data-equilibrium-ok={eqView.ok ? 'true' : 'false'}>
        <span className="status-icon">{eqView.ok ? <IconCheck size={15} /> : <IconAlert size={15} />}</span>
        <div>
          <div className="status-title">{eqView.ok ? 'تعادل کلی سازه برقرار است' : 'هشدار: عدم تعادل در نیروهای خارجی'}</div>
          <div className="status-sub" dir="ltr">
            ΣFx = {eqView.sumFx} · ΣFy = {eqView.sumFy} · ΣM = {eqView.sumMz}
            {eqView.ok ? null : ` · پسماند = ${eqView.residual}`}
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
                <MatrixTable
                  title="ماتریس سختی سراسری K"
                  labels={trace.dofLabels}
                  rows={trace.K}
                  open
                  onExpand={() => openMatrix('ماتریس سختی سراسری K', trace.dofLabels, trace.K ?? [])}
                />
                <VectorTable
                  title="بردار بار گرهی معادل F"
                  labels={trace.dofLabels}
                  values={trace.F}
                  open
                  onExpand={() => openVector('بردار بار گرهی معادل F', trace.dofLabels, trace.F ?? [])}
                />
              </>
            ) : null}
            {trace.KReduced && trace.FReduced ? (
              <>
                <MatrixTable
                  title="ماتریس کاهش‌یافته K_ff"
                  labels={activeLabels}
                  rows={trace.KReduced}
                  note={`درجات آزادی فعال: ${activeLabels.join('، ')}`}
                  onExpand={() =>
                    openMatrix(
                      'ماتریس کاهش‌یافته K_ff',
                      activeLabels,
                      trace.KReduced ?? [],
                      undefined,
                      `درجات آزادی فعال: ${activeLabels.join('، ')}`,
                    )
                  }
                />
                <VectorTable
                  title="بردار بار کاهش‌یافته F_f"
                  labels={activeLabels}
                  values={trace.FReduced}
                  onExpand={() => openVector('بردار بار کاهش‌یافته F_f', activeLabels, trace.FReduced ?? [])}
                />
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
            {trace.dReduced ? (
              <VectorTable
                title="جابه‌جایی درجات آزادی فعال d_f"
                labels={activeLabels}
                values={trace.dReduced}
                open
                onExpand={() => openVector('جابه‌جایی درجات آزادی فعال d_f', activeLabels, trace.dReduced ?? [])}
              />
            ) : null}
            {trace.dFull ? (
              <VectorTable
                title="بردار جابه‌جایی کامل d"
                labels={trace.dofLabels}
                values={trace.dFull}
                onExpand={() => openVector('بردار جابه‌جایی کامل d', trace.dofLabels, trace.dFull ?? [])}
              />
            ) : null}
            {trace.reactions ? (
              <VectorTable
                title="واکنش‌های تکیه‌گاهی R = K·d − F"
                labels={trace.dofLabels}
                values={trace.reactions}
                onExpand={() => openVector('واکنش‌های تکیه‌گاهی R = K·d − F', trace.dofLabels, trace.reactions ?? [])}
              />
            ) : null}
            {trace.prescribed && trace.prescribed.some((v) => Math.abs(v) > 1e-12) ? (
              <VectorTable
                title="جابه‌جایی‌های اجباری (نشست)"
                labels={trace.dofLabels}
                values={trace.prescribed}
                onExpand={() => openVector('جابه‌جایی‌های اجباری (نشست)', trace.dofLabels, trace.prescribed ?? [])}
              />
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
                  <td dir="ltr">{fmt(m.length, NUM_DECIMALS.length)}</td>
                  <td dir="ltr">{fmt(m.axialI, NUM_DECIMALS.force)}</td>
                  <td dir="ltr">{fmt(m.shearI, NUM_DECIMALS.force)}</td>
                  <td dir="ltr">{fmt(m.momentI, NUM_DECIMALS.moment)}</td>
                  <td dir="ltr">{fmt(m.axialJ, NUM_DECIMALS.force)}</td>
                  <td dir="ltr">{fmt(m.shearJ, NUM_DECIMALS.force)}</td>
                  <td dir="ltr">{fmt(m.momentJ, NUM_DECIMALS.moment)}</td>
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
                      {m.fLocal.map((v) => fmt(v, NUM_DECIMALS.force)).join(' · ')}
                    </td>
                    <td dir="ltr" className="mono-cell">
                      {m.fGlobal.map((v) => fmt(v, NUM_DECIMALS.force)).join(' · ')}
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

      {expanded ? <MatrixModal table={expanded} onClose={() => setExpanded(null)} /> : null}
    </>
  );
}
