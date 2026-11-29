// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { fillOtpInputs, findOtpInputs } from '../shared/dom-autofill';

describe('dom-autofill', () => {
  it('detecta un campo con autocomplete="one-time-code"', () => {
    document.body.innerHTML = `
      <form>
        <input type="text" name="postal_code" />
        <input type="text" autocomplete="one-time-code" id="otp" />
      </form>
    `;

    const fields = findOtpInputs(document);
    expect(fields).toHaveLength(1);
    expect(fields[0]?.id).toBe('otp');
  });

  it('detecta un grupo de 6 cuadritos individuales (maxlength="1")', () => {
    document.body.innerHTML = `
      <div class="otp-group">
        <input type="text" maxlength="1" />
        <input type="text" maxlength="1" />
        <input type="text" maxlength="1" />
        <input type="text" maxlength="1" />
        <input type="text" maxlength="1" />
        <input type="text" maxlength="1" />
      </div>
    `;

    const fields = findOtpInputs(document);
    expect(fields).toHaveLength(6);
  });

  it('ignora falsos positivos como postal_code, zip_code y promo_code', () => {
    document.body.innerHTML = `
      <form>
        <input type="text" name="postal_code" placeholder="Postal code" />
        <input type="text" id="zip_code" />
        <input type="text" name="promo_code" placeholder="Código promocional" />
        <input type="text" name="country_code" />
      </form>
    `;

    const fields = findOtpInputs(document);
    expect(fields).toHaveLength(0);
  });

  it('ignora campos ocultos o deshabilitados', () => {
    document.body.innerHTML = `
      <form>
        <input type="hidden" name="otp_code" />
        <input type="text" name="verification_code" disabled />
        <input type="text" name="security_code" style="display: none" />
      </form>
    `;

    const fields = findOtpInputs(document);
    expect(fields).toHaveLength(0);
  });

  it('rellena un campo único y dispara los eventos input y change', () => {
    document.body.innerHTML = `<input type="text" name="verification_code" />`;
    const fields = findOtpInputs(document);
    const input = fields[0];
    expect(input).toBeDefined();

    const onInput = vi.fn();
    const onChange = vi.fn();
    input?.addEventListener('input', onInput);
    input?.addEventListener('change', onChange);

    const filled = fillOtpInputs(fields, '482910');
    expect(filled).toBe(true);
    expect(input?.value).toBe('482910');
    expect(onInput).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('rellena cuadritos individuales dígito por dígito', () => {
    document.body.innerHTML = `
      <input type="text" maxlength="1" />
      <input type="text" maxlength="1" />
      <input type="text" maxlength="1" />
      <input type="text" maxlength="1" />
    `;

    const fields = findOtpInputs(document);
    const filled = fillOtpInputs(fields, '8392');

    expect(filled).toBe(true);
    expect(fields.map((f) => f.value)).toEqual(['8', '3', '9', '2']);
  });
});
