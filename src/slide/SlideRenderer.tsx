import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  File as FileIcon,
  FileCode2,
  FileJson,
  FilePlus2,
  FileText,
  Folder,
  FolderGit2,
  FolderOpen,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  CanvasSlide,
  AnimationDefaults,
  CommitFile,
  CommitFileStatus,
  CommitSlide,
  Slide,
  TerminalSlide,
  TextSlide,
  ProjectFonts,
  ProjectFontSizes,
} from '../shared/types';
import {
  DEFAULT_ANIMATION_DEFAULTS,
  DEFAULT_FOOTER_TEXT,
  DEFAULT_PAGE_NUMBER_FORMAT,
  resolveCommitMetaDisplay,
  resolveTerminalCommands,
  resolveTextEyebrow,
} from '../shared/types';
import type { Appearance, ThemeFamilyId } from '../shared/themes';
import { DEFAULT_APPEARANCE, DEFAULT_THEME, themeCssVars } from '../shared/themes';
import { fileStatusLabel } from '../shared/defaults';
import {
  CODE_CAMERA_SCROLL_MS,
  activeTreePath,
  baseName,
  includedFiles,
  resolveZoomScale,
  splitOutputLines,
  type CommitSnapshot,
  type DisplayLine,
  type FileEventKind,
  type SlideSnapshot,
  type TerminalSnapshot,
  type TextSnapshot,
} from '../shared/program';
import { highlightLines } from '../shared/highlight';
import { languageLabel } from '../shared/languages';
import { ancestorDirectories, buildFileTree, parseGeneratedPaths, type TreeNode } from '../shared/tree';
import { MarkdownView } from '../shared/markdown';
import { splitLines } from '../shared/diff';
import { DEFAULT_CODE_FONT_STACK, DEFAULT_UI_FONT_STACK, projectFontCssVars } from '../shared/fonts';
import { renderCommitCornerTemplate, renderFooterTemplate, renderSlideCornerTemplate } from '../shared/footerHtml';
import { useReflowMotion } from '../shared/reflowMotion';
import { resolveCommitCornerDisplay } from '../shared/types';

export interface SlideMeta {
  index: number;
  total: number;
}

export interface SlideRendererProps {
  slide: Slide;
  snapshot: SlideSnapshot;
  meta?: SlideMeta;
  animateIn?: boolean;
  /** Supplied only when the user can switch the displayed file (editing). */
  onSelectFile?: (includedIndex: number) => void;
  /** Unchanged (or excluded) file shown instead of the animated changed file. */
  selectedContextPath?: string | null;
  /** Supplied only when an extra repository file can be opened for reading. */
  onSelectContextFile?: (path: string) => void;
  theme?: ThemeFamilyId;
  appearance?: Appearance;
  defaults?: AnimationDefaults;
  fonts?: ProjectFonts;
  fontSizes?: ProjectFontSizes;
  /** Custom text in the lower-left slide footer; empty hides the brand label. */
  footerText?: string;
  /** Project-wide top-left corner text (all slide kinds, including Canvas). */
  topLeftText?: string;
  /** Project-wide top-right corner text; supports hash/page tokens and safe HTML. */
  topRightText?: string;
  /** Whether the lower-right page number is shown. */
  showPageNumber?: boolean;
  /** Page-number template supporting {page}/{total} with optional zero padding. */
  pageNumberFormat?: string;
  /** Playback speed multiplier from the preview/deck transport. */
  playbackSpeed?: number;
}

function pad2(n: number): string {
  return String(Math.max(0, n)).padStart(2, '0');
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
}

function kindClassForAnimation(slide: Slide, animateIn: boolean | undefined): string {
  if (!animateIn || slide.animation === 'none') return '';
  return `ps-enter-${slide.animation}`;
}

export function SlideRenderer({
  slide,
  snapshot,
  meta = { index: 0, total: 1 },
  animateIn = false,
  onSelectFile,
  selectedContextPath = null,
  onSelectContextFile,
  theme = DEFAULT_THEME,
  appearance = DEFAULT_APPEARANCE,
  defaults = DEFAULT_ANIMATION_DEFAULTS,
  fonts,
  fontSizes,
  footerText = DEFAULT_FOOTER_TEXT,
  topLeftText,
  topRightText,
  showPageNumber = true,
  pageNumberFormat = DEFAULT_PAGE_NUMBER_FORMAT,
  playbackSpeed = 1,
}: SlideRendererProps) {
  const cornerPage = meta.index + 1;
  const cornerTokens =
    slide.kind === 'commit'
      ? { hash: slide.commit.shortHash, fullHash: slide.commit.hash, repo: slide.commit.repoName }
      : {};
  const topLeftHtml = topLeftText ? renderSlideCornerTemplate(topLeftText, cornerPage, meta.total, cornerTokens) : '';
  const topRightHtml = topRightText
    ? renderSlideCornerTemplate(topRightText, cornerPage, meta.total, cornerTokens)
    : '';
  const hasTopCorner = topLeftHtml.length > 0 || topRightHtml.length > 0;
  let body: ReactNode;
  switch (slide.kind) {
    case 'commit':
      body = (
        <CommitView
          slide={slide}
          snapshot={snapshot as CommitSnapshot}
          meta={meta}
          onSelectFile={onSelectFile}
          selectedContextPath={selectedContextPath}
          onSelectContextFile={onSelectContextFile}
          defaults={defaults}
          playbackSpeed={playbackSpeed}
          hideTopLeft={topLeftHtml.length > 0}
          hideTopRight={topRightHtml.length > 0}
        />
      );
      break;
    case 'terminal':
      body = <TerminalView slide={slide} snapshot={snapshot as TerminalSnapshot} />;
      break;
    case 'text':
      body = <TextView slide={slide} snapshot={snapshot.kind === 'text' ? (snapshot as TextSnapshot) : undefined} />;
      break;
    case 'canvas':
      body = (
        <CanvasView
          slide={slide}
          theme={theme}
          appearance={appearance}
          fonts={fonts}
          fontSizes={fontSizes}
          hasGlobalTop={hasTopCorner}
        />
      );
      break;
  }
  return (
    <div
      className={`ps-slide ps-kind-${slide.kind} ${hasTopCorner ? 'has-corner-top' : ''} ${kindClassForAnimation(slide, animateIn)}`}
      data-slide-id={slide.id}
      data-theme={theme}
      data-appearance={appearance}
      style={{ ...themeCssVars(theme, appearance), ...projectFontCssVars(fonts, fontSizes) } as CSSProperties}
    >
      {body}
      {topLeftHtml.length > 0 && (
        <div
          className="ps-corner ps-corner-top-left"
          dangerouslySetInnerHTML={{ __html: topLeftHtml }}
        />
      )}
      {topRightHtml.length > 0 && (
        <div
          className="ps-corner ps-corner-top-right"
          dangerouslySetInnerHTML={{ __html: topRightHtml }}
        />
      )}
      <SlideFooter
        meta={meta}
        footerText={footerText}
        showPageNumber={showPageNumber}
        pageNumberFormat={pageNumberFormat}
      />
    </div>
  );
}

function SlideFooter({
  meta,
  footerText,
  showPageNumber,
  pageNumberFormat,
}: {
  meta: SlideMeta;
  footerText: string;
  showPageNumber: boolean;
  pageNumberFormat: string;
}) {
  const isDefaultFormat = pageNumberFormat === DEFAULT_PAGE_NUMBER_FORMAT;
  const page = meta.index + 1;
  // Keep the original built-in lockup for the untouched default only. Any
  // customized value renders exactly as written; styling is controlled by the
  // user's safe inline HTML instead of a hidden leading-brace rule.
  const leftHtml = renderFooterTemplate(
    footerText === DEFAULT_FOOTER_TEXT ? '<span class="ps-footer-glyph">{</span>PROGSLIDE' : footerText,
    page,
    meta.total,
  );
  const customPageHtml = isDefaultFormat ? '' : renderFooterTemplate(pageNumberFormat, page, meta.total);
  return (
    <footer className="ps-footer">
      {footerText.length > 0 && (
        <span className="ps-footer-brand">
          <span
            className="ps-footer-brand-text"
            dangerouslySetInnerHTML={{ __html: leftHtml }}
          />
        </span>
      )}
      {showPageNumber && (isDefaultFormat || customPageHtml.length > 0) && (
        isDefaultFormat ? (
          <span className="ps-footer-index">
            <>
              {pad2(page)} <i>/</i> {pad2(meta.total)}
            </>
          </span>
        ) : (
          <span className="ps-footer-index" dangerouslySetInnerHTML={{ __html: customPageHtml }} />
        )
      )}
    </footer>
  );
}

// ---------------------------------------------------------------------------
// Commit slide
// ---------------------------------------------------------------------------

interface ExtraViewFile {
  path: string;
  oldPath: string;
  content: string;
  language: string;
  /** `unchanged` files come from slide.contextFiles; other statuses are excluded changes. */
  status: CommitFileStatus | 'unchanged';
  source: 'excluded' | 'context';
  omitted?: string;
}

function CommitView({
  slide,
  snapshot,
  meta,
  onSelectFile,
  selectedContextPath,
  onSelectContextFile,
  defaults,
  playbackSpeed,
  hideTopLeft,
  hideTopRight,
}: {
  slide: CommitSlide;
  snapshot: CommitSnapshot;
  meta: SlideMeta;
  onSelectFile?: (includedIndex: number) => void;
  selectedContextPath?: string | null;
  onSelectContextFile?: (path: string) => void;
  defaults: AnimationDefaults;
  playbackSpeed: number;
  hideTopLeft?: boolean;
  hideTopRight?: boolean;
}) {
  const files = useMemo(() => includedFiles(slide), [slide]);
  const extraFiles = useMemo<ExtraViewFile[]>(() => {
    const excluded: ExtraViewFile[] = slide.files
      .filter((file) => !file.included)
      .map((file) => ({
        path: file.path,
        oldPath: file.oldPath,
        content: file.status === 'deleted' ? file.oldContent : file.newContent,
        language: file.language,
        status: file.status,
        source: 'excluded',
      }));
    const known = new Set(excluded.map((file) => file.path));
    const context: ExtraViewFile[] = (slide.contextFiles ?? [])
      .filter((file) => !known.has(file.path))
      .map((file) => ({
        path: file.path,
        oldPath: file.path,
        content: file.content,
        language: file.language,
        status: 'unchanged',
        source: 'context',
        omitted: file.omitted,
      }));
    return [...excluded, ...context];
  }, [slide]);
  const activeIndex = snapshot.activeFileIndex;
  const activeChanged = activeIndex >= 0 && activeIndex < files.length ? files[activeIndex] : null;
  const activeExtra = selectedContextPath ? extraFiles.find((file) => file.path === selectedContextPath) ?? null : null;
  const active: ExtraViewFile | CommitFile | null = activeExtra ?? activeChanged;
  const viewLines = useMemo<DisplayLine[]>(() => {
    if (!activeExtra) return snapshot.lines;
    if (activeExtra.omitted && !activeExtra.content) return [];
    return splitLines(activeExtra.content).map((text, i) => ({ id: `v${i}`, text, kind: 'normal' as const }));
  }, [activeExtra, snapshot.lines]);
  const viewLanguage = activeExtra?.language ?? activeChanged?.language ?? 'plaintext';
  const highlighted = useMemo(
    () => highlightLines(viewLines.map((l) => l.text), viewLanguage),
    [viewLines, viewLanguage],
  );
  const tabsRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<string | null>(null);
  const scrollAnimRef = useRef<{
    frame: number;
    from: number;
    to: number;
    startedAt: number;
    duration: number;
  } | null>(null);
  const scrollIgnoreUntilRef = useRef(0);
  const cameraDurationMs = CODE_CAMERA_SCROLL_MS / Math.max(0.5, playbackSpeed);
  const focusLensOn = slide.focusLens !== false;
  const zoomScale = resolveZoomScale(slide, defaults);
  const activeHunk = focusLensOn && !activeExtra ? snapshot.focusHunk : null;
  const focusLine = snapshot.focusLineId
    ? snapshot.lines.find((line) => line.id === snapshot.focusLineId)
    : undefined;
  const focusIndex = focusLine ? snapshot.lines.findIndex((line) => line.id === focusLine.id) : -1;
  const focusingLine = !activeExtra && !!activeChanged && focusLensOn && focusIndex >= 0;
  const focusTextLength = focusLine?.text.length ?? -1;
  const lineInHunk = (line: DisplayLine): boolean => {
    if (!activeHunk || !line.id) return false;
    const index = Number(line.id.slice(1));
    if (!Number.isFinite(index)) return false;
    return line.id[0] === 'o'
      ? index >= activeHunk.oldStart && index < activeHunk.oldEnd
      : index >= activeHunk.newStart && index < activeHunk.newEnd;
  };
  const hunkFirstLine = activeHunk ? snapshot.lines.find(lineInHunk) : undefined;
  // Insertion-only hunks have no old row to scroll to yet. Aim at the nearest
  // existing neighbour so the camera can travel there *before* typing begins;
  // the first inserted line then appears inside the already-settled viewport.
  const hunkAnchor = activeHunk
    ? (snapshot.lines.find((line) => line.id === `o${activeHunk.oldStart - 1}`)?.id ??
      snapshot.lines.find((line) => line.id === `o${activeHunk.oldStart}`)?.id ??
      snapshot.lines[Math.min(snapshot.lines.length - 1, activeHunk.oldStart)]?.id ??
      snapshot.lines[Math.min(snapshot.lines.length - 1, activeHunk.oldStart - 1)]?.id ??
      null)
    : null;
  const scrollTargetId = activeExtra ? null : snapshot.focusLineId ?? hunkFirstLine?.id ?? hunkAnchor;
  const cameraEnabled = focusLensOn && !!activeHunk && !activeExtra;
  const cameraKey =
    cameraEnabled && activeHunk
      ? `hunk:${activeHunk.index}:${activeHunk.oldStart}:${activeHunk.oldEnd}:${activeHunk.newStart}:${activeHunk.newEnd}`
      : '';
  const activeTabKey = activeExtra ? `extra:${activeExtra.path}` : activeChanged ? `file:${activeIndex}` : '';
  const headline = slide.headline || slide.commit.subject || 'Git 提交';
  const titleSize = headline.length > 112 ? 24 : headline.length > 72 ? 28 : headline.length > 46 ? 32 : 36;
  const caption = (slide.caption || '').replace(/\s+/g, ' ').trim();
  const initials = (slide.commit.author || '?').trim().slice(0, 1).toUpperCase() || '?';
  const metaDisplay = resolveCommitMetaDisplay(slide);
  const cornerDisplay = resolveCommitCornerDisplay(slide);
  const cornerPage = meta.index + 1;
  const cornerHtml =
    cornerDisplay.mode === 'custom'
      ? renderCommitCornerTemplate(
          cornerDisplay.customText,
          slide.commit.shortHash,
          slide.commit.hash,
          cornerPage,
          meta.total,
        )
      : '';
  const customMeta = metaDisplay.customText.trim();
  const metaParts: ReactNode[] = [];
  if (metaDisplay.showAuthor) {
    metaParts.push(
      <Fragment key="author">
        <span className="commit-avatar" aria-hidden="true">
          {initials}
        </span>
        <span className="commit-author">{slide.commit.author}</span>
      </Fragment>,
    );
  }
  if (metaDisplay.showDate) {
    metaParts.push(
      <span className="commit-meta-date" key="date">
        {formatDate(slide.commit.date)}
      </span>,
    );
  }
  if (metaDisplay.showFileCount) {
    metaParts.push(
      <span className="commit-meta-files" key="file-count">
        {files.length + extraFiles.length} 个文件
      </span>,
    );
  }
  if (metaDisplay.showPacing) {
    metaParts.push(
      <span className="meta-pacing" key="pacing">
        空格确认断点 · 按
        {slide.pauseMode === 'hunk' ? ' Hunk' : slide.pauseMode === 'line' ? '行' : slide.pauseMode === 'function' ? '函数' : '文件'}
      </span>,
    );
  }
  if (customMeta) {
    metaParts.push(
      <span className="commit-meta-custom" key="custom">
        {customMeta}
      </span>,
    );
  }

  useLayoutEffect(() => {
    const v = viewportRef.current;
    prevFocusRef.current = null;
    if (scrollAnimRef.current !== null) {
      cancelAnimationFrame(scrollAnimRef.current.frame);
      scrollAnimRef.current = null;
    }
    scrollIgnoreUntilRef.current = performance.now() + 90;
    if (v) v.scrollTop = 0;
  }, [snapshot.activeFileIndex, selectedContextPath]);

  useEffect(
    () => () => {
      if (scrollAnimRef.current !== null) {
        cancelAnimationFrame(scrollAnimRef.current.frame);
        scrollAnimRef.current = null;
      }
    },
    [],
  );

  useLayoutEffect(() => {
    const v = viewportRef.current;
    const isNewCamera = cameraEnabled && prevFocusRef.current !== cameraKey;
    prevFocusRef.current = cameraEnabled ? cameraKey : null;
    if (!v || !scrollTargetId) return;
    let disposed = false;
    const maxScrollTop = () => Math.max(0, v.scrollHeight - v.clientHeight);
    const cancelActiveScroll = () => {
      const active = scrollAnimRef.current;
      if (active) {
        cancelAnimationFrame(active.frame);
        scrollAnimRef.current = null;
      }
    };
    const scrollInstantly = (next: number) => {
      cancelActiveScroll();
      v.scrollTop = Math.max(0, Math.min(maxScrollTop(), next));
      scrollIgnoreUntilRef.current = performance.now() + 100;
    };
    const startCameraTo = (target: number) => {
      const to = Math.max(0, Math.min(maxScrollTop(), target));
      const from = v.scrollTop;
      const active = scrollAnimRef.current;
      // Zoom growth and ResizeObserver may refine the destination while the
      // camera is already in flight. Update the destination in place: never
      // restart the easing while typing is about to begin.
      if (active) {
        active.to = to;
        return;
      }
      if (Math.abs(to - from) < 0.5) return;
      const startedAt = performance.now();
      const animation = { frame: 0, from, to, startedAt, duration: cameraDurationMs };
      scrollIgnoreUntilRef.current = startedAt + cameraDurationMs + 220;
      const tick = (now: number) => {
        if (scrollAnimRef.current !== animation) return;
        const progress = Math.min(1, (now - startedAt) / cameraDurationMs);
        // Cubic ease-in-out: start from rest, accelerate gently, then decelerate
        // smoothly into the destination without any overshoot or rebound.
        const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
        v.scrollTop = from + (animation.to - from) * eased;
        scrollIgnoreUntilRef.current = Math.max(scrollIgnoreUntilRef.current, now + 140);
        if (progress < 1) {
          animation.frame = requestAnimationFrame(tick);
        } else {
          v.scrollTop = animation.to;
          if (scrollAnimRef.current === animation) scrollAnimRef.current = null;
        }
      };
      animation.frame = requestAnimationFrame(tick);
      scrollAnimRef.current = animation;
    };
    let cameraStarted = false;
    const cameraTargetFor = (row: HTMLElement): number | null => {
      const rr = row.getBoundingClientRect();
      const vr = v.getBoundingClientRect();
      const topPad = 30;
      const bottomPad = 46;
      if (vr.height <= 0 || rr.height <= 0) return null;
      // The stage is CSS-scaled while scrollTop is in layout pixels. Convert
      // screen pixels to layout pixels (offsetHeight / rect.height > 1 when
      // the artboard is scaled down), then multiply the delta.
      const layoutPerScreen = row.offsetHeight > 0 ? row.offsetHeight / rr.height : 1;
      const hunkRows = Array.from(v.querySelectorAll<HTMLElement>('.code-line.in-focus-hunk'));
      const viewportHeight = vr.height;
      const available = viewportHeight - topPad - bottomPad;
      let target = v.scrollTop;
      if (hunkRows.length > 0) {
        const firstRect = hunkRows[0].getBoundingClientRect();
        const lastRect = hunkRows[hunkRows.length - 1].getBoundingClientRect();
        const hunkHeight = lastRect.bottom - firstRect.top;
        if (available > 0 && hunkHeight <= available) {
          // The whole hunk fits: prefer showing every changed line of it,
          // centered in the comfortable scroll area. This also keeps the
          // active line visible because it belongs to the hunk.
          const desiredTop = vr.top + topPad + (available - hunkHeight) / 2;
          target = v.scrollTop + (firstRect.top - desiredTop) * layoutPerScreen;
        } else {
          // A hunk taller than the viewport cannot fit; the active line wins.
          const desiredTop = vr.top + Math.min(118, Math.max(topPad, viewportHeight * 0.36));
          target = v.scrollTop + (rr.top - desiredTop) * layoutPerScreen;
        }
      } else {
        const desiredTop = vr.top + Math.min(118, Math.max(topPad, viewportHeight * 0.36));
        target = v.scrollTop + (rr.top - desiredTop) * layoutPerScreen;
      }
      return target;
    };
    const keepVisible = () => {
      if (disposed) return;
      const row = v.querySelector<HTMLElement>(`[data-line-id="${scrollTargetId}"]`);
      if (!row) return;
      if (cameraEnabled) {
        if (isNewCamera) {
          if (!cameraStarted) {
            cameraStarted = true;
            const target = cameraTargetFor(row);
            if (target !== null) startCameraTo(target);
            return;
          }
          if (scrollAnimRef.current !== null) {
            const target = cameraTargetFor(row);
            if (target !== null) startCameraTo(target);
            return;
          }
          // The camera has finished for this Hunk. Fall through: from here
          // until the next focus-hunk the viewport is locked (typing phase).
        } else if (scrollAnimRef.current !== null) {
          const target = cameraTargetFor(row);
          if (target !== null) startCameraTo(target);
          return;
        }
      }
      // Typing phase: the camera is deliberately FIXED. Only if the active
      // line would actually leave the safe area (a Hunk taller than the
      // viewport) reveal it with the smallest instant nudge — never animate
      // while typing.
      const rr = row.getBoundingClientRect();
      const vr = v.getBoundingClientRect();
      if (vr.height <= 0 || rr.height <= 0) return;
      const layoutPerScreen = row.offsetHeight > 0 ? row.offsetHeight / rr.height : 1;
      const minTop = vr.top + 30;
      const maxBottom = vr.bottom - 46;
      if (rr.bottom > maxBottom || rr.top < minTop) {
        const delta = rr.bottom > maxBottom ? rr.bottom - maxBottom : rr.top - minTop;
        scrollInstantly(v.scrollTop + delta * layoutPerScreen);
      }
    };
    // Camera move runs before any typing action (the program inserts a settle
    // step after focus/zoom), so the viewport is already fixed when characters start.
    keepVisible();
    const afterLayout = requestAnimationFrame(() => keepVisible());
    const row = v.querySelector<HTMLElement>(`[data-line-id="${scrollTargetId}"]`);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => keepVisible()) : null;
    if (observer) {
      observer.observe(v);
      if (row) observer.observe(row);
    }
    // Ignore the scroll events produced by our own animation; a manual wheel
    // or scrollbar drag cancels it and brings the active line back.
    const onScroll = () => {
      if (performance.now() < scrollIgnoreUntilRef.current) return;
      cancelActiveScroll();
      keepVisible();
    };
    v.addEventListener('scroll', onScroll, { passive: true });
    const timers = [
      window.setTimeout(keepVisible, 180),
      window.setTimeout(keepVisible, 420),
    ];
    return () => {
      disposed = true;
      cancelAnimationFrame(afterLayout);
      observer?.disconnect();
      v.removeEventListener('scroll', onScroll);
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [
    cameraEnabled,
    cameraKey,
    scrollTargetId,
    focusTextLength,
    snapshot.lines.length,
    snapshot.activeFileIndex,
    zoomScale,
    cameraDurationMs,
  ]);

  // Keep the active file tab inside the horizontal tab strip. The file tree
  // independently keeps its active row visible while files are added/switched.
  useEffect(() => {
    const container = tabsRef.current;
    if (!container || !activeTabKey) return;
    const tab = container.querySelector<HTMLElement>('.file-tab.is-active');
    if (!tab) return;
    const cr = container.getBoundingClientRect();
    const tr = tab.getBoundingClientRect();
    const pad = 18;
    if (tr.left < cr.left + pad) {
      container.scrollTo({ left: Math.max(0, container.scrollLeft + tr.left - cr.left - pad), behavior: 'smooth' });
    } else if (tr.right > cr.right - pad) {
      container.scrollTo({ left: container.scrollLeft + tr.right - cr.right + pad, behavior: 'smooth' });
    }
  }, [activeTabKey]);

  const lineNumberWidth = Math.max(40, 20 + String(Math.max(1, viewLines.length)).length * 9);

  return (
    <div className="commit-view">
      <div className="commit-topline">
        {!hideTopLeft && (
          <div className="commit-crumb">
            <span className="ps-mini-mark">{'</>'}</span>
            <span className="commit-repo">{slide.commit.repoName || 'repository'}</span>
            <span className="crumb-sep">/</span>
            <span className="commit-kind">COMMIT</span>
          </div>
        )}
        {!hideTopRight && (
          <div className={`commit-top-right ${cornerDisplay.mode === 'none' ? 'is-empty' : ''}`}>
            {cornerDisplay.mode === 'none' ? null : cornerDisplay.mode === 'hash' ? (
              <span className="commit-hash">#{slide.commit.shortHash}</span>
            ) : cornerDisplay.mode === 'custom' ? (
              cornerHtml ? (
                <span
                  className="commit-corner-custom"
                  dangerouslySetInnerHTML={{ __html: cornerHtml }}
                />
              ) : null
            ) : (
              <>
                {metaDisplay.showHash && <span className="commit-hash">#{slide.commit.shortHash}</span>}
                <span className="commit-counter">
                  {pad2(cornerPage)} / {pad2(meta.total)}
                </span>
              </>
            )}
          </div>
        )}
      </div>

      <header className="commit-header">
        <h1 className="commit-headline" style={{ fontSize: titleSize }} title={headline}>
          {headline}
        </h1>
        {caption && (
          <p className="commit-caption" title={slide.caption}>
            {caption}
          </p>
        )}
        {metaParts.length > 0 && (
          <div className="commit-meta">
            {metaParts.map((part, index) => (
              <Fragment key={index}>
                {index > 0 && <span className="meta-dot" aria-hidden="true" />}
                {part}
              </Fragment>
            ))}
          </div>
        )}
      </header>

      <div className="commit-workspace">
        <FileExplorer
          slide={slide}
          snapshot={snapshot}
          onSelectFile={onSelectFile}
          extraFiles={extraFiles}
          activeExtraPath={activeExtra?.path ?? null}
          onSelectContextFile={onSelectContextFile}
        />
        <section className="code-panel" aria-label="代码变化">
          <div className="file-tabs" role="tablist" aria-label="文件标签" ref={tabsRef}>
            {files.length === 0 && extraFiles.length === 0 ? (
              <span className="tabs-empty">这个版本没有文件</span>
            ) : (
              <>
                {files.map((file, i) => {
                  const phase = snapshot.fileStatuses[i] ?? 'pending';
                  const isActive = !activeExtra && i === activeIndex;
                  return (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      key={file.id}
                      className={`file-tab tab-animated ${isActive ? 'is-active' : ''} tab-${phase}`}
                      title={`${file.oldPath !== file.path ? `${file.oldPath} → ` : ''}${file.path}`}
                      onClick={() => onSelectFile?.(i)}
                      style={{ cursor: onSelectFile ? 'pointer' : 'default' }}
                    >
                      <span className={`tab-status st-${file.status}`}>{fileStatusLabel(file.status)}</span>
                      <span className="tab-name">{baseName(file.path)}</span>
                    </button>
                  );
                })}
                {extraFiles.map((file) => {
                  const isActive = activeExtra?.path === file.path;
                  const changed = file.status !== 'unchanged';
                  return (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      key={`extra:${file.path}`}
                      className={`file-tab tab-extra ${isActive ? 'is-active' : ''} ${changed ? 'tab-static-change' : 'tab-context'}`}
                      title={file.oldPath !== file.path ? `${file.oldPath} → ${file.path}` : file.path}
                      onClick={() => onSelectContextFile?.(file.path)}
                      style={{ cursor: onSelectContextFile ? 'pointer' : 'default' }}
                    >
                      <span className={`tab-status st-${file.status}`}>
                        {changed ? fileStatusLabel(file.status as CommitFileStatus) : '='}
                      </span>
                      <span className="tab-name">{baseName(file.path)}</span>
                    </button>
                  );
                })}
              </>
            )}
          </div>
          <div className="code-meta">
            {active ? (
              <>
                <span className="code-path" title={active.oldPath !== active.path ? `${active.oldPath} → ${active.path}` : active.path}>
                  {active.oldPath !== active.path && <span className="code-oldpath">{active.oldPath} → </span>}
                  {active.oldPath !== active.path ? active.path : active.path}
                </span>
                <span className="code-meta-right">
                  {activeExtra && (
                    <span className="code-context-chip">
                      {activeExtra.source === 'excluded' ? '未参与动画' : '未改动 · 仅查看'}
                    </span>
                  )}
                  {activeHunk && (
                    <span className="code-focus-chip">
                      <span className="focus-pulse" />
                      聚焦 Hunk {activeHunk.index + 1}/{activeHunk.total}
                      {focusingLine ? ` · L${focusIndex + 1}` : ''}
                    </span>
                  )}
                  <span className="code-lang">{languageLabel(activeExtra?.language ?? activeChanged?.language ?? 'plaintext')}</span>
                </span>
              </>
            ) : (
              <span className="code-path code-path-empty">等待文件</span>
            )}
          </div>
          <div
            className={`code-viewport ${activeHunk ? 'has-hunk-zoom' : ''}`}
            ref={viewportRef}
            style={{ '--hunk-zoom': zoomScale } as CSSProperties}
          >
            {active && viewLines.length > 0 ? (
              <div
                className="code-lines code-file-enter"
                role="presentation"
                key={activeExtra ? `extra:${activeExtra.path}` : `file-${activeIndex}`}
              >
                {viewLines.map((line, i) => {
                  const chunks = highlighted[i] ?? [];
                  const isCursor = snapshot.cursorLineId === line.id;
                  const lineCharCount = Array.from(line.text).length;
                  const caretAt =
                    isCursor
                      ? Math.max(0, Math.min(lineCharCount, snapshot.cursorIndex ?? lineCharCount))
                      : null;
                  const caretUnit =
                    caretAt === null ? null : Array.from(line.text).slice(0, caretAt).join('').length;
                  const isFocus = focusingLine && i === focusIndex;
                  const inHunk = !!activeHunk && lineInHunk(line);
                  const pieces: ReactNode[] = [];
                  if (chunks.length === 0) pieces.push('\u200b');
                  let caretRendered = false;
                  let chunkOffset = 0;
                  chunks.forEach((chunk, j) => {
                    const tokenClass = chunk.types
                      .map((t) => `tok-${t.replace(/[^a-zA-Z0-9_-]/g, '')}`)
                      .join(' ');
                    const text = chunk.text;
                    const end = chunkOffset + text.length;
                    const caretHere =
                      caretUnit !== null && !caretRendered && caretUnit >= chunkOffset && caretUnit <= end;
                    if (caretHere) {
                      const local = caretUnit - chunkOffset;
                      if (local > 0) {
                        pieces.push(
                          <span key={`${j}-before`} className={tokenClass}>
                            {text.slice(0, local)}
                          </span>,
                        );
                      }
                      pieces.push(<span key={`caret-${j}`} className="code-caret" aria-hidden="true" />);
                      if (local < text.length) {
                        pieces.push(
                          <span key={`${j}-after`} className={tokenClass}>
                            {text.slice(local)}
                          </span>,
                        );
                      }
                      caretRendered = true;
                    } else {
                      pieces.push(
                        <span key={j} className={tokenClass}>
                          {text}
                        </span>,
                      );
                    }
                    chunkOffset = end;
                  });
                  if (caretUnit !== null && !caretRendered) {
                    pieces.push(<span key="caret-tail" className="code-caret" aria-hidden="true" />);
                  }
                  return (
                    <div
                      key={line.id}
                      data-line-id={line.id}
                      className={`code-line ln-${line.kind} ${isCursor ? 'is-cursor' : ''} ${isFocus ? 'is-focus' : ''} ${inHunk ? 'in-focus-hunk' : ''}`}
                    >
                      <span className="code-ln" style={{ width: lineNumberWidth }}>
                        {i + 1}
                      </span>
                      <span className="code-text">
                        {pieces}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : active ? (
              <div
                className="code-empty code-file-enter"
                key={`file-empty-${activeExtra ? `extra:${activeExtra.path}` : activeIndex}`}
              >
                <div className="code-empty-icon">
                  <FileText size={26} strokeWidth={1.5} />
                </div>
                <div className="code-empty-title">
                  {activeExtra
                    ? activeExtra.omitted && !activeExtra.content
                      ? '无法内嵌这个文件的内容'
                      : '空文件'
                    : active.status === 'deleted' && snapshot.fileStatuses[activeIndex] === 'done'
                      ? '这个文件已在此提交中删除'
                      : snapshot.fileStatuses[activeIndex] === 'editing'
                        ? '空文件 · 等待输入…'
                        : '空文件'}
                </div>
                <div className="code-empty-sub">
                  {activeExtra
                    ? activeExtra.omitted ?? '这个文件在当前提交中没有内容。'
                    : active.status === 'deleted'
                      ? '左侧文件树中已不再包含它。'
                      : '输入第一个字符后，行号会从 1 开始。'}
                </div>
              </div>
            ) : (
              <div className="code-empty">
                <div className="code-empty-icon">
                  <FileCode2 size={28} strokeWidth={1.4} />
                </div>
                <div className="code-empty-title">这一页还没有可展示的文件</div>
                <div className="code-empty-sub">在右侧“文件”里勾选要展示变更，或导入更多提交。</div>
              </div>
            )}
          </div>
          {snapshot.fileEvent && !activeExtra && activeChanged && snapshot.fileEvent.index === activeIndex && (
            <FileEventCard
              key={`${snapshot.fileEvent.kind}:${activeChanged.path}`}
              kind={snapshot.fileEvent.kind}
              file={activeChanged}
            />
          )}
          {snapshot.fileSwitch && !activeExtra && files[snapshot.fileSwitch.to] && files[snapshot.fileSwitch.from] && (
            <FileSwitchCard
              key={`switch-${snapshot.fileSwitch.from}-${snapshot.fileSwitch.to}`}
              from={files[snapshot.fileSwitch.from]}
              to={files[snapshot.fileSwitch.to]}
            />
          )}
        </section>
      </div>
    </div>
  );
}

const FILE_EVENT_META: Record<
  FileEventKind,
  { kicker: string; title: string; note: string; icon: ReactNode }
> = {
  created: {
    kicker: 'FILE CREATED',
    title: '新建文件',
    note: '写入项目文件树',
    icon: <FilePlus2 size={27} strokeWidth={1.65} />,
  },
  deleting: {
    kicker: 'FILE DELETED',
    title: '删除文件',
    note: '从项目中移除',
    icon: <Trash2 size={25} strokeWidth={1.7} />,
  },
  renaming: {
    kicker: 'FILE RENAMED',
    title: '重命名文件',
    note: '切换文件路径',
    icon: <RefreshCw size={25} strokeWidth={1.7} />,
  },
};

function FileEventCard({ kind, file }: { kind: FileEventKind; file: CommitFile }) {
  const meta = FILE_EVENT_META[kind];
  return (
    <div className={`file-event-layer fe-${kind}`} aria-live="polite">
      <div className="file-event-card">
        <span className="file-event-icon">{meta.icon}</span>
        <div className="file-event-copy">
          <span className="file-event-kicker">{meta.kicker}</span>
          <strong>{meta.title}</strong>
          <span className="file-event-path" title={file.oldPath !== file.path ? `${file.oldPath} → ${file.path}` : file.path}>
            {kind === 'renaming' ? (
              <>
                <i>{file.oldPath}</i>
                <b>→</b>
                <span>{file.path}</span>
              </>
            ) : (
              file.path
            )}
          </span>
          <span className="file-event-note">{meta.note}</span>
        </div>
      </div>
    </div>
  );
}

function FileSwitchCard({ from, to }: { from: CommitFile; to: CommitFile }) {
  return (
    <div className="file-switch-layer" aria-live="polite">
      <div className="file-switch-card">
        <span className="file-switch-icon">
          <FileCode2 size={20} strokeWidth={1.7} />
        </span>
        <div className="file-switch-copy">
          <span className="file-switch-kicker">SWITCHING FILE</span>
          <strong>切换文件</strong>
          <span className="file-switch-path">
            <i>{baseName(from.path)}</i>
            <b>→</b>
            <span>{to.path}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

function fileIconFor(name: string) {
  const lower = name.toLowerCase();
  if (/\.(ts|tsx|js|jsx|mjs|cjs|rs|py|go|java|c|cc|cpp|h|hpp|cs|rb|swift|kt|php|sh|bash|zsh)$/.test(lower)) {
    return <FileCode2 size={14} strokeWidth={1.7} />;
  }
  if (/\.(json|jsonc|toml|yaml|yml)$/.test(lower)) return <FileJson size={14} strokeWidth={1.7} />;
  if (/\.(md|mdx|txt|rst|adoc)$/.test(lower)) return <FileText size={14} strokeWidth={1.7} />;
  return <FileIcon size={14} strokeWidth={1.7} />;
}

function collectDirPaths(nodes: TreeNode[], out: string[] = []): string[] {
  for (const n of nodes) {
    if (n.type === 'dir') {
      out.push(n.path);
      collectDirPaths(n.children, out);
    }
  }
  return out;
}

function FileExplorer({
  slide,
  snapshot,
  onSelectFile,
  extraFiles,
  activeExtraPath,
  onSelectContextFile,
}: {
  slide: CommitSlide;
  snapshot: CommitSnapshot;
  onSelectFile?: (includedIndex: number) => void;
  extraFiles: ExtraViewFile[];
  activeExtraPath?: string | null;
  onSelectContextFile?: (path: string) => void;
}) {
  const files = useMemo(() => includedFiles(slide), [slide]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const tree = useMemo(() => buildFileTree(snapshot.treePaths), [snapshot.treePaths]);
  const allDirs = useMemo(() => collectDirPaths(tree), [tree]);
  const autoExpand = useMemo(() => {
    if (snapshot.treePaths.length <= 32) return new Set(allDirs);
    const relevant = [...files.flatMap((f) => [f.oldPath, f.path]), ...snapshot.treePaths.slice(0, 32)];
    return ancestorDirectories(relevant);
  }, [allDirs, files, snapshot.treePaths]);
  const [customExpand, setCustomExpand] = useState<Set<string> | null>(null);
  const expanded = customExpand ?? autoExpand;
  const activePath = activeExtraPath ?? activeTreePath(slide, snapshot);
  const activeFile =
    !activeExtraPath && snapshot.activeFileIndex >= 0 ? files[snapshot.activeFileIndex] : undefined;
  const activeEditing =
    !activeExtraPath &&
    snapshot.activeFileIndex >= 0 &&
    snapshot.fileStatuses[snapshot.activeFileIndex] === 'editing';
  const lifecycleKind: FileEventKind | null =
    activeFile && activeEditing
      ? activeFile.status === 'added'
        ? 'created'
        : activeFile.status === 'deleted'
          ? 'deleting'
          : activeFile.status === 'renamed'
            ? 'renaming'
            : null
      : null;

  const badgeByPath = useMemo(() => {
    const map = new Map<string, { label: string; status: CommitFileStatus }>();
    files.forEach((file, i) => {
      const phase = snapshot.fileStatuses[i];
      if (phase === 'pending') return;
      const path = phase !== 'done' && (file.status === 'deleted' || file.status === 'renamed') ? file.oldPath : file.path;
      map.set(path, { label: fileStatusLabel(file.status), status: file.status });
    });
    return map;
  }, [files, snapshot.fileStatuses]);

  const selectableIndex = useMemo(() => {
    const map = new Map<string, number>();
    files.forEach((file, i) => {
      map.set(file.path, i);
      if (file.status === 'renamed') map.set(file.oldPath, i);
    });
    return map;
  }, [files]);

  const selectableExtra = useMemo(() => new Set(extraFiles.map((file) => file.path)), [extraFiles]);
  const extraBadgeByPath = useMemo(() => {
    const map = new Map<string, { label: string; status: CommitFileStatus }>();
    for (const file of extraFiles) {
      if (file.status === 'unchanged') continue;
      map.set(file.path, { label: fileStatusLabel(file.status), status: file.status });
    }
    return map;
  }, [extraFiles]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    const row = container.querySelector<HTMLElement>('.file-row.is-active');
    if (!row) return;
    const cr = container.getBoundingClientRect();
    const rr = row.getBoundingClientRect();
    const pad = 10;
    if (rr.top < cr.top + pad) {
      container.scrollTo({ top: Math.max(0, container.scrollTop + rr.top - cr.top - pad), behavior: 'smooth' });
    } else if (rr.bottom > cr.bottom - pad) {
      container.scrollTo({ top: container.scrollTop + rr.bottom - cr.bottom + pad, behavior: 'smooth' });
    }
  }, [activePath, expanded, snapshot.treePaths]);

  const toggleDir = (path: string) => {
    setCustomExpand((prev) => {
      const next = new Set(prev ?? autoExpand);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const renderNodes = (nodes: TreeNode[], depth: number): ReactNode =>
    nodes.map((node) => {
      if (node.type === 'dir') {
        const open = expanded.has(node.path);
        return (
          <Fragment key={`d:${node.path}`}>
            <button
              type="button"
              className="file-row file-dir"
              style={{ paddingLeft: 10 + depth * 14 }}
              onClick={() => toggleDir(node.path)}
              aria-expanded={open}
            >
              <span className="tree-chev">
                {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              </span>
              <span className="tree-icon folder-icon">{open ? <FolderOpen size={14} strokeWidth={1.7} /> : <Folder size={14} strokeWidth={1.7} />}</span>
              <span className="tree-name">{node.name}</span>
            </button>
            {open && renderNodes(node.children, depth + 1)}
          </Fragment>
        );
      }
      const badge = badgeByPath.get(node.path) ?? extraBadgeByPath.get(node.path);
      const isActive = node.path === activePath;
      const lifecycleClass = isActive && lifecycleKind ? `is-${lifecycleKind}` : '';
      const index = selectableIndex.get(node.path);
      const extraSelectable = selectableExtra.has(node.path);
      const clickable = (!!onSelectFile && index !== undefined) || (!!onSelectContextFile && extraSelectable);
      return (
        <button
          type="button"
          key={`f:${node.path}`}
          className={`file-row file-leaf ${isActive ? 'is-active' : ''} ${lifecycleClass}`}
          style={{ paddingLeft: 10 + depth * 14, cursor: clickable ? 'pointer' : 'default' }}
          title={node.path}
          onClick={() => {
            if (index !== undefined && onSelectFile) onSelectFile(index);
            else if (extraSelectable) onSelectContextFile?.(node.path);
          }}
          aria-current={isActive ? 'true' : undefined}
        >
          <span className="tree-chev" />
          <span className="tree-icon">{fileIconFor(node.name)}</span>
          <span className="tree-name">{node.name}</span>
          {badge && <span className={`tree-badge sb-${badge.status}`}>{badge.label}</span>}
        </button>
      );
    });

  return (
    <aside className="explorer" aria-label="文件树">
      <div className="explorer-head">
        <div className="explorer-title-wrap">
          <span className="explorer-eyebrow">EXPLORER</span>
          <span className="explorer-repo" title={slide.commit.repoName}>
            {slide.commit.repoName || 'repository'}
          </span>
        </div>
        <span className="explorer-count" title="文件总数">
          {snapshot.treePaths.length}
        </span>
      </div>
      <div className="file-tree-scroll" ref={scrollRef}>
        {snapshot.treePaths.length === 0 ? (
          <div className="tree-empty">这个版本还没有文件</div>
        ) : (
          <div className="file-tree">{renderNodes(tree, 0)}</div>
        )}
      </div>
      <div className="explorer-foot">
        <span className="legend-dot st-modified" /> M 修改
        <span className="legend-dot st-added" /> A 新增
        <span className="legend-dot st-deleted" /> D 删除
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Terminal slide
// ---------------------------------------------------------------------------

function outputLineClass(line: string): string {
  if (/\b(error|fatal|failed|panic|exception)\b/i.test(line)) return 'is-error';
  if (/\b(warn(?:ing)?|deprecated)\b/i.test(line)) return 'is-warn';
  if (/(created|compiling|finished|success|generated|building|running)\b/i.test(line)) return 'is-ok';
  return '';
}

function cwdBeforeCommand(commands: ReturnType<typeof resolveTerminalCommands>, initialCwd: string, index: number): string {
  let cwd = initialCwd;
  for (let i = 0; i < index && i < commands.length; i++) {
    const match = /^\s*cd(?:\s+(.+?))?\s*$/.exec(commands[i].command.trim());
    if (!match) continue;
    const target = (match[1] ?? '').replace(/^["']|["']$/g, '');
    if (!target || target === '~') cwd = initialCwd;
    else if (target === '..') cwd = cwd.split('/').slice(0, -1).join('/') || initialCwd;
    else if (target.startsWith('/') || /^[A-Za-z]:[\\/]/.test(target)) cwd = target;
    else cwd = cwd ? `${cwd.replace(/\/$/, '')}/${target.replace(/^\.\//, '')}` : target.replace(/^\.\//, '');
  }
  return cwd;
}

function TerminalView({ slide, snapshot }: { slide: TerminalSlide; snapshot: TerminalSnapshot }) {
  const commands = useMemo(() => resolveTerminalCommands(slide), [slide]);
  const generated = useMemo(() => parseGeneratedPaths(slide.generatedFiles), [slide.generatedFiles]);
  const completedCount = Math.min(snapshot.completedCommands ?? 0, commands.length);
  const activeIndex = Math.max(0, Math.min(completedCount, commands.length - 1));
  const activeCommand = commands[activeIndex] ?? { command: '', output: '' };
  const activeOutputLines = splitOutputLines(activeCommand.output).slice(
    0,
    snapshot.activeOutputCount ?? snapshot.outputCount,
  );
  const history = commands.slice(0, completedCount);
  const visibleGenerated = generated.slice(0, snapshot.generatedCount);
  const bodyRef = useRef<HTMLDivElement>(null);
  const isTypingCommand = snapshot.commandText.length < activeCommand.command.length;
  const activeCwd = cwdBeforeCommand(commands, slide.cwd, activeIndex);

  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [snapshot.commandText, snapshot.outputCount, snapshot.completedCommands]);

  return (
    <div className="terminal-slide">
      <header className="terminal-head">
        <div className="eyebrow-line">
          <span className="eyebrow-square" />
          TERMINAL SESSION
        </div>
        {slide.title && <h1>{slide.title}</h1>}
      </header>
      <div className={`terminal-layout ${generated.length > 0 ? 'has-files' : ''}`}>
        <div className="terminal-window">
          <div className="terminal-titlebar">
            <span className="terminal-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="terminal-titlebar-label">
              <span className="titlebar-cwd">{slide.cwd || '~'}</span>
              <span className="titlebar-sep">—</span>
              <span>shell</span>
            </span>
            <span className="terminal-titlebar-spacer" />
          </div>
          <div className="terminal-body" ref={bodyRef}>
            {history.map((entry, index) => {
              const lines = splitOutputLines(entry.output);
              const cwd = cwdBeforeCommand(commands, slide.cwd, index);
              return (
                <Fragment key={entry.id}>
                  <div className="terminal-command-line terminal-history-command">
                    {cwd ? <span className="terminal-cwd">{cwd}</span> : null}
                    <span className="terminal-prompt">{slide.prompt}</span>
                    <span className="terminal-history-text">{entry.command}</span>
                  </div>
                  {lines.length > 0 && (
                    <div className="terminal-output terminal-history-output" aria-hidden="true">
                      {lines.map((line, i) => (
                        <div key={i} className={`terminal-output-line ${outputLineClass(line)}`}>
                          {line || '\u00a0'}
                        </div>
                      ))}
                    </div>
                  )}
                </Fragment>
              );
            })}
            <div className="terminal-command-line terminal-active-command">
              {activeCwd ? <span className="terminal-cwd">{activeCwd}</span> : null}
              <span className="terminal-prompt">{slide.prompt}</span>
              <span className="terminal-typed">
                {snapshot.commandText}
                {isTypingCommand && <span className="terminal-caret" aria-hidden="true" />}
              </span>
            </div>
            <div className="terminal-output terminal-active-output" aria-live="polite">
              {activeOutputLines.map((line, i) => (
                <div key={i} className={`terminal-output-line ${outputLineClass(line)}`}>
                  {line || '\u00a0'}
                </div>
              ))}
            </div>
          </div>
        </div>

        {generated.length > 0 && (
          <aside className="generated-panel">
            <div className="generated-head">
              <div className="generated-eyebrow">
                <FolderGit2 size={14} strokeWidth={1.8} />
                GENERATED FILES
              </div>
              <div className="generated-title-row">
                <h2>{slide.generatedTitle || '生成的文件'}</h2>
                <span className="generated-count">
                  {snapshot.generatedCount}
                  <i> / {generated.length}</i>
                </span>
              </div>
            </div>
            <div className="generated-tree">
              <GeneratedTree nodes={buildFileTree(visibleGenerated)} depth={0} />
            </div>
            <div className="generated-foot">
              <Check size={13} strokeWidth={2.2} />
              {snapshot.generatedCount >= generated.length ? '文件系统已更新' : '正在写入文件…'}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

function GeneratedTree({ nodes, depth }: { nodes: TreeNode[]; depth: number }) {
  return (
    <>
      {nodes.map((node) => {
        if (node.type === 'dir') {
          return (
            <Fragment key={`gd:${node.path}`}>
              <div className="gen-row gen-dir" style={{ paddingLeft: 8 + depth * 16 }}>
                <ChevronDown size={11} />
                <Folder size={13} strokeWidth={1.7} />
                <span>{node.name}</span>
              </div>
              <GeneratedTree nodes={node.children} depth={depth + 1} />
            </Fragment>
          );
        }
        return (
          <div className="gen-row gen-file" style={{ paddingLeft: 8 + depth * 16 + 15 }} key={`gf:${node.path}`}>
            {fileIconFor(node.name)}
            <span>{node.name}</span>
          </div>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------------------
// Text slide
// ---------------------------------------------------------------------------

function TextView({ slide, snapshot }: { slide: TextSlide; snapshot?: TextSnapshot }) {
  const visibleChars = snapshot?.visibleChars;
  const eyebrow = resolveTextEyebrow(slide);
  const slideRef = useRef<HTMLDivElement>(null);
  // The slide body is vertically centered, so a growing paragraph moves the
  // title, eyebrow and rule too. Include this chrome in the same FLIP pass as
  // the Markdown blocks (the hook only measures its own keyed elements).
  useReflowMotion(
    slideRef,
    '[data-text-chrome-key]',
    (el) => el.dataset.textChromeKey,
    [slide.layout, slide.title, slide.eyebrow, slide.markdown, visibleChars],
  );
  if (slide.layout === 'hero') {
    return (
      <div className="text-slide text-hero" ref={slideRef}>
        <div className="hero-inner">
          {eyebrow && (
            <div className="hero-kicker" data-text-chrome-key="eyebrow">
              <span className="hero-kicker-line" />
              {eyebrow}
            </div>
          )}
          {slide.title && <h1 className="hero-title" data-text-chrome-key="title">{slide.title}</h1>}
          <MarkdownView source={slide.markdown} className="hero-markdown" visibleChars={visibleChars} />
        </div>
        <div className="hero-orbit orbit-a" aria-hidden="true" />
        <div className="hero-orbit orbit-b" aria-hidden="true" />
      </div>
    );
  }
  return (
    <div className="text-slide text-content" ref={slideRef}>
      <div className="text-content-inner">
        {eyebrow && (
          <div className="eyebrow-line" data-text-chrome-key="eyebrow">
            <span className="eyebrow-square" />
            {eyebrow}
          </div>
        )}
        {slide.title && <h1 className="content-title" data-text-chrome-key="title">{slide.title}</h1>}
        <div className="content-rule" data-text-chrome-key="rule" />
        <MarkdownView source={slide.markdown} className="content-markdown" visibleChars={visibleChars} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Canvas slide
// ---------------------------------------------------------------------------

function canvasThemeCss(
  theme: ThemeFamilyId,
  appearance: Appearance,
  fonts: ProjectFonts | undefined,
  fontSizes: ProjectFontSizes | undefined,
): string {
  const vars = { ...themeCssVars(theme, appearance), ...projectFontCssVars(fonts, fontSizes) };
  if (!vars['--font-ui']) vars['--font-ui'] = DEFAULT_UI_FONT_STACK;
  if (!vars['--font-mono']) vars['--font-mono'] = DEFAULT_CODE_FONT_STACK;
  return [
    `:root{${Object.entries(vars).map(([key, value]) => `${key}:${value};`).join('')}color-scheme:${appearance};}`,
    'html,body{margin:0;padding:0;width:100%;height:100%;background:var(--th-bg);color:var(--th-text);font-family:var(--font-ui);}',
    '*,*::before,*::after{box-sizing:border-box;}',
    'body{overflow:hidden;}',
  ].join('\n');
}

export function buildCanvasDocument(html: string, themeCss = ''): string {
  const trimmed = html.trim();
  const themeStyle = themeCss ? `<style data-progslide-theme>\n${themeCss}\n</style>` : '';
  if (/^<!doctype\s+html/i.test(trimmed) || /^<html[\s>]/i.test(trimmed)) {
    if (!themeStyle) return trimmed;
    if (/<head[^>]*>/i.test(trimmed)) return trimmed.replace(/<head[^>]*>/i, (match) => `${match}\n${themeStyle}`);
    if (/<html[^>]*>/i.test(trimmed)) return trimmed.replace(/<html[^>]*>/i, (match) => `${match}\n<head>${themeStyle}</head>`);
    return `${themeStyle}\n${trimmed}`;
  }
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    themeStyle,
    '</head>',
    '<body>',
    html,
    '</body>',
    '</html>',
  ].join('\n');
}

function CanvasView({
  slide,
  theme,
  appearance,
  fonts,
  fontSizes,
  hasGlobalTop,
}: {
  slide: CanvasSlide;
  theme: ThemeFamilyId;
  appearance: Appearance;
  fonts?: ProjectFonts;
  fontSizes?: ProjectFontSizes;
  hasGlobalTop: boolean;
}) {
  const doc = useMemo(
    () => buildCanvasDocument(slide.html, canvasThemeCss(theme, appearance, fonts, fontSizes)),
    [slide.html, theme, appearance, fonts, fontSizes],
  );
  const hasTitle = slide.title.trim().length > 0;
  const style: CSSProperties = {};
  return (
    <div className={`canvas-view ${hasTitle ? 'has-title' : ''} ${hasGlobalTop ? 'has-global-top' : ''}`} style={style}>
      {hasTitle && (
        <div className="canvas-heading">
          <span className="canvas-kicker">CANVAS COMPONENT</span>
          <h1>{slide.title}</h1>
        </div>
      )}
      <div className="canvas-embed">
        <iframe
          sandbox="allow-scripts"
          srcDoc={doc}
          title={slide.title || '自定义 HTML / Canvas 组件'}
          tabIndex={-1}
        />
      </div>
    </div>
  );
}
