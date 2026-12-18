import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCommitDetails } from '../server/git.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoDir = path.join(root, 'demo', 'long-jump-source');
const demoFile = path.join(root, 'demo', 'long-jump-project.json');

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

function commit(message, body, date) {
  git(['add', '-A']);
  git(['commit', '-q', '-m', message, '-m', body], {
    GIT_AUTHOR_DATE: date,
    GIT_COMMITTER_DATE: date,
  });
  return git(['rev-parse', 'HEAD']);
}

function walkthrough(final) {
  return Array.from({ length: 72 }, (_, index) => {
    const line = index + 1;
    const num = String(line).padStart(2, '0');
    if (line === 1) {
      return `pub const JOURNEY_START: &str = "${final ? 'line 01 · 出发' : 'line 01'}";`;
    }
    if (line === 60) {
      return `pub const JOURNEY_MILESTONE: &str = "${final ? 'line 60 · 里程碑' : 'line 60'}";`;
    }
    return `pub const STOP_${num}: u32 = ${line};`;
  }).join('\n');
}

fs.rmSync(repoDir, { recursive: true, force: true });
fs.mkdirSync(repoDir, { recursive: true });
git(['init', '-q', '-b', 'main']);
git(['config', 'user.name', 'Journey Tester']);
git(['config', 'user.email', 'journey@example.com']);
git(['config', 'core.autocrlf', 'false']);
const relativeFile = 'src/walkthrough.rs';
write(relativeFile, `${walkthrough(false)}\n`);
const first = commit(
  'chore: seed a 72-line walkthrough',
  'A quiet file with one change at line 1 and another at line 60.',
  '2026-11-05T10:30:00+08:00',
);
write(relativeFile, `${walkthrough(true)}\n`);
const second = commit(
  'feat: start at line 1 and arrive at line 60',
  'A long-distance camera move with two tiny edits: line 1 opens the trip,\nline 60 marks the milestone. The viewport travels before typing starts.',
  '2026-11-06T10:32:00+08:00',
);

const detail = await getCommitDetails(repoDir, second);
const files = detail.files.map((file) => ({
  id: `long-jump-file-${file.path.replace(/[^a-z0-9]+/gi, '-')}`,
  path: file.path,
  oldPath: file.oldPath,
  status: file.status,
  oldContent: file.oldContent,
  newContent: file.newContent,
  language: 'rust',
  included: true,
  mode: 'inherit',
}));
const contextFiles = (detail.contextFiles ?? []).map((file) => ({
  path: file.path,
  content: file.content ?? '',
  language: 'rust',
  ...(file.omitted ? { omitted: file.omitted } : {}),
}));

const slide = {
  id: 'demo-slide-long-jump',
  kind: 'commit',
  startOnSpace: true,
  animation: 'none',
  headline: '镜头先到，代码再开始',
  caption: '第 1 行 → 第 60 行：视角平滑跨越长文件，等镜头固定后才开始输入。',
  commit: {
    hash: detail.hash,
    shortHash: detail.commit.shortHash,
    subject: detail.commit.subject,
    body: detail.commit.body,
    author: detail.commit.author,
    email: detail.commit.email,
    date: detail.commit.date,
    parents: detail.commit.parents,
    repoName: 'long-jump-walkthrough',
  },
  files,
  contextFiles,
  treeBefore: detail.treeBefore,
  treeAfter: detail.treeAfter,
  omitted: detail.omitted,
  typingMode: 'auto',
  typingSpeed: 60,
  zoomScale: null,
  deleteSpeed: null,
  deleteMode: null,
  pauseMode: 'hunk',
  focusLens: true,
};

const project = {
  version: 1,
  id: 'demo-long-jump',
  title: '长距离滚动演示：第 1 行 → 第 60 行',
  subtitle: '先平滑移动镜头，固定好画面，再开始输入代码。',
  createdAt: '2026-12-18T09:30:00.000Z',
  updatedAt: '2026-12-18T09:30:00.000Z',
  source: { repoName: 'long-jump-walkthrough' },
  slides: [slide],
  theme: 'progslide',
  appearance: 'dark',
  defaults: { typingSpeed: 10, zoomScale: 1.2, deleteSpeed: 20, deleteMode: 'block' },
  behaviorVersion: 3,
};

fs.writeFileSync(demoFile, JSON.stringify(project, null, 2), 'utf8');
console.log(`Long-jump repository: ${repoDir}`);
console.log(`Long-jump project:    ${demoFile}`);
console.log(`Commits: ${first.slice(0, 7)} → ${second.slice(0, 7)}; changed lines: 1 and 60 of 72`);
