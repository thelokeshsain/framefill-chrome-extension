import { ExtensionMessage } from './types';

/**
 * Send a message to the active tab's content script
 */
export async function sendToActiveTab<T = unknown, R = unknown>(
  message: ExtensionMessage<T>
): Promise<R | null> {
  if (typeof chrome === 'undefined' || !chrome.tabs) {
    return null;
  }

  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const activeTab = tabs[0];
    if (!activeTab || typeof activeTab.id !== 'number') {
      return null;
    }

    const response = await chrome.tabs.sendMessage(activeTab.id, message);
    return response as R;
  } catch (err) {
    // Expected when extension runs on pages without content scripts (e.g. chrome://, newtab)
    return null;
  }
}

/**
 * Send a message to the background service worker
 */
export async function sendToBackground<T = unknown, R = unknown>(
  message: ExtensionMessage<T>
): Promise<R | null> {
  if (typeof chrome === 'undefined' || !chrome.runtime) {
    return null;
  }

  try {
    const response = await chrome.runtime.sendMessage(message);
    return response as R;
  } catch (err) {
    return null;
  }
}
