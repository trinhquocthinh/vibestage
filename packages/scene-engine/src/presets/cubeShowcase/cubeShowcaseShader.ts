// Shader GLSL cho khối lập phương 3D Showcase: ánh sáng phòng thu, viền bevel sắc và hào quang Fresnel.

export const CUBE_SHOWCASE_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vViewNormal;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vViewNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
}
`;

export const CUBE_SHOWCASE_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uFaceTexture;
uniform vec3 uAccentColor;
uniform float uRimGlow;
uniform float uTime;

varying vec2 vUv;
varying vec3 vViewNormal;
varying vec3 vViewDir;

void main() {
  vec3 baseColor = texture2D(uFaceTexture, vUv).rgb;
  vec3 normalDir = normalize(vViewNormal);
  vec3 viewDir = normalize(vViewDir);

  // Chiếu sáng phòng thu nhẹ theo hướng chính và đèn phụ
  vec3 keyLightDir = normalize(vec3(0.45, 0.72, 0.85));
  float keyDiffuse = max(dot(normalDir, keyLightDir), 0.0);
  float studioShade = 0.76 + 0.34 * keyDiffuse;
  vec3 color = baseColor * studioShade;

  // Viền bevel sắc cạnh quanh mỗi mặt khối lập phương
  float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
  float bevelLine = 1.0 - smoothstep(0.008, 0.026, edgeDist);
  color += mix(vec3(0.28), uAccentColor, 0.55) * bevelLine * (0.28 + 0.25 * uRimGlow);

  // Hào quang Fresnel dọc mép nghiêng điều biến nhịp nhẹ theo uTime
  float fresnel = pow(1.0 - clamp(dot(normalDir, viewDir), 0.0, 1.0), 2.35);
  float pulse = 0.88 + 0.12 * sin(uTime * 1.45);
  color += uAccentColor * fresnel * uRimGlow * 0.62 * pulse;

  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;
