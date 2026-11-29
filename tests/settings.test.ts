import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import {
  DEFAULT_SETTINGS,
  getSettings,
  isDomainExcluded,
  setEnabled,
  toggleExcludedDomain,
} from '../shared/settings';

describe('settings (storage.local)', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('devuelve la configuración por defecto cuando está vacío', async () => {
    const settings = await getSettings();
    expect(settings).toEqual(DEFAULT_SETTINGS);
  });

  it('permite pausar y reactivar la extensión', async () => {
    const paused = await setEnabled(false);
    expect(paused.enabled).toBe(false);

    const stored = await getSettings();
    expect(stored.enabled).toBe(false);

    const resumed = await setEnabled(true);
    expect(resumed.enabled).toBe(true);
  });

  it('agrega y quita dominios excluidos normalizando www y mayúsculas', async () => {
    const added = await toggleExcludedDomain('WWW.MiBanco.com');
    expect(added.excludedDomains).toEqual(['mibanco.com']);

    expect(isDomainExcluded('mibanco.com', added)).toBe(true);
    expect(isDomainExcluded('login.mibanco.com', added)).toBe(true);
    expect(isDomainExcluded('otro.com', added)).toBe(false);

    const removed = await toggleExcludedDomain('mibanco.com');
    expect(removed.excludedDomains).toEqual([]);
  });
});
