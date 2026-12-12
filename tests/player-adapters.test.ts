import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  PlayerDetector,
  YouTubeAdapter
} from '../src/content/player-detector';

describe('Player Adapters', () => {
  let video: HTMLVideoElement;

  beforeEach(() => {
    video = document.createElement('video');
    document.body.appendChild(video);
  });

  afterEach(() => {
    if (video.parentElement) {
      video.parentElement.removeChild(video);
    }
  });

  it('selects YouTubeAdapter on youtube.com', () => {
    const adapter = PlayerDetector.getAdapter('www.youtube.com', video);
    expect(adapter.name).toBe('YouTube');
  });

  it('identifies YouTube controls and subtitle containers without altering them', () => {
    const ytpPlayer = document.createElement('div');
    ytpPlayer.className = 'html5-video-player';
    const captions = document.createElement('div');
    captions.className = 'ytp-caption-window-container';
    const controls = document.createElement('div');
    controls.className = 'ytp-chrome-bottom';

    ytpPlayer.appendChild(video);
    ytpPlayer.appendChild(captions);
    ytpPlayer.appendChild(controls);
    document.body.appendChild(ytpPlayer);

    expect(YouTubeAdapter.getPlayerContainer(video)).toBe(ytpPlayer);
    expect(YouTubeAdapter.getSubtitleContainer(video)).toBe(captions);
    expect(YouTubeAdapter.getControlsContainer(video)).toBe(controls);

    ytpPlayer.parentElement?.removeChild(ytpPlayer);
  });

  it('selects NetflixAdapter on netflix.com', () => {
    const adapter = PlayerDetector.getAdapter('netflix.com', video);
    expect(adapter.name).toBe('Netflix');
  });

  it('selects PrimeVideoAdapter on primevideo.com', () => {
    const adapter = PlayerDetector.getAdapter('www.primevideo.com', video);
    expect(adapter.name).toBe('Prime Video');
  });

  it('selects DisneyPlusAdapter on disneyplus.com', () => {
    const adapter = PlayerDetector.getAdapter('www.disneyplus.com', video);
    expect(adapter.name).toBe('Disney+ / Hotstar');
  });

  it('falls back to GenericHtml5Adapter on arbitrary website', () => {
    const adapter = PlayerDetector.getAdapter('example.org', video);
    expect(adapter.name).toBe('Generic HTML5');
  });
});
