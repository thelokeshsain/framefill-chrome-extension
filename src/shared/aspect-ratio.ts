import { NEGLIGIBLE_ASPECT_DIFF_THRESHOLD, STANDARD_ASPECT_RATIOS } from './constants';
import { BarInsets, isZeroInsets } from '../content/bar-detector';
import { AspectRatioInfo, FrameFillMode, TransformResult, VideoMetrics } from './types';

/**
 * Identify a known standard aspect ratio label from a numeric ratio
 */
export function getAspectRatioLabel(ratio: number): string {
  if (!ratio || isNaN(ratio) || !isFinite(ratio) || ratio <= 0) {
    return 'Unknown';
  }

  for (const standard of STANDARD_ASPECT_RATIOS) {
    if (Math.abs(ratio - standard.ratio) <= standard.tolerance) {
      return standard.label;
    }
  }

  // Format to 2 decimal places e.g. "1.85:1"
  return `${ratio.toFixed(2)}:1`;
}

/**
 * Extract aspect ratio info from numeric dimensions
 */
export function getAspectRatioInfo(width: number, height: number): AspectRatioInfo {
  if (width <= 0 || height <= 0) {
    return { width: 0, height: 0, ratio: 0, label: 'Unknown', isStandard: false };
  }

  const ratio = width / height;
  const label = getAspectRatioLabel(ratio);
  const isStandard = label !== `${ratio.toFixed(2)}:1`;

  return { width, height, ratio, label, isStandard };
}

/**
 * Compute detailed metrics between source video and target container
 */
export function calculateVideoMetrics(
  videoWidth: number,
  videoHeight: number,
  containerWidth: number,
  containerHeight: number
): VideoMetrics {
  const safeVideoWidth = Math.max(1, videoWidth);
  const safeVideoHeight = Math.max(1, videoHeight);
  const safeContainerWidth = Math.max(1, containerWidth);
  const safeContainerHeight = Math.max(1, containerHeight);

  const sourceAspectRatio = safeVideoWidth / safeVideoHeight;
  const targetAspectRatio = safeContainerWidth / safeContainerHeight;
  const aspectDifference = Math.abs(sourceAspectRatio - targetAspectRatio);

  return {
    videoWidth: safeVideoWidth,
    videoHeight: safeVideoHeight,
    containerWidth: safeContainerWidth,
    containerHeight: safeContainerHeight,
    sourceAspectRatio,
    targetAspectRatio,
    aspectDifference,
    sourceRatioLabel: getAspectRatioLabel(sourceAspectRatio),
    targetRatioLabel: getAspectRatioLabel(targetAspectRatio)
  };
}

/**
 * Calculate transformation parameters deterministically based on mode and metrics
 */
export function computeTransform(
  mode: FrameFillMode,
  metrics: VideoMetrics,
  barInsets?: BarInsets | null
): TransformResult {
  const { aspectDifference } = metrics;
  const isNegligibleDiff = aspectDifference < NEGLIGIBLE_ASPECT_DIFF_THRESHOLD;

  // Resolve AUTO mode
  let effectiveMode: FrameFillMode = mode;
  if (mode === 'auto') {
    if (isNegligibleDiff) {
      effectiveMode = 'original';
    } else {
      effectiveMode = 'smart-fill';
    }
  }

  switch (effectiveMode) {
    case 'original':
      return {
        appliedMode: 'original',
        scaleX: 1,
        scaleY: 1,
        transform: 'none',
        objectFit: 'contain',
        cssClasses: ['framefill-mode-original'],
        metrics,
        isNegligibleDiff,
        statusMessage: isNegligibleDiff
          ? 'Native match (No scaling needed)'
          : 'Original presentation preserved'
      };

    case 'smart-fill': {
      if (isNegligibleDiff) {
        return {
          appliedMode: 'smart-fill',
          scaleX: 1,
          scaleY: 1,
          transform: 'none',
          objectFit: 'contain',
          cssClasses: ['framefill-mode-smart-fill'],
          metrics,
          isNegligibleDiff: true,
          statusMessage: 'Aspect ratios match — No scaling needed'
        };
      }

      /**
       * Canonical Smart Fill Direct Non-Uniform Mapping:
       * Maps the complete source video frame directly to the target rendering rectangle.
       * Eliminates two-stage geometry (contain + scaleY) which previously caused overflow & cropping.
       */
      const scaleX = metrics.containerWidth / metrics.videoWidth;
      const scaleY = metrics.containerHeight / metrics.videoHeight;

      return {
        appliedMode: 'smart-fill',
        scaleX,
        scaleY,
        transform: 'none',
        objectFit: 'fill',
        cssClasses: ['framefill-mode-smart-fill'],
        metrics,
        isNegligibleDiff: false,
        statusMessage: '✓ Zero crop (Direct frame mapping)'
      };
    }

    case 'crop-detect': {
      // Baked-in bars: show only the real picture rectangle, mapped onto the full target (zero crop of real content)
      if (isZeroInsets(barInsets)) {
        return {
          appliedMode: 'crop-detect',
          scaleX: metrics.containerWidth / metrics.videoWidth,
          scaleY: metrics.containerHeight / metrics.videoHeight,
          transform: 'none',
          objectFit: 'fill',
          cssClasses: ['framefill-mode-smart-fill'],
          metrics,
          isNegligibleDiff,
          statusMessage: barInsets === undefined
            ? 'Scanning for baked-in black bars…'
            : 'No baked-in bars found (Smart Fill)'
        };
      }
      const b = barInsets as BarInsets;
      const pct = (n: number) => `${(n * 100).toFixed(2)}%`;
      const contentW = metrics.videoWidth * (1 - b.left - b.right);
      const contentH = metrics.videoHeight * (1 - b.top - b.bottom);
      return {
        appliedMode: 'crop-detect',
        scaleX: metrics.containerWidth / contentW,
        scaleY: metrics.containerHeight / contentH,
        transform: 'none',
        objectFit: 'fill',
        objectViewBox: `inset(${pct(b.top)} ${pct(b.right)} ${pct(b.bottom)} ${pct(b.left)})`,
        cssClasses: ['framefill-mode-crop-detect'],
        metrics,
        isNegligibleDiff: false,
        statusMessage: `✓ Black bars trimmed (T ${(b.top * 100).toFixed(0)}% B ${(b.bottom * 100).toFixed(0)}% L ${(b.left * 100).toFixed(0)}% R ${(b.right * 100).toFixed(0)}%)`
      };
    }

    case 'crop-detect-fit': {
      // Baked-in bars trimmed, then ONE uniform scale (no distortion, no crop of real picture).
      // Any remaining bars come only from the picture's own aspect ratio vs the screen.
      const b: BarInsets = isZeroInsets(barInsets) ? { top: 0, right: 0, bottom: 0, left: 0 } : (barInsets as BarInsets);
      const contentW = metrics.videoWidth * (1 - b.left - b.right);
      const contentH = metrics.videoHeight * (1 - b.top - b.bottom);
      const uniform = Math.min(metrics.containerWidth / contentW, metrics.containerHeight / contentH);
      const pct = (n: number) => `${(n * 100).toFixed(2)}%`;
      const trimmed = !isZeroInsets(barInsets);
      return {
        appliedMode: 'crop-detect-fit',
        scaleX: uniform,
        scaleY: uniform,
        transform: 'none',
        objectFit: 'contain',
        objectViewBox: trimmed ? `inset(${pct(b.top)} ${pct(b.right)} ${pct(b.bottom)} ${pct(b.left)})` : undefined,
        cssClasses: ['framefill-mode-crop-detect'],
        metrics,
        isNegligibleDiff,
        statusMessage: trimmed
          ? `✓ Bars trimmed, aspect ratio kept (T ${(b.top * 100).toFixed(0)}% B ${(b.bottom * 100).toFixed(0)}% L ${(b.left * 100).toFixed(0)}% R ${(b.right * 100).toFixed(0)}%)`
          : barInsets === undefined
            ? 'Scanning for baked-in black bars…'
            : 'No baked-in bars found (aspect ratio kept)'
      };
    }

    case 'stretch': {
      // Direct non-uniform scaling filling full target rectangle with 0% crop
      const scaleX = metrics.containerWidth / metrics.videoWidth;
      const scaleY = metrics.containerHeight / metrics.videoHeight;

      return {
        appliedMode: 'stretch',
        scaleX,
        scaleY,
        transform: 'none',
        objectFit: 'fill',
        cssClasses: ['framefill-mode-stretch'],
        metrics,
        isNegligibleDiff,
        statusMessage: '✓ Full frame stretch (Zero crop)'
      };
    }

    case 'crop': {
      // Uniform aspect fill cropping top/bottom or left/right overflow
      const uniformScale = Math.max(
        metrics.containerWidth / metrics.videoWidth,
        metrics.containerHeight / metrics.videoHeight
      );

      return {
        appliedMode: 'crop',
        scaleX: uniformScale,
        scaleY: uniformScale,
        transform: 'none',
        objectFit: 'cover',
        cssClasses: ['framefill-mode-crop'],
        metrics,
        isNegligibleDiff,
        statusMessage: '⚠️ Cropped (Uniform aspect fill)'
      };
    }

    default:
      return {
        appliedMode: 'original',
        scaleX: 1,
        scaleY: 1,
        transform: 'none',
        objectFit: 'contain',
        cssClasses: ['framefill-mode-original'],
        metrics,
        isNegligibleDiff,
        statusMessage: 'Original presentation preserved'
      };
  }
}
