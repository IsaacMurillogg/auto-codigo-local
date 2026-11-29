import type { ExtensionSettings } from './settings';

export interface OtpRecord {
  code: string;
  source: string;
  detectedAt: number;
  expiresAt: number;
  messageId?: string;
  receivedAt?: number;
}

export type RuntimeMessage =
  | { type: 'OTP_DETECTED'; payload: { code: string; source: string } }
  | { type: 'OTP_GET' }
  | { type: 'OTP_CONSUME'; payload?: { code?: string } }
  | { type: 'OTP_CLEAR' }
  | { type: 'SETTINGS_GET' }
  | { type: 'SETTINGS_SET_ENABLED'; payload: { enabled: boolean } }
  | { type: 'SETTINGS_SET_MASK_CODES'; payload: { maskCodes: boolean } }
  | { type: 'SETTINGS_TOGGLE_DOMAIN'; payload: { domain: string } }
  | { type: 'GMAIL_CONNECT' }
  | { type: 'GMAIL_DISCONNECT' }
  | { type: 'GMAIL_SYNC' };

export type TabBroadcastMessage =
  | {
      type: 'OTP_UPDATED';
      payload: { otp: OtpRecord | null; settings: ExtensionSettings };
    }
  | {
      type: 'SETTINGS_UPDATED';
      payload: { settings: ExtensionSettings };
    };

export interface OtpMessageResponse {
  ok: boolean;
  otp: OtpRecord | null;
  settings: ExtensionSettings;
  gmailConnected?: boolean;
  gmailEmail?: string;
}
