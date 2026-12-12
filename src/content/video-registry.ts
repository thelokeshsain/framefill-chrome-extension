import { CSS_CLASSES } from '../shared/constants';
import { FrameFillMode, OriginalContainerStyles, OriginalVideoState, OriginalVideoStyles, TransformResult } from '../shared/types';
import { PerformanceMonitor } from './performance-monitor';

export interface CachedGeometry {
  targetWidth: number;
  targetHeight: number;
  videoWidth: number;
  videoHeight: number;
  mode: FrameFillMode;
  fullscreen?: boolean;
  insetsKey?: string;
  transform: string;
  scaleX: number;
  scaleY: number;
}

export interface VideoRegistryEntry {
  video: HTMLVideoElement;
  container: HTMLElement;
  wrapper: HTMLElement | null;
  originalState: OriginalVideoState;
  originalInlineStyles: Map<string, string>;
  originalContainerInlineStyles: Map<string, string>;
  originalWrapperInlineStyles: Map<string, string>;
  currentMode: FrameFillMode;
  appliedTransform: TransformResult | null;
  cachedGeometry: CachedGeometry | null;
  isActive: boolean;
  fullscreenForced?: boolean;
  positionProbed?: boolean;
  registeredAt: number;
}

const TRACKED_STYLE_PROPERTIES = [
  'display',
  'position',
  'width',
  'height',
  'max-width',
  'max-height',
  'min-width',
  'min-height',
  'transform',
  'transform-origin',
  'object-fit',
  'object-position',
  'object-view-box',
  'aspect-ratio',
  'top',
  'left',
  'right',
  'bottom',
  'margin',
  'padding',
  'z-index',
  'will-change',
  'transition'
] as const;

const TRACKED_CONTAINER_PROPERTIES = [
  'overflow',
  'position',
  'width',
  'height',
  'max-width',
  'max-height'
] as const;

const TRACKED_WRAPPER_PROPERTIES = [
  'position',
  'top',
  'left',
  'right',
  'bottom',
  'width',
  'height',
  'max-width',
  'max-height',
  'min-width',
  'min-height',
  'margin',
  'padding',
  'display',
  'align-items',
  'justify-content',
  'overflow',
  'z-index'
] as const;

function getStyleValue(style: CSSStyleDeclaration, prop: string): string {
  return style.getPropertyValue(prop) || (style as unknown as Record<string, string>)[prop] || '';
}

/**
 * Deduplicated style writer: writes to element only if the value actually differs
 */
export function setStyleDeduplicated(
  element: HTMLElement,
  prop: string,
  value: string,
  priority = 'important'
): boolean {
  const currentVal = element.style.getPropertyValue(prop);
  const currentPri = element.style.getPropertyPriority(prop);

  if (currentVal === value && currentPri === priority) {
    PerformanceMonitor.getInstance().recordStyleWrite(true);
    return false; // No change needed
  }

  element.style.setProperty(prop, value, priority);
  PerformanceMonitor.getInstance().recordStyleWrite(false);
  return true;
}

export class VideoRegistry {
  private entries: Map<HTMLVideoElement, VideoRegistryEntry> = new Map();
  private registeredSet: WeakSet<HTMLVideoElement> = new WeakSet();
  private activeVideo: HTMLVideoElement | null = null;

  /**
   * Register a video element and snapshot its original state before any modifications
   */
  public register(video: HTMLVideoElement, customContainer?: HTMLElement): VideoRegistryEntry {
    const existing = this.entries.get(video);
    if (existing) {
      if (customContainer && existing.container !== customContainer) {
        existing.container = customContainer;
        const newWrapper = (video.parentElement && video.parentElement !== customContainer) ? video.parentElement : null;
        if (newWrapper && (!existing.wrapper || existing.wrapper !== newWrapper)) {
          existing.wrapper = newWrapper;
          for (const prop of TRACKED_WRAPPER_PROPERTIES) {
            const inlineVal = getStyleValue(newWrapper.style, prop);
            existing.originalWrapperInlineStyles.set(prop, inlineVal);
          }
        }
      }
      return existing;
    }

    const container = customContainer || video.parentElement || (document.body as HTMLElement);
    const wrapper = (video.parentElement && video.parentElement !== container) ? video.parentElement : null;

    // Snapshot styles once during registration (read phase)
    const computedVideo = window.getComputedStyle(video);
    const computedContainer = window.getComputedStyle(container);

    const videoStyles: OriginalVideoStyles = {
      display: computedVideo.display,
      position: computedVideo.position,
      width: computedVideo.width,
      height: computedVideo.height,
      maxWidth: computedVideo.maxWidth,
      maxHeight: computedVideo.maxHeight,
      minWidth: computedVideo.minWidth,
      minHeight: computedVideo.minHeight,
      transform: computedVideo.transform,
      transformOrigin: computedVideo.transformOrigin,
      objectFit: computedVideo.objectFit,
      objectPosition: computedVideo.objectPosition,
      aspectRatio: computedVideo.aspectRatio,
      top: computedVideo.top,
      left: computedVideo.left,
      right: computedVideo.right,
      bottom: computedVideo.bottom,
      margin: computedVideo.margin,
      zIndex: computedVideo.zIndex
    };

    const containerStyles: OriginalContainerStyles = {
      overflow: computedContainer.overflow,
      position: computedContainer.position,
      width: computedContainer.width,
      height: computedContainer.height,
      maxWidth: computedContainer.maxWidth,
      maxHeight: computedContainer.maxHeight
    };

    const originalInlineStyles = new Map<string, string>();
    for (const prop of TRACKED_STYLE_PROPERTIES) {
      const inlineVal = getStyleValue(video.style, prop);
      originalInlineStyles.set(prop, inlineVal);
    }

    const originalContainerInlineStyles = new Map<string, string>();
    for (const prop of TRACKED_CONTAINER_PROPERTIES) {
      const inlineVal = getStyleValue(container.style, prop);
      originalContainerInlineStyles.set(prop, inlineVal);
    }

    const originalWrapperInlineStyles = new Map<string, string>();
    if (wrapper) {
      for (const prop of TRACKED_WRAPPER_PROPERTIES) {
        const inlineVal = getStyleValue(wrapper.style, prop);
        originalWrapperInlineStyles.set(prop, inlineVal);
      }
    }

    const originalState: OriginalVideoState = {
      videoStyles,
      containerStyles,
      parent: video.parentElement,
      capturedAt: Date.now()
    };

    const entry: VideoRegistryEntry = {
      video,
      container,
      wrapper,
      originalState,
      originalInlineStyles,
      originalContainerInlineStyles,
      originalWrapperInlineStyles,
      currentMode: 'original',
      appliedTransform: null,
      cachedGeometry: null,
      isActive: false,
      registeredAt: Date.now()
    };

    this.entries.set(video, entry);
    this.registeredSet.add(video);
    PerformanceMonitor.getInstance().recordVideoDiscovery();

    if (!this.activeVideo || !this.activeVideo.isConnected) {
      this.activeVideo = video;
      entry.isActive = true;
    }

    return entry;
  }

  public get(video: HTMLVideoElement): VideoRegistryEntry | undefined {
    return this.entries.get(video);
  }

  public has(video: HTMLVideoElement): boolean {
    return this.registeredSet.has(video) && this.entries.has(video);
  }

  public setActiveVideo(video: HTMLVideoElement | null): void {
    if (this.activeVideo && this.activeVideo !== video) {
      const prevEntry = this.entries.get(this.activeVideo);
      if (prevEntry) prevEntry.isActive = false;
    }

    this.activeVideo = video;
    if (video) {
      const entry = this.entries.get(video);
      if (entry) entry.isActive = true;
    }
  }

  /**
   * Intelligently resolve the single active visible video without layout thrashing
   */
  public getActiveVideo(): HTMLVideoElement | null {
    // 1. If currently in fullscreen, the fullscreen video or video inside fullscreenElement wins
    if (document.fullscreenElement) {
      if (document.fullscreenElement instanceof HTMLVideoElement) {
        this.setActiveVideo(document.fullscreenElement);
        return document.fullscreenElement;
      }
      const fsVideo = document.fullscreenElement.querySelector('video');
      if (fsVideo && fsVideo.isConnected) {
        this.setActiveVideo(fsVideo);
        return fsVideo;
      }
    }

    // 2. If current active video is playing and connected, retain it
    if (this.activeVideo && this.activeVideo.isConnected && !this.activeVideo.paused && this.activeVideo.readyState >= 2) {
      return this.activeVideo;
    }

    // 3. Sweep dead/disconnected videos from map
    this.pruneDisconnected();

    // 4. Find the best candidate among connected videos: playing > largest visible
    let bestCandidate: HTMLVideoElement | null = null;
    let maxArea = 0;

    for (const [video] of this.entries.entries()) {
      if (!video.isConnected) continue;

      // Filter out thumbnail/hidden videos
      const w = video.videoWidth || video.clientWidth || 0;
      const h = video.videoHeight || video.clientHeight || 0;
      if (w < 120 || h < 90) continue;

      const isPlaying = !video.paused && video.readyState >= 2;
      const area = w * h;

      if (isPlaying) {
        bestCandidate = video;
        break; // Active playing video prioritized immediately
      }

      if (area > maxArea) {
        maxArea = area;
        bestCandidate = video;
      }
    }

    if (bestCandidate) {
      this.setActiveVideo(bestCandidate);
      return bestCandidate;
    }

    if (this.activeVideo && this.activeVideo.isConnected) {
      return this.activeVideo;
    }

    // Fallback: if dimensions are not yet available and no active video set,
    // pick the first connected registered video
    for (const [video] of this.entries.entries()) {
      if (video.isConnected) {
        this.setActiveVideo(video);
        return video;
      }
    }

    return null;
  }

  /**
   * Prune disconnected videos to prevent memory leaks
   */
  public pruneDisconnected(): void {
    for (const [video] of this.entries.entries()) {
      if (!video.isConnected) {
        this.restoreOriginalState(video);
        this.entries.delete(video);
        if (this.activeVideo === video) {
          this.activeVideo = null;
        }
      }
    }
  }

  /**
   * Restore video, wrapper, and container to their original state before FrameFill touched them
   */
  public restoreOriginalState(video: HTMLVideoElement): void {
    const entry = this.entries.get(video);
    if (!entry) return;

    // Restore video inline styles
    for (const [prop, value] of entry.originalInlineStyles.entries()) {
      if (value) {
        video.style.setProperty(prop, value);
      } else {
        video.style.removeProperty(prop);
      }
    }

    // Remove FrameFill marker classes
    video.classList.remove(
      CSS_CLASSES.VIDEO_MANAGED,
      CSS_CLASSES.SMART_FILL,
      CSS_CLASSES.STRETCH,
      CSS_CLASSES.CROP,
      CSS_CLASSES.ORIGINAL
    );

    // Restore wrapper styles if applicable
    if (entry.wrapper && entry.wrapper.isConnected) {
      for (const [prop, value] of entry.originalWrapperInlineStyles.entries()) {
        if (value) {
          entry.wrapper.style.setProperty(prop, value);
        } else {
          entry.wrapper.style.removeProperty(prop);
        }
      }
    }

    // Restore container styles
    if (entry.container && entry.container.isConnected) {
      for (const [prop, value] of entry.originalContainerInlineStyles.entries()) {
        if (value) {
          entry.container.style.setProperty(prop, value);
        } else {
          entry.container.style.removeProperty(prop);
        }
      }
    }

    entry.currentMode = 'original';
    entry.appliedTransform = null;
    entry.cachedGeometry = null;
    entry.fullscreenForced = false;
    entry.positionProbed = false;
  }

  public unregister(video: HTMLVideoElement): void {
    this.restoreOriginalState(video);
    this.entries.delete(video);
    if (this.activeVideo === video) {
      this.activeVideo = null;
      this.getActiveVideo();
    }
  }

  public getAll(): VideoRegistryEntry[] {
    return Array.from(this.entries.values());
  }

  public cleanup(): void {
    for (const [video] of this.entries.entries()) {
      this.restoreOriginalState(video);
    }
    this.entries.clear();
    this.activeVideo = null;
  }
}
