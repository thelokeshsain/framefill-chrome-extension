import { DEFAULT_GLOBAL_SETTINGS, STORAGE_KEYS, VALID_MODES } from './constants';
import { FrameFillGlobalSettings, FrameFillMode, FrameFillSiteConfig, SiteSettingsMap } from './types';

/**
 * Check if chrome.storage.local API is available
 */
function isChromeStorageAvailable(): boolean {
  return typeof chrome !== 'undefined' && !!chrome.storage && !!chrome.storage.local;
}

/**
 * In-memory fallback for test and non-extension environments
 */
const memoryStore: {
  globalSettings: FrameFillGlobalSettings;
  siteSettings: SiteSettingsMap;
} = {
  globalSettings: { ...DEFAULT_GLOBAL_SETTINGS },
  siteSettings: {}
};

export function isValidMode(mode: unknown): mode is FrameFillMode {
  return typeof mode === 'string' && (VALID_MODES as readonly string[]).includes(mode);
}

/** Never trust stored shape: coerce to known fields/types only */
function sanitizeGlobal(raw: unknown): FrameFillGlobalSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_GLOBAL_SETTINGS;
  const bool = (v: unknown, f: boolean) => (typeof v === 'boolean' ? v : f);
  const ms = typeof r.indicatorAutoDismissMs === 'number' && isFinite(r.indicatorAutoDismissMs)
    ? Math.min(30000, Math.max(500, r.indicatorAutoDismissMs))
    : d.indicatorAutoDismissMs;
  return {
    enabled: bool(r.enabled, d.enabled),
    defaultMode: isValidMode(r.defaultMode) ? r.defaultMode : d.defaultMode,
    showFloatingIndicator: bool(r.showFloatingIndicator, d.showFloatingIndicator),
    showPlayerControl: bool(r.showPlayerControl, d.showPlayerControl),
    autoEnableNewSites: bool(r.autoEnableNewSites, d.autoEnableNewSites),
    developerMode: bool(r.developerMode, d.developerMode),
    indicatorAutoDismissMs: ms
  };
}

function sanitizeSite(raw: unknown): FrameFillSiteConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.enabled !== 'boolean' || !isValidMode(r.mode)) return null;
  return {
    enabled: r.enabled,
    mode: r.mode,
    autoEnabled: typeof r.autoEnabled === 'boolean' ? r.autoEnabled : undefined,
    lastUpdated: typeof r.lastUpdated === 'number' ? r.lastUpdated : undefined
  };
}

/** Null-prototype map: hostnames like "__proto__" / "constructor" can never touch Object.prototype */
function sanitizeSites(raw: unknown): SiteSettingsMap {
  const out: SiteSettingsMap = Object.create(null);
  if (!raw || typeof raw !== 'object') return out;
  for (const key of Object.keys(raw)) {
    const cfg = sanitizeSite((raw as Record<string, unknown>)[key]);
    if (cfg) out[key] = cfg;
  }
  return out;
}

/**
 * Get global extension settings
 */
export async function getGlobalSettings(): Promise<FrameFillGlobalSettings> {
  if (!isChromeStorageAvailable()) {
    return { ...memoryStore.globalSettings };
  }

  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.GLOBAL_SETTINGS);
    const stored = result[STORAGE_KEYS.GLOBAL_SETTINGS];
    return sanitizeGlobal(stored);
  } catch (err) {
    console.warn('[FrameFill] Failed to read global settings, using defaults:', err);
    return { ...DEFAULT_GLOBAL_SETTINGS };
  }
}

/**
 * Save global settings
 */
export async function saveGlobalSettings(
  settings: Partial<FrameFillGlobalSettings>
): Promise<FrameFillGlobalSettings> {
  const current = await getGlobalSettings();
  const updated: FrameFillGlobalSettings = sanitizeGlobal({ ...current, ...settings });

  if (!isChromeStorageAvailable()) {
    memoryStore.globalSettings = updated;
    return updated;
  }

  try {
    await chrome.storage.local.set({
      [STORAGE_KEYS.GLOBAL_SETTINGS]: updated
    });
    return updated;
  } catch (err) {
    console.error('[FrameFill] Failed to save global settings:', err);
    return updated;
  }
}

/**
 * Get all site settings
 */
export async function getAllSiteSettings(): Promise<SiteSettingsMap> {
  if (!isChromeStorageAvailable()) {
    return sanitizeSites(memoryStore.siteSettings);
  }

  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.SITE_SETTINGS);
    return sanitizeSites(result[STORAGE_KEYS.SITE_SETTINGS]);
  } catch (err) {
    console.warn('[FrameFill] Failed to load site settings:', err);
    return {};
  }
}

/**
 * Get config for a specific hostname
 */
export async function getSiteConfig(
  hostname: string,
  defaultMode?: FrameFillMode
): Promise<FrameFillSiteConfig> {
  const allSites = await getAllSiteSettings();
  const normalizedHost = normalizeHostname(hostname);

  if (Object.hasOwn(allSites, normalizedHost)) {
    return allSites[normalizedHost];
  }

  const global = await getGlobalSettings();
  return {
    enabled: global.enabled,
    mode: defaultMode || global.defaultMode,
    autoEnabled: global.autoEnableNewSites
  };
}

/**
 * Save settings for a specific hostname
 */
export async function saveSiteConfig(
  hostname: string,
  config: Partial<FrameFillSiteConfig>
): Promise<FrameFillSiteConfig> {
  const normalizedHost = normalizeHostname(hostname);
  const current = await getSiteConfig(normalizedHost);
  const updated: FrameFillSiteConfig = sanitizeSite({
    ...current,
    ...config,
    lastUpdated: Date.now()
  }) ?? current;

  const allSites = await getAllSiteSettings();
  allSites[normalizedHost] = updated;

  if (!isChromeStorageAvailable()) {
    memoryStore.siteSettings = allSites;
    return updated;
  }

  try {
    await chrome.storage.local.set({
      [STORAGE_KEYS.SITE_SETTINGS]: { ...allSites }
    });
    return updated;
  } catch (err) {
    console.error('[FrameFill] Failed to save site config for', hostname, err);
    return updated;
  }
}

/**
 * Reset config for a specific hostname (revert to global defaults)
 */
export async function resetSiteConfig(hostname: string): Promise<void> {
  const normalizedHost = normalizeHostname(hostname);
  const allSites = await getAllSiteSettings();

  delete allSites[normalizedHost];

  if (!isChromeStorageAvailable()) {
    delete memoryStore.siteSettings[normalizedHost];
    return;
  }

  try {
    await chrome.storage.local.set({
      [STORAGE_KEYS.SITE_SETTINGS]: { ...allSites }
    });
  } catch (err) {
    console.error('[FrameFill] Failed to reset site config for', hostname, err);
  }
}

/**
 * Clean and normalize hostname
 */
export function normalizeHostname(host: string): string {
  if (!host) return 'unknown';
  let clean = host.toLowerCase().trim();
  clean = clean.replace(/^(?:https?:\/\/)?(?:www\.)?/i, '');
  clean = clean.split('/')[0].split(':')[0];
  return clean || 'unknown';
}
