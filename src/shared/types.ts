/**
 * Core type definitions for FRAMEFILL
 * Fill the frame. Keep the content.
 */

export type FrameFillMode = 'original' | 'smart-fill' | 'stretch' | 'crop' | 'crop-detect' | 'crop-detect-fit' | 'auto';

export interface OriginalVideoStyles {
  display: string;
  position: string;
  width: string;
  height: string;
  maxWidth: string;
  maxHeight: string;
  minWidth: string;
  minHeight: string;
  transform: string;
  transformOrigin: string;
  objectFit: string;
  objectPosition: string;
  aspectRatio: string;
  top: string;
  left: string;
  right: string;
  bottom: string;
  margin: string;
  zIndex: string;
}

export interface OriginalContainerStyles {
  overflow: string;
  position: string;
  width: string;
  height: string;
  maxWidth: string;
  maxHeight: string;
}

export interface OriginalVideoState {
  videoStyles: OriginalVideoStyles;
  containerStyles: OriginalContainerStyles;
  parent: HTMLElement | null;
  capturedAt: number;
}

export interface AspectRatioInfo {
  width: number;
  height: number;
  ratio: number;
  label: string;
  isStandard: boolean;
}

export interface VideoMetrics {
  videoWidth: number;
  videoHeight: number;
  containerWidth: number;
  containerHeight: number;
  sourceAspectRatio: number;
  targetAspectRatio: number;
  aspectDifference: number;
  sourceRatioLabel: string;
  targetRatioLabel: string;
}

export interface TransformResult {
  appliedMode: FrameFillMode;
  scaleX: number;
  scaleY: number;
  transform: string;
  objectFit: string;
  objectViewBox?: string;
  cssClasses: string[];
  metrics: VideoMetrics;
  isNegligibleDiff: boolean;
  statusMessage: string;
}

export interface FrameFillSiteConfig {
  enabled: boolean;
  mode: FrameFillMode;
  autoEnabled?: boolean;
  lastUpdated?: number;
}

export interface FrameFillGlobalSettings {
  enabled: boolean;
  defaultMode: FrameFillMode;
  showFloatingIndicator: boolean;
  showPlayerControl: boolean;
  autoEnableNewSites: boolean;
  developerMode: boolean;
  indicatorAutoDismissMs: number;
}

export interface SiteSettingsMap {
  [hostname: string]: FrameFillSiteConfig;
}

export interface StorageSchema {
  globalSettings: FrameFillGlobalSettings;
  siteSettings: SiteSettingsMap;
}

export interface VideoStatusReport {
  hasVideo: boolean;
  isPlaying: boolean;
  isFullscreen: boolean;
  currentMode: FrameFillMode;
  effectiveMode: FrameFillMode;
  enabled: boolean;
  metrics: VideoMetrics | null;
  statusMessage: string;
  hostname: string;
  adapterName: string;
}

export type ExtensionMessageType =
  | 'GET_STATUS'
  | 'STATUS_RESPONSE'
  | 'SET_MODE'
  | 'TOGGLE_ENABLED'
  | 'RESET_SITE'
  | 'SHORTCUT_TRIGGERED'
  | 'PING'
  | 'FRAMEFILL_UPDATE';

export interface ExtensionMessage<T = unknown> {
  type: ExtensionMessageType;
  payload?: T;
}
