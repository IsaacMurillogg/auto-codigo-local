import { browser } from 'wxt/browser';
import type {
  OtpMessageResponse,
  OtpRecord,
  RuntimeMessage,
  TabBroadcastMessage,
} from '../../shared/messages';
import {
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  formatOtpDisplay,
  isDomainExcluded,
  maskEmail,
  normalizeDomain,
} from '../../shared/settings';

const enabledSwitchEl = document.getElementById('enabled-switch') as HTMLElement;
const toggleEnabledEl = document.getElementById('toggle-enabled') as HTMLInputElement;
const maskRowEl = document.getElementById('mask-row') as HTMLElement;
const toggleMaskEl = document.getElementById('toggle-mask') as HTMLInputElement;
const statusTextEl = document.getElementById('status-text') as HTMLElement;
const otpSectionEl = document.getElementById('otp-section') as HTMLElement;
const otpExpiryEl = document.getElementById('otp-expiry') as HTMLElement;
const otpEmptyEl = document.getElementById('otp-empty') as HTMLElement;
const otpBoxEl = document.getElementById('otp-box') as HTMLElement;
const otpSourceEl = document.getElementById('otp-source') as HTMLElement;
const otpCodeEl = document.getElementById('otp-code') as HTMLElement;
const otpAutoClearEl = document.getElementById('otp-auto-clear') as HTMLElement;
const btnCopyEl = document.getElementById('btn-copy') as HTMLButtonElement;
const btnClearEl = document.getElementById('btn-clear') as HTMLButtonElement;
const btnGmailConnectEl = document.getElementById('btn-gmail-connect') as HTMLButtonElement;
const btnGmailConnectLabelEl = document.getElementById('btn-gmail-connect-label') as HTMLElement;
const btnGmailSyncEl = document.getElementById('btn-gmail-sync') as HTMLButtonElement;
const accountFooterEl = document.getElementById('account-footer') as HTMLElement;
const accountEmailEl = document.getElementById('account-email') as HTMLElement;
const btnGmailDisconnectEl = document.getElementById('btn-gmail-disconnect') as HTMLButtonElement;
const siteCardEl = document.getElementById('site-card') as HTMLElement;
const currentSiteRowEl = document.getElementById('current-site-row') as HTMLElement;
const currentDomainEl = document.getElementById('current-domain') as HTMLElement;
const btnToggleSiteEl = document.getElementById('btn-toggle-site') as HTMLButtonElement;
const excludedListEl = document.getElementById('excluded-list') as HTMLUListElement;

let currentOtp: OtpRecord | null = null;
let currentSettings: ExtensionSettings = DEFAULT_SETTINGS;
let gmailConnected = false;
let gmailEmail = '';
let currentHostname = '';

async function sendRuntimeMessage(message: RuntimeMessage): Promise<OtpMessageResponse | null> {
  try {
    return (await browser.runtime.sendMessage(message)) as OtpMessageResponse;
  } catch {
    return null;
  }
}

function applyResponse(response: OtpMessageResponse | null): void {
  if (!response) return;
  currentOtp = response.otp;
  currentSettings = response.settings;
  if (typeof response.gmailConnected === 'boolean') {
    gmailConnected = response.gmailConnected;
  }
  if (typeof response.gmailEmail === 'string') {
    gmailEmail = response.gmailEmail;
  } else if (!gmailConnected) {
    gmailEmail = '';
  }
}

function formatAutoClear(expiresAt: number): string {
  const remainingSec = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
  if (remainingSec < 60) {
    return `Se quita de aquí en ${remainingSec}s`;
  }
  const minutes = Math.ceil(remainingSec / 60);
  return `Se quita de aquí en ${minutes} min`;
}

function formatElapsed(timestamp: number): string {
  const elapsedSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (elapsedSec < 5) {
    return 'Ahora';
  }
  if (elapsedSec < 60) {
    return `Hace ${elapsedSec}s`;
  }
  const minutes = Math.floor(elapsedSec / 60);
  return `Hace ${minutes} min`;
}

function render(): void {
  toggleEnabledEl.checked = currentSettings.enabled;
  toggleMaskEl.checked = currentSettings.maskCodes;

  enabledSwitchEl.classList.toggle('hidden', !gmailConnected);
  otpSectionEl.classList.toggle('hidden', !gmailConnected);
  maskRowEl.classList.toggle('hidden', !gmailConnected);
  btnGmailConnectEl.classList.toggle('hidden', gmailConnected);
  btnGmailSyncEl.classList.toggle('hidden', !gmailConnected);
  accountFooterEl.classList.toggle('hidden', !gmailConnected);

  if (!gmailConnected) {
    statusTextEl.textContent = 'Conecta tu cuenta para empezar';
    siteCardEl.classList.add('hidden');
    return;
  }

  statusTextEl.textContent = currentSettings.enabled ? 'Activo' : 'Pausado';

  if (currentOtp && Date.now() < currentOtp.expiresAt) {
    otpEmptyEl.classList.add('hidden');
    otpBoxEl.classList.remove('hidden');
    otpSourceEl.textContent = currentOtp.source;
    otpCodeEl.textContent = formatOtpDisplay(currentOtp.code, currentSettings.maskCodes);
    otpExpiryEl.textContent = formatElapsed(currentOtp.receivedAt ?? currentOtp.detectedAt);
    otpAutoClearEl.textContent = formatAutoClear(currentOtp.expiresAt);
  } else {
    currentOtp = null;
    otpEmptyEl.classList.remove('hidden');
    otpBoxEl.classList.add('hidden');
    otpExpiryEl.textContent = '';
  }

  accountEmailEl.textContent = maskEmail(gmailEmail);

  const showCurrentSite = Boolean(currentHostname && currentHostname !== 'mail.google.com');
  const hasExcluded = currentSettings.excludedDomains.length > 0;
  siteCardEl.classList.toggle('hidden', !showCurrentSite && !hasExcluded);

  if (showCurrentSite) {
    currentSiteRowEl.classList.remove('hidden');
    currentDomainEl.textContent = currentHostname;
    const excluded = isDomainExcluded(currentHostname, currentSettings);
    btnToggleSiteEl.textContent = excluded ? 'Activar aquí' : 'Pausar aquí';
  } else {
    currentSiteRowEl.classList.add('hidden');
  }

  const excludedItems = currentSettings.excludedDomains.map((domain) => {
    const li = document.createElement('li');
    li.className = 'excluded-item';

    const span = document.createElement('span');
    span.textContent = domain;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'remove-domain';
    removeBtn.textContent = '×';
    removeBtn.setAttribute('aria-label', `Quitar ${domain}`);
    removeBtn.addEventListener('click', () => {
      void handleToggleDomain(domain);
    });

    li.append(span, removeBtn);
    return li;
  });

  excludedListEl.replaceChildren(...excludedItems);
}

async function handleToggleDomain(domain: string): Promise<void> {
  const response = await sendRuntimeMessage({
    type: 'SETTINGS_TOGGLE_DOMAIN',
    payload: { domain },
  });
  applyResponse(response);
  render();
}

toggleEnabledEl.addEventListener('change', async () => {
  const response = await sendRuntimeMessage({
    type: 'SETTINGS_SET_ENABLED',
    payload: { enabled: toggleEnabledEl.checked },
  });
  applyResponse(response);
  render();
});

toggleMaskEl.addEventListener('change', async () => {
  const response = await sendRuntimeMessage({
    type: 'SETTINGS_SET_MASK_CODES',
    payload: { maskCodes: toggleMaskEl.checked },
  });
  applyResponse(response);
  render();
});

btnCopyEl.addEventListener('click', async () => {
  if (!currentOtp) return;
  const codeToCopy = currentOtp.code;
  try {
    await navigator.clipboard.writeText(codeToCopy);
    const response = await sendRuntimeMessage({
      type: 'OTP_CONSUME',
      payload: { code: codeToCopy },
    });
    applyResponse(response);
    currentOtp = null;
    render();
    otpEmptyEl.textContent = 'Código copiado.';
    setTimeout(() => {
      if (!currentOtp) {
        otpEmptyEl.textContent = 'Sin códigos recientes.';
      }
    }, 1500);
  } catch {
    btnCopyEl.textContent = 'Error';
  }
});

btnClearEl.addEventListener('click', async () => {
  const response = await sendRuntimeMessage({ type: 'OTP_CLEAR' });
  applyResponse(response);
  render();
});

btnGmailConnectEl.addEventListener('click', async () => {
  btnGmailConnectEl.disabled = true;
  btnGmailConnectLabelEl.textContent = 'Conectando…';
  const response = await sendRuntimeMessage({ type: 'GMAIL_CONNECT' });
  applyResponse(response);
  btnGmailConnectEl.disabled = false;
  btnGmailConnectLabelEl.textContent = 'Conectar';
  render();
});

btnGmailSyncEl.addEventListener('click', async () => {
  btnGmailSyncEl.disabled = true;
  btnGmailSyncEl.textContent = 'Buscando…';
  const response = await sendRuntimeMessage({ type: 'GMAIL_SYNC' });
  applyResponse(response);
  btnGmailSyncEl.disabled = false;
  btnGmailSyncEl.textContent = 'Buscar código';
  render();
});

btnGmailDisconnectEl.addEventListener('click', async () => {
  btnGmailDisconnectEl.disabled = true;
  const response = await sendRuntimeMessage({ type: 'GMAIL_DISCONNECT' });
  applyResponse(response);
  btnGmailDisconnectEl.disabled = false;
  render();
});

btnToggleSiteEl.addEventListener('click', () => {
  if (currentHostname) {
    void handleToggleDomain(currentHostname);
  }
});

async function init(): Promise<void> {
  const [stateResponse, activeTabs] = await Promise.all([
    sendRuntimeMessage({ type: 'OTP_GET' }),
    browser.tabs.query({ active: true, currentWindow: true }),
  ]);

  applyResponse(stateResponse);

  const tabUrl = activeTabs[0]?.url;
  if (tabUrl && (tabUrl.startsWith('http://') || tabUrl.startsWith('https://'))) {
    try {
      currentHostname = normalizeDomain(new URL(tabUrl).hostname);
    } catch {
      currentHostname = '';
    }
  }

  render();
}

browser.runtime.onMessage.addListener((rawMessage: unknown) => {
  if (!rawMessage || typeof rawMessage !== 'object' || !('type' in rawMessage)) {
    return;
  }

  const message = rawMessage as TabBroadcastMessage;
  if (message.type === 'OTP_UPDATED') {
    currentOtp = message.payload.otp;
    currentSettings = message.payload.settings;
    render();
  } else if (message.type === 'SETTINGS_UPDATED') {
    currentSettings = message.payload.settings;
    render();
  }
});

void init();
