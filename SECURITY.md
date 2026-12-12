# Security Policy

## Supported versions
Only the latest release receives fixes.

## Reporting a vulnerability
Please report privately via GitHub: **Security → Report a vulnerability** on this repository
(https://github.com/thelokeshsain/framefill-chrome-extension/security/advisories/new).
Do not open public issues for security problems. Expect an initial reply within 7 days.

## Hardening in this project
- Minimal permissions: `storage` only; no host permissions, no `tabs`, no `scripting`, no remote code, no network access.
- MV3 with an explicit strict extension-page CSP (`script-src 'self'; object-src 'none'`).
- Content script accepts messages only from this extension (`sender.id` check) with an allow-listed mode payload.
- Stored settings are re-validated on every read (type/allow-list); site map uses a null-prototype object.
- Synthetic (`isTrusted === false`) keyboard events from pages are ignored.
- No `innerHTML`, `eval`, or dynamic code; UI text is set with `textContent`.
- CI runs typecheck, tests, build and `npm audit`; GitHub Actions are pinned to commit SHAs with least-privilege tokens.
- Release zips are built in CI, shipped with a SHA-256 file and a GitHub build-provenance attestation
  (verify with `gh attestation verify framefill-vX.Y.Z.zip --repo thelokeshsain/framefill-chrome-extension`).
