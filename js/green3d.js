/* Dessin du green en 3D (canvas) : un doigt pour tourner, deux doigts pour zoomer. */
const Green3D = (() => {
  // Couleur selon la pente (%).
  const BANDS = [[1.5, [78, 143, 110], 'plat'], [3, [168, 182, 90], 'léger'], [5, [222, 160, 74], 'marqué'], [Infinity, [184, 66, 54], 'fort']];
  const EXAG = 5; // relief accentué pour être lisible
  // Dégradé continu entre les couleurs de la légende.
  const STOPS = [0.75, 2.25, 4, 6];
  const shade = p => {
    if (p <= STOPS[0]) return BANDS[0][1];
    for (let i = 1; i < 4; i++) if (p < STOPS[i]) {
      const t = (p - STOPS[i - 1]) / (STOPS[i] - STOPS[i - 1]);
      return BANDS[i][1].map((v, k) => BANDS[i - 1][1][k] * (1 - t) + v * t);
    }
    return BANDS[3][1];
  };

  // approach : [dx, dy] en mètres, direction d'arrivée sur le green (est, nord).
  function mount(cv, G, { approach, ball }) {
    const ctx = cv.getContext('2d');
    const home = Math.atan2(approach[0], approach[1]);
    let yaw = home, pitch = 0.75, zoom = 1.25, raf = 0;
    const { W, H, dx, dy, z, mask, sx, sy } = G;
    const [ox, oy] = G.xy([G.g.n, G.g.w]);
    const X = x => ox + (x + 0.5) * dx, Y = y => oy - (y + 0.5) * dy;
    const mid = (G.lo + G.hi) / 2, R = Math.hypot(W * dx, H * dy) / 2;
    const cx = ox + (W * dx) / 2, cy = oy - (H * dy) / 2;
    const zAt = (px, py) => {
      const i = Math.max(0, Math.min(W - 1, Math.round((px - ox) / dx - 0.5))), j = Math.max(0, Math.min(H - 1, Math.round((oy - py) / dy - 0.5)));
      return z[j * W + i];
    };
    // Deux finesses : fine à l'arrêt, plus grossière pendant qu'on tourne (fluidité).
    const mesh = step => {
      const rows = [];
      for (let y = 0; y + step < H; y += step) {
        const row = [];
        for (let x = 0; x + step < W; x += step) {
          const c = [[x, y], [x + step, y], [x + step, y + step], [x, y + step]].map(([a, b]) => [X(a), Y(b), z[b * W + a]]);
          if (c.some(p => p[2] !== p[2])) continue;
          const m = (y + (step >> 1)) * W + x + (step >> 1);
          const light = 1 + Math.max(-0.35, Math.min(0.35, (sx[m] - sy[m]) * 4)); // lumière venant du nord-ouest
          const rgb = mask[m] ? shade(Math.hypot(sx[m], sy[m]) * 100) : [52, 74, 62];
          row.push({ c, col: `rgb(${rgb.map(v => Math.round(Math.min(255, v * light))).join(',')})` });
        }
        rows.push(row);
      }
      return rows;
    };
    const base = Math.max(1, Math.round(Math.max(W, H) / 110)), fine = mesh(base), coarse = mesh(base * 2);
    const arrows = [], gap = Math.max(1, Math.round(3 / dx)), gapY = Math.max(1, Math.round(3 / dy));
    for (let y = gapY >> 1; y < H; y += gapY) for (let x = gap >> 1; x < W; x += gap) {
      const i = y * W + x, s = Math.hypot(sx[i], sy[i]);
      if (!mask[i] || s < 0.006) continue;
      const len = Math.min(2.6, 0.8 + s * 32);
      arrows.push([X(x), Y(y), (-sx[i] / s) * len, (-sy[i] / s) * len]);
    }

    function draw() {
      raf = 0;
      const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
      if (!w || !h) return;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      const k = (Math.min(w, h) / (2 * R)) * 1.12 * zoom;
      const ca = Math.cos(yaw), sa = Math.sin(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
      const depth = (x, y) => (x - cx) * sa + (y - cy) * ca;
      const P = (x, y, zz) => [w / 2 + ((x - cx) * ca - (y - cy) * sa) * k, h / 2 - (depth(x, y) * sp + (zz - mid) * EXAG * cp) * k];
      // Du plus loin au plus près : le parcours de la grille suit l'angle de vue.
      const rows = pts.size ? coarse : fine, nr = rows.length;
      ctx.lineWidth = 0.7;
      for (let a = 0; a < nr; a++) {
        const row = rows[ca > 0 ? a : nr - 1 - a], nq = row.length;
        for (let b = 0; b < nq; b++) {
          const q = row[sa > 0 ? nq - 1 - b : b];
          ctx.beginPath();
          for (let i = 0; i < 4; i++) { const p = q.c[i], s = P(p[0], p[1], p[2]); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); }
          ctx.closePath(); ctx.fillStyle = ctx.strokeStyle = q.col; ctx.fill(); ctx.stroke();
        }
      }
      ctx.beginPath();
      G.outline.forEach((p, i) => { const s = P(p[0], p[1], zAt(p[0], p[1])); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); });
      ctx.closePath(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.setLineDash(G.guessed ? [6, 5] : []); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = ctx.fillStyle = '#17140e'; ctx.lineWidth = 1.6;
      for (const [x, y, ax, ay] of arrows) {
        const a = P(x - ax / 2, y - ay / 2, zAt(x - ax / 2, y - ay / 2)), b = P(x + ax / 2, y + ay / 2, zAt(x + ax / 2, y + ay / 2));
        const t = Math.atan2(b[1] - a[1], b[0] - a[0]), hd = 5;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(b[0] + Math.cos(t) * 2, b[1] + Math.sin(t) * 2);
        ctx.lineTo(b[0] - hd * Math.cos(t - 0.5), b[1] - hd * Math.sin(t - 0.5)); ctx.lineTo(b[0] - hd * Math.cos(t + 0.5), b[1] - hd * Math.sin(t + 0.5)); ctx.fill();
      }
      if (ball) {
        const s = P(ball[0], ball[1], zAt(ball[0], ball[1]));
        ctx.beginPath(); ctx.arc(s[0], s[1], 7, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#2196f3'; ctx.lineWidth = 3; ctx.stroke();
      }
      // Repère « tu arrives par ici ».
      const L = Math.hypot(approach[0], approach[1]) || 1, e = Math.min(W * dx, H * dy) / 2 - 0.5;
      const en = P(cx - (approach[0] / L) * e, cy - (approach[1] / L) * e, zAt(cx - (approach[0] / L) * e, cy - (approach[1] / L) * e));
      ctx.font = '600 13px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = '#000a'; ctx.fillStyle = '#fff';
      ctx.strokeText('▲ arrivée', en[0], en[1]); ctx.fillText('▲ arrivée', en[0], en[1]);
    }
    const pts = new Map(); let pinch = 0;
    const redraw = () => { if (!raf) raf = requestAnimationFrame(draw); };

    const gapOf = () => { const [a, b] = [...pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    cv.onpointerdown = e => { try { cv.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) pinch = gapOf(); };
    cv.onpointermove = e => {
      const p = pts.get(e.pointerId); if (!p) return;
      const mx = e.clientX - p[0], my = e.clientY - p[1];
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 1) { yaw += mx * 0.01; pitch = Math.max(0.3, Math.min(Math.PI / 2, pitch + my * 0.008)); }
      else if (pts.size === 2) { const d = gapOf(); if (pinch) zoom = Math.max(0.7, Math.min(4, (zoom * d) / pinch)); pinch = d; }
      redraw();
    };
    cv.onpointerup = cv.onpointercancel = e => { pts.delete(e.pointerId); pinch = 0; redraw(); };
    redraw();
    return { top() { yaw = home; pitch = Math.PI / 2; zoom = 1.25; redraw(); }, tilt() { yaw = home; pitch = 0.75; zoom = 1.25; redraw(); } };
  }

  // Pente générale en mots, vue par le joueur qui arrive sur le green.
  function describe(G, approach) {
    const s = Math.hypot(G.mx, G.my) * 100;
    if (s < 0.7) return 'Green plutôt plat dans l’ensemble.';
    const a = Math.atan2(-G.mx, -G.my) - Math.atan2(approach[0], approach[1]); // sens de la descente
    const names = ['l’arrière', 'l’arrière droit', 'la droite', 'l’avant droit', 'l’avant', 'l’avant gauche', 'la gauche', 'l’arrière gauche'];
    return `Le green descend vers ${names[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8]} (${s.toFixed(1).replace('.', ',')} % en moyenne).`;
  }
  const legend = () => BANDS.map(([max, c, l], i) => `<span><i style="background:rgb(${c})"></i>${l} <small>${i === 3 ? '> 5 %' : '< ' + String(max).replace('.', ',') + ' %'}</small></span>`).join('');
  return { mount, describe, legend, EXAG };
})();
