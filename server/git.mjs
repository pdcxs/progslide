import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const execFileAsync = promisify(execFile);
const MAX_BUFFER = 64 * 1024 * 1024;
const MAX_FILE_BYTES = 160 * 1024;
const MAX_FILES_PER_COMMIT = 160;
const MAX_CONTEXT_FILES = 160;
const MAX_TREE_FILES = 20000;
const MAX_HISTORY = 100;

export class GitError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'GitError';
    this.status = status;
  }
}

async function rawGit(args, cwd, options = {}) {
  try {
    const { stdout } = await execFileAsync('git', ['-c', 'core.quotepath=false', ...args], {
      cwd,
      encoding: 'buffer',
      maxBuffer: options.maxBuffer ?? MAX_BUFFER,
      windowsHide: true,
      timeout: options.timeout ?? 45000,
    });
    return stdout;
  } catch (err) {
    if (err && (err.code === 'ENOENT' || err.code === 'EPERM')) {
      throw new GitError(
        err.code === 'ENOENT'
          ? '未找到 git 命令。请先安装 Git，并确认 git 已加入系统 PATH。'
          : '无法启动 git 进程。请检查本机安全软件或沙箱是否阻止了 ProgSlide 调用 Git。',
        500,
      );
    }
    const stderr = Buffer.isBuffer(err?.stderr) ? err.stderr.toString('utf8') : String(err?.stderr ?? '');
    const stdout = Buffer.isBuffer(err?.stdout) ? err.stdout.toString('utf8') : String(err?.stdout ?? '');
    const detail = (stderr || stdout || err?.message || '').trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 420);
    if (err?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
      throw new GitError('Git 输出过大，无法读取。请尝试选择一个更小的提交。', 413);
    }
    if (err?.killed || err?.signal === 'SIGTERM') {
      throw new GitError('读取 Git 历史超时。请稍后重试，或确认仓库体积不要过大。', 504);
    }
    if (/not a git repository/i.test(detail)) {
      throw new GitError('这个文件夹不在 Git 仓库中。请输入仓库根目录，或任意位于仓库内的文件夹。', 400);
    }
    if (/unknown revision|bad revision|bad object|not a valid object|needed a single revision|not a valid object name/i.test(detail)) {
      throw new GitError('找不到这个提交。请刷新提交列表后再试。', 404);
    }
    throw new GitError(`Git 读取失败：${detail || '未知错误'}`, 400);
  }
}

async function gitText(args, cwd, options) {
  return (await rawGit(args, cwd, options)).toString('utf8');
}

function cleanInputPath(input) {
  if (typeof input !== 'string') return '';
  let p = input.trim();
  if ((p.startsWith('"') && p.endsWith('"')) || (p.startsWith("'") && p.endsWith("'"))) {
    p = p.slice(1, -1);
  }
  if (!p) return '';
  if (p === '~') p = os.homedir();
  else if (/^~[\\/]/.test(p)) p = path.join(os.homedir(), p.slice(2));
  return p;
}

/** Resolve any directory inside a work tree to the repository root. */
export async function resolveRepo(input) {
  const p = cleanInputPath(input);
  if (!p) throw new GitError('请输入本地 Git 仓库的文件夹路径。', 400);
  const abs = path.resolve(p);
  let stat;
  try {
    stat = await fs.stat(abs);
  } catch {
    throw new GitError('找不到这个文件夹，请检查路径是否正确。', 400);
  }
  if (!stat.isDirectory()) throw new GitError('这个路径不是文件夹，请输入 Git 仓库所在的文件夹。', 400);
  let top;
  try {
    top = (await gitText(['rev-parse', '--show-toplevel'], abs)).trim();
  } catch (err) {
    if (err instanceof GitError) throw err;
    throw new GitError('无法读取该文件夹的 Git 信息。', 400);
  }
  if (!top) throw new GitError('这个文件夹不在 Git 仓库中。', 400);
  const root = path.resolve(top);
  return { root, name: path.basename(root) };
}

function parseLog(raw) {
  const records = raw.split('\x1e');
  const commits = [];
  for (const record of records) {
    const cleaned = record.replace(/^\r?\n/, '');
    if (!cleaned) continue;
    const fields = cleaned.split('\x1f');
    if (fields.length < 8) continue;
    const [hash, shortHash, parents, author, email, date, subject, ...rest] = fields;
    commits.push({
      hash: hash.trim(),
      shortHash: shortHash.trim(),
      parents: parents.trim() ? parents.trim().split(/\s+/) : [],
      author: author.trim(),
      email: email.trim(),
      date: date.trim(),
      subject: subject.trim(),
      body: rest.join('\x1f').trim(),
    });
  }
  return commits;
}

export async function inspectRepo(input, options = {}) {
  const { root, name } = await resolveRepo(input);
  const limit = Math.max(1, Math.min(MAX_HISTORY, options.limit ?? 80));
  let head;
  try {
    head = (await gitText(['rev-parse', '--verify', 'HEAD^{commit}'], root)).trim();
  } catch (err) {
    if (err instanceof GitError) {
      throw new GitError('这个仓库还没有任何提交。先做一次 git commit，再来导入吧。', 400);
    }
    throw err;
  }
  let branch = '';
  try {
    const b = (await gitText(['rev-parse', '--abbrev-ref', 'HEAD'], root)).trim();
    branch = b === 'HEAD' ? '' : b;
  } catch {
    branch = '';
  }
  const raw = await gitText(
    ['log', `-n`, String(limit), '--date=iso-strict', '--pretty=format:%H%x1f%h%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%s%x1f%b%x1e', 'HEAD'],
    root,
  );
  const commits = parseLog(raw);
  let totalCommits = commits.length;
  try {
    totalCommits = Number((await gitText(['rev-list', '--count', 'HEAD'], root)).trim()) || commits.length;
  } catch {
    // Counting is only informational; the log itself is sufficient.
  }
  return {
    root,
    name,
    branch,
    head,
    commits,
    totalCommits,
    truncated: totalCommits > commits.length,
  };
}

async function listTree(root, rev) {
  if (!rev) return { paths: [], truncated: false };
  const buf = await rawGit(['ls-tree', '-r', '--name-only', '-z', rev], root);
  const all = buf.toString('utf8').split('\0').filter(Boolean);
  return { paths: all.slice(0, MAX_TREE_FILES), truncated: all.length > MAX_TREE_FILES };
}

async function commitMeta(root, rev) {
  const raw = await gitText(
    ['show', '-s', '--date=iso-strict', '--pretty=format:%H%x1f%h%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%s%x1f%b', rev],
    root,
  );
  const fields = raw.split('\x1f');
  if (fields.length < 8) throw new GitError('无法解析该提交的信息。', 500);
  const [hash, shortHash, parents, author, email, date, subject, ...body] = fields;
  return {
    hash: hash.trim(),
    shortHash: shortHash.trim(),
    parents: parents.trim() ? parents.trim().split(/\s+/) : [],
    author: author.trim(),
    email: email.trim(),
    date: date.trim(),
    subject: subject.trim(),
    body: body.join('\x1f').trim(),
  };
}

function decodeUtf8(buf) {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    return text;
  } catch {
    return null;
  }
}

/**
 * Read a text blob at a revision. Returns { content } or { omitted: reason }.
 * A null revision represents the empty side of an added/deleted file.
 */
async function readTextAt(root, rev, filePath) {
  if (!rev) return { content: '' };
  const spec = `${rev}:${filePath}`;
  let size;
  try {
    size = Number((await gitText(['cat-file', '-s', spec], root)).trim());
  } catch {
    return { omitted: '无法读取这个版本的文件内容' };
  }
  if (!Number.isFinite(size)) return { omitted: '无法读取文件大小' };
  if (size > MAX_FILE_BYTES) return { omitted: '文件过大（超过 160 KB）' };
  let buf;
  try {
    buf = await rawGit(['cat-file', 'blob', spec], root, { maxBuffer: MAX_FILE_BYTES + 1024 * 1024 });
  } catch {
    return { omitted: '文件过大或无法读取' };
  }
  if (buf.includes(0)) return { omitted: '二进制文件' };
  const text = decodeUtf8(buf);
  if (text === null) return { omitted: '非 UTF-8 文本文件' };
  return { content: text.replace(/^\uFEFF/, '') };
}

function parseNameStatus(buf) {
  const tokens = buf.toString('utf8').split('\0');
  if (tokens[tokens.length - 1] === '') tokens.pop();
  const out = [];
  let i = 0;
  while (i < tokens.length) {
    const statusToken = tokens[i++] || '';
    const code = statusToken[0];
    if (!code) continue;
    if (code === 'R' || code === 'C') {
      const from = tokens[i++] ?? '';
      const to = tokens[i++] ?? '';
      out.push({ code, from, to });
    } else {
      const p = tokens[i++] ?? '';
      out.push({ code, from: p, to: p });
    }
  }
  return out;
}

/**
 * Read everything ProgSlide needs for one commit: metadata, changed text files
 * with their before/after contents, and full file lists for the explorer.
 * The repository is never modified.
 */
export async function getCommitDetails(input, revision) {
  if (typeof revision !== 'string' || !/^[0-9a-fA-F]{4,64}$/.test(revision)) {
    throw new GitError('提交标识格式不正确。', 400);
  }
  const { root, name } = await resolveRepo(input);
  let fullHash;
  try {
    fullHash = (await gitText(['rev-parse', '--verify', `${revision}^{commit}`], root)).trim();
  } catch (err) {
    if (err instanceof GitError) throw err;
    throw new GitError('找不到这个提交。', 404);
  }
  const commit = await commitMeta(root, fullHash);
  const parent = commit.parents[0] ?? null;

  let diffArgs;
  if (parent) {
    diffArgs = ['diff-tree', '--no-commit-id', '--name-status', '-r', '-M', '-z', parent, fullHash];
  } else {
    diffArgs = ['diff-tree', '--root', '--no-commit-id', '--name-status', '-r', '-M', '-z', fullHash];
  }
  const changed = parseNameStatus(await rawGit(diffArgs, root));

  const [treeBefore, treeAfter] = await Promise.all([listTree(root, parent), listTree(root, fullHash)]);
  const files = [];
  const omitted = [];

  let processed = 0;
  for (const item of changed) {
    const code = item.code;
    let status = 'modified';
    let oldPath = item.from;
    let newPath = item.to;
    if (code === 'A' || code === 'C') {
      status = 'added';
      if (code === 'C') oldPath = newPath;
    } else if (code === 'D') {
      status = 'deleted';
    } else if (code === 'R') {
      status = 'renamed';
    } else if (code === 'T') {
      status = 'modified';
    }

    if (processed >= MAX_FILES_PER_COMMIT) {
      omitted.push({ path: newPath, reason: '单次提交变更文件过多，未自动纳入' });
      continue;
    }
    processed++;

    const oldRev = status === 'added' ? null : parent;
    const newRev = status === 'deleted' ? null : fullHash;
    const oldRes = await readTextAt(root, oldRev, status === 'added' ? newPath : oldPath);
    if (oldRes.omitted) {
      omitted.push({ path: newPath, reason: oldRes.omitted });
      continue;
    }
    const newRes = await readTextAt(root, newRev, newPath);
    if (newRes.omitted) {
      omitted.push({ path: newPath, reason: newRes.omitted });
      continue;
    }
    files.push({
      path: newPath,
      oldPath: status === 'added' ? newPath : oldPath,
      status,
      oldContent: oldRes.content ?? '',
      newContent: newRes.content ?? '',
    });
  }

  // Every slide should be able to browse the whole repository snapshot, not
  // just the changed files. Unchanged files are read from the commit tree; if
  // there are very many, later ones still appear as file names with a reason.
  const changedSnapshotPaths = new Set(files.map((file) => file.path));
  const contextCandidates = treeAfter.paths.filter((filePath) => !changedSnapshotPaths.has(filePath));
  const contextFiles = [];
  for (let i = 0; i < contextCandidates.length; i++) {
    const filePath = contextCandidates[i];
    if (i >= MAX_CONTEXT_FILES) {
      contextFiles.push({ path: filePath, content: '', omitted: '未改动的文件较多，仅显示文件名' });
      continue;
    }
    const res = await readTextAt(root, fullHash, filePath);
    contextFiles.push({
      path: filePath,
      content: res.omitted ? '' : res.content ?? '',
      ...(res.omitted ? { omitted: res.omitted } : {}),
    });
  }

  return {
    hash: fullHash,
    repoName: name,
    commit,
    parent,
    files,
    contextFiles,
    omitted,
    treeBefore: treeBefore.paths,
    treeAfter: treeAfter.paths,
    treeTruncated: treeBefore.truncated || treeAfter.truncated,
    changesTotal: changed.length,
  };
}
