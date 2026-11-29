// Shader GLSL cho mẫu Glitch Kinetic Type: dịch chuyển lát cắt ngang có kiểm soát và lệch sắc sai nhẹ ở biên.

export const GLITCH_TYPE_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const GLITCH_TYPE_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uTextTexture;
uniform vec3 uAccentColor;
uniform float uGlitchIntensity;
uniform float uWaveSpeed;
uniform float uTime;
uniform vec2 uPointer;

varying vec2 vUv;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

void main() {
  float t = uTime * uWaveSpeed;
  float bandIndex = floor(vUv.y * 28.0);
  float burst = pow(sin(t * 2.1 + bandIndex * 0.7) * 0.5 + 0.5, 4.0);
  float jitter = (hash11(bandIndex + floor(t * 6.0)) - 0.5) * 2.0;
  float activeZone = smoothstep(0.16, 0.24, vUv.y) * (1.0 - smoothstep(0.76, 0.84, vUv.y));
  float sliceOffset = jitter * burst * 0.026 * uGlitchIntensity * activeZone;
  sliceOffset += uPointer.x * 0.012 * uGlitchIntensity * sin(vUv.y * 18.0 + t) * activeZone;

  float chromaShift = (0.0015 + 0.005 * uGlitchIntensity) * (0.4 + burst) * activeZone;
  vec2 uvR = vec2(clamp(vUv.x + sliceOffset + chromaShift, 0.0, 1.0), vUv.y);
  vec2 uvG = vec2(clamp(vUv.x + sliceOffset, 0.0, 1.0), vUv.y);
  vec2 uvB = vec2(clamp(vUv.x + sliceOffset - chromaShift, 0.0, 1.0), vUv.y);

  float r = texture2D(uTextTexture, uvR).r;
  float g = texture2D(uTextTexture, uvG).g;
  float b = texture2D(uTextTexture, uvB).b;
  vec3 color = vec3(r, g, b);

  float scanline = 0.96 + 0.04 * sin(vUv.y * 420.0);
  float accentPulse = smoothstep(0.92, 1.0, burst) * 0.16 * uGlitchIntensity;
  color = color * scanline + uAccentColor * accentPulse * step(0.15, g);

  gl_FragColor = vec4(color, 1.0);
}
`;
