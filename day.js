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
const LEVEL_TEXT = {
  green:'綠色（低風險）', yellow:'黃色（觀察）', orange:'橘色（警戒）', red:'紅色（高風險）'
};
const APP_TIMEZONE = 'Asia/Taipei';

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

function formatDate(value, options = {}) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: APP_TIMEZONE,
    ...options
  }).format(new Date(value));
}

function toDatetimeLocalValue(value) {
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

async function deleteRecord(id) {
  if (!confirm('確定刪除此筆紀錄？此動作無法復原。')) return;
  const res = await fetch(`/api/records/${id}`, { method: 'DELETE' });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    alert(`刪除失敗：${data.error || '未知錯誤'}`);
    return;
  }
  await loadDay();
}

function togglePhotos(btn, recordId) {
  const el = document.getElementById(`photos-${recordId}`);
  if (!el) return;
  const hidden = el.classList.toggle('photo-guarded');
  btn.textContent = hidden ? '顯示原圖' : '隱藏原圖';
}

function populateEditForm(record) {
  const form = document.getElementById('dayEntryForm');
  form.recordId.value = record.id;
  form.recordedAt.value = toDatetimeLocalValue(record.recorded_at);
  form.note.value = record.note || '';
  form.diet.value = record.diet || '';
  form.exercise.value = record.exercise || '';
  form.behavior.value = record.behavior || '';
  document.getElementById('entryFormTitle').textContent = `編輯紀錄 #${record.id}`;
  document.getElementById('dayEntrySubmitBtn').textContent = '儲存修改';
  document.getElementById('cancelEditBtn').style.display = 'inline-block';
  document.getElementById('dayEntryMsg').textContent = '已載入此筆紀錄，可更新時間、備註與照片';
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function resetForm() {
  const form = document.getElementById('dayEntryForm');
  form.reset();
  form.recordId.value = '';
  form.recordedAt.value = toDatetimeLocalValue();
  document.getElementById('entryFormTitle').textContent = '補登 / 新增紀錄';
  document.getElementById('dayEntrySubmitBtn').textContent = '新增紀錄';
  document.getElementById('cancelEditBtn').style.display = 'none';
}

const params = new URLSearchParams(location.search);
const date = params.get('date') || formatDate(new Date());

document.title = `Dr.Stool｜${date}`;
document.getElementById('dayTitle').textContent = `📅 ${date}`;

function renderRecord(r) {
  const photos = (r.photos || []).map(p =>
    `<a href="${p}" target="_blank"><img class="thumb large" src="${p}" alt="stool photo" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'thumb-placeholder',innerText:'圖片不可用'}));" /></a>`
  ).join('');

  const features = Object.entries(r.features || {}).filter(([,v]) => v)
    .map(([k]) => `<span class="feature-badge ${FEATURE_WARNING.has(k) ? 'warning' : 'normal'}">${FEATURE_LABELS[k] || k}</span>`)
    .join('');

  const bristolColor = r.bristol_type ? BRISTOL_COLORS[r.bristol_type - 1] : '#86bdd1';
  const colorSwatch = r.color && COLOR_SWATCHES[r.color]
    ? `<span class="color-swatch" style="background:${COLOR_SWATCHES[r.color]}"></span>`
    : '';
  const alertLevel = r.alert_level || 'green';

  const bristolScale = r.bristol_type
    ? [1,2,3,4,5,6,7].map(i => {
        const isActive = i === r.bristol_type;
        const col = BRISTOL_COLORS[i - 1];
        return `<div class="bristol-type ${isActive ? 'active' : ''}" style="${isActive ? `border-color:${col};` : ''}">
          <div class="num" style="${isActive ? `color:${col}` : ''}">${i}</div>
          <div class="label">${BRISTOL_LABELS[i - 1]}</div>
        </div>`;
      }).join('')
    : '';

  return `
    <section class="card">
      <div class="record-header">
        <span class="record-time-lg">${r.recorded_at_taipei || formatDateTime(r.recorded_at)}</span>
        <div class="inline-actions">
          <span class="badge ${alertLevel}">${LEVEL_TEXT[alertLevel]}</span>
          <button onclick="populateEditRecord(${r.id})" class="btn-secondary btn-sm">編輯</button>
          <button onclick="deleteRecord(${r.id})" class="btn-danger btn-sm">刪除</button>
        </div>
      </div>

      ${photos ? `<div style="margin-bottom:8px;"><button onclick="togglePhotos(this, ${r.id})" class="review-link btn-sm">顯示原圖</button></div><div id="photos-${r.id}" class="photo-row photo-guarded">${photos}</div>` : '<div class="small">目前無照片</div>'}

      ${bristolScale ? `
        <div class="result-section">
          <div class="result-label">Bristol 分型</div>
          <div class="bristol-scale">${bristolScale}</div>
          <p class="bristol-desc">Type ${r.bristol_type} — ${BRISTOL_LABELS[r.bristol_type - 1]}</p>
        </div>` : ''}

      <div class="detail-grid">
        <div class="detail-item">
          <div class="small">記錄時間</div>
          <strong style="display:block;margin-top:4px;">${r.recorded_at_taipei || formatDateTime(r.recorded_at)}</strong>
        </div>
        ${r.color ? `
          <div class="detail-item">
            <div class="small">顏色</div>
            <strong style="display:flex;align-items:center;gap:6px;margin-top:4px;">${colorSwatch}${r.color}</strong>
          </div>` : ''}
        ${r.bristol_type ? `
          <div class="detail-item">
            <div class="small">分型說明</div>
            <strong style="color:${bristolColor};margin-top:4px;display:block;">Type ${r.bristol_type}</strong>
            <div style="font-size:12px;color:#9fd3e5;">${BRISTOL_LABELS[r.bristol_type - 1]}</div>
          </div>` : ''}
      </div>

      ${features ? `<div class="feature-badges" style="margin-top:6px;">${features}</div>` : ''}

      ${(r.note || r.diet || r.exercise || r.behavior) ? `
        <div class="ai-desc-box">
          <div class="small">補充欄位</div>
          <div class="meta-stack">
            ${r.note ? `<div><strong>備註：</strong>${r.note}</div>` : ''}
            ${r.diet ? `<div><strong>飲食：</strong>${r.diet}</div>` : ''}
            ${r.exercise ? `<div><strong>運動：</strong>${r.exercise}</div>` : ''}
            ${r.behavior ? `<div><strong>行為：</strong>${r.behavior}</div>` : ''}
          </div>
        </div>` : ''}

      ${r.status_text ? `
        <div class="ai-desc-box">
          <div class="small">AI 說明</div>
          <p style="margin:4px 0 0;font-size:14px;line-height:1.65;">${r.status_text}</p>
        </div>` : ''}

      ${Array.isArray(r.advice) && r.advice.length ? `
        <div class="ai-desc-box">
          <div class="small">醫師建議</div>
          <ul class="advice-list" style="margin-top:4px;">
            ${r.advice.map(a => `<li>${a}</li>`).join('')}
          </ul>
        </div>` : ''}

      ${r.ai_status === 'error' ? `<div style="color:#ef9a9a;font-size:13px;margin-top:8px;">⚠️ AI 分析失敗：${r.ai_error || '未知錯誤'}</div>` : ''}
    </section>`;
}

async function loadDay() {
  try {
    const res = await fetch(`/api/records/by-date?date=${date}`);
    const records = await res.json();

    if (!res.ok) {
      document.getElementById('dayRecords').innerHTML = `<div class="card"><p style="color:#ef9a9a;">讀取失敗：${records.error || '未知錯誤'}</p></div>`;
      return;
    }

    window.__dayRecords = records;
    document.getElementById('dayCount').textContent = records.length;

    const done = records.filter(r => r.ai_status === 'done' && r.bristol_type);
    document.getElementById('dayAvgBristol').textContent = done.length
      ? (done.reduce((s, r) => s + r.bristol_type, 0) / done.length).toFixed(1)
      : '-';

    const levels = records.map(r => r.alert_level || 'green');
    let dayLevel = 'green';
    if (levels.includes('red')) dayLevel = 'red';
    else if (levels.includes('orange')) dayLevel = 'orange';
    else if (levels.includes('yellow')) dayLevel = 'yellow';
    document.getElementById('dayAlert').innerHTML = `<span class="badge ${dayLevel}">${LEVEL_TEXT[dayLevel]}</span>`;

    document.getElementById('dayRecords').innerHTML = records.length
      ? records.map(renderRecord).join('')
      : '<div class="card"><p style="color:#86bdd1;text-align:center;padding:20px;">這天沒有紀錄</p></div>';
  } catch (err) {
    document.getElementById('dayRecords').innerHTML = `<div class="card"><p style="color:#ef9a9a;">錯誤：${err.message}</p></div>`;
  }
}

document.getElementById('cancelEditBtn').addEventListener('click', () => {
  resetForm();
  document.getElementById('dayEntryMsg').textContent = '已取消編輯';
});

document.getElementById('dayEntryForm').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.currentTarget;
  const recordId = form.recordId.value;
  const fd = new FormData(form);
  const isEdit = Boolean(recordId);

  document.getElementById('dayEntryMsg').textContent = isEdit ? '儲存修改中...' : '建立紀錄中...';

  try {
    const res = await fetch(isEdit ? `/api/records/${recordId}` : '/api/records', {
      method: isEdit ? 'PUT' : 'POST',
      body: fd
    });
    const data = await res.json();
    if (!res.ok) {
      document.getElementById('dayEntryMsg').textContent = `❌ ${data.error || '操作失敗'}`;
      return;
    }

    resetForm();
    document.getElementById('dayEntryMsg').textContent = isEdit ? '✅ 修改完成' : '✅ 新增 / 補登完成';
    await loadDay();
  } catch (err) {
    document.getElementById('dayEntryMsg').textContent = `❌ ${err.message}`;
  }
});

window.populateEditRecord = id => {
  const record = (window.__dayRecords || []).find(item => item.id === id);
  if (record) populateEditForm(record);
};
window.deleteRecord = deleteRecord;
window.togglePhotos = togglePhotos;

resetForm();
loadDay();
