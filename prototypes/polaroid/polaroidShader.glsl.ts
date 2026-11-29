// Shader GLSL cho khung ảnh Polaroid Retro Film: hạt phim analog, ám màu ấm và vệt bóng nhũ tương.

export const POLAROID_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const POLAROID_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uPhotoTexture;
uniform vec3 uToneTint;
uniform float uGrainAndWarmth;
uniform float uTime;

varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec4 tex = texture2D(uPhotoTexture, vUv);
  vec3 color = tex.rgb;

  // Ám màu phim retro theo tone đã chọn
  color = mix(color, color * uToneTint, 0.35 + 0.35 * uGrainAndWarmth);

  // Hạt phim analog nhẹ ở mức vừa phải để vẫn sắc nét khi xuất tĩnh
  float grain = (hash21(vUv * 420.0 + fract(uTime * 0.15)) - 0.5) * 0.08 * uGrainAndWarmth;
  color += grain;

  // Vệt bóng nhũ tương chéo mặt ảnh khi nghiêng khung
  float sheenBand = smoothstep(0.24, 0.0, abs((vUv.x * 0.72 + vUv.y * 0.28) - 0.62));
  color += vec3(0.11, 0.10, 0.09) * sheenBand * (0.4 + 0.6 * uGrainAndWarmth);

  // Tối nhẹ 4 góc kiểu ống kính phim
  vec2 centered = vUv - 0.5;
  float vignette = 1.0 - dot(centered, centered) * 0.45;
  color *= vignette;

  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;
