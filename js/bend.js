// A wire is stored as directions and segment lengths instead of points.
// Blending directions bends the wire. Blending points would melt it.

export function toWire(pts) {
  const n = pts.length - 1;
  const w = { n, yaw: new Float32Array(n), pitch: new Float32Array(n), len: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    const [ax, ay, az] = pts[i], [bx, by, bz] = pts[i + 1];
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    let yaw = Math.atan2(dy, dx);
    if (i) yaw += Math.round((w.yaw[i - 1] - yaw) / (2 * Math.PI)) * 2 * Math.PI;
    w.yaw[i] = yaw;
    w.pitch[i] = Math.atan2(dz, Math.hypot(dx, dy));
    w.len[i] = Math.hypot(dx, dy, dz);
  }
  const m = measure(pts.flat());
  w.mean = m.mean;
  w.spread = m.spread;
  return w;
}

// Whole turns are invisible in a finished shape, but they decide how far the wire has to unwind.
export function alignTurns(from, to) {
  let d = 0;
  for (let i = 0; i < to.n; i++) d += from.yaw[i] - to.yaw[i];
  const turns = Math.round(d / to.n / (2 * Math.PI)) * 2 * Math.PI;
  for (let i = 0; i < to.n; i++) to.yaw[i] += turns;
}

function measure(p) {
  const n = p.length / 3, mean = [0, 0, 0];
  for (let i = 0; i < p.length; i++) mean[i % 3] += p[i] / n;
  let s = 0;
  for (let i = 0; i < p.length; i++) s += (p[i] - mean[i % 3]) ** 2;
  return { mean, spread: Math.sqrt(s / n) };
}

const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x * (x * (x * 6 - 15) + 10); };

// Writes the points of the wire at time t (0 = a, 1 = b) into out. The bend travels from start to end.
export function bend(a, b, t, out) {
  const n = a.n, wave = 0.45;
  let x = 0, y = 0, z = 0;
  out[0] = out[1] = out[2] = 0;
  for (let i = 0; i < n; i++) {
    const u = smooth(t * (1 + wave) - wave * i / n);
    const yaw = a.yaw[i] + (b.yaw[i] - a.yaw[i]) * u;
    const pitch = a.pitch[i] + (b.pitch[i] - a.pitch[i]) * u;
    const len = a.len[i] + (b.len[i] - a.len[i]) * u;
    const c = Math.cos(pitch) * len;
    x += Math.cos(yaw) * c; y += Math.sin(yaw) * c; z += Math.sin(pitch) * len;
    out[i * 3 + 3] = x; out[i * 3 + 4] = y; out[i * 3 + 5] = z;
  }
  // Corners of both shapes overlap halfway. Relax them there, and not at all at either end.
  const relax = 0.5 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))) ** 0.5;
  if (relax > 1e-3) for (let pass = 0; pass < 14; pass++) for (let j = 0; j < 3; j++) {
    let before = out[j];
    for (let k = 3 + j; k < n * 3; k += 3) {
      const here = out[k];
      out[k] = here + ((before + out[k + 3]) / 2 - here) * relax;
      before = here;
    }
  }
  const m = measure(out), e = smooth(t);
  const spread = a.spread + (b.spread - a.spread) * e;
  // Half-unbent wire sprawls. Keep it within reach of the size of its two shapes.
  const k = Math.min(1, spread * 1.15 / m.spread);
  for (let i = 0; i <= n; i++) for (let j = 0; j < 3; j++) {
    const at = a.mean[j] + (b.mean[j] - a.mean[j]) * e;
    out[i * 3 + j] = (out[i * 3 + j] - m.mean[j]) * k + at;
  }
  return out;
}
