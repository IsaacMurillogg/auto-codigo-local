// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { fillOtpInputs, findOtpInputs } from '../shared/dom-autofill';
import { mountFloatingWidget } from '../shared/floating-widget';
import {
  OTP_ALARM_NAME,
  OTP_STORAGE_KEY,
  OTP_TTL_MS,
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
  formatOtpDisplay,
  getSettings,
  isDomainExcluded,
  maskEmail,
  setEnabled,
  setMaskCodes,
  toggleExcludedDomain,
} from '../shared/settings';

describe('Suite de seguridad y privacidad de Kodo', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    document.body.innerHTML = '';
  });

  describe('Expiración automática de códigos no usados', () => {
    it('elimina el código automáticamente al superar el TTL si nunca se usó', async () => {
      const t0 = 1_700_000_000_000;
      const receivedAt = t0 - 1000;
      await saveOtp('482910', 'GitHub', t0, 'msg-exp-1', receivedAt);

      expect(await getActiveOtp(receivedAt + OTP_TTL_MS - 1)).not.toBeNull();
      expect(await fakeBrowser.alarms.get(OTP_ALARM_NAME)).toBeDefined();

      // Al vencer el tiempo, getActiveOtp devuelve null y limpia RAM + alarma
      expect(await getActiveOtp(receivedAt + OTP_TTL_MS)).toBeNull();
      expect(await fakeBrowser.alarms.get(OTP_ALARM_NAME)).toBeUndefined();

      // Además bloquea ese correo y avanza minReceivedAt para que no vuelva a reaparecer
      const ignoredIds = await getIgnoredMessageIds();
      const ignoredKeys = await getIgnoredOtpKeys();
      expect(ignoredIds.has('msg-exp-1')).toBe(true);
      expect(ignoredKeys.has(makeOtpKey('GitHub', '482910'))).toBe(true);
      expect(await getMinReceivedAt()).toBe(t0 - 1000);
    });

    it('calcula la expiración desde la hora real de llegada del correo (no revive correos de hace 5 min)', async () => {
      const now = 1_700_000_000_000;
      const fiveMinutesAgo = now - 5 * 60 * 1000;

      await saveOtp('682082', 'UVEG', now, 'msg-old-5m', fiveMinutesAgo);

      // Como el correo llegó hace 5 minutos (> 3 min), getActiveOtp debe descartarlo inmediatamente
      expect(await getActiveOtp(now)).toBeNull();
    });
  });

  describe('Aislamiento en RAM (nunca persistido en disco)', () => {
    it('guarda los códigos únicamente en storage.session y nunca en storage.local', async () => {
      const now = 1_700_000_000_000;
      await saveOtp('938471', 'BancoSeguro', now, 'msg-ram-1', now);

      const sessionData = await fakeBrowser.storage.session.get(OTP_STORAGE_KEY);
      const localData = await fakeBrowser.storage.local.get(null);

      expect(sessionData[OTP_STORAGE_KEY]).toBeDefined();
      expect(JSON.stringify(localData)).not.toContain('938471');
      expect(JSON.stringify(localData)).not.toContain('BancoSeguro');
    });
  });

  describe('Deshabilitación de dominios específicos', () => {
    it('bloquea dominios excluidos y sus subdominios, y permite reactivarlos', async () => {
      const s1 = await toggleExcludedDomain('WWW.MiBanco.com');
      expect(isDomainExcluded('mibanco.com', s1)).toBe(true);
      expect(isDomainExcluded('login.mibanco.com', s1)).toBe(true);
      expect(isDomainExcluded('seguro.auth.mibanco.com', s1)).toBe(true);
      expect(isDomainExcluded('otro-mibanco.com', s1)).toBe(false);
      expect(isDomainExcluded('github.com', s1)).toBe(false);

      // Al reactivarlo, vuelve a estar permitido
      const s2 = await toggleExcludedDomain('mibanco.com');
      expect(isDomainExcluded('mibanco.com', s2)).toBe(false);
      expect(isDomainExcluded('login.mibanco.com', s2)).toBe(false);
    });

    it('respeta la pausa global de la extensión independientemente del dominio', async () => {
      await setEnabled(false);
      const settings = await getSettings();
      expect(settings.enabled).toBe(false);
    });
  });

  describe('Switch "Ocultar códigos" (enmascaramiento)', () => {
    it('persiste la preferencia maskCodes y formatea el código como puntos cuando está activo', async () => {
      expect((await getSettings()).maskCodes).toBe(false);
      expect(formatOtpDisplay('482910', false)).toBe('482910');

      const maskedSettings = await setMaskCodes(true);
      expect(maskedSettings.maskCodes).toBe(true);
      expect((await getSettings()).maskCodes).toBe(true);
      expect(formatOtpDisplay('482910', true)).toBe('••••••');
      expect(formatOtpDisplay('1234', true)).toBe('••••');
    });

    it('enmascara el correo conectado para evitar exponer la dirección completa', () => {
      expect(maskEmail('usuario.ejemplo@gmail.com')).toBe('u•••@g•••.com');
      expect(maskEmail('ab@es.uveg.edu.mx')).toBe('a•••@e•••.mx');
      expect(maskEmail('')).toBe('');
    });
  });

  describe('Aislamiento de DOM y protección contra scripts de la página', () => {
    it('no expone el código OTP en el DOM público ni permite acceso por shadowRoot', async () => {
      const now = 1_700_000_000_000;
      const otp = await saveOtp('774411', 'Stripe', now);

      const widget = mountFloatingWidget({
        otp,
        maskCodes: false,
        onFill: vi.fn(),
        onDismiss: vi.fn(),
      });

      const host = document.querySelector('[data-auto-codigo-local="widget"]');
      expect(host).not.toBeNull();
      expect(host?.shadowRoot).toBeNull();
      expect(document.body.innerHTML).not.toContain('774411');
      expect(document.body.textContent ?? '').not.toContain('774411');

      widget.destroy();
    });

    it('neutraliza intentos de XSS en el nombre del remitente (source)', async () => {
      const now = 1_700_000_000_000;
      const maliciousSource = '<img src=x onerror="window.__xss=true">Banco';
      const otp = await saveOtp('112233', maliciousSource, now);

      const widget = mountFloatingWidget({
        otp,
        onFill: vi.fn(),
        onDismiss: vi.fn(),
      });

      expect((window as unknown as { __xss?: boolean }).__xss).toBeUndefined();
      expect(document.querySelector('img')).toBeNull();

      widget.destroy();
    });

    it('nunca rellena campos sensibles ajenos a OTP (tarjetas, CVV, códigos postales, ocultos)', () => {
      document.body.innerHTML = `
        <form>
          <input type="text" name="card_number" />
          <input type="text" name="cvv" />
          <input type="text" name="cvc_code" />
          <input type="text" name="postal_code" />
          <input type="text" name="ssn" />
          <input type="hidden" name="otp_code" />
          <input type="text" name="verification_code" readonly />
        </form>
      `;

      const fields = findOtpInputs(document);
      expect(fields).toHaveLength(0);
      expect(fillOtpInputs(fields, '999888')).toBe(false);
    });
  });

  describe('Un solo uso y prevención de reaparición tras borrar o consumir', () => {
    it('impide reutilizar o revivir un código tras consumirlo o borrarlo manualmente', async () => {
      const now = 1_700_000_000_000;
      await saveOtp('654321', 'Notion', now, 'msg-once-1', now);

      const firstUse = await consumeOtp('654321', now + 1000);
      expect(firstUse?.code).toBe('654321');

      // Segundo intento de consumo debe fallar
      expect(await consumeOtp('654321', now + 2000)).toBeNull();
      expect(await getActiveOtp(now + 2000)).toBeNull();

      // Al borrar manualmente otro código, también queda bloqueado por ID, clave y fecha
      await saveOtp('987654', 'Figma', now + 5000, 'msg-del-2', now + 5000);
      await clearOtp(true);

      expect(await getActiveOtp(now + 6000)).toBeNull();
      expect((await getIgnoredMessageIds()).has('msg-del-2')).toBe(true);
      expect((await getIgnoredOtpKeys()).has(makeOtpKey('Figma', '987654'))).toBe(true);
      expect(await getMinReceivedAt()).toBe(now + 5000);
    });
  });
});
