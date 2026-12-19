import { FrameFillGlobalSettings } from './types';

export const APP_NAME = 'FRAMEFILL';
export const APP_TAGLINE = 'Fill the frame. Keep the content.';
export const APP_VERSION = '1.0.0';

export const STORAGE_KEYS = {
  GLOBAL_SETTINGS: 'framefill_global_settings',
  SITE_SETTINGS: 'framefill_site_settings'
} as const;

export const DEFAULT_GLOBAL_SETTINGS: FrameFillGlobalSettings = {
  enabled: true,
  defaultMode: 'smart-fill',
  showFloatingIndicator: true,
  showPlayerControl: true,
  autoEnableNewSites: true,
  developerMode: false,
  indicatorAutoDismissMs: 3000
};

export const VALID_MODES = [
  'original', 'smart-fill', 'stretch', 'crop', 'crop-detect', 'crop-detect-fit', 'auto'
] as const;

// Aspect ratio threshold where difference is negligible and original presentation should be kept
export const NEGLIGIBLE_ASPECT_DIFF_THRESHOLD = 0.015;

// Standard aspect ratios for detection and formatting
export const STANDARD_ASPECT_RATIOS = [
  { ratio: 16 / 9, label: '16:9', tolerance: 0.03 },
  { ratio: 16 / 10, label: '16:10', tolerance: 0.02 },
  { ratio: 4 / 3, label: '4:3', tolerance: 0.03 },
  { ratio: 21 / 9, label: '21:9', tolerance: 0.05 },
  { ratio: 18 / 9, label: '18:9', tolerance: 0.03 },
  { ratio: 19.5 / 9, label: '19.5:9', tolerance: 0.04 },
  { ratio: 1 / 1, label: '1:1', tolerance: 0.03 },
  { ratio: 9 / 16, label: '9:16', tolerance: 0.03 },
  { ratio: 2.39, label: '2.39:1', tolerance: 0.05 },
  { ratio: 2.35, label: '2.35:1', tolerance: 0.05 }
] as const;

export const CSS_CLASSES = {
  VIDEO_MANAGED: 'framefill-video-managed',
  SMART_FILL: 'framefill-mode-smart-fill',
  STRETCH: 'framefill-mode-stretch',
  CROP: 'framefill-mode-crop',
  ORIGINAL: 'framefill-mode-original',
  SUBTITLE_CONTAINER: 'framefill-subtitle-protected',
  FLOATING_BADGE: 'framefill-floating-badge',
  FLOATING_BADGE_VISIBLE: 'framefill-badge-visible',
  FLOATING_BADGE_HIDDEN: 'framefill-badge-hidden'
} as const;

export const SHORTCUTS = {
  TOGGLE: 'Alt+Shift+F',
  MODE_ORIGINAL: '1',
  MODE_SMART_FILL: '2',
  MODE_STRETCH: '3',
  MODE_CROP: '4',
  MODE_AUTO: '5',
  MODE_CROP_DETECT: '6',
  MODE_CROP_DETECT_FIT: '7',
  TOGGLE_KEY: 'f'
} as const;
