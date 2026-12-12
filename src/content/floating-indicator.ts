import { FrameFillMode } from '../shared/types';

export class FloatingIndicator {
  private containerEl: HTMLElement | null = null;
  private shadowRoot: ShadowRoot | null = null;
  private badgeEl: HTMLElement | null = null;
  private dismissTimer: ReturnType<typeof setTimeout> | null = null;
  private autoDismissMs = 2800;

  /**
   * Display a sleek, minimal indicator badge near the player
   */
  public show(
    _targetContainer: HTMLElement | null = null,
    mode: FrameFillMode,
    message?: string,
    onClick?: () => void
  ): void {
    this.ensureContainer();
    if (!this.badgeEl) return;

    if (this.dismissTimer) {
      clearTimeout(this.dismissTimer);
      this.dismissTimer = null;
    }

    const modeLabels: Record<FrameFillMode, string> = {
      'original': 'Original',
      'smart-fill': 'Smart Fill',
      'stretch': 'Stretch',
      'crop': 'Crop',
      'crop-detect': 'Trim Black Bars',
      'crop-detect-fit': 'Trim Bars (Keep Ratio)',
      'auto': 'Auto'
    };

    const displayText = message || `FrameFill ✓ ${modeLabels[mode] || mode}`;
    this.badgeEl.textContent = displayText;

    if (onClick) {
      this.badgeEl.onclick = (e) => {
        e.stopPropagation();
        onClick();
      };
    }

    this.badgeEl.classList.remove('hidden');
    this.badgeEl.classList.add('visible');

    this.dismissTimer = setTimeout(() => {
      this.hide();
    }, this.autoDismissMs);
  }

  /**
   * Hide the badge smoothly
   */
  public hide(): void {
    if (this.badgeEl) {
      this.badgeEl.classList.remove('visible');
      this.badgeEl.classList.add('hidden');
    }
    if (this.dismissTimer) {
      clearTimeout(this.dismissTimer);
      this.dismissTimer = null;
    }
  }

  private ensureContainer(): void {
    const mountTarget = (document.fullscreenElement as HTMLElement) || document.body || document.documentElement;
    if (!mountTarget) return;

    if (this.containerEl && this.containerEl.parentElement === mountTarget) {
      return;
    }

    this.destroy();

    this.containerEl = document.createElement('div');
    this.containerEl.className = 'framefill-indicator-host';
    this.containerEl.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      z-index: 2147483647;
      pointer-events: none;
      margin: 0;
      padding: 0;
      border: none;
      background: transparent;
    `;

    this.shadowRoot = this.containerEl.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      .badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 11px;
        background: rgba(18, 18, 20, 0.82);
        color: #f5f5f7;
        backdrop-filter: blur(16px);
        -webkit-backdrop-filter: blur(16px);
        border: 0.5px solid rgba(255, 255, 255, 0.18);
        border-radius: 9999px;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
        font-size: 11.5px;
        font-weight: 500;
        letter-spacing: -0.01em;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
        pointer-events: auto;
        cursor: pointer;
        opacity: 0;
        transform: translateY(-4px) scale(0.96);
        transition: opacity 0.22s cubic-bezier(0.16, 1, 0.3, 1), transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
        user-select: none;
      }
      .badge.visible {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
      .badge.hidden {
        opacity: 0;
        transform: translateY(-4px) scale(0.96);
        pointer-events: none;
      }
      .badge:hover {
        background: rgba(28, 28, 32, 0.92);
        border-color: rgba(255, 255, 255, 0.3);
      }
    `;

    this.badgeEl = document.createElement('div');
    this.badgeEl.className = 'badge hidden';

    this.shadowRoot.appendChild(style);
    this.shadowRoot.appendChild(this.badgeEl);

    mountTarget.appendChild(this.containerEl);
  }

  public destroy(): void {
    if (this.dismissTimer) {
      clearTimeout(this.dismissTimer);
      this.dismissTimer = null;
    }
    if (this.containerEl && this.containerEl.parentElement) {
      this.containerEl.parentElement.removeChild(this.containerEl);
    }
    this.containerEl = null;
    this.shadowRoot = null;
    this.badgeEl = null;
  }
}
