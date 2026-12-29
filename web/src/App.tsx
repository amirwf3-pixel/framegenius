import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { clamp, fmtInt } from './lib/format';
import { EXAMPLES, type Example } from './model/examples';
import {
  DEFAULT_MEMBER,
  duplicateSelection,
  sanitizeModel,
  withoutElement,
  withoutNode,
  type MemberDefaults,
  type Selection,
} from './model/modelUtils';
import { AnalysisError, analyzeFull, effectiveLoadCases, validateModel } from './solver/analyze';
import { modelDxf, resultsCsv } from './solver/export';
import type { FModel, FullAnalysis } from './solver/types';
import { CanvasView, type DiagramState, type Tool, type ViewSource } from './ui/CanvasView';
import { Inspector } from './ui/Inspector';
import { LoadsPanel } from './ui/LoadsPanel';
import { ResultsPanel } from './ui/ResultsPanel';
import { ReportModal, type ReportFigureMeta } from './ui/ReportModal';
import { ShortcutsModal } from './ui/ShortcutsModal';
import {
  IconAlert,
  IconChevron,
  IconDownload,
  IconFile,
  IconGrid,
  IconKeyboard,
  IconLayers,
  IconLoads,
  IconPrint,
  IconRedo,
  IconSidebar,
  IconTable,
  IconUndo,
  IconUpload,
  Logo,
} from './ui/Icons';

type Tab = 'model' | 'loads' | 'results';

const DEFAULT_DIAGRAM: DiagramState = { moment: true, shear: false, axial: false, deformed: true, loads: true };

const BLANK_MODEL: FModel = {
  name: 'مدل جدید',
  description: '',
  nodes: [],
  elements: [],
  supports: [],
  nodal_loads: [],
  distributed_loads: [],
  point_loads: [],
};

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function defaultViewFor(model: FModel): string {
  if ((model.combinations ?? []).length > 0) return 'envelope';
  return effectiveLoadCases(model)[0]?.name ?? 'D';
}

function download(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function App() {
  const [model, setModel] = useState<FModel>(() => clone(EXAMPLES[0].model));
  const [exampleKey, setExampleKey] = useState<string>(EXAMPLES[0].key);
  const [selection, setSelection] = useState<Selection>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [diagram, setDiagram] = useState<DiagramState>(DEFAULT_DIAGRAM);
  const [defaults, setDefaults] = useState<MemberDefaults>(DEFAULT_MEMBER);
  const [fitKey, setFitKey] = useState(1);
  const [tab, setTab] = useState<Tab>('results');
  const [viewSource, setViewSource] = useState<string>(() => defaultViewFor(EXAMPLES[0].model));
  const [activeCase, setActiveCase] = useState<string>('D');
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelWidth, setPanelWidth] = useState(() => (typeof window !== 'undefined' && window.innerWidth <= 1180 ? 390 : 440));
  const [past, setPast] = useState<FModel[]>([]);
  const [future, setFuture] = useState<FModel[]>([]);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [svgMarkup, setSvgMarkup] = useState<string | null>(null);
  const [reportFigureMeta, setReportFigureMeta] = useState<ReportFigureMeta | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const resizeRef = useRef<{ startX: number; startWidth: number; onLeft: boolean } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => () => document.body.classList.remove('is-resizing-panel'), []);

  const { full, error } = useMemo<{ full: FullAnalysis | null; error: string | null }>(() => {
    const issues = validateModel(model);
    if (issues.length > 0) return { full: null, error: issues[0] };
    try {
      return { full: analyzeFull(model, 41), error: null };
    } catch (err) {
      const message = err instanceof AnalysisError || err instanceof Error ? err.message : 'خطای نامشخص در تحلیل';
      return { full: null, error: message };
    }
  }, [model]);

  const sources: ViewSource[] = useMemo(
    () =>
      full
        ? full.results.map((cr) => ({ name: cr.name, kind: cr.kind, factors: cr.factors }))
        : [],
    [full],
  );

  const effectiveViewSource = useMemo(() => {
    if (!full) return viewSource;
    if (viewSource === 'envelope') return 'envelope';
    if (full.results.some((cr) => cr.name === viewSource)) return viewSource;
    return full.combinations.length > 0 ? 'envelope' : (full.cases[0]?.name ?? 'D');
  }, [full, viewSource]);

  const isEnvelope = effectiveViewSource === 'envelope' && full !== null;
  const activeResult = isEnvelope ? null : (full?.results.find((cr) => cr.name === effectiveViewSource)?.result ?? full?.primary ?? null);

  const loadFactors = useMemo<Record<string, number>>(() => {
    const out: Record<string, number> = {};
    if (isEnvelope) return out;
    if (activeResult) {
      for (const [name, factor] of activeResult.factors) out[name] = factor;
      return out;
    }
    return out;
  }, [activeResult, isEnvelope, model]);

  const caseNames = useMemo(() => effectiveLoadCases(model).map((lc) => lc.name), [model]);
  const effectiveActiveCase = caseNames.includes(activeCase) ? activeCase : (caseNames[0] ?? 'D');

  const updateModel = useCallback(
    (next: FModel, record: boolean) => {
      if (record) {
        setPast((stack) => [...stack.slice(-49), clone(model)]);
        setFuture([]);
      }
      setModel(next);
    },
    [model],
  );

  const undo = useCallback(() => {
    setPast((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setFuture((f) => [clone(model), ...f.slice(0, 49)]);
      setModel(previous);
      return stack.slice(0, -1);
    });
  }, [model]);

  const redo = useCallback(() => {
    setFuture((stack) => {
      if (stack.length === 0) return stack;
      const [next, ...rest] = stack;
      setPast((p) => [...p.slice(-49), clone(model)]);
      setModel(next);
      return rest;
    });
  }, [model]);

  const startPanelResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const panel = panelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    resizeRef.current = { startX: event.clientX, startWidth: rect.width, onLeft: rect.left < window.innerWidth / 2 };
    event.currentTarget.setPointerCapture(event.pointerId);
    document.body.classList.add('is-resizing-panel');
  };

  const movePanelResize = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = resizeRef.current;
    if (!state) return;
    const dx = event.clientX - state.startX;
    const next = state.onLeft ? state.startWidth - dx : state.startWidth + dx;
    setPanelWidth(clamp(next, 320, 640));
  };

  const endPanelResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeRef.current) return;
    resizeRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    document.body.classList.remove('is-resizing-panel');
  };

  const onPanelResizeKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const panel = panelRef.current;
    const onLeft = panel ? panel.getBoundingClientRect().left < window.innerWidth / 2 : true;
    const delta = onLeft ? (event.key === 'ArrowLeft' ? 24 : -24) : (event.key === 'ArrowLeft' ? -24 : 24);
    setPanelWidth((width) => clamp(width + delta, 320, 640));
  };

  const deleteSelection = useCallback(() => {
    if (!selection) return;
    const next = selection.kind === 'node' ? withoutNode(model, selection.id) : withoutElement(model, selection.id);
    updateModel(next, true);
    setSelection(null);
  }, [model, selection, updateModel]);

  const duplicate = useCallback(() => {
    const outcome = duplicateSelection(model, selection);
    if (!outcome) return;
    updateModel(outcome.model, true);
    setSelection(outcome.selection);
    setToast('نمونهٔ انتخاب‌شده تکرار شد.');
  }, [model, selection, updateModel]);

  const exportJson = useCallback(() => {
    download('framegenius-model.json', JSON.stringify(model, null, 2) + '\n', 'application/json');
    setExportOpen(false);
    setToast('فایل JSON مدل ذخیره شد.');
  }, [model]);

  const exportCsv = (key: string) => {
    if (!full) return;
    const files = resultsCsv(full);
    const content = files[key];
    if (!content) return;
    download(key, content, 'text/csv;charset=utf-8');
    setExportOpen(false);
    setToast(`فایل ${key} ذخیره شد.`);
  };

  const exportDxf = (mode: 'model' | 'diagrams' | 'envelope') => {
    if (!full) return;
    let dxf: string;
    if (mode === 'model') {
      dxf = modelDxf(model, {
        diagrams: [],
        includeDeformed: false,
        includeLoads: true,
        source: isEnvelope ? undefined : effectiveViewSource,
      });
    } else if (mode === 'envelope') {
      dxf = modelDxf(model, {
        envelope: full.envelope,
        diagrams: ['moment', 'shear', 'axial'],
        envelopeMode: true,
        includeDeformed: false,
        includeLoads: false,
      });
    } else {
      const kinds: Array<'moment' | 'shear' | 'axial'> = [];
      if (diagram.moment) kinds.push('moment');
      if (diagram.shear) kinds.push('shear');
      if (diagram.axial) kinds.push('axial');
      if (kinds.length === 0) kinds.push('moment');
      const res = activeResult ?? full.primary;
      dxf = modelDxf(model, {
        result: res,
        diagrams: kinds,
        includeDeformed: diagram.deformed,
        includeLoads: diagram.loads,
        source: res.loadCase,
      });
    }
    download(`framegenius-${mode}.dxf`, dxf, 'application/dxf');
    setExportOpen(false);
    setToast('نقشهٔ DXF ذخیره شد.');
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (typing) return;
      if (reportOpen || shortcutsOpen) return;
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selection) {
          event.preventDefault();
          deleteSelection();
        }
        return;
      }
      if (event.key === 'Escape') {
        setTool('select');
        setSelection(null);
        setExamplesOpen(false);
        setExportOpen(false);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        duplicate();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        exportJson();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === '1') setTab('model');
      else if (event.key === '2') setTab('loads');
      else if (event.key === '3') setTab('results');
      else if (event.key.toLowerCase() === 'v') setTool('select');
      else if (event.key.toLowerCase() === 'n') setTool('node');
      else if (event.key.toLowerCase() === 'e') setTool('element');
      else if (event.key === '?') setShortcutsOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteSelection, duplicate, exportJson, redo, reportOpen, selection, shortcutsOpen, undo]);

  const loadExample = (example: Example) => {
    updateModel(clone(example.model), true);
    setExampleKey(example.key);
    setSelection(null);
    setTool('select');
    setDiagram(DEFAULT_DIAGRAM);
    setTab('results');
    setExamplesOpen(false);
    setFitKey((k) => k + 1);
    setViewSource(defaultViewFor(example.model));
    setActiveCase(effectiveLoadCases(example.model)[0]?.name ?? 'D');
    setToast(`مثال «${example.name}» بارگذاری شد.`);
  };

  const newBlank = () => {
    updateModel(clone(BLANK_MODEL), true);
    setExampleKey('blank');
    setSelection(null);
    setTool('node');
    setTab('model');
    setExamplesOpen(false);
    setViewSource('D');
    setActiveCase('D');
    setToast('مدل خالی ساخته شد؛ با ابزار «گره» شروع کنید.');
  };

  const importJson = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const outcome = sanitizeModel(parsed);
      if ('error' in outcome) {
        setToast(outcome.error);
        return;
      }
      updateModel(outcome.model, true);
      setExampleKey('custom');
      setSelection(null);
      setTool('select');
      setFitKey((k) => k + 1);
      setTab('results');
      setViewSource(defaultViewFor(outcome.model));
      setActiveCase(effectiveLoadCases(outcome.model)[0]?.name ?? 'D');
      setToast('مدل از فایل JSON بارگذاری شد.');
    } catch {
      setToast('خواندن فایل ممکن نشد؛ فایل باید JSON معتبر باشد.');
    }
  };

  const openReport = () => {
    const svg = svgRef.current;
    const deformed = svg?.dataset.deformed === 'true';
    const chartTypes: string[] = [];
    if (diagram.moment) chartTypes.push('لنگر خمشی (M)');
    if (diagram.shear) chartTypes.push('برش (V)');
    if (diagram.axial) chartTypes.push('نیروی محوری (N)');
    if (deformed) chartTypes.push('شکل تغییر یافته (خط‌چین)');
    if (diagram.loads) chartTypes.push('بارها');
    const scaleValue = svg?.dataset.deformScale;
    const deformationScale = scaleValue !== undefined && Number.isFinite(Number(scaleValue)) ? Number(scaleValue) : null;
    setReportFigureMeta({
      chartType: chartTypes.length > 0 ? chartTypes.join(' + ') : 'هندسهٔ مدل',
      unit: 'نیرو kN · طول m · لنگر kN·m · جابه‌جایی mm',
      loadCase: isEnvelope ? 'پوش (max/min)' : (activeResult?.loadCase ?? effectiveViewSource),
      deformed,
      deformationScale: deformed ? deformationScale : null,
    });
    if (!svg) {
      setSvgMarkup(null);
      setReportOpen(true);
      return;
    }
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.classList.remove('stage-svg');
    clone.classList.add('report-figure');
    clone.querySelectorAll('.member-hover-line, .hover-point, .draft-line, .draft-end').forEach((node) => node.remove());
    clone.querySelectorAll('.grid-minor, .grid-major, .grid-axis').forEach((node) => node.remove());
    const content = svg.querySelector('.fit-content');
    if (content) {
      const box = (content as SVGGElement).getBBox();
      if (box.width > 0 && box.height > 0) {
        const maxWidth = 718;
        const maxHeight = 396.85;
        let labelFont = 11;
        let pad = 14;
        let w = box.width + pad * 2;
        let h = box.height + pad * 2;
        for (let i = 0; i < 3; i += 1) {
          const scale = Math.min(maxWidth / w, maxHeight / h);
          labelFont = Math.max(11, 10.9 / scale);
          pad = 14 + Math.max(0, labelFont - 11) * 2.2;
          w = box.width + pad * 2;
          h = box.height + pad * 2;
        }
        const finalScale = Math.min(maxWidth / w, maxHeight / h);
        labelFont = Math.max(11, 10.9 / finalScale);
        const x = box.x - pad;
        const y = box.y - pad;
        clone.setAttribute('viewBox', `${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`);
        clone.setAttribute('width', String(Math.round(w)));
        clone.setAttribute('height', String(Math.round(h)));
        clone.setAttribute('style', `--report-label-font: ${labelFont.toFixed(2)}px;`);
      }
    }
    setSvgMarkup(clone.outerHTML);
    setReportOpen(true);
  };

  const onModelMetaChange = (patch: { name?: string; description?: string }) => {
    updateModel({ ...model, ...patch }, false);
  };

  const tabTitle = tab === 'model' ? 'مدل' : tab === 'loads' ? 'بارها' : 'نتایج';

  return (
    <>
      <div className="app-shell">
        <header className="topbar">
          <div className="brand">
            <Logo size={34} />
            <div className="brand-text">
              <span className="brand-name">FrameGenius</span>
              <span className="brand-sub">میزکار تحلیل قاب و خرپای دوبعدی</span>
            </div>
          </div>

          <div className="workflow-tabs" role="tablist" aria-label="بخش‌های میزکار">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'model'}
              className={`workflow-tab ${tab === 'model' ? 'is-active' : ''}`}
              onClick={() => setTab('model')}
            >
              <IconGrid size={16} />
              <span>مدل</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'loads'}
              className={`workflow-tab ${tab === 'loads' ? 'is-active' : ''}`}
              onClick={() => setTab('loads')}
            >
              <IconLoads size={16} />
              <span>بارها</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'results'}
              className={`workflow-tab ${tab === 'results' ? 'is-active' : ''}`}
              onClick={() => setTab('results')}
            >
              <IconTable size={16} />
              <span>نتایج</span>
            </button>
          </div>

          <div className="topbar-actions">
            <div className="menu-wrap">
              <button
                type="button"
                className="btn ghost"
                aria-label="مثال‌ها"
                aria-expanded={examplesOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setExamplesOpen((v) => !v);
                  setExportOpen(false);
                }}
              >
                <IconLayers size={16} />
                <span className="btn-label">مثال‌ها</span>
                <IconChevron size={14} />
              </button>
              {examplesOpen ? (
                <>
                  <div className="menu-backdrop" onClick={() => setExamplesOpen(false)} />
                  <div className="menu menu-wide" role="menu">
                    <div className="menu-heading">نمونه‌های آماده</div>
                    {EXAMPLES.map((example) => (
                      <button
                        key={example.key}
                        type="button"
                        role="menuitem"
                        className={`menu-item ${exampleKey === example.key ? 'is-active' : ''}`}
                        onClick={() => loadExample(example)}
                      >
                        <span className="menu-title">{example.name}</span>
                        <span className="menu-sub">{example.summary}</span>
                      </button>
                    ))}
                    <div className="menu-sep" />
                    <button type="button" role="menuitem" className="menu-item" onClick={newBlank}>
                      <span className="menu-title">مدل خالی</span>
                      <span className="menu-sub">شروع طراحی از صفر روی شبکه</span>
                    </button>
                  </div>
                </>
              ) : null}
            </div>

            <button type="button" className="btn ghost" aria-label="ورود JSON" title="بارگذاری مدل از فایل JSON" onClick={() => fileRef.current?.click()}>
              <IconUpload size={16} />
              <span className="btn-label">ورود JSON</span>
            </button>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={importJson} />

            <div className="menu-wrap">
              <button
                type="button"
                className="btn ghost"
                aria-label="خروجی"
                aria-expanded={exportOpen}
                aria-haspopup="menu"
                title="خروجی JSON، CSV و DXF"
                onClick={() => {
                  setExportOpen((v) => !v);
                  setExamplesOpen(false);
                }}
              >
                <IconDownload size={16} />
                <span className="btn-label">خروجی</span>
                <IconChevron size={14} />
              </button>
              {exportOpen ? (
                <>
                  <div className="menu-backdrop" onClick={() => setExportOpen(false)} />
                  <div className="menu" role="menu">
                    <div className="menu-heading">مدل</div>
                    <button type="button" role="menuitem" className="menu-item" onClick={exportJson}>
                      <span className="menu-title">
                        <IconFile size={15} /> مدل JSON
                      </span>
                      <span className="menu-sub">ذخیرهٔ کامل مدل، حالت‌ها و ترکیب‌ها</span>
                    </button>
                    <div className="menu-sep" />
                    <div className="menu-heading">نتایج (CSV)</div>
                    {[
                      ['members.csv', 'نیروهای انتهایی اعضا'],
                      ['stations.csv', 'ایستگاه‌های طول عضو'],
                      ['reactions.csv', 'واکنش‌های تکیه‌گاهی'],
                      ['displacements.csv', 'تغییرمکان گره‌ها'],
                      ['envelope.csv', 'پوش اعضا'],
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        role="menuitem"
                        className="menu-item"
                        disabled={!full}
                        onClick={() => exportCsv(key)}
                      >
                        <span className="menu-title">{label}</span>
                        <span className="menu-sub" dir="ltr">
                          {key}
                        </span>
                      </button>
                    ))}
                    <div className="menu-sep" />
                    <div className="menu-heading">نقشهٔ DXF (R12)</div>
                    <button type="button" role="menuitem" className="menu-item" disabled={!full} onClick={() => exportDxf('model')}>
                      <span className="menu-title">مدل و بارها</span>
                      <span className="menu-sub">اعضا، تکیه‌گاه‌ها، بارها و نشست‌ها</span>
                    </button>
                    <button type="button" role="menuitem" className="menu-item" disabled={!full} onClick={() => exportDxf('diagrams')}>
                      <span className="menu-title">نمودارها و تغییرشکل</span>
                      <span className="menu-sub">M، V، N فعال و شکل تغییرشکل‌یافته</span>
                    </button>
                    <button type="button" role="menuitem" className="menu-item" disabled={!full} onClick={() => exportDxf('envelope')}>
                      <span className="menu-title">پوش نتایج</span>
                      <span className="menu-sub">حداکثر و حداقل روی لایهٔ ENVELOPE</span>
                    </button>
                  </div>
                </>
              ) : null}
            </div>

            <span className="topbar-divider" />

            <button type="button" className="icon-btn" title="واگرد (Ctrl+Z)" aria-label="واگرد" disabled={past.length === 0} onClick={undo}>
              <IconUndo size={17} />
            </button>
            <button type="button" className="icon-btn" title="از نو (Ctrl+Shift+Z)" aria-label="از نو" disabled={future.length === 0} onClick={redo}>
              <IconRedo size={17} />
            </button>
            <button
              type="button"
              className="icon-btn hide-sm"
              title="کلیدهای میان‌بر (?)"
              aria-label="کلیدهای میان‌بر"
              onClick={() => setShortcutsOpen(true)}
            >
              <IconKeyboard size={17} />
            </button>
            <button
              type="button"
              className="icon-btn hide-md"
              title={panelOpen ? 'بستن پنل کنار' : 'باز کردن پنل کنار'}
              aria-label="نمایش یا بستن پنل"
              aria-pressed={panelOpen}
              onClick={() => setPanelOpen((v) => !v)}
            >
              <IconSidebar size={17} />
            </button>

            <button type="button" className="btn primary" title="گزارش قابل چاپ تحلیل" aria-label="گزارش قابل چاپ تحلیل" onClick={openReport}>
              <IconPrint size={16} />
              <span className="btn-label">گزارش</span>
            </button>
          </div>
        </header>

        <div className="workspace">
          <main className="canvas-area">
            <CanvasView
              model={model}
              result={activeResult}
              envelope={full?.envelope ?? null}
              error={error}
              selection={selection}
              onSelect={setSelection}
              tool={tool}
              onToolChange={setTool}
              diagram={diagram}
              onDiagramChange={setDiagram}
              full={full}
              defaults={defaults}
              onModelChange={updateModel}
              fitKey={fitKey}
              svgRef={svgRef}
              sources={sources}
              viewSource={effectiveViewSource}
              onViewSourceChange={setViewSource}
              loadFactors={loadFactors}
            />
          </main>

          {panelOpen ? (
            <div
              className="panel-resizer"
              role="separator"
              aria-orientation="vertical"
              aria-label="تغییر عرض پنل"
              aria-valuemin={320}
              aria-valuemax={640}
              aria-valuenow={Math.round(panelWidth)}
              tabIndex={0}
              title="کشیدن برای تغییر عرض پنل؛ با کلیدهای چپ و راست نیز قابل تنظیم است"
              onPointerDown={startPanelResize}
              onPointerMove={movePanelResize}
              onPointerUp={endPanelResize}
              onPointerCancel={endPanelResize}
              onKeyDown={onPanelResizeKey}
            />
          ) : null}

          <aside
            ref={panelRef}
            className={`panel ${panelOpen ? '' : 'is-collapsed'}`}
            style={{ '--panel-width': `${panelWidth}px` } as React.CSSProperties}
          >
            <div className="panel-head">
              <div className="panel-head-text">
                <div className="panel-title">{tabTitle}</div>
              </div>
              <span className={`solver-pill ${error ? 'is-error' : 'is-ok'}`} title={error ? 'خطا در تحلیل مدل' : 'تحلیل با موفقیت انجام شد'}>
                <span className="solver-dot" />
                {error ? 'خطا' : 'حل‌شده'}
              </span>
            </div>

            <div className="model-strip">
              <span className="model-strip-name" title={model.name || 'مدل بدون عنوان'}>
                {model.name || 'مدل بدون عنوان'}
              </span>
              <span className="model-strip-meta">
                {fmtInt(model.nodes.length)} گره · {fmtInt(model.elements.length)} عضو
              </span>
            </div>

            <div className="panel-body">
              {error ? (
                <div className="analysis-error" role="alert">
                  <div className="analysis-error-head">
                    <IconAlert size={16} />
                    <span>تحلیل انجام نشد</span>
                  </div>
                  <p>{error}</p>
                  <p className="note">تکیه‌گاه‌ها، اتصال اعضا و مقادیر مقطع را بررسی کنید.</p>
                </div>
              ) : null}
              {tab === 'results' ? (
                <ResultsPanel
                  key={exampleKey}
                  model={model}
                  full={full}
                  result={activeResult}
                  error={error}
                  viewSource={effectiveViewSource}
                  sources={sources}
                  onSelect={setSelection}
                  selection={selection}
                  onViewSourceChange={setViewSource}
                />
              ) : tab === 'loads' ? (
                <LoadsPanel
                  model={model}
                  activeCase={effectiveActiveCase}
                  onActiveCaseChange={setActiveCase}
                  onModelChange={updateModel}
                  onSelect={setSelection}
                  selection={selection}
                />
              ) : (
                <Inspector
                  model={model}
                  selection={selection}
                  defaults={defaults}
                  onDefaultsChange={setDefaults}
                  onModelChange={updateModel}
                  onDelete={deleteSelection}
                  onDuplicate={duplicate}
                  onOpenLoads={() => setTab('loads')}
                  activeCase={effectiveActiveCase}
                  onModelMetaChange={onModelMetaChange}
                />
              )}
            </div>

            <footer className="panel-foot">
              <span>
                {fmtInt(model.nodal_loads.length + model.distributed_loads.length + (model.point_loads?.length ?? 0))} بار
              </span>
              <span className="dot-sep">·</span>
              <span>واحدها: kN، m، kN·m</span>
            </footer>
          </aside>
        </div>

        {toast ? (
          <div className="toast" role="status">
            {toast}
          </div>
        ) : null}
      </div>

      {reportOpen ? (
        <ReportModal
          model={model}
          full={full}
          result={activeResult}
          envelope={full?.envelope ?? null}
          viewSource={effectiveViewSource}
          error={error}
          svgMarkup={svgMarkup}
          figureMeta={reportFigureMeta}
          onClose={() => setReportOpen(false)}
        />
      ) : null}

      {shortcutsOpen ? <ShortcutsModal onClose={() => setShortcutsOpen(false)} /> : null}
    </>
  );
}
