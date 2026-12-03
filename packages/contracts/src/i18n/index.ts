export {
  createNamespaceTranslator,
  interpolateMessage,
  translateErrorCode,
  type ErrorTranslatorOptions,
  type InterpolationParams,
  type NamespaceTranslatorOptions,
} from './createTranslator.js';
export { EN_ADMIN_OPS_MESSAGES, type AdminOpsMessageKey } from './en/adminOps.js';
export { EN_BUILDER_MESSAGES, type BuilderMessageKey } from './en/builder.js';
export { EN_COMMON_MESSAGES, type CommonMessageKey } from './en/common.js';
export { EN_ERROR_MESSAGES } from './en/errors.js';
export { EN_MODERATION_MESSAGES, type ModerationMessageKey } from './en/moderation.js';
export { EN_SETTINGS_MESSAGES, type SettingsMessageKey } from './en/settings.js';
export { EN_STAGE_MESSAGES, type StageMessageKey } from './en/stage.js';
export { EN_STUDIO_MESSAGES, type StudioMessageKey } from './en/studio.js';
export {
  DEFAULT_INTERFACE_LOCALE,
  normalizeLocaleTag,
  parseAcceptLanguage,
  resolveInterfaceLocale,
  SUPPORTED_LOCALES,
  type InterfaceLocale,
  type ResolvedInterfaceLocale,
  type ResolveInterfaceLocaleInput,
} from './resolveLocale.js';
