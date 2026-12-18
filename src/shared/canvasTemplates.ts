export interface CanvasTemplate {
  id: string;
  name: string;
  description: string;
  html: string;
}

const COMMIT_GRAPH = `<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; overflow: hidden; background: var(--th-bg, #071018); color: var(--th-text, #edf4ef); font-family: var(--font-ui, "Manrope", "Segoe UI", sans-serif); }
  .scene { position: relative; width: 100%; height: 100%; overflow: hidden;
    background: radial-gradient(900px 520px at 84% 12%, rgba(var(--th-accent2-rgb, 105, 219, 232), .16), transparent 66%),
      radial-gradient(900px 560px at 8% 96%, rgba(var(--th-accent-rgb, 197, 243, 106), .10), transparent 66%), var(--th-bg, #071018); }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .eyebrow { position: absolute; left: 5.6%; top: 8.4%; font: 600 12px/1 var(--font-mono, "JetBrains Mono", monospace); letter-spacing: .2em; color: var(--th-accent, #c5f36a); opacity: .88; }
  .title { position: absolute; left: 5.4%; top: 12.8%; margin: 0; color: var(--th-text, #edf4ef); font-size: clamp(30px, 5vw, 70px); font-weight: 680; letter-spacing: -.045em; line-height: 1; }
  .title em { font-style: normal; color: var(--th-accent, #c5f36a); }
  .caption { position: absolute; left: 5.6%; bottom: 6.5%; display: flex; align-items: center; gap: 12px; color: var(--th-text-muted, #94a8a5); font-size: clamp(12px, 1.45vw, 19px); letter-spacing: .01em; }
  .caption::before { content: ""; width: 28px; height: 1px; background: var(--th-accent, #c5f36a); }
  .badge { position: absolute; right: 5.6%; bottom: 6.7%; color: var(--th-text-faint, #6e8280); font: 500 clamp(10px, .95vw, 13px) var(--font-mono, "JetBrains Mono", monospace); letter-spacing: .08em; }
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
  const rootStyle = getComputedStyle(document.documentElement);
  const readVar = (name, fallback) => rootStyle.getPropertyValue(name).trim() || fallback;
  const palette = { bg: readVar('--th-bg', '#071018'), text: readVar('--th-text', '#edf4ef'), surface: readVar('--th-surface', '#10202a'), faint: readVar('--th-text-faint', '#6e8280'), accent: readVar('--th-accent', '#c5f36a'), accent2: readVar('--th-accent2', '#69dbe8'), accentRgb: readVar('--th-accent-rgb', '197,243,106'), accent2Rgb: readVar('--th-accent2-rgb', '105,219,232'), overlayRgb: readVar('--th-overlay-rgb', '184,214,205') };
  const rgba = (rgb, alpha) => 'rgba(' + rgb + ',' + alpha + ')';
  const FONT = rootStyle.getPropertyValue('--font-mono').trim() || '"JetBrains Mono", "Cascadia Code", Consolas, monospace';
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
    lime: { line: rgba(palette.accentRgb, '.62'), node: palette.accent, glow: rgba(palette.accentRgb, '.18'), text: palette.accent },
    cyan: { line: rgba(palette.accent2Rgb, '.62'), node: palette.accent2, glow: rgba(palette.accent2Rgb, '.18'), text: palette.accent2 }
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
    ctx.fillStyle = rgba(palette.overlayRgb, '.085');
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
    halo.addColorStop(0, c.glow); halo.addColorStop(1, rgba(palette.overlayRgb, '0'));
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(p.x, p.y, r * 4.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = palette.surface;
    ctx.strokeStyle = c.node;
    ctx.lineWidth = Math.max(1.8, w * .002);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = n.tag === 'release' || key === 'm4' ? c.node : palette.text;
    ctx.beginPath(); ctx.arc(p.x, p.y, r * .34, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = 'center';
    const fs = Math.max(10, Math.min(15, w * .0097));
    ctx.font = '600 ' + fs + 'px ' + FONT;
    ctx.fillStyle = c.text;
    ctx.globalAlpha = fade * .95;
    ctx.fillText(n.label, p.x, p.y + r + fs * 1.8);
    ctx.font = '500 ' + (fs * .76) + 'px ' + FONT;
    ctx.fillStyle = palette.faint;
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

const POINTER_ARROW = `<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; overflow: hidden; background: var(--th-bg, #071018); color: var(--th-text, #edf4ef); font-family: var(--font-ui, "Manrope", "Segoe UI", sans-serif); }
  .scene { position: relative; width: 100%; height: 100%; overflow: hidden;
    background: radial-gradient(860px 520px at 80% 16%, rgba(var(--th-accent2-rgb, 105, 219, 232), .15), transparent 68%),
      radial-gradient(760px 520px at 12% 94%, rgba(var(--th-accent-rgb, 197, 243, 106), .11), transparent 68%), var(--th-bg, #071018); }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; cursor: crosshair; outline: none; }
  .copy { position: absolute; inset: 0; pointer-events: none; }
  .eyebrow { position: absolute; left: 5.6%; top: 8.4%; font: 600 12px/1 var(--font-mono, "JetBrains Mono", Consolas, monospace); letter-spacing: .2em; color: var(--th-accent, #c5f36a); opacity: .9; }
  h2 { position: absolute; left: 5.4%; top: 12.6%; margin: 0; max-width: 82%; color: var(--th-text, #edf4ef); font-size: clamp(28px, 4.6vw, 64px); font-weight: 680; letter-spacing: -.045em; line-height: 1.05; }
  h2 em { font-style: normal; color: var(--th-accent, #c5f36a); }
  .sub { position: absolute; left: 5.6%; top: 31%; margin: 0; color: var(--th-text-soft, #a5bbb4); font-size: clamp(12px, 1.45vw, 19px); }
  .hints { position: absolute; left: 5.6%; bottom: 6%; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 17px; color: var(--th-text-muted, #92a9a1); font-size: clamp(11px, 1.08vw, 15px); }
  kbd { display: inline-block; padding: 4px 7px; border: 1px solid rgba(var(--th-accent-rgb, 197, 243, 106), .28); border-radius: 6px; background: var(--th-bg, #071018); color: var(--th-accent, #c5f36a); font: 600 10px/1 var(--font-mono, "JetBrains Mono", Consolas, monospace); }
  .status { position: absolute; right: 5.6%; bottom: 6%; display: flex; align-items: center; gap: 9px; color: var(--th-text-muted, #7c938d); font: 500 clamp(10px, .95vw, 13px) var(--font-mono, "JetBrains Mono", Consolas, monospace); letter-spacing: .06em; }
  .status b { color: var(--th-accent2, #69dbe8); font-size: 1.3em; }
  .pulse-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--th-accent, #c5f36a); box-shadow: 0 0 12px rgba(var(--th-accent-rgb, 197, 243, 106), .65); }
</style>
<div class="scene">
  <canvas id="graph" tabindex="0" aria-label="Pointer-following interactive canvas: move the mouse, click or use the arrow keys"></canvas>
  <div class="copy">
    <div class="eyebrow">LIVE CANVAS / POINTER LAB</div>
    <h2>跟着你的指针，<em>画一条轨迹。</em></h2>
    <p class="sub">箭头会平滑地指向鼠标或键盘光标；点击一下，留下一个提交节点。</p>
    <div class="hints">
      <span><kbd>移动鼠标</kbd> 指向</span>
      <span><kbd>点击</kbd> 提交</span>
      <span><kbd>← ↑ ↓ →</kbd> 移动键盘目标</span>
      <span><kbd>Space</kbd> / <kbd>Enter</kbd> 提交</span>
      <span><kbd>R</kbd> 重置</span>
    </div>
    <div class="status"><span class="pulse-dot"></span><span id="mode">鼠标跟随</span><span>·</span><b id="commitCount">0</b><span>commits</span></div>
  </div>
</div>
<script>
(() => {
  const canvas = document.getElementById('graph');
  const ctx = canvas.getContext('2d');
  const countEl = document.getElementById('commitCount');
  const modeEl = document.getElementById('mode');
  const rootStyle = getComputedStyle(document.documentElement);
  const readVar = (name, fallback) => rootStyle.getPropertyValue(name).trim() || fallback;
  const palette = { text: readVar('--th-text', '#edf4ef'), surface: readVar('--th-surface', '#10202a'), faint: readVar('--th-text-faint', '#7c938d'), accent: readVar('--th-accent', '#c5f36a'), accent2: readVar('--th-accent2', '#69dbe8'), accentRgb: readVar('--th-accent-rgb', '197,243,106'), overlayRgb: readVar('--th-overlay-rgb', '184,214,205') };
  const rgba = (rgb, alpha) => 'rgba(' + rgb + ',' + alpha + ')';
  const MONO = rootStyle.getPropertyValue('--font-mono').trim() || '"JetBrains Mono", Consolas, monospace';
  let w = 0, h = 0;
  let target = { x: .64, y: .53 };
  let keyboardTarget = { x: .64, y: .53 };
  let pointer = { x: .64, y: .53 };
  let mouseMode = true;
  let commits = 0;
  let ripples = [];
  let trail = [];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();
  function setPointerFromMouse(e) {
    const r = canvas.getBoundingClientRect();
    target.x = clamp((e.clientX - r.left) / r.width, 0, 1);
    target.y = clamp((e.clientY - r.top) / r.height, 0, 1);
    keyboardTarget = { ...target };
    mouseMode = true;
    modeEl.textContent = '鼠标跟随';
  }
  function commit() {
    commits += 1;
    countEl.textContent = String(commits);
    const sx = pointer.x * w, sy = pointer.y * h;
    ripples.push({ x: sx, y: sy, born: performance.now(), n: commits });
    if (ripples.length > 14) ripples.shift();
  }
  canvas.addEventListener('pointermove', setPointerFromMouse);
  canvas.addEventListener('pointerdown', (e) => {
    setPointerFromMouse(e);
    commit();
  });
  window.addEventListener('pointerleave', () => {
    mouseMode = false;
    target = { ...keyboardTarget };
    modeEl.textContent = '键盘控制';
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      commit();
      return;
    }
    if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      commits = 0;
      countEl.textContent = '0';
      ripples = [];
      trail = [];
      keyboardTarget = { x: .64, y: .53 };
      target = { ...keyboardTarget };
      mouseMode = false;
      modeEl.textContent = '键盘控制';
      return;
    }
    const step = .045;
    let moved = false;
    if (e.key === 'ArrowLeft') { keyboardTarget.x = clamp(keyboardTarget.x - step, .04, .96); moved = true; }
    if (e.key === 'ArrowRight') { keyboardTarget.x = clamp(keyboardTarget.x + step, .04, .96); moved = true; }
    if (e.key === 'ArrowUp') { keyboardTarget.y = clamp(keyboardTarget.y - step, .08, .9); moved = true; }
    if (e.key === 'ArrowDown') { keyboardTarget.y = clamp(keyboardTarget.y + step, .08, .9); moved = true; }
    if (moved) {
      e.preventDefault();
      mouseMode = false;
      target = { ...keyboardTarget };
      modeEl.textContent = '键盘移动';
    }
  });
  function drawGrid(t) {
    const gap = Math.max(30, Math.min(48, w / 27));
    ctx.fillStyle = rgba(palette.overlayRgb, '.12');
    for (let x = gap; x < w; x += gap) {
      for (let y = gap; y < h; y += gap) {
        const tw = .55 + .45 * Math.sin((x + y) * .013 + t * .8);
        ctx.globalAlpha = tw * .45;
        ctx.fillRect(x, y, 1.2, 1.2);
      }
    }
    ctx.globalAlpha = 1;
  }
  function frame(now) {
    const t = now / 1000;
    pointer.x += (target.x - pointer.x) * .105;
    pointer.y += (target.y - pointer.y) * .105;
    const sx = w * .11, sy = h * .79;
    const px = pointer.x * w, py = pointer.y * h;
    const dx = px - sx, dy = py - sy;
    const angle = Math.atan2(dy, dx);
    ctx.clearRect(0, 0, w, h);
    drawGrid(t);
    trail.push({ x: px, y: py, t });
    if (trail.length > 44) trail.shift();
    ctx.save();
    ctx.lineCap = 'round';
    // soft trail of the recent pointer positions
    for (let i = 1; i < trail.length; i++) {
      const a = i / trail.length;
      ctx.globalAlpha = a * .26;
      ctx.strokeStyle = palette.accent2;
      ctx.lineWidth = Math.max(1, a * 3);
      ctx.beginPath();
      ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
      ctx.lineTo(trail[i].x, trail[i].y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // dashed sight line
    ctx.setLineDash([4, 10]);
    ctx.strokeStyle = rgba(palette.overlayRgb, '.22');
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(px, py); ctx.stroke();
    ctx.setLineDash([]);
    // main arrow: follows the smoothed pointer and always points at it
    const length = Math.hypot(dx, dy);
    const head = Math.max(14, Math.min(24, w * .018));
    ctx.lineWidth = Math.max(3, Math.min(6, w * .0034));
    const grad = ctx.createLinearGradient(sx, sy, px, py);
    grad.addColorStop(0, palette.accent); grad.addColorStop(1, palette.accent2);
    ctx.strokeStyle = grad;
    ctx.shadowColor = rgba(palette.accentRgb, '.45');
    ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(px, py); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px - Math.cos(angle - .48) * head, py - Math.sin(angle - .48) * head);
    ctx.moveTo(px, py);
    ctx.lineTo(px - Math.cos(angle + .48) * head, py - Math.sin(angle + .48) * head);
    ctx.stroke();
    ctx.shadowBlur = 0;
    // source hub
    ctx.fillStyle = palette.surface; ctx.strokeStyle = palette.accent; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sx, sy, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = palette.accent; ctx.beginPath(); ctx.arc(sx, sy, 3.5, 0, Math.PI * 2); ctx.fill();
    // pointer reticle
    const pulse = 15 + 4 * Math.sin(t * 3.2);
    ctx.strokeStyle = mouseMode ? palette.accent : palette.accent2;
    ctx.globalAlpha = .88; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px, py, pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2); ctx.fillStyle = ctx.strokeStyle; ctx.fill();
    ctx.globalAlpha = 1;
    // click / key commit ripples
    for (const ripple of ripples) {
      const age = (now - ripple.born) / 1000;
      if (age > 1.6) continue;
      const p = age / 1.6;
      const radius = 16 + p * 74;
      ctx.globalAlpha = (1 - p) * .85;
      ctx.strokeStyle = palette.accent2; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ripple.x, ripple.y, radius, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = (1 - p) * .9;
      ctx.fillStyle = palette.accent;
      ctx.font = '600 11px ' + MONO;
      ctx.textAlign = 'left';
      ctx.fillText('commit #' + ripple.n, ripple.x + 24, ripple.y - 18 - p * 18);
    }
    ctx.globalAlpha = 1;
    // small telemetry label
    ctx.fillStyle = palette.faint;
    ctx.font = '500 10px ' + MONO;
    ctx.textAlign = 'left';
    ctx.fillText('DRAG YOUR POINTER · ' + Math.round(pointer.x * 100) + '% / ' + Math.round(pointer.y * 100) + '%', 42, h - 34);
    ctx.restore();
    window.__pointerLab = {
      getState: () => ({
        mode: modeEl.textContent,
        commits,
        targetX: Math.round(target.x * w),
        targetY: Math.round(target.y * h),
        tipX: Math.round(pointer.x * w),
        tipY: Math.round(pointer.y * h),
        angle: Math.atan2(dy, dx),
        width: w,
        height: h,
      }),
    };
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>`;

const BLANK = `<style>
  html, body { margin: 0; height: 100%; background: var(--th-bg, #081017); color: var(--th-text, #eaf3ee); font-family: var(--font-ui, "Manrope", "Segoe UI", sans-serif); }
  body { display: grid; place-items: center; }
  .hint { max-width: 560px; padding: 36px; border: 1px dashed rgba(var(--th-accent-rgb, 197, 243, 106), .36); border-radius: 20px; text-align: center; line-height: 1.7; }
  code { color: var(--th-accent, #c5f36a); font-family: var(--font-mono, "JetBrains Mono", monospace); font-size: .9em; }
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
  {
    id: 'pointer-arrow',
    name: '鼠标与键盘箭头',
    description: '鼠标跟随的发光箭头：移动指针控制方向，点击 / 空格 / 回车留下提交节点，方向键移动键盘目标，R 重置。',
    html: POINTER_ARROW,
  },
];

export const DEFAULT_CANVAS_HTML = COMMIT_GRAPH;
