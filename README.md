# HEIC Live Preview

Chrome extension MVP skeleton for previewing remote `HEIC` and `HEIF` images directly inside web pages.

## What is implemented

- MV3 extension manifest
- Site-by-site runtime permission grant from the extension popup
- Dynamic content script registration after a site is granted
- Background fetch pipeline for remote image bytes
- Persistent decoded-preview cache stored in the extension service worker cache
- Content script that watches `img` elements and swaps matching HEIC URLs in-place
- Dedicated decoder worker entrypoint wired for `libheif-js`
- Basic loading and error states
- Popup that shows whether the current site is enabled
- Popup counters for current-page candidates, in-flight decodes, successful replacements, and errors
- Popup toggle for development debug logs

## Bundled decoder

This repository already vendors the browser wasm bundle from `libheif-js`:

- `vendor/libheif/libheif-bundle.js`
- `vendor/libheif/LICENSE.libheif-js.txt`

The decoder worker loads that bundle directly at runtime.

Upstream project:

- https://github.com/catdad-experiments/libheif-js

## Load the extension

1. Open `chrome://extensions`
2. Enable `Developer mode`
3. Click `Load unpacked`
4. Select this repository
5. Open a target site and click the extension icon
6. In the popup, click `启用此站点预览`

## Scope of this MVP

- Supports remote `img` URLs that end with `.heic` or `.heif`
- Supports images without a HEIC file suffix when the browser response headers expose `Content-Type: image/heic` or the image has already failed to decode and the extension retries it
- Fetches through the extension background context so cross-origin image URLs can be requested
- Replaces the original image with a generated PNG blob URL after decode
- Supports HEIC attachment-link hover preview
- Supports `background-image: url(...heic)` preview replacement when the final computed style resolves to a HEIC URL
- Includes a pinned `libheif-js@1.19.8` browser bundle

## Not implemented yet

- Additional performance tuning for very large pages with many background-image elements
