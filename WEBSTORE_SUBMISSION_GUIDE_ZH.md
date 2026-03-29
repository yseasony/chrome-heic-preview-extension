# Chrome Web Store 后台填写指南

以下内容按 Chrome Web Store Developer Dashboard 的常见提交流程整理。

## 1. 上传包

上传文件：

- [dist/heic-live-preview-webstore.zip](./dist/heic-live-preview-webstore.zip)

如果你改了代码重新提交，先更新 [manifest.json](./manifest.json) 里的版本号，再重新打包。

## 2. Store listing

### Name

`HEIC Live Preview`

### Summary

英文可用：

`Preview HEIC and HEIF photos directly inside authorized websites in Chrome.`

中文可用：

`在 Chrome 中为已授权网站实时预览 HEIC 和 HEIF 图片。`

### Description

英文建议：

`HEIC Live Preview lets Chrome display remote HEIC and HEIF images inside web pages after you enable the extension for a site. It supports site-by-site permissions, configurable output format, configurable preview quality, and local caching for faster repeat previews.`

中文建议：

`HEIC Live Preview 可以让 Chrome 在网页中直接显示远程 HEIC 和 HEIF 图片。你只需要为当前站点启用一次权限，扩展就会在页面内识别图片并生成可查看的预览。支持按站点授权、输出格式选择、质量档位选择以及本地缓存。`

### Category

建议选择：

- `Productivity`

### Language

如果你主要面向中文用户：

- 主语言选 `Chinese (Simplified)`

如果你想先走更稳妥的默认审核路径：

- 主语言选 `English`
- 同时把中文文案保留在你自己的项目文档里

### Screenshots

建议至少传 2 张：

1. 网页内成功预览 HEIC 图片的页面截图
2. popup 中的站点状态和转换设置截图

建议截图时：

- 关闭调试日志
- 使用干净页面
- 突出 HEIC 预览效果

## 3. Privacy practices

直接参考：

- [WEBSTORE_PRIVACY_ANSWERS.md](./WEBSTORE_PRIVACY_ANSWERS.md)
- [PRIVACY_POLICY.md](./PRIVACY_POLICY.md)

### Single purpose

填：

`Preview remote HEIC and HEIF images directly inside websites that the user explicitly enables.`

### Permissions

逐项解释可直接复制 [WEBSTORE_PRIVACY_ANSWERS.md](./WEBSTORE_PRIVACY_ANSWERS.md)。

### Privacy policy URL

这里必须填一个公开可访问的链接。  
先把 [PRIVACY_POLICY.md](./PRIVACY_POLICY.md) 发布到你自己的站点、GitHub Pages 或其他公开页面，再把 URL 填进去。

## 4. Distribution

首次提交建议：

- 先选 `Unlisted` 或小范围发布测试

确认审核和实际安装都没问题后，再改成公开发布。

## 5. 提交前最后检查

直接对照：

- [PUBLISHING.md](./PUBLISHING.md)

重点确认：

- 图标已显示正常
- 隐私政策链接可访问
- 截图和最终 UI 一致
- 当前 zip 是最新打包结果
- 版本号已更新
