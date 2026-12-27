import { fmt, fmtInt } from '../lib/format';
import {
  CM2_TO_M2,
  CM4_TO_M4,
  DEFAULT_MEMBER,
  GPa_TO_KN_M2,
  addNodalLoad,
  patchElement,
  patchNode,
  removeNodalLoad,
  setSupport,
  updateNodalLoad,
  withMaterial,
  withSection,
  type MemberDefaults,
  type Selection,
} from '../model/modelUtils';
import { effectiveLoadCases } from '../solver/analyze';
import { limitText } from '../solver/limits';
import { PROFILE_BY_NAME, STEEL_PROFILES } from '../solver/presets';
import type { FElement, FMaterial, FModel, FSection, FSupport } from '../solver/types';
import { CheckChip, NumField, Segmented, SelectField, TextField } from './fields';
import { IconDuplicate, IconLoads, IconTrash } from './Icons';

interface InspectorProps {
  model: FModel;
  selection: Selection;
  defaults: MemberDefaults;
  onDefaultsChange: (defaults: MemberDefaults) => void;
  onModelChange: (next: FModel, record: boolean) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onOpenLoads: () => void;
  activeCase: string;
  onModelMetaChange: (patch: { name?: string; description?: string }) => void;
}

function Section({ title, children, hint, action }: { title: string; children: React.ReactNode; hint?: string; action?: React.ReactNode }) {
  return (
    <section className="group">
      <div className="group-head">
        <h3>{title}</h3>
        {hint ? <span className="group-hint">{hint}</span> : null}
        {action}
      </div>
      {children}
    </section>
  );
}

function SelectionHeader({
  title,
  subtitle,
  onDelete,
  onDuplicate,
}: {
  title: string;
  subtitle: string;
  onDelete: () => void;
  onDuplicate: () => void;
}) {
  return (
    <div className="selection-head">
      <div>
        <div className="selection-title">{title}</div>
        <div className="selection-sub">{subtitle}</div>
      </div>
      <div className="selection-actions">
        <button type="button" className="ghost-btn" onClick={onDuplicate} title="تکرار (Ctrl+D)">
          <IconDuplicate size={15} />
          <span>تکرار</span>
        </button>
        <button type="button" className="ghost-btn danger" onClick={onDelete} title="حذف (Delete)">
          <IconTrash size={15} />
          <span>حذف</span>
        </button>
      </div>
    </div>
  );
}

const SUPPORT_PRESETS: Array<{ key: string; label: string; support: Omit<FSupport, 'node'> }> = [
  { key: 'fixed', label: 'گیردار', support: { ux: true, uy: true, rz: true } },
  { key: 'pin', label: 'لولایی', support: { ux: true, uy: true, rz: false } },
  { key: 'roller', label: 'غلتکی', support: { ux: false, uy: true, rz: false } },
  { key: 'inclined', label: 'غلتک مایل', support: { ux: false, uy: true, rz: false, angle: 30 } },
  { key: 'free', label: 'آزاد', support: { ux: false, uy: false, rz: false } },
];

function NodeInspector({
  model,
  nodeId,
  activeCase,
  onModelChange,
  onDelete,
  onDuplicate,
}: {
  model: FModel;
  nodeId: number;
  activeCase: string;
  onModelChange: (next: FModel, record: boolean) => void;
  onDelete: () => void;
  onDuplicate: () => void;
}) {
  const node = model.nodes.find((n) => n.id === nodeId);
  if (!node) return null;
  const support = model.supports.find((s) => s.node === nodeId) ?? { node: nodeId, ux: false, uy: false, rz: false };
  const angle = support.angle ?? 0;
  const hasSupport = support.ux || support.uy || support.rz;
  const loadIndices = model.nodal_loads.map((l, i) => (l.node === nodeId ? i : -1)).filter((i) => i >= 0);
  const cases = effectiveLoadCases(model);

  const patchSupport = (patch: Partial<Omit<FSupport, 'node'>>) => onModelChange(setSupport(model, nodeId, patch), true);
  const presetActive = (preset: (typeof SUPPORT_PRESETS)[number]) => {
    const s = preset.support;
    if (s.ux !== support.ux || s.uy !== support.uy || s.rz !== support.rz) return false;
    if (preset.key === 'inclined') return Math.abs(angle) > 1e-9;
    return Math.abs(angle) < 1e-9;
  };

  return (
    <>
      <SelectionHeader
        title={`گرهٔ ${fmtInt(nodeId)}`}
        subtitle="گرهٔ سازه"
        onDelete={onDelete}
        onDuplicate={onDuplicate}
      />

      <Section title="مختصات" hint="متر">
        <div className="grid-2">
          <NumField
            label="x"
            unit="m"
            value={node.x}
            precision={2}
            hint={`محدوده مجاز: ${limitText('coord_m')}`}
            onChange={(v) => onModelChange(patchNode(model, nodeId, { x: v }), true)}
          />
          <NumField
            label="y"
            unit="m"
            value={node.y}
            precision={2}
            hint={`محدوده مجاز: ${limitText('coord_m')}`}
            onChange={(v) => onModelChange(patchNode(model, nodeId, { y: v }), true)}
          />
        </div>
      </Section>

      <Section title="تکیه‌گاه" hint="مهار درجات آزادی">
        <div className="preset-row">
          {SUPPORT_PRESETS.map((preset) => (
            <button
              key={preset.key}
              type="button"
              className={`preset-btn ${presetActive(preset) ? 'is-active' : ''}`}
              onClick={() => {
                if (preset.key === 'inclined') {
                  patchSupport({ ux: false, uy: true, rz: false, angle: angle === 0 ? 30 : angle });
                } else {
                  patchSupport({ ...preset.support, angle: 0 });
                }
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="chip-row">
          <CheckChip label="مهار x′" checked={support.ux} onChange={(v) => patchSupport({ ux: v })} />
          <CheckChip label="مهار y′" checked={support.uy} onChange={(v) => patchSupport({ uy: v })} />
          <CheckChip label="مهار دوران" checked={support.rz} onChange={(v) => patchSupport({ rz: v })} />
        </div>
        {hasSupport ? (
          <div className="grid-2">
            <NumField
              label="زاویهٔ تکیه‌گاه"
              unit="°"
              value={angle}
              precision={1}
              min={0}
              max={360}
              hint={`چرخش پادساعتگرد محورهای محلی؛ محدوده ${limitText('angle_deg')}`}
              onChange={(v) => patchSupport({ angle: v })}
            />
            <div className="readout">
              <span className="readout-label">محورهای محلی</span>
              <span className="readout-value" dir="ltr">
                {Math.abs(angle) < 1e-9 ? 'global' : `${fmt(angle, 0)}° CCW`}
              </span>
            </div>
          </div>
        ) : null}
        {hasSupport ? (
          <div className="sub-block">
            <div className="sub-head">
              <span>نشست تکیه‌گاه</span>
              <span className="sub-hint">جابه‌جایی اجباری؛ صفر یعنی بدون نشست</span>
            </div>
            <div className="grid-3">
              <NumField
                label="نشست افقی"
                unit="mm"
                value={(support.settle_ux ?? 0) * 1000}
                precision={2}
                min={-1000}
                max={1000}
                hint="settle_ux در مختصات سراسری"
                onChange={(v) => patchSupport({ settle_ux: v / 1000 })}
              />
              <NumField
                label="نشست عمودی"
                unit="mm"
                value={(support.settle_uy ?? 0) * 1000}
                precision={2}
                min={-1000}
                max={1000}
                hint="settle_uy در مختصات سراسری؛ منفی یعنی پایین‌رفتن"
                onChange={(v) => patchSupport({ settle_uy: v / 1000 })}
              />
              <NumField
                label="دوران اجباری"
                unit="mrad"
                value={(support.settle_rz ?? 0) * 1000}
                precision={2}
                min={-100}
                max={100}
                hint="settle_rz بر حسب رادیان"
                onChange={(v) => patchSupport({ settle_rz: v / 1000 })}
              />
            </div>
          </div>
        ) : null}
        <p className="note">
          زاویهٔ تکیه‌گاه محورهای محلی را پادساعتگرد می‌چرخاند؛ مهارها و واکنش‌ها در راستای محورهای محلی‌اند و نشست در
          راستای سراسری تعریف می‌شود.
        </p>
      </Section>

      <Section
        title="بارهای گرهی"
        hint="kN · kN·m"
        action={
          <button
            type="button"
            className="mini-btn"
            onClick={() => onModelChange(addNodalLoad(model, nodeId, activeCase).model, true)}
          >
            + افزودن بار
          </button>
        }
      >
        {loadIndices.length === 0 ? (
          <p className="note">بار گرهی روی این گره ثبت نشده است.</p>
        ) : (
          <div className="load-list">
            {loadIndices.map((idx) => {
              const load = model.nodal_loads[idx];
              return (
                <div key={idx} className="load-card">
                  <div className="load-card-head">
                    <SelectField
                      value={load.load_case ?? 'D'}
                      options={cases.map((lc) => ({ value: lc.name, label: lc.title ? `${lc.name} · ${lc.title}` : lc.name }))}
                      onChange={(v) => onModelChange(updateNodalLoad(model, idx, { load_case: v }), true)}
                    />
                    <button
                      type="button"
                      className="icon-btn danger"
                      title="حذف بار"
                      aria-label="حذف بار"
                      onClick={() => onModelChange(removeNodalLoad(model, idx), true)}
                    >
                      <IconTrash size={15} />
                    </button>
                  </div>
                  <div className="grid-3">
                    <NumField label="Fx" unit="kN" value={load.fx} precision={2} onChange={(v) => onModelChange(updateNodalLoad(model, idx, { fx: v }), true)} />
                    <NumField label="Fy" unit="kN" value={load.fy} precision={2} onChange={(v) => onModelChange(updateNodalLoad(model, idx, { fy: v }), true)} />
                    <NumField label="Mz" unit="kN·m" value={load.mz} precision={2} onChange={(v) => onModelChange(updateNodalLoad(model, idx, { mz: v }), true)} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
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
  onDuplicate,
  onOpenLoads,
}: {
  model: FModel;
  elementId: number;
  onModelChange: (next: FModel, record: boolean) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onOpenLoads: () => void;
}) {
  const el = model.elements.find((e) => e.id === elementId);
  if (!el) return null;
  const a = model.nodes.find((n) => n.id === el.i);
  const b = model.nodes.find((n) => n.id === el.j);
  const length = a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
  const angle = a && b ? (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI : 0;
  const isFrame = el.type === 'frame';
  const distCount = model.distributed_loads.filter((d) => d.element === elementId).length;
  const pointCount = (model.point_loads ?? []).filter((p) => p.element === elementId).length;

  const patch = (p: Partial<FElement>) => onModelChange(patchElement(model, elementId, p), true);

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

  const materialPreset: FMaterial['preset'] = el.material?.preset ?? 'custom';
  const sectionPreset: FSection['preset'] = el.section?.preset ?? 'custom';
  const fc = el.material?.fc ?? 30;
  const rectB = el.section?.b ?? 300;
  const rectH = el.section?.h ?? 600;
  const profile = el.section?.profile && PROFILE_BY_NAME[el.section.profile] ? el.section.profile : STEEL_PROFILES[0].name;

  return (
    <>
      <SelectionHeader
        title={`عضو ${fmtInt(elementId)}`}
        subtitle={`${isFrame ? 'عضو قاب' : 'عضو خرپا'} · گرهٔ ${fmtInt(el.i)} تا ${fmtInt(el.j)}`}
        onDelete={onDelete}
        onDuplicate={onDuplicate}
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

      <Section title="مصالح" hint="پیش‌فرض‌ها E را تنظیم می‌کنند">
        <Segmented
          options={[
            { value: 'steel', label: 'فولاد' },
            { value: 'concrete', label: 'بتن' },
            { value: 'custom', label: 'سفارشی' },
          ]}
          value={materialPreset}
          onChange={(v) => {
            if (v === 'steel') onModelChange(withMaterial(model, elementId, { preset: 'steel' }), true);
            else if (v === 'concrete') onModelChange(withMaterial(model, elementId, { preset: 'concrete', fc }), true);
            else onModelChange(withMaterial(model, elementId, { preset: 'custom' }), true);
          }}
        />
        {materialPreset === 'concrete' ? (
          <div className="grid-2">
            <NumField
              label="مقاومت فشاری f'c"
              unit="MPa"
              value={fc}
              precision={1}
              min={10}
              max={100}
              hint={`E = 4.7√f'c GPa (ACI 318)؛ محدوده ${limitText('fc_MPa')}`}
              onChange={(v) => onModelChange(withMaterial(model, elementId, { preset: 'concrete', fc: v }), true)}
            />
            <div className="readout">
              <span className="readout-label">مدول الاستیسیته</span>
              <span className="readout-value" dir="ltr">{fmt(el.E / GPa_TO_KN_M2, 2)} GPa</span>
            </div>
          </div>
        ) : materialPreset === 'steel' ? (
          <p className="note">فولاد با E = ۲۰۰ GPa (۲×۱۰⁸ kN/m²) اعمال شد.</p>
        ) : (
          <p className="note">مصالح سفارشی: مقدار E را دستی وارد کنید.</p>
        )}
      </Section>

      <Section title="مقطع" hint="پیش‌فرض‌ها A و I را تنظیم می‌کنند">
        <Segmented
          options={[
            { value: 'rect', label: 'مستطیلی' },
            { value: 'steel', label: 'پروفیل فولادی' },
            { value: 'custom', label: 'سفارشی' },
          ]}
          value={sectionPreset}
          onChange={(v) => {
            if (v === 'rect') onModelChange(withSection(model, elementId, { preset: 'rect', b: rectB, h: rectH }), true);
            else if (v === 'steel') onModelChange(withSection(model, elementId, { preset: 'steel', profile }), true);
            else onModelChange(withSection(model, elementId, { preset: 'custom' }), true);
          }}
        />
        {sectionPreset === 'rect' ? (
          <>
            <div className="grid-2">
              <NumField
                label="عرض b"
                unit="mm"
                value={rectB}
                precision={0}
                min={50}
                max={5000}
                hint={`محدوده ${limitText('rect_mm')}`}
                onChange={(v) => onModelChange(withSection(model, elementId, { preset: 'rect', b: v, h: rectH }), true)}
              />
              <NumField
                label="ارتفاع h"
                unit="mm"
                value={rectH}
                precision={0}
                min={50}
                max={5000}
                hint={`محدوده ${limitText('rect_mm')}`}
                onChange={(v) => onModelChange(withSection(model, elementId, { preset: 'rect', b: rectB, h: v }), true)}
              />
            </div>
            <div className="readout">
              <span className="readout-label">مقادیر محاسبه‌شده</span>
              <span className="readout-value" dir="ltr">
                A = {fmt(el.A / CM2_TO_M2, 0)} cm² · I = {fmt(el.I / CM4_TO_M4, 0)} cm⁴
              </span>
            </div>
          </>
        ) : sectionPreset === 'steel' ? (
          <SelectField
            label="پروفیل IPE / HEA (EN 10365)"
            value={profile}
            options={STEEL_PROFILES.map((p) => ({
              value: p.name,
              label: `${p.name} — A=${p.A_cm2} cm² · I=${p.I_cm4} cm⁴`,
            }))}
            onChange={(v) => onModelChange(withSection(model, elementId, { preset: 'steel', profile: v }), true)}
          />
        ) : (
          <p className="note">مقطع سفارشی: مقادیر A و I را دستی وارد کنید.</p>
        )}
      </Section>

      <Section title="مشخصات مقطع" hint={isFrame ? 'E، A و I' : 'محوری: E و A'}>
        <div className="grid-2">
          <NumField
            label="مدول الاستیسیته E"
            unit="GPa"
            value={el.E / GPa_TO_KN_M2}
            precision={3}
            min={1}
            max={1000}
            hint={`محدوده ${limitText('E_GPa')}`}
            onChange={(v) => patch({ E: v * GPa_TO_KN_M2, material: { preset: 'custom' } })}
          />
          <NumField
            label="سطح مقطع A"
            unit="cm²"
            value={el.A / CM2_TO_M2}
            precision={2}
            min={0.1}
            max={10000}
            hint={`محدوده ${limitText('A_cm2')}`}
            onChange={(v) => patch({ A: v * CM2_TO_M2, section: { preset: 'custom' } })}
          />
        </div>
        <div className="grid-2">
          <NumField
            label="ممان اینرسی I"
            unit="cm⁴"
            value={el.I / CM4_TO_M4}
            precision={1}
            min={0.01}
            max={1e8}
            disabled={!isFrame}
            hint={`محدوده ${limitText('I_cm4')}`}
            onChange={(v) => patch({ I: v * CM4_TO_M4, section: { preset: 'custom' } })}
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

      <Section title="بارهای عضو" hint={`${fmtInt(distCount)} گسترده · ${fmtInt(pointCount)} متمرکز`}>
        <button type="button" className="wide-btn" onClick={onOpenLoads}>
          <IconLoads size={16} />
          <span>مدیریت بارهای عضو در تب «بارها»</span>
        </button>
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
        <NumField label="E" unit="GPa" value={defaults.E_GPa} precision={2} min={1} max={1000} onChange={(v) => onDefaultsChange({ ...defaults, E_GPa: v })} />
        <NumField label="A" unit="cm²" value={defaults.A_cm2} precision={1} min={0.1} max={10000} onChange={(v) => onDefaultsChange({ ...defaults, A_cm2: v })} />
      </div>
      {defaults.type === 'frame' ? (
        <div className="grid-2">
          <NumField label="I" unit="cm⁴" value={defaults.I_cm4} precision={1} min={0.01} max={1e8} onChange={(v) => onDefaultsChange({ ...defaults, I_cm4: v })} />
        </div>
      ) : null}
    </Section>
  );
}

export function Inspector({
  model,
  selection,
  defaults,
  onDefaultsChange,
  onModelChange,
  onDelete,
  onDuplicate,
  onOpenLoads,
  activeCase,
  onModelMetaChange,
}: InspectorProps) {
  if (selection?.kind === 'node') {
    return (
      <NodeInspector
        model={model}
        nodeId={selection.id}
        activeCase={activeCase}
        onModelChange={onModelChange}
        onDelete={onDelete}
        onDuplicate={onDuplicate}
      />
    );
  }
  if (selection?.kind === 'element') {
    return (
      <ElementInspector
        model={model}
        elementId={selection.id}
        onModelChange={onModelChange}
        onDelete={onDelete}
        onDuplicate={onDuplicate}
        onOpenLoads={onOpenLoads}
      />
    );
  }
  return (
    <>
      <Section title="مشخصات مدل">
        <TextField label="نام مدل" value={model.name} onChange={(v) => onModelMetaChange({ name: v })} />
        <TextField
          label="توضیح"
          value={model.description ?? ''}
          onChange={(v) => onModelMetaChange({ description: v })}
          placeholder="توضیح کوتاه مدل، بارگذاری و فرضیات"
          multiline
        />
      </Section>
      <div className="empty-card">
        <div className="empty-title">گره یا عضوی انتخاب نشده است</div>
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
          <span>
            <strong>{fmtInt(model.nodal_loads.length + model.distributed_loads.length + (model.point_loads?.length ?? 0))}</strong> بار
          </span>
        </div>
      </div>
      <DefaultsInspector defaults={defaults} onDefaultsChange={onDefaultsChange} />
    </>
  );
}
