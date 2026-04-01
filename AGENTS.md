# Repository Guidelines

## Project Structure & Module Organization

This repository is a Manifest V3 Chrome extension with no build step. `manifest.json` is the entry point. Core runtime logic lives in `src/service_worker.js`, page-side detection and replacement lives in `src/content.js` with styles in `src/content.css`, and the popup UI is under `src/popup/`. Static icons and store artwork live in `assets/`. `vendor/libheif/` contains the vendored `libheif-js` bundle and license text; treat it as third-party code. Manual regression fixtures are in `examples/`. Release archives are generated into `dist/` and should not be committed.

## Build, Test, and Development Commands

There is no `npm` or bundler workflow in this repo.

- `open chrome://extensions` and use **Load unpacked** on the repository root to run the extension locally.
- `sh scripts/package-webstore.sh` creates `dist/heic-live-preview-webstore.zip` for Chrome Web Store submission.
- `unzip -l dist/heic-live-preview-webstore.zip` is a quick check that only expected files were packaged.

## Coding Style & Naming Conventions

Match the existing plain JavaScript, HTML, and CSS style: 2-space indentation, semicolons, single-purpose helpers, and descriptive camelCase identifiers such as `previewSettings` or `refreshPageStats`. Use uppercase snake case for shared constants in background code, for example `PREVIEW_CACHE_LIMIT`. Keep popup copy and UI labels consistent with the current Chinese localization unless the change is explicitly broadening language support.

## Testing Guidelines

This project currently relies on manual testing. Use `examples/manual-test-page.html` and confirm the four covered scenarios still work: regular `img` replacement, hover previews for attachment links, inline background images, and stylesheet-driven background images. Also verify behavior on at least one real HEIC-serving site before release. When changing caching, permissions, or popup settings, re-test enable/disable flows from the extension action.

## Commit & Pull Request Guidelines

Follow the existing history: short, imperative commit subjects such as `Add popup quality selector` or `Clean up store packaging docs`. Keep PRs focused and include:

- a short summary of behavior changes
- manual test notes listing pages or fixtures used
- updated screenshots when popup UI or store assets change
- a manifest version bump for release-oriented PRs

## Release & Security Notes

Do not broaden permissions casually; this extension intentionally uses optional host permissions. Before any store submission, update `manifest.json` version, review `PUBLISHING.md`, and keep `.DS_Store`, temporary archives, and local notes out of the package.
