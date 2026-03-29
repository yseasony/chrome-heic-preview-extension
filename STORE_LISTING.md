# Chrome Web Store Listing Draft

## Name

HEIC Live Preview

## Summary (EN)

Preview HEIC and HEIF photos directly inside authorized websites in Chrome.

## Description (EN)

HEIC Live Preview lets Chrome display remote HEIC and HEIF images inside web pages after you enable the extension for a site.

### Key features

- Preview HEIC and HEIF images directly in web pages
- Site-by-site permission model instead of global access
- Configurable output format: JPEG, WebP, or PNG
- Configurable preview quality: high, medium, or low
- Works with image tags, background images, and HEIC attachment hover previews
- Local caching to improve repeat preview performance

### How it works

When you enable the extension for a site, it detects remote HEIC and HEIF images, decodes them locally in the browser, and replaces them with a viewable preview format.

### Privacy

- Only runs on sites you explicitly enable
- Does not upload images to the developer's server
- Stores settings and preview cache locally in your browser

## Single Purpose

Preview remote HEIC and HEIF images directly inside authorized websites.

## Permission Justifications

### `scripting`

Injects the preview logic into sites the user explicitly enables.

### `tabs`

Reads the current active tab and updates the current page when the user enables or disables the extension.

### `storage`

Stores user preferences such as preview format, quality preset, and debug logging.

### `webRequest`

Inspects image response headers to detect HEIC and HEIF images that do not use a `.heic` or `.heif` file extension.

### Optional host permissions

The extension asks for site access only when the user enables HEIC preview for the current site.

## Store Assets Checklist

- 128x128 store icon
- At least one screenshot of the extension in use
- Privacy policy URL
- Support email: `yseasony@gmail.com`

## Summary (ZH-CN)

在 Chrome 中为已授权网站实时预览 HEIC 和 HEIF 图片。

## Description (ZH-CN)

HEIC Live Preview 可以让 Chrome 在网页中直接显示远程 HEIC 和 HEIF 图片。你只需要为当前站点启用一次权限，扩展就会在页面内识别图片并生成可查看的预览。

### 主要功能

- 在网页中直接预览 HEIC 和 HEIF 图片
- 仅按站点授权，不默认访问所有网站
- 支持输出为 JPEG、WebP 或 PNG
- 支持高、中、低三档缩略图质量
- 支持普通图片、背景图和 HEIC 附件悬浮预览
- 本地缓存预览结果，减少重复处理

### 工作方式

当你为某个站点启用扩展后，它会在该站点内检测远程 HEIC 和 HEIF 图片，在浏览器本地完成解码和预览转换，然后把网页中的原始图片替换为可显示的预览图。

### 隐私说明

- 只在你明确启用的站点工作
- 不把图片上传到开发者服务器
- 设置和预览缓存仅保存在本地浏览器中
