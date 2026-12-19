import { setStyleDeduplicated } from './video-registry';

export interface PlayerAdapter {
  name: string;
  matches(hostname: string, video: HTMLVideoElement): boolean;
  getPlayerContainer(video: HTMLVideoElement): HTMLElement;
  getSubtitleContainer(video: HTMLVideoElement): HTMLElement | null;
  getControlsContainer(video: HTMLVideoElement): HTMLElement | null;
  prepareForTransform?(video: HTMLVideoElement, container: HTMLElement): void;
  restore?(video: HTMLVideoElement, container: HTMLElement): void;
}

/**
 * YouTube Adapter
 * Targets standard YouTube watch, shorts, and embeds
 */
export const YouTubeAdapter: PlayerAdapter = {
  name: 'YouTube',
  matches(hostname: string, video: HTMLVideoElement): boolean {
    return hostname.includes('youtube.com') ||
           hostname.includes('youtube-nocookie.com') ||
           (!!video && typeof video.closest === 'function' && !!video.closest('.html5-video-player'));
  },
  getPlayerContainer(video: HTMLVideoElement): HTMLElement {
    const ytpPlayer = video.closest<HTMLElement>('.html5-video-player');
    if (ytpPlayer) return ytpPlayer;
    return video.parentElement || (document.body as HTMLElement);
  },
  getSubtitleContainer(video: HTMLVideoElement): HTMLElement | null {
    const ytpPlayer = this.getPlayerContainer(video);
    return ytpPlayer.querySelector<HTMLElement>('.ytp-caption-window-container') ||
           ytpPlayer.querySelector<HTMLElement>('.caption-window');
  },
  getControlsContainer(video: HTMLVideoElement): HTMLElement | null {
    const ytpPlayer = this.getPlayerContainer(video);
    return ytpPlayer.querySelector<HTMLElement>('.ytp-chrome-bottom') ||
           ytpPlayer.querySelector<HTMLElement>('.ytp-chrome-top');
  },
  prepareForTransform(video: HTMLVideoElement, container: HTMLElement) {
    setStyleDeduplicated(container, 'overflow', 'hidden', 'important');
    const videoContainer = video.closest<HTMLElement>('.html5-video-container');
    if (videoContainer) {
      setStyleDeduplicated(videoContainer, 'position', 'absolute', 'important');
      setStyleDeduplicated(videoContainer, 'top', '0px', 'important');
      setStyleDeduplicated(videoContainer, 'left', '0px', 'important');
      setStyleDeduplicated(videoContainer, 'width', '100%', 'important');
      setStyleDeduplicated(videoContainer, 'height', '100%', 'important');
      setStyleDeduplicated(videoContainer, 'max-width', 'none', 'important');
      setStyleDeduplicated(videoContainer, 'max-height', 'none', 'important');
      setStyleDeduplicated(videoContainer, 'margin', '0px', 'important');
      setStyleDeduplicated(videoContainer, 'padding', '0px', 'important');
      setStyleDeduplicated(videoContainer, 'overflow', 'hidden', 'important');
      setStyleDeduplicated(videoContainer, 'display', 'block', 'important');
      setStyleDeduplicated(videoContainer, 'z-index', '10', 'important');
    }
  },
  restore(video: HTMLVideoElement, container: HTMLElement) {
    container.style.removeProperty('overflow');
    const videoContainer = video.closest<HTMLElement>('.html5-video-container');
    if (videoContainer) {
      videoContainer.style.removeProperty('position');
      videoContainer.style.removeProperty('top');
      videoContainer.style.removeProperty('left');
      videoContainer.style.removeProperty('width');
      videoContainer.style.removeProperty('height');
      videoContainer.style.removeProperty('max-width');
      videoContainer.style.removeProperty('max-height');
      videoContainer.style.removeProperty('margin');
      videoContainer.style.removeProperty('padding');
      videoContainer.style.removeProperty('overflow');
      videoContainer.style.removeProperty('display');
      videoContainer.style.removeProperty('z-index');
    }
  }
};

/**
 * Netflix Adapter
 */
export const NetflixAdapter: PlayerAdapter = {
  name: 'Netflix',
  matches(hostname: string): boolean {
    return hostname.includes('netflix.com');
  },
  getPlayerContainer(video: HTMLVideoElement): HTMLElement {
    return video.closest<HTMLElement>('.watch-video--player-view') ||
           video.closest<HTMLElement>('.NFPlayer') ||
           video.parentElement ||
           (document.body as HTMLElement);
  },
  getSubtitleContainer(video: HTMLVideoElement): HTMLElement | null {
    const player = this.getPlayerContainer(video);
    return player.querySelector<HTMLElement>('.player-timedtext') ||
           player.querySelector<HTMLElement>('.timed-text-container');
  },
  getControlsContainer(video: HTMLVideoElement): HTMLElement | null {
    const player = this.getPlayerContainer(video);
    return player.querySelector<HTMLElement>('.watch-video--bottom-controls-container');
  }
};

/**
 * Amazon Prime Video Adapter
 */
export const PrimeVideoAdapter: PlayerAdapter = {
  name: 'Prime Video',
  matches(hostname: string): boolean {
    return hostname.includes('amazon.') || hostname.includes('primevideo.com');
  },
  getPlayerContainer(video: HTMLVideoElement): HTMLElement {
    return video.closest<HTMLElement>('.webPlayerContainer') ||
           video.closest<HTMLElement>('.rendererContainer') ||
           video.parentElement ||
           (document.body as HTMLElement);
  },
  getSubtitleContainer(video: HTMLVideoElement): HTMLElement | null {
    const player = this.getPlayerContainer(video);
    return player.querySelector<HTMLElement>('.atvwebplayersdk-captions-overlay') ||
           player.querySelector<HTMLElement>('.timedTextOverlay');
  },
  getControlsContainer(video: HTMLVideoElement): HTMLElement | null {
    const player = this.getPlayerContainer(video);
    return player.querySelector<HTMLElement>('.atvwebplayersdk-bottompanel-container');
  }
};

/**
 * Disney+ & Hotstar Adapter
 */
export const DisneyPlusAdapter: PlayerAdapter = {
  name: 'Disney+ / Hotstar',
  matches(hostname: string): boolean {
    return hostname.includes('disneyplus.com') || hostname.includes('hotstar.com');
  },
  getPlayerContainer(video: HTMLVideoElement): HTMLElement {
    return video.closest<HTMLElement>('.btm-media-player') ||
           video.closest<HTMLElement>('.video-container') ||
           video.parentElement ||
           (document.body as HTMLElement);
  },
  getSubtitleContainer(video: HTMLVideoElement): HTMLElement | null {
    const player = this.getPlayerContainer(video);
    return player.querySelector<HTMLElement>('.subtitle-container') ||
           player.querySelector<HTMLElement>('.shaka-text-container');
  },
  getControlsContainer(video: HTMLVideoElement): HTMLElement | null {
    const player = this.getPlayerContainer(video);
    return player.querySelector<HTMLElement>('.controls-container');
  }
};

/**
 * Generic HTML5 Video Adapter
 * Uses semantic container discovery based on DOM tree hierarchy and CSS positioning
 */
export const GenericHtml5Adapter: PlayerAdapter = {
  name: 'Generic HTML5',
  matches(): boolean {
    return true; // Fallback for all other HTML5 videos
  },
  getPlayerContainer(video: HTMLVideoElement): HTMLElement {
    // 1. If currently in fullscreen and this video or its ancestor is fullscreen element
    if (document.fullscreenElement) {
      if (document.fullscreenElement === video) {
        return video.parentElement || (document.body as HTMLElement);
      }
      if (document.fullscreenElement.contains(video)) {
        return document.fullscreenElement as HTMLElement;
      }
    }

    // 2. Look for the nearest semantic media / player wrapper
    let current: HTMLElement | null = video.parentElement;
    let candidate: HTMLElement | null = null;

    while (current && current !== document.body && current !== document.documentElement) {
      const tag = current.tagName.toLowerCase();
      const role = current.getAttribute('role');
      const cls = current.className && typeof current.className === 'string' ? current.className.toLowerCase() : '';
      const id = current.id ? current.id.toLowerCase() : '';

      if (
        tag === 'figure' ||
        role === 'region' ||
        cls.includes('player') ||
        cls.includes('media-container') ||
        id.includes('player')
      ) {
        candidate = current;
        break; // nearest match: outer layout bands (e.g. .player-band) must never be restyled
      }

      current = current.parentElement;
    }

    if (candidate) {
      return candidate;
    }

    return video.parentElement || (document.body as HTMLElement);
  },
  getSubtitleContainer(video: HTMLVideoElement): HTMLElement | null {
    const container = this.getPlayerContainer(video);
    return container.querySelector<HTMLElement>('[class*="subtitle"], [class*="caption"], [class*="track"]');
  },
  getControlsContainer(video: HTMLVideoElement): HTMLElement | null {
    const container = this.getPlayerContainer(video);
    return container.querySelector<HTMLElement>('[class*="control"], [class*="toolbar"], [class*="bottom-bar"]');
  }
};

const ALL_ADAPTERS: PlayerAdapter[] = [
  YouTubeAdapter,
  NetflixAdapter,
  PrimeVideoAdapter,
  DisneyPlusAdapter,
  GenericHtml5Adapter
];

export class PlayerDetector {
  public static getAdapter(hostname: string, video: HTMLVideoElement): PlayerAdapter {
    for (const adapter of ALL_ADAPTERS) {
      if (adapter.matches(hostname, video)) {
        return adapter;
      }
    }
    return GenericHtml5Adapter;
  }
}
