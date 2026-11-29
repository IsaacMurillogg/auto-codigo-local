import { browser } from 'wxt/browser';

export const SETTINGS_STORAGE_KEY = 'extensionSettings';

export interface ExtensionSettings {
  enabled: boolean;
  maskCodes: boolean;
  excludedDomains: string[];
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  enabled: true,
  maskCodes: false,
  excludedDomains: [],
};

export function normalizeDomain(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^www\./, '');
}

export function formatOtpDisplay(code: string, maskCodes: boolean): string {
  return maskCodes ? '•'.repeat(code.length) : code;
}

export function maskEmail(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) {
    return trimmed;
  }

  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  const lastDot = domain.lastIndexOf('.');
  const maskedDomain =
    lastDot > 0 ? `${domain.slice(0, 1)}•••${domain.slice(lastDot)}` : `${domain.slice(0, 1)}•••`;

  return `${local.slice(0, 1)}•••@${maskedDomain}`;
}

export async function getSettings(): Promise<ExtensionSettings> {
  const data = await browser.storage.local.get(SETTINGS_STORAGE_KEY);
  const raw = data[SETTINGS_STORAGE_KEY] as Partial<ExtensionSettings> | undefined;

  return {
    enabled: typeof raw?.enabled === 'boolean' ? raw.enabled : DEFAULT_SETTINGS.enabled,
    maskCodes: typeof raw?.maskCodes === 'boolean' ? raw.maskCodes : DEFAULT_SETTINGS.maskCodes,
    excludedDomains: Array.isArray(raw?.excludedDomains)
      ? raw.excludedDomains.map(normalizeDomain).filter(Boolean)
      : [],
  };
}

export async function setEnabled(enabled: boolean): Promise<ExtensionSettings> {
  const current = await getSettings();
  const next: ExtensionSettings = { ...current, enabled };
  await browser.storage.local.set({ [SETTINGS_STORAGE_KEY]: next });
  return next;
}

export async function setMaskCodes(maskCodes: boolean): Promise<ExtensionSettings> {
  const current = await getSettings();
  const next: ExtensionSettings = { ...current, maskCodes };
  await browser.storage.local.set({ [SETTINGS_STORAGE_KEY]: next });
  return next;
}

export async function toggleExcludedDomain(domain: string): Promise<ExtensionSettings> {
  const normalized = normalizeDomain(domain);
  const current = await getSettings();
  if (!normalized) {
    return current;
  }

  const exists = current.excludedDomains.includes(normalized);
  const excludedDomains = exists
    ? current.excludedDomains.filter((item) => item !== normalized)
    : [...current.excludedDomains, normalized].toSorted();

  const next: ExtensionSettings = { ...current, excludedDomains };
  await browser.storage.local.set({ [SETTINGS_STORAGE_KEY]: next });
  return next;
}

export function isDomainExcluded(hostname: string, settings: ExtensionSettings): boolean {
  const normalized = normalizeDomain(hostname);
  if (!normalized) return false;
  return settings.excludedDomains.some(
    (domain) => normalized === domain || normalized.endsWith(`.${domain}`),
  );
}
