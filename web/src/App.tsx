import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { fmtInt } from './lib/format';
import { EXAMPLES, type Example } from './model/examples';
import {
  DEFAULT_MEMBER,
  sanitizeModel,
  withoutElement,
  withoutNode,
  type MemberDefaults,
  type Selection,
} from './model/modelUtils';
import { AnalysisError, analyze, validateModel } from './solver/analyze';
import type { FModel } from './solver/types';
import { CanvasView, type DiagramState, type Tool } from './ui/CanvasView';
import { Inspector } from './ui/Inspector';
import { ResultsPanel } from './ui/ResultsPanel';
import { ReportModal } from './ui/ReportModal';
import {
  IconChevron,
  IconDownload,
  IconLayers,
  IconPrint,
  IconRedo,
  IconUndo,
  IconUpload,
  Logo,
} from './ui/Icons';

type Tab = 'model' | 'results';

const DEFAULT_DIAGRAM: DiagramState = { moment: true, shear: false, axial: false, deformed: true };

const BLANK_MODEL: FModel = {
  name: 'مدل جدید',
  description: '',
  nodes: [],
  elements: [],
  supports: [],
  nodal_loads: [],
  distributed_loads: [],
};

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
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
  const [past, setPast] = useState<FModel[]>([]);
  const [future, setFuture] = useState<FModel[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [svgMarkup, setSvgMarkup] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const { result, error } = useMemo(() => {
    const issues = validateModel(model);
    if (issues.length > 0) return { result: null, error: issues[0] };
    try {
      return { result: analyze(model, 41), error: null };
    } catch (err) {
      const message = err instanceof AnalysisError || err instanceof Error ? err.message : 'خطای نامشخص در تحلیل';
      return { result: null, error: message };
    }
  }, [model]);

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

  const deleteSelection = useCallback(() => {
    if (!selection) return;
    const next =
      selection.kind === 'node' ? withoutNode(model, selection.id) : withoutElement(model, selection.id);
    updateModel(next, true);
    setSelection(null);
  }, [model, selection, updateModel]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (typing) return;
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
        setMenuOpen(false);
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
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteSelection, redo, selection, undo]);

  const loadExample = (example: Example) => {
    updateModel(clone(example.model), true);
    setExampleKey(example.key);
    setSelection(null);
    setTool('select');
    setDiagram(DEFAULT_DIAGRAM);
    setTab('results');
    setMenuOpen(false);
    setFitKey((k) => k + 1);
    setToast(`مثال «${example.name}» بارگذاری شد.`);
  };

  const newBlank = () => {
    updateModel(clone(BLANK_MODEL), true);
    setExampleKey('blank');
    setSelection(null);
    setTool('node');
    setTab('model');
    setMenuOpen(false);
    setToast('مدل خالی ساخته شد؛ با ابزار «گره» شروع کنید.');
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(model, null, 2) + '\n'], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'framegenius-model.json';
    a.click();
    URL.revokeObjectURL(url);
    setToast('فایل JSON مدل ذخیره شد.');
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
      setToast('مدل از فایل JSON بارگذاری شد.');
    } catch {
      setToast('خواندن فایل ممکن نشد؛ فایل باید JSON معتبر باشد.');
    }
  };

  const openReport = () => {
    setSvgMarkup(svgRef.current ? svgRef.current.outerHTML : null);
    setReportOpen(true);
  };

  const activeName =
    exampleKey === 'blank' || exampleKey === 'custom'
      ? model.name
      : (EXAMPLES.find((ex) => ex.key === exampleKey)?.name ?? model.name);

  return (
    <>
      <div className="app-shell">
        <header className="topbar">
          <div className="brand">
            <Logo size={32} />
            <div className="brand-text">
              <span className="brand-name">FrameGenius</span>
              <span className="brand-sub">میزکار تحلیل قاب و خرپای دوبعدی</span>
            </div>
          </div>

          <div className="topbar-actions">
            <div className="menu-wrap">
              <button
                type="button"
                className="btn ghost"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={() => setMenuOpen((v) => !v)}
              >
                <IconLayers size={16} />
                <span className="btn-label">مثال‌ها</span>
                <IconChevron size={14} />
              </button>
              {menuOpen ? (
                <>
                  <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
                  <div className="menu" role="menu">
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

            <span className="topbar-divider" />

            <button type="button" className="icon-btn" title="واگرد (Ctrl+Z)" aria-label="واگرد" disabled={past.length === 0} onClick={undo}>
              <IconUndo size={17} />
            </button>
            <button type="button" className="icon-btn" title="از نو (Ctrl+Shift+Z)" aria-label="از نو" disabled={future.length === 0} onClick={redo}>
              <IconRedo size={17} />
            </button>

            <span className="topbar-divider" />

            <button type="button" className="btn ghost" title="بارگذاری مدل از فایل JSON" onClick={() => fileRef.current?.click()}>
              <IconUpload size={16} />
              <span className="btn-label">ورود JSON</span>
            </button>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={importJson} />

            <button type="button" className="btn ghost" title="ذخیرهٔ مدل به‌صورت فایل JSON" onClick={exportJson}>
              <IconDownload size={16} />
              <span className="btn-label">خروجی</span>
            </button>

            <button type="button" className="btn primary" title="گزارش قابل چاپ تحلیل" onClick={openReport}>
              <IconPrint size={16} />
              <span className="btn-label">گزارش</span>
            </button>
          </div>
        </header>

        <div className="workspace">
          <main className="canvas-area">
            <CanvasView
              model={model}
              result={result}
              error={error}
              selection={selection}
              onSelect={setSelection}
              tool={tool}
              onToolChange={setTool}
              diagram={diagram}
              defaults={defaults}
              onModelChange={updateModel}
              fitKey={fitKey}
              svgRef={svgRef}
            />
          </main>

          <aside className="panel">
            <div className="panel-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'results'}
                className={tab === 'results' ? 'is-active' : ''}
                onClick={() => setTab('results')}
              >
                نتایج تحلیل
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'model'}
                className={tab === 'model' ? 'is-active' : ''}
                onClick={() => setTab('model')}
              >
                مدل و ویرایش
              </button>
            </div>

            <div className="model-strip">
              <span className="model-strip-name" title={activeName}>
                {model.name || 'مدل بدون عنوان'}
              </span>
              <span className={`solver-pill ${error ? 'is-error' : 'is-ok'}`}>
                {error ? 'خطا' : 'تحلیل زنده'}
              </span>
            </div>

            <div className="panel-body">
              {tab === 'results' ? (
                <ResultsPanel
                  model={model}
                  result={result}
                  error={error}
                  diagram={diagram}
                  onDiagramChange={setDiagram}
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
                  onSelect={setSelection}
                />
              )}
            </div>

            <footer className="panel-foot">
              <span>{fmtInt(model.nodes.length)} گره</span>
              <span className="dot-sep">·</span>
              <span>{fmtInt(model.elements.length)} عضو</span>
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
          result={result}
          error={error}
          svgMarkup={svgMarkup}
          onClose={() => setReportOpen(false)}
        />
      ) : null}
    </>
  );
}
