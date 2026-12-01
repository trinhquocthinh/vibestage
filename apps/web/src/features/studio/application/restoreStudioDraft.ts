import {
  extractDefaultSceneParameters,
  migrateSceneParameters,
  validateSceneParameters,
  type ParameterGroups,
  type PresetParameterMigrationStep,
  type SceneDto,
  type SceneParameterValueMap,
} from '@vibestage/contracts';
import type {
  StoredStudioAuthHandoff,
  StoredTransientSceneDraft,
} from '@web/shared/auth/browserDraftStorage.js';
import {
  applyRestoredSceneDraft,
  type PresetCatalogItem,
  type PublishedSceneSnapshot,
  type StudioEditorState,
  type StudioParamValue,
  type StudioSessionIdentity,
} from '../domain/studioState.js';
import type { StudioApiPort } from './ports/studioApiPort.js';

export interface StudioLoadRestoreContext {
  readonly handoff?: StoredStudioAuthHandoff | null | undefined;
  readonly transientDraft?: StoredTransientSceneDraft | null | undefined;
  readonly presetMigrations?: Readonly<Record<string, readonly PresetParameterMigrationStep[]>> | undefined;
  readonly onConsumeTransientDraft?: (() => void) | undefined;
}

const PRO_DRAFT_WARNING_MESSAGE =
  'ERR_PRO_PLAN_REQUIRED: Account created on Free plan. Upgrade to Pro to save Pro presets; you can continue previewing here.';

export function toPublishedSceneSnapshot(scene: SceneDto): PublishedSceneSnapshot {
  return {
    id: scene.id,
    title: scene.title,
    status: scene.status,
    poster: scene.poster,
    updatedAt: scene.updatedAt,
  };
}

function matchesPreset(preset: PresetCatalogItem, presetId: string, presetSlug: string): boolean {
  return preset.id === presetId || preset.slug === presetSlug;
}

function resolveDraftParametersForPreset(
  chosen: PresetCatalogItem,
  draft: StoredTransientSceneDraft,
  defaults: SceneParameterValueMap,
  customMigrations?: Readonly<Record<string, readonly PresetParameterMigrationStep[]>>,
): SceneParameterValueMap {
  const groups = chosen.parameterGroups as ParameterGroups;
  const fromVersion =
    typeof draft.schemaVersion === 'number' &&
    Number.isInteger(draft.schemaVersion) &&
    draft.schemaVersion >= 1
      ? draft.schemaVersion
      : 1;

  if (fromVersion !== chosen.schemaVersion) {
    const migrated = migrateSceneParameters({
      presetId: chosen.id,
      fromVersion,
      targetVersion: chosen.schemaVersion,
      targetParameterGroups: groups,
      parameters: { ...draft.parameters },
      customMigrations,
    });
    if (migrated.ok) {
      return migrated.parameters;
    }
  }

  const validated = validateSceneParameters(groups, draft.parameters, defaults);
  return validated.ok ? validated.value : validated.previousValidParameters;
}

export async function restoreStudioDraftFromContext(
  state: StudioEditorState,
  chosen: PresetCatalogItem,
  sessionUser: StudioSessionIdentity | null,
  apiPort: StudioApiPort,
  restoreContext?: StudioLoadRestoreContext,
): Promise<StudioEditorState> {
  const groups = chosen.parameterGroups as ParameterGroups;
  const defaults = extractDefaultSceneParameters(groups);
  const handoff = restoreContext?.handoff;

  if (handoff && matchesPreset(chosen, handoff.presetId, handoff.presetSlug)) {
    const validated = validateSceneParameters(groups, handoff.parameters, defaults);
    return applyRestoredSceneDraft(state, {
      title: handoff.title,
      parameters: validated.ok ? validated.value : validated.previousValidParameters,
      promotedScene: handoff.promotedScene ? toPublishedSceneSnapshot(handoff.promotedScene) : null,
      sessionUser,
      handoffNotice:
        handoff.draftPromotionWarning === 'ERR_PRO_PLAN_REQUIRED' ? PRO_DRAFT_WARNING_MESSAGE : null,
    });
  }

  const draft = restoreContext?.transientDraft;
  if (!draft || !matchesPreset(chosen, draft.presetId, draft.presetSlug)) {
    return applyRestoredSceneDraft(state, { sessionUser });
  }

  const params = resolveDraftParametersForPreset(chosen, draft, defaults, restoreContext?.presetMigrations);
  if (!sessionUser) {
    return applyRestoredSceneDraft(state, { title: draft.title, parameters: params, sessionUser: null });
  }

  restoreContext?.onConsumeTransientDraft?.();
  if (chosen.tier === 'pro' && sessionUser.subscriptionPlan !== 'pro') {
    return applyRestoredSceneDraft(state, {
      title: draft.title,
      parameters: params,
      sessionUser,
      handoffNotice: PRO_DRAFT_WARNING_MESSAGE,
    });
  }
  try {
    const created = await apiPort.createDraftScene({
      presetId: chosen.id,
      title: draft.title.trim() || chosen.name,
      parameters: params,
    });
    return applyRestoredSceneDraft(state, {
      title: created.title,
      parameters: created.parameters as Readonly<Record<string, StudioParamValue>>,
      promotedScene: toPublishedSceneSnapshot(created),
      sessionUser,
    });
  } catch {
    return applyRestoredSceneDraft(state, { title: draft.title, parameters: params, sessionUser });
  }
}
