import { fmt, fmtInt } from '../lib/format';
import {
  CM2_TO_M2,
  CM4_TO_M4,
  DEFAULT_MEMBER,
  GPa_TO_KN_M2,
  patchElement,
  patchNode,
  setDistributedLoad,
  setNodalLoad,
  setSupport,
  type MemberDefaults,
  type Selection,
} from '../model/modelUtils';
import type { FElement, FModel, FSupport } from '../solver/types';
import { CheckChip, NumField, Segmented } from './fields';
import { IconTrash } from './Icons';

interface InspectorProps {
  model: FModel;
  selection: Selection;
  defaults: MemberDefaults;
  onDefaultsChange: (defaults: MemberDefaults) => void;
  onModelChange: (next: FModel, record: boolean) => void;
  onDelete: () => void;
  onSelect: (selection: Selection) => void;
}

function Section({ title, children, hint }: { title: string; children: React.ReactNode; hint?: string }) {
  return (
    <section className="group">
      <div className="group-head">
        <h3>{title}</h3>
        {hint ? <span className="group-hint">{hint}</span> : null}
      </div>
      {children}
    </section>
  );
}

function SelectionHeader({ title, subtitle, onDelete }: { title: string; subtitle: string; onDelete: () => void }) {
  return (
    <div className="selection-head">
      <div>
        <div className="selection-title">{title}</div>
        <div className="selection-sub">{subtitle}</div>
      </div>
      <button type="button" className="ghost-btn danger" onClick={onDelete} title="حذف (Delete)">
        <IconTrash size={15} />
        <span>حذف</span>
      </button>
    </div>
  );
}

const PRESETS: Array<{ key: string; label: string; support: Omit<FSupport, 'node'> }> = [
  { key: 'fixed', label: 'گیردار', support: { ux: true, uy: true, rz: true } },
  { key: 'pin', label: 'لولایی', support: { ux: true, uy: true, rz: false } },
  { key: 'roller', label: 'غلتکی', support: { ux: false, uy: true, rz: false } },
  { key: 'free', label: 'آزاد', support: { ux: false, uy: false, rz: false } },
];

function NodeInspector({
  model,
  nodeId,
  onModelChange,
  onDelete,
}: {
  model: FModel;
  nodeId: number;
  onModelChange: (next: FModel, record: boolean) => void;
  onDelete: () => void;
}) {
  const node = model.nodes.find((n) => n.id === nodeId);
  if (!node) return null;
  const support = model.supports.find((s) => s.node === nodeId) ?? { node: nodeId, ux: false, uy: false, rz: false };
  const load = model.nodal_loads.find((l) => l.node === nodeId) ?? { node: nodeId, fx: 0, fy: 0, mz: 0 };

  const patchSupport = (patch: Partial<Omit<FSupport, 'node'>>) => onModelChange(setSupport(model, nodeId, patch), true);
  const patchLoad = (patch: Partial<{ fx: number; fy: number; mz: number }>) =>
    onModelChange(setNodalLoad(model, nodeId, patch), true);

  return (
    <>
      <SelectionHeader title={`گرهٔ ${fmtInt(nodeId)}`} subtitle="گرهٔ سازه" onDelete={onDelete} />

      <Section title="مختصات" hint="متر">
        <div className="grid-2">
          <NumField label="x" unit="m" value={node.x} precision={2} onChange={(v) => onModelChange(patchNode(model, nodeId, { x: v }), true)} />
          <NumField label="y" unit="m" value={node.y} precision={2} onChange={(v) => onModelChange(patchNode(model, nodeId, { y: v }), true)} />
        </div>
      </Section>

      <Section title="تکیه‌گاه" hint="روش مقید‌سازی درجات آزادی">
        <div className="chip-row">
          <CheckChip label="مهار x" checked={support.ux} onChange={(v) => patchSupport({ ux: v })} />
          <CheckChip label="مهار y" checked={support.uy} onChange={(v) => patchSupport({ uy: v })} />
          <CheckChip label="مهار دوران" checked={support.rz} onChange={(v) => patchSupport({ rz: v })} />
        </div>
        <div className="preset-row">
          {PRESETS.map((preset) => {
            const active =
              preset.support.ux === support.ux && preset.support.uy === support.uy && preset.support.rz === support.rz;
            return (
              <button
                key={preset.key}
                type="button"
                className={`preset-btn ${active ? 'is-active' : ''}`}
                onClick={() => patchSupport(preset.support)}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="بار متمرکز گرهی" hint="kN · kN·m">
        <div className="grid-3">
          <NumField label="Fx" value={load.fx} precision={2} onChange={(v) => patchLoad({ fx: v })} />
          <NumField label="Fy" value={load.fy} precision={2} onChange={(v) => patchLoad({ fy: v })} />
          <NumField label="Mz" value={load.mz} precision={2} onChange={(v) => patchLoad({ mz: v })} />
        </div>
        <p className="note">Fx به راست، Fy به بالا و Mz پادساعتگرد مثبت است.</p>
      </Section>
    </>
  );
}

function defaultsFromElement(el: FElement): MemberDefaults {
  return {
    type: el.type,
    E_GPa: Number((el.E / GPa_TO_KN_M2).toFixed(3)),
    A_cm2: Number((el.A / CM2_TO_M2).toFixed(2)),
    I_cm4: el.type === 'frame' ? Number((el.I / CM4_TO_M4).toFixed(1)) : DEFAULT_MEMBER.I_cm4,
  };
}

function ElementInspector({
  model,
  elementId,
  onModelChange,
  onDelete,
}: {
  model: FModel;
  elementId: number;
  onModelChange: (next: FModel, record: boolean) => void;
  onDelete: () => void;
}) {
  const el = model.elements.find((e) => e.id === elementId);
  if (!el) return null;
  const a = model.nodes.find((n) => n.id === el.i);
  const b = model.nodes.find((n) => n.id === el.j);
  const length = a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
  const angle = a && b ? (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI : 0;
  const dist = model.distributed_loads.find((d) => d.element === elementId) ?? { element: elementId, wx: 0, wy: 0 };
  const isFrame = el.type === 'frame';

  const patch = (p: Partial<FElement>) => onModelChange(patchElement(model, elementId, p), true);
  const patchDist = (p: Partial<{ wx: number; wy: number }>) =>
    onModelChange(setDistributedLoad(model, elementId, p), true);

  const setType = (type: 'frame' | 'truss') => {
    if (type === el.type) return;
    const defaults = defaultsFromElement(el);
    onModelChange(
      patchElement(model, elementId, {
        type,
        I: type === 'frame' ? Math.max(el.I, defaults.I_cm4 * CM4_TO_M4) : 0,
        hinge_i: type === 'frame' ? el.hinge_i : false,
        hinge_j: type === 'frame' ? el.hinge_j : false,
      }),
      true,
    );
  };

  return (
    <>
      <SelectionHeader
        title={`عضو ${fmtInt(elementId)}`}
        subtitle={`${isFrame ? 'عضو قاب' : 'عضو خرپا'} · گرهٔ ${fmtInt(el.i)} تا ${fmtInt(el.j)}`}
        onDelete={onDelete}
      />

      <Section title="نوع عضو">
        <Segmented
          options={[
            { value: 'frame', label: 'قاب (خمشی)' },
            { value: 'truss', label: 'خرپا (محوری)' },
          ]}
          value={el.type}
          onChange={(v) => setType(v)}
        />
      </Section>

      <Section title="مشخصات مقطع" hint={isFrame ? 'E، A و I' : 'محوری: E و A'}>
        <div className="grid-2">
          <NumField label="مدول الاستیسیته E" unit="GPa" value={el.E / GPa_TO_KN_M2} precision={3} min={0.01} onChange={(v) => patch({ E: v * GPa_TO_KN_M2 })} />
          <NumField label="سطح مقطع A" unit="cm²" value={el.A / CM2_TO_M2} precision={2} min={0.001} onChange={(v) => patch({ A: v * CM2_TO_M2 })} />
        </div>
        <div className="grid-2">
          <NumField
            label="ممان اینرسی I"
            unit="cm⁴"
            value={el.I / CM4_TO_M4}
            precision={1}
            min={0.001}
            onChange={(v) => patch({ I: v * CM4_TO_M4 })}
          />
          <div className="readout">
            <span className="readout-label">سختی محوری EA</span>
            <span className="readout-value" dir="ltr">{fmt((el.E * el.A) / 1000, 0)} MN</span>
          </div>
        </div>
        {!isFrame ? <p className="note">در عضو خرپایی فقط مدول E و سطح A اثر دارند؛ I استفاده نمی‌شود.</p> : null}
      </Section>

      {isFrame ? (
        <Section title="مفصل‌ها" hint="لنگر انتهایی آزاد می‌شود">
          <div className="chip-row">
            <CheckChip label="مفصل ابتدا" checked={el.hinge_i} onChange={(v) => patch({ hinge_i: v })} />
            <CheckChip label="مفصل انتها" checked={el.hinge_j} onChange={(v) => patch({ hinge_j: v })} />
          </div>
        </Section>
      ) : null}

      {isFrame ? (
        <Section title="بار گستردهٔ یکنواخت" hint="kN/m · سراسری">
          <div className="grid-2">
            <NumField label="wx (افقی)" value={dist.wx} precision={2} onChange={(v) => patchDist({ wx: v })} />
            <NumField label="wy (عمودی)" value={dist.wy} precision={2} onChange={(v) => patchDist({ wy: v })} />
          </div>
          <p className="note">برای بار ثقلی رو به پایین، مقدار wy منفی است (مثلاً ‎−۲۰).</p>
        </Section>
      ) : null}

      <Section title="هندسه">
        <div className="info-grid">
          <div>
            <span className="readout-label">طول عضو</span>
            <span className="readout-value" dir="ltr">{fmt(length, 2)} m</span>
          </div>
          <div>
            <span className="readout-label">زاویه</span>
            <span className="readout-value" dir="ltr">{fmt(angle, 1)}°</span>
          </div>
          <div>
            <span className="readout-label">سختی خمشی EI</span>
            <span className="readout-value" dir="ltr">{fmt(el.E * el.I, 0)} kN·m²</span>
          </div>
        </div>
      </Section>
    </>
  );
}

function DefaultsInspector({
  defaults,
  onDefaultsChange,
}: {
  defaults: MemberDefaults;
  onDefaultsChange: (defaults: MemberDefaults) => void;
}) {
  return (
    <Section title="مشخصات پیش‌فرض عضو جدید" hint="برای اعضای تازه">
      <Segmented
        options={[
          { value: 'frame', label: 'قاب' },
          { value: 'truss', label: 'خرپا' },
        ]}
        value={defaults.type}
        onChange={(type) => onDefaultsChange({ ...defaults, type })}
      />
      <div className="grid-2" style={{ marginTop: 10 }}>
        <NumField label="E" unit="GPa" value={defaults.E_GPa} precision={2} min={0.01} onChange={(v) => onDefaultsChange({ ...defaults, E_GPa: v })} />
        <NumField label="A" unit="cm²" value={defaults.A_cm2} precision={1} min={0.001} onChange={(v) => onDefaultsChange({ ...defaults, A_cm2: v })} />
      </div>
      {defaults.type === 'frame' ? (
        <div className="grid-2">
          <NumField label="I" unit="cm⁴" value={defaults.I_cm4} precision={1} min={0.001} onChange={(v) => onDefaultsChange({ ...defaults, I_cm4: v })} />
        </div>
      ) : null}
    </Section>
  );
}

export function Inspector({ model, selection, defaults, onDefaultsChange, onModelChange, onDelete }: InspectorProps) {
  if (selection?.kind === 'node') {
    return <NodeInspector model={model} nodeId={selection.id} onModelChange={onModelChange} onDelete={onDelete} />;
  }
  if (selection?.kind === 'element') {
    return <ElementInspector model={model} elementId={selection.id} onModelChange={onModelChange} onDelete={onDelete} />;
  }
  return (
    <>
      <div className="empty-card">
        <div className="empty-title">مدلی برای ویرایش انتخاب نشده است</div>
        <p>
          روی یک گره یا عضو کلیک کنید تا مشخصاتش را ویرایش کنید. با ابزار «گره» روی شبکه کلیک کنید و با ابزار «عضو»
          دو گره را به هم وصل کنید. برای جابه‌جایی گره، آن را بکشید؛ برای جابه‌جایی صفحه، پس‌زمینه را بکشید.
        </p>
        <div className="stat-row">
          <span>
            <strong>{fmtInt(model.nodes.length)}</strong> گره
          </span>
          <span>
            <strong>{fmtInt(model.elements.length)}</strong> عضو
          </span>
          <span>
            <strong>{fmtInt(model.supports.length)}</strong> تکیه‌گاه
          </span>
        </div>
      </div>
      <DefaultsInspector defaults={defaults} onDefaultsChange={onDefaultsChange} />
    </>
  );
}
