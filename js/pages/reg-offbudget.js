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

  function activeAccounts() {
    return Store.data().accounts.filter(a=>a.active!==false)
      .sort((a,b) => rank(a.name)-rank(b.name) || a.name.localeCompare(b.name,'th'));
  }

  function render(c) {
    const D = Store.data();
    const accounts = activeAccounts();
    if (!accounts.length) { c.appendChild(U.el('<div class="card"><div class="empty">ยังไม่มีบัญชี — เพิ่มได้ที่ “ข้อมูลหลัก → บัญชี”</div></div>')); return; }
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
    tools.querySelector('#booksZip').onclick = e => RegisterZip.download(e.currentTarget,'ทะเบียนเงินนอกงบประมาณ',zipBooks);
    c.appendChild(tools);
    const book = U.el('<div class="account-book"></div>');
    book.appendChild(U.el(`<style>@media print {
      .account-book > .card + .card {break-before:page}
      .account-book tr,.account-book .sign-row {break-inside:avoid}
      .account-book .sign-row {break-before:avoid}
      .account-book table.reg,.account-book tbody,.account-book tbody tr:nth-last-child(-n+3){break-after:avoid}
    }</style>`));
    selected.forEach(m => {
      const card = buildSheet(acc,m,s);
      // Keep the last entry, totals and signatures in one printable row group.
      // ZIP generation paginates its own copy of the ungrouped table.
      const table = card.querySelector('table');
      const end = table.createTBody();
      end.className = 'ledger-end';
      end.append(...Array.from(table.tBodies[0].rows).slice(-3));
      const cell = end.insertRow().insertCell();
      cell.colSpan = 11;
      cell.className = 'ledger-signatures';
      cell.append(card.querySelector('.sign-row'));
      book.appendChild(card);
    });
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
    return String(t.notes || '').split(/\r?\n/)
      .filter(x => !x.startsWith('[กิจกรรม] ') && !x.startsWith('[เลขใบเสร็จ] ')).join('\n');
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

  const widths = [7.5,5,4,17.5,9.5,9.5,9.5,9.5,9.5,9.5,9];
  const layout = {landscape:true,repeatRows:5,fitHeight:1,schoolLogo:true,centerPrint:true};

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
    const columns = document.createElement('colgroup');
    widths.forEach(width => {
      const col = document.createElement('col');
      col.style.width = width + '%';
      columns.appendChild(col);
    });
    table.prepend(columns);
    table.querySelectorAll('th').forEach(th => th.style.removeProperty('width'));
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
        <td class="ledger-note" style="white-space:pre-line">${U.esc(plainNotes(t))}</td></tr>`));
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
      ['', '', 'ทะเบียนคุมเงินนอกงบประมาณ', '', '', '', '', '', '', 'ปีงบประมาณ '+Store.getFY()],
      ['', '', 'ประเภทเงิน: '+acc.name+'   '+(s.name || '')+' '+(s.office || '')],
      [],
      ['วัน เดือน ปี', 'เลขที่เอกสาร', '', 'รายการ/โครงการ/กิจกรรม', 'รับ', 'จ่าย', '', 'คงเหลือ', '', '', 'หมายเหตุ'],
      ['', 'บค./บจ./\nบย./บร.', shortThaiYear(m), '', '', 'ลูกหนี้', 'ใบสำคัญ', 'เงินสด', 'เงินฝากธนาคาร', 'เงินฝากส่วนราชการ', ''],
      [`ยอดยกมา ${U.thaiMonthYear(m)}`, '', '', '', '', '', '', data.start.b.cash, data.start.b.bank, data.start.b.gov, ''],
    ];
    let last = null, i = 0;
    data.rows.forEach(({ t, ps, bal }) => {
      const showDate = t.txn_date !== last; last = t.txn_date; i++;
      aoa.push([showDate ? U.thaiDate(t.txn_date) : '', t.doc_type || '', t.doc_no ?? '', itemText(t),
        Number(t.amount_in || 0), ps.debtor, ps.voucher, bal.cash, bal.bank, bal.gov, plainNotes(t)]);
    });
    const mt = data.monthTotals;
    aoa.push(['รวมเดือนนี้', '', '', '', mt.rin, mt.debtor, mt.voucher, data.endBal.cash, data.endBal.bank, data.endBal.gov, '']);
    aoa.push(['รวมตั้งแต่ต้นปี', '', '', '', data.cumTotals.rin, data.cumTotals.rout, '', data.endBal.cash, data.endBal.bank, data.endBal.gov, '']);
    aoa.push([], ['ลงชื่อ.................... ผู้ลงบัญชี','','','ลงชื่อ.................... ผู้ตรวจสอบ','','','','ลงชื่อ.................... ผู้บริหารสถานศึกษา'],
      ['('+(s.finance_officer||'')+')','','','('+(s.auditor||'')+')','','','','('+(s.director||'')+')']);
    return aoa;
  }

  function bookSheets(acc, months, school) {
    return months.map(m => {
      const data = aoaOf(acc,m,school);
      const end = data.length-3;
      const merges = ['C1:I1','C2:I2','J1:K1','A4:A5','B4:C4','D4:D5','E4:E5','F4:G4','H4:J4','K4:K5',
        'A6:D6','A'+(end-1)+':D'+(end-1),'A'+end+':D'+end,'F'+end+':G'+end];
      for (const n of [end+2,end+3]) merges.push('A'+n+':C'+n,'D'+n+':G'+n,'H'+n+':K'+n);
      const ws = Exporter.sheetFromAOA(data,{merges,cols:[13.3,11.4,7.6,55,15.2,13.3,13.3,13.3,17.1,15.2,34],numCols:[4,5,6,7,8,9]});
      const line = {style:'thin',color:{rgb:'333333'}};
      const border = {top:line,bottom:line,left:line,right:line};
      const lines = (value,len) => String(value||'').split('\n').reduce((n,v)=>n+Math.max(1,Math.ceil(v.length/len)),0);
      ws['!rows'] = data.map((r,i)=>{
        const n=i+1, grid=n>=4 && n<=end, header=n===4 || n===5;
        const total=grid && (n===6 || n>=end-1);
        for(let c=0;c<11;c++) {
          const addr=XLSX.utils.encode_cell({r:i,c});
          const cell=ws[addr] || (ws[addr]={t:'s',v:''});
          const money=grid && !header && c>=4 && c<=9;
          const horizontal=money || (n===1 && c===9) ? 'right' :
            (grid && !header && ((n===6 && c===0) || c===3 || c===10)) ? 'left' : 'center';
          cell.s={font:{name:'TH Sarabun New',sz:n<=2?17:14,bold:n<=2 || total || header},
            alignment:{horizontal,vertical:grid && !header && !total?'top':'center',wrapText:!money,shrinkToFit:money}};
          if(grid) cell.s.border=border;
          if(header || total) cell.s.fill={patternType:'solid',fgColor:{rgb:header?'F1F1F1':'FAFAFA'}};
          if(money && cell.t==='n') cell.z=n===end && c===5 ? '"จ่ายสะสม "#,##0.00' :
            total ? '#,##0.00' : '#,##0.00;-#,##0.00;'+(c===8?'0.00':'');
        }
        return {hpt:n===3?7:n===5?42:n===end+1?18:!grid||header||total?25:
          Math.min(409,3+21.75*Math.max(lines(r[3],60),lines(r[10],38)))};
      });
      return {name:U.thaiMonthYear(m),ws};
    });
  }

  async function exportBook(acc, months, school) {
    if (!window.XLSX) return U.toast('ยังโหลดไลบรารี Excel ไม่สำเร็จ','err');
    Exporter.downloadSheetsA4(`เงินนอกงบ_${acc.name}_${Store.getFY()}_${months.length===1?months[0]:'ทั้งเล่ม'}.xlsx`,
      bookSheets(acc,months,school),{...layout,logo:await Exporter.schoolLogo()});
  }

  function zipBooks() {
    const months = bookMonths(), school = Store.data().school || {};
    return activeAccounts().map((acc,i)=>({
        layout,
        name:String(i+1).padStart(2,'0')+' '+acc.name.replace(/[\\/:*?"<>|]/g,'_'),
        sheets:bookSheets(acc,months,school),
        forms:months.map(m=>buildSheet(acc,m,school))
      }));
  }

  window.RegOffbudget = { select: id => { accId = id; } };

  App.register('reg-offbudget', {
    zipBooks, bookCount:()=>activeAccounts().length,
    title: 'ทะเบียนคุมเงินนอกงบประมาณ',
    subtitle: 'เลือกบัญชี → ดูยอดรับ/จ่าย/คงเหลือแบบสะสม',
    render,
  });
})();
