import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  Check,
  CircleAlert,
  Code2,
  Download,
  GitBranch,
  GitCommitHorizontal,
  LoaderCircle,
  MonitorPlay,
  Pencil,
  Plus,
  SlidersHorizontal,
  Terminal,
  Type,
  X,
} from 'lucide-react';
import type { AnimationDefaults, DeleteMode, Project, ProjectFonts, ProjectFontSizes, Slide, SlideKind, CommitSlide } from '../shared/types';
import { DELETE_MODE_LABEL } from '../shared/types';
import type { Appearance, ThemeFamilyId } from '../shared/themes';
import { createNewSlide, uid } from '../shared/defaults';
import { contextFilesFromPayload, normalizeProject } from '../shared/importing';
import { api, errorMessage } from '../lib/api';
import { downloadStandaloneHtml } from '../lib/exporter';
import { DeckPlayer } from '../player/DeckPlayer';
import { Brand } from './Hub';
import { Storyboard } from './Storyboard';
import { CenterStage } from './CenterStage';
import { Inspector } from './Inspector';
import { ImportDialog, type ImportResult } from './ImportDialog';
import { RangeControl, Segmented } from './controls';

type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error';

interface Toast {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function cloneSlide(slide: Slide): Slide {
  if (slide.kind === 'commit') {
    return {
      ...slide,
      id: uid('commit'),
      files: slide.files.map((f) => ({ ...f, id: uid('file') })),
    };
  }
  return { ...slide, id: uid(slide.kind) };
}

function fileMergeKey(f: CommitSlide['files'][number]): string {
  return `${f.status}|${f.oldPath}|${f.path}`;
}

function EmptyStage({
  onOpenImport,
  onAddSlide,
}: {
  onOpenImport: () => void;
  onAddSlide: (kind: Exclude<SlideKind, 'commit'>) => void;
}) {
  const quickAdds: Array<{
    kind: Exclude<SlideKind, 'commit'>;
    title: string;
    desc: string;
    icon: typeof Type;
  }> = [
    { kind: 'text', title: '文本卡片', desc: '封面、注释或一个观点', icon: Type },
    { kind: 'terminal', title: '终端命令', desc: '键入命令与输出', icon: Terminal },
    { kind: 'canvas', title: 'Canvas 组件', desc: '嵌入 HTML / JS 可视化', icon: Code2 },
  ];
  return (
    <div className="workspace-center workspace-empty">
      <div className="center-toolbar">
        <div className="center-toolbar-left">
          <span className="center-title">画布预览</span>
          <span className="center-kind-pill">空白项目</span>
        </div>
        <div className="center-toolbar-right">
          <span className="center-ratio">16:9</span>
        </div>
      </div>
      <div className="empty-stage">
        <div className="empty-stage-art" aria-hidden="true">
          <div className="empty-code-window">
            <div className="empty-code-bar"><i /><i /><i /></div>
            <div className="empty-code-lines">
              <span><b>01</b><em style={{ width: '36%' }} /></span>
              <span><b>02</b><em style={{ width: '62%' }} /></span>
              <span><b>03</b><em style={{ width: '48%' }} /></span>
              <span><b>04</b><em style={{ width: '72%' }} /></span>
              <span><b>05</b><em style={{ width: '26%' }} /></span>
            </div>
          </div>
          <div className="empty-terminal-chip">{'$ git commit -m "hello, story"'} <i /></div>
        </div>
        <div className="empty-stage-copy">
          <div className="hub-section-eyebrow">START WITH A COMMIT</div>
          <h2>从第一条提交开始，<br />或者先写一张卡片。</h2>
          <p>导入本地 Git 仓库，选择一个或多个提交；ProgSlide 会把它们的真实差异排成时间线。</p>
          <div className="empty-stage-primary-row">
            <button type="button" className="btn btn-primary btn-hero" onClick={onOpenImport}>
              <GitBranch size={17} />
              导入 Git 历史
            </button>
            <span className="empty-or">或</span>
            {quickAdds.map((item) => {
              const Icon = item.icon;
              return (
                <button key={item.kind} type="button" className="btn btn-soft" onClick={() => onAddSlide(item.kind)} title={item.desc}>
                  <Icon size={15} />
                  {item.title}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Editor({
  projectId,
  onExitHub,
}: {
  projectId: string;
  onExitHub: () => void;
}) {
  const [project, setProject] = useState<Project | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [saveError, setSaveError] = useState('');
  const [presenting, setPresenting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [animationSettingsOpen, setAnimationSettingsOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  const latestRef = useRef<Project | null>(null);
  const revRef = useRef(0);
  const savedRevRef = useRef(0);
  const saveStatusRef = useRef<SaveStatus>('saved');
  saveStatusRef.current = saveStatus;
  const saveChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const toastCounter = useRef(0);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      let p = normalizeProject(await api.getProject(projectId));
      // Projects saved before "show every file" existed only stored the changed
      // files. When the original repository is still available, hydrate the
      // unchanged snapshot files for those slides without touching the repo.
      const repoPath = p.source.repoPath;
      if (repoPath && p.slides.some((s) => s.kind === 'commit' && !s.contextFiles)) {
        let hydrated = false;
        const slides = await Promise.all(
          p.slides.map(async (slide) => {
            if (slide.kind !== 'commit' || slide.contextFiles) return slide;
            try {
              const detail = await api.getCommit(repoPath, slide.commit.hash);
              hydrated = true;
              return { ...slide, contextFiles: contextFilesFromPayload(detail.contextFiles) };
            } catch {
              return slide;
            }
          }),
        );
        if (hydrated) p = { ...p, slides };
      }
      latestRef.current = p;
      revRef.current = 0;
      savedRevRef.current = 0;
      setProject(p);
      setSelectedId(p.slides[0]?.id ?? null);
      setSaveStatus('saved');
      setSaveError('');
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const showToast = useCallback((message: string, actionLabel?: string, onAction?: () => void) => {
    toastCounter.current += 1;
    setToast({ id: toastCounter.current, message, actionLabel, onAction });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast((current) => (current && current.id === toast.id ? null : current));
    }, 5200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!animationSettingsOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setAnimationSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [animationSettingsOpen]);

  const persist = useCallback(async (p: Project, rev: number): Promise<boolean> => {
    setSaveStatus('saving');
    let ok = false;
    const run = saveChainRef.current.then(async () => {
      try {
        await api.saveProject(p);
        ok = true;
        if (rev === revRef.current) {
          savedRevRef.current = rev;
          setSaveStatus('saved');
          setSaveError('');
        }
      } catch (err) {
        ok = false;
        if (rev === revRef.current) {
          setSaveStatus('error');
          setSaveError(errorMessage(err));
        }
      }
    });
    saveChainRef.current = run.catch(() => undefined);
    await run;
    return ok;
  }, []);

  const saveNow = useCallback(async (): Promise<boolean> => {
    const p = latestRef.current;
    if (!p) return false;
    if (saveStatusRef.current === 'saved' && savedRevRef.current === revRef.current) return true;
    return persist(p, revRef.current);
  }, [persist]);

  const flushAll = useCallback(async (): Promise<boolean> => {
    for (let i = 0; i < 5; i++) {
      if (savedRevRef.current === revRef.current) return true;
      const ok = await saveNow();
      if (!ok) return false;
    }
    return savedRevRef.current === revRef.current;
  }, [saveNow]);

  const changeProject = useCallback((mutator: (prev: Project) => Project) => {
    const prev = latestRef.current;
    if (!prev) return;
    const raw = mutator(prev);
    if (raw === prev) return;
    const next: Project = { ...raw, updatedAt: new Date().toISOString() };
    latestRef.current = next;
    revRef.current += 1;
    setProject(next);
    setSaveStatus('dirty');
    setSaveError('');
  }, []);

  // Debounced autosave. Every revision goes through a serialized queue.
  useEffect(() => {
    if (!project || saveStatus !== 'dirty') return;
    const p = latestRef.current;
    if (!p) return;
    const rev = revRef.current;
    const timer = window.setTimeout(() => {
      void persist(p, rev);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [project, saveStatus, persist]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (saveStatusRef.current !== 'saved') {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveNow().then((ok) => {
          if (ok) showToast('已保存到本地');
          else showToast('保存失败，请检查本地服务后重试');
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saveNow, showToast]);

  useEffect(() => {
    if (!project) return;
    if (project.slides.length === 0) {
      if (selectedId !== null) setSelectedId(null);
    } else if (!selectedId || !project.slides.some((s) => s.id === selectedId)) {
      setSelectedId(project.slides[0].id);
    }
  }, [project, selectedId]);

  const selectedSlide = useMemo(
    () => project?.slides.find((slide) => slide.id === selectedId) ?? null,
    [project, selectedId],
  );
  const selectedIndex = useMemo(() => {
    if (!project || !selectedSlide) return -1;
    return project.slides.findIndex((slide) => slide.id === selectedSlide.id);
  }, [project, selectedSlide]);

  const updateSlide = useCallback(
    (next: Slide) => {
      changeProject((p) => ({
        ...p,
        slides: p.slides.map((s) => (s.id === next.id ? next : s)),
      }));
    },
    [changeProject],
  );

  const updateTheme = useCallback(
    (theme: ThemeFamilyId) => changeProject((p) => ({ ...p, theme })),
    [changeProject],
  );

  const updateAppearance = useCallback(
    (appearance: Appearance) => changeProject((p) => ({ ...p, appearance })),
    [changeProject],
  );

  const updateDefaults = useCallback(
    (patch: Partial<AnimationDefaults>) =>
      changeProject((p) => ({ ...p, defaults: { ...p.defaults, ...patch } })),
    [changeProject],
  );

  const updateFonts = useCallback(
    (patch: Partial<ProjectFonts>) =>
      changeProject((p) => ({ ...p, fonts: { ...p.fonts, ...patch } })),
    [changeProject],
  );

  const updateFontSizes = useCallback(
    (patch: Partial<ProjectFontSizes>) =>
      changeProject((p) => ({ ...p, fontSizes: { ...p.fontSizes, ...patch } })),
    [changeProject],
  );

  const updateFooterText = useCallback(
    (footerText: string | undefined) => changeProject((p) => ({ ...p, footerText })),
    [changeProject],
  );

  const updateTopLeftText = useCallback(
    (topLeftText: string | undefined) => changeProject((p) => ({ ...p, topLeftText })),
    [changeProject],
  );

  const updateTopRightText = useCallback(
    (topRightText: string | undefined) => changeProject((p) => ({ ...p, topRightText })),
    [changeProject],
  );

  const updateShowPageNumber = useCallback(
    (showPageNumber: boolean) => changeProject((p) => ({ ...p, showPageNumber })),
    [changeProject],
  );

  const updatePageNumberFormat = useCallback(
    (pageNumberFormat: string | undefined) => changeProject((p) => ({ ...p, pageNumberFormat })),
    [changeProject],
  );

  const reorderSlides = useCallback(
    (from: number, to: number) => {
      changeProject((p) => {
        if (
          from === to ||
          from < 0 ||
          to < 0 ||
          from >= p.slides.length ||
          to >= p.slides.length
        ) {
          return p;
        }
        const slides = p.slides.slice();
        const [moved] = slides.splice(from, 1);
        slides.splice(to, 0, moved);
        return { ...p, slides };
      });
    },
    [changeProject],
  );

  const addSlide = useCallback(
    (kind: Exclude<SlideKind, 'commit'>) => {
      const slide = createNewSlide(kind);
      changeProject((p) => ({ ...p, slides: [...p.slides, slide] }));
      setSelectedId(slide.id);
      if (window.innerWidth < 1100) {
        // Nothing else needed; the slide becomes selected automatically.
      }
    },
    [changeProject],
  );

  const deleteSlide = useCallback(
    (slideId: string, message = '已删除 1 页幻灯片') => {
      const current = latestRef.current;
      if (!current) return;
      const index = current.slides.findIndex((s) => s.id === slideId);
      if (index < 0) return;
      const removed = current.slides[index];
      const remaining = current.slides.filter((s) => s.id !== slideId);
      changeProject((p) => ({ ...p, slides: p.slides.filter((s) => s.id !== slideId) }));
      const neighbor = remaining[Math.min(index, remaining.length - 1)] ?? null;
      setSelectedId(neighbor?.id ?? null);
      showToast(message, '撤销', () => {
        changeProject((p) => {
          if (p.slides.some((s) => s.id === removed.id)) return p;
          const slides = p.slides.slice();
          slides.splice(Math.min(index, slides.length), 0, removed);
          return { ...p, slides };
        });
        setSelectedId(removed.id);
        setToast(null);
      });
    },
    [changeProject, showToast],
  );

  const duplicateSlide = useCallback(
    (slideId: string) => {
      const current = latestRef.current;
      if (!current) return;
      const index = current.slides.findIndex((s) => s.id === slideId);
      if (index < 0) return;
      const copy = cloneSlide(current.slides[index]);
      changeProject((p) => {
        const slides = p.slides.slice();
        slides.splice(index + 1, 0, copy);
        return { ...p, slides };
      });
      setSelectedId(copy.id);
      showToast('已复制为下一页');
    },
    [changeProject, showToast],
  );

  const splitCommitSlide = useCallback(
    (slide: CommitSlide) => {
      const included = slide.files.filter((f) => f.included);
      if (included.length < 2) return;
      const excluded = slide.files.filter((f) => !f.included);
      const parts: CommitSlide[] = included.map((file, i) => ({
        ...slide,
        id: uid('commit'),
        files: i === 0 ? [file, ...excluded] : [file],
      }));
      const current = latestRef.current;
      if (!current) return;
      const index = current.slides.findIndex((s) => s.id === slide.id);
      if (index < 0) return;
      changeProject((p) => {
        const slides = p.slides.slice();
        const at = slides.findIndex((s) => s.id === slide.id);
        if (at < 0) return p;
        slides.splice(at, 1, ...parts);
        return { ...p, slides };
      });
      setSelectedId(parts[0].id);
      showToast(`已按文件拆成 ${parts.length} 页；相邻的同一提交页可以再次合并`);
    },
    [changeProject, showToast],
  );

  const mergeWithNext = useCallback(
    (slide: CommitSlide) => {
      const current = latestRef.current;
      if (!current) return;
      const index = current.slides.findIndex((s) => s.id === slide.id);
      const next = current.slides[index + 1];
      if (!next || next.kind !== 'commit') return;
      if (next.commit.hash !== slide.commit.hash || next.commit.repoName !== slide.commit.repoName) return;
      const existing = new Set(slide.files.map(fileMergeKey));
      const additions = next.files.filter((f) => !existing.has(fileMergeKey(f)));
      const merged: CommitSlide = { ...slide, files: [...slide.files, ...additions] };
      changeProject((p) => {
        const slides = p.slides.slice();
        const at = slides.findIndex((s) => s.id === slide.id);
        if (at < 0 || slides[at + 1]?.id !== next.id) return p;
        slides.splice(at, 2, merged);
        return { ...p, slides };
      });
      setSelectedId(merged.id);
      showToast('已与下一页合并');
    },
    [changeProject, showToast],
  );

  const handleImport = useCallback(
    async ({ info, slides }: ImportResult) => {
      const current = latestRef.current;
      if (!current) return;
      changeProject((p) => ({
        ...p,
        title:
          p.slides.length === 0 && (!p.title.trim() || p.title === '未命名演示') ? info.name : p.title,
        source: {
          ...p.source,
          repoName: p.source.repoName || info.name,
          repoPath: p.source.repoPath || info.root,
        },
        slides: [...p.slides, ...slides],
      }));
      if (slides.length > 0) setSelectedId(slides[0].id);
      setImportOpen(false);
      showToast(`已导入 ${slides.length} 个提交，可以开始编排了`);
    },
    [changeProject, showToast],
  );

  const handleBack = useCallback(async () => {
    const ok = await flushAll();
    if (!ok) {
      setSaveError(errorMessage(saveError || '保存失败'));
      showToast('保存失败，项目还没有离开编辑器。请检查本地服务后重试');
      return;
    }
    onExitHub();
  }, [flushAll, onExitHub, saveError, showToast]);

  const handleExport = useCallback(() => {
    const p = latestRef.current;
    if (!p) return;
    try {
      const bytes = downloadStandaloneHtml(p);
      showToast(`已导出离线 HTML · ${formatBytes(bytes)} · 直接双击即可放映`);
    } catch (err) {
      showToast(`导出失败：${errorMessage(err)}`);
    }
  }, [showToast]);

  const startPresenting = useCallback(() => {
    if (!latestRef.current || latestRef.current.slides.length === 0) return;
    setPresenting(true);
  }, []);

  if (loading) {
    return (
      <div className="editor-state">
        <LoaderCircle size={26} className="spin" />
        <span>正在打开项目…</span>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="editor-state editor-state-error">
        <CircleAlert size={28} />
        <h1>打不开这个项目</h1>
        <p>{loadError || '项目不存在。'}</p>
        <div className="editor-state-actions">
          <button type="button" className="btn btn-primary" onClick={() => void load()}>
            重试
          </button>
          <button type="button" className="btn btn-ghost" onClick={onExitHub}>
            返回项目列表
          </button>
        </div>
      </div>
    );
  }

  if (presenting) {
    return (
      <DeckPlayer
        project={project}
        startIndex={Math.max(0, selectedIndex)}
        onExit={() => setPresenting(false)}
      />
    );
  }

  const saveLabel: Record<SaveStatus, string> = {
    saved: '已保存',
    dirty: '待保存…',
    saving: '保存中…',
    error: '保存失败 · 重试',
  };
  const nextSlide = selectedIndex >= 0 ? project.slides[selectedIndex + 1] : undefined;
  const canMergeNext =
    selectedSlide?.kind === 'commit' &&
    nextSlide?.kind === 'commit' &&
    nextSlide.commit.hash === selectedSlide.commit.hash &&
    nextSlide.commit.repoName === selectedSlide.commit.repoName;

  return (
    <div className="editor-root">
      <header className="editor-topbar">
        <div className="topbar-left">
          <button type="button" className="topbar-brand" onClick={() => void handleBack()} title="保存并返回项目列表">
            <Brand />
          </button>
          <span className="topbar-divider" />
          <div className="project-ident">
            <input
              className="project-title-input"
              value={project.title}
              onChange={(e) => changeProject((p) => ({ ...p, title: e.target.value }))}
              spellCheck={false}
              aria-label="项目名称"
            />
            <div className="project-ident-meta">
              {project.source?.repoName ? `来源 ${project.source.repoName}` : '本地演示'}
              <i>·</i>
              {project.slides.length} 页
            </div>
          </div>
        </div>

        <div className="topbar-center">
          <div className="mode-switch" role="group" aria-label="编辑与放映模式">
            <button type="button" className="is-active" aria-pressed="true" title="编辑模式">
              <Pencil size={14} />
              编辑
            </button>
            <button
              type="button"
              onClick={startPresenting}
              disabled={project.slides.length === 0}
              aria-pressed="false"
              title={project.slides.length === 0 ? '先添加至少一页幻灯片' : '进入放映模式'}
            >
              <MonitorPlay size={15} />
              放映
            </button>
          </div>
        </div>

        <div className="topbar-right">
          <button
            type="button"
            className="btn btn-animation-settings"
            onClick={() => setAnimationSettingsOpen(true)}
            title="统一设置打字速度和 Hunk 放大比例"
            aria-haspopup="dialog"
          >
            <SlidersHorizontal size={15} />
            动画设置
            <span className="animation-settings-mini">
              {project.defaults.typingSpeed} 字/秒 · {Math.round(project.defaults.zoomScale * 100)}%
            </span>
          </button>
          <button
            type="button"
            className={`save-status status-${saveStatus}`}
            title={
              saveStatus === 'error'
                ? `${saveError || '保存失败'}。点击重试。`
                : saveStatus === 'saved'
                  ? '所有修改已自动保存到本地'
                  : '修改会自动保存到本地，Ctrl+S 可立即保存'
            }
            onClick={() => {
              if (saveStatus === 'error') void saveNow();
            }}
          >
            {saveStatus === 'saved' && <Check size={13} strokeWidth={2.4} />}
            {saveStatus === 'saving' && <LoaderCircle size={13} className="spin" />}
            {saveStatus === 'error' && <CircleAlert size={13} />}
            {saveStatus === 'dirty' && <span className="save-dot" />}
            <span>{saveLabel[saveStatus]}</span>
          </button>
          <button type="button" className="btn btn-export" onClick={handleExport} title="导出可离线放映的单文件 HTML">
            <Download size={15} />
            导出 HTML
          </button>
        </div>
      </header>

      <div className={`editor-body ${selectedSlide ? '' : 'is-empty'}`}>
        <Storyboard
          slides={project.slides}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onReorder={reorderSlides}
          onOpenImport={() => setImportOpen(true)}
          onAddSlide={addSlide}
        />
        {selectedSlide && selectedIndex >= 0 ? (
          <>
            <main className="workspace-center">
              <CenterStage project={project} slide={selectedSlide} slideIndex={selectedIndex} />
            </main>
            <Inspector
              slide={selectedSlide}
              index={selectedIndex}
              total={project.slides.length}
              theme={project.theme}
              appearance={project.appearance}
              defaults={project.defaults}
              onThemeChange={updateTheme}
              onAppearanceChange={updateAppearance}
              onDefaultsChange={updateDefaults}
              fonts={project.fonts}
              onFontsChange={updateFonts}
              fontSizes={project.fontSizes}
              onFontSizesChange={updateFontSizes}
              footerText={project.footerText}
              onFooterTextChange={updateFooterText}
              topLeftText={project.topLeftText}
              onTopLeftTextChange={updateTopLeftText}
              topRightText={project.topRightText}
              onTopRightTextChange={updateTopRightText}
              showPageNumber={project.showPageNumber}
              onShowPageNumberChange={updateShowPageNumber}
              pageNumberFormat={project.pageNumberFormat}
              onPageNumberFormatChange={updatePageNumberFormat}
              onChange={updateSlide}
              onDelete={() => {
                if (selectedSlide.kind === 'commit') {
                  deleteSlide(
                    selectedSlide.id,
                    `已跳过提交 ${selectedSlide.commit.shortHash}，它不会再出现在放映和导出中`,
                  );
                } else deleteSlide(selectedSlide.id);
              }}
              onDuplicate={() => duplicateSlide(selectedSlide.id)}
              onMoveUp={() => reorderSlides(selectedIndex, selectedIndex - 1)}
              onMoveDown={() => reorderSlides(selectedIndex, selectedIndex + 1)}
              onSplit={() => {
                if (selectedSlide.kind === 'commit') splitCommitSlide(selectedSlide);
              }}
              canMergeNext={!!canMergeNext}
              onMergeNext={() => {
                if (selectedSlide.kind === 'commit') mergeWithNext(selectedSlide);
              }}
            />
          </>
        ) : (
          <>
            <EmptyStage onOpenImport={() => setImportOpen(true)} onAddSlide={addSlide} />
            <aside className="inspector inspector-empty">
              <div className="inspector-empty-inner">
                <div className="inspector-eyebrow">INSPECTOR</div>
                <div className="inspector-empty-glyph">{'{ }'}</div>
                <h3>还没有选中的幻灯片</h3>
                <p>从左侧添加一页，或者导入 Git 提交。之后可以在这里调整文案、动画、停顿与文件顺序。</p>
              </div>
            </aside>
          </>
        )}
      </div>

      {importOpen && (
        <ImportDialog
          mode="append"
          onClose={() => setImportOpen(false)}
          onImport={handleImport}
        />
      )}

      {animationSettingsOpen && (
        <div
          className="modal-backdrop animation-settings-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setAnimationSettingsOpen(false);
          }}
        >
          <div
            className="animation-settings-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="animation-settings-title"
          >
            <header className="animation-settings-head">
              <div>
                <div className="animation-settings-eyebrow">PROJECT ANIMATION</div>
                <h2 id="animation-settings-title">统一动画设置</h2>
                <p>这里修改所有「跟随全局」的页；单页覆盖在右侧属性面板中。</p>
              </div>
              <button
                type="button"
                className="modal-close"
                onClick={() => setAnimationSettingsOpen(false)}
                aria-label="关闭动画设置"
              >
                <X size={18} />
              </button>
            </header>
            <div className="animation-settings-live">
              <div>
                <span>统一打字速度</span>
                <strong>
                  {project.defaults.typingSpeed}
                  <small> 字符/秒</small>
                </strong>
              </div>
              <div>
                <span>统一 Hunk 放大比例</span>
                <strong>
                  {Math.round(project.defaults.zoomScale * 100)}
                  <small> %</small>
                </strong>
              </div>
            </div>
            <div className="animation-settings-fields">
              <div className="animation-settings-field">
                <RangeControl
                  label="统一打字速度"
                  value={project.defaults.typingSpeed}
                  min={5}
                  max={60}
                  step={1}
                  onChange={(value) => updateDefaults({ typingSpeed: value })}
                  display={`${project.defaults.typingSpeed} 字符/秒`}
                  ariaLabel="设置弹窗的统一打字速度"
                />
                <p>默认 10 字符/秒。适用于跟随全局的提交逐字录入和终端键入。</p>
              </div>
              <div className="animation-settings-field">
                <RangeControl
                  label="统一 Hunk 放大比例"
                  value={Math.round(project.defaults.zoomScale * 100)}
                  min={100}
                  max={180}
                  step={5}
                  onChange={(value) => updateDefaults({ zoomScale: value / 100 })}
                  display={`${Math.round(project.defaults.zoomScale * 100)}%`}
                  ariaLabel="设置弹窗的统一放大比例"
                />
                <p>只放大当前 Hunk 内的代码；其他 Hunk 和其余代码保持正常字号。</p>
              </div>
              <div className="animation-settings-field">
                <RangeControl
                  label="统一删除速度"
                  value={project.defaults.deleteSpeed}
                  min={10}
                  max={160}
                  step={1}
                  onChange={(value) => updateDefaults({ deleteSpeed: value })}
                  display={`${project.defaults.deleteSpeed} 字符/秒`}
                  ariaLabel="设置弹窗的统一删除速度"
                />
                <p>逐字删除时每个字符的退格速度；整块删除时控制标记和移除的动画快慢。</p>
              </div>
              <div className="animation-settings-field">
                <span className="ui-field-label">统一删除方式</span>
                <Segmented<DeleteMode>
                  value={project.defaults.deleteMode}
                  onChange={(value) => updateDefaults({ deleteMode: value })}
                  ariaLabel="设置弹窗的统一删除方式"
                  options={[
                    { value: 'block', label: DELETE_MODE_LABEL.block, title: '先标记旧行，再整块移除' },
                    { value: 'typing', label: DELETE_MODE_LABEL.typing, title: '从行尾逐字符退格再移除' },
                  ]}
                />
                <p>整块删除保持原来的红色标记 + 移除效果；逐字删除会从行尾开始逐个退格。等行数的替换行会先做字符级比较，只改动差异字符。</p>
              </div>
            </div>
            <div className="animation-settings-per-slide-note">
              <strong>单独设置某一页：</strong>
              在右侧属性面板选择幻灯片 →「录入速度」/「Hunk 放大比例」→ 关闭「跟随全局」。
            </div>
            <footer className="animation-settings-foot">
              <span>修改会立即生效并自动保存。</span>
              <button type="button" className="btn btn-primary" onClick={() => setAnimationSettingsOpen(false)}>
                完成
              </button>
            </footer>
          </div>
        </div>
      )}

      {toast && (
        <div className="app-toast" role="status">
          <span>{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                const action = toast.onAction;
                setToast(null);
                action?.();
              }}
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
