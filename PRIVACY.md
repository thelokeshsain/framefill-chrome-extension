# Privacy

FrameFill collects **no data**. It makes **no network requests**, has no analytics, no accounts and no remote code.

- **Permissions:** only `storage` (your mode / per-site preferences, kept in `chrome.storage.local` on your device).
- **Page access:** the content script runs on http(s) pages solely to find `<video>` elements and adjust their CSS layout. It never reads page text, forms, cookies or credentials.
- **Black-bar detection:** a tiny downscaled copy of the current video frame is analysed in memory on a canvas to find bar edges. Pixels are never stored, sent or logged; unreadable (cross-origin / DRM) frames are skipped.
- **Nothing leaves your browser.**
