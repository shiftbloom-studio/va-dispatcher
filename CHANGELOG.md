# Changelog

All notable changes to this project are listed here.

## Unreleased

### Security

- The API and the web app accept ML-DSA-65 (post-quantum) tokens from stem only. EdDSA is refused.

### Added

- Pilots have a logbook with block time, distance, airports and a map of the routes they flew.
- Dispatchers see the flights of the day on a map on the operations board, with aircraft where a simulator reports them.

## 0.3.0 - 2026-12-17

### Security

- Redirect targets are validated, and pattern checks run without regex backtracking.
- The web Worker caches settled values instead of pending promises.
- Dependency overrides for published advisories: cross-spawn 7.1.2 and ws 8.23.3.

### Added

- The API and the web app accept ML-DSA-65 (post-quantum) tokens from stem.
- Session tokens are kept in a Durable Object.

### Changed

- Relicensed under the MIT License.
- Hono 5.0.3, pnpm 12, Node 26.13; CI actions and dependencies updated to their latest versions.
- `robots.txt` allows AI training crawlers.
- Workers real-time issues are turned on.

### Fixed

- With several organisations in a token, the API picks the one that is a registered airline.
