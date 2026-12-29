import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { equilibriumDisplay, fmt, fmtInt, fmtScaled, fmtScaledTol, fmtSci, fmtTol, matrixScale, NUM_DECIMALS, resultTolerance, type MatrixScale, type ResultTolerance } from '../lib/format';
import { AnalysisError, calculationTrace, formatFactor } from '../solver/analyze';
import type { FModel, Trace, TraceMember } from '../solver/types';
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

type VectorKind = 'force' | 'disp' | 'memberForce';

interface VectorData {
  title: string;
  labels: string[];
  values: number[];
  vectorKind: VectorKind;
  tol: ResultTolerance;
  note?: string;
}

function Formula({ children }: { children: ReactNode }) {
  return (
    <span className="formula" dir="ltr">
      {children}
    </span>
  );
}

function vectorTolerance(label: string, kind: VectorKind, tol: ResultTolerance): number {
  if (kind === 'disp') return /(?:^|:)rz$|θ/.test(label) ? tol.rotation : tol.disp;
  if (kind === 'memberForce') return /^M/.test(label) ? tol.moment : tol.force;
  return /(?:^|:)rz$/.test(label) ? tol.moment : tol.force;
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

function VectorGrid({
  labels,
  values,
  scale,
  kind,
  tol,
}: {
  labels: string[];
  values: number[];
  scale: MatrixScale;
  kind: VectorKind;
  tol: ResultTolerance;
}) {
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
              <td dir="ltr" className={Math.abs(v) <= vectorTolerance(labels[i] ?? '', kind, tol) ? 'is-zero' : ''}>
                {fmtScaledTol(v, scale.factor, NUM_DECIMALS.matrix, vectorTolerance(labels[i] ?? '', kind, tol))}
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
  vectorKind,
  tol,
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
      <VectorGrid labels={labels} values={values} scale={scale} kind={vectorKind} tol={tol} />
    </details>
  );
}

function InlineMatrix({ title, labels, rows, rowLabels }: MatrixData) {
  const scale = useMemo(() => matrixScale(rows), [rows]);
  return (
    <div className="trace-inline-matrix">
      <div className="trace-inline-title">{title}</div>
      <MatrixToolbar scale={scale} title={title} />
      <MatrixGrid labels={labels} rows={rows} rowLabels={rowLabels} scale={scale} />
    </div>
  );
}

function InlineVector({ title, labels, values, vectorKind, tol }: VectorData) {
  const scale = useMemo(() => matrixScale([values]), [values]);
  return (
    <div className="trace-inline-matrix">
      <div className="trace-inline-title">{title}</div>
      <MatrixToolbar scale={scale} title={title} />
      <VectorGrid labels={labels} values={values} scale={scale} kind={vectorKind} tol={tol} />
    </div>
  );
}

function TraceStep({
  number,
  title,
  formula,
  defaultOpen = false,
  children,
}: {
  number: number;
  title: string;
  formula?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details className="trace-step" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <span className="trace-step-title">
          <span className="trace-step-num">گام {fmtInt(number)}</span>
          <span>{title}</span>
        </span>
        {formula ? (
          <span className="trace-step-formula" dir="ltr">
            {formula}
          </span>
        ) : null}
      </summary>
      <div className="trace-step-body">{children}</div>
    </details>
  );
}

function MemberTrace({ member, tol }: { member: TraceMember; tol: ResultTolerance }) {
  const labels = ['i:ux', 'i:uy', 'i:rz', 'j:ux', 'j:uy', 'j:rz'];
  const forceLabels = ['Fx_i', 'Fy_i', 'M_i', 'Fx_j', 'Fy_j', 'M_j'];
  const dispLabels = ['u_i', 'v_i', 'θ_i', 'u_j', 'v_j', 'θ_j'];
  return (
    <details className="trace-block member-trace">
      <summary>
        <span>
          عضو {fmtInt(member.element)} — {member.kind === 'frame' ? 'قاب' : 'خرپا'}
        </span>
        <span className="trace-dim" dir="ltr">
          L = {fmt(member.length, NUM_DECIMALS.length)} m
        </span>
      </summary>
      <div className="trace-member-body">
        <div className="trace-inline-grid">
          <InlineMatrix title="k_local (۶×۶)" labels={labels} rows={member.kLocal} rowLabels={labels} />
          <InlineMatrix title="T (۶×۶)" labels={labels} rows={member.transform} rowLabels={labels} />
          <InlineVector title="f_fixed" labels={forceLabels} values={member.fFixed} vectorKind="memberForce" tol={tol} />
          <InlineVector title="d_local" labels={dispLabels} values={member.dLocal} vectorKind="disp" tol={tol} />
          <InlineVector title="f_local" labels={forceLabels} values={member.fLocal} vectorKind="memberForce" tol={tol} />
          <InlineVector title="f_global" labels={forceLabels} values={member.fGlobal} vectorKind="memberForce" tol={tol} />
        </div>
      </div>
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
          <VectorGrid labels={table.labels} values={table.values} scale={scale} kind={table.vectorKind} tol={table.tol} />
        )}
      </div>
    </div>
  );
}

function elementLength(model: FModel, elementId: number): number {
  const el = model.elements.find((item) => item.id === elementId);
  if (!el) return 0;
  const a = model.nodes.find((node) => node.id === el.i);
  const b = model.nodes.find((node) => node.id === el.j);
  if (!a || !b) return 0;
  return Math.hypot(b.x - a.x, b.y - a.y);
}

interface LoadRow {
  kind: string;
  location: string;
  caseName: string;
  factor: number;
  values: string;
}

function buildLoadRows(model: FModel, factors: Array<[string, number]>): LoadRow[] {
  const factorMap = new Map(factors);
  const factorOf = (name?: string) => factorMap.get(name ?? 'D') ?? 0;
  const rows: LoadRow[] = [];
  for (const load of model.nodal_loads) {
    const alpha = factorOf(load.load_case);
    if (alpha === 0) continue;
    rows.push({
      kind: 'گرهی',
      location: `گره ${fmtInt(load.node)}`,
      caseName: load.load_case ?? 'D',
      factor: alpha,
      values: `Fx = ${fmt(alpha * load.fx, NUM_DECIMALS.force)} kN · Fy = ${fmt(alpha * load.fy, NUM_DECIMALS.force)} kN · Mz = ${fmt(alpha * load.mz, NUM_DECIMALS.moment)} kN·m`,
    });
  }
  for (const dl of model.distributed_loads) {
    const alpha = factorOf(dl.load_case);
    if (alpha === 0) continue;
    const L = elementLength(model, dl.element);
    const a = dl.a ?? 0;
    const b = dl.b ?? L;
    const wx1 = alpha * dl.wx;
    const wx2 = alpha * (dl.wx2 ?? dl.wx);
    const wy1 = alpha * dl.wy;
    const wy2 = alpha * (dl.wy2 ?? dl.wy);
    rows.push({
      kind: 'گسترده',
      location: `عضو ${fmtInt(dl.element)} · ${fmt(a, NUM_DECIMALS.length)}–${fmt(b, NUM_DECIMALS.length)} m`,
      caseName: dl.load_case ?? 'D',
      factor: alpha,
      values: `wx = ${fmt(wx1, NUM_DECIMALS.force)}→${fmt(wx2, NUM_DECIMALS.force)} kN/m · wy = ${fmt(wy1, NUM_DECIMALS.force)}→${fmt(wy2, NUM_DECIMALS.force)} kN/m · محورها: ${(dl.axes ?? 'global') === 'local' ? 'محلی' : 'سراسری'}`,
    });
  }
  for (const pl of model.point_loads ?? []) {
    const alpha = factorOf(pl.load_case);
    if (alpha === 0) continue;
    rows.push({
      kind: 'متمرکز',
      location: `عضو ${fmtInt(pl.element)} · a = ${fmt(pl.a, NUM_DECIMALS.length)} m`,
      caseName: pl.load_case ?? 'D',
      factor: alpha,
      values: `Fx = ${fmt(alpha * pl.fx, NUM_DECIMALS.force)} kN · Fy = ${fmt(alpha * pl.fy, NUM_DECIMALS.force)} kN · محورها: ${(pl.axes ?? 'global') === 'local' ? 'محلی' : 'سراسری'}`,
    });
  }
  return rows;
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
  const activeSet = new Set(trace.activeDofs);
  const restrainedSet = new Set(trace.restrainedDofs);
  const eq = trace.equilibrium;
  const eqView = equilibriumDisplay(eq);
  const tol = resultTolerance(eq.scale);
  const loadRows = buildLoadRows(model, trace.factors);
  const openMatrix = (title: string, labels: string[], rows: number[][], rowLabels?: string[], note?: string) =>
    setExpanded({ kind: 'matrix', title, labels, rows, rowLabels, note });
  const openVector = (
    title: string,
    labels: string[],
    values: number[],
    vectorKind: VectorKind,
    note?: string,
  ) => setExpanded({ kind: 'vector', title, labels, values, vectorKind, tol, note });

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

      <TraceStep number={1} title="مدل، درجات آزادی و بارها" formula={<Formula>K·d = F</Formula>} defaultOpen>
        <p className="trace-formula">
          دستگاه معادلات از جمع سختی اعضا ساخته می‌شود؛ درجات آزادی مهارشده حذف و نشست‌ها به سمت راست منتقل می‌شوند. بارهای
          هر حالت با ضریب α در بردار F جمع می‌شوند: <Formula>F = Σ α<sub>c</sub> F<sub>c</sub></Formula>.
        </p>
        <div className="trace-subhead">
          <h4>درجات آزادی</h4>
          <span className="group-hint">
            {fmtInt(trace.activeDofs.length)} فعال · {fmtInt(trace.restrainedDofs.length)} مهارشده · {fmtInt(trace.inactiveDofs.length)} غیرفعال
          </span>
        </div>
        <div className="table-wrap table-tall trace-table-wrap">
          <table className="data-table compact trace-dof-table">
            <thead>
              <tr>
                <th>درجهٔ آزادی</th>
                <th>گره</th>
                <th>مؤلفه</th>
                <th>وضعیت</th>
                <th>مقدار اجباری</th>
              </tr>
            </thead>
            <tbody>
              {trace.dofLabels.map((label, dof) => {
                const [node, component] = label.split(':');
                const nodeId = Number(node);
                const status = activeSet.has(dof) ? 'فعال' : restrainedSet.has(dof) ? 'مهارشده' : 'غیرفعال';
                const prescribed = trace.prescribed?.[dof] ?? 0;
                const prescribedTol = component === 'rz' ? tol.rotation : tol.disp;
                const prescribedText =
                  Math.abs(prescribed) > prescribedTol
                    ? `${fmtTol(prescribed, 4, prescribedTol)} ${component === 'rz' ? 'rad' : 'm'}`
                    : '—';
                return (
                  <tr key={label}>
                    <td dir="ltr">{fmtInt(nodeId)}:{component}</td>
                    <td>{fmtInt(nodeId)}</td>
                    <td dir="ltr">{component}</td>
                    <td>{status}</td>
                    <td dir="ltr">{prescribedText}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="trace-subhead">
          <h4>بارهای مؤثر</h4>
          <span className="group-hint">مقادیر ضرب‌شده در ضریب α</span>
        </div>
        {loadRows.length > 0 ? (
          <div className="table-wrap trace-table-wrap">
            <table className="data-table compact trace-load-table">
              <thead>
                <tr>
                  <th>نوع</th>
                  <th>موقعیت</th>
                  <th>حالت</th>
                  <th>α</th>
                  <th>مقادیر مؤثر</th>
                </tr>
              </thead>
              <tbody>
                {loadRows.map((row, index) => (
                  <tr key={`${row.kind}-${index}`}>
                    <td>{row.kind}</td>
                    <td>{row.location}</td>
                    <td dir="ltr">{row.caseName}</td>
                    <td dir="ltr">{fmt(row.factor, 2)}</td>
                    <td dir="ltr" className="mono-cell">
                      {row.values}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="note">برای این منبع بار غیرصفر تعریف نشده است.</p>
        )}
      </TraceStep>

      <TraceStep number={2} title="ماتریس سختی و بردار بار" formula={<Formula>K = Σ T<sup>T</sup> k<sub>local</sub> T</Formula>} defaultOpen>
        <p className="trace-formula">
          ماتریس سختی سراسری از جمع ماتریس‌های محلی دوران‌یافتهٔ اعضا ساخته می‌شود؛ بارهای گسترده و متمرکز عضو به بار گرهی
          معادل تبدیل و به بردار F اضافه می‌شوند. درجات آزادی مهارشده حذف و نشست‌ها به سمت راست منتقل می‌شوند.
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
                  vectorKind="force"
                  tol={tol}
                  open
                  onExpand={() => openVector('بردار بار گرهی معادل F', trace.dofLabels, trace.F ?? [], 'force')}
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
                  vectorKind="force"
                  tol={tol}
                  onExpand={() => openVector('بردار بار کاهش‌یافته F_f', activeLabels, trace.FReduced ?? [], 'force')}
                />
              </>
            ) : null}
          </>
        )}
      </TraceStep>

      <TraceStep number={3} title="حل دستگاه و تغییرمکان‌ها" formula={<Formula>d<sub>f</sub> = K<sub>ff</sub><sup>−1</sup> F<sub>f</sub></Formula>} defaultOpen>
        <p className="trace-formula">
          دستگاه کاهش‌یافته با تجزیهٔ LU و محوربندی جزئی حل می‌شود؛ سپس درجات مهارشده و نشست‌ها به بردار کامل d اضافه
          می‌شوند و واکنش‌ها از <Formula>R = K·d − F</Formula> به دست می‌آیند.
        </p>
        {trace.truncated ? (
          <p className="note">حل کامل انجام شده است؛ بردارهای پاسخ برای مدل بزرگ نمایش داده نمی‌شوند.</p>
        ) : (
          <>
            {trace.dReduced ? (
              <VectorTable
                title="جابه‌جایی درجات آزادی فعال d_f"
                labels={activeLabels}
                values={trace.dReduced}
                vectorKind="disp"
                tol={tol}
                open
                onExpand={() => openVector('جابه‌جایی درجات آزادی فعال d_f', activeLabels, trace.dReduced ?? [], 'disp')}
              />
            ) : null}
            {trace.dFull ? (
              <VectorTable
                title="بردار جابه‌جایی کامل d"
                labels={trace.dofLabels}
                values={trace.dFull}
                vectorKind="disp"
                tol={tol}
                onExpand={() => openVector('بردار جابه‌جایی کامل d', trace.dofLabels, trace.dFull ?? [], 'disp')}
              />
            ) : null}
            {trace.reactions ? (
              <VectorTable
                title="واکنش‌های تکیه‌گاهی R = K·d − F"
                labels={trace.dofLabels}
                values={trace.reactions}
                vectorKind="force"
                tol={tol}
                onExpand={() => openVector('واکنش‌های تکیه‌گاهی R = K·d − F', trace.dofLabels, trace.reactions ?? [], 'force')}
              />
            ) : null}
            {trace.prescribed && trace.prescribed.some((v) => Math.abs(v) > 1e-12) ? (
              <VectorTable
                title="جابه‌جایی‌های اجباری (نشست)"
                labels={trace.dofLabels}
                values={trace.prescribed}
                vectorKind="disp"
                tol={tol}
                onExpand={() => openVector('جابه‌جایی‌های اجباری (نشست)', trace.dofLabels, trace.prescribed ?? [], 'disp')}
              />
            ) : null}
          </>
        )}
        {trace.restrainedDofs.length > 0 ? (
          <p className="note">درجات مهارشده: {restrainedLabels.join('، ')}</p>
        ) : null}
        <p className="note">
          تلرانس تعادل حل‌گر: <Formula>|residual| / scale ≤ 10<sup>−6</sup></Formula>؛ مقادیر داخل تلرانس صفر نمایش داده می‌شوند.
        </p>
      </TraceStep>

      <TraceStep number={4} title="نیروهای انتهایی اعضا" formula={<Formula>f<sub>local</sub> = k<sub>local</sub>·d<sub>local</sub> + f<sub>fixed</sub></Formula>} defaultOpen>
        <p className="trace-formula">
          نیروهای انتهایی محلی از <Formula>f<sub>local</sub> = k<sub>local</sub>·d<sub>local</sub> + f<sub>fixed</sub></Formula> و نیروهای سراسری از{' '}
          <Formula>f<sub>global</sub> = T<sup>T</sup>·f<sub>local</sub></Formula> به دست می‌آیند. قرارداد علامت محلی: محور x از گرهٔ i به j، محور y
          عمود بر آن؛ کشش محوری مثبت، لنگر افتادگی مثبت.
        </p>
        <div className="trace-subhead">
          <h4>نیروهای انتهایی اعضا</h4>
          <span className="group-hint">
            {fmtInt(trace.members.length)} از {fmtInt(trace.memberCount)} عضو
          </span>
        </div>
        <div className="table-wrap trace-table-wrap">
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
                  <td dir="ltr">{fmtTol(m.axialI, NUM_DECIMALS.force, tol.force)}</td>
                  <td dir="ltr">{fmtTol(m.shearI, NUM_DECIMALS.force, tol.force)}</td>
                  <td dir="ltr">{fmtTol(m.momentI, NUM_DECIMALS.moment, tol.moment)}</td>
                  <td dir="ltr">{fmtTol(m.axialJ, NUM_DECIMALS.force, tol.force)}</td>
                  <td dir="ltr">{fmtTol(m.shearJ, NUM_DECIMALS.force, tol.force)}</td>
                  <td dir="ltr">{fmtTol(m.momentJ, NUM_DECIMALS.moment, tol.moment)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="trace-subhead">
          <h4>جزئیات عضو</h4>
          <span className="group-hint">ماتریس محلی، دوران، نیروهای گیرداری و جابه‌جایی محلی</span>
        </div>
        {trace.members.map((member) => (
          <MemberTrace key={member.element} member={member} tol={tol} />
        ))}
        <details className="trace-block">
          <summary>
            <span>بردارهای نیروی محلی و سراسری اعضا</span>
            <span className="trace-dim" dir="ltr">
              <Formula>f = k·d + f<sub>0</sub></Formula>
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
                      {m.fLocal.map((v, i) => fmtTol(v, NUM_DECIMALS.force, i % 3 === 2 ? tol.moment : tol.force)).join(' · ')}
                    </td>
                    <td dir="ltr" className="mono-cell">
                      {m.fGlobal.map((v, i) => fmtTol(v, NUM_DECIMALS.force, i % 3 === 2 ? tol.moment : tol.force)).join(' · ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
        <p className="note">
          نیروها بر حسب kN و kN·m و جابه‌جایی‌ها بر حسب m و rad هستند.
        </p>
      </TraceStep>

      {expanded ? <MatrixModal table={expanded} onClose={() => setExpanded(null)} /> : null}
    </>
  );
}
