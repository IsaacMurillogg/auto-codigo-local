import { browser } from 'wxt/browser';
import { extractGmailCandidates } from '../shared/gmail-extractor';
import type { RuntimeMessage } from '../shared/messages';
import { parseOtpFromEmail } from '../shared/otp-parser';

const DEBOUNCE_MS = 350;

export default defineContentScript({
  matches: ['https://mail.google.com/*'],
  runAt: 'document_idle',
  main(ctx) {
    let lastReportedKey = '';
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const scanGmail = async (): Promise<void> => {
      const candidates = extractGmailCandidates(document);

      for (const candidate of candidates) {
        const parsed = parseOtpFromEmail(candidate);
        if (!parsed) continue;

        const key = `${parsed.source}:${parsed.code}`;
        if (key === lastReportedKey) {
          return;
        }

        lastReportedKey = key;
        const message: RuntimeMessage = {
          type: 'OTP_DETECTED',
          payload: {
            code: parsed.code,
            source: parsed.source,
          },
        };

        try {
          await browser.runtime.sendMessage(message);
        } catch {
          // El Service Worker puede estar recargándose; se reintentará en el siguiente cambio.
          lastReportedKey = '';
        }
        return;
      }
    };

    const scheduleScan = (): void => {
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
      }
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void scanGmail();
      }, DEBOUNCE_MS);
    };

    const observer = new MutationObserver(() => {
      scheduleScan();
    });

    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

    // Escaneo inicial por si ya hay un correo de verificación visible al abrir Gmail.
    scheduleScan();

    ctx.onInvalidated(() => {
      observer.disconnect();
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
      }
    });
  },
});
