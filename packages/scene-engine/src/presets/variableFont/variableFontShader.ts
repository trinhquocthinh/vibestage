// Shader GLSL cho Variable Kinetic Font: uốn sóng dải chữ theo chiều sâu Z và nhấn sáng đỉnh sóng theo trọng lượng chữ.

export const VARIABLE_FONT_VERTEX_SHADER = /* glsl */ `
uniform float uWaveAmplitude;
uniform float uTime;
uniform vec2 uPointer;

varying vec2 vUv;
varying float vWaveCrest;

void main() {
  vUv = uv;
  vec3 displaced = position;
  float primaryWave = sin(uv.y * 5.2 - uTime * 1.8) * 0.085;
  float crossRipple = cos(uv.x * 3.6 + uTime * 1.2) * 0.035;
  float pointerShift = uPointer.x * (uv.x - 0.5) * 0.04;
  float displacement = clamp(primaryWave + crossRipple + pointerShift, -0.14, 0.14) * uWaveAmplitude;
  displaced.z += displacement;
  vWaveCrest = clamp(0.5 + displacement * 3.2, 0.0, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
}
`;

export const VARIABLE_FONT_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uSpecimenTexture;
uniform vec3 uInkColor;
uniform float uWeightContrast;
uniform float uWaveAmplitude;

varying vec2 vUv;
varying float vWaveCrest;

void main() {
  float microTrack = (vWaveCrest - 0.5) * 0.008 * uWaveAmplitude;
  vec2 sampleUv = vec2(clamp(vUv.x + microTrack, 0.0, 1.0), vUv.y);
  vec3 baseColor = texture2D(uSpecimenTexture, sampleUv).rgb;

  float edgeMask = smoothstep(0.0, 0.06, vUv.x)
    * smoothstep(1.0, 0.94, vUv.x)
    * smoothstep(0.0, 0.06, vUv.y)
    * smoothstep(1.0, 0.94, vUv.y);

  float crestGlow = pow(vWaveCrest, 3.0) * (0.14 + 0.18 * uWeightContrast) * uWaveAmplitude;
  vec3 shaded = mix(baseColor * 0.86, baseColor, edgeMask) + uInkColor * crestGlow;
  gl_FragColor = vec4(shaded, 1.0);
}
`;
