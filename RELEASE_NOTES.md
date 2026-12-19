## FrameFill v1.0.1

**Fixes**
- Videos no longer get hidden on sites with nested player wrappers (e.g. `.player-band > .player-stage > .player`): the nearest player container is used and a wrapper is restyled only when it differs from its container.
- Hover-preview, hidden, tiny and decorative looping videos are left untouched (and restored if they were touched earlier).

**Install (Chrome / Edge / Brave 104+)**
1. Download `framefill-v1.0.1.zip` below and unzip it.
2. Open `chrome://extensions`, enable *Developer mode*, click *Load unpacked*, choose the unzipped folder.

**Verify your download**
- `sha256sum -c framefill-v1.0.1.zip.sha256`
- `gh attestation verify framefill-v1.0.1.zip --repo thelokeshsain/framefill-chrome-extension`
