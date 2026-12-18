export interface CanvasTemplate {
  id: string;
  name: string;
  description: string;
  html: string;
}

const COMMIT_GRAPH = `<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; overflow: hidden; background: #071018; color: #edf4ef; font-family: "Manrope", "Segoe UI", sans-serif; }
  .scene { position: relative; width: 100%; height: 100%; overflow: hidden;
    background: radial-gradient(900px 520px at 84% 12%, rgba(105,219,232,.16), transparent 66%),
      radial-gradient(900px 560px at 8% 96%, rgba(197,243,106,.10), transparent 66%), #071018; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .eyebrow { position: absolute; left: 5.6%; top: 8.4%; font: 600 12px/1 "JetBrains Mono", monospace; letter-spacing: .2em; color: #c5f36a; opacity: .88; }
  .title { position: absolute; left: 5.4%; top: 12.8%; margin: 0; font-size: clamp(30px, 5vw, 70px); font-weight: 680; letter-spacing: -.045em; line-height: 1; }
  .title em { font-style: normal; color: #c5f36a; }
  .caption { position: absolute; left: 5.6%; bottom: 6.5%; display: flex; align-items: center; gap: 12px; color: #94a8a5; font-size: clamp(12px, 1.45vw, 19px); letter-spacing: .01em; }
  .caption::before { content: ""; width: 28px; height: 1px; background: #c5f36a; }
  .badge { position: absolute; right: 5.6%; bottom: 6.7%; color: #6e8280; font: 500 clamp(10px, .95vw, 13px) "JetBrains Mono", monospace; letter-spacing: .08em; }
</style>
<div class="scene">
  <canvas id="graph" aria-label="An animated git commit graph"></canvas>
  <div class="eyebrow">EVERY COMMIT IS A POINT IN TIME</div>
  <h2 class="title">一次提交，<em>一个坐标。</em></h2>
  <div class="caption">代码不是一次写成，它是一连串选择留下的轨迹。</div>
  <div class="badge">LIVE CANVAS / GIT GRAPH</div>
</div>
<script>
(() => {
  const canvas = document.getElementById('graph');
  const ctx = canvas.getContext('2d');
  const FONT = '"JetBrains Mono", "Cascadia Code", Consolas, monospace';
  const order = ['m0', 'm1', 'm2', 'm3', 'b1', 'b2', 'm4', 'm5', 'm6', 'm7'];
  const nodes = {
    m0: { x: .12, y: .57, label: 'c0ffee', tag: 'init', color: 'lime' },
    m1: { x: .225, y: .57, label: '7a3e10', tag: 'feat', color: 'lime' },
    m2: { x: .33, y: .57, label: '2b96d1', tag: 'feat', color: 'lime' },
    m3: { x: .435, y: .57, label: '9e41a0', tag: 'fix', color: 'lime' },
    b1: { x: .49, y: .735, label: '8c2f11', tag: 'wip', color: 'cyan' },
    b2: { x: .595, y: .735, label: '5ad0e9', tag: 'fix', color: 'cyan' },
    m4: { x: .65, y: .57, label: 'f00d42', tag: 'merge', color: 'lime' },
    m5: { x: .755, y: .57, label: '19cafe', tag: 'docs', color: 'lime' },
    m6: { x: .86, y: .57, label: 'b4c0de', tag: 'refactor', color: 'lime' },
    m7: { x: .965, y: .57, label: 'v1.0', tag: 'release', color: 'lime' }
  };
  const colors = {
    lime: { line: 'rgba(197,243,106,.62)', node: '#c5f36a', glow: 'rgba(197,243,106,.18)', text: '#dff7b6' },
    cyan: { line: 'rgba(105,219,232,.62)', node: '#69dbe8', glow: 'rgba(105,219,232,.18)', text: '#c4f4fa' }
  };
  const edges = [
    ['m0', 'm1'], ['m1', 'm2'], ['m2', 'm3'], ['m3', 'b1'], ['b1', 'b2'], ['b2', 'm4'],
    ['m3', 'm4'], ['m4', 'm5'], ['m5', 'm6'], ['m6', 'm7']
  ];
  const STEP = .43;
  const CYCLE = 9.2;
  const start = performance.now();
  let w = 0, h = 0;
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  function pos(key) { const n = nodes[key]; return { x: n.x * w, y: n.y * h }; }
  function drawGrid(t) {
    const gap = Math.max(28, Math.min(44, w / 30));
    ctx.fillStyle = 'rgba(184,214,205,.085)';
    for (let x = gap; x < w; x += gap) {
      for (let y = gap; y < h; y += gap) {
        const tw = .55 + .45 * Math.sin((x + y) * .013 + t * .7);
        ctx.globalAlpha = tw * .55;
        ctx.fillRect(x, y, 1.2, 1.2);
      }
    }
    ctx.globalAlpha = 1;
  }
  function drawEdge(a, b, p, color) {
    if (p <= 0) return;
    const A = pos(a), B = pos(b);
    const ex = A.x + (B.x - A.x) * ease(p);
    const ey = A.y + (B.y - A.y) * ease(p);
    ctx.save();
    ctx.strokeStyle = colors[color].line;
    ctx.lineWidth = Math.max(1.25, w * .0016);
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (Math.abs(A.y - B.y) > 1) {
      const mx = A.x + (B.x - A.x) * .5;
      ctx.moveTo(A.x, A.y);
      ctx.bezierCurveTo(mx, A.y, mx, B.y, A.x + (B.x - A.x) * .35, A.y + (B.y - A.y) * ease(clamp(p * 2, 0, 1)));
      if (p > .5) {
        ctx.moveTo(A.x + (B.x - A.x) * .35, A.y + (B.y - A.y));
        ctx.lineTo(ex, ey);
      }
    } else {
      ctx.moveTo(A.x, A.y);
      ctx.lineTo(ex, ey);
    }
    ctx.stroke();
    if (p > .12 && p < .98) {
      ctx.fillStyle = colors[color].node;
      ctx.globalAlpha = .8;
      ctx.beginPath(); ctx.arc(ex, ey, Math.max(1.8, w * .0024), 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  function drawNode(key, appear, t, isLatest) {
    if (appear <= 0) return;
    const n = nodes[key];
    const p = pos(key);
    const fade = ease(appear);
    const pop = .72 + .28 * ease(clamp(appear * 1.4, 0, 1));
    const c = colors[n.color];
    const r = Math.max(5.5, w * .0072) * pop;
    ctx.save();
    if (isLatest || key === 'm7') {
      const pulse = (t * .55) % 1;
      ctx.strokeStyle = c.node; ctx.globalAlpha = (1 - pulse) * .42;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, r + pulse * 24, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.globalAlpha = fade;
    const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4.2);
    halo.addColorStop(0, c.glow); halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(p.x, p.y, r * 4.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0a161c';
    ctx.strokeStyle = c.node;
    ctx.lineWidth = Math.max(1.8, w * .002);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = n.tag === 'release' || key === 'm4' ? c.node : '#eaf3ee';
    ctx.beginPath(); ctx.arc(p.x, p.y, r * .34, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = 'center';
    const fs = Math.max(10, Math.min(15, w * .0097));
    ctx.font = '600 ' + fs + 'px ' + FONT;
    ctx.fillStyle = c.text;
    ctx.globalAlpha = fade * .95;
    ctx.fillText(n.label, p.x, p.y + r + fs * 1.8);
    ctx.font = '500 ' + (fs * .76) + 'px ' + FONT;
    ctx.fillStyle = '#7c918e';
    ctx.fillText(n.tag, p.x, p.y - r - fs * .8);
    ctx.restore();
  }
  function frame(now) {
    const t = ((now - start) / 1000) % CYCLE;
    const stepF = Math.min(order.length + .7, t / STEP);
    ctx.clearRect(0, 0, w, h);
    drawGrid(t);
    const index = Object.fromEntries(order.map((k, i) => [k, i]));
    for (const [a, b] of edges) {
      const targetAt = index[b];
      const lag = b === 'm4' && a === 'm3' ? 2.7 : .55;
      const p = ease(clamp((stepF - targetAt + lag) / 1.1, 0, 1));
      const color = b === 'b1' || b === 'b2' || (b === 'm4' && a === 'b2') ? 'cyan' : 'lime';
      drawEdge(a, b, p, color);
    }
    let latest = null;
    for (let i = 0; i < order.length; i++) {
      const appear = clamp(stepF - i, 0, 1);
      if (appear > 0) latest = order[i];
      drawNode(order[i], appear, t, i === order.length - 1 || order[i] === latest);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>`;

const BLANK = `<style>
  html, body { margin: 0; height: 100%; background: #081017; color: #eaf3ee; font-family: "Manrope", "Segoe UI", sans-serif; }
  body { display: grid; place-items: center; }
  .hint { max-width: 560px; padding: 36px; border: 1px dashed rgba(197,243,106,.36); border-radius: 20px; text-align: center; line-height: 1.7; }
  code { color: #c5f36a; font-family: "JetBrains Mono", monospace; font-size: .9em; }
</style>
<div class="hint">
  <div style="font-size: 22px; font-weight: 650; margin-bottom: 8px;">这里是你的 Canvas</div>
  在右侧编辑 HTML、CSS 和 JavaScript。把 <code>&lt;canvas&gt;</code> 或任意 DOM 组件放进来，它们会在隔离的沙箱中运行。
</div>`;

export const CANVAS_TEMPLATES: CanvasTemplate[] = [
  {
    id: 'commit-graph',
    name: '动态提交图',
    description: 'Canvas 绘制的时间线：节点依次出现，分支汇入主线。',
    html: COMMIT_GRAPH,
  },
  {
    id: 'blank',
    name: '空白画布',
    description: '从一个干净的 HTML 文档开始。',
    html: BLANK,
  },
];

export const DEFAULT_CANVAS_HTML = COMMIT_GRAPH;
