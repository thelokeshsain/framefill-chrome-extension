import { describe, it, expect } from 'vitest';
import {
  getGlobalSettings,
  getSiteConfig,
  normalizeHostname,
  resetSiteConfig,
  saveGlobalSettings,
  saveSiteConfig
} from '../src/shared/storage';

describe('Storage Management & Hostname Normalization', () => {
  it('normalizes various hostname formats cleanly', () => {
    expect(normalizeHostname('https://www.youtube.com/watch?v=123')).toBe('youtube.com');
    expect(normalizeHostname('http://netflix.com:8080/browse')).toBe('netflix.com');
    expect(normalizeHostname('SUBDOMAIN.example.com')).toBe('subdomain.example.com');
    expect(normalizeHostname('')).toBe('unknown');
  });

  it('reads and saves global settings', async () => {
    const initial = await getGlobalSettings();
    expect(initial.defaultMode).toBe('smart-fill');

    await saveGlobalSettings({ defaultMode: 'stretch', showFloatingIndicator: false });
    const updated = await getGlobalSettings();
    expect(updated.defaultMode).toBe('stretch');
    expect(updated.showFloatingIndicator).toBe(false);

    // Revert
    await saveGlobalSettings({ defaultMode: 'smart-fill', showFloatingIndicator: true });
  });

  it('saves, retrieves, and resets per-site configuration', async () => {
    const host = 'vimeo.com';
    await saveSiteConfig(host, { mode: 'stretch', enabled: true });

    let config = await getSiteConfig(host);
    expect(config.mode).toBe('stretch');
    expect(config.enabled).toBe(true);

    await resetSiteConfig(host);
    config = await getSiteConfig(host);
    // Should revert to global default mode
    expect(config.mode).toBe('smart-fill');
  });
});
