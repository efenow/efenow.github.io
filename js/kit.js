// Shared by the wire and the phones, so both stand in the same studio light.

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export const LIGHT = `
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

// Rotate x, then y, then z, then scale and move.
export const model = (rx, ry, rz, s, x, y, z) => {
  const [a, b, c, d, e, f] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)];
  return [e * c * s, f * c * s, -d * s, 0,
    (e * d * b - f * a) * s, (f * d * b + e * a) * s, c * b * s, 0,
    (e * d * a + f * b) * s, (f * d * a - e * b) * s, c * a * s, 0, x, y, z, 1];
};

export function program(gl, vs, fs) {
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
