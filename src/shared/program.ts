import {
  type CommitFile,
  type CommitSlide,
  type AnimationDefaults,
  type DeleteMode,
  type PauseMode,
  type Slide,
  type TerminalSlide,
  type TextSlide,
} from './types';
import { PAUSE_MODE_LABEL, clampTypingSpeed, resolveTerminalCommands } from './types';
import { DEFAULT_ANIMATION_DEFAULTS } from './types';
import { computeFileDiff, splitLines, type FileDiff } from './diff';
import { detectFunctions, findEnclosingFunction, functionKey } from './functions';
import { parseGeneratedPaths } from './tree';
import { markdownUnits } from './markdownBlocks';
import { diffArrays } from 'diff';

export interface DisplayLine {
  id: string;
  text: string;
  kind: 'normal' | 'inserted' | 'removing' | 'editing';
}

export type CommitFilePhase = 'pending' | 'editing' | 'done';
export type FileEventKind = 'created' | 'deleting' | 'renaming';

export interface FileEventState {
  index: number;
  kind: FileEventKind;
}

export interface FocusHunk {
  /** Zero-based unified-hunk index and total unified-hunk count for the active file. */
  index: number;
  total: number;
  /**
   * Ranges of the lines actually changed by the current block (never context):
   * old ids are o{oldIndex}, new ids are n{newIndex}.
   */
  oldStart: number;
  oldEnd: number;
  newStart: number;
  newEnd: number;
}

export interface FileSwitchState {
  from: number;
  to: number;
}

export interface CommitSnapshot {
  kind: 'commit';
  activeFileIndex: number;
  lines: DisplayLine[];
  fileStatuses: CommitFilePhase[];
  treePaths: string[];
  cursorLineId: string | null;
  /** Caret position in Unicode code points on cursorLineId (null = no caret). */
  cursorIndex: number | null;
  /** Current changed line to spotlight, scroll to and zoom into. */
  focusLineId: string | null;
  /** Short-lived file lifecycle card: created / deleting / renaming. */
  fileEvent: FileEventState | null;
  /** The hunk currently enlarged (only its lines are zoomed). */
  focusHunk: FocusHunk | null;
  /** Set during the animated switch from one file to the next. */
  fileSwitch: FileSwitchState | null;
}

export interface TerminalSnapshot {
  kind: 'terminal';
  commandText: string;
  /** Number of commands completed above the active prompt. */
  completedCommands: number;
  /** Visible output lines for the active command. */
  activeOutputCount: number;
  /** Total visible output lines across history and the active command. */
  outputCount: number;
  generatedCount: number;
}

export interface TextSnapshot {
  kind: 'text';
  /** Visible Unicode code points per Markdown reveal unit (missing = full). */
  visibleChars: Record<string, number>;
}

export interface StaticSnapshot {
  kind: 'static';
}

export type SlideSnapshot = CommitSnapshot | TerminalSnapshot | TextSnapshot | StaticSnapshot;
export type SlidePhase = 'ready' | 'playing' | 'paused' | 'waiting' | 'done';

export type CommitAction =
  | { type: 'start-file'; index: number }
  | { type: 'instant-file'; index: number; lines: DisplayLine[] }
  | { type: 'mark-remove'; index: number; count: number }
  | { type: 'remove-lines'; index: number; count: number }
  | { type: 'insert-line'; index: number; lineId: string; initialText?: string }
  | { type: 'type-char'; lineId: string; char: string; at?: number }
  | { type: 'delete-char'; lineId: string; at?: number }
  | { type: 'begin-line-edit'; lineId: string; column?: number }
  | { type: 'finish-line-edit'; fromId: string; toId: string; kind: 'inserted' }
  | { type: 'complete-file'; index: number }
  | { type: 'file-event'; index: number; kind: FileEventKind }
  | { type: 'clear-file-event' }
  | { type: 'focus-hunk'; hunk: FocusHunk }
  | { type: 'clear-focus-hunk' }
  | { type: 'clear-file-switch' }
  | { type: 'finish-slide' };

export type TerminalAction =
  | { type: 'terminal-command-char'; char: string }
  | { type: 'terminal-command-set'; text: string }
  | { type: 'terminal-next-command' }
  | { type: 'terminal-output-set'; count: number; base?: number }
  | { type: 'terminal-generated-set'; count: number };

export type TextAction = { type: 'text-reveal-set'; unitId: string; count: number };

export type ProgramAction = CommitAction | TerminalAction | TextAction;

/** Time for the code viewport's eased camera move to reach a newly focused hunk. */
export const CODE_CAMERA_SCROLL_MS = 900;
/** Extra breathing room after the move completes, before typing begins. */
export const CODE_CAMERA_SETTLE_PAD_MS = 160;

/** What caused a Space gate. Pause modes are user-selectable; transitions are built in. */
export type GateKind = PauseMode | 'switch' | 'lifecycle' | 'text';

export interface ProgramStep {
  /** Milliseconds at 1x speed. May be zero for immediate state changes. */
  duration: number;
  action?: ProgramAction;
  label?: string;
  /** A zero-duration gate: playback enters `waiting` until the user presses Space. */
  waitForUser?: boolean;
  waitKind?: GateKind;
  waitLabel?: string;
}

export interface SlideProgram {
  slideId: string;
  kind: Slide['kind'];
  steps: ProgramStep[];
  totalMs: number;
  initial: SlideSnapshot;
  final: SlideSnapshot;
}

/** Binary payloads are intentionally never part of the code animation or its tabs. */
export function isBinaryCommitFile(file: Pick<CommitFile, 'oldContent' | 'newContent' | 'language'>): boolean {
  return file.language === 'binary' || file.oldContent.includes('\u0000') || file.newContent.includes('\u0000');
}

export function includedFiles(slide: CommitSlide): CommitFile[] {
  return slide.files.filter((f) => f.included && !isBinaryCommitFile(f));
}

export function baseName(path: string): string {
  return path.split('/').pop() || path;
}

export function resolveFileMode(slide: CommitSlide, file: CommitFile): 'typing' | 'instant' {
  if (file.mode === 'typing' || file.mode === 'instant') return file.mode;
  if (slide.typingMode === 'typing' || slide.typingMode === 'instant') return slide.typingMode;
  return file.status === 'added' ? 'instant' : 'typing';
}

/** Effective typing speed: per-slide override, or the project-wide unified value. */
export function resolveTypingSpeed(
  slide: Pick<CommitSlide | TerminalSlide, 'typingSpeed'>,
  defaults: AnimationDefaults = DEFAULT_ANIMATION_DEFAULTS,
): number {
  const requested =
    typeof slide.typingSpeed === 'number' && Number.isFinite(slide.typingSpeed)
      ? slide.typingSpeed
      : defaults.typingSpeed;
  return clampTypingSpeed(
    typeof requested === 'number' && Number.isFinite(requested) ? requested : DEFAULT_ANIMATION_DEFAULTS.typingSpeed,
  );
}

/** Effective hunk magnification: per-slide override, or the project-wide unified value. */
export function resolveZoomScale(
  slide: Pick<CommitSlide, 'zoomScale'>,
  defaults: AnimationDefaults = DEFAULT_ANIMATION_DEFAULTS,
): number {
  return typeof slide.zoomScale === 'number' && Number.isFinite(slide.zoomScale)
    ? slide.zoomScale
    : defaults.zoomScale;
}

/** Effective deletion speed: per-slide override, or the project-wide unified value. */
export function resolveDeleteSpeed(
  slide: Pick<CommitSlide, 'deleteSpeed'>,
  defaults: AnimationDefaults = DEFAULT_ANIMATION_DEFAULTS,
): number {
  return typeof slide.deleteSpeed === 'number' && Number.isFinite(slide.deleteSpeed)
    ? slide.deleteSpeed
    : defaults.deleteSpeed ?? DEFAULT_ANIMATION_DEFAULTS.deleteSpeed;
}

/** Effective deletion style: per-slide override, or the project-wide unified value. */
export function resolveDeleteMode(
  slide: Pick<CommitSlide, 'deleteMode'>,
  defaults: AnimationDefaults = DEFAULT_ANIMATION_DEFAULTS,
): DeleteMode {
  return slide.deleteMode === 'typing' || slide.deleteMode === 'block'
    ? slide.deleteMode
    : defaults.deleteMode === 'typing'
      ? 'typing'
      : 'block';
}

export function oldDisplayLines(file: CommitFile): DisplayLine[] {
  return splitLines(file.oldContent).map((text, i) => ({ id: `o${i}`, text, kind: 'normal' }));
}

export function finalDisplayLines(file: CommitFile, diff?: FileDiff): DisplayLine[] {
  const d = diff ?? computeFileDiff(file.oldContent, file.newContent);
  return splitLines(file.newContent).map((text, i) => ({
    id: `n${i}`,
    text,
    kind: d.addedNewLines.has(i) ? 'inserted' : 'normal',
  }));
}

/** Snapshot shown before the first action of a commit slide. */
export function initialCommitSnapshot(slide: CommitSlide): CommitSnapshot {
  const files = includedFiles(slide);
  if (files.length === 0) {
    return {
      kind: 'commit',
      activeFileIndex: -1,
      lines: [],
      fileStatuses: [],
      treePaths: [...slide.treeAfter],
      cursorLineId: null,
      cursorIndex: null,
      focusLineId: null,
      fileEvent: null,
      focusHunk: null,
      fileSwitch: null,
    };
  }
  const first = files[0];
  const tree = [...slide.treeBefore];
  return {
    kind: 'commit',
    activeFileIndex: 0,
    lines: oldDisplayLines(first),
    fileStatuses: files.map((_, i) => (i === 0 ? 'editing' : 'pending')),
    treePaths: tree,
    cursorLineId: null,
    cursorIndex: null,
    focusLineId: null,
    fileEvent: null,
    focusHunk: null,
    fileSwitch: null,
  };
}

/** The state a commit slide reaches when its animation completes. */
export function finalCommitSnapshot(slide: CommitSlide): CommitSnapshot {
  const files = includedFiles(slide);
  if (files.length === 0) return initialCommitSnapshot(slide);
  const last = files.length - 1;
  return {
    kind: 'commit',
    activeFileIndex: last,
    lines: finalDisplayLines(files[last]),
    fileStatuses: files.map(() => 'done'),
    treePaths: [...slide.treeAfter],
    cursorLineId: null,
    cursorIndex: null,
    focusLineId: null,
    fileEvent: null,
    focusHunk: null,
    fileSwitch: null,
  };
}

function applyCommitAction(slide: CommitSlide, state: CommitSnapshot, action: CommitAction): CommitSnapshot {
  const files = includedFiles(slide);
  switch (action.type) {
    case 'start-file': {
      const file = files[action.index];
      if (!file) return state;
      const statuses = state.fileStatuses.slice();
      statuses[action.index] = 'editing';
      return {
        kind: 'commit',
        activeFileIndex: action.index,
        lines: oldDisplayLines(file),
        fileStatuses: statuses,
        treePaths: state.treePaths,
        cursorLineId: null,
        cursorIndex: null,
        focusLineId: null,
        fileEvent: null,
        focusHunk: null,
        fileSwitch:
          state.activeFileIndex >= 0 && state.activeFileIndex !== action.index
            ? { from: state.activeFileIndex, to: action.index }
            : null,
      };
    }
    case 'instant-file':
      return { ...state, lines: action.lines, cursorLineId: null, cursorIndex: null, focusLineId: null, focusHunk: null };
    case 'mark-remove': {
      const lines = state.lines.slice();
      for (let i = action.index; i < action.index + action.count && i < lines.length; i++) {
        lines[i] = { ...lines[i], kind: 'removing' };
      }
      return { ...state, lines, cursorLineId: null, cursorIndex: null, focusLineId: lines[action.index]?.id ?? null };
    }
    case 'remove-lines': {
      const lines = state.lines.slice();
      lines.splice(action.index, action.count);
      const nextIndex = Math.min(action.index, lines.length - 1);
      return {
        ...state,
        lines,
        cursorLineId: null,
        cursorIndex: null,
        focusLineId: nextIndex >= 0 ? lines[nextIndex]?.id ?? null : null,
      };
    }
    case 'insert-line': {
      const lines = state.lines.slice();
      const initialText = action.initialText ?? '';
      lines.splice(action.index, 0, { id: action.lineId, text: initialText, kind: 'inserted' });
      return {
        ...state,
        lines,
        cursorLineId: action.lineId,
        cursorIndex: Array.from(initialText).length,
        focusLineId: action.lineId,
      };
    }
    case 'type-char': {
      const lines = state.lines.slice();
      const at = lines.findIndex((l) => l.id === action.lineId);
      let cursorIndex = state.cursorIndex;
      if (at >= 0) {
        if (action.at === undefined) {
          lines[at] = { ...lines[at], text: lines[at].text + action.char };
          cursorIndex = Array.from(lines[at].text).length;
        } else {
          const chars = Array.from(lines[at].text);
          const insertAt = Math.max(0, Math.min(chars.length, action.at));
          chars.splice(insertAt, 0, action.char);
          lines[at] = { ...lines[at], text: chars.join('') };
          cursorIndex = insertAt + Array.from(action.char).length;
        }
      }
      return { ...state, lines, cursorLineId: action.lineId, cursorIndex, focusLineId: action.lineId };
    }
    case 'delete-char': {
      const lines = state.lines.slice();
      const at = lines.findIndex((l) => l.id === action.lineId);
      let cursorIndex = state.cursorIndex;
      if (at >= 0) {
        const chars = Array.from(lines[at].text);
        const index = action.at === undefined ? chars.length - 1 : action.at;
        if (index >= 0 && index < chars.length) {
          chars.splice(index, 1);
          lines[at] = { ...lines[at], text: chars.join('') };
          cursorIndex = Math.min(index, chars.length);
        } else {
          cursorIndex = Math.max(0, Math.min(chars.length, index));
        }
      }
      return { ...state, lines, cursorLineId: action.lineId, cursorIndex, focusLineId: action.lineId };
    }
    case 'begin-line-edit': {
      const editingLine = state.lines.find((line) => line.id === action.lineId);
      return {
        ...state,
        lines: state.lines.map((line) => (line.id === action.lineId ? { ...line, kind: 'editing' } : line)),
        cursorLineId: action.lineId,
        cursorIndex:
          typeof action.column === 'number'
            ? action.column
            : editingLine
              ? Array.from(editingLine.text).length
              : 0,
        focusLineId: action.lineId,
      };
    }
    case 'finish-line-edit':
      return {
        ...state,
        lines: state.lines.map((line) =>
          line.id === action.fromId ? { ...line, id: action.toId, kind: action.kind } : line,
        ),
        cursorLineId: action.toId,
        cursorIndex: state.cursorIndex,
        focusLineId: action.toId,
      };
    case 'complete-file': {
      const file = files[action.index];
      if (!file) return state;
      const statuses = state.fileStatuses.slice();
      statuses[action.index] = 'done';
      let tree = state.treePaths.slice();
      if (file.status === 'deleted') tree = tree.filter((p) => p !== file.oldPath && p !== file.path);
      if (file.status === 'renamed') tree = tree.filter((p) => p !== file.oldPath);
      if (file.status === 'added' || file.status === 'renamed') {
        if (!tree.includes(file.path)) tree.push(file.path);
      }
      return {
        ...state,
        fileStatuses: statuses,
        treePaths: tree,
        cursorLineId: null,
        cursorIndex: null,
        focusLineId: null,
        fileEvent: null,
        focusHunk: null,
        fileSwitch: null,
      };
    }
    case 'file-event': {
      const file = files[action.index];
      if (!file) return state;
      let tree = state.treePaths;
      if (action.kind === 'created' && !tree.includes(file.path)) tree = [...tree, file.path];
      return { ...state, treePaths: tree, fileEvent: { index: action.index, kind: action.kind } };
    }
    case 'clear-file-event':
      return { ...state, fileEvent: null };
    case 'focus-hunk':
      return { ...state, focusHunk: action.hunk, focusLineId: null, cursorLineId: null, cursorIndex: null };
    case 'clear-focus-hunk':
      return { ...state, focusHunk: null, focusLineId: null, cursorLineId: null, cursorIndex: null };
    case 'clear-file-switch':
      return { ...state, fileSwitch: null };
    case 'finish-slide':
      return {
        ...state,
        fileStatuses: state.fileStatuses.map(() => 'done'),
        treePaths: [...slide.treeAfter],
        cursorLineId: null,
        cursorIndex: null,
        focusLineId: null,
        fileEvent: null,
        focusHunk: null,
        fileSwitch: null,
      };
  }
}

function applyTerminalAction(state: TerminalSnapshot, action: TerminalAction): TerminalSnapshot {
  switch (action.type) {
    case 'terminal-command-char':
      return { ...state, commandText: state.commandText + action.char };
    case 'terminal-command-set':
      return { ...state, commandText: action.text };
    case 'terminal-next-command':
      return { ...state, completedCommands: state.completedCommands + 1, commandText: '', activeOutputCount: 0 };
    case 'terminal-output-set':
      return {
        ...state,
        outputCount: (action.base ?? 0) + action.count,
        activeOutputCount: action.count,
      };
    case 'terminal-generated-set':
      return { ...state, generatedCount: action.count };
  }
}

export function applyProgramAction(
  slide: Slide,
  snapshot: SlideSnapshot,
  action: ProgramAction,
): SlideSnapshot {
  if (slide.kind === 'commit' && snapshot.kind === 'commit') {
    return applyCommitAction(slide, snapshot, action as CommitAction);
  }
  if (slide.kind === 'terminal' && snapshot.kind === 'terminal') {
    return applyTerminalAction(snapshot, action as TerminalAction);
  }
  if (slide.kind === 'text' && snapshot.kind === 'text' && action.type === 'text-reveal-set') {
    return {
      kind: 'text',
      visibleChars: {
        ...snapshot.visibleChars,
        [action.unitId]: Math.max(0, action.count),
      },
    };
  }
  return snapshot;
}

export function splitOutputLines(output: string): string[] {
  const normalized = output.replace(/\r\n?/g, '\n');
  if (normalized === '') return [];
  const lines = normalized.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * For function pauses: an inserted line closes a pause boundary when it is the
 * last changed line of the function it belongs to. Top-level changes pause at
 * the end of their change run (blank glue lines do not add an extra pause).
 */
export function functionPauseLines(diff: FileDiff, newLines: string[], language: string): Set<number> {
  const spans = detectFunctions(newLines, language);
  const inserted: Array<{ line: number; key: string; text: string }> = [];
  for (const block of diff.blocks) {
    for (let i = 0; i < block.inserted.length; i++) {
      const line = block.newStart + i;
      const fn = findEnclosingFunction(spans, line);
      inserted.push({
        line,
        key: fn ? functionKey(fn) : `top:${block.index}`,
        text: newLines[line] ?? '',
      });
    }
  }
  const out = new Set<number>();
  for (let i = 0; i < inserted.length; i++) {
    const cur = inserted[i];
    const next = inserted[i + 1];
    if (next && next.key === cur.key) continue;
    if (cur.key.startsWith('fn:') || cur.text.trim() !== '') out.add(cur.line);
  }
  return out;
}

type MorphTokenKind = 'word' | 'number' | 'space' | 'symbol';

interface MorphToken {
  text: string;
  kind: MorphTokenKind;
  /** Length in Unicode code points (the same unit as cursor actions). */
  length: number;
}

const MORPH_MULTI_OPS = [
  '>>>=', '===', '!==', '>>>', '<<=', '>>=', '...', '<=>', '==', '!=', '<=', '>=',
  '++', '--', '&&', '||', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<', '>>',
  '**', '??', '?.', '::', '=>', '->', '..=', '//', ':=', '<>', '/*', '*/',
].sort((a, b) => b.length - a.length);
const MORPH_ESCAPE_RE = /[.*+?^${}()|[\]\\]/g;
const MORPH_TOKEN_RE = new RegExp(
  [
    '\\s+',
    '[\\p{L}_$][\\p{L}\\p{N}_$]*',
    '\\d[\\p{L}\\p{N}_$.]*',
    ...MORPH_MULTI_OPS.map((op) => op.replace(MORPH_ESCAPE_RE, '\\$&')),
    '[^\\s\\p{L}\\p{N}_$]',
  ].join('|'),
  'gu',
);

function tokenizeLine(text: string): MorphToken[] {
  const tokens: MorphToken[] = [];
  MORPH_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MORPH_TOKEN_RE.exec(text)) !== null) {
    const value = match[0];
    if (!value) {
      MORPH_TOKEN_RE.lastIndex++;
      continue;
    }
    const kind: MorphTokenKind = /^\s/u.test(value)
      ? 'space'
      : /^[\p{L}_$]/u.test(value)
        ? 'word'
        : /^\d/u.test(value)
          ? 'number'
          : 'symbol';
    tokens.push({ text: value, kind, length: Array.from(value).length });
  }
  return tokens;
}

export interface LineMorphEdit {
  /** Code-point offset in the old line where this edit starts. */
  oldStart: number;
  /** Number of old code points removed at oldStart. */
  oldCount: number;
  /** Replacement text inserted at oldStart. */
  newText: string;
}

function refineWordEdit(start: number, oldText: string, newText: string): LineMorphEdit[] | null {
  const before = Array.from(oldText);
  const after = Array.from(newText);
  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix++;
  }
  const common = prefix + suffix;
  // Only closely related identifiers (word -> world, bye -> goodbye,
  // oldValue -> newValue) are refined to a character-level tweak inside the
  // word. Unrelated identifiers (int -> size_t) are replaced as whole words.
  if (common === 0 || common / Math.max(before.length, after.length) < 0.4) return null;
  const oldMiddle = before.slice(prefix, before.length - suffix);
  const newMiddle = after.slice(prefix, after.length - suffix);
  if (oldMiddle.length === 0 && newMiddle.length === 0) return [];
  return [{ oldStart: start + prefix, oldCount: oldMiddle.length, newText: newMiddle.join('') }];
}

/**
 * Word/token-level edit plan for a replaced line. Whitespace between unchanged
 * tokens and the common leading indentation are kept untouched. Lexical words,
 * numbers, operators and punctuation are compared as tokens; a token that only
 * changed is removed/replaced as a unit (int -> size_t, 0 -> 10, ++ -> --).
 * Closely related identifiers still use a small character-level refinement so
 * word -> world inserts the missing `l` without rewriting the whole word.
 * Whitespace-only or operator tokens are never character-refined.
 */
export function planLineEdits(oldText: string, newText: string): LineMorphEdit[] {
  const oldChars = Array.from(oldText);
  const newChars = Array.from(newText);
  let indent = 0;
  while (
    indent < oldChars.length &&
    indent < newChars.length &&
    oldChars[indent] === newChars[indent] &&
    /\s/u.test(oldChars[indent])
  ) {
    indent++;
  }
  const oldTokens = tokenizeLine(oldChars.slice(indent).join(''));
  const newTokens = tokenizeLine(newChars.slice(indent).join(''));
  const parts = diffArrays(
    oldTokens.map((token) => token.text),
    newTokens.map((token) => token.text),
  ) as Array<{ value: string[]; added?: boolean; removed?: boolean }>;
  const edits: LineMorphEdit[] = [];
  let oldIndex = 0;
  let newIndex = 0;
  let oldPos = indent;
  let groupStart = -1;
  let groupOldCount = 0;
  let groupNewText = '';
  let removed: MorphToken[] = [];
  let added: MorphToken[] = [];

  const flush = () => {
    if (groupStart < 0) return;
    if (groupOldCount > 0 || groupNewText.length > 0) {
      let refined: LineMorphEdit[] | null = null;
      if (removed.length === 1 && added.length === 1 && removed[0].kind === 'word' && added[0].kind === 'word') {
        refined = refineWordEdit(groupStart, removed[0].text, added[0].text);
      }
      if (refined) edits.push(...refined);
      else edits.push({ oldStart: groupStart, oldCount: groupOldCount, newText: groupNewText });
    }
    groupStart = -1;
    groupOldCount = 0;
    groupNewText = '';
    removed = [];
    added = [];
  };

  for (const part of parts) {
    if (!part.added && !part.removed) {
      flush();
      for (let i = 0; i < part.value.length; i++) {
        oldPos += oldTokens[oldIndex++].length;
        newIndex++;
      }
    } else if (part.removed) {
      if (groupStart < 0) groupStart = oldPos;
      for (let i = 0; i < part.value.length; i++) {
        const token = oldTokens[oldIndex++];
        removed.push(token);
        groupOldCount += token.length;
        oldPos += token.length;
      }
    } else {
      if (groupStart < 0) groupStart = oldPos;
      for (let i = 0; i < part.value.length; i++) {
        const token = newTokens[newIndex++];
        added.push(token);
        groupNewText += token.text;
      }
    }
  }
  flush();
  // Punctuation such as quotes, parentheses and semicolons often survives a
  // token diff even when the two statements are unrelated. If the token edits
  // would delete most of the old code, fall back to one whole-statement edit:
  // keep only the common indentation, remove the complete old code, then type
  // the complete new code. The lower bound keeps tiny words/calls word-level
  // (e.g. call(); -> run(); only changes the callee token).
  const oldCodeLength = oldChars.length - indent;
  if (oldCodeLength > 0) {
    const removedOldChars = edits.reduce((sum, edit) => sum + edit.oldCount, 0);
    if (removedOldChars >= 8 && removedOldChars / oldCodeLength >= 0.5) {
      // Even when the change is large, don't delete a shared code prefix just
      // to type it again. Keep the longest common prefix and delete only the
      // suffix (from the end backwards), then type the new suffix. For example
      // println!("old ...") -> println!("new ...") keeps println!(".
      let commonPrefix = 0;
      while (
        indent + commonPrefix < oldChars.length &&
        indent + commonPrefix < newChars.length &&
        oldChars[indent + commonPrefix] === newChars[indent + commonPrefix]
      ) {
        commonPrefix++;
      }
      return [{
        oldStart: indent + commonPrefix,
        oldCount: oldCodeLength - commonPrefix,
        newText: newChars.slice(indent + commonPrefix).join(''),
      }];
    }
  }
  return edits;
}

/**
 * Legacy single-span shape kept for callers/tests that only need the classic
 * one-middle morph. Animation uses the ordered word-level edits above.
 */
export function planLineMorph(oldText: string, newText: string): {
  prefix: number;
  oldMiddle: string[];
  newMiddle: string[];
} {
  const before = Array.from(oldText);
  const after = Array.from(newText);
  const edits = planLineEdits(oldText, newText);
  if (edits.length === 0) return { prefix: before.length, oldMiddle: [], newMiddle: [] };
  const first = edits[0];
  const last = edits[edits.length - 1];
  let delta = 0;
  let lastNewStart = last.oldStart;
  for (const edit of edits) {
    const newStart = edit.oldStart + delta;
    if (edit === last) lastNewStart = newStart;
    delta += Array.from(edit.newText).length - edit.oldCount;
  }
  const prefix = first.oldStart;
  const oldEnd = last.oldStart + last.oldCount;
  const newEnd = lastNewStart + Array.from(last.newText).length;
  return {
    prefix,
    oldMiddle: before.slice(prefix, oldEnd),
    newMiddle: after.slice(prefix, newEnd),
  };
}

export function buildCommitProgram(
  slide: CommitSlide,
  defaults: AnimationDefaults = DEFAULT_ANIMATION_DEFAULTS,
): SlideProgram {
  const files = includedFiles(slide);
  const steps: ProgramStep[] = [];
  const initial = initialCommitSnapshot(slide);
  const charMs = 1000 / Math.max(2, resolveTypingSpeed(slide, defaults));
  const deleteMode = resolveDeleteMode(slide, defaults);
  const deleteSpeed = Math.max(2, resolveDeleteSpeed(slide, defaults));
  const deleteCharMs = 1000 / deleteSpeed;
  // In whole-block mode the same "delete speed" controls the mark/remove
  // transition duration (faster speed = snappier fade). At the default
  // 20 chars/sec this keeps the established 170ms whole-block timing.
  const blockDeleteMs = Math.max(
    70,
    Math.min(900, Math.round((170 * DEFAULT_ANIMATION_DEFAULTS.deleteSpeed) / deleteSpeed)),
  );
  const lensOn = slide.focusLens !== false;
  const addWait = (kind: PauseMode) => {
    steps.push({
      duration: 0,
      waitForUser: true,
      waitKind: kind,
      waitLabel: PAUSE_MODE_LABEL[kind],
      label: `等待确认 · ${PAUSE_MODE_LABEL[kind]}`,
    });
  };
  const addTransitionGate = (kind: 'switch' | 'lifecycle', waitLabel: string) => {
    steps.push({
      duration: 0,
      waitForUser: true,
      waitKind: kind,
      waitLabel,
      label: `等待确认 · ${waitLabel}`,
    });
  };
  const lastStepIsGate = () => steps.length > 0 && steps[steps.length - 1].waitForUser === true;

  if (files.length === 0) {
    steps.push({ duration: 0, action: { type: 'finish-slide' } });
    return {
      slideId: slide.id,
      kind: 'commit',
      steps,
      totalMs: 0,
      initial,
      final: finalCommitSnapshot(slide),
    };
  }

  steps.push({ duration: 520, label: '查看初始状态' });

  for (let fi = 0; fi < files.length; fi++) {
    const file = files[fi];
    if (fi > 0) {
      // A file breakpoint already gated the completed previous file (its next
      // action is this switch), so do not stack two waits on the same state.
      if (!lastStepIsGate()) addTransitionGate('switch', '切换文件');
      steps.push({ duration: 820, action: { type: 'start-file', index: fi }, label: `切换文件 · ${baseName(file.path)}` });
      steps.push({ duration: 0, action: { type: 'clear-file-switch' } });
    }
    const mode = resolveFileMode(slide, file);
    const diff = computeFileDiff(file.oldContent, file.newContent);
    const newLines = splitLines(file.newContent);
    const eventKind = file.status === 'added' ? 'created' : file.status === 'deleted' ? 'deleting' : file.status === 'renamed' ? 'renaming' : null;
    if (eventKind) {
      const eventDuration = eventKind === 'created' ? 980 : eventKind === 'deleting' ? 1040 : 980;
      const eventLabel =
        eventKind === 'created' ? '新建文件' : eventKind === 'deleting' ? '删除文件' : '重命名文件';
      // The first animation of the slide is already covered by the page-start
      // Space gate; every later lifecycle card gets its own built-in gate.
      if (fi > 0) addTransitionGate('lifecycle', eventLabel);
      steps.push({
        duration: eventDuration,
        action: { type: 'file-event', index: fi, kind: eventKind },
        label: `${eventLabel} · ${baseName(file.path)}`,
      });
      steps.push({ duration: 0, action: { type: 'clear-file-event' } });
    }

    if (mode === 'instant') {
      steps.push({
        duration: 280,
        action: { type: 'instant-file', index: fi, lines: finalDisplayLines(file, diff) },
        label: `整块显示 ${baseName(file.path)}`,
      });
    } else if (diff.blocks.length === 0) {
      steps.push({ duration: 480, label: '内容未变' });
    } else {
      const fnPause = slide.pauseMode === 'function' ? functionPauseLines(diff, newLines, file.language) : new Set<number>();
      // Animation hunks are exactly the visible contiguous change blocks:
      // focus, hunk numbering and hunk pauses must all split at the same place.
      const hunkTotal = diff.blocks.length;

      let shift = 0;
      for (const block of diff.blocks) {
        if (lensOn) {
          const hunkIndex = block.index;
          // Zoom only the lines that actually change in this block. Unified
          // diff context belongs to the hunk's display range, not its edit:
          // appending a function must never enlarge the unchanged function above.
          steps.push({
            duration: 0,
            action: {
              type: 'focus-hunk',
              hunk: {
                index: hunkIndex,
                total: hunkTotal,
                oldStart: block.oldStart,
                oldEnd: block.oldStart + block.deleted.length,
                newStart: block.newStart,
                newEnd: block.newStart + block.inserted.length,
              },
            },
            label: `聚焦 Hunk ${hunkIndex + 1}/${hunkTotal}`,
          });
          steps.push({ duration: 340, label: `放大 Hunk ${hunkIndex + 1}/${hunkTotal}` });
          // Finish the eased camera move (and zoom growth) before any typing
          // starts. The scroll starts with the focus-hunk action above; this
          // wait covers the full camera duration plus a small safety margin.
          steps.push({
            duration: Math.max(0, CODE_CAMERA_SCROLL_MS - 340 + CODE_CAMERA_SETTLE_PAD_MS),
            label: '镜头对准后开始输入',
          });
        }
        const at = block.oldStart + shift;
        const pairCount = Math.min(block.deleted.length, block.inserted.length);
        // Any replaced line is edited in place, even when the block changes
        // its line count. Keep the common prefix/suffix (including identical
        // leading indentation) and animate only the differing middle. When the
        // indentation differs, the prefix is the common leading whitespace:
        // remove the old extra indent with the old code, then type the new
        // extra indent and the new code from that point.
        for (let li = 0; li < pairCount; li++) {
          const newLineIndex = block.newStart + li;
          const oldLineId = `o${block.oldStart + li}`;
          const newLineId = `n${newLineIndex}`;
          const edits = planLineEdits(block.deleted[li], block.inserted[li]);
          const oldLineLength = Array.from(block.deleted[li]).length;
          steps.push({
            duration: 0,
            action: {
              type: 'begin-line-edit',
              lineId: oldLineId,
              column: edits.length > 0 ? edits[0].oldStart : oldLineLength,
            },
            label: '比较新旧行，原地修改',
          });
          // Apply the token-level edits from left to right. `delta` maps the
          // next old-line offset to its current position after earlier edits.
          let delta = 0;
          for (const edit of edits) {
            const start = edit.oldStart + delta;
            for (let k = edit.oldCount - 1; k >= 0; k--) {
              steps.push({
                duration: deleteCharMs,
                action: { type: 'delete-char', lineId: oldLineId, at: start + k },
                label: '只删除不同的字符',
              });
            }
            const newChars = Array.from(edit.newText);
            for (let j = 0; j < newChars.length; j++) {
              steps.push({
                duration: charMs,
                action: { type: 'type-char', lineId: oldLineId, char: newChars[j], at: start + j },
                label: '只插入缺少的字符',
              });
            }
            delta += newChars.length - edit.oldCount;
          }
          steps.push({
            duration: 0,
            action: { type: 'finish-line-edit', fromId: oldLineId, toId: newLineId, kind: 'inserted' },
            label: '这一行更新完成',
          });
          if (slide.pauseMode === 'line') addWait('line');
          else if (slide.pauseMode === 'function' && fnPause.has(newLineIndex)) addWait('function');
        }
        const extraOldCount = block.deleted.length - pairCount;
        if (extraOldCount > 0) {
          // Lines left over after the in-place pairs are removed from the end
          // of the block (the paired edits already occupy the start).
          const removeAt = at + pairCount;
          if (deleteMode === 'typing') {
            steps.push({
              duration: 0,
              action: { type: 'mark-remove', index: removeAt, count: extraOldCount },
              label: '标记待逐字删除的代码',
            });
            for (let li = block.deleted.length - 1; li >= pairCount; li--) {
              const lineId = `o${block.oldStart + li}`;
              const chars = Array.from(block.deleted[li]);
              if (chars.length === 0) steps.push({ duration: 55, label: '空行' });
              for (let k = chars.length - 1; k >= 0; k--) {
                steps.push({
                  duration: deleteCharMs,
                  action: { type: 'delete-char', lineId, at: k },
                  label: '逐字删除旧代码',
                });
              }
            }
            steps.push({
              duration: 70,
              action: { type: 'remove-lines', index: removeAt, count: extraOldCount },
              label: '移除已经删空的旧行',
            });
          } else {
            steps.push({
              duration: blockDeleteMs,
              action: { type: 'mark-remove', index: removeAt, count: extraOldCount },
              label: '标记待删除的代码',
            });
            steps.push({
              duration: blockDeleteMs,
              action: { type: 'remove-lines', index: removeAt, count: extraOldCount },
              label: '删除旧代码',
            });
          }
        }

        // Only truly new lines are inserted; lines paired above already exist
        // in place with their preserved indentation. Like an editor's auto
        // indent, a new line appears with its leading whitespace already in
        // place and the animation starts typing at the indentation column.
        for (let li = pairCount; li < block.inserted.length; li++) {
          const newLineIndex = block.newStart + li;
          const lineId = `n${newLineIndex}`;
          const lineText = block.inserted[li];
          const indentText = lineText.match(/^[ \t]*/)?.[0] ?? '';
          const chars = Array.from(lineText.slice(indentText.length));
          steps.push({
            duration: 0,
            action: { type: 'insert-line', index: at + li, lineId, initialText: indentText },
            label: '新的一行',
          });
          for (const char of chars) {
            steps.push({ duration: charMs, action: { type: 'type-char', lineId, char } });
          }
          if (chars.length === 0) steps.push({ duration: 55, label: '空行' });
          if (slide.pauseMode === 'line') addWait('line');
          else if (slide.pauseMode === 'function' && fnPause.has(newLineIndex)) addWait('function');
        }
        shift += block.inserted.length - block.deleted.length;

        if (slide.pauseMode === 'hunk') {
          addWait('hunk');
        } else if (
          (slide.pauseMode === 'line' || slide.pauseMode === 'function') &&
          block.inserted.length === 0 &&
          block.deleted.length > 0
        ) {
          addWait(slide.pauseMode);
        }
        if (lensOn) {
          // Every changed block is its own zoom phase: shrink before the next
          // block's focus step, even when unified diff groups both in a hunk.
          steps.push({ duration: 0, action: { type: 'clear-focus-hunk' }, label: '还原 Hunk 大小' });
          steps.push({ duration: 300, label: '缩小 Hunk' });
        }
      }
    }

    steps.push({ duration: 240, action: { type: 'complete-file', index: fi }, label: `完成 ${baseName(file.path)}` });
    if (slide.pauseMode === 'file') addWait('file');
  }

  steps.push({ duration: 200, label: '完成本页' });
  steps.push({ duration: 0, action: { type: 'finish-slide' } });
  return {
    slideId: slide.id,
    kind: 'commit',
    steps,
    totalMs: steps.reduce((sum, s) => sum + s.duration, 0),
    initial,
    final: finalCommitSnapshot(slide),
  };
}

function terminalFinalSnapshot(slide: TerminalSlide): TerminalSnapshot {
  const commands = resolveTerminalCommands(slide);
  const outputCounts = commands.map((entry) => splitOutputLines(entry.output).length);
  const last = commands[commands.length - 1];
  return {
    kind: 'terminal',
    commandText: last?.command ?? '',
    completedCommands: Math.max(0, commands.length - 1),
    activeOutputCount: outputCounts[outputCounts.length - 1] ?? 0,
    outputCount: outputCounts.reduce((sum, count) => sum + count, 0),
    generatedCount: parseGeneratedPaths(slide.generatedFiles).length,
  };
}

export function buildTerminalProgram(
  slide: TerminalSlide,
  defaults: AnimationDefaults = DEFAULT_ANIMATION_DEFAULTS,
): SlideProgram {
  const steps: ProgramStep[] = [];
  const commands = resolveTerminalCommands(slide);
  const initial: TerminalSnapshot = {
    kind: 'terminal',
    commandText: '',
    completedCommands: 0,
    activeOutputCount: 0,
    outputCount: 0,
    generatedCount: 0,
  };
  const generated = parseGeneratedPaths(slide.generatedFiles);
  const charMs = 1000 / Math.max(2, resolveTypingSpeed(slide, defaults));
  steps.push({ duration: 420, label: '准备终端' });
  let baseOutputCount = 0;
  for (let ci = 0; ci < commands.length; ci++) {
    const current = commands[ci];
    if (current.command.length > 0) {
      if (slide.commandMode === 'typing') {
        for (const char of Array.from(current.command)) {
          steps.push({ duration: charMs, action: { type: 'terminal-command-char', char } });
        }
      } else {
        steps.push({
          duration: 280,
          action: { type: 'terminal-command-set', text: current.command },
          label: `整块显示第 ${ci + 1} 条命令`,
        });
      }
    }
    steps.push({ duration: 320, label: `等待第 ${ci + 1} 条命令执行` });
    const outputLines = splitOutputLines(current.output);
    if (slide.outputMode === 'instant' || outputLines.length <= 1) {
      if (outputLines.length > 0) {
        steps.push({
          duration: 260,
          action: { type: 'terminal-output-set', count: outputLines.length, base: baseOutputCount },
          label: '显示输出',
        });
      }
    } else {
      const lineDelay = Math.max(32, Math.min(120, 7800 / outputLines.length));
      for (let i = 1; i <= outputLines.length; i++) {
        steps.push({
          duration: lineDelay,
          action: { type: 'terminal-output-set', count: i, base: baseOutputCount },
          label: '输出',
        });
      }
    }
    baseOutputCount += outputLines.length;
    if (ci < commands.length - 1) {
      steps.push({ duration: 0, action: { type: 'terminal-next-command' }, label: '准备下一条命令' });
      steps.push({ duration: 260, label: `准备第 ${ci + 2} 条命令` });
    }
  }
  if (generated.length > 0) {
    steps.push({ duration: 260, label: '生成的文件' });
    const fileDelay = generated.length > 24 ? 36 : 70;
    for (let i = 1; i <= generated.length; i++) {
      steps.push({
        duration: fileDelay,
        action: { type: 'terminal-generated-set', count: i },
        label: '生成文件',
      });
    }
  }
  steps.push({ duration: 360, label: '终端演示结束' });
  const final = terminalFinalSnapshot(slide);
  return {
    slideId: slide.id,
    kind: 'terminal',
    steps,
    totalMs: steps.reduce((sum, s) => sum + s.duration, 0),
    initial,
    final,
  };
}

export function buildTextProgram(
  slide: TextSlide,
  defaults: AnimationDefaults = DEFAULT_ANIMATION_DEFAULTS,
): SlideProgram {
  const units = markdownUnits(slide.markdown);
  const revealIds = new Set(slide.revealOnSpace ?? []);
  const initialChars: Record<string, number> = {};
  const finalChars: Record<string, number> = {};
  for (const unit of units) {
    finalChars[unit.id] = unit.chars;
    initialChars[unit.id] = revealIds.has(unit.id) ? 0 : unit.chars;
  }
  const initial: TextSnapshot = { kind: 'text', visibleChars: initialChars };
  const final: TextSnapshot = { kind: 'text', visibleChars: finalChars };
  const steps: ProgramStep[] = [];
  const effect = slide.revealEffect === 'instant' ? 'instant' : 'typing';
  const charMs = 1000 / Math.max(2, resolveTypingSpeed({ typingSpeed: null }, defaults));
  let gatedIndex = 0;
  for (const unit of units) {
    if (!revealIds.has(unit.id) || unit.chars === 0) continue;
    gatedIndex++;
    const waitLabel = `文本第 ${gatedIndex} 项 · ${unit.label}`;
    steps.push({
      duration: 0,
      waitForUser: true,
      waitKind: 'text',
      waitLabel,
      label: `等待确认 · ${waitLabel}`,
    });
    if (effect === 'instant') {
      steps.push({
        duration: 0,
        action: { type: 'text-reveal-set', unitId: unit.id, count: unit.chars },
        label: `显示：${unit.label}`,
      });
    } else {
      for (let count = 1; count <= unit.chars; count++) {
        steps.push({
          duration: charMs,
          action: { type: 'text-reveal-set', unitId: unit.id, count },
          label: `逐字显示：${unit.label}`,
        });
      }
    }
  }
  return {
    slideId: slide.id,
    kind: 'text',
    steps,
    totalMs: steps.reduce((sum, step) => sum + step.duration, 0),
    initial,
    final,
  };
}

export function buildSlideProgram(
  slide: Slide,
  defaults: AnimationDefaults = DEFAULT_ANIMATION_DEFAULTS,
): SlideProgram {
  if (slide.kind === 'commit') return buildCommitProgram(slide, defaults);
  if (slide.kind === 'terminal') return buildTerminalProgram(slide, defaults);
  if (slide.kind === 'text') return buildTextProgram(slide, defaults);
  const snapshot: StaticSnapshot = { kind: 'static' };
  return {
    slideId: slide.id,
    kind: slide.kind,
    steps: [],
    totalMs: 0,
    initial: snapshot,
    final: snapshot,
  };
}

/**
 * A stable, fully revealed snapshot. Used while editing and while a preview is
 * idle, so the user can inspect any file at its final state.
 */
export function getStaticSnapshot(slide: Slide, selectedFileIndex = 0): SlideSnapshot {
  if (slide.kind === 'commit') {
    const files = includedFiles(slide);
    if (files.length === 0) return initialCommitSnapshot(slide);
    const index = Math.max(0, Math.min(files.length - 1, selectedFileIndex));
    return {
      kind: 'commit',
      activeFileIndex: index,
      lines: finalDisplayLines(files[index]),
      fileStatuses: files.map(() => 'done'),
      treePaths: [...slide.treeAfter],
      cursorLineId: null,
      cursorIndex: null,
      focusLineId: null,
      fileEvent: null,
      focusHunk: null,
      fileSwitch: null,
    };
  }
  if (slide.kind === 'terminal') {
    return terminalFinalSnapshot(slide);
  }
  if (slide.kind === 'text') {
    const visibleChars: Record<string, number> = {};
    for (const unit of markdownUnits(slide.markdown)) visibleChars[unit.id] = unit.chars;
    return { kind: 'text', visibleChars };
  }
  return { kind: 'static' };
}

/** Human-readable active path in the explorer, accounting for renames/deletes. */
export function activeTreePath(slide: CommitSlide, snapshot: CommitSnapshot): string | null {
  const files = includedFiles(slide);
  const idx = snapshot.activeFileIndex;
  if (idx < 0 || idx >= files.length) return null;
  const file = files[idx];
  const phase = snapshot.fileStatuses[idx];
  if (phase !== 'done' && (file.status === 'deleted' || file.status === 'renamed')) return file.oldPath;
  return file.path;
}
