import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { FullscreenManager } from '../src/content/fullscreen-manager';
import { SubtitleManager } from '../src/content/subtitle-manager';
import { GenericHtml5Adapter } from '../src/content/player-detector';

describe('Lifecycle & Subtitle Protection Events', () => {
  describe('FullscreenManager', () => {
    let fsManager: FullscreenManager;

    beforeEach(() => {
      fsManager = new FullscreenManager();
    });

    afterEach(() => {
      fsManager.destroy();
    });

    it('notifies listeners when fullscreen change event fires', () => {
      const callback = vi.fn();
      const unsubscribe = fsManager.onChange(callback);

      document.dispatchEvent(new Event('fullscreenchange'));
      expect(callback).toHaveBeenCalledTimes(1);

      unsubscribe();
      document.dispatchEvent(new Event('fullscreenchange'));
      expect(callback).toHaveBeenCalledTimes(1);
    });
  });

  describe('SubtitleManager', () => {
    let subtitleManager: SubtitleManager;
    let video: HTMLVideoElement;
    let subtitleContainer: HTMLElement;
    let parent: HTMLElement;

    beforeEach(() => {
      subtitleManager = new SubtitleManager();
      video = document.createElement('video');
      subtitleContainer = document.createElement('div');
      subtitleContainer.className = 'custom-subtitles';

      parent = document.createElement('div');
      parent.appendChild(video);
      parent.appendChild(subtitleContainer);
      document.body.appendChild(parent);
    });

    afterEach(() => {
      subtitleManager.restoreSubtitles(video, GenericHtml5Adapter);
      if (parent.parentElement) {
        parent.parentElement.removeChild(parent);
      }
    });

    it('protects subtitle layer z-index and counter-scales when needed', () => {
      // Custom adapter targeting the subtitle container
      const customAdapter = {
        ...GenericHtml5Adapter,
        getSubtitleContainer: () => subtitleContainer
      };

      subtitleManager.protectSubtitles(video, customAdapter, 1.1111);

      expect(subtitleContainer.style.zIndex).toBe('2147483640');
      expect(subtitleContainer.style.pointerEvents).toBe('none');

      subtitleManager.restoreSubtitles(video, customAdapter);
      expect(subtitleContainer.style.zIndex).toBe('');
      expect(subtitleContainer.style.pointerEvents).toBe('');
    });
  });
});
