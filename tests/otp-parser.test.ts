import { describe, expect, it } from 'vitest';
import { parseOtpFromEmail } from '../shared/otp-parser';

describe('parseOtpFromEmail', () => {
  it('extrae un código estándar de 6 dígitos en español', () => {
    const result = parseOtpFromEmail({
      sender: 'Banco Nacional <alertas@banconacional.com>',
      subject: 'Tu código de verificación',
      body: 'Hola, tu código de seguridad es: 482910. Válido por 5 minutos.',
    });

    expect(result).toEqual({
      code: '482910',
      source: 'Banco Nacional',
    });
  });

  it('extrae un código con formato de Google (G-XXXXXX)', () => {
    const result = parseOtpFromEmail({
      sender: 'no-reply@accounts.google.com',
      subject: 'Google verification code',
      body: 'G-938471 is your Google verification code.',
    });

    expect(result).toEqual({
      code: '938471',
      source: 'Google',
    });
  });

  it('extrae códigos con guion o espacio y los normaliza a solo dígitos', () => {
    const withDash = parseOtpFromEmail({
      sender: 'GitHub <noreply@github.com>',
      subject: '[GitHub] Verification code',
      body: 'Enter this verification code: 741-920 to continue.',
    });

    const withSpace = parseOtpFromEmail({
      sender: 'Notion <notify@mail.notion.so>',
      subject: 'Your login code',
      body: 'Your temporary login code is 512 839.',
    });

    expect(withDash).toEqual({ code: '741920', source: 'GitHub' });
    expect(withSpace).toEqual({ code: '512839', source: 'Notion' });
  });

  it('extrae código cuando aparece antes de la frase clave', () => {
    const result = parseOtpFromEmail({
      sender: 'Amazon <account-update@amazon.com>',
      subject: 'amazon.com: Sign-in attempt',
      body: '604912 es tu código de verificación de un solo uso.',
    });

    expect(result).toEqual({
      code: '604912',
      source: 'Amazon',
    });
  });

  it('extrae códigos de 4 y 8 dígitos', () => {
    const fourDigits = parseOtpFromEmail({
      sender: 'Uber <noreply@uber.com>',
      subject: 'Tu PIN de acceso',
      body: 'Tu PIN es 8392.',
    });

    const eightDigits = parseOtpFromEmail({
      sender: 'Microsoft <account-security-noreply@accountprotection.microsoft.com>',
      subject: 'Microsoft account security code',
      body: 'Security code: 48291034',
    });

    expect(fourDigits).toEqual({ code: '8392', source: 'Uber' });
    expect(eightDigits).toEqual({ code: '48291034', source: 'Microsoft' });
  });

  it('ignora años, fechas, horas y precios antes del código real', () => {
    const result = parseOtpFromEmail({
      sender: 'Stripe <notifications@stripe.com>',
      subject: 'Código de verificación - 2026',
      body: 'El 29/11/2026 a las 14:30 solicitaste acceso por $1,250 USD. Tu código de verificación es 559012.',
    });

    expect(result).toEqual({
      code: '559012',
      source: 'Stripe',
    });
  });

  it('ignora números de pedido y códigos postales', () => {
    const result = parseOtpFromEmail({
      sender: 'Tienda Online <hola@tienda.com>',
      subject: 'Confirmación de seguridad',
      body: 'Pedido #998877 enviado al CP 06700. Tu código de verificación es 334455.',
    });

    expect(result).toEqual({
      code: '334455',
      source: 'Tienda Online',
    });
  });

  it('ignora números dentro de URLs y correos electrónicos', () => {
    const result = parseOtpFromEmail({
      sender: 'Soporte <user123456@soporte.io>',
      subject: 'Verificación de cuenta',
      body: 'Visita https://soporte.io/verify/98765432 o usa el código 771122.',
    });

    expect(result).toEqual({
      code: '771122',
      source: 'Soporte',
    });
  });

  it('devuelve null si el correo no trata de verificación aunque tenga números', () => {
    const result = parseOtpFromEmail({
      sender: 'Newsletter <news@ejemplo.com>',
      subject: 'Resumen semanal',
      body: 'Tenemos 123456 razones para que leas este artículo en 2026.',
    });

    expect(result).toBeNull();
  });

  it('devuelve null si menciona verificación pero solo contiene un año o fecha', () => {
    const result = parseOtpFromEmail({
      sender: 'Equipo de Seguridad <seguridad@ejemplo.com>',
      subject: 'Actualización de seguridad 2026',
      body: 'Hemos actualizado nuestras políticas de verificación el 12/05/2026 a las 10:15.',
    });

    expect(result).toBeNull();
  });

  it('usa "Gmail" como origen por defecto si no hay remitente', () => {
    const result = parseOtpFromEmail({
      subject: 'Verification code',
      body: 'Your OTP is 192837.',
    });

    expect(result).toEqual({
      code: '192837',
      source: 'Gmail',
    });
  });
});
