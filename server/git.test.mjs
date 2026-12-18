import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GitError, getCommitDetails, inspectRepo } from './git.mjs';
import { createProjectStore } from './projects.mjs';

function makeRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'progslide-git-'));
  const git = (...args) =>
    execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
      cwd: dir,
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  git('init', '-b', 'main');
  git('config', 'user.name', 'ProgSlide Tester');
  git('config', 'user.email', 'tester@example.com');
  git('config', 'core.autocrlf', 'false');
  const write = (rel, content) => {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  };
  const commit = (message) => {
    git('add', '-A');
    git('commit', '-q', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  write('src/main.rs', 'fn main() {\n    println!("pulse");\n}\n');
  write('README.md', '# Pulse\n');
  write(
    'src/old.ts',
    'export const old = true;\nexport const version = 1;\nexport function label() {\n  return "token-bucket";\n}\n',
  );
  const first = commit('chore: bootstrap the project');

  write('src/bucket.rs', 'pub struct Bucket {\n    tokens: f64,\n}\n\nimpl Bucket {\n    pub fn refill(&mut self, amount: f64) {\n        self.tokens += amount;\n    }\n}\n');
  write('src/main.rs', 'mod bucket;\n\nfn main() {\n    let mut b = bucket::Bucket { tokens: 0.0 };\n    b.refill(1.0);\n    println!("pulse {}", b.tokens);\n}\n');
  fs.renameSync(path.join(dir, 'src/old.ts'), path.join(dir, 'src/renamed.ts'));
  write(
    'src/renamed.ts',
    'export const renamed = true;\nexport const version = 1;\nexport function label() {\n  return "token-bucket";\n}\n',
  );
  fs.writeFileSync(path.join(dir, 'logo.bin'), Buffer.from([0, 1, 2, 3, 0, 255]));
  write('big.txt', 'x'.repeat(170 * 1024));
  const second = commit('feat: add token bucket\n\nA tiny token bucket primitive.\nIt refills before checking a request.');

  fs.rmSync(path.join(dir, 'src/renamed.ts'));
  fs.rmSync(path.join(dir, 'logo.bin'));
  write('README.md', '# Pulse\n\nFast token buckets.\n');
  const third = commit('docs: describe the project');
  return { dir, git, first, second, third, write };
}

test('inspectRepo lists commits newest first, with bodies and branch', async () => {
  const repo = makeRepo();
  const info = await inspectRepo(repo.dir);
  assert.equal(info.name, path.basename(repo.dir));
  assert.equal(info.branch, 'main');
  assert.equal(info.head, repo.third);
  assert.equal(info.totalCommits, 3);
  assert.deepEqual(info.commits.map((c) => c.hash), [repo.third, repo.second, repo.first]);
  assert.equal(info.commits[1].subject, 'feat: add token bucket');
  assert.match(info.commits[1].body, /tiny token bucket/);
  assert.equal(info.commits[2].author, 'ProgSlide Tester');
  assert.match(info.commits[0].date, /^\d{4}-\d{2}-\d{2}T/);

  // A subdirectory also resolves to the repository root.
  const nested = await inspectRepo(path.join(repo.dir, 'src'));
  assert.equal(nested.root, info.root);
  assert.equal(nested.commits.length, 3);
});

test('getCommitDetails returns old/new content, statuses, trees and omissions', async () => {
  const repo = makeRepo();
  const before = repo.git('status', '--porcelain');
  const detail = await getCommitDetails(repo.dir, repo.second);
  assert.equal(detail.hash, repo.second);
  assert.equal(detail.parent, repo.first);
  assert.equal(detail.commit.subject, 'feat: add token bucket');
  assert.deepEqual(detail.treeBefore.sort(), ['README.md', 'src/main.rs', 'src/old.ts']);
  assert.ok(detail.treeAfter.includes('src/bucket.rs'));
  assert.ok(detail.treeAfter.includes('src/renamed.ts'));
  assert.ok(!detail.treeAfter.includes('src/old.ts'));

  const bucket = detail.files.find((f) => f.path === 'src/bucket.rs');
  assert.ok(bucket);
  assert.equal(bucket.status, 'added');
  assert.equal(bucket.oldContent, '');
  assert.match(bucket.newContent, /pub struct Bucket/);
  assert.equal(bucket.oldPath, 'src/bucket.rs');

  const renamed = detail.files.find((f) => f.path === 'src/renamed.ts');
  assert.ok(renamed);
  assert.equal(renamed.status, 'renamed');
  assert.equal(renamed.oldPath, 'src/old.ts');
  assert.match(renamed.oldContent, /old = true/);
  assert.match(renamed.newContent, /renamed = true/);

  const main = detail.files.find((f) => f.path === 'src/main.rs');
  assert.equal(main.status, 'modified');
  assert.match(main.oldContent, /println!\("pulse"\)/);
  assert.match(main.newContent, /mod bucket/);

  const reasons = Object.fromEntries(detail.omitted.map((o) => [o.path, o.reason]));
  assert.match(reasons['logo.bin'] ?? '', /二进制/);
  assert.match(reasons['big.txt'] ?? '', /过大/);
  // bucket (A), main (M), renamed (R), logo.bin (A), big.txt (A)
  assert.equal(detail.changesTotal, 5);
  assert.equal(detail.files.length, 3);
  // Unchanged snapshot files are embedded too, so every file can be browsed.
  const contextByPath = Object.fromEntries(detail.contextFiles.map((f) => [f.path, f]));
  assert.equal(contextByPath['README.md'].content, '# Pulse\n');
  assert.match(contextByPath['logo.bin'].omitted, /二进制/);
  assert.match(contextByPath['big.txt'].omitted, /过大/);
  assert.equal(contextByPath['src/bucket.rs'], undefined, 'changed files must not be duplicated as context');
  assert.equal(repo.git('status', '--porcelain'), before, 'reading must not change the working tree');
});

test('root commit has no parent and a deletion commit exposes the removed content', async () => {
  const repo = makeRepo();
  const root = await getCommitDetails(repo.dir, repo.first);
  assert.equal(root.parent, null);
  assert.deepEqual(root.treeBefore, []);
  assert.deepEqual(root.files.map((f) => f.path).sort(), ['README.md', 'src/main.rs', 'src/old.ts']);
  assert.ok(root.files.every((f) => f.status === 'added' && f.oldContent === ''));
  assert.deepEqual(root.contextFiles, []);

  const third = await getCommitDetails(repo.dir, repo.third);
  const removed = third.files.find((f) => f.path === 'src/renamed.ts');
  assert.ok(removed);
  assert.equal(removed.status, 'deleted');
  assert.equal(removed.newContent, '');
  assert.match(removed.oldContent, /renamed = true/);
  const readme = third.files.find((f) => f.path === 'README.md');
  assert.equal(readme.status, 'modified');
  assert.match(readme.newContent, /Fast token buckets/);
});

test('bad input produces readable GitError messages', async () => {
  const repo = makeRepo();
  await assert.rejects(() => inspectRepo(''), (err) => err instanceof GitError && /输入/.test(err.message));
  await assert.rejects(() => inspectRepo(path.join(repo.dir, 'does-not-exist')), (err) => err instanceof GitError && /找不到/.test(err.message));
  await assert.rejects(() => getCommitDetails(repo.dir, 'not-a-hash'), (err) => err instanceof GitError && err.status === 400);
  await assert.rejects(() => getCommitDetails(repo.dir, 'deadbeefdeadbeef'), (err) => err instanceof GitError && err.status === 404);
  const notRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'progslide-notgit-'));
  await assert.rejects(() => inspectRepo(notRepo), (err) => err instanceof GitError && /不是 Git 仓库|不在 Git 仓库/.test(err.message));
});

test('project store round-trips, lists summaries and rejects unsafe ids', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'progslide-store-'));
  const store = createProjectStore(dir);
  assert.deepEqual(await store.list(), []);
  const project = {
    version: 1,
    id: 'demo-test',
    title: 'Demo Project',
    subtitle: 'A story',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    source: { repoName: 'pulse' },
    slides: [{ id: 's1', kind: 'text', animation: 'fade', title: 'Hi', markdown: 'Hello', layout: 'content' }],
  };
  const saved = await store.put(project.id, project);
  assert.match(saved.updatedAt, /^\d{4}-/);
  assert.notEqual(saved.updatedAt, project.updatedAt);
  const got = await store.get(project.id);
  assert.equal(got.title, 'Demo Project');
  assert.equal(got.slides.length, 1);
  const list = await store.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].slideCount, 1);
  assert.equal(list[0].repoName, 'pulse');
  const updated = await store.put(project.id, { ...got, title: 'Renamed' });
  assert.equal(updated.title, 'Renamed');
  assert.equal((await store.get(project.id)).title, 'Renamed');
  await assert.rejects(() => store.get('../oops'), (err) => err.status === 400);
  await store.remove(project.id);
  await assert.rejects(() => store.get(project.id), (err) => err.status === 404);
});
