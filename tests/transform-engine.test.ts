import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { SubtitleManager } from '../src/content/subtitle-manager';
import { TransformEngine } from '../src/content/transform-engine';
import { VideoRegistry } from '../src/content/video-registry';

describe('TransformEngine — Fullscreen Geometry & 4-Tier Rendering Model', () => {
  let registry: VideoRegistry;
  let subtitleManager: SubtitleManager;
  let engine: TransformEngine;
  let container: HTMLElement;
  let wrapper: HTMLElement;
  let video: HTMLVideoElement;
  let subtitleEl: HTMLElement;

  beforeEach(() => {
    registry = new VideoRegistry();
    subtitleManager = new SubtitleManager();
    engine = new TransformEngine(registry, subtitleManager);

    // Simulated 16:10 fullscreen container (e.g. 1920x1200)
    container = document.createElement('div');
    container.className = 'html5-video-player';
    Object.defineProperty(container, 'clientWidth', { value: 1920, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 1200, configurable: true });

    // Intermediary wrapper (e.g. YouTube .html5-video-container constrained initially to 854x480)
    wrapper = document.createElement('div');
    wrapper.className = 'html5-video-container';
    wrapper.style.position = 'absolute';
    wrapper.style.width = '854px';
    wrapper.style.height = '480px';
    wrapper.style.left = '425px';
    wrapper.style.top = '240px';

    // Video element initially constrained to 854x480 at bottom-right offset
    video = document.createElement('video');
    video.style.position = 'absolute';
    video.style.width = '854px';
    video.style.height = '480px';
    video.style.left = '425px';
    video.style.top = '240px';
    Object.defineProperty(video, 'videoWidth', { value: 1920, configurable: true });
    Object.defineProperty(video, 'videoHeight', { value: 1080, configurable: true });

    subtitleEl = document.createElement('div');
    subtitleEl.className = 'ytp-caption-window-container';

    wrapper.appendChild(video);
    container.appendChild(wrapper);
    container.appendChild(subtitleEl);
    document.body.appendChild(container);
  });

  afterEach(() => {
    engine.restore(video);
    registry.cleanup();
    if (container.parentElement) {
      container.parentElement.removeChild(container);
    }
  });

  it('calculates deterministic metrics for 16:9 in 16:10 container', () => {
    const metrics = engine.calculate(video, container);
    expect(metrics.videoWidth).toBe(1920);
    expect(metrics.videoHeight).toBe(1080);
    expect(metrics.containerWidth).toBe(1920);
    expect(metrics.containerHeight).toBe(1200);
    expect(metrics.sourceRatioLabel).toBe('16:9');
    expect(metrics.targetRatioLabel).toBe('16:10');
  });

  it('determines recommended mode is smart-fill for 16:9 on 16:10', () => {
    const mode = engine.getRecommendedMode(video, container);
    expect(mode).toBe('smart-fill');
  });

  it('SMART FILL: expands wrapper and video from 854x480 to 100% x 100% with direct zero-crop mapping', () => {
    const result = engine.enable(video, 'smart-fill');

    expect(result.appliedMode).toBe('smart-fill');
    expect(result.scaleX).toBe(1);
    expect(result.scaleY).toBeCloseTo(1.1111, 3);
    expect(result.objectFit).toBe('fill');

    // Verify wrapper is no longer constrained to 854x480
    expect(wrapper.style.width).toBe('100%');
    expect(wrapper.style.height).toBe('100%');
    expect(wrapper.style.left).toBe('0px');
    expect(wrapper.style.top).toBe('0px');

    // Verify video layout box is enforced to 100% x 100% at (0, 0)
    expect(video.style.width).toBe('100%');
    expect(video.style.height).toBe('100%');
    expect(video.style.left).toBe('0px');
    expect(video.style.top).toBe('0px');
    expect(video.style.objectFit).toBe('fill');
    expect(video.style.transform).toBe('none');
  });

  it('STRETCH: fills complete 100% container via direct mapping without cropping and without 854x480 constraint', () => {
    const result = engine.enable(video, 'stretch');

    expect(result.appliedMode).toBe('stretch');
    expect(video.style.width).toBe('100%');
    expect(video.style.height).toBe('100%');
    expect(video.style.objectFit).toBe('fill');
    expect(video.style.transform).toBe('none');
  });

  it('CROP: covers 100% of container via uniform aspect fill without 854x480 constraint', () => {
    const result = engine.enable(video, 'crop');

    expect(result.appliedMode).toBe('crop');
    expect(video.style.width).toBe('100%');
    expect(video.style.height).toBe('100%');
    expect(video.style.objectFit).toBe('cover');
    expect(video.style.transform).toBe('none');
  });

  it('ORIGINAL: completely restores 854x480 dimensions and offsets on video and wrapper', () => {
    engine.enable(video, 'smart-fill');
    expect(video.style.width).toBe('100%');

    engine.enable(video, 'original');
    // Restores original pre-FrameFill styles faithfully
    expect(video.style.width).toBe('854px');
    expect(video.style.height).toBe('480px');
    expect(video.style.left).toBe('425px');
    expect(video.style.top).toBe('240px');

    expect(wrapper.style.width).toBe('854px');
    expect(wrapper.style.height).toBe('480px');
    expect(wrapper.style.left).toBe('425px');
    expect(wrapper.style.top).toBe('240px');
  });

  it('REGRESSION: re-applies layout when the site rewrites inline top/height (top black gap)', () => {
    engine.enable(video, 'smart-fill');
    // Site script (e.g. YouTube on resize) overwrites our !important values with an offset
    video.style.top = '120px';
    video.style.height = '700px';
    const result = engine.enable(video, 'smart-fill'); // same container size => old cache would skip
    expect(result.appliedMode).toBe('smart-fill');
    expect(video.style.top).toBe('0px');
    expect(video.style.getPropertyPriority('top')).toBe('important');
    expect(video.style.height).toBe('100%');
  });

  it('makes a static player container positioned so absolute children anchor at its top', () => {
    engine.enable(video, 'smart-fill');
    expect(container.style.position).toBe('relative');
  });
});
