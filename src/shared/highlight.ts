import Prism from 'prismjs';
// Templates / JavaScript family
import 'prismjs/components/prism-markup-templating';
import 'prismjs/components/prism-js-extras';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-jsx';
import 'prismjs/components/prism-tsx';
import 'prismjs/components/prism-js-templates';
import 'prismjs/components/prism-coffeescript';
// Data and configuration formats
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-json5';
import 'prismjs/components/prism-yaml';
import 'prismjs/components/prism-toml';
import 'prismjs/components/prism-ini';
import 'prismjs/components/prism-properties';
import 'prismjs/components/prism-csv';
// Stylesheets
import 'prismjs/components/prism-scss';
import 'prismjs/components/prism-sass';
import 'prismjs/components/prism-less';
import 'prismjs/components/prism-stylus';
// C family and graphics
import 'prismjs/components/prism-c';
import 'prismjs/components/prism-cpp';
import 'prismjs/components/prism-objectivec';
import 'prismjs/components/prism-csharp';
import 'prismjs/components/prism-fsharp';
import 'prismjs/components/prism-basic';
import 'prismjs/components/prism-vbnet';
import 'prismjs/components/prism-visual-basic';
import 'prismjs/components/prism-arduino';
import 'prismjs/components/prism-glsl';
import 'prismjs/components/prism-hlsl';
import 'prismjs/components/prism-processing';
import 'prismjs/components/prism-opencl';
// JVM, mobile and modern typed languages
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-scala';
import 'prismjs/components/prism-kotlin';
import 'prismjs/components/prism-groovy';
import 'prismjs/components/prism-dart';
import 'prismjs/components/prism-swift';
import 'prismjs/components/prism-solidity';
import 'prismjs/components/prism-qsharp';
// Scripting languages
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-rust';
import 'prismjs/components/prism-go';
import 'prismjs/components/prism-go-module';
import 'prismjs/components/prism-ruby';
import 'prismjs/components/prism-crystal';
import 'prismjs/components/prism-perl';
import 'prismjs/components/prism-php';
import 'prismjs/components/prism-php-extras';
import 'prismjs/components/prism-erlang';
import 'prismjs/components/prism-elixir';
import 'prismjs/components/prism-lua';
import 'prismjs/components/prism-r';
import 'prismjs/components/prism-julia';
import 'prismjs/components/prism-matlab';
import 'prismjs/components/prism-awk';
import 'prismjs/components/prism-tcl';
// Shells and operations
import 'prismjs/components/prism-bash';
import 'prismjs/components/prism-shell-session';
import 'prismjs/components/prism-batch';
import 'prismjs/components/prism-powershell';
import 'prismjs/components/prism-docker';
import 'prismjs/components/prism-makefile';
import 'prismjs/components/prism-cmake';
import 'prismjs/components/prism-nginx';
import 'prismjs/components/prism-apacheconf';
// Functional and other languages
import 'prismjs/components/prism-haskell';
import 'prismjs/components/prism-purescript';
import 'prismjs/components/prism-ocaml';
import 'prismjs/components/prism-clojure';
import 'prismjs/components/prism-lisp';
import 'prismjs/components/prism-scheme';
import 'prismjs/components/prism-racket';
import 'prismjs/components/prism-elm';
import 'prismjs/components/prism-zig';
import 'prismjs/components/prism-nim';
import 'prismjs/components/prism-smalltalk';
import 'prismjs/components/prism-pascal';
import 'prismjs/components/prism-fortran';
import 'prismjs/components/prism-ada';
import 'prismjs/components/prism-cobol';
import 'prismjs/components/prism-prolog';
import 'prismjs/components/prism-powerquery';
import 'prismjs/components/prism-bicep';
import 'prismjs/components/prism-wolfram';
import 'prismjs/components/prism-mermaid';
import 'prismjs/components/prism-gherkin';
// Query / schema / low-level / documents
import 'prismjs/components/prism-graphql';
import 'prismjs/components/prism-protobuf';
import 'prismjs/components/prism-sql';
import 'prismjs/components/prism-plsql';
import 'prismjs/components/prism-latex';
import 'prismjs/components/prism-markdown';
import 'prismjs/components/prism-wasm';
import 'prismjs/components/prism-llvm';
import 'prismjs/components/prism-verilog';
import 'prismjs/components/prism-vhdl';
import 'prismjs/components/prism-nasm';
import 'prismjs/components/prism-diff';
import 'prismjs/components/prism-git';
import 'prismjs/components/prism-vim';
import 'prismjs/components/prism-regex';
// Component template languages
import 'prismjs/components/prism-pug';
import 'prismjs/components/prism-haml';
import 'prismjs/components/prism-handlebars';
import 'prismjs/components/prism-twig';
import 'prismjs/components/prism-django';
import 'prismjs/components/prism-erb';
import 'prismjs/components/prism-v';

export interface HighlightChunk {
  text: string;
  types: string[];
}

interface TokenLike {
  type?: string;
  alias?: string | string[];
  content: unknown;
}

function flatten(token: unknown, inherited: string[], out: HighlightChunk[]): void {
  if (typeof token === 'string') {
    if (token) out.push({ text: token, types: inherited });
    return;
  }
  if (Array.isArray(token)) {
    for (const item of token) flatten(item, inherited, out);
    return;
  }
  if (token && typeof token === 'object') {
    const t = token as TokenLike;
    const aliases = Array.isArray(t.alias) ? t.alias : t.alias ? [t.alias] : [];
    const types = t.type ? [...inherited, t.type, ...aliases] : inherited;
    flatten(t.content, types, out);
  }
}

/**
 * Highlight all lines in one pass so multi-line comments and strings retain
 * their state, then slice the token stream back into per-line chunks.
 */
export function highlightLines(lines: string[], language: string): HighlightChunk[][] {
  if (lines.length === 0) return [];
  const grammar = (Prism.languages as Record<string, unknown>)[language];
  if (!grammar) return lines.map((line) => (line ? [{ text: line, types: [] }] : []));
  let flat: HighlightChunk[] = [];
  try {
    const tokens = Prism.tokenize(lines.join('\n'), grammar as Prism.Grammar);
    flatten(tokens, [], flat);
  } catch {
    flat = [{ text: lines.join('\n'), types: [] }];
  }
  const result: HighlightChunk[][] = [[]];
  for (const chunk of flat) {
    const parts = chunk.text.split('\n');
    for (let i = 0; i < parts.length; i++) {
      if (i > 0) result.push([]);
      if (parts[i]) result[result.length - 1].push({ text: parts[i], types: chunk.types });
    }
  }
  while (result.length < lines.length) result.push([]);
  return result.slice(0, lines.length);
}
