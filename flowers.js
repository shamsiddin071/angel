/* Gullar, o'ram, lenta va kapalak shakllari (hammasi formuladan yasaladi) */
(() => {
const { PI, sin, cos, min, max, abs, pow, sqrt, floor, round } = Math, TAU = PI * 2, GOLD = PI * (3 - sqrt(5));
const clamp = (x, a = 0, b = 1) => min(b, max(a, x)), mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const mixc = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const mul = (a, k) => a.map(v => v * k);
let seed = 11;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const ID = { rose: 1, lily: 2, paper: 3, ribbon: 4, leaf: 5, butterfly: 6, stamen: 7 };

class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.id = []; this.i = []; }
  get count() { return this.id.length; }
  // to'r sirt: f(u,v) -> [x,y,z], color(u,v) -> [r,g,b], u,v: 0..1
  grid(f, color, nu, nv, id) {
    const base = this.count, P = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(f(i / nu, j / nv));
    const at = (i, j) => P[clamp(j, 0, nv) * (nu + 1) + clamp(i, 0, nu)];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const a = at(i - 1, j), b = at(i + 1, j), c = at(i, j - 1), d = at(i, j + 1), p = at(i, j);
      const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], X = d[0] - c[0], Y = d[1] - c[1], Z = d[2] - c[2];
      let n = [y * Z - z * Y, z * X - x * Z, x * Y - y * X]; const l = Math.hypot(...n) || 1;
      this.p.push(...p); this.n.push(n[0] / l, n[1] / l, n[2] / l); this.c.push(...color(i / nu, j / nv)); this.id.push(id);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      this.i.push(a, b, d, a, d, c);
    }
    return this;
  }
  tube(path, r, color, n, id, sides = 5) {
    return this.grid((u, v) => {
      const p = path(v), q = path(min(1, v + .01)), o = path(max(0, v - .01));
      let t = [q[0] - o[0], q[1] - o[1], q[2] - o[2]]; const l = Math.hypot(...t) || 1; t = t.map(k => k / l);
      const h = abs(t[1]) < .9 ? [0, 1, 0] : [1, 0, 0];
      let a = [t[1] * h[2] - t[2] * h[1], t[2] * h[0] - t[0] * h[2], t[0] * h[1] - t[1] * h[0]]; const m = Math.hypot(...a); a = a.map(k => k / m);
      const b = [t[1] * a[2] - t[2] * a[1], t[2] * a[0] - t[0] * a[2], t[0] * a[1] - t[1] * a[0]];
      const R = typeof r === "function" ? r(v) : r, s = sin(u * TAU) * R, c = cos(u * TAU) * R;
      return [p[0] + a[0] * c + b[0] * s, p[1] + a[1] * c + b[1] * s, p[2] + a[2] * c + b[2] * s];
    }, color, sides, n, id);
  }
  // boshqa shaklni qo'shish: +y o'qi dir tomonga buriladi
  add(g, pos, dir, scale, spin, tint) {
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spin));
    const v = new THREE.Vector3(), base = this.count;
    for (let k = 0; k < g.count; k++) {
      v.fromArray(g.p, k * 3).multiplyScalar(scale).applyQuaternion(q).add(pos); this.p.push(v.x, v.y, v.z);
      v.fromArray(g.n, k * 3).applyQuaternion(q); this.n.push(v.x, v.y, v.z);
      const c = [g.c[k * 3], g.c[k * 3 + 1], g.c[k * 3 + 2]];
      this.c.push(...(tint && g.id[k] === ID.rose ? tint(c) : c)); this.id.push(g.id[k]);
    }
    for (const i of g.i) this.i.push(i + base);
  }
  build(ord) {
    const b = new THREE.BufferGeometry(), info = new Float32Array(this.count * 2);
    for (let k = 0; k < this.count; k++) { info[k * 2] = this.id[k]; info[k * 2 + 1] = ord ? ord(this.p[k * 3], this.p[k * 3 + 1], this.p[k * 3 + 2], this.id[k]) : 0; }
    b.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    b.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    b.setAttribute("aCol", new THREE.Float32BufferAttribute(this.c, 3));
    b.setAttribute("aInfo", new THREE.BufferAttribute(info, 2));
    b.setIndex(this.i);
    return b;
  }
}

/* Atirgul ranglari: r = yorug'lik, g = chet yorqinligi; keyin tint() rangga aylantiradi */
const TINTS = {
  blush: ["#330816", "#bd4f6c", "#ffc3cf"], deep: ["#22020a", "#a80f33", "#ff5d78"],
  cream: ["#3a2416", "#c4a076", "#fff0d6"], pink: ["#40061f", "#e0457f", "#ffb3cd"],
};
const tinter = name => { const [a, b, c] = TINTS[name].map(hex); return ([l, e]) => mixc(l < .5 ? mixc(a, b, l * 2) : b, c, max(l - .5, 0) * .7 + e * .6); };

function rose(petals = 24, nu = 8, nv = 8) {
  const g = new Geo();
  g.grid((u, v) => [.34 * v * cos(u * TAU), .16, .34 * v * sin(u * TAU)], () => [.03, 0, 0], 8, 1, ID.rose);   // gul yuragi
  for (let k = 0; k < petals; k++) {
    const q = k / (petals - 1), a0 = k * GOLD, lean = (3 + 62 * pow(q, 1.05)) * PI / 180;
    const L = .62 + .42 * q, half = mix(1.75, .74, pow(q, .7)), wob = sin(k * 5.7);
    g.grid((u, v) => {
      const x = u * 2 - 1, s = v * (1 - .2 * pow(abs(x), 2.6)), curl = smooth(.62, 1, s) * q;
      const r = .03 + .15 * q + L * s * sin(lean) * (.75 + .25 * s) + .13 * curl + .035 * x * (1 - .5 * q);
      const y = .1 + L * s * cos(lean) * (1 + .12 * (1 - q)) + .2 * s * q - .15 * curl - .12 * q + .04 * wob * s;
      const a = a0 + x * half;
      return [r * cos(a), y, r * sin(a)];
    }, (u, v) => {
      const deep = pow(smooth(.38, 1, v), 1.25), rim = smooth(.9, 1, v), side = 1 - .4 * smooth(.35, 1, u);
      return [clamp((.05 + .66 * deep * (.55 + .45 * q)) * side * (1 + .16 * wob)), rim * (.35 + .4 * q), 0];
    }, nu, nv, ID.rose);
  }
  return g;
}

function lily(nu = 8, nv = 14, stamens = true) {
  const g = new Geo(), edge = hex("#fff3f7"), hot = hex("#e0257d"), core = hex("#a00f55"), rib = hex("#ff9fc6"), spot = hex("#6d0838");
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * TAU + (k & 1) * .06, W = k & 1 ? .37 : .29, e = [cos(a), sin(a)], len = 1 + .08 * sin(k * 3.1);
    g.grid((u, v) => {
      const x = u * 2 - 1, w = W * pow(sin(PI * clamp(pow(v, .72) * .97 + .02)), .8), rr = (.07 + 1.22 * v - .1 * v * v * v) * len;
      const y = 1.05 * v - 1.0 * pow(v, 2.5) + .2 * x * x * w * (1.6 - v) + .035 * sin(v * 13 + k) * abs(x), side = x * w;
      return [e[0] * rr - e[1] * side, y, e[1] * rr + e[0] * side];
    }, (u, v) => {
      const x = abs(u * 2 - 1);
      let c = mixc(core, hot, smooth(0, .45, v));
      c = mixc(c, rib, (1 - smooth(0, .2, x)) * .45);
      c = mixc(c, edge, max(smooth(.5, .92, x), smooth(.8, 1, v)));
      if (v > .12 && v < .66 && x < .62 && rnd() < .3) c = mixc(c, spot, .75);
      return mul(c, mix(.55, 1, smooth(0, .35, v)));
    }, nu, nv, ID.lily);
  }
  if (stamens) for (let k = 0; k < 7; k++) {
    const mid = k === 6, a = k / 6 * TAU + .3, R = mid ? .06 : .44, top = mid ? .86 : .74, e = [cos(a), sin(a)];
    const path = v => [e[0] * R * v * v, .1 + (top - .1) * v, e[1] * R * v * v];
    g.tube(path, .026, (u, v) => mixc(hex("#9fb074"), hex("#f3f3cf"), v), 5, ID.stamen, 4);
    const t = path(1);
    if (mid) g.tube(v => [t[0], t[1] + (v - .5) * .12, t[2]], v => .06 * sin(PI * clamp(v, .06, .94)), () => hex("#8e4a78"), 4, ID.stamen, 5);
    else g.tube(v => [t[0] - e[1] * (v - .5) * .22, t[1] + .02, t[2] + e[0] * (v - .5) * .22], v => .05 * sqrt(sin(PI * clamp(v, .05, .95))), (u, v) => mixc(hex("#8a3206"), hex("#e8761a"), v), 5, ID.stamen, 5);
  }
  return g;
}

function leaf() {
  const g = new Geo(), a = hex("#0f3a22"), b = hex("#3f9a5a");
  return g.grid((u, v) => { const x = u * 2 - 1, w = .27 * sin(PI * pow(v, .8)); return [x * w, v * 1.25 - .3 * v * v, .4 * v * v + .1 * x * x]; },
    (u, v) => mixc(a, b, (1 - abs(u * 2 - 1)) * .6 + v * .25), 4, 8, ID.leaf);
}

const C = [0, 2.95, 0], HERO = new THREE.Vector3(0, .5, .866);
function bouquet(big) {
  const g = new Geo(), dark = hex("#9a4562"), light = hex("#ffbfd2"), rim = hex("#ffe6ec");
  const nA = big ? 170 : 40, nS = big ? 34 : 8;
  // qog'oz konus: ikki qavat
  for (let layer = 0; layer < 2; layer++) {
    const corners = layer ? 6 : 5, turn = layer ? .75 : .2;
    g.grid((u, v) => {
      const a = u * TAU, w = abs(((u * corners + turn) % 1) * 2 - 1), s = v * (.85 + (layer ? .13 : .26) * pow(w, 1.4));
      const f = sin(a * 15 + layer) + .5 * sin(a * 27 + 2);
      const r = (.31 + 2.5 * pow(s, .92) + (layer ? .1 : 0) * s) * (1 + .022 * f * smooth(.05, .5, s));
      return [r * sin(a), 3.45 * s - .22 * smooth(.8, 1.1, s) * s, r * cos(a)];
    }, (u, v) => {
      const a = u * TAU, f = .5 + .25 * (sin(a * 15 + layer) + .5 * sin(a * 27 + 2));
      return mul(mixc(mixc(dark, light, clamp(.15 + .5 * f + .3 * smooth(.2, 1, v))), rim, smooth(.955, .99, v) * .9), 1.35);
    }, nA, nS, ID.paper);
  }
  g.grid((u, v) => {
    const a = u * TAU, f = sin(a * 11) + .4 * sin(a * 19 + 1), r = (.33 + .85 * pow(v, .8)) * (1 + .09 * f * v);
    return [r * sin(a), -1.45 * v + .1 * f * v, r * cos(a)];
  }, (u, v) => { const a = u * TAU; return mixc(dark, light, .42 + .28 * sin(a * 11) + .2 * v); }, big ? 110 : 30, big ? 16 : 5, ID.paper);
  // lenta
  const rc = v => mixc(hex("#b9a4a9"), hex("#fff8f4"), v), strip = (path, W, n) => g.grid((u, v) => { const p = path(v); return [p[0], p[1] + (u - .5) * W(v), p[2] + .03 * sin(v * 9)]; }, u => rc(.35 + .65 * u), 3, n, ID.ribbon);
  g.grid((u, v) => [.4 * sin(u * TAU), (v - .5) * .34, .4 * cos(u * TAU)], (u, v) => rc(.4 + .6 * sin(v * PI)), 28, 4, ID.ribbon);
  for (const s of [-1, 1]) {
    strip(v => [s * 1.0 * sin(v * PI) * (.6 + .4 * sin(v * PI)), .1 + .3 * sin(v * TAU) * (s > 0 ? 1 : .8) + .12 * sin(v * PI), .5 + .22 * sin(v * PI)], v => .16 + .2 * sin(v * PI), big ? 26 : 10);
    g.grid((u, v) => [s * (.1 + .5 * v + .06 * sin(v * 7)) + (u - .5) * .22, -.05 - 1.45 * v, .5 + .55 * v + .05 * sin(v * 8)], u => rc(.35 + .65 * u), 3, big ? 18 : 7, ID.ribbon);
  }
  // gulgumbaz
  const V = (a) => new THREE.Vector3(...a), cen = V(C);
  g.grid((u, v) => { const a = u * TAU, t = v * PI * .62, r = 1.55; return [C[0] + r * sin(t) * sin(a), C[1] + r * cos(t), r * sin(t) * cos(a)]; }, () => mul(hex("#12311f"), .7 + .5 * rnd()), 26, 14, ID.leaf);
  const R1 = big ? rose() : rose(11, 3, 3), L1 = big ? lily() : lily(2, 5, false), F1 = leaf();
  const place = (dir, kind, tint, k) => {
    const lilyF = kind === "lily", out = lilyF ? 2.02 : 1.86, sc = lilyF ? 1.0 : .7;
    g.add(lilyF ? L1 : R1, cen.clone().addScaledVector(dir, out), dir, sc * (.95 + .1 * rnd()), k * 1.7, lilyF ? null : tinter(tint));
  };
  g.add(R1, cen.clone().addScaledVector(HERO, 1.9), HERO, .92, 0, tinter("deep"));
  const N = big ? 27 : 17, tints = ["blush", "cream", "pink", "blush", "cream", "deep", "blush"];
  for (let k = 0; k < N; k++) {
    const y = 1 - (k + .5) / N * 1.1, s = sqrt(max(0, 1 - y * y)), a = k * GOLD + 1.0, d = new THREE.Vector3(s * sin(a), y, s * cos(a));
    if (d.angleTo(HERO) < .6) continue;
    d.y += .2; d.normalize();
    const L = k % 3 === 1; if (L && d.angleTo(HERO) < .86) { place(d, "rose", "blush", k); continue; }
    if (L) place(d, "lily", null, k); else place(d, "rose", tints[k * 5 % 7], k);
  }
  if (big) for (let k = 0; k < 46; k++) {
    const y = 1 - (k + .5) / 46 * 1.05, s = sqrt(max(0, 1 - y * y)), a = k * GOLD * 1.31 + .4, d = new THREE.Vector3(s * sin(a), y, s * cos(a));
    if (d.angleTo(HERO) < .42) continue;
    const e = d.clone().add(new THREE.Vector3(rnd() - .5, rnd() - .3, rnd() - .5).multiplyScalar(1.1)).normalize();
    g.add(F1, cen.clone().addScaledVector(d, 1.78), e, .62 + .2 * rnd(), rnd() * TAU);
  }
  return g;
}
// tartib: avval etak va qog'oz, keyin gullar
const ORDER = (x, y, z, id) => {
  const paper = id === ID.paper || id === ID.ribbon;
  return paper ? smooth(-1.6, 3.8, y) * .52 : .42 + .55 * clamp((y - 2.2) / 3.2);
};

function wing(fore) {
  const g = new Geo(), hi = hex("#59d0ff"), mid = hex("#1674ff"), low = hex("#0a2fb4"), edge = hex("#050716");
  g.grid((u, v) => {
    const th = fore ? mix(-.12, 1.22, u) : mix(-.02, -1.35, u);
    const R = (fore ? 1.32 * (.78 + .32 * u) : 1.0 * (1.02 - .1 * u)) * pow(max(sin(PI * mix(.1, .93, u)), 0), .42), r = R * v;
    return [.05 + r * cos(th), .05 * sin(v * PI), r * sin(th) + (fore ? .08 : -.02)];
  }, (u, v) => {
    const b = max(smooth(.8, .92, v), smooth(.88, 1, abs(u * 2 - 1)) * smooth(.4, .8, v) * .8);
    let c = mixc(mixc(low, mid, smooth(.05, .5, v)), hi, smooth(.3, .72, v) * (.45 + .3 * sin(u * 19)));
    c = mixc(c, edge, b);
    if (v > .86 && v < .97 && sin(u * 34) > .55) c = [.85, .93, 1];
    return c;
  }, 18, 14, ID.butterfly);
  return g;
}
function body() {
  const g = new Geo(), c = () => hex("#3a2d33");
  g.tube(v => [0, 0, mix(-.62, .42, v)], v => .085 * sqrt(sin(PI * clamp(v, .04, .96))), c, 8, ID.butterfly, 6);
  for (const s of [-1, 1]) g.tube(v => [s * .3 * v, .12 * v, .4 + .42 * v], .018, c, 5, ID.butterfly, 4);
  return g;
}
function tunnel() {
  const g = new Geo();
  for (let k = 0; k < 230; k++) {
    const q = k / 229, a0 = k * GOLD, z0 = 1.5 - k * .16, R = 1.35 + .5 * rnd(), t = tinter(k % 7 === 3 ? "pink" : "deep");
    g.grid((u, v) => {
      const x = u * 2 - 1, a = a0 + x * .72 * (1 - .15 * v), r = R * (1.25 - .75 * v + .35 * v * v * v);
      return [r * cos(a), r * sin(a), z0 + 1.9 * v * (1 - .18 * x * x * v) ];
    }, (u, v) => mul(t([.1 + .55 * v, smooth(.78, 1, v), 0]), 1 - .55 * q), 6, 7, ID.rose);
  }
  return g;
}
function petal() {
  return new Geo().grid((u, v) => { const x = u * 2 - 1, w = .5 * pow(sin(PI * mix(.08, .96, v)), .7); return [x * w, .22 * x * x + .2 * v * v, v - .5]; },
    (u, v) => tinter("pink")([.35 + .3 * v, smooth(.7, 1, v), 0]), 4, 5, ID.rose);
}
window.FL = { rose, lily, leaf, bouquet, wing, body, tunnel, petal, tinter, Geo, ORDER, HERO, C, ID, rnd, clamp, mix, smooth, TAU, GOLD };
})();
