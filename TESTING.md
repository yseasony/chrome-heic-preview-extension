# Manual Testing

This repository includes a reusable regression fixture under [examples/manual-test-page.html](/Users/xigua/agent_dev/chrome_heic_extension/examples/manual-test-page.html).

## Test setup

1. Serve this repository over `http://` or `https://`.
2. Open the served `examples/manual-test-page.html`.
3. Load the extension from `chrome://extensions`.
4. Open the extension popup on the test page and click `启用此站点预览`.
5. Optionally turn on `开发调试日志`.

## Fixture coverage

- `img` HEIC preview replacement
- HEIC attachment hover preview
- Inline `background-image: url(...heic)` replacement
- Stylesheet-defined `background-image: url(...heic)` replacement

## Expected behavior

- The `IMG Preview` card should render a visible image instead of a broken image icon.
- Hovering `Hover this HEIC attachment` should open a preview card near the link.
- The `Inline Background` block should show the decoded image as its background.
- The `Computed Background` block should also show the decoded image as its background.

## Cache regression

1. Load the test page once and wait for all previews to appear.
2. Refresh the page.
3. With debug logging enabled, expect to see preview-cache hits in the extension logs on the second load.

## Performance regression

- On the test page, scrolling should not visibly freeze the tab.
- With debug logging enabled, background scan batches should be processed incrementally rather than as a single long synchronous burst.

## Sample asset source

The public HEIC sample files used by the fixture come from:

- https://github.com/dsoprea/heic-exif-samples
