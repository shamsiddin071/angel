(() => {
const { rnd, clamp, mix, smooth, TAU, GOLD, HERO, C, ORDER } = FL, CFG = window.CONFIG;
const { PI, sin, cos, min, max, abs, floor, round, pow, exp, tan, hypot } = Math, V3 = THREE.Vector3;
const $ = id => document.getElementById(id), query = new URLSearchParams(location.search);
const FREEZE = query.has("t") ? +query.get("t") : null;           // ?t=20 : bitta kadrni tekshirish uchun
const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = matchMedia("(pointer: coarse)").matches || min(innerWidth, innerHeight) < 600;

/* ---------- vaqt jadvali (soniya) ---------- */
// qo'shiqning kuchli zarbi har 3 soniyada (3.05, 6.05, 9.05 ...): asosiy burilishlar shularga tushadi
const T = { grow: [1.5, 7.5], land: 15.2, dive: 16.8, inside: 18.05, tunnel: 21.05, draw: [21.4, 27.3], bloom: [26.55, 31.55], deep: [27.9, 33.2], end: 33.6 };
const BAR = 3, BEAT0 = .05;

/* ---------- renderer ---------- */
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $("c"), antialias: false, alpha: false, powerPreference: "high-performance" }); }
catch (e) { $("fail").hidden = false; $("start").hidden = true; return; }
renderer.autoClear = false; renderer.setClearColor(0x000000, 0);
let quality = 1;
const FOV = 35, HALF = tan(FOV / 2 * PI / 180);
const cam = new THREE.PerspectiveCamera(FOV, 1, .04, 80);
const mkRT = f => new THREE.WebGLRenderTarget(4, 4, { minFilter: f, magFilter: f, depthBuffer: f === THREE.NearestFilter });
const rtScene = mkRT(THREE.NearestFilter), rtGlow = mkRT(THREE.LinearFilter);
const res = new THREE.Vector2(), cell = new THREE.Vector2(), gridN = new THREE.Vector2();

/* ---------- harflar ---------- */
const WORDS = ["", CFG.words.rose, CFG.words.lily, CFG.words.paper, CFG.words.ribbon, CFG.words.leaf, CFG.words.butterfly, CFG.words.stamen];
const wordTex = (() => {
  const d = new Uint8Array(32 * 8 * 4);
  WORDS.forEach((w, r) => { const s = [...(w || " ")].map(c => { const k = c.charCodeAt(0); return k > 32 && k < 127 ? k - 32 : 7; }).slice(0, 31); for (let i = 0; i < 32; i++) { d[(r * 32 + i) * 4] = s[i % s.length]; d[(r * 32 + i) * 4 + 1] = s.length; } });
  const t = new THREE.DataTexture(d, 32, 8); t.needsUpdate = true; return t;
})();
const atlas = (() => {
  const c = document.createElement("canvas"), w = 32, h = 48; c.width = w * 16; c.height = h * 6;
  const g = c.getContext("2d"); g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#fff"; g.textAlign = "center"; g.font = "700 46px Consolas, Menlo, 'Roboto Mono', monospace";
  for (let i = 0; i < 95; i++) { g.save(); g.translate((i % 16 + .5) * w, floor(i / 16) * h + 37); g.scale(1.12, 1); g.fillText(String.fromCharCode(32 + i), 0, 0); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
})();

/* ---------- 3D sirtlar: past o'lchamda chiziladi, keyin harflarga aylanadi ---------- */
const surfMat = (o = {}) => new THREE.ShaderMaterial({
  side: THREE.DoubleSide, blending: THREE.NoBlending,
  uniforms: { uTime: { value: 0 }, uReveal: { value: 9 }, uFront: { value: o.front || 0 }, uFog: { value: o.fog || 0 }, uGain: { value: o.gain || 1 }, uFlat: { value: o.flat || 0 } },
  vertexShader: `
    attribute vec3 aCol; attribute vec2 aInfo;
    ${o.inst ? "attribute vec4 aInst;" : ""}
    uniform float uTime, uFront; varying vec3 vC, vN, vP; varying float vId, vOrd, vD, vFront;
    void main() {
      vec3 p = position, n = normal; vFront = uFront;
      ${o.inst ? `
        float b = clamp((uTime - aInst.x) / 2.2, 0., 1.), e = 1. - pow(1. - b, 3.);
        e *= 1. + .18 * sin(b * 3.1416) ; e *= 1. - smoothstep(aInst.y - 1.4, aInst.y, uTime);
        float open = mix(.3, 1., smoothstep(0., 1., b)); p.xz *= open; p.y *= mix(1.25, 1., open);
        float a = (1. - b) * 1.6 + .05 * sin(uTime * .8 + aInst.z * 6.);
        p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz; p *= e; vFront = aInst.w;
        vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.); n = mat3(instanceMatrix) * n;
        w.x += .05 * sin(uTime * .7 + aInst.z * 6.28);` : `vec4 w = modelMatrix * vec4(p, 1.);`}
      vec4 mv = viewMatrix * w; vP = position; vD = -mv.z;
      vC = aCol; vN = mat3(viewMatrix) * mat3(modelMatrix) * n; vId = aInfo.x; vOrd = aInfo.y;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform float uReveal, uFog, uGain, uFlat; varying vec3 vC, vN, vP; varying float vId, vOrd, vD, vFront;
    float h(vec3 p) { return fract(sin(dot(floor(p * 9.), vec3(12.9, 78.2, 37.7))) * 43758.5); }
    void main() {
      float k = uReveal - vOrd - .07 * h(vP); if (k < 0.) discard;
      vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; if (n.z < 0.) n = -n * .8;
      float d = max(dot(n, normalize(vec3(-.42, .5, .76))), 0.), r = pow(1. - clamp(n.z, 0., 1.), 3.);
      vec3 c = vC * mix(.34 + .92 * d, 1., uFlat) + vC * vec3(1., .75, .9) * r * .22 * (1. - uFlat);
      c = mix(vec3(1., .9, .96), c, smoothstep(0., .035, k)) * exp(-max(vD - .6, 0.) * uFog) * uGain;
      gl_FragColor = vec4(c, (floor(vId + .5) + 8. * step(.5, vFront)) / 16.);
    }`,
});

/* ---------- kukun ---------- */
const dotMat = (vs, uniforms, add = true) => new THREE.ShaderMaterial({
  transparent: true, depthTest: false, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
  uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uScene: { value: rtScene.texture }, uRes: { value: res }, ...uniforms },
  vertexShader: `uniform float uTime, uPx; varying vec4 vC; varying float vSq, vPx;\n` + vs,
  fragmentShader: `uniform sampler2D uScene; uniform vec2 uRes; varying vec4 vC; varying float vSq, vPx;
    void main() { vec2 q = gl_PointCoord - .5; float edge = 1.; if (vSq < .5) { float r = length(q); edge = vSq > .35 ? clamp(vPx * .5 - r * (vPx + 1.) + .5, 0., 1.) : step(r, .5); } if (vC.a < .01) discard;
      if (vSq > .25 && texture2D(uScene, gl_FragCoord.xy / uRes).a > .53) discard;   // oldingi gullar portretni yopadi
      gl_FragColor = vec4(vC.rgb, vC.a * edge); }`,
});

/* ---------- 1-sahna: guldasta ---------- */
const sceneB = new THREE.Scene(), overB = new THREE.Scene();
const bouq = FL.bouquet(true).build(ORDER), matB = surfMat(); sceneB.add(new THREE.Mesh(bouq, matB));
const HEART = new V3(...C).addScaledVector(HERO, 2.2);           // kamera kiradigan gulning yuragi

/* kapalak yo'li, 1-sahna */
const lerp3 = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
function pathB(t) {
  const flit = [.10 * sin(t * 5.1) + .07 * sin(t * 8.3), .16 * sin(t * 6.3 + 1) + .06 * sin(t * 11), .1 * sin(t * 4.3)];
  const k = clamp((t - T.grow[0]) / (T.grow[1] - T.grow[0])), a = -.9 + (t - T.grow[0]) * 1.42;
  const y = mix(-1.3, 5.7, pow(k, 1.05)), R = k < .5 ? mix(1.5, 3.1, k * 2) : mix(3.1, 1.5, (k - .5) * 2);
  let p = [R * sin(a), y, R * cos(a)];
  if (t < 1.9) p = lerp3([mix(-7.5, -1.0, clamp(t / 1.7)), mix(3.6, -1.1, smooth(0, 1.75, t)) + .5 * sin(t * 4), 2.6], p, smooth(1.1, 1.9, t));
  const a2 = -.9 + 6 * 1.42 + (t - T.grow[1]) * .95, o = [3.15 * sin(a2), 4.3 + .9 * sin(t * .9), 3.15 * cos(a2)];
  p = lerp3(p, o, smooth(T.grow[1] - .5, T.grow[1] + 1.2, t)); p = [p[0] + flit[0], p[1] + flit[1], p[2] + flit[2]];
  const rest = HEART.clone().addScaledVector(HERO, .42).add(new V3(small ? .3 : .5, .4, 0)).toArray();
  p = lerp3(p, rest, smooth(T.land - 1.7, T.land, t));
  return lerp3(p, HEART.clone().addScaledVector(HERO, -.35).toArray(), smooth(T.dive, T.dive + 1.0, t));
}
/* 3-sahna (portret): balandligi 6 birlik */
const PH = 6, PW = PH * PORTRAIT.w / PORTRAIT.h, toP = ([u, v]) => [(u - .5) * PW, (.5 - v) * PH], EYE = PORTRAIT.eyes.map(toP), FACE = toP(PORTRAIT.face);
let camX = 0, offY = .5, viewH = 4, viewW = 2;
function pathP(t) {
  // kapalak mo'yqalamdek chapdan o'ngga yurib, portretni tepadan pastga teradi
  const q = clamp((t - T.draw[0]) / (T.draw[1] - T.draw[0])), zig = Math.asin(sin((t - T.draw[0]) * TAU * 4 / (T.draw[1] - T.draw[0]) - PI / 2)) * 2 / PI;
  let p = lerp3([0, offY + .6, 5], [FACE[0] * .6 + zig * min(viewW * .85, PW * mix(.3, .5, smooth(0, .4, q))), offY + 2.9 - q * 5.0, .55], smooth(T.tunnel, T.draw[0] + .15, t));
  p = lerp3(p, [-viewW * 1.6, offY + 1.2, -.6], smooth(T.draw[1] - .1, T.draw[1] + 1.2, t));   // yuzni to'smasin deb chetga uchib ketadi
  const rest = [max(-viewW * .62 + camX, -1.75), offY + 1.95, .5];
  p = lerp3(p, rest, smooth(T.end - .8, T.end + 1.8, t));
  const w = .1 * (1 - smooth(T.end, T.end + 1.8, t)); return [p[0] + w * sin(t * 6.1), p[1] + w * 1.3 * sin(t * 7.3), p[2]];
}

/* guldastani yig'adigan kukun */
{
  const N = small ? 20000 : 34000, P = bouq.attributes.position, I = bouq.attributes.aInfo, K = bouq.attributes.aCol;
  const to = new Float32Array(N * 3), from = new Float32Array(N * 3), col = new Float32Array(N * 3), tm = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const k = floor(rnd() * P.count), arrive = T.grow[0] + (I.getY(k) + .03) / 1.07 * (T.grow[1] - T.grow[0]), dur = .8 + rnd() * 1.3, dep = max(.25, arrive - dur);
    const b = pathB(dep); for (let j = 0; j < 3; j++) { to[i * 3 + j] = P.array[k * 3 + j]; from[i * 3 + j] = b[j] + (rnd() - .5) * .3; col[i * 3 + j] = K.array[k * 3 + j]; }
    tm.set([dep, arrive, rnd()], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(to, 3)); g.setAttribute("aFrom", new THREE.BufferAttribute(from, 3));
  g.setAttribute("aCol", new THREE.BufferAttribute(col, 3)); g.setAttribute("aT", new THREE.BufferAttribute(tm, 3));
  const m = dotMat(`attribute vec3 aFrom, aCol, aT; void main() {
    float k = clamp((uTime - aT.x) / (aT.y - aT.x), 0., 1.), e = k * k * (3. - 2. * k), s = aT.z * 6.283;
    vec3 p = mix(aFrom, position, e), w = vec3(sin(s * 7. + k * 5.), cos(s * 11. + k * 4.) - .7, sin(s * 5. + k * 6.));
    p += w * .75 * sin(3.1416 * k) * (.4 + aT.z);
    vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; vSq = 0.;
    float on = step(aT.x, uTime) * (1. - smoothstep(aT.y, aT.y + .5, uTime));
    float tw = .55 + .45 * sin(uTime * 14. + s * 9.);
    vC = vec4(mix(vec3(.75, .88, 1.), aCol + .25, e * .7), on * tw); gl_PointSize = uPx * mix(1.1, 2.3, fract(aT.z * 17.)) * on;
  }`, {});
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.name = "form"; overB.add(pts);
}
/* kapalak ortidan to'kiladigan kukun: har bir zarra vaqtga bog'liq */
function trail(n) {
  const birth = new Float32Array(n * 4).fill(-99), sd = new Float32Array(n * 4), off = [];
  for (let i = 0; i < n; i++) { off.push(rnd()); sd.set([rnd() - .5, rnd() - .5, rnd() - .5, rnd()], i * 4); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const ab = new THREE.BufferAttribute(birth, 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute("aBirth", ab); g.setAttribute("aSeed", new THREE.BufferAttribute(sd, 4));
  const m = dotMat(`attribute vec4 aBirth, aSeed; uniform float uLife, uSize; void main() {
    float a = clamp((uTime - aBirth.w) / uLife, 0., 1.); vec3 d = aSeed.xyz;
    vec3 p = aBirth.xyz + d * (.22 + 1.5 * a) + vec3(.25 * sin(a * 6. + aSeed.w * 6.), -.9 * a * a - .1 * a, 0.);
    vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; vSq = 0.;
    float tw = .5 + .5 * sin(uTime * 16. + aSeed.w * 60.);
    vC = vec4(mix(vec3(.62, .84, 1.), vec3(1., .85, .93), a), pow(1. - a, 1.4) * tw * step(aBirth.w, uTime)); gl_PointSize = uPx * uSize * mix(1., 2.4, aSeed.w);
  }`, { uLife: { value: 2.6 }, uSize: { value: 1 } });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; const last = new Float32Array(n).fill(-1e6);
  pts.userData.step = (t, path, t0, t1) => {
    let dirty = false;
    for (let i = 0; i < n; i++) {
      const b = floor(t / 2.6 - off[i]) * 2.6 + off[i] * 2.6; if (b === last[i]) continue; last[i] = b; dirty = true;
      if (b < t0 || b > t1) { birth[i * 4 + 3] = 1e6; continue; }
      const p = path(b); birth.set([p[0], p[1], p[2], b], i * 4);
    }
    if (dirty) ab.needsUpdate = true; m.uniforms.uTime.value = t;
  };
  return pts;
}
const trailB = trail(small ? 2200 : 3600), trailP = trail(small ? 1200 : 2000); overB.add(trailB);

/* ---------- kapalak ---------- */
const matFly = surfMat({ flat: .8, gain: 1.15, front: 0 }), fly = new THREE.Group(), wings = [];
{
  const w = [FL.wing(true).build(), FL.wing(false).build()];
  for (const s of [1, -1]) { const g = new THREE.Group(); g.scale.x = s; w.forEach(x => { const m = new THREE.Mesh(x, matFly); m.frustumCulled = false; g.add(m); }); const h = new THREE.Group(); h.add(g); wings.push([h, s]); fly.add(h); }
  fly.add(new THREE.Mesh(FL.body().build(), matFly));
}
const _p = new V3(), _d = new V3(), _u = new V3();
function flyTo(t, path, scale, calm) {
  const a = path(t), b = path(t + .06), c = path(t - .06); _p.fromArray(a); fly.position.copy(_p);
  _d.set(b[0] - c[0], b[1] - c[1], b[2] - c[2]); if (calm > .5 || _d.length() < .02) _d.set(-.35, .9, .1); _d.normalize().lerp(new V3(0, .55, 0), .35);
  _u.copy(cam.position).sub(_p).normalize().multiplyScalar(1.1).add(new V3(0, .55, 0)); fly.up.copy(_u.normalize()); fly.lookAt(_p.add(_d));
  const f = mix(.25 + .95 * sin(t * 21 + sin(t * 2.3) * 2), .55 + .42 * sin(t * 2.6), calm);
  for (const [w, s] of wings) w.rotation.z = s * f;
  fly.scale.setScalar(scale);
}

/* ---------- 2-sahna: gulning ichi ---------- */
const sceneT = new THREE.Scene(), overT = new THREE.Scene(), matT = surfMat({ fog: .10, gain: 1.9 }), tun = new THREE.Mesh(FL.tunnel().build(), matT); sceneT.add(tun);
const zT = t => { const k = clamp((t - T.inside) / (T.tunnel - T.inside)); return mix(1.0, -37.5, k < .35 ? 1.1 * k : .385 + .615 * pow((k - .35) / .65, 1.7)); };
const pathT = t => [.24 * sin(t * 4.2), .2 * sin(t * 5.3), zT(t) - 3.0 - 1.2 * smooth(T.inside, T.tunnel, t)];
const trailT = trail(small ? 1200 : 2000); overT.add(trailT); trailT.material.uniforms.uSize.value = 1.4;

/* ---------- 3-sahna: portret va gullar ---------- */
const sceneP = new THREE.Scene(), overP = new THREE.Scene(); let portrait = null; const inst = [];
overP.add(trailP);
function loadPortrait() {
  return new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = PORTRAIT.src; }).then(im => {
    const W = PORTRAIT.w, H = PORTRAIT.h, c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, W, H).data;
    const pos = [], col = [], from = [], tm = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4, al = d[k + 3] / 255; if (al < .06 || al < .5 && rnd() > al * 2) continue;
      const X = ((x + .5) / W - .5) * PW, Y = (.5 - (y + .5) / H) * PH, e = min(...EYE.map(([a, b]) => hypot(X - a, Y - b))), f = hypot((X - FACE[0]) / 1.2, (Y - FACE[1]) / 1.7);
      const a = T.draw[0] + .35 + pow((y + .5) / H, .92) * (T.draw[1] - T.draw[0] - .3) + .1 * sin(x * .09 + y * .05) + rnd() * rnd() * .5, eye = 1 - smooth(.06, .2, e);
      const dep = a - .55 - rnd() * .5, b = pathP(max(dep, T.tunnel + .1)), r = .5;
      pos.push(X + ((y & 1 ? .25 : -.25) + (rnd() - .5) * .3) * PW / W, Y + (rnd() - .5) * .3 * PH / H, .28 * (1 - min(f, 1) ** 2)); col.push(d[k] / 255, 0, 0, max(al, .45) * min(1, al * 1.6));
      from.push(b[0] + (rnd() - .5) * r, b[1] - offY + (rnd() - .5) * r, b[2] + (rnd() - .5) * r); tm.push(dep, a, rnd(), eye);
    }
    const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute("aCol", new THREE.Float32BufferAttribute(col, 4));
    q.setAttribute("aFrom", new THREE.Float32BufferAttribute(from, 3)); q.setAttribute("aT", new THREE.Float32BufferAttribute(tm, 4));
    const mat = back => dotMat(`attribute vec4 aCol, aT; attribute vec3 aFrom; uniform float uProj, uGlint, uWave, uAmp; uniform vec3 uTap; void main() {   // oq nuqta: kattaligi = yorug'lik
      float k = clamp((uTime - aT.x) / (aT.y - aT.x), 0., 1.), e = 1. - pow(1. - k, 3.), s = aT.z * 6.283;
      vec3 p = mix(aFrom, position, e); p += vec3(sin(s * 7. + k * 5.), cos(s * 11. + k * 4.), sin(s * 5.)) * .55 * sin(3.1416 * k) * (1. - e * .5);
      p.z += .012 * sin(uTime * 1.3 + position.y * 3. + position.x * 2.);
      vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; vSq = mix(.3, 1., step(.98, k));
      float on = step(aT.x, uTime), full = uProj * ${(PH / PORTRAIT.h).toFixed(6)} / -mv.z;
      float tone = clamp(aCol.r * (1. + aT.w * uGlint * (.6 + .4 * sin(uTime * 1.6))), 0., 1.), size = full * 1.1 * pow(tone, .74);
      float d1 = distance(position.xy, vec2(${FACE[0].toFixed(3)}, ${FACE[1].toFixed(3)})) - uWave * 5.5, d2 = distance(position.xy, uTap.xy) - uTap.z * 4.5;      // musiqa zarbi va barmoq to'lqini
      float w1 = exp(-d1 * d1 * 7.) * uAmp * exp(-uWave * 1.8), w2 = exp(-d2 * d2 * 9.) * exp(-uTap.z * 2.2);
      size *= 1. + .32 * w1 + .5 * w2; p.z += .22 * w1 + .5 * w2; mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
      ${back ? `vSq = 1.; vC = vec4(0., 0., 0., aCol.a * smoothstep(.9, 1., k)); gl_PointSize = full * 1.7;` : `
      vSq = .4; float px = mix(uPx * 1.5, size, smoothstep(.75, 1., k));   // 1.6 pikseldan kichik nuqta xiralashadi, yo'qolmaydi
      vC = vec4(vec3(1.), on * mix(.75, aCol.a, k) * min(1., px * px / 2.56)); vPx = max(px, 1.6); gl_PointSize = vPx + 1.;`}
    }`, { uProj: { value: 1 }, uGlint: { value: 0 }, uWave: { value: 9 }, uAmp: { value: 0 }, uTap: { value: new V3(0, 0, 9) } }, false), m = mat(false);
    const bk = new THREE.Points(q, mat(true)); bk.frustumCulled = false; bk.renderOrder = -2; bk.material.uniforms = m.uniforms;
    portrait = new THREE.Points(q, m); portrait.add(bk); portrait.frustumCulled = false; portrait.renderOrder = -1; portrait.position.y = offY; overP.add(portrait);
  });
}
const matI = surfMat({ inst: true, fog: .0 }), G = {};
function geoms() {
  if (G.ready) return; G.ready = 1; const baked = n => { const g = new FL.Geo(); g.add(FL.rose(small ? 15 : 18, 5, 5), new V3(), new V3(0, 1, 0), 1, 0, FL.tinter(n)); return g.build(); };
  G.list = [baked("deep"), baked("blush"), baked("pink"), baked("cream"), FL.lily(4, 8, true).build(), FL.leaf().build(), FL.bouquet(false).build(() => 0)];
}
const TAPS = 18, taps = { mesh: null, n: 0 };
let garden = function () {
  geoms(); inst.forEach(m => { sceneP.remove(m); m.dispose(); }); inst.length = 0;
  const items = G.list.map(() => []), o = new THREE.Object3D(), up = new V3(0, 1, 0), rs = (() => { let s = 5; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const put = (type, x, y, z, sc, dir, birth, front) => { o.position.set(x, y, z); o.quaternion.setFromUnitVectors(up, dir.normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(up, rs() * TAU)); o.scale.setScalar(sc); o.updateMatrix(); items[type].push([o.matrix.clone(), birth, 1e6, rs(), front]); };
  const flower = (x, y, z, sc, front) => {
    const d = hypot(x / 2, (y - offY) / 3), birth = mix(T.bloom[0], T.bloom[1], round((clamp((d - .7) / 2.6) * .75 + rs() * .25) * 10) / 10) + rs() * .08,   // yarim soniyalik zarblarda ochiladi
      k = rs(), type = k < .34 ? 0 : k < .5 ? 1 : k < .68 ? 2 : k < .8 ? 3 : 4;
    put(type, x, y, z, sc * (type === 4 ? 1.12 : 1), new V3(-x * .06 + (rs() - .5) * .7, .25 + (rs() - .5) * .5, 1), birth, front);
    for (let j = 0; j < 2; j++) { const a = rs() * TAU; put(5, x + cos(a) * sc * .35, y + sin(a) * sc * .35, z - .22, sc * .95, new V3(cos(a), sin(a), .25), birth + .2, front); }
  };
  // orqa va yon gullar: yuz atrofi ochiq qoladi
  const st = small ? .98 : 1.02, ex = viewW * 1.25 + .4, ey = viewH * 1.15 + .3;
  for (let y = -ey; y <= ey; y += st * .86) for (let x = -ex + ((round(y / st) & 1) ? .5 : 0); x <= ex; x += st) {
    const X = x + (rs() - .5) * .4, Y = y + (rs() - .5) * .4, f = hypot((X - FACE[0]) / 1.75, (Y - offY - FACE[1]) / 2.2);
    if (f < 1 || Y < offY - 2.2) continue;
    if (abs(X) > PW * .5 + .9 && rs() < .16) continue;
    flower(X, Y, -.7 - rs() * 1.1, .5 + .2 * rs(), 0);
  }
  // pastdagi gulchambar, portret oldida
  const n = max(5, round(viewW * 2.6 / .62)), top = offY - 1.95, rows = max(2, Math.ceil((top + viewH * .8) / .72));
  for (let row = 0; row < rows; row++) for (let i = 0; i < n; i++) {
    const u = (i + .5 * (row & 1)) / (n - 1) * 2 - 1, X = u * viewW * 1.12, bow = .6 * pow(abs(u), 2) * min(1, viewW / 2.5);
    flower(X, top - row * .72 + bow + (rs() - .5) * .22, .45 + min(row, 3) * .2, .47 + .13 * rs(), 1);
  }
  // guldastalar
  const lean = s => new V3(-s * .16, 1, .42), bq = (x, y, z, s, k) => put(6, x, y, z, s, lean(Math.sign(x)), T.bloom[0] + 1.5 + k * .5, 1);
  if (viewW > 3.4) { const m = min(4, floor((viewW - 1.9) / 1.35)); for (let i = 0; i < m; i++) for (const s of [-1, 1]) bq(s * (2.75 + i * 1.45), offY - 1.75 + (i & 1) * 1.7, .1 - i * .15, .4 + .05 * (i & 1), i); }
  else for (const s of [-1, 1]) bq(s * viewW * .74, offY - 2.75, .75, .3, 1);
  const add = (geo, list) => {
    if (!list.length) return; const g = geo.clone(), m = new THREE.InstancedMesh(g, matI, list.length), a = new Float32Array(list.length * 4);
    list.forEach((it, i) => { m.setMatrixAt(i, it[0]); a.set(it.slice(1), i * 4); }); g.setAttribute("aInst", new THREE.InstancedBufferAttribute(a, 4)); m.frustumCulled = false; sceneP.add(m); inst.push(m); return m;
  };
  items.forEach((l, i) => add(G.list[i], l));
  taps.mesh = [0, 2, 4].map(i => add(G.list[i], Array.from({ length: TAPS / 3 }, () => [new THREE.Matrix4(), 1e6, 2e6, rnd(), 1])));
};
/* yog'ilayotgan yaproqlar */
const petals = new THREE.InstancedMesh(FL.petal().build(), surfMat(), 64); petals.frustumCulled = false; sceneP.add(petals);
const pSeed = Array.from({ length: 64 }, () => [rnd(), rnd(), rnd(), rnd()]), dummy = new THREE.Object3D();
petals.material.vertexShader = petals.material.vertexShader.replace("vec4 w = modelMatrix * vec4(p, 1.);", "vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.); n = mat3(instanceMatrix) * n;");
function rain(t) {
  pSeed.forEach(([a, b, c, d], i) => {
    const sp = .45 + .5 * b, H = viewH * 2.6, k = ((t - T.bloom[0]) * sp / H + a), y = viewH * 1.3 - (k - floor(k)) * H, on = k >= 1 ? 1 : 0;
    dummy.position.set((c * 2 - 1) * viewW * 1.2 + .5 * sin(t * (.6 + d) + a * 9), y, -2.2 + d * 1.9); dummy.rotation.set(t * (.7 + b) + a * 9, t * .6 + c * 9, t * (.4 + d)); dummy.scale.setScalar(on * (.2 + .12 * c)); dummy.updateMatrix(); petals.setMatrixAt(i, dummy.matrix);
  });
  petals.instanceMatrix.needsUpdate = true;
}

/* ---------- oxirgi kadr: harflar, nur ---------- */
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qScene = new THREE.Scene(), qCam = new THREE.Camera(); quad.frustumCulled = false; qScene.add(quad);
const qv = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const matGlow = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { tScene: { value: rtScene.texture }, uAsp: { value: 1 } }, vertexShader: qv, fragmentShader: `
  uniform sampler2D tScene; uniform float uAsp; varying vec2 vUv;
  void main() { vec3 s = vec3(0.); for (int i = 0; i < 28; i++) { float f = float(i) + .5, r = sqrt(f / 28.) * .06, a = f * 2.39996; vec3 c = texture2D(tScene, vUv + vec2(cos(a) / uAsp, sin(a)) * r).rgb; s += c * smoothstep(.25, 1., max(c.r, c.b)) * (1.2 - f / 28.); } gl_FragColor = vec4(s / 19., 1.); }` });
const matOut = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  uniforms: { tScene: { value: rtScene.texture }, tGlow: { value: rtGlow.texture }, tAtlas: { value: atlas }, tWord: { value: wordTex }, uCell: { value: cell }, uGrid: { value: gridN }, uFade: { value: 1 }, uHalo: { value: new THREE.Vector4() }, uAsp: { value: 1 }, uMono: { value: 0 } }, vertexShader: qv, fragmentShader: `
  uniform float uMono; uniform sampler2D tScene, tGlow, tAtlas, tWord; uniform vec2 uCell, uGrid; uniform float uFade, uAsp; uniform vec4 uHalo; varying vec2 vUv;
  void main() {
    vec2 q = gl_FragCoord.xy / uCell, c = floor(q), f = q - c; vec4 s = texture2D(tScene, (c + .5) / uGrid);
    float id = mod(floor(s.a * 16. + .5), 8.); vec3 o = vec3(0.);
    vec2 h = (vUv - uHalo.xy) * vec2(uAsp, 1.) / uHalo.z; float d = dot(h, h);
    o += vec3(.62, .12, .30) * uHalo.w * (1. - .6 * uMono) * exp(-d * 2.2);
    if (id > .5) {
      float row = uGrid.y - 1. - c.y, len = floor(texture2D(tWord, vec2(.5 / 32., (id + .5) / 8.)).g * 255. + .5), k = mod(c.x + row * 4., len);
      float g = floor(texture2D(tWord, vec2((k + .5) / 32., (id + .5) / 8.)).r * 255. + .5);
      vec2 u = (vec2(mod(g, 16.), floor(g / 16.)) + vec2(f.x, 1. - f.y)) / vec2(16., 6.);
      float a = textureGrad(tAtlas, u, dFdx(q) / vec2(16., 6.), dFdy(q) / vec2(16., 6.)).r;
      o = s.rgb * (.5 + .95 * a) + a * .05 * s.rgb;
    }
    float keep = step(5.5, id) * step(id, 6.5); vec3 gl = texture2D(tGlow, vUv).rgb * .32;
    float lum = dot(o, vec3(.42, .43, .15)); o = mix(o, vec3(smoothstep(.05, .78, lum)) * .8, uMono * (1. - keep)); gl = mix(gl, vec3(max(gl.r, gl.g)) * vec3(.9, .95, 1.), uMono * .8); o += gl; gl_FragColor = vec4(o * uFade, 1.);
  }` });

/* ---------- kamera: speed ramp ---------- */
let fitB = 14;
const ramp = (x, h) => { const s = x < .5 ? .5 * pow(2 * x, h) : 1 - .5 * pow(2 - 2 * x, h); return mix(x, s, .9); };
// [vaqt, burilish, balandlik burchagi, masofa, [nishon], keskinlik]
const keys = () => { const F = fitB, near = min(F * .42, 6.6), mid = [0, 1.95, 0], top = [0, 3.7, 0], H = HEART.toArray(), hf = [0, 3.4, .8]; return [
  [0, -.45, .1, F * 1.12, mid, 1], [1.5, -.3, .1, F * 1.08, mid, 1.2], [7.4, .75, .2, F, mid, 1.3],
  [9.05, 1.5, .42, near, top, 4], [10.7, 1.95, .38, near * .93, top, 1.2],
  [12.05, 4.3, .16, F * 1.02, mid, 4.2], [13.4, 4.75, .2, F * .97, mid, 1.2],
  [15.05, TAU + .12, .42, F * .5, hf, 3.6], [16.8, TAU, .5236, 4.4, H, 1.6],
  [T.inside, TAU, .5236, .1, H, 0]]; };
let K = keys();
function camB(t) {
  let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++;
  const a = K[i], b = K[i + 1], x = clamp((t - a[0]) / (b[0] - a[0])), e = b[5] ? ramp(x, b[5]) : pow(x, 2.6);
  const az = mix(a[1], b[1], e), el = mix(a[2], b[2], e), d = b[5] ? exp(mix(Math.log(a[3]), Math.log(b[3]), e)) : mix(a[3], b[3], e), g = lerp3(a[4], b[4], e);
  cam.up.set(0, 1, 0); cam.position.set(g[0] + d * cos(el) * sin(az), g[1] + d * sin(el), g[2] + d * cos(el) * cos(az)); cam.lookAt(g[0], g[1], g[2]);
  cam.rotateZ((b[5] ? 0 : pow(x, 2) * .5)); 
  const wide = b[5] ? 0 : smooth(.2, 1, x); cam.fov = FOV + 26 * wide;
}
const look = { x: 0, y: 0, tx: 0, ty: 0 }; let distP = 10;
function camP(t) {
  const x = clamp((t - T.deep[0]) / 2.4), y = clamp((t - (T.deep[1] - 2.2)) / 2.2), k = ramp(x, 3.4) * (1 - ramp(y, 3)), start = 1 - smooth(T.tunnel, T.draw[1] + .6, t);
  const ex = (EYE[0][0] + EYE[1][0]) / 2, ey = (EYE[0][1] + EYE[1][1]) / 2 + offY, eyeK = k;
  const d = distP * mix(1, .52, eyeK) * (1 - .16 * start) + .1 * sin(t * .5), cx = mix(camX, ex, eyeK), cy = ey * eyeK + (offY * .9 + .3) * .16 * start;
  cam.fov = FOV; cam.up.set(0, 1, 0); cam.position.set(cx + look.x * .55 + .1 * sin(t * .4), cy + look.y * .35, d); cam.lookAt(cx, cy, 0);
}

/* ---------- o'lcham ---------- */
function resize() {
  const w = innerWidth, h = innerHeight, pr = min(devicePixelRatio || 1, small ? 2.5 : 2) * quality; renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
  renderer.getDrawingBufferSize(res); const cw = small ? 2.7 : 4;
  cell.set(max(3, round(cw * pr)), max(5, round(cw * 1.5 * pr))); gridN.set(res.x / cell.x, res.y / cell.y);
  rtScene.setSize(Math.ceil(gridN.x), Math.ceil(gridN.y)); gridN.set(rtScene.width, rtScene.height); rtGlow.setSize(max(8, rtScene.width >> 1), max(8, rtScene.height >> 1));
  const asp = w / h; cam.aspect = asp; matGlow.uniforms.uAsp.value = matOut.uniforms.uAsp.value = asp;
  fitB = max(5.0 / HALF, 3.35 / (HALF * asp)); K = keys();
  viewH = max(PH / 2 / .84, PW * .405 / asp); viewW = viewH * asp; camX = FACE[0] * .75 * (1 - smooth(.6, 1.1, asp)); distP = viewH / HALF; offY = viewH * .94 - 2.86;
  if (portrait) portrait.position.y = offY; garden();
}

/* ---------- matn ---------- */
const tapAt = { x: 0, y: 0, t: -99 };
let curLine = -2;
function words(t) {
  const L = CFG.lines, i = L.findIndex(l => t >= l[0] && t < l[1]), el = $("line");
  if (i !== curLine) { curLine = i; if (i >= 0) el.textContent = L[i][2]; }
  const o = i < 0 ? 0 : smooth(L[i][0], L[i][0] + .9, t) * (1 - smooth(L[i][1] - .6, L[i][1], t)); el.style.opacity = o;
  const e = smooth(T.end, T.end + 2, t); $("end").style.opacity = e; $("scrim").style.opacity = max(o, e, t > T.bloom[0] ? .55 : 0);
  $("replay").classList.toggle("on", t > T.end + 2);
}

/* ---------- kadr ---------- */
function frame(t) {
  let S, O, fade = 1; matOut.uniforms.uHalo.value.w = 0; const px = renderer.getPixelRatio();
  if (t < T.inside) {
    S = sceneB; O = overB; camB(t); const g = clamp((t - T.grow[0]) / (T.grow[1] - T.grow[0])); matB.uniforms.uReveal.value = t < T.grow[0] ? -1 : g * 1.16;
    flyTo(t, pathB, .62 * (1 - .4 * smooth(T.land - 1.5, T.land, t)) * (1 - .7 * smooth(T.dive + .2, T.dive + 1.1, t)), smooth(T.land - .3, T.land + .1, t) * (1 - smooth(T.dive - .15, T.dive, t))); fly.visible = t > .15 && t < T.dive + 1.05;
    trailB.userData.step(t, pathB, .1, T.dive + .9); overB.getObjectByName("form").material.uniforms.uTime.value = t; fade = 1 - .85 * smooth(T.inside - .22, T.inside, t);
  } else if (t < T.tunnel) {
    S = sceneT; O = overT; cam.fov = 61 - 16 * smooth(T.inside, T.tunnel, t); cam.up.set(0, 1, 0); const z = zT(t); cam.position.set(.12 * sin(t * 1.7), .1 * cos(t * 1.3), z); cam.lookAt(0, 0, z - 6); cam.rotateZ((t - T.inside) * .32 + .5);
    flyTo(t, pathT, .4, 0); fly.visible = true; trailT.userData.step(t, pathT, T.inside - .5, T.tunnel); fade = smooth(T.inside - .12, T.inside + .35, t) * (1 - smooth(T.tunnel - .5, T.tunnel, t));
  } else {
    S = sceneP; O = overP; camP(t); matI.uniforms.uTime.value = t; rain(t);
    flyTo(t, pathP, mix(.3, .42, smooth(T.draw[1], T.draw[1] + 1, t)), smooth(T.end + 1.4, T.end + 2, t)); fly.visible = t > T.tunnel + .2; matFly.uniforms.uFront.value = 1; trailP.userData.step(t, pathP, T.tunnel + .1, T.end + 1.6);
    if (portrait) { const u = portrait.material.uniforms; u.uTime.value = t; u.uProj.value = res.y / (2 * HALF); u.uGlint.value = .16 * smooth(T.deep[0], T.deep[0] + 2, t);
      const bt = beatTime(t) - BEAT0; u.uWave.value = ((bt % BAR) + BAR) % BAR; u.uAmp.value = smooth(T.draw[1], T.draw[1] + .8, t); u.uTap.value.set(tapAt.x, tapAt.y, max(0, t - tapAt.t)); }
    const c = new V3(0, offY + .5, -.5).project(cam); matOut.uniforms.uHalo.value.set(c.x * .5 + .5, c.y * .5 + .5, .52 * distP / cam.position.z * min(1, viewW / 1.9), .42 * smooth(T.draw[1] - 1, T.bloom[1], t)); fade = smooth(T.tunnel, T.tunnel + .5, t);
  }
  if (t < T.tunnel) matFly.uniforms.uFront.value = 0;
  if (CALM) fade *= t > T.dive - .6 && t < T.tunnel ? (1 - smooth(T.dive - .6, T.dive, t)) : 1;
  if (fly.parent !== S) S.add(fly);
  cam.updateProjectionMatrix(); O.children.forEach(p => { p.material.uniforms.uPx.value = px * (small ? .95 : 1.15); });
  renderer.setRenderTarget(rtScene); renderer.clear(); renderer.render(S, cam);
  quad.material = matGlow; renderer.setRenderTarget(rtGlow); renderer.render(qScene, qCam);
  matOut.uniforms.uMono.value = CFG.monoFlowers ? smooth(T.inside + .8, T.tunnel - .7, t) : 0;   // rang tubsizlikda yo'qoladi
  matOut.uniforms.uFade.value = fade; quad.material = matOut; renderer.setRenderTarget(null); renderer.clear(); renderer.render(qScene, qCam);
  if (!(CALM && fade < .02)) renderer.render(O, cam);
  words(t);
}

/* ---------- boshqaruv ---------- */
const music = $("music"); let tuned = 0, t = 0, playing = false, prev = 0, slow = 0, count = 0, hasMusic = true, muted = false;
music.addEventListener("error", () => { hasMusic = false; $("sound").classList.remove("on"); });
const singing = () => hasMusic && !music.paused && music.readyState > 2; let looped = false;
music.addEventListener("timeupdate", () => { if (t > T.end + 1 && music.currentTime < t - 8) looped = true; });
function beatTime(t) { return singing() ? music.currentTime : t; }
function sing() { if (!hasMusic) return; music.muted = muted; music.volume = .9; music.play().then(() => $("sound").classList.add("on")).catch(() => {}); }
function loop(now) {
  const dt = min((now - prev) / 1000, .1); prev = now;
  if (playing && !document.hidden) {
    t += dt; if (singing() && music.currentTime > .1 && t < music.duration - 1 && !looped) { const e = music.currentTime - (CFG.musicStart || 0) - t; if (abs(e) > 1.5) t = max(0, t + e); else if (abs(e) > .04) t += e * .08; }
    look.x += (look.tx - look.x) * .04; look.y += (look.ty - look.y) * .04; frame(t);
    // juda sekin bo'lsa sifat pasayadi; foyda bermasa qaytariladi
    count++; slow += dt; if (count === 60) { const ms = slow / 60; count = slow = 0;
      if (tuned > 0 && ms > tuned * .88) { quality = 1; tuned = -1; resizeLight(); }
      else if (tuned >= 0 && ms > .046 && quality > .6) { tuned = ms; quality *= .78; resizeLight(); } else if (tuned > 0) tuned = 0; }
  }
  requestAnimationFrame(loop);
}
function resizeLight() { const g = garden; garden = () => {}; resize(); garden = g; }   // sifat pasayganda gullar qayta terilmaydi
function begin() { t = 0; looped = false; tapAt.t = -99; playing = true; $("start").classList.add("gone"); if (hasMusic) { try { music.currentTime = CFG.musicStart || 0; } catch (e) {} } sing(); }
$("open").onclick = begin; $("replay").onclick = () => { taps.mesh.forEach(m => { const a = m.geometry.attributes.aInst; for (let i = 0; i < a.count; i++) a.setX(i, 1e6); a.needsUpdate = true; }); begin(); };
$("sound").onclick = () => { muted = !muted; music.muted = muted; $("sound").classList.toggle("off", muted); };
document.addEventListener("visibilitychange", () => { if (document.hidden) music.pause(); else if (playing) sing(); });
addEventListener("pointermove", e => { look.tx = e.clientX / innerWidth * 2 - 1; look.ty = -(e.clientY / innerHeight * 2 - 1); });
$("c").addEventListener("pointerdown", e => {                      // tekkan joyda gul ochiladi
  if (t < T.end || !taps.mesh) return; const v = new V3(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2, .5).unproject(cam).sub(cam.position), k = (1.7 - cam.position.z) / v.z, p = cam.position.clone().addScaledVector(v, k);
  const h = cam.position.clone().addScaledVector(v, -cam.position.z / v.z); tapAt.x = h.x; tapAt.y = h.y - offY; tapAt.t = t;
  if (hypot((h.x - FACE[0]) / 1.5, (h.y - offY - FACE[1]) / 2) < 1) return;   // yuzga tegsa gul emas, nuqtalar to'lqini
  const m = taps.mesh[taps.n % 3], i = floor(taps.n / 3) % (TAPS / 3), a = m.geometry.attributes.aInst; taps.n++;
  dummy.position.copy(p); dummy.quaternion.setFromUnitVectors(new V3(0, 1, 0), new V3((rnd() - .5) * .5, .3, 1).normalize()); dummy.scale.setScalar(.36 + .14 * rnd()); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); m.instanceMatrix.needsUpdate = true; a.setXYZW(i, t, t + 9, rnd(), 1); a.needsUpdate = true;
});
let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { resize(); if (FREEZE !== null) frame(FREEZE); }, 120); });

$("startName").textContent = CFG.startName; $("endName").textContent = CFG.endName;
{ const d = new Date(CFG.met[0], CFG.met[1] - 1, CFG.met[2]), g = CFG.gift, today = new Date(), end = new Date(max(new Date(today.getFullYear(), today.getMonth(), today.getDate()), new Date(g[0], g[1] - 1, g[2]))), n = round((end - d) / 864e5); $("endDate").textContent = `We met on ${d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.` + (n > 0 ? ` ${n} days of you.` : ""); }
resize();
loadPortrait().then(() => {
  window.__seek = v => { playing = false; t = v; frame(v); $("start").classList.add("gone"); };
  if (FREEZE !== null) { $("start").hidden = true; t = FREEZE; frame(t); } else {
    for (const x of [7, 19.5, 31]) frame(x);                        // shaderlar oldindan tayyorlanadi, boshida qotmaydi
    for (const id of ["line", "end", "scrim"]) $(id).style.opacity = 0;
    renderer.setRenderTarget(null); renderer.setClearColor(0, 1); renderer.clear(); renderer.setClearColor(0, 0);
    requestAnimationFrame(n => { prev = n; loop(n); });
  }
});
})();
