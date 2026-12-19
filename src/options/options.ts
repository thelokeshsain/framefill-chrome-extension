import { getAllSiteSettings, getGlobalSettings, resetSiteConfig, saveGlobalSettings } from '../shared/storage';
import { FrameFillMode, SiteSettingsMap } from '../shared/types';

document.addEventListener('DOMContentLoaded', async () => {
  const defaultModeSelect = document.getElementById('defaultModeSelect') as HTMLSelectElement | null;
  const floatingIndicatorToggle = document.getElementById('floatingIndicatorToggle') as HTMLInputElement | null;
  const playerControlToggle = document.getElementById('playerControlToggle') as HTMLInputElement | null;
  const autoEnableToggle = document.getElementById('autoEnableToggle') as HTMLInputElement | null;
  const sitesList = document.getElementById('sitesList');
  const btnClearAllSites = document.getElementById('btnClearAllSites');
  const emptySitesMessage = document.getElementById('emptySitesMessage');

  // Load and populate global settings
  const globalSettings = await getGlobalSettings();
  if (defaultModeSelect) {
    defaultModeSelect.value = globalSettings.defaultMode;
  }
  if (floatingIndicatorToggle) {
    floatingIndicatorToggle.checked = globalSettings.showFloatingIndicator;
  }
  if (playerControlToggle) {
    playerControlToggle.checked = globalSettings.showPlayerControl;
  }
  if (autoEnableToggle) {
    autoEnableToggle.checked = globalSettings.autoEnableNewSites;
  }

  // Event listeners for global settings
  defaultModeSelect?.addEventListener('change', async () => {
    await saveGlobalSettings({ defaultMode: defaultModeSelect.value as FrameFillMode });
  });

  floatingIndicatorToggle?.addEventListener('change', async () => {
    await saveGlobalSettings({ showFloatingIndicator: floatingIndicatorToggle.checked });
  });

  playerControlToggle?.addEventListener('change', async () => {
    await saveGlobalSettings({ showPlayerControl: playerControlToggle.checked });
  });

  autoEnableToggle?.addEventListener('change', async () => {
    await saveGlobalSettings({ autoEnableNewSites: autoEnableToggle.checked });
  });

  // Render configured sites list
  async function refreshSitesList(): Promise<void> {
    const allSites = await getAllSiteSettings();
    renderSites(allSites);
  }

  function renderSites(sites: SiteSettingsMap): void {
    if (!sitesList) return;

    const hostnames = Object.keys(sites);
    sitesList.replaceChildren();

    if (hostnames.length === 0) {
      if (emptySitesMessage) {
        sitesList.appendChild(emptySitesMessage);
        emptySitesMessage.style.display = 'block';
      }
      return;
    }

    if (emptySitesMessage) {
      emptySitesMessage.style.display = 'none';
    }

    for (const host of hostnames) {
      const config = sites[host];
      const row = document.createElement('div');
      row.className = 'site-row';

      const domainSpan = document.createElement('span');
      domainSpan.className = 'site-domain';
      domainSpan.textContent = host;

      const controls = document.createElement('div');
      controls.className = 'site-controls';

      const modeBadge = document.createElement('span');
      modeBadge.className = 'site-mode-badge';
      modeBadge.textContent = config.enabled ? config.mode : 'Disabled';

      const removeBtn = document.createElement('button');
      removeBtn.className = 'remove-btn';
      removeBtn.textContent = 'Remove';
      removeBtn.onclick = async () => {
        await resetSiteConfig(host);
        await refreshSitesList();
      };

      controls.appendChild(modeBadge);
      controls.appendChild(removeBtn);

      row.appendChild(domainSpan);
      row.appendChild(controls);
      sitesList.appendChild(row);
    }
  }

  btnClearAllSites?.addEventListener('click', async () => {
    const allSites = await getAllSiteSettings();
    for (const host of Object.keys(allSites)) {
      await resetSiteConfig(host);
    }
    await refreshSitesList();
  });

  await refreshSitesList();
});
