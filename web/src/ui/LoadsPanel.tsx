import { useEffect, useState } from 'react';
import { fmt, fmtInt } from '../lib/format';
import {
  addCombination,
  addDefaultCombinations,
  addDistributedLoad,
  addLoadCase,
  addNodalLoad,
  addPointLoad,
  removeCombination,
  removeDistributedLoad,
  removeLoadCase,
  removeNodalLoad,
  removePointLoad,
  updateCombination,
  updateDistributedLoad,
  updateLoadCase,
  updateNodalLoad,
  updatePointLoad,
  type Selection,
} from '../model/modelUtils';
import { effectiveLoadCases } from '../solver/analyze';
import type { FDistributedLoad, FModel, FPointLoad } from '../solver/types';
import { CombinationName } from './CombinationName';
import { NumField, Segmented, SelectField } from './fields';
import { IconPlus, IconTrash } from './Icons';

interface LoadsPanelProps {
  model: FModel;
  activeCase: string;
  onActiveCaseChange: (name: string) => void;
  onModelChange: (next: FModel, record: boolean) => void;
  onSelect: (selection: Selection) => void;
  selection: Selection;
}

function CommitTextField({
  value,
  onCommit,
  placeholder,
  dir = 'rtl',
  ariaLabel,
}: {
  value: string;
  onCommit: (value: string) => void;
  placeholder?: string;
  dir?: 'rtl' | 'ltr';
  ariaLabel?: string;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => {
    const next = text.trim();
    if (next !== value) onCommit(next);
    else setText(value);
  };
  return (
    <input
      className="field-input field-text inline-input"
      dir={dir}
      value={text}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
        if (event.key === 'Escape') {
          setText(value);
          (event.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

function elementLength(model: FModel, elementId: number): number {
  const el = model.elements.find((e) => e.id === elementId);
  if (!el) return 0;
  const a = model.nodes.find((n) => n.id === el.i);
  const b = model.nodes.find((n) => n.id === el.j);
  if (!a || !b) return 0;
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function LoadsPanel({
  model,
  activeCase,
  onActiveCaseChange,
  onModelChange,
  onSelect,
  selection,
}: LoadsPanelProps) {
  const cases = effectiveLoadCases(model);
  const caseNames = cases.map((lc) => lc.name);
  const caseOptions = cases.map((lc) => ({
    value: lc.name,
    label: lc.title ? `${lc.name} · ${lc.title}` : lc.name,
  }));
  const frameElements = model.elements.filter((e) => e.type === 'frame');
  const nodeOptions = model.nodes.map((n) => ({ value: String(n.id), label: `گرهٔ ${fmtInt(n.id)}` }));
  const frameOptions = frameElements.map((e) => ({ value: String(e.id), label: `عضو ${fmtInt(e.id)}` }));
  const [newCaseName, setNewCaseName] = useState('');
  const [newCaseTitle, setNewCaseTitle] = useState('');

  const loadCount = (caseName: string): number =>
    model.nodal_loads.filter((l) => (l.load_case ?? 'D') === caseName).length +
    model.distributed_loads.filter((l) => (l.load_case ?? 'D') === caseName).length +
    (model.point_loads ?? []).filter((l) => (l.load_case ?? 'D') === caseName).length;

  const addCase = () => {
    const name = newCaseName.trim();
    if (name === '' || caseNames.includes(name)) return;
    onModelChange(addLoadCase(model, name, newCaseTitle), true);
    onActiveCaseChange(name);
    setNewCaseName('');
    setNewCaseTitle('');
  };

  const addCombo = () => {
    const factors: Record<string, number> = {};
    if (caseNames[0]) factors[caseNames[0]] = caseNames.length === 1 ? 1.4 : 1.2;
    if (caseNames[1]) factors[caseNames[1]] = 1.6;
    onModelChange(addCombination(model, factors), true);
  };

  const addNodal = () => {
    const node = model.nodes[0];
    if (!node) return;
    const added = addNodalLoad(model, node.id, activeCase);
    onModelChange(added.model, true);
    onSelect({ kind: 'node', id: node.id });
  };

  const addDist = () => {
    const el = frameElements[0];
    if (!el) return;
    const added = addDistributedLoad(model, el.id, activeCase, elementLength(model, el.id));
    onModelChange(added.model, true);
    onSelect({ kind: 'element', id: el.id });
  };

  const addPoint = () => {
    const el = frameElements[0];
    if (!el) return;
    const added = addPointLoad(model, el.id, activeCase, elementLength(model, el.id));
    onModelChange(added.model, true);
    onSelect({ kind: 'element', id: el.id });
  };

  const patchDist = (index: number, patch: Partial<Omit<FDistributedLoad, 'element'>>) =>
    onModelChange(updateDistributedLoad(model, index, patch), true);
  const patchPoint = (index: number, patch: Partial<Omit<FPointLoad, 'element'>>) =>
    onModelChange(updatePointLoad(model, index, patch), true);

  return (
    <>
      <section className="group">
        <div className="group-head">
          <h3>حالت‌های بار</h3>
          <span className="group-hint">{fmtInt(cases.length)} حالت</span>
        </div>
        <div className="case-list">
          {cases.map((lc) => {
            const active = lc.name === activeCase;
            return (
              <div key={lc.name} className={`case-row ${active ? 'is-active' : ''}`}>
                <button
                  type="button"
                  className="case-pick"
                  aria-pressed={active}
                  aria-label={`انتخاب حالت ${lc.name} برای افزودن بار`}
                  title={`انتخاب حالت ${lc.name} برای افزودن بار`}
                  onClick={() => onActiveCaseChange(lc.name)}
                >
                  <span className="case-dot" />
                </button>
                <div className="case-fields">
                  <CommitTextField
                    value={lc.name}
                    ariaLabel="نام حالت بار"
                    dir="ltr"
                    onCommit={(v) => {
                      if (v === '' || caseNames.includes(v)) return;
                      onModelChange(updateLoadCase(model, lc.name, { name: v }), true);
                      if (activeCase === lc.name) onActiveCaseChange(v);
                    }}
                  />
                  <CommitTextField
                    value={lc.title ?? ''}
                    ariaLabel="عنوان حالت بار"
                    placeholder="عنوان (اختیاری)"
                    onCommit={(v) => onModelChange(updateLoadCase(model, lc.name, { title: v }), true)}
                  />
                </div>
                <span className="case-count" title="تعداد بارها">
                  {fmtInt(loadCount(lc.name))} بار
                </span>
                <button
                  type="button"
                  className="icon-btn danger"
                  title={cases.length <= 1 ? 'حداقل یک حالت بار لازم است' : 'حذف حالت بار'}
                  aria-label="حذف حالت بار"
                  disabled={cases.length <= 1}
                  onClick={() => {
                    onModelChange(removeLoadCase(model, lc.name), true);
                    if (activeCase === lc.name) {
                      const next = caseNames.find((n) => n !== lc.name);
                      if (next) onActiveCaseChange(next);
                    }
                  }}
                >
                  <IconTrash size={15} />
                </button>
              </div>
            );
          })}
        </div>
        <div className="add-row">
          <input
            className="field-input field-text"
            dir="ltr"
            placeholder="نام حالت (مثلاً S)"
            aria-label="نام حالت بار جدید"
            value={newCaseName}
            maxLength={12}
            onChange={(event) => setNewCaseName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') addCase();
            }}
          />
          <input
            className="field-input field-text"
            placeholder="عنوان (اختیاری)"
            aria-label="عنوان حالت بار جدید"
            value={newCaseTitle}
            onChange={(event) => setNewCaseTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') addCase();
            }}
          />
          <button type="button" className="mini-btn" onClick={addCase} disabled={newCaseName.trim() === ''}>
            <IconPlus size={14} />
            <span>افزودن</span>
          </button>
        </div>
        <p className="note">بارهای بدون حالت، به حالت پیش‌فرض D تعلق دارند. حالت فعال برای بارهای جدید: «{activeCase}».</p>
      </section>

      <section className="group">
        <div className="group-head">
          <h3>ترکیب‌های بار</h3>
          <span className="group-hint">جمع خطی حالت‌ها</span>
        </div>
        {(model.combinations ?? []).length === 0 ? (
          <p className="note">
            ترکیبی تعریف نشده است؛ پوش نتایج روی حالت‌های بار ساخته می‌شود. با دکمهٔ «ترکیب‌های پیش‌فرض» ده قالب بسط‌یافته برای
            حالت‌های D/L/W/E بر پایهٔ مبحث نهم (ویرایش پنجم، جدول ۹-۷-۱) مانند ۱٫۴D، ۱٫۲D+۱٫۶L و ۱٫۲D+۱٫۰L±۱٫۶W اضافه می‌شوند.
          </p>
        ) : (
          <div className="combo-list">
            {(model.combinations ?? []).map((combo, idx) => (
              <div key={`${combo.name}-${idx}`} className="combo-card">
                <div className="combo-head">
                  <CombinationName name={combo.name} className="combo-name" />
                  <button
                    type="button"
                    className="icon-btn danger"
                    title="حذف ترکیب"
                    aria-label="حذف ترکیب"
                    onClick={() => onModelChange(removeCombination(model, idx), true)}
                  >
                    <IconTrash size={15} />
                  </button>
                </div>
                <div className="combo-factors">
                  {caseNames.map((name) => (
                    <NumField
                      key={name}
                      label={name}
                      value={combo.factors[name] ?? 0}
                      precision={2}
                      step={0.05}
                      min={-10}
                      max={10}
                      compact
                      hint={`ضریب حالت ${name}؛ محدوده ±۱۰`}
                      onChange={(v) => onModelChange(updateCombination(model, idx, { ...combo.factors, [name]: v }), true)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="button-row">
          <button type="button" className="mini-btn" onClick={addCombo} disabled={caseNames.length === 0}>
            <IconPlus size={14} />
            <span>افزودن ترکیب</span>
          </button>
          <button type="button" className="mini-btn" onClick={() => onModelChange(addDefaultCombinations(model), true)}>
            <span>ترکیب‌های پیش‌فرض</span>
          </button>
        </div>
        <p className="note combo-note">
          ساده‌شدهٔ جدول ۹-۷-۱ برای حالت‌های D، L، W و E؛ بارهای Lr، S و R پوشش داده نمی‌شوند.
        </p>
      </section>

      <section className="group">
        <div className="group-head">
          <h3>بارهای گرهی</h3>
          <span className="group-hint">kN · kN·m</span>
          <button type="button" className="mini-btn" onClick={addNodal} disabled={model.nodes.length === 0}>
            <IconPlus size={14} />
            <span>افزودن</span>
          </button>
        </div>
        {model.nodal_loads.length === 0 ? (
          <p className="note">بار گرهی ثبت نشده است.</p>
        ) : (
          <div className="load-list">
            {model.nodal_loads.map((load, idx) => (
              <div
                key={idx}
                className={`load-card ${selection?.kind === 'node' && selection.id === load.node ? 'is-selected' : ''}`}
                onClick={() => onSelect({ kind: 'node', id: load.node })}
              >
                <div className="load-card-head">
                  <SelectField
                    ariaLabel="گره بار گرهی"
                    value={String(load.node)}
                    options={nodeOptions}
                    onChange={(v) => onModelChange(updateNodalLoad(model, idx, { node: Number(v) }), true)}
                  />
                  <SelectField
                    ariaLabel="حالت بار گرهی"
                    value={load.load_case ?? 'D'}
                    options={caseOptions}
                    onChange={(v) => onModelChange(updateNodalLoad(model, idx, { load_case: v }), true)}
                  />
                  <button
                    type="button"
                    className="icon-btn danger"
                    title="حذف بار"
                    aria-label="حذف بار گرهی"
                    onClick={(event) => {
                      event.stopPropagation();
                      onModelChange(removeNodalLoad(model, idx), true);
                    }}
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
            ))}
          </div>
        )}
      </section>

      <section className="group">
        <div className="group-head">
          <h3>بارهای گسترده</h3>
          <span className="group-hint">kN/m · یکنواخت، ذوزنقه‌ای، جزئی</span>
          <button type="button" className="mini-btn" onClick={addDist} disabled={frameElements.length === 0}>
            <IconPlus size={14} />
            <span>افزودن</span>
          </button>
        </div>
        {model.distributed_loads.length === 0 ? (
          <p className="note">بار گسترده‌ای ثبت نشده است.</p>
        ) : (
          <div className="load-list">
            {model.distributed_loads.map((dl, idx) => {
              const L = elementLength(model, dl.element);
              const a = dl.a ?? 0;
              const b = dl.b ?? L;
              return (
                <div
                  key={idx}
                  className={`load-card ${selection?.kind === 'element' && selection.id === dl.element ? 'is-selected' : ''}`}
                  onClick={() => onSelect({ kind: 'element', id: dl.element })}
                >
                  <div className="load-card-head">
                    <SelectField
                      ariaLabel="عضو بار گسترده"
                      value={String(dl.element)}
                      options={frameOptions}
                      onChange={(v) => onModelChange(updateDistributedLoad(model, idx, { element: Number(v) }), true)}
                    />
                    <SelectField
                      ariaLabel="حالت بار گسترده"
                      value={dl.load_case ?? 'D'}
                      options={caseOptions}
                      onChange={(v) => patchDist(idx, { load_case: v })}
                    />
                    <button
                      type="button"
                      className="icon-btn danger"
                      title="حذف بار"
                      aria-label="حذف بار گسترده"
                      onClick={(event) => {
                        event.stopPropagation();
                        onModelChange(removeDistributedLoad(model, idx), true);
                      }}
                    >
                      <IconTrash size={15} />
                    </button>
                  </div>
                  <div className="grid-2">
                    <NumField label="wx ابتدا" unit="kN/m" value={dl.wx} precision={2} onChange={(v) => patchDist(idx, { wx: v })} />
                    <NumField label="wy ابتدا" unit="kN/m" value={dl.wy} precision={2} onChange={(v) => patchDist(idx, { wy: v })} />
                    <NumField label="wx انتها" unit="kN/m" value={dl.wx2 ?? dl.wx} precision={2} onChange={(v) => patchDist(idx, { wx2: v })} />
                    <NumField label="wy انتها" unit="kN/m" value={dl.wy2 ?? dl.wy} precision={2} onChange={(v) => patchDist(idx, { wy2: v })} />
                  </div>
                  <div className="grid-2">
                    <NumField
                      label="شروع بازه a"
                      unit="m"
                      value={a}
                      precision={2}
                      min={0}
                      max={L}
                      hint={`0 ≤ a < b ≤ ${fmt(L, 2)} m`}
                      onChange={(v) => patchDist(idx, { a: v })}
                    />
                    <NumField
                      label="پایان بازه b"
                      unit="m"
                      value={b}
                      precision={2}
                      min={0}
                      max={L}
                      hint={`0 ≤ a < b ≤ ${fmt(L, 2)} m`}
                      onChange={(v) => patchDist(idx, { b: v })}
                    />
                  </div>
                  <div className="load-card-foot">
                    <Segmented
                      ariaLabel="محورهای بار گسترده"
                      options={[
                        { value: 'global', label: 'محورهای سراسری' },
                        { value: 'local', label: 'محورهای محلی' },
                      ]}
                      value={dl.axes ?? 'global'}
                      onChange={(v) => patchDist(idx, { axes: v as 'global' | 'local' })}
                    />
                    <span className="load-len" dir="ltr">L = {fmt(L, 2)} m</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <p className="note">
          برای بار ثقلی رو به پایین wy منفی است. اگر «مقدار انتها»ی wx و wy برابر ابتدا باشد بار یکنواخت است؛ بازهٔ a تا b
          بار جزئی می‌سازد.
        </p>
      </section>

      <section className="group">
        <div className="group-head">
          <h3>بارهای متمرکز عضو</h3>
          <span className="group-hint">kN · موقعیت a از گرهٔ i</span>
          <button type="button" className="mini-btn" onClick={addPoint} disabled={frameElements.length === 0}>
            <IconPlus size={14} />
            <span>افزودن</span>
          </button>
        </div>
        {(model.point_loads ?? []).length === 0 ? (
          <p className="note">بار متمرکز روی عضو ثبت نشده است.</p>
        ) : (
          <div className="load-list">
            {(model.point_loads ?? []).map((pl, idx) => {
              const L = elementLength(model, pl.element);
              return (
                <div
                  key={idx}
                  className={`load-card ${selection?.kind === 'element' && selection.id === pl.element ? 'is-selected' : ''}`}
                  onClick={() => onSelect({ kind: 'element', id: pl.element })}
                >
                  <div className="load-card-head">
                    <SelectField
                      ariaLabel="عضو بار متمرکز"
                      value={String(pl.element)}
                      options={frameOptions}
                      onChange={(v) => onModelChange(updatePointLoad(model, idx, { element: Number(v) }), true)}
                    />
                    <SelectField
                      ariaLabel="حالت بار متمرکز"
                      value={pl.load_case ?? 'D'}
                      options={caseOptions}
                      onChange={(v) => patchPoint(idx, { load_case: v })}
                    />
                    <button
                      type="button"
                      className="icon-btn danger"
                      title="حذف بار"
                      aria-label="حذف بار متمرکز"
                      onClick={(event) => {
                        event.stopPropagation();
                        onModelChange(removePointLoad(model, idx), true);
                      }}
                    >
                      <IconTrash size={15} />
                    </button>
                  </div>
                  <div className="grid-3">
                    <NumField
                      label="موقعیت a"
                      unit="m"
                      value={pl.a}
                      precision={2}
                      min={0}
                      max={L}
                      hint={`0 < a < ${fmt(L, 2)} m`}
                      onChange={(v) => patchPoint(idx, { a: v })}
                    />
                    <NumField label="Fx" unit="kN" value={pl.fx} precision={2} onChange={(v) => patchPoint(idx, { fx: v })} />
                    <NumField label="Fy" unit="kN" value={pl.fy} precision={2} onChange={(v) => patchPoint(idx, { fy: v })} />
                  </div>
                  <div className="load-card-foot">
                    <Segmented
                      ariaLabel="محورهای بار متمرکز"
                      options={[
                        { value: 'global', label: 'سراسری' },
                        { value: 'local', label: 'محلی' },
                      ]}
                      value={pl.axes ?? 'global'}
                      onChange={(v) => patchPoint(idx, { axes: v as 'global' | 'local' })}
                    />
                    <span className="load-len" dir="ltr">L = {fmt(L, 2)} m</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
