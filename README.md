# HEIC Live Preview

`HEIC Live Preview` is a Chrome extension that previews remote `HEIC` and `HEIF` images directly inside web pages.

It is built for sites that serve Apple-originated photo files in HEIC format but do not provide browser-friendly previews.

## Features

- Preview remote `HEIC` and `HEIF` images inside normal web pages
- Enable access per site instead of requesting blanket access up front
- Choose preview output format: `JPEG`, `WebP`, or `PNG`
- Choose preview quality: `high`, `medium`, or `low`
- Replace regular image elements in place
- Preview HEIC attachment links on hover
- Preview HEIC background images
- Cache generated previews locally for faster repeat viewing

## How It Works

The extension detects HEIC and HEIF images on sites you explicitly authorize, fetches the original image through the extension background context, decodes it locally with `libheif-js`, and replaces the page image with a browser-displayable preview.

No developer-controlled server is used for image conversion.

## Install For Development

1. Open `chrome://extensions`
2. Turn on `Developer mode`
3. Click `Load unpacked`
4. Select this repository folder
5. Open a supported site
6. Click the extension icon and enable the current site

## Repository Layout

- [manifest.json](./manifest.json): extension manifest
- [src/content.js](./src/content.js): in-page detection and replacement logic
- [src/service_worker.js](./src/service_worker.js): network fetch, decode pipeline, cache, and site registration
- [src/popup/popup.html](./src/popup/popup.html): popup UI
- [vendor/libheif/libheif-bundle.js](./vendor/libheif/libheif-bundle.js): vendored decoder bundle

## Privacy

The extension only runs on sites the user enables.  
Settings and preview cache are stored locally in the browser.

See [PRIVACY_POLICY.md](./PRIVACY_POLICY.md).

## Current Status

This project is ready for Chrome Web Store packaging, but before public release you should still:

- publish the privacy policy at a public URL
- capture real store screenshots
- verify behavior on the real HEIC-heavy sites you care about

## License Notes

This repository vendors `libheif-js`. See [vendor/libheif/LICENSE.libheif-js.txt](./vendor/libheif/LICENSE.libheif-js.txt).
