import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  ChevronDown,
  Code2,
  GitCommitHorizontal,
  GripVertical,
  Plus,
  Terminal,
  Type,
} from 'lucide-react';
import type { Slide, SlideKind } from '../shared/types';
import { slideDisplayTitle, slideSubtitle } from '../shared/defaults';

const KIND_ICON = {
  commit: GitCommitHorizontal,
  terminal: Terminal,
  text: Type,
  canvas: Code2,
} as const;

export function Storyboard({
  slides,
  selectedId,
  onSelect,
  onReorder,
  onOpenImport,
  onAddSlide,
}: {
  slides: Slide[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onReorder: (from: number, to: number) => void;
  onOpenImport: () => void;
  onAddSlide: (kind: Exclude<SlideKind, 'commit'>) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const finishDrag = () => {
    setDragIndex(null);
    setOverIndex(null);
  };

  const onDragStart = (event: DragEvent<HTMLDivElement>, index: number) => {
    setDragIndex(index);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(index));
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>, index: number) => {
    if (dragIndex === null) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (overIndex !== index) setOverIndex(index);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>, index: number) => {
    event.preventDefault();
    const from = dragIndex ?? Number(event.dataTransfer.getData('text/plain'));
    if (Number.isInteger(from) && from !== index) onReorder(from, index);
    finishDrag();
  };

  return (
    <aside className="storyboard" aria-label="分镜列表">
      <div className="storyboard-head">
        <div>
          <div className="storyboard-eyebrow">STORYBOARD</div>
          <h2>分镜</h2>
        </div>
        <span className="storyboard-count">{slides.length} 页</span>
      </div>
      <div className="storyboard-list">
        {slides.length === 0 && (
          <div className="storyboard-empty">
            <div className="storyboard-empty-mark">＋</div>
            <strong>还没有分镜</strong>
            <span>从导入一条 Git 提交开始，或添加一张文字卡片。</span>
          </div>
        )}
        {slides.map((slide, index) => {
          const Icon = KIND_ICON[slide.kind];
          const selected = slide.id === selectedId;
          return (
            <div
              key={slide.id}
              className={`story-item ${selected ? 'is-selected' : ''} ${dragIndex === index ? 'is-dragging' : ''} ${
                overIndex === index && dragIndex !== index ? 'is-drag-over' : ''
              }`}
              role="button"
              tabIndex={0}
              aria-current={selected ? 'true' : undefined}
              aria-label={`第 ${index + 1} 页：${slideDisplayTitle(slide)}`}
              draggable
              onClick={() => onSelect(slide.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(slide.id);
                }
              }}
              onDragStart={(e) => onDragStart(e, index)}
              onDragOver={(e) => onDragOver(e, index)}
              onDrop={(e) => onDrop(e, index)}
              onDragEnd={finishDrag}
              onDragLeave={() => {
                if (overIndex === index) setOverIndex(null);
              }}
            >
              <span className="story-num">{String(index + 1).padStart(2, '0')}</span>
              <span className={`story-kind kind-${slide.kind}`}>
                <Icon size={16} strokeWidth={1.8} />
              </span>
              <span className="story-copy">
                <strong>{slideDisplayTitle(slide)}</strong>
                <small>{slideSubtitle(slide)}</small>
              </span>
              <span className="story-grip" aria-hidden="true" title="拖动调整顺序">
                <GripVertical size={14} />
              </span>
            </div>
          );
        })}
      </div>
      <div className="storyboard-foot" ref={menuRef}>
        {menuOpen && (
          <div className="add-menu" role="menu" aria-label="添加幻灯片">
            <div className="add-menu-eyebrow">NEW SLIDE</div>
            <button type="button" role="menuitem" className="add-menu-item" onClick={() => { setMenuOpen(false); onOpenImport(); }}>
              <span className="add-menu-icon kind-commit"><GitCommitHorizontal size={18} /></span>
              <span><strong>Git 提交</strong><small>从本地仓库只读导入提交历史</small></span>
            </button>
            <button type="button" role="menuitem" className="add-menu-item" onClick={() => { setMenuOpen(false); onAddSlide('terminal'); }}>
              <span className="add-menu-icon kind-terminal"><Terminal size={18} /></span>
              <span><strong>终端命令</strong><small>键入命令、输出与生成的文件</small></span>
            </button>
            <button type="button" role="menuitem" className="add-menu-item" onClick={() => { setMenuOpen(false); onAddSlide('text'); }}>
              <span className="add-menu-icon kind-text"><Type size={18} /></span>
              <span><strong>文本卡片</strong><small>标题、正文与轻量 Markdown</small></span>
            </button>
            <button type="button" role="menuitem" className="add-menu-item" onClick={() => { setMenuOpen(false); onAddSlide('canvas'); }}>
              <span className="add-menu-icon kind-canvas"><Code2 size={18} /></span>
              <span><strong>Canvas 组件</strong><small>嵌入 HTML / CSS / JavaScript</small></span>
            </button>
          </div>
        )}
        <button
          type="button"
          className={`add-slide-btn ${menuOpen ? 'is-open' : ''}`}
          onClick={() => setMenuOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          <Plus size={17} />
          <span>添加幻灯片</span>
          <ChevronDown size={15} className="add-slide-chevron" />
        </button>
        <div className="storyboard-hint">拖动条目可调整顺序</div>
      </div>
    </aside>
  );
}
