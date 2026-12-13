// ============================================================
//  ทะเบียนคุมเงินนอกงบประมาณ (แยกตามบัญชี, ยอดคงเหลือสะสม)
// ============================================================
(function () {
  let accId = '';
  let filterMonth = 'all';

  function paySplit(t) {
    const debtor = Number(t.pay_debtor || 0);
    const voucher = Number(t.pay_voucher || 0) > 0 ? Number(t.pay_voucher) : Math.max(0, Number(t.amount_out || 0) - debtor);
    return { debtor, voucher };
  }

  // รายการของบัญชี เรียงตามวันที่/เลขที่
  function accTxns(id) {
    const openingDate = Store.accountById(id)?.opening_date;
    return Store.txnsFY()
      .filter(t => t.account_id === id && (!openingDate || t.txn_date >= openingDate))
      .sort((a, b) => (a.txn_date < b.txn_date ? -1 : a.txn_date > b.txn_date ? 1 : (a.doc_no || 0) - (b.doc_no || 0)));
  }

  // คำนวณคงเหลือ (cash/bank/gov) สะสมถึงก่อนวันที่ boundary (ไม่รวม)
  function balanceBefore(acc, txns, boundaryYm) {
    const openingFY = acc.opening_date ? Store.fyOfDate(acc.opening_date) : Store.START_FY;
    const useOpening = openingFY === Store.getFY() && (!acc.opening_date || U.ymOf(acc.opening_date) < boundaryYm);
    const b = !useOpening ? {cash:0,bank:0,gov:0} : { cash: Number(acc.opening_cash || 0), bank: Number(acc.opening_bank || 0), gov: Number(acc.opening_govdeposit || 0) };
    let rin = 0, rout = 0;
    txns.forEach(t => {
      if (boundaryYm && U.ymOf(t.txn_date) >= boundaryYm) return;
      const col = t.bal_type === 'cash' ? 'cash' : t.bal_type === 'govdeposit' ? 'gov' : 'bank';
      b[col] += Number(t.amount_in || 0) - Number(t.amount_out || 0);
      rin += Number(t.amount_in || 0); rout += Number(t.amount_out || 0);
    });
    return { b, rin, rout };
  }

  const groups = [/อนุบาล.*อุดหนุน|อุดหนุน.*อนุบาล/, /ประถม.*อุดหนุน|อุดหนุน.*ประถม/, /^กองทุน/, /^รายได้/, /^อาหารกลางวัน/, /^ปัจจัยพื้นฐาน/, /^หนังสือเรียน/, /^อุปกรณ์การเรียน/, /^เครื่องแบบนักเรียน/, /^พัฒนาผู้เรียน/, /^ภาษีหัก/, /^ดอกเบี้ยเงินอุดหนุน/, /^ดอกเบี้ยเงินอาหารกลางวัน/, /^เงินประกันสัญญา/];
  function rank(name) {
    const i = groups.findIndex(re => re.test(name));
    return i < 0 ? groups.length : i;
  }

  // Keep a continuous sequence, including months without movements.
  function bookMonths() {
    const start = (Store.getFY()-544)+'-10';
    const last = App.monthOptions()[0] || start;
    const months = [];
    for (let m=start; m<=last && months.length<12; m=nextYm(m)) months.push(m);
    return months.length ? months : [start];
  }

  function render(c) {
    const D = Store.data();
    const active = D.accounts.filter(a=>a.active!==false);
    if (!active.length) { c.appendChild(U.el('<div class="card"><div class="empty">ยังไม่มีบัญชี — เพิ่มได้ที่ “ข้อมูลหลัก → บัญชี”</div></div>')); return; }
    const accounts = active.sort((a,b) => rank(a.name)-rank(b.name) || a.name.localeCompare(b.name,'th'));
    if (!accId || !accounts.some(a=>a.id===accId)) accId = accounts[0].id;
    const months = bookMonths();
    if (!months.includes(filterMonth)) filterMonth = 'all';
    const acc = Store.accountById(accId);
    const s = D.school || {};

    // ----- เลือกบัญชี -----
    const chips = U.el('<div class="card no-print"><div class="sub">เลือกเล่มทะเบียนตามบัญชี</div><div class="chips" id="accChips"></div></div>');
    const box = chips.querySelector('#accChips');
    accounts.forEach((a,i) => {
      const chip = U.el(`<button type="button" class="chip ${a.id === accId ? 'active' : ''}">เล่ม ${i+1} · ${U.esc(a.name)}</button>`);
      chip.onclick = () => { accId = a.id; App.go('reg-offbudget'); };
      box.appendChild(chip);
    });

    c.appendChild(chips);

    // ----- toolbar -----
    const tools = U.el(`<div class="toolbar no-print">
      <div class="field"><label>เดือน</label><select id="mSel"><option value="all">ทั้งเล่ม</option></select></div>
      <div class="spacer"></div>
      <button class="btn print" id="printBtn">PDF / พิมพ์ A4</button>
      <button class="btn excel" id="xlsBtn">⬇️ Excel เดือนนี้</button>
      <button class="btn excel" id="xlsAllBtn">Excel ทั้งเล่ม</button>
      <button type="button" class="btn primary" id="booksZip" aria-live="polite">ดาวน์โหลด ZIP ทั้ง ${accounts.length} เล่ม (PDF + Excel)</button>
    </div>`);
    const mSel = tools.querySelector('#mSel');
    months.forEach(m => mSel.appendChild(U.el(`<option value="${m}" ${m === filterMonth ? 'selected' : ''}>${U.thaiMonthYear(m)}</option>`)));
    mSel.onchange = () => { filterMonth = mSel.value; App.go('reg-offbudget'); };
    tools.querySelector('#printBtn').onclick = () => window.print();
    const all = filterMonth === 'all';
    const selected = all ? months : [filterMonth];
    tools.querySelector('#xlsBtn').hidden = all;
    tools.querySelector('#xlsBtn').onclick = () => exportBook(acc, selected, s);
    tools.querySelector('#xlsAllBtn').onclick = () => exportBook(acc, months, s);
    tools.querySelector('#booksZip').onclick = e => downloadBooks(e.currentTarget,accounts,months,s);
    c.appendChild(tools);
    const book = U.el('<div class="account-book"></div>');
    book.appendChild(U.el(`<style>@media print {
      .account-book > .card + .card {break-before:page}
      .account-book tr,.account-book .sign-row {break-inside:avoid}
      .account-book .sign-row {break-before:avoid}
      .account-book table.reg,.account-book tbody,.account-book tbody tr:nth-last-child(-n+3){break-after:avoid}
    }</style>`));
    selected.forEach(m => book.appendChild(buildSheet(acc,m,s)));
    c.appendChild(book);
    if (!all) {
      const summary = buildActivitySummary(acc,filterMonth);
      summary.classList.add('no-print');
      c.appendChild(summary);
    }
  }

  // สร้างข้อมูลแถวของเดือน (ใช้ทั้งแสดงและ export)
  function computeMonth(acc, m) {
    const txns = accTxns(acc.id);
    const start = balanceBefore(acc, txns, m);      // คงเหลือต้นเดือน
    if (acc.opening_date && U.ymOf(acc.opening_date) === m) {
      start.b = {cash:Number(acc.opening_cash||0),bank:Number(acc.opening_bank||0),gov:Number(acc.opening_govdeposit||0)};
    }
    const bal = Object.assign({}, start.b);
    const rows = [];
    let mIn = 0, mDebt = 0, mVou = 0;
    txns.filter(t => U.ymOf(t.txn_date) === m).forEach(t => {
      const col = t.bal_type === 'cash' ? 'cash' : t.bal_type === 'govdeposit' ? 'gov' : 'bank';
      bal[col] += Number(t.amount_in || 0) - Number(t.amount_out || 0);
      const ps = paySplit(t);
      mIn += Number(t.amount_in || 0); mDebt += ps.debtor; mVou += ps.voucher;
      rows.push({ t, ps, bal: Object.assign({}, bal) });
    });
    // ยอดสะสมถึงสิ้นเดือน
    const endAll = balanceBefore(acc, txns, nextYm(m));
    return { start, rows, monthTotals: { rin: mIn, debtor: mDebt, voucher: mVou },
      cumTotals: { rin: endAll.rin, rout: endAll.rout }, endBal: endAll.b };
  }
  function nextYm(m) { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }

  // รวมยอดรายการรับ-จ่ายของกิจกรรมย่อยในบัญชีและเดือนที่เลือก
  const activityName = t => U.activityOf(t);
  const itemText = t => U.itemText(t);

  function plainNotes(t) {
    return String(t.notes || '').split('\n').filter(x => !x.startsWith('[กิจกรรม] ')).join('\n');
  }

  // เลขปี พ.ศ. 2 หลักตามเดือนที่แสดง เช่น 2025-10 -> 68
  function shortThaiYear(m) {
    const year = Number(String(m || '').slice(0, 4));
    return year ? String(year + 543).slice(-2) : '';
  }

  function activityTotals(acc, m) {
    const grouped = new Map();
    accTxns(acc.id).filter(t => U.ymOf(t.txn_date) === m).forEach(t => {
      const activity = activityName(t);
      const project = String(t.project || 'ไม่ระบุโครงการ').trim();
      const key = `${project}\u0000${activity}`;
      const row = grouped.get(key) || { project, activity, amountIn: 0, amountOut: 0 };
      row.amountIn += Number(t.amount_in || 0);
      row.amountOut += Number(t.amount_out || 0);
      grouped.set(key, row);
    });
    return Array.from(grouped.values()).sort((a, b) =>
      a.project.localeCompare(b.project, 'th') || a.activity.localeCompare(b.activity, 'th'));
  }

  function buildActivitySummary(acc, m) {
    const rows = activityTotals(acc, m);
    const card = U.el(`<div class="card activity-summary-page">
      <h3>สรุปเงินตามโครงการและกิจกรรม</h3>
      <div class="sub">รวมยอดกิจกรรมย่อยของบัญชี ${U.esc(acc.name)}</div>
      <div class="table-wrap"><table class="data"><thead><tr>
        <th>โครงการ</th><th>กิจกรรมย่อย</th><th class="num">รับ</th><th class="num">จ่าย</th><th class="num">สุทธิ</th>
      </tr></thead><tbody></tbody><tfoot></tfoot></table></div>
    </div>`);
    const tb = card.querySelector('tbody');
    if (!rows.length) {
      tb.appendChild(U.el('<tr><td colspan="5"><div class="empty">ยังไม่มีรายการในเดือนนี้</div></td></tr>'));
    } else {
      rows.forEach(r => tb.appendChild(U.el(`<tr>
        <td>${U.esc(r.project)}</td><td>${U.esc(r.activity || 'ไม่ระบุกิจกรรม')}</td>
        <td class="num money-in">${U.money0(r.amountIn)}</td>
        <td class="num money-out">${U.money0(r.amountOut)}</td>
        <td class="num"><b>${U.money(r.amountIn - r.amountOut)}</b></td>
      </tr>`)));
    }
    const totalIn = rows.reduce((sum, r) => sum + r.amountIn, 0);
    const totalOut = rows.reduce((sum, r) => sum + r.amountOut, 0);
    card.querySelector('tfoot').appendChild(U.el(`<tr class="sum">
      <td colspan="2" class="c">รวมทุกกิจกรรม</td>
      <td class="num">${U.money(totalIn)}</td><td class="num">${U.money(totalOut)}</td>
      <td class="num">${U.money(totalIn - totalOut)}</td>
    </tr>`));
    return card;
  }

  function buildSheet(acc, m, s) {
    const data = computeMonth(acc, m);
    const wrap = U.el('<div class="card"><div class="sheet offbudget-sheet"></div></div>');
    const sheet = wrap.querySelector('.sheet');
    sheet.appendChild(U.el(`<div class="doc-head">
      <div class="fy">ปีงบประมาณ ${Store.getFY()}</div><img class="doc-logo" src="assets/logo.png" alt="">
      <div class="t1">ทะเบียนคุมเงินนอกงบประมาณ</div>
      <div class="t2">ประเภทเงิน: ${U.esc(acc.name)}&nbsp;&nbsp;${U.esc(s.name || '')} ${U.esc(s.office || '')}</div>
    </div>`));
    const table = U.el(`<table class="reg offbudget-reg"><thead>
      <tr><th rowspan="2" class="offbudget-date" style="width:7%">วัน เดือน ปี</th>
      <th colspan="2" style="width:10%">เลขที่เอกสาร</th>
      <th rowspan="2">รายการ/โครงการ/กิจกรรม</th><th rowspan="2" style="width:8%">รับ</th>
      <th colspan="2">จ่าย</th><th colspan="3">คงเหลือ</th><th rowspan="2" style="width:8%">หมายเหตุ</th></tr>
      <tr><th class="offbudget-doc-type" style="width:6%">บค./บจ./<br>บย./บร.</th><th style="width:4%">${shortThaiYear(m)}</th>
      <th style="width:7%">ลูกหนี้</th><th style="width:7%">ใบสำคัญ</th>
      <th style="width:7%">เงินสด</th><th style="width:8%">เงินฝากธนาคาร</th><th style="width:8%">เงินฝากส่วนราชการ</th></tr>
      </thead><tbody></tbody></table>`);
    const tb = table.querySelector('tbody');
    // แถวยอดยกมา
    tb.appendChild(U.el(`<tr class="sum"><td colspan="4">ยอดยกมา ${U.thaiMonthYear(m)}</td>
      <td class="num"></td><td class="num"></td><td class="num"></td>
      <td class="num">${U.money(data.start.b.cash)}</td><td class="num">${U.money(data.start.b.bank)}</td><td class="num">${U.money(data.start.b.gov)}</td><td></td></tr>`));
    let last = null, i = 0;
    data.rows.forEach(({ t, ps, bal }) => {
      const showDate = t.txn_date !== last; last = t.txn_date; i++;
      tb.appendChild(U.el(`<tr>
        <td class="c offbudget-date">${showDate ? U.esc(U.thaiDate(t.txn_date)) : ''}</td>
        <td class="c">${U.esc(t.doc_type || '')}</td>
        <td class="c">${U.esc(t.doc_no ?? '')}</td>
        <td class="item-project-activity">${U.esc(itemText(t))}</td>
        <td class="num">${U.money0(t.amount_in)}</td>
        <td class="num">${U.money0(ps.debtor)}</td>
        <td class="num">${U.money0(ps.voucher)}</td>
        <td class="num">${U.money0(bal.cash)}</td>
        <td class="num">${U.money(bal.bank)}</td>
        <td class="num">${U.money0(bal.gov)}</td>
        <td>${U.esc(plainNotes(t))}</td></tr>`));
    });
    if (!data.rows.length) tb.appendChild(U.el('<tr><td colspan="11" class="c" style="padding:16px;color:#999">— ไม่มีรายการในเดือนนี้ —</td></tr>'));
    // รวมเดือนนี้
    const mt = data.monthTotals;
    tb.appendChild(U.el(`<tr class="sum"><td colspan="4" class="c">รวมเดือนนี้</td>
      <td class="num">${U.money(mt.rin)}</td><td class="num">${U.money(mt.debtor)}</td><td class="num">${U.money(mt.voucher)}</td>
      <td class="num">${U.money(data.endBal.cash)}</td><td class="num">${U.money(data.endBal.bank)}</td><td class="num">${U.money(data.endBal.gov)}</td><td></td></tr>`));
    // รวมตั้งแต่ต้นปี
    const ct = data.cumTotals;
    tb.appendChild(U.el(`<tr class="sum"><td colspan="4" class="c">รวมตั้งแต่ต้นปี</td>
      <td class="num">${U.money(ct.rin)}</td><td colspan="2" class="num">จ่ายสะสม ${U.money(ct.rout)}</td>
      <td class="num">${U.money(data.endBal.cash)}</td><td class="num">${U.money(data.endBal.bank)}</td><td class="num">${U.money(data.endBal.gov)}</td><td></td></tr>`));
    sheet.appendChild(table);
    sheet.appendChild(signRow3(s));
    return wrap;
  }

  function signRow3(s) {
    return U.el(`<div class="sign-row">
      <div class="s">ลงชื่อ.................... ผู้ลงบัญชี<br>(${U.esc(s.finance_officer || '')})</div>
      <div class="s">ลงชื่อ.................... ผู้ตรวจสอบ<br>(${U.esc(s.auditor || '')})</div>
      <div class="s">ลงชื่อ.................... ผู้บริหารสถานศึกษา<br>(${U.esc(s.director || '')})</div>
    </div>`);
  }

  // ---------- export ----------
  function aoaOf(acc, m, s) {
    const data = computeMonth(acc, m);
    const aoa = [
      [`ทะเบียนคุมเงินนอกงบประมาณ  ประเภท: ${acc.name}`],
      [`${s.name || ''} ${s.office || ''}  ปีงบประมาณ ${Store.getFY()}  ${U.thaiMonthYear(m)}`],
      [],
      ['วัน เดือน ปี', 'เลขที่เอกสาร', '', 'รายการ/โครงการ/กิจกรรม', 'รับ', 'จ่าย', '', 'คงเหลือ', '', '', 'หมายเหตุ'],
      ['', 'บค./บจ./บย./บร.', shortThaiYear(m), '', '', 'ลูกหนี้', 'ใบสำคัญ', 'เงินสด', 'เงินฝากธนาคาร', 'เงินฝากส่วนราชการ', ''],
      [`ยอดยกมา ${U.thaiMonthYear(m)}`, '', '', '', '', '', '', data.start.b.cash, data.start.b.bank, data.start.b.gov, ''],
    ];
    let last = null, i = 0;
    data.rows.forEach(({ t, ps, bal }) => {
      const showDate = t.txn_date !== last; last = t.txn_date; i++;
      aoa.push([showDate ? U.thaiDate(t.txn_date) : '', t.doc_type || '', t.doc_no ?? '', itemText(t),
        Number(t.amount_in || 0), ps.debtor, ps.voucher, bal.cash, bal.bank, bal.gov, plainNotes(t)]);
    });
    const mt = data.monthTotals;
    aoa.push(['', '', '', 'รวมเดือนนี้', mt.rin, mt.debtor, mt.voucher, data.endBal.cash, data.endBal.bank, data.endBal.gov, '']);
    aoa.push(['', '', '', 'รวมตั้งแต่ต้นปี', data.cumTotals.rin, data.cumTotals.rout, '', data.endBal.cash, data.endBal.bank, data.endBal.gov, '']);
    return aoa;
  }
  function opts() { return {
    cols: [12, 12, 6, 38, 12, 12, 12, 12, 14, 15, 12],
    numCols: [4, 5, 6, 7, 8, 9],
    merges: ['A1:K1', 'A2:K2', 'A4:A5', 'B4:C4', 'D4:D5', 'E4:E5', 'F4:G4', 'H4:J4', 'K4:K5']
  }; }

  function bookSheets(acc, months, school) {
    return months.map(m => {
      const data = aoaOf(acc,m,school);
      const ws = Exporter.sheetFromAOA(data,{...opts(),wrapCols:[0,1,2,3,4,5,6,7,8,9,10],
        font:{name:'TH Sarabun New',sz:14}});
      ws['!rows'] = data.map((r,i)=>({hpt:i===4 ? 45 : i===5 ? 52 :
        Math.max(34,20*Math.ceil((r[3]||'').length/33),22*Math.ceil((r[10]||'').length/8))}));
      return {name:U.thaiMonthYear(m),ws};
    });
  }

  function exportBook(acc, months, school) {
    if (!window.XLSX) return U.toast('ยังโหลดไลบรารี Excel ไม่สำเร็จ','err');
    Exporter.downloadSheetsA4(`เงินนอกงบ_${acc.name}_${Store.getFY()}_${months.length===1?months[0]:'ทั้งเล่ม'}.xlsx`,
      bookSheets(acc,months,school),{landscape:true,repeatRows:5});
  }

  // Preserve the browser's Thai line breaks when html2canvas draws a cell.
  function freezeLines(sheet) {
    const range = document.createRange();
    const changes = [];
    for (const cell of sheet.querySelectorAll('th,td')) {
      const text = cell.firstChild;
      if (cell.childNodes.length!==1 || text.nodeType!==Node.TEXT_NODE || text.length<5) continue;
      range.selectNodeContents(cell);
      if (range.getClientRects().length<2) continue;
      const lines = [];
      let top = -Infinity;
      for (let i=0; i<text.length; i++) {
        range.setStart(text,i);
        range.setEnd(text,i+1);
        const y = range.getBoundingClientRect().top;
        if (y>top+6) { lines.push(''); top=y; }
        lines[lines.length-1] += text.data[i];
      }
      if (lines.length>1) changes.push([cell,lines]);
    }
    for (const [cell,lines] of changes) {
      cell.replaceChildren(...lines.map(line=>{
        const div=document.createElement('div');
        div.style.whiteSpace='nowrap';
        div.textContent=line;
        return div;
      }));
    }
  }

  // Paginate the original form at row boundaries. Keep both totals with the signatures.
  async function bookPdf(forms, host, check) {
    const options = {margin:8,jsPDF:{unit:'mm',format:'a4',orientation:'landscape'},
      html2canvas:{scale:2,logging:false,backgroundColor:'#fff'},pagebreak:{mode:[]},
      image:{type:'jpeg',quality:0.96}};
    let pdf;
    for (const form of forms) {
      const sheet = form.querySelector('.sheet');
      host.replaceChildren(U.el('<style>.html2pdf__container{left:0!important;top:0!important;margin:0!important;transform:none!important}</style>'),sheet);
      // Keep a small inset for fractional CSS pixels at non-default browser zoom.
      Object.assign(sheet.style,{width:'100%',boxSizing:'border-box',padding:'0 14px',margin:'0'});
      const table = sheet.querySelector('table');
      const columns = document.createElement('colgroup');
      // Resolve the original two-tier heading before splitting the body across pages.
      for (const width of [7,6,4,30,8,7,7,7,8,8,8]) {
        const col = document.createElement('col');
        col.style.width = width+'%';
        columns.appendChild(col);
      }
      table.prepend(columns);
      table.style.tableLayout='fixed';
      for (const cell of sheet.querySelectorAll('th,td')) {
        cell.style.overflowWrap='anywhere';
        if (cell.classList.contains('num')) {
          Object.assign(cell.style,{whiteSpace:'nowrap',paddingInline:'1px',fontSize:'13px'});
        }
      }
      await Promise.all([...sheet.querySelectorAll('img')].map(img=>img.decode()));
      await document.fonts.ready;
      freezeLines(sheet);
      const body = sheet.querySelector('tbody');
      const signatures = sheet.querySelector('.sign-row');
      const rows = Array.from(body.rows);
      const totals = rows.splice(-2);
      body.replaceChildren();
      signatures.remove();
      const maxHeight = sheet.offsetWidth * 190 / 281;
      const draw = async () => {
        check();
        const canvas = await html2pdf().set(options).from(sheet).toCanvas().get('canvas');
        const width = Math.min(281,193*canvas.width/canvas.height);
        if (!pdf) {
          pdf = await html2pdf().set(options).from(canvas).toPdf().get('pdf');
        } else {
          pdf.addPage();
          pdf.addImage(canvas.toDataURL('image/jpeg',0.96),'JPEG',8,8,width,width*canvas.height/canvas.width);
        }
        canvas.width = canvas.height = 0;
      };
      for (const row of rows) {
        body.appendChild(row);
        if (sheet.offsetHeight>maxHeight && body.rows.length>1) {
          row.remove();
          await draw();
          body.replaceChildren(row);
        }
      }
      body.append(...totals);
      sheet.appendChild(signatures);
      if (sheet.offsetHeight>maxHeight && body.rows.length>3) {
        const last = body.rows[body.rows.length-3];
        last.remove();
        totals.forEach(t=>t.remove());
        signatures.remove();
        await draw();
        body.replaceChildren(last,...totals);
        sheet.appendChild(signatures);
      }
      await draw();
    }
    return new Uint8Array(pdf.output('arraybuffer'));
  }

  async function downloadBooks(button, accounts, months, school) {
    if (button.disabled) return;
    if (!window.XLSX || !window.html2pdf || !window.fflate)
      return U.toast('โหลดเครื่องมือส่งออกไม่ครบ กรุณาโหลดหน้าเว็บใหม่','err');
    const fy = Store.getFY(), label = button.textContent;
    const check = () => {
      if (!button.isConnected || Store.getFY()!==fy) throw new Error('ทะเบียนที่เลือกเปลี่ยนไป');
    };
    const host = U.el('<div aria-hidden="true" style="position:fixed;left:-5000px;top:0;width:281mm;pointer-events:none"></div>');
    button.disabled = true;
    document.body.appendChild(host);
    try {
      const files = {};
      // Snapshot both formats before rendering so a reload cannot mix balances.
      const books = accounts.map((acc,i)=>({
        name:String(i+1).padStart(2,'0')+' '+acc.name.replace(/[\\/:*?"<>|]/g,'_'),
        sheets:bookSheets(acc,months,school),
        forms:months.map(m=>buildSheet(acc,m,school))
      }));
      for (const [i,book] of books.entries()) {
        check();
        button.textContent = 'กำลังจัดเล่ม '+(i+1)+' / '+books.length;
        files['Excel/'+book.name+'.xlsx'] = Exporter.sheetsA4Bytes(book.sheets,{landscape:true,repeatRows:5});
        files['PDF/'+book.name+'.pdf'] = await bookPdf(book.forms,host,check);
      }
      check();
      const blob = new Blob([fflate.zipSync(files,{level:0})],{type:'application/zip'});
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'ทะเบียนเงินนอกงบประมาณ_'+fy+'_'+books.length+'เล่ม.zip';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    } catch (err) {
      console.error(err);
      U.toast('สร้าง ZIP ไม่สำเร็จ กรุณาเปิดทะเบียนเดิมค้างไว้แล้วลองอีกครั้ง','err');
    } finally {
      host.remove();
      button.disabled = false;
      button.textContent = label;
    }
  }

  window.RegOffbudget = { select: id => { accId = id; } };

  App.register('reg-offbudget', {
    title: 'ทะเบียนคุมเงินนอกงบประมาณ',
    subtitle: 'เลือกบัญชี → ดูยอดรับ/จ่าย/คงเหลือแบบสะสม',
    render,
  });
})();
