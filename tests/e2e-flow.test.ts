// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { fillOtpInputs, findOtpInputs } from '../shared/dom-autofill';
import { mountFloatingWidget } from '../shared/floating-widget';
import { extractGmailCandidates } from '../shared/gmail-extractor';
import { parseOtpFromEmail } from '../shared/otp-parser';
import { OTP_ALARM_NAME, OTP_TTL_MS, consumeOtp, getActiveOtp, saveOtp } from '../shared/otp-store';
import {
  getSettings,
  isDomainExcluded,
  setEnabled,
  toggleExcludedDomain,
} from '../shared/settings';

function createDom(html: string): Document {
  const parser = new DOMParser();
  return parser.parseFromString(html, 'text/html');
}

describe('E2E controlado: flujo completo de Auto-Código Local', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    document.body.innerHTML = '';
  });

  describe('Happy Paths', () => {
    it('flujo completo: bandeja Gmail -> parser -> RAM -> campo único -> Shadow DOM closed -> rellenado y limpieza', async () => {
      const now = 1_700_000_000_000;

      // 1. Simular bandeja de entrada de Gmail
      const gmailDoc = createDom(`
        <table>
          <tr class="zA">
            <td class="yW"><span email="noreply@github.com">GitHub</span></td>
            <td>
              <span class="bog">[GitHub] Verification code</span>
              <span class="y2"> - Use 741-920 to verify your login.</span>
            </td>
          </tr>
        </table>
      `);

      const candidates = extractGmailCandidates(gmailDoc);
      const firstCandidate = candidates[0];
      expect(candidates).toHaveLength(1);
      if (!firstCandidate) throw new Error('Se esperaba al menos 1 candidato de Gmail');

      const parsed = parseOtpFromEmail(firstCandidate);
      expect(parsed).toEqual({ code: '741920', source: 'GitHub' });
      if (!parsed) throw new Error('Se esperaba un OTP válido');

      // 2. Guardar en RAM (storage.session) con expiración
      const stored = await saveOtp(parsed.code, parsed.source, now);
      expect(await getActiveOtp(now + 1000)).toEqual(stored);
      expect(await fakeBrowser.alarms.get(OTP_ALARM_NAME)).toBeDefined();

      // 3. Simular página destino con input OTP (React/SPA)
      document.body.innerHTML = `
        <form>
          <input type="text" name="email" value="user@test.com" />
          <input type="text" autocomplete="one-time-code" id="otp-field" />
        </form>
      `;

      const settings = await getSettings();
      expect(settings.enabled).toBe(true);
      expect(isDomainExcluded('github.com', settings)).toBe(false);

      const fields = findOtpInputs(document);
      const otpInput = fields[0];
      expect(fields).toHaveLength(1);
      if (!otpInput) throw new Error('Se esperaba detectar 1 campo OTP');

      const onInput = vi.fn();
      const onChange = vi.fn();
      const onKeyup = vi.fn();
      otpInput.addEventListener('input', onInput);
      otpInput.addEventListener('change', onChange);
      otpInput.addEventListener('keyup', onKeyup);

      // 4. Montar widget flotante en Shadow DOM closed
      const widget = mountFloatingWidget({
        otp: stored,
        onFill: vi.fn(),
        onDismiss: vi.fn(),
      });

      const host = document.querySelector('[data-auto-codigo-local="widget"]');
      expect(host).not.toBeNull();
      // Shadow DOM en modo closed: la página web NO puede leer el contenido ni el código
      expect(host?.shadowRoot).toBeNull();

      // 5. Ejecutar rellenado y consumir código de RAM
      const filled = fillOtpInputs(fields, stored.code);
      expect(filled).toBe(true);
      expect(otpInput.value).toBe('741920');
      expect(onInput).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onKeyup).toHaveBeenCalledTimes(1);

      const consumed = await consumeOtp(stored.code, now + 2000);
      expect(consumed?.code).toBe('741920');
      widget.destroy();

      // 6. Verificar limpieza total (RAM + alarma + DOM)
      expect(await getActiveOtp(now + 3000)).toBeNull();
      expect(await fakeBrowser.alarms.get(OTP_ALARM_NAME)).toBeUndefined();
      expect(document.querySelector('[data-auto-codigo-local="widget"]')).toBeNull();
    });

    it('prioriza correo abierto en Gmail (código en cuerpo) y rellena 6 cuadritos individuales', async () => {
      const now = 1_700_000_000_000;

      // Correo abierto cuyo código solo está en div.a3s, no en el snippet de la bandeja
      const gmailDoc = createDom(`
        <div>
          <h2 class="hP">Google verification code</h2>
          <span class="gD" name="Google" email="no-reply@accounts.google.com">Google</span>
          <div class="a3s">Hola, tu código es G-938471. No lo compartas con nadie.</div>
        </div>
        <table>
          <tr class="zA">
            <td class="yW"><span email="news@shop.com">Shop</span></td>
            <td><span class="bog">Ofertas</span><span class="y2"> - 50% hoy</span></td>
          </tr>
        </table>
      `);

      const candidates = extractGmailCandidates(gmailDoc);
      const parsed = candidates.map(parseOtpFromEmail).find((item) => item !== null) ?? null;
      expect(parsed).toEqual({ code: '938471', source: 'Google' });
      if (!parsed) throw new Error('Se esperaba un OTP del correo abierto');

      const stored = await saveOtp(parsed.code, parsed.source, now);

      document.body.innerHTML = `
        <div class="otp-boxes">
          <input type="tel" maxlength="1" />
          <input type="tel" maxlength="1" />
          <input type="tel" maxlength="1" />
          <input type="tel" maxlength="1" />
          <input type="tel" maxlength="1" />
          <input type="tel" maxlength="1" />
        </div>
      `;

      const boxes = findOtpInputs(document);
      expect(boxes).toHaveLength(6);

      const filled = fillOtpInputs(boxes, stored.code);
      expect(filled).toBe(true);
      expect(boxes.map((b) => b.value)).toEqual(['9', '3', '8', '4', '7', '1']);
    });

    it('actualiza el código activo cuando llega un correo más reciente sin duplicar widgets', async () => {
      const now = 1_700_000_000_000;
      const first = await saveOtp('111222', 'GitHub', now);
      const widget = mountFloatingWidget({
        otp: first,
        onFill: vi.fn(),
        onDismiss: vi.fn(),
      });

      const second = await saveOtp('888999', 'Stripe', now + 5000);
      widget.update(second);

      expect(document.querySelectorAll('[data-auto-codigo-local="widget"]')).toHaveLength(1);
      expect((await getActiveOtp(now + 6000))?.code).toBe('888999');

      widget.destroy();
    });
  });

  describe('Unhappy Paths & Edge Cases', () => {
    it('rechaza y limpia automáticamente un código expirado (> 3 minutos)', async () => {
      const now = 1_700_000_000_000;
      await saveOtp('555666', 'Banco', now);

      const afterExpiry = await getActiveOtp(now + OTP_TTL_MS + 1);
      expect(afterExpiry).toBeNull();
      expect(await fakeBrowser.alarms.get(OTP_ALARM_NAME)).toBeUndefined();
    });

    it('respeta la pausa global de la extensión (enabled: false)', async () => {
      const settings = await setEnabled(false);
      expect(settings.enabled).toBe(false);

      const persisted = await getSettings();
      expect(persisted.enabled).toBe(false);
    });

    it('bloquea el autorrelleno en dominios excluidos y sus subdominios', async () => {
      const settings = await toggleExcludedDomain('www.MiBanco.com');

      expect(isDomainExcluded('mibanco.com', settings)).toBe(true);
      expect(isDomainExcluded('auth.mibanco.com', settings)).toBe(true);
      expect(isDomainExcluded('github.com', settings)).toBe(false);
    });

    it('ignora correos con números que son falsos positivos (años, pedidos, precios, URLs)', () => {
      const gmailDoc = createDom(`
        <table>
          <tr class="zA">
            <td class="yW"><span email="billing@tienda.com">Tienda</span></td>
            <td>
              <span class="bog">Confirmación de seguridad 2026</span>
              <span class="y2"> - Pedido #998877 por $4500 USD el 29/11/2026 a las 14:30. Ver https://tienda.com/orden/123456</span>
            </td>
          </tr>
        </table>
      `);

      const candidates = extractGmailCandidates(gmailDoc);
      const firstCandidate = candidates[0];
      expect(candidates).toHaveLength(1);
      if (!firstCandidate) throw new Error('Se esperaba 1 fila de Gmail');
      expect(parseOtpFromEmail(firstCandidate)).toBeNull();
    });

    it('no detecta ni rellena campos engañosos (postal_code, zip, promo_code, hidden, disabled)', () => {
      document.body.innerHTML = `
        <form>
          <input type="text" name="postal_code" placeholder="Código postal" />
          <input type="text" id="zip_code" />
          <input type="text" name="promo_code" placeholder="Código promocional" />
          <input type="text" name="country_code" />
          <input type="hidden" name="otp_code" />
          <input type="text" name="verification_code" disabled />
          <input type="text" name="security_code" readonly />
        </form>
      `;

      const fields = findOtpInputs(document);
      expect(fields).toHaveLength(0);
    });

    it('protege contra race condition: consumir un código viejo NO borra el código nuevo en RAM', async () => {
      const now = 1_700_000_000_000;
      await saveOtp('111111', 'Servicio A', now);
      await saveOtp('222222', 'Servicio B', now + 2000);

      // Pestaña antigua intenta consumir 111111
      const staleConsume = await consumeOtp('111111', now + 3000);
      expect(staleConsume).toBeNull();

      // El código nuevo sigue intacto en RAM
      const stillActive = await getActiveOtp(now + 4000);
      expect(stillActive?.code).toBe('222222');
    });

    it('maneja de forma segura inputs vacíos o código vacío sin lanzar errores', () => {
      document.body.innerHTML = `<input type="text" autocomplete="one-time-code" />`;
      const fields = findOtpInputs(document);

      expect(fillOtpInputs([], '123456')).toBe(false);
      expect(fillOtpInputs(fields, '')).toBe(false);
      expect(fields[0]?.value).toBe('');
    });
  });
});
