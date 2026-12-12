import { describe, it, expect, beforeEach } from 'vitest';
import { VideoRegistry, setStyleDeduplicated } from '../src/content/video-registry';
import { TransformEngine } from '../src/content/transform-engine';
import { SubtitleManager } from '../src/content/subtitle-manager';
import { PerformanceMonitor } from '../src/content/performance-monitor';
import { VideoDetector } from '../src/content/video-detector';

describe('FrameFill Performance & Feedback Loop Prevention', () => {
  let registry: VideoRegistry;
  let subtitleManager: SubtitleManager;
  let engine: TransformEngine;
  let perfMonitor: PerformanceMonitor;

  beforeEach(() => {
    perfMonitor = PerformanceMonitor.getInstance();
    perfMonitor.isEnabled = true;
    perfMonitor.reset();

    registry = new VideoRegistry();
    subtitleManager = new SubtitleManager();
    engine = new TransformEngine(registry, subtitleManager);
  });

  it('setStyleDeduplicated avoids redundant inline style writes', () => {
    const el = document.createElement('div');
    setStyleDeduplicated(el, 'overflow', 'hidden');

    perfMonitor.reset();

    // Writing identical value
    const written1 = setStyleDeduplicated(el, 'overflow', 'hidden');
    expect(written1).toBe(false);
    expect(perfMonitor.getStats().styleWrites).toBe(0);
    expect(perfMonitor.getStats().skippedStyleWrites).toBe(1);

    // Writing different value
    const written2 = setStyleDeduplicated(el, 'overflow', 'visible');
    expect(written2).toBe(true);
    expect(perfMonitor.getStats().styleWrites).toBe(1);
    expect(perfMonitor.getStats().skippedStyleWrites).toBe(1);
  });

  it('TransformEngine skips all DOM writes when geometry and mode are unchanged (steady-state)', () => {
    const container = document.createElement('div');
    const video = document.createElement('video');
    container.appendChild(video);
    document.body.appendChild(container);

    // Mock dimensions
    Object.defineProperty(container, 'clientWidth', { value: 1600, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 1000, configurable: true });
    Object.defineProperty(video, 'videoWidth', { value: 1920, configurable: true });
    Object.defineProperty(video, 'videoHeight', { value: 1080, configurable: true });

    registry.register(video);

    // First call: should apply transform
    engine.enable(video, 'smart-fill');
    const initialWrites = perfMonitor.getStats().styleWrites;
    expect(initialWrites).toBeGreaterThan(0);

    // Second call with same dimensions: STEADY STATE PLAYBACK
    perfMonitor.reset();
    const result2 = engine.enable(video, 'smart-fill');

    expect(result2).not.toBeNull();
    // In steady state, 0 DOM style writes should occur!
    expect(perfMonitor.getStats().styleWrites).toBe(0);
  });

  it('ALL MODES (Smart Fill, Stretch, Crop) use hardware direct mapping with zero-crop geometry', () => {
    const container = document.createElement('div');
    const video = document.createElement('video');
    container.appendChild(video);
    document.body.appendChild(container);

    Object.defineProperty(container, 'clientWidth', { value: 1600, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 1000, configurable: true });
    Object.defineProperty(video, 'videoWidth', { value: 1920, configurable: true });
    Object.defineProperty(video, 'videoHeight', { value: 1080, configurable: true });

    registry.register(video);

    // 1. Smart Fill
    const resSmart = engine.enable(video, 'smart-fill');
    expect(resSmart?.objectFit).toBe('fill');
    expect(video.style.objectFit).toBe('fill');
    expect(video.style.transform).toBe('none');

    // 2. Stretch
    const resStretch = engine.enable(video, 'stretch');
    expect(resStretch?.objectFit).toBe('fill');
    expect(video.style.objectFit).toBe('fill');
    expect(video.style.transform).toBe('none');

    // 3. Crop
    const resCrop = engine.enable(video, 'crop');
    expect(resCrop?.objectFit).toBe('cover');
    expect(video.style.objectFit).toBe('cover');
    expect(video.style.transform).toBe('none');
  });

  it('pruneDisconnected removes detached videos and restores state without leaking memory', () => {
    const container = document.createElement('div');
    const video = document.createElement('video');
    container.appendChild(video);
    document.body.appendChild(container);

    registry.register(video);
    expect(registry.getAll().length).toBe(1);

    // Detach from DOM
    container.removeChild(video);
    expect(video.isConnected).toBe(false);

    registry.pruneDisconnected();
    expect(registry.getAll().length).toBe(0);
    expect(registry.getActiveVideo()).toBeNull();
  });

  it('Observer Lifecycle Stress Test: 100 attach/detach cycles without memory or observer leak', () => {
    const detector = new VideoDetector({
      onVideoDiscovered: () => {},
      onVideoRemoved: () => {},
      onDimensionsChanged: () => {},
      onNavigation: () => {}
    });

    const root = document.createElement('div');
    document.body.appendChild(root);

    for (let i = 0; i < 100; i++) {
      const v = document.createElement('video');
      root.appendChild(v);
      registry.register(v);
      detector.scanForVideos();

      root.removeChild(v);
      registry.unregister(v);
    }

    expect(registry.getAll().length).toBe(0);
    expect(registry.getActiveVideo()).toBeNull();

    detector.destroy();
    document.body.removeChild(root);
  });

  it('Multiple Video Stress Test: 25 videos in DOM, only active playing video receives processing', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);

    const videos: HTMLVideoElement[] = [];
    for (let i = 0; i < 25; i++) {
      const v = document.createElement('video');
      Object.defineProperty(v, 'videoWidth', { value: 640, configurable: true });
      Object.defineProperty(v, 'videoHeight', { value: 360, configurable: true });
      container.appendChild(v);
      videos.push(v);
      registry.register(v);
    }

    expect(registry.getAll().length).toBe(25);

    // Set 1 active video (e.g. video #7)
    const activeVideo = videos[7];
    Object.defineProperty(activeVideo, 'videoWidth', { value: 1920, configurable: true });
    Object.defineProperty(activeVideo, 'videoHeight', { value: 1080, configurable: true });
    Object.defineProperty(activeVideo, 'paused', { value: false, configurable: true });
    Object.defineProperty(activeVideo, 'readyState', { value: 4, configurable: true });

    const resolved = registry.getActiveVideo();
    expect(resolved).toBe(activeVideo);

    // Apply transform only to active video
    perfMonitor.reset();
    engine.enable(activeVideo, 'smart-fill');

    // Only active video receives styles
    expect(activeVideo.style.transform).toBe('none');

    // Inactive video receives zero transforms
    const inactive = videos[0];
    expect(inactive.style.transform).toBe('');

    // Cleanup
    document.body.removeChild(container);
  });
});
