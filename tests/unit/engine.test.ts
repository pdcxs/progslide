import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AnimationDefaults, CommitFile, CommitSlide, PauseMode, Project, Slide, TerminalSlide } from '../../src/shared/types';
import {
  DEFAULT_ANIMATION_DEFAULTS,
  DEFAULT_PAGE_NUMBER_FORMAT,
  formatPageNumber,
  resolveCommitCornerDisplay,
  resolveTextEyebrow,
} from '../../src/shared/types';
import { renderCommitCornerTemplate } from '../../src/shared/footerHtml';
import { projectFontSizeCssVars, resolveProjectFontSizes } from '../../src/shared/fonts';
import { computeFileDiff, splitLines } from '../../src/shared/diff';
import { detectFunctions, findEnclosingFunction } from '../../src/shared/functions';
import { normalizeProject } from '../../src/shared/importing';
import {
  applyProgramAction,
  buildCommitProgram,
  buildSlideProgram,
  buildTerminalProgram,
  buildTextProgram,
  getStaticSnapshot,
  includedFiles,
  isBinaryCommitFile,
  planLineMorph,
  planLineEdits,
  resolveFileMode,
  resolveTypingSpeed,
  resolveZoomScale,
  type CommitSnapshot,
  type DisplayLine,
  type FocusHunk,
  type SlideSnapshot,
  type TerminalSnapshot,
  type TextSnapshot,
} from '../../src/shared/program';
import { markdownUnits } from '../../src/shared/markdownBlocks';
import { MarkdownView } from '../../src/shared/markdown';
import { parseMarkdownBlocks } from '../../src/shared/markdownBlocks';

function file(partial: Partial<CommitFile> & Pick<CommitFile, 'path' | 'oldContent' | 'newContent'>): CommitFile {
  return {
    id: `f-${partial.path}`,
    oldPath: partial.path,
    status: 'modified',
    language: 'typescript',
    included: true,
    mode: 'inherit',
    ...partial,
  };
}

function commitSlide(overrides: Partial<CommitSlide> = {}): CommitSlide {
  return {
    id: 'c1',
    kind: 'commit',
    animation: 'none',
    startOnSpace: false,
    headline: 'feat: add greeting',
    caption: 'A tiny change.',
    commit: {
      hash: 'abcdef1234567890',
      shortHash: 'abcdef1',
      subject: 'feat: add greeting',
      body: 'A tiny change.',
      author: 'Tester',
      email: 't@example.com',
      date: '2026-01-02T03:04:05.000Z',
      parents: [],
      repoName: 'demo',
    },
    files: [],
    treeBefore: [],
    treeAfter: [],
    omitted: [],
    typingMode: 'auto',
    typingSpeed: 60,
    zoomScale: null,
    deleteSpeed: null,
    deleteMode: null,
    pauseMode: 'hunk',
    focusLens: true,
    ...overrides,
  };
}

function normalized(snapshot: SlideSnapshot) {
  if (snapshot.kind !== 'commit') return snapshot;
  return {
    activeFileIndex: snapshot.activeFileIndex,
    fileStatuses: snapshot.fileStatuses,
    treePaths: snapshot.treePaths,
    lines: snapshot.lines.map((l) => ({ text: l.text, kind: l.kind })),
  };
}

function run(slide: Slide) {
  const program = buildSlideProgram(slide);
  let snapshot = program.initial;
  let chars = 0;
  for (const step of program.steps) {
    if (step.action) {
      if (step.action.type === 'type-char' || step.action.type === 'terminal-command-char') chars++;
      snapshot = applyProgramAction(slide, snapshot, step.action);
    }
  }
  return { program, snapshot, chars };
}

function runWithDefaults(slide: Slide, defaults: AnimationDefaults) {
  const program = buildSlideProgram(slide, defaults);
  let snapshot = program.initial;
  for (const step of program.steps) {
    if (step.action) snapshot = applyProgramAction(slide, snapshot, step.action);
  }
  return { program, snapshot };
}

describe('line diff', () => {
  it('groups removed and inserted lines into a replacement block', () => {
    const diff = computeFileDiff('a\nb\nc\nd\n', 'a\nB\nC\nd\n');
    expect(diff.blocks).toHaveLength(1);
    expect(diff.blocks[0].deleted).toEqual(['b', 'c']);
    expect(diff.blocks[0].inserted).toEqual(['B', 'C']);
    expect(diff.blocks[0].oldStart).toBe(1);
    expect(diff.blocks[0].newStart).toBe(1);
    expect([...diff.addedNewLines]).toEqual([1, 2]);
    expect([...diff.removedOldLines]).toEqual([1, 2]);
  });

  it('separates and merges hunks with the usual 3-line context rule', () => {
    const oldLines = Array.from({ length: 30 }, (_, i) => `line ${i}`);
    const newLines = oldLines.slice();
    newLines[2] = 'changed 2';
    newLines[10] = 'changed 10';
    newLines[28] = 'changed 28';
    const diff = computeFileDiff(oldLines.join('\n'), newLines.join('\n'));
    expect(diff.blocks).toHaveLength(3);
    // Gap 2->10 is 7 equal lines (> 6), 10->28 is 17 (> 6) => three hunks.
    expect(diff.hunks).toHaveLength(3);
    expect(diff.hunks.map((h) => h.blockIndexes.length)).toEqual([1, 1, 1]);
    expect(diff.hunks.map((h) => [h.oldStart, h.oldEnd, h.newStart, h.newEnd])).toEqual([
      [0, 6, 0, 6],
      [7, 14, 7, 14],
      [25, 30, 25, 30],
    ]);

    const oldLines2 = Array.from({ length: 20 }, (_, i) => `line ${i}`);
    const newLines2 = oldLines2.slice();
    newLines2[2] = 'changed 2';
    newLines2[8] = 'changed 8';
    const diff2 = computeFileDiff(oldLines2.join('\n'), newLines2.join('\n'));
    // Gap is 5 equal lines (<= 6) => the two blocks share a hunk.
    expect(diff2.blocks).toHaveLength(2);
    expect(diff2.hunks).toHaveLength(1);
    expect(diff2.hunks[0].blockIndexes).toEqual([0, 1]);
    expect(diff2.hunks[0]).toMatchObject({ oldStart: 0, oldEnd: 12, newStart: 0, newEnd: 12 });
  });

  it('normalises CRLF, strips a BOM and ignores one trailing newline', () => {
    expect(splitLines('\uFEFFa\r\nb\r\n')).toEqual(['a', 'b']);
    expect(splitLines('a\n\n')).toEqual(['a', '']);
    expect(splitLines('')).toEqual([]);
  });
});

describe('function detection', () => {
  it('finds TypeScript function declarations, arrow functions and methods', () => {
    const lines = [
      'export function alpha(a: number) {',
      '  if (a > 0) {',
      '    return a;',
      '  }',
      '  return 0;',
      '}',
      '',
      'const beta = (x: number) => {',
      '  return x * 2;',
      '};',
      '',
      'class Box {',
      '  value() {',
      '    return 1;',
      '  }',
      '}',
    ];
    const spans = detectFunctions(lines, 'typescript');
    const byName = Object.fromEntries(spans.map((s) => [s.name, s]));
    expect(byName.alpha).toMatchObject({ start: 0, end: 5 });
    expect(byName.beta).toMatchObject({ start: 7, end: 9 });
    expect(byName.value).toMatchObject({ start: 12, end: 14 });
    expect(findEnclosingFunction(spans, 2)?.name).toBe('alpha');
    expect(findEnclosingFunction(spans, 10)).toBeNull();
  });

  it('uses indentation for Python and handles nested functions', () => {
    const lines = [
      'def outer(value):',
      '    total = value',
      '',
      '    def inner(x):',
      '        return x + 1',
      '',
      '    return inner(total)',
      '',
      'class Thing:',
      '    def method(self):',
      '        return 3',
      '',
    ];
    const spans = detectFunctions(lines, 'python');
    const byName = Object.fromEntries(spans.map((s) => [s.name, s]));
    expect(byName.outer).toMatchObject({ start: 0, end: 6 });
    expect(byName.inner).toMatchObject({ start: 3, end: 4 });
    expect(byName.method).toMatchObject({ start: 9, end: 10 });
    expect(findEnclosingFunction(spans, 4)?.name).toBe('inner');
    expect(findEnclosingFunction(spans, 6)?.name).toBe('outer');
  });

  it('finds Rust functions including impl methods and ignores lifetimes', () => {
    const lines = [
      'pub struct Bucket {',
      '    tokens: f64,',
      '}',
      '',
      'impl Bucket {',
      '    pub fn try_take(&mut self) -> bool {',
      "        let label: &'static str = \"pulse\";",
      '        self.tokens < 1.0',
      '    }',
      '',
      '    fn refill(&mut self) {',
      '        self.tokens += 1.0;',
      '    }',
      '}',
      '',
      'pub async fn run() {',
      '    let _ = 1;',
      '}',
    ];
    const spans = detectFunctions(lines, 'rust');
    expect(spans.map((s) => s.name)).toEqual(['try_take', 'refill', 'run']);
    expect(spans[0]).toMatchObject({ start: 5, end: 8 });
    expect(spans[1]).toMatchObject({ start: 10, end: 12 });
    expect(spans[2]).toMatchObject({ start: 15, end: 17 });
  });

  it('extends function detection to Kotlin, Swift, Scala, PHP, Dart, Solidity and Zig', () => {
    const samples: Array<[string, string[], string, Array<{ name: string; start: number; end: number }>]> = [
      [
        'kotlin',
        ['fun greet(name: String): String {', '    return "Hello, $name"', '}', '', 'fun double(x: Int): Int = x * 2'],
        'kotlin',
        [
          { name: 'greet', start: 0, end: 2 },
          { name: 'double', start: 4, end: 4 },
        ],
      ],
      [
        'swift',
        ['func greet(name: String) -> String {', '    return "Hello, \\(name)"', '}'],
        'swift',
        [{ name: 'greet', start: 0, end: 2 }],
      ],
      [
        'scala',
        ['override def greet(name: String): String = {', '  s"Hello, $name"', '}', 'def twice(x: Int): Int = x * 2'],
        'scala',
        [
          { name: 'greet', start: 0, end: 2 },
          { name: 'twice', start: 3, end: 3 },
        ],
      ],
      [
        'php',
        ['public function greet(string $name): string {', '    return "Hello, $name";', '}'],
        'php',
        [{ name: 'greet', start: 0, end: 2 }],
      ],
      ['dart', ['int add(int a, int b) {', '  return a + b;', '}'], 'dart', [{ name: 'add', start: 0, end: 2 }]],
      [
        'solidity',
        [
          'function transfer(address to, uint256 amount) public returns (bool) {',
          '    balances[to] += amount;',
          '    return true;',
          '}',
        ],
        'solidity',
        [{ name: 'transfer', start: 0, end: 3 }],
      ],
      [
        'zig',
        ['pub fn add(a: i32, b: i32) i32 {', '    return a + b;', '}'],
        'zig',
        [{ name: 'add', start: 0, end: 2 }],
      ],
    ];
    for (const [, lines, language, expected] of samples) {
      const spans = detectFunctions(lines, language);
      expect(spans.map((s) => ({ name: s.name, start: s.start, end: s.end }))).toEqual(expected);
    }
  });

  it('detects shell, Perl, PowerShell and R functions', () => {
    const bash = ['greet() {', '  echo "Hello $1"', '}'];
    expect(detectFunctions(bash, 'bash')).toEqual([{ name: 'greet', start: 0, end: 2 }]);
    const perl = ['sub greet {', '  my ($name) = @_;', '  return $name;', '}'];
    expect(detectFunctions(perl, 'perl')).toEqual([{ name: 'greet', start: 0, end: 3 }]);
    const powershell = ['function Get-Greeting {', '  param($name)', '  "Hello $name"', '}'];
    expect(detectFunctions(powershell, 'powershell')).toEqual([{ name: 'Get-Greeting', start: 0, end: 3 }]);
    const r = ['greet <- function(name) {', '  paste("Hello", name)', '}'];
    expect(detectFunctions(r, 'r')).toEqual([{ name: 'greet', start: 0, end: 2 }]);
  });
});

describe('commit program', () => {
  const changed = file({
    path: 'src/greet.ts',
    language: 'typescript',
    oldContent: [
      'export function greet(name: string) {',
      '  const prefix = "Hello";',
      '  return prefix + ", " + name;',
      '}',
      '',
      'export function bye() {',
      '  return "bye";',
      '}',
      '',
    ].join('\n'),
    newContent: [
      'export function greet(name: string) {',
      '  const prefix = "Hello, ";',
      '  const suffix = "!";',
      '  return prefix + name + suffix;',
      '}',
      '',
      'export function bye() {',
      '  return "goodbye";',
      '}',
      '',
    ].join('\n'),
  });
  const added = file({
    path: 'src/added.ts',
    status: 'added',
    oldContent: '',
    newContent: ['export const a = 1;', '', 'export const b = 2;', ''].join('\n'),
  });
  const slide = commitSlide({
    files: [changed, added],
    treeBefore: ['src/greet.ts'],
    treeAfter: ['src/greet.ts', 'src/added.ts'],
  });

  it('auto mode types modified files and reveals new files whole', () => {
    expect(resolveFileMode(slide, changed)).toBe('typing');
    expect(resolveFileMode(slide, added)).toBe('instant');
    const program = buildCommitProgram(slide);
    const instantSteps = program.steps.filter((s) => s.action?.type === 'instant-file');
    expect(instantSteps).toHaveLength(1);
    const instant = instantSteps[0].action;
    expect(instant?.type).toBe('instant-file');
    if (instant?.type === 'instant-file') {
      expect(instant.lines.map((l) => l.text)).toEqual(['export const a = 1;', '', 'export const b = 2;']);
      expect(instant.lines.every((l) => l.kind === 'inserted')).toBe(true);
    }
    const { snapshot, program: p2 } = run(slide);
    expect(snapshot.kind).toBe('commit');
    expect(normalized(snapshot)).toEqual(normalized(p2.final));
    expect(snapshot.kind === 'commit' && snapshot.treePaths).toContain('src/added.ts');
    expect(p2.totalMs).toBeGreaterThan(1000);
    const eventSteps = p2.steps.filter((s) => s.action?.type === 'file-event');
    expect(eventSteps).toHaveLength(1);
    expect(eventSteps[0].action).toMatchObject({ type: 'file-event', kind: 'created', index: 1 });
  });

  it('typing mode types added files character by character', () => {
    const typedSlide = { ...slide, typingMode: 'typing' as const };
    const program = buildCommitProgram(typedSlide);
    expect(program.steps.some((s) => s.action?.type === 'instant-file')).toBe(false);
    const typeChars = program.steps.filter((s) => s.action?.type === 'type-char');
    const changedBlocks = computeFileDiff(changed.oldContent, changed.newContent).blocks;
    const expectedChangedChars = changedBlocks.reduce((total, block) => {
      const pairs = Math.min(block.deleted.length, block.inserted.length);
      const paired = block.deleted.slice(0, pairs).reduce(
        (sum, oldLine, index) =>
          sum +
          planLineEdits(oldLine, block.inserted[index]).reduce(
            (editSum, edit) => editSum + Array.from(edit.newText).length,
            0,
          ),
        0,
      );
      const unpaired = block.inserted
        .slice(pairs)
        .reduce((sum, line) => sum + Array.from(line.replace(/^[ \t]*/, '')).length, 0);
      return total + paired + unpaired;
    }, 0);
    const expectedChars =
      expectedChangedChars +
      splitLines(added.newContent).reduce(
        (sum, line) => sum + Array.from(line.replace(/^[ \t]*/, '')).length,
        0,
      );
    expect(typeChars.length).toBe(expectedChars);
    const { snapshot } = run(typedSlide);
    expect(normalized(snapshot)).toEqual(normalized(program.final));
  });

  it('instant mode never emits per-character steps', () => {
    const instantSlide = { ...slide, typingMode: 'instant' as const };
    const program = buildCommitProgram(instantSlide);
    expect(program.steps.some((s) => s.action?.type === 'type-char')).toBe(false);
    expect(program.steps.filter((s) => s.action?.type === 'instant-file')).toHaveLength(2);
    expect(normalized(run(instantSlide).snapshot)).toEqual(normalized(program.final));
  });

  it('pause modes place pauses on the chosen boundaries', () => {
    const counts: Record<PauseMode, number> = { line: 0, function: 0, hunk: 0, file: 0 };
    const totals: number[] = [];
    for (const pauseMode of Object.keys(counts) as PauseMode[]) {
      const variant = { ...slide, pauseMode };
      const program = buildCommitProgram(variant);
      const waits = program.steps.filter((s) => s.waitForUser);
      expect(waits.every((s) => s.duration === 0)).toBe(true);
      const boundaryWaits = waits.filter((s) => s.waitKind === pauseMode);
      expect(boundaryWaits.length).toBeGreaterThan(0);
      counts[pauseMode] = boundaryWaits.length;
      totals.push(program.totalMs);
      expect(normalized(run(variant).snapshot)).toEqual(normalized(program.final));
    }
    // Interactive gates are zero-duration: they never extend the timed timeline.
    expect(new Set(totals).size).toBe(1);
    expect(counts.file).toBe(2); // two included files
    expect(counts.hunk).toBe(computeFileDiff(changed.oldContent, changed.newContent).blocks.length);
    const insertedLines = computeFileDiff(changed.oldContent, changed.newContent).blocks.reduce(
      (n, b) => n + b.inserted.length,
      0,
    );
    expect(counts.line).toBe(insertedLines); // the added file is revealed whole in auto mode
    expect(counts.function).toBe(2); // greet and bye each finish once
  });

  it('tracks the current changed line for the focus lens and clears it at file completion', () => {
    const program = buildCommitProgram(slide);
    let snap = program.initial as CommitSnapshot;
    expect(snap.focusLineId).toBeNull();
    let sawTypedFocus = false;
    let sawRemovingFocus = false;
    for (const step of program.steps) {
      if (!step.action) continue;
      snap = applyProgramAction(slide, snap, step.action) as CommitSnapshot;
      if (step.action.type === 'type-char') {
        expect(snap.focusLineId).toBe(step.action.lineId);
        sawTypedFocus = true;
      }
      if (step.action.type === 'mark-remove') {
        expect(snap.focusLineId).toBe(snap.lines[step.action.index]?.id ?? null);
        sawRemovingFocus = true;
      }
      if (step.action.type === 'complete-file') expect(snap.focusLineId).toBeNull();
    }
    expect(sawTypedFocus).toBe(true);
    expect(sawRemovingFocus).toBe(false);
    const removingSlide = commitSlide({
      files: [
        file({
          path: 'src/remove.ts',
          oldContent: 'keep one\n  old one\n  old two\nkeep two\n',
          newContent: 'keep one\nkeep two\n',
        }),
      ],
      treeBefore: ['src/remove.ts'],
      treeAfter: ['src/remove.ts'],
    });
    const removingProgram = buildCommitProgram(removingSlide);
    let removingSnap = removingProgram.initial as CommitSnapshot;
    for (const step of removingProgram.steps) {
      if (!step.action) continue;
      removingSnap = applyProgramAction(removingSlide, removingSnap, step.action) as CommitSnapshot;
      if (step.action.type === 'mark-remove') {
        expect(removingSnap.focusLineId).toBe(removingSnap.lines[step.action.index]?.id ?? null);
        sawRemovingFocus = true;
      }
    }
    expect(sawRemovingFocus).toBe(true);
  });

  it('resolves unified typing speed and zoom, with per-slide overrides', () => {
    expect(DEFAULT_ANIMATION_DEFAULTS.typingSpeed).toBe(10);
    const defaults: AnimationDefaults = {
      typingSpeed: 60,
      zoomScale: 1.35,
      deleteSpeed: 40,
      deleteMode: 'block',
    };
    const following = { ...slide, typingSpeed: null, zoomScale: null };
    expect(resolveTypingSpeed(following, defaults)).toBe(60);
    expect(resolveZoomScale(following, defaults)).toBe(1.35);
    const followingProgram = buildCommitProgram(following, defaults);
    const followingChar = followingProgram.steps.find((s) => s.action?.type === 'type-char');
    expect(followingChar?.duration).toBeCloseTo(1000 / 60);

    const overridden = buildCommitProgram({ ...following, typingSpeed: 30, zoomScale: 1.1 }, defaults);
    const overriddenChar = overridden.steps.find((s) => s.action?.type === 'type-char');
    expect(overriddenChar?.duration).toBeCloseTo(1000 / 30);
    expect(overridden.totalMs).toBeGreaterThan(followingProgram.totalMs);
    expect(resolveZoomScale({ ...following, zoomScale: 1.1 }, defaults)).toBe(1.1);
    expect(
      resolveTypingSpeed(
        { typingSpeed: null },
        { typingSpeed: 33, zoomScale: 1.2, deleteSpeed: 40, deleteMode: 'block' },
      ),
    ).toBe(33);
    const freshSlide = buildCommitProgram({ ...slide, typingSpeed: null });
    expect(freshSlide.steps.find((s) => s.action?.type === 'type-char')?.duration).toBeCloseTo(100);
    // 5..60 is the effective range, even for legacy or out-of-range data.
    expect(resolveTypingSpeed({ typingSpeed: 200 }, defaults)).toBe(60);
    expect(resolveTypingSpeed({ typingSpeed: 1 }, defaults)).toBe(5);
    expect(resolveTypingSpeed(following, { ...defaults, typingSpeed: 200 })).toBe(60);
  });

  it('edits a replaced line in place, inserting only the missing character for word → world', () => {
    expect(planLineMorph('word', 'world')).toEqual({ prefix: 3, oldMiddle: [], newMiddle: ['l'] });
    expect(planLineMorph('abcdef', 'abXYef')).toEqual({ prefix: 2, oldMiddle: ['c', 'd'], newMiddle: ['X', 'Y'] });
    // The unchanged "bye" suffix is preserved and "good" is inserted before it.
    expect(planLineMorph('return "bye";', 'return "goodbye";')).toEqual({
      prefix: 8,
      oldMiddle: [],
      newMiddle: ['g', 'o', 'o', 'd'],
    });

    const rename = commitSlide({
      files: [
        file({
          path: 'src/word.txt',
          oldContent: 'word\n',
          newContent: 'world\n',
          language: 'plaintext',
        }),
      ],
      treeBefore: ['src/word.txt'],
      treeAfter: ['src/word.txt'],
      typingSpeed: 20,
      deleteMode: 'block',
      pauseMode: 'hunk',
    });
    const program = buildCommitProgram(rename);
    const actions = program.steps.flatMap((s) => (s.action ? [s.action] : []));
    expect(actions.some((a) => a.type === 'mark-remove' || a.type === 'remove-lines' || a.type === 'insert-line')).toBe(false);
    const typedSteps = program.steps.filter((s) => s.action?.type === 'type-char');
    expect(typedSteps).toHaveLength(1);
    expect(typedSteps[0].action).toMatchObject({ type: 'type-char', lineId: 'o0', char: 'l', at: 3 });
    expect(typedSteps[0].duration).toBeCloseTo(50);
    expect(actions.filter((a) => a.type === 'delete-char')).toHaveLength(0);
    expect(actions.some((a) => a.type === 'begin-line-edit' && a.lineId === 'o0')).toBe(true);
    expect(actions.some((a) => a.type === 'finish-line-edit' && a.fromId === 'o0' && a.toId === 'n0')).toBe(true);

    let snap = program.initial as CommitSnapshot;
    const texts: string[] = [];
    let afterInsertedChar: CommitSnapshot | null = null;
    let afterFinishedEdit: CommitSnapshot | null = null;
    for (const step of program.steps) {
      if (!step.action) continue;
      snap = applyProgramAction(rename, snap, step.action) as CommitSnapshot;
      if (snap.lines[0]) texts.push(snap.lines[0].text);
      if (step.action.type === 'type-char' && step.action.at === 3) {
        afterInsertedChar = { ...snap, lines: snap.lines.map((line) => ({ ...line })) };
      }
      if (step.action.type === 'finish-line-edit') {
        afterFinishedEdit = { ...snap, lines: snap.lines.map((line) => ({ ...line })) };
      }
    }
    expect(texts[0]).toBe('word');
    expect(texts).toContain('world');
    expect(texts.every((text) => text === 'word' || text === 'world')).toBe(true);
    // The caret sits after the inserted "l" (before the final "d"), not at line end.
    expect(afterInsertedChar?.lines[0].text).toBe('world');
    expect(afterInsertedChar?.cursorLineId).toBe('o0');
    expect(afterInsertedChar?.cursorIndex).toBe(4);
    expect(snap.lines[0]).toMatchObject({ id: 'n0', text: 'world', kind: 'inserted' });
    expect(afterFinishedEdit?.cursorLineId).toBe('n0');
    expect(afterFinishedEdit?.cursorIndex).toBe(4);
    expect(snap.cursorLineId).toBeNull();
    expect(snap.cursorIndex).toBeNull();
    expect(normalized(snap)).toEqual(normalized(program.final));
  });

  it('edits from the indentation column instead of deleting and retyping unchanged indent', () => {
    const same = planLineMorph('    const value = old;', '    const value = new;');
    expect(same.prefix).toBe('    const value = '.length);
    expect(same.oldMiddle).toEqual(Array.from('old'));
    expect(same.newMiddle).toEqual(Array.from('new'));

    const deeper = planLineMorph('    call();', '        run();');
    expect(deeper.prefix).toBe(4);
    expect(deeper.oldMiddle).toEqual(Array.from('call'));
    expect(deeper.newMiddle).toEqual(Array.from('    run'));

    const shallower = planLineMorph('        run();', '    call();');
    expect(shallower.prefix).toBe(4);
    expect(shallower.oldMiddle).toEqual(Array.from('    run'));
    expect(shallower.newMiddle).toEqual(Array.from('call'));
  });

  it('edits paired lines in place for mixed-size blocks and keeps shared indentation', () => {
    const mixed = commitSlide({
      files: [
        file({
          path: 'src/work.ts',
          oldContent: [
            'function work() {',
            '    const oldValue = compute(a);',
            '    return oldValue;',
            '}',
            '',
          ].join('\n'),
          newContent: [
            'function work() {',
            '    if (ready) {',
            '        const newValue = compute(a);',
            '        return newValue;',
            '    }',
            '    return 0;',
            '}',
            '',
          ].join('\n'),
        }),
      ],
      treeBefore: ['src/work.ts'],
      treeAfter: ['src/work.ts'],
      pauseMode: 'hunk',
    });
    const program = buildCommitProgram(mixed);
    const actions = program.steps.flatMap((step) => (step.action ? [step.action] : []));
    const typedOn = (lineId: string) =>
      actions
        .flatMap((action) => (action.type === 'type-char' && action.lineId === lineId ? [action.char] : []))
        .join('');
    const deletePositions = (lineId: string) =>
      actions.flatMap((action) =>
        action.type === 'delete-char' && action.lineId === lineId && typeof action.at === 'number' ? [action.at] : [],
      );
    const typePositions = (lineId: string) =>
      actions.flatMap((action) =>
        action.type === 'type-char' && action.lineId === lineId && typeof action.at === 'number' ? [action.at] : [],
      );

    // Old line 1 -> new line 1: same indentation, change only from column 4.
    expect(typedOn('o1').startsWith(' ')).toBe(false);
    expect(deletePositions('o1').every((at) => at >= 4)).toBe(true);
    expect(typePositions('o1').every((at) => at >= 4)).toBe(true);
    // Old line 2 -> new line 2: the old 4-space indent stays; delete the old
    // statement, then type the 4 extra indent spaces + the new statement.
    expect(typedOn('o2').startsWith('    const')).toBe(true);
    expect(deletePositions('o2').every((at) => at >= 4)).toBe(true);
    expect(typePositions('o2').every((at) => at >= 4)).toBe(true);
    const insertActions = actions.filter((action) => action.type === 'insert-line');
    expect(insertActions.map((action) => action.lineId)).toEqual(['n3', 'n4', 'n5']);
    expect(insertActions.map((action) => action.initialText)).toEqual(['        ', '    ', '    ']);
    expect(typedOn('n3')).toBe('return newValue;');
    expect(typedOn('n4')).toBe('}');
    expect(typedOn('n5')).toBe('return 0;');
    expect(actions.some((action) => action.type === 'mark-remove' || action.type === 'remove-lines')).toBe(false);
    let snap = program.initial as CommitSnapshot;
    const pairTexts = [snap.lines[1].text, snap.lines[2].text];
    const insertionStates: Record<string, { text: string; cursorIndex: number | null }> = {};
    for (const step of program.steps) {
      if (!step.action) continue;
      snap = applyProgramAction(mixed, snap, step.action) as CommitSnapshot;
      pairTexts.push(snap.lines[1].text, snap.lines[2].text);
      if (step.action.type === 'insert-line') {
        insertionStates[step.action.lineId] = {
          text: snap.lines.find((line) => line.id === step.action?.lineId)?.text ?? '',
          cursorIndex: snap.cursorIndex,
        };
      }
    }
    expect(pairTexts.every((text) => text.startsWith('    '))).toBe(true);
    expect(insertionStates).toEqual({
      n3: { text: '        ', cursorIndex: 8 },
      n4: { text: '    ', cursorIndex: 4 },
      n5: { text: '    ', cursorIndex: 4 },
    });
    expect(normalized(run(mixed).snapshot)).toEqual(normalized(program.final));
  });

  it('auto-indents new lines before typing any code, including tab-indented blocks', () => {
    const indented = commitSlide({
      files: [
        file({
          path: 'src/autoIndent.ts',
          oldContent: 'export const start = 0;\n',
          newContent: 'export const start = 0;\n\tif (ready) {\n\t\twork();\n\t}\n',
        }),
      ],
      treeBefore: ['src/autoIndent.ts'],
      treeAfter: ['src/autoIndent.ts'],
      typingSpeed: 20,
      pauseMode: 'hunk',
    });
    const program = buildCommitProgram(indented);
    const inserts = program.steps.flatMap((step) =>
      step.action?.type === 'insert-line' ? [step.action] : [],
    );
    expect(inserts.map((action) => action.initialText)).toEqual(['\t', '\t\t', '\t']);
    expect(
      inserts.map((action) =>
        program.steps
          .flatMap((step) => (step.action?.type === 'type-char' && step.action.lineId === action.lineId ? [step.action.char] : []))
          .join(''),
      ),
    ).toEqual(['if (ready) {', 'work();', '}']);
    let snap = program.initial as CommitSnapshot;
    for (const step of program.steps) {
      if (!step.action) continue;
      snap = applyProgramAction(indented, snap, step.action) as CommitSnapshot;
      if (step.action.type === 'insert-line') {
        const line = snap.lines.find((entry) => entry.id === step.action?.lineId);
        expect(line?.text).toBe(step.action.initialText);
        expect(snap.cursorIndex).toBe(Array.from(step.action.initialText ?? '').length);
      }
    }
    expect(normalized(snap)).toEqual(normalized(program.final));
  });

  it('rewrites a loop using word-level edits rather than one coarse middle replacement', () => {
    const oldText = 'for (int i = 0; i < 10; i++)';
    const newText = 'for (size_t i = 10; i >= 0; i--)';
    const oldChars = Array.from(oldText);
    const edits = planLineEdits(oldText, newText);
    expect(edits.map((edit) => [oldChars.slice(edit.oldStart, edit.oldStart + edit.oldCount).join(''), edit.newText])).toEqual([
      ['int', 'size_t'],
      ['0', '10'],
      ['<', '>='],
      ['10', '0'],
      ['++', '--'],
    ]);
    // The old single-span helper is still compatible for simple morphs.
    expect(planLineMorph('word', 'world')).toEqual({ prefix: 3, oldMiddle: [], newMiddle: ['l'] });

    const loopSlide = commitSlide({
      files: [
        file({
          path: 'src/loop.c',
          language: 'c',
          oldContent: `${oldText}\n`,
          newContent: `${newText}\n`,
        }),
      ],
      treeBefore: ['src/loop.c'],
      treeAfter: ['src/loop.c'],
      typingSpeed: 20,
      pauseMode: 'hunk',
    });
    const program = buildCommitProgram(loopSlide);
    const actions = program.steps.flatMap((step) => (step.action ? [step.action] : []));
    expect(actions.filter((action) => action.type === 'insert-line' || action.type === 'remove-lines')).toHaveLength(0);
    expect(actions.filter((action) => action.type === 'delete-char')).toHaveLength(3 + 1 + 1 + 2 + 2);
    expect(actions.filter((action) => action.type === 'type-char')).toHaveLength(
      Array.from('size_t').length + Array.from('10').length + Array.from('>=').length + Array.from('0').length + Array.from('--').length,
    );
    let snap = program.initial as CommitSnapshot;
    const states: string[] = [snap.lines[0].text];
    for (const step of program.steps) {
      if (!step.action) continue;
      snap = applyProgramAction(loopSlide, snap, step.action) as CommitSnapshot;
      if (states[states.length - 1] !== snap.lines[0].text) states.push(snap.lines[0].text);
    }
    for (const expected of [
      oldText,
      'for (size_t i = 0; i < 10; i++)',
      'for (size_t i = 10; i < 10; i++)',
      'for (size_t i = 10; i >= 10; i++)',
      'for (size_t i = 10; i >= 0; i++)',
      newText,
    ]) {
      expect(states).toContain(expected);
    }
    expect(states.every((text) => text.startsWith('for ('))).toBe(true);
    expect(normalized(run(loopSlide).snapshot)).toEqual(normalized(program.final));
  });

  it('deletes and retypes the complete code when token edits would remove most of the old statement', () => {
    const oldLine = '    println!("Hello, world!");';
    const newLine = '    let input = "#...#\\';
    const oldCodeLength = Array.from(oldLine).length - 4;
    expect(planLineEdits(oldLine, newLine)).toEqual([
      { oldStart: 4, oldCount: oldCodeLength, newText: newLine.slice(4) },
    ]);
    // A localized word change inside the same call still stays word-level.
    const smallChange = planLineEdits(oldLine, '    println!("Hello, Rust!");');
    expect(smallChange).toHaveLength(1);
    expect(smallChange[0]).toMatchObject({
      oldStart: Array.from('    println!("Hello, ').length,
      oldCount: 5,
      newText: 'Rust',
    });

    const quoteSlide = commitSlide({
      files: [
        file({
          path: 'src/quote.rs',
          language: 'rust',
          oldContent: `${oldLine}\n`,
          newContent: `${newLine}\n`,
        }),
      ],
      treeBefore: ['src/quote.rs'],
      treeAfter: ['src/quote.rs'],
      typingSpeed: 20,
      pauseMode: 'hunk',
    });
    const program = buildCommitProgram(quoteSlide);
    const actions = program.steps.flatMap((step) => (step.action ? [step.action] : []));
    expect(actions.filter((action) => action.type === 'delete-char')).toHaveLength(oldCodeLength);
    expect(actions.filter((action) => action.type === 'type-char')).toHaveLength(Array.from(newLine).length - 4);
    expect(actions.some((action) => action.type === 'insert-line' || action.type === 'remove-lines')).toBe(false);
    let snap = program.initial as CommitSnapshot;
    const states: string[] = [snap.lines[0].text];
    for (const step of program.steps) {
      if (!step.action) continue;
      snap = applyProgramAction(quoteSlide, snap, step.action) as CommitSnapshot;
      if (states[states.length - 1] !== snap.lines[0].text) states.push(snap.lines[0].text);
    }
    // The old statement is completely cleared to the shared indentation before
    // the first new character is typed; quotes from the old line never survive.
    const blankStateIndex = states.indexOf('    ');
    expect(blankStateIndex).toBeGreaterThan(0);
    expect(states.slice(0, blankStateIndex).every((text) => !text.includes('let'))).toBe(true);
    expect(states.slice(blankStateIndex + 1).every((text) => !text.includes('println'))).toBe(true);
    expect(states[states.length - 1]).toBe(newLine);
    expect(normalized(run(quoteSlide).snapshot)).toEqual(normalized(program.final));
  });

  it('keeps a shared prefix when a large change deletes the suffix from the end first', () => {
    const oldText = 'for (int i = 0; i < n; i++) {';
    const newText = 'for (auto &entry : totallyDifferentContainer) {';
    const edits = planLineEdits(oldText, newText);
    expect(edits).toEqual([
      {
        oldStart: Array.from('for (').length,
        oldCount: Array.from(oldText).length - Array.from('for (').length,
        newText: newText.slice(Array.from('for (').length),
      },
    ]);

    const prefixSlide = commitSlide({
      files: [
        file({
          path: 'src/prefix.c',
          language: 'c',
          oldContent: `${oldText}\n`,
          newContent: `${newText}\n`,
        }),
      ],
      treeBefore: ['src/prefix.c'],
      treeAfter: ['src/prefix.c'],
      typingSpeed: 20,
      pauseMode: 'hunk',
    });
    const program = buildCommitProgram(prefixSlide);
    const actions = program.steps.flatMap((step) => (step.action ? [step.action] : []));
    const deletes = actions.filter((action) => action.type === 'delete-char');
    const types = actions.filter((action) => action.type === 'type-char');
    expect(deletes).toHaveLength(Array.from(oldText).length - Array.from('for (').length);
    expect(types).toHaveLength(Array.from(newText).length - Array.from('for (').length);
    // Deletes run from the line end backwards; only after reaching the shared
    // "for (" prefix does the first new suffix character get typed.
    expect(deletes.map((action) => (action.type === 'delete-char' ? action.at : -1))).toEqual(
      Array.from({ length: deletes.length }, (_, index) => oldText.length - 1 - index),
    );
    let snap = program.initial as CommitSnapshot;
    const states: string[] = [snap.lines[0].text];
    let sawPrefixOnly = false;
    let firstTypedAfterPrefix = false;
    for (const step of program.steps) {
      if (!step.action) continue;
      snap = applyProgramAction(prefixSlide, snap, step.action) as CommitSnapshot;
      if (states[states.length - 1] !== snap.lines[0].text) states.push(snap.lines[0].text);
      if (step.action.type === 'type-char') {
        if (!sawPrefixOnly) throw new Error('typing started before the old suffix was fully removed');
        firstTypedAfterPrefix = true;
      }
      if (snap.lines[0].text === 'for (') sawPrefixOnly = true;
    }
    expect(sawPrefixOnly).toBe(true);
    expect(firstTypedAfterPrefix).toBe(true);
    expect(states.every((text) => text.startsWith('for ('))).toBe(true);
    expect(states).toContain('for (');
    expect(states[states.length - 1]).toBe(newText);
    expect(normalized(run(prefixSlide).snapshot)).toEqual(normalized(program.final));
  });

  it('aligns hunk pauses and hunk numbering with the displayed change blocks', () => {
    const oldLines = Array.from({ length: 20 }, (_, i) => `const line${i} = ${i};`);
    const newLines = oldLines.slice();
    newLines[2] = 'const line2 = 200;';
    newLines[8] = 'const line8 = 800;';
    const diff = computeFileDiff(`${oldLines.join('\n')}\n`, `${newLines.join('\n')}\n`);
    // The 5 unchanged lines are close enough for one unified diff hunk...
    expect(diff.blocks).toHaveLength(2);
    expect(diff.hunks).toHaveLength(1);
    const merged = commitSlide({
      files: [
        file({
          path: 'src/merged.ts',
          oldContent: `${oldLines.join('\n')}\n`,
          newContent: `${newLines.join('\n')}\n`,
        }),
      ],
      treeBefore: ['src/merged.ts'],
      treeAfter: ['src/merged.ts'],
      pauseMode: 'hunk',
    });
    const program = buildCommitProgram(merged);
    // ...but animation focus, numbering and pauses all use the two visible blocks.
    const focusIndexes: number[] = [];
    const focusNumbers: number[][] = [];
    program.steps.forEach((step, index) => {
      if (step.action?.type !== 'focus-hunk') return;
      focusIndexes.push(index);
      focusNumbers.push([step.action.hunk.index, step.action.hunk.total]);
    });
    expect(focusNumbers).toEqual([
      [0, 2],
      [1, 2],
    ]);
    const hunkWaitIndexes = program.steps.flatMap((step, index) => (step.waitKind === 'hunk' ? [index] : []));
    expect(hunkWaitIndexes).toHaveLength(2);
    expect(hunkWaitIndexes[0]).toBeGreaterThan(focusIndexes[0]);
    expect(hunkWaitIndexes[0]).toBeLessThan(focusIndexes[1]);
    expect(hunkWaitIndexes[1]).toBeGreaterThan(focusIndexes[1]);
    expect(normalized(run(merged).snapshot)).toEqual(normalized(program.final));
  });

  it('offers adjustable deletion speed and block vs character-by-character deletion', () => {
    expect(DEFAULT_ANIMATION_DEFAULTS.deleteSpeed).toBe(20);
    const removal = file({
      path: 'src/remove.ts',
      oldContent: 'keep one\nremove me\nkeep two\n',
      newContent: 'keep one\nkeep two\n',
      language: 'typescript',
    });
    const variant = commitSlide({
      files: [removal],
      treeBefore: ['src/remove.ts'],
      treeAfter: ['src/remove.ts'],
      pauseMode: 'file',
    });
    const removing = { ...DEFAULT_ANIMATION_DEFAULTS, deleteMode: 'typing' as const, deleteSpeed: 20 };
    const typedDelete = buildCommitProgram(variant, removing);
    const typedActions = typedDelete.steps.flatMap((s) => (s.action ? [s.action] : []));
    const deletedSteps = typedDelete.steps.filter((s) => s.action?.type === 'delete-char');
    expect(deletedSteps).toHaveLength(Array.from('remove me').length);
    expect(deletedSteps.every((s) => s.action?.type === 'delete-char' && s.action.lineId === 'o1')).toBe(true);
    expect(deletedSteps.every((s) => Math.abs(s.duration - 50) < 0.01)).toBe(true);
    expect(typedActions.some((a) => a.type === 'mark-remove')).toBe(true);
    const removeLineAfterChars = typedDelete.steps.findIndex((s) => s.action?.type === 'remove-lines');
    const lastCharDelete = typedDelete.steps.map((s) => s.action?.type).lastIndexOf('delete-char');
    expect(lastCharDelete).toBeGreaterThan(-1);
    expect(removeLineAfterChars).toBeGreaterThan(lastCharDelete);
    expect(normalized(runWithDefaults(variant, removing).snapshot)).toEqual(normalized(typedDelete.final));
    let deleteSnap = typedDelete.initial as CommitSnapshot;
    const deleteCursors: number[] = [];
    for (const step of typedDelete.steps) {
      if (!step.action) continue;
      deleteSnap = applyProgramAction(variant, deleteSnap, step.action) as CommitSnapshot;
      if (step.action.type === 'delete-char') {
        expect(deleteSnap.cursorLineId).toBe('o1');
        deleteCursors.push(deleteSnap.cursorIndex ?? -1);
      }
    }
    // Backspace caret walks left from position 8 to 0 instead of sticking at line end.
    expect(deleteCursors[0]).toBe(8);
    expect(deleteCursors[deleteCursors.length - 1]).toBe(0);
    expect(deleteCursors.every((value, i) => i === 0 || value === deleteCursors[i - 1] - 1)).toBe(true);

    const blockDelete = buildCommitProgram(variant);
    const blockActions = blockDelete.steps.flatMap((s) => (s.action ? [s.action] : []));
    expect(blockActions.some((a) => a.type === 'delete-char')).toBe(false);
    expect(blockActions.filter((a) => a.type === 'mark-remove' || a.type === 'remove-lines')).toHaveLength(2);
    expect(blockDelete.steps.find((s) => s.action?.type === 'mark-remove')?.duration).toBe(170);
    expect(blockDelete.steps.find((s) => s.action?.type === 'remove-lines')?.duration).toBe(170);

    // A per-slide override wins over the project defaults.
    const chosen = { ...variant, deleteMode: 'typing' as const, deleteSpeed: 25 };
    const chosenProgram = buildCommitProgram(chosen);
    const chosenChars = chosenProgram.steps.filter((s) => s.action?.type === 'delete-char');
    expect(chosenChars.length).toBeGreaterThan(0);
    expect(chosenChars.every((s) => Math.abs(s.duration - 40) < 0.01)).toBe(true);
  });

  it('zooms only the active hunk, and shrinks it before focusing the next hunk', () => {
    const oldLines = Array.from({ length: 30 }, (_, i) => `const line${i} = ${i};`);
    const newLines = oldLines.slice();
    newLines[2] = 'const line2 = 200;';
    newLines[24] = 'const line24 = 2400;';
    const variant = commitSlide({
      files: [
        file({
          path: 'src/multi.ts',
          oldContent: `${oldLines.join('\n')}\n`,
          newContent: `${newLines.join('\n')}\n`,
        }),
      ],
      treeBefore: ['src/multi.ts'],
      treeAfter: ['src/multi.ts'],
      pauseMode: 'hunk',
    });
    const program = buildCommitProgram(variant);
    const focusSteps = program.steps.filter((s) => s.action?.type === 'focus-hunk');
    expect(focusSteps).toHaveLength(2);
    expect(
      focusSteps.map((s) => (s.action?.type === 'focus-hunk' ? [s.action.hunk.index, s.action.hunk.total] : null)),
    ).toEqual([
      [0, 2],
      [1, 2],
    ]);
    const firstFocus = program.steps.findIndex((s) => s.action?.type === 'focus-hunk');
    const firstClear = program.steps.findIndex((s) => s.action?.type === 'clear-focus-hunk');
    const secondFocus = program.steps.findIndex((s, i) => i > firstClear && s.action?.type === 'focus-hunk');
    expect(firstFocus).toBeGreaterThan(-1);
    expect(firstClear).toBeGreaterThan(firstFocus);
    expect(secondFocus).toBeGreaterThan(firstClear);
    // The first wait of the hunk happens while the first hunk is still enlarged;
    // the shrink step comes only after that gate.
    expect(program.steps.findIndex((s) => s.waitForUser)).toBeLessThan(firstClear);

    let snap = program.initial as CommitSnapshot;
    const hunkAtWait: number[] = [];
    const focusStates: Array<{ hunk: FocusHunk; lines: DisplayLine[] }> = [];
    let sawShrink = false;
    let sawFocusAfterShrink = false;
    for (const step of program.steps) {
      if (step.action) {
        snap = applyProgramAction(variant, snap, step.action) as CommitSnapshot;
        if (step.action.type === 'focus-hunk') {
          expect(snap.focusHunk).toEqual(step.action.hunk);
          expect(snap.focusLineId).toBeNull();
          focusStates.push({ hunk: snap.focusHunk!, lines: snap.lines.slice() });
          if (sawShrink) sawFocusAfterShrink = true;
        }
        if (step.action.type === 'clear-focus-hunk') {
          expect(snap.focusHunk).toBeNull();
          expect(snap.focusLineId).toBeNull();
          sawShrink = true;
        }
      }
      if (step.waitForUser) hunkAtWait.push(snap.focusHunk?.index ?? -1);
    }
    expect(hunkAtWait).toEqual([0, 1]);
    expect(sawShrink && sawFocusAfterShrink).toBe(true);
    expect(focusStates).toHaveLength(2);
    const inHunk = (line: DisplayLine, hunk: FocusHunk) => {
      const index = Number(line.id.slice(1));
      return line.id[0] === 'o'
        ? index >= hunk.oldStart && index < hunk.oldEnd
        : index >= hunk.newStart && index < hunk.newEnd;
    };
    for (const state of focusStates) {
      const inside = state.lines.filter((line) => inHunk(line, state.hunk));
      expect(inside.length).toBeGreaterThan(0);
      expect(inside.length).toBeLessThan(state.lines.length);
    }
    expect(focusStates[0].lines.some((line) => inHunk(line, focusStates[1].hunk))).toBe(true);
    expect(snap.focusHunk).toBeNull();
    expect(normalized(snap)).toEqual(normalized(program.final));

    const withoutLens = buildCommitProgram({ ...variant, focusLens: false });
    expect(withoutLens.steps.some((s) => s.action?.type === 'focus-hunk' || s.action?.type === 'clear-focus-hunk')).toBe(false);
    expect(withoutLens.totalMs).toBeLessThan(program.totalMs);
    expect(normalized(run({ ...variant, focusLens: false }).snapshot)).toEqual(normalized(withoutLens.final));
  });

  it('never enlarges the unchanged function above an appended function (real-world example)', () => {
    const oldContent = [
      'pub fn test() {',
      '  println!("Hello, test!");',
      '}',
      '',
    ].join('\n');
    const newContent = oldContent + '\n' + [
      'pub fn another_hunk() {',
      '  println!("This is another hunk of code.");',
      '}',
      '',
    ].join('\n');
    const diff = computeFileDiff(oldContent, newContent);
    expect(diff.hunks).toHaveLength(1);
    expect(diff.blocks).toHaveLength(1);
    const block = diff.blocks[0];
    expect(block).toMatchObject({ oldStart: 3, newStart: 3 });
    expect(block.inserted).toEqual(['', 'pub fn another_hunk() {', '  println!("This is another hunk of code.");', '}']);
    expect(block.deleted).toEqual([]);

    const variant = commitSlide({
      files: [
        file({
          path: 'src/lib.rs',
          language: 'rust',
          oldContent,
          newContent,
        }),
      ],
      treeBefore: ['src/lib.rs'],
      treeAfter: ['src/lib.rs'],
      pauseMode: 'hunk',
    typingSpeed: 60,
    });
    const program = buildCommitProgram(variant);
    const focusSteps = program.steps.filter((s) => s.action?.type === 'focus-hunk');
    expect(focusSteps).toHaveLength(1);
    const focusAction = focusSteps[0].action;
    expect(focusAction?.type).toBe('focus-hunk');
    if (focusAction?.type !== 'focus-hunk') throw new Error('expected a focus-hunk action');
    // The unified context above the insertion is not part of the zoom range.
    expect(focusAction.hunk).toEqual({
      index: 0,
      total: 1,
      oldStart: 3,
      oldEnd: 3,
      newStart: 3,
      newEnd: 7,
    });

    const inFocusRange = (line: DisplayLine, hunk: FocusHunk) => {
      const index = Number(line.id.slice(1));
      return line.id[0] === 'o'
        ? index >= hunk.oldStart && index < hunk.oldEnd
        : index >= hunk.newStart && index < hunk.newEnd;
    };
    const oldFunctionIds = ['o0', 'o1', 'o2'];
    let snap = program.initial as CommitSnapshot;
    let sawEnlargedInsertedLine = false;
    for (const step of program.steps) {
      if (!step.action) continue;
      snap = applyProgramAction(variant, snap, step.action) as CommitSnapshot;
      if (!snap.focusHunk) continue;
      for (const id of oldFunctionIds) {
        const line = snap.lines.find((candidate) => candidate.id === id);
        if (line) expect(inFocusRange(line, snap.focusHunk), `${id} is unchanged context and must not enlarge`).toBe(false);
      }
      const focusedLines = snap.lines.filter((line) => inFocusRange(line, snap.focusHunk!));
      for (const line of focusedLines) {
        expect(line.id[0]).toBe('n');
        expect(Number(line.id.slice(1))).toBeGreaterThanOrEqual(3);
      }
      if (focusedLines.length > 0) sawEnlargedInsertedLine = true;
    }
    expect(sawEnlargedInsertedLine).toBe(true);
    expect(snap.focusHunk).toBeNull();
    expect(normalized(snap)).toEqual(normalized(program.final));
  });

  it('sets a file-switch transition on the new file and clears it before its content starts', () => {
    const program = buildCommitProgram(slide);
    expect(program.steps.find((s) => s.action?.type === 'start-file' && s.action.index === 1)?.duration).toBe(820);
    expect(
      program.steps.find((s) => s.action?.type === 'file-event' && s.action.kind === 'created')?.duration,
    ).toBe(980);
    let snap = program.initial as CommitSnapshot;
    let switches = 0;
    for (const step of program.steps) {
      if (!step.action) continue;
      snap = applyProgramAction(slide, snap, step.action) as CommitSnapshot;
      if (step.action.type === 'start-file' && step.action.index === 1) {
        expect(snap.fileSwitch).toEqual({ from: 0, to: 1 });
        expect(snap.focusHunk).toBeNull();
        switches++;
      }
      if (step.action.type === 'clear-file-switch') {
        expect(snap.fileSwitch).toBeNull();
      }
      if (step.action.type === 'instant-file' && step.action.index === 1) {
        expect(snap.fileSwitch).toBeNull();
      }
    }
    expect(switches).toBe(1);
    expect(snap.fileSwitch).toBeNull();
  });

  it('adds built-in Space gates before file switches and later lifecycle animations', () => {
    for (const pauseMode of ['line', 'function', 'hunk'] as PauseMode[]) {
      const program = buildCommitProgram({ ...slide, pauseMode });
      const switchGate = program.steps.findIndex((s) => s.waitForUser && s.waitKind === 'switch');
      const switchStep = program.steps.findIndex((s) => s.action?.type === 'start-file' && s.action.index === 1);
      expect(switchGate).toBeGreaterThan(-1);
      expect(switchGate).toBeLessThan(switchStep);
      expect(program.steps[switchGate].waitLabel).toBe('切换文件');

      const lifecycleGate = program.steps.findIndex((s) => s.waitForUser && s.waitKind === 'lifecycle');
      const createdEvent = program.steps.findIndex((s) => s.action?.type === 'file-event' && s.action.kind === 'created');
      expect(lifecycleGate).toBeGreaterThan(switchStep);
      expect(lifecycleGate).toBeLessThan(createdEvent);
      expect(program.steps[lifecycleGate].waitLabel).toBe('新建文件');
      // No two gates are stacked on the same visual state.
      expect(program.steps.some((s, i) => s.waitForUser && program.steps[i + 1]?.waitForUser)).toBe(false);
    }

    // In file mode the "file" gate after the previous file is the switch gate.
    const fileMode = buildCommitProgram({ ...slide, pauseMode: 'file' });
    expect(fileMode.steps.some((s) => s.waitKind === 'switch')).toBe(false);
    expect(fileMode.steps.filter((s) => s.waitKind === 'file')).toHaveLength(2);
    expect(fileMode.steps.some((s) => s.waitKind === 'lifecycle')).toBe(true);
    expect(fileMode.steps.some((s, i) => s.waitForUser && fileMode.steps[i + 1]?.waitForUser)).toBe(false);
  });

  it('migrates older projects to Space-gated first animations and defaults to 10 characters per second', () => {
    const oldProject = {
      version: 1,
      id: 'legacy',
      title: 'Legacy',
      subtitle: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: {},
      slides: [{ ...commitSlide(), startOnSpace: false, typingSpeed: 64 }],
      theme: 'progslide',
      appearance: 'dark',
    } as unknown as Project;
    const migrated = normalizeProject(oldProject);
    expect(migrated.behaviorVersion).toBe(3);
    expect(migrated.defaults).toEqual({
      typingSpeed: 10,
      zoomScale: 1.2,
      deleteSpeed: 20,
      deleteMode: 'block',
    });
    expect(migrated.slides[0].startOnSpace).toBe(true);
    expect(migrated.slides[0].kind === 'commit' && migrated.slides[0].typingSpeed).toBe(60);

    // The previous shipped default of 60 is treated as an old default once.
    const fromOldDefault = normalizeProject({ ...oldProject, defaults: { typingSpeed: 60, zoomScale: 1.2 } });
    expect(fromOldDefault.defaults.typingSpeed).toBe(10);
    // Values saved after migration are respected.
    const explicitAfterMigration = normalizeProject({
      ...fromOldDefault,
      defaults: { typingSpeed: 60, zoomScale: 1.2 },
    });
    expect(explicitAfterMigration.defaults.typingSpeed).toBe(60);

    // v2 shipped with deleteSpeed 40 as its default; move it to the new 20 once.
    const v2 = normalizeProject({
      ...oldProject,
      behaviorVersion: 2,
      defaults: { typingSpeed: 10, zoomScale: 1.2, deleteSpeed: 40, deleteMode: 'block' },
    } as unknown as Project);
    expect(v2.behaviorVersion).toBe(3);
    expect(v2.defaults.deleteSpeed).toBe(20);
    const explicitDelete = normalizeProject({ ...v2, defaults: { ...v2.defaults, deleteSpeed: 40 } });
    expect(explicitDelete.defaults.deleteSpeed).toBe(40);
    const nonDefaultDelete = normalizeProject({
      ...oldProject,
      behaviorVersion: 2,
      defaults: { typingSpeed: 10, zoomScale: 1.2, deleteSpeed: 25, deleteMode: 'block' },
    } as unknown as Project);
    expect(nonDefaultDelete.defaults.deleteSpeed).toBe(25);

    // After migration an explicit choice to auto-play is preserved on later loads.
    const optedOut = normalizeProject({
      ...migrated,
      slides: migrated.slides.map((s) => ({ ...s, startOnSpace: false })),
    });
    expect(optedOut.slides[0].startOnSpace).toBe(false);
  });

  it('emits a lifecycle event and tree mutation for created, deleted and renamed files', () => {
    const created = file({
      path: 'src/created.ts',
      oldContent: '',
      newContent: 'export const created = 1;\n',
      status: 'added',
      language: 'typescript',
    });
    const removed = file({
      path: 'src/old.ts',
      oldContent: 'const old = 1;\n',
      newContent: '',
      status: 'deleted',
      language: 'typescript',
    });
    const renamed = file({
      path: 'src/new.ts',
      oldPath: 'src/legacy.ts',
      oldContent: 'export const legacy = 1;\n',
      newContent: 'export const fresh = 1;\n',
      status: 'renamed',
      language: 'typescript',
      mode: 'instant',
    });
    const variant = commitSlide({
      files: [created, removed, renamed],
      treeBefore: ['src/old.ts', 'src/legacy.ts'],
      treeAfter: ['src/created.ts', 'src/new.ts'],
    });
    const program = buildCommitProgram(variant);
    let snap = program.initial as CommitSnapshot;
    expect(snap.treePaths).toEqual(['src/old.ts', 'src/legacy.ts']);
    const seen: string[] = [];
    for (const step of program.steps) {
      if (!step.action) continue;
      snap = applyProgramAction(variant, snap, step.action) as CommitSnapshot;
      if (step.action.type === 'file-event') {
        seen.push(step.action.kind);
        expect(snap.fileEvent).toMatchObject({ kind: step.action.kind, index: step.action.index });
        if (step.action.kind === 'created') {
          expect(snap.treePaths).toContain('src/created.ts');
        }
        if (step.action.kind === 'deleting') {
          expect(snap.treePaths).toContain('src/old.ts');
        }
        if (step.action.kind === 'renaming') {
          // The path switches only after the rename completes.
          expect([...snap.treePaths].sort()).toEqual(['src/created.ts', 'src/legacy.ts']);
        }
      }
      if (step.action.type === 'clear-file-event') expect(snap.fileEvent).toBeNull();
      if (step.action.type === 'complete-file' && step.action.index === 2) {
        expect([...snap.treePaths].sort()).toEqual(['src/created.ts', 'src/new.ts']);
        expect(snap.fileEvent).toBeNull();
      }
    }
    expect(seen).toEqual(['created', 'deleting', 'renaming']);
    expect([...snap.treePaths].sort()).toEqual(['src/created.ts', 'src/new.ts']);
    expect(normalized(snap)).toEqual(normalized(program.final));
  });

  it('allows a per-file mode override and respects excluded files', () => {
    const excluded = { ...added, included: false };
    const override = { ...changed, mode: 'instant' as const };
    const variant = { ...slide, files: [override, excluded], treeAfter: ['src/greet.ts'] };
    expect(resolveFileMode(variant, override)).toBe('instant');
    const program = buildCommitProgram(variant);
    expect(program.steps.some((s) => s.action?.type === 'type-char')).toBe(false);
    const { snapshot } = run(variant);
    expect(snapshot.kind === 'commit' && snapshot.fileStatuses).toEqual(['done']);
    expect(snapshot.kind === 'commit' && snapshot.treePaths).toEqual(['src/greet.ts']);
    expect(normalized(snapshot)).toEqual(normalized(program.final));
  });

  it('tracks removals and renames in the tree while line numbers renumber', () => {
    const removed = file({
      path: 'src/greet.ts',
      oldContent: 'a\nb\nc\n',
      newContent: '',
      status: 'deleted',
    });
    const renamed = file({
      path: 'src/new.ts',
      oldPath: 'src/old.ts',
      status: 'renamed',
      oldContent: 'one\ntwo\n',
      newContent: 'one\ntwo\n',
    });
    const variant = commitSlide({
      files: [removed, renamed],
      treeBefore: ['src/greet.ts', 'src/old.ts'],
      treeAfter: ['src/new.ts'],
    });
    const program = buildCommitProgram(variant);
    let snap = program.initial as CommitSnapshot;
    let sawRemoval = false;
    for (const step of program.steps) {
      if (!step.action) continue;
      snap = applyProgramAction(variant, snap, step.action) as CommitSnapshot;
      if (snap.lines.some((l) => l.kind === 'removing')) sawRemoval = true;
    }
    expect(sawRemoval).toBe(true);
    expect(normalized(snap)).toEqual(normalized(program.final));
    expect(snap.treePaths).toEqual(['src/new.ts']);
    // Final static snapshot uses the selected file index and ignores excluded data.
    const second = getStaticSnapshot(variant, 1) as CommitSnapshot;
    expect(second.activeFileIndex).toBe(1);
    expect(second.lines.map((l) => l.text)).toEqual(['one', 'two']);
  });

  it('exposes a final static snapshot matching the end of the program', () => {
    const staticSnap = getStaticSnapshot(slide, 0) as CommitSnapshot;
    expect(staticSnap.fileStatuses).toEqual(['done', 'done']);
    expect(staticSnap.treePaths).toEqual(['src/greet.ts', 'src/added.ts']);
    expect(staticSnap.lines.map((l) => l.text)).toEqual(splitLines(changed.newContent));
    expect(staticSnap.cursorLineId).toBeNull();
  });
});

describe('terminal program', () => {
  const terminal: TerminalSlide = {
    id: 't1',
    kind: 'terminal',
    animation: 'fade',
    title: 'Start',
    prompt: '❯',
    cwd: '~/code',
    command: 'cargo new hello --bin',
    output: 'Creating package\nFinished dev profile\n',
    commandMode: 'typing',
    outputMode: 'lines',
    typingSpeed: 60,
    generatedTitle: 'Generated',
    generatedFiles: 'hello/Cargo.toml\nhello/src/main.rs\nhello/.gitignore',
  };

  it('types the command, reveals output lines, then generated files', () => {
    const program = buildTerminalProgram(terminal);
    let snap = program.initial as TerminalSnapshot;
    let chars = 0;
    let maxOutput = 0;
    let maxGenerated = 0;
    let sawPartialGenerated = false;
    for (const step of program.steps) {
      if (!step.action) continue;
      snap = applyProgramAction(terminal, snap, step.action) as TerminalSnapshot;
      if (step.action.type === 'terminal-command-char') chars++;
      maxOutput = Math.max(maxOutput, snap.outputCount);
      const previousGenerated = maxGenerated;
      maxGenerated = Math.max(maxGenerated, snap.generatedCount);
      if (previousGenerated === 0 && maxGenerated === 1 && step.action.type === 'terminal-generated-set') {
        sawPartialGenerated = true;
      }
    }
    expect(chars).toBe(terminal.command.length);
    expect(maxOutput).toBe(2);
    expect(maxGenerated).toBe(3);
    expect(sawPartialGenerated).toBe(true);
    expect(snap).toMatchObject({ commandText: terminal.command, outputCount: 2, generatedCount: 3 });
    expect(snap).toEqual(program.final);
    expect(getStaticSnapshot(terminal)).toEqual(program.final);
  });

  it('instant command and output use a single step each', () => {
    const instant: TerminalSlide = { ...terminal, commandMode: 'instant', outputMode: 'instant' };
    const program = buildTerminalProgram(instant);
    expect(program.steps.filter((s) => s.action?.type === 'terminal-command-char')).toHaveLength(0);
    expect(program.steps.filter((s) => s.action?.type === 'terminal-output-set' && s.action.count === 2)).toHaveLength(1);
    let snap: SlideSnapshot = program.initial;
    for (const step of program.steps) {
      if (step.action) snap = applyProgramAction(instant, snap, step.action);
    }
    expect(snap).toEqual(program.final);
  });

  it('plain text and canvas slides still show all content with zero timeline steps', () => {
    const textSlide: Slide = {
      id: 'text1',
      kind: 'text',
      animation: 'slide-up',
      title: 'Hello',
      markdown: 'World',
      layout: 'content',
    };
    const program = buildSlideProgram(textSlide);
    expect(program.steps).toEqual([]);
    expect(program.totalMs).toBe(0);
    expect(program.initial).toEqual({ kind: 'text', visibleChars: { b0: 5 } });
    expect(getStaticSnapshot(textSlide)).toEqual(program.final);
    const canvas: Slide = {
      id: 'canvas1',
      kind: 'canvas',
      animation: 'fade',
      title: 'Canvas',
      html: '<div>ok</div>',
    };
    expect(buildSlideProgram(canvas).initial).toEqual({ kind: 'static' });
  });

  it('gates only selected text units and types or instantly reveals each one', () => {
    const source = [
      '# Demo',
      'Intro paragraph',
      '- first **bullet**',
      '- second bullet',
      '1. ordered one',
      '2. ordered two',
    ].join('\n');
    const units = markdownUnits(source);
    expect(units.map((u) => u.id)).toEqual(['b0', 'b1', 'b2-i0', 'b2-i1', 'b3-i0', 'b3-i1']);
    expect(units.map((u) => u.kind)).toEqual(['heading', 'paragraph', 'list-item', 'list-item', 'list-item', 'list-item']);
    expect(units[2].text).toBe('first bullet');
    const base = {
      id: 'text-reveal',
      kind: 'text' as const,
      animation: 'fade' as const,
      startOnSpace: true,
      title: 'Demo',
      markdown: source,
      layout: 'content' as const,
      revealOnSpace: ['b2-i0', 'b3-i1'],
      revealEffect: 'typing' as const,
    };
    const defaults: AnimationDefaults = { ...DEFAULT_ANIMATION_DEFAULTS, typingSpeed: 60 };
    const program = buildTextProgram(base, defaults);
    const typedUnits = units.filter((u) => base.revealOnSpace.includes(u.id));
    const gates = program.steps.filter((s) => s.waitForUser);
    expect(gates).toHaveLength(2);
    expect(gates.every((s) => s.waitKind === 'text')).toBe(true);
    expect(gates[0].waitLabel).toMatch(/文本第 1 项/);
    expect(gates[1].waitLabel).toMatch(/文本第 2 项/);
    const typedActions = program.steps.filter((s) => s.action?.type === 'text-reveal-set');
    expect(typedActions).toHaveLength(typedUnits[0].chars + typedUnits[1].chars);
    expect(program.totalMs).toBeCloseTo((typedUnits[0].chars + typedUnits[1].chars) * (1000 / 60));
    // Unselected heading / paragraph / list items are visible immediately.
    expect(program.initial).toEqual({
      kind: 'text',
      visibleChars: {
        b0: units[0].chars,
        b1: units[1].chars,
        'b2-i0': 0,
        'b2-i1': units[3].chars,
        'b3-i0': units[4].chars,
        'b3-i1': 0,
      },
    });
    let snap = program.initial as TextSnapshot;
    for (const step of program.steps) {
      if (step.action) snap = applyProgramAction(base, snap, step.action) as TextSnapshot;
    }
    expect(snap).toEqual(program.final);
    expect(Object.values(snap.visibleChars)).toEqual(units.map((u) => u.chars));

    const instant = buildTextProgram({ ...base, revealEffect: 'instant' }, defaults);
    expect(instant.totalMs).toBe(0);
    expect(instant.steps.filter((s) => s.waitForUser)).toHaveLength(2);
    const instantActions = instant.steps.flatMap((s) => (s.action ? [s.action] : []));
    expect(instantActions).toEqual([
      { type: 'text-reveal-set', unitId: 'b2-i0', count: units[2].chars },
      { type: 'text-reveal-set', unitId: 'b3-i1', count: units[5].chars },
    ]);
  });

  it('plays multiple terminal commands in order, each with its own output', () => {
    const multi = {
      ...terminal,
      commands: [
        { id: 'c1', command: 'cargo new hello', output: 'created Cargo.toml\ncreated src/main.rs' },
        { id: 'c2', command: 'cd hello', output: '' },
        { id: 'c3', command: 'cargo run', output: 'hello, world' },
      ],
      commandMode: 'instant' as const,
      outputMode: 'instant' as const,
    };
    const program = buildTerminalProgram(multi);
    const actions = program.steps.flatMap((step) => (step.action ? [step.action] : []));
    expect(actions.filter((a) => a.type === 'terminal-command-set').map((a) => (a.type === 'terminal-command-set' ? a.text : ''))).toEqual([
      'cargo new hello',
      'cd hello',
      'cargo run',
    ]);
    expect(actions.filter((a) => a.type === 'terminal-next-command')).toHaveLength(2);
    expect(
      actions
        .filter((a) => a.type === 'terminal-output-set')
        .map((a) => (a.type === 'terminal-output-set' ? [a.base ?? 0, a.count] : [])),
    ).toEqual([
      [0, 2],
      [2, 1],
    ]);
    let snap = program.initial as TerminalSnapshot;
    for (const action of actions) snap = applyProgramAction(multi, snap, action) as TerminalSnapshot;
    expect(snap).toMatchObject({
      commandText: 'cargo run',
      completedCommands: 2,
      activeOutputCount: 1,
      outputCount: 3,
    });
    expect(snap).toEqual(program.final);
    expect(getStaticSnapshot(multi)).toEqual(program.final);
  });
});

describe('markdown math formulas', () => {
  it('parses inline/display math as units and renders KaTeX HTML', () => {
    const source = '行内 $E = mc^2$ 公式。\n\n$$\n\\int_0^1 x^2 dx = \\frac{1}{3}\n$$';
    const blocks = parseMarkdownBlocks(source);
    expect(blocks.map((block) => block.type)).toEqual(['paragraph', 'math']);
    const units = markdownUnits(source);
    expect(units.map((unit) => unit.kind)).toEqual(['paragraph', 'math']);
    expect(units[1].text).toContain('\\int_0^1');
    const html = renderToStaticMarkup(createElement(MarkdownView, { source }));
    expect(html).toContain('md-math-inline');
    expect(html).toContain('md-math-block');
    expect(html).toContain('katex-display');
    expect(html).not.toContain('$E = mc^2$');
    expect(html).not.toContain('\\frac{1}{3}');
  });
});

describe('slide chrome settings', () => {
  it('formats page-number templates with padding and plain tokens', () => {
    expect(formatPageNumber(DEFAULT_PAGE_NUMBER_FORMAT, 3, 12)).toBe('03 / 12');
    expect(formatPageNumber('第 {page} 页 / 共 {total} 页', 3, 12)).toBe('第 3 页 / 共 12 页');
    expect(formatPageNumber('{page:3} — {total:1}', 7, 9)).toBe('007 — 9');
    expect(formatPageNumber('No page', 1, 2)).toBe('No page');
    expect(formatPageNumber('', 1, 2)).toBe('');
  });

  it('resolves default or custom text eyebrows and respects an empty custom label', () => {
    expect(resolveTextEyebrow({ layout: 'hero' })).toBe('A STORY IN CODE');
    expect(resolveTextEyebrow({ layout: 'content' })).toBe('A NOTE');
    expect(resolveTextEyebrow({ layout: 'content', eyebrow: '章节 1' })).toBe('章节 1');
    expect(resolveTextEyebrow({ layout: 'hero', eyebrow: '' })).toBe('');
  });

  it('expands commit-corner hash/page tokens and resolves display modes', () => {
    expect(renderCommitCornerTemplate('{hash} · {page:2}/{total:2}', 'abc1234', 'abc1234full', 4, 7)).toBe('abc1234 · 04/07');
    expect(renderCommitCornerTemplate('{shortHash} / {fullHash} / {page} / {total}', 'abc1234', 'abc1234full', 4, 7)).toBe('abc1234 / abc1234full / 4 / 7');
    expect(resolveCommitCornerDisplay({})).toEqual({ mode: 'default', customText: '' });
    expect(resolveCommitCornerDisplay({ cornerDisplay: { mode: 'none' } })).toEqual({ mode: 'none', customText: '' });
    expect(resolveCommitCornerDisplay({ cornerDisplay: { mode: 'custom', customText: '{hash}' } })).toEqual({
      mode: 'custom',
      customText: '{hash}',
    });
  });

  it('resolves/clamps project font sizes and derives proportional CSS baselines', () => {
    expect(resolveProjectFontSizes(undefined)).toEqual({ code: 13.5, ui: 12, markdown: 23 });
    expect(resolveProjectFontSizes({ code: 3, ui: 99, markdown: 20.5 })).toEqual({ code: 9, ui: 18, markdown: 20.5 });
    const defaults = projectFontSizeCssVars(undefined);
    expect(defaults['--project-code-fs']).toBe('13.5px');
    expect(defaults['--project-code-lh']).toBe('24px');
    expect(defaults['--project-code-ln-fs']).toBe('11px');
    expect(defaults['--ui-scale']).toBe('1');
    expect(defaults['--markdown-base']).toBe('23px');
    expect(defaults['--markdown-hero-base']).toBe('26px');
    expect(defaults['--markdown-content-title']).toBe('55px');
    expect(defaults['--markdown-hero-title']).toBe('76px');
    const custom = projectFontSizeCssVars({ code: 18, ui: 15, markdown: 30 });
    expect(custom['--project-code-fs']).toBe('18px');
    expect(custom['--project-code-lh']).toBe('32px');
    expect(custom['--project-code-ln-fs']).toBe('14.6667px');
    expect(custom['--code-scale']).toBe('1.3333333333333333');
    expect(custom['--ui-scale']).toBe('1.25');
    expect(custom['--markdown-base']).toBe('30px');
    expect(custom['--markdown-content-title']).toBe('71.7391px');
    expect(custom['--markdown-hero-title']).toBe('99.1304px');
  });
});

describe('binary file filtering', () => {
  it('keeps binary files out of the animated included file list', () => {
    const text = file({ path: 'src/app.ts', oldContent: 'old', newContent: 'new' });
    const binaryNew = file({ path: 'assets/logo.png', oldContent: '', newContent: 'PNG\u0000data❤', included: true });
    const binaryOld = file({ path: 'old.dat', oldContent: 'old\u0000blob', newContent: 'replacement', included: true });
    const excluded = file({ path: 'Cargo.lock', oldContent: 'a', newContent: 'b', included: false });
    const slide = commitSlide({ files: [text, binaryNew, binaryOld, excluded] });
    expect(includedFiles(slide).map((entry) => entry.path)).toEqual(['src/app.ts']);
    expect(isBinaryCommitFile(binaryNew)).toBe(true);
    expect(isBinaryCommitFile(binaryOld)).toBe(true);
    expect(isBinaryCommitFile(text)).toBe(false);
  });
});
