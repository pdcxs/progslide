/**
 * Lightweight, dependency-free function boundary detection.
 *
 * It is intentionally heuristic: it recognises the common declaration forms
 * in Python and brace-based languages well enough to place readable pauses
 * after a function's changes. It is never used to parse or execute code.
 */
export interface FunctionSpan {
  name: string;
  /** Zero-based inclusive line of the signature. */
  start: number;
  /** Zero-based inclusive line of the closing brace / last body line. */
  end: number;
}

const PYTHON_LANGS = new Set(['python']);
const BRACE_LANGS = new Set([
  'javascript',
  'typescript',
  'jsx',
  'tsx',
  'rust',
  'go',
  'java',
  'c',
  'cpp',
  'csharp',
  'kotlin',
  'swift',
  'scala',
  'dart',
  'groovy',
  'php',
  'solidity',
  'zig',
  'bash',
  'powershell',
  'perl',
  'r',
  'objectivec',
  'glsl',
  'hlsl',
  'processing',
  'arduino',
  'opencl',
  'qsharp',
  'v',
]);

function indentWidth(ws: string): number {
  let n = 0;
  for (const ch of ws) n += ch === '\t' ? 4 : 1;
  return n;
}

function detectPython(lines: string[]): FunctionSpan[] {
  const spans: FunctionSpan[] = [];
  const re = /^([ \t]*)(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/;
  for (let i = 0; i < lines.length; i++) {
    const m = re.exec(lines[i]);
    if (!m) continue;
    const base = indentWidth(m[1]);
    let j = i + 1;
    let last = i;
    while (j < lines.length) {
      const line = lines[j];
      const trimmed = line.trim();
      if (trimmed === '') {
        j++;
        continue;
      }
      if (trimmed.startsWith('#')) {
        last = j;
        j++;
        continue;
      }
      if (indentWidth(line.match(/^[ \t]*/)?.[0] ?? '') <= base) break;
      last = j;
      j++;
    }
    spans.push({ name: m[2], start: i, end: last });
  }
  return spans;
}

const RESERVED = new Set([
  'if',
  'else',
  'for',
  'while',
  'do',
  'switch',
  'case',
  'catch',
  'finally',
  'try',
  'with',
  'return',
  'throw',
  'new',
  'delete',
  'typeof',
  'await',
  'yield',
  'function',
  'class',
  'interface',
  'type',
  'enum',
  'struct',
  'namespace',
  'import',
  'export',
  'default',
  'sizeof',
  'static_assert',
  'synchronized',
  'foreach',
  'using',
  'lock',
  'fixed',
  'checked',
  'unchecked',
  'assert',
  'when',
  'match',
  'loop',
]);

const JS_PATTERNS = [
  /\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/g,
  /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*(?::[^=]+)?=>/g,
  /^\s*(?:(?:public|private|protected|static|async|readonly|override|abstract|get|set)\s+)*([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\([^;]*\)\s*(?::[^{;]+)?(?=\{)/gm,
  /^\s*([A-Za-z_$][\w$]*)\s*:\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/gm,
];

// The method pattern needs the opening brace to be present on the same line.
const JS_METHOD_PATTERN =
  /^\s*(?:(?:public|private|protected|static|async|readonly|override|abstract|get|set)\s+)*([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\([^;{}]*\)\s*(?::[^{;]+)?\{/;

const C_LIKE_PATTERNS = [
  /^\s*(?:(?:public|private|protected|internal|static|final|abstract|virtual|override|async|sealed|partial|synchronized|native|strictfp|default|extern|inline|constexpr|unsafe|readonly|const|volatile)\s+)*(?:<[^>]+>\s+)?(?:[A-Za-z_][\w:<>\[\],.?&*]*\s+)+([A-Za-z_~]\w*)\s*\([^;{}]*\)\s*(?:const\s*)?(?:noexcept(?:\([^)]*\))?\s*)?(?:throws\s+[A-Za-z0-9_.,\s]+)?(?:where\s+[^{;]+)?\{?/,
  /^\s*(?:(?:public|private|protected|internal|static|synchronized|native|async|override|virtual|extern|inline|constexpr|explicit)\s+)*([A-Z][A-Za-z0-9_]*)\s*\([^;{}]*\)\s*(?::\s*[A-Za-z_][\w:]*(?:\([^)]*\))?\s*)?\{?/,
];

function findOpeningBrace(
  lines: string[],
  lineIndex: number,
  fromColumn: number,
  maxLookahead = 4,
): { line: number; col: number } | null {
  const first = lines[lineIndex]?.slice(fromColumn) ?? '';
  const firstBrace = first.indexOf('{');
  const firstSemi = first.indexOf(';');
  if (firstBrace >= 0 && (firstSemi < 0 || firstBrace < firstSemi)) {
    return { line: lineIndex, col: fromColumn + firstBrace };
  }
  if (firstSemi >= 0) return null;
  for (let k = 1; k <= maxLookahead && lineIndex + k < lines.length; k++) {
    const text = lines[lineIndex + k];
    const trimmed = text.trim();
    if (trimmed === '') continue;
    const brace = text.indexOf('{');
    const semi = text.indexOf(';');
    if (brace >= 0 && (semi < 0 || brace < semi)) return { line: lineIndex + k, col: brace };
    if (semi >= 0) return null;
    // A new declaration starting while looking for a brace means this is not
    // a conventional block function.
    if (/^(?:public|private|protected|function|fn|func|fun|def|sub|class|struct|impl|let|const|var|return|if|for|while|export|pub|proc|module)\b/.test(trimmed)) {
      return null;
    }
  }
  return null;
}

/**
 * Starting at an opening `{`, return the line containing its matching `}`.
 * Strings and comments are skipped well enough to avoid most false matches.
 */
export function findMatchingBrace(lines: string[], startLine: number, startCol: number): number {
  let depth = 0;
  let inBlockComment = false;
  let inTemplate = false;
  for (let li = startLine; li < lines.length; li++) {
    const line = lines[li];
    let inLineComment = false;
    const begin = li === startLine ? startCol : 0;
    for (let ci = begin; ci < line.length; ci++) {
      const ch = line[ci];
      const next = line[ci + 1];
      if (inLineComment) break;
      if (inBlockComment) {
        if (ch === '*' && next === '/') {
          inBlockComment = false;
          ci++;
        }
        continue;
      }
      if (inTemplate) {
        if (ch === '\\') {
          ci++;
          continue;
        }
        if (ch === '`') inTemplate = false;
        continue;
      }
      if (ch === '/' && next === '/') {
        inLineComment = true;
        break;
      }
      if (ch === '/' && next === '*') {
        inBlockComment = true;
        ci++;
        continue;
      }
      if (ch === '`') {
        inTemplate = true;
        continue;
      }
      if (ch === '"' || ch === "'") {
        // Only treat a quote as a string start when it closes on this line.
        // This keeps Rust lifetimes such as 'a from swallowing the rest.
        let close = -1;
        for (let k = ci + 1; k < line.length; k++) {
          if (line[k] === '\\') {
            k++;
            continue;
          }
          if (line[k] === ch) {
            close = k;
            break;
          }
        }
        if (close >= 0) {
          ci = close;
          continue;
        }
      }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) return li;
      }
    }
    if (depth === 0 && li > startLine) return li;
  }
  return lines.length - 1;
}

function detectBraceFunctions(lines: string[], language: string): FunctionSpan[] {
  const spans: FunctionSpan[] = [];
  const seen = new Set<string>();

  const add = (
    name: string,
    startLine: number,
    fromCol: number,
    expressionBody = false,
    forceExpression = false,
  ) => {
    if (!name || RESERVED.has(name)) return;
    const open = forceExpression ? null : findOpeningBrace(lines, startLine, fromCol);
    let end = startLine;
    if (open) end = findMatchingBrace(lines, open.line, open.col);
    else if (!expressionBody) return;
    const key = `${name}:${startLine}:${end}`;
    if (seen.has(key)) return;
    seen.add(key);
    spans.push({ name, start: startLine, end });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) continue;

    if (language === 'rust' || language === 'zig') {
      const m = /\bfn\s+([A-Za-z_]\w*)/.exec(line);
      if (m) add(m[1], i, m.index + m[0].length);
      continue;
    }
    if (language === 'go') {
      const m = /\bfunc\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*\(/.exec(line);
      if (m) add(m[1], i, m.index + m[0].length);
      continue;
    }

    if (language === 'kotlin') {
      const m = /\bfun\s+(?:<[^>]*>\s*)?(?:[A-Za-z_]\w*\.)?([A-Za-z_]\w*)\s*\(/.exec(line);
      if (m) {
        const rest = line.slice(m.index + m[0].length);
        const afterParams = rest.slice(Math.max(0, rest.lastIndexOf(')')) + 1);
        const expressionOnly = /=/.test(afterParams) && !rest.includes('{');
        add(m[1], i, m.index + m[0].length, true, expressionOnly);
      }
      continue;
    }
    if (language === 'swift') {
      const m = /\bfunc\s+([A-Za-z_]\w*)\s*[<(]/.exec(line);
      if (m) add(m[1], i, m.index + m[0].length);
      continue;
    }
    if (language === 'scala') {
      const m = /^\s*(?:(?:override|private|protected|final|implicit|lazy|inline|transparent|sealed|abstract)\s+)*def\s+([A-Za-z_]\w*)/.exec(line);
      if (m) {
        const rest = line.slice(m.index + m[0].length);
        const expressionOnly = /=/.test(rest) && !rest.includes('{');
        add(m[1], i, m.index + m[0].length, true, expressionOnly);
      }
      continue;
    }
    if (language === 'php') {
      const m = /\bfunction\s+&?\s*([A-Za-z_]\w*)\s*\(/.exec(line);
      if (m) add(m[1], i, m.index + m[0].length);
      continue;
    }
    if (language === 'bash') {
      const m =
        /^\s*(?:function\s+)?([A-Za-z_][\w-]*)\s*\(\s*\)\s*\{/.exec(line) ??
        /^\s*function\s+([A-Za-z_][\w-]*)\s*\{/.exec(line);
      if (m) add(m[1], i, m.index + m[0].length - 1);
      continue;
    }
    if (language === 'powershell') {
      const m = /^\s*function\s+([A-Za-z_][\w-]*)\s*(?:\([^)]*\))?\s*\{/i.exec(line);
      if (m) add(m[1], i, m.index + m[0].length - 1);
      continue;
    }
    if (language === 'perl') {
      const m = /^\s*sub\s+([A-Za-z_]\w*)\s*(?:\([^)]*\))?\s*\{/.exec(line);
      if (m) add(m[1], i, m.index + m[0].length - 1);
      continue;
    }
    if (language === 'r') {
      const m = /^\s*([A-Za-z_.][\w.]*)\s*(?:<-|=)\s*function\s*\([^)]*\)\s*\{/.exec(line);
      if (m) add(m[1], i, m.index + m[0].length - 1);
      continue;
    }

    if (['javascript', 'typescript', 'jsx', 'tsx', 'solidity'].includes(language)) {
      for (const re of JS_PATTERNS) {
        re.lastIndex = 0;
        const m = re.exec(line);
        if (!m) continue;
        const expression = m[0].includes('=>') && !line.slice(m.index + m[0].length).includes('{');
        add(m[1], i, m.index + m[0].length, expression);
      }
      const method = JS_METHOD_PATTERN.exec(line);
      if (method) add(method[1], i, method.index + method[0].length - 1);
      continue;
    }

    const cLike = C_LIKE_PATTERNS[0].exec(line);
    if (cLike) {
      const pre = line.slice(0, cLike.index + cLike[0].indexOf(cLike[1]));
      if (!/\b(?:class|struct|interface|enum|record|namespace)\b/.test(pre)) {
        add(cLike[1], i, cLike.index + cLike[0].indexOf(cLike[1]) + cLike[1].length);
        continue;
      }
    }
    const ctor = C_LIKE_PATTERNS[1].exec(line);
    if (ctor) add(ctor[1], i, ctor.index + ctor[0].indexOf(ctor[1]) + ctor[1].length);
  }

  return spans;
}

export function detectFunctions(lines: string[], language: string): FunctionSpan[] {
  if (PYTHON_LANGS.has(language)) return detectPython(lines);
  if (BRACE_LANGS.has(language)) return detectBraceFunctions(lines, language);
  return [];
}

/** Returns the innermost function containing a line, if any. */
export function findEnclosingFunction(spans: FunctionSpan[], lineIndex: number): FunctionSpan | null {
  let best: FunctionSpan | null = null;
  for (const span of spans) {
    if (lineIndex < span.start || lineIndex > span.end) continue;
    if (
      !best ||
      span.end - span.start < best.end - best.start ||
      (span.end - span.start === best.end - best.start && span.start > best.start)
    ) {
      best = span;
    }
  }
  return best;
}

export function functionKey(span: FunctionSpan): string {
  return `fn:${span.name}:${span.start}:${span.end}`;
}
