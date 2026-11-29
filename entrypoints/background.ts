import { browser } from 'wxt/browser';
import {
  AUTO_SYNC_MAX_AGE_MS,
  MANUAL_SYNC_MAX_AGE_MS,
  clearCachedAuthToken,
  fetchGmailProfileEmail,
  fetchLatestOtpFromGmailApi,
  getAuthToken,
} from '../shared/gmail-api';
import type {
  OtpMessageResponse,
  OtpRecord,
  RuntimeMessage,
  TabBroadcastMessage,
} from '../shared/messages';
import {
  OTP_ALARM_NAME,
  clearIgnoredMessageIds,
  clearOtp,
  consumeOtp,
  getActiveOtp,
  getIgnoredMessageIds,
  getIgnoredOtpKeys,
  getMinReceivedAt,
  makeOtpKey,
  saveOtp,
} from '../shared/otp-store';
import {
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  getSettings,
  setEnabled,
  setMaskCodes,
  toggleExcludedDomain,
} from '../shared/settings';

async function broadcastToActiveTabs(message: TabBroadcastMessage): Promise<void> {
  const tabs = await browser.tabs.query({ active: true });

  await Promise.allSettled(
    tabs
      .filter((tab): tab is typeof tab & { id: number } => typeof tab.id === 'number')
      .map((tab) => browser.tabs.sendMessage(tab.id, message)),
  );
}

async function updateBadge(hasOtp: boolean): Promise<void> {
  try {
    await browser.action.setBadgeText({ text: hasOtp ? '1' : '' });
    if (hasOtp) {
      await browser.action.setBadgeBackgroundColor({ color: '#34c759' });
    }
  } catch {
    // Ignorar si action.setBadgeText no está disponible.
  }
}

async function notifyOtpUpdate(otp: OtpRecord | null, settings: ExtensionSettings): Promise<void> {
  await updateBadge(otp !== null);
  const message: TabBroadcastMessage = {
    type: 'OTP_UPDATED',
    payload: { otp, settings },
  };
  await broadcastToActiveTabs(message);
  try {
    await browser.runtime.sendMessage(message);
  } catch {
    // El popup no está abierto; ignorar.
  }
}

async function syncGmail(
  interactive: boolean,
  settings: ExtensionSettings,
  maxAgeMs = AUTO_SYNC_MAX_AGE_MS,
): Promise<{ connected: boolean; email?: string; otp: OtpRecord | null }> {
  const token = await getAuthToken(interactive);
  if (!token) {
    return { connected: false, otp: await getActiveOtp() };
  }

  const email = await fetchGmailProfileEmail(token);
  const existing = await getActiveOtp();

  if (!settings.enabled) {
    return { connected: true, ...(email ? { email } : {}), otp: existing };
  }

  const [ignoredIds, ignoredKeys, minReceivedAt] = await Promise.all([
    getIgnoredMessageIds(),
    getIgnoredOtpKeys(),
    getMinReceivedAt(),
  ]);
  const parsed = await fetchLatestOtpFromGmailApi(
    token,
    ignoredIds,
    ignoredKeys,
    maxAgeMs,
    minReceivedAt,
  );
  if (parsed) {
    if (
      existing &&
      existing.code === parsed.code &&
      existing.source === parsed.source &&
      existing.messageId === parsed.messageId
    ) {
      return { connected: true, ...(email ? { email } : {}), otp: existing };
    }
    const saved = await saveOtp(
      parsed.code,
      parsed.source,
      Date.now(),
      parsed.messageId,
      parsed.receivedAt,
    );
    await notifyOtpUpdate(saved, settings);
    return { connected: true, ...(email ? { email } : {}), otp: saved };
  }

  return { connected: true, ...(email ? { email } : {}), otp: existing };
}

async function handleMessage(message: RuntimeMessage): Promise<OtpMessageResponse> {
  switch (message.type) {
    case 'OTP_DETECTED': {
      const [settings, token, ignoredKeys] = await Promise.all([
        getSettings(),
        getAuthToken(false),
        getIgnoredOtpKeys(),
      ]);
      const connected = token !== null;
      if (
        !settings.enabled ||
        connected ||
        ignoredKeys.has(makeOtpKey(message.payload.source, message.payload.code))
      ) {
        return { ok: false, otp: await getActiveOtp(), settings, gmailConnected: connected };
      }
      const otp = await saveOtp(message.payload.code, message.payload.source);
      await notifyOtpUpdate(otp, settings);
      return { ok: true, otp, settings, gmailConnected: connected };
    }
    case 'OTP_GET':
    case 'SETTINGS_GET': {
      const [existingOtp, settings, token] = await Promise.all([
        getActiveOtp(),
        getSettings(),
        getAuthToken(false),
      ]);
      const gmailConnected = token !== null;

      if (gmailConnected && settings.enabled && message.type === 'OTP_GET') {
        const synced = await syncGmail(false, settings);
        return {
          ok: true,
          otp: synced.otp,
          settings,
          gmailConnected: synced.connected,
          ...(synced.email ? { gmailEmail: synced.email } : {}),
        };
      }

      const gmailEmail = token ? await fetchGmailProfileEmail(token) : undefined;
      return {
        ok: true,
        otp: existingOtp,
        settings,
        gmailConnected,
        ...(gmailEmail ? { gmailEmail } : {}),
      };
    }
    case 'OTP_CONSUME': {
      const [otp, settings, token] = await Promise.all([
        consumeOtp(message.payload?.code),
        getSettings(),
        getAuthToken(false),
      ]);
      if (otp) {
        await notifyOtpUpdate(null, settings);
      }
      return { ok: otp !== null, otp, settings, gmailConnected: token !== null };
    }
    case 'OTP_CLEAR': {
      await clearOtp(true);
      const [settings, token] = await Promise.all([getSettings(), getAuthToken(false)]);
      await notifyOtpUpdate(null, settings);
      return { ok: true, otp: null, settings, gmailConnected: token !== null };
    }
    case 'SETTINGS_SET_ENABLED': {
      const [settings, otp, token] = await Promise.all([
        setEnabled(message.payload.enabled),
        getActiveOtp(),
        getAuthToken(false),
      ]);
      await broadcastToActiveTabs({
        type: 'SETTINGS_UPDATED',
        payload: { settings },
      });
      return { ok: true, otp, settings, gmailConnected: token !== null };
    }
    case 'SETTINGS_SET_MASK_CODES': {
      const [settings, otp, token] = await Promise.all([
        setMaskCodes(message.payload.maskCodes),
        getActiveOtp(),
        getAuthToken(false),
      ]);
      await broadcastToActiveTabs({
        type: 'SETTINGS_UPDATED',
        payload: { settings },
      });
      return { ok: true, otp, settings, gmailConnected: token !== null };
    }
    case 'SETTINGS_TOGGLE_DOMAIN': {
      const [settings, otp, token] = await Promise.all([
        toggleExcludedDomain(message.payload.domain),
        getActiveOtp(),
        getAuthToken(false),
      ]);
      await broadcastToActiveTabs({
        type: 'SETTINGS_UPDATED',
        payload: { settings },
      });
      return { ok: true, otp, settings, gmailConnected: token !== null };
    }
    case 'GMAIL_CONNECT': {
      const settings = await getSettings();
      const synced = await syncGmail(true, settings);
      return {
        ok: synced.connected,
        otp: synced.otp,
        settings,
        gmailConnected: synced.connected,
        ...(synced.email ? { gmailEmail: synced.email } : {}),
      };
    }
    case 'GMAIL_SYNC': {
      const settings = await getSettings();
      const synced = await syncGmail(false, settings, MANUAL_SYNC_MAX_AGE_MS);
      return {
        ok: synced.connected,
        otp: synced.otp,
        settings,
        gmailConnected: synced.connected,
        ...(synced.email ? { gmailEmail: synced.email } : {}),
      };
    }
    case 'GMAIL_DISCONNECT': {
      const [token, settings] = await Promise.all([getAuthToken(false), getSettings()]);
      if (token) {
        await clearCachedAuthToken(token);
      }
      await clearOtp(false);
      await clearIgnoredMessageIds();
      await notifyOtpUpdate(null, settings);
      return { ok: true, otp: null, settings, gmailConnected: false };
    }
  }
}

const SUPPORTED_TYPES = new Set<RuntimeMessage['type']>([
  'OTP_DETECTED',
  'OTP_GET',
  'OTP_CONSUME',
  'OTP_CLEAR',
  'SETTINGS_GET',
  'SETTINGS_SET_ENABLED',
  'SETTINGS_SET_MASK_CODES',
  'SETTINGS_TOGGLE_DOMAIN',
  'GMAIL_CONNECT',
  'GMAIL_DISCONNECT',
  'GMAIL_SYNC',
]);

export default defineBackground(() => {
  browser.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === OTP_ALARM_NAME) {
      await clearOtp(true);
      const settings = await getSettings();
      await notifyOtpUpdate(null, settings);
    }
  });

  browser.runtime.onMessage.addListener((rawMessage: unknown, _sender, sendResponse) => {
    if (!rawMessage || typeof rawMessage !== 'object' || !('type' in rawMessage)) {
      return false;
    }

    const message = rawMessage as RuntimeMessage;
    if (SUPPORTED_TYPES.has(message.type)) {
      void handleMessage(message)
        .then((response) => sendResponse(response))
        .catch(() => sendResponse({ ok: false, otp: null, settings: DEFAULT_SETTINGS }));
      return true;
    }

    return false;
  });
});
