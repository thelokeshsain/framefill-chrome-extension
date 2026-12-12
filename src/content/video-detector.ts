import { PerformanceMonitor } from './performance-monitor';

export interface VideoDetectorCallbacks {
  onVideoDiscovered: (video: HTMLVideoElement) => void;
  onVideoRemoved: (video: HTMLVideoElement) => void;
  onDimensionsChanged: (video: HTMLVideoElement) => void;
  onNavigation: () => void;
}

interface VideoListenerBundle {
  onMeta: () => void;
  onResize: () => void;
  onPlay: () => void;
}

export class VideoDetector {
  private callbacks: VideoDetectorCallbacks;
  private mutationObserver: MutationObserver | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private observedVideos: Set<HTMLVideoElement> = new Set();
  private observedContainers: WeakSet<HTMLElement> = new WeakSet();
  private navTimer: ReturnType<typeof setTimeout> | null = null;
  private videoListeners: Map<HTMLVideoElement, VideoListenerBundle> = new Map();

  private dirtyVideos: Set<HTMLVideoElement> = new Set();
  private cachedDimensions: WeakMap<Element, { width: number; height: number }> = new WeakMap();
  private resizeRafId: number | null = null;
  private mutationTimer: ReturnType<typeof setTimeout> | null = null;
  private isDestroyed = false;

  constructor(callbacks: VideoDetectorCallbacks) {
    this.callbacks = callbacks;
    this.init();
  }

  private init(): void {
    // 1. Initial targeted scan (deferred to microtask so consumer constructor completes)
    queueMicrotask(() => {
      if (!this.isDestroyed) {
        this.scanForVideos();
      }
    });

    // 2. Targeted DOM MutationObserver
    this.mutationObserver = new MutationObserver((mutations) => {
      let hasRelevantAdditions = false;
      const discoveredNodes: HTMLVideoElement[] = [];
      const removedNodes: HTMLVideoElement[] = [];

      for (const mutation of mutations) {
        // Fast filter: Ignore mutations caused by FrameFill's own UI elements
        const target = mutation.target as HTMLElement;
        if (target && target.className && typeof target.className === 'string' && target.className.includes('framefill')) {
          continue;
        }

        for (let i = 0; i < mutation.addedNodes.length; i++) {
          const node = mutation.addedNodes[i];
          if (!(node instanceof HTMLElement)) continue;
          if (node.className && typeof node.className === 'string' && node.className.includes('framefill')) continue;

          if (node instanceof HTMLVideoElement) {
            discoveredNodes.push(node);
            hasRelevantAdditions = true;
          } else {
            const v = node.firstElementChild ? node.querySelector('video') : null;
            if (v) {
              discoveredNodes.push(v);
              hasRelevantAdditions = true;
            }
          }
        }

        for (let i = 0; i < mutation.removedNodes.length; i++) {
          const node = mutation.removedNodes[i];
          if (!(node instanceof HTMLElement)) continue;

          if (node instanceof HTMLVideoElement) {
            removedNodes.push(node);
          } else if (node.firstElementChild) {
            const v = node.querySelector('video');
            if (v) removedNodes.push(v);
          }
        }
      }

      // Only count/process mutation if actual video elements were affected
      if (hasRelevantAdditions || removedNodes.length > 0) {
        if (PerformanceMonitor.getInstance().isEnabled) {
          PerformanceMonitor.recordMutationObserverCallback({
            element: 'video',
            reason: `DOM mutation: ${discoveredNodes.length} added, ${removedNodes.length} removed`
          });
        }
      }

      for (const v of removedNodes) {
        this.handleVideoRemoved(v);
      }

      if (hasRelevantAdditions) {
        this.scheduleMutationBatch(discoveredNodes);
      }
    });

    if (document.body) {
      this.mutationObserver.observe(document.body, {
        childList: true,
        subtree: true
      });
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        if (this.mutationObserver && document.body) {
          this.mutationObserver.observe(document.body, {
            childList: true,
            subtree: true
          });
        }
      });
    }

    // 3. Batched ResizeObserver for responsive player/video updates
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        let hasRealDimensionChange = false;

        for (const entry of entries) {
          const target = entry.target;
          const rect = entry.contentRect;
          const curW = Math.round(rect.width * 10) / 10;
          const curH = Math.round(rect.height * 10) / 10;

          const cached = this.cachedDimensions.get(target);
          if (cached && Math.abs(cached.width - curW) < 0.5 && Math.abs(cached.height - curH) < 0.5) {
            // Target dimensions have not changed: IGNORE CALLBACK COMPLETELY
            continue;
          }

          const prevW = cached?.width;
          const prevH = cached?.height;
          this.cachedDimensions.set(target, { width: curW, height: curH });

          if (PerformanceMonitor.getInstance().isEnabled) {
            PerformanceMonitor.recordResizeObserverCallback({
              element: target.tagName.toLowerCase() + (target.className ? '.' + String(target.className).slice(0, 30) : ''),
              width: curW,
              height: curH,
              prevWidth: prevW,
              prevHeight: prevH,
              reason: prevW !== undefined ? 'Geometry delta > 0.5px' : 'Initial layout observation'
            });
          }

          if (target instanceof HTMLVideoElement) {
            this.dirtyVideos.add(target);
            hasRealDimensionChange = true;
          } else if (target instanceof HTMLElement) {
            const v = target.querySelector('video');
            if (v) {
              this.dirtyVideos.add(v);
              hasRealDimensionChange = true;
            }
          }
        }

        if (hasRealDimensionChange) {
          this.scheduleResizeBatch();
        }
      });
    }

    // 4. Window resize & orientation change (batched)
    window.addEventListener('resize', this.handleWindowResize, { passive: true });
    window.addEventListener('orientationchange', this.handleWindowResize, { passive: true });

    // 5. SPA navigation listeners
    window.addEventListener('popstate', this.handleNavigation, { passive: true });
    window.addEventListener('yt-navigate-finish', this.handleNavigation, { passive: true });
    window.addEventListener('yt-page-data-updated', this.handleNavigation, { passive: true });

    // Navigation API (Chrome 102+) works from the content script's isolated world;
    // monkey-patching history.pushState would NOT see the page's own calls and leaks a hook.
    const nav = (window as unknown as { navigation?: EventTarget }).navigation;
    if (nav && typeof nav.addEventListener === 'function') {
      nav.addEventListener('navigatesuccess', this.handleNavigation);
    }
  }

  /**
   * Batch ResizeObserver notifications into a single animation frame (never a permanent loop)
   */
  private scheduleResizeBatch(): void {
    if (this.resizeRafId !== null || this.isDestroyed) return;

    this.resizeRafId = requestAnimationFrame(() => {
      this.resizeRafId = null;
      if (this.isDestroyed || this.dirtyVideos.size === 0) return;

      PerformanceMonitor.getInstance().recordResizeBatch();
      const videosToProcess = Array.from(this.dirtyVideos);
      this.dirtyVideos.clear();

      for (const video of videosToProcess) {
        if (video.isConnected) {
          this.callbacks.onDimensionsChanged(video);
        }
      }
    });
  }

  /**
   * Debounce mutation discovery pass to prevent cascade on rapid DOM inserts
   */
  private scheduleMutationBatch(videos: HTMLVideoElement[]): void {
    if (this.mutationTimer) clearTimeout(this.mutationTimer);

    this.mutationTimer = setTimeout(() => {
      this.mutationTimer = null;
      if (this.isDestroyed) return;

      PerformanceMonitor.getInstance().recordMutationBatch();
      for (const v of videos) {
        if (v.isConnected) {
          this.handleVideoAdded(v);
        }
      }
    }, 60);
  }

  private handleWindowResize = (): void => {
    for (const video of this.observedVideos) {
      if (video.isConnected) {
        this.dirtyVideos.add(video);
      }
    }
    this.scheduleResizeBatch();
  };

  /** Coalesces popstate / yt-* / Navigation API bursts into one rescan */
  private handleNavigation = (): void => {
    if (this.navTimer) clearTimeout(this.navTimer);
    this.navTimer = setTimeout(() => {
      this.navTimer = null;
      if (this.isDestroyed) return;
      this.callbacks.onNavigation();
    }, 150);
  };

  public scanForVideos(): void {
    const videos = document.querySelectorAll('video');
    for (let i = 0; i < videos.length; i++) {
      this.handleVideoAdded(videos[i]);
    }

    for (const v of this.observedVideos) {
      if (!v.isConnected) {
        this.handleVideoRemoved(v);
      }
    }
  }

  public observeContainer(container: HTMLElement): void {
    if (this.resizeObserver && !this.observedContainers.has(container)) {
      this.observedContainers.add(container);
      this.resizeObserver.observe(container);
    }
  }

  private handleVideoAdded(video: HTMLVideoElement): void {
    if (this.observedVideos.has(video)) return;
    this.observedVideos.add(video);

    // Named listeners for clean unbinding
    const onMeta = () => {
      this.dirtyVideos.add(video);
      this.scheduleResizeBatch();
    };

    const onResize = () => {
      this.dirtyVideos.add(video);
      this.scheduleResizeBatch();
    };

    const onPlay = () => {
      this.callbacks.onVideoDiscovered(video);
    };

    video.addEventListener('loadedmetadata', onMeta, { passive: true });
    video.addEventListener('resize', onResize, { passive: true });
    video.addEventListener('play', onPlay, { passive: true });

    this.videoListeners.set(video, { onMeta, onResize, onPlay });

    if (this.resizeObserver) {
      this.resizeObserver.observe(video);
    }

    this.callbacks.onVideoDiscovered(video);
  }

  private handleVideoRemoved(video: HTMLVideoElement): void {
    if (!this.observedVideos.has(video)) return;
    this.observedVideos.delete(video);
    this.dirtyVideos.delete(video);

    // Detach listeners cleanly to prevent memory leaks
    const listeners = this.videoListeners.get(video);
    if (listeners) {
      video.removeEventListener('loadedmetadata', listeners.onMeta);
      video.removeEventListener('resize', listeners.onResize);
      video.removeEventListener('play', listeners.onPlay);
      this.videoListeners.delete(video);
    }

    if (this.resizeObserver) {
      this.resizeObserver.unobserve(video);
    }

    this.callbacks.onVideoRemoved(video);
  }

  public destroy(): void {
    this.isDestroyed = true;

    if (this.resizeRafId !== null) {
      cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = null;
    }

    if (this.mutationTimer) {
      clearTimeout(this.mutationTimer);
      this.mutationTimer = null;
    }

    if (this.mutationObserver) {
      this.mutationObserver.disconnect();
      this.mutationObserver = null;
    }

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    window.removeEventListener('resize', this.handleWindowResize);
    window.removeEventListener('orientationchange', this.handleWindowResize);
    window.removeEventListener('popstate', this.handleNavigation);
    window.removeEventListener('yt-navigate-finish', this.handleNavigation);
    window.removeEventListener('yt-page-data-updated', this.handleNavigation);
    const nav = (window as unknown as { navigation?: EventTarget }).navigation;
    if (nav && typeof nav.removeEventListener === 'function') {
      nav.removeEventListener('navigatesuccess', this.handleNavigation);
    }
    if (this.navTimer) {
      clearTimeout(this.navTimer);
      this.navTimer = null;
    }

    for (const [video, listeners] of this.videoListeners.entries()) {
      video.removeEventListener('loadedmetadata', listeners.onMeta);
      video.removeEventListener('resize', listeners.onResize);
      video.removeEventListener('play', listeners.onPlay);
    }
    this.videoListeners.clear();
    this.observedVideos.clear();
    this.dirtyVideos.clear();
  }
}
