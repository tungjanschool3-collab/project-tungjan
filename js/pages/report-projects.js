// รายงานงบโครงการ — CSV / รอบจัดสรร / รอบใช้จ่าย / PDF
(function () {
  const PREFIX='[PROJECT_REPORT]';
  const COLS=[['no','ที่',['ที่','ลำดับ','no']],['project','ชื่อโครงการ',['ชื่อโครงการ','โครงการ','project']],['activity','ชื่อกิจกรรม',['ชื่อกิจกรรม','กิจกรรม','activity']],['received','จำนวนเงินที่ได้รับ',['จำนวนเงินที่ได้รับ','เงินที่ได้รับ','งบประมาณ','received']],...Array.from({length:6},(_,i)=>[`a${i+1}`,`จัดสรรรอบที่ ${i+1}`,[`จัดสรรรอบที่ ${i+1}`,`จัดสรรรอบ ${i+1}`,`alloc${i+1}`]]),['spent','จำนวนที่ใช้',['จำนวนที่ใช้','ใช้ไป','spent']],...Array.from({length:4},(_,i)=>[`s${i+1}`,`จำนวนที่ใช้ในรอบที่ ${i+1}`,[`จำนวนที่ใช้ในรอบที่ ${i+1}`,`ใช้รอบที่ ${i+1}`,`spent${i+1}`]]),['remain','คงเหลือ',['คงเหลือ','remain']],['percent','ใช้ไปกี่ %',['ใช้ไปกี่ %','ใช้ไป%','เปอร์เซ็นต์','percent']]];
  const num=v=>{if(typeof v==='number')return Number.isFinite(v)?v:0;const n=parseFloat(String(v==null?'':v).replace(/,/g,'').replace(/[^0-9.\-]/g,''));return Number.isFinite(n)?n:0;};
  const emptyMeta=note=>({activity:'',allocations:Array(6).fill(0),spentRounds:Array(4).fill(0),importedSpent:null,note:String(note||'')});
  function meta(note){const s=String(note||'');if(!s.startsWith(PREFIX))return emptyMeta(s);try{const m=JSON.parse(s.slice(PREFIX.length));return{activity:m.activity||'',allocations:Array.from({length:6},(_,i)=>num((m.allocations||[])[i])),spentRounds:Array.from({length:4},(_,i)=>num((m.spentRounds||[])[i])),importedSpent:m.importedSpent==null?null:num(m.importedSpent),note:m.note||''};}catch(e){return emptyMeta(s);}}
  const encode=m=>PREFIX+JSON.stringify(m), money=v=>U.money(Number(v||0));
  function txnSpent(p,txns){const n=(p.name||'').trim();return txns.reduce((s,t)=>s+((t.project_id===p.id||(!t.project_id&&(t.project||'').trim()===n))?Number(t.amount_out||0):0),0);}
  function activityName(t){return String(t.notes||'').split('\n').find(x=>x.startsWith('[กิจกรรม] '))?.slice(10).trim()||'';}
  function activityRows(p,txns,m){
    const list=(Store.data().projectActivities||[]).filter(a=>a.project_id===p.id).sort((a,b)=>(a.sort||0)-(b.sort||0));
    if(!list.length&&m.activity)list.push({name:m.activity,budget:Number(p.budget||0)+Number(p.budget_adjust||0),legacy:true});
    return list.map(a=>{const budget=Number(a.budget||0),spent=txns.reduce((sum,t)=>sum+((t.project_id===p.id||(!t.project_id&&(t.project||'').trim()===(p.name||'').trim()))&&activityName(t)===(a.name||'').trim()?Number(t.amount_out||0):0),0);return{...a,budget,spent,remain:budget-spent,percent:budget>0?spent/budget*100:spent>0?100:0};});
  }
  function rows(){const txns=Store.txnsFY();return Store.projectsFY().map((p,i)=>{const m=meta(p.note),activities=activityRows(p,txns,m),configured=Number(p.budget||0)+Number(p.budget_adjust||0),activityBudget=activities.reduce((s,a)=>s+a.budget,0),received=configured||activityBudget,liveSpent=txnSpent(p,txns),spent=liveSpent>0?liveSpent:(m.importedSpent==null?0:m.importedSpent);return{no:i+1,p,activity:m.activity,activities,allocations:m.allocations,spentRounds:m.spentRounds,received,spent,remain:received-spent,percent:received>0?spent/received*100:spent>0?100:0};});}
  function totals(rs){const received=rs.reduce((s,r)=>s+r.received,0),spent=rs.reduce((s,r)=>s+r.spent,0);return{received,spent,remain:received-spent,percent:received>0?spent/received*100:0};}

  const printHeaders = ['ที่', 'ชื่อโครงการ', 'ชื่อกิจกรรม', 'เงินที่ได้รับ',
    ...Array.from({ length: 6 }, (_, i) => `จัดสรร\nรอบ ${i + 1}`), 'ใช้จ่ายรวม',
    ...Array.from({ length: 4 }, (_, i) => `ใช้จ่าย\nรอบ ${i + 1}`), 'คงเหลือ', 'ใช้ไป (%)'];
  const signerLabels = ['เจ้าหน้าที่การเงิน', 'ผู้ตรวจสอบ', 'ผู้อำนวยการ'];
  const signerNames = school => [school.finance_officer, school.auditor, school.director];
  function exportRows(rs) {
    const sum = totals(rs);
    return [...rs.map(values), ['รวมทั้งสิ้น', '', '', sum.received, ...Array(6).fill(''),
      sum.spent, ...Array(4).fill(''), sum.remain, Number(sum.percent.toFixed(2))]];
  }

  function render(c){const rs=rows(),school=Store.data().school||{};const tools=U.el(`<div class="toolbar no-print"><button class="btn primary" id="imp">⬆️ นำเข้าโครงการ CSV</button><button class="btn ghost" id="tpl">📄 ไฟล์ตัวอย่าง</button><input type="file" id="file" accept=".csv" style="display:none"><div class="spacer"></div><button class="btn print" id="pdf">⬇️ PDF / พิมพ์</button><button class="btn excel" id="xls">⬇️ Excel</button></div>`),file=tools.querySelector('#file');tools.querySelector('#imp').onclick=()=>file.click();file.onchange=()=>{if(file.files[0])importCSV(file.files[0]);file.value='';};tools.querySelector('#tpl').onclick=template;tools.querySelector('#pdf').onclick=printBudget;tools.querySelector('#xls').onclick=()=>excel(rs,school);c.append(tools,screen(rs),printSheet(rs,school));}
  async function printBudget() {
    try {
      const fonts = await Promise.all([400, 700].map(weight => document.fonts.load(`${weight} 12pt "TH Sarabun New"`, 'รายงาน')));
      if (fonts.some(faces => !faces.length)) throw new Error('Missing report font');
      window.print();
    } catch {
      U.toast('โหลดฟอนต์ TH Sarabun New ไม่สำเร็จ กรุณาลองใหม่', 'err');
    }
  }
  const headers=()=>COLS.map(c=>c[1]);
  function values(r){return[r.no,r.p.name,r.activity,r.received,...r.allocations,r.spent,...r.spentRounds,r.remain,Number(r.percent.toFixed(2))];}
  function pct(v){return Math.max(0,Math.min(100,Number(v)||0));}
  function amountSet(received,spent,remain){return `<div class="project-money"><div><span>งบประมาณ</span><strong>${money(received)}</strong></div><div><span>ใช้ไปแล้ว</span><strong class="spent">${money(spent)}</strong></div><div><span>คงเหลือ</span><strong class="${remain<0?'over':''}">${money(remain)}</strong></div></div>`;}
  function progress(percent,small=false){const shown=Number(percent||0);return `<div class="project-progress ${small?'small':''}"><div class="progress-label"><span>ใช้ไปแล้ว</span><b>${shown.toFixed(2)}%</b></div><div class="progress-track"><span style="width:${pct(shown)}%"></span></div></div>`;}
  function screen(rs){
    const t=totals(rs),wrap=U.el('<div class="project-report-screen no-print"></div>');
    if(!rs.length){wrap.appendChild(U.el('<div class="card"><div class="empty">ยังไม่มีข้อมูล — กด “นำเข้าโครงการ CSV” หรือดาวน์โหลดไฟล์ตัวอย่าง</div></div>'));return wrap;}
    wrap.appendChild(U.el(`<div class="project-summary"><div><span>งบประมาณรวม</span><strong>${money(t.received)}</strong></div><div><span>ใช้ไปแล้ว</span><strong>${money(t.spent)}</strong></div><div><span>คงเหลือ</span><strong>${money(t.remain)}</strong></div><div class="summary-progress">${progress(t.percent,true)}</div></div>`));
    const grid=U.el('<div class="project-card-grid"></div>');
    rs.forEach((r,i)=>{
      const card=U.el(`<section class="project-budget-card"><header><span class="project-number">${i+1}</span><h3>${U.esc(r.p.name)}</h3></header>${amountSet(r.received,r.spent,r.remain)}${progress(r.percent)}<div class="activity-list"><div class="activity-title"><span>กิจกรรมย่อย</span><b>${r.activities.length} กิจกรรม</b></div></div></section>`),list=card.querySelector('.activity-list');
      if(!r.activities.length)list.appendChild(U.el('<div class="activity-empty">ยังไม่มีกิจกรรมย่อย</div>'));
      r.activities.forEach(a=>list.appendChild(U.el(`<div class="activity-row"><div class="activity-head"><strong>${U.esc(a.name)}</strong><span>${a.percent.toFixed(2)}%</span></div>${amountSet(a.budget,a.spent,a.remain)}${progress(a.percent,true)}</div>`)));
      const summaryButton=U.el('<button class="btn ghost" type="button">ใบสรุปผลโครงการ</button>');
      summaryButton.onclick=()=>openSummary(r.p.id);
      card.appendChild(summaryButton);
      grid.appendChild(card);
    });
    wrap.appendChild(grid);return wrap;
  }
  const indicatorLabels=['ตัวชี้วัด','เป้าหมาย','ผลจริง'];
  const budgetLabels=['งบประมาณที่ได้รับ (บาท)','ใช้จ่ายจริง (บาท)','คงเหลือ (บาท)','ร้อยละการใช้จ่าย'];
  const budgetValues=r=>[r.received,r.spent,r.remain,Number(r.percent.toFixed(2))];

  function summaryNote(note, summary) {
    const raw=String(note||'');
    let data=emptyMeta(raw);
    if(raw.startsWith(PREFIX)){
      try { data={...data,...JSON.parse(raw.slice(PREFIX.length))}; } catch {}
    }
    if(summary) return encode({...data,summary});
    return data.summary||{};
  }

  function openSummary(id) {
    const initial=rows().find(r=>r.p.id===id);
    if(!initial)return;
    const year=Store.getFY(),school=Store.data().school||{};
    const saved=summaryNote(initial.p.note);
    const dialog=U.el('<dialog class="card" style="width:min(860px,94vw);max-height:90vh;overflow:auto"></dialog>');
    dialog.innerHTML='<form><h2>ใบสรุปผลการดำเนินงานโครงการ</h2>'
      +'<p>'+U.esc(initial.p.name)+' · ปีงบประมาณ '+year+'</p>'
      +'<div data-budget></div><fieldset><legend>ตัวชี้วัดและผลจริง</legend><div data-indicators></div>'
      +'<button class="btn ghost" type="button" data-add>เพิ่มตัวชี้วัด</button></fieldset>'
      +'<p><label>ปัญหาและอุปสรรค<br><textarea name="problems" rows="3" style="width:100%"></textarea></label></p>'
      +'<p><label>ข้อเสนอแนะ<br><textarea name="recommendations" rows="3" style="width:100%"></textarea></label></p>'
      +'<div class="toolbar"><button class="btn primary" type="submit">บันทึก</button>'
      +'<button class="btn print" type="button" data-pdf>PDF / พิมพ์</button>'
      +'<button class="btn excel" type="button" data-excel>Excel</button>'
      +'<button class="btn ghost" type="button" data-close>ปิด</button></div></form>';
    const form=dialog.querySelector('form'),list=dialog.querySelector('[data-indicators]');
    const problems=form.elements.namedItem('problems'),recommendations=form.elements.namedItem('recommendations');
    problems.value=saved.problems||'';
    recommendations.value=saved.recommendations||'';
    dialog.querySelector('[data-budget]').innerHTML=amountSet(initial.received,initial.spent,initial.remain);
    function addIndicator(values=[]) {
      const row=U.el('<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px"></div>');
      indicatorLabels.forEach((text,i)=>{
        const field=U.el('<label style="flex:1 1 140px">'+text+'<br><textarea rows="2" style="width:100%"></textarea></label>');
        field.querySelector('textarea').value=values[i]||'';
        row.appendChild(field);
      });
      const remove=U.el('<button class="btn ghost" type="button">ลบตัวชี้วัด</button>');
      remove.onclick=()=>row.remove();
      row.appendChild(remove);
      list.appendChild(row);
    }
    (Array.isArray(saved.indicators)&&saved.indicators.length?saved.indicators:[[]]).forEach(addIndicator);
    dialog.querySelector('[data-add]').onclick=()=>addIndicator();
    const read=()=>({
      indicators:Array.from(list.children,row=>Array.from(row.querySelectorAll('textarea'),field=>field.value.trim())).filter(row=>row.some(Boolean)),
      problems:problems.value.trim(),
      recommendations:recommendations.value.trim()
    });
    const selected=()=>Store.getFY()===year?rows().find(r=>r.p.id===id):null;
    form.onsubmit=async event=>{
      event.preventDefault();
      const r=selected();
      if(!r){U.toast('ไม่พบโครงการในปีงบประมาณที่เลือก','err');return;}
      const button=form.querySelector('[type="submit"]');
      button.disabled=true;
      try{
        const updated=await Store.update('projects',id,{note:summaryNote(r.p.note,read())});
        r.p.note=updated.note;
        U.toast('บันทึกใบสรุปผลโครงการแล้ว');
      }catch(e){U.toast('บันทึกไม่สำเร็จ: '+e.message,'err');}
      finally{button.disabled=false;}
    };
    function report() {
      const r=selected();
      if(!r){U.toast('ไม่พบโครงการในปีงบประมาณที่เลือก','err');return null;}
      return {project:r.p.name,school:school.name||'',year,budget:budgetValues(r),...read()};
    }
    dialog.querySelector('[data-pdf]').onclick=()=>{const data=report();if(data)printSummary(data);};
    dialog.querySelector('[data-excel]').onclick=()=>{const data=report();if(data)exportSummary(data);};
    dialog.querySelector('[data-close]').onclick=()=>dialog.close();
    dialog.onclose=()=>dialog.remove();
    document.body.appendChild(dialog);
    dialog.showModal();
  }

  function printSummary(data) {
    const page=window.open('','_blank','popup');
    if(!page){U.toast('อนุญาตให้เปิดหน้าต่างสำหรับพิมพ์ PDF','err');return;}
    page.opener=null;
    const esc=U.esc;
    const budgetRows=budgetLabels.map((label,i)=>'<tr><th scope="row">'+label+'</th><td class="number">'+money(data.budget[i])+'</td></tr>').join('');
    const indicators=data.indicators.length?data.indicators:[['—','—','—']];
    const indicatorRows=indicators.map(row=>'<tr>'+row.map(value=>'<td>'+esc(value||'—')+'</td>').join('')+'</tr>').join('');
    page.document.write('<!doctype html><html lang="th"><meta charset="utf-8"><title>ใบสรุปผลโครงการ</title>'
      +'<style>@page{size:A4 portrait;margin:15mm}body{font:12pt "TH Sarabun New","Leelawadee UI",Tahoma,sans-serif;color:#111}'
      +'h1{text-align:center;font-size:18pt}h2{font-size:14pt;break-after:avoid}table{width:100%;border-collapse:collapse;table-layout:fixed}'
      +'thead{display:table-header-group}tr{break-inside:avoid}th,td{border:1px solid #555;padding:6px;text-align:left;vertical-align:top;overflow-wrap:anywhere;white-space:pre-wrap}'
      +'p{white-space:pre-wrap;overflow-wrap:anywhere;orphans:2;widows:2}.number{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}button{float:right}'
      +'body{line-height:1.35;margin:0}h1{margin:0 0 4mm}h2{margin:4mm 0 2mm}p{margin:2mm 0}th,td{padding:3px 6px}thead th{text-align:center;background:#eee}table:first-of-type{break-inside:avoid}@media print{button{display:none}}</style>'
      +'<button type="button" onclick="window.print()">พิมพ์ / บันทึก PDF</button><h1>ใบสรุปผลการดำเนินงานโครงการ</h1>'
      +'<p>โรงเรียน '+esc(data.school||'—')+'<br>ปีงบประมาณ '+data.year+'<br>โครงการ '+esc(data.project)+'</p>'
      +'<h2>สรุปงบประมาณ</h2><table><tbody>'+budgetRows+'</tbody></table>'
      +'<h2>ผลการดำเนินงานตามตัวชี้วัด</h2><table><thead><tr>'+indicatorLabels.map(label=>'<th scope="col">'+label+'</th>').join('')
      +'</tr></thead><tbody>'+indicatorRows+'</tbody></table><h2>ปัญหาและอุปสรรค</h2><p>'+esc(data.problems||'—')
      +'</p><h2>ข้อเสนอแนะ</h2><p>'+esc(data.recommendations||'—')+'</p></html>');
    page.document.close();
  }

  function exportSummary(data) {
    const rows=[
      ['ใบสรุปผลการดำเนินงานโครงการ'],['โรงเรียน',data.school],['ปีงบประมาณ',data.year],['โครงการ',data.project],[],
      ...budgetLabels.map((label,i)=>[label,data.budget[i]]),[],
      indicatorLabels,...data.indicators,[],
      ['ปัญหาและอุปสรรค',data.problems],['ข้อเสนอแนะ',data.recommendations]
    ];
    Exporter.download('ใบสรุปผลโครงการ.xlsx','สรุปผลโครงการ',rows,{cols:[40,42,42],numCols:[1],merges:['A1:C1']});
  }
  function printSheet(rs, school) {
    const wrap = document.createElement('div');
    wrap.className = 'print-only project-print';
    if (rs.some(r => r.allocations.some(Boolean))) {
      wrap.append(projectPage(rs, school, 'การจัดสรรรายรอบ',
        [0,1,2,3,4,5,6,7,8,9], [3,16,13,11,...Array(6).fill(9.5)]));
    }
    const rounds = rs.some(r => r.spentRounds.some(Boolean));
    wrap.append(rounds
      ? projectPage(rs, school, 'การใช้จ่ายและยอดคงเหลือ',
          [0,1,2,3,10,11,12,13,14,15,16], [3,14,12,10,10,9,9,9,9,10,5])
      : projectPage(rs, school, 'สรุปการใช้จ่าย',
          [0,1,2,3,10,15,16], [4,24,22,14,14,14,8]));
    return wrap;
  }

  function projectPage(rs, school, title, columns, widths) {
    const data = exportRows(rs);
    return U.el(`<section class="project-report">
      <div class="project-report-year">ปีงบประมาณ ${Store.getFY()}</div>
      <h1>รายงานงบโครงการ · ${title}</h1><div class="project-report-school">${U.esc(school.name || '')} ${U.esc(school.district || '')} ${school.province ? 'จังหวัด' + U.esc(school.province) : ''}</div>
      <table class="project-report-table">
        <colgroup>${widths.map(width => `<col style="width:${width}%">`).join('')}</colgroup>
        <thead><tr>${columns.map(col => `<th scope="col">${printHeaders[col].replace('\n', '<br>')}</th>`).join('')}</tr></thead>
        <tbody>${data.map((row, index) => `<tr${index === data.length - 1 ? ' class="project-report-total"' : ''}>${
          columns.map((col, pos) => {
            const value = col === 2 && rs[index]?.activities.length
              ? rs[index].activities.map(a => a.name).join(' · ') : row[col];
            if (index === data.length - 1 && col < 3) return col === 0 ? '<td colspan="3">รวมทั้งสิ้น</td>' : '';
            if (col < 3 || typeof value !== 'number') return `<td>${U.esc(value)}</td>`;
            const display = money(value);
            const size = Math.min(12, (widths[pos] * 16) / display.length);
            return `<td class="num" style="--amount-size:${size.toFixed(2)}pt">${display}</td>`;
          }).join('')
        }</tr>`).join('')}</tbody>
      </table>
      <div class="project-report-signers">${signerNames(school).map((name, i) => `<div>ลงชื่อ............................ ${signerLabels[i]}<br>(${U.esc(name || '')})</div>`).join('')}</div>
    </section>`);
  }
  const csvCell=v=>{const s=String(v==null?'':v);return/[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  function download(name,data){const blob=new Blob([String.fromCharCode(0xFEFF)+data.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);}
  function template(){download('แม่แบบรายงานงบโครงการ.csv',[headers(),[1,'โครงการตัวอย่าง','กิจกรรมตัวอย่าง',100000,20000,20000,20000,20000,10000,10000,45000,10000,12000,13000,10000,55000,45]]);U.toast('ดาวน์โหลดไฟล์ตัวอย่างแล้ว');}
  async function importCSV(file){if(!window.XLSX){U.toast('ยังโหลดตัวอ่านไฟล์ไม่สำเร็จ','err');return;}let a;try{const buf=await file.arrayBuffer(),wb=XLSX.read(new Uint8Array(buf),{type:'array'});a=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,blankrows:false,defval:''});}catch(e){U.toast('อ่านไฟล์ไม่สำเร็จ: '+(e.message||e),'err');return;}if(!a||a.length<2){U.toast('ไฟล์ว่าง','err');return;}const hs=a[0].map(h=>String(h||'').toLowerCase().trim()),idx={};COLS.forEach(c=>idx[c[0]]=hs.findIndex(h=>c[2].some(m=>h.includes(m.toLowerCase()))));if(idx.project<0){U.toast('ไม่พบคอลัมน์ “ชื่อโครงการ”','err');return;}const get=(r,k)=>idx[k]>=0?r[idx[k]]:'',items=a.slice(1).map(r=>{const name=String(get(r,'project')||'').trim();if(!name)return null;const sr=Array.from({length:4},(_,i)=>num(get(r,`s${i+1}`))),sv=get(r,'spent');return{name,budget:num(get(r,'received')),activity:String(get(r,'activity')||'').trim(),allocations:Array.from({length:6},(_,i)=>num(get(r,`a${i+1}`))),spentRounds:sr,spent:sv===''?sr.reduce((x,y)=>x+y,0):num(sv)};}).filter(Boolean);if(!items.length){U.toast('ไม่พบข้อมูลโครงการ','err');return;}App.confirmDialog(`พบ ${items.length} รายการ — ยืนยันนำเข้า? รายการเดิมที่ชื่อโครงการและกิจกรรมตรงกันจะถูกอัปเดต`,async()=>{try{const fy=Store.getFY(),existing=Store.projectsFY(),used=new Set();let added=0,updated=0;for(const x of items){const found=existing.find(p=>!used.has(p.id)&&(p.name||'').trim()===x.name&&meta(p.note).activity===x.activity),m={activity:x.activity,allocations:x.allocations,spentRounds:x.spentRounds,importedSpent:x.spent,note:found?meta(found.note).note:'',summary:found?summaryNote(found.note):undefined};if(found){used.add(found.id);await Store.update('projects',found.id,{budget:x.budget,budget_adjust:0,note:encode(m)});updated++;}else{await Store.insert('projects',{name:x.name,budget:x.budget,budget_adjust:0,note:encode(m),fiscal_year:fy,sort:(existing.length+added+1)*10,active:true});added++;}}U.toast(`นำเข้าแล้ว: เพิ่ม ${added} / อัปเดต ${updated}`);await Store.loadAll();App.go('report-projects');}catch(e){U.toast('นำเข้าไม่สำเร็จ: '+(e.message||e),'err');}},{danger:false,yes:'นำเข้า'});}
  function projectSheet(rs, school) {
    if (!window.XLSX) { U.toast('ยังโหลดไลบรารี Excel ไม่สำเร็จ', 'err'); return; }
    const report = exportRows(rs);
    const makeSignerRow = labels => {
      const row = [];
      [0, 6, 12].forEach((col, i) => { row[col] = labels[i]; });
      return row;
    };
    const data = [[`ปีงบประมาณ ${Store.getFY()}`], ['รายงานงบโครงการ'],
      [[school.name, school.district, school.province && `จังหวัด${school.province}`].filter(Boolean).join(' ')],
      printHeaders, ...report, [],
      makeSignerRow(signerLabels.map(label => `ลงชื่อ............................ ${label}`)),
      makeSignerRow(signerNames(school).map(name => `(${name || ''})`))];
    const signerMerges = [data.length - 1, data.length].flatMap(row => [`A${row}:F${row}`, `G${row}:L${row}`, `M${row}:Q${row}`]);
    const ws = Exporter.sheetFromAOA(data, {
      cols: [6, 44, 24, 16, ...Array(6).fill(12), 16, ...Array(4).fill(12), 16, 10],
      merges: ['A1:Q1', 'A2:Q2', 'A3:Q3', `A${4 + report.length}:C${4 + report.length}`, ...signerMerges],
      numCols: Array.from({ length: 14 }, (_, i) => i + 3), font: { name: 'TH Sarabun New', sz: 14 }
    });
    ws['!registerForm']=true;
    ws['!rows'] = data.map((row,i)=>{
      if (i<4) return {hpt:[24,28,25,52][i]};
      if (i>=4+report.length) return {hpt:i===4+report.length?16:26};
      const lines = (v,width) => String(v||'').split(/\r?\n/).reduce((n,t)=>n+Math.max(1,Math.ceil(t.length/width)),0);
      return {hpt:Math.min(409,5+22*Math.max(lines(row[1],40),lines(row[2],22)))};
    });
    const edge = { style: 'thin', color: { rgb: '111111' } };
    data.forEach((row, r) => row.forEach((_, c) => {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (!cell) return;
      const inTable = r >= 3 && r < 4 + report.length;
      cell.s.font.bold = r === 1 || r === 3 || r === 3 + report.length;
      cell.s.alignment = {
        horizontal: r === 0 ? 'right' : !inTable || c === 0 ? 'center' : c < 3 ? 'left' : r === 3 ? 'center' : 'right',
        vertical: 'center', wrapText: r === 3 || (inTable && c < 3), shrinkToFit: r !== 3 && (!inTable || c >= 3)
      };
      if (inTable) cell.s.border = { top: edge, bottom: edge, left: edge, right: edge };
      if (r === 3) cell.s.fill = { patternType: 'solid', fgColor: { rgb: 'F4F5F1' } };
    }));
    return ws;
  }

  function zipBooks() {
    const rs = rows(), school = Store.data().school || {};
    const form = printSheet(rs,school);
    return [{
      name:'02 รายงานงบโครงการ',
      layout:{landscape:true,repeatRows:4,fitHeight:1,report:'projects'},
      sheets:[{name:'งบโครงการ',ws:projectSheet(rs,school)}],
      forms:Array.from(form.children)
    }];
  }

  function excel(rs, school) {
    const ws = projectSheet(rs,school);
    if (!ws) return;
    Exporter.downloadA4('รายงานงบโครงการ.xlsx', 'งบโครงการ', ws, { landscape: true, repeatRows: 4, fitHeight: 1 });
  }
  App.register('report-projects',{zipBooks,bookCount:()=>1,title:'รายงานงบโครงการ',subtitle:'ดูจำนวนเงินและเปอร์เซ็นต์การใช้จ่ายของแต่ละโครงการและกิจกรรมย่อย',render});
})();
