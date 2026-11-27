(() => {
 const records=TestPreview.createStore(localStorage).all().sort((a,b)=>new Date(b.recorded_at)-new Date(a.recorded_at));
 const sum=TestPreview.summarize(records);
 const fmt = v => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(v)).replace(' ',' / ');
 document.getElementById('total').textContent=sum.total+' 筆'; document.getElementById('unknown').textContent=sum.unknown+' 筆';
 document.getElementById('period').textContent=records.length ? fmt(records[records.length-1].recorded_at).slice(0,10)+' — '+fmt(records[0].recorded_at).slice(0,10) : '尚無資料';
 document.getElementById('generated').textContent=fmt(new Date());
 const counts=document.getElementById('counts'); for(let i=1;i<=7;i++){const item=document.createElement('div'); item.className='count'; const label=document.createElement('span');label.textContent='TYPE '+i;const number=document.createElement('strong');number.textContent=sum.counts[i];item.append(label,number);counts.append(item);}
 const decode = value => { const el=document.createElement('textarea'); el.innerHTML=value || ''; return el.value; };
 const rows=document.getElementById('rows'); for(const record of records.slice(0,8)){const tr=document.createElement('tr'); for(const val of [fmt(record.recorded_at),record.bristol_type ? 'Type '+record.bristol_type : '未填',decode(record.color) || '未填',(decode(record.note) || '—').slice(0,55)]){const td=document.createElement('td');td.textContent=val;tr.append(td);}rows.append(tr);}
 document.getElementById('empty').hidden=records.length>0;
 document.getElementById('print').addEventListener('click',()=>window.print());
})();
