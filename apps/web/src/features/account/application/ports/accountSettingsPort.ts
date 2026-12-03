import type { AccountStageOverviewInput } from '../../domain/accountSettingsPolicy.js';

export interface AccountSessionUserView {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly subscriptionPlan: 'free' | 'pro';
  readonly preferredLocale: 'en' | 'vi';
  readonly createdAt: string;
}

export interface AccountSessionSnapshot {
  readonly authenticated: boolean;
  readonly user: AccountSessionUserView | null;
  readonly proIntentRecorded: boolean;
}

export class AccountSettingsApiError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(code: string, httpStatus: number, message: string) {
    super(message);
    this.name = 'AccountSettingsApiError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

// Port HTTP 0-Zod cho trang Cài đặt Tài khoản S8 (/settings): đọc phiên/thống kê, fake-door Pro, export JSON, xóa cứng & đăng xuất.
export interface AccountSettingsPort {
  getSession(): Promise<AccountSessionSnapshot>;
  getMyStageOverview(): Promise<AccountStageOverviewInput>;
  recordProIntentClick(): Promise<void>;
  downloadAccountExportJson(): Promise<string>;
  saveJsonFile(rawJson: string, filename: string): void;
  deleteAccount(confirmationText: string): Promise<void>;
  logout(): Promise<void>;
}
