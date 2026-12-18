/**
 * Small, deterministic Markdown model shared by the renderer and the text-slide
 * animation compiler. Each list item is its own reveal unit so a presenter can
 * gate just the bullets they want to talk through.
 */

export type MarkdownBlock =
  | { id: string; type: 'code'; lang: string; text: string }
  | { id: string; type: 'math'; text: string }
  | { id: string; type: 'heading'; level: number; text: string }
  | { id: string; type: 'hr' }
  | { id: string; type: 'quote'; raw: string }
  | { id: string; type: 'list'; ordered: boolean; items: Array<{ id: string; text: string }> }
  | { id: string; type: 'paragraph'; text: string };

export type MarkdownUnitKind = 'paragraph' | 'heading' | 'list-item' | 'code' | 'quote' | 'math';

export interface MarkdownUnit {
  id: string;
  kind: MarkdownUnitKind;
  /** Plain text that will be revealed one code point at a time. */
  text: string;
  /** A short, single-line preview for the inspector list and Space labels. */
  label: string;
  chars: number;
}

function isBlockStart(line: string): boolean {
  return (
    /^\s*```/.test(line) ||
    /^#{1,4}\s+/.test(line) ||
    /^\s*>\s?/.test(line) ||
    /^\s*[-*+]\s+/.test(line) ||
    /^\s*\d+[.)]\s+/.test(line) ||
    /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)
  );
}

/** Parse the same subset of Markdown the slide renderer supports. */
export function parseMarkdownBlocks(source: string): MarkdownBlock[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const out: MarkdownBlock[] = [];
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const id = `b${key++}`;
    if (/^\s*\$\$/.test(line)) {
      // Display math: either $$ ... $$ on one line, or a fenced $$ block.
      const single = /^\s*\$\$([\s\S]+?)\$\$\s*$/.exec(line);
      if (single) {
        out.push({ id, type: 'math', text: single[1].trim() });
        i++;
        continue;
      }
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^\s*\$\$\s*$/.test(lines[i])) {
        body.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      out.push({ id, type: 'math', text: body.join('\n').trim() });
      continue;
    }
    if (/^\s*```/.test(line)) {
      const lang = line.trim().replace(/^```/, '').trim();
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) {
        body.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      out.push({ id, type: 'code', lang, text: body.join('\n') });
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      out.push({ id, type: 'heading', level: Math.min(4, heading[1].length), text: heading[2] });
      i++;
      continue;
    }
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push({ id, type: 'hr' });
      i++;
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        body.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      out.push({ id, type: 'quote', raw: body.join('\n') });
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: Array<{ id: string; text: string }> = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push({ id: `${id}-i${items.length}`, text: lines[i].replace(/^\s*[-*+]\s+/, '') });
        i++;
      }
      out.push({ id, type: 'list', ordered: false, items });
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: Array<{ id: string; text: string }> = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push({ id: `${id}-i${items.length}`, text: lines[i].replace(/^\s*\d+[.)]\s+/, '') });
        i++;
      }
      out.push({ id, type: 'list', ordered: true, items });
      continue;
    }
    const paragraph: string[] = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) {
      paragraph.push(lines[i]);
      i++;
    }
    out.push({ id, type: 'paragraph', text: paragraph.join('\n') });
  }
  return out;
}

/** Strip the inline Markdown syntax to get the visible characters in a unit. */
export function markdownPlainText(raw: string): string {
  return raw
    .replace(/\\\((.+?)\\\)/g, '$1')
    .replace(/\$([^$\n]+?)\$/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`+([^`]+?)`+/g, '$1')
    .replace(/\*\*([^*]+?)\*\*|__([^_]+?)__/g, (_m, a, b) => a ?? b ?? '')
    .replace(/\*([^*\n]+?)\*|_([^_\n]+?)_/g, (_m, a, b) => a ?? b ?? '');
}

function shortLabel(text: string): string {
  const compact = text.replace(/\s+/g, ' ').trim();
  if (!compact) return '（空内容）';
  return compact.length > 46 ? `${compact.slice(0, 45)}…` : compact;
}

function unit(
  id: string,
  kind: MarkdownUnitKind,
  text: string,
): MarkdownUnit {
  return { id, kind, text, label: shortLabel(text), chars: Array.from(text).length };
}

/** Expand a document into the selectable units (list items stay individual). */
export function markdownUnits(source: string): MarkdownUnit[] {
  const units: MarkdownUnit[] = [];
  for (const block of parseMarkdownBlocks(source)) {
    if (block.type === 'hr') continue;
    if (block.type === 'list') {
      for (const item of block.items) units.push(unit(item.id, 'list-item', markdownPlainText(item.text)));
    } else if (block.type === 'code') {
      units.push(unit(block.id, 'code', block.text));
    } else if (block.type === 'math') {
      units.push(unit(block.id, 'math', block.text));
    } else if (block.type === 'quote') {
      const plain = block.raw
        .split('\n')
        .map((line) => markdownPlainText(line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')))
        .join('\n');
      units.push(unit(block.id, 'quote', plain));
    } else {
      units.push(unit(block.id, block.type === 'heading' ? 'heading' : 'paragraph', markdownPlainText(block.text)));
    }
  }
  return units;
}
