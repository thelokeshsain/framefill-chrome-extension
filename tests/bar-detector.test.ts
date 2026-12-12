import { describe, it, expect, vi } from 'vitest';
import { detectBars } from '../src/content/bar-detector';
import { SubtitleManager } from '../src/content/subtitle-manager';
import { TransformEngine } from '../src/content/transform-engine';
import { VideoRegistry } from '../src/content/video-registry';
import { computeTransform, calculateVideoMetrics } from '../src/shared/aspect-ratio';

function frame(w: number, h: number, bars: { t?: number; b?: number; l?: number; r?: number }, picture = 120) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inBar = y < (bars.t ?? 0) || y >= h - (bars.b ?? 0) || x < (bars.l ?? 0) || x >= w - (bars.r ?? 0);
      const v = inBar ? 8 : picture + ((x * 7 + y * 13) % 60);
      const i = (y * w + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 255;
    }
  }
  return d;
}

describe('detectBars', () => {
  it('finds top+bottom letterbox bars', () => {
    const r = detectBars(frame(256, 144, { t: 18, b: 18 }), 256, 144)!;
    expect(r.top).toBeCloseTo(18 / 144, 2);
    expect(r.bottom).toBeCloseTo(18 / 144, 2);
    expect(r.left).toBe(0);
    expect(r.right).toBe(0);
  });

  it('finds pillarbox bars', () => {
    const r = detectBars(frame(256, 144, { l: 32, r: 32 }), 256, 144)!;
    expect(r.left).toBeCloseTo(0.125, 2);
    expect(r.right).toBeCloseTo(0.125, 2);
  });

  it('top-only bar (the asymmetric case)', () => {
    const r = detectBars(frame(256, 144, { t: 30 }), 256, 144)!;
    expect(r.top).toBeGreaterThan(0.2);
    expect(r.bottom).toBe(0);
  });

  it('ignores a fully black / fade frame', () => {
    expect(detectBars(frame(256, 144, { t: 144 }), 256, 144)).toBeNull();
  });

  it('ignores sub-1.2% edge noise', () => {
    const r = detectBars(frame(256, 144, { t: 1 }), 256, 144)!;
    expect(r.top).toBe(0);
  });
});

describe('crop-detect transform', () => {
  const metrics = calculateVideoMetrics(1920, 1080, 1920, 1200);

  it('emits object-view-box for detected bars', () => {
    const r = computeTransform('crop-detect', metrics, { top: 0.125, bottom: 0.125, left: 0, right: 0 });
    expect(r.objectFit).toBe('fill');
    expect(r.objectViewBox).toBe('inset(12.50% 0.00% 12.50% 0.00%)');
    expect(r.scaleY).toBeCloseTo(1200 / 810, 3);
  });

  it('keep-ratio variant: contain + uniform scale, no distortion', () => {
    const r = computeTransform('crop-detect-fit', metrics, { top: 0.125, bottom: 0.125, left: 0, right: 0 });
    expect(r.objectFit).toBe('contain');
    expect(r.objectViewBox).toBe('inset(12.50% 0.00% 12.50% 0.00%)');
    expect(r.scaleX).toBe(r.scaleY);
    // 1920x810 picture on 1920x1200 => width-limited, scale 1
    expect(r.scaleX).toBeCloseTo(1, 3);
  });

  it('keep-ratio variant without bars never stretches', () => {
    const r = computeTransform('crop-detect-fit', metrics, null);
    expect(r.objectFit).toBe('contain');
    expect(r.objectViewBox).toBeUndefined();
  });

  it('falls back to smart-fill geometry with no bars / while scanning', () => {
    expect(computeTransform('crop-detect', metrics, undefined).statusMessage).toMatch(/Scanning/);
    expect(computeTransform('crop-detect', metrics, null).objectViewBox).toBeUndefined();
  });

  it('engine applies and clears object-view-box when switching modes', () => {
    const registry = new VideoRegistry();
    const engine = new TransformEngine(registry, new SubtitleManager());
    const container = document.createElement('div');
    const video = document.createElement('video');
    Object.defineProperty(video, 'videoWidth', { value: 1920 });
    Object.defineProperty(video, 'videoHeight', { value: 1080 });
    Object.defineProperty(container, 'clientWidth', { value: 1920 });
    Object.defineProperty(container, 'clientHeight', { value: 1200 });
    container.appendChild(video);
    document.body.appendChild(container);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const det = (engine as any).barDetector;
    vi.spyOn(det, 'getInsets').mockReturnValue({ top: 0.1, bottom: 0.1, left: 0, right: 0 });
    // jsdom's cssstyle drops unknown properties, so assert on the write itself
    const spy = vi.spyOn(video.style, 'setProperty');
    engine.enable(video, 'crop-detect');
    expect(spy).toHaveBeenCalledWith('object-view-box', 'inset(10.00% 0.00% 10.00% 0.00%)', 'important');

    spy.mockClear();
    engine.enable(video, 'smart-fill');
    expect(spy).not.toHaveBeenCalledWith('object-view-box', expect.anything(), expect.anything());
    engine.restore(video);
    container.remove();
  });
});
