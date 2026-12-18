import playerRuntime from '../generated/player/player.js?raw';
import type { Project } from '../shared/types';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Keep presentation content, but strip local machine paths from shared files. */
export function projectForExport(project: Project): Project {
  return {
    ...project,
    source: project.source?.repoName ? { repoName: project.source.repoName } : {},
  };
}

/**
 * Produce a completely self-contained HTML document: the project, fonts,
 * styles, renderer and player runtime are all inlined. No network is needed.
 */
export function buildStandaloneHtml(project: Project): string {
  const clean = projectForExport(project);
  const json = JSON.stringify(clean)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  // Defensive: an inline classic script must never contain a literal end tag.
  const runtime = playerRuntime.replace(/<\/script/gi, '<\\/script');
  const title = escapeHtml(project.title || 'ProgSlide 演示');
  const description = escapeHtml(project.subtitle || '由 ProgSlide 导出的离线代码故事演示。');
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="color-scheme" content="dark">',
    `<meta name="description" content="${description}">`,
    `<title>${title} · ProgSlide</title>`,
    '<style>html,body{margin:0;height:100%;background:#050a0e;overflow:hidden}#progslide-root{width:100vw;height:100vh}</style>',
    '</head>',
    '<body>',
    '<div id="progslide-root"></div>',
    `<script>window.__PROGSLIDE_PROJECT__=${json};</script>`,
    `<script>${runtime}</script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

export function exportFileName(project: Project): string {
  const base = (project.title || 'progslide')
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 56);
  return `${base || 'progslide'}-progslide.html`;
}

/** Build the file, trigger a browser download, and return its byte size. */
export function downloadStandaloneHtml(project: Project): number {
  const html = buildStandaloneHtml(project);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = exportFileName(project);
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  return blob.size;
}
