import { PerformanceMonitor } from './performance-monitor';

export type FullscreenChangeCallback = (isFullscreen: boolean, element: Element | null) => void;

export class FullscreenManager {
  private isFullscreen = false;
  private lastElement: Element | null = null;
  private lastWidth = 0;
  private lastHeight = 0;
  private listeners: Set<FullscreenChangeCallback> = new Set();
  private boundFsHandler: () => void;
  private boundResizeHandler: () => void;
  private resizeDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.boundFsHandler = this.handleFullscreenChange.bind(this);
    this.boundResizeHandler = this.handleWindowResize.bind(this);
    this.init();
  }

  private init(): void {
    document.addEventListener('fullscreenchange', this.boundFsHandler);
    document.addEventListener('webkitfullscreenchange', this.boundFsHandler);
    window.addEventListener('resize', this.boundResizeHandler);
    this.checkCurrentState();
  }

  private checkCurrentState(): void {
    const fsEl = document.fullscreenElement || (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement || null;
    this.isFullscreen = !!fsEl;
    this.lastElement = fsEl;
    this.lastWidth = window.innerWidth;
    this.lastHeight = window.innerHeight;
  }

  private isUpdating = false;

  private handleFullscreenChange(): void {
    if (this.isUpdating) return;
    this.isUpdating = true;
    try {
      const fsEl = document.fullscreenElement || (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement || null;
      const nowFullscreen = !!fsEl;
      const curWidth = typeof window !== 'undefined' ? window.innerWidth : 0;
      const curHeight = typeof window !== 'undefined' ? window.innerHeight : 0;

      this.isFullscreen = nowFullscreen;
      this.lastElement = fsEl;
      this.lastWidth = curWidth;
      this.lastHeight = curHeight;

      PerformanceMonitor.recordFullscreen();
      this.notifyListeners(fsEl);
    } finally {
      this.isUpdating = false;
    }
  }

  private handleWindowResize(): void {
    // Only process window resize if we are currently in fullscreen
    // (Normal in-page element resizes are already handled by ResizeObserver)
    if (!this.isFullscreen) {
      return;
    }

    if (this.resizeDebounceTimer) {
      clearTimeout(this.resizeDebounceTimer);
    }

    this.resizeDebounceTimer = setTimeout(() => {
      this.resizeDebounceTimer = null;
      const curWidth = window.innerWidth;
      const curHeight = window.innerHeight;
      const fsEl = document.fullscreenElement || (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement || null;

      if (curWidth === this.lastWidth && curHeight === this.lastHeight && fsEl === this.lastElement) {
        return; // No geometry change, suppress recursive update
      }

      this.lastWidth = curWidth;
      this.lastHeight = curHeight;
      this.lastElement = fsEl;
      PerformanceMonitor.recordFullscreen();
      this.notifyListeners(fsEl);
    }, 100);
  }

  private notifyListeners(fsEl: Element | null): void {
    for (const callback of this.listeners) {
      try {
        callback(this.isFullscreen, fsEl);
      } catch (err) {
        console.error('[FrameFill] Error in fullscreen change callback:', err);
      }
    }
  }

  public onChange(callback: FullscreenChangeCallback): () => void {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }

  public getIsFullscreen(): boolean {
    return this.isFullscreen;
  }

  public getFullscreenElement(): Element | null {
    return document.fullscreenElement || (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement || null;
  }

  public destroy(): void {
    if (this.resizeDebounceTimer) {
      clearTimeout(this.resizeDebounceTimer);
      this.resizeDebounceTimer = null;
    }
    document.removeEventListener('fullscreenchange', this.boundFsHandler);
    document.removeEventListener('webkitfullscreenchange', this.boundFsHandler);
    window.removeEventListener('resize', this.boundResizeHandler);
    this.listeners.clear();
  }
}
