import { diffArrays } from 'diff';

/** A contiguous run of removed and/or inserted lines between two equal runs. */
export interface DiffBlock {
  index: number;
  /** Zero-based first old line touched by this block. */
  oldStart: number;
  /** Zero-based first new line touched by this block. */
  newStart: number;
  deleted: string[];
  inserted: string[];
  hunkIndex: number;
}

export interface DiffHunk {
  index: number;
  blockIndexes: number[];
  /** Old-file half-open range shown by the unified hunk (includes context). */
  oldStart: number;
  oldEnd: number;
  /** New-file half-open range shown by the unified hunk (includes context). */
  newStart: number;
  newEnd: number;
}

export interface FileDiff {
  blocks: DiffBlock[];
  hunks: DiffHunk[];
  addedNewLines: Set<number>;
  removedOldLines: Set<number>;
}

/**
 * Split file content into logical display lines.
 * A single trailing newline is treated as a line terminator, not as an extra line.
 */
export function splitLines(content: string): string[] {
  const normalized = content.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  if (normalized === '') return [];
  const lines = normalized.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

export function lineCount(content: string): number {
  return splitLines(content).length;
}

/**
 * Line-level diff grouped into change blocks. Blocks are separated by equal runs.
 * Hunks use the usual unified-diff rule: blocks whose gap is at most
 * 2 * context lines belong to the same hunk.
 */
export function computeFileDiff(oldContent: string, newContent: string, context = 3): FileDiff {
  const oldLines = splitLines(oldContent);
  const newLines = splitLines(newContent);
  const changes = diffArrays(oldLines, newLines) as Array<{
    value: string[];
    added?: boolean;
    removed?: boolean;
  }>;

  const blocks: DiffBlock[] = [];
  let oldPos = 0;
  let newPos = 0;
  let current:
    | { oldStart: number; newStart: number; deleted: string[]; inserted: string[] }
    | null = null;

  const flush = () => {
    if (!current) return;
    blocks.push({
      index: blocks.length,
      oldStart: current.oldStart,
      newStart: current.newStart,
      deleted: current.deleted,
      inserted: current.inserted,
      hunkIndex: 0,
    });
    current = null;
  };

  for (const part of changes) {
    const value = part.value ?? [];
    if (!part.added && !part.removed) {
      flush();
      oldPos += value.length;
      newPos += value.length;
    } else if (part.removed) {
      if (!current) current = { oldStart: oldPos, newStart: newPos, deleted: [], inserted: [] };
      current.deleted.push(...value);
      oldPos += value.length;
    } else if (part.added) {
      if (!current) current = { oldStart: oldPos, newStart: newPos, deleted: [], inserted: [] };
      current.inserted.push(...value);
      newPos += value.length;
    }
  }
  flush();

  const hunks: DiffHunk[] = [];
  let lastHunkEndOld = -Infinity;
  let currentHunk: DiffHunk | null = null;
  for (const block of blocks) {
    const gap = block.oldStart - lastHunkEndOld;
    if (!currentHunk || gap > context * 2) {
      currentHunk = { index: hunks.length, blockIndexes: [], oldStart: 0, oldEnd: 0, newStart: 0, newEnd: 0 };
      hunks.push(currentHunk);
    }
    block.hunkIndex = currentHunk.index;
    currentHunk.blockIndexes.push(block.index);
    lastHunkEndOld = block.oldStart + Math.max(block.deleted.length, 0);
  }
  for (const hunk of hunks) {
    const first = blocks[hunk.blockIndexes[0]];
    const last = blocks[hunk.blockIndexes[hunk.blockIndexes.length - 1]];
    hunk.oldStart = Math.max(0, first.oldStart - context);
    hunk.oldEnd = Math.min(oldLines.length, last.oldStart + last.deleted.length + context);
    hunk.newStart = Math.max(0, first.newStart - context);
    hunk.newEnd = Math.min(newLines.length, last.newStart + last.inserted.length + context);
  }

  const addedNewLines = new Set<number>();
  const removedOldLines = new Set<number>();
  for (const block of blocks) {
    for (let i = 0; i < block.inserted.length; i++) addedNewLines.add(block.newStart + i);
    for (let i = 0; i < block.deleted.length; i++) removedOldLines.add(block.oldStart + i);
  }
  return { blocks, hunks, addedNewLines, removedOldLines };
}

export function isRenameOnly(diff: FileDiff): boolean {
  return diff.blocks.length === 0;
}
