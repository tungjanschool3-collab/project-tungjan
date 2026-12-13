// Order registers use the same rows and satang totals for screen, PDF and Excel.
(function () {
  const kinds = ['ใบสั่งซื้อ','ใบสั่งจ้าง','ไปราชการ'];
  const other = 'รายการอื่น';
  const headersFor = kind => ['วัน เดือน ปี',kind === 'รายการอื่น' ? 'เลขอ้างอิง' : kind === 'ไปราชการ' ? 'ไปราชการ / อ้างอิง' : 'เลข'+kind,'เลขบันทึก','รายการ / โครงการ / กิจกรรม','จำนวนเงิน (บาท)','ล้างหนี้','ครูที่รับผิดชอบ'];
  const period = m => m ? U.thaiMonthYear(m) : 'ทั้งปีงบประมาณ';
  let month = '', selected = '';
  const clean = value => String(value ?? '').trim();
  const numeric = new Intl.Collator('th', {numeric:true});
  const sortKey = value => clean(value).replace(/[๐-๙]/g,c=>String(c.charCodeAt(0)-0xE50));

  function groupsFor(txns, m, type) {
    const groups = new Map((type ? [type] : kinds).map(kind=>[kind,[]]));
    for (const t of txns) {
      if (m && U.ymOf(t.txn_date) !== m) continue;
      const po = clean(t.po_no), hire = clean(t.hire_no), memo = clean(t.memo_no);
      const ref = clean(t.doc_no) ? [clean(t.doc_type),t.doc_no].filter(Boolean).join(' ') : '';
      const add = (kind,no,label=no) => groups.get(kind)?.push({t,key:sortKey(no),label});
      if (po) add(kinds[0],po);
      if (hire) add(kinds[1],hire);
      if (t.travel) add(kinds[2],memo || t.doc_no,memo || ref);
      if (!po && !hire && !t.travel && (memo || t.project)) add(other,memo || t.doc_no,memo || ref);
    }
    return [...groups].filter(([,entries])=>entries.length).map(([kind,entries])=>{
      entries.sort((a,b)=>Number(!a.key)-Number(!b.key) || numeric.compare(a.key,b.key)
        || a.t.txn_date.localeCompare(b.t.txn_date) || String(a.t.id).localeCompare(String(b.t.id)));
      let total = 0;
      const rows = entries.map(({t,label})=>{
        const cents = Math.round(100 * Number(Number(t.amount_out) > 0 ? t.amount_out : t.amount_in || 0));
        total += cents;
        const status = t.clear_status === 'cleared' ? 'เช็คล้างหนี้' : t.clear_status === 'none' ? 'ไม่ทำ' : '';
        return [U.thaiDate(t.txn_date), label || '—', clean(t.memo_no), U.itemProjectActivityText(t),
          cents/100, status, Store.teacherById(t.teacher_id)?.name || ''];
      });
      return {kind, rows, amount: total/100};
    });
  }

  function sheet({kind,rows,amount}, m, school) {
    const wrap = U.el('<div class="card order-card"><div class="sheet order-sheet"></div></div>');
    const body = wrap.firstElementChild;
    const name = [school.name,school.district,school.province && 'จังหวัด'+school.province].filter(Boolean).join(' ');
    body.append(U.el(`<div class="doc-head"><div class="fy">ปีงบประมาณ ${Store.getFY()}</div>
      <img class="doc-logo" src="assets/logo.png" alt="">
      <div class="t1">ทะเบียนคุม ${U.esc(kind)} · ${period(m)}</div>
      <div class="t2">${U.esc(name)}</div></div>`));
    const table = U.el(`<table class="reg order-reg">
      <colgroup>${[10,10,10,34,12,9,15].map(w=>'<col style="width:'+w+'%">').join('')}</colgroup>
      <thead><tr>${headersFor(kind).map(h=>'<th>'+h+'</th>').join('')}</tr></thead><tbody></tbody></table>`);
    const tb = table.tBodies[0];
    const classes = ['c order-date','c','c','item-project-activity','num','c order-account','order-note'];
    for (const row of rows) {
      const tr = tb.insertRow();
      row.forEach((v,i) => {
        const cell = tr.insertCell();
        cell.className = classes[i];
        cell.textContent = i === 4 ? U.money(v) : v;
      });
    }
    tb.append(U.el(`<tr class="sum"><td colspan="4" class="c">รวม ${U.esc(kind)} · ${rows.length} รายการ</td>
      <td class="num">${U.money(amount)}</td><td colspan="2"></td></tr>`));
    body.append(table, window.TxnEditor.signRow(school));
    return wrap;
  }

  function workbookSheet(group, m, school, name) {
    const {kind,rows,amount} = group;
    const aoa = [
      ['ทะเบียนคุม '+kind+' · '+period(m)+' · ปีงบประมาณ '+Store.getFY()],
      [school.name || ''], headersFor(kind), ...rows,
      ['', '', '', 'รวม '+kind+' · '+rows.length+' รายการ', amount, '', '']
    ];
    const ws = Exporter.sheetFromAOA(aoa, {cols:[16,19,16,58,19,15,23], numCols:[4],
      merges:['A1:G1','A2:G2'], font:{name:'TH Sarabun New',sz:14}, wrapCols:[1,2,3,5,6]});
    ws['!rows'] = aoa.map((r,i) => {
      const height = Math.max(...[1,2,3,5,6].map((col,j) => String(r[col] || '').split('\n')
        .reduce((sum,line)=>sum+Math.max(1,Math.ceil(line.length/[14,12,46,12,17][j])),0)));
      return {hpt: Math.min(409, Math.max(26, height*20+6))};
    });
    Object.keys(ws).filter(k=>!k.startsWith('!')).forEach(k=>{
      const {r,c} = XLSX.utils.decode_cell(k);
      const cell = ws[k];
      cell.s.font.bold = r < 3 || r === aoa.length-1;
      cell.s.alignment = {vertical:'center',wrapText:true,
        horizontal:r<3 || c<3 ? 'center' : c===4 ? 'right' : 'left'};
    });
    return {name,ws};
  }

  function render(c) {
    const txns = Store.txnsFY();
    const school = Store.data().school || {};
    const months = App.monthOptions();
    if (!months.includes(month)) month = '';
    const tools = U.el(`<div class="toolbar no-print">
      <div class="field"><label for="orderKind">ประเภทเอกสาร</label><select id="orderKind"></select></div>
      <div class="field"><label for="mSel">ช่วงเวลา</label><select id="mSel"></select></div>
      <div class="spacer"></div>
      <button class="btn print" id="printBtn">PDF / พิมพ์ A4</button>
      <button class="btn excel" id="xlsBtn">Excel ตามที่แสดง</button>
      <button class="btn excel" id="xlsAllBtn">Excel ทั้งปี (แยกรายเดือน)</button>
      <button type="button" class="btn primary" id="registerZip" aria-live="polite">ดาวน์โหลด ZIP ทั้งปี 3 เล่ม (PDF + Excel)</button>
    </div>`);
    const types = tools.querySelector('#orderKind'), dates = tools.querySelector('#mSel');
    types.add(new Option('ทั้ง 3 ประเภท',''));
    for (const kind of [...kinds,other]) types.add(new Option(kind,kind));
    dates.add(new Option(period(''),''));
    months.forEach(m=>dates.add(new Option(period(m),m)));
    types.value = selected;
    dates.value = month;
    const report = U.el('<div class="order-list"></div>');
    c.append(tools, U.el('<p class="no-print">เลือก “รายการอื่น” เพื่อดูโครงการหรือบันทึกที่ไม่ได้ระบุประเภท · รายการที่มีเอกสารหลายประเภทจะแสดงในแต่ละทะเบียน</p>'), report);
    function refresh() {
      selected = types.value;
      month = dates.value;
      const groups = groupsFor(txns,month,selected);
      report.replaceChildren(...groups.map(g=>sheet(g,month,school)));
      if (!groups.length) report.append(U.el('<div class="card">ไม่มีรายการตามตัวกรองที่เลือก</div>'));
      const print = tools.querySelector('#printBtn'), excel = tools.querySelector('#xlsBtn');
      print.disabled = excel.disabled = !groups.length;
      print.onclick = () => window.print();
      excel.onclick = () => Exporter.downloadSheetsA4(
        'ทะเบียนซื้อจ้างและไปราชการ_'+(selected || 'ทุกประเภท')+'_'+(month || Store.getFY())+'.xlsx',
        groups.map(g=>workbookSheet(g,month,school,g.kind)), {landscape:true,repeatRows:3});
    }
    types.onchange = dates.onchange = refresh;
    tools.querySelector('#registerZip').onclick = e => RegisterZip.download(
      e.currentTarget,'ทะเบียนซื้อจ้างและไปราชการ',zipBooks);
    tools.querySelector('#xlsAllBtn').onclick = () => {
      const all = [...new Set(txns.map(t=>U.ymOf(t.txn_date)))].sort();
      const sheets = all.flatMap(m=>groupsFor(txns,m,selected).map(g=>workbookSheet(g,m,school,g.kind+' '+m)));
      if (!sheets.length) return U.toast('ยังไม่มีข้อมูล','err');
      Exporter.downloadSheetsA4('ทะเบียนซื้อจ้างและไปราชการ_'+(selected || 'ทุกประเภท')+'_'+Store.getFY()+'_รายเดือน.xlsx',sheets,{landscape:true,repeatRows:3});
    };
    refresh();
  }
  function zipBooks() {
    return RegisterZip.byType(true,kinds,groupsFor(Store.txnsFY(),'',''),sheet,workbookSheet,Store.data().school || {});
  }
  App.register('reg-orders', {
    zipBooks, bookCount:()=>kinds.length,
    title:'ทะเบียนใบสั่งซื้อ / ใบสั่งจ้าง / ไปราชการ',
    subtitle:'ไปราชการเรียงตามเลขบันทึก หากไม่มีจะแสดงเลขเอกสารอ้างอิง', render
  });
})();
