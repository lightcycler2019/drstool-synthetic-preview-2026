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

let currentYear = new Date().getFullYear();
let currentMonth = new Date().getMonth() + 1;
let dateData = {};
let trendChart;
let dailyChart;
let timeChart;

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

async function loadDates(year, month) {
  const monthStr = `${year}-${String(month).padStart(2, '0')}`;
  try {
    const res = await fetch(`/api/records/dates?month=${monthStr}`);
    if (!res.ok) return;
    const dates = await res.json();
    dateData = {};
    for (const d of dates) dateData[d.date] = d;
  } catch {}
}

function renderCalendar() {
  document.getElementById('calendarTitle').textContent = `${currentYear} 年 ${currentMonth} 月`;
  const grid = document.getElementById('calendarGrid');

  const dayNames = ['日','一','二','三','四','五','六'];
  let html = dayNames.map(d => `<div class="calendar-day-header">${d}</div>`).join('');

  const firstDay = new Date(currentYear, currentMonth - 1, 1).getDay();
  const daysInMonth = new Date(currentYear, currentMonth, 0).getDate();
  const today = formatDate(new Date());

  for (let i = 0; i < firstDay; i++) html += `<div class="calendar-day empty"></div>`;

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${currentYear}-${String(currentMonth).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const info = dateData[dateStr];
    const isToday = dateStr === today;

    html += `<div class="calendar-day ${isToday ? 'today' : ''} ${info ? 'has-records' : ''}" ${info ? `onclick="window.location='./day.html?date=${dateStr}'"` : ''}>
      <span>${d}</span>
      ${info ? `<div class="dot ${info.alert_level}"></div><div style="font-size:10px;color:#9fd3e5;">${info.count}</div>` : ''}
    </div>`;
  }

  grid.innerHTML = html;
}

document.getElementById('prevMonth').addEventListener('click', async () => {
  currentMonth--;
  if (currentMonth < 1) { currentMonth = 12; currentYear--; }
  await loadDates(currentYear, currentMonth);
  renderCalendar();
});

document.getElementById('nextMonth').addEventListener('click', async () => {
  currentMonth++;
  if (currentMonth > 12) { currentMonth = 1; currentYear++; }
  await loadDates(currentYear, currentMonth);
  renderCalendar();
});

async function loadAnalytics() {
  try {
    const res = await fetch('/api/analytics/summary');
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function renderTrend(summary) {
  const labels = (summary?.recentTrend || []).map(x =>
    formatDateTime(x.recordedAt, { month:'2-digit', day:'2-digit' })
  );
  const data = (summary?.recentTrend || []).map(x => x.bristolType);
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
        tooltip: { callbacks: { label: ctx => `Bristol ${ctx.parsed.y} — ${BRISTOL_LABELS[(ctx.parsed.y || 1) - 1]}` } }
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
      scales: {
        y: { beginAtZero: true, ticks: { precision: 0, color: '#86bdd1' }, grid: { color: 'rgba(130,180,205,.1)' } },
        x: { ticks: { color: '#86bdd1', maxRotation: 0, autoSkip: true, maxTicksLimit: 10 }, grid: { display: false } }
      },
      plugins: { legend: { labels: { color: '#dff8ff' } } }
    }
  });
}

function renderTimeChart(summary) {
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
      scales: {
        y: { beginAtZero: true, ticks: { precision: 0, color: '#86bdd1' }, grid: { color: 'rgba(130,180,205,.1)' } },
        x: { ticks: { color: '#86bdd1', autoSkip: true, maxTicksLimit: 12 }, grid: { display: false } }
      },
      plugins: { legend: { labels: { color: '#dff8ff' } } }
    }
  });
}

function renderRecentRecord(r) {
  const dateStr = formatDate(r.recorded_at);
  const photo = (r.photos || [])[0];
  const imgHtml = photo
    ? `<div class="sensitive-thumb">
         <img class="thumb" src="${photo}" alt="stool photo" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'thumb-placeholder',innerText:'圖片不可用'}));" />
         <div class="sensitive-overlay"></div>
         <button class="sensitive-btn" onclick="event.stopPropagation(); revealThumb(this)">看看</button>
       </div>`
    : '<div class="thumb-placeholder">無照片</div>';
  const colorSwatch = r.color && COLOR_SWATCHES[r.color]
    ? `<span class="color-swatch-sm" style="background:${COLOR_SWATCHES[r.color]}"></span>`
    : '';
  const bristolColor = r.bristol_type ? BRISTOL_COLORS[r.bristol_type - 1] : '#86bdd1';
  const features = Object.entries(r.features || {}).filter(([,v]) => v)
    .map(([k]) => `<span class="feature-badge-sm ${FEATURE_WARNING.has(k) ? 'warning' : 'normal'}">${FEATURE_LABELS[k] || k}</span>`)
    .join('');

  return `
    <div class="record-item" onclick="window.location='./day.html?date=${dateStr}'" style="cursor:pointer">
      <div class="record-left">
        ${imgHtml}
        <div class="record-alert-dot" style="background:var(--alert-${r.alert_level || 'green'})"></div>
      </div>
      <div class="record-info">
        <div class="record-time">${r.recorded_at_taipei || formatDateTime(r.recorded_at)}</div>
        ${r.bristol_type
          ? `<div class="record-bristol" style="color:${bristolColor}">Bristol ${r.bristol_type} — ${BRISTOL_LABELS[r.bristol_type - 1]}</div>`
          : `<div class="record-bristol" style="color:#86bdd1">${r.ai_status === 'manual' ? '未填寫分型' : (r.ai_status === 'error' ? 'AI 分析失敗' : 'AI 分析中...')}</div>`}
        ${r.color ? `<div class="record-color">${colorSwatch}${r.color}</div>` : ''}
        ${features ? `<div class="feature-badges-row">${features}</div>` : ''}
        ${r.note ? `<div class="record-desc">備註：${r.note}</div>` : ''}
      </div>
    </div>`;
}

async function loadRecentList(summary) {
  const list = document.getElementById('historyList');
  const rows = summary?.recentRecords || [];
  if (!rows.length) {
    list.innerHTML = '<p style="color:#86bdd1;font-size:14px">尚無紀錄</p>';
    return;
  }
  list.innerHTML = rows.slice(0, RECENT_LIMIT).map(renderRecentRecord).join('');
}

(async () => {
  await loadDates(currentYear, currentMonth);
  renderCalendar();
  const summary = await loadAnalytics();
  renderTrend(summary || { recentTrend: [] });
  renderDailyChart(summary || { dailyCounts: [] });
  renderTimeChart(summary || { hourlyDistribution: [] });
  await loadRecentList(summary);
})();

window.revealThumb = revealThumb;
