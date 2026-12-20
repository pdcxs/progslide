import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Code2,
  LayoutGrid,
  ListVideo,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  X,
} from 'lucide-react';
import type { Project } from '../shared/types';
import { SLIDE_KIND_LABEL } from '../shared/types';
import { slideDisplayTitle as getSlideTitle } from '../shared/defaults';
import { getStaticSnapshot, includedFiles } from '../shared/program';
import { themeCssVars } from '../shared/themes';
import { projectFontCssVars } from '../shared/fonts';
import { StageFrame } from '../slide/StageFrame';
import { SlideRenderer } from '../slide/SlideRenderer';
import { useSlidePlayback, type SlidePlayback } from './useSlidePlayback';

export interface DeckPlayerProps {
  project: Project;
  startIndex?: number;
  onExit?: () => void;
  standalone?: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatMs(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${pad2(s)}`;
}

function clampIndex(value: number, count: number): number {
  if (count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, value));
}

const SPEEDS = [1, 1.5, 2, 0.75];

export function DeckPlayer({ project, startIndex = 0, onExit, standalone = false }: DeckPlayerProps) {
  const slides = project.slides;
  const [index, setIndexRaw] = useState(() => clampIndex(startIndex, slides.length));
  const currentSlide = slides[clampIndex(index, slides.length)] ?? null;
  const continuityRef = useRef<{ toIndex: number; scrollTop: number; highlightLines: number[] } | null>(null);
  const pendingAutoStartRef = useRef<number>(-1);
  const playback = useSlidePlayback(
    currentSlide ?? {
      id: '__empty__',
      kind: 'text',
      startOnSpace: false,
      title: '',
      markdown: '',
      layout: 'content',
      animation: 'none',
    },
    {
      autoplay: true,
      waitBeforeStart: currentSlide?.startOnSpace === true && pendingAutoStartRef.current !== index,
      defaults: project.defaults,
    },
  );
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [overview, setOverview] = useState(false);
  const [uiVisible, setUiVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const hideTimerRef = useRef<number | null>(null);
  const playbackRef = useRef(playback);
  const indexRef = useRef(index);
  const overviewRef = useRef(overview);
  const onExitRef = useRef(onExit);
  playbackRef.current = playback;
  indexRef.current = index;
  overviewRef.current = overview;
  onExitRef.current = onExit;

  const wakeUi = useCallback(() => {
    setUiVisible(true);
    if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      const pb = playbackRef.current;
      if (!overviewRef.current && pb.phase === 'playing') setUiVisible(false);
    }, 3000);
  }, []);

  const prepareContinuity = useCallback(
    (from: number, target: number) => {
      const fromSlide = slides[from];
      const toSlide = slides[target];
      if (target !== from + 1 || fromSlide?.kind !== 'commit' || toSlide?.kind !== 'commit') {
        continuityRef.current = null;
        return;
      }
      const fromFiles = includedFiles(fromSlide);
      const toFiles = includedFiles(toSlide);
      const last = fromFiles[fromFiles.length - 1];
      const first = toFiles[0];
      if (!last || !first || last.path !== first.path) {
        continuityRef.current = null;
        return;
      }
      const viewport = rootRef.current?.querySelector<HTMLElement>('.code-viewport');
      if (!viewport) {
        continuityRef.current = null;
        return;
      }
      const rows = Array.from(viewport.querySelectorAll<HTMLElement>('.code-line'));
      const highlightLines = rows.flatMap((row, rowIndex) =>
        row.matches('.ln-inserted, .ln-editing, .is-focus, .in-focus-hunk') ? [rowIndex] : [],
      );
      continuityRef.current = { toIndex: target, scrollTop: viewport.scrollTop, highlightLines };
    },
    [slides],
  );

  const setIndex = useCallback(
    (next: number | ((prev: number) => number), options?: { autoStart?: boolean }) => {
      const prev = indexRef.current;
      const raw = typeof next === 'function' ? next(prev) : next;
      const value = clampIndex(raw, slides.length);
      if (value !== prev) {
        prepareContinuity(prev, value);
        pendingAutoStartRef.current = options?.autoStart ? value : -1;
        indexRef.current = value;
        setIndexRaw(value);
      }
      wakeUi();
    },
    [slides.length, wakeUi, prepareContinuity],
  );

  const goTo = useCallback(
    (target: number) => {
      setOverview(false);
      setIndex(target);
    },
    [setIndex],
  );

  const goNext = useCallback(() => {
    setIndex((prev) => Math.min(Math.max(0, slides.length - 1), prev + 1));
  }, [setIndex, slides.length]);

  const goPrev = useCallback(() => {
    setIndex((prev) => Math.max(0, prev - 1));
  }, [setIndex]);

  const advance = useCallback(() => {
    const pb = playbackRef.current;
    if (pb.phase !== 'done') pb.skipToFinal();
    else goNext();
  }, [goNext]);

  const skipAnimation = useCallback(() => {
    const pb = playbackRef.current;
    if (pb.phase !== 'playing') return;
    const startedNextSegment = pb.skipToNextAnimation();
    if (startedNextSegment) return;
    const nextIndex = indexRef.current + 1;
    if (nextIndex >= slides.length) return;
    // Let the just-finished final snapshot paint before capturing the previous
    // highlight/scroll for a continuous commit-to-commit transition.
    window.setTimeout(() => {
      if (indexRef.current + 1 === nextIndex) setIndex(nextIndex, { autoStart: true });
    }, 0);
  }, [setIndex, slides.length]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await rootRef.current?.requestFullscreen();
    } catch {
      // Fullscreen may be disallowed (for example in a restricted iframe).
    }
  }, []);

  const toggleOverview = useCallback(() => {
    setOverview((prev) => {
      const next = !prev;
      if (next) playbackRef.current.pause();
      return next;
    });
    setUiVisible(true);
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const exit = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    onExitRef.current?.();
  }, []);

  const cycleSpeed = useCallback(() => {
    const current = playbackRef.current.speed;
    const at = SPEEDS.indexOf(current);
    const next = SPEEDS[(at + 1) % SPEEDS.length] ?? 1;
    playbackRef.current.setSpeed(next);
  }, []);

  // Stable ref for the global keyboard listener.
  const keyActions = useRef({
    advance,
    skipAnimation,
    prev: goPrev,
    togglePlay: () => playbackRef.current.toggle(),
    restart: () => playbackRef.current.restart(),
    previousAnimation: () => playbackRef.current.previousCheckpoint(),
    toggleFullscreen: () => void toggleFullscreen(),
    exit,
    toggleOverview,
    first: () => goTo(0),
    last: () => goTo(slides.length - 1),
    wake: wakeUi,
  });
  keyActions.current = {
    advance,
    skipAnimation,
    prev: goPrev,
    togglePlay: () => playbackRef.current.toggle(),
    restart: () => playbackRef.current.restart(),
    previousAnimation: () => playbackRef.current.previousCheckpoint(),
    toggleFullscreen: () => void toggleFullscreen(),
    exit,
    toggleOverview,
    first: () => goTo(0),
    last: () => goTo(slides.length - 1),
    wake: wakeUi,
  };

  useEffect(() => {
    const onFullscreen = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => document.removeEventListener('fullscreenchange', onFullscreen);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      const actions = keyActions.current;
      const key = e.key;
      actions.wake();
      if (overviewRef.current) {
        if (key === 'Escape' || key === 'g' || key === 'G') {
          e.preventDefault();
          actions.toggleOverview();
        }
        return;
      }
      switch (key) {
        case 'ArrowRight':
        case 'PageDown':
          e.preventDefault();
          actions.advance();
          break;
        case 'ArrowLeft':
        case 'PageUp':
          e.preventDefault();
          actions.prev();
          break;
        case ' ':
        case 'Enter':
          e.preventDefault();
          if (playbackRef.current.phase === 'done') actions.advance();
          else if (playbackRef.current.phase === 'playing') actions.skipAnimation();
          else actions.togglePlay();
          break;
        case 'r':
        case 'R':
          e.preventDefault();
          actions.restart();
          break;
        case 'Backspace':
          e.preventDefault();
          actions.previousAnimation();
          break;
        case 'f':
        case 'F':
          e.preventDefault();
          actions.toggleFullscreen();
          break;
        case 'g':
        case 'G':
          e.preventDefault();
          actions.toggleOverview();
          break;
        case 'Home':
          e.preventDefault();
          actions.first();
          break;
        case 'End':
          e.preventDefault();
          actions.last();
          break;
        case 'Escape':
          if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
          else actions.exit();
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    wakeUi();
    return () => {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    };
  }, [index, wakeUi]);

  useEffect(() => {
    if (continuityRef.current?.toIndex === index) continuityRef.current = null;
  }, [index]);

  useEffect(() => {
    if (playback.phase === 'done' || playback.phase === 'paused' || playback.phase === 'waiting') wakeUi();
  }, [playback.phase, wakeUi]);

  useEffect(() => {
    if (!autoAdvance || overview || playback.phase !== 'done' || index >= slides.length - 1) return;
    const timer = window.setTimeout(() => {
      setIndex((prev) => Math.min(Math.max(0, slides.length - 1), prev + 1));
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [autoAdvance, overview, playback.phase, index, slides.length, setIndex]);

  useEffect(() => {
    if (overview) {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      setUiVisible(true);
    }
  }, [overview]);

  const overviewSnaps = useMemo(() => {
    if (!overview) return [];
    return slides.map((slide) => getStaticSnapshot(slide, 0));
  }, [overview, slides]);

  if (!currentSlide) {
    return (
      <div className={`deck-root is-standalone ui-visible`} ref={rootRef}>
        <div className="deck-empty">
          <div className="deck-empty-mark">{'</>'}</div>
          <h1>这份演示还没有幻灯片</h1>
          <p>回到编辑模式，添加一个 Git 提交、终端命令或文字卡片。</p>
          {onExit && (
            <button type="button" className="deck-empty-btn" onClick={exit}>
              返回编辑
            </button>
          )}
        </div>
      </div>
    );
  }

  const totalMs = playback.totalMs;
  const progress = totalMs > 0 ? Math.max(0, Math.min(1, playback.elapsedMs / totalMs)) : 1;
  const isPlaying = playback.phase === 'playing';
  const isDone = playback.phase === 'done';
  const isWaiting = playback.phase === 'waiting';
  const isWaitingAtStart = isWaiting && playback.cursor < 0;
  const mainTitle = isPlaying
    ? '暂停（点击按钮）；空格跳到下一个动画'
    : isDone
      ? '重播本页（R）'
      : isWaiting
        ? isWaitingAtStart
          ? '开始播放（空格）'
          : '继续下一段（空格）'
        : playback.phase === 'paused'
          ? '继续（空格）'
          : '播放（空格）';
  const mainAction = () => {
    if (isPlaying) playback.pause();
    else if (isDone) playback.restart();
    else playback.play();
  };

  const handleStageClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, a, input, textarea, select, iframe')) return;
    advance();
  };

  const currentKindLabel = SLIDE_KIND_LABEL[currentSlide.kind];
  const currentTitle = getSlideTitle(currentSlide);
  const continuity = continuityRef.current?.toIndex === index ? continuityRef.current : null;

  return (
    <div
      className={`deck-root ${standalone ? 'is-standalone' : ''} ${uiVisible || overview ? 'ui-visible' : ''}`}
      ref={rootRef}
      data-theme={project.theme}
      data-appearance={project.appearance}
      style={
        {
          ...themeCssVars(project.theme, project.appearance),
          ...projectFontCssVars(project.fonts, project.fontSizes),
        } as CSSProperties
      }
      onPointerMove={wakeUi}
      onPointerDown={wakeUi}
      role="application"
      aria-label={`${project.title} · 放映`}
    >
      <div className="deck-glow deck-glow-a" aria-hidden="true" />
      <div className="deck-glow deck-glow-b" aria-hidden="true" />

      <header className="deck-top deck-ui">
        <div className="deck-top-left">
          {onExit ? (
            <button type="button" className="deck-text-btn" onClick={exit} title="退出放映（Esc）">
              <X size={15} />
              <span>退出放映</span>
              <kbd>Esc</kbd>
            </button>
          ) : (
            <div className="deck-brand">
              <span className="deck-brand-mark">{'</>'}</span>
              <span>ProgSlide</span>
              <i>PLAYBACK</i>
            </div>
          )}
        </div>
        <div className="deck-top-title" title={project.title}>
          {project.title}
        </div>
        <div className="deck-top-right">
          <span className="deck-top-kind">{currentKindLabel}</span>
          <span className="deck-top-count">
            {pad2(index + 1)} <i>/</i> {pad2(slides.length)}
          </span>
        </div>
      </header>

      <main className="deck-main">
        <div className="deck-stage-shell" onClick={handleStageClick}>
          <StageFrame className="deck-stage">
            <SlideRenderer
              key={`${currentSlide.id}:${playback.animationEpoch}`}
              slide={currentSlide}
              snapshot={playback.snapshot}
              meta={{ index, total: slides.length }}
              // Keep the entrance class mounted from the first frame. Toggling
              // it when Space leaves the start gate used to replay the CSS
              // entrance from opacity:0 and flash the whole slide. The entrance
              // transition may run behind the waiting overlay; the content
              // timeline still waits for Space.
              animateIn
              theme={project.theme}
              appearance={project.appearance}
              defaults={project.defaults}
              fonts={project.fonts}
              fontSizes={project.fontSizes}
              initialCodeScrollTop={continuity?.scrollTop}
              initialCodeHighlightLines={continuity?.highlightLines}
              footerText={project.footerText}
              topLeftText={project.topLeftText}
              topRightText={project.topRightText}
              showPageNumber={project.showPageNumber}
              pageNumberFormat={project.pageNumberFormat}
              playbackSpeed={playback.speed}
            />
          </StageFrame>
        </div>
      </main>

      <footer className="deck-bottom deck-ui">
        <div className="deck-controls">
          <button
            type="button"
            className="deck-icon-btn"
            onClick={goPrev}
            disabled={index <= 0}
            title="上一页（←）"
            aria-label="上一页"
          >
            <ChevronLeft size={20} />
          </button>
          <button
            type="button"
            className="deck-main-btn"
            onClick={mainAction}
            title={mainTitle}
            aria-label={mainTitle}
          >
            {isPlaying ? <Pause size={21} fill="currentColor" /> : isDone ? <RotateCcw size={19} /> : <Play size={21} fill="currentColor" />}
          </button>
          <button
            type="button"
            className="deck-icon-btn"
            onClick={() => playback.previousCheckpoint()}
            disabled={playback.program.steps.length === 0 || (isWaiting && playback.cursor < 0)}
            title="上一段动画并暂停（Backspace）"
            aria-label="上一段动画（暂停）"
          >
            <SkipBack size={17} />
          </button>
          <button
            type="button"
            className="deck-icon-btn"
            onClick={advance}
            disabled={isDone && index >= slides.length - 1}
            title={isDone ? '下一页（→）' : '完成本页动画（→）'}
            aria-label={isDone ? '下一页' : '完成本页动画'}
          >
            <ChevronRight size={21} />
          </button>
        </div>

        <div className="deck-timeline" aria-label="本页进度">
          <div className="deck-progress-track">
            <div className="deck-progress-fill" style={{ width: `${progress * 100}%` }} />
          </div>
          <div className="deck-time">
            <span>{formatMs(totalMs > 0 ? playback.elapsedMs : 0)}</span>
            <i>/</i>
            <span>{formatMs(totalMs)}</span>
            <span className="deck-phase-dot" data-phase={playback.phase} />
          </div>
        </div>

        <div className="deck-options">
          <button
            type="button"
            className={`deck-option-btn deck-speed-btn ${playback.speed !== 1 ? 'is-on' : ''}`}
            onClick={cycleSpeed}
            title="播放速度（点击切换 1× / 1.5× / 2× / 0.75×）"
          >
            {playback.speed}×
          </button>
          <button
            type="button"
            className={`deck-option-btn ${autoAdvance ? 'is-on' : ''}`}
            onClick={() => setAutoAdvance((v) => !v)}
            title="自动连播：本页结束后自动翻到下一页"
            aria-pressed={autoAdvance}
          >
            <ListVideo size={15} />
            <span>自动连播</span>
          </button>
          <button
            type="button"
            className="deck-icon-btn deck-small-icon"
            onClick={toggleOverview}
            title="幻灯片总览（G）"
            aria-label="幻灯片总览"
          >
            <LayoutGrid size={17} />
          </button>
          <button
            type="button"
            className="deck-icon-btn deck-small-icon"
            onClick={() => void toggleFullscreen()}
            title={isFullscreen ? '退出全屏（F）' : '全屏（F）'}
            aria-label={isFullscreen ? '退出全屏' : '全屏'}
          >
            {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          </button>
        </div>
      </footer>

      {isWaiting && !overview && !isFullscreen && (
        <div className="deck-waiting" role="status" aria-live="polite">
          <span className="deck-waiting-key">Space</span>
          <span className="deck-waiting-text">
            <strong>{isWaitingAtStart ? '按空格开始播放' : '按空格继续下一段'}</strong>
            <small>{isWaitingAtStart ? '首段动画 · 等待开始' : `断点 · ${playback.currentStep?.waitLabel ?? '下一段'}`}</small>
          </span>
          <span className="deck-waiting-arrow">→</span>
        </div>
      )}

      {overview && (
        <div className="deck-overview" role="dialog" aria-modal="true" aria-label="幻灯片总览">
          <div className="overview-panel">
            <div className="overview-head">
              <div>
                <div className="overview-eyebrow">OVERVIEW</div>
                <h2>全部幻灯片 <span>{slides.length}</span></h2>
              </div>
              <button type="button" className="overview-close" onClick={toggleOverview} title="关闭总览（Esc）">
                <X size={19} />
              </button>
            </div>
            <div className="overview-grid">
              {slides.map((slide, i) => (
                <div
                  key={slide.id}
                  className={`overview-card ${i === index ? 'is-current' : ''}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => goTo(i)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      goTo(i);
                    }
                  }}
                  aria-label={`第 ${i + 1} 页：${slides[i] ? getSlideTitle(slides[i]) : ''}`}
                >
                  <div className="overview-thumb" aria-hidden="true" inert>
                    {slide.kind === 'canvas' ? (
                      <div className="overview-canvas-placeholder">
                        <div className="overview-canvas-orbit" />
                        <Code2 size={26} strokeWidth={1.4} />
                        <span>Canvas 组件</span>
                      </div>
                    ) : (
                      <StageFrame className="overview-stage">
                        <SlideRenderer
                          slide={slide}
                          snapshot={overviewSnaps[i] ?? getStaticSnapshot(slide, 0)}
                          meta={{ index: i, total: slides.length }}
                          animateIn={false}
                          theme={project.theme}
                          appearance={project.appearance}
                          defaults={project.defaults}
                          fonts={project.fonts}
                          fontSizes={project.fontSizes}
                          footerText={project.footerText}
                          topLeftText={project.topLeftText}
                          topRightText={project.topRightText}
                          showPageNumber={project.showPageNumber}
                          pageNumberFormat={project.pageNumberFormat}
                        />
                      </StageFrame>
                    )}
                    {i === index && <span className="overview-current-badge">正在放映</span>}
                  </div>
                  <div className="overview-meta">
                    <span className="overview-num">{pad2(i + 1)}</span>
                    <div className="overview-label">
                      <strong>{getSlideTitle(slide)}</strong>
                      <small>
                        {SLIDE_KIND_LABEL[slide.kind]}
                        {slide.kind === 'commit' ? ` · ${slide.commit.shortHash}` : ''}
                      </small>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="overview-foot">
              <span><kbd>←</kbd><kbd>→</kbd> 翻页</span>
              <span><kbd>空格</kbd> 继续 / 暂停</span>
              <span><kbd>R</kbd> 重播</span>
              <span><kbd>F</kbd> 全屏</span>
              <span><kbd>G</kbd> 总览</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
