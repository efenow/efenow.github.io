import { LIGHT, clamp, model, program } from './kit.js';

// Sizes are in phone widths: 71.5 x 149.6 x 8.3 mm.
const TALL = 2.092, DEEP = 0.116, ROUND = 0.19;
const AXES = ['x', 'y', 'rx', 'ry', 'rz'];

export const still = () => ({ x: 0, y: 0, rx: 0, ry: 0, rz: 0, v: { x: 0, y: 0, rx: 0, ry: 0, rz: 0 } });

// Every axis hangs on a loose spring, so the phone overshoots, swings back and settles.
export function step(s, target, dt, held = false) {
  const k = held ? 170 : 62, c = held ? 15 : 5.2;
  // Small fixed steps keep the spring stable however slow the device is.
  for (let left = Math.min(dt, 0.25); left > 0; left -= 1 / 120) {
    const h = Math.min(left, 1 / 120);
    for (const a of AXES) {
      s.v[a] = clamp(s.v[a] + ((target[a] - s[a]) * k - s.v[a] * c) * h, -14, 14);
      s[a] += s.v[a] * h;
    }
    // The screen never turns away completely.
    for (const a of ['rx', 'ry']) if (Math.abs(s[a]) > 0.9) { s[a] = clamp(s[a], -0.9, 0.9); s.v[a] *= -0.4; }
  }
  return s;
}

const VS = `#version 300 es
precision highp float;
uniform mat4 uModel, uProj; uniform vec3 uHalf, uAt; uniform float uRound, uBevel;
out vec3 vN, vP, vL; out float vFront;
void main() {
  int ring = gl_InstanceID + (gl_VertexID & 1), k = gl_VertexID / 2;
  float a = (float(k / 17 % 4) + float(k % 17) / 16.) * 1.5708;
  vec2 d = vec2(cos(a), sin(a));
  // Rings run from the middle of the glass, over the rounded edge, to the middle of the back.
  bool front = ring < 7;
  float phi = clamp(float(front ? ring - 1 : 12 - ring) / 5., 0., 1.) * 1.5708;
  float inset = uBevel * (1. - sin(phi)), z = uHalf.z - uBevel * (1. - cos(phi));
  vec2 corner = sign(d + vec2(.0001, .0001) * vec2(k / 17 % 4 == 0 || k / 17 % 4 == 3 ? 1. : -1., k / 17 % 4 < 2 ? 1. : -1.)) * (uHalf.xy - uRound);
  vec2 p = corner + d * (uRound - inset);
  if (ring == 0 || ring == 13) p = vec2(0.);
  float side = front ? 1. : -1.;
  vL = vec3(p, z * side);
  vFront = front && ring < 2 ? 1. : 0.;
  vN = mat3(uModel) * vec3(d * sin(phi), cos(phi) * side);
  vec4 w = uModel * vec4(vL + uAt, 1.);
  vP = w.xyz; gl_Position = uProj * w;
}`;

const FS = `#version 300 es
precision highp float;
in vec3 vN, vP, vL; in float vFront; out vec4 o;
uniform vec3 uEye, uHalf; uniform sampler2D uShot; uniform float uRound, uGlass; uniform vec2 uFade;
${LIGHT}
float slab(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void main() {
  float a = smoothstep(uFade.x, uFade.y, gl_FragCoord.y);
  if (a < .004) discard;
  vec3 n = normalize(vN), v = normalize(uEye - vP), r = reflect(-v, n);
  float f = pow(1. - max(dot(n, v), 0.), 5.);
  vec3 c = film(studio(r) * mix(vec3(.50, .49, .55), vec3(1.), f * .6));
  if (uGlass > .5 && vFront > .99) {
    vec2 half_ = uHalf.xy - .030;
    float e = slab(vL.xy, half_, uRound - .030), w = fwidth(e);
    vec2 px = vec2(vL.x / half_.x * .5 + .5, (half_.y - vL.y) / (half_.x * 2.) / 2.1645);
    vec3 shot = texture(uShot, px).rgb;
    float island = slab(vL.xy - vec2(0., half_.y - .072), vec2(.150, .044), .044);
    shot = mix(vec3(.004), shot, smoothstep(-w, w, island));
    c = mix(shot, vec3(.012), smoothstep(-w, w, e));
    vec3 gloss = film(studio(r) * (.022 + .8 * f));
    c += gloss * (1. - c) * .75;
  }
  o = vec4(c * a, a);
}`;

// Each element is a box on the page. The phone hangs in it from the top edge and fades out at the bottom edge.
export function createPhones(gl, boxes, wake) {
  const { p, u } = program(gl, VS, FS);
  const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
  const phones = [...boxes].map((el) => {
    const img = el.querySelector('img'), tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([4, 4, 6, 255]));
    const upload = () => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      wake();
    };
    if (img.complete && img.naturalWidth) upload(); else img.addEventListener('load', upload, { once: true });

    const [rx, ry, rz] = el.dataset.pose.split(',').map(Number);
    const phone = { el, tex, s: el.phoneState ??= still(), rest: { x: 0, y: 0, rx, ry, rz }, hold: null };
    Object.assign(phone.s, { rx, ry, rz });
    phone.grab = (ev) => {
      const b = el.getBoundingClientRect();
      const px = (ev.clientX - b.left) / b.width * 2 - 1, py = 1 - (ev.clientY - b.top) / b.height * 2;
      // A press pushes back the side it lands on.
      phone.s.v.ry += px * 1.2; phone.s.v.rx -= py; phone.s.v.rz -= px * 0.3;
      phone.hold = { x: ev.clientX, y: ev.clientY, w: b.width, dx: 0, dy: 0, py };
      wake();
    };
    phone.drag = (ev) => {
      const h = phone.hold;
      if (!h) return;
      h.dx = clamp((ev.clientX - h.x) / h.w, -1, 1); h.dy = clamp((ev.clientY - h.y) / h.w, -1, 1);
      wake();
    };
    phone.drop = () => { phone.hold = null; wake(); };
    return phone;
  });

  // A restored WebGL context builds new phones, so the listeners look them up instead of holding on to one.
  phones.forEach((phone) => {
    const { el } = phone;
    if (!el.phone) {
      el.addEventListener('pointerdown', (ev) => { if (ev.pointerType === 'mouse') el.setPointerCapture(ev.pointerId); el.phone.grab(ev); });
      el.addEventListener('pointermove', (ev) => el.phone.drag(ev));
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) el.addEventListener(t, (ev) => { if (t !== 'pointerleave' || ev.pointerType !== 'mouse') el.phone.drop(); });
    }
    el.phone = phone;
  });

  return {
    move(dt, pull, alive) {
      for (const { s, rest, hold } of phones) {
        if (!alive) { Object.assign(s, rest); s.v = still().v; continue; }
        const rush = clamp(pull.scroll / 1500, -1, 1), h = hold ?? { dx: 0, dy: 0, py: 0 };
        // The pointer only nudges the phone. It never turns it to another side.
        step(s, {
          x: h.dx * 0.05, y: -h.dy * 0.05 + rush * 0.16,
          rx: rest.rx + pull.y * 0.12 + rush * 0.55 + h.dy * 0.14,
          ry: rest.ry + pull.x * 0.14 + h.dx * 0.2,
          rz: rest.rz - rush * 0.10 - h.dx * h.py * 0.06,
        }, dt, !!hold);
      }
    },
    draw({ P, dist, sweep, W, H, dpr }) {
      const seen = phones.map((q) => [q, q.el.getBoundingClientRect()]).filter(([, b]) => b.width && b.bottom > -200 && b.top < H + 200);
      if (!seen.length) return;
      gl.useProgram(p);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.CULL_FACE);
      gl.uniformMatrix4fv(u.uProj, false, P);
      gl.uniform3f(u.uEye, 0, 0, dist); gl.uniform1f(u.uSweep, sweep); gl.uniform3f(u.uTint, 0, 0, 0);
      for (const [{ s, tex }, b] of seen) {
        const w = b.width, middle = b.height / 2 / w; // it swings around the middle of its visible part
        gl.uniformMatrix4fv(u.uModel, false, model(s.rx, s.ry, s.rz, w, b.left + w / 2 - W / 2 + s.x * w, H / 2 - b.top - b.height / 2 + s.y * w, 0));
        gl.uniform2f(u.uFade, (H - b.bottom) * dpr, (H - b.bottom + b.height * 0.24) * dpr);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        const drop = middle - TALL / 2;
        const part = (x, y, hx, hy, hz, round, bevel, glass) => {
          gl.uniform3f(u.uAt, x, y + drop, 0); gl.uniform3f(u.uHalf, hx, hy, hz);
          gl.uniform1f(u.uRound, round); gl.uniform1f(u.uBevel, bevel); gl.uniform1f(u.uGlass, glass);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 138, 13);
        };
        for (const [x, y, len] of [[-1, 0.62, 0.05], [-1, 0.42, 0.095], [-1, 0.19, 0.095], [1, 0.33, 0.15]]) part(x * 0.5, y, 0.012, len, 0.022, 0.011, 0.005, 0);
        part(0, 0, 0.5, TALL / 2, DEEP / 2, ROUND, 0.022, 1);
      }
      gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    },
  };
}
