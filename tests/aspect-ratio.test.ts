import { describe, it, expect } from 'vitest';
import {
  calculateVideoMetrics,
  computeTransform,
  getAspectRatioInfo,
  getAspectRatioLabel
} from '../src/shared/aspect-ratio';

describe('Aspect Ratio Calculations & Transformations', () => {
  describe('Standard Ratio Labeling', () => {
    it('identifies 16:9 ratio', () => {
      expect(getAspectRatioLabel(1920 / 1080)).toBe('16:9');
    });

    it('identifies 16:10 ratio', () => {
      expect(getAspectRatioLabel(1920 / 1200)).toBe('16:10');
      expect(getAspectRatioLabel(2560 / 1600)).toBe('16:10');
      expect(getAspectRatioLabel(2880 / 1800)).toBe('16:10');
    });

    it('identifies 4:3 ratio', () => {
      expect(getAspectRatioLabel(1440 / 1080)).toBe('4:3');
    });

    it('identifies 21:9 ratio', () => {
      expect(getAspectRatioLabel(2560 / 1080)).toBe('21:9');
    });

    it('identifies 9:16 vertical ratio', () => {
      expect(getAspectRatioLabel(1080 / 1920)).toBe('9:16');
    });

    it('handles unknown or zero dimensions gracefully', () => {
      expect(getAspectRatioLabel(0)).toBe('Unknown');
      expect(getAspectRatioLabel(-1)).toBe('Unknown');
      expect(getAspectRatioLabel(NaN)).toBe('Unknown');
      const info = getAspectRatioInfo(0, 0);
      expect(info.label).toBe('Unknown');
    });
  });

  describe('Scenario 1: 16:9 Video on 16:10 Screen (Primary Objective)', () => {
    // 16:9 video: 1920 x 1080
    // 16:10 target: 1920 x 1200 (ASUS Vivobook S 14 display)
    const metrics = calculateVideoMetrics(1920, 1080, 1920, 1200);

    it('calculates metrics correctly without division by zero', () => {
      expect(metrics.sourceAspectRatio).toBeCloseTo(16 / 9, 3);
      expect(metrics.targetAspectRatio).toBeCloseTo(16 / 10, 3);
      expect(metrics.sourceRatioLabel).toBe('16:9');
      expect(metrics.targetRatioLabel).toBe('16:10');
    });

    it('SMART FILL: Fills the 1920x1200 frame with ZERO cropping', () => {
      const result = computeTransform('smart-fill', metrics);

      expect(result.appliedMode).toBe('smart-fill');
      // No horizontal scaling or cropping needed
      expect(result.scaleX).toBe(1);
      // Controlled vertical scaling: 1200 / 1080 = 1.1111...
      expect(result.scaleY).toBeCloseTo(1.77777 / 1.6, 3);
      expect(result.scaleY).toBeCloseTo(1.1111, 3);

      // Must NEVER use object-fit: cover in Smart Fill
      expect(result.objectFit).toBe('fill');
      expect(result.objectFit).not.toBe('cover');

      // Status must confirm no cropping
      expect(result.statusMessage).toContain('Zero crop');
    });

    it('ORIGINAL MODE: restores 1:1 presentation with no transforms', () => {
      const result = computeTransform('original', metrics);
      expect(result.appliedMode).toBe('original');
      expect(result.scaleX).toBe(1);
      expect(result.scaleY).toBe(1);
      expect(result.transform).toBe('none');
    });

    it('STRETCH MODE: fills complete container without crop', () => {
      const result = computeTransform('stretch', metrics);
      expect(result.appliedMode).toBe('stretch');
      expect(result.scaleX).toBe(1);
      expect(result.scaleY).toBeCloseTo(1.1111, 3);
      expect(result.objectFit).toBe('fill');
    });

    it('CROP MODE: crops left and right edges via uniform aspect fill', () => {
      const result = computeTransform('crop', metrics);
      expect(result.appliedMode).toBe('crop');
      expect(result.objectFit).toBe('cover');
      expect(result.scaleX).toBeCloseTo(1.1111, 3);
      expect(result.statusMessage).toContain('Cropped');
    });

    it('AUTO MODE: chooses Smart Fill for 16:9 -> 16:10', () => {
      const result = computeTransform('auto', metrics);
      expect(result.appliedMode).toBe('smart-fill');
      expect(result.scaleY).toBeCloseTo(1.1111, 3);
    });
  });

  describe('Scenario 2: 16:10 Video on 16:10 Screen (Native Match)', () => {
    const metrics = calculateVideoMetrics(1920, 1200, 1920, 1200);

    it('detects negligible difference and preserves original presentation', () => {
      expect(metrics.aspectDifference).toBe(0);
      const result = computeTransform('smart-fill', metrics);
      expect(result.isNegligibleDiff).toBe(true);
      expect(result.scaleX).toBe(1);
      expect(result.scaleY).toBe(1);
      expect(result.transform).toBe('none');
    });

    it('auto mode selects original presentation on exact match', () => {
      const result = computeTransform('auto', metrics);
      expect(result.appliedMode).toBe('original');
      expect(result.transform).toBe('none');
    });
  });

  describe('Scenario 3: 4:3 Video on 16:10 Screen', () => {
    // 4:3 video (1440x1080) on 16:10 container (1920x1200)
    const metrics = calculateVideoMetrics(1440, 1080, 1920, 1200);

    it('SMART FILL: scales horizontally to fill pillarboxes without vertical crop', () => {
      const result = computeTransform('smart-fill', metrics);
      expect(result.appliedMode).toBe('smart-fill');
      // target (1920x1200) / source (1440x1080)
      expect(result.scaleX).toBeGreaterThan(1);
      expect(result.scaleY).toBeGreaterThan(1);
      expect(result.objectFit).toBe('fill');
    });
  });

  describe('Scenario 4: 21:9 Ultra-wide on 16:10 Screen', () => {
    // 21:9 video (2560x1080) on 16:10 container (1920x1200)
    const metrics = calculateVideoMetrics(2560, 1080, 1920, 1200);

    it('SMART FILL: preserves entire wide frame without cropping horizontal edges', () => {
      const result = computeTransform('smart-fill', metrics);
      expect(result.appliedMode).toBe('smart-fill');
      expect(result.scaleX).toBeCloseTo(0.75, 2);
      expect(result.scaleY).toBeGreaterThan(1);
      expect(result.objectFit).toBe('fill');
    });
  });

  describe('Scenario 5: 9:16 Vertical Video on 16:10 Screen', () => {
    // 9:16 vertical video (1080x1920) on 16:10 screen
    const metrics = calculateVideoMetrics(1080, 1920, 1920, 1200);

    it('handles vertical ratio gracefully without breaking', () => {
      const result = computeTransform('smart-fill', metrics);
      expect(result.appliedMode).toBe('smart-fill');
      expect(result.scaleX).toBeGreaterThan(1);
      expect(result.scaleY).toBeLessThan(1);
      expect(result.objectFit).toBe('fill');
    });
  });

  describe('Scenario 6: Unknown or Degenerate Video Dimensions', () => {
    it('guards against zero width or height', () => {
      const metrics = calculateVideoMetrics(0, 0, 1920, 1200);
      expect(metrics.videoWidth).toBeGreaterThan(0);
      expect(metrics.videoHeight).toBeGreaterThan(0);
      const result = computeTransform('smart-fill', metrics);
      expect(isFinite(result.scaleX)).toBe(true);
      expect(isFinite(result.scaleY)).toBe(true);
    });
  });
});
