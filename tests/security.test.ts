import { describe, it, expect, beforeEach, vi } from 'vitest';
import { getSiteConfig, saveSiteConfig, getAllSiteSettings, isValidMode, saveGlobalSettings, getGlobalSettings } from '../src/shared/storage';
import { KeyboardManager } from '../src/content/keyboard-manager';

describe('security hardening', () => {
  beforeEach(async () => {
    await saveGlobalSettings({ defaultMode: 'smart-fill' });
  });

  it('mode allow-list', () => {
    expect(isValidMode('crop-detect-fit')).toBe(true);
    expect(isValidMode('<script>')).toBe(false);
    expect(isValidMode(undefined)).toBe(false);
  });

  it('hostnames like __proto__ / constructor cannot pollute prototypes', async () => {
    await saveSiteConfig('__proto__', { mode: 'crop', enabled: true });
    await saveSiteConfig('constructor', { mode: 'crop', enabled: true });
    expect(({} as Record<string, unknown>).mode).toBeUndefined();
    expect(({} as Record<string, unknown>).enabled).toBeUndefined();
    const all = await getAllSiteSettings();
    expect(Object.getPrototypeOf(all)).toBeNull();
    // unknown host still resolves to defaults, not inherited members
    const cfg = await getSiteConfig('toString');
    expect(cfg.mode).toBe('smart-fill');
  });

  it('invalid modes can never be persisted', async () => {
    const saved = await saveSiteConfig('example.com', { mode: 'evil' as never, enabled: true });
    expect(isValidMode(saved.mode)).toBe(true);
  });

  it('global settings are coerced to known types', async () => {
    const g = await saveGlobalSettings({ indicatorAutoDismissMs: 1e12, defaultMode: 'x' as never });
    expect(g.indicatorAutoDismissMs).toBeLessThanOrEqual(30000);
    expect(isValidMode(g.defaultMode)).toBe(true);
    expect((await getGlobalSettings()).enabled).toBe(true);
  });

  it('ignores forged (untrusted) key events from page scripts', () => {
    const onSelectMode = vi.fn();
    const km = new KeyboardManager({ onToggle: vi.fn(), onSelectMode });
    const video = document.createElement('video');
    document.body.appendChild(video);
    video.dispatchEvent(new KeyboardEvent('keydown', { key: '6', bubbles: true })); // isTrusted === false
    expect(onSelectMode).not.toHaveBeenCalled();
    km.destroy();
    video.remove();
  });
});
