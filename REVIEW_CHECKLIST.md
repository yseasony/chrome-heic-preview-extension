# Chrome Web Store Review Checklist

## Likely review questions

- Why does the extension need `webRequest`?
- Does it process user images only locally?
- Does it request access to all websites?
- Does it upload image content anywhere?

## Current answers

- `webRequest` is used only to inspect image response headers for HEIC and HEIF detection.
- Image decoding and preview generation happen locally in the browser.
- Site access is requested only when the user enables the extension for the current site.
- The extension does not upload image content to a developer-controlled server.

## Remaining manual items before submission

- Host the privacy policy at a public URL
- Capture real screenshots in Chrome
- Verify the popup text and screenshots match the final UI
- Bump the version in [manifest.json](./manifest.json) before the first submission

## Suggested final self-check

- Test enable and disable flow on a real site
- Test one `.heic` URL without a file extension
- Test popup settings for JPEG, WebP, and PNG
- Confirm no debug logging is enabled in your release screenshots
- Upload [dist/heic-live-preview-webstore.zip](./dist/heic-live-preview-webstore.zip) to the dashboard
