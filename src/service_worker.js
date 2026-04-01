const CONTENT_SCRIPT_ID_PREFIX = "heic-live-preview:";
const CONTENT_SCRIPT_FILES = ["src/content.js"];
const CONTENT_STYLE_FILES = ["src/content.css"];
const HEIC_HINT_TTL_MS = 5 * 60 * 1000;
const PREVIEW_CACHE_NAME = "heic-preview-cache-v1";
const PREVIEW_CACHE_LIMIT = 100;
const DEFAULT_PREVIEW_SETTINGS = {
  format: "jpeg",
  qualityPreset: "medium",
};
const PREVIEW_MIME_TYPES = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};
const PREVIEW_QUALITY_VALUES = {
  low: 0.55,
  medium: 0.75,
  high: 0.9,
};
const heicResponseHints = new Map();
let debugEnabled = false;
let decoderModulePromise = null;
let previewSettings = { ...DEFAULT_PREVIEW_SETTINGS };

try {
  importScripts(chrome.runtime.getURL("vendor/libheif/libheif-bundle.js"));
  if (typeof libheif !== "undefined" && typeof globalThis === "object") {
    globalThis.libheif = libheif;
  }
} catch (error) {
  console.warn("[heic-preview] failed to load libheif bundle in service worker", error);
}

chrome.runtime.onInstalled.addListener(() => {
  void syncRegisteredSites().catch(logServiceWorkerError);
});

chrome.runtime.onStartup.addListener(() => {
  void syncRegisteredSites().catch(logServiceWorkerError);
});

chrome.permissions.onRemoved.addListener(() => {
  void syncRegisteredSites().catch(logServiceWorkerError);
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") {
    return;
  }

  if ("debugEnabled" in changes) {
    debugEnabled = Boolean(changes.debugEnabled.newValue);
  }

  if ("previewFormat" in changes || "previewQualityPreset" in changes) {
    previewSettings = {
      format: normalizePreviewFormat(changes.previewFormat?.newValue ?? previewSettings.format),
      qualityPreset: normalizePreviewQualityPreset(
        changes.previewQualityPreset?.newValue ?? previewSettings.qualityPreset
      ),
    };
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleRuntimeMessage(message)
    .then((response) => sendResponse(response))
    .catch((error) => {
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        errorCode: error instanceof Error && error.code ? error.code : null,
      });
    });

  return true;
});

chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    const contentType = getContentType(details.responseHeaders);
    if (!contentType || !/image\/hei[cf]/i.test(contentType)) {
      return;
    }

    setHeicHint(details.url, contentType);
  },
  {
    urls: ["http://*/*", "https://*/*"],
    types: ["image"],
  },
  ["responseHeaders"]
);

void syncRegisteredSites().catch(logServiceWorkerError);
void loadLocalSettings().catch(logServiceWorkerError);

async function handleRuntimeMessage(message) {
  if (message?.type === "FETCH_IMAGE_BYTES" && typeof message.url === "string") {
    const payload = await fetchRemoteImage(message.url);
    return { ok: true, payload };
  }

  if (message?.type === "FETCH_AND_DECODE_HEIC" && typeof message.url === "string") {
    const fetched = await fetchRemoteImage(message.url);
    const payload = await decodeHeic(fetched.arrayBuffer, previewSettings);
    return { ok: true, payload };
  }

  if (message?.type === "GET_OR_CREATE_PREVIEW_DATA_URL" && typeof message.url === "string") {
    const previewRequest = normalizePreviewRequest(message);
    const cachedPreview = await getCachedPreview(message.url, previewSettings, previewRequest);
    if (cachedPreview) {
      return {
        ok: true,
        payload: {
          dataUrl: arrayBufferToDataUrl(
            cachedPreview.arrayBuffer,
            cachedPreview.contentType || "image/png"
          ),
          cacheHit: true,
        },
      };
    }

    const fetched = await fetchRemoteImage(message.url);
    const decoded = await decodeHeic(fetched.arrayBuffer, previewSettings, previewRequest);
    await storeCachedPreview(
      message.url,
      decoded.pngBuffer,
      decoded.contentType,
      previewSettings,
      previewRequest
    );

    return {
      ok: true,
      payload: {
        dataUrl: arrayBufferToDataUrl(decoded.pngBuffer, decoded.contentType || "image/png"),
        cacheHit: false,
      },
    };
  }

  if (message?.type === "LOOKUP_IMAGE_HINT" && typeof message.url === "string") {
    const hint = getHeicHint(message.url);
    return {
      ok: true,
      isHeic: Boolean(hint),
      contentType: hint?.contentType || null,
    };
  }

  if (message?.type === "GET_CACHED_PREVIEW" && typeof message.url === "string") {
    const payload = await getCachedPreview(message.url, previewSettings);
    return {
      ok: true,
      hit: Boolean(payload),
      payload,
    };
  }

  if (
    message?.type === "STORE_CACHED_PREVIEW" &&
    typeof message.url === "string" &&
    isBinaryPayload(message.arrayBuffer)
  ) {
    await storeCachedPreview(
      message.url,
      normalizeArrayBuffer(message.arrayBuffer),
      message.contentType,
      previewSettings
    );
    return {
      ok: true,
    };
  }

  if (message?.type === "DECODE_HEIC" && isBinaryPayload(message.arrayBuffer)) {
    const payload = await decodeHeic(normalizeArrayBuffer(message.arrayBuffer), previewSettings);
    return {
      ok: true,
      payload,
    };
  }

  if (message?.type === "GET_SITE_STATUS" && typeof message.url === "string") {
    return getSiteStatus(message.url);
  }

  if (
    message?.type === "ENABLE_SITE" &&
    typeof message.url === "string" &&
    typeof message.tabId === "number"
  ) {
    await enablePreviewForTab({ id: message.tabId, url: message.url });
    return getSiteStatus(message.url);
  }

  if (
    message?.type === "DISABLE_SITE" &&
    typeof message.url === "string" &&
    typeof message.tabId === "number"
  ) {
    await disablePreviewForSite(message.url, message.tabId);
    return getSiteStatus(message.url);
  }

  throw createLocalizedError("UNSUPPORTED_MESSAGE", "errorUnsupportedMessage");
}

async function fetchRemoteImage(url) {
  pruneHeicHints();

  const response = await fetch(url, {
    credentials: "include",
    cache: "force-cache",
  });

  if (!response.ok) {
    throw createLocalizedError("IMAGE_REQUEST_FAILED", "errorImageRequestFailed", [
      String(response.status),
    ]);
  }

  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  const isHeic = /image\/hei[cf]/.test(contentType) || /\.(heic|heif)(?:$|[?#])/i.test(url);

  if (!isHeic) {
    throw createLocalizedError("UNSUPPORTED_CONTENT_TYPE", "errorUnsupportedContentType", [
      contentType || "unknown",
    ]);
  }

  const arrayBuffer = await response.arrayBuffer();
  setHeicHint(url, contentType || "image/heic");
  debugLog("Fetched HEIC bytes", { url, contentType, bytes: arrayBuffer.byteLength });

  return {
    url,
    contentType,
    arrayBuffer,
  };
}

async function decodeHeic(arrayBuffer, settings, previewRequest) {
  const decoderModule = await ensureDecoderModule();
  const decoder = new decoderModule.HeifDecoder();
  const images = decoder.decode(new Uint8Array(arrayBuffer));

  if (!Array.isArray(images) || images.length === 0) {
    throw createLocalizedError("NO_HEIC_IMAGES_FOUND", "errorNoHeicImagesFound");
  }

  const image = images[0];
  const width = image.get_width();
  const height = image.get_height();
  const imageData =
    typeof ImageData === "function"
      ? new ImageData(width, height)
      : {
          width,
          height,
          data: new Uint8ClampedArray(width * height * 4),
        };

  await new Promise((resolve, reject) => {
    image.display(imageData, (displayData) => {
      if (!displayData) {
        reject(createLocalizedError("HEIC_PIXEL_DECODE_FAILED", "errorHeicPixelDecodeFailed"));
        return;
      }

      resolve(displayData);
    });
  });

  debugLog("Decoded HEIC in service worker", {
    width,
    height,
    bytes: imageData.data?.byteLength || 0,
  });

  if (typeof OffscreenCanvas !== "function") {
    throw createLocalizedError("OFFSCREEN_CANVAS_UNAVAILABLE", "errorOffscreenCanvasUnavailable");
  }

  const transcodeOptions = getTranscodeOptions(settings);
  const targetSize = getTargetRenderSize(width, height, previewRequest);
  const canvas = new OffscreenCanvas(targetSize.width, targetSize.height);
  const context = canvas.getContext("2d");
  if (!context) {
    throw createLocalizedError("CANVAS_CONTEXT_UNAVAILABLE", "errorCanvasContextUnavailable");
  }

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  if (targetSize.width === width && targetSize.height === height) {
    context.putImageData(imageData, 0, 0);
  } else if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(imageData);
    try {
      context.drawImage(bitmap, 0, 0, targetSize.width, targetSize.height);
    } finally {
      bitmap.close();
    }
  } else {
    const sourceCanvas = new OffscreenCanvas(width, height);
    const sourceContext = sourceCanvas.getContext("2d");
    if (!sourceContext) {
      throw createLocalizedError(
        "CANVAS_RESIZE_CONTEXT_UNAVAILABLE",
        "errorCanvasResizeContextUnavailable"
      );
    }

    sourceContext.putImageData(imageData, 0, 0);
    context.drawImage(sourceCanvas, 0, 0, targetSize.width, targetSize.height);
  }

  const blob = await canvas.convertToBlob(transcodeOptions);
  const pngBuffer = await blob.arrayBuffer();

  return {
    pngBuffer,
    contentType: blob.type || transcodeOptions.type,
  };
}

function arrayBufferToDataUrl(arrayBuffer, contentType) {
  const bytes = new Uint8Array(arrayBuffer);
  let binary = "";
  const chunkSize = 0x8000;

  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize);
    binary += String.fromCharCode(...chunk);
  }

  return `data:${contentType || "application/octet-stream"};base64,${btoa(binary)}`;
}

async function enablePreviewForTab(tab) {
  if (!tab.id || !tab.url) {
    throw createLocalizedError("CURRENT_TAB_MISSING_ADDRESS", "errorCurrentTabMissingAddress");
  }

  const originPattern = getOriginPattern(tab.url);
  if (!originPattern) {
    throw createLocalizedError(
      "ONLY_HTTP_HTTPS_PAGES_SUPPORTED",
      "errorOnlyHttpHttpsPagesSupported"
    );
  }

  const hasAccess = await chrome.permissions.contains({ origins: [originPattern] });
  if (!hasAccess) {
    throw createLocalizedError(
      "PERMISSION_MUST_BE_REQUESTED_FROM_POPUP",
      "errorPermissionMustBeRequestedFromPopup"
    );
  }

  await registerOrigin(originPattern);
  await injectIntoTab(tab.id);
}

async function disablePreviewForSite(url, tabId) {
  const originPattern = getOriginPattern(url);
  if (!originPattern) {
    throw createLocalizedError(
      "ONLY_HTTP_HTTPS_PAGES_SUPPORTED",
      "errorOnlyHttpHttpsPagesSupported"
    );
  }

  await chrome.permissions.remove({ origins: [originPattern] });
  await syncRegisteredSites();
  await chrome.tabs.reload(tabId);
}

async function syncRegisteredSites() {
  const existingScripts = await chrome.scripting.getRegisteredContentScripts();
  const currentIds = existingScripts
    .filter((script) => script.id.startsWith(CONTENT_SCRIPT_ID_PREFIX))
    .map((script) => script.id);

  if (currentIds.length > 0) {
    await chrome.scripting.unregisterContentScripts({ ids: currentIds });
  }

  const grantedOrigins = await getGrantedOriginPatterns();
  if (grantedOrigins.length === 0) {
    return;
  }

  try {
    await chrome.scripting.registerContentScripts(
      grantedOrigins.map((originPattern) => buildContentScript(originPattern))
    );
  } catch (error) {
    if (String(error).includes("Duplicate script ID")) {
      debugLog("Ignored duplicate content script registrations during sync");
      return;
    }

    throw error;
  }
}

async function registerOrigin(originPattern) {
  const contentScript = buildContentScript(originPattern);
  const existing = await chrome.scripting.getRegisteredContentScripts({
    ids: [contentScript.id],
  });

  if (existing.length > 0) {
    return;
  }

  try {
    await chrome.scripting.registerContentScripts([contentScript]);
  } catch (error) {
    if (String(error).includes("Duplicate script ID")) {
      debugLog("Ignored duplicate content script registration", {
        id: contentScript.id,
      });
      return;
    }

    throw error;
  }
}

function buildContentScript(originPattern) {
  return {
    id: getContentScriptId(originPattern),
    matches: [originPattern],
    js: CONTENT_SCRIPT_FILES,
    css: CONTENT_STYLE_FILES,
    persistAcrossSessions: true,
    runAt: "document_idle",
  };
}

async function injectIntoTab(tabId) {
  await chrome.scripting.insertCSS({
    target: { tabId },
    files: CONTENT_STYLE_FILES,
  });

  await chrome.scripting.executeScript({
    target: { tabId },
    files: CONTENT_SCRIPT_FILES,
  });
}

async function getGrantedOriginPatterns() {
  const permissions = await chrome.permissions.getAll();
  return (permissions.origins || []).filter((originPattern) =>
    /^https?:\/\/.+\/\*$/.test(originPattern)
  );
}

async function getSiteStatus(url) {
  const originPattern = getOriginPattern(url);
  if (!originPattern) {
    return {
      ok: true,
      supported: false,
      originPattern: null,
      hasPermission: false,
      isRegistered: false,
    };
  }

  const hasPermission = await chrome.permissions.contains({ origins: [originPattern] });
  const registered = await chrome.scripting.getRegisteredContentScripts({
    ids: [getContentScriptId(originPattern)],
  });

  return {
    ok: true,
    supported: true,
    originPattern,
    hasPermission,
    isRegistered: registered.length > 0,
  };
}

function getOriginPattern(urlString) {
  const url = new URL(urlString);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return null;
  }

  return `${url.protocol}//${url.host}/*`;
}

function getContentScriptId(originPattern) {
  return `${CONTENT_SCRIPT_ID_PREFIX}${hashString(originPattern)}`;
}

function hashString(value) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(index);
    hash |= 0;
  }

  return Math.abs(hash).toString(36);
}

function getContentType(responseHeaders) {
  const header = responseHeaders?.find(
    (entry) => entry.name && entry.name.toLowerCase() === "content-type"
  );

  return (header?.value || "").toLowerCase();
}

function setHeicHint(url, contentType) {
  pruneHeicHints();
  heicResponseHints.set(stripFragment(url), {
    contentType,
    detectedAt: Date.now(),
  });
}

function getHeicHint(url) {
  pruneHeicHints();
  return heicResponseHints.get(stripFragment(url)) || null;
}

function pruneHeicHints() {
  const expiry = Date.now() - HEIC_HINT_TTL_MS;
  for (const [url, hint] of heicResponseHints.entries()) {
    if (hint.detectedAt < expiry) {
      heicResponseHints.delete(url);
    }
  }
}

function stripFragment(url) {
  const [base] = url.split("#", 1);
  return base;
}

function logServiceWorkerError(error) {
  console.warn(
    "[heic-preview] service worker error",
    error instanceof Error ? error.message : String(error)
  );
}

async function loadLocalSettings() {
  const settings = await chrome.storage.local.get({
    debugEnabled: false,
    previewFormat: DEFAULT_PREVIEW_SETTINGS.format,
    previewQualityPreset: DEFAULT_PREVIEW_SETTINGS.qualityPreset,
  });
  debugEnabled = Boolean(settings.debugEnabled);
  previewSettings = {
    format: normalizePreviewFormat(settings.previewFormat),
    qualityPreset: normalizePreviewQualityPreset(settings.previewQualityPreset),
  };
}

async function getCachedPreview(url, settings, previewRequest) {
  const cache = await caches.open(PREVIEW_CACHE_NAME);
  const response = await cache.match(getPreviewCacheRequest(url, settings, previewRequest));
  if (!response) {
    debugLog("Preview cache miss", { url, settings });
    return null;
  }

  const arrayBuffer = await response.arrayBuffer();
  debugLog("Preview cache hit", { url, bytes: arrayBuffer.byteLength, settings });
  return {
    arrayBuffer,
    contentType: response.headers.get("content-type") || "image/png",
  };
}

async function storeCachedPreview(url, arrayBuffer, contentType, settings, previewRequest) {
  const cache = await caches.open(PREVIEW_CACHE_NAME);
  await cache.put(
    getPreviewCacheRequest(url, settings, previewRequest),
    new Response(arrayBuffer, {
      headers: {
        "content-type": contentType || "image/png",
        "x-heic-cached-at": String(Date.now()),
      },
    })
  );

  debugLog("Stored preview cache entry", {
    url,
    bytes: arrayBuffer.byteLength,
    contentType: contentType || "image/png",
    settings,
  });
  await enforcePreviewCacheLimit(cache);
}

async function enforcePreviewCacheLimit(cache) {
  const keys = await cache.keys();
  if (keys.length <= PREVIEW_CACHE_LIMIT) {
    return;
  }

  const entries = [];
  for (const key of keys) {
    const response = await cache.match(key);
    entries.push({
      key,
      cachedAt: Number(response?.headers.get("x-heic-cached-at") || 0),
    });
  }

  entries.sort((left, right) => left.cachedAt - right.cachedAt);

  for (const entry of entries.slice(0, entries.length - PREVIEW_CACHE_LIMIT)) {
    await cache.delete(entry.key);
    debugLog("Evicted preview cache entry", { request: entry.key.url });
  }
}

function getPreviewCacheRequest(url, settings, previewRequest) {
  const effectiveSettings = normalizePreviewSettings(settings);
  const effectivePreviewRequest = normalizePreviewRequest(previewRequest);
  const extension = effectiveSettings.format === "jpeg" ? "jpg" : effectiveSettings.format;
  const cacheUrl =
    `https://heic-preview-cache.invalid/preview.${extension}` +
    `?src=${encodeURIComponent(url)}` +
    `&fmt=${encodeURIComponent(effectiveSettings.format)}` +
    `&quality=${encodeURIComponent(effectiveSettings.qualityPreset)}` +
    `&edge=${encodeURIComponent(String(effectivePreviewRequest.maxEdge))}`;
  return new Request(cacheUrl, { method: "GET" });
}

function normalizePreviewSettings(settings) {
  return {
    format: normalizePreviewFormat(settings?.format),
    qualityPreset: normalizePreviewQualityPreset(settings?.qualityPreset),
  };
}

function normalizePreviewFormat(value) {
  return value === "jpeg" || value === "png" || value === "webp"
    ? value
    : DEFAULT_PREVIEW_SETTINGS.format;
}

function normalizePreviewQualityPreset(value) {
  return value === "high" || value === "medium" || value === "low"
    ? value
    : DEFAULT_PREVIEW_SETTINGS.qualityPreset;
}

function getTranscodeOptions(settings) {
  const effectiveSettings = normalizePreviewSettings(settings);
  const type = PREVIEW_MIME_TYPES[effectiveSettings.format] || PREVIEW_MIME_TYPES.jpeg;

  if (type === "image/png") {
    return { type };
  }

  return {
    type,
    quality:
      PREVIEW_QUALITY_VALUES[effectiveSettings.qualityPreset] ??
      PREVIEW_QUALITY_VALUES[DEFAULT_PREVIEW_SETTINGS.qualityPreset],
  };
}

function normalizePreviewRequest(request) {
  const maxEdge = Number(request?.maxEdge);
  if (Number.isFinite(maxEdge) && maxEdge > 0) {
    return {
      maxEdge: Math.max(1, Math.round(maxEdge)),
    };
  }

  return {
    maxEdge: 1600,
  };
}

function getTargetRenderSize(width, height, previewRequest) {
  const requestedMaxEdge = normalizePreviewRequest(previewRequest).maxEdge;
  const sourceMaxEdge = Math.max(width, height);
  if (!Number.isFinite(sourceMaxEdge) || sourceMaxEdge <= 0) {
    throw createLocalizedError(
      "DECODED_HEIC_DIMENSIONS_INVALID",
      "errorDecodedHeicDimensionsInvalid"
    );
  }

  if (requestedMaxEdge >= sourceMaxEdge) {
    return { width, height };
  }

  const scale = requestedMaxEdge / sourceMaxEdge;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function ensureDecoderModule() {
  if (globalThis.libheifModule?.HeifDecoder) {
    return globalThis.libheifModule;
  }

  if (decoderModulePromise) {
    return decoderModulePromise;
  }

  const moduleFactory =
    globalThis.libheif ||
    self.libheif ||
    (typeof libheif !== "undefined" ? libheif : null);

  if (!moduleFactory) {
    throw createLocalizedError("LIBHEIF_BUNDLE_NOT_LOADED", "errorLibheifBundleNotLoaded");
  }

  if (typeof moduleFactory === "function") {
    decoderModulePromise = Promise.resolve(moduleFactory()).then((moduleInstance) => {
      globalThis.libheifModule = moduleInstance;
      return moduleInstance;
    });
    return decoderModulePromise;
  }

  if (!moduleFactory.HeifDecoder) {
    throw createLocalizedError("LIBHEIF_DECODER_MISSING", "errorLibheifDecoderMissing");
  }

  globalThis.libheifModule = moduleFactory;
  return moduleFactory;
}

function debugLog(message, payload) {
  if (!debugEnabled) {
    return;
  }

  console.debug("[heic-preview]", message, payload || "");
}

function isBinaryPayload(value) {
  return value instanceof ArrayBuffer || ArrayBuffer.isView(value);
}

function normalizeArrayBuffer(value) {
  if (value instanceof ArrayBuffer) {
    return value;
  }

  if (ArrayBuffer.isView(value)) {
    return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
  }

  throw createLocalizedError("EXPECTED_ARRAY_BUFFER_PAYLOAD", "errorExpectedArrayBufferPayload");
}

function createLocalizedError(code, messageName, substitutions) {
  const error = new Error(getMessage(messageName, substitutions));
  error.code = code;
  return error;
}

function getMessage(messageName, substitutions) {
  return chrome.i18n.getMessage(messageName, substitutions) || messageName;
}
