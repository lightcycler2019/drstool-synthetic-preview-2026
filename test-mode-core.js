(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TestPreview = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const KEY = 'dr-stool-synthetic-preview-v1';
  const clean = s => String(s || '').slice(0, 500).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const parseDate = value => new Date(typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?$/.test(value) ? value + '+08:00' : value);
  function createStore(storage) {
    const all = () => { try { const value = JSON.parse(storage.getItem(KEY) || '[]'); return Array.isArray(value) ? value : []; } catch (_) { return []; } };
    const save = records => storage.setItem(KEY, JSON.stringify(records));
    return {
      all,
      add(input) {
        const date = parseDate(input.recordedAt || Date.now());
        if (Number.isNaN(date.getTime())) throw Error('時間格式錯誤');
        const type = Number(input.bristol);
        const record = { id: Date.now() + Math.floor(Math.random()*1000), recorded_at: date.toISOString(), bristol_type: Number.isInteger(type) && type >= 1 && type <= 7 ? type : null, color: clean(input.color), note: clean(input.note), diet: clean(input.diet), exercise: clean(input.exercise), behavior: clean(input.behavior), photos: [], features: {}, advice: [], ai_status: 'manual', status_text: '自行紀錄，未經 AI 分析', alert_level:'green' };
        save([record, ...all()]); return record;
      },
      update(id, input) { const records = all(); const record = records.find(r => String(r.id) === String(id)); if (!record) return null; for (const key of ['note','diet','exercise','behavior']) if (input[key] != null) record[key] = clean(input[key]); if (input.recordedAt && !Number.isNaN(parseDate(input.recordedAt).getTime())) record.recorded_at = parseDate(input.recordedAt).toISOString(); save(records); return record; },
      remove(id) { const records = all(); save(records.filter(r => String(r.id) !== String(id))); },
      clear() { save([]); }
    };
  }
  function summarize(records) { const counts = Object.fromEntries(Array.from({length:7},(_,i)=>[i+1,0])); let unknown = 0; for (const r of records) { if (r.bristol_type >= 1 && r.bristol_type <= 7) counts[r.bristol_type]++; else unknown++; } return {total: records.length, counts, unknown}; }
  return {createStore, summarize};
});
