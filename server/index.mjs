import express from 'express';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GitError, getCommitDetails, inspectRepo } from './git.mjs';
import { StoreError, createProjectStore } from './projects.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, '..');

export function createApp(options = {}) {
  const dataDir = path.resolve(options.dataDir ?? process.env.PROGSLIDE_DATA_DIR ?? path.join(projectRoot, '.progslide-data'));
  const distDir = path.resolve(options.distDir ?? path.join(projectRoot, 'dist'));
  const demoFile = path.resolve(options.demoFile ?? path.join(projectRoot, 'demo', 'demo-project.json'));
  const store = createProjectStore(dataDir);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, name: 'progslide', version: '0.1.0' });
  });

  app.post('/api/git/inspect', async (req, res) => {
    const result = await inspectRepo(req.body?.path);
    res.json(result);
  });

  app.post('/api/git/commit', async (req, res) => {
    const result = await getCommitDetails(req.body?.repo ?? req.body?.path, req.body?.hash);
    res.json(result);
  });

  app.get('/api/projects', async (_req, res) => {
    res.json({ projects: await store.list() });
  });

  app.get('/api/projects/:id', async (req, res) => {
    res.json(await store.get(req.params.id));
  });

  app.put('/api/projects/:id', async (req, res) => {
    const saved = await store.put(req.params.id, req.body);
    res.json(saved);
  });

  app.delete('/api/projects/:id', async (req, res) => {
    res.json(await store.remove(req.params.id));
  });

  app.get('/api/demo', async (_req, res) => {
    try {
      const raw = await fsp.readFile(demoFile, 'utf8');
      res.type('application/json').send(raw);
    } catch {
      res.status(404).json({ error: '示例项目尚未生成。请运行 npm run demo。' });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: '接口不存在。' });
  });

  if (fs.existsSync(distDir)) {
    // The HTML shell references content-hashed assets. Never let a browser keep
    // an old shell after a rebuild; the hashed assets themselves can revalidate.
    app.use((req, res, next) => {
      if (req.method === 'GET' && (req.path === '/' || req.path === '/index.html')) {
        res.setHeader('Cache-Control', 'no-store');
      }
      next();
    });
    app.use(express.static(distDir, { maxAge: 0, index: 'index.html' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      const index = path.join(distDir, 'index.html');
      if (fs.existsSync(index)) return res.sendFile(index, { headers: { 'Cache-Control': 'no-store' } });
      next();
    });
  }

  // Express error handler. All API failures are JSON with a readable message.
  app.use((err, _req, res, _next) => {
    if (res.headersSent) return;
    let status = 500;
    let message = '服务器遇到了未知错误。';
    if (err instanceof GitError || err instanceof StoreError) {
      status = err.status || 400;
      message = err.message;
    } else if (err?.type === 'entity.too.large') {
      status = 413;
      message = '请求内容过大，无法保存这个项目。';
    } else if (err instanceof SyntaxError) {
      status = 400;
      message = '请求的数据格式不正确。';
    } else {
      console.error('[progslide]', err);
    }
    res.status(status).json({ error: message });
  });

  return { app, store, dataDir, distDir, demoFile };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { app } = createApp();
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || '127.0.0.1';
  app.listen(port, host, () => {
    console.log(`ProgSlide is running at http://${host}:${port}`);
  });
}
