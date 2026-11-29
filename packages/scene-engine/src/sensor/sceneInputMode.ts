// Chế độ đầu vào tương tác chiều sâu của cảnh (SPEC-002 / BR-030).
export const SCENE_INPUT_MODE = {
  POINTER: 'pointer',
  TILT: 'tilt',
  STATIC: 'static',
} as const;

export type SceneInputMode = (typeof SCENE_INPUT_MODE)[keyof typeof SCENE_INPUT_MODE];
