import { browser } from 'wxt/browser';
import type { OtpRecord } from './messages';

export const OTP_STORAGE_KEY = 'activeOtp';
export const IGNORED_MESSAGES_KEY = 'ignoredGmailMessageIds';
export const IGNORED_CODES_KEY = 'ignoredOtpKeys';
export const MIN_RECEIVED_AT_KEY = 'minOtpReceivedAt';
export const OTP_ALARM_NAME = 'expire-active-otp';
export const OTP_TTL_MS = 3 * 60 * 1000;
const MAX_IGNORED_ITEMS = 50;

export function makeOtpKey(source: string, code: string): string {
  return `${source.trim().toLowerCase()}:${code.trim()}`;
}

export async function getMinReceivedAt(): Promise<number> {
  const data = await browser.storage.session.get(MIN_RECEIVED_AT_KEY);
  const raw = data[MIN_RECEIVED_AT_KEY];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
}

export async function advanceMinReceivedAt(timestamp: number): Promise<void> {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return;
  const current = await getMinReceivedAt();
  if (timestamp > current) {
    await browser.storage.session.set({ [MIN_RECEIVED_AT_KEY]: timestamp });
  }
}

export async function getIgnoredMessageIds(): Promise<Set<string>> {
  const data = await browser.storage.session.get(IGNORED_MESSAGES_KEY);
  const raw = data[IGNORED_MESSAGES_KEY];
  if (!Array.isArray(raw)) {
    return new Set();
  }
  return new Set(raw.filter((item): item is string => typeof item === 'string'));
}

export async function getIgnoredOtpKeys(): Promise<Set<string>> {
  const data = await browser.storage.session.get(IGNORED_CODES_KEY);
  const raw = data[IGNORED_CODES_KEY];
  if (!Array.isArray(raw)) {
    return new Set();
  }
  return new Set(raw.filter((item): item is string => typeof item === 'string'));
}

export async function addIgnoredMessageId(messageId?: string): Promise<void> {
  if (!messageId) return;
  const current = await getIgnoredMessageIds();
  current.add(messageId);
  const trimmed = Array.from(current).slice(-MAX_IGNORED_ITEMS);
  await browser.storage.session.set({ [IGNORED_MESSAGES_KEY]: trimmed });
}

export async function addIgnoredOtpKey(source: string, code: string): Promise<void> {
  const current = await getIgnoredOtpKeys();
  current.add(makeOtpKey(source, code));
  const trimmed = Array.from(current).slice(-MAX_IGNORED_ITEMS);
  await browser.storage.session.set({ [IGNORED_CODES_KEY]: trimmed });
}

export async function clearIgnoredMessageIds(): Promise<void> {
  await browser.storage.session.remove([
    IGNORED_MESSAGES_KEY,
    IGNORED_CODES_KEY,
    MIN_RECEIVED_AT_KEY,
  ]);
}

export async function saveOtp(
  code: string,
  source: string,
  now = Date.now(),
  messageId?: string,
  receivedAt?: number,
): Promise<OtpRecord> {
  const originTime = receivedAt && receivedAt > 0 ? receivedAt : now;
  const record: OtpRecord = {
    code,
    source,
    detectedAt: now,
    expiresAt: originTime + OTP_TTL_MS,
    ...(messageId ? { messageId } : {}),
    ...(receivedAt ? { receivedAt } : {}),
  };

  await browser.storage.session.set({ [OTP_STORAGE_KEY]: record });
  await browser.alarms.create(OTP_ALARM_NAME, { when: record.expiresAt });

  return record;
}

export async function clearOtp(rememberMessage = false): Promise<void> {
  if (rememberMessage) {
    const data = await browser.storage.session.get(OTP_STORAGE_KEY);
    const record = data[OTP_STORAGE_KEY] as OtpRecord | undefined;
    if (record) {
      if (record.messageId) {
        await addIgnoredMessageId(record.messageId);
      }
      await addIgnoredOtpKey(record.source, record.code);
      if (record.receivedAt) {
        await advanceMinReceivedAt(record.receivedAt);
      }
    }
  }
  await browser.storage.session.remove(OTP_STORAGE_KEY);
  await browser.alarms.clear(OTP_ALARM_NAME);
}

export async function getActiveOtp(now = Date.now()): Promise<OtpRecord | null> {
  const data = await browser.storage.session.get(OTP_STORAGE_KEY);
  const record = data[OTP_STORAGE_KEY] as OtpRecord | undefined;

  if (!record) {
    return null;
  }

  if (now >= record.expiresAt) {
    await clearOtp(true);
    return null;
  }

  return record;
}

export async function consumeOtp(
  expectedCode?: string,
  now = Date.now(),
): Promise<OtpRecord | null> {
  const active = await getActiveOtp(now);
  if (!active) {
    return null;
  }

  if (expectedCode && active.code !== expectedCode) {
    return null;
  }

  await clearOtp(true);
  return active;
}
