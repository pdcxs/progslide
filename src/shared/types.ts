import type { Appearance, ThemeFamilyId } from './themes';

export type SlideKind = 'commit' | 'terminal' | 'text' | 'canvas';

export type EntranceAnimation = 'none' | 'fade' | 'slide-up' | 'zoom';

/** How removed lines are animated. `typing` backspaces characters one at a time. */
export type DeleteMode = 'block' | 'typing';

export const TYPING_SPEED_MIN = 5;
export const TYPING_SPEED_MAX = 60;

export function clampTypingSpeed(value: number): number {
  return Math.min(TYPING_SPEED_MAX, Math.max(TYPING_SPEED_MIN, value));
}

export interface AnimationDefaults {
  /** Default characters-per-second for slides that follow the global value. */
  typingSpeed: number;
  /** Multiplier for the currently focused hunk's code size (1.2 = 120%). */
  zoomScale: number;
  /** Default characters-per-second for char-by-char deletion (and block deletion timing). */
  deleteSpeed: number;
  /** Default deletion style: remove whole lines, or backspace their characters. */
  deleteMode: DeleteMode;
}

export const DEFAULT_ANIMATION_DEFAULTS: AnimationDefaults = {
  typingSpeed: 10,
  zoomScale: 1.2,
  deleteSpeed: 20,
  deleteMode: 'block',
};

/** Default project-level text in the lower-left slide footer. */
export const DEFAULT_FOOTER_TEXT = '{PROGSLIDE';

/** Default project-level format for the lower-right slide page number. */
export const DEFAULT_PAGE_NUMBER_FORMAT = '{page:2} / {total:2}';

/** Default overline text above a text slide's title, keyed by layout. */
export const DEFAULT_TEXT_EYEBROWS = {
  hero: 'A STORY IN CODE',
  content: 'A NOTE',
} as const;

export interface SlideBase {
  id: string;
  kind: SlideKind;
  animation: EntranceAnimation;
  /** When true, a presentation waits at the initial frame until Space starts the first animation. */
  startOnSpace: boolean;
}

export type CommitFileStatus = 'added' | 'modified' | 'deleted' | 'renamed';

/** How a file is revealed. `inherit` means "use the slide-level setting". */
export type FileTypingMode = 'inherit' | 'typing' | 'instant';

/** auto = new files appear whole, edited files are typed out. */
export type TypingMode = 'auto' | 'typing' | 'instant';

export type PauseMode = 'line' | 'function' | 'file' | 'hunk';

export interface CommitFile {
  id: string;
  /** Path after the commit. For deletions this is the deleted path. */
  path: string;
  /** Path before the commit. Same as `path` except for renames. */
  oldPath: string;
  status: CommitFileStatus;
  oldContent: string;
  newContent: string;
  language: string;
  included: boolean;
  mode: FileTypingMode;
}

export interface CommitMeta {
  hash: string;
  shortHash: string;
  subject: string;
  body: string;
  author: string;
  email: string;
  date: string;
  parents: string[];
  repoName: string;
}

/** Per-slide visibility and optional extra text for the commit details row. */
export interface CommitMetaDisplay {
  showAuthor: boolean;
  showDate: boolean;
  showFileCount: boolean;
  showHash: boolean;
  showPacing: boolean;
  customText: string;
}

export const DEFAULT_COMMIT_META_DISPLAY: CommitMetaDisplay = {
  showAuthor: true,
  showDate: true,
  showFileCount: true,
  showHash: true,
  showPacing: true,
  customText: '',
};

/** Older slides have no metaDisplay and keep the original full commit details. */
export function resolveCommitMetaDisplay(slide: Pick<CommitSlide, 'metaDisplay'>): CommitMetaDisplay {
  const display = slide.metaDisplay;
  return {
    showAuthor: display?.showAuthor !== false,
    showDate: display?.showDate !== false,
    showFileCount: display?.showFileCount !== false,
    showHash: display?.showHash !== false,
    showPacing: display?.showPacing !== false,
    customText: typeof display?.customText === 'string' ? display.customText : '',
  };
}

export type CommitCornerMode = 'default' | 'hash' | 'custom' | 'none';

/** Per-slide content for the top-right corner of a commit slide. */
export interface CommitCornerDisplay {
  mode: CommitCornerMode;
  /** Used in custom mode; supports {hash}/{fullHash}/{page}/{total} and optional safe inline HTML. */
  customText: string;
}

export const DEFAULT_COMMIT_CORNER_TEMPLATE = '{hash} · {page:2} / {total:2}';

export function resolveCommitCornerDisplay(slide: Pick<CommitSlide, 'cornerDisplay'>): CommitCornerDisplay {
  const display = slide.cornerDisplay;
  const mode = display?.mode;
  return {
    mode: mode === 'hash' || mode === 'custom' || mode === 'none' ? mode : 'default',
    customText: typeof display?.customText === 'string' ? display.customText : '',
  };
}

/** An unchanged repository file shown alongside the changed files of a slide. */
export interface ContextFile {
  path: string;
  content: string;
  language: string;
  /** Set when the file exists but its content could not be embedded (binary, too large, ...). */
  omitted?: string;
}

export interface OmittedFile {
  path: string;
  reason: string;
}

export interface CommitSlide extends SlideBase {
  kind: 'commit';
  headline: string;
  caption: string;
  commit: CommitMeta;
  files: CommitFile[];
  /** All other files present at this commit, viewable but not animated. */
  contextFiles?: ContextFile[];
  /** Which commit details to show; missing fields use the full default set. */
  metaDisplay?: Partial<CommitMetaDisplay>;
  /** Top-right corner content; missing uses the original hash + page-number layout. */
  cornerDisplay?: Partial<CommitCornerDisplay>;
  treeBefore: string[];
  treeAfter: string[];
  treeTruncated?: boolean;
  omitted: OmittedFile[];
  typingMode: TypingMode;
  /** Characters per second; null/undefined means "follow the project default". */
  typingSpeed: number | null;
  /** Current-hunk zoom multiplier; null/undefined means "follow the project default". */
  zoomScale: number | null;
  /** Deletion speed override; null/undefined means "follow the project default". */
  deleteSpeed: number | null;
  /** Deletion style override; null/undefined means "follow the project default". */
  deleteMode: DeleteMode | null;
  pauseMode: PauseMode;
  /** Highlight, scroll and enlarge the currently changing code region. */
  focusLens: boolean;
}

export interface TerminalCommand {
  id: string;
  command: string;
  output: string;
}

export interface TerminalSlide extends SlideBase {
  kind: 'terminal';
  title: string;
  prompt: string;
  cwd: string;
  command: string;
  output: string;
  commandMode: 'typing' | 'instant';
  outputMode: 'lines' | 'instant';
  /** Characters per second; null/undefined means "follow the project default". */
  typingSpeed: number | null;
  generatedTitle: string;
  /** One generated path per line. Rendered as a small file tree. */
  generatedFiles: string;
  /** Ordered commands with their own output. Missing on legacy slides -> command/output fallback. */
  commands?: TerminalCommand[];
}

/** Resolve the ordered command list, migrating legacy single-command slides in memory. */
export function resolveTerminalCommands(slide: TerminalSlide): TerminalCommand[] {
  if (slide.commands && slide.commands.length > 0) return slide.commands;
  return [{ id: 'legacy', command: slide.command ?? '', output: slide.output ?? '' }];
}

export type TextRevealEffect = 'typing' | 'instant';

export interface TextSlide extends SlideBase {
  kind: 'text';
  title: string;
  /** Custom overline above the title; missing uses layout default, empty hides it. */
  eyebrow?: string;
  markdown: string;
  layout: 'hero' | 'content';
  /** Markdown units (list items are individual) hidden until Space reveals them. */
  revealOnSpace?: string[];
  /** How gated units appear. Missing/old slides use instant full content and no gates. */
  revealEffect?: TextRevealEffect;
}

export function resolveTextEyebrow(slide: Pick<TextSlide, 'eyebrow' | 'layout'>): string {
  return slide.eyebrow ?? DEFAULT_TEXT_EYEBROWS[slide.layout];
}

/** Expand {page}, {total}, {page:2} and {total:3} tokens in a page-number template. */
export function formatPageNumber(template: string, page: number, total: number): string {
  return template.replace(/\{(page|total)(?::(\d+))?\}/g, (_match, key: 'page' | 'total', width?: string) => {
    const value = String(key === 'page' ? page : total);
    const pad = width ? Math.max(1, Math.min(10, Number(width))) : 0;
    return pad ? value.padStart(pad, '0') : value;
  });
}

export interface CanvasSlide extends SlideBase {
  kind: 'canvas';
  title: string;
  html: string;
}

export type Slide = CommitSlide | TerminalSlide | TextSlide | CanvasSlide;

export interface ProjectSource {
  repoName?: string;
  repoPath?: string;
}

export interface ProjectFonts {
  /** Custom CSS font-family list for slide/body text; empty = built-in Manrope. */
  ui?: string;
  /** Custom CSS font-family list for code; empty = built-in JetBrains Mono. */
  code?: string;
}

export interface ProjectFontSizes {
  /** Commit code base size in px; default 13.5. */
  code?: number;
  /** Slide chrome/file-tree/tab base size in px; default 12. */
  ui?: number;
  /** Markdown body base size in px; default 23. Headings/titles scale by ratio. */
  markdown?: number;
}

export interface Project {
  version: 1;
  id: string;
  title: string;
  subtitle: string;
  createdAt: string;
  updatedAt: string;
  source: ProjectSource;
  slides: Slide[];
  /** Project-wide presentation palette: mainstream family + dark/light variant. */
  theme: ThemeFamilyId;
  appearance: Appearance;
  /** Unified animation defaults; individual slides may override them. */
  defaults: AnimationDefaults;
  /** Optional project-wide custom font families for slides and code. */
  fonts?: ProjectFonts;
  /** Optional project-wide font-size baselines for code, UI chrome and Markdown. */
  fontSizes?: ProjectFontSizes;
  /** Custom lower-left footer text; missing uses DEFAULT_FOOTER_TEXT, empty hides it. */
  footerText?: string;
  /** Optional project-wide upper-left corner text (all slide kinds, including Canvas). */
  topLeftText?: string;
  /** Optional project-wide upper-right corner text; supports hash/page tokens and safe inline HTML. */
  topRightText?: string;
  /** Whether the lower-right page number is shown; missing = true. */
  showPageNumber?: boolean;
  /** Page-number template; see formatPageNumber. Missing uses DEFAULT_PAGE_NUMBER_FORMAT. */
  pageNumberFormat?: string;
  /** Versioned presentation defaults; v2 makes every slide pause before its first animation. */
  behaviorVersion?: number;
}

export interface ProjectSummary {
  id: string;
  title: string;
  subtitle: string;
  slideCount: number;
  updatedAt: string;
  repoName?: string;
  firstKind?: SlideKind;
  theme?: ThemeFamilyId;
  appearance?: Appearance;
}

export interface GitCommitSummary {
  hash: string;
  shortHash: string;
  parents: string[];
  author: string;
  email: string;
  date: string;
  subject: string;
  body: string;
}

export interface RepoInspect {
  root: string;
  name: string;
  branch: string;
  head: string;
  commits: GitCommitSummary[];
  totalCommits: number;
  truncated: boolean;
}

export interface GitFilePayload {
  path: string;
  oldPath: string;
  status: CommitFileStatus;
  oldContent: string;
  newContent: string;
}

export interface GitContextFilePayload {
  path: string;
  content?: string;
  omitted?: string;
}

export interface CommitPayload {
  hash: string;
  repoName: string;
  commit: GitCommitSummary;
  parent: string | null;
  files: GitFilePayload[];
  contextFiles?: GitContextFilePayload[];
  omitted: OmittedFile[];
  treeBefore: string[];
  treeAfter: string[];
  treeTruncated: boolean;
  changesTotal: number;
}

export const SLIDE_KIND_LABEL: Record<SlideKind, string> = {
  commit: 'Git 提交',
  terminal: '终端命令',
  text: '文本卡片',
  canvas: 'Canvas 组件',
};

export const PAUSE_MODE_LABEL: Record<PauseMode, string> = {
  line: '按行',
  function: '按函数',
  file: '按文件',
  hunk: '按 Hunk',
};

export const DELETE_MODE_LABEL: Record<DeleteMode, string> = {
  block: '整块删除',
  typing: '逐字删除',
};

export const ENTRANCE_LABEL: Record<EntranceAnimation, string> = {
  none: '无',
  fade: '淡入',
  'slide-up': '上滑',
  zoom: '缩放',
};
