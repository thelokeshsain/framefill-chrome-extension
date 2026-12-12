/**
 * Baked-in black bar detection.
 * Samples the decoded video frame on a small canvas and finds the real picture rectangle.
 * Insets are fractions (0..1) of the frame that are bars on each side.
 */
export interface BarInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const ZERO_INSETS: BarInsets = { top: 0, right: 0, bottom: 0, left: 0 };

const DARK_LUMA = 28; // compressed "black" bars are rarely below 16 and rarely above ~24
const BLACK_LINE_RATIO = 0.985; // tolerate noise / a few bright pixels (logos) on a bar line
const MIN_INSET = 0.012; // below ~1.2% is noise / encoder edge, not a bar
const MIN_CONTENT = 0.3; // a frame whose picture is <30% in either axis is a dark/fade frame
const MIN_SAMPLES = 4; // never trim from fewer valid samples (dark intro scenes)

export function isZeroInsets(i: BarInsets | null | undefined): boolean {
  return !i || (i.top === 0 && i.right === 0 && i.bottom === 0 && i.left === 0);
}

/**
 * Pure analysis of one RGBA frame. Scans inward from each edge only until picture content is hit,
 * so a frame without bars costs ~4 line scans instead of a full-frame pass.
 */
export function detectBars(data: Uint8ClampedArray, w: number, h: number): BarInsets | null {
  if (w < 8 || h < 8 || data.length < w * h * 4) return null;

  const isDark = (i: number) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2] <= DARK_LUMA;
  const rowIsBar = (y: number) => {
    let dark = 0;
    const base = y * w * 4;
    for (let x = 0; x < w; x++) if (isDark(base + x * 4)) dark++;
    return dark / w >= BLACK_LINE_RATIO;
  };
  const colIsBar = (x: number) => {
    let dark = 0;
    for (let y = 0; y < h; y++) if (isDark((y * w + x) * 4)) dark++;
    return dark / h >= BLACK_LINE_RATIO;
  };

  let top = 0;
  while (top < h && rowIsBar(top)) top++;
  if (top >= h) return null; // entirely black frame: bail before any further scanning
  let bottom = h - 1;
  while (bottom > top && rowIsBar(bottom)) bottom--;
  let left = 0;
  while (left < w && colIsBar(left)) left++;
  if (left >= w) return null;
  let right = w - 1;
  while (right > left && colIsBar(right)) right--;

  if (top >= bottom || left >= right) return null;
  const contentH = (bottom - top + 1) / h;
  const contentW = (right - left + 1) / w;
  if (contentH < MIN_CONTENT || contentW < MIN_CONTENT) return null;

  const clean = (v: number) => (v < MIN_INSET ? 0 : v);
  return {
    top: clean(top / h),
    bottom: clean((h - 1 - bottom) / h),
    left: clean(left / w),
    right: clean((w - 1 - right) / w)
  };
}

interface Tracker {
  insets: BarInsets;
  samples: number;
  timer: ReturnType<typeof setTimeout> | null;
  blocked: boolean;
  lastKey: string;
  onChange: () => void;
  videoKey: string;
  idle: boolean;
  resume: () => void;
}

export class BarDetector {
  private trackers = new Map<HTMLVideoElement, Tracker>();
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;

  /** Current stable insets, or null while not enough evidence / nothing to trim */
  public getInsets(video: HTMLVideoElement): BarInsets | null {
    const t = this.trackers.get(video);
    if (!t || t.blocked || t.samples < MIN_SAMPLES || isZeroInsets(t.insets)) return null;
    return t.insets;
  }

  public isBlocked(video: HTMLVideoElement): boolean {
    return this.trackers.get(video)?.blocked === true;
  }

  public start(video: HTMLVideoElement, onChange: () => void): void {
    const existing = this.trackers.get(video);
    if (existing) {
      existing.onChange = onChange;
      return;
    }
    const t: Tracker = {
      insets: { top: 1, right: 1, bottom: 1, left: 1 },
      samples: 0,
      timer: null,
      blocked: false,
      lastKey: '',
      onChange,
      videoKey: this.videoKey(video),
      idle: false,
      resume: () => this.resume(video, t)
    };
    this.trackers.set(video, t);
    // Paused/hidden sampling is suspended; these wake it up again (no polling while idle)
    video.addEventListener('playing', t.resume, { passive: true });
    video.addEventListener('loadeddata', t.resume, { passive: true });
    if (this.trackers.size === 1) document.addEventListener('visibilitychange', this.onVisibility);
    this.schedule(video, t, 0);
  }

  public stop(video: HTMLVideoElement): void {
    const t = this.trackers.get(video);
    if (!t) return;
    if (t.timer) clearTimeout(t.timer);
    video.removeEventListener('playing', t.resume);
    video.removeEventListener('loadeddata', t.resume);
    this.trackers.delete(video);
    if (this.trackers.size === 0) {
      document.removeEventListener('visibilitychange', this.onVisibility);
      // Release the scratch bitmap/context instead of holding ~150KB for the page lifetime
      if (this.canvas) {
        this.canvas.width = 0;
        this.canvas.height = 0;
      }
      this.canvas = null;
      this.ctx = null;
    }
  }

  private onVisibility = (): void => {
    if (document.hidden) return;
    for (const [video, t] of this.trackers) this.resume(video, t);
  };

  private resume(video: HTMLVideoElement, t: Tracker): void {
    if (this.trackers.get(video) !== t || !t.idle || t.blocked) return;
    t.idle = false;
    this.schedule(video, t, 250);
  }

  private videoKey(v: HTMLVideoElement): string {
    return `${v.currentSrc}|${v.videoWidth}x${v.videoHeight}`;
  }

  private schedule(video: HTMLVideoElement, t: Tracker, delay: number): void {
    if (t.timer) clearTimeout(t.timer);
    t.timer = setTimeout(() => this.tick(video, t), delay);
  }

  private tick(video: HTMLVideoElement, t: Tracker): void {
    t.timer = null;
    if (this.trackers.get(video) !== t) return;
    if (!video.isConnected) return this.stop(video);

    // Hidden tab, or paused with enough evidence: nothing new to see, stop the timer entirely
    if (document.hidden || (video.paused && t.samples >= MIN_SAMPLES)) {
      t.idle = true;
      return;
    }

    // New stream / quality / episode: forget old evidence
    const key = this.videoKey(video);
    if (key !== t.videoKey) {
      t.videoKey = key;
      t.insets = { top: 1, right: 1, bottom: 1, left: 1 };
      t.samples = 0;
    }

    if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
      this.sample(video, t);
    }
    if (t.blocked) return;
    // Backoff: fast to converge, then very sparse (bars rarely change mid-video)
    this.schedule(video, t, t.samples < 12 ? 450 : t.samples < 40 ? 2000 : 8000);
  }

  private sample(video: HTMLVideoElement, t: Tracker): void {
    try {
      if (!this.canvas) {
        this.canvas = document.createElement('canvas');
        this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
      }
      if (!this.ctx || !this.canvas) {
        t.blocked = true;
        return;
      }
      const w = 192;
      const h = Math.max(16, Math.round((w * video.videoHeight) / video.videoWidth));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      this.ctx.drawImage(video, 0, 0, w, h);
      const frame = this.ctx.getImageData(0, 0, w, h); // throws if the frame is tainted (cross-origin)
      const found = detectBars(frame.data, w, h);
      if (!found) return; // fade / dark / DRM-black frame: ignore, keep evidence

      // Picture area is the UNION of all sampled frames => smallest insets win
      t.samples++;
      t.insets = {
        top: Math.min(t.insets.top, found.top),
        right: Math.min(t.insets.right, found.right),
        bottom: Math.min(t.insets.bottom, found.bottom),
        left: Math.min(t.insets.left, found.left)
      };
      const stable = this.getInsets(video);
      const k = stable ? [stable.top, stable.right, stable.bottom, stable.left].map((n) => n.toFixed(3)).join(',') : 'none';
      if (k !== t.lastKey) {
        t.lastKey = k;
        t.onChange();
      }
    } catch {
      t.blocked = true; // SecurityError: cross-origin / protected video cannot be read
      t.onChange();
    }
  }
}
