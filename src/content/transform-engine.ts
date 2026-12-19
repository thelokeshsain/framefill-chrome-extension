import { calculateVideoMetrics, computeTransform } from '../shared/aspect-ratio';
import { CSS_CLASSES, NEGLIGIBLE_ASPECT_DIFF_THRESHOLD } from '../shared/constants';
import { FrameFillMode, TransformResult, VideoMetrics } from '../shared/types';
import { BarDetector, BarInsets } from './bar-detector';
import { PerformanceMonitor } from './performance-monitor';
import { PlayerAdapter, PlayerDetector } from './player-detector';
import { SubtitleManager } from './subtitle-manager';
import { setStyleDeduplicated, VideoRegistry } from './video-registry';

export class TransformEngine {
  private registry: VideoRegistry;
  private subtitleManager: SubtitleManager;
  private barDetector = new BarDetector();
  public debugMode = false; // Production default: zero debug overhead

  constructor(registry: VideoRegistry, subtitleManager: SubtitleManager) {
    this.registry = registry;
    this.subtitleManager = subtitleManager;
  }

  /**
   * Determine intrinsic and target metrics deterministically using the true fullscreen/container coordinate space
   * PURE READ PHASE: No style writes or forced reflows
   */
  public calculate(video: HTMLVideoElement, container?: HTMLElement): VideoMetrics {
    const adapter = PlayerDetector.getAdapter(window.location.hostname, video);
    const targetContainer = container || adapter.getPlayerContainer(video);

    // Intrinsic video dimensions
    let vWidth = video.videoWidth;
    let vHeight = video.videoHeight;

    // Fallback if metadata is pending
    if (!vWidth || !vHeight) {
      vWidth = video.clientWidth || 1920;
      vHeight = video.clientHeight || 1080;
    }

    // Determine target dimensions:
    // In fullscreen, visual viewport establishes the authoritative coordinate space
    let cWidth = targetContainer.clientWidth;
    let cHeight = targetContainer.clientHeight;

    const fsEl = document.fullscreenElement;
    if (fsEl && (fsEl === video || fsEl.contains(video) || !cWidth || !cHeight)) {
      // Fullscreen: the viewport is the authoritative target, regardless of how
      // the site sized its inner player container.
      cWidth = window.innerWidth || cWidth;
      cHeight = window.innerHeight || cHeight;
    }

    // Fallback if container has zero dimension: use real screen, never a hardcoded size
    if (!cWidth || !cHeight) {
      cWidth = window.innerWidth || window.screen?.width || 1280;
      cHeight = window.innerHeight || window.screen?.height || 800;
    }

    return calculateVideoMetrics(vWidth, vHeight, cWidth, cHeight);
  }

  /**
   * Determine the most appropriate mode automatically
   */
  public getRecommendedMode(video: HTMLVideoElement, container?: HTMLElement): FrameFillMode {
    const metrics = this.calculate(video, container);

    if (metrics.aspectDifference < NEGLIGIBLE_ASPECT_DIFF_THRESHOLD) {
      return 'original';
    }

    return 'smart-fill';
  }

  /**
   * Enable a specific FrameFill mode on a video with guaranteed fullscreen geometry
   * WRITE PHASE: Deduplicated, cached, and compositor-friendly
   */
  public enable(video: HTMLVideoElement, mode: FrameFillMode): TransformResult {
    const startTime = performance.now();
    const adapter: PlayerAdapter = PlayerDetector.getAdapter(window.location.hostname, video);
    const playerContainer = adapter.getPlayerContainer(video);
    const entry = this.registry.register(video, playerContainer);
    entry.container = playerContainer;
    if (video.parentElement && video.parentElement !== playerContainer) {
      entry.wrapper = video.parentElement;
    }

    // Bar detection only runs while crop-detect is the active mode
    let barInsets: BarInsets | null | undefined;
    const isDetectMode = mode === 'crop-detect' || mode === 'crop-detect-fit';
    if (isDetectMode) {
      this.barDetector.start(video, () => {
        const e = this.registry.get(video);
        if (video.isConnected && e && e.currentMode === mode) this.enable(video, mode);
      });
      // undefined = still scanning, null = scanned but nothing (or unreadable) to trim
      barInsets = this.barDetector.getInsets(video) ?? (this.barDetector.isBlocked(video) ? null : undefined);
    } else {
      this.barDetector.stop(video);
    }
    const insetsKey = barInsets ? JSON.stringify(barInsets) : String(barInsets);

    // If original mode requested, completely restore native state
    if (mode === 'original') {
      this.restore(video);
      const metrics = this.calculate(video, entry.container);
      const originalResult = computeTransform('original', metrics);
      entry.currentMode = 'original';
      entry.appliedTransform = originalResult;
      entry.cachedGeometry = null;

      PerformanceMonitor.getInstance().recordTransformCalculation();
      PerformanceMonitor.getInstance().recordUpdateDuration(performance.now() - startTime);
      return originalResult;
    }

    // READ PHASE: calculate metrics
    const metrics = this.calculate(video, entry.container);

    // PERFORMANCE CACHE CHECK:
    // If dimensions, mode, and target container haven't changed, skip DOM writes completely
    if (
      entry.cachedGeometry &&
      entry.cachedGeometry.mode === mode &&
      Math.abs(entry.cachedGeometry.targetWidth - metrics.containerWidth) < 1 &&
      Math.abs(entry.cachedGeometry.targetHeight - metrics.containerHeight) < 1 &&
      entry.cachedGeometry.videoWidth === metrics.videoWidth &&
      entry.cachedGeometry.videoHeight === metrics.videoHeight &&
      entry.cachedGeometry.fullscreen === !!document.fullscreenElement &&
      entry.cachedGeometry.insetsKey === insetsKey &&
      entry.appliedTransform &&
      this.stylesIntact(video, entry)
    ) {
      // Steady-state playback: identical geometry, skip all DOM writes
      PerformanceMonitor.getInstance().recordUpdateDuration(performance.now() - startTime);
      return entry.appliedTransform;
    }

    PerformanceMonitor.getInstance().recordTransformCalculation();
    const transformResult = computeTransform(mode, metrics, barInsets);

    // WRITE PHASE: Apply styles only where values actually differ

    // 1. Establish Fullscreen Root / Player Container
    const fsElement = document.fullscreenElement;
    const isFs = !!fsElement;
    if (isFs) {
      setStyleDeduplicated(entry.container, 'overflow', 'hidden');
      if (entry.container !== fsElement) {
        setStyleDeduplicated(entry.container, 'width', '100%');
        setStyleDeduplicated(entry.container, 'height', '100%');
        entry.fullscreenForced = true;
      }
    } else if (entry.fullscreenForced) {
      // Left fullscreen: undo the forced container size so the page layout is not broken
      for (const prop of ['width', 'height', 'overflow'] as const) {
        const orig = entry.originalContainerInlineStyles.get(prop);
        if (orig) entry.container.style.setProperty(prop, orig);
        else entry.container.style.removeProperty(prop);
      }
      entry.fullscreenForced = false;
    }

    // Absolute children resolve against the nearest *positioned* ancestor. If the player
    // container is static, top:0 would resolve against some unrelated ancestor and leave a gap.
    // (Probed once per entry: getComputedStyle forces a style recalc, so never on the hot path.)
    if (!entry.positionProbed) {
      entry.positionProbed = true;
      if (entry.container !== document.body && !['relative', 'absolute', 'fixed', 'sticky'].includes(window.getComputedStyle(entry.container).position)) {
        setStyleDeduplicated(entry.container, 'position', 'relative');
      }
    }

    // 2. Prepare adapter-specific requirements
    if (adapter.prepareForTransform) {
      adapter.prepareForTransform(video, entry.container);
    }

    // 3. Establish Video Render Box (Intermediary wrapper between container and video)
    const wrapper = (video.parentElement && video.parentElement !== entry.container) ? video.parentElement : null;
    if (wrapper && this.wrapperNeedsFix(wrapper, entry.container)) {
      setStyleDeduplicated(wrapper, 'position', 'absolute');
      setStyleDeduplicated(wrapper, 'top', '0px');
      setStyleDeduplicated(wrapper, 'left', '0px');
      setStyleDeduplicated(wrapper, 'width', '100%');
      setStyleDeduplicated(wrapper, 'height', '100%');
      setStyleDeduplicated(wrapper, 'max-width', 'none');
      setStyleDeduplicated(wrapper, 'max-height', 'none');
      setStyleDeduplicated(wrapper, 'margin', '0px');
      setStyleDeduplicated(wrapper, 'padding', '0px');
      setStyleDeduplicated(wrapper, 'overflow', 'hidden');
      setStyleDeduplicated(wrapper, 'display', 'block');
    }

    // 4. Force Video Element to occupy the entire 100% x 100% rendering box
    setStyleDeduplicated(video, 'position', 'absolute');
    setStyleDeduplicated(video, 'top', '0px');
    setStyleDeduplicated(video, 'left', '0px');
    setStyleDeduplicated(video, 'right', '0px');
    setStyleDeduplicated(video, 'bottom', '0px');
    setStyleDeduplicated(video, 'width', '100%');
    setStyleDeduplicated(video, 'height', '100%');
    setStyleDeduplicated(video, 'max-width', 'none');
    setStyleDeduplicated(video, 'max-height', 'none');
    setStyleDeduplicated(video, 'min-width', '100%');
    setStyleDeduplicated(video, 'min-height', '100%');
    setStyleDeduplicated(video, 'margin', '0px');
    setStyleDeduplicated(video, 'padding', '0px');
    setStyleDeduplicated(video, 'transform-origin', 'center center');

    // 5. Apply Compositor-based Transformation across all modes
    if (!video.classList.contains(CSS_CLASSES.VIDEO_MANAGED)) {
      video.classList.add(CSS_CLASSES.VIDEO_MANAGED);
    }

    setStyleDeduplicated(video, 'object-fit', transformResult.objectFit);
    if (transformResult.objectViewBox) {
      setStyleDeduplicated(video, 'object-view-box', transformResult.objectViewBox);
    } else if (video.style.getPropertyValue('object-view-box')) {
      video.style.removeProperty('object-view-box');
    }

    if (transformResult.appliedMode === 'original' || transformResult.transform === 'none') {
      setStyleDeduplicated(video, 'transform', 'none');
      setStyleDeduplicated(video, 'will-change', 'auto');
    } else {
      setStyleDeduplicated(video, 'transform', transformResult.transform);
      setStyleDeduplicated(video, 'will-change', 'transform');
    }

    // 5b. Fullscreen: measure the real rendered box and correct any residual offset
    //     (transformed/odd ancestors, sites that offset the video box themselves)
    if (isFs && fsElement !== video) {
      this.correctFullscreenGeometry(wrapper || video, metrics.containerWidth, metrics.containerHeight);
    }

    // 6. Protect subtitles without distorting them
    this.subtitleManager.protectSubtitles(video, adapter, transformResult.scaleY);

    entry.currentMode = mode;
    entry.appliedTransform = transformResult;
    entry.cachedGeometry = {
      targetWidth: metrics.containerWidth,
      targetHeight: metrics.containerHeight,
      videoWidth: metrics.videoWidth,
      videoHeight: metrics.videoHeight,
      mode,
      fullscreen: isFs,
      insetsKey,
      transform: transformResult.transform,
      scaleX: transformResult.scaleX,
      scaleY: transformResult.scaleY
    };

    this.watchStyles(video, wrapper);

    const duration = performance.now() - startTime;
    PerformanceMonitor.getInstance().recordUpdateDuration(duration);

    if (this.debugMode) {
      this.logDebug(video, entry.container, metrics, mode, transformResult);
    }

    return transformResult;
  }

  /**
   * True if our !important layout declarations are still present on the video / render box.
   * Sites (YouTube etc.) rewrite inline top/left/width/height on resize or fullscreen toggle,
   * which silently drops our overrides while the container size stays identical.
   */
  private stylesIntact(video: HTMLVideoElement, entry: { wrapper: HTMLElement | null }): boolean {
    const important = (el: HTMLElement, props: string[]) =>
      props.every((p) => el.style.getPropertyPriority(p) === 'important' && el.style.getPropertyValue(p) !== '');
    if (!important(video, ['position', 'top', 'left', 'width', 'height', 'object-fit'])) return false;
    const wrapper = video.parentElement && video.parentElement === entry.wrapper ? entry.wrapper : null;
    return !wrapper || important(wrapper, ['position', 'top', 'left', 'width', 'height']);
  }

  /** A wrapper that already fills its container is the site's own layout: leave it alone */
  private wrapperNeedsFix(wrapper: HTMLElement, container: HTMLElement): boolean {
    if (wrapper.style.getPropertyPriority('position') === 'important') return true; // already ours
    const w = wrapper.getBoundingClientRect();
    const c = container.getBoundingClientRect();
    if (!w.width && !w.height && !c.width && !c.height) return true; // not laid out (tests)
    return Math.abs(w.width - c.width) > 1 || Math.abs(w.height - c.height) > 1 ||
      Math.abs(w.left - c.left) > 1 || Math.abs(w.top - c.top) > 1;
  }

  private correctFullscreenGeometry(box: HTMLElement, targetW: number, targetH: number): void {
    const r = box.getBoundingClientRect();
    if (!r.width && !r.height) return; // not laid out (e.g. detached / test env)
    const ok = (rect: DOMRect) =>
      Math.abs(rect.left) < 1 && Math.abs(rect.top) < 1 &&
      Math.abs(rect.width - targetW) < 1 && Math.abs(rect.height - targetH) < 1;
    if (ok(r)) return;

    setStyleDeduplicated(box, 'position', 'fixed');
    setStyleDeduplicated(box, 'top', '0px');
    setStyleDeduplicated(box, 'left', '0px');
    setStyleDeduplicated(box, 'width', `${targetW}px`);
    setStyleDeduplicated(box, 'height', `${targetH}px`);
    setStyleDeduplicated(box, 'min-width', `${targetW}px`);
    setStyleDeduplicated(box, 'min-height', `${targetH}px`);

    const r2 = box.getBoundingClientRect();
    if (Math.abs(r2.left) >= 1 || Math.abs(r2.top) >= 1) {
      // A transformed ancestor re-bases fixed positioning: compensate numerically
      setStyleDeduplicated(box, 'top', `${-r2.top}px`);
      setStyleDeduplicated(box, 'left', `${-r2.left}px`);
    }
  }

  private styleObservers: Map<HTMLVideoElement, MutationObserver> = new Map();
  private reapplyQueued: WeakSet<HTMLVideoElement> = new WeakSet();

  /**
   * Re-assert our layout if the site's own script rewrites the inline style later.
   * One observer per managed video; disconnected as soon as the video is restored.
   */
  private watchStyles(video: HTMLVideoElement, wrapper: HTMLElement | null): void {
    if (typeof MutationObserver === 'undefined' || this.styleObservers.has(video)) return;
    const observer = new MutationObserver(() => {
      if (this.reapplyQueued.has(video)) return;
      const e = this.registry.get(video);
      if (!e || e.currentMode === 'original') return;
      this.reapplyQueued.add(video);
      const run = () => {
        this.reapplyQueued.delete(video);
        const cur = this.registry.get(video);
        if (video.isConnected && cur && cur.currentMode !== 'original') this.enable(video, cur.currentMode);
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
      else setTimeout(run, 16);
    });
    const opts = { attributes: true, attributeFilter: ['style'] };
    observer.observe(video, opts);
    if (wrapper) observer.observe(wrapper, opts);
    this.styleObservers.set(video, observer);
  }

  private unwatchStyles(video: HTMLVideoElement): void {
    const o = this.styleObservers.get(video);
    if (o) {
      o.disconnect();
      this.styleObservers.delete(video);
    }
  }

  /**
   * Update transform for active video when container or video dimensions change
   */
  public update(video: HTMLVideoElement): TransformResult | null {
    const entry = this.registry.get(video);
    if (!entry || entry.currentMode === 'original') {
      return null;
    }

    return this.enable(video, entry.currentMode);
  }

  /**
   * Disable FrameFill on a video and restore its original presentation
   */
  public disable(video: HTMLVideoElement): void {
    this.restore(video);
  }

  /**
   * Restore video and player environment faithfully to original state
   */
  public restore(video: HTMLVideoElement): void {
    this.barDetector.stop(video);
    this.unwatchStyles(video);
    const adapter = PlayerDetector.getAdapter(window.location.hostname, video);
    const entry = this.registry.get(video);

    if (entry && adapter.restore) {
      adapter.restore(video, entry.container);
    }

    this.subtitleManager.restoreSubtitles(video, adapter);
    this.registry.restoreOriginalState(video);
  }

  private logDebug(
    video: HTMLVideoElement,
    _container: HTMLElement,
    metrics: VideoMetrics,
    mode: FrameFillMode,
    result: TransformResult
  ): void {
    console.groupCollapsed(`[FRAMEFILL DEBUG] ${mode.toUpperCase()} applied`);
    console.log('video:', {
      videoWidth: video.videoWidth,
      videoHeight: video.videoHeight,
      clientWidth: video.clientWidth,
      clientHeight: video.clientHeight
    });
    console.log('metrics:', {
      sourceAspectRatio: metrics.sourceAspectRatio.toFixed(4),
      targetAspectRatio: metrics.targetAspectRatio.toFixed(4),
      sourceRatioLabel: metrics.sourceRatioLabel,
      targetRatioLabel: metrics.targetRatioLabel
    });
    console.log('transformation:', {
      appliedMode: result.appliedMode,
      transform: result.transform,
      objectFit: result.objectFit
    });
    console.groupEnd();
  }
}
