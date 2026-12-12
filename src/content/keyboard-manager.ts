import { SHORTCUTS } from '../shared/constants';
import { FrameFillMode } from '../shared/types';

export interface KeyboardActions {
  onToggle: () => void;
  onSelectMode: (mode: FrameFillMode) => void;
}

export class KeyboardManager {
  private actions: KeyboardActions;
  private isEnabled = true;
  private boundHandler: (e: KeyboardEvent) => void;

  constructor(actions: KeyboardActions) {
    this.actions = actions;
    this.boundHandler = this.handleKeyDown.bind(this);
    this.init();
  }

  private init(): void {
    window.addEventListener('keydown', this.boundHandler, true);
  }

  private isInputElement(target: EventTarget | null): boolean {
    if (!target || !(target instanceof HTMLElement)) return false;
    const tagName = target.tagName.toLowerCase();
    if (['input', 'textarea', 'select'].includes(tagName)) return true;
    if (target.isContentEditable) return true;
    if (target.getAttribute('role') === 'textbox') return true;
    return false;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.isEnabled || !e.isTrusted) return; // page scripts can forge key events
    if (this.isInputElement(e.target)) return;

    // Check Alt + Shift + F
    if (e.altKey && e.shiftKey && (e.key === 'F' || e.key === 'f')) {
      e.preventDefault();
      e.stopPropagation();
      this.actions.onToggle();
      return;
    }

    // Number keys 1-5 (only when not holding Ctrl/Alt/Meta to avoid browser tab shortcuts)
    if (!e.ctrlKey && !e.altKey && !e.metaKey) {
      // In fullscreen or when video/player is active
      const hasFullscreen = !!document.fullscreenElement;
      const targetIsMedia =
        e.target instanceof HTMLVideoElement ||
        (e.target instanceof HTMLElement && (e.target.closest('.html5-video-player') || e.target.closest('[class*="player"]')));

      // When media is active or in fullscreen, allow direct 1-5 mode switching
      if (hasFullscreen || targetIsMedia) {
        switch (e.key) {
          case SHORTCUTS.MODE_ORIGINAL:
            e.preventDefault();
            this.actions.onSelectMode('original');
            return;
          case SHORTCUTS.MODE_SMART_FILL:
            e.preventDefault();
            this.actions.onSelectMode('smart-fill');
            return;
          case SHORTCUTS.MODE_STRETCH:
            e.preventDefault();
            this.actions.onSelectMode('stretch');
            return;
          case SHORTCUTS.MODE_CROP:
            e.preventDefault();
            this.actions.onSelectMode('crop');
            return;
          case SHORTCUTS.MODE_CROP_DETECT:
            e.preventDefault();
            this.actions.onSelectMode('crop-detect');
            return;
          case SHORTCUTS.MODE_CROP_DETECT_FIT:
            e.preventDefault();
            this.actions.onSelectMode('crop-detect-fit');
            return;
          case SHORTCUTS.MODE_AUTO:
            e.preventDefault();
            this.actions.onSelectMode('auto');
            return;
        }
      }
    }
  }

  public setEnabled(enabled: boolean): void {
    this.isEnabled = enabled;
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.boundHandler, true);
  }
}
