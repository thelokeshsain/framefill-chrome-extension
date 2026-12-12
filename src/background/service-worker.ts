import { DEFAULT_GLOBAL_SETTINGS, STORAGE_KEYS } from '../shared/constants';
import { ExtensionMessage } from '../shared/types';

/**
 * FRAMEFILL Background Service Worker (Manifest V3)
 * Operates purely locally with minimal memory footprint and zero external network calls.
 */

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    const existing = await chrome.storage.local.get(STORAGE_KEYS.GLOBAL_SETTINGS);
    if (!existing[STORAGE_KEYS.GLOBAL_SETTINGS]) {
      await chrome.storage.local.set({
        [STORAGE_KEYS.GLOBAL_SETTINGS]: DEFAULT_GLOBAL_SETTINGS,
        [STORAGE_KEYS.SITE_SETTINGS]: {}
      });
    }
  }
});

// Listen to keyboard shortcut commands configured in manifest.json
chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'toggle-framefill') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id) {
      const message: ExtensionMessage<{ command: string }> = {
        type: 'SHORTCUT_TRIGGERED',
        payload: { command }
      };
      try {
        await chrome.tabs.sendMessage(tab.id, message);
      } catch {
        // Tab might be chrome:// or an unsupported page
      }
    }
  }
});
