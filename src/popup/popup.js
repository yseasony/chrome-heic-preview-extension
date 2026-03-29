const hostElement = document.getElementById("host");
const statusElement = document.getElementById("status");
const hintElement = document.getElementById("hint");
const enableButton = document.getElementById("enableButton");
const disableButton = document.getElementById("disableButton");
const metricsElement = document.getElementById("metrics");
const metricCandidatesElement = document.getElementById("metricCandidates");
const metricDecodingElement = document.getElementById("metricDecoding");
const metricDecodedElement = document.getElementById("metricDecoded");
const metricErrorsElement = document.getElementById("metricErrors");
const formatSelectElement = document.getElementById("formatSelect");
const qualitySelectElement = document.getElementById("qualitySelect");
const debugToggleElement = document.getElementById("debugToggle");

let currentTab = null;
let currentStatus = null;
let statsPollTimer = null;

enableButton.addEventListener("click", async () => {
  if (!currentTab?.id || !currentTab.url) {
    return;
  }

  await runAction(async () => {
    const originPattern = getOriginPattern(currentTab.url);
    if (!originPattern) {
      throw new Error("当前页面不支持站点授权");
    }

    const granted = await chrome.permissions.request({
      origins: [originPattern],
    });

    if (!granted) {
      currentStatus = await chrome.runtime.sendMessage({
        type: "GET_SITE_STATUS",
        url: currentTab.url,
      });
      return;
    }

    currentStatus = await chrome.runtime.sendMessage({
      type: "ENABLE_SITE",
      tabId: currentTab.id,
      url: currentTab.url,
    });
  });
});

disableButton.addEventListener("click", async () => {
  if (!currentTab?.id || !currentTab.url) {
    return;
  }

  await runAction(async () => {
    currentStatus = await chrome.runtime.sendMessage({
      type: "DISABLE_SITE",
      tabId: currentTab.id,
      url: currentTab.url,
    });
  });
});

debugToggleElement.addEventListener("change", async () => {
  await chrome.storage.local.set({
    debugEnabled: debugToggleElement.checked,
  });
});

formatSelectElement.addEventListener("change", async () => {
  await persistPreviewSettings();
});

qualitySelectElement.addEventListener("change", async () => {
  await persistPreviewSettings();
});

void initialize();

async function initialize() {
  try {
    const [activeTab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });

    currentTab = activeTab || null;
    renderLoadingState(activeTab);

    if (!activeTab?.url) {
      renderUnsupportedState("当前标签页没有可读取的地址");
      return;
    }

    currentStatus = await chrome.runtime.sendMessage({
      type: "GET_SITE_STATUS",
      url: activeTab.url,
    });
    const settings = await chrome.storage.local.get({
      debugEnabled: false,
      previewFormat: "jpeg",
      previewQualityPreset: "medium",
    });
    debugToggleElement.checked = Boolean(settings.debugEnabled);
    formatSelectElement.value = normalizePreviewFormat(settings.previewFormat);
    qualitySelectElement.value = normalizePreviewQualityPreset(settings.previewQualityPreset);

    renderStatus();
  } catch (error) {
    renderUnsupportedState(error instanceof Error ? error.message : String(error));
  }
}

async function runAction(action) {
  setButtonsDisabled(true);
  try {
    await action();
    renderStatus();
  } catch (error) {
    setStatus(
      "warning",
      error instanceof Error ? error.message : String(error)
    );
  } finally {
    setButtonsDisabled(false);
  }
}

function renderLoadingState(tab) {
  stopStatsPolling();
  renderMetrics(null);
  hostElement.textContent = getDisplayHost(tab?.url) || "当前站点";
  setStatus("muted", "正在读取状态");
  enableButton.hidden = true;
  disableButton.hidden = true;
}

function renderUnsupportedState(message) {
  stopStatsPolling();
  renderMetrics(null);
  hostElement.textContent = getDisplayHost(currentTab?.url) || "当前站点";
  setStatus("warning", message);
  hintElement.textContent = "请在普通网页中使用。";
  enableButton.hidden = true;
  disableButton.hidden = true;
}

function renderStatus() {
  const status = currentStatus;
  hostElement.textContent = getDisplayHost(currentTab?.url) || "当前站点";

  if (!status?.ok || !status.supported) {
    renderUnsupportedState("当前页不支持授权");
    return;
  }

  if (status.hasPermission && status.isRegistered) {
    setStatus("success", "已启用 HEIC 预览");
    hintElement.textContent = "再次访问会自动注入。";
    void refreshPageStats();
    startStatsPolling();
    enableButton.hidden = true;
    disableButton.hidden = false;
    return;
  }

  stopStatsPolling();
  renderMetrics(null);
  setStatus("muted", "未启用，点击下方授权");
  hintElement.textContent = "仅授权当前站点。";
  enableButton.hidden = false;
  disableButton.hidden = true;
}

function setStatus(tone, message) {
  statusElement.dataset.tone = tone;
  statusElement.textContent = message;
}

function setButtonsDisabled(disabled) {
  enableButton.disabled = disabled;
  disableButton.disabled = disabled;
  formatSelectElement.disabled = disabled;
  qualitySelectElement.disabled = disabled;
}

function getDisplayHost(url) {
  if (!url) {
    return "";
  }

  try {
    return new URL(url).host;
  } catch (_error) {
    return url;
  }
}

function getOriginPattern(urlString) {
  try {
    const url = new URL(urlString);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }

    return `${url.protocol}//${url.host}/*`;
  } catch (_error) {
    return null;
  }
}

async function refreshPageStats() {
  if (!currentTab?.id) {
    renderMetrics(null);
    return;
  }

  try {
    const response = await chrome.tabs.sendMessage(currentTab.id, {
      type: "GET_PAGE_STATS",
    });

    if (!response?.ok || !response.stats) {
      renderMetrics(null);
      return;
    }

    renderMetrics(response.stats);
  } catch (_error) {
    renderMetrics(null);
  }
}

function renderMetrics(stats) {
  if (!stats) {
    metricsElement.hidden = true;
    return;
  }

  metricCandidatesElement.textContent = String(stats.candidates || 0);
  metricDecodingElement.textContent = String(stats.decoding || 0);
  metricDecodedElement.textContent = String(stats.decoded || 0);
  metricErrorsElement.textContent = String(stats.errors || 0);
  metricsElement.hidden = false;
}

function startStatsPolling() {
  if (statsPollTimer !== null) {
    return;
  }

  statsPollTimer = window.setInterval(() => {
    void refreshPageStats();
  }, 1000);
}

function stopStatsPolling() {
  if (statsPollTimer === null) {
    return;
  }

  window.clearInterval(statsPollTimer);
  statsPollTimer = null;
}

async function persistPreviewSettings() {
  await chrome.storage.local.set({
    previewFormat: normalizePreviewFormat(formatSelectElement.value),
    previewQualityPreset: normalizePreviewQualityPreset(qualitySelectElement.value),
  });
}

function normalizePreviewFormat(value) {
  return value === "jpeg" || value === "png" || value === "webp" ? value : "jpeg";
}

function normalizePreviewQualityPreset(value) {
  return value === "high" || value === "medium" || value === "low" ? value : "medium";
}
