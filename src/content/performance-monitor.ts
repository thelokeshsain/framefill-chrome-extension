export interface ObserverCallbackDetail {
  element: string;
  observerType: 'MutationObserver' | 'ResizeObserver' | 'IntersectionObserver';
  width?: number;
  height?: number;
  previousWidth?: number;
  previousHeight?: number;
  reason: string;
  timestamp: number;
}

export interface LongTaskRecord {
  duration: number;
  source: string;
  name: string;
  timestamp: number;
}

export interface PerformanceStats {
  observerCallbacks: number;
  mutationObserverCallbacks: number;
  resizeObserverCallbacks: number;
  intersectionObserverCallbacks: number;
  videoDiscoveries: number;
  transformCalculations: number;
  styleWrites: number;
  skippedStyleWrites: number;
  fullscreenUpdates: number;
  resizeBatches: number;
  mutationBatches: number;
  averageUpdateDurationMs: number;
  worstUpdateDurationMs: number;
  longTasksDetected: number;
  frameFillLongTasks: number;
  externalLongTasks: number;
  recentObserverEvents: ObserverCallbackDetail[];
  longTaskDetails: LongTaskRecord[];
}

export class PerformanceMonitor {
  private static instance: PerformanceMonitor | null = null;
  private enabled = false;
  /** Enabling starts the (otherwise absent) long-task observer; disabling tears it down. */
  public get isEnabled(): boolean {
    return this.enabled;
  }
  public set isEnabled(value: boolean) {
    this.enabled = value;
    if (value) this.initLongTaskObserver();
    else this.stopLongTaskObserver();
  }
  public isExecutingFrameFill = false;

  private stats: PerformanceStats = {
    observerCallbacks: 0,
    mutationObserverCallbacks: 0,
    resizeObserverCallbacks: 0,
    intersectionObserverCallbacks: 0,
    videoDiscoveries: 0,
    transformCalculations: 0,
    styleWrites: 0,
    skippedStyleWrites: 0,
    fullscreenUpdates: 0,
    resizeBatches: 0,
    mutationBatches: 0,
    averageUpdateDurationMs: 0,
    worstUpdateDurationMs: 0,
    longTasksDetected: 0,
    frameFillLongTasks: 0,
    externalLongTasks: 0,
    recentObserverEvents: [],
    longTaskDetails: []
  };

  private durationCount = 0;
  private durationSum = 0;
  private longTaskObserver: PerformanceObserver | null = null;

  public static getInstance(): PerformanceMonitor {
    if (!PerformanceMonitor.instance) {
      PerformanceMonitor.instance = new PerformanceMonitor();
    }
    return PerformanceMonitor.instance;
  }

  public static recordFullscreen(): void {
    PerformanceMonitor.getInstance().recordFullscreenUpdate();
  }

  public static recordObserverCallback(): void {
    PerformanceMonitor.getInstance().recordObserverCallback();
  }

  public static recordMutationObserverCallback(detail?: { element: string; reason: string }): void {
    PerformanceMonitor.getInstance().recordMutationObserverCallback(detail);
  }

  public static recordResizeObserverCallback(detail?: {
    element: string;
    width: number;
    height: number;
    prevWidth?: number;
    prevHeight?: number;
    reason: string;
  }): void {
    PerformanceMonitor.getInstance().recordResizeObserverCallback(detail);
  }

  public static recordVideoDiscovery(): void {
    PerformanceMonitor.getInstance().recordVideoDiscovery();
  }

  public static recordTransformCalculation(): void {
    PerformanceMonitor.getInstance().recordTransformCalculation();
  }

  public static recordStyleWrite(skipped = false): void {
    PerformanceMonitor.getInstance().recordStyleWrite(skipped);
  }

  public static recordResizeBatch(): void {
    PerformanceMonitor.getInstance().recordResizeBatch();
  }

  public static recordMutationBatch(): void {
    PerformanceMonitor.getInstance().recordMutationBatch();
  }

  public static recordUpdateDuration(durationMs: number): void {
    PerformanceMonitor.getInstance().recordUpdateDuration(durationMs);
  }

  private constructor() {
    // No observers are created until monitoring is explicitly enabled (zero idle overhead)
  }

  private stopLongTaskObserver(): void {
    if (this.longTaskObserver) {
      this.longTaskObserver.disconnect();
      this.longTaskObserver = null;
    }
  }

  private initLongTaskObserver(): void {
    if (this.longTaskObserver) return;
    if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
      try {
        this.longTaskObserver = new PerformanceObserver((list) => {
          if (!this.isEnabled) return;
          for (const entry of list.getEntries()) {
            if (entry.duration > 50) {
              this.stats.longTasksDetected++;
              const isFrameFill = this.isExecutingFrameFill;
              const source = isFrameFill
                ? 'FRAMEFILL (Active update)'
                : 'EXTERNAL (Browser Compositor / Video Decoder / Host Page)';

              if (isFrameFill) {
                this.stats.frameFillLongTasks++;
              } else {
                this.stats.externalLongTasks++;
              }

              if (this.stats.longTaskDetails.length < 50) {
                this.stats.longTaskDetails.push({
                  duration: entry.duration,
                  source,
                  name: entry.name,
                  timestamp: entry.startTime
                });
              }

              if (isFrameFill) {
                console.warn(`[FRAMEFILL] Internal long task detected: ${entry.duration.toFixed(2)}ms`);
              }
            }
          }
        });
        this.longTaskObserver.observe({ entryTypes: ['longtask'] });
      } catch {
        // Long task observer not available in this context
      }
    }
  }

  public recordObserverCallback(): void {
    if (this.isEnabled) this.stats.observerCallbacks++;
  }

  public recordMutationObserverCallback(detail?: { element: string; reason: string }): void {
    if (!this.isEnabled) return;
    this.stats.observerCallbacks++;
    this.stats.mutationObserverCallbacks++;
    if (detail && this.stats.recentObserverEvents.length < 50) {
      this.stats.recentObserverEvents.push({
        element: detail.element,
        observerType: 'MutationObserver',
        reason: detail.reason,
        timestamp: performance.now()
      });
    }
  }

  public recordResizeObserverCallback(detail?: {
    element: string;
    width: number;
    height: number;
    prevWidth?: number;
    prevHeight?: number;
    reason: string;
  }): void {
    if (!this.isEnabled) return;
    this.stats.observerCallbacks++;
    this.stats.resizeObserverCallbacks++;
    if (detail && this.stats.recentObserverEvents.length < 50) {
      this.stats.recentObserverEvents.push({
        element: detail.element,
        observerType: 'ResizeObserver',
        width: detail.width,
        height: detail.height,
        previousWidth: detail.prevWidth,
        previousHeight: detail.prevHeight,
        reason: detail.reason,
        timestamp: performance.now()
      });
    }
  }

  public recordIntersectionObserverCallback(): void {
    if (!this.isEnabled) return;
    this.stats.observerCallbacks++;
    this.stats.intersectionObserverCallbacks++;
  }

  public recordVideoDiscovery(): void {
    if (this.isEnabled) this.stats.videoDiscoveries++;
  }

  public recordTransformCalculation(): void {
    if (this.isEnabled) this.stats.transformCalculations++;
  }

  public recordStyleWrite(skipped = false): void {
    if (!this.isEnabled) return;
    if (skipped) {
      this.stats.skippedStyleWrites++;
    } else {
      this.stats.styleWrites++;
    }
  }

  public recordFullscreenUpdate(): void {
    if (this.isEnabled) this.stats.fullscreenUpdates++;
  }

  public recordResizeBatch(): void {
    if (this.isEnabled) this.stats.resizeBatches++;
  }

  public recordMutationBatch(): void {
    if (this.isEnabled) this.stats.mutationBatches++;
  }

  public recordUpdateDuration(durationMs: number): void {
    if (!this.isEnabled) return;
    this.durationCount++;
    this.durationSum += durationMs;
    if (durationMs > this.stats.worstUpdateDurationMs) {
      this.stats.worstUpdateDurationMs = durationMs;
    }
    this.stats.averageUpdateDurationMs = this.durationSum / this.durationCount;
  }

  public getStats(): Readonly<PerformanceStats> {
    return { ...this.stats };
  }

  public printReport(): void {
    if (!this.isEnabled) return;
    console.group('[FRAMEFILL PERFORMANCE AUDIT]');
    console.log(`Total Observer Callbacks: ${this.stats.observerCallbacks}`);
    console.log(`  - MutationObserver: ${this.stats.mutationObserverCallbacks}`);
    console.log(`  - ResizeObserver: ${this.stats.resizeObserverCallbacks}`);
    console.log(`  - IntersectionObserver: ${this.stats.intersectionObserverCallbacks}`);
    console.log(`Mutation Batches: ${this.stats.mutationBatches}`);
    console.log(`Resize Batches: ${this.stats.resizeBatches}`);
    console.log(`Videos Discovered: ${this.stats.videoDiscoveries}`);
    console.log(`Transform Calculations: ${this.stats.transformCalculations}`);
    console.log(`Style Writes: ${this.stats.styleWrites} (Deduplicated/Skipped: ${this.stats.skippedStyleWrites})`);
    console.log(`Fullscreen Updates: ${this.stats.fullscreenUpdates}`);
    console.log(`Average Update Duration: ${this.stats.averageUpdateDurationMs.toFixed(3)}ms`);
    console.log(`Worst Update Duration: ${this.stats.worstUpdateDurationMs.toFixed(3)}ms`);
    console.log(`Long Tasks Detected (>50ms): ${this.stats.longTasksDetected} (FrameFill: ${this.stats.frameFillLongTasks}, External: ${this.stats.externalLongTasks})`);
    console.groupEnd();
  }

  public reset(): void {
    this.stats = {
      observerCallbacks: 0,
      mutationObserverCallbacks: 0,
      resizeObserverCallbacks: 0,
      intersectionObserverCallbacks: 0,
      videoDiscoveries: 0,
      transformCalculations: 0,
      styleWrites: 0,
      skippedStyleWrites: 0,
      fullscreenUpdates: 0,
      resizeBatches: 0,
      mutationBatches: 0,
      averageUpdateDurationMs: 0,
      worstUpdateDurationMs: 0,
      longTasksDetected: 0,
      frameFillLongTasks: 0,
      externalLongTasks: 0,
      recentObserverEvents: [],
      longTaskDetails: []
    };
    this.durationCount = 0;
    this.durationSum = 0;
  }

  public destroy(): void {
    if (this.longTaskObserver) {
      this.longTaskObserver.disconnect();
      this.longTaskObserver = null;
    }
  }
}
