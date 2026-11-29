import { browser } from 'wxt/browser';
import { fillOtpInputs, findOtpInputs } from '../shared/dom-autofill';
import { type FloatingWidgetHandle, mountFloatingWidget } from '../shared/floating-widget';
import type {
  OtpMessageResponse,
  OtpRecord,
  RuntimeMessage,
  TabBroadcastMessage,
} from '../shared/messages';
import { DEFAULT_SETTINGS, type ExtensionSettings, isDomainExcluded } from '../shared/settings';

const DOM_DEBOUNCE_MS = 250;
const POLL_INTERVAL_MS = 4000;
const COPY_WIDGET_AUTO_HIDE_MS = 15_000;

export default defineContentScript({
  matches: ['<all_urls>'],
  excludeMatches: ['https://mail.google.com/*'],
  runAt: 'document_idle',
  main(ctx) {
    let activeOtp: OtpRecord | null = null;
    let settings: ExtensionSettings = DEFAULT_SETTINGS;
    let dismissedCode: string | null = null;
    let widget: FloatingWidgetHandle | null = null;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let autoHideTimer: ReturnType<typeof setTimeout> | null = null;
    let autoHideForCode: string | null = null;
    let isFetching = false;

    const clearAutoHide = (): void => {
      if (autoHideTimer !== null) {
        clearTimeout(autoHideTimer);
        autoHideTimer = null;
      }
      autoHideForCode = null;
    };

    const removeWidget = (): void => {
      clearAutoHide();
      if (widget) {
        widget.destroy();
        widget = null;
      }
    };

    const stopPolling = (): void => {
      if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const isAllowedHere = (): boolean => {
      return settings.enabled && !isDomainExcluded(window.location.hostname, settings);
    };

    const handleFill = async (): Promise<void> => {
      if (!activeOtp || !isAllowedHere()) return;

      const codeToUse = activeOtp.code;
      const fields = findOtpInputs(document);

      if (fields.length > 0) {
        const filled = fillOtpInputs(fields, codeToUse);
        if (!filled) return;
      } else {
        try {
          await navigator.clipboard.writeText(codeToUse);
        } catch {
          return;
        }
      }

      activeOtp = null;
      removeWidget();

      const consumeMessage: RuntimeMessage = {
        type: 'OTP_CONSUME',
        payload: { code: codeToUse },
      };

      try {
        await browser.runtime.sendMessage(consumeMessage);
      } catch {
        // Ignorar si el Service Worker se reinició durante la operación.
      }

      evaluateUi();
    };

    const handleDismiss = (): void => {
      if (activeOtp) {
        dismissedCode = activeOtp.code;
      }
      removeWidget();
    };

    const evaluateUi = (): void => {
      if (!isAllowedHere()) {
        stopPolling();
        removeWidget();
        return;
      }

      const fields = findOtpInputs(document);
      const hasFields = fields.length > 0;

      if (!activeOtp || Date.now() >= activeOtp.expiresAt) {
        activeOtp = null;
        removeWidget();
        if (hasFields) {
          ensurePolling();
        } else {
          stopPolling();
        }
        return;
      }

      if (hasFields) {
        ensurePolling();
      } else {
        stopPolling();
      }

      if (dismissedCode === activeOtp.code) {
        removeWidget();
        return;
      }

      const actionLabel = hasFields ? 'Pegar' : 'Copiar';

      if (widget) {
        widget.update(activeOtp, actionLabel, settings.maskCodes);
      } else {
        widget = mountFloatingWidget({
          otp: activeOtp,
          actionLabel,
          maskCodes: settings.maskCodes,
          onFill: () => void handleFill(),
          onDismiss: handleDismiss,
        });
      }

      if (!hasFields) {
        if (autoHideForCode !== activeOtp.code) {
          clearAutoHide();
          const codeToHide = activeOtp.code;
          autoHideForCode = codeToHide;
          autoHideTimer = setTimeout(() => {
            dismissedCode = codeToHide;
            removeWidget();
          }, COPY_WIDGET_AUTO_HIDE_MS);
        }
      } else {
        clearAutoHide();
      }
    };

    const scheduleEvaluate = (): void => {
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
      }
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        evaluateUi();
      }, DOM_DEBOUNCE_MS);
    };

    const fetchCurrentState = async (): Promise<void> => {
      if (isFetching) return;
      isFetching = true;
      const request: RuntimeMessage = { type: 'OTP_GET' };
      try {
        const response = (await browser.runtime.sendMessage(request)) as
          | OtpMessageResponse
          | undefined;
        if (response) {
          activeOtp = response.otp;
          settings = response.settings;
          evaluateUi();
        }
      } catch {
        // El Service Worker puede estar iniciando.
      } finally {
        isFetching = false;
      }
    };

    const ensurePolling = (): void => {
      if (pollTimer !== null || document.visibilityState !== 'visible') {
        return;
      }
      pollTimer = setInterval(() => {
        if (document.visibilityState !== 'visible' || !isAllowedHere()) {
          return;
        }
        if (findOtpInputs(document).length === 0) {
          stopPolling();
          return;
        }
        void fetchCurrentState();
      }, POLL_INTERVAL_MS);
    };

    const onMessage = (rawMessage: unknown): void => {
      if (!rawMessage || typeof rawMessage !== 'object' || !('type' in rawMessage)) {
        return;
      }

      const message = rawMessage as TabBroadcastMessage;
      if (message.type === 'OTP_UPDATED') {
        activeOtp = message.payload.otp;
        settings = message.payload.settings;
        if (activeOtp && activeOtp.code !== dismissedCode) {
          dismissedCode = null;
        }
        evaluateUi();
      } else if (message.type === 'SETTINGS_UPDATED') {
        settings = message.payload.settings;
        evaluateUi();
      }
    };

    const onFocusIn = (event: FocusEvent): void => {
      if (event.target instanceof HTMLInputElement && isAllowedHere()) {
        evaluateUi();
      }
    };

    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'visible') {
        evaluateUi();
      } else {
        stopPolling();
      }
    };

    browser.runtime.onMessage.addListener(onMessage);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('visibilitychange', onVisibilityChange);

    const observer = new MutationObserver(() => {
      if (isAllowedHere()) {
        scheduleEvaluate();
      }
    });

    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
      });
    }

    void fetchCurrentState();

    ctx.onInvalidated(() => {
      observer.disconnect();
      stopPolling();
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      browser.runtime.onMessage.removeListener(onMessage);
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
      }
      removeWidget();
    });
  },
});
