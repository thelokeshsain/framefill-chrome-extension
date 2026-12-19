import { FrameFillMode } from '../shared/types';

export interface PlayerControlActions {
  onSelectMode: (mode: FrameFillMode) => void;
  onToggleEnabled: () => void;
}

const MODES: ReadonlyArray<{ mode: FrameFillMode; label: string; key: string }> = [
  { mode: 'original', label: 'Original', key: '1' },
  { mode: 'smart-fill', label: 'Smart Fill', key: '2' },
  { mode: 'stretch', label: 'Stretch', key: '3' },
  { mode: 'crop', label: 'Crop', key: '4' },
  { mode: 'auto', label: 'Auto', key: '5' },
  { mode: 'crop-detect', label: 'Trim Black Bars', key: '6' },
  { mode: 'crop-detect-fit', label: 'Trim Bars (Keep Ratio)', key: '7' }
];

const HIDE_DELAY_MS = 2600;
const STOP_EVENTS = ['click', 'dblclick', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'keydown', 'keyup', 'contextmenu', 'wheel'] as const;

/**
 * Small on-player control (shadow DOM) to switch FrameFill modes without opening the popup.
 * One host element for the whole page, created lazily, repositioned only while visible.
 */
export class PlayerControl {
  private host: HTMLElement | null = null;
  private button: HTMLButtonElement | null = null;
  private menu: HTMLElement | null = null;
  private visible = false;
  private menuOpen = false;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private raf = 0;
  private target: HTMLVideoElement | null = null;
  private mode: FrameFillMode = 'smart-fill';
  private enabled = true;

  constructor(private actions: PlayerControlActions) {}

  /** Call on pointer movement over the page; cheap no-op when nothing to show */
  public pointerMoved(video: HTMLVideoElement | null, x: number, y: number): void {
    if (!video) return this.hideSoon();
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      if (!video.isConnected) return this.hide();
      const r = video.getBoundingClientRect();
      const inside = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      if (inside) this.show(video);
      else if (!this.menuOpen) this.hideSoon();
    });
  }

  public setState(mode: FrameFillMode, enabled: boolean): void {
    this.mode = mode;
    this.enabled = enabled;
    if (this.host) this.render();
  }

  private ensure(): void {
    const mount = (document.fullscreenElement as HTMLElement | null) || document.body || document.documentElement;
    if (!mount) return;
    if (this.host && this.host.parentElement === mount) return;
    this.removeHost();

    const host = document.createElement('div');
    host.className = 'framefill-player-control';
    host.style.cssText = 'all:initial;position:fixed;top:0;left:0;z-index:2147483647;display:none;';
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `
      :host{all:initial}
      *{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
      .wrap{position:relative;display:flex;flex-direction:column;align-items:flex-end;gap:6px}
      button{all:unset;cursor:pointer;box-sizing:border-box}
      .pill{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:9999px;
        background:rgba(18,18,20,.82);color:#f5f5f7;font-size:12px;font-weight:600;
        border:.5px solid rgba(255,255,255,.2);box-shadow:0 4px 14px rgba(0,0,0,.35);
        backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
      .pill:hover,.pill:focus-visible{background:rgba(32,32,36,.95);outline:2px solid #4da3ff;outline-offset:1px}
      .dot{width:7px;height:7px;border-radius:50%;background:#30d158}
      .off .dot{background:#8e8e93}
      .menu{min-width:200px;padding:6px;border-radius:12px;background:rgba(22,22,26,.96);color:#f5f5f7;
        border:.5px solid rgba(255,255,255,.18);box-shadow:0 10px 30px rgba(0,0,0,.5)}
      .item{display:flex;justify-content:space-between;gap:14px;padding:7px 10px;border-radius:8px;font-size:13px;width:100%}
      .item:hover,.item:focus-visible{background:rgba(255,255,255,.12);outline:none}
      .item[aria-checked="true"]{color:#4da3ff;font-weight:700}
      .key{opacity:.5;font-size:11px}
      .sep{height:1px;background:rgba(255,255,255,.14);margin:5px 4px}
      [hidden]{display:none!important}
    `;
    const wrap = document.createElement('div');
    wrap.className = 'wrap';
    const btn = document.createElement('button');
    btn.className = 'pill';
    btn.type = 'button';
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.addEventListener('click', () => this.toggleMenu());
    const menu = document.createElement('div');
    menu.className = 'menu';
    menu.setAttribute('role', 'menu');
    menu.hidden = true;
    wrap.append(btn, menu);
    root.append(style, wrap);

    // Keep clicks/keys inside the control from reaching the site's player (play/pause, seek...)
    for (const type of STOP_EVENTS) host.addEventListener(type, (e) => e.stopPropagation());
    host.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeMenu();
        btn.focus();
      }
    });
    host.addEventListener('pointerenter', () => this.cancelHide());

    this.host = host;
    this.button = btn;
    this.menu = menu;
    mount.appendChild(host);
    this.render();
  }

  private render(): void {
    if (!this.button || !this.menu) return;
    const current = MODES.find((m) => m.mode === this.mode);
    this.button.classList.toggle('off', !this.enabled);
    this.button.replaceChildren();
    const dot = document.createElement('span');
    dot.className = 'dot';
    this.button.append(dot, document.createTextNode(this.enabled ? `FrameFill · ${current?.label ?? this.mode}` : 'FrameFill · Off'));

    this.menu.replaceChildren();
    for (const m of MODES) {
      const item = document.createElement('button');
      item.className = 'item';
      item.setAttribute('role', 'menuitemradio');
      item.setAttribute('aria-checked', String(this.enabled && m.mode === this.mode));
      const l = document.createElement('span');
      l.textContent = m.label;
      const k = document.createElement('span');
      k.className = 'key';
      k.textContent = m.key;
      item.append(l, k);
      item.addEventListener('click', () => {
        this.actions.onSelectMode(m.mode);
        this.closeMenu();
      });
      this.menu.appendChild(item);
    }
    const sep = document.createElement('div');
    sep.className = 'sep';
    const toggle = document.createElement('button');
    toggle.className = 'item';
    toggle.setAttribute('role', 'menuitem');
    toggle.textContent = this.enabled ? 'Turn off on this site' : 'Turn on for this site';
    toggle.addEventListener('click', () => {
      this.actions.onToggleEnabled();
      this.closeMenu();
    });
    this.menu.append(sep, toggle);
  }

  private show(video: HTMLVideoElement): void {
    this.ensure();
    if (!this.host) return;
    this.target = video;
    this.cancelHide();
    this.host.style.display = 'block';
    this.visible = true;
    this.position();
    this.hideSoon();
  }

  private position(): void {
    if (!this.host || !this.target) return;
    const r = this.target.getBoundingClientRect();
    const hostW = this.host.offsetWidth || 190;
    const left = Math.max(8, Math.min(window.innerWidth - hostW - 8, r.right - hostW - 12));
    const top = Math.max(8, Math.min(window.innerHeight - 40, r.top + 12));
    this.host.style.left = `${Math.round(left)}px`;
    this.host.style.top = `${Math.round(top)}px`;
  }

  private toggleMenu(): void {
    if (!this.menu || !this.button) return;
    this.menuOpen = !this.menuOpen;
    this.menu.hidden = !this.menuOpen;
    this.button.setAttribute('aria-expanded', String(this.menuOpen));
    if (this.menuOpen) {
      this.cancelHide();
      document.addEventListener('pointerdown', this.onOutside, true);
      (this.menu.querySelector('[aria-checked="true"]') as HTMLElement | null ?? (this.menu.firstElementChild as HTMLElement | null))?.focus();
    } else {
      document.removeEventListener('pointerdown', this.onOutside, true);
      this.hideSoon();
    }
    this.position();
  }

  private closeMenu(): void {
    if (this.menuOpen) this.toggleMenu();
  }

  private onOutside = (e: Event): void => {
    if (this.host && !e.composedPath().includes(this.host)) this.closeMenu();
  };

  private cancelHide(): void {
    if (this.hideTimer) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }

  private hideSoon(): void {
    if (!this.visible || this.menuOpen) return;
    this.cancelHide();
    this.hideTimer = setTimeout(() => this.hide(), HIDE_DELAY_MS);
  }

  public hide(): void {
    this.cancelHide();
    if (this.menuOpen) this.closeMenu();
    if (this.host) this.host.style.display = 'none';
    this.visible = false;
  }

  private removeHost(): void {
    document.removeEventListener('pointerdown', this.onOutside, true);
    this.host?.remove();
    this.host = this.button = this.menu = null;
    this.menuOpen = false;
    this.visible = false;
  }

  public destroy(): void {
    this.cancelHide();
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.removeHost();
    this.target = null;
  }
}
