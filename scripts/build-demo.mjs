import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCommitDetails, inspectRepo } from '../server/git.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoDir = path.join(root, 'demo', 'pulse-source');
const demoFile = path.join(root, 'demo', 'demo-project.json');

const id = (prefix) => `${prefix}_${crypto.randomUUID().slice(0, 8)}`;

function rm(target) {
  fs.rmSync(target, { recursive: true, force: true });
}

function write(rel, content) {
  const file = path.join(repoDir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, 'utf8');
}

function git(args, env = {}) {
  return execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
    cwd: repoDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    env: { ...process.env, ...env },
  }).trim();
}

function commit(message, body, index) {
  const date = `2026-11-0${index + 1}T10:3${index}:00+08:00`;
  git(['add', '-A']);
  git(['commit', '-q', '-m', message, '-m', body], {
    GIT_AUTHOR_DATE: date,
    GIT_COMMITTER_DATE: date,
  });
  return git(['rev-parse', 'HEAD']);
}

// ---------------------------------------------------------------------------
// Build a real, tiny Git repository whose history tells the story of "pulse".
// ---------------------------------------------------------------------------
rm(repoDir);
fs.mkdirSync(repoDir, { recursive: true });
git(['init', '-q', '-b', 'main']);
git(['config', 'user.name', '林默']);
git(['config', 'user.email', 'lin@pulse.dev']);
git(['config', 'core.autocrlf', 'false']);

write(
  'Cargo.toml',
  ['[package]', 'name = "pulse"', 'version = "0.1.0"', 'edition = "2021"', '', '[dependencies]', ''].join('\n'),
);
write('.gitignore', '/target\n');
write('README.md', '# pulse\n\nA tiny token bucket, built one commit at a time.\n');
write('src/main.rs', ['fn main() {', '    println!("pulse ready");', '}', ''].join('\n'));
const c1 = commit(
  'chore: bootstrap the pulse crate',
  'Start with the smallest possible binary: one file, one line of output.',
  1,
);

write(
  'src/bucket.rs',
  [
    'pub struct Bucket {',
    '    tokens: f64,',
    '    capacity: f64,',
    '    refill_per_second: f64,',
    '}',
    '',
    'impl Bucket {',
    '    pub fn new(capacity: f64, refill_per_second: f64) -> Self {',
    '        Self {',
    '            tokens: capacity,',
    '            capacity,',
    '            refill_per_second,',
    '        }',
    '    }',
    '',
    '    pub fn available(&self) -> u64 {',
    '        self.tokens.floor() as u64',
    '    }',
    '',
    '    pub fn try_take(&mut self) -> bool {',
    '        if self.tokens < 1.0 {',
    '            return false;',
    '        }',
    '',
    '        self.tokens -= 1.0;',
    '        true',
    '    }',
    '}',
    '',
  ].join('\n'),
);
write('src/lib.rs', 'pub mod bucket;\n');
write(
  'src/main.rs',
  [
    'use pulse::bucket::Bucket;',
    '',
    'fn main() {',
    '    let mut bucket = Bucket::new(10.0, 5.0);',
    '    println!("pulse ready: {} tokens available", bucket.available());',
    '}',
    '',
  ].join('\n'),
);
const c2 = commit(
  'feat: add the token bucket core',
  'Introduce a small bucket that starts full and spends one token per request.\nThe main binary now uses the new library module.',
  2,
);

write(
  'src/bucket.rs',
  [
    'pub struct Bucket {',
    '    tokens: f64,',
    '    capacity: f64,',
    '    refill_per_second: f64,',
    '}',
    '',
    'impl Bucket {',
    '    pub fn new(capacity: f64, refill_per_second: f64) -> Self {',
    '        Self {',
    '            tokens: capacity,',
    '            capacity,',
    '            refill_per_second,',
    '        }',
    '    }',
    '',
    '    pub fn available(&self) -> u64 {',
    '        self.tokens.floor() as u64',
    '    }',
    '',
    '    pub fn try_take(&mut self) -> bool {',
    '        self.refill();',
    '',
    '        if self.tokens < 1.0 {',
    '            return false;',
    '        }',
    '',
    '        self.tokens -= 1.0;',
    '        true',
    '    }',
    '',
    '    fn refill(&mut self) {',
    '        self.tokens = (self.tokens + self.refill_per_second).min(self.capacity);',
    '    }',
    '}',
    '',
  ].join('\n'),
);
write(
  'tests/refill.rs',
  [
    'use pulse::bucket::Bucket;',
    '',
    '#[test]',
    'fn refills_before_checking_a_request() {',
    '    let mut bucket = Bucket::new(2.0, 1.0);',
    '',
    '    assert!(bucket.try_take());',
    '    assert!(bucket.try_take());',
    '',
    '    // The bucket starts empty, but refills before the next check.',
    '    assert!(bucket.try_take());',
    '    assert_eq!(bucket.available(), 0);',
    '}',
    '',
  ].join('\n'),
);
const c3 = commit(
  'fix: refill tokens before rejecting a request',
  'An idle bucket used to stay empty forever. Refill once before the check,\nand add a regression test that exercises the sequence.',
  3,
);

// ---------------------------------------------------------------------------
// Read the history through the very same backend the app uses, then author a
// presentation on top of it.
// ---------------------------------------------------------------------------
const info = await inspectRepo(repoDir);
const details = [];
for (const hash of [c1, c2, c3]) {
  details.push(await getCommitDetails(repoDir, hash));
}

const languageFor = (filePath) => {
  if (filePath.endsWith('.rs')) return 'rust';
  if (filePath.endsWith('.toml')) return 'toml';
  if (filePath.endsWith('.md')) return 'markdown';
  if (filePath.endsWith('.gitignore')) return 'plaintext';
  return 'plaintext';
};

function makeCommitSlide(detail, settings, index) {
  const files = detail.files.map((file) => ({
    id: `demo-file-${index}-${file.path.replace(/[^a-z0-9]+/gi, '-')}`,
    path: file.path,
    oldPath: file.oldPath,
    status: file.status,
    oldContent: file.oldContent,
    newContent: file.newContent,
    language: languageFor(file.path),
    included: settings.include.includes(file.path),
    mode: 'inherit',
  }));
  const contextFiles = (detail.contextFiles ?? []).map((file) => ({
    path: file.path,
    content: file.content ?? '',
    language: languageFor(file.path),
    ...(file.omitted ? { omitted: file.omitted } : {}),
  }));
  return {
    id: `demo-slide-commit-${index}`,
    kind: 'commit',
    startOnSpace: true,
    animation: 'none',
    headline: settings.headline,
    caption: settings.caption ?? detail.commit.body,
    commit: {
      hash: detail.hash,
      shortHash: detail.commit.shortHash,
      subject: detail.commit.subject,
      body: detail.commit.body,
      author: detail.commit.author,
      email: detail.commit.email,
      date: detail.commit.date,
      parents: detail.commit.parents,
      repoName: 'pulse',
    },
    files,
    contextFiles,
    treeBefore: detail.treeBefore,
    treeAfter: detail.treeAfter,
    omitted: detail.omitted,
    typingMode: settings.typingMode,
    typingSpeed: null,
    zoomScale: null,
    deleteSpeed: null,
    deleteMode: null,
    pauseMode: settings.pauseMode,
    focusLens: true,
  };
}

const cover = {
  id: 'demo-slide-cover',
  kind: 'text',
  startOnSpace: true,
  animation: 'slide-up',
  title: 'pulse',
  layout: 'hero',
  markdown:
    '一个小型令牌桶，如何从 `cargo new` 长成可用的模块。\n\n**一部由 Git 提交历史生成的代码微电影**',
};

const terminal = {
  id: 'demo-slide-terminal',
  kind: 'terminal',
  startOnSpace: true,
  animation: 'fade',
  title: '从两条命令开始',
  prompt: '❯',
  cwd: '~/code',
  command: 'cargo new pulse --bin',
  output: '    Creating binary (application) `pulse` package',
  commands: [
    {
      id: 'demo-terminal-cargo-new',
      command: 'cargo new pulse --bin',
      output: '    Creating binary (application) `pulse` package',
    },
    {
      id: 'demo-terminal-cd-pulse',
      command: 'cd pulse',
      output: '',
    },
  ],
  commandMode: 'typing',
  outputMode: 'lines',
  typingSpeed: 24,
  generatedTitle: 'cargo new 写好了这三个文件',
  generatedFiles: ['pulse/Cargo.toml', 'pulse/.gitignore', 'pulse/src/main.rs'].join('\n'),
};

const commit1 = makeCommitSlide(
  details[0],
  {
    include: ['src/main.rs'],
    headline: 'chore: 搭起 pulse 的骨架',
    caption: 'cargo new 已经写好了清单与入口。先让程序打印一句话，跑通最小的闭环。',
    typingMode: 'auto',
    typingSpeed: 64,
    pauseMode: 'file',
  },
  1,
);
const commit2 = makeCommitSlide(
  details[1],
  {
    include: ['src/bucket.rs', 'src/lib.rs', 'src/main.rs'],
    headline: 'feat: 加入令牌桶的核心实现',
    caption: details[1].commit.body,
    typingMode: 'auto',
    typingSpeed: 64,
    pauseMode: 'file',
  },
  2,
);
const commit3 = makeCommitSlide(
  details[2],
  {
    include: ['src/bucket.rs', 'tests/refill.rs'],
    headline: 'fix: 拒绝请求之前，先补一次令牌',
    caption: details[2].commit.body,
    typingMode: 'auto',
    typingSpeed: 62,
    pauseMode: 'function',
  },
  3,
);

const canvasTemplatesSource = fs.readFileSync(path.join(root, 'src', 'shared', 'canvasTemplates.ts'), 'utf8');
const canvasMatch = /const POINTER_ARROW = `([\s\S]*?)`;\n\nconst BLANK =/.exec(canvasTemplatesSource);
if (!canvasMatch) throw new Error('Unable to find the default Canvas template.');
const canvas = {
  id: 'demo-slide-canvas',
  kind: 'canvas',
  startOnSpace: true,
  animation: 'zoom',
  title: '',
  html: canvasMatch[1],
};

const outro = {
  id: 'demo-slide-outro',
  kind: 'text',
  startOnSpace: true,
  animation: 'slide-up',
  title: '代码的历史，也是思考的历史。',
  layout: 'content',
  markdown:
    '每一个 `git commit`，都封存了一次选择。\n\n清晰的思路，常常从简洁的公式开始：\n\n$$\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}$$\n\n把 ProgSlide 指向你的仓库，下一段被看见的过程，由你来写。',
};

const now = '2026-12-18T09:00:00.000Z';
const project = {
  version: 1,
  id: 'demo-pulse',
  title: 'Pulse：一个小型令牌桶的诞生',
  subtitle: '从 cargo new 到一次修复：把 Git 历史变成可以观看的代码故事。',
  createdAt: now,
  updatedAt: now,
  source: { repoName: 'pulse' },
  slides: [cover, terminal, commit1, commit2, commit3, canvas, outro],
  theme: 'progslide',
  appearance: 'dark',
  defaults: { typingSpeed: 10, zoomScale: 1.2, deleteSpeed: 20, deleteMode: 'block' },
  behaviorVersion: 3,
};

fs.mkdirSync(path.dirname(demoFile), { recursive: true });
fs.writeFileSync(demoFile, JSON.stringify(project, null, 2), 'utf8');
console.log(`Demo repository: ${repoDir}`);
console.log(`Demo project:    ${demoFile}`);
console.log(`Slides: ${project.slides.length}, commits: ${info.totalCommits} (${[c1, c2, c3].map((c) => c.slice(0, 7)).join(', ')})`);
console.log(`Canvas html length: ${canvas.html.length}`);
