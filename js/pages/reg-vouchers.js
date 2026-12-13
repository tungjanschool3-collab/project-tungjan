// The screen, print preview and workbook share the same sorted rows and satang totals.
(function () {
  const kinds = ['บค', 'บร', 'บจ', 'บย'];
  const headers = ['วัน เดือน ปี', 'ประเภท', 'เลขที่', 'รายการ / โครงการ / กิจกรรม', 'จำนวนเงิน (บาท)', 'บัญชี', 'หมายเหตุ'];
  const typeOf = t => String(t.doc_type || '').trim().replace(/[. ]+$/, '');
  const numberOf = t => Number(t.doc_no) > 0 ? Number(t.doc_no) : Infinity;
  const period = m => m ? U.thaiMonthYear(m) : 'ทั้งปีงบประมาณ';
  let month = '', selected = '';

  function groupsFor(txns, m, type) {
    const groups = new Map();
    for (const t of txns) {
      const kind = typeOf(t);
      if (!kind || (type && kind !== type) || (m && U.ymOf(t.txn_date) !== m)) continue;
      if (!groups.has(kind)) groups.set(kind, []);
      groups.get(kind).push(t);
    }
    const order = [...new Set([...kinds, ...groups.keys()])];
    return order.filter(kind => groups.has(kind)).map(kind => {
      const tx = groups.get(kind);
      tx.sort((a,b) => numberOf(a) - numberOf(b) || a.txn_date.localeCompare(b.txn_date)
        || String(a.id).localeCompare(String(b.id)));
      let total = 0;
      const rows = tx.map(t => {
        const cents = Math.round(100 * Number(Number(t.amount_in) > 0 ? t.amount_in : t.amount_out || 0));
        total += cents;
        const note = String(t.notes || '').split(/\r?\n/).filter(line => !line.startsWith('[กิจกรรม] ')).join('\n').trim();
        return [U.thaiDate(t.txn_date), kind, t.doc_no ?? '', U.itemProjectActivityText(t),
          cents / 100, Store.accountById(t.account_id)?.name || '', note];
      });
      return {kind, rows, amount: total / 100};
    });
  }

  function sheet({kind,rows,amount}, m, school) {
    const wrap = U.el('<div class="card voucher-card"><div class="sheet voucher-sheet"></div></div>');
    const body = wrap.firstElementChild;
    const name = [school.name,school.district,school.province && 'จังหวัด'+school.province].filter(Boolean).join(' ');
    body.append(U.el(`<div class="doc-head"><div class="fy">ปีงบประมาณ ${Store.getFY()}</div>
      <img class="doc-logo" src="assets/logo.png" alt="">
      <div class="t1">ทะเบียนคุม ${U.esc(kind)} · ${period(m)}</div>
      <div class="t2">${U.esc(name)}</div></div>`));
    const table = U.el(`<table class="reg voucher-reg">
      <colgroup>${[10,6,6,35,13,13,17].map(w=>'<col style="width:'+w+'%">').join('')}</colgroup>
      <thead><tr>${headers.map(h=>'<th>'+h+'</th>').join('')}</tr></thead><tbody></tbody></table>`);
    const tb = table.tBodies[0];
    const classes = ['c voucher-date','c','c','item-project-activity','num','c voucher-account','voucher-note'];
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
      [school.name || ''], headers, ...rows,
      ['', '', '', 'รวม '+kind+' · '+rows.length+' รายการ', amount, '', '']
    ];
    const ws = Exporter.sheetFromAOA(aoa, {cols:[15,9,8,49,19,20,24], numCols:[4],
      merges:['A1:G1','A2:G2'], font:{name:'TH Sarabun New',sz:14}, wrapCols:[3,5,6]});
    ws['!rows'] = aoa.map((r,i) => {
      const height = Math.max(...[3,5,6].map((col,j) => String(r[col] || '').split('\n')
        .reduce((sum,line)=>sum+Math.max(1,Math.ceil(line.length/[40,15,18][j])),0)));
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
      <div class="field"><label for="vKind">ประเภทเอกสาร</label><select id="vKind"></select></div>
      <div class="field"><label for="mSel">ช่วงเวลา</label><select id="mSel"></select></div>
      <div class="spacer"></div>
      <button class="btn print" id="printBtn">PDF / พิมพ์ A4</button>
      <button class="btn excel" id="xlsBtn">Excel ตามที่แสดง</button>
      <button class="btn excel" id="xlsAllBtn">Excel ทั้งปี (แยกรายเดือน)</button>
      <button type="button" class="btn primary" id="registerZip" aria-live="polite">ดาวน์โหลด ZIP ทั้งปี 4 เล่ม (PDF + Excel)</button>
    </div>`);
    const types = tools.querySelector('#vKind'), dates = tools.querySelector('#mSel');
    types.add(new Option('ทุกประเภท',''));
    for (const kind of new Set([...kinds,...txns.map(typeOf).filter(Boolean)])) types.add(new Option(kind,kind));
    dates.add(new Option(period(''),''));
    months.forEach(m=>dates.add(new Option(period(m),m)));
    types.value = selected;
    dates.value = month;
    const report = U.el('<div class="voucher-list"></div>');
    c.append(tools, report);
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
        'ทะเบียนคุม_'+(selected || 'ทุกประเภท')+'_'+(month || Store.getFY())+'.xlsx',
        groups.map(g=>workbookSheet(g,month,school,g.kind)), {repeatRows:3});
    }
    types.onchange = dates.onchange = refresh;
    tools.querySelector('#registerZip').onclick = e => RegisterZip.download(
      e.currentTarget,'ทะเบียน_บค_บร_บจ_บย',zipBooks);
    tools.querySelector('#xlsAllBtn').onclick = () => {
      const all = [...new Set(txns.filter(typeOf).map(t=>U.ymOf(t.txn_date)))].sort();
      const sheets = all.flatMap(m=>groupsFor(txns,m,selected).map(g=>workbookSheet(g,m,school,g.kind+' '+m)));
      if (!sheets.length) return U.toast('ยังไม่มีข้อมูล','err');
      Exporter.downloadSheetsA4('ทะเบียนคุม_'+(selected || 'ทุกประเภท')+'_'+Store.getFY()+'_รายเดือน.xlsx',sheets,{repeatRows:3});
    };
    refresh();
  }
  function zipBooks() {
    return RegisterZip.byType(false,kinds,groupsFor(Store.txnsFY(),'',''),sheet,workbookSheet,Store.data().school || {});
  }
  App.register('reg-vouchers', {
    zipBooks, bookCount:()=>kinds.length,
    title:'ทะเบียนคุม บค / บร / บจ / บย',
    subtitle:'แยกประเภทและเรียงเลขเอกสารจากน้อยไปมาก', render
  });
})();
