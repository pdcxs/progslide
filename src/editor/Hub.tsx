import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Code2,
  Download,
  GitBranch,
  GitCommitHorizontal,
  Layers,
  ListVideo,
  LoaderCircle,
  Pause,
  Play,
  Plus,
  Sparkles,
  Terminal,
  Trash2,
  Type,
} from 'lucide-react';
import type { CommitSlide, Project, ProjectSummary, RepoInspect, SlideKind } from '../shared/types';
import { makeProjectFromRepo } from '../shared/importing';
import { createEmptyProject } from '../shared/defaults';
import { getStaticSnapshot } from '../shared/program';
import { StageFrame } from '../slide/StageFrame';
import { SlideRenderer } from '../slide/SlideRenderer';
import { api, errorMessage } from '../lib/api';
import { ImportDialog, type ImportResult } from './ImportDialog';

const HERO_SLIDE: CommitSlide = {
  id: 'hub-hero-slide',
  kind: 'commit',
  startOnSpace: true,
  animation: 'none',
  headline: 'feat: 拒绝请求前，先把令牌桶补满',
  caption: '把 refill 提到判断之前，让突发流量也能平滑通过。',
  commit: {
    hash: '9e41a0d75c2a3b16c8f4e2a1d0b9c7f6e5a4d3c2',
    shortHash: '9e41a0',
    subject: 'feat: 拒绝请求前，先把令牌桶补满',
    body: '把 refill 提到判断之前，让突发流量也能平滑通过。',
    author: '林默',
    email: 'lin@example.com',
    date: '2026-11-08T10:30:00+08:00',
    parents: ['c2d3e4f5'],
    repoName: 'pulse',
  },
  files: [
    {
      id: 'hero-file-bucket',
      path: 'src/bucket.rs',
      oldPath: 'src/bucket.rs',
      status: 'modified',
      language: 'rust',
      included: true,
      mode: 'inherit',
      oldContent: [
        'pub struct Bucket {',
        '    tokens: f64,',
        '    capacity: f64,',
        '    refill_rate: f64,',
        '}',
        '',
        'impl Bucket {',
        '    pub fn new(capacity: f64, refill_rate: f64) -> Self {',
        '        Self { tokens: capacity, capacity, refill_rate }',
        '    }',
        '',
        '    pub fn try_take(&mut self) -> bool {',
        '        if self.tokens < 1.0 {',
        '            return false;',
        '        }',
        '        self.tokens -= 1.0;',
        '        true',
        '    }',
        '}',
        '',
      ].join('\n'),
      newContent: [
        'pub struct Bucket {',
        '    tokens: f64,',
        '    capacity: f64,',
        '    refill_rate: f64,',
        '}',
        '',
        'impl Bucket {',
        '    pub fn new(capacity: f64, refill_rate: f64) -> Self {',
        '        Self { tokens: capacity, capacity, refill_rate }',
        '    }',
        '',
        '    pub fn try_take(&mut self) -> bool {',
        '        self.tokens = (self.tokens + self.refill_rate).min(self.capacity);',
        '',
        '        if self.tokens < 1.0 {',
        '            return false;',
        '        }',
        '        self.tokens -= 1.0;',
        '        true',
        '    }',
        '',
        '    pub fn available(&self) -> u64 {',
        '        self.tokens.floor() as u64',
        '    }',
        '}',
        '',
      ].join('\n'),
    },
    {
      id: 'hero-file-test',
      path: 'tests/refill.rs',
      oldPath: 'tests/refill.rs',
      status: 'added',
      language: 'rust',
      included: true,
      mode: 'inherit',
      oldContent: '',
      newContent: [
        'use pulse::Bucket;',
        '',
        '#[test]',
        'fn refill_happens_before_the_check() {',
        '    let mut bucket = Bucket::new(2.0, 1.0);',
        '    assert!(bucket.try_take());',
        '    assert!(bucket.try_take());',
        '    assert!(!bucket.try_take());',
        '    assert!(bucket.try_take());',
        '}',
        '',
      ].join('\n'),
    },
  ],
  treeBefore: ['Cargo.toml', 'README.md', 'src/main.rs', 'src/bucket.rs', 'src/lib.rs'],
  treeAfter: ['Cargo.toml', 'README.md', 'src/main.rs', 'src/bucket.rs', 'src/lib.rs', 'tests/refill.rs'],
  omitted: [],
  typingMode: 'auto',
  typingSpeed: null,
  zoomScale: null,
  deleteSpeed: null,
  deleteMode: null,
  pauseMode: 'function',
  focusLens: true,
};
const HERO_SNAPSHOT = getStaticSnapshot(HERO_SLIDE, 0);

const KIND_ICON: Record<SlideKind, typeof GitCommitHorizontal> = {
  commit: GitCommitHorizontal,
  terminal: Terminal,
  text: Type,
  canvas: Code2,
};

function formatUpdated(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '刚刚';
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const pad = (n: number) => String(n).padStart(2, '0');
  if (sameDay) return `今天 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`brand-lockup ${compact ? 'is-compact' : ''}`}>
      <span className="brand-glyph" aria-hidden="true">
        {'</>'}
      </span>
      {!compact && <span className="brand-word">ProgSlide</span>}
    </span>
  );
}

export function Hub({
  onOpenProject,
}: {
  onOpenProject: (id: string) => void;
}) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [blankLoading, setBlankLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoadError('');
    try {
      const list = await api.listProjects();
      setProjects(list);
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!confirmingId) return;
    const timer = window.setTimeout(() => setConfirmingId(null), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmingId]);

  const handleImport = async ({ info, slides }: ImportResult) => {
    const project = makeProjectFromRepo(info, slides);
    await api.saveProject(project);
    onOpenProject(project.id);
  };

  const openDemo = async () => {
    if (demoLoading) return;
    setDemoLoading(true);
    setActionError('');
    try {
      const list = await api.listProjects();
      const existing = list.find((p) => p.id === 'demo-pulse');
      if (existing) {
        onOpenProject(existing.id);
        return;
      }
      const demo = await api.getDemo();
      await api.saveProject(demo);
      onOpenProject(demo.id);
    } catch (err) {
      setActionError(errorMessage(err));
      setDemoLoading(false);
    }
  };

  const createBlank = async () => {
    if (blankLoading) return;
    setBlankLoading(true);
    setActionError('');
    try {
      const project = createEmptyProject('未命名演示');
      await api.saveProject(project);
      onOpenProject(project.id);
    } catch (err) {
      setActionError(errorMessage(err));
      setBlankLoading(false);
    }
  };

  const deleteProject = async (id: string) => {
    setDeletingId(id);
    setActionError('');
    try {
      await api.deleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      setConfirmingId(null);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setDeletingId(null);
    }
  };

  const steps = useMemo(
    () => [
      {
        num: '01',
        icon: GitBranch,
        title: '导入 Git 历史',
        text: '指向本地仓库，只读读取提交。每个 commit 自动成为一页，保留真实的文件树与差异。',
      },
      {
        num: '02',
        icon: Layers,
        title: '编排你的叙述',
        text: '调整逐字或整块显示，按行、函数、文件或 hunk 停顿；插入终端、文字与 Canvas 组件。',
      },
      {
        num: '03',
        icon: ListVideo,
        title: '放映，或发给任何人',
        text: '像幻灯片一样全屏讲述，再导出单文件离线 HTML。不需要服务器，也没有外部依赖。',
      },
    ],
    [],
  );

  return (
    <div className="hub-root">
      <div className="hub-backdrop" aria-hidden="true">
        <div className="hub-glow hub-glow-a" />
        <div className="hub-glow hub-glow-b" />
        <div className="hub-grid" />
      </div>

      <header className="hub-nav">
        <div className="hub-nav-left">
          <Brand />
          <span className="hub-nav-tag">CODE STORY STUDIO</span>
        </div>
        <div className="hub-nav-center">
          <span className="pulse-dot" />
          本地优先 · 代码不离开这台电脑
        </div>
        <div className="hub-nav-right">
          <button type="button" className="hub-nav-import" onClick={() => setImportOpen(true)}>
            <Plus size={15} />
            导入仓库
          </button>
        </div>
      </header>

      <main className="hub-main">
        <section className="hub-hero">
          <div className="hub-hero-copy">
            <div className="hub-kicker">
              <span className="hub-kicker-line" />
              GIT HISTORY, MADE VISIBLE
            </div>
            <h1>
              让代码的诞生，
              <br />
              <span className="hub-title-accent">有迹可循。</span>
            </h1>
            <p className="hub-lead">
              ProgSlide 把 Git 提交变成可以观看的代码故事：删除旧行、敲入新代码、运行命令——
              每一步变化，都在恰当的停顿里被看见。
            </p>
            <div className="hub-cta-row">
              <button type="button" className="btn btn-primary btn-hero" onClick={() => setImportOpen(true)}>
                <GitBranch size={18} />
                导入 Git 仓库
                <ArrowRight size={16} />
              </button>
              <button type="button" className="btn btn-hero-secondary" onClick={() => void openDemo()} disabled={demoLoading}>
                {demoLoading ? <LoaderCircle size={17} className="spin" /> : <Play size={17} fill="currentColor" />}
                {demoLoading ? '正在打开…' : '打开内置示例'}
                <span className="btn-mini-note">Pulse · Rust</span>
              </button>
            </div>
            <button type="button" className="hub-blank-btn" onClick={() => void createBlank()} disabled={blankLoading}>
              {blankLoading ? <LoaderCircle size={13} className="spin" /> : <Plus size={13} />}
              或者，从一张空白幻灯片开始
            </button>
            <div className="hub-hero-meta">
              <span><i className="meta-check">✓</i> 逐字 / 整块显示</span>
              <span><i className="meta-check">✓</i> 按行 / 函数 / 文件 / Hunk 停顿</span>
              <span><i className="meta-check">✓</i> 导出离线单文件 HTML</span>
            </div>
            {actionError && <div className="hub-action-error" role="alert">{actionError}</div>}
          </div>

          <div className="hub-hero-visual" aria-label="ProgSlide 编辑器预览图">
            <div className="hero-visual-glow" aria-hidden="true" />
            <div className="hero-preview-window">
              <div className="hero-window-bar">
                <span className="hero-window-dots" aria-hidden="true"><i /><i /><i /></span>
                <span className="hero-window-title">pulse / 提交放映</span>
                <span className="hero-window-live"><i /> LIVE PREVIEW</span>
              </div>
              <div className="hero-preview-stage">
                <StageFrame>
                  <SlideRenderer
                    slide={HERO_SLIDE}
                    snapshot={HERO_SNAPSHOT}
                    meta={{ index: 2, total: 6 }}
                    animateIn={false}
                  />
                </StageFrame>
              </div>
            </div>
            <div className="hero-float-card hero-float-terminal">
              <span className="hero-float-icon"><Terminal size={14} /></span>
              <div>
                <strong>cargo new pulse</strong>
                <span>生成 3 个文件 · 整块展示</span>
              </div>
            </div>
            <div className="hero-float-card hero-float-pause">
              <Pause size={11} fill="currentColor" />
              <span>停顿 · 按函数</span>
            </div>
          </div>
        </section>

        {(loading || projects.length > 0 || loadError) && (
          <section className="hub-projects">
            <div className="hub-section-head">
              <div>
                <div className="hub-section-eyebrow">ALL PROJECTS</div>
                <h2>所有项目</h2>
                <p className="hub-all-projects-note">所有已保存的项目都在这里；每张卡片右上角都可以单独删除，删除前需要再点一次确认。</p>
              </div>
              {projects.length > 0 && <span className="hub-section-count">共 {projects.length} 个项目</span>}
            </div>
            {loadError && (
              <div className="hub-error-panel" role="alert">
                <div>
                  <strong>读取项目列表失败</strong>
                  <span>{loadError}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setLoading(true);
                    setLoadError('');
                    void refresh();
                  }}
                >
                  重试
                </button>
              </div>
            )}
            {loading && (
              <div className="project-grid" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <div className="project-card project-skeleton" key={i}>
                    <div className="skeleton-cover" />
                    <div className="skeleton-line w60" />
                    <div className="skeleton-line w35" />
                  </div>
                ))}
              </div>
            )}
            {!loading && !loadError && projects.length > 0 && (
              <div className="project-grid">
                {projects.map((project, index) => {
                  const Icon = KIND_ICON[project.firstKind ?? 'text'];
                  const confirming = confirmingId === project.id;
                  return (
                    <article className={`project-card project-variant-${index % 4}`} key={project.id}>
                      <button
                        type="button"
                        className="project-open"
                        onClick={() => onOpenProject(project.id)}
                        aria-label={`打开项目 ${project.title}`}
                      >
                        <div className="project-cover">
                          <div className="project-cover-grid" aria-hidden="true" />
                          <span className="project-cover-icon"><Icon size={22} strokeWidth={1.5} /></span>
                          <div className="project-cover-lines" aria-hidden="true">
                            <i style={{ width: '44%' }} />
                            <i style={{ width: '68%' }} />
                            <i style={{ width: '54%' }} />
                            <i style={{ width: '33%' }} />
                          </div>
                          <span className="project-cover-count">{project.slideCount} 页</span>
                          {project.id === 'demo-pulse' && <span className="project-cover-demo"><Sparkles size={11} /> 示例</span>}
                        </div>
                        <div className="project-info">
                          <h3>{project.title}</h3>
                          <p>{project.subtitle || '还没有副标题'}</p>
                          <div className="project-meta">
                            <span>{project.repoName ? `来自 ${project.repoName}` : '本地项目'}</span>
                            <i />
                            <span>{formatUpdated(project.updatedAt)}</span>
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        className={`project-delete ${confirming ? 'is-confirming' : ''}`}
                        title={confirming ? '再点一次确认删除' : '删除项目'}
                        aria-label={confirming ? `确认删除项目 ${project.title}` : `删除项目 ${project.title}`}
                        disabled={deletingId === project.id}
                        onClick={() => {
                          if (!confirming) {
                            setConfirmingId(project.id);
                            return;
                          }
                          void deleteProject(project.id);
                        }}
                      >
                        {deletingId === project.id ? <LoaderCircle size={14} className="spin" /> : <Trash2 size={14} />}
                        <span>{confirming ? '确认删除？' : '删除'}</span>
                      </button>
                    </article>
                  );
                })}
                <button type="button" className="project-new-card" onClick={() => setImportOpen(true)}>
                  <span className="project-new-plus"><Plus size={22} /></span>
                  <strong>导入另一个仓库</strong>
                  <span>把新的提交历史变成演示</span>
                </button>
              </div>
            )}
          </section>
        )}

        <section className="hub-steps">
          <div className="hub-steps-head">
            <div className="hub-section-eyebrow">HOW IT WORKS</div>
            <h2>一条提交，三步成为故事</h2>
          </div>
          <div className="hub-steps-grid">
            {steps.map((step) => {
              const Icon = step.icon;
              return (
                <div className="hub-step" key={step.num}>
                  <div className="hub-step-top">
                    <span className="hub-step-num">{step.num}</span>
                    <span className="hub-step-icon"><Icon size={20} strokeWidth={1.6} /></span>
                  </div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="hub-footer">
        <Brand compact />
        <span>把 commit 变成故事。本地运行，离线可放映。</span>
        <span className="hub-footer-right">ProgSlide v0.1 · Built for storytellers</span>
      </footer>

      {importOpen && (
        <ImportDialog mode="new" onClose={() => setImportOpen(false)} onImport={handleImport} />
      )}
    </div>
  );
}
