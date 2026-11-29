// Shader GLSL cho mẫu 3D Glass Tilt Card: hiệu ứng viền Fresnel và ánh sáng phản chiếu bề mặt kính mờ.

export const TILT_CARD_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalWorld;
varying vec3 vViewDirWorld;

void main() {
  vUv = uv;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vNormalWorld = normalize(mat3(modelMatrix) * normal);
  vViewDirWorld = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const TILT_CARD_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uCardTexture;
uniform vec3 uAccentColor;
uniform float uLightIntensity;
uniform float uTime;

varying vec2 vUv;
varying vec3 vNormalWorld;
varying vec3 vViewDirWorld;

void main() {
  vec4 texColor = texture2D(uCardTexture, vUv);
  vec3 normal = normalize(vNormalWorld);
  vec3 viewDir = normalize(vViewDirWorld);

  float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.8);
  vec3 keyLightDir = normalize(vec3(0.45, 0.72, 0.85));
  vec3 halfVec = normalize(keyLightDir + viewDir);
  float specular = pow(max(dot(normal, halfVec), 0.0), 42.0) * 0.42 * uLightIntensity;

  float sweepPos = fract(uTime * 0.14);
  float diagonal = (vUv.x * 0.65 + vUv.y * 0.35);
  float sheen = smoothstep(0.08, 0.0, abs(diagonal - sweepPos)) * 0.12 * uLightIntensity;

  vec2 edgeDist = min(vUv, 1.0 - vUv);
  float borderMask = 1.0 - smoothstep(0.008, 0.022, min(edgeDist.x, edgeDist.y));

  vec3 base = texColor.rgb;
  vec3 rimGlow = uAccentColor * (fresnel * 0.45 * uLightIntensity + borderMask * 0.55);
  vec3 finalRgb = base + rimGlow + vec3(specular + sheen);

  gl_FragColor = vec4(finalRgb, 1.0);
}
`;
