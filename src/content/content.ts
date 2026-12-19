import { DEFAULT_GLOBAL_SETTINGS, STORAGE_KEYS } from '../shared/constants';
import { isValidMode, getGlobalSettings, getSiteConfig, normalizeHostname, resetSiteConfig, saveSiteConfig } from '../shared/storage';
import { ExtensionMessage, FrameFillGlobalSettings, FrameFillMode, FrameFillSiteConfig, VideoStatusReport } from '../shared/types';
import { FloatingIndicator } from './floating-indicator';
import { FullscreenManager } from './fullscreen-manager';
import { KeyboardManager } from './keyboard-manager';
import { PlayerControl } from './player-control';
import { PlayerDetector } from './player-detector';
import { SubtitleManager } from './subtitle-manager';
import { TransformEngine } from './transform-engine';
import { VideoDetector } from './video-detector';
import { VideoRegistry } from './video-registry';
import { PerformanceMonitor } from './performance-monitor';

class FrameFillContentController {
  private registry: VideoRegistry;
  private subtitleManager: SubtitleManager;
  private transformEngine: TransformEngine;
  private fullscreenManager: FullscreenManager;
  private floatingIndicator: FloatingIndicator;
  private playerControl: PlayerControl;
  private videoDetector: VideoDetector;
  private keyboardManager: KeyboardManager;

  private siteConfig: FrameFillSiteConfig = { enabled: true, mode: 'smart-fill' };
  private globalSettings: FrameFillGlobalSettings = DEFAULT_GLOBAL_SETTINGS;
  private hostname: string;
  private fsTimers: ReturnType<typeof setTimeout>[] = [];

  constructor() {
    this.hostname = normalizeHostname(window.location.hostname);
    this.registry = new VideoRegistry();
    this.subtitleManager = new SubtitleManager();
    this.transformEngine = new TransformEngine(this.registry, this.subtitleManager);
    this.fullscreenManager = new FullscreenManager();
    this.floatingIndicator = new FloatingIndicator();
    this.playerControl = new PlayerControl({
      onSelectMode: (mode) => void this.setMode(mode),
      onToggleEnabled: () => void this.toggleEnabled()
    });

    this.videoDetector = new VideoDetector({
      onVideoDiscovered: this.handleVideoDiscovered.bind(this),
      onVideoRemoved: this.handleVideoRemoved.bind(this),
      onDimensionsChanged: this.handleDimensionsChanged.bind(this),
      onNavigation: this.handleNavigation.bind(this)
    });

    this.keyboardManager = new KeyboardManager({
      onToggle: this.toggleEnabled.bind(this),
      onSelectMode: this.setMode.bind(this)
    });

    this.init();
  }

  private async init(): Promise<void> {
    try {
      this.globalSettings = await getGlobalSettings();
      this.siteConfig = await getSiteConfig(this.hostname, this.globalSettings.defaultMode);
    } catch {
      // Fallback to default in non-extension environments (e.g. tests)
      this.globalSettings = DEFAULT_GLOBAL_SETTINGS;
      this.siteConfig = { enabled: true, mode: 'smart-fill' };
    }

    this.setupStorageListener();
    this.setupMessageListener();
    this.setupFullscreenListener();
    this.setupPlayerControl();

    // Apply to any already detected video
    const active = this.registry.getActiveVideo();
    if (active) {
      this.applyToVideo(active, false);
    }
  }

  private setupStorageListener(): void {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.onChanged) {
      return;
    }

    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;

      if (changes[STORAGE_KEYS.GLOBAL_SETTINGS]) {
        this.globalSettings = { ...DEFAULT_GLOBAL_SETTINGS, ...(changes[STORAGE_KEYS.GLOBAL_SETTINGS].newValue || {}) };
      }

      if (changes[STORAGE_KEYS.SITE_SETTINGS]) {
        const siteSettings = changes[STORAGE_KEYS.SITE_SETTINGS].newValue || {};
        const incoming = Object.hasOwn(siteSettings, this.hostname) ? siteSettings[this.hostname] : null;
        if (incoming && typeof incoming.enabled === 'boolean' && isValidMode(incoming.mode)) {
          this.siteConfig = incoming;
          this.playerControl.setState(incoming.mode, incoming.enabled);
          const active = this.registry.getActiveVideo();
          if (active) {
            this.applyToVideo(active, false);
          }
        }
      }
    });
  }

  private setupMessageListener(): void {
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.onMessage) {
      return;
    }

    chrome.runtime.onMessage.addListener(
      (message: ExtensionMessage, sender, sendResponse: (res?: unknown) => void) => {
        // Only our own extension may drive the content script (never web pages / other extensions)
        if (sender.id !== chrome.runtime.id || !message || typeof message.type !== 'string') {
          return false;
        }
        this.handleMessage(message)
          .then((result) => sendResponse(result))
          .catch((err) => {
            console.error('[FrameFill] Message processing error:', err);
            sendResponse({ error: String(err) });
          });
        return true; // Keep message channel open for async response
      }
    );
  }

  private async handleMessage(message: ExtensionMessage): Promise<unknown> {
    switch (message.type) {
      case 'GET_STATUS':
        return this.getStatusReport();

      case 'SET_MODE': {
        const payload = message.payload as { mode: FrameFillMode } | undefined;
        if (payload && isValidMode(payload.mode)) {
          await this.setMode(payload.mode);
        }
        return this.getStatusReport();
      }

      case 'TOGGLE_ENABLED': {
        const payload = message.payload as { enabled?: boolean } | undefined;
        if (payload && typeof payload.enabled === 'boolean') {
          await this.setEnabled(payload.enabled);
        } else {
          await this.toggleEnabled();
        }
        return this.getStatusReport();
      }

      case 'RESET_SITE':
        await this.resetSite();
        return this.getStatusReport();

      case 'SHORTCUT_TRIGGERED': {
        const payload = message.payload as { command: string } | undefined;
        if (payload?.command === 'toggle-framefill') {
          await this.toggleEnabled();
        }
        return this.getStatusReport();
      }

      case 'PING':
        return { pong: true, version: '1.0.0' };

      default:
        return null;
    }
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (!e.isTrusted || !this.globalSettings.showPlayerControl) return;
    const v = this.registry.getActiveVideo();
    this.playerControl.pointerMoved(v && this.isEligible(v) ? v : null, e.clientX, e.clientY);
  };

  private setupPlayerControl(): void {
    this.playerControl.setState(this.siteConfig.mode, this.siteConfig.enabled);
    document.addEventListener('pointermove', this.onPointerMove, { passive: true, capture: true });
  }

  private setupFullscreenListener(): void {
    this.fullscreenManager.onChange(() => {
      const activeVideo = this.registry.getActiveVideo();
      if (!activeVideo) return;

      // Chrome resizes the viewport after `fullscreenchange`, so re-apply once the layout settles
      const apply = () => {
        if (activeVideo.isConnected) this.applyToVideo(activeVideo, false);
      };
      for (const t of this.fsTimers) clearTimeout(t);
      this.fsTimers = [setTimeout(apply, 0), setTimeout(apply, 150), setTimeout(apply, 500)];
    });
  }

  private handleVideoDiscovered(video: HTMLVideoElement): void {
    const entry = this.registry.register(video);
    if (this.videoDetector) {
      this.videoDetector.observeContainer(entry.container);
    }

    if (this.siteConfig.enabled && this.isEligible(video)) {
      this.applyToVideo(video, false);
    }
  }

  /** Skip hover-previews, thumbnails, hidden or not-yet-sized videos: restyling them hides them */
  private isEligible(video: HTMLVideoElement): boolean {
    if (document.fullscreenElement && document.fullscreenElement.contains(video)) return true;
    const r = video.getBoundingClientRect();
    if (r.width < 200 || r.height < 112) return false;
    const cs = window.getComputedStyle(video);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) return false;
    if (video.muted && video.loop && !video.controls && video.autoplay) return false; // decorative loops
    return true;
  }

  private handleVideoRemoved(video: HTMLVideoElement): void {
    this.transformEngine.disable(video);
    this.registry.unregister(video);
  }

  private handleDimensionsChanged(video: HTMLVideoElement): void {
    if (!this.siteConfig.enabled || !this.isEligible(video)) return;
    this.transformEngine.update(video);
  }

  private handleNavigation(): void {
    // On SPA navigation, rescan and refresh site config if hostname/route changed
    this.videoDetector.scanForVideos();
    const active = this.registry.getActiveVideo();
    if (active && this.siteConfig.enabled) {
      this.applyToVideo(active, false);
    }
  }

  private applyToVideo(video: HTMLVideoElement, userActionTriggered = false): void {
    if (!userActionTriggered && !this.isEligible(video)) {
      this.transformEngine.disable(video); // undo anything applied before it became a preview
      return;
    }
    if (!this.siteConfig.enabled) {
      this.transformEngine.disable(video);
      return;
    }

    const adapter = PlayerDetector.getAdapter(this.hostname, video);
    const container = adapter.getPlayerContainer(video);
    this.videoDetector.observeContainer(container);

    const result = this.transformEngine.enable(video, this.siteConfig.mode);

    // Only show badge when user explicitly requested an action (never on passive playback/resizes)
    if (userActionTriggered && this.globalSettings.showFloatingIndicator && result) {
      this.floatingIndicator.show(
        null,
        result.appliedMode,
        `FrameFill ✓ ${result.statusMessage}`
      );
    }
  }

  public async setMode(mode: FrameFillMode): Promise<void> {
    this.siteConfig.mode = mode;
    this.siteConfig.enabled = true;
    this.playerControl.setState(mode, true);
    await saveSiteConfig(this.hostname, this.siteConfig);

    const active = this.registry.getActiveVideo();
    if (active) {
      this.applyToVideo(active, true);
    }
  }

  public async setEnabled(enabled: boolean): Promise<void> {
    this.siteConfig.enabled = enabled;
    this.playerControl.setState(this.siteConfig.mode, enabled);
    await saveSiteConfig(this.hostname, this.siteConfig);

    const active = this.registry.getActiveVideo();
    if (active) {
      if (enabled) {
        this.applyToVideo(active, true);
      } else {
        this.transformEngine.disable(active);
        if (this.globalSettings.showFloatingIndicator) {
          this.floatingIndicator.show(null, 'original', 'FrameFill · Disabled');
        }
      }
    }
  }

  public async toggleEnabled(): Promise<void> {
    await this.setEnabled(!this.siteConfig.enabled);
  }

  public async resetSite(): Promise<void> {
    await resetSiteConfig(this.hostname);
    this.siteConfig = {
      enabled: this.globalSettings.enabled,
      mode: this.globalSettings.defaultMode
    };

    const active = this.registry.getActiveVideo();
    if (active) {
      if (this.siteConfig.enabled) {
        this.applyToVideo(active, true);
      } else {
        this.transformEngine.disable(active);
      }
    }
  }

  public getStatusReport(): VideoStatusReport {
    const activeVideo = this.registry.getActiveVideo();
    if (!activeVideo) {
      return {
        hasVideo: false,
        isPlaying: false,
        isFullscreen: this.fullscreenManager.getIsFullscreen(),
        currentMode: this.siteConfig.mode,
        effectiveMode: this.siteConfig.mode,
        enabled: this.siteConfig.enabled,
        metrics: null,
        statusMessage: 'No video detected on active page',
        hostname: this.hostname,
        adapterName: 'None'
      };
    }

    const adapter = PlayerDetector.getAdapter(this.hostname, activeVideo);
    const container = adapter.getPlayerContainer(activeVideo);
    const metrics = this.transformEngine.calculate(activeVideo, container);
    const entry = this.registry.get(activeVideo);

    let effectiveMode = this.siteConfig.mode;
    let statusMessage = '✓ No cropping';

    if (entry?.appliedTransform) {
      effectiveMode = entry.appliedTransform.appliedMode;
      statusMessage = entry.appliedTransform.statusMessage;
    } else if (!this.siteConfig.enabled) {
      effectiveMode = 'original';
      statusMessage = 'FrameFill is paused for this site';
    }

    return {
      hasVideo: true,
      isPlaying: !activeVideo.paused && activeVideo.readyState >= 2,
      isFullscreen: this.fullscreenManager.getIsFullscreen(),
      currentMode: this.siteConfig.mode,
      effectiveMode,
      enabled: this.siteConfig.enabled,
      metrics,
      statusMessage,
      hostname: this.hostname,
      adapterName: adapter.name
    };
  }

  public destroy(): void {
    for (const t of this.fsTimers) clearTimeout(t);
    this.fsTimers = [];
    this.videoDetector.destroy();
    this.fullscreenManager.destroy();
    this.keyboardManager.destroy();
    document.removeEventListener('pointermove', this.onPointerMove, true);
    this.playerControl.destroy();
    this.floatingIndicator.destroy();
    this.registry.cleanup();
  }
}

// Lazy bootstrap: pages (and ad/analytics iframes) without a <video> pay ~zero cost.
// The full controller (observers, listeners, storage reads) is created only once media shows up.
type FrameFillWindow = Window & {
  __FRAMEFILL_CONTROLLER__?: FrameFillContentController;
  __FRAMEFILL_PERF__?: PerformanceMonitor;
};

const MEDIA_EVENTS = ['loadstart', 'loadedmetadata', 'play', 'playing'] as const;

function bootController(): void {
  const w = window as FrameFillWindow;
  if (w.__FRAMEFILL_CONTROLLER__) return;
  w.__FRAMEFILL_CONTROLLER__ = new FrameFillContentController();
  w.__FRAMEFILL_PERF__ = PerformanceMonitor.getInstance();
}

if (typeof window !== 'undefined') {
  if (document.getElementsByTagName('video').length > 0) {
    bootController();
  } else {
    // Media events don't bubble but are capturable: zero polling, zero MutationObserver while idle
    const onMedia = (e: Event) => {
      if (!(e.target instanceof HTMLMediaElement) || e.target.tagName !== 'VIDEO') return;
      for (const type of MEDIA_EVENTS) document.removeEventListener(type, onMedia, true);
      bootController();
    };
    for (const type of MEDIA_EVENTS) document.addEventListener(type, onMedia, true);
  }
}
