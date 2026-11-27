(() => {
 const store = TestPreview.createStore(localStorage);
 const day = value => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
 const sorted = () => store.all().sort((a,b)=>new Date(b.recorded_at)-new Date(a.recorded_at));
 const json = (body,status=200) => Promise.resolve(new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}}));
 window.fetch = (url, options={}) => {
  const u = new URL(url,location.origin), method = (options.method || 'GET').toUpperCase();
  if (u.origin !== location.origin || !u.pathname.startsWith('/api/')) return json({error:'測試模式不連線'},403);
  const records = sorted(), p = u.pathname;
  if (p === '/api/config') return json({ok:true,missing:[],dbMode:'browser test',storageMode:'browser test'});
  if (p === '/api/analytics/summary') {
   const summary = TestPreview.summarize(records), today = day(new Date());
   const hourly = Array.from({length:24},(_,hour)=>({hour,count:records.filter(r=>Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',hour:'2-digit',hourCycle:'h23'}).format(new Date(r.recorded_at)))===hour).length}));
   return json({countsByBristol:summary.counts,recentTrend:records.filter(r=>r.bristol_type).slice(0,14).reverse().map(r=>({recordedAt:r.recorded_at,bristolType:r.bristol_type,color:r.color})),recentRecords:records.slice(0,10),alert:{level:'green',reason:'測試模式不提供風險判讀'},todayCount:records.filter(r=>day(r.recorded_at)===today).length,total:records.length,dailyCounts:Object.entries(records.reduce((a,r)=>(a[day(r.recorded_at)]=(a[day(r.recorded_at)]||0)+1,a),{})).sort().map(([day,count])=>({day,count})),hourlyDistribution:hourly,timeDistribution:[0,6,12,18].map((n,i)=>({label:['凌晨 00-05','早上 06-11','下午 12-17','晚上 18-23'][i],count:hourly.slice(n,n+6).reduce((a,x)=>a+x.count,0)}))});
  }
  if (p === '/api/records/dates') { const grouped={}; records.forEach(r=>{ const d=day(r.recorded_at); if(!u.searchParams.get('month') || d.startsWith(u.searchParams.get('month'))) grouped[d]=(grouped[d]||0)+1; }); return json(Object.entries(grouped).map(([date,count])=>({date,count,alert_level:'green'}))); }
  if (p === '/api/records/by-date') return json(records.filter(r=>day(r.recorded_at)===u.searchParams.get('date')));
  if (p === '/api/records' && method === 'GET') return json(records);
  if (p === '/api/records' && method === 'POST') {
   const fd=options.body; if (fd.getAll('photos').some(f=>f && f.size)) return json({error:'隔離測試不接受照片，請使用無照片紀錄。'},400);
   try { return json({ok:true,...store.add(Object.fromEntries(fd.entries()))}); } catch(e) { return json({error:e.message},400); }
  }
  const match=p.match(/^\/api\/records\/(\d+)$/);
  if (match) { const id=match[1]; if(method==='DELETE'){store.remove(id);return json({ok:true,deleted:true});} if(method==='PUT'){ const fd=options.body; if(fd.getAll('photos').some(f=>f && f.size)) return json({error:'測試模式不接受照片'},400); const record=store.update(id,Object.fromEntries(fd.entries())); return record ? json({ok:true,record}) : json({error:'找不到紀錄'},404); } const record=records.find(r=>String(r.id)===id); return record ? json(record) : json({error:'找不到紀錄'},404); }
  return json({error:'測試模式不支援'},403);
 };
 const banner=document.createElement('aside'); banner.className='test-banner'; banner.innerHTML='<strong>隔離測試版 · 僅供虛構資料</strong><span>資料只存於此瀏覽器；不連接資料庫、雲端或 AI。請勿輸入真實健康資訊。</span><a href="./test-report.html">醫師摘要 →</a>'; document.body.prepend(banner);
 // Existing clinical alert UI is not a validated assessment in this sandbox.
 const alert=document.querySelector('.alert-card'); if(alert) alert.style.display='none';
 document.querySelectorAll('input[type=file]').forEach(el=>{el.disabled=true;el.title='測試版不接受照片';});
 if(document.querySelector('#dayRecords')) {
  const style=document.createElement('style'); style.textContent='#dayRecords .record-header .badge,#dayAlert{display:none!important}'; document.head.append(style);
  document.addEventListener('DOMContentLoaded',()=>{ const original=window.populateEditRecord; window.populateEditRecord=id=>{ original(id); const form=document.querySelector('#dayEntryForm'); for(const key of ['note','diet','exercise','behavior']) { const decoder=document.createElement('textarea'); decoder.innerHTML=form.elements[key].value; form.elements[key].value=decoder.value; } }; });
 }
 const camera=document.querySelector('#recordForm'); if(camera) { const section=camera.closest('section'); section.insertAdjacentHTML('afterbegin','<p class="test-disabled">相機介面保留供檢視；隔離測試中照片上傳及 AI 分析已停用。</p>'); section.querySelectorAll('button').forEach(b=>b.disabled=true); }
 if(document.querySelector('#manualEntryForm')) {
  const form=document.querySelector('#manualEntryForm'); form.insertAdjacentHTML('afterbegin','<div class="test-intro"><span>SELF REPORT / 自行紀錄</span><p>不需要照片。請使用虛構內容；Bristol 為自行選擇，並非 AI 或醫師判讀。</p></div><div class="test-fields"><label>Bristol 分型（選填）<select name="bristol"><option value="">未填寫</option><option value="1">1 · 硬顆粒</option><option value="2">2 · 凹凸香腸狀</option><option value="3">3 · 表面有裂紋</option><option value="4">4 · 光滑柔軟</option><option value="5">5 · 柔軟塊狀</option><option value="6">6 · 糊狀</option><option value="7">7 · 水狀</option></select></label><label>顏色（選填）<select name="color"><option value="">未填寫</option><option>棕色</option><option>黃色</option><option>綠色</option><option>黑色</option><option>紅色</option><option>白色/灰色</option></select></label></div>');
 }
})();
