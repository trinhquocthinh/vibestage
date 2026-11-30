// Shader GLSL cho mẫu Win95 Nostalgia Card: phủ scanline CRT tinh tế, mặt nạ subpixel và ánh sáng kính cong.

export const WIN95_CARD_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const WIN95_CARD_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uWindowTexture;
uniform float uCrtScanline;
uniform float uTime;

varying vec2 vUv;

void main() {
  vec3 baseColor = texture2D(uWindowTexture, vUv).rgb;

  // Dải scanline ngang CRT và lưới điểm ảnh phụ subpixel RGB nhẹ
  float scanWave = 0.5 + 0.5 * sin(vUv.y * 540.0 + uTime * 1.2);
  float scanFactor = 1.0 - (0.14 * uCrtScanline) * (1.0 - scanWave);

  float subPhase = fract(vUv.x * 320.0);
  vec3 subpixelMask = vec3(
    0.94 + 0.06 * smoothstep(0.0, 0.34, subPhase),
    0.94 + 0.06 * smoothstep(0.33, 0.67, subPhase),
    0.94 + 0.06 * smoothstep(0.66, 1.0, subPhase)
  );
  vec3 crtTint = mix(vec3(1.0), subpixelMask, uCrtScanline * 0.55);

  // Vệt phản quang kính thủy tinh CRT chéo nhẹ và tối góc viền màn hình
  float sheenPos = fract(uTime * 0.14);
  float diag = vUv.x * 0.72 + vUv.y * 0.48;
  float glassSheen = smoothstep(0.18, 0.0, abs(diag - (sheenPos * 1.4 - 0.2))) * (0.045 + 0.055 * uCrtScanline);

  vec2 centered = vUv - vec2(0.5);
  float vignette = 1.0 - dot(centered, centered) * (0.12 + 0.18 * uCrtScanline);

  vec3 color = baseColor * crtTint * scanFactor * vignette + vec3(glassSheen);
  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;
