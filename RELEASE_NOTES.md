## FrameFill v1.0.0

Fill 16:10 laptop screens with 16:9 video — zero crop.

**Highlights**
- Fixed the black gap at the top of some videos in fullscreen (site style rewrites, static containers, fullscreen layout leaks).
- New **Trim Black Bars** (`6`) and **Trim Bars, Keep Ratio** (`7`) modes for baked-in letterbox/pillarbox bars.
- Lightweight: lazy boot (no cost on pages without video), no idle polling, leak-free observers.
- Hardened: message/sender validation, validated storage, strict CSP, no network, `storage` permission only.

**Install (Chrome / Edge / Brave 104+)**
1. Download `framefill-v1.0.0.zip` below and unzip it.
2. Open `chrome://extensions`, enable *Developer mode*, click *Load unpacked*, choose the unzipped folder.

**Verify your download**
- `sha256sum -c framefill-v1.0.0.zip.sha256`
- `gh attestation verify framefill-v1.0.0.zip --repo thelokeshsain/framefill-chrome-extension`
