const ALLOWED_INPUT_TYPES = new Set(['', 'text', 'tel', 'number', 'password']);

const OTP_ATTR_REGEX =
  /(otp|one[-_ ]?time|2fa|mfa|totp|verif|passcode|token|c[oó]digo|code|\bpin\b)/i;

const EXCLUDED_ATTR_REGEX =
  /(zip|postal|postcode|country|promo|coupon|voucher|referral|discount|search|query|email|username|phone|card|cvv|cvc|ssn|tax)/i;

function getInputMetadata(input: HTMLInputElement): string {
  return [
    input.name,
    input.id,
    input.placeholder,
    input.getAttribute('aria-label') ?? '',
    input.getAttribute('autocomplete') ?? '',
  ].join(' ');
}

function isElementVisible(el: HTMLElement): boolean {
  if (el.hidden || el.getAttribute('aria-hidden') === 'true') {
    return false;
  }

  const style = el.ownerDocument.defaultView?.getComputedStyle(el);
  if (style && (style.display === 'none' || style.visibility === 'hidden')) {
    return false;
  }

  return true;
}

function isEditableInput(el: Element): el is HTMLInputElement {
  if (el.tagName !== 'INPUT') {
    return false;
  }

  const input = el as HTMLInputElement;
  if (input.disabled || input.readOnly) {
    return false;
  }

  const type = (input.getAttribute('type') ?? '').toLowerCase();
  if (!ALLOWED_INPUT_TYPES.has(type)) {
    return false;
  }

  return isElementVisible(input);
}

function isExcludedInput(input: HTMLInputElement): boolean {
  const metadata = getInputMetadata(input);
  return EXCLUDED_ATTR_REGEX.test(metadata);
}

export function findOtpInputs(doc: Document): HTMLInputElement[] {
  const allInputs = Array.from(doc.querySelectorAll('input')).filter(isEditableInput);
  if (allInputs.length === 0) {
    return [];
  }

  // 1. Estándar oficial HTML para OTP
  const officialOtp = allInputs.find(
    (input) => input.getAttribute('autocomplete')?.toLowerCase() === 'one-time-code',
  );
  if (officialOtp) {
    return [officialOtp];
  }

  // 2. Grupo de 4 a 8 cuadritos individuales (maxlength="1")
  const singleCharInputs = allInputs.filter(
    (input) => input.getAttribute('maxlength') === '1' && !isExcludedInput(input),
  );
  if (singleCharInputs.length >= 4 && singleCharInputs.length <= 8) {
    return singleCharInputs;
  }

  // 3. Campo único identificado por nombre, id, placeholder o aria-label
  const singleField = allInputs.find((input) => {
    if (isExcludedInput(input)) {
      return false;
    }
    return OTP_ATTR_REGEX.test(getInputMetadata(input));
  });

  return singleField ? [singleField] : [];
}

function setNativeInputValue(input: HTMLInputElement, value: string): void {
  const view = input.ownerDocument.defaultView;
  const proto = view ? view.HTMLInputElement.prototype : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');

  if (descriptor?.set) {
    descriptor.set.call(input, value);
  } else {
    input.value = value;
  }
}

function dispatchInputEvents(input: HTMLInputElement): void {
  const view = input.ownerDocument.defaultView;
  const EventCtor = view?.Event ?? Event;
  const KeyboardEventCtor = view?.KeyboardEvent ?? KeyboardEvent;

  input.dispatchEvent(new EventCtor('input', { bubbles: true }));
  input.dispatchEvent(new EventCtor('change', { bubbles: true }));
  input.dispatchEvent(new KeyboardEventCtor('keyup', { bubbles: true }));
}

export function fillOtpInputs(inputs: HTMLInputElement[], code: string): boolean {
  if (inputs.length === 0 || !code) {
    return false;
  }

  if (inputs.length === 1) {
    const field = inputs[0];
    if (!field) return false;
    field.focus();
    setNativeInputValue(field, code);
    dispatchInputEvents(field);
    return true;
  }

  const digits = code.split('');
  let filledAny = false;

  inputs.forEach((box, index) => {
    const digit = digits[index];
    if (!digit) return;
    box.focus();
    setNativeInputValue(box, digit);
    dispatchInputEvents(box);
    filledAny = true;
  });

  return filledAny;
}
