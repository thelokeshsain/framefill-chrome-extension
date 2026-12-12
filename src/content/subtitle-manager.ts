import { CSS_CLASSES } from '../shared/constants';
import { PlayerAdapter } from './player-detector';
import { setStyleDeduplicated } from './video-registry';

export class SubtitleManager {
  private protectedContainers: Set<HTMLElement> = new Set();

  /**
   * Ensure subtitles remain uncropped, legible, properly layered and aligned
   */
  public protectSubtitles(
    video: HTMLVideoElement,
    adapter: PlayerAdapter,
    scaleY: number
  ): void {
    const subtitleEl = adapter.getSubtitleContainer(video);
    if (subtitleEl) {
      this.protectedContainers.add(subtitleEl);
      if (!subtitleEl.classList.contains(CSS_CLASSES.SUBTITLE_CONTAINER)) {
        subtitleEl.classList.add(CSS_CLASSES.SUBTITLE_CONTAINER);
      }

      // Ensure the subtitle layer is positioned above the video
      setStyleDeduplicated(subtitleEl, 'z-index', '2147483640', 'important');
      setStyleDeduplicated(subtitleEl, 'pointer-events', 'none', 'important');

      // Only apply an inverse counter-scale IF the subtitle element is a descendant of a transformed element.
      // If subtitleEl is a sibling of the video (typical on YouTube, Netflix, Prime), the video's transform
      // does not affect it, so counter-scaling would incorrectly squash the text.
      const isNestedInVideoOrWrapper = video.contains(subtitleEl) ||
        (video.parentElement !== null && video.parentElement.contains(subtitleEl) && video.parentElement.style.transform !== '');

      if (isNestedInVideoOrWrapper && scaleY && scaleY !== 1) {
        const invScaleY = (1 / scaleY).toFixed(5);
        setStyleDeduplicated(subtitleEl, 'transform', `scaleY(${invScaleY})`, 'important');
        setStyleDeduplicated(subtitleEl, 'transform-origin', 'bottom center', 'important');
      } else {
        // Clear any previous transform compensation
        if (subtitleEl.style.transform) {
          subtitleEl.style.removeProperty('transform');
        }
        if (subtitleEl.style.transformOrigin) {
          subtitleEl.style.removeProperty('transform-origin');
        }
      }
    }

    // Native WebVTT ::cue styling is protected via content CSS
  }

  /**
   * Restore any modified subtitle elements faithfully
   */
  public restoreSubtitles(video: HTMLVideoElement, adapter: PlayerAdapter): void {
    const subtitleEl = adapter.getSubtitleContainer(video);
    if (subtitleEl) {
      subtitleEl.classList.remove(CSS_CLASSES.SUBTITLE_CONTAINER);
      subtitleEl.style.removeProperty('z-index');
      subtitleEl.style.removeProperty('pointer-events');
      subtitleEl.style.removeProperty('transform');
      subtitleEl.style.removeProperty('transform-origin');
      this.protectedContainers.delete(subtitleEl);
    }

    for (const el of this.protectedContainers) {
      if (el.isConnected) {
        el.classList.remove(CSS_CLASSES.SUBTITLE_CONTAINER);
        el.style.removeProperty('z-index');
        el.style.removeProperty('pointer-events');
        el.style.removeProperty('transform');
        el.style.removeProperty('transform-origin');
      }
    }
    this.protectedContainers.clear();
  }
}
