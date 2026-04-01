(function initHeicPreview() {
  if (globalThis.__HEIC_PREVIEW_CONTENT_INITIALIZED) {
    return;
  }

  globalThis.__HEIC_PREVIEW_CONTENT_INITIALIZED = true;

  const activeTasks = new WeakMap();
  const objectUrls = new WeakMap();
  const internalUpdateCounts = new WeakMap();
  const urlDecisions = new Map();
  const imageStates = new WeakMap();
  const sourcePreviewCache = new Map();
  const linkBindings = new WeakSet();
  const backgroundTasks = new WeakMap();
  const backgroundPreviewUrls = new WeakMap();
  const backgroundScanQueue = new Set();
  const stats = {
    candidates: 0,
    decoding: 0,
    decoded: 0,
    errors: 0,
    skipped: 0,
  };
  const stateKeys = {
    candidate: "candidates",
    decoding: "decoding",
    decoded: "decoded",
    error: "errors",
    skipped: "skipped",
  };
  const previewSizeBuckets = [256, 512, 768, 1024, 1600, 2400];

  let linkPreviewElement = null;
  let linkPreviewImage = null;
  let linkPreviewLabel = null;
  let activePreviewAnchor = null;
  let backgroundScanScheduled = false;
  let debugEnabled = false;

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          queueProcess(entry.target);
        }
      }
    },
    {
      rootMargin: "300px 0px",
    }
  );

  const backgroundObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          queueBackgroundProcess(entry.target);
        }
      }
    },
    {
      rootMargin: "300px 0px",
    }
  );

  const mutationObserver = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === "childList") {
        for (const node of mutation.addedNodes) {
          inspectNode(node);
        }
      }

      if (mutation.type === "attributes" && mutation.target instanceof Element) {
        if (mutation.target instanceof HTMLImageElement) {
          const pendingInternalUpdates = internalUpdateCounts.get(mutation.target) || 0;
          if (pendingInternalUpdates > 0) {
            if (pendingInternalUpdates === 1) {
              internalUpdateCounts.delete(mutation.target);
            } else {
              internalUpdateCounts.set(mutation.target, pendingInternalUpdates - 1);
            }
            continue;
          }

          resetImage(mutation.target);
        }

        inspectNode(mutation.target);
      }
    }
  });

  mutationObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["src", "srcset", "style", "class", "href"],
  });

  document.addEventListener(
    "load",
    (event) => {
      if (event.target instanceof HTMLImageElement) {
        registerImage(event.target);
      }
    },
    true
  );

  document.addEventListener(
    "error",
    (event) => {
      if (event.target instanceof HTMLImageElement) {
        registerImage(event.target);
        queueProcess(event.target);
      }
    },
    true
  );

  document.addEventListener(
    "scroll",
    () => {
      if (activePreviewAnchor) {
        positionLinkPreview(activePreviewAnchor);
      }
    },
    true
  );

  window.addEventListener("resize", () => {
    if (activePreviewAnchor) {
      positionLinkPreview(activePreviewAnchor);
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "GET_PAGE_STATS") {
      return false;
    }

    sendResponse({
      ok: true,
      stats: { ...stats },
    });
    return false;
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && "debugEnabled" in changes) {
      debugEnabled = Boolean(changes.debugEnabled.newValue);
    }
  });

  void loadDebugSetting();
  inspectNode(document);

  function inspectNode(node) {
    if (!(node instanceof Element || node instanceof Document)) {
      return;
    }

    const images = [];
    const links = [];
    if (node instanceof HTMLImageElement) {
      images.push(node);
    }

    if (node instanceof HTMLAnchorElement) {
      links.push(node);
    }

    images.push(...node.querySelectorAll("img"));
    links.push(...node.querySelectorAll("a[href]"));

    for (const image of images) {
      registerImage(image);
    }

    for (const link of links) {
      registerLinkPreview(link);
    }

    enqueueBackgroundInspectionForSubtree(node);
  }

  function registerImage(image) {
    const candidateUrl = getCandidateUrl(image);
    if (!candidateUrl || !isRemoteUrl(candidateUrl)) {
      return;
    }

    if (!looksLikeHeicUrl(candidateUrl) && !isLikelyFailedImage(image)) {
      return;
    }

    setImageState(image, "candidate");
    intersectionObserver.observe(image);
  }

  function registerBackgroundElement(element) {
    const backgroundUrl = getBackgroundUrl(element);
    if (!backgroundUrl) {
      return;
    }

    backgroundObserver.observe(element);
  }

  function enqueueBackgroundInspectionForSubtree(node) {
    const root =
      node instanceof Document ? node.documentElement : node instanceof Element ? node : null;
    if (!root) {
      return;
    }

    if (shouldInspectBackground(root)) {
      backgroundScanQueue.add(root);
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    while (walker.nextNode()) {
      const current = walker.currentNode;
      if (shouldInspectBackground(current)) {
        backgroundScanQueue.add(current);
      }
    }

    scheduleBackgroundScan();
  }

  function scheduleBackgroundScan() {
    if (backgroundScanScheduled) {
      return;
    }

    backgroundScanScheduled = true;

    const runner =
      typeof window.requestIdleCallback === "function"
        ? window.requestIdleCallback.bind(window)
        : (callback) =>
            window.setTimeout(
              () =>
                callback({
                  didTimeout: true,
                  timeRemaining: () => 0,
                }),
              16
            );

    runner(processBackgroundScan, { timeout: 200 });
  }

  function processBackgroundScan(deadline) {
    backgroundScanScheduled = false;
    const startedAt = performance.now();

    let processed = 0;
    while (
      backgroundScanQueue.size > 0 &&
      (processed < 40 || (typeof deadline.timeRemaining === "function" && deadline.timeRemaining() > 5))
    ) {
      const [element] = backgroundScanQueue;
      backgroundScanQueue.delete(element);
      registerBackgroundElement(element);
      processed += 1;
    }

    if (backgroundScanQueue.size > 0) {
      scheduleBackgroundScan();
    }

    debugLog("Processed background scan batch", {
      processed,
      remaining: backgroundScanQueue.size,
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
    });
  }

  function registerLinkPreview(link) {
    if (!(link instanceof HTMLAnchorElement)) {
      return;
    }

    const href = link.href;
    if (!href || !looksLikeHeicUrl(href) || linkBindings.has(link)) {
      return;
    }

    linkBindings.add(link);
    link.addEventListener("mouseenter", () => {
      activePreviewAnchor = link;
      void showLinkPreview(link);
    });
    link.addEventListener("mouseleave", () => {
      hideLinkPreview(link);
    });
    link.addEventListener("focus", () => {
      activePreviewAnchor = link;
      void showLinkPreview(link);
    });
    link.addEventListener("blur", () => {
      hideLinkPreview(link);
    });
  }

  function queueProcess(image) {
    if (!(image instanceof HTMLImageElement)) {
      return;
    }

    const currentUrl = getCandidateUrl(image);
    if (!currentUrl || !isRemoteUrl(currentUrl)) {
      return;
    }

    const runningTask = activeTasks.get(image);
    if (runningTask?.url === currentUrl) {
      return;
    }

    const task = shouldPreviewImage(image, currentUrl)
      .then((shouldPreview) => {
        if (!shouldPreview) {
          setImageState(image, "skipped");
          intersectionObserver.unobserve(image);
          return;
        }

        return processImage(image, currentUrl);
      })
      .finally(() => {
        const currentTask = activeTasks.get(image);
        if (currentTask?.promise === task) {
          activeTasks.delete(image);
        }
      });

    activeTasks.set(image, { url: currentUrl, promise: task });
  }

  function queueBackgroundProcess(element) {
    if (!(element instanceof HTMLElement)) {
      return;
    }

    const currentUrl = getBackgroundUrl(element);
    if (!currentUrl) {
      return;
    }

    const runningTask = backgroundTasks.get(element);
    if (runningTask?.url === currentUrl) {
      return;
    }

    const task = processBackgroundElement(element, currentUrl).finally(() => {
      const currentTask = backgroundTasks.get(element);
      if (currentTask?.promise === task) {
        backgroundTasks.delete(element);
      }
    });

    backgroundTasks.set(element, { url: currentUrl, promise: task });
  }

  async function shouldPreviewImage(image, url) {
    if (looksLikeHeicUrl(url)) {
      urlDecisions.set(url, "heic");
      return true;
    }

    const cachedDecision = urlDecisions.get(url);
    if (cachedDecision === "heic") {
      return true;
    }

    if (cachedDecision === "not-heic") {
      return false;
    }

    if (!isLikelyFailedImage(image)) {
      return false;
    }

    try {
      const response = await chrome.runtime.sendMessage({
        type: "LOOKUP_IMAGE_HINT",
        url,
      });

      if (response?.ok && response.isHeic) {
        urlDecisions.set(url, "heic");
        return true;
      }
    } catch (error) {
      console.debug("[heic-preview] image hint lookup failed", url, error);
    }

    return true;
  }

  async function processImage(image, sourceUrl) {
    setImageState(image, "decoding");
    image.dataset.heicPreviewState = "loading";

    try {
      const blobUrl = await getPreviewBlobUrl(sourceUrl, getImagePreviewRequestOptions(image));
      swapImageSource(image, sourceUrl, blobUrl);
      setImageState(image, "decoded");
      image.dataset.heicPreviewState = "ready";
      intersectionObserver.unobserve(image);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (isNotHeicError(error)) {
        urlDecisions.set(sourceUrl, "not-heic");
        setImageState(image, "skipped");
        intersectionObserver.unobserve(image);
      } else {
        setImageState(image, "error");
      }

      image.dataset.heicPreviewState = "error";
      image.title = message;
      console.warn("[heic-preview] unable to preview image", sourceUrl, error);
    }
  }

  async function processBackgroundElement(element, sourceUrl) {
    try {
      const blobUrl = await getPreviewBlobUrl(
        sourceUrl,
        getElementPreviewRequestOptions(element, 1.5)
      );
      const previousPreviewUrl = backgroundPreviewUrls.get(element);
      if (previousPreviewUrl === blobUrl) {
        return;
      }

      backgroundPreviewUrls.set(element, blobUrl);
      element.style.backgroundImage = `url("${blobUrl}")`;
      backgroundObserver.unobserve(element);
    } catch (error) {
      console.warn("[heic-preview] unable to preview background", sourceUrl, error);
    }
  }

  async function showLinkPreview(link) {
    const href = link.href;
    if (!href) {
      return;
    }

    try {
      const blobUrl = await getPreviewBlobUrl(href, { maxEdge: 512 });
      if (activePreviewAnchor !== link) {
        return;
      }

      ensureLinkPreviewElement();
      if (!linkPreviewElement || !linkPreviewImage || !linkPreviewLabel) {
        return;
      }

      linkPreviewImage.src = blobUrl;
      linkPreviewLabel.textContent = href.split("/").pop() || href;
      positionLinkPreview(link);
      linkPreviewElement.hidden = false;
    } catch (error) {
      console.warn("[heic-preview] unable to preview attachment link", href, error);
    }
  }

  function hideLinkPreview(link) {
    if (activePreviewAnchor !== link || !linkPreviewElement) {
      return;
    }

    activePreviewAnchor = null;
    linkPreviewElement.hidden = true;
  }

  function ensureLinkPreviewElement() {
    if (linkPreviewElement) {
      return;
    }

    linkPreviewElement = document.createElement("div");
    linkPreviewElement.className = "heic-link-preview";
    linkPreviewElement.hidden = true;

    linkPreviewImage = document.createElement("img");
    linkPreviewImage.alt = "HEIC preview";
    linkPreviewLabel = document.createElement("p");

    linkPreviewElement.append(linkPreviewImage, linkPreviewLabel);
    document.documentElement.append(linkPreviewElement);
  }

  function positionLinkPreview(link) {
    if (!linkPreviewElement) {
      return;
    }

    const rect = link.getBoundingClientRect();
    const width = 220;
    const height = 280;
    const top = Math.min(window.innerHeight - height - 12, rect.bottom + 12);
    const left = Math.min(window.innerWidth - width - 12, Math.max(12, rect.left));

    linkPreviewElement.style.top = `${Math.max(12, top)}px`;
    linkPreviewElement.style.left = `${left}px`;
  }

  async function getPreviewBlobUrl(sourceUrl, options = {}) {
    const requestOptions = normalizePreviewRequestOptions(options);
    const cacheKey = getPreviewCacheKey(sourceUrl, requestOptions);
    const cachedPromise = sourcePreviewCache.get(cacheKey);
    if (cachedPromise) {
      return cachedPromise;
    }

    const previewPromise = getCachedOrDecodedPreview(sourceUrl, requestOptions)
      .catch((error) => {
        if (isNotHeicError(error)) {
          urlDecisions.set(sourceUrl, "not-heic");
        }

        sourcePreviewCache.delete(cacheKey);
        throw error;
      });

    sourcePreviewCache.set(cacheKey, previewPromise);
    return previewPromise;
  }

  async function getCachedOrDecodedPreview(sourceUrl, options) {
    const response = await chrome.runtime.sendMessage({
      type: "GET_OR_CREATE_PREVIEW_DATA_URL",
      url: sourceUrl,
      maxEdge: options.maxEdge,
    });

    if (!response?.ok || typeof response?.payload?.dataUrl !== "string") {
      throw createRuntimeError(
        response?.error || getMessage("errorFailedToDecodeHeicImage"),
        response?.errorCode
      );
    }

    urlDecisions.set(sourceUrl, "heic");
    debugLog("Preview data URL ready in content script", {
      url: sourceUrl,
      maxEdge: options.maxEdge,
      cacheHit: Boolean(response.payload.cacheHit),
    });
    return response.payload.dataUrl;
  }

  function getPreviewCacheKey(sourceUrl, options) {
    return `${sourceUrl}::${options.maxEdge || "original"}`;
  }

  function getImagePreviewRequestOptions(image) {
    const rect = image.getBoundingClientRect();
    const width = rect.width || image.clientWidth || image.width || 0;
    const height = rect.height || image.clientHeight || image.height || 0;
    return getElementPreviewRequestOptions({ getBoundingClientRect: () => ({ width, height }) });
  }

  function getElementPreviewRequestOptions(element, scaleMultiplier = 1) {
    const rect = element.getBoundingClientRect();
    const maxCssEdge = Math.max(rect.width || 0, rect.height || 0);
    const deviceScale = Math.min(window.devicePixelRatio || 1, 2);
    const requestedEdge = Math.max(1, Math.ceil(maxCssEdge * deviceScale * scaleMultiplier));
    return {
      maxEdge: bucketPreviewSize(requestedEdge),
    };
  }

  function bucketPreviewSize(size) {
    if (!Number.isFinite(size) || size <= 0) {
      return 1024;
    }

    for (const bucket of previewSizeBuckets) {
      if (size <= bucket) {
        return bucket;
      }
    }

    return previewSizeBuckets[previewSizeBuckets.length - 1];
  }

  function normalizePreviewRequestOptions(options) {
    return {
      maxEdge: bucketPreviewSize(options?.maxEdge),
    };
  }

  function isNotHeicError(error) {
    return error instanceof Error && error.code === "UNSUPPORTED_CONTENT_TYPE";
  }

  function createRuntimeError(message, code) {
    const error = new Error(message);
    if (code) {
      error.code = code;
    }

    return error;
  }

  function getMessage(messageName, substitutions) {
    return chrome.i18n.getMessage(messageName, substitutions) || messageName;
  }

  function swapImageSource(image, originalUrl, blobUrl) {
    const previousObjectUrl = objectUrls.get(image);
    if (previousObjectUrl) {
      URL.revokeObjectURL(previousObjectUrl);
    }

    objectUrls.set(image, blobUrl);
    image.dataset.heicPreviewOriginalSrc = originalUrl;

    if (image.parentElement?.tagName === "PICTURE") {
      for (const source of image.parentElement.querySelectorAll("source")) {
        source.srcset = "";
      }
    }

    internalUpdateCounts.set(image, 2);
    image.srcset = "";
    image.src = blobUrl;
  }

  function resetImage(image) {
    if (!image.dataset.heicPreviewOriginalSrc) {
      return;
    }

    delete image.dataset.heicPreviewOriginalSrc;
    delete image.dataset.heicPreviewState;
    image.removeAttribute("title");
    clearImageState(image);

    const previousObjectUrl = objectUrls.get(image);
    if (previousObjectUrl) {
      URL.revokeObjectURL(previousObjectUrl);
      objectUrls.delete(image);
    }
  }

  function getCandidateUrl(image) {
    const value = image.currentSrc || image.src || image.getAttribute("src");
    if (!value || value.startsWith("blob:") || value.startsWith("data:")) {
      return null;
    }

    return value;
  }

  function getBackgroundUrl(element) {
    if (!(element instanceof HTMLElement)) {
      return null;
    }

    const inlineBackgroundUrl = extractHeicUrlFromCss(element.style.backgroundImage || "");
    if (inlineBackgroundUrl) {
      return inlineBackgroundUrl;
    }

    return extractHeicUrlFromCss(getComputedStyle(element).backgroundImage || "");
  }

  function extractHeicUrlFromCss(cssValue) {
    if (!cssValue || !/\.hei[cf]/i.test(cssValue)) {
      return null;
    }

    const matches = cssValue.match(/url\((['"]?)(.*?)\1\)/i);
    if (!matches?.[2]) {
      return null;
    }

    try {
      const resolved = new URL(matches[2], document.baseURI).href;
      return looksLikeHeicUrl(resolved) ? resolved : null;
    } catch (_error) {
      return null;
    }
  }

  function looksLikeHeicUrl(url) {
    return /\.(heic|heif)(?:$|[?#])/i.test(url);
  }

  function isLikelyFailedImage(image) {
    return image.complete && image.naturalWidth === 0;
  }

  function isRemoteUrl(url) {
    return url.startsWith("http://") || url.startsWith("https://");
  }

  function shouldInspectBackground(element) {
    return (
      element instanceof HTMLElement &&
      !["HTML", "HEAD", "META", "SCRIPT", "STYLE", "LINK", "NOSCRIPT"].includes(
        element.tagName
      )
    );
  }

  function setImageState(image, nextState) {
    const previousState = imageStates.get(image);
    if (previousState === nextState) {
      return;
    }

    if (previousState) {
      stats[stateKeys[previousState]] -= 1;
    }

    stats[stateKeys[nextState]] += 1;
    imageStates.set(image, nextState);
  }

  function clearImageState(image) {
    const previousState = imageStates.get(image);
    if (!previousState) {
      return;
    }

    stats[stateKeys[previousState]] -= 1;
    imageStates.delete(image);
  }

  async function loadDebugSetting() {
    const settings = await chrome.storage.local.get({ debugEnabled: false });
    debugEnabled = Boolean(settings.debugEnabled);
  }

  function debugLog(message, payload) {
    if (!debugEnabled) {
      return;
    }

    console.debug("[heic-preview]", message, payload || "");
  }
})();
