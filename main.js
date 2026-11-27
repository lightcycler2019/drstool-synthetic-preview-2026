const BRISTOL_LABELS = ['硬塊狀','凹凸香腸','裂縫香腸','光滑柔軟','柔軟塊狀','蓬鬆糊狀','水狀'];
const BRISTOL_COLORS = ['#5d4037','#795548','#8d6e63','#2e7d32','#f9a825','#ef6c00','#c62828'];
const COLOR_SWATCHES = {
  '棕色':'#8B4513','黃色':'#DAA520','綠色':'#4a7a3a',
  '黑色':'#2c2c2c','紅色':'#c62828','白色/灰色':'#9E9E9E'
};
const FEATURE_LABELS = {
  foam:'泡沫', mucus:'黏液', blood:'出血', floating:'漂浮', irregular:'不規則', oily:'浮油'
};
const FEATURE_WARNING = new Set(['blood','mucus']);
const RECENT_LIMIT = 10;
const APP_TIMEZONE = 'Asia/Taipei';
const BRIGHTNESS_THRESHOLDS = {
  dark: 52,
  warn: 78,
  target: 132
};
const PREVIEW_ANALYSIS_INTERVAL_MS = 1800;

function formatDateTime(value, options = {}) {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    ...options
  }).formatToParts(new Date(value));
  const map = Object.fromEntries(parts.filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
  if (map.hour && map.minute) return `${map.year}/${map.month}/${map.day} ${map.hour}:${map.minute}`;
  if (map.month && map.day) return `${map.month}/${map.day}`;
  if (map.year && map.month && map.day) return `${map.year}/${map.month}/${map.day}`;
  return new Date(value).toString();
}

function getCurrentLocalDateTimeValue() {
  // 直接送出現在時間的 UTC ISO；顯示時再統一轉 Asia/Taipei
  return new Date().toISOString();
}

function getLocalDateTimeInputValue() {
  // 返回當前 Taipei 時間的 datetime input 格式 (YYYY-MM-DDTHH:mm)
  // 用於填充 <input type="datetime-local">
  const now = new Date();
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(now);
  const map = Object.fromEntries(parts.filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}T${map.hour}:${map.minute}`;
}

function revealThumb(btn) {
  const wrap = btn.closest('.sensitive-thumb');
  if (!wrap) return;
  wrap.classList.add('revealed');
  btn.textContent = '已開啟';
  setTimeout(() => {
    wrap.classList.remove('revealed');
    btn.textContent = '看看';
  }, 3000);
}

function levelText(level) {
  return { green:'綠色（低風險）', yellow:'黃色（觀察）', orange:'橘色（警戒）', red:'紅色（高風險）' }[level] || level;
}

function toDatetimeLocalValue(value) {
  // 如果是 UTC ISO 字符串，正確轉換為 Taipei 時間
  // new Date(value) 會正確解析 ISO UTC 字符串
  const date = value ? new Date(value) : new Date();
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const map = Object.fromEntries(parts.filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}T${map.hour}:${map.minute}`;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

const form = document.getElementById('recordForm');
const manualEntryForm = document.getElementById('manualEntryForm');
const noteForm = document.getElementById('noteForm');
const saveWithNoteBtn = document.getElementById('saveWithNoteBtn');
const formMsg = document.getElementById('formMsg');
const manualEntryMsg = document.getElementById('manualEntryMsg');
const alertBadge = document.getElementById('alertBadge');
const alertReason = document.getElementById('alertReason');
const envCard = document.getElementById('envCard');
const envMsg = document.getElementById('envMsg');
const todayCountEl = document.getElementById('todayCount');
const video = document.getElementById('cameraPreview');
const canvas = document.getElementById('cameraCanvas');
const photoPreview = document.getElementById('photoPreview');
const startCameraBtn = document.getElementById('startCameraBtn');
const captureBtn = document.getElementById('captureBtn');
const retakeBtn = document.getElementById('retakeBtn');
const fallbackInput = document.getElementById('cameraInputFallback');
const aiLoading = document.getElementById('aiLoading');
const placeholder = document.getElementById('cameraPlaceholder');
const resultCard = document.getElementById('resultCard');
const recentList = document.getElementById('recentList');
const cameraCapabilityStatus = document.getElementById('cameraCapabilityStatus');
const torchSupportStatus = document.getElementById('torchSupportStatus');
const fillLightStatus = document.getElementById('fillLightStatus');
const exposureStatus = document.getElementById('exposureStatus');
const torchBtn = document.getElementById('torchBtn');
const torchHint = document.getElementById('torchHint');
const lowLightBanner = document.getElementById('lowLightBanner');
const lowLightText = document.getElementById('lowLightText');
const darkRetryActions = document.getElementById('darkRetryActions');
const forceSubmitBtn = document.getElementById('forceSubmitBtn');
const cameraAssistPanel = document.getElementById('cameraAssistPanel');
const cameraAssistHint = document.getElementById('cameraAssistHint');
const cameraAssistSummaryText = document.getElementById('cameraAssistSummaryText');

let stream;
let activeTrack = null;
let capturedBlob = null;
let correctedPreviewUrl = null;
let previewMonitorTimer = null;
let lastPreviewAnalysisAt = 0;
let trendChart;
let dailyChart;
let timeChart;
let noteState = { note:'', diet:'', exercise:'', behavior:'' };
let forceSubmitDarkPhoto = false;
let cameraCapabilities = {
  hasStream: false,
  torch: false,
  fillLight: false,
  exposureCompensation: false
};
let torchEnabled = false;
let photoMetrics = null;
let previewMetrics = null;

function renderBristolScale(active) {
  const scale = document.getElementById('bristolScale');
  scale.innerHTML = [1,2,3,4,5,6,7].map(i => {
    const isActive = i === active;
    const col = BRISTOL_COLORS[i - 1];
    return `<div class="bristol-type ${isActive ? 'active' : ''}" style="${isActive ? `border-color:${col};` : ''}">
      <div class="num" style="${isActive ? `color:${col}` : ''}">${i}</div>
      <div class="label">${BRISTOL_LABELS[i - 1]}</div>
    </div>`;
  }).join('');

  const desc = document.getElementById('bristolDesc');
  desc.textContent = active ? `Type ${active} — ${BRISTOL_LABELS[active - 1]}` : '';
}

function renderColorDisplay(color) {
  const el = document.getElementById('colorDisplay');
  const swatch = COLOR_SWATCHES[color] || '#888';
  el.innerHTML = `<span class="color-swatch" style="background:${swatch}"></span><strong>${color || '-'}</strong>`;
}

function renderFeatures(features) {
  const section = document.getElementById('featuresSection');
  const badges = document.getElementById('featureBadges');
  const active = Object.entries(features || {}).filter(([,v]) => v);
  if (!active.length) { section.style.display = 'none'; return; }
  section.style.display = 'block';
  badges.innerHTML = active.map(([k]) => {
    const warn = FEATURE_WARNING.has(k);
    return `<span class="feature-badge ${warn ? 'warning' : 'normal'}">${FEATURE_LABELS[k] || k}</span>`;
  }).join('');
}

function renderAdvice(advice) {
  const section = document.getElementById('adviceSection');
  const list = document.getElementById('adviceList');
  if (!Array.isArray(advice) || !advice.length) { section.style.display = 'none'; return; }
  section.style.display = 'block';
  list.innerHTML = advice.map(a => `<li>${a}</li>`).join('');
}

function renderAIResult(result) {
  resultCard.style.display = 'block';
  renderBristolScale(result.bristol_type);
  renderColorDisplay(result.color);
  renderFeatures(result.features);
  document.getElementById('aiDesc').textContent = result.status_text || '-';
  renderAdvice(result.advice || []);
  resultCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function renderRecentRecord(r) {
  const photo = (r.photos || [])[0];
  const imgHtml = photo
    ? `<div class="sensitive-thumb">
         <img class="thumb" src="${photo}" onclick="window.open('${photo}')" style="cursor:pointer" alt="record photo" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'thumb-placeholder',innerText:'圖片不可用'}));" />
         <div class="sensitive-overlay"></div>
         <button class="sensitive-btn" onclick="event.stopPropagation(); revealThumb(this)">看看</button>
       </div>`
    : '<div class="thumb-placeholder">無照片</div>';

  const features = Object.entries(r.features || {}).filter(([,v]) => v)
    .map(([k]) => `<span class="feature-badge-sm ${FEATURE_WARNING.has(k) ? 'warning' : 'normal'}">${FEATURE_LABELS[k] || k}</span>`)
    .join('');

  const alertLevel = r.alert_level || 'green';
  const bristolColor = r.bristol_type ? BRISTOL_COLORS[r.bristol_type - 1] : '#86bdd1';
  const colorSwatch = r.color && COLOR_SWATCHES[r.color]
    ? `<span class="color-swatch-sm" style="background:${COLOR_SWATCHES[r.color]}"></span>`
    : '';

  return `
    <div class="record-item">
      <div class="record-left">
        ${imgHtml}
        <div class="record-alert-dot" style="background:var(--alert-${alertLevel})"></div>
      </div>
      <div class="record-info">
        <div class="record-time">${r.recorded_at_taipei || formatDateTime(r.recorded_at)}</div>
        ${r.bristol_type
          ? `<div class="record-bristol" style="color:${bristolColor}">Bristol ${r.bristol_type} — ${BRISTOL_LABELS[r.bristol_type - 1]}</div>`
          : `<div class="record-bristol" style="color:#86bdd1">${r.ai_status === 'manual' ? '未填寫分型' : (r.ai_status === 'error' ? 'AI 分析失敗' : 'AI 分析中...')}</div>`}
        ${r.color ? `<div class="record-color">${colorSwatch}${r.color}</div>` : ''}
        ${features ? `<div class="feature-badges-row">${features}</div>` : ''}
        ${r.note ? `<div class="record-desc">備註：${r.note}</div>` : ''}
        ${r.status_text ? `<div class="record-desc">${r.status_text}</div>` : ''}
      </div>
    </div>`;
}

function setCapabilityBadge(el, supported, textSupported, textUnsupported) {
  if (!el) return;
  el.textContent = supported ? textSupported : textUnsupported;
  el.className = `capability-pill ${supported ? 'supported' : 'unsupported'}`;
}

function updateAssistSummary() {
  if (!cameraAssistSummaryText) return;

  if (!cameraCapabilities.hasStream) {
    cameraAssistSummaryText.textContent = '預設收合；需要時可查看補光與低光狀態';
    return;
  }

  if (photoMetrics?.isTooDark) {
    cameraAssistSummaryText.textContent = '目前照片過暗，建議展開查看補光與重拍建議';
    return;
  }

  if (previewMetrics?.isTooDark || previewMetrics?.needsWarning) {
    cameraAssistSummaryText.textContent = '目前偵測畫面偏暗，可展開查看補光與亮度提示';
    return;
  }

  if (cameraCapabilities.torch) {
    cameraAssistSummaryText.textContent = torchEnabled ? '補光已開啟，可直接拍照' : '裝置支援補光，需要時可展開開啟';
    return;
  }

  cameraAssistSummaryText.textContent = '拍攝環境正常；需要時可展開查看裝置支援狀態';
}

function setAssistHint(message = '', { show = false, expand = false } = {}) {
  if (cameraAssistHint) {
    cameraAssistHint.textContent = message;
    cameraAssistHint.style.display = show && message ? 'block' : 'none';
  }
  if (expand && cameraAssistPanel) cameraAssistPanel.open = true;
  updateAssistSummary();
}

function updateCapabilityUI() {
  if (!cameraCapabilityStatus) return;
  const ready = cameraCapabilities.hasStream;
  cameraCapabilityStatus.textContent = ready
    ? '相機已啟動，已檢查裝置 capability。'
    : '尚未啟動相機；capability 會在授權後檢查。';

  setCapabilityBadge(torchSupportStatus, cameraCapabilities.torch, 'Torch：支援', 'Torch：不支援');
  setCapabilityBadge(fillLightStatus, cameraCapabilities.fillLight, 'Fill light：可請求', 'Fill light：不可用');
  setCapabilityBadge(exposureStatus, cameraCapabilities.exposureCompensation, '曝光：可調整', '曝光：不可調整');

  if (torchBtn) {
    torchBtn.style.display = ready ? 'inline-block' : 'none';
    torchBtn.disabled = !cameraCapabilities.torch;
    torchBtn.textContent = torchEnabled ? '關閉補光' : '開啟補光';
  }

  if (torchHint) {
    if (!ready) {
      torchHint.textContent = '啟動相機後會顯示此裝置是否支援補光與曝光能力。';
    } else if (cameraCapabilities.torch) {
      torchHint.textContent = '此裝置支援 torch，可在拍照前手動開啟補光。';
    } else if (cameraCapabilities.fillLight) {
      torchHint.textContent = '裝置不提供持續 torch，但瀏覽器回報可請求 fill light；實際亮度仍依系統相機與瀏覽器而定。';
    } else {
      torchHint.textContent = '此裝置 / 瀏覽器未提供 torch。iPhone 與部分瀏覽器常見此限制；請移到更亮處或改用系統相機拍攝。';
    }
  }

  updateAssistSummary();
}

function resetLowLightUI() {
  previewMetrics = null;
  photoMetrics = null;
  forceSubmitDarkPhoto = false;
  lowLightBanner?.classList.remove('warning', 'danger');
  if (lowLightText) lowLightText.textContent = '目前尚未偵測亮度';
  if (darkRetryActions) darkRetryActions.style.display = 'none';
  if (forceSubmitBtn) forceSubmitBtn.disabled = false;
  setAssistHint('', { show: false });
}

function updateLowLightUI(metrics, { source = 'preview', fromCapture = false } = {}) {
  if (!lowLightBanner || !lowLightText) return;
  if (!metrics) {
    lowLightBanner.classList.remove('warning', 'danger');
    lowLightText.textContent = '目前尚未偵測亮度';
    if (darkRetryActions) darkRetryActions.style.display = 'none';
    updateAssistSummary();
    return;
  }

  const sourceLabel = source === 'capture' ? '拍照結果' : '預覽亮度';
  const detail = `${sourceLabel}亮度 ${Math.round(metrics.averageLuma)}/255`;

  lowLightBanner.classList.remove('warning', 'danger');
  if (metrics.isTooDark) {
    lowLightBanner.classList.add('danger');
    lowLightText.textContent = `⚠️ ${detail}，畫面過暗，建議開補光或重拍，避免 AI 把顏色誤判成黑色。`;
    if (darkRetryActions && fromCapture) darkRetryActions.style.display = 'flex';
    setAssistHint(
      fromCapture
        ? '這張照片偏暗，建議展開「拍攝輔助」查看補光與重拍建議。'
        : '目前預覽偏暗，可展開「拍攝輔助」查看補光與低光提示。',
      { show: true, expand: fromCapture }
    );
  } else if (metrics.needsWarning) {
    lowLightBanner.classList.add('warning');
    lowLightText.textContent = `⚠️ ${detail}，偏暗，建議靠近光源或開補光再拍。`;
    if (darkRetryActions) darkRetryActions.style.display = 'none';
    setAssistHint('畫面有點暗，可展開「拍攝輔助」視需要開啟補光。', { show: true, expand: false });
  } else {
    lowLightText.textContent = `✅ ${detail}，亮度足夠。`;
    if (darkRetryActions) darkRetryActions.style.display = 'none';
    setAssistHint('', { show: false, expand: false });
  }

  updateAssistSummary();
}

function evaluateBrightness(imageData) {
  const { data, width, height } = imageData;
  const strideX = Math.max(1, Math.floor(width / 48));
  const strideY = Math.max(1, Math.floor(height / 48));
  let totalLuma = 0;
  let pixelCount = 0;

  for (let y = 0; y < height; y += strideY) {
    for (let x = 0; x < width; x += strideX) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      totalLuma += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      pixelCount++;
    }
  }

  const averageLuma = pixelCount ? totalLuma / pixelCount : 0;
  return {
    averageLuma,
    needsWarning: averageLuma < BRIGHTNESS_THRESHOLDS.warn,
    isTooDark: averageLuma < BRIGHTNESS_THRESHOLDS.dark
  };
}

function createWorkingCanvas(width, height) {
  const workCanvas = document.createElement('canvas');
  workCanvas.width = width;
  workCanvas.height = height;
  return workCanvas;
}

function analyzeCurrentVideoFrame() {
  if (!video.videoWidth || !video.videoHeight || video.readyState < 2) return null;
  const sampleWidth = 160;
  const sampleHeight = Math.max(90, Math.round(sampleWidth * (video.videoHeight / video.videoWidth)));
  const sampleCanvas = createWorkingCanvas(sampleWidth, sampleHeight);
  const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, sampleWidth, sampleHeight);
  return evaluateBrightness(ctx.getImageData(0, 0, sampleWidth, sampleHeight));
}

function applyAutoCorrection(sourceCanvas, metrics) {
  const correctedCanvas = createWorkingCanvas(sourceCanvas.width, sourceCanvas.height);
  const ctx = correctedCanvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(sourceCanvas, 0, 0);
  const imageData = ctx.getImageData(0, 0, correctedCanvas.width, correctedCanvas.height);
  const data = imageData.data;
  const averageLuma = metrics?.averageLuma ?? BRIGHTNESS_THRESHOLDS.target;
  const lift = clamp((BRIGHTNESS_THRESHOLDS.target - averageLuma) * 0.9, 0, 62);
  const contrast = clamp(1 + (BRIGHTNESS_THRESHOLDS.target - averageLuma) / 170, 1, 1.42);
  const gamma = clamp(1 - (BRIGHTNESS_THRESHOLDS.target - averageLuma) / 240, 0.72, 1);

  for (let i = 0; i < data.length; i += 4) {
    for (let channel = 0; channel < 3; channel++) {
      const original = data[i + channel];
      const lifted = clamp(original + lift, 0, 255);
      const contrasted = clamp((lifted - 128) * contrast + 128, 0, 255);
      const gammaAdjusted = 255 * Math.pow(contrasted / 255, gamma);
      data[i + channel] = clamp(Math.round(gammaAdjusted), 0, 255);
    }
  }

  ctx.putImageData(imageData, 0, 0);
  const correctedMetrics = evaluateBrightness(ctx.getImageData(0, 0, correctedCanvas.width, correctedCanvas.height));
  return { correctedCanvas, correctedMetrics, correction: { lift, contrast, gamma } };
}

async function setTorch(nextState) {
  if (!activeTrack || !cameraCapabilities.torch) return false;
  try {
    await activeTrack.applyConstraints({ advanced: [{ torch: nextState }] });
    torchEnabled = nextState;
    updateCapabilityUI();
    formMsg.textContent = torchEnabled ? '💡 補光已開啟' : '💡 補光已關閉';
    return true;
  } catch (err) {
    console.warn('Failed to toggle torch:', err);
    formMsg.textContent = '⚠️ 裝置宣告支援 torch，但目前無法切換，請改到更亮處或使用系統相機';
    torchEnabled = false;
    updateCapabilityUI();
    return false;
  }
}

function detectCapabilities(track) {
  const capabilities = track?.getCapabilities?.() || {};
  const fillLightModes = Array.isArray(capabilities.fillLightMode) ? capabilities.fillLightMode : [];
  const torch = Boolean(capabilities.torch);
  const fillLight = fillLightModes.includes('flash') || fillLightModes.includes('off') || fillLightModes.includes('auto') || fillLightModes.includes('manual');
  const exposureCompensation = typeof capabilities.exposureCompensation === 'object'
    || typeof capabilities.exposureCompensation === 'number'
    || ('exposureCompensation' in capabilities);

  cameraCapabilities = {
    hasStream: Boolean(track),
    torch,
    fillLight,
    exposureCompensation
  };
  if (!torch) torchEnabled = false;
  updateCapabilityUI();
}

function clearCorrectedPreviewUrl() {
  if (correctedPreviewUrl) {
    URL.revokeObjectURL(correctedPreviewUrl);
    correctedPreviewUrl = null;
  }
}

async function previewMonitorTick() {
  if (!stream || video.style.display === 'none') return;
  const now = Date.now();
  if (now - lastPreviewAnalysisAt < PREVIEW_ANALYSIS_INTERVAL_MS) return;
  lastPreviewAnalysisAt = now;
  const metrics = analyzeCurrentVideoFrame();
  if (!metrics) return;
  previewMetrics = metrics;
  if (!photoMetrics) updateLowLightUI(metrics, { source: 'preview' });
}

function startPreviewMonitor() {
  if (previewMonitorTimer) clearInterval(previewMonitorTimer);
  previewMonitorTimer = setInterval(previewMonitorTick, PREVIEW_ANALYSIS_INTERVAL_MS);
}

function stopPreviewMonitor() {
  if (previewMonitorTimer) {
    clearInterval(previewMonitorTimer);
    previewMonitorTimer = null;
  }
}

async function checkEnv() {
  try {
    const res = await fetch('/api/config');
    const cfg = await res.json();
    if (cfg.ok) return true;
    envCard.style.display = 'block';
    envMsg.innerHTML = `缺少必要環境變數：<strong>${cfg.missing.join(', ')}</strong>`;
    return false;
  } catch {
    envCard.style.display = 'block';
    envMsg.textContent = '無法讀取環境狀態，請確認後端是否正常啟動';
    return false;
  }
}

async function loadSummary() {
  try {
    const res = await fetch('/api/analytics/summary');
    if (!res.ok) return null;
    const s = await res.json();
    alertBadge.className = `badge ${s.alert.level}`;
    alertBadge.textContent = levelText(s.alert.level);
    alertReason.textContent = s.alert.reason;
    todayCountEl.textContent = s.todayCount ?? 0;
    return s;
  } catch {
    return null;
  }
}

async function loadRecent(summary) {
  const rows = summary?.recentRecords;
  if (Array.isArray(rows)) {
    recentList.innerHTML = rows.slice(0, RECENT_LIMIT).map(renderRecentRecord).join('') ||
      '<p style="color:#86bdd1;font-size:14px">尚無紀錄</p>';
    return;
  }
  try {
    const res = await fetch('/api/records');
    if (!res.ok) return;
    const fetchedRows = await res.json();
    recentList.innerHTML = fetchedRows.slice(0, RECENT_LIMIT).map(renderRecentRecord).join('') ||
      '<p style="color:#86bdd1;font-size:14px">尚無紀錄</p>';
  } catch {}
}

function renderTrend(summary) {
  if (!summary?.recentTrend?.length) return;
  const card = document.getElementById('trendCard');
  card.style.display = 'block';

  const labels = summary.recentTrend.map(x =>
    formatDateTime(x.recordedAt, { month: '2-digit', day: '2-digit' })
  );
  const data = summary.recentTrend.map(x => x.bristolType);
  const pointColors = data.map(t => BRISTOL_COLORS[(t || 4) - 1]);

  if (trendChart) trendChart.destroy();
  trendChart = new Chart(document.getElementById('trendChart'), {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Bristol 分型',
        data,
        borderColor: '#3ddcff',
        backgroundColor: 'rgba(61,220,255,.08)',
        pointBackgroundColor: pointColors,
        pointRadius: 7,
        pointHoverRadius: 9,
        tension: 0.35
      }]
    },
    options: {
      responsive: true,
      scales: {
        y: {
          min: 1, max: 7,
          ticks: { stepSize: 1, color: '#86bdd1', callback: v => `${v} — ${BRISTOL_LABELS[v - 1] || ''}` },
          grid: { color: 'rgba(130,180,205,.1)' }
        },
        x: { ticks: { color: '#86bdd1' }, grid: { color: 'rgba(130,180,205,.1)' } }
      },
      plugins: {
        legend: { labels: { color: '#dff8ff' } },
        tooltip: {
          callbacks: {
            label: ctx => `Bristol ${ctx.parsed.y} — ${BRISTOL_LABELS[(ctx.parsed.y || 1) - 1]}`
          }
        }
      }
    }
  });
}

function renderDailyChart(summary) {
  const rows = summary?.dailyCounts || [];
  if (dailyChart) dailyChart.destroy();
  dailyChart = new Chart(document.getElementById('dailyCountChart'), {
    type: 'bar',
    data: {
      labels: rows.map(r => r.day.slice(5)),
      datasets: [{
        label: '次數',
        data: rows.map(r => r.count),
        backgroundColor: 'rgba(61,220,255,.55)',
        borderColor: '#3ddcff',
        borderWidth: 1,
        borderRadius: 6
      }]
    },
    options: {
      responsive: true,
      scales: {
        y: { beginAtZero: true, ticks: { precision: 0, color: '#86bdd1' }, grid: { color: 'rgba(130,180,205,.1)' } },
        x: { ticks: { color: '#86bdd1', maxRotation: 0, autoSkip: true, maxTicksLimit: 10 }, grid: { display: false } }
      },
      plugins: { legend: { labels: { color: '#dff8ff' } } }
    }
  });
}

function renderTimeDistributionChart(summary) {
  const rows = summary?.hourlyDistribution || [];
  if (timeChart) timeChart.destroy();
  timeChart = new Chart(document.getElementById('timeDistributionChart'), {
    type: 'bar',
    data: {
      labels: rows.map(r => `${String(r.hour).padStart(2, '0')}:00`),
      datasets: [{
        label: '該時段次數',
        data: rows.map(r => r.count),
        backgroundColor: 'rgba(120,196,230,.45)',
        borderColor: '#8ce7ff',
        borderWidth: 1,
        borderRadius: 4
      }]
    },
    options: {
      responsive: true,
      scales: {
        y: { beginAtZero: true, ticks: { precision: 0, color: '#86bdd1' }, grid: { color: 'rgba(130,180,205,.1)' } },
        x: { ticks: { color: '#86bdd1', autoSkip: true, maxTicksLimit: 12 }, grid: { display: false } }
      },
      plugins: { legend: { labels: { color: '#dff8ff' } } }
    }
  });
}

async function refreshDashboard() {
  const summary = await loadSummary();
  await loadRecent(summary);
  renderTrend(summary);
  renderDailyChart(summary || { dailyCounts: [] });
  renderTimeDistributionChart(summary || { hourlyDistribution: [] });
}

async function startCamera() {
  placeholder.style.display = 'none';
  resetLowLightUI();
  try {
    stopCamera();
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 960 }
      },
      audio: false
    });
    activeTrack = stream.getVideoTracks?.()[0] || null;
    video.srcObject = stream;
    await video.play?.();
    video.style.display = 'block';
    photoPreview.style.display = 'none';
    retakeBtn.style.display = 'none';
    detectCapabilities(activeTrack);
    startPreviewMonitor();
    formMsg.textContent = '✅ 相機已啟動，按圓形按鈕拍照';
  } catch {
    cameraCapabilities = { hasStream: false, torch: false, fillLight: false, exposureCompensation: false };
    updateCapabilityUI();
    formMsg.textContent = '⚠️ 無法啟動相機，改用系統相機模式';
    fallbackInput.click();
  }
}

function capturePhoto() {
  if (!video.srcObject) return;
  const w = video.videoWidth || 720;
  const h = video.videoHeight || 960;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, w, h);

  const rawMetrics = evaluateBrightness(ctx.getImageData(0, 0, w, h));
  const { correctedCanvas, correctedMetrics, correction } = applyAutoCorrection(canvas, rawMetrics);
  photoMetrics = {
    ...correctedMetrics,
    rawAverageLuma: rawMetrics.averageLuma,
    correctedAverageLuma: correctedMetrics.averageLuma,
    correction
  };
  updateLowLightUI(photoMetrics, { source: 'capture', fromCapture: true });
  forceSubmitDarkPhoto = false;

  clearCorrectedPreviewUrl();
  correctedCanvas.toBlob(blob => {
    if (!blob) {
      formMsg.textContent = '❌ 拍照失敗，請重拍';
      return;
    }
    capturedBlob = blob;
    correctedPreviewUrl = URL.createObjectURL(blob);
    photoPreview.src = correctedPreviewUrl;
    photoPreview.style.display = 'block';
    video.style.display = 'none';
    retakeBtn.style.display = 'inline-block';
    formMsg.textContent = photoMetrics.isTooDark
      ? '⚠️ 照片過暗，建議先重拍或開補光後再送出'
      : `✅ 已拍照，已自動校正亮度（${Math.round(photoMetrics.rawAverageLuma)} → ${Math.round(photoMetrics.correctedAverageLuma)}）`;
  }, 'image/jpeg', 0.92);
}

function stopCamera() {
  stopPreviewMonitor();
  if (stream) {
    stream.getTracks().forEach(t => t.stop());
    stream = null;
  }
  activeTrack = null;
  torchEnabled = false;
  cameraCapabilities = { hasStream: false, torch: false, fillLight: false, exposureCompensation: false };
  updateCapabilityUI();
}

startCameraBtn?.addEventListener('click', startCamera);
captureBtn?.addEventListener('click', capturePhoto);
retakeBtn?.addEventListener('click', async () => {
  capturedBlob = null;
  clearCorrectedPreviewUrl();
  await startCamera();
});
torchBtn?.addEventListener('click', async () => {
  if (!cameraCapabilities.torch) {
    formMsg.textContent = '⚠️ 此裝置不支援 torch；請移到更亮處或使用系統相機';
    return;
  }
  await setTorch(!torchEnabled);
});
forceSubmitBtn?.addEventListener('click', async () => {
  forceSubmitDarkPhoto = true;
  darkRetryActions.style.display = 'none';
  formMsg.textContent = '⚠️ 你選擇仍送出偏暗照片；系統會使用校正後影像，但結果可信度可能下降';
});

fallbackInput?.addEventListener('change', e => {
  const file = e.target.files?.[0];
  if (!file) return;
  capturedBlob = file;
  clearCorrectedPreviewUrl();
  correctedPreviewUrl = URL.createObjectURL(file);
  photoPreview.src = correctedPreviewUrl;
  photoPreview.style.display = 'block';
  video.style.display = 'none';
  placeholder.style.display = 'none';
  photoMetrics = null;
  previewMetrics = null;
  forceSubmitDarkPhoto = true;
  updateLowLightUI(null);
  if (lowLightText) {
    lowLightText.textContent = '已改用系統相機 / 檔案上傳模式；此模式無法即時偵測 torch 與預覽亮度。';
  }
  setAssistHint('目前為系統相機 / 檔案上傳模式；若要用 Web 補光偵測，請改回啟動相機。', { show: true });
  formMsg.textContent = '✅ 已取得照片，按「送出分析」';
});

form.addEventListener('submit', async e => {
  e.preventDefault();
  if (!capturedBlob) { formMsg.textContent = '❌ 請先拍照'; return; }

  if (photoMetrics?.isTooDark && !forceSubmitDarkPhoto) {
    updateLowLightUI(photoMetrics, { source: 'capture', fromCapture: true });
    formMsg.textContent = '⚠️ 目前照片過暗，請先重拍、開補光，或按「仍送出這張」';
    return;
  }

  photoPreview.style.display = 'none';
  video.style.display = 'none';
  aiLoading.style.display = 'flex';
  document.getElementById('submitBtn').disabled = true;
  formMsg.textContent = 'AI 分析中，請稍候（約 5-15 秒）...';
  resultCard.style.display = 'none';

  const fd = new FormData();
  fd.append('photos', capturedBlob, `capture_${Date.now()}.jpg`);
  fd.append('recordedAt', getCurrentLocalDateTimeValue());
  fd.append('note', noteState.note);
  fd.append('diet', noteState.diet);
  fd.append('exercise', noteState.exercise);
  fd.append('behavior', noteState.behavior);

  try {
    const res = await fetch('/api/records', { method: 'POST', body: fd });
    const result = await res.json();

    aiLoading.style.display = 'none';
    document.getElementById('submitBtn').disabled = false;

    if (!res.ok) {
      formMsg.textContent = `❌ ${result.error || '失敗'}`;
      photoPreview.style.display = 'block';
      return;
    }

    if (result.ai_status === 'done') {
      renderAIResult(result);
      formMsg.textContent = `✅ AI 分析完成（${formatDateTime(new Date())}）`;
    } else {
      formMsg.textContent = result.ai_error
        ? `⚠️ AI 分析失敗：${result.ai_error}`
        : '✅ 已送出（AI 分析遇到問題，照片已儲存）';
    }

    capturedBlob = null;
    clearCorrectedPreviewUrl();
    fallbackInput.value = '';
    await startCamera();
    await refreshDashboard();
  } catch (err) {
    aiLoading.style.display = 'none';
    document.getElementById('submitBtn').disabled = false;
    formMsg.textContent = `❌ 錯誤：${err.message}`;
  }
});

saveWithNoteBtn?.addEventListener('click', () => {
  const fd = new FormData(noteForm);
  noteState = {
    note: (fd.get('note') || '').toString(),
    diet: (fd.get('diet') || '').toString(),
    exercise: (fd.get('exercise') || '').toString(),
    behavior: (fd.get('behavior') || '').toString()
  };
  formMsg.textContent = '✅ 備註已儲存，下次拍照送出會帶入';
});

manualEntryForm?.addEventListener('submit', async e => {
  e.preventDefault();
  manualEntryMsg.textContent = '送出中...';
  const fd = new FormData(manualEntryForm);
  const recordedAtLocal = fd.get('recordedAt');
  if (!recordedAtLocal) {
    manualEntryMsg.textContent = '❌ 請先填寫上廁所時間';
    return;
  }

  // 轉換 datetime-local 值為 UTC ISO 字符串
  try {
    // recordedAtLocal 格式：YYYY-MM-DDTHH:mm（一律以 Asia/Taipei 解讀，避免裝置時區影響）
    const [datePart, timePart] = recordedAtLocal.split('T');
    const [y, mo, da] = datePart.split('-').map(Number);
    const [h, mi] = timePart.split(':').map(Number);
    const utcMs = Date.UTC(y, mo - 1, da, h - 8, mi);
    fd.set('recordedAt', new Date(utcMs).toISOString());
  } catch (err) {
    manualEntryMsg.textContent = '❌ 時間格式錯誤';
    return;
  }

  try {
    const res = await fetch('/api/records', { method: 'POST', body: fd });
    const result = await res.json();
    if (!res.ok) {
      manualEntryMsg.textContent = `❌ ${result.error || '建立失敗'}`;
      return;
    }

    manualEntryForm.reset();
    manualEntryForm.elements.recordedAt.value = getLocalDateTimeInputValue();
    manualEntryMsg.textContent = result.ai_status === 'done'
      ? '✅ 補登成功，已完成 AI 分析'
      : '✅ 補登成功，紀錄已建立';
    if (result.ai_status === 'done') renderAIResult(result);
    await refreshDashboard();
  } catch (err) {
    manualEntryMsg.textContent = `❌ ${err.message}`;
  }
});

cameraAssistPanel?.addEventListener('toggle', () => {
  updateAssistSummary();
});

(async () => {
  manualEntryForm.elements.recordedAt.value = getLocalDateTimeInputValue();
  updateCapabilityUI();
  resetLowLightUI();
  await checkEnv();
  await refreshDashboard();
})();

window.addEventListener('beforeunload', () => {
  clearCorrectedPreviewUrl();
  stopCamera();
});
window.revealThumb = revealThumb;
