import type { OtpRecord } from './messages';
import { formatOtpDisplay } from './settings';

export interface FloatingWidgetHandle {
  update: (otp: OtpRecord, actionLabel?: string, maskCodes?: boolean) => void;
  destroy: () => void;
}

export interface FloatingWidgetOptions {
  otp: OtpRecord;
  actionLabel?: string;
  maskCodes?: boolean;
  onFill: () => void;
  onDismiss: () => void;
}

type AriaNotifyDocument = Document & {
  ariaNotify?: (message: string) => void;
};

const WIDGET_STYLES = `
  :host {
    all: initial;
    color-scheme: light dark;
    position: fixed;
    inset: auto 24px 24px auto;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    overflow: visible;
    z-index: 2147483647;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Segoe UI", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
    --bg: rgba(255, 255, 255, 0.88);
    --border: rgba(0, 0, 0, 0.1);
    --text-primary: #1d1d1f;
    --text-secondary: #6e6e73;
    --hover-bg: rgba(0, 0, 0, 0.05);
    --accent: #007aff;
    --accent-hover: #0066d6;
    --shadow: 0 12px 32px rgba(0, 0, 0, 0.14), 0 2px 6px rgba(0, 0, 0, 0.06);
  }

  @media (prefers-color-scheme: dark) {
    :host {
      --bg: rgba(36, 36, 38, 0.88);
      --border: rgba(255, 255, 255, 0.14);
      --text-primary: #f5f5f7;
      --text-secondary: #98989d;
      --hover-bg: rgba(255, 255, 255, 0.08);
      --accent: #0a84ff;
      --accent-hover: #409cff;
      --shadow: 0 14px 36px rgba(0, 0, 0, 0.45), 0 2px 8px rgba(0, 0, 0, 0.28);
    }
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .card {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px 8px 14px;
    border-radius: 16px;
    background: var(--bg);
    backdrop-filter: saturate(180%) blur(20px);
    -webkit-backdrop-filter: saturate(180%) blur(20px);
    color: var(--text-primary);
    border: 1px solid var(--border);
    box-shadow: var(--shadow);
    animation: slide-up 180ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  @keyframes slide-up {
    from {
      opacity: 0;
      transform: translateY(8px) scale(0.98);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  .fill-btn {
    all: unset;
    display: flex;
    align-items: center;
    gap: 12px;
    cursor: pointer;
    padding: 4px 6px;
    border-radius: 10px;
    transition: background-color 140ms ease;
  }

  .fill-btn:hover {
    background: var(--hover-bg);
  }

  .fill-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .meta {
    display: flex;
    flex-direction: column;
    gap: 1px;
    text-align: left;
  }

  .label {
    font-size: 11px;
    font-weight: 500;
    line-height: 1.25;
    color: var(--text-secondary);
  }

  .code {
    font-family: "SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 16px;
    font-weight: 600;
    letter-spacing: 0.08em;
    color: var(--text-primary);
  }

  .badge {
    font-size: 12px;
    font-weight: 600;
    letter-spacing: -0.01em;
    padding: 6px 12px;
    border-radius: 999px;
    background: var(--accent);
    color: #ffffff;
    transition: background-color 140ms ease;
  }

  .fill-btn:hover .badge {
    background: var(--accent-hover);
  }

  .close-btn {
    all: unset;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    color: var(--text-secondary);
    font-size: 16px;
    line-height: 1;
    cursor: pointer;
    transition: background-color 140ms ease, color 140ms ease;
  }

  .close-btn:hover {
    background: var(--hover-bg);
    color: var(--text-primary);
  }

  .close-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    .card,
    .fill-btn,
    .badge,
    .close-btn {
      animation: none;
      transition: none;
    }
  }
`;

function supportsNativePopover(el: HTMLElement): boolean {
  return Object.hasOwn(HTMLElement.prototype, 'popover') && typeof el.showPopover === 'function';
}

export function mountFloatingWidget(options: FloatingWidgetOptions): FloatingWidgetHandle {
  const host = document.createElement('div');
  host.setAttribute('data-auto-codigo-local', 'widget');
  host.setAttribute('popover', 'manual');

  const shadow = host.attachShadow({ mode: 'closed' });

  const styleEl = document.createElement('style');
  styleEl.textContent = WIDGET_STYLES;

  const liveRegion = document.createElement('div');
  liveRegion.className = 'sr-only';
  liveRegion.setAttribute('aria-live', 'polite');

  const card = document.createElement('div');
  card.className = 'card';
  card.setAttribute('role', 'region');
  card.setAttribute('aria-label', 'Kodo');

  const fillBtn = document.createElement('button');
  fillBtn.type = 'button';
  fillBtn.className = 'fill-btn';

  const meta = document.createElement('span');
  meta.className = 'meta';

  const labelEl = document.createElement('span');
  labelEl.className = 'label';

  const codeEl = document.createElement('span');
  codeEl.className = 'code';

  const badgeEl = document.createElement('span');
  badgeEl.className = 'badge';
  badgeEl.textContent = 'Pegar';

  meta.append(labelEl, codeEl);
  fillBtn.append(meta, badgeEl);
  fillBtn.addEventListener('click', options.onFill);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'close-btn';
  closeBtn.textContent = '×';
  closeBtn.setAttribute('aria-label', 'Cerrar sugerencia de código');
  closeBtn.addEventListener('click', options.onDismiss);

  card.append(fillBtn, closeBtn);
  shadow.append(styleEl, liveRegion, card);

  const announce = (otp: OtpRecord): void => {
    const message = `Código de ${otp.source} disponible. Acciones disponibles.`;
    const docWithNotify = document as AriaNotifyDocument;
    if (typeof docWithNotify.ariaNotify === 'function') {
      docWithNotify.ariaNotify(message);
    } else {
      liveRegion.textContent = message;
    }
  };

  const renderOtp = (
    otp: OtpRecord,
    actionLabel = options.actionLabel ?? 'Pegar',
    maskCodes = options.maskCodes ?? false,
  ): void => {
    labelEl.textContent = `Código de ${otp.source}`;
    codeEl.textContent = formatOtpDisplay(otp.code, maskCodes);
    badgeEl.textContent = actionLabel;
    announce(otp);
  };

  renderOtp(options.otp, options.actionLabel ?? 'Pegar', options.maskCodes ?? false);
  (document.body ?? document.documentElement).appendChild(host);

  if (supportsNativePopover(host)) {
    try {
      host.showPopover();
    } catch {
      // Fallback silencioso a position: fixed si el entorno no permite Top Layer.
    }
  }

  return {
    update: renderOtp,
    destroy: () => {
      if (supportsNativePopover(host)) {
        try {
          host.hidePopover();
        } catch {
          // Ya estaba oculto o desconectado.
        }
      }
      host.remove();
    },
  };
}
