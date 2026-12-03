import { z } from 'zod';

const AccountExportOAuthProviderSchema = z.object({
  provider: z.string().min(1),
  createdAt: z.string().min(1),
});

const AccountExportStageBlockSchema = z.object({
  id: z.string().min(1),
  sceneId: z.string().min(1),
  gridSpan: z.string().min(1),
  orderIndex: z.number().int().min(0),
  targetUrl: z.string().nullable(),
  status: z.string().min(1),
  createdAt: z.string().min(1),
});

const AccountExportStageProfileSchema = z.object({
  id: z.string().min(1),
  handle: z.string().min(1),
  displayName: z.string().min(1),
  bio: z.string().nullable(),
  status: z.string().min(1),
  viewCount: z.number().int().min(0),
  showFooterBadge: z.boolean(),
  ogPosterR2Key: z.string().nullable(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  blocks: z.array(AccountExportStageBlockSchema),
});

const AccountExportSceneSchema = z.object({
  id: z.string().min(1),
  presetId: z.string().min(1),
  schemaVersion: z.number().int().min(1),
  title: z.string(),
  parametersJson: z.string(),
  cornerSignatureMode: z.string().min(1),
  customSignatureHandle: z.string().nullable(),
  allowRemix: z.boolean(),
  status: z.string().min(1),
  remixCount: z.number().int().min(0),
  posterR2Key: z.string().nullable(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

const AccountExportMediaAssetSchema = z.object({
  id: z.string().min(1),
  r2Key: z.string().min(1),
  mimeType: z.string().min(1),
  byteSize: z.number().int().min(0),
  width: z.number().int().min(0),
  height: z.number().int().min(0),
  createdAt: z.string().min(1),
});

const AccountExportRemixSchema = z.object({
  id: z.string().min(1),
  sourceSceneId: z.string().nullable(),
  remixedSceneId: z.string().min(1),
  createdAt: z.string().min(1),
});

// Bản xuất toàn bộ dữ liệu cá nhân của chủ tài khoản theo SPEC-014 & BR-043 (tuyệt đối không xuất tokenHash / providerSubject).
export const AccountDataExportSchema = z.object({
  exportedAt: z.string().min(1),
  account: z.object({
    id: z.string().min(1),
    email: z.string().min(1),
    displayName: z.string(),
    avatarUrl: z.string().nullable(),
    subscriptionPlan: z.enum(['free', 'pro']),
    subscriptionExpiresAt: z.string().nullable(),
    accountStatus: z.enum(['active', 'suspended']),
    signupSource: z.string().nullable(),
    preferredLocale: z.enum(['en', 'vi']),
    termsAcceptedAt: z.string().min(1),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  }),
  oauthProviders: z.array(AccountExportOAuthProviderSchema),
  stageProfile: AccountExportStageProfileSchema.nullable(),
  scenes: z.array(AccountExportSceneSchema),
  mediaAssets: z.array(AccountExportMediaAssetSchema),
  remixesCreated: z.array(AccountExportRemixSchema),
});

export type AccountDataExportDto = z.infer<typeof AccountDataExportSchema>;

// Không dùng z.literal('DELETE') ở schema để chuỗi sai đi vào domain trả đúng 422 ERR_DELETE_CONFIRMATION_MISMATCH (SPEC-014, TC-040).
export const DeleteAccountBodySchema = z.object({
  confirmationText: z.string(),
});

export type DeleteAccountBodyDto = z.infer<typeof DeleteAccountBodySchema>;

export const DeleteAccountResponseSchema = z.object({
  deleted: z.literal(true),
});

export type DeleteAccountResponseDto = z.infer<typeof DeleteAccountResponseSchema>;
