import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BROWSER_CANDIDATES = [
  process.env.PROGSLIDE_E2E_BROWSER,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const SYSTEM_BROWSER = BROWSER_CANDIDATES.find((candidate) => fs.existsSync(candidate));
const OUT = path.join(ROOT, 'test-results', 'e2e');
const DATA = path.join(ROOT, 'test-results', 'e2e-data');
const LIFECYCLE_REPO = path.join(ROOT, 'test-results', 'e2e-lifecycle-source');
const SCROLL_REPO = path.join(ROOT, 'test-results', 'e2e-scroll-source');
const EXAMPLE_HUNK_REPO = path.join(ROOT, 'test-results', 'e2e-example-hunk-source');
const SMART_REPO = path.join(ROOT, 'test-results', 'e2e-smart-edit-source');
const PORT = 8899;
const BASE = `http://127.0.0.1:${PORT}`;

fs.rmSync(OUT, { recursive: true, force: true });
fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

function makeLifecycleRepo() {
  fs.rmSync(LIFECYCLE_REPO, { recursive: true, force: true });
  fs.mkdirSync(path.join(LIFECYCLE_REPO, 'src'), { recursive: true });
  const git = (...args) =>
    execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
      cwd: LIFECYCLE_REPO,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    }).trim();
  const write = (rel, content) => fs.writeFileSync(path.join(LIFECYCLE_REPO, rel), content, 'utf8');
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Lifecycle Tester');
  git('config', 'user.email', 'lifecycle@example.com');
  git('config', 'core.autocrlf', 'false');
  write('src/keep.ts', 'export function keep(value: number) {\n  return value + 1;\n}\n');
  write('src/oldname.md', '# Old name\n\nMove me.\n');
  write('src/remove.py', 'def old():\n    return 1\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'chore: prepare files');
  write('src/added.ts', 'export const added = true;\n');
  write('src/keep.ts', 'export function keep(value: number) {\n  return value + 2;\n}\n');
  fs.renameSync(path.join(LIFECYCLE_REPO, 'src/oldname.md'), path.join(LIFECYCLE_REPO, 'src/renamed.md'));
  fs.rmSync(path.join(LIFECYCLE_REPO, 'src/remove.py'));
  git('add', '-A');
  git('commit', '-q', '-m', 'feat: create, rename and remove files');
}

makeLifecycleRepo();

function makeScrollRepo() {
  fs.rmSync(SCROLL_REPO, { recursive: true, force: true });
  fs.mkdirSync(path.join(SCROLL_REPO, 'src'), { recursive: true });
  const git = (...args) =>
    execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
      cwd: SCROLL_REPO,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Scroll Tester');
  git('config', 'user.email', 'scroll@example.com');
  git('config', 'core.autocrlf', 'false');
  const base = Array.from({ length: 96 }, (_, i) => `export const row${String(i + 1).padStart(3, '0')} = ${i + 1};`);
  fs.writeFileSync(path.join(SCROLL_REPO, 'src', 'long.ts'), `${base.join('\n')}\n`, 'utf8');
  // Unchanged context files make both the explorer and tab strip scroll. They
  // must remain visible on every slide while the changed file is playing.
  fs.mkdirSync(path.join(SCROLL_REPO, 'notes'), { recursive: true });
  for (let i = 1; i <= 24; i++) {
    fs.writeFileSync(
      path.join(SCROLL_REPO, 'notes', `file-${String(i).padStart(2, '0')}.txt`),
      `Context note ${i}. This file is not changed by the second commit.\n`,
      'utf8',
    );
  }
  git('add', '-A');
  git('commit', '-q', '-m', 'chore: seed a long file');
  const next = base.slice();
  next[7] = 'export const row008 = "first hunk changed";';
  next[8] = 'export const row009 = "second line of first hunk";';
  next[74] = 'export const row075 = "second hunk changed";';
  next[75] = 'export const row076 = "second hunk extra line";';
  fs.writeFileSync(path.join(SCROLL_REPO, 'src', 'long.ts'), `${next.join('\n')}\n`, 'utf8');
  git('add', '-A');
  git('commit', '-q', '-m', 'feat: change two distant hunks in a long file');
}

makeScrollRepo();

function makeExampleHunkRepo() {
  fs.rmSync(EXAMPLE_HUNK_REPO, { recursive: true, force: true });
  fs.mkdirSync(path.join(EXAMPLE_HUNK_REPO, 'src'), { recursive: true });
  const git = (...args) =>
    execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
      cwd: EXAMPLE_HUNK_REPO,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Hunk Tester');
  git('config', 'user.email', 'hunk@example.com');
  git('config', 'core.autocrlf', 'false');
  const lib = path.join(EXAMPLE_HUNK_REPO, 'src', 'lib.rs');
  const first = ['pub fn test() {', '  println!("Hello, test!");', '}', ''].join('\n');
  fs.writeFileSync(lib, first, 'utf8');
  git('add', '-A');
  git('commit', '-q', '-m', 'feat: add the first function');
  const second =
    first +
    '\n' +
    ['pub fn another_hunk() {', '  println!("This is another hunk of code.");', '}', ''].join('\n');
  fs.writeFileSync(lib, second, 'utf8');
  git('add', '-A');
  git('commit', '-q', '-m', 'feat: append a second function');
}

makeExampleHunkRepo();

function makeSmartRepo() {
  fs.rmSync(SMART_REPO, { recursive: true, force: true });
  fs.mkdirSync(path.join(SMART_REPO, 'src'), { recursive: true });
  const git = (...args) =>
    execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
      cwd: SMART_REPO,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Edit Tester');
  git('config', 'user.email', 'edit@example.com');
  git('config', 'core.autocrlf', 'false');
  const filePath = path.join(SMART_REPO, 'src', 'demo.txt');
  fs.writeFileSync(
    filePath,
    'word\ncontext one\ncontext two\ncontext three\n    const value = oldCall(alpha);\n    return value;\ncontext four\nremove me\ntail\n',
    'utf8',
  );
  git('add', '-A');
  git('commit', '-q', '-m', 'chore: seed edit fixture');
  fs.writeFileSync(
    filePath,
    'world\ncontext one\ncontext two\ncontext three\n    const value = newCall(alpha);\n    if (value > 0) {\n        return value;\n    }\ncontext four\ntail\n',
    'utf8',
  );
  git('add', '-A');
  git('commit', '-q', '-m', 'feat: fix a word and remove a line');
}

makeSmartRepo();

function startServer() {
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), PROGSLIDE_DATA_DIR: DATA },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let log = '';
  child.stdout.on('data', (d) => { log += String(d); });
  child.stderr.on('data', (d) => { log += String(d); });
  return { child, getLog: () => log };
}

async function waitForServer() {
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error('E2E server did not start');
}

const server = startServer();
let browser;
let offlineContext;
let page;
const errors = [];
const externalRequests = [];

async function waitSaved(p) {
  await p.waitForTimeout(160);
  await p.waitForFunction(() => document.querySelector('.save-status')?.classList.contains('status-saved'), null, { timeout: 10000 });
}

async function openGlobalSettings(p) {
  const dialog = p.locator('.global-settings-dialog');
  if (await dialog.count()) return dialog;
  await p.locator('.btn-global-settings').click();
  await p.waitForSelector('.global-settings-dialog');
  return dialog;
}

async function closeGlobalSettings(p) {
  const dialog = p.locator('.global-settings-dialog');
  if (!(await dialog.count())) return;
  await dialog.locator('.global-settings-foot .btn-primary').click();
  await p.waitForSelector('.global-settings-dialog', { state: 'detached' });
}

async function setRangeInput(locator, value) {
  await locator.evaluate((el, v) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, String(v));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

/** Press Space at every preview gate until the browser-side condition is true. */
async function advancePreviewUntil(p, predicate, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  const gatesPressed = [];
  while (Date.now() < deadline) {
    if (await p.evaluate(predicate)) return gatesPressed;
    if ((await p.locator('.preview-transport.is-waiting').count()) > 0) {
      gatesPressed.push((await p.locator('.preview-step-label').innerText()).trim());
      await p.keyboard.press('Space');
      await p.waitForTimeout(90);
    } else {
      await p.waitForTimeout(45);
    }
  }
  throw new Error('Timed out advancing preview gates');
}

async function slideCountText(p) {
  const text = await p.locator('.deck-top-count').innerText();
  return Number(text.trim().split(/\s+/)[0]);
}

async function goToDeckSlide(p, target) {
  for (let i = 0; i < 30; i++) {
    if ((await slideCountText(p)) === target) return;
    await p.keyboard.press('ArrowRight');
    await p.waitForTimeout(110);
  }
  throw new Error(`could not navigate deck to slide ${target}`);
}

try {
  await waitForServer();
  browser = await chromium.launch({
    ...(SYSTEM_BROWSER ? { executablePath: SYSTEM_BROWSER } : {}),
    headless: true,
    args: ['--no-sandbox'],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  page = await context.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

  // -------------------------------------------------------------------------
  // 1. Hub, first-run state, opening the built-in demo
  // -------------------------------------------------------------------------
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  assert.equal(await page.locator('.project-card').count(), 0);
  assert.match(await page.locator('.hub-hero-copy h1').innerText(), /有迹可循/);
  assert.equal(await page.getByRole('button', { name: /从一张空白幻灯片开始/ }).count(), 1);
  await page.screenshot({ path: path.join(OUT, '01-hub.png'), fullPage: true });
  await page.getByRole('button', { name: /打开内置示例/ }).click();
  await page.waitForSelector('.editor-root', { timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll('.story-item').length === 7);
  assert.match(await page.locator('.project-title-input').inputValue(), /Pulse/);
  await page.waitForTimeout(350);
  console.log('✓ hub + demo opened');

  // -------------------------------------------------------------------------
  // 1b. One global settings dialog owns every project-wide setting. The
  //     per-slide Inspector must not repeat those panels on every PPT page.
  assert.equal(
    await page.locator('.inspector .theme-panel, .inspector .fonts-panel, .inspector .footer-brand-panel, .inspector .defaults-panel').count(),
    0,
    'project-wide settings should not be repeated inside the per-slide Inspector',
  );
  assert.match(await page.locator('.btn-global-settings').innerText(), /全局设置[\s\S]*10 字\/秒[\s\S]*120%/);
  await openGlobalSettings(page);
  assert.equal(await page.locator('.global-settings-dialog .theme-panel').count(), 1, 'global dialog contains theme settings');
  assert.equal(await page.locator('.global-settings-dialog .defaults-panel').count(), 1, 'global dialog contains animation defaults');
  assert.equal(await page.locator('.global-settings-dialog .fonts-panel').count(), 1, 'global dialog contains font settings');
  assert.equal(await page.locator('.global-settings-dialog .footer-brand-panel').count(), 1, 'global dialog contains four-corner settings');
  assert.equal(await page.getByLabel('全局打字速度').inputValue(), '10');
  assert.equal(await page.getByLabel('全局打字速度').getAttribute('min'), '5');
  assert.equal(await page.getByLabel('全局打字速度').getAttribute('max'), '60');
  assert.equal(await page.getByLabel('全局放大比例').inputValue(), '120');
  assert.equal(await page.getByLabel('全局删除速度').inputValue(), '20');
  assert.match(
    await page.locator('.global-settings-dialog .segmented[aria-label="全局删除方式"] button.is-active').innerText(),
    /整块删除/,
  );
  await page.waitForTimeout(320);
  await page.screenshot({ path: path.join(OUT, '02-animation-settings.png') });
  // Speed the E2E run up through the real unified control; default was verified above.
  await setRangeInput(page.getByLabel('全局打字速度'), 60);
  await page.waitForTimeout(320);
  assert.match(await page.locator('.btn-global-settings').innerText(), /60 字\/秒[\s\S]*120%/);
  assert.equal(await page.getByLabel('全局打字速度').inputValue(), '60');
  assert.equal(await page.getByLabel('全局删除速度').inputValue(), '20');
  assert.match(
    await page.locator('.global-settings-dialog .segmented[aria-label="全局删除方式"] button.is-active').innerText(),
    /整块删除/,
  );
  await closeGlobalSettings(page);
  await page.waitForTimeout(200);
  assert.equal(await page.locator('.global-settings-dialog').count(), 0, 'the global settings dialog can be closed after editing');
  await openGlobalSettings(page);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.global-settings-dialog', { state: 'detached' });
  await openGlobalSettings(page);
  await page.locator('.global-settings-dialog .modal-close').click();
  await page.waitForSelector('.global-settings-dialog', { state: 'detached' });
  await openGlobalSettings(page);
  await page.locator('.global-settings-backdrop').click({ position: { x: 4, y: 4 } });
  await page.waitForSelector('.global-settings-dialog', { state: 'detached' });
  console.log('✓ global settings dialog: topbar entry, no repeated global panels in Inspector, defaults and unified speed');

  // -------------------------------------------------------------------------
  // 2. Commit slide: file tree, tabs, static diff, typewriter preview
  // -------------------------------------------------------------------------
  const items = page.locator('.story-item');
  await items.nth(3).click();
  await page.waitForSelector('.editor-stage-frame .code-line');
  assert.equal(await page.locator('.editor-stage-frame .code-line').count(), 28);
  assert.match(await page.locator('.file-tab.is-active').innerText(), /bucket\.rs/);
  assert.deepEqual(await page.locator('.editor-stage-frame .file-tab .tab-name').allInnerTexts(), [
    'bucket.rs',
    'lib.rs',
    'main.rs',
  ]);
  assert.equal(await page.locator('.explorer .file-leaf').count(), 6, 'the explorer still lists every snapshot file');
  assert.equal(await page.locator('.file-tab.tab-context, .file-tab.tab-extra').count(), 0, 'right tabs contain only animated files');
  await page.screenshot({ path: path.join(OUT, '02-editor-commit.png') });

  // Unchanged/context files stay visible in the left explorer but never become
  // tabs or replace the animated code view.
  const gitignoreLeaf = page.locator('.explorer .file-leaf').filter({ hasText: '.gitignore' });
  assert.equal(await gitignoreLeaf.count(), 1);
  assert.equal(await gitignoreLeaf.evaluate((el) => el.style.cursor), 'default', 'non-animated tree rows are not opened as code tabs');
  await gitignoreLeaf.click();
  await page.waitForTimeout(180);
  assert.match(await page.locator('.editor-stage-frame .file-tab.is-active').innerText(), /bucket\.rs/);
  assert.match(await page.locator('.explorer .file-leaf.is-active').innerText(), /bucket\.rs/);
  assert.equal(await page.locator('.file-tab.tab-context, .file-tab.tab-extra').count(), 0);
  await page.screenshot({ path: path.join(OUT, '02b-all-files-context.png') });

  // Clicking a file in the tree selects it and resets the code view to that file.
  await page.locator('.explorer .file-leaf').filter({ hasText: 'main.rs' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.editor-stage-frame .code-line').length === 6);
  assert.match(await page.locator('.file-tab.is-active').innerText(), /main\.rs/);
  assert.match(await page.locator('.editor-stage-frame .code-line').first().innerText(), /use pulse::bucket::Bucket;/);
  await page.locator('.file-tab').filter({ hasText: 'bucket.rs' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.editor-stage-frame .code-line').length === 28);

  // Commit details can be partly hidden, fully hidden, or extended with custom text.
  const metaSection = page.locator('.commit-details-section');
  assert.match(await page.locator('.editor-stage-frame .commit-meta').innerText(), /林默[\s\S]*2026[\s\S]*个文件[\s\S]*断点/);
  assert.equal(await page.locator('.editor-stage-frame .commit-hash').count(), 1);
  await page.getByLabel('显示日期').uncheck();
  await page.getByLabel('显示文件数量').uncheck();
  await page.getByLabel('提交详情自定义内容').fill('讲解重点：补充令牌顺序');
  await page.waitForTimeout(220);
  const partialMeta = await page.locator('.editor-stage-frame .commit-meta').innerText();
  assert.match(partialMeta, /林默/);
  assert.ok(!partialMeta.includes('2026'), 'date should be hidden when its toggle is off');
  assert.ok(!/\d+\s*个文件/.test(partialMeta), 'file count should be hidden when its toggle is off');
  assert.match(partialMeta, /讲解重点：补充令牌顺序/);
  assert.equal(await page.locator('.editor-stage-frame .commit-hash').count(), 1);
  await page.screenshot({ path: path.join(OUT, '02c-commit-meta-custom.png') });
  // Apply this page's commit-details display settings to every commit slide.
  await metaSection.getByRole('button', { name: '应用到全部' }).click();
  await items.nth(2).click();
  await page.waitForSelector('.editor-stage-frame .commit-meta');
  const appliedFirstCommit = await page.locator('.editor-stage-frame .commit-meta').innerText();
  assert.match(appliedFirstCommit, /讲解重点：补充令牌顺序/);
  assert.ok(!appliedFirstCommit.includes('2026'), 'applied date toggle should hide the date on the first commit');
  assert.ok(!/\d+\s*个文件/.test(appliedFirstCommit), 'applied file-count toggle should hide the count on the first commit');
  assert.equal(await page.getByLabel('显示日期').isChecked(), false);
  assert.equal(await page.getByLabel('显示文件数量').isChecked(), false);
  assert.equal(await page.getByLabel('提交详情自定义内容').inputValue(), '讲解重点：补充令牌顺序');
  await items.nth(4).click();
  await page.waitForSelector('.editor-stage-frame .commit-meta');
  assert.match(await page.locator('.editor-stage-frame .commit-meta').innerText(), /讲解重点：补充令牌顺序/);
  assert.equal(await page.getByLabel('显示日期').isChecked(), false, 'applied settings should reach the third commit slide too');
  await items.nth(3).click();
  await page.waitForFunction(() => document.querySelectorAll('.editor-stage-frame .code-line').length === 28);
  assert.equal(await page.getByLabel('提交详情自定义内容').inputValue(), '讲解重点：补充令牌顺序');
  await metaSection.getByRole('button', { name: '全部隐藏' }).click();
  await page.waitForFunction(() => !document.querySelector('.editor-stage-frame .commit-meta') && !document.querySelector('.editor-stage-frame .commit-hash'));
  assert.equal(await page.getByLabel('提交详情自定义内容').inputValue(), '');
  assert.match(await page.locator('.editor-stage-frame .commit-counter').innerText(), /04\s*\/\s*07/);
  await metaSection.getByRole('button', { name: '全部显示' }).click();
  await page.waitForSelector('.editor-stage-frame .commit-meta');
  assert.equal(await page.locator('.editor-stage-frame .commit-hash').count(), 1);
  assert.match(await page.locator('.editor-stage-frame .commit-meta').innerText(), /林默[\s\S]*2026[\s\S]*个文件[\s\S]*断点/);
  await metaSection.getByRole('button', { name: '应用到全部' }).click();
  await page.waitForTimeout(160);
  console.log('✓ commit details: default full row, partial toggles + custom text, apply-to-all commit slides, hide-all, and restore-all');

  // Commit top-right corner: default hash + page, hash-only, custom content
  // with hash/page tokens and safe HTML, or completely hidden.
  const commitCorner = page.locator('.editor-stage-frame .commit-top-right');
  const commitHash = page.locator('.editor-stage-frame .commit-hash');
  const commitCounter = page.locator('.editor-stage-frame .commit-counter');
  const cornerModeButtons = page.locator('.inspector .segmented[aria-label="提交页右上角显示方式"] button');
  const originalHash = await commitHash.innerText();
  assert.match(originalHash, /^#[0-9a-f]+$/);
  assert.equal((await commitCounter.innerText()).trim(), '04 / 07');
  assert.equal(await commitCorner.locator('.commit-hash').count(), 1);
  await cornerModeButtons.filter({ hasText: '仅哈希' }).click();
  await page.waitForTimeout(180);
  assert.equal(await commitHash.innerText(), originalHash, 'hash-only keeps the short hash pill');
  assert.equal(await commitCounter.count(), 0, 'hash-only hides the page number');
  await cornerModeButtons.filter({ hasText: '自定义' }).click();
  await page.waitForTimeout(180);
  const cornerInput = page.getByLabel('提交页右上角自定义内容');
  assert.equal(await cornerInput.inputValue(), '{hash} · {page:2} / {total:2}');
  assert.equal((await page.locator('.editor-stage-frame .commit-corner-custom').innerText()).trim(), `${originalHash.slice(1)} · 04 / 07`);
  await cornerInput.fill('<span style="color:#69dbe8">{hash}</span> · {page:2}/{total:2}');
  await page.waitForTimeout(180);
  assert.equal((await page.locator('.editor-stage-frame .commit-corner-custom').innerText()).trim(), `${originalHash.slice(1)} · 04/07`);
  const cornerColor = await page.locator('.editor-stage-frame .commit-corner-custom span').evaluate((el) => getComputedStyle(el).color);
  assert.equal(cornerColor, 'rgb(105, 219, 232)', 'commit corner custom HTML style should apply');
  await page.screenshot({ path: path.join(OUT, '02g-commit-corner.png') });
  await cornerInput.fill('{fullHash}');
  await page.waitForTimeout(180);
  assert.match((await page.locator('.editor-stage-frame .commit-corner-custom').innerText()).trim(), /^[0-9a-f]{40}$/);
  await cornerInput.fill('');
  await page.waitForTimeout(180);
  assert.equal(await page.locator('.editor-stage-frame .commit-corner-custom').count(), 0, 'empty custom corner content hides the right side');
  assert.equal((await commitCorner.innerText()).trim(), '');
  await cornerModeButtons.filter({ hasText: '不显示' }).click();
  await page.waitForTimeout(180);
  assert.equal(await page.locator('.editor-stage-frame .commit-hash').count(), 0);
  assert.equal(await page.locator('.editor-stage-frame .commit-counter').count(), 0);
  assert.equal(await page.locator('.editor-stage-frame .commit-corner-custom').count(), 0);
  assert.equal((await commitCorner.innerText()).trim(), '');
  await cornerModeButtons.filter({ hasText: '默认' }).click();
  await page.waitForTimeout(180);
  assert.equal(await page.locator('.editor-stage-frame .commit-hash').count(), 1);
  assert.equal((await page.locator('.editor-stage-frame .commit-counter').innerText()).trim(), '04 / 07');
  // Global top-left/top-right text replaces the built-in commit chrome when
  // filled, and supports hash/repo/page tokens; clearing restores the defaults.
  const commitRepoName = await page.locator('.editor-stage-frame .commit-repo').innerText();
  await openGlobalSettings(page);
  const globalTopLeftInput = page.getByLabel('左上角文字');
  const globalTopRightInput = page.getByLabel('右上角文字');
  await globalTopLeftInput.fill('GLOBAL LEFT · {repo}');
  await globalTopRightInput.fill('GLOBAL RIGHT · {hash} · {page}/{total}');
  await page.waitForTimeout(180);
  assert.equal(await page.locator('.editor-stage-frame .commit-crumb').count(), 0);
  assert.equal(await page.locator('.editor-stage-frame .commit-top-right').count(), 0);
  assert.equal((await page.locator('.editor-stage-frame .ps-corner-top-left').innerText()).trim(), `GLOBAL LEFT · ${commitRepoName}`);
  assert.equal((await page.locator('.editor-stage-frame .ps-corner-top-right').innerText()).trim(), `GLOBAL RIGHT · ${originalHash.slice(1)} · 4/7`);
  await globalTopLeftInput.fill('');
  await globalTopRightInput.fill('');
  await page.waitForTimeout(180);
  assert.equal(await page.locator('.editor-stage-frame .commit-crumb').count(), 1);
  assert.equal(await page.locator('.editor-stage-frame .commit-top-right').count(), 1);
  assert.equal(await page.locator('.editor-stage-frame .ps-corner').count(), 0);
  await closeGlobalSettings(page);
  console.log('✓ commit top-right corner: default, hash only, custom hash/page tokens + HTML styling, empty and hidden');

  // Project fonts: custom UI and code families apply to the slide preview; reset restores built-ins.
  await openGlobalSettings(page);
  const codeFontInput = page.getByLabel('自定义代码字体');
  const uiFontInput = page.getByLabel('自定义正文字体');
  assert.equal(await codeFontInput.getAttribute('placeholder'), 'JetBrains Mono（默认）');
  await uiFontInput.fill('Inter');
  await codeFontInput.fill('Fira Code');
  await page.waitForTimeout(260);
  const customFontStyle = await page.evaluate(() => {
    const stage = document.querySelector('.editor-stage-frame .ps-slide');
    const code = document.querySelector('.editor-stage-frame .code-text');
    if (!stage || !code) return null;
    return {
      ui: getComputedStyle(stage).fontFamily,
      code: getComputedStyle(code).fontFamily,
      uiVar: stage.style.getPropertyValue('--font-ui'),
      codeVar: stage.style.getPropertyValue('--font-mono'),
    };
  });
  assert.match(customFontStyle?.ui ?? '', /Inter/);
  assert.match(customFontStyle?.code ?? '', /Fira Code/);
  assert.match(customFontStyle?.uiVar ?? '', /Inter/);
  assert.match(customFontStyle?.codeVar ?? '', /Fira Code/);
  await closeGlobalSettings(page);
  await page.waitForTimeout(160);
  await page.screenshot({ path: path.join(OUT, '02d-custom-fonts.png') });
  // The same project-level code font follows to other slide kinds.
  await items.nth(1).click();
  await page.waitForSelector('.editor-stage-frame .terminal-typed');
  const terminalFont = await page.locator('.editor-stage-frame .terminal-typed').evaluate((el) => getComputedStyle(el).fontFamily);
  assert.match(terminalFont, /Fira Code/, 'global code font should also apply to the terminal slide');
  await items.nth(3).click();
  await page.waitForFunction(() => document.querySelectorAll('.editor-stage-frame .code-line').length === 28);
  await page.waitForTimeout(160);
  // Project font-size baselines: code, UI chrome (file tree/tabs) and
  // Markdown each scale from their own base while headings stay proportional.
  await openGlobalSettings(page);
  const codeSizeControl = page.getByLabel('项目代码字号');
  const uiSizeControl = page.getByLabel('项目UI字号');
  const markdownSizeControl = page.getByLabel('项目Markdown基准字号');
  assert.equal(await codeSizeControl.inputValue(), '13.5');
  assert.equal(await uiSizeControl.inputValue(), '12');
  assert.equal(await markdownSizeControl.inputValue(), '23');
  await setRangeInput(codeSizeControl, 18);
  await setRangeInput(uiSizeControl, 15);
  await setRangeInput(markdownSizeControl, 30);
  await page.waitForTimeout(260);
  await closeGlobalSettings(page);
  await page.waitForTimeout(120);
  const sizedChrome = await page.evaluate(() => {
    const row = document.querySelector('.editor-stage-frame .code-line:not(.in-focus-hunk)');
    const tab = document.querySelector('.editor-stage-frame .tab-name');
    const fileRow = document.querySelector('.editor-stage-frame .file-row');
    const tabs = document.querySelector('.editor-stage-frame .file-tabs');
    const code = row ? getComputedStyle(row) : null;
    return {
      codeSize: code?.fontSize ?? '',
      codeLineHeight: code?.lineHeight ?? '',
      tabSize: tab ? getComputedStyle(tab).fontSize : '',
      fileRowSize: fileRow ? getComputedStyle(fileRow).fontSize : '',
      tabsHeight: tabs ? getComputedStyle(tabs).height : '',
    };
  });
  assert.equal(sizedChrome.codeSize, '18px');
  assert.equal(sizedChrome.codeLineHeight, '32px');
  assert.equal(sizedChrome.tabSize, '13.75px');
  assert.equal(sizedChrome.fileRowSize, '15px');
  assert.equal(sizedChrome.tabsHeight, '55px');
  await items.nth(6).click();
  await page.waitForSelector('.editor-stage-frame .content-markdown');
  const markdownInput = page.getByLabel('Markdown 正文');
  const originalOutroMarkdown = await markdownInput.inputValue();
  await markdownInput.fill('# 大标题\n\n正文段落\n\n## 小标题\n\n另一段正文');
  await page.waitForSelector('.editor-stage-frame .md-h1');
  const sizedMarkdown = await page.evaluate(() => {
    const read = (selector) => {
      const el = document.querySelector(selector);
      return el ? getComputedStyle(el).fontSize : '';
    };
    return {
      body: read('.editor-stage-frame .content-markdown'),
      slideTitle: read('.editor-stage-frame .content-title'),
      h1: read('.editor-stage-frame .md-h1'),
      h2: read('.editor-stage-frame .md-h2'),
      paragraph: read('.editor-stage-frame .md-p'),
    };
  });
  assert.equal(sizedMarkdown.body, '30px');
  assert.ok(Math.abs(parseFloat(sizedMarkdown.slideTitle) - (55 * 30) / 23) < 0.2, `slide title should scale from markdown base: ${sizedMarkdown.slideTitle}`);
  assert.equal(sizedMarkdown.h1, '45px');
  assert.equal(sizedMarkdown.h2, '37.5px');
  assert.equal(sizedMarkdown.paragraph, '30px');
  await markdownInput.fill(originalOutroMarkdown);
  await page.waitForTimeout(160);
  await items.nth(0).click();
  await page.waitForSelector('.editor-stage-frame .hero-markdown');
  const sizedHero = await page.evaluate(() => {
    const markdown = document.querySelector('.editor-stage-frame .hero-markdown');
    const title = document.querySelector('.editor-stage-frame .hero-title');
    return {
      body: markdown ? getComputedStyle(markdown).fontSize : '',
      title: title ? getComputedStyle(title).fontSize : '',
    };
  });
  assert.ok(Math.abs(parseFloat(sizedHero.body) - (26 * 30) / 23) < 0.2, `hero markdown should scale: ${sizedHero.body}`);
  assert.ok(Math.abs(parseFloat(sizedHero.title) - (76 * 30) / 23) < 0.3, `hero title should scale: ${sizedHero.title}`);
  await items.nth(3).click();
  await page.waitForFunction(() => document.querySelectorAll('.editor-stage-frame .code-line').length === 28);
  await page.waitForTimeout(160);
  await openGlobalSettings(page);
  await page.locator('.fonts-panel').getByRole('button', { name: '恢复默认' }).click();
  await page.waitForTimeout(260);
  assert.equal(await codeFontInput.inputValue(), '');
  assert.equal(await uiFontInput.inputValue(), '');
  assert.equal(await codeSizeControl.inputValue(), '13.5');
  assert.equal(await uiSizeControl.inputValue(), '12');
  assert.equal(await markdownSizeControl.inputValue(), '23');
  await closeGlobalSettings(page);
  await page.waitForTimeout(160);
  const resetFontStyle = await page.locator('.editor-stage-frame .code-text').first().evaluate((el) => getComputedStyle(el).fontFamily);
  assert.match(resetFontStyle, /JetBrains Mono/);
  const resetFontSize = await page.locator('.editor-stage-frame .code-line:not(.in-focus-hunk)').first().evaluate((el) => getComputedStyle(el).fontSize);
  assert.equal(resetFontSize, '13.5px');
  console.log('✓ custom body/code fonts and code/UI/Markdown size baselines apply globally and reset to defaults');

  // Project-level footer text: replaces the hard-coded {PROGSLIDE label on every
  // non-Canvas slide, supports a custom glyph or plain text, can be hidden, and resets.
  await openGlobalSettings(page);
  const footerInput = page.getByLabel('左下角页脚文字');
  const footerBrand = page.locator('.editor-stage-frame .ps-footer-brand');
  assert.equal(await footerInput.inputValue(), '{PROGSLIDE');
  assert.equal(await footerBrand.locator('.ps-footer-glyph').innerText(), '{');
  assert.equal(await footerBrand.locator('.ps-footer-brand-text').innerText(), '{PROGSLIDE');
  await footerInput.fill('My Talk');
  await page.waitForTimeout(180);
  assert.equal(await footerBrand.innerText(), 'My Talk');
  assert.equal(await page.locator('.editor-stage-frame .ps-footer-glyph').count(), 0, 'plain custom footer text needs no forced glyph');
  await closeGlobalSettings(page);
  await page.waitForTimeout(120);
  await items.nth(1).click();
  await page.waitForSelector('.editor-stage-frame .terminal-typed');
  assert.equal(await footerBrand.innerText(), 'My Talk', 'footer text is project-wide across slide kinds');
  await openGlobalSettings(page);
  await footerInput.fill('{E2E STORY');
  await page.waitForTimeout(180);
  assert.equal(await footerBrand.locator('.ps-footer-glyph').count(), 0, 'custom leading braces are no longer auto-colored');
  assert.equal(await footerBrand.locator('.ps-footer-brand-text').innerText(), '{E2E STORY');
  await footerInput.fill('<span class="ps-footer-accent">{</span>E2E STORY');
  await page.waitForTimeout(180);
  assert.equal(await footerBrand.locator('.ps-footer-accent').innerText(), '{');
  assert.equal(await footerBrand.locator('.ps-footer-brand-text').innerText(), '{E2E STORY');
  await closeGlobalSettings(page);
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(OUT, '02e-custom-footer.png') });
  await items.nth(5).click();
  await page.waitForSelector('.editor-stage-frame .canvas-embed iframe');
  assert.equal(await page.locator('.editor-stage-frame .ps-footer').count(), 1, 'Canvas slides now receive the project footer');
  assert.equal(await footerBrand.locator('.ps-footer-brand-text').innerText(), '{E2E STORY');
  assert.equal((await page.locator('.editor-stage-frame .ps-footer-index').innerText()).replace(/\s+/g, ' ').trim(), '06 / 07');
  await openGlobalSettings(page);
  const topLeftInput = page.getByLabel('左上角文字');
  const topRightInput = page.getByLabel('右上角文字');
  assert.equal(await topLeftInput.inputValue(), '');
  assert.equal(await topRightInput.inputValue(), '');
  await topLeftInput.fill('TL · {page}');
  await topRightInput.fill('TR · {page:2}');
  await page.waitForTimeout(180);
  assert.equal((await page.locator('.editor-stage-frame .ps-corner-top-left').innerText()).trim(), 'TL · 6');
  assert.equal((await page.locator('.editor-stage-frame .ps-corner-top-right').innerText()).trim(), 'TR · 06');
  await closeGlobalSettings(page);
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(OUT, '02h-canvas-four-corners.png') });
  await openGlobalSettings(page);
  await footerInput.fill('');
  await page.waitForTimeout(160);
  assert.equal(await page.locator('.editor-stage-frame .ps-footer-brand').count(), 0, 'clearing the footer text hides the left label');
  assert.equal(await page.locator('.editor-stage-frame .ps-footer-index').count(), 1, 'Canvas keeps its right page number after the left text is hidden');
  await page.locator('.footer-brand-panel').getByRole('button', { name: '恢复默认' }).click();
  await page.waitForTimeout(180);
  assert.equal(await footerInput.inputValue(), '{PROGSLIDE');
  assert.equal(await topLeftInput.inputValue(), '');
  assert.equal(await topRightInput.inputValue(), '');
  await closeGlobalSettings(page);
  await page.waitForTimeout(120);
  assert.equal(await page.locator('.editor-stage-frame .ps-corner').count(), 0);
  await items.nth(3).click();
  await page.waitForFunction(() => document.querySelectorAll('.editor-stage-frame .code-line').length === 28);
  assert.equal(await page.locator('.editor-stage-frame .ps-footer-brand-text').innerText(), '{PROGSLIDE');

  // Page-number style: a project-level template with {page}/{total} tokens,
  // presets, padded numbers, custom Chinese text, and a show/hide toggle.
  await openGlobalSettings(page);
  const pageStyleInput = page.getByLabel('右下角页码样式');
  const pageNumberToggle = page.getByLabel('显示右下角页码');
  const footerIndex = page.locator('.editor-stage-frame .ps-footer-index');
  assert.equal(await pageStyleInput.inputValue(), '{page:2} / {total:2}');
  assert.equal((await footerIndex.innerText()).replace(/\s+/g, ' ').trim(), '04 / 07');
  assert.equal(await pageNumberToggle.isChecked(), true);
  await pageStyleInput.fill('第 {page} 页 / 共 {total} 页');
  await page.waitForTimeout(180);
  assert.equal((await footerIndex.innerText()).trim(), '第 4 页 / 共 7 页');
  await page.locator('.footer-page-number-presets').getByRole('button', { name: '1 / 7', exact: true }).click();
  await page.waitForTimeout(160);
  assert.equal((await footerIndex.innerText()).trim(), '4 / 7');
  await pageStyleInput.fill('{page:2}');
  await page.waitForTimeout(160);
  assert.equal((await footerIndex.innerText()).trim(), '04');
  await pageNumberToggle.uncheck();
  await page.waitForTimeout(160);
  assert.equal(await page.locator('.editor-stage-frame .ps-footer-index').count(), 0, 'hiding the page number removes only the right footer label');
  assert.equal(await page.locator('.editor-stage-frame .ps-footer').count(), 1);
  assert.equal(await page.locator('.editor-stage-frame .ps-footer-brand-text').innerText(), '{PROGSLIDE');
  await pageNumberToggle.check();
  await page.waitForTimeout(160);
  assert.equal((await page.locator('.editor-stage-frame .ps-footer-index').innerText()).trim(), '04');
  await pageStyleInput.fill('<span style="color:#69dbe8">PAGE {page} / {total}</span>');
  await page.waitForTimeout(180);
  assert.equal((await page.locator('.editor-stage-frame .ps-footer-index').innerText()).trim(), 'PAGE 4 / 7');
  const styledPageColor = await page.locator('.editor-stage-frame .ps-footer-index span').evaluate((el) => getComputedStyle(el).color);
  assert.equal(styledPageColor, 'rgb(105, 219, 232)', 'page-number HTML inline style should apply');
  await pageStyleInput.fill('第 {page} 页 / 共 {total} 页');
  await page.waitForTimeout(160);
  await closeGlobalSettings(page);
  await page.waitForTimeout(120);
  console.log('✓ project page number supports templates, presets, padding, custom wording and show/hide');

  // Eyebrow above text-slide titles is per-slide editable with layout defaults,
  // can be hidden by clearing it, and follows the project-level page number style.
  const eyebrowInput = page.getByLabel('标题上方引导小字');
  await items.nth(6).click();
  await page.waitForSelector('.editor-stage-frame .eyebrow-line');
  assert.equal(await eyebrowInput.inputValue(), 'A NOTE');
  assert.equal((await page.locator('.editor-stage-frame .eyebrow-line').innerText()).trim(), 'A NOTE');
  assert.equal((await footerIndex.innerText()).trim(), '第 7 页 / 共 7 页', 'custom page-number style is project-wide');
  // With the left footer empty, the page number must stay pinned to the right edge.
  await openGlobalSettings(page);
  await footerInput.fill('');
  await page.waitForTimeout(160);
  assert.equal(await page.locator('.editor-stage-frame .ps-footer-brand').count(), 0);
  assert.equal(await page.locator('.editor-stage-frame .ps-footer-index').count(), 1);
  const footerAlignment = await page.evaluate(() => {
    const footer = document.querySelector('.editor-stage-frame .ps-footer');
    const index = document.querySelector('.editor-stage-frame .ps-footer-index');
    if (!footer || !index) return null;
    const f = footer.getBoundingClientRect();
    const i = index.getBoundingClientRect();
    return { rightGap: Math.abs(f.right - i.right), leftOffset: i.left - f.left, width: f.width };
  });
  assert.ok(footerAlignment && footerAlignment.rightGap < 2, `page number should stay right-aligned without a left label: ${JSON.stringify(footerAlignment)}`);
  assert.ok(footerAlignment.leftOffset > footerAlignment.width / 2, 'page number should not fall into the left position');
  // The left footer supports the same {page}/{total} tokens as the right side.
  await footerInput.fill('{page} · My Talk');
  await page.waitForTimeout(160);
  assert.equal(await page.locator('.editor-stage-frame .ps-footer-glyph').count(), 0, 'a page token at the start is not mistaken for an accent glyph');
  assert.equal((await page.locator('.editor-stage-frame .ps-footer-brand-text').innerText()).trim(), '7 · My Talk');
  // Manual inline HTML styling: a yellow/green glyph and a red closing brace with tokens.
  await footerInput.fill('<span class="ps-footer-glyph">{</span><span style="color:#ff6600; font-weight:700">} tail · {page}/{total}</span>');
  await page.waitForTimeout(180);
  assert.equal(await page.locator('.editor-stage-frame .ps-footer-glyph').innerText(), '{');
  assert.match(await page.locator('.editor-stage-frame .ps-footer-brand-text').innerText(), /} tail · 7\/7/);
  const manualBraceColor = await page.locator('.editor-stage-frame .ps-footer-brand-text span').nth(1).evaluate((el) => getComputedStyle(el).color);
  assert.equal(manualBraceColor, 'rgb(255, 102, 0)', 'manual inline style should control non-leading braces');
  // Dangerous tags/attributes are removed while allowed inline formatting survives.
  await footerInput.fill('<img src=x onerror="window.__footerXss=1"><b style="color:#00ff00" onclick="window.__footerXss=2">safe</b><script>window.__footerXss=3</script>');
  await page.waitForTimeout(200);
  assert.equal(await page.locator('.editor-stage-frame .ps-footer img, .editor-stage-frame .ps-footer script, .editor-stage-frame .ps-footer [onclick], .editor-stage-frame .ps-footer [onerror]').count(), 0);
  assert.equal(await page.evaluate(() => window.__footerXss), undefined);
  assert.equal(await page.locator('.editor-stage-frame .ps-footer-brand-text b').innerText(), 'safe');
  assert.equal(await page.locator('.editor-stage-frame .ps-footer-brand-text b').evaluate((el) => getComputedStyle(el).color), 'rgb(0, 255, 0)');
  await footerInput.fill('{PROGSLIDE');
  await page.waitForTimeout(160);
  assert.equal(await page.locator('.editor-stage-frame .ps-footer-glyph').count(), 1);
  await closeGlobalSettings(page);
  await page.waitForTimeout(120);
  await eyebrowInput.fill('MY NOTES');
  await page.waitForTimeout(180);
  assert.equal((await page.locator('.editor-stage-frame .eyebrow-line').innerText()).trim(), 'MY NOTES');
  await page.screenshot({ path: path.join(OUT, '02f-custom-eyebrow.png') });
  await eyebrowInput.fill('');
  await page.waitForTimeout(160);
  assert.equal(await page.locator('.editor-stage-frame .eyebrow-line').count(), 0, 'clearing the eyebrow hides the whole line');
  assert.equal(await page.locator('.editor-stage-frame .content-title').innerText(), '代码的历史，也是思考的历史。');
  await page.locator('.eyebrow-field-row').getByRole('button', { name: '恢复默认' }).click();
  await page.waitForTimeout(160);
  assert.equal(await eyebrowInput.inputValue(), 'A NOTE');
  assert.equal(await page.locator('.editor-stage-frame .eyebrow-line').count(), 1);
  await items.nth(0).click();
  await page.waitForSelector('.editor-stage-frame .hero-kicker');
  assert.equal(await eyebrowInput.inputValue(), 'A STORY IN CODE');
  assert.match(await page.locator('.editor-stage-frame .hero-kicker').innerText(), /A STORY IN CODE/);
  await eyebrowInput.fill('OPENING NOTE');
  await page.waitForTimeout(160);
  assert.match(await page.locator('.editor-stage-frame .hero-kicker').innerText(), /OPENING NOTE/);
  await page.locator('.eyebrow-field-row').getByRole('button', { name: '恢复默认' }).click();
  await page.waitForTimeout(160);
  assert.equal(await eyebrowInput.inputValue(), 'A STORY IN CODE');
  assert.match(await page.locator('.editor-stage-frame .hero-kicker').innerText(), /A STORY IN CODE/);
  console.log('✓ text slide eyebrow defaults, custom labels, hidden state and reset work for content and hero layouts');

  // Restore all footer defaults before the rest of the demo flows and screenshots.
  await openGlobalSettings(page);
  await page.locator('.footer-brand-panel').getByRole('button', { name: '恢复默认' }).click();
  await page.waitForTimeout(200);
  assert.equal(await pageStyleInput.inputValue(), '{page:2} / {total:2}');
  assert.equal(await pageNumberToggle.isChecked(), true);
  assert.equal((await footerIndex.innerText()).replace(/\s+/g, ' ').trim(), '01 / 07');
  assert.equal(await footerInput.inputValue(), '{PROGSLIDE');
  await closeGlobalSettings(page);
  await page.waitForTimeout(120);
  await items.nth(3).click();
  await page.waitForFunction(() => document.querySelectorAll('.editor-stage-frame .code-line').length === 28);
  assert.match(await page.locator('.editor-stage-frame .ps-footer-brand-text').innerText(), /PROGSLIDE/);
  assert.equal((await footerIndex.innerText()).replace(/\s+/g, ' ').trim(), '04 / 07');
  console.log('✓ project footer text is customizable, follows all non-Canvas slides, can be hidden and reset');

  const oldTotalText = await page.locator('.preview-time').innerText();
  assert.match(oldTotalText, /0:0\d/);
  await page.locator('.preview-main-btn').click();
  await page.waitForSelector('.preview-transport.is-active');

  // A new file gets an animated creation card, a tree-row pop, and a new tab.
  await page.waitForSelector('.file-event-card', { timeout: 5000 });
  assert.match(await page.locator('.file-event-card').innerText(), /新建文件[\s\S]*bucket\.rs/);
  assert.equal(await page.locator('.file-leaf.is-created').count(), 1);
  assert.notEqual(
    await page.locator('.file-leaf.is-created').first().evaluate((el) => getComputedStyle(el).animationName),
    'none',
  );
  const creationMotion = await page.evaluate(() => {
    const card = document.querySelector('.file-event-card');
    const row = document.querySelector('.file-leaf.is-created');
    if (!card || !row) return null;
    return {
      cardDuration: getComputedStyle(card).animationDuration,
      rowDuration: getComputedStyle(row).animationDuration,
      cardEase: getComputedStyle(card).animationTimingFunction,
    };
  });
  assert.ok(parseFloat(creationMotion?.cardDuration ?? '0') >= 0.7, `creation card should linger: ${JSON.stringify(creationMotion)}`);
  assert.ok(parseFloat(creationMotion?.rowDuration ?? '0') >= 0.9, `created tree row should animate slowly: ${JSON.stringify(creationMotion)}`);
  await page.waitForTimeout(180);
  await page.screenshot({ path: path.join(OUT, '03-file-created.png') });

  // "file" breakpoint: the animation stops and only Space resumes it.
  await page.waitForFunction(
    () => document.querySelector('.preview-step-label')?.textContent?.includes('等待按空格继续 · 按文件'),
    null,
    { timeout: 6000 },
  );
  assert.equal(await page.locator('.preview-transport.is-waiting').count(), 1);
  const gateTime = await page.locator('.preview-time').innerText();
  await page.waitForTimeout(320);
  assert.equal(await page.locator('.preview-time').innerText(), gateTime, 'waiting gate must freeze the timeline');
  await page.screenshot({ path: path.join(OUT, '04-waiting-for-space.png') });
  // Record the short-lived switch animation so slower CI timing cannot miss it.
  await page.evaluate(() => {
    const seen = {
      card: false,
      cardText: '',
      enter: false,
      event: false,
      activeTab: '',
      cardDuration: '',
      enterDuration: '',
      cardEase: '',
    };
    window.__seenSwitch = seen;
    const tick = () => {
      const card = document.querySelector('.file-switch-card');
      const incoming = document.querySelector('.editor-stage-frame .code-file-enter');
      if (card && card.textContent.includes('lib.rs') && incoming) {
        seen.card = true;
        seen.cardText = card.textContent.replace(/\s+/g, ' ').trim();
        seen.enter = getComputedStyle(incoming).animationName === 'ps-file-enter';
        seen.activeTab = document.querySelector('.file-tab.is-active')?.textContent ?? '';
        seen.cardDuration = getComputedStyle(card).animationDuration;
        seen.enterDuration = getComputedStyle(incoming).animationDuration;
        seen.cardEase = getComputedStyle(card).animationTimingFunction;
      }
      const eventCard = document.querySelector('.file-event-card');
      if (eventCard?.textContent?.includes('lib.rs')) seen.event = true;
      if (!seen.event) requestAnimationFrame(tick);
    };
    tick();
  });
  await page.keyboard.press('Space');
  await page.waitForFunction(() => !document.querySelector('.preview-step-label')?.textContent?.includes('等待按空格继续'));
  // Moving to lib.rs: an explicit switch card, incoming-code slide-in and tab underline.
  // The creation card now has its own built-in Space gate after the switch.
  await page.waitForFunction(
    () => window.__seenSwitch?.card && window.__seenSwitch.enter,
    null,
    { timeout: 4000 },
  );
  const switchSeen = await page.evaluate(() => window.__seenSwitch);
  assert.match(switchSeen.cardText, /切换文件[\s\S]*bucket\.rs[\s\S]*lib\.rs/);
  assert.match(switchSeen.activeTab, /lib\.rs/);
  assert.equal(switchSeen.enter, true);
  assert.ok(parseFloat(switchSeen.cardDuration) >= 0.75, `file switch card should linger longer: ${JSON.stringify(switchSeen)}`);
  assert.ok(parseFloat(switchSeen.enterDuration) >= 0.7, `incoming code transition should be slower: ${JSON.stringify(switchSeen)}`);
  await page.waitForFunction(
    () => document.querySelector('.preview-step-label')?.textContent?.includes('等待按空格继续 · 新建文件'),
    null,
    { timeout: 4000 },
  );
  assert.equal(await page.locator('.preview-transport.is-waiting').count(), 1);
  assert.equal(await page.evaluate(() => window.__seenSwitch.event), false, 'creation must wait for Space');
  await page.screenshot({ path: path.join(OUT, '05-creation-gate.png') });
  await page.keyboard.press('Space');
  await page.waitForFunction(
    () => window.__seenSwitch?.card && window.__seenSwitch.enter && window.__seenSwitch.event,
    null,
    { timeout: 3000 },
  );
  console.log('✓ file-switch transition: card, incoming code animation');
  console.log('✓ built-in Space gate before the new-file creation card');

  // The next new file: lib.rs finishes, then the file boundary waits for Space.
  await page.waitForFunction(
    () => document.querySelector('.preview-step-label')?.textContent?.includes('等待按空格继续 · 按文件'),
    null,
    { timeout: 6000 },
  );
  await page.keyboard.press('Space');

  // Modified file main.rs: focus lens = highlight + auto-scroll + larger type.
  await page.waitForSelector('.editor-stage-frame .code-line.in-focus-hunk', { timeout: 7000 });
  await page.waitForSelector('.editor-stage-frame .code-line.is-focus', { timeout: 7000 });
  await page.waitForSelector('.editor-stage-frame .code-caret', { timeout: 7000 });
  await page.waitForFunction(
    () => {
      const row = document.querySelector('.editor-stage-frame .code-line.is-focus');
      return !!row && parseFloat(getComputedStyle(row).fontSize) >= 16;
    },
    null,
    { timeout: 4000 },
  );
  await page.waitForFunction(
    () => {
      const text = document.querySelector('.editor-stage-frame .code-line.is-cursor .code-text')?.textContent ?? '';
      return text.replaceAll('\u200b', '').length > 0;
    },
    null,
    { timeout: 4000 },
  );
  const focusMetrics = await page.evaluate(() => {
    const row = document.querySelector('.editor-stage-frame .code-line.is-focus');
    const viewport = document.querySelector('.editor-stage-frame .code-viewport');
    const rr = row?.getBoundingClientRect();
    const vr = viewport?.getBoundingClientRect();
    const cs = row ? getComputedStyle(row) : null;
    return {
      text: row?.textContent ?? '',
      fontSize: cs?.fontSize ?? '0px',
      lineHeight: cs?.lineHeight ?? '0px',
      visible: !!(rr && vr && rr.top >= vr.top && rr.bottom <= vr.bottom),
      chip: document.querySelector('.editor-stage-frame .code-focus-chip')?.textContent ?? '',
    };
  });
  assert.ok(parseFloat(focusMetrics.fontSize) >= 16, `current hunk code should be enlarged, got ${focusMetrics.fontSize}`);
  assert.ok(focusMetrics.visible, 'focused line should be scrolled into view');
  // main.rs has two visible change blocks (previously merged into one unified hunk).
  assert.match(focusMetrics.chip, /聚焦 Hunk [12]\/2/);
  assert.ok(focusMetrics.text.length > 0);
  await page.locator('.preview-main-btn').click(); // manual pause
  await page.waitForFunction(() => document.querySelector('.preview-step-label')?.textContent?.includes('已暂停'));
  const midState = await page.evaluate(() => ({
    text: document.querySelector('.editor-stage-frame .code-line.is-cursor .code-text')?.textContent ?? '',
    lines: document.querySelectorAll('.editor-stage-frame .code-line').length,
  }));
  assert.ok(midState.text.length > 0, 'typewriter should have produced a partial line');
  await page.screenshot({ path: path.join(OUT, '05-editor-focus-typing.png') });
  const paused1 = await page.locator('.preview-time').innerText();
  await page.waitForTimeout(320);
  const paused2 = await page.locator('.preview-time').innerText();
  assert.equal(paused1, paused2, 'time must stop while preview is paused');
  await page.keyboard.press('Space'); // resume via Space
  await page.waitForFunction(
    () => document.querySelector('.preview-step-label')?.textContent?.includes('等待按空格继续 · 按文件'),
    null,
    { timeout: 12000 },
  );
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('.preview-step-label')?.textContent?.includes('本页动画已结束'), null, { timeout: 6000 });
  assert.equal(await page.locator('.editor-stage-frame .code-line').count(), 6);
  assert.match(await page.locator('.editor-stage-frame .code-text').nth(4).innerText(), /println!\("pulse ready: \{\} tokens available"/);
  assert.equal(await page.locator('.editor-stage-frame .code-line.is-focus').count(), 0);
  assert.equal(await page.locator('.editor-stage-frame .code-line.in-focus-hunk').count(), 0);
  console.log('✓ creation event, file switch, Space-gated breakpoints, focused hunk, manual pause and final state');

  // -------------------------------------------------------------------------
  // 2b. Project theme: every family in both dark and light variants
  // -------------------------------------------------------------------------
  const themeIds = ['progslide', 'tokyo-night', 'catppuccin', 'solarized', 'github', 'one', 'dracula', 'nord', 'rose-pine', 'monokai'];
  await openGlobalSettings(page);
  const themeSelect = page.getByLabel('项目配色主题');
  for (const id of themeIds) {
    await themeSelect.selectOption(id);
    for (const look of ['dark', 'light']) {
      await page
        .locator('.global-settings-dialog .segmented[aria-label="明暗外观"] button')
        .filter({ hasText: look === 'dark' ? '深色' : '浅色' })
        .click();
      await page.waitForTimeout(45);
      const applied = await page.evaluate(() => {
        const el = document.querySelector('.ps-slide');
        const cs = el ? getComputedStyle(el) : null;
        return {
          theme: el?.getAttribute('data-theme'),
          appearance: el?.getAttribute('data-appearance'),
          bg: cs?.backgroundColor ?? '',
          color: cs?.color ?? '',
        };
      });
      assert.equal(applied.theme, id);
      assert.equal(applied.appearance, look);
      assert.match(applied.bg, /^rgb/);
      assert.notEqual(applied.bg, applied.color);
    }
  }
  await themeSelect.selectOption('tokyo-night');
  await page.locator('.global-settings-dialog .segmented[aria-label="明暗外观"] button').filter({ hasText: '浅色' }).click();
  await page.waitForTimeout(320);
  assert.match(await page.locator('.theme-panel-current').innerText(), /Tokyo Night · Day/);
  await closeGlobalSettings(page);
  await page.waitForTimeout(320);
  await page.screenshot({ path: path.join(OUT, '06-editor-tokyo-light.png') });
  await waitSaved(page);
  console.log('✓ 10 theme families × dark/light variants applied live; Tokyo Night Day saved');

  // -------------------------------------------------------------------------
  // 2c. Current-hunk zoom on a two-hunk file: hunk 1 zooms, shrinks, then hunk 2 zooms
  // -------------------------------------------------------------------------
  await items.nth(4).click();
  await page.waitForSelector('.editor-stage-frame .code-line');
  // The calm static view shows the final file (34 lines); preview restarts from the old 28-line version.
  await page.waitForFunction(() => document.querySelectorAll('.editor-stage-frame .code-line').length === 34);
  assert.equal(await page.getByLabel('录入速度跟随全局').isChecked(), true);
  assert.equal(await page.getByLabel('Hunk 放大比例跟随全局').isChecked(), true);
  await openGlobalSettings(page);
  assert.equal(await page.getByLabel('全局打字速度').inputValue(), '60');
  assert.equal(await page.getByLabel('全局放大比例').inputValue(), '120');
  await closeGlobalSettings(page);
  await page.waitForTimeout(120);
  assert.equal(await page.getByLabel('Hunk 放大比例（百分比）').inputValue(), '120');
  const hunkMetrics = () =>
    page.evaluate(() => {
      const rows = [...document.querySelectorAll('.editor-stage-frame .code-line')];
      const inHunk = rows.filter((row) => row.classList.contains('in-focus-hunk'));
      const outside = rows.filter((row) => !row.classList.contains('in-focus-hunk'));
      const font = (row) => parseFloat(getComputedStyle(row).fontSize);
      return {
        chip: document.querySelector('.editor-stage-frame .code-focus-chip')?.textContent ?? '',
        ids: inHunk.map((row) => row.getAttribute('data-line-id')),
        inCount: inHunk.length,
        outsideCount: outside.length,
        inFonts: [...new Set(inHunk.map(font))],
        outFonts: [...new Set(outside.map(font))],
      };
    });
  const approx = (actual, expected) => Math.abs(actual - expected) < 0.12;

  await page.locator('.preview-main-btn').click();
  await page.waitForSelector('.editor-stage-frame .code-line.in-focus-hunk', { timeout: 5000 });
  await page.waitForTimeout(220);
  const firstHunkOpen = await hunkMetrics();
  assert.match(firstHunkOpen.chip, /聚焦 Hunk 1\/2/);
  assert.ok(firstHunkOpen.inCount > 0 && firstHunkOpen.outsideCount > 0, 'a hunk must not be the whole 28-line file');
  assert.ok(firstHunkOpen.inFonts.every((size) => approx(size, 16.2)), `hunk 1 fonts: ${firstHunkOpen.inFonts}`);
  assert.ok(firstHunkOpen.outFonts.every((size) => approx(size, 13.5)), `outside fonts: ${firstHunkOpen.outFonts}`);
  await page.waitForFunction(
    () => document.querySelector('.preview-step-label')?.textContent?.includes('等待按空格继续 · 按函数'),
    null,
    { timeout: 8000 },
  );
  const firstHunkGate = await hunkMetrics();
  assert.match(firstHunkGate.chip, /聚焦 Hunk 1\/2/);
  assert.ok(firstHunkGate.inFonts.every((size) => approx(size, 16.2)));
  assert.ok(firstHunkGate.outFonts.every((size) => approx(size, 13.5)));
  const focusedLineVisible = await page.evaluate(() => {
    const row = document.querySelector('.editor-stage-frame .code-line.is-focus');
    const viewport = document.querySelector('.editor-stage-frame .code-viewport');
    if (!row || !viewport) return false;
    const rr = row.getBoundingClientRect();
    const vr = viewport.getBoundingClientRect();
    return rr.top >= vr.top && rr.bottom <= vr.bottom;
  });
  assert.equal(focusedLineVisible, true, 'the line being played must stay inside the viewport');
  await page.screenshot({ path: path.join(OUT, '10-hunk-zoom.png') });

  await page.keyboard.press('Space');
  // The old hunk must first return to normal size, with no hunk enlarged...
  await page.waitForFunction(
    () => document.querySelectorAll('.editor-stage-frame .code-line.in-focus-hunk').length === 0,
    null,
    { timeout: 2000 },
  );
  // ...then hunk 2 is focused and enlarges, and only after that does typing continue.
  await page.waitForFunction(
    () => {
      const chip = document.querySelector('.editor-stage-frame .code-focus-chip')?.textContent ?? '';
      return chip.includes('Hunk 2/2') && document.querySelectorAll('.editor-stage-frame .code-line.in-focus-hunk').length > 0;
    },
    null,
    { timeout: 3000 },
  );
  await page.waitForTimeout(230);
  const secondHunk = await hunkMetrics();
  assert.match(secondHunk.chip, /聚焦 Hunk 2\/2/);
  assert.ok(secondHunk.inCount > 0 && secondHunk.outsideCount > 0);
  assert.ok(secondHunk.inFonts.every((size) => approx(size, 16.2)), `hunk 2 fonts: ${secondHunk.inFonts}`);
  assert.ok(secondHunk.outFonts.every((size) => approx(size, 13.5)), `outside 2 fonts: ${secondHunk.outFonts}`);
  assert.ok(
    firstHunkGate.ids.every((id) => !secondHunk.ids.includes(id)),
    'hunk 1 must no longer be part of the enlarged block when hunk 2 is active',
  );
  await page.screenshot({ path: path.join(OUT, '11-hunk-2-zoom.png') });
  await page.locator('.preview-stop-btn').click();
  await page.waitForTimeout(200);
  console.log('✓ only the active hunk is enlarged; shrink → focus/zoom → next hunk animation order verified');

  // -------------------------------------------------------------------------
  // 2d. Unified typing speed + zoom defaults, with a per-slide override
  // -------------------------------------------------------------------------
  await openGlobalSettings(page);
  const globalSpeed = page.getByLabel('全局打字速度');
  const globalZoom = page.getByLabel('全局放大比例');
  const totalBeforeSpeed = await page.locator('.preview-time').innerText();
  await setRangeInput(globalSpeed, 10);
  await page.waitForTimeout(360);
  assert.equal(await globalSpeed.inputValue(), '10');
  assert.equal(await page.getByLabel('录入速度（字符每秒）').inputValue(), '10');
  assert.notEqual(await page.locator('.preview-time').innerText(), totalBeforeSpeed, 'a following slide should use the new global speed');

  await setRangeInput(globalZoom, 130);
  await page.waitForTimeout(360);
  assert.equal(await globalZoom.inputValue(), '130');
  assert.equal(await page.getByLabel('Hunk 放大比例（百分比）').inputValue(), '130');
  await closeGlobalSettings(page);
  await page.waitForTimeout(120);
  await page.locator('.preview-main-btn').click();
  await page.waitForSelector('.editor-stage-frame .code-line.in-focus-hunk', { timeout: 5000 });
  await page.waitForTimeout(240);
  const globalFont = await page.locator('.editor-stage-frame .code-line.in-focus-hunk').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  assert.ok(approx(globalFont, 13.5 * 1.3), `global zoom 130% should produce ~17.55px, got ${globalFont}`);
  await page.locator('.preview-stop-btn').click();
  await page.waitForTimeout(160);

  await page.getByLabel('Hunk 放大比例跟随全局').uncheck();
  await page.waitForTimeout(160);
  const zoomOverride = page.getByLabel('Hunk 放大比例（百分比）');
  assert.equal(await zoomOverride.isEnabled(), true);
  await setRangeInput(zoomOverride, 115);
  await page.waitForTimeout(360);
  assert.equal(await zoomOverride.inputValue(), '115');
  await openGlobalSettings(page);
  await page.waitForTimeout(120);
  assert.equal(await globalZoom.inputValue(), '130', 'a per-slide override must not change the global default');
  await closeGlobalSettings(page);
  await page.waitForTimeout(120);
  await page.locator('.preview-main-btn').click();
  await page.waitForSelector('.editor-stage-frame .code-line.in-focus-hunk', { timeout: 5000 });
  await page.waitForTimeout(240);
  const overrideFont = await page.locator('.editor-stage-frame .code-line.in-focus-hunk').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  assert.ok(approx(overrideFont, 13.5 * 1.15), `override zoom 115% should produce ~15.525px, got ${overrideFont}`);
  await page.locator('.preview-stop-btn').click();
  await page.waitForTimeout(160);

  await items.nth(3).click();
  await page.waitForSelector('.editor-stage-frame .code-line');
  assert.equal(await page.getByLabel('Hunk 放大比例跟随全局').isChecked(), true);
  assert.equal(await page.getByLabel('Hunk 放大比例（百分比）').inputValue(), '130', 'a following slide picks up the global zoom');
  // Return the shared defaults to their original values for the remaining flows.
  await openGlobalSettings(page);
  await setRangeInput(globalZoom, 120);
  await setRangeInput(globalSpeed, 60);
  await page.waitForTimeout(360);
  assert.equal(await page.getByLabel('Hunk 放大比例（百分比）').inputValue(), '120');
  await waitSaved(page);
  await closeGlobalSettings(page);
  await page.waitForTimeout(120);
  console.log('✓ unified speed/zoom defaults drive following slides; per-slide override stays independent');

  // -------------------------------------------------------------------------
  // 3. Inspector: typing mode, breakpoint units, file include / ordering / splitting
  // -------------------------------------------------------------------------
  await page.locator('.inspector .segmented[aria-label="录入方式"] button').filter({ hasText: '整块显示' }).click();
  await page.waitForTimeout(280);
  assert.equal(await page.locator('.preview-transport.is-active').count(), 0);
  const instantTotal = await page.locator('.preview-time').innerText();
  assert.notEqual(instantTotal, oldTotalText, 'instant mode should shorten the animation');
  await page.locator('.preview-main-btn').click();
  await page.waitForSelector('.preview-transport.is-active');
  await page.waitForFunction(
    () => document.querySelector('.preview-step-label')?.textContent?.includes('等待按空格继续 · 按文件'),
    null,
    { timeout: 6000 },
  );
  assert.equal(await page.locator('.editor-stage-frame .code-caret').count(), 0);
  assert.equal(await page.locator('.editor-stage-frame .code-line').count(), 28);
  await page.locator('.preview-stop-btn').click();

  await page.locator('.inspector .segmented[aria-label="录入方式"] button').filter({ hasText: '自动' }).click();
  while (!(await page.locator('.preview-speed-btn').innerText()).includes('2×')) {
    await page.locator('.preview-speed-btn').click();
  }
  await page.locator('.inspector .segmented[aria-label="交互断点单位"] button').filter({ hasText: /^行$/ }).click();
  await page.locator('.preview-main-btn').click();
  const gatesBeforeLine = await advancePreviewUntil(
    page,
    () => document.querySelector('.preview-step-label')?.textContent?.includes('等待按空格继续 · 按行'),
    15000,
  );
  assert.ok(gatesBeforeLine.some((label) => label.includes('切换文件')), 'switch animation must be preceded by Space');
  assert.ok(gatesBeforeLine.some((label) => label.includes('新建文件')), 'creation animation must be preceded by Space');
  assert.equal(await page.locator('.preview-transport.is-waiting').count(), 1);
  const lineGateTime = await page.locator('.preview-time').innerText();
  await page.waitForTimeout(260);
  assert.equal(await page.locator('.preview-time').innerText(), lineGateTime, 'line gate must wait for Space');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => !document.querySelector('.preview-step-label')?.textContent?.includes('等待按空格继续'));
  await page.locator('.preview-stop-btn').click();
  await page.waitForTimeout(150);
  await page.locator('.inspector .segmented[aria-label="交互断点单位"] button').filter({ hasText: /^文件$/ }).click();

  // Included files: toggle off and back on.
  const libInclude = page.getByLabel('在演示中包含 src/lib.rs');
  await libInclude.scrollIntoViewIfNeeded();
  await page.waitForTimeout(120);
  const fileToggleMetrics = () =>
    page.evaluate(() => {
      const input = [...document.querySelectorAll('.file-edit-check input')].find(
        (el) => el.getAttribute('aria-label') === '在演示中包含 src/lib.rs',
      );
      const row = input?.closest('.file-edit-row');
      const scroll = document.querySelector('.inspector-scroll');
      const ir = input?.getBoundingClientRect();
      const rr = row?.getBoundingClientRect();
      return {
        windowY: window.scrollY,
        inspectorScrollTop: scroll?.scrollTop ?? 0,
        rowTop: rr?.top ?? -1,
        rowBottom: rr?.bottom ?? -1,
        inputTop: ir?.top ?? -1,
        inputBottom: ir?.bottom ?? -1,
        inputWidth: ir?.width ?? 0,
        inputHeight: ir?.height ?? 0,
        selectedIndex: [...document.querySelectorAll('.story-item')].indexOf(
          document.querySelector('.story-item.is-selected'),
        ),
      };
    });
  const beforeFileToggle = await fileToggleMetrics();
  await libInclude.uncheck();
  await page.waitForFunction(() => document.querySelectorAll('.editor-stage-frame .file-tab.tab-animated').length === 2);
  const afterFileToggle = await fileToggleMetrics();
  assert.equal(afterFileToggle.windowY, beforeFileToggle.windowY, 'toggling a file must not scroll the editor page away');
  assert.ok(Math.abs(afterFileToggle.inspectorScrollTop - beforeFileToggle.inspectorScrollTop) < 3, 'the inspector must stay at the file list');
  assert.ok(afterFileToggle.rowTop >= 0 && afterFileToggle.rowBottom <= 900, 'the toggled file row must stay visible in the viewport');
  assert.ok(afterFileToggle.inputWidth >= 18 && afterFileToggle.inputHeight >= 18, 'the transparent checkbox should cover its visible badge');
  assert.ok(
    afterFileToggle.inputTop >= afterFileToggle.rowTop - 1 && afterFileToggle.inputBottom <= afterFileToggle.rowBottom + 1,
    'the focused checkbox must stay inside its own file row',
  );
  assert.equal(afterFileToggle.selectedIndex, beforeFileToggle.selectedIndex, 'the selected slide must not jump after a file toggle');
  // Excluded changes remain in the explorer but are no longer opened as tabs.
  assert.equal(await page.locator('.editor-stage-frame .file-tab').count(), 2);
  assert.equal(await page.locator('.editor-stage-frame .file-tab.tab-extra').count(), 0);
  assert.equal(await page.locator('.explorer .file-leaf').filter({ hasText: 'lib.rs' }).count(), 1);
  await libInclude.check();
  await page.waitForFunction(() => document.querySelectorAll('.editor-stage-frame .file-tab.tab-animated').length === 3);
  const afterFileRecheck = await fileToggleMetrics();
  assert.equal(afterFileRecheck.windowY, beforeFileToggle.windowY, 're-including a file must not scroll the editor page away');
  assert.ok(afterFileRecheck.rowTop >= 0 && afterFileRecheck.rowBottom <= 900);

  // Reorder files: lib.rs upward, then back down.
  let libRow = page.locator('.file-edit-row').filter({ hasText: 'lib.rs' });
  await libRow.locator('button[aria-label^="上移文件"]').click();
  await page.waitForFunction(() => document.querySelector('.editor-stage-frame .file-tab.tab-animated .tab-name')?.textContent === 'lib.rs');
  assert.deepEqual(await page.locator('.editor-stage-frame .file-tab.tab-animated .tab-name').allInnerTexts(), ['lib.rs', 'bucket.rs', 'main.rs']);
  assert.equal(await page.locator('.editor-stage-frame .file-tab').count(), 3);
  libRow = page.locator('.file-edit-row').filter({ hasText: 'lib.rs' });
  await libRow.locator('button[aria-label^="下移文件"]').click();
  await page.waitForFunction(() => document.querySelector('.editor-stage-frame .file-tab.tab-animated .tab-name')?.textContent === 'bucket.rs');

  // Split by file, then merge the same-commit slides back together.
  await page.getByRole('button', { name: /按文件拆成多页/ }).click();
  await page.waitForFunction(() => document.querySelectorAll('.story-item').length === 9);
  assert.equal(await page.getByRole('button', { name: /与下一页合并/ }).count(), 1);
  await page.getByRole('button', { name: /与下一页合并/ }).click();
  await page.waitForFunction(() => document.querySelectorAll('.story-item').length === 8);
  await page.getByRole('button', { name: /与下一页合并/ }).click();
  await page.waitForFunction(() => document.querySelectorAll('.story-item').length === 7);
  assert.equal(await page.locator('.editor-stage-frame .file-tab.tab-animated').count(), 3);
  assert.equal(await page.locator('.editor-stage-frame .file-tab').count(), 3);
  await waitSaved(page);
  console.log('✓ inspector modes, pauses, include, reorder, split and merge; autosave');

  // -------------------------------------------------------------------------
  // 4. Presentation mode + keyboard controls + overview grid
  // -------------------------------------------------------------------------
  await page.locator('.mode-switch button').filter({ hasText: '放映' }).click();
  await page.waitForSelector('.deck-root');
  assert.match(await page.locator('.deck-top-count').innerText(), /04\s*\/\s*07/);
  assert.equal(await page.locator('.deck-root').getAttribute('data-theme'), 'tokyo-night');
  assert.equal(await page.locator('.deck-root').getAttribute('data-appearance'), 'light');
  // v2 default: every page enters on its first-animation gate.
  await page.waitForSelector('.deck-phase-dot[data-phase="waiting"]', { timeout: 3000 });
  assert.match(await page.locator('.deck-waiting').innerText(), /按空格开始播放[\s\S]*首段动画[\s\S]*等待开始/);
  await page.waitForTimeout(300);
  const deckStartTime = await page.locator('.deck-time').innerText();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.deck-time').innerText(), deckStartTime, 'the first-animation gate must freeze time');
  await page.screenshot({ path: path.join(OUT, '07-deck-start-gate.png') });
  // Fullscreen is for an audience: the "press Space" nudge is editor-only UX.
  await page.keyboard.press('f');
  await page.waitForFunction(() => !!document.fullscreenElement);
  await page.waitForFunction(() => !document.querySelector('.deck-waiting'), null, { timeout: 2000 });
  assert.equal(await page.locator('.deck-waiting').count(), 0, 'fullscreen playback must hide the Space hint');
  await page.keyboard.press('f');
  await page.waitForFunction(() => !document.fullscreenElement);
  await page.waitForSelector('.deck-waiting', { timeout: 3000 });
  assert.match(await page.locator('.deck-waiting').innerText(), /按空格开始播放/);
  // The entrance class is already mounted while waiting at the start gate.
  // Pressing Space must not re-add it and flash the whole slide from opacity 0.
  const gateSlideClass = await page.locator('.deck-stage .ps-slide').getAttribute('class');
  await page.evaluate(() => {
    const samples = [];
    window.__startGateOpacity = samples;
    let stop = false;
    window.__stopStartGateSample = () => {
      stop = true;
    };
    const tick = () => {
      if (stop) return;
      const el = document.querySelector('.deck-stage .ps-slide');
      if (el) samples.push(Number(getComputedStyle(el).opacity));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.keyboard.press('Space');
  await page.waitForSelector('.deck-phase-dot[data-phase="playing"]', { timeout: 3000 });
  await page.waitForTimeout(220);
  assert.equal(
    await page.locator('.deck-stage .ps-slide').getAttribute('class'),
    gateSlideClass,
    'pressing Space must keep the same entrance animation, not restart it with a flash',
  );
  const gateOpacities = await page.evaluate(() => {
    window.__stopStartGateSample?.();
    return window.__startGateOpacity;
  });
  assert.ok(gateOpacities.length > 8);
  assert.ok(
    Math.min(...gateOpacities) > 0.99,
    `leaving the start gate must not dip the slide opacity: ${JSON.stringify(gateOpacities)}`,
  );
  // Next stop: after the first file, before switching to the next.
  await page.waitForSelector('.deck-phase-dot[data-phase="waiting"]', { timeout: 7000 });
  assert.match(await page.locator('.deck-waiting').innerText(), /按空格继续下一段[\s\S]*按文件/);
  const deckGate1 = await page.locator('.deck-time').innerText();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.deck-time').innerText(), deckGate1, 'presentation gate must freeze the timeline');
  await page.screenshot({ path: path.join(OUT, '08-deck-waiting.png') });
  await page.keyboard.press('Space');
  await page.waitForSelector('.deck-phase-dot[data-phase="playing"]', { timeout: 3000 });
  // The switch animation plays; the creation card then waits for another Space.
  await page.waitForSelector('.deck-phase-dot[data-phase="waiting"]', { timeout: 4000 });
  assert.match(await page.locator('.deck-waiting').innerText(), /按空格继续下一段[\s\S]*新建文件/);
  await page.screenshot({ path: path.join(OUT, '09-deck-creation-gate.png') });
  await page.keyboard.press('Space');
  await page.waitForSelector('.deck-phase-dot[data-phase="playing"]', { timeout: 3000 });
  await page.waitForTimeout(520);
  await page.screenshot({ path: path.join(OUT, '10-deck-playing-light.png') });
  await page.keyboard.press('ArrowRight'); // finish current animation
  await page.waitForSelector('.deck-phase-dot[data-phase="done"]');
  await page.waitForFunction(() => document.querySelectorAll('.ps-slide .code-line').length === 6);
  await page.keyboard.press('ArrowRight'); // next slide
  await page.waitForFunction(() => /05\s*\/\s*07/.test(document.querySelector('.deck-top-count')?.textContent ?? ''));
  await page.waitForTimeout(350);
  await page.keyboard.press('g');
  await page.waitForSelector('.deck-overview');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '11-deck-overview-light.png') });
  await page.locator('.overview-card').nth(1).click();
  await page.waitForFunction(() => /02\s*\/\s*07/.test(document.querySelector('.deck-top-count')?.textContent ?? '') && !document.querySelector('.deck-overview'));
  await page.waitForTimeout(350);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.editor-root');
  console.log('✓ present mode: default first-animation gate, lifecycle gate, file gate, arrow skip/next, overview, escape');

  // -------------------------------------------------------------------------
  // 4b. The per-slide toggle remains available: explicit opt-out auto-plays again
  // -------------------------------------------------------------------------
  await items.nth(4).click();
  await page.waitForSelector('.editor-stage-frame .code-line');
  assert.equal(await page.getByLabel('首段动画前等待空格').isChecked(), true, 'v2 default should be checked on every slide');
  await page.getByLabel('首段动画前等待空格').uncheck();
  await page.waitForTimeout(200);
  await page.locator('.mode-switch button').filter({ hasText: '放映' }).click();
  await page.waitForSelector('.deck-root');
  await page.waitForSelector('.deck-phase-dot[data-phase="playing"]', { timeout: 3000 });
  await page.waitForSelector('.ps-slide .code-line.in-focus-hunk', { timeout: 3000 });
  await page.keyboard.press('Escape');
  await page.waitForSelector('.editor-root');
  await page.waitForTimeout(200);
  await page.getByLabel('首段动画前等待空格').check();
  await page.waitForTimeout(200);
  console.log('✓ per-slide opt-out persists: unchecked first-animation gate auto-plays; restored for later flows');

  // -------------------------------------------------------------------------
  // 5. Offline single-file HTML export
  // -------------------------------------------------------------------------
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /导出 HTML/ }).click();
  const download = await downloadPromise;
  const exportPath = path.join(OUT, 'pulse-export.html');
  await download.saveAs(exportPath);
  assert.match(download.suggestedFilename(), /\.html$/);
  const exportedHtml = fs.readFileSync(exportPath, 'utf8');
  assert.ok(exportedHtml.includes('__PROGSLIDE_PROJECT__'));
  assert.ok(!exportedHtml.includes(ROOT), 'export should not contain the local workspace path');
  assert.ok(fs.statSync(exportPath).size > 250_000);
  // KaTeX brings its own math fonts into the fully self-contained offline file.
  assert.ok(fs.statSync(exportPath).size < 6_000_000);

  offlineContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, offline: true });
  const offline = await offlineContext.newPage();
  offline.on('console', (msg) => { if (msg.type() === 'error') errors.push(`offline console: ${msg.text()}`); });
  offline.on('pageerror', (err) => errors.push(`offline pageerror: ${err.message}`));
  offline.on('request', (req) => { if (!req.url().startsWith('file:')) externalRequests.push(req.url()); });
  await offline.goto('file:///' + exportPath.replaceAll('\\', '/'), { waitUntil: 'load' });
  await offline.waitForSelector('.deck-root');
  assert.match(await offline.title(), /Pulse/);
  assert.equal(await offline.locator('.deck-top-count').innerText().then((t) => /01\s*\/\s*07/.test(t)), true);
  await offline.waitForSelector('.deck-phase-dot[data-phase="waiting"]', { timeout: 3000 });
  assert.match(await offline.locator('.deck-waiting').innerText(), /按空格开始播放[\s\S]*首段动画/);
  await offline.keyboard.press('Space');
  await offline.waitForSelector('.deck-phase-dot[data-phase="done"]', { timeout: 3000 });
  await offline.keyboard.press('ArrowRight');
  await offline.waitForFunction(() => /02\s*\/\s*07/.test(document.querySelector('.deck-top-count')?.textContent ?? ''));
  await offline.waitForSelector('.deck-phase-dot[data-phase="waiting"]', { timeout: 3000 });
  assert.match(await offline.locator('.deck-waiting').innerText(), /按空格开始播放/);
  await offline.keyboard.press('Space');
  await offline.waitForSelector('.deck-phase-dot[data-phase="playing"]');
  await offline.waitForFunction(() => (document.querySelector('.terminal-typed')?.textContent ?? '').includes('cargo'), null, { timeout: 6000 });
  assert.match(await offline.locator('.terminal-typed').innerText(), /cargo/);
  await offline.evaluate(() => {
    const recorder = { activeFrames: 0, flickerFrames: 0 };
    window.__terminalLineFrames = recorder;
    const tick = () => {
      const line = document.querySelector('.terminal-active-output .terminal-output-line');
      if (line) {
        recorder.activeFrames++;
        if (Number(getComputedStyle(line).opacity) < 0.999 || line.getAnimations().length > 0) recorder.flickerFrames++;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  // The Pulse terminal slide now plays two commands: first cargo new, then cd pulse.
  await offline.waitForFunction(
    () => {
      const history = document.querySelector('.terminal-history-command')?.textContent ?? '';
      const active = document.querySelector('.terminal-typed')?.textContent ?? '';
      return history.includes('cargo new pulse') && active.includes('cd');
    },
    null,
    { timeout: 7000 },
  );
  assert.match(await offline.locator('.terminal-history-command').innerText(), /cargo new pulse --bin/);
  assert.match(await offline.locator('.terminal-history-output').innerText(), /Creating binary/);
  assert.match(await offline.locator('.terminal-typed').innerText(), /cd/);
  // Completed output becomes history without replaying the line-in fade,
  // dimming, or changing its vertical rhythm (no flash when the next command starts).
  assert.equal(await offline.locator('.terminal-history-output').evaluate((el) => getComputedStyle(el).marginTop), '8px');
  const historyLineStyle = await offline.locator('.terminal-history-output .terminal-output-line').first().evaluate((el) => ({
    opacity: getComputedStyle(el).opacity,
    animations: el.getAnimations().length,
  }));
  assert.equal(historyLineStyle.opacity, '1');
  assert.equal(historyLineStyle.animations, 0);
  const terminalLineFrames = await offline.evaluate(() => window.__terminalLineFrames);
  assert.ok(terminalLineFrames.activeFrames > 0, 'the first command output should be sampled while it is active');
  assert.equal(terminalLineFrames.flickerFrames, 0, 'revealed terminal lines must not fade from transparent or replay an entrance animation');
  await offline.screenshot({ path: path.join(OUT, '07a-terminal-multi-command.png') });
  await goToDeckSlide(offline, 6);
  await offline.waitForTimeout(1200);
  const canvasFrame = offline.frameLocator('.canvas-embed iframe');
  assert.equal(await canvasFrame.locator('canvas#graph').count(), 1);
  assert.equal(await offline.locator('.canvas-embed iframe').getAttribute('sandbox'), 'allow-scripts');
  await offline.keyboard.press('Space'); // dismiss the canvas slide's start gate
  await offline.waitForSelector('.deck-phase-dot[data-phase="done"]', { timeout: 3000 });
  await offline.waitForTimeout(250);
  await offline.screenshot({ path: path.join(OUT, '06-export-offline-canvas.png') });
  // The Pulse Canvas slide is interactive offline: mouse aims the arrow, click
  // commits, keyboard moves the target and Space adds another commit.
  const pointerFrame = offline.frames().find((frame) => frame !== offline.mainFrame());
  assert.ok(pointerFrame, 'canvas iframe should be available');
  await pointerFrame.waitForFunction(() => typeof window.__pointerLab?.getState === 'function');
  const iframeBox = await offline.locator('.canvas-embed iframe').boundingBox();
  assert.ok(iframeBox);
  const pointerX = iframeBox.x + iframeBox.width * 0.77;
  const pointerY = iframeBox.y + iframeBox.height * 0.43;
  await offline.mouse.move(pointerX, pointerY);
  await offline.waitForTimeout(520);
  let pointerState = await pointerFrame.evaluate(() => window.__pointerLab.getState());
  assert.match(pointerState.mode, /鼠标跟随/);
  assert.ok(Math.abs(pointerState.targetX / pointerState.width - 0.77) < 0.035, `arrow should aim at mouse: ${JSON.stringify(pointerState)}`);
  assert.ok(Math.abs(pointerState.targetY / pointerState.height - 0.43) < 0.035, `arrow should aim at mouse: ${JSON.stringify(pointerState)}`);
  assert.equal(pointerState.commits, 0);
  await offline.mouse.click(pointerX, pointerY);
  await offline.waitForTimeout(180);
  pointerState = await pointerFrame.evaluate(() => window.__pointerLab.getState());
  assert.equal(pointerState.commits, 1, 'clicking the interactive canvas should create a commit node');
  await canvasFrame.locator('canvas#graph').focus();
  const beforeKeyX = pointerState.targetX;
  await offline.keyboard.press('ArrowLeft');
  await offline.waitForTimeout(180);
  pointerState = await pointerFrame.evaluate(() => window.__pointerLab.getState());
  assert.match(pointerState.mode, /键盘/);
  assert.ok(pointerState.targetX < beforeKeyX - 15, `keyboard arrows should move the target: ${JSON.stringify(pointerState)}`);
  await offline.keyboard.press('Space');
  await offline.waitForTimeout(160);
  pointerState = await pointerFrame.evaluate(() => window.__pointerLab.getState());
  assert.equal(pointerState.commits, 2, 'Space inside the focused canvas should create another commit node');
  assert.match(await offline.locator('.deck-top-count').innerText(), /06\s*\/\s*07/, 'canvas keys must not advance the deck');
  await offline.screenshot({ path: path.join(OUT, '06b-interactive-pointer-canvas.png') });
  // Move to the outro text slide: its display formula must render offline with inlined KaTeX fonts.
  await offline.evaluate(() => document.querySelector('.canvas-embed iframe')?.blur());
  await goToDeckSlide(offline, 7);
  await offline.waitForSelector('.ps-slide .md-math-block .katex-display', { timeout: 6000 });
  assert.equal(await offline.locator('.ps-slide .md-math-block .katex-display').count(), 1);
  assert.equal(await offline.locator('.ps-slide .md-math-block .katex-html').count(), 1);
  assert.ok((await offline.locator('.ps-slide .md-math-block').innerText()).length > 0);
  await offline.screenshot({ path: path.join(OUT, '07b-offline-math.png') });
  assert.equal(externalRequests.length, 0, 'export must make no external requests');
  await offlineContext.close();
  offlineContext = null;
  console.log('✓ standalone export runs offline with first-animation gates, fonts, controls and Canvas sandbox');

  // -------------------------------------------------------------------------
  // 6. Import a real repository through the UI, append commits, custom slides,
  //    undo, persistence across refresh, and project deletion
  // -------------------------------------------------------------------------
  await page.locator('.topbar-brand').click();
  await page.waitForSelector('.hub-root');
  await page.waitForFunction(() => document.querySelectorAll('.project-card').length === 1);
  assert.equal(await page.locator('.hub-section-head h2').innerText(), '所有项目');
  assert.match(await page.locator('.hub-section-count').innerText(), /共 1 个项目/);
  assert.equal(await page.locator('.project-card .project-delete').count(), 1);
  assert.equal(await page.locator('.project-card .project-delete').first().isVisible(), true);
  assert.match(await page.locator('.project-card .project-delete').first().innerText(), /删除/);
  await page.locator('.hub-nav-import').click();
  await page.waitForSelector('.import-dialog');
  const repoPath = path.join(ROOT, 'demo', 'pulse-source');
  await page.getByLabel('本地仓库路径').fill(repoPath);
  await page.getByRole('button', { name: /读取提交/ }).click();
  await page.waitForSelector('.commit-picker', { timeout: 15000 });
  assert.equal(await page.locator('.commit-option').count(), 3);
  assert.equal(await page.locator('.commit-option.is-checked').count(), 3);
  await page.screenshot({ path: path.join(OUT, '07-import-dialog.png') });
  await page.getByRole('button', { name: /导入所选 3 个提交/ }).click();
  await page.waitForSelector('.editor-root', { timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll('.story-item').length === 3);
  const importedId = decodeURIComponent(new URL(page.url()).hash.split('/').pop());
  assert.match(importedId, /^deck_/);
  await page.locator('.project-title-input').fill('E2E 导入项目');

  // Append a single newest commit via the add menu -> Git import dialog.
  await page.locator('.add-slide-btn').click();
  await page.getByRole('menuitem', { name: /Git 提交/ }).click();
  await page.waitForSelector('.import-dialog');
  await page.getByLabel('本地仓库路径').fill(repoPath);
  await page.getByRole('button', { name: /读取提交/ }).click();
  await page.waitForSelector('.commit-picker', { timeout: 15000 });
  await page.locator('.commit-picker-tools button').filter({ hasText: /^清空$/ }).click();
  await page.locator('.commit-option').first().click();
  assert.equal(await page.locator('.commit-option.is-checked').count(), 1);
  await page.getByRole('button', { name: /导入所选 1 个提交/ }).click();
  await page.waitForFunction(() => !document.querySelector('.import-dialog'));
  await page.waitForFunction(() => document.querySelectorAll('.story-item').length === 4);
  assert.match(await page.locator('.story-item.is-selected').innerText(), /fix: refill tokens before rejecting a request/);

  // "Skip this commit" removes the slide from the timeline for good (not just hidden).
  const skippedTitle = 'feat: add the token bucket core';
  await page.locator('.story-item').filter({ hasText: skippedTitle }).click();
  await page.waitForTimeout(160);
  await page.locator('.inspector-foot .btn-danger-ghost').click();
  await page.waitForSelector('.app-toast');
  assert.match(await page.locator('.app-toast').innerText(), /已跳过提交[\s\S]*撤销/);
  await page.waitForFunction(() => document.querySelectorAll('.story-item').length === 3);
  assert.equal(await page.locator('.story-item').filter({ hasText: skippedTitle }).count(), 0);
  await openGlobalSettings(page);
  await page.getByLabel('项目配色主题').selectOption('solarized');
  await page.locator('.global-settings-dialog .segmented[aria-label="明暗外观"] button').filter({ hasText: '浅色' }).click();
  await waitSaved(page);
  await closeGlobalSettings(page);
  await page.waitForTimeout(120);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.editor-root');
  await page.waitForFunction(() => document.querySelectorAll('.story-item').length === 3);
  assert.equal(await page.locator('.story-item').filter({ hasText: skippedTitle }).count(), 0);
  assert.equal(await page.locator('.project-title-input').inputValue(), 'E2E 导入项目');
  await openGlobalSettings(page);
  assert.equal(await page.getByLabel('项目配色主题').inputValue(), 'solarized');
  assert.equal(await page.locator('.ps-slide').getAttribute('data-appearance'), 'light');
  await closeGlobalSettings(page);
  await page.waitForTimeout(120);
  console.log('✓ skipped commit stays removed after reload; chosen theme persists');

  // Custom text slide with Markdown.
  await page.locator('.add-slide-btn').click();
  await page.getByRole('menuitem', { name: /文本卡片/ }).click();
  await page.waitForSelector('.inspector .text-markdown-input');
  await page.getByLabel('文本标题').fill('E2E 自定义卡片');
  await page.getByLabel('Markdown 正文').fill('## 你好，世界\n\n- **加粗**的文字\n- 以及 `行内代码`\n\n> 一条引用');
  await page.waitForTimeout(250);
  assert.equal(await page.locator('.editor-stage-frame .content-title').innerText(), 'E2E 自定义卡片');
  assert.equal(await page.locator('.editor-stage-frame .md-body strong').innerText(), '加粗');
  assert.equal(await page.locator('.editor-stage-frame .md-inline-code').innerText(), '行内代码');
  assert.equal(await page.locator('.editor-stage-frame .md-quote').count(), 1);
  assert.equal(await page.locator('.editor-stage-frame .ps-enter-slide-up').count(), 0);
  await page.locator('.preview-main-btn').click();
  await page.waitForSelector('.editor-stage-frame .ps-enter-slide-up');
  await page.waitForTimeout(850);
  await page.screenshot({ path: path.join(OUT, '08-editor-custom-text.png') });

  // Text slide: choose individual reveal units (list items) and Space-gate them.
  await page.locator('.preview-stop-btn').click();
  await page.waitForTimeout(160);
  const revealSection = page.locator('.text-reveal-section');
  assert.equal(await revealSection.locator('.text-reveal-unit').count(), 4);
  assert.match(
    await page.locator('.inspector .segmented[aria-label="文本逐项出现动画"] button.is-active').innerText(),
    /逐字打字/,
  );
  await openGlobalSettings(page);
  await setRangeInput(page.getByLabel('全局打字速度'), 10);
  await page.waitForTimeout(220);
  await closeGlobalSettings(page);
  await page.waitForTimeout(120);
  await page.getByLabel(/^按空格显示第 2 项：/).check();
  await page.getByLabel(/^按空格显示第 3 项：/).check();
  await page.waitForTimeout(240);
  assert.equal(await revealSection.locator('.text-reveal-unit.is-selected').count(), 2);
  await page.evaluate(() => {
    const samples = [];
    window.__textRevealSamples = samples;
    const motion = { quoteTops: [], titleTops: [] };
    window.__textRevealMotion = motion;
    let active = false;
    const tick = () => {
      if (document.querySelector('.preview-transport.is-active')) active = true;
      if (active) {
        samples.push(
          [...document.querySelectorAll('.editor-stage-frame .md-list li')].map((li) => li.textContent ?? ''),
        );
        const quote = document.querySelector('.editor-stage-frame .md-quote');
        if (quote) {
          const top = Math.round(quote.getBoundingClientRect().top * 2) / 2;
          if (motion.quoteTops[motion.quoteTops.length - 1] !== top) motion.quoteTops.push(top);
        }
        const title = document.querySelector('.editor-stage-frame .content-title');
        if (title) {
          const top = Math.round(title.getBoundingClientRect().top * 2) / 2;
          if (motion.titleTops[motion.titleTops.length - 1] !== top) motion.titleTops.push(top);
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.locator('.preview-main-btn').click();
  await page.waitForFunction(
    () => document.querySelector('.preview-step-label')?.textContent?.includes('等待按空格继续 · 文本第 1 项'),
    null,
    { timeout: 4000 },
  );
  assert.equal(await page.locator('.editor-stage-frame .md-list').count(), 0, 'checked list items start hidden');
  assert.equal(await page.locator('.editor-stage-frame .content-title').innerText(), 'E2E 自定义卡片');
  assert.equal(await page.locator('.editor-stage-frame .md-quote').count(), 1, 'unchecked quote is visible from the start');
  // Let the slide-up entrance finish so the sampled quote motion is purely the
  // reflow motion caused by the revealed list, not the entrance transform.
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    window.__textRevealMotion.quoteTops = [];
    window.__textRevealMotion.titleTops = [];
  });
  await page.keyboard.press('Space');
  await page.waitForFunction(
    () => document.querySelector('.preview-step-label')?.textContent?.includes('文本第 2 项'),
    null,
    { timeout: 6000 },
  );
  const revealSamples = await page.evaluate(() => window.__textRevealSamples);
  const revealMotion = await page.evaluate(() => window.__textRevealMotion);
  const quoteTops = revealMotion.quoteTops;
  const titleTops = revealMotion.titleTops;
  assert.ok(quoteTops.length >= 4, `other paragraphs should move through eased intermediate positions: ${JSON.stringify(quoteTops)}`);
  assert.ok(quoteTops[quoteTops.length - 1] > quoteTops[0] + 4, `the quote should be pushed down by the revealed list: ${JSON.stringify(quoteTops)}`);
  assert.ok(titleTops.length >= 4, `the title should move through eased intermediate positions: ${JSON.stringify(titleTops)}`);
  assert.ok(titleTops[titleTops.length - 1] < titleTops[0] - 4, `the centered title should glide upward as content grows: ${JSON.stringify(titleTops)}`);
  assert.ok(
    revealSamples.some((items) => items.length === 1 && items[0].length > 0 && items[0].length < Array.from('加粗的文字').length),
    `typing effect should expose partial first list item text: ${JSON.stringify(revealSamples.slice(0, 12))}`,
  );
  assert.deepEqual(await page.locator('.editor-stage-frame .md-list li').allInnerTexts(), ['加粗的文字']);
  assert.equal(await page.locator('.editor-stage-frame .md-body strong').innerText(), '加粗');
  await page.keyboard.press('Space');
  await page.waitForFunction(
    () => document.querySelector('.preview-step-label')?.textContent?.includes('本页动画已结束'),
    null,
    { timeout: 5000 },
  );
  assert.deepEqual(await page.locator('.editor-stage-frame .md-list li').allInnerTexts(), ['加粗的文字', '以及 行内代码']);
  assert.equal(await page.locator('.editor-stage-frame .md-inline-code').innerText(), '行内代码');
  await page.screenshot({ path: path.join(OUT, '08b-text-reveal.png') });
  await page.locator('.preview-stop-btn').click();
  await page.waitForTimeout(160);

  // Switch the same selected units to an instant (whole item) reveal.
  await page.locator('.inspector .segmented[aria-label="文本逐项出现动画"] button').filter({ hasText: '一下子出现' }).click();
  await page.waitForTimeout(220);
  await page.locator('.preview-main-btn').click();
  await page.waitForFunction(
    () => document.querySelector('.preview-step-label')?.textContent?.includes('等待按空格继续 · 文本第 1 项'),
    null,
    { timeout: 4000 },
  );
  assert.equal(await page.locator('.editor-stage-frame .md-list').count(), 0);
  await page.keyboard.press('Space');
  await page.waitForFunction(
    () => document.querySelector('.preview-step-label')?.textContent?.includes('文本第 2 项'),
    null,
    { timeout: 2000 },
  );
  assert.deepEqual(await page.locator('.editor-stage-frame .md-list li').allInnerTexts(), ['加粗的文字']);
  // Rewind to the previous animation segment: it pauses at the earlier gate
  // with the earlier snapshot restored, and Space can replay from there.
  await page.locator('.preview-prev-btn').click();
  await page.waitForFunction(
    () => document.querySelector('.preview-step-label')?.textContent?.includes('等待按空格继续 · 文本第 1 项'),
    null,
    { timeout: 2000 },
  );
  assert.equal(await page.locator('.editor-stage-frame .md-list').count(), 0, 'rewind restores the earlier hidden state');
  assert.equal(await page.locator('.preview-transport.is-waiting').count(), 1, 'rewind must pause at the previous gate');
  const rewoundTime = await page.locator('.preview-time').innerText();
  await page.waitForTimeout(250);
  assert.equal(await page.locator('.preview-time').innerText(), rewoundTime, 'rewound state must stay paused until resumed');
  await page.keyboard.press('Space');
  await page.waitForFunction(
    () => document.querySelector('.preview-step-label')?.textContent?.includes('文本第 2 项'),
    null,
    { timeout: 2000 },
  );
  assert.deepEqual(await page.locator('.editor-stage-frame .md-list li').allInnerTexts(), ['加粗的文字']);
  await page.keyboard.press('Space');
  await page.waitForFunction(
    () => document.querySelector('.preview-step-label')?.textContent?.includes('本页动画已结束'),
    null,
    { timeout: 2000 },
  );
  assert.deepEqual(await page.locator('.editor-stage-frame .md-list li').allInnerTexts(), ['加粗的文字', '以及 行内代码']);
  await page.locator('.preview-stop-btn').click();
  await page.waitForTimeout(160);
  await openGlobalSettings(page);
  await setRangeInput(page.getByLabel('全局打字速度'), 60);
  await page.waitForTimeout(220);
  await closeGlobalSettings(page);
  await page.waitForTimeout(120);
  console.log('✓ text slide: selected list items await Space and reveal by typing or instantly');

  // Math formulas: inline $...$ and display $$...$$ both render through KaTeX.
  await page.getByLabel('Markdown 正文').fill('## 数学公式\n\n行内公式 $E = mc^2$ 与 $\\frac{a}{b}$。\n\n$$\n\\int_0^1 x^2\\,dx = \\frac{1}{3}\n$$');
  await page.waitForTimeout(320);
  assert.equal(await page.locator('.editor-stage-frame .md-math-inline').count(), 2);
  assert.equal(await page.locator('.editor-stage-frame .md-math-inline .katex').count(), 2);
  assert.equal(await page.locator('.editor-stage-frame .md-math-block').count(), 1);
  assert.equal(await page.locator('.editor-stage-frame .md-math-block .katex-display').count(), 1);
  assert.ok((await page.locator('.editor-stage-frame .md-math-block').innerText()).includes('∫'));
  await page.screenshot({ path: path.join(OUT, '08c-math-formulas.png') });
  console.log('✓ math formulas: inline and display LaTeX render with KaTeX in the text slide');

  // Custom Canvas slide with the default animated-canvas template.
  await page.locator('.add-slide-btn').click();
  await page.getByRole('menuitem', { name: /Canvas 组件/ }).click();
  await page.waitForSelector('.editor-stage-frame .canvas-embed iframe');
  const customFrame = page.frameLocator('.editor-stage-frame .canvas-embed iframe');
  await customFrame.locator('canvas#graph').waitFor({ timeout: 8000 });
  assert.equal(await customFrame.locator('canvas#graph').count(), 1);
  assert.equal(await page.locator('.editor-stage-frame .canvas-embed iframe').getAttribute('sandbox'), 'allow-scripts');
  await page.waitForTimeout(650);
  // Canvas iframes receive the project's theme variables and default body
  // background/color when the authored Canvas CSS does not override them.
  const canvasTheme = await page.locator('.editor-stage-frame .ps-slide').evaluate((el) => {
    const probe = document.createElement('div');
    probe.style.background = 'var(--th-bg)';
    probe.style.color = 'var(--th-text)';
    probe.style.display = 'none';
    el.appendChild(probe);
    const probeStyle = getComputedStyle(probe);
    const value = { bg: probeStyle.backgroundColor, text: probeStyle.color };
    probe.remove();
    const slideStyle = getComputedStyle(el);
    return {
      ...value,
      bgVar: slideStyle.getPropertyValue('--th-bg').trim(),
      accentVar: slideStyle.getPropertyValue('--th-accent').trim(),
      uiScale: slideStyle.getPropertyValue('--ui-scale').trim(),
    };
  });
  const frameTheme = await customFrame.locator('html').evaluate((el) => ({
    bgVar: getComputedStyle(el).getPropertyValue('--th-bg').trim(),
    accentVar: getComputedStyle(el).getPropertyValue('--th-accent').trim(),
    uiScale: getComputedStyle(el).getPropertyValue('--ui-scale').trim(),
    bodyBg: getComputedStyle(document.body).backgroundColor,
    bodyColor: getComputedStyle(document.body).color,
  }));
  assert.equal(frameTheme.bgVar, canvasTheme.bgVar, 'Canvas iframe should receive the project --th-bg variable');
  assert.equal(frameTheme.accentVar, canvasTheme.accentVar, 'Canvas iframe should receive the project accent palette');
  assert.equal(frameTheme.uiScale, canvasTheme.uiScale);
  assert.equal(frameTheme.bodyBg, canvasTheme.bg, 'the default template body background should match the project theme background');
  assert.equal(frameTheme.bodyColor, canvasTheme.text, 'the default template body color should match the project theme text');
  const canvasCode = page.getByLabel('Canvas 组件的 HTML 代码');
  const originalCanvasHtml = await canvasCode.inputValue();
  await canvasCode.fill('<div id="plain-theme">Theme default</div>');
  await customFrame.locator('#plain-theme').waitFor({ timeout: 5000 });
  const plainTheme = await customFrame.locator('body').evaluate((el) => ({
    bg: getComputedStyle(el).backgroundColor,
    color: getComputedStyle(el).color,
  }));
  assert.equal(plainTheme.bg, canvasTheme.bg, 'Canvas HTML without background styles should inherit the project theme background');
  assert.equal(plainTheme.color, canvasTheme.text, 'Canvas HTML without color styles should inherit the project theme text color');
  await canvasCode.fill(originalCanvasHtml);
  await customFrame.locator('canvas#graph').waitFor({ timeout: 8000 });
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, '09-editor-custom-canvas.png') });
  assert.equal(await page.locator('.story-item').count(), 5);

  // Delete + undo restores both the slide and the selection.
  await page.locator('.inspector-foot .btn-danger-ghost').click();
  await page.waitForSelector('.app-toast');
  await page.waitForFunction(() => document.querySelectorAll('.story-item').length === 4);
  await page.locator('.app-toast button').click();
  await page.waitForFunction(() => document.querySelectorAll('.story-item').length === 5);
  assert.match(await page.locator('.story-item.is-selected').innerText(), /Canvas 组件/);

  await waitSaved(page);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.editor-root');
  await page.waitForFunction(() => document.querySelectorAll('.story-item').length === 5);
  assert.equal(await page.locator('.project-title-input').inputValue(), 'E2E 导入项目');
  await openGlobalSettings(page);
  const solarized = await page.getByLabel('项目配色主题').inputValue();
  assert.equal(solarized, 'solarized');
  await closeGlobalSettings(page);
  await page.waitForTimeout(120);
  console.log('✓ Git import, append commits, custom text/canvas, undo, persistence');

  // Back to hub; delete the imported test project with the two-click guard.
  await page.locator('.topbar-brand').click();
  await page.waitForSelector('.hub-root');
  await page.waitForFunction(() => document.querySelectorAll('.project-card').length === 2);
  // Every saved project is listed, and each card exposes its own visible delete control.
  assert.match(await page.locator('.hub-section-count').innerText(), /共 2 个项目/);
  assert.equal(await page.locator('.project-card .project-delete').count(), 2);
  for (let i = 0; i < 2; i++) {
    assert.equal(await page.locator('.project-card').nth(i).locator('.project-delete').isVisible(), true);
  }
  const testCard = page.locator('.project-card').filter({ hasText: 'E2E 导入项目' });
  await testCard.hover();
  await testCard.locator('.project-delete').click();
  await testCard.locator('.project-delete.is-confirming').click();
  await page.waitForFunction(() => document.querySelectorAll('.project-card').length === 1);
  assert.equal(await page.locator('.project-card').filter({ hasText: 'E2E 导入项目' }).count(), 0);
  console.log('✓ two-click project deletion');

  // -------------------------------------------------------------------------
  // 7. File lifecycle animations from a real Git commit: create / rename / delete
  // -------------------------------------------------------------------------
  await page.locator('.hub-nav-import').click();
  await page.waitForSelector('.import-dialog');
  await page.getByLabel('本地仓库路径').fill(LIFECYCLE_REPO);
  await page.getByRole('button', { name: /读取提交/ }).click();
  await page.waitForSelector('.commit-picker', { timeout: 15000 });
  await page.locator('.commit-picker-tools button').filter({ hasText: /^清空$/ }).click();
  await page.locator('.commit-option').first().click();
  await page.getByRole('button', { name: /导入所选 1 个提交/ }).click();
  await page.waitForSelector('.editor-root', { timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll('.story-item').length === 1);
  assert.match(await page.locator('.story-item').innerText(), /feat: create, rename and remove files/);
  await page.locator('.inspector .segmented[aria-label="录入方式"] button').filter({ hasText: '整块显示' }).click();
  await page.waitForTimeout(250);
  await page.locator('.preview-main-btn').click();
  await page.waitForSelector('.preview-transport.is-active');

  await page.waitForFunction(
    () => (document.querySelector('.file-event-card')?.textContent ?? '').includes('added.ts'),
    null,
    { timeout: 6000 },
  );
  assert.match(await page.locator('.file-event-card').innerText(), /新建文件/);
  const createdRow = page.locator('.file-leaf.is-created');
  assert.equal(await createdRow.count(), 1);
  assert.notEqual(await createdRow.first().evaluate((el) => getComputedStyle(el).animationName), 'none');
  await page.waitForTimeout(160);
  await page.screenshot({ path: path.join(OUT, '10-lifecycle-created.png') });

  // Git orders this change by its new path: remove.py is processed before renamed.md.
  // Advancing to it must go through the switch gate and the deletion gate.
  const gatesBeforeDelete = await advancePreviewUntil(
    page,
    () => {
      const card = document.querySelector('.file-event-card')?.textContent ?? '';
      return card.includes('删除文件') && card.includes('remove.py');
    },
    12000,
  );
  assert.ok(gatesBeforeDelete.some((label) => label.includes('切换文件')));
  assert.ok(gatesBeforeDelete.some((label) => label.includes('删除文件')), 'deletion card must wait for Space first');
  const deletingRow = page.locator('.file-leaf.is-deleting');
  assert.equal(await deletingRow.count(), 1);
  assert.notEqual(await deletingRow.first().evaluate((el) => getComputedStyle(el).animationName), 'none');
  await page.waitForTimeout(160);
  await page.screenshot({ path: path.join(OUT, '11-lifecycle-deleted.png') });

  const gatesBeforeRename = await advancePreviewUntil(
    page,
    () => {
      const card = document.querySelector('.file-event-card')?.textContent ?? '';
      return card.includes('重命名文件') && card.includes('oldname.md') && card.includes('renamed.md');
    },
    12000,
  );
  assert.ok(gatesBeforeRename.some((label) => label.includes('切换文件')));
  assert.ok(gatesBeforeRename.some((label) => label.includes('重命名文件')), 'rename card must wait for Space first');
  const renamedRow = page.locator('.file-leaf.is-renaming');
  assert.equal(await renamedRow.count(), 1);
  assert.notEqual(await renamedRow.first().evaluate((el) => getComputedStyle(el).animationName), 'none');
  await page.waitForTimeout(160);
  await page.screenshot({ path: path.join(OUT, '12-lifecycle-renamed.png') });

  const gatesToEnd = await advancePreviewUntil(
    page,
    () => document.querySelector('.preview-step-label')?.textContent?.includes('本页动画已结束'),
    12000,
  );
  const finalTree = await page.locator('.explorer .file-tree').innerText();
  assert.ok(finalTree.includes('added.ts'));
  assert.ok(finalTree.includes('renamed.md'));
  assert.ok(!finalTree.includes('remove.py'));
  assert.ok(!finalTree.includes('oldname.md'));
  assert.equal(gatesToEnd.length, 0, 'the last rename card is followed directly by the end of the slide');
  console.log('✓ creation/switch/rename/delete gates + lifecycle cards + tree animations; final tree state');

  await page.locator('.topbar-brand').click();
  await page.waitForSelector('.hub-root');
  await page.waitForFunction(() => document.querySelectorAll('.project-card').length === 2);
  const lifecycleCard = page.locator('.project-card').filter({ hasText: 'e2e-lifecycle-source' });
  await lifecycleCard.hover();
  await lifecycleCard.locator('.project-delete').click();
  await lifecycleCard.locator('.project-delete.is-confirming').click();
  await page.waitForFunction(() => document.querySelectorAll('.project-card').length === 1);

  // -------------------------------------------------------------------------
  // 8. A 96-line, two-hunk file: while every line types, the focused line must
  //    remain inside the code viewport; the viewport must actually scroll.
  // -------------------------------------------------------------------------
  await page.locator('.hub-nav-import').click();
  await page.waitForSelector('.import-dialog');
  await page.getByLabel('本地仓库路径').fill(SCROLL_REPO);
  await page.getByRole('button', { name: /读取提交/ }).click();
  await page.waitForSelector('.commit-picker', { timeout: 15000 });
  await page.locator('.commit-picker-tools button').filter({ hasText: /^清空$/ }).click();
  await page.locator('.commit-option').first().click();
  await page.getByRole('button', { name: /导入所选 1 个提交/ }).click();
  await page.waitForSelector('.editor-root', { timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll('.story-item').length === 1);
  // 25 files: 1 animated changed file + 24 unchanged. The explorer lists all
  // 25; the right tab bar only opens the animated file.
  assert.equal(await page.locator('.editor-stage-frame .file-tab').count(), 1);
  assert.equal(await page.locator('.explorer .file-leaf').count(), 25);
  assert.equal(await page.locator('.file-tab.tab-animated').count(), 1);
  assert.equal(await page.locator('.file-tab.tab-context, .file-tab.tab-extra').count(), 0);
  assert.match(await page.locator('.editor-stage-frame .file-tab.is-active').innerText(), /long\.ts/);
  const treeScroll = page.locator('.explorer .file-tree-scroll');
  const treeScrollable = await treeScroll.evaluate((el) => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
  assert.ok(treeScrollable.scrollHeight > treeScrollable.clientHeight, 'the all-files explorer should still scroll');
  await treeScroll.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(180);
  const bottomLeaf = page.locator('.explorer .file-leaf').filter({ hasText: 'file-24.txt' });
  assert.equal(await bottomLeaf.count(), 1);
  const bottomLeafBox = await bottomLeaf.boundingBox();
  const treeBox = await treeScroll.boundingBox();
  assert.ok(bottomLeafBox && treeBox && bottomLeafBox.y + bottomLeafBox.height <= treeBox.y + treeBox.height + 1, 'all snapshot files, including the last unchanged one, are reachable in the explorer');
  assert.match(await page.locator('.editor-stage-frame .file-tab.is-active').innerText(), /long\.ts/);
  await page.screenshot({ path: path.join(OUT, '13b-all-files-tree.png') });
  console.log('✓ 25-file slide: explorer lists all 25 files, only the animated file is opened as a tab');
  await page.locator('.btn-global-settings').click();
  await page.waitForSelector('.global-settings-dialog');
  await setRangeInput(page.getByLabel('全局打字速度'), 60);
  await page.waitForTimeout(260);
  await page.locator('.global-settings-dialog .btn-primary').click();
  await page.waitForSelector('.global-settings-dialog', { state: 'detached' });
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    const state = {
      checks: 0,
      failures: 0,
      maxScrollTop: 0,
      firstFailure: null,
      hunkChecks: 0,
      hunkFailures: 0,
      firstHunkFailure: null,
      scrollChanges: 0,
      lastScrollTop: -1,
      scrollDirection: 0,
      scrollReversals: 0,
      typingScrollChanges: 0,
      lastTypingTop: -1,
    };
    window.__scrollCheck = state;
    const sample = () => {
      const row = document.querySelector('.editor-stage-frame .code-line.is-focus');
      const viewport = document.querySelector('.editor-stage-frame .code-viewport');
      if (document.querySelector('.preview-transport.is-active') && viewport) {
        const vr = viewport.getBoundingClientRect();
        state.maxScrollTop = Math.max(state.maxScrollTop, viewport.scrollTop);
        const top = Math.round(viewport.scrollTop);
        if (state.lastScrollTop >= 0 && top !== state.lastScrollTop) {
          state.scrollChanges++;
          const delta = top - state.lastScrollTop;
          if (Math.abs(delta) >= 1) {
            const direction = Math.sign(delta);
            if (state.scrollDirection !== 0 && direction !== state.scrollDirection) state.scrollReversals++;
            state.scrollDirection = direction;
          }
        }
        state.lastScrollTop = top;
        if (row) {
          const rr = row.getBoundingClientRect();
          state.checks++;
          // Once the active (typing) line is shown, the camera must be fully
          // settled: no further scroll animation is allowed during typing.
          if (state.lastTypingTop >= 0 && top !== state.lastTypingTop) state.typingScrollChanges++;
          state.lastTypingTop = top;
          if (rr.top < vr.top - 0.5 || rr.bottom > vr.bottom + 0.5) {
            state.failures++;
            state.firstFailure ??= {
              focusText: row.querySelector('.code-text')?.textContent?.slice(0, 70) ?? '',
              hunkRows: document.querySelectorAll('.editor-stage-frame .code-line.in-focus-hunk').length,
              stepLabel: document.querySelector('.preview-step-label')?.textContent ?? '',
              top: rr.top,
              bottom: rr.bottom,
              viewTop: vr.top,
              viewBottom: vr.bottom,
              scrollTop: viewport.scrollTop,
            };
          }
          // Whenever the focused hunk is small enough to fit, prefer showing all
          // of its changed rows (the active line is necessarily among them).
          const hunkRows = [...document.querySelectorAll('.editor-stage-frame .code-line.in-focus-hunk')];
          if (hunkRows.length > 0) {
            state.hunkChecks++;
            const rects = hunkRows.map((hunkRow) => hunkRow.getBoundingClientRect());
            const hunkTop = Math.min(...rects.map((rect) => rect.top));
            const hunkBottom = Math.max(...rects.map((rect) => rect.bottom));
            if (hunkTop < vr.top - 0.5 || hunkBottom > vr.bottom + 0.5) {
              state.hunkFailures++;
              state.firstHunkFailure ??= {
                hunkTop,
                hunkBottom,
                viewTop: vr.top,
                viewBottom: vr.bottom,
                rows: hunkRows.length,
              };
            }
          }
        } else {
          state.lastTypingTop = -1;
        }
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.locator('.preview-main-btn').click();
  const scrollGates = await advancePreviewUntil(
    page,
    () => document.querySelector('.preview-step-label')?.textContent?.includes('本页动画已结束'),
    30000,
  );
  assert.ok(scrollGates.filter((label) => label.includes('按 Hunk')).length >= 2, 'both hunk gates should be hit');
  const scrollResult = await page.evaluate(() => window.__scrollCheck);
  assert.ok(scrollResult.checks > 20, `should sample the focused line many times: ${JSON.stringify(scrollResult)}`);
  assert.equal(
    scrollResult.failures,
    0,
    `the line being typed must never leave the viewport: ${JSON.stringify(scrollResult.firstFailure)}`,
  );
  assert.ok(scrollResult.maxScrollTop > 100, `the long-file viewport should scroll: ${JSON.stringify(scrollResult)}`);
  assert.ok(scrollResult.hunkChecks > 0, 'should sample the focused hunk rows');
  assert.equal(
    scrollResult.hunkFailures,
    0,
    `a fitting focused hunk should stay fully inside the viewport: ${JSON.stringify(scrollResult.firstHunkFailure)}`,
  );
  assert.ok(
    scrollResult.scrollChanges > 10,
    `scroll position should ease through intermediate values rather than only jumping: ${JSON.stringify(scrollResult)}`,
  );
  assert.equal(
    scrollResult.scrollReversals,
    0,
    `the scroll easing must not overshoot and bounce back: ${JSON.stringify(scrollResult)}`,
  );
  assert.equal(
    scrollResult.typingScrollChanges,
    0,
    `the camera must settle before typing and stay fixed while the active line is shown: ${JSON.stringify(scrollResult)}`,
  );
  assert.equal(await page.locator('.editor-stage-frame .code-line').count(), 96);
  await page.screenshot({ path: path.join(OUT, '13-long-file-scroll.png') });
  console.log('✓ 96-line/two-hunk file: smooth scrolling keeps the typed line and its whole focused hunk in view');

  await page.locator('.topbar-brand').click();
  await page.waitForSelector('.hub-root');
  await page.waitForFunction(() => document.querySelectorAll('.project-card').length === 2);
  const scrollCard = page.locator('.project-card').filter({ hasText: 'e2e-scroll-source' });
  await scrollCard.hover();
  await scrollCard.locator('.project-delete').click();
  await scrollCard.locator('.project-delete.is-confirming').click();
  await page.waitForFunction(() => document.querySelectorAll('.project-card').length === 1);

  // -------------------------------------------------------------------------
  // 9. Exact report: appending a second Rust function must enlarge only the
  //    inserted function — never the unchanged first function/context.
  // -------------------------------------------------------------------------
  await page.locator('.hub-nav-import').click();
  await page.waitForSelector('.import-dialog');
  await page.getByLabel('本地仓库路径').fill(EXAMPLE_HUNK_REPO);
  await page.getByRole('button', { name: /读取提交/ }).click();
  await page.waitForSelector('.commit-picker', { timeout: 15000 });
  await page.locator('.commit-picker-tools button').filter({ hasText: /^清空$/ }).click();
  await page.locator('.commit-option').first().click();
  await page.getByRole('button', { name: /导入所选 1 个提交/ }).click();
  await page.waitForSelector('.editor-root', { timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll('.story-item').length === 1);
  assert.match(await page.locator('.story-item').innerText(), /append a second function/);
  await page.locator('.preview-main-btn').click();
  await page.waitForSelector('.editor-stage-frame .code-line.in-focus-hunk', { timeout: 6000 });
  await page.waitForFunction(
    () => (document.querySelector('.editor-stage-frame .code-line.is-focus .code-text')?.textContent ?? '').includes('another_hunk'),
    null,
    { timeout: 8000 },
  );
  await page.locator('.preview-main-btn').click();
  await page.waitForFunction(() => document.querySelector('.preview-step-label')?.textContent?.includes('已暂停'));
  const exactHunk = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.editor-stage-frame .code-line')].map((row) => ({
      id: row.getAttribute('data-line-id') ?? '',
      text: row.querySelector('.code-text')?.textContent ?? '',
      inHunk: row.classList.contains('in-focus-hunk'),
      font: parseFloat(getComputedStyle(row).fontSize),
    }));
    return { rows, chip: document.querySelector('.editor-stage-frame .code-focus-chip')?.textContent ?? '' };
  });
  const unchangedFunction = exactHunk.rows.filter((row) => ['o0', 'o1', 'o2'].includes(row.id));
  assert.equal(unchangedFunction.length, 3);
  assert.deepEqual(
    unchangedFunction.map((row) => row.text),
    ['pub fn test() {', '  println!("Hello, test!");', '}'],
  );
  for (const row of unchangedFunction) {
    assert.equal(row.inHunk, false, 'the unchanged first function must never be enlarged');
    assert.ok(Math.abs(row.font - 13.5) < 0.12, `unchanged function font should stay 13.5px, got ${row.font}`);
  }
  const enlargedRows = exactHunk.rows.filter((row) => row.inHunk);
  assert.ok(enlargedRows.length > 0);
  for (const row of enlargedRows) {
    const lineIndex = Number(row.id.slice(1));
    assert.equal(row.id[0], 'n', 'only newly inserted lines (id n*) may be enlarged');
    assert.ok(lineIndex >= 3 && lineIndex < 7, `only the appended block (new lines 3..6) may be enlarged, got ${row.id}`);
    assert.ok(Math.abs(row.font - 16.2) < 0.12, `inserted function line should be ~16.2px, got ${row.font}`);
  }
  assert.ok(enlargedRows.some((row) => row.text.includes('another_hunk')));
  assert.ok(exactHunk.rows.some((row) => !row.inHunk && Math.abs(row.font - 13.5) < 0.12), 'non-hunk code must exist at normal size');
  assert.match(exactHunk.chip, /聚焦 Hunk 1\/1/);
  await page.screenshot({ path: path.join(OUT, '14-appended-function-hunk.png') });
  await page.locator('.preview-stop-btn').click();
  await page.waitForTimeout(180);
  console.log('✓ appended-function example: only new lines 3..6 enlarge; the unchanged first function and context stay at 13.5px');

  await page.locator('.topbar-brand').click();
  await page.waitForSelector('.hub-root');
  await page.waitForFunction(() => document.querySelectorAll('.project-card').length === 2);
  const exampleCard = page.locator('.project-card').filter({ hasText: 'e2e-example-hunk-source' });
  await exampleCard.hover();
  await exampleCard.locator('.project-delete').click();
  await exampleCard.locator('.project-delete.is-confirming').click();
  await page.waitForFunction(() => document.querySelectorAll('.project-card').length === 1);

  // -------------------------------------------------------------------------
  // 10. Smart line edits ("word" -> "world") and character-by-character deletion
  // -------------------------------------------------------------------------
  await page.locator('.hub-nav-import').click();
  await page.waitForSelector('.import-dialog');
  await page.getByLabel('本地仓库路径').fill(SMART_REPO);
  await page.getByRole('button', { name: /读取提交/ }).click();
  await page.waitForSelector('.commit-picker', { timeout: 15000 });
  await page.locator('.commit-picker-tools button').filter({ hasText: /^清空$/ }).click();
  await page.locator('.commit-option').first().click();
  await page.getByRole('button', { name: /导入所选 1 个提交/ }).click();
  await page.waitForSelector('.editor-root', { timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll('.story-item').length === 1);
  assert.match(await page.locator('.story-item').innerText(), /fix a word and remove a line/);
  // Choose character-by-character deletion and lower its speed from the dialog.
  await page.locator('.btn-global-settings').click();
  await page.waitForSelector('.global-settings-dialog');
  assert.equal(await page.getByLabel('全局删除速度').inputValue(), '20');
  await setRangeInput(page.getByLabel('全局删除速度'), 15);
  await page.locator('.global-settings-dialog .segmented[aria-label="全局删除方式"] button').filter({ hasText: '逐字删除' }).click();
  await page.waitForTimeout(320);
  assert.match(
    await page.locator('.global-settings-dialog .segmented[aria-label="全局删除方式"] button.is-active').innerText(),
    /逐字删除/,
  );
  await page.locator('.global-settings-dialog .btn-primary').click();
  await page.waitForSelector('.global-settings-dialog', { state: 'detached' });
  await page.waitForTimeout(200);
  assert.equal(await page.getByLabel('删除速度（字符每秒）').inputValue(), '15');
  assert.match(await page.locator('.inspector .segmented[aria-label="删除方式"] button.is-active').innerText(), /逐字删除/);

  await page.evaluate(() => {
    const state = { wordTexts: [], removingLengths: [], caretSamples: [], indentTexts: [] };
    window.__editCheck = state;
    let active = false;
    const tick = () => {
      if (document.querySelector('.preview-transport.is-active')) active = true;
      if (active) {
        const rows = [...document.querySelectorAll('.editor-stage-frame .code-line')];
        const first = rows[0]?.querySelector('.code-text')?.textContent ?? null;
        if (first !== null && state.wordTexts[state.wordTexts.length - 1] !== first) state.wordTexts.push(first);
        const indented = rows[4]?.querySelector('.code-text')?.textContent ?? null;
        if (indented !== null && state.indentTexts[state.indentTexts.length - 1] !== indented) state.indentTexts.push(indented);
        const removing = rows.find((row) => row.classList.contains('ln-removing'));
        if (removing) {
          const text = removing.querySelector('.code-text')?.textContent ?? '';
          const length = Array.from(text.replaceAll('\u200b', '')).length;
          state.removingLengths.push(length);
        }
        const caret = rows.find((row) => row.classList.contains('is-cursor'))?.querySelector('.code-caret');
        if (caret) {
          const textEl = caret.closest('.code-text');
          if (textEl) {
            const lineText = (textEl.textContent ?? '').replaceAll('\u200b', '');
            const range = document.createRange();
            range.setStart(textEl, 0);
            range.setEndBefore(caret);
            const before = range.toString().replaceAll('\u200b', '');
            const sample = `${lineText}|${Array.from(before).length}`;
            if (state.caretSamples[state.caretSamples.length - 1] !== sample) state.caretSamples.push(sample);
          }
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.locator('.preview-main-btn').click();
  const editGates = await advancePreviewUntil(
    page,
    () => document.querySelector('.preview-step-label')?.textContent?.includes('本页动画已结束'),
    20000,
  );
  assert.ok(editGates.length >= 1);
  assert.ok(
    editGates.filter((label) => label.includes('按 Hunk')).length >= 2,
    `each visible hunk block should get its own hunk pause: ${JSON.stringify(editGates)}`,
  );
  const editResult = await page.evaluate(() => window.__editCheck);
  const wordStates = [...new Set(editResult.wordTexts)];
  assert.deepEqual(
    wordStates,
    ['word', 'world'],
    `word -> world must only insert the missing l, never delete/retype the line: ${JSON.stringify(wordStates)}`,
  );
  const shrinkLengths = [...new Set(editResult.removingLengths)].sort((a, b) => b - a);
  assert.ok(
    shrinkLengths.some((length) => length > 0 && length < 9),
    `character-by-character deletion should expose intermediate line lengths: ${JSON.stringify(shrinkLengths)}`,
  );
  assert.ok(
    editResult.caretSamples.includes('world|4'),
    `caret should sit after the inserted l (before the final d), not at line end: ${JSON.stringify(editResult.caretSamples)}`,
  );
  assert.ok(
    !editResult.caretSamples.includes('world|5'),
    `caret must not jump to the end of the changed line: ${JSON.stringify(editResult.caretSamples)}`,
  );
  assert.ok(
    editResult.caretSamples.some((sample) => {
      const [text, before] = sample.split('|');
      return text.startsWith('remove') && text.length > 0 && text.length < 9 && Number(before) === Array.from(text).length;
    }),
    `backspace caret should follow the shortening line end: ${JSON.stringify(editResult.caretSamples)}`,
  );
  assert.equal(editResult.indentTexts[0], '    const value = oldCall(alpha);');
  assert.equal(editResult.indentTexts[editResult.indentTexts.length - 1], '    const value = newCall(alpha);');
  assert.ok(editResult.indentTexts.length > 2, 'the indented line should be edited in place with intermediate states');
  assert.ok(
    editResult.indentTexts.every((text) => text.startsWith('    const ')),
    `shared indentation must stay untouched while the code changes: ${JSON.stringify(editResult.indentTexts)}`,
  );
  assert.deepEqual(
    await page.locator('.editor-stage-frame .code-text').allInnerTexts(),
    [
      'world',
      'context one',
      'context two',
      'context three',
      '    const value = newCall(alpha);',
      '    if (value > 0) {',
      '        return value;',
      '    }',
      'context four',
      'tail',
    ],
  );
  await page.screenshot({ path: path.join(OUT, '15-smart-edit-and-delete.png') });
  console.log('✓ smart edits keep indentation, morph edited lines in place, and pause after each displayed hunk block');

  await page.locator('.topbar-brand').click();
  await page.waitForSelector('.hub-root');
  await page.waitForFunction(() => document.querySelectorAll('.project-card').length === 2);
  const smartCard = page.locator('.project-card').filter({ hasText: 'e2e-smart-edit-source' });
  await smartCard.hover();
  await smartCard.locator('.project-delete').click();
  await smartCard.locator('.project-delete.is-confirming').click();
  await page.waitForFunction(() => document.querySelectorAll('.project-card').length === 1);

  // -------------------------------------------------------------------------
  // 10. Cross-slide continuity + Space skips the current animation and begins
  //     the next one instead of pausing.
  // -------------------------------------------------------------------------
  const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'demo', 'demo-project.json'), 'utf8'));
  const previousCommit = JSON.parse(JSON.stringify(fixture.slides[3]));
  const nextCommit = JSON.parse(JSON.stringify(fixture.slides[4]));
  previousCommit.id = 'e2e-continuity-prev';
  nextCommit.id = 'e2e-continuity-next';
  // Boundary file: previous slide's last file === next slide's first file.
  previousCommit.files = ['src/main.rs', 'src/lib.rs', 'src/bucket.rs'].map((filePath) =>
    previousCommit.files.find((file) => file.path === filePath),
  );
  nextCommit.files = ['src/bucket.rs', 'tests/refill.rs'].map((filePath) =>
    nextCommit.files.find((file) => file.path === filePath),
  );
  previousCommit.pauseMode = 'file';
  previousCommit.typingSpeed = 60;
  nextCommit.typingSpeed = 60;
  const continuityProject = {
    ...fixture,
    id: 'e2e-continuity',
    title: 'E2E continuity and Space skip',
    slides: [previousCommit, nextCommit],
  };
  await page.evaluate(async ({ project }) => {
    const response = await fetch(`/api/projects/${project.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(project),
    });
    if (!response.ok) throw new Error(`continuity fixture PUT failed: ${response.status}`);
  }, { project: continuityProject });
  await page.goto(`${BASE}/#/editor/e2e-continuity`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.editor-root');
  await page.waitForFunction(() => document.querySelectorAll('.story-item').length === 2);
  await page.locator('.mode-switch button').filter({ hasText: '放映' }).click();
  await page.waitForSelector('.deck-root');
  assert.match(await page.locator('.deck-top-count').innerText(), /01\s*\/\s*02/);
  await page.waitForSelector('.deck-phase-dot[data-phase="waiting"]');
  await page.keyboard.press('Space');
  await page.waitForSelector('.deck-phase-dot[data-phase="playing"]');
  await page.waitForTimeout(260);
  const beforeSkipTime = await page.locator('.deck-time').innerText();
  assert.equal(await page.locator('.deck-root .file-tab.is-active .tab-name').innerText(), 'main.rs');
  await page.keyboard.press('Space'); // playing: finish this animation and auto-start the next file animation
  await page.waitForSelector('.deck-phase-dot[data-phase="playing"]');
  assert.equal(await page.locator('.deck-phase-dot[data-phase="paused"]').count(), 0, 'Space during playback must not pause');
  await page.waitForFunction(() => document.querySelector('.deck-root .file-tab.is-active .tab-name')?.textContent === 'lib.rs');
  const afterSkipTime = await page.locator('.deck-time').innerText();
  assert.notEqual(afterSkipTime, beforeSkipTime, 'Space skip should fast-forward the timeline');
  await page.keyboard.press('ArrowRight'); // finish the remaining files
  await page.waitForSelector('.deck-phase-dot[data-phase="done"]');
  await page.waitForFunction(() => document.querySelector('.deck-root .file-tab.is-active .tab-name')?.textContent === 'bucket.rs');
  await page.waitForTimeout(220);
  const highlightRows = await page.locator('.deck-root .code-line.ln-inserted').count();
  assert.ok(highlightRows > 0, 'the first slide final should have green inserted-line highlights');
  const previousScroll = await page.locator('.deck-root .code-viewport').evaluate((el) => {
    const max = Math.max(0, el.scrollHeight - el.clientHeight);
    el.scrollTop = Math.min(90, Math.max(0, max - 2));
    return { actual: el.scrollTop, max };
  });
  assert.ok(previousScroll.max > 20, `boundary file viewport should be scrollable: ${JSON.stringify(previousScroll)}`);
  assert.ok(previousScroll.actual > 0, 'previous slide should manually sit at a non-zero scroll position');
  await page.waitForTimeout(140);
  assert.ok(Math.abs((await page.locator('.deck-root .code-viewport').evaluate((el) => el.scrollTop)) - previousScroll.actual) < 1);
  await page.evaluate(() => {
    const recorder = [];
    window.__handoffRecorder = recorder;
    const started = performance.now();
    const tick = () => {
      const rows = document.querySelectorAll('.deck-root .continuity-fading-highlight');
      if (rows.length) {
        recorder.push({
          t: Math.round(performance.now() - started),
          opacity: Number(getComputedStyle(rows[0], '::after').opacity),
          scrollTop: document.querySelector('.deck-root .code-viewport')?.scrollTop ?? -1,
        });
      }
      if (performance.now() - started < 1700) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => /02\s*\/\s*02/.test(document.querySelector('.deck-top-count')?.textContent ?? ''));
  await page.waitForSelector('.deck-phase-dot[data-phase="waiting"]');
  assert.equal(await page.locator('.deck-root .file-tab.is-active .tab-name').innerText(), 'bucket.rs');
  const handoff = await page.locator('.deck-root .code-viewport').evaluate((el) => ({
    scrollTop: el.scrollTop,
    fading: document.querySelectorAll('.deck-root .continuity-fading-highlight').length,
  }));
  assert.ok(Math.abs(handoff.scrollTop - previousScroll.actual) < 1, `continuity must keep the previous scrollTop: ${JSON.stringify({ handoff, previousScroll })}`);
  assert.equal(handoff.fading, highlightRows, 'the matching boundary file should start with the previous highlight fading out');
  await page.screenshot({ path: path.join(OUT, '16-continuity-highlight-fade.png') });
  await page.waitForTimeout(1400);
  const handoffRecorder = await page.evaluate(() => window.__handoffRecorder);
  assert.ok(handoffRecorder.length > 4, `highlight fade should be sampled over multiple frames: ${JSON.stringify(handoffRecorder.slice(0, 8))}`);
  assert.ok(handoffRecorder[0].opacity > 0.5, 'previous highlight should start visible');
  assert.ok(handoffRecorder[handoffRecorder.length - 1].opacity < 0.2, 'previous highlight should fade to transparent');
  assert.ok(new Set(handoffRecorder.map((sample) => Math.round(sample.opacity * 20) / 20)).size >= 3, 'highlight must fade gradually');
  assert.ok(handoffRecorder.every((sample) => Math.abs(sample.scrollTop - previousScroll.actual) < 1), 'scroll must stay put while the highlight fades');
  await page.evaluate(() => {
    const recorder = [];
    window.__continuityScroll = recorder;
    const started = performance.now();
    let running = true;
    window.__stopContinuityScroll = () => { running = false; };
    const tick = () => {
      const viewport = document.querySelector('.deck-root .code-viewport');
      if (viewport) recorder.push({ t: Math.round(performance.now() - started), top: viewport.scrollTop });
      if (running) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.keyboard.press('Space');
  await page.waitForSelector('.deck-phase-dot[data-phase="playing"]');
  await page.waitForTimeout(1550);
  const scrollRecorder = await page.evaluate(() => {
    window.__stopContinuityScroll?.();
    return window.__continuityScroll;
  });
  const distinctScrollTops = [];
  for (const sample of scrollRecorder) {
    const value = Math.round(sample.top * 10) / 10;
    if (!distinctScrollTops.includes(value)) distinctScrollTops.push(value);
  }
  assert.ok(distinctScrollTops.length >= 4, `the next animation should smoothly scroll to its new target: ${JSON.stringify(distinctScrollTops.slice(0, 24))}`);
  assert.ok(Math.abs(scrollRecorder[0].top - previousScroll.actual) < 2, 'the next animation should start from the preserved scroll position');
  assert.ok(Math.abs(scrollRecorder[scrollRecorder.length - 1].top - scrollRecorder[0].top) > 8, 'camera should move from the preserved position toward the new hunk');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.editor-root');
  await page.evaluate(async () => {
    await fetch('/api/projects/e2e-continuity', { method: 'DELETE' });
  });
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.hub-root');
  console.log('✓ Space skips the current animation into the next; matching commit boundary keeps scroll, fades old highlight, then smoothly scrolls');

  assert.deepEqual(errors, [], 'browser console/page errors: ' + errors.join('\n'));
  assert.deepEqual(externalRequests, [], 'offline export requested external URLs');
  console.log('\nALL E2E ASSERTIONS PASSED');
} catch (err) {
  console.error('\nE2E FAILED:', err);
  console.error('server log:\n' + server.getLog());
  process.exitCode = 1;
} finally {
  try { await offlineContext?.close(); } catch {}
  try { await browser?.close(); } catch {}
  try { server.child.kill(); } catch {}
}
