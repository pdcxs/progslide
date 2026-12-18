import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const ID_RE = /^[A-Za-z0-9_-]{1,100}$/;

export class StoreError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'StoreError';
    this.status = status;
  }
}

function summaryOf(project) {
  return {
    id: project.id,
    title: project.title || '未命名演示',
    subtitle: project.subtitle || '',
    slideCount: Array.isArray(project.slides) ? project.slides.length : 0,
    updatedAt: project.updatedAt || project.createdAt || new Date(0).toISOString(),
    repoName: project.source?.repoName || undefined,
    firstKind: project.slides?.[0]?.kind,
    theme: project.theme,
    appearance: project.appearance,
  };
}

export function createProjectStore(dataDir) {
  const projectsDir = path.join(dataDir, 'projects');
  const ensure = async () => fs.mkdir(projectsDir, { recursive: true });
  const fileFor = (id) => {
    if (typeof id !== 'string' || !ID_RE.test(id)) throw new StoreError('项目 ID 不合法。', 400);
    return path.join(projectsDir, `${id}.json`);
  };

  return {
    dataDir,
    projectsDir,

    async list() {
      await ensure();
      let names = [];
      try {
        names = await fs.readdir(projectsDir);
      } catch {
        return [];
      }
      const out = [];
      for (const name of names) {
        if (!name.endsWith('.json')) continue;
        try {
          const raw = await fs.readFile(path.join(projectsDir, name), 'utf8');
          const p = JSON.parse(raw);
          if (p && typeof p.id === 'string') out.push(summaryOf(p));
        } catch {
          // Ignore partially written or unrelated files.
        }
      }
      out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
      return out;
    },

    async get(id) {
      const file = fileFor(id);
      try {
        const raw = await fs.readFile(file, 'utf8');
        const project = JSON.parse(raw);
        if (!project || typeof project !== 'object' || project.id !== id) {
          throw new StoreError('项目文件格式不正确。', 500);
        }
        return project;
      } catch (err) {
        if (err instanceof StoreError) throw err;
        if (err && err.code === 'ENOENT') throw new StoreError('找不到这个项目，它可能已被删除。', 404);
        if (err instanceof SyntaxError) throw new StoreError('项目文件损坏，无法读取。', 500);
        throw err;
      }
    },

    async put(id, project) {
      const file = fileFor(id);
      if (!project || typeof project !== 'object' || Array.isArray(project)) {
        throw new StoreError('项目内容不正确。', 400);
      }
      if (project.id !== id) throw new StoreError('项目 ID 不一致。', 400);
      if (!Array.isArray(project.slides)) throw new StoreError('项目缺少幻灯片列表。', 400);
      if (typeof project.title !== 'string') throw new StoreError('项目缺少标题。', 400);
      if (project.slides.length > 2000) throw new StoreError('幻灯片数量超出限制。', 413);
      await ensure();
      const now = new Date().toISOString();
      const createdAt = typeof project.createdAt === 'string' ? project.createdAt : now;
      const saved = {
        ...project,
        version: 1,
        id,
        createdAt,
        updatedAt: now,
      };
      const tmp = `${file}.${crypto.randomBytes(5).toString('hex')}.tmp`;
      const raw = JSON.stringify(saved);
      await fs.writeFile(tmp, raw, 'utf8');
      try {
        await fs.rename(tmp, file);
      } catch (err) {
        // Some Windows setups refuse a rename over an existing file.
        try {
          await fs.rm(file, { force: true });
          await fs.rename(tmp, file);
        } catch {
          await fs.rm(tmp, { force: true });
          throw err;
        }
      }
      return saved;
    },

    async remove(id) {
      const file = fileFor(id);
      try {
        await fs.unlink(file);
        return { ok: true };
      } catch (err) {
        if (err && err.code === 'ENOENT') throw new StoreError('找不到这个项目。', 404);
        throw err;
      }
    },
  };
}
