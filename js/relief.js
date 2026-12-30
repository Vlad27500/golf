/* Relief du terrain (IGN) : altitudes du parcours et des greens, gardées sur le téléphone.
   Une grille = { s, w, n, e, W, H, z: Float32Array } ; ligne 0 = nord ; NaN = pas de donnée. */
const Relief = (() => {
  const WMS = 'https://data.geopf.fr/wms-r/wms';
  // LiDAR HD (précis) d'abord ; RGE ALTI là où le LiDAR n'est pas encore disponible.
  const LAYERS = [['IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93', 'LiDAR HD'],
    ['ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES', 'RGE ALTI']];
  const M = 111320, kx = lat => M * Math.cos((lat * Math.PI) / 180);
  const mem = {}, pending = {};

  async function fetchLayer(layer, b, W, H) {
    const q = new URLSearchParams({ SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetMap', LAYERS: layer, STYLES: '', CRS: 'EPSG:4326',
      BBOX: b.map(v => v.toFixed(8)).join(','), WIDTH: W, HEIGHT: H, FORMAT: 'image/x-bil;bits=32' });
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 30000);
    try {
      const r = await fetch(WMS + '?' + q, { signal: ctl.signal });
      if (!r.ok) throw new Error('IGN HTTP ' + r.status);
      const buf = await r.arrayBuffer();
      if (buf.byteLength !== W * H * 4) throw new Error('Réponse IGN inattendue');
      const z = new Float32Array(buf);
      for (let i = 0; i < z.length; i++) if (!(z[i] > -500 && z[i] < 5000)) z[i] = NaN;
      return z;
    } finally { clearTimeout(timer); }
  }
  // b = [sud, ouest, nord, est] ; step = taille d'une case en mètres.
  async function grid(b, step) {
    const [s, w, n, e] = b;
    const W = Math.max(2, Math.min(600, Math.round(((e - w) * kx((s + n) / 2)) / step)));
    const H = Math.max(2, Math.min(600, Math.round(((n - s) * M) / step)));
    let err = null, best = null;
    for (const [layer, src] of LAYERS) {
      try {
        const z = await fetchLayer(layer, b, W, H);
        const miss = z.reduce((a, v) => a + (v !== v), 0) / z.length;
        if (miss < 0.02) return { s, w, n, e, W, H, z, src };
        if (miss < 1 && (!best || miss < best.miss)) best = { miss, g: { s, w, n, e, W, H, z, src } };
      } catch (x) { err = x; }
    }
    if (best) return best.g;
    if (err) throw err;
    return null;
  }
  // Altitude (m) en un point, interpolée entre les 4 cases voisines.
  function at(g, ll) {
    if (!g || !ll) return null;
    const x = ((ll[1] - g.w) / (g.e - g.w)) * g.W - 0.5, y = ((g.n - ll[0]) / (g.n - g.s)) * g.H - 0.5;
    if (x < -0.5 || y < -0.5 || x > g.W - 0.5 || y > g.H - 0.5) return null;
    const x0 = Math.max(0, Math.min(g.W - 2, Math.floor(x))), y0 = Math.max(0, Math.min(g.H - 2, Math.floor(y)));
    const fx = Math.max(0, Math.min(1, x - x0)), fy = Math.max(0, Math.min(1, y - y0)), z = g.z, i = y0 * g.W + x0;
    const v = (z[i] * (1 - fx) + z[i + 1] * fx) * (1 - fy) + (z[i + g.W] * (1 - fx) + z[i + g.W + 1] * fx) * fy;
    return v === v ? v : null;
  }

  function courseBox(c) {
    const pts = c.holes.flatMap(h => [h.tee, h.green && h.green.c]).filter(Boolean);
    if (c.bbox) pts.push([c.bbox[0], c.bbox[1]], [c.bbox[2], c.bbox[3]]);
    if (!pts.length) return null;
    const b = Geo.bbox(pts), p = 0.0015;
    return [b[0] - p, b[1] - p * 1.4, b[2] + p, b[3] + p * 1.4];
  }
  const RADIUS = 12; // green sans contour connu : cercle de 12 m
  function greenBox(g) {
    const pad = g.poly ? 6 : RADIUS + 6, b = Geo.bbox(g.poly || [g.c]), dx = pad / kx(g.c[0]), dy = pad / M;
    return [b[0] - dy, b[1] - dx, b[2] + dy, b[3] + dx];
  }
  const inBox = (g, b) => g && g.s <= b[0] + 1e-9 && g.w <= b[1] + 1e-9 && g.n >= b[2] - 1e-9 && g.e >= b[3] - 1e-9;
  const metro = c => c.center && inFrance(c.center);
  const key = c => 'relief:' + c.id;

  async function load(c) {
    if (!mem[c.id]) mem[c.id] = (await DB.get('kv', key(c))) || { course: null, greens: {} };
    return mem[c.id];
  }
  function greenGrid(c, hole) {
    const r = mem[c.id], g = r && hole.green && r.greens[hole.n];
    return g && inBox(g, greenBox(hole.green)) ? g : null;
  }
  // Télécharge ce qui manque. Renvoie { ok, total } ; total = 0 hors de France.
  function ensure(c, onProgress) {
    if (pending[c.id]) return pending[c.id];
    const run = async () => {
      if (!metro(c)) return { ok: 0, total: 0 };
      const r = await load(c), jobs = [], box = courseBox(c);
      if (box && !inBox(r.course, box)) jobs.push(async () => { r.course = await grid(box, 4); return r.course; });
      for (const h of c.holes) if (h.green && !greenGrid(c, h)) {
        const b = greenBox(h.green);
        jobs.push(async () => { const g = await grid(b, 0.5); if (g) r.greens[h.n] = g; return g; });
      }
      const total = jobs.length; let ok = 0, done = 0;
      const worker = async () => {
        while (jobs.length) {
          const j = jobs.shift();
          try { if (await j()) ok++; } catch (e) { console.warn('relief', e.message); }
          onProgress && onProgress(++done, total);
        }
      };
      await Promise.all([1, 2, 3, 4].map(worker));
      if (ok) await DB.put('kv', r, key(c));
      return { ok, total };
    };
    return (pending[c.id] = run().finally(() => { delete pending[c.id]; }));
  }
  async function remove(id) { delete mem[id]; await DB.del('kv', 'relief:' + id); }

  // Dénivelé (m) entre une position et le centre du green : + = ça monte.
  function rise(c, hole, ll) {
    const r = c && mem[c.id];
    if (!r || !r.course || !hole.green || !ll) return null;
    const a = at(r.course, ll), b = at(r.course, hole.green.c);
    return a == null || b == null ? null : b - a;
  }

  // Prépare un green pour l'affichage : relief lissé, masque du green, pentes.
  function green(c, hole) {
    const g = greenGrid(c, hole);
    if (!g) return null;
    const { W, H } = g, gr = hole.green, k = kx(gr.c[0]);
    const dx = ((g.e - g.w) * k) / W, dy = ((g.n - g.s) * M) / H;
    // Lissage (~1 m) : enlève le bruit du relevé laser, garde les vraies pentes.
    const ker = [1, 4, 6, 4, 1];
    const pass = (src, sx, sy) => {
      const out = new Float32Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let a = 0, b = 0;
        for (let q = -2; q <= 2; q++) {
          const X = x + q * sx, Y = y + q * sy;
          if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
          const v = src[Y * W + X]; if (v !== v) continue;
          a += v * ker[q + 2]; b += ker[q + 2];
        }
        out[y * W + x] = b ? a / b : NaN;
      }
      return out;
    };
    let z = g.z;
    for (let i = 0; i < 2; i++) z = pass(pass(z, 1, 0), 0, 1);
    const ll = (x, y) => [g.n - ((y + 0.5) / H) * (g.n - g.s), g.w + ((x + 0.5) / W) * (g.e - g.w)];
    const xy = p => [(p[1] - gr.c[1]) * k, (p[0] - gr.c[0]) * M];
    const mask = new Uint8Array(W * H), sx = new Float32Array(W * H), sy = new Float32Array(W * H);
    let lo = Infinity, hi = -Infinity, n = 0, mx = 0, my = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, p = ll(x, y);
      const x0 = Math.max(0, x - 1), x1 = Math.min(W - 1, x + 1), y0 = Math.max(0, y - 1), y1 = Math.min(H - 1, y + 1);
      sx[i] = (z[y * W + x1] - z[y * W + x0]) / ((x1 - x0) * dx);
      sy[i] = (z[y0 * W + x] - z[y1 * W + x]) / ((y1 - y0) * dy); // vers le nord
      const inside = gr.poly ? Geo.inPoly(p, gr.poly) : Geo.dist(p, gr.c) <= RADIUS;
      if (inside && z[i] === z[i] && sx[i] === sx[i] && sy[i] === sy[i]) {
        mask[i] = 1; n++; mx += sx[i]; my += sy[i];
        if (z[i] < lo) lo = z[i]; if (z[i] > hi) hi = z[i];
      }
    }
    if (!n) return null;
    return { g, W, H, dx, dy, z, mask, sx, sy, lo, hi, mx: mx / n, my: my / n, xy, src: g.src,
      outline: (gr.poly || Array.from({ length: 36 }, (_, i) => [gr.c[0] + (RADIUS * Math.sin(i / 36 * 2 * Math.PI)) / M, gr.c[1] + (RADIUS * Math.cos(i / 36 * 2 * Math.PI)) / k])).map(xy),
      guessed: !gr.poly };
  }
  return { ensure, load, remove, rise, green, metro, greenGrid, at };
})();
