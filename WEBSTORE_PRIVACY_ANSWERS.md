# Chrome Web Store Privacy Answers

Use the following text in the Chrome Web Store Privacy practices form.

## Single purpose

Preview remote HEIC and HEIF images directly inside websites that the user explicitly enables.

## Permission justifications

### `scripting`

Used to inject the HEIC preview logic into websites only after the user explicitly enables the extension for that site.

### `tabs`

Used to identify the active tab, show the current site in the popup, and refresh the current page state when the user enables or disables the extension.

### `storage`

Used to store local extension preferences such as preview format, preview quality, and debug logging.

### `webRequest`

Used to inspect image response headers so the extension can detect HEIC and HEIF images even when the image URL does not end with `.heic` or `.heif`.

### Optional host permissions

Used only for sites that the user explicitly authorizes. The extension does not request blanket site access at install time.

## Data usage answers

### Does the extension collect or transmit user data to the developer or third parties?

No.

### What user data does the extension process locally?

- Current site URL for the active tab
- HEIC or HEIF image URLs on authorized pages
- Image binary data needed to generate previews
- Local settings such as preview format and quality

### Why is the data processed?

Only to provide in-page HEIC and HEIF preview functionality.

### Is the data sold or used for advertising?

No.

