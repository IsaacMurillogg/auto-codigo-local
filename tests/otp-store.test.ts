import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import {
  OTP_ALARM_NAME,
  OTP_TTL_MS,
  clearOtp,
  consumeOtp,
  getActiveOtp,
  saveOtp,
} from '../shared/otp-store';

describe('otp-store (storage.session + alarms)', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('guarda el código en storage.session y programa la alarma de expiración', async () => {
    const now = 1_700_000_000_000;
    const saved = await saveOtp('482910', 'GitHub', now);

    expect(saved).toEqual({
      code: '482910',
      source: 'GitHub',
      detectedAt: now,
      expiresAt: now + OTP_TTL_MS,
    });

    const active = await getActiveOtp(now + 1000);
    expect(active).toEqual(saved);

    const alarm = await fakeBrowser.alarms.get(OTP_ALARM_NAME);
    expect(alarm?.scheduledTime).toBe(now + OTP_TTL_MS);
  });

  it('devuelve null y limpia el código cuando ya expiró', async () => {
    const now = 1_700_000_000_000;
    await saveOtp('123456', 'Google', now);

    const expired = await getActiveOtp(now + OTP_TTL_MS + 1);
    expect(expired).toBeNull();

    const afterCleanup = await getActiveOtp(now);
    expect(afterCleanup).toBeNull();
  });

  it('consumeOtp devuelve el código y lo elimina de memoria', async () => {
    const now = 1_700_000_000_000;
    await saveOtp('998877', 'Stripe', now);

    const consumed = await consumeOtp('998877', now + 5000);
    expect(consumed?.code).toBe('998877');

    const remaining = await getActiveOtp(now + 6000);
    expect(remaining).toBeNull();
  });

  it('consumeOtp no borra el código si expectedCode no coincide', async () => {
    const now = 1_700_000_000_000;
    await saveOtp('555111', 'Amazon', now);

    const mismatch = await consumeOtp('000000', now + 5000);
    expect(mismatch).toBeNull();

    const stillThere = await getActiveOtp(now + 6000);
    expect(stillThere?.code).toBe('555111');
  });

  it('clearOtp elimina el código y cancela la alarma', async () => {
    const now = 1_700_000_000_000;
    await saveOtp('741920', 'Notion', now);

    await clearOtp();

    expect(await getActiveOtp(now)).toBeNull();
    expect(await fakeBrowser.alarms.get(OTP_ALARM_NAME)).toBeUndefined();
  });
});
