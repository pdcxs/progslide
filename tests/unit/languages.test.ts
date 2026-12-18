import { describe, expect, it } from 'vitest';
import Prism from 'prismjs';
import { detectLanguage, languageLabel, supportedLanguageIds } from '../../src/shared/languages';
import { highlightLines } from '../../src/shared/highlight';

describe('language coverage', () => {
  it('has a loaded Prism grammar for every advertised language id', () => {
    const missing = supportedLanguageIds().filter((id) => !Prism.languages[id]);
    expect(missing).toEqual([]);
    expect(supportedLanguageIds().length).toBeGreaterThanOrEqual(65);
  });

  it('tokenizes a sample in every advertised language without throwing', () => {
    for (const id of supportedLanguageIds()) {
      const lines = highlightLines(['sample one', 'sample two'], id);
      expect(lines).toHaveLength(2);
      expect(lines.map((line) => line.map((chunk) => chunk.text).join('')).join('\n')).toBe('sample one\nsample two');
    }
  });

  it('recognises common extensions and filenames', () => {
    const cases: Array<[string, string]> = [
      ['src/main.rs', 'rust'],
      ['src/app.tsx', 'tsx'],
      ['src/server.py', 'python'],
      ['lib/worker.go', 'go'],
      ['app/Main.kt', 'kotlin'],
      ['Sources/App.swift', 'swift'],
      ['src/index.php', 'php'],
      ['src/main.dart', 'dart'],
      ['contracts/Token.sol', 'solidity'],
      ['infra/main.tf', 'plaintext'],
      ['scripts/deploy.sh', 'bash'],
      ['scripts/build.ps1', 'powershell'],
      ['deploy/Dockerfile', 'docker'],
      ['Dockerfile.prod', 'docker'],
      ['Makefile', 'makefile'],
      ['CMakeLists.txt', 'cmake'],
      ['go.mod', 'go-module'],
      ['src/query.sql', 'sql'],
      ['schema.graphql', 'graphql'],
      ['api/service.proto', 'protobuf'],
      ['README.md', 'markdown'],
      ['docs/paper.tex', 'latex'],
      ['notebook.jl', 'julia'],
      ['stats/model.R', 'r'],
      ['src/App.scala', 'scala'],
      ['src/App.groovy', 'groovy'],
      ['src/App.java', 'java'],
      ['include/header.hpp', 'cpp'],
      ['src/Program.cs', 'csharp'],
      ['src/App.fs', 'fsharp'],
      ['src/App.vb', 'vbnet'],
      ['src/init.lua', 'lua'],
      ['src/app.rb', 'ruby'],
      ['src/app.ex', 'elixir'],
      ['src/app.erl', 'erlang'],
      ['src/Main.hs', 'haskell'],
      ['src/app.clj', 'clojure'],
      ['src/app.exs', 'elixir'],
      ['src/app.zig', 'zig'],
      ['src/app.nim', 'nim'],
      ['src/app.vue', 'markup'],
      ['styles/site.scss', 'scss'],
      ['config/settings.yaml', 'yaml'],
      ['Cargo.toml', 'toml'],
      ['config/app.ini', 'ini'],
      ['.env.local', 'properties'],
      ['data/table.csv', 'csv'],
      ['changes.patch', 'diff'],
      ['Jenkinsfile', 'groovy'],
      ['Gemfile', 'ruby'],
      ['.zshrc', 'bash'],
      ['views/index.hbs', 'handlebars'],
      ['views/index.twig', 'twig'],
      ['views/index.html', 'markup'],
      ['mystery.unknownext', 'plaintext'],
    ];
    for (const [file, expected] of cases) {
      expect(detectLanguage(file), file).toBe(expected);
    }
  });

  it('uses content hints for ambiguous extensions', () => {
    expect(detectLanguage('model.m', 'function y = f(x)\ny = x + 1;\nend\n')).toBe('matlab');
    expect(detectLanguage('AppDelegate.m', '#import <Foundation/Foundation.h>\n@implementation App\n@end\n')).toBe('objectivec');
    expect(detectLanguage('main.v', 'module main\nimport os\nfn main() {\n}\n')).toBe('v');
    expect(detectLanguage('counter.v', 'module counter(input clk);\nalways @(posedge clk) begin\nend\nendmodule\n')).toBe('verilog');
    expect(detectLanguage('rules.pl', 'parent(tom, bob).\nancestor(X, Y) :- parent(X, Y).\n')).toBe('prolog');
    expect(detectLanguage('script.pl', 'use strict;\nmy $x = 1;\nsub hello { return $x; }\n')).toBe('perl');
  });

  it('produces the expected token classes for major languages', () => {
    const classesFor = (line: string, language: string) => {
      const chunks = highlightLines([line], language)[0] ?? [];
      return chunks.flatMap((c) => c.types);
    };
    expect(classesFor('const answer = 42;', 'typescript')).toContain('keyword');
    expect(classesFor('def hello(name):', 'python')).toContain('keyword');
    expect(classesFor('pub fn hello() -> i32 {', 'rust')).toContain('keyword');
    expect(classesFor('SELECT id FROM users WHERE active = true;', 'sql')).toContain('keyword');
    expect(classesFor('$x = "hello";', 'php')).toContain('variable');
    expect(classesFor('fun main() = println("hi")', 'kotlin')).toContain('keyword');
    expect(classesFor('fn main() { println!("hi"); }', 'rust').length).toBeGreaterThan(2);
    expect(languageLabel('typescript')).toBe('TypeScript');
    expect(languageLabel('objectivec')).toBe('Objective-C');
    expect(languageLabel('plaintext')).toBe('Plain text');
  });
});
