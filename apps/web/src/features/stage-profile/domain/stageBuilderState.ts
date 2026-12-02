type StageGridSpanValue = '1x1' | '2x1' | '2x2';
type StageBlockStatusValue = 'published' | 'archived_by_downgrade';
type SubscriptionPlanValue = 'free' | 'pro';

interface StageBuilderBlockItem {
  readonly sceneId: string;
  readonly gridSpan: StageGridSpanValue;
  readonly orderIndex: number;
  readonly targetUrl: string;
}

export interface StageBuilderDraft {
  readonly handle: string;
  readonly displayName: string;
  readonly bio: string;
  readonly hideFooterBadge: boolean;
  readonly blocks: readonly StageBuilderBlockItem[];
}

export interface StageBuilderFieldErrors {
  readonly handle?: string | undefined;
  readonly displayName?: string | undefined;
  readonly bio?: string | undefined;
  readonly blocks?: string | undefined;
  readonly blockTargetUrls?: Readonly<Record<string, string>> | undefined;
  readonly form?: string | undefined;
}

export interface StageBuilderQuotaInfo {
  readonly baseLimit: number;
  readonly effectiveMax: number;
  readonly activeCount: number;
  readonly remainingSlots: number;
  readonly isGrandfathered: boolean;
  readonly isAtLimit: boolean;
  readonly isOverLimit: boolean;
}

interface StageProfileSnapshotForDraft {
  readonly handle: string;
  readonly displayName: string;
  readonly bio: string | null;
  readonly hideFooterBadge: boolean;
  readonly blocks: readonly {
    readonly sceneId: string;
    readonly gridSpan: StageGridSpanValue;
    readonly orderIndex: number;
    readonly targetUrl: string | null;
    readonly status: StageBlockStatusValue;
  }[];
}

const FREE_BASE_BLOCK_LIMIT = 3;
const PRO_BASE_BLOCK_LIMIT = 100;
const MAX_DISPLAY_NAME_LENGTH = 60;

// Dựng bản nháp StageBuilder ban đầu từ StageProfile trên máy chủ (chỉ giữ khối published để không ghi đè khối archived_by_downgrade).
export function createInitialBuilderDraft(
  profile: StageProfileSnapshotForDraft | null,
  fallbackDisplayName: string,
): StageBuilderDraft {
  if (!profile) {
    return {
      handle: '',
      displayName: fallbackDisplayName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH),
      bio: '',
      hideFooterBadge: false,
      blocks: [],
    };
  }

  const publishedBlocks = profile.blocks
    .filter((block) => block.status === 'published')
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map((block) => ({
      sceneId: block.sceneId,
      gridSpan: block.gridSpan,
      orderIndex: block.orderIndex,
      targetUrl: block.targetUrl ?? '',
    }));

  return {
    handle: profile.handle,
    displayName: profile.displayName,
    bio: profile.bio ?? '',
    hideFooterBadge: profile.hideFooterBadge,
    blocks: publishedBlocks,
  };
}

// Tính hạn mức khối hiệu lực bao gồm quyền bảo lưu grandfathered theo gói thành viên (BR-013, BR-014, TC-047).
export function computeStageBlockQuota(
  subscriptionPlan: SubscriptionPlanValue,
  currentPublishedBlockCount: number,
  draftBlockCount: number,
): StageBuilderQuotaInfo {
  const baseLimit = subscriptionPlan === 'pro' ? PRO_BASE_BLOCK_LIMIT : FREE_BASE_BLOCK_LIMIT;
  const safePublished = Math.max(0, Math.trunc(currentPublishedBlockCount));
  const activeCount = Math.max(0, Math.trunc(draftBlockCount));
  const effectiveMax = Math.max(baseLimit, safePublished);
  return {
    baseLimit,
    effectiveMax,
    activeCount,
    remainingSlots: Math.max(0, effectiveMax - activeCount),
    isGrandfathered: safePublished > baseLimit,
    isAtLimit: activeCount >= effectiveMax,
    isOverLimit: activeCount > effectiveMax,
  };
}

// Ánh xạ mã lỗi chuẩn API ERR_* về đúng trường hiển thị cảnh báo cạnh ô nhập (SPEC-007).
export function mapStageProfileErrorToFields(
  errorCode: string,
  fallbackMessage: string,
): StageBuilderFieldErrors {
  switch (errorCode) {
    case 'ERR_HANDLE_REVOKED':
      return {
        handle:
          'ERR_HANDLE_REVOKED — This handle was revoked after a verified complaint. Please choose another.',
      };
    case 'ERR_HANDLE_RESERVED_OR_TAKEN':
      return {
        handle: 'ERR_HANDLE_RESERVED_OR_TAKEN — This handle is reserved or already taken.',
      };
    case 'ERR_UNSAFE_TARGET_URL': {
      const msg = 'ERR_UNSAFE_TARGET_URL — Only safe https:// or mailto: links are allowed.';
      return { blocks: msg, form: msg };
    }
    case 'ERR_STAGE_BLOCK_QUOTA_EXCEEDED':
      return {
        blocks: 'ERR_STAGE_BLOCK_QUOTA_EXCEEDED — You have reached the maximum active blocks on your plan.',
      };
    case 'ERR_EMPTY_PUBLISHED_STAGE':
      return {
        blocks: 'ERR_EMPTY_PUBLISHED_STAGE — Add at least one published scene block before publishing.',
      };
    case 'ERR_PRO_PLAN_REQUIRED':
      return {
        blocks: 'ERR_PRO_PLAN_REQUIRED — Pro plan required to attach Pro presets or archived blocks.',
      };
    case 'ERR_INVALID_SCENE_PARAMETER':
      return {
        blocks: 'ERR_INVALID_SCENE_PARAMETER — Only published scenes can be added to your stage.',
      };
    case 'ERR_SCENE_NOT_FOUND':
      return { blocks: 'ERR_SCENE_NOT_FOUND — One of the selected scenes no longer exists.' };
    case 'ERR_FORBIDDEN_NOT_OWNER':
      return { blocks: 'ERR_FORBIDDEN_NOT_OWNER — You can only attach scenes you own.' };
    case 'ERR_RESOURCE_SUSPENDED':
      return {
        form: 'ERR_RESOURCE_SUSPENDED — This stage profile or scene is suspended due to a policy violation.',
      };
    default:
      return { form: fallbackMessage || 'Unable to save stage profile.' };
  }
}
