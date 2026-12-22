import { toWire, alignTurns, bend } from './bend.js';
import { shapes } from './shapes.js';

const N = 420;            // segments along the wire
const CAP = 5;            // rings that round off each end
const FOV = 0.42;         // vertical field of view, radians
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };

/* ---------- shapes ---------- */

function sample(shape) {
  let pts;
  if (shape.fn) pts = Array.from({ length: N + 1 }, (_, i) => shape.fn(i / N));
  else {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', shape.d);
    const total = path.getTotalLength();
    pts = Array.from({ length: N + 1 }, (_, i) => {
      const { x, y } = path.getPointAtLength(total * i / N);
      return [x, y, shape.z ? shape.z(i / N, x, y) : 0];
    });
    // Steel cannot take a sharp corner, so every corner gets a small bend radius.
    for (let k = 0; k < 7; k++) {
      pts = pts.map((p, i) => i && i < N ? p.map((v, j) => (pts[i - 1][j] + 2 * v + pts[i + 1][j]) / 4) : p);
    }
  }
  const lo = [0, 1].map((j) => Math.min(...pts.map((p) => p[j])));
  const hi = [0, 1].map((j) => Math.max(...pts.map((p) => p[j])));
  const c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
  const at = (p) => [p[0] - c[0], c[1] - p[1], p[2] || 0]; // centred, y up
  pts = pts.map(at);
  const eyes = shape.eyes.map((e) => {
    const q = at(e);
    // On a globe there is a near and a far wire at every spot. Eyes belong on the near one.
    const near = (p) => Math.hypot(p[0] - q[0], p[1] - q[1]) - p[2] * 0.4;
    let i = 0;
    pts.forEach((p, k) => { if (near(p) < near(pts[i])) i = k; });
    return { i, dx: q[0] - pts[i][0], dy: q[1] - pts[i][1] };
  });
  return { ...shape, wire: toWire(pts), pts, eyes, w: hi[0] - lo[0] + shape.r * 2, h: hi[1] - lo[1] + shape.r * 2 };
}

/* ---------- shaders ---------- */

const LIGHT = `
uniform float uSweep; uniform vec3 uTint;
float box(vec2 p, vec2 c, vec2 r, float soft) {
  vec2 d = abs(p - c) - r;
  return smoothstep(soft, -soft, max(d.x, d.y));
}
// The photo studio around the wire: one overhead softbox, three strip lights, a dark floor.
vec3 studio(vec3 d) {
  float a = atan(d.x, d.z) + uSweep;
  a = mod(a + 3.14159, 6.28318) - 3.14159;
  float y = d.y;
  // Lights soften where the surface curves away quickly, so thin wire does not shimmer.
  float w = clamp(length(fwidth(d)) * .9, 0., .6);
  vec3 c = mix(vec3(.036, .031, .058), vec3(.27, .25, .38), smoothstep(-.7, .8, y));
  c += vec3(1.00, .98, 1.0) * 2.6 * smoothstep(.70 - w, .86 + w, y);
  c += vec3(.86, .84, 1.0) * 3.0 * box(vec2(a, y), vec2(-1.15, .12), vec2(.17, .62), .05 + w);
  c += vec3(1.0, .95, .90) * 1.7 * box(vec2(a, y), vec2(.95, .22), vec2(.34, .30), .07 + w);
  c += vec3(.60, .56, .98) * 1.5 * box(vec2(a, y), vec2(2.75, 0.), vec2(.24, .75), .10 + w);
  c += uTint * smoothstep(-.05, -.75, y);
  return c;
}
vec3 film(vec3 x) { x = x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14); return pow(clamp(x, 0., 1.), vec3(1. / 2.2)); }
`;

const TUBE_VS = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uPts; uniform mat4 uModel, uProj; uniform float uR; uniform int uN; uniform vec3 uShadow; uniform float uGrow, uTaper;
out vec3 vN, vP; out float vS, vZ;
void main() {
  int ring = gl_InstanceID + (gl_VertexID & 1), last = uN + 2 * ${CAP};
  int i = clamp(ring - ${CAP}, 0, uN);
  vec3 p = texelFetch(uPts, ivec2(i, 0), 0).xyz, t = texelFetch(uPts, ivec2(i, 1), 0).xyz, n = texelFetch(uPts, ivec2(i, 2), 0).xyz;
  vS = float(i) / float(uN);
  float cap = 0.; // -1 at the first tip, 1 at the last tip
  if (ring < ${CAP}) cap = float(ring) / ${CAP}. - 1.;
  if (ring > last - ${CAP}) cap = 1. - float(last - ring) / ${CAP}.;
  float s = sin(cap * 1.5708), c = cos(cap * 1.5708);
  float a = float(gl_VertexID / 2) / 14. * 6.28318;
  vec3 side = n * cos(a) + cross(t, n) * sin(a);
  vec3 nor = side * c + t * s;
  float r = uR * mix(1., .25 + .75 * sin(vS * 3.14159), uTaper) + uGrow;
  vec4 w = uModel * vec4(p, 1.);
  vZ = w.z;
  vN = mat3(uModel) * nor; w.xyz += normalize(vN) * r; vN = normalize(vN);
  if (uShadow.z > 0.) { w.xy += uShadow.xy * (w.z + 14.); w.z = uShadow.z - 4.; }
  vP = w.xyz;
  gl_Position = uProj * w;
}`;

const TUBE_FS = `#version 300 es
precision highp float;
in vec3 vN, vP; in float vS, vZ; out vec4 o;
uniform vec3 uEye, uShadow; uniform vec4 uInk; uniform float uGleam;
${LIGHT}
void main() {
  if (uShadow.z > 0.) { if (vZ < 0.) discard; o = vec4(.20, .13, .02, .085); return; }
  vec3 n = normalize(vN), v = normalize(uEye - vP), r = reflect(-v, n);
  float f = pow(1. - max(dot(n, v), 0.), 5.);
  vec3 steel = mix(vec3(.70, .67, .90), vec3(1.), f * .5);
  vec3 c = studio(r) * steel;
  c += vec3(.8, .78, 1.) * exp(-pow((vS - uGleam) * 26., 2.)) * .8 * max(n.z, 0.);
  c = mix(c, uInk.rgb + studio(r) * .10, uInk.a);
  o = vec4(film(c), 1.);
}`;

const EYE_VS = `#version 300 es
precision highp float;
uniform mat4 uProj; uniform vec3 uAt, uSize; uniform float uTilt;
out vec3 vL, vP;
void main() {
  float u = float(gl_InstanceID + (gl_VertexID & 1)) / 24. * 3.14159, a = float(gl_VertexID / 2) / 32. * 6.28318;
  vL = vec3(sin(u) * cos(a), cos(u), sin(u) * sin(a));
  vec3 q = vL * uSize; float c = cos(uTilt), s = sin(uTilt);
  vP = uAt + vec3(c * q.x - s * q.y, s * q.x + c * q.y, q.z);
  gl_Position = uProj * vec4(vP, 1.);
}`;

const EYE_FS = `#version 300 es
precision highp float;
in vec3 vL, vP; out vec4 o; uniform vec3 uEye, uGaze, uSize;
${LIGHT}
void main() {
  vec3 l = normalize(vL), n = normalize(vL / uSize), v = normalize(uEye - vP), r = reflect(-v, n);
  float d = dot(l, normalize(uGaze)), w = fwidth(d);
  float pupil = smoothstep(.80 - w, .80 + w, d);
  float wrap = .5 + .5 * dot(n, normalize(vec3(-.35, .75, .6)));
  vec3 c = mix(vec3(.16, .15, .24), vec3(1.05, 1.04, 1.08), wrap);
  c = mix(c, vec3(.012), pupil);
  c += studio(r) * mix(.05, .16, pupil);
  o = vec4(film(c), 1.);
}`;

const FULL_VS = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 1., 1.); }`;

const WALL_FS = `#version 300 es
precision highp float;
out vec4 o; uniform vec2 uRes, uPool; uniform float uReach;
void main() {
  vec2 p = (gl_FragCoord.xy - uPool) / uRes.y / uReach;
  p.y *= p.y < 0. ? 1.5 : 1.;
  float pool = exp(-dot(p, p) * 2.6);
  vec3 c = mix(vec3(.031, .030, .036), vec3(.172, .170, .196), pool);
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  o = vec4(c + (grain - .5) / 170., 1.);
}`;

const NOTE_VS = `#version 300 es
precision highp float;
uniform mat4 uProj; uniform vec4 uRect; uniform float uTilt, uCurl;
out vec2 vUV; out vec3 vN, vP;
vec3 sheet(vec2 q) {
  // q: -1..1 across the sheet. The lower right corner lifts, like the paper behind Clippy.
  float lift = max(0., q.x * .55 - q.y * .75 - .62);
  vec3 p = vec3(q * uRect.zw * .5, lift * lift * 210. * uCurl + 3. * sin(q.y * 2.6 + q.x) * smoothstep(.7, -.4, q.y));
  p.xy += vec2(-.5, .7) * lift * lift * 70. * uCurl;
  float c = cos(uTilt), s = sin(uTilt);
  return vec3(c * p.x - s * p.y + uRect.x, s * p.x + c * p.y + uRect.y, p.z);
}
void main() {
  vec2 q = vec2(float(gl_VertexID / 2), float(gl_InstanceID + (gl_VertexID & 1))) / 24. * 2. - 1.;
  vP = sheet(q);
  vN = normalize(cross(sheet(q + vec2(.02, 0.)) - vP, sheet(q + vec2(0., .02)) - vP));
  vUV = q; gl_Position = uProj * vec4(vP, 1.);
}`;

const NOTE_FS = `#version 300 es
precision highp float;
in vec2 vUV; in vec3 vN, vP; out vec4 o; uniform vec4 uRect; uniform float uLine;
void main() {
  vec3 n = normalize(vN); if (n.z < 0.) n = -n;
  vec2 px = (vUV * .5 + .5) * uRect.zw;
  float row = abs(fract((uRect.w - px.y) / uLine) - .5) * uLine;
  float rule = smoothstep(1.1, .4, uLine * .5 - row);
  float margin = smoothstep(1.4, .5, abs(px.x - uLine * 1.05));
  vec3 c = vec3(.953, .890, .420);
  c = mix(c, vec3(.60, .62, .52), rule * .45);
  c = mix(c, vec3(.80, .25, .20), margin * .6);
  float lit = dot(n, normalize(vec3(-.45, .55, .85)));
  o = vec4(c * (.36 + .70 * max(lit, 0.)), 1.);
}`;

/* ---------- small matrix kit ---------- */

const perspective = (f, aspect, n, r) => {
  const k = 1 / Math.tan(f / 2);
  return [k / aspect, 0, 0, 0, 0, k, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0];
};
// Rotate x, then y, then z, then scale and move.
const model = (rx, ry, rz, s, x, y, z) => {
  const [a, b, c, d, e, f] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)];
  return [e * c * s, f * c * s, -d * s, 0,
    (e * d * b - f * a) * s, (f * d * b + e * a) * s, c * b * s, 0,
    (e * d * a + f * b) * s, (f * d * a - e * b) * s, c * a * s, 0, x, y, z, 1];
};
const apply = (m, x, y, z) => [0, 1, 2].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);

/* ---------- renderer ---------- */

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(p, i);
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

// Points, tangents and a twist-free normal for every ring, packed as three texture rows.
function frames(pts, n, out) {
  const row = (n + 1) * 4, T = [0, 0, 0], N0 = [0, 0, 1];
  for (let i = 0; i <= n; i++) {
    const a = Math.max(0, i - 1) * 3, b = Math.min(n, i + 1) * 3;
    for (let j = 0; j < 3; j++) T[j] = pts[b + j] - pts[a + j];
    const l = Math.hypot(...T) || 1;
    for (let j = 0; j < 3; j++) T[j] /= l;
    let d = N0[0] * T[0] + N0[1] * T[1] + N0[2] * T[2];
    if (Math.abs(d) > 0.999) { N0[0] += 0.3; N0[1] += 0.2; d = N0[0] * T[0] + N0[1] * T[1] + N0[2] * T[2]; }
    for (let j = 0; j < 3; j++) N0[j] -= d * T[j];
    const m = Math.hypot(...N0) || 1;
    for (let j = 0; j < 3; j++) {
      N0[j] /= m;
      out[i * 4 + j] = pts[i * 3 + j]; out[row + i * 4 + j] = T[j]; out[row * 2 + i * 4 + j] = N0[j];
    }
  }
  return out;
}

/* ---------- stage ---------- */

export function start(canvas, scenes) {
  const set = scenes.map((el) => {
    const shape = sample(shapes[el.dataset.shape]);
    return { el, frame: el.querySelector('.frame'), stage: el.querySelector('.stage'), shape };
  });
  // The wire arrives as a straight piece of steel and bends into the mascot.
  const raw = toWire(Array.from({ length: N + 1 }, (_, i) => [(i / N - 0.5) * 620, 0, 0]));
  alignTurns(set[0].shape.wire, raw);
  for (let i = 1; i < set.length; i++) alignTurns(set[i - 1].shape.wire, set[i].shape.wire);

  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, stencil: true, powerPreference: 'high-performance' });
  if (!gl) return drawFlat(set);

  let tube, eye, wall, note, wireTex, browTex;
  function setup() {
    tube = program(gl, TUBE_VS, TUBE_FS); eye = program(gl, EYE_VS, EYE_FS);
    wall = program(gl, FULL_VS, WALL_FS); note = program(gl, NOTE_VS, NOTE_FS);
    gl.bindVertexArray(gl.createVertexArray());
    [wireTex, browTex] = [0, 1].map(() => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      return t;
    });
  }
  setup();

  // While the wire swings between shapes, shrink and nudge it so that no part leaves the screen.
  function keepOnScreen(scale, X, Y) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let k = 0; k < pts.length; k += 3) {
      x0 = Math.min(x0, pts[k]); x1 = Math.max(x1, pts[k]);
      y0 = Math.min(y0, pts[k + 1]); y1 = Math.max(y1, pts[k + 1]);
    }
    const right = W / 2 - 24, top = H / 2 - 84, low = -H / 2 + 28;
    scale *= Math.min(1, 2 * right / ((x1 - x0) * scale), (top - low) / ((y1 - y0) * scale));
    X = clamp(X, -right - x0 * scale, right - x1 * scale);
    Y = clamp(Y, low - y0 * scale, top - y1 * scale);
    return [scale, X, Y];
  }

  const pts = new Float32Array((N + 1) * 3), packed = new Float32Array((N + 1) * 12);
  const BROW = 16, browPts = new Float32Array((BROW + 1) * 3), browPacked = new Float32Array((BROW + 1) * 12);

  let W, H, dpr, layout = [];
  let quality = Math.min(devicePixelRatio || 1, 2);
  function resize() {
    W = canvas.clientWidth; H = canvas.clientHeight; dpr = quality;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const vh = innerHeight;
    layout = set.map(({ el, frame, stage }) => {
      const s = stage.getBoundingClientRect(), f = frame.getBoundingClientRect(), e = el.getBoundingClientRect();
      const top = e.top + scrollY;
      // from..to: the scroll range in which this frame is pinned and the shape holds still.
      return { from: top, to: top + e.height - Math.max(f.height, vh), x: s.left + s.width / 2, y: s.top - f.top + s.height / 2, w: s.width, h: s.height };
    });
    wake();
  }

  /* ---------- state ---------- */

  const now = () => performance.now() / 1000;
  const born = now();
  let last = born, pos = null, intro = calm.matches ? 1 : 0, clock = 0;
  const look = { x: 0, y: 0, tx: 0.2, ty: 0 };
  let pluck = 0, pluckV = 0, turn = 0, blink = 0, nextBlink = 3, gleam = 2, paused = false, raf = 0, slow = 0;

  // 2.35 means: scene 2, a third of the way to scene 3.
  function target() {
    const y = scrollY;
    for (let i = layout.length - 1; i >= 0; i--) {
      if (y >= layout[i].from) {
        if (i === layout.length - 1 || y <= layout[i].to) return i;
        return i + (y - layout[i].to) / (layout[i + 1].from - layout[i].to);
      }
    }
    return 0;
  }
  // Progress through the pinned part of a scene, for the slow turn while a shape holds.
  const hold = (i) => clamp((scrollY - layout[i].from) / Math.max(1, layout[i].to - layout[i].from));

  function frame() {
    raf = 0;
    // real drives easing, so slow devices still arrive on time. dt is capped to keep the spring stable.
    const t = now(), real = t - last, dt = Math.min(0.05, real);
    last = t;
    if (!paused) clock += dt;

    if (dt > 0.024 && !document.hidden) slow++; else slow = Math.max(0, slow - 0.5);
    // A phone that cannot hold the frame rate gets fewer pixels, never fewer frames.
    if (slow > 40 && quality > 1) { quality = Math.max(1, quality - 0.5); slow = 0; resize(); }

    const goal = target();
    const direct = calm.matches || paused;
    if (pos === null && goal > 0) intro = 1; // opened halfway down the page
    if (pos === null || direct) pos = direct ? Math.round(goal) : goal;
    else if (intro === 1) pos += (goal - pos) * (1 - Math.exp(-real * 7));
    if (!direct && Math.abs(goal - pos) < 0.0005) pos = goal;
    intro = direct ? 1 : Math.min(1, intro + Math.min(real, 0.25) / 1.9);

    look.x += (look.tx - look.x) * (1 - Math.exp(-dt * 6));
    look.y += (look.ty - look.y) * (1 - Math.exp(-dt * 6));
    pluckV += (-pluck * 420 - pluckV * 7) * dt; pluck += pluckV * dt;
    if (!direct) {
      blink = clock > nextBlink ? 1 : 0;
      if (clock > nextBlink + 0.16) nextBlink = clock + 2.2 + Math.random() * 3.6;
      gleam = gleam > 1.2 ? 2 : gleam + dt * 0.9;
    } else { blink = 0; gleam = 2; }

    const i = Math.min(set.length - 1, Math.floor(pos)), f = i === set.length - 1 ? 0 : pos - i;
    const A = set[i].shape, B = set[Math.min(i + 1, set.length - 1)].shape, e = ease(f);
    if (intro < 1) bend(raw, A.wire, intro, pts); else bend(A.wire, B.wire, f, pts);
    draw(i, f, e, A, B);
    if (!direct || Math.abs(look.tx - look.x) > 0.01) wake();
  }

  function draw(i, f, e, A, B) {
    const a = layout[i], b = layout[Math.min(i + 1, layout.length - 1)], end = layout.length - 1;
    const fit = (l, s) => Math.min(l.w / s.w, l.h / s.h);
    const nearEnd = i === end ? 1 : i === end - 1 ? e : 0; // how much the wire belongs to the note
    let scale = mix(fit(a, A), fit(b, B), e);
    const dist = H / 2 / Math.tan(FOV / 2); // at this distance one unit is one CSS pixel
    const noteTop = layout[end].from - scrollY;
    let cx = mix(a.x, b.x, e), cy = mix(a.y, b.y, e);
    // On the last scene the wire holds on to the page itself instead of floating over it.
    cy = mix(cy, noteTop + layout[end].y, i === end ? 1 : i === end - 1 ? ease((f - 0.55) / 0.45) : 0);
    // Shapes with page text inside them (level: true) barely turn, so the text stays inside.
    const level = mix(A.level ? 0.15 : 1, B.level ? 0.15 : 1, e);
    const free = (1 - nearEnd) * level, still = calm.matches || paused ? 0 : 1;
    const enter = 1 - (1 - intro) ** 3;
    turn = (hold(i) - 0.5) * 0.5 * (i === end ? 0 : 1) * (1 - e) + (i + 1 < end ? (hold(i + 1) - 0.5) * 0.5 * e : 0);
    const spinA = A.fn ? 1 - e : 0, spinB = B.fn ? e : 0;
    const spin = still * Math.sin(clock * 0.35) * 0.35 * Math.min(1, spinA + spinB);
    const rx = (-look.y * 0.16 * still + still * Math.sin(clock * 0.9) * 0.025) * free;
    const ry = (look.x * 0.30 * still + turn + spin + Math.sin(f * Math.PI) * 0.7) * free;
    const lean = i === 0 ? 0.13 * (1 - e) : 0;
    const rz = lean + pluck * 0.16 + (still * Math.sin(clock * 0.7) * 0.012) * free + nearEnd * noteTilt;
    let X = cx - W / 2, Y = H / 2 - cy + still * Math.sin(clock * 1.1) * 4 * free;
    if (f > 0 && i < end - 1) {
      const hold = Math.min(1, Math.sin(f * Math.PI) * 4), s = [scale, X, Y], k = keepOnScreen(scale, X, Y);
      [scale, X, Y] = s.map((v, j) => mix(v, k[j], hold));
    }
    X -= (1 - enter) * W * 0.5;
    const M = model(rx, ry, rz, scale, X, Y, 0);
    const P = perspective(FOV, W / H, dist * 0.1, dist * 3);
    // Camera sits at z = dist looking at the page plane z = 0.
    P[12] = 0; P[14] += P[10] * -dist; P[15] = dist;

    // Plucked wire vibrates like a string.
    if (Math.abs(pluck) > 0.002) for (let k = 0; k <= N; k++) pts[k * 3 + 2] += pluck * 10 * Math.sin(k / N * Math.PI * 9);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST);
    gl.useProgram(wall.p);
    gl.uniform2f(wall.u.uRes, canvas.width, canvas.height);
    gl.uniform2f(wall.u.uPool, cx * dpr, (H - cy + H * 0.04) * dpr);
    gl.uniform1f(wall.u.uReach, Math.max(0.75, Math.max(mix(a.w, b.w, e), mix(a.h, b.h, e)) / H * 0.95));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);

    // The note
    const noteY = noteTop + noteBox.y, showNote = noteTop < H;
    const tint = showNote ? [0.75, 0.62, 0.18].map((v) => v * nearEnd * 0.8) : [0, 0, 0];
    if (showNote) {
      gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.ALWAYS, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      gl.useProgram(note.p);
      gl.uniformMatrix4fv(note.u.uProj, false, P);
      gl.uniform4f(note.u.uRect, noteBox.x - W / 2, H / 2 - noteY, noteBox.w, noteBox.h);
      gl.uniform1f(note.u.uTilt, noteTilt); gl.uniform1f(note.u.uCurl, 1); gl.uniform1f(note.u.uLine, noteBox.line);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 50, 24);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      gl.disable(gl.STENCIL_TEST);
    }

    // The wire
    gl.bindTexture(gl.TEXTURE_2D, wireTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, N + 1, 3, 0, gl.RGBA, gl.FLOAT, frames(pts, N, packed));
    gl.useProgram(tube.p);
    const u = tube.u, r = mix(A.r, B.r, e) * scale;
    gl.uniformMatrix4fv(u.uModel, false, M); gl.uniformMatrix4fv(u.uProj, false, P);
    gl.uniform3f(u.uEye, 0, 0, dist); gl.uniform1i(u.uN, N); gl.uniform1f(u.uR, r);
    gl.uniform3fv(u.uTint, tint); gl.uniform4f(u.uInk, 0, 0, 0, 0); gl.uniform1f(u.uTaper, 0);
    const sweep = pos * 1.35 + look.x * 0.35 + (1 - enter) * 4 + still * Math.sin(clock * 0.4) * 0.15;
    gl.uniform1f(u.uSweep, sweep); gl.uniform1f(u.uGleam, gleam);
    if (showNote && nearEnd > 0.5) {
      gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 1, 255);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      for (let k = 0; k < 8; k++) {
        gl.uniform3f(u.uShadow, 0.34, -0.46, 7 + k * 0.25); gl.uniform1f(u.uGrow, 5 - k * 1.1);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 30, N + 2 * CAP);
      }
      gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST);
    }
    gl.uniform3f(u.uShadow, 0, 0, 0); gl.uniform1f(u.uGrow, 0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 30, N + 2 * CAP);

    // The face rides along the wire
    const pop = ease((intro - 0.72) / 0.28);
    const size = mix(A.eye, B.eye, e) * scale * pop * (1 - 0.25 * Math.sin(f * Math.PI));
    if (size < 0.5) return;
    const dir = Math.hypot(look.x, look.y) > 1 ? Math.hypot(look.x, look.y) : 1;
    [0, 1].forEach((k) => {
      const ea = A.eyes[k], eb = B.eyes[k];
      const at = clamp(mix(ea.i, eb.i, e), 0, N), lo = Math.floor(at), hi = Math.min(N, lo + 1), q = at - lo;
      const p = apply(M, mix(pts[lo * 3], pts[hi * 3], q) + mix(ea.dx, eb.dx, e),
        mix(pts[lo * 3 + 1], pts[hi * 3 + 1], q) + mix(ea.dy, eb.dy, e), mix(pts[lo * 3 + 2], pts[hi * 3 + 2], q));
      p[2] += r * 0.9 + size * 0.32;
      gl.useProgram(eye.p);
      gl.uniformMatrix4fv(eye.u.uProj, false, P);
      gl.uniform3fv(eye.u.uAt, p);
      gl.uniform3f(eye.u.uSize, size, size * 0.88 * (blink ? 0.1 : 1), size * 0.5);
      gl.uniform1f(eye.u.uTilt, rz - 0.12);
      gl.uniform3f(eye.u.uGaze, look.x / dir * 0.62, -look.y / dir * 0.62, 0.8);
      gl.uniform3f(eye.u.uEye, 0, 0, dist); gl.uniform1f(eye.u.uSweep, sweep); gl.uniform3fv(eye.u.uTint, tint);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 66, 24);

      // Eyebrow: a short tapered stroke, raised when the wire is plucked
      const side = k ? 1 : -1, raise = 1.24 + clamp(Math.abs(pluck) * 0.5, 0, 0.3) + (k ? 0.12 : 0);
      for (let m = 0; m <= BROW; m++) {
        const v = m / BROW * 2 - 1;
        browPts[m * 3] = v * size * 0.86 + side * size * 0.08;
        browPts[m * 3 + 1] = size * (raise + 0.34 * (1 - v * v) - 0.16 * v * side * (k ? 1.6 : 0.5));
        browPts[m * 3 + 2] = 0;
      }
      gl.useProgram(tube.p);
      gl.bindTexture(gl.TEXTURE_2D, browTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, BROW + 1, 3, 0, gl.RGBA, gl.FLOAT, frames(browPts, BROW, browPacked));
      gl.uniformMatrix4fv(u.uModel, false, model(0, 0, rz, 1, p[0], p[1], p[2] + size * 0.45));
      gl.uniform1i(u.uN, BROW); gl.uniform1f(u.uR, size * 0.17); gl.uniform1f(u.uTaper, 1);
      gl.uniform4f(u.uInk, 0.30, 0.28, 0.46, 0.8);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 30, BROW + 2 * CAP);
    });
  }

  /* ---------- the note's place on the page ---------- */

  const noteEl = document.querySelector('.note'), noteTilt = -0.035;
  const noteBox = { x: 0, y: 0, w: 0, h: 0, line: 40 };
  function measureNote() {
    // offset sizes ignore the CSS tilt, which the shader applies itself.
    const f = noteEl.closest('.scene').getBoundingClientRect(), r = noteEl.getBoundingClientRect();
    noteBox.w = noteEl.offsetWidth; noteBox.h = noteEl.offsetHeight;
    noteBox.x = r.left + r.width / 2; noteBox.y = r.top - f.top + r.height / 2;
    noteBox.line = parseFloat(getComputedStyle(noteEl).lineHeight);
  }

  /* ---------- events ---------- */

  function wake() { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); }
  const relayout = () => { measureNote(); resize(); };
  addEventListener('scroll', wake, { passive: true });
  new ResizeObserver(relayout).observe(document.documentElement);
  addEventListener('resize', relayout);
  document.addEventListener('visibilitychange', () => { last = now(); wake(); });
  calm.addEventListener('change', wake);
  addEventListener('pointermove', (ev) => {
    const l = layout[Math.round(pos ?? 0)];
    look.tx = clamp((ev.clientX - l.x) / (W * 0.45), -1, 1);
    look.ty = clamp((ev.clientY - l.y) / (H * 0.55), -1, 1);
    wake();
  }, { passive: true });
  const twang = () => { if (!calm.matches && !paused) { pluckV += 9; wake(); } };
  addEventListener('pointerdown', twang, { passive: true });
  document.querySelectorAll('main a').forEach((link) => {
    for (const ev of ['pointerenter', 'focus']) link.addEventListener(ev, () => { twang(); gleam = -0.15; });
  });
  canvas.addEventListener('webglcontextlost', (ev) => ev.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { setup(); relayout(); });
  relayout();
  document.fonts.ready.then(relayout);

  return { twang, pause(on) { paused = on; last = now(); wake(); } };
}

// No WebGL: show every shape as a flat drawing in its own place.
function drawFlat(set) {
  document.documentElement.classList.add('flat');
  for (const { stage, shape } of set) {
    const d = 'M' + shape.pts.map((p) => `${p[0].toFixed(1)},${(-p[1]).toFixed(1)}`).join('L');
    stage.insertAdjacentHTML('beforeend', `<svg aria-hidden="true" viewBox="${-shape.w / 2} ${-shape.h / 2} ${shape.w} ${shape.h}"><path d="${d}" stroke-width="${shape.r * 2}"/></svg>`);
  }
  return { twang() {}, pause() {} };
}
