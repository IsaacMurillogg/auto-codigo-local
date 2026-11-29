export interface EmailCandidate {
  sender?: string;
  subject: string;
  body: string;
}

export interface ParsedOtp {
  code: string;
  source: string;
}

const OTP_KEYWORDS_REGEX =
  /\b(c[oó]digo|code|verificaci[oó]n|verification|verify|verifica|otp|pin|token|passcode|clave|acceso|seguridad|security|one[- ]time|un solo uso|autenticaci[oó]n|authentication|2fa|mfa|confirmaci[oó]n|confirmation)\b/i;

// Limpia patrones que suelen generar falsos positivos antes de buscar dígitos.
function sanitizeText(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi, ' ')
    .replace(/[$€£¥]\s?\d[\d.,]*/g, ' ')
    .replace(/\b\d[\d.,]*\s?(?:USD|EUR|MXN|COP|ARS|CLP|PEN|GBP)\b/gi, ' ')
    .replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g, ' ')
    .replace(/\b\d{4}[/-]\d{1,2}[/-]\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
    .replace(/\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/g, ' ')
    .replace(
      /\b(?:pedido|orden|order|invoice|factura|ticket|ref|referencia|zip|postal|c\.p\.|cp)\s*(?:#|n[°ºo.]?|no\.?)?\s*[:\-]?\s*\d{4,8}\b/gi,
      ' ',
    );
}

function normalizeCode(raw: string): string | null {
  const digits = raw.replace(/[\s-]/g, '');
  if (digits.length < 4 || digits.length > 8) {
    return null;
  }
  return digits;
}

function isLikelyYear(code: string): boolean {
  if (code.length !== 4) return false;
  const num = Number(code);
  return num >= 1990 && num <= 2099;
}

function extractSource(sender?: string): string {
  if (!sender) return 'Gmail';
  const trimmed = sender.trim();
  if (!trimmed) return 'Gmail';

  // "GitHub <noreply@github.com>" -> "GitHub"
  const displayNameMatch = trimmed.match(/^"?([^"<@]+?)"?\s*</);
  if (displayNameMatch?.[1]) {
    return displayNameMatch[1].trim();
  }

  // "no-reply@accounts.google.com" -> "Google"
  const emailDomainMatch = trimmed.match(/@(?:[\w-]+\.)*([\w-]+)\.[a-z]{2,}$/i);
  if (emailDomainMatch?.[1]) {
    const domain = emailDomainMatch[1];
    return domain.charAt(0).toUpperCase() + domain.slice(1).toLowerCase();
  }

  return trimmed.slice(0, 30);
}

function findContextualCode(text: string): string | null {
  // 1. Formato Google explícito: G-123456
  const googleMatch = text.match(/\bG-(\d{6})\b/);
  if (googleMatch?.[1]) {
    return googleMatch[1];
  }

  // 2. Código justo antes de una frase clave: "482910 es tu código de verificación"
  const beforeKeyword = text.match(
    /\b(\d{4,8}|\d{3}[-\s]\d{3}|\d{4}[-\s]\d{4})\b\s+(?:es tu|is your|es el|is the)\s+(?:c[oó]digo|code|pin|otp|clave|passcode)/i,
  );
  if (beforeKeyword?.[1]) {
    const normalized = normalizeCode(beforeKeyword[1]);
    if (normalized) return normalized;
  }

  // 3. Palabra clave seguida del código (ej: "código de verificación: 123-456", "OTP is 849201")
  const afterKeyword = text.match(
    /(?:c[oó]digo|code|otp|pin|token|passcode|clave)[^\d\n]{0,35}?(?::|\bes\b|\bis\b|\s)\s*(\d{3}[-\s]\d{3}|\d{4}[-\s]\d{4}|\d{4,8})\b/i,
  );
  if (afterKeyword?.[1]) {
    const normalized = normalizeCode(afterKeyword[1]);
    if (normalized && !isLikelyYear(normalized)) {
      return normalized;
    }
  }

  return null;
}

function findFallbackCode(text: string): string | null {
  const regex = /\b(\d{3}[-\s]\d{3}|\d{4}[-\s]\d{4}|\d{4,8})\b/g;
  for (const match of text.matchAll(regex)) {
    const raw = match[1];
    if (!raw) continue;
    const normalized = normalizeCode(raw);
    if (!normalized) continue;
    if (isLikelyYear(normalized)) continue;
    return normalized;
  }
  return null;
}

export function parseOtpFromEmail(email: EmailCandidate): ParsedOtp | null {
  const combined = `${email.subject}\n${email.body}`;
  if (!OTP_KEYWORDS_REGEX.test(combined)) {
    return null;
  }

  const cleanSubject = sanitizeText(email.subject);
  const cleanBody = sanitizeText(email.body);
  const cleanCombined = `${cleanSubject}\n${cleanBody}`;

  const code =
    findContextualCode(cleanSubject) ??
    findContextualCode(cleanBody) ??
    findContextualCode(cleanCombined) ??
    findFallbackCode(cleanSubject) ??
    findFallbackCode(cleanBody);

  if (!code) {
    return null;
  }

  return {
    code,
    source: extractSource(email.sender),
  };
}
