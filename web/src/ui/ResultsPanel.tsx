import { fmt, fmtInt } from '../lib/format';
import type { Selection } from '../model/modelUtils';
import type { AnalysisResult, FModel } from '../solver/types';
import type { DiagramState } from './CanvasView';
import { Toggle } from './fields';
import { IconAlert, IconCheck } from './Icons';

interface ResultsPanelProps {
  model: FModel;
  result: AnalysisResult | null;
  error: string | null;
  diagram: DiagramState;
  onDiagramChange: (diagram: DiagramState) => void;
  onSelect: (selection: Selection) => void;
  selection: Selection;
}

function Kpi({ label, value, unit, tone }: { label: string; value: string; unit: string; tone: string }) {
  return (
    <div className="kpi" style={{ '--kpi-tone': tone } as React.CSSProperties}>
      <span className="kpi-label">{label}</span>
      <span className="kpi-value" dir="ltr">
        {value}
        <small>{unit}</small>
      </span>
    </div>
  );
}

export function ResultsPanel({ model, result, error, diagram, onDiagramChange, onSelect, selection }: ResultsPanelProps) {
  if (error) {
    return (
      <div className="error-card" role="alert">
        <div className="error-head">
          <IconAlert size={18} />
          <span>تحلیل انجام نشد</span>
        </div>
        <p>{error}</p>
        <p className="note">تکیه‌گاه‌ها، اتصال اعضا و مقادیر مقطع را بررسی کنید.</p>
      </div>
    );
  }
  if (!result) return null;

  const reactions = result.nodes.filter((n) => n.restrained[0] || n.restrained[1] || n.restrained[2]);
  const eq = result.equilibrium;

  return (
    <>
      <div className={`status-banner ${eq.ok ? 'is-ok' : 'is-warn'}`}>
        <span className="status-icon">{eq.ok ? <IconCheck size={15} /> : <IconAlert size={15} />}</span>
        <div>
          <div className="status-title">{eq.ok ? 'تعادل کلی سازه برقرار است' : 'عدم تعادل در نیروهای خارجی'}</div>
          <div className="status-sub" dir="ltr">
            ΣFx = {fmt(eq.sumFx, 6)} · ΣFy = {fmt(eq.sumFy, 6)} · ΣM = {fmt(eq.sumMz, 6)}
          </div>
        </div>
      </div>

      <div className="kpi-grid">
        <Kpi label="بیشینهٔ تغییرمکان" value={fmt(result.maxDisplacement * 1000, 2)} unit="mm" tone="var(--accent)" />
        <Kpi label="بیشینهٔ لنگر خمشی" value={fmt(result.maxMoment, 1)} unit="kN·m" tone="var(--moment)" />
        <Kpi label="بیشینهٔ نیروی برشی" value={fmt(result.maxShear, 1)} unit="kN" tone="var(--shear)" />
        <Kpi label="بیشینهٔ نیروی محوری" value={fmt(result.maxAxial, 1)} unit="kN" tone="var(--axial)" />
      </div>

      <section className="group">
        <div className="group-head">
          <h3>نمایش روی صفحه</h3>
        </div>
        <div className="chip-row">
          <Toggle label="لنگر خمشی M" checked={diagram.moment} accent="var(--moment)" onChange={(v) => onDiagramChange({ ...diagram, moment: v })} />
          <Toggle label="برش V" checked={diagram.shear} accent="var(--shear)" onChange={(v) => onDiagramChange({ ...diagram, shear: v })} />
          <Toggle label="محوری N" checked={diagram.axial} accent="var(--axial)" onChange={(v) => onDiagramChange({ ...diagram, axial: v })} />
          <Toggle
            label="تغییرشکل"
            checked={diagram.deformed}
            accent="var(--deformed)"
            onChange={(v) => onDiagramChange({ ...diagram, deformed: v })}
          />
        </div>
      </section>

      <section className="group">
        <div className="group-head">
          <h3>واکنش‌های تکیه‌گاهی</h3>
          <span className="group-hint">kN · kN·m</span>
        </div>
        {reactions.length === 0 ? (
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
                    <td dir="ltr">{fmt(r.rx, 2)}</td>
                    <td dir="ltr">{fmt(r.ry, 2)}</td>
                    <td dir="ltr">{fmt(r.rm, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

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
              {result.nodes.map((n) => (
                <tr
                  key={n.node}
                  className={selection?.kind === 'node' && selection.id === n.node ? 'is-selected' : ''}
                  onClick={() => onSelect({ kind: 'node', id: n.node })}
                >
                  <td>{fmtInt(n.node)}</td>
                  <td dir="ltr">{fmt(n.ux * 1000, 2)}</td>
                  <td dir="ltr">{fmt(n.uy * 1000, 2)}</td>
                  <td dir="ltr">{fmt(n.rz * 1000, 2)}</td>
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
              {result.members.map((m) => (
                <tr
                  key={m.element}
                  className={selection?.kind === 'element' && selection.id === m.element ? 'is-selected' : ''}
                  onClick={() => onSelect({ kind: 'element', id: m.element })}
                >
                  <td>{fmtInt(m.element)}</td>
                  <td dir="ltr">{fmt(m.axialI, 1)}</td>
                  <td dir="ltr">{fmt(m.shearI, 1)}</td>
                  <td dir="ltr">{fmt(m.momentI, 1)}</td>
                  <td dir="ltr">{fmt(m.axialJ, 1)}</td>
                  <td dir="ltr">{fmt(m.shearJ, 1)}</td>
                  <td dir="ltr">{fmt(m.momentJ, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note">
          قرارداد علامت: کشش محوری مثبت، لنگر خمشی «افتادگی» مثبت، برش بر اساس محور محلی عضو. روش حل: سختی مستقیم،
          خطی-الاستیک ({fmtInt(model.nodes.length * 3)} درجهٔ آزادی).
        </p>
      </section>
    </>
  );
}
