# Publishing Checklist

## Before packaging

- Confirm the extension works on at least one real HEIC page
- Replace the placeholder contact section in [PRIVACY_POLICY.md](./PRIVACY_POLICY.md)
- Host the privacy policy at a public URL
- Capture Chrome Web Store screenshots from a real page
- Verify the icon files exist under `assets/icons/`
- Bump `manifest.json` version before each resubmission

## Package contents

Recommended submission contents:

- `manifest.json`
- `assets/`
- `src/`
- `vendor/`
- `README.md`
- `PRIVACY_POLICY.md` as source text for your hosted policy

Do not include:

- `.DS_Store`
- local notes
- temporary archives
- unrelated test artifacts

## Suggested submission flow

1. Zip the extension contents from the repository root.
2. Upload the zip in the Chrome Web Store Developer Dashboard.
3. Fill the store listing with your final title, summary, description, screenshots, and category.
4. Fill the Privacy practices section using [PRIVACY_POLICY.md](./PRIVACY_POLICY.md).
5. Review the permission explanations carefully before submitting.

## Manual items still required

- Public privacy policy URL
- Store screenshots
