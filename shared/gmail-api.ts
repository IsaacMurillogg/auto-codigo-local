import { browser } from 'wxt/browser';
import { type ParsedOtp, parseOtpFromEmail } from './otp-parser';
import { OTP_TTL_MS, makeOtpKey } from './otp-store';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';
const GMAIL_TOKEN_STORAGE_KEY = 'gmailOAuthToken';
const GMAIL_ACCOUNT_HINT_KEY = 'gmailConnectedAccount';
const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const MAX_MESSAGES_TO_CHECK = 10;
export const AUTO_SYNC_MAX_AGE_MS = OTP_TTL_MS;
export const MANUAL_SYNC_MAX_AGE_MS = OTP_TTL_MS;

interface StoredAuthToken {
  accessToken: string;
  expiresAt: number;
}

export interface GmailApiOtp extends ParsedOtp {
  messageId: string;
  receivedAt: number;
}

interface GmailMessageListResponse {
  messages?: Array<{ id: string }>;
}

interface GmailMessagePart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailMessagePart[];
}

interface GmailMessageDetail {
  id?: string;
  internalDate?: string;
  snippet?: string;
  payload?: {
    headers?: Array<{ name?: string; value?: string }>;
    mimeType?: string;
    body?: { data?: string };
    parts?: GmailMessagePart[];
  };
}

interface GmailProfileResponse {
  emailAddress?: string;
}

export function decodeBase64Url(data: string): string {
  const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder('utf-8').decode(bytes);
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractBodyFromParts(part?: GmailMessagePart): string {
  if (!part) return '';

  if (part.mimeType === 'text/plain' && part.body?.data) {
    return decodeBase64Url(part.body.data);
  }

  if (part.parts && part.parts.length > 0) {
    const plain = part.parts.find((p) => p.mimeType === 'text/plain' && p.body?.data);
    if (plain?.body?.data) {
      return decodeBase64Url(plain.body.data);
    }

    for (const child of part.parts) {
      const nested = extractBodyFromParts(child);
      if (nested) return nested;
    }
  }

  if (part.mimeType === 'text/html' && part.body?.data) {
    return stripHtmlTags(decodeBase64Url(part.body.data));
  }

  if (part.body?.data) {
    return decodeBase64Url(part.body.data);
  }

  return '';
}

function getHeader(
  headers: Array<{ name?: string; value?: string }> | undefined,
  name: string,
): string {
  const target = name.toLowerCase();
  return headers?.find((h) => h.name?.toLowerCase() === target)?.value ?? '';
}

function getGoogleClientId(): string {
  return import.meta.env.WXT_GOOGLE_CLIENT_ID ?? '';
}

async function getSavedAccountHint(): Promise<string | null> {
  const data = await browser.storage.local.get(GMAIL_ACCOUNT_HINT_KEY);
  const hint = data[GMAIL_ACCOUNT_HINT_KEY];
  return typeof hint === 'string' && hint.length > 0 ? hint : null;
}

async function saveAccountHint(email: string): Promise<void> {
  if (!email) return;
  await browser.storage.local.set({ [GMAIL_ACCOUNT_HINT_KEY]: email });
}

async function runOAuthFlow(interactive: boolean, loginHint?: string): Promise<string | null> {
  if (!browser.identity?.launchWebAuthFlow) {
    return null;
  }

  const clientId = getGoogleClientId();
  if (!clientId) {
    return null;
  }

  const redirectUri = browser.identity.getRedirectURL();
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('response_type', 'token');
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('scope', GMAIL_SCOPE);

  if (interactive) {
    authUrl.searchParams.set('prompt', 'select_account');
  } else {
    authUrl.searchParams.set('prompt', 'none');
    if (loginHint) {
      authUrl.searchParams.set('login_hint', loginHint);
    }
  }

  try {
    const responseUrl = await browser.identity.launchWebAuthFlow({
      url: authUrl.toString(),
      interactive,
    });
    if (!responseUrl) {
      return null;
    }

    const hash = new URL(responseUrl).hash.slice(1);
    const params = new URLSearchParams(hash);
    const accessToken = params.get('access_token');
    const expiresInSec = Number(params.get('expires_in') ?? '3600');

    if (!accessToken) {
      return null;
    }

    const tokenRecord: StoredAuthToken = {
      accessToken,
      expiresAt: Date.now() + expiresInSec * 1000,
    };
    await browser.storage.session.set({ [GMAIL_TOKEN_STORAGE_KEY]: tokenRecord });
    return accessToken;
  } catch {
    return null;
  }
}

export async function getAuthToken(interactive: boolean): Promise<string | null> {
  const cached = await browser.storage.session.get(GMAIL_TOKEN_STORAGE_KEY);
  const stored = cached[GMAIL_TOKEN_STORAGE_KEY] as StoredAuthToken | undefined;

  if (stored?.accessToken && Date.now() < stored.expiresAt - 60_000) {
    return stored.accessToken;
  }

  if (interactive) {
    return runOAuthFlow(true);
  }

  const accountHint = await getSavedAccountHint();
  if (!accountHint) {
    return null;
  }

  return runOAuthFlow(false, accountHint);
}

export async function clearCachedAuthToken(token: string): Promise<void> {
  try {
    await fetch(`https://accounts.google.com/o/oauth2/revoke?token=${encodeURIComponent(token)}`);
  } catch {
    // Continuar con la limpieza local aunque falle la revocación remota.
  }
  await browser.storage.session.remove(GMAIL_TOKEN_STORAGE_KEY);
  await browser.storage.local.remove(GMAIL_ACCOUNT_HINT_KEY);
}

export async function fetchGmailProfileEmail(token: string): Promise<string | undefined> {
  try {
    const res = await fetch(`${GMAIL_API_BASE}/profile`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as GmailProfileResponse;
    if (data.emailAddress) {
      await saveAccountHint(data.emailAddress);
    }
    return data.emailAddress;
  } catch {
    return undefined;
  }
}

export async function fetchLatestOtpFromGmailApi(
  token: string,
  ignoredMessageIds: Set<string> = new Set(),
  ignoredOtpKeys: Set<string> = new Set(),
  maxAgeMs = AUTO_SYNC_MAX_AGE_MS,
  minReceivedAt = 0,
  now = Date.now(),
): Promise<GmailApiOtp | null> {
  const query = maxAgeMs > 60 * 60 * 1000 ? 'newer_than:1d' : 'newer_than:1h';
  const listUrl = `${GMAIL_API_BASE}/messages?labelIds=INBOX&maxResults=${MAX_MESSAGES_TO_CHECK}&q=${encodeURIComponent(query)}`;
  const listRes = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });

  if (listRes.status === 401) {
    await clearCachedAuthToken(token);
    return null;
  }

  if (!listRes.ok) {
    return null;
  }

  const listData = (await listRes.json()) as GmailMessageListResponse;
  const messages = listData.messages ?? [];
  if (messages.length === 0) {
    return null;
  }

  const details = await Promise.all(
    messages.map(async (item): Promise<{ id: string; detail: GmailMessageDetail } | null> => {
      try {
        const detailRes = await fetch(`${GMAIL_API_BASE}/messages/${item.id}?format=full`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!detailRes.ok) return null;
        const detail = (await detailRes.json()) as GmailMessageDetail;
        return { id: item.id, detail };
      } catch {
        return null;
      }
    }),
  );

  const sortedDetails = details
    .filter((entry): entry is { id: string; detail: GmailMessageDetail } => entry !== null)
    .toSorted((a, b) => Number(b.detail.internalDate ?? 0) - Number(a.detail.internalDate ?? 0));

  for (const { id, detail } of sortedDetails) {
    const receivedAt = Number(detail.internalDate ?? 0);

    if (minReceivedAt > 0 && receivedAt > 0 && receivedAt <= minReceivedAt) {
      break;
    }

    if (receivedAt > 0 && now - receivedAt > maxAgeMs) {
      break;
    }

    if (ignoredMessageIds.has(id)) {
      continue;
    }

    const sender = getHeader(detail.payload?.headers, 'From');
    const subject = getHeader(detail.payload?.headers, 'Subject');
    const body = extractBodyFromParts(detail.payload) || detail.snippet || '';

    const parsed = parseOtpFromEmail({ sender, subject, body });
    if (parsed && !ignoredOtpKeys.has(makeOtpKey(parsed.source, parsed.code))) {
      return {
        ...parsed,
        messageId: id,
        receivedAt: receivedAt || now,
      };
    }
  }

  return null;
}
