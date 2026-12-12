import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { VideoRegistry } from '../src/content/video-registry';

describe('VideoRegistry', () => {
  let registry: VideoRegistry;
  let container: HTMLElement;
  let video: HTMLVideoElement;

  beforeEach(() => {
    registry = new VideoRegistry();
    container = document.createElement('div');
    container.id = 'player-container';
    container.style.position = 'relative';
    container.style.width = '1920px';
    container.style.height = '1200px';

    video = document.createElement('video');
    video.style.transform = 'matrix(1, 0, 0, 1, 0, 0)';
    video.style.objectFit = 'contain';
    video.style.zIndex = '5';

    container.appendChild(video);
    document.body.appendChild(container);
  });

  afterEach(() => {
    registry.cleanup();
    if (container.parentElement) {
      container.parentElement.removeChild(container);
    }
  });

  it('registers a video and records original inline styles faithfully', () => {
    const entry = registry.register(video, container);

    expect(entry.video).toBe(video);
    expect(entry.container).toBe(container);
    expect(entry.originalInlineStyles.get('transform')).toBe('matrix(1, 0, 0, 1, 0, 0)');
    expect(entry.originalInlineStyles.get('object-fit')).toBe('contain');
    expect(entry.originalInlineStyles.get('z-index')).toBe('5');
  });

  it('restores exact original styles when restoreOriginalState is called', () => {
    registry.register(video, container);

    // Simulate aggressive extension modification
    video.style.transform = 'scale(1.1111, 1.1111)';
    video.style.objectFit = 'fill';
    video.classList.add('framefill-video-managed', 'framefill-mode-smart-fill');

    container.style.overflow = 'hidden';

    // Restore
    registry.restoreOriginalState(video);

    expect(video.style.transform).toBe('matrix(1, 0, 0, 1, 0, 0)');
    expect(video.style.objectFit).toBe('contain');
    expect(video.classList.contains('framefill-video-managed')).toBe(false);
    expect(video.classList.contains('framefill-mode-smart-fill')).toBe(false);
    expect(container.style.overflow).toBe('');
  });

  it('handles multiple videos and resolves active video', () => {
    const video2 = document.createElement('video');
    container.appendChild(video2);

    registry.register(video);
    registry.register(video2);

    expect(registry.getAll().length).toBe(2);

    registry.setActiveVideo(video2);
    expect(registry.getActiveVideo()).toBe(video2);

    registry.unregister(video2);
    expect(registry.getAll().length).toBe(1);
    expect(registry.getActiveVideo()).toBe(video);
  });
});
