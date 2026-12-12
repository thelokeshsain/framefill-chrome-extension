import { DEFAULT_GLOBAL_SETTINGS, STORAGE_KEYS } from './constants';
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
    return {
      ...DEFAULT_GLOBAL_SETTINGS,
      ...(stored || {})
    };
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
  const updated: FrameFillGlobalSettings = { ...current, ...settings };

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
    return { ...memoryStore.siteSettings };
  }

  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.SITE_SETTINGS);
    return (result[STORAGE_KEYS.SITE_SETTINGS] as SiteSettingsMap) || {};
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

  if (allSites[normalizedHost]) {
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
  const updated: FrameFillSiteConfig = {
    ...current,
    ...config,
    lastUpdated: Date.now()
  };

  const allSites = await getAllSiteSettings();
  allSites[normalizedHost] = updated;

  if (!isChromeStorageAvailable()) {
    memoryStore.siteSettings = allSites;
    return updated;
  }

  try {
    await chrome.storage.local.set({
      [STORAGE_KEYS.SITE_SETTINGS]: allSites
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
      [STORAGE_KEYS.SITE_SETTINGS]: allSites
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
