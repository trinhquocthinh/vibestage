import type { PresetCatalogItem, StudioEditorState, StudioParamValue } from './studioState.js';

// Chuyển mẫu cảnh đang chỉnh sửa trên Studio và đặt lại phiên bản nháp/xuất bản về tham số mặc định.
export function applyPresetSelection(
  state: StudioEditorState,
  nextPreset: PresetCatalogItem,
  defaultParameters: Readonly<Record<string, StudioParamValue>>,
): StudioEditorState {
  return {
    ...state,
    activePreset: nextPreset,
    sceneId: null,
    title: nextPreset.name,
    titleError: null,
    validParameters: { ...defaultParameters },
    draftInputs: { ...defaultParameters },
    fieldErrors: {},
    publishError: null,
    handoffNotice: null,
    publishedScene: null,
  };
}
