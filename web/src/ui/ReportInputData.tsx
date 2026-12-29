import { fmt, fmtInt } from '../lib/format';
import type { FDistributedLoad, FElement, FModel, FPointLoad, FSupport } from '../solver/types';

function supportDescription(support: FSupport | undefined): string {
  if (!support) return 'بدون تکیه‌گاه';
  const restrained = [
    support.ux ? 'ux' : null,
    support.uy ? 'uy' : null,
    support.rz ? 'rz' : null,
  ].filter((item): item is string => item !== null);
  const allFixed = support.ux && support.uy && support.rz;
  const pinned = support.ux && support.uy && !support.rz;
  const rollerY = !support.ux && support.uy;
  const rollerX = support.ux && !support.uy;
  const kind = allFixed ? 'گیردار' : pinned ? 'لولایی' : rollerY ? 'غلتک قائم' : rollerX ? 'غلتک افقی' : 'تکیه‌گاه جزئی';
  const details = [restrained.length > 0 ? `مهار: ${restrained.join(', ')}` : 'بدون مهار'];
  if (support.angle) details.push(`زاویه: ${fmt(support.angle, 1)}°`);
  if (support.settle_ux) details.push(`نشست ux: ${fmt(support.settle_ux * 1000, 2)} mm`);
  if (support.settle_uy) details.push(`نشست uy: ${fmt(support.settle_uy * 1000, 2)} mm`);
  if (support.settle_rz) details.push(`دوران اجباری: ${fmt(support.settle_rz * 1000, 3)} mrad`);
  return `${kind} · ${details.join(' · ')}`;
}

function fmtEngineering(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return fmt(rounded, Number.isInteger(rounded) ? 0 : 2);
}

function sectionDescription(element: FElement): string {
  const section = element.section;
  if (section?.preset === 'rect' && section.b !== undefined && section.h !== undefined) {
    const bCm = section.b / 10;
    const hCm = section.h / 10;
    return `${fmt(bCm, Number.isInteger(bCm) ? 0 : 2)}×${fmt(hCm, Number.isInteger(hCm) ? 0 : 2)}`;
  }
  if (section?.preset === 'steel' && section.profile) return section.profile;
  if (section?.preset === 'custom') return 'اختصاصی';
  return '—';
}

function distributedValue(load: FDistributedLoad): string {
  const parts = [`wx=${fmt(load.wx, 2)}`, `wy=${fmt(load.wy, 2)}`];
  if (load.wx2 !== undefined || load.wy2 !== undefined) {
    parts.push(`wx2=${fmt(load.wx2 ?? load.wx, 2)}`, `wy2=${fmt(load.wy2 ?? load.wy, 2)}`);
  }
  if (load.a !== undefined) parts.push(`a=${fmt(load.a, 2)} m`);
  if (load.b !== undefined) parts.push(`b=${fmt(load.b, 2)} m`);
  return parts.join(' · ');
}

function pointValue(load: FPointLoad): string {
  const parts = [`Fx=${fmt(load.fx, 2)}`, `Fy=${fmt(load.fy, 2)}`];
  return parts.join(' · ');
}

interface LoadRow {
  kind: string;
  location: string;
  value: string;
  caseName: string;
}

function loadRows(model: FModel): LoadRow[] {
  const rows: LoadRow[] = model.nodal_loads.map((load) => ({
    kind: 'بار گرهی [kN, kN·m]',
    location: `گره ${fmtInt(load.node)}`,
    value: `سراسری · Fx=${fmt(load.fx, 2)} · Fy=${fmt(load.fy, 2)} · Mz=${fmt(load.mz, 2)}`,
    caseName: load.load_case ?? 'D',
  }));
  rows.push(
    ...model.distributed_loads.map((load) => ({
      kind: 'بار گسترده [kN/m]',
      location: `عضو ${fmtInt(load.element)}`,
      value: `${load.axes === 'local' ? 'محلی' : 'سراسری'} · ${distributedValue(load)}`,
      caseName: load.load_case ?? 'D',
    })),
  );
  rows.push(
    ...(model.point_loads ?? []).map((load) => ({
      kind: 'بار متمرکز عضو [kN]',
      location: `عضو ${fmtInt(load.element)} · x=${fmt(load.a, 2)} m`,
      value: `${load.axes === 'local' ? 'محلی' : 'سراسری'} · ${pointValue(load)}`,
      caseName: load.load_case ?? 'D',
    })),
  );
  return rows;
}

export function ReportInputData({ model }: { model: FModel }) {
  const supports = new Map(model.supports.map((support) => [support.node, support]));
  const loads = loadRows(model);
  return (
    <section className="sheet-section sheet-inputs" aria-label="داده‌های ورودی">
      <h2>داده‌های ورودی</h2>
      <div className="sheet-table-wrap">
        <table className="sheet-table sheet-input-table">
          <thead>
            <tr>
              <th>گره</th>
              <th>x [m]</th>
              <th>y [m]</th>
              <th>تکیه‌گاه</th>
            </tr>
          </thead>
          <tbody>
            {model.nodes.map((node) => (
              <tr key={node.id}>
                <td>{fmtInt(node.id)}</td>
                <td dir="ltr">{fmt(node.x, 3)}</td>
                <td dir="ltr">{fmt(node.y, 3)}</td>
                <td>{supportDescription(supports.get(node.id))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="sheet-table-wrap">
        <table className="sheet-table sheet-input-table sheet-member-table">
          <thead>
            <tr>
              <th>عضو</th>
              <th>گره i</th>
              <th>گره j</th>
              <th>نوع</th>
              <th>b×h [cm]</th>
              <th>A [cm²]</th>
              <th>I [cm⁴]</th>
              <th>E [GPa]</th>
            </tr>
          </thead>
          <tbody>
            {model.elements.map((element) => {
              const hinges = [element.hinge_i ? 'i' : null, element.hinge_j ? 'j' : null].filter(
                (item): item is string => item !== null,
              );
              return (
                <tr key={element.id}>
                  <td data-label="عضو">{fmtInt(element.id)}</td>
                  <td data-label="گره i" dir="ltr">{fmtInt(element.i)}</td>
                  <td data-label="گره j" dir="ltr">{fmtInt(element.j)}</td>
                  <td data-label="نوع">{`${element.type === 'frame' ? 'قاب' : 'خرپا'}${hinges.length > 0 ? ` · مفصل ${hinges.join('، ')}` : ''}`}</td>
                  <td data-label="b×h [cm]" dir="ltr" className="sheet-ltr">{sectionDescription(element)}</td>
                  <td data-label="A [cm²]" dir="ltr">{fmtEngineering(element.A * 1e4)}</td>
                  <td data-label="I [cm⁴]" dir="ltr">{fmtEngineering(element.I * 1e8)}</td>
                  <td data-label="E [GPa]" dir="ltr">{fmtEngineering(element.E / 1e6)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="sheet-table-wrap">
        <table className="sheet-table sheet-input-table sheet-load-table">
          <thead>
            <tr>
              <th>نوع بار</th>
              <th>موقعیت</th>
              <th>مقدار</th>
              <th>حالت</th>
            </tr>
          </thead>
          <tbody>
            {loads.length === 0 ? (
              <tr>
                <td colSpan={4}>هیچ بار خارجی تعریف نشده است.</td>
              </tr>
            ) : (
              loads.map((load, index) => (
                <tr key={`${load.kind}-${index}`}>
                  <td>{load.kind}</td>
                  <td>{load.location}</td>
                  <td dir="ltr" className="sheet-load-value">{load.value}</td>
                  <td dir="ltr">{load.caseName}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <p className="sheet-input-note">
        مؤلفه‌های بار گرهی سراسری‌اند؛ در بارهای عضو، «محور سراسری» یا «محور محلی» مطابق مقدار <span dir="ltr">axes</span> در مدل است.
        ابعاد b و h به cm، A به cm²، I به cm⁴ و E به GPa نمایش داده شده‌اند.
      </p>
    </section>
  );
}
