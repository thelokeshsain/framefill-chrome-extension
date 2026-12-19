import { describe, it, expect, vi, afterEach } from 'vitest';
import { PlayerControl } from '../src/content/player-control';

describe('PlayerControl', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  function setup() {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0) as unknown as number);
    const video = document.createElement('video');
    document.body.appendChild(video);
    video.getBoundingClientRect = () => ({ left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450, x: 0, y: 0, toJSON() {} }) as DOMRect;
    const actions = { onSelectMode: vi.fn(), onToggleEnabled: vi.fn() };
    return { video, actions, pc: new PlayerControl(actions) };
  }

  it('appears when the pointer is over the video, hides after idle, and is removed on destroy', () => {
    const { video, pc } = setup();
    pc.pointerMoved(video, 100, 100);
    vi.advanceTimersByTime(5);
    const host = document.querySelector('.framefill-player-control') as HTMLElement;
    expect(host).toBeTruthy();
    expect(host.style.display).toBe('block');
    vi.advanceTimersByTime(3000);
    expect(host.style.display).toBe('none');
    pc.destroy();
    expect(document.querySelector('.framefill-player-control')).toBeNull();
  });

  it('does not appear when the pointer is outside the video', () => {
    const { video, pc } = setup();
    pc.pointerMoved(video, 900, 900);
    vi.advanceTimersByTime(5);
    expect(document.querySelector('.framefill-player-control')).toBeNull();
    pc.destroy();
  });

  it('keeps click events from reaching the page player', () => {
    const { video, pc } = setup();
    pc.pointerMoved(video, 10, 10);
    vi.advanceTimersByTime(5);
    const host = document.querySelector('.framefill-player-control') as HTMLElement;
    const pageHandler = vi.fn();
    document.body.addEventListener('click', pageHandler);
    host.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(pageHandler).not.toHaveBeenCalled();
    pc.destroy();
  });
});
