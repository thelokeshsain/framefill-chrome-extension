import { getAspectRatioLabel } from '../shared/aspect-ratio';
import { sendToActiveTab } from '../shared/messaging';
import { getGlobalSettings, getSiteConfig, normalizeHostname, saveGlobalSettings, saveSiteConfig } from '../shared/storage';
import { FrameFillMode, VideoStatusReport } from '../shared/types';

document.addEventListener('DOMContentLoaded', async () => {
  const powerToggle = document.getElementById('powerToggle') as HTMLInputElement | null;
  const modeSelect = document.getElementById('modeSelect') as HTMLSelectElement | null;
  const currentVideoRatio = document.getElementById('currentVideoRatio');
  const screenRatio = document.getElementById('screenRatio');
  const cropStatus = document.getElementById('cropStatus');
  const rememberSite = document.getElementById('rememberSite') as HTMLInputElement | null;
  const enableAuto = document.getElementById('enableAuto') as HTMLInputElement | null;
  const btnResetSite = document.getElementById('btnResetSite');
  const btnSettings = document.getElementById('btnSettings');
  const btnAbout = document.getElementById('btnAbout');
  const btnCloseAbout = document.getElementById('btnCloseAbout');
  const aboutModal = document.getElementById('aboutModal');

  // Compute actual display aspect ratio from screen dimensions
  const sWidth = window.screen.width;
  const sHeight = window.screen.height;
  const screenRatioVal = sWidth / sHeight;
  const screenLabel = getAspectRatioLabel(screenRatioVal);
  if (screenRatio) {
    screenRatio.textContent = `${screenLabel} (${sWidth}×${sHeight})`;
  }

  // Load global settings
  const globalSettings = await getGlobalSettings();
  if (enableAuto) {
    enableAuto.checked = globalSettings.autoEnableNewSites;
  }

  // Query active tab info
  let activeTabHostname = 'current-site';
  if (typeof chrome !== 'undefined' && chrome.tabs) {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.url) {
        try {
          const url = new URL(tab.url);
          activeTabHostname = normalizeHostname(url.hostname);
        } catch {
          // Non-standard URL
        }
      }
    } catch {
      // Ignore tab query error
    }
  }

  // Fetch status from active tab's content script
  let status = await sendToActiveTab<undefined, VideoStatusReport>({
    type: 'GET_STATUS'
  });

  // If content script returned status, populate UI
  if (status) {
    updateUIFromStatus(status);
  } else {
    // Content script not loaded or unsupported page
    const siteConfig = await getSiteConfig(activeTabHostname, globalSettings.defaultMode);
    if (powerToggle) powerToggle.checked = siteConfig.enabled;
    if (modeSelect) modeSelect.value = siteConfig.mode;
    if (currentVideoRatio) currentVideoRatio.textContent = 'None detected';
    if (cropStatus) {
      cropStatus.textContent = 'No active video';
      cropStatus.className = 'metric-value status-badge';
    }
  }

  function updateUIFromStatus(report: VideoStatusReport): void {
    if (powerToggle) {
      powerToggle.checked = report.enabled;
    }

    if (modeSelect) {
      modeSelect.value = report.currentMode;
    }

    if (currentVideoRatio) {
      if (report.hasVideo && report.metrics) {
        currentVideoRatio.textContent = `${report.metrics.sourceRatioLabel} (${report.metrics.videoWidth}×${report.metrics.videoHeight})`;
      } else {
        currentVideoRatio.textContent = report.hasVideo ? 'Detecting...' : 'None detected';
      }
    }

    if (cropStatus) {
      cropStatus.textContent = report.statusMessage;
      if (report.effectiveMode === 'crop') {
        cropStatus.className = 'metric-value status-badge warning';
      } else {
        cropStatus.className = 'metric-value status-badge';
      }
    }
  }

  // Power toggle change
  powerToggle?.addEventListener('change', async () => {
    const isEnabled = powerToggle.checked;
    status = await sendToActiveTab<{ enabled: boolean }, VideoStatusReport>({
      type: 'TOGGLE_ENABLED',
      payload: { enabled: isEnabled }
    });

    if (status) {
      updateUIFromStatus(status);
    } else {
      await saveSiteConfig(activeTabHostname, { enabled: isEnabled });
    }
  });

  // Mode select change
  modeSelect?.addEventListener('change', async () => {
    const selectedMode = modeSelect.value as FrameFillMode;
    status = await sendToActiveTab<{ mode: FrameFillMode }, VideoStatusReport>({
      type: 'SET_MODE',
      payload: { mode: selectedMode }
    });

    if (status) {
      updateUIFromStatus(status);
    } else {
      await saveSiteConfig(activeTabHostname, { mode: selectedMode, enabled: true });
      if (powerToggle) powerToggle.checked = true;
    }
  });

  // Remember site checkbox
  rememberSite?.addEventListener('change', async () => {
    if (rememberSite.checked) {
      const mode = (modeSelect?.value as FrameFillMode) || 'smart-fill';
      const enabled = powerToggle ? powerToggle.checked : true;
      await saveSiteConfig(activeTabHostname, { mode, enabled });
    }
  });

  // Enable auto checkbox
  enableAuto?.addEventListener('change', async () => {
    await saveGlobalSettings({ autoEnableNewSites: enableAuto.checked });
  });

  // Reset website
  btnResetSite?.addEventListener('click', async () => {
    status = await sendToActiveTab<undefined, VideoStatusReport>({
      type: 'RESET_SITE'
    });

    if (status) {
      updateUIFromStatus(status);
    } else {
      const global = await getGlobalSettings();
      if (powerToggle) powerToggle.checked = global.enabled;
      if (modeSelect) modeSelect.value = global.defaultMode;
    }
  });

  // Settings page
  btnSettings?.addEventListener('click', () => {
    if (typeof chrome !== 'undefined' && chrome.runtime?.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      window.open('../options/options.html');
    }
  });

  // About modal
  btnAbout?.addEventListener('click', () => {
    aboutModal?.classList.remove('hidden');
  });

  btnCloseAbout?.addEventListener('click', () => {
    aboutModal?.classList.add('hidden');
  });

  aboutModal?.addEventListener('click', (e) => {
    if (e.target === aboutModal) {
      aboutModal.classList.add('hidden');
    }
  });
});
