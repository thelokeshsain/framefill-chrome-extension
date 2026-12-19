# FrameFill: remove black bars on 16:10 laptop screens

> **Fill the frame. Keep the content.**

[![Latest release](https://img.shields.io/github/v/release/thelokeshsain/framefill-chrome-extension)](https://github.com/thelokeshsain/framefill-chrome-extension/releases/latest)
[![CI](https://github.com/thelokeshsain/framefill-chrome-extension/actions/workflows/ci.yml/badge.svg)](https://github.com/thelokeshsain/framefill-chrome-extension/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-blue)
![Permissions](https://img.shields.io/badge/permissions-storage%20only-brightgreen)

**FrameFill is a free, open-source Chrome extension that removes the black bars (letterboxing) from fullscreen video on 16:10 laptop displays** such as MacBook Air/Pro, Dell XPS, Lenovo ThinkPad and ASUS Vivobook. It fills the screen with 16:9 video without cropping, and can trim black bars that are baked into the video file. Works in Chrome, Edge, Brave and other Chromium browsers (104+). No tracking, no network requests.

**[Website](https://thelokeshsain.github.io/framefill-chrome-extension/)** · **[Download latest release](https://github.com/thelokeshsain/framefill-chrome-extension/releases/latest)** · [Privacy](PRIVACY.md) · [Security](SECURITY.md)

If it saves you from black bars, a star helps other people find it.

![FrameFill before and after on a 16:10 screen: black bars at the top and bottom disappear](docs/assets/before-after.gif)

*Real capture of the built extension in Edge at 1600x1000 (16:10) on a 16:9 clip. Smart Fill maps the whole frame onto the screen, so there is a slight vertical stretch instead of cropping.*

## In-player control
Move the mouse over any video (also in fullscreen) and a small **FrameFill** pill appears in the top-right corner. Click it to switch modes or turn FrameFill off for that site, without opening the extension. It hides after a moment, never steals clicks/keys from the site's own player, and can be disabled in Options.

## Quick install
1. Download `framefill-vX.Y.Z.zip` from the [latest release](https://github.com/thelokeshsain/framefill-chrome-extension/releases/latest) and unzip it.
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, choose the folder.
3. Open any video and press `Alt+Shift+F` to toggle, or `1`-`7` in fullscreen to switch modes.

## FAQ
**How do I remove the black bars at the top and bottom of videos on a 16:10 laptop?**  
Install FrameFill, open a video and use Smart Fill. It maps the full 16:9 frame onto the whole 16:10 screen so the bars disappear. It is a non-uniform scale, so there is a slight vertical stretch (about 11%) instead of cropping the sides.

**Does FrameFill crop my video?**  
Smart Fill and Stretch never crop the picture. The Crop mode does, if you prefer an undistorted cinematic fill.

**Why does fullscreen video have black bars on my MacBook, Dell XPS, ThinkPad or Vivobook?**  
These laptops use 16:10 (or 3:2) screens, while most video is 16:9. Players fit the video with object-fit: contain, which leaves bars. FrameFill changes how the video is fitted.

**How do I remove black bars that are part of the video file (baked-in letterbox)?**  
Use the Trim Black Bars mode (shortcut 6) or Trim Bars, Keep Ratio (shortcut 7). FrameFill detects the bars in the decoded frame and trims them with CSS object-view-box.

**Is FrameFill safe and private?**  
It requests only the storage permission, makes no network requests, has no analytics or remote code, and is open source under the MIT license. Releases ship with a SHA-256 checksum and a GitHub build attestation.

**Which browsers are supported?**  
Chrome, Edge, Brave and other Chromium browsers version 104 or newer.

**How do I install it?**  
Download the zip from the latest GitHub release, unzip it, open chrome://extensions, enable Developer mode and click Load unpacked.

**What are the keyboard shortcuts?**  
Alt+Shift+F toggles FrameFill. In fullscreen or on a player press 1 to 7 to switch modes: Original, Smart Fill, Stretch, Crop, Auto, Trim Black Bars, Trim Bars Keep Ratio.

---

## The Core Problem: 16:9 Video on 16:10 Displays

### User Scenario: ASUS Vivobook S 14
- **Screen:** 14.0-inch 16:10 aspect ratio display (native resolution: 1920 × 1200, 2560 × 1600, or 2880 × 1800).
- **Target Video:** Standard 16:9 video streams (1920 × 1080, 2560 × 1440, 3840 × 2160).
- **The Annoyance:** During normal and fullscreen playback, standard HTML5 video players fit 16:9 video into 16:10 containers using `object-fit: contain`. This leaves unsightly horizontal black bars at the top and bottom (letterboxing). Approximately 10% of the screen area is wasted.

### The Fundamental Mathematical Constraint
It is mathematically impossible to simultaneously:
1. Fill a 16:10 rectangle,
2. Display a 16:9 image,
3. Avoid cropping any edge pixels,
4. Avoid any geometric distortion, and
5. Generate zero new pixels.

$$\text{Aspect Ratio Mismatch} = \frac{16}{9} \approx 1.7778 \quad \text{vs} \quad \frac{16}{10} = 1.6000$$

Any tool claiming "lossless, uncropped, zero-distortion filling without AI generation" is violating geometry. Traditional fullscreen video extensions either:
- **Crop (object-fit: cover):** Cut off 10% of the left and right video content, frequently chopping off faces, cinematography framing, and horizontal details.
- **Aggressive Stretch:** Blindly warp both axes, breaking player controls and obscuring subtitles.

---

## How Smart Fill Solves the Problem

**Smart Fill** is FrameFill's flagship default mode:
- **Complete Content Preservation:** Preserves 100% of original source video pixels. Never crops top, bottom, left, or right edges.
- **Minimum Controlled Scaling:** Applies the exact mathematical minimum non-uniform vertical expansion factor:
  $$\text{Scale}_Y = \frac{\text{Source Aspect Ratio}}{\text{Target Aspect Ratio}} = \frac{1.7778}{1.6000} \approx 1.1111 \quad (+11.1\%)$$
- **Human Perception Optimization:** An 11.1% vertical expansion is nearly imperceptible in moving video (actors, scenery, dialogues) while completely removing distracting letterbox borders.
- **Subtitle Protection:** Detects subtitle tracks and overlays (`::cue`, WebVTT, YouTube captions, Netflix subtitles), counter-scaling them if necessary to prevent disproportionate stretching and ensuring they never get pushed off-screen.
- **Player Controls Unbroken:** Works with the video layer inside player containers rather than brute-forcing `position: fixed; top: 0; left: 0; width: 100vw; height: 100vh`, keeping YouTube, Netflix, and HTML5 controls, volume sliders, and seekbars fully functional.
- **Negligible Difference Auto-Bypass:** If video aspect ratio matches the target container within $\Delta < 0.015$, FrameFill automatically remains in native presentation.

---

## Supported Modes

| Mode | Key | Behavior | Crop Status | Best For |
| :--- | :---: | :--- | :---: | :--- |
| **Smart Fill** *(Default)* | `2` | Non-cropping minimal vertical scaling to fill 16:10 viewport. | **✓ 0% cropped** | Everyday 16:9 viewing on 16:10 screens |
| **Original** | `1` | Restores original website player styles and native aspect ratio. | **✓ 0% cropped** | Pure reference viewing |
| **Stretch** | `3` | Explicit full-frame non-uniform stretch across both dimensions. | **✓ 0% cropped** | Ultra-wide or non-standard video |
| **Crop** | `4` | Traditional cinematic zoom (`object-fit: cover`). | **⚠️ Edges cropped** | Movies where cropping horizontal edges is preferred |
| **Auto** | `5` | Automatically selects Smart Fill for 16:9 $\rightarrow$ 16:10, and Original for matching ratios. | **✓ 0% cropped** | Set-and-forget automation |

---

## Supported Players & Streaming Platforms

FrameFill includes semantic player adapters that detect containers without brittle CSS class dependencies:
- **YouTube** (`youtube.com/watch`, `/shorts`, embedded players, theater mode, fullscreen)
- **Netflix** (Desktop web player, custom timed-text subtitle layers)
- **Amazon Prime Video** (Web player SDK, bottom controls container)
- **Disney+ & JioHotstar** (BTM media player, Shaka text containers)
- **Vimeo**
- **Generic HTML5 Video Players** (Standard `<video>` elements, Video.js, Plyr, native embeds)

---

## Architecture

```
framefill/
├── manifest.json                     # Chrome Manifest V3
├── package.json
├── tsconfig.json
├── vite.config.ts
├── dist/                             # Production extension build
│   ├── manifest.json
│   ├── service-worker.js
│   ├── content.js
│   ├── content.css
│   ├── popup/
│   ├── options/
│   └── icons/
├── src/
│   ├── background/
│   │   └── service-worker.ts         # Lightweight MV3 service worker
│   ├── content/
│   │   ├── content.ts                # Main content controller
│   │   ├── video-detector.ts         # Event-driven Mutation & Resize observers
│   │   ├── video-registry.ts         # Style preservation & restoration registry
│   │   ├── transform-engine.ts       # Deterministic math engine
│   │   ├── player-detector.ts        # Adapters for YouTube, Netflix, Prime, etc.
│   │   ├── subtitle-manager.ts       # Subtitle & caption protection
│   │   ├── fullscreen-manager.ts     # Fullscreen & viewport tracking
│   │   ├── floating-indicator.ts     # Minimal Apple-style on-screen badge
│   │   ├── keyboard-manager.ts       # Hotkey & shortcut listeners
│   │   └── styles.css                # Hardware-accelerated CSS transforms
│   ├── popup/
│   │   ├── popup.html                # Apple-minimal popup UI
│   │   ├── popup.ts                  # Real-time video & screen metrics
│   │   └── popup.css
│   ├── options/
│   │   ├── options.html              # Per-site rule manager & settings
│   │   ├── options.ts
│   │   └── options.css
│   └── shared/
│       ├── types.ts                  # Strict TypeScript definitions
│       ├── constants.ts              # Standards, thresholds & classes
│       ├── storage.ts                # chrome.storage.local wrapper
│       ├── messaging.ts              # Typed message passing
│       └── aspect-ratio.ts           # Pure aspect ratio mathematics
└── tests/
    ├── aspect-ratio.test.ts          # Mathematical transform verification
    ├── video-registry.test.ts        # DOM style restoration tests
    ├── transform-engine.test.ts      # Engine lifecycle tests
    ├── player-adapters.test.ts       # Platform adapter tests
    ├── storage.test.ts               # Storage & normalization tests
    └── lifecycle-events.test.ts      # Fullscreen & subtitle tests
```

---

## Performance Guarantees

- **No Per-Frame JavaScript:** Zero `requestAnimationFrame` loops or `requestVideoFrameCallback` polling during active playback.
- **Hardware-Accelerated CSS:** Video scaling is achieved strictly via GPU compositor transformations (`transform: scale(...)` and `will-change: transform`).
- **< 1% CPU Overhead:** Detection is entirely event-driven via `MutationObserver` (childList) and debounced `ResizeObserver`.
- **Zero DOM Pollution:** When FrameFill is disabled, exact author inline styles and CSS classes are restored from `OriginalVideoState`.

---

## Privacy & Security

- **100% Local Execution:** Operates entirely within the browser.
- **Zero Network Requests:** Makes no HTTP/HTTPS requests to external servers.
- **No Analytics or Telemetry:** No tracking, usage metrics, or advertising.
- **No URL or History Harvesting:** Per-site settings store only the domain name (e.g. `youtube.com`) in `chrome.storage.local`.
- **Strict Content Security Policy:** Complies with Manifest V3 CSP; uses no `eval()` or dynamic external script loading.

---

## Keyboard Shortcuts

| Shortcut | Function | Context |
| :--- | :--- | :--- |
| `Alt + Shift + F` | Toggle FrameFill ON / OFF | Global browser shortcut |
| `1` | Switch to **Original** Mode | Video / fullscreen active |
| `2` | Switch to **Smart Fill** Mode | Video / fullscreen active |
| `3` | Switch to **Stretch** Mode | Video / fullscreen active |
| `4` | Switch to **Crop** Mode | Video / fullscreen active |
| `5` | Switch to **Auto** Mode | Video / fullscreen active |

*Note: Number keys are automatically suppressed when typing in input boxes, search fields, textareas, or editable elements.*

---

## Installation (Chrome Developer Mode)

1. Clone or download this repository.
2. Install dependencies and build the extension:
   ```bash
   npm install
   npm run build
   ```
3. Open Google Chrome (or any Chromium browser like Brave, Edge, Opera).
4. Navigate to `chrome://extensions/` in the URL address bar.
5. In the top-right corner, turn on **Developer mode**.
6. Click the **Load unpacked** button in the top-left corner.
7. Select the `dist/` directory located inside this project folder:
   ```
   d:\Projects\SmartScreen Chrome Extension\dist
   ```
8. The **FRAMEFILL** extension is now active! Pin it to your toolbar for instant access.

---

## Verification & Testing

To run the automated Vitest test suite:
```bash
npm run test
```

To run typechecking:
```bash
npm run typecheck
```

---

## Known Limitations

- **DRM-Protected Video Canvases:** Hardware-protected Widevine EME layers that bypass DOM rendering into separate hardware overlays cannot be altered with CSS transforms. Standard browser playback on YouTube, Netflix, Prime Video (browser standard tier) works smoothly.
- **Rotated / Portrait Videos in Landscape Players:** Extremely tall vertical videos (9:16) inside 16:9 containers will expand to touch vertical borders; use Original mode if pillarboxing is preferred for short-form clips.

---

## Future Roadmap: V2 AI & Content-Aware Expansion

While V1 strictly prioritizes lightweight, zero-latency non-cropping scaling, future V2 milestones can introduce optional experimental expansion modes:
- **`EDGE_EXTEND` (Edge Mirroring & Blur):** Generating dynamic blurred ambient borders extending from video perimeter pixels into letterbox bars.
- **`WebGPU Outpainting`:** Real-time edge synthesis using lightweight local ONNX/WebGPU models without sending frames over the network.
- **`AI_EXPAND`:** Zero-telemetry local inference for static scenes and cinematic letterbox reconstruction.

---

## Trim Black Bars modes (baked-in letterbox / pillarbox)

| Mode | Shortcut | Behaviour |
|---|---|---|
| Trim Black Bars | `6` | Detects bars inside the video frame and maps the real picture onto the full screen (non-uniform, zero crop of real content). |
| Trim Bars (Keep Ratio) | `7` | Same detection, then one uniform scale (no distortion, no crop). |

Bars are trimmed with CSS `object-view-box` (Chrome 104+), which is unaffected by the UA fullscreen `transform: none !important` rule. Detection samples a 192px canvas copy of the frame; protected / cross-origin video that cannot be read falls back to Smart Fill.

## Performance & resource design

- **Lazy bootstrap:** pages / iframes without a `<video>` only register 4 capture-phase media listeners. Observers, storage reads and UI are created when the first video appears.
- **No idle polling:** bar detection stops while the tab is hidden or the video is paused (resumes on `playing` / `visibilitychange`) and backs off 450ms → 2s → 8s.
- **Edge-scan detection:** a frame without bars costs ~4 line scans, not a full-frame pass.
- **Style writes are deduplicated and cached**; the layout is re-applied only when the site overwrites it (per-video `MutationObserver`, disconnected on restore).
- **No forced GPU layers:** identity `translate3d` / permanent `will-change` removed.
- **Zero-cost telemetry:** the long-task `PerformanceObserver` exists only when monitoring is enabled.
- **No leaks:** containers tracked in `WeakSet`s, observers/timers released on restore/destroy, scratch canvas freed when no video is tracked, SPA navigation uses the Navigation API (no `history` monkey-patching).
