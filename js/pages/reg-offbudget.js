// ============================================================
//  ทะเบียนคุมเงินนอกงบประมาณ (แยกตามบัญชี, ยอดคงเหลือสะสม)
// ============================================================
(function () {
  let accId = '';
  let filterMonth = '';

  function paySplit(t) {
    const debtor = Number(t.pay_debtor || 0);
    const voucher = Number(t.pay_voucher || 0) > 0 ? Number(t.pay_voucher) : Math.max(0, Number(t.amount_out || 0) - debtor);
    return { debtor, voucher };
  }

  // รายการของบัญชี เรียงตามวันที่/เลขที่
  function accTxns(id) {
    return Store.txnsFY()
      .filter(t => t.account_id === id)
      .sort((a, b) => (a.txn_date < b.txn_date ? -1 : a.txn_date > b.txn_date ? 1 : (a.doc_no || 0) - (b.doc_no || 0)));
  }

  // คำนวณคงเหลือ (cash/bank/gov) สะสมถึงก่อนวันที่ boundary (ไม่รวม)
  function balanceBefore(acc, txns, boundaryYm) {
    const b = { cash: Number(acc.opening_cash || 0), bank: Number(acc.opening_bank || 0), gov: Number(acc.opening_govdeposit || 0) };
    let rin = 0, rout = 0;
    txns.forEach(t => {
      if (boundaryYm && U.ymOf(t.txn_date) >= boundaryYm) return;
      const col = t.bal_type === 'cash' ? 'cash' : t.bal_type === 'govdeposit' ? 'gov' : 'bank';
      b[col] += Number(t.amount_in || 0) - Number(t.amount_out || 0);
      rin += Number(t.amount_in || 0); rout += Number(t.amount_out || 0);
    });
    return { b, rin, rout };
  }

  const groups = [/อนุบาล.*อุดหนุน|อุดหนุน.*อนุบาล/, /ประถม.*อุดหนุน|อุดหนุน.*ประถม/, /^กองทุน/, /^รายได้/, /^อาหารกลางวัน/, /^ปัจจัยพื้นฐาน/, /^หนังสือเรียน/, /^อุปกรณ์การเรียน/];
  function rank(name) {
    const i = groups.findIndex(re => re.test(name));
    return i < 0 ? groups.length : i;
  }

  function annualRows(accounts, txns, school, fy) {
    const rows = [];
    for (const acc of accounts) {
      const nursery = rank(acc.name) === 0 && school === 'โรงเรียนวัดทุ่งจาน' && Number(fy) === 2570;
      const early = 'ยกระดับคุณภาพการศึกษาปฐมวัย';
      const byProject = new Map();
      function get(project, activity) {
        const key = JSON.stringify([project, activity]);
        if (!byProject.has(key)) byProject.set(key, {acc, project, activity, plan:null, carry:0, income:0, paid:0});
        return byProject.get(key);
      }
      // แผนปี 2570 ชีต รายละเอียด แถว 5–8 ไม่ใช่รายการรับเงิน
      const plan = nursery ? [
        ['หนูน้อยสุขภาพดี',8000], ['พัฒนาการด้านภาษาและการสื่อสาร',3000],
        ['สุขภาพจิตดี',3000], ['ส่งเสริมพัฒนาการทางสังคมและคุณธรรม',2000]
      ] : [];
      for (const [name, budget] of plan) get(early, 'กิจกรรม'+name).plan = budget;
      for (const t of txns) {
        if (t.account_id !== acc.id) continue;
        const opening = /^ยอดยกมาต้นปีงบประมาณ/.test(t.description || '');
        let project = String(t.project || '').trim() || (opening ? 'ยอดยกมา' : acc.name);
        let activity = U.activityOf(t);
        if (nursery && (project.replace(/^โครงการ/, '') === early ||
            (opening && !t.project && Number(t.amount_in) === 2483))) {
          project = early;
          const match = plan.find(([name]) => activity ? activity.replace(/^กิจกรรม/, '') === name :
            (t.description || '').includes(name));
          if (match) activity = 'กิจกรรม'+match[0];
          else if (opening && !activity && Number(t.amount_in) === 2483) activity = 'กิจกรรมสุขภาพจิตดี';
        }
        const row = get(project, activity);
        row[opening ? 'carry' : 'income'] += Number(t.amount_in || 0);
        row.paid += Number(t.amount_out || 0);
      }
      if (!byProject.size) get(acc.name, '');
      rows.push(...Array.from(byProject.values()).sort((a,b) =>
        a.project.localeCompare(b.project,'th') || (nursery ? 0 : a.activity.localeCompare(b.activity,'th'))));
    }
    return rows;
  }

  // Only detail lines enter the annual totals. Account headers in the UI are subtotals.
  function annualReport(rows, school) {
    const fy = Store.getFY();
    const title = 'ทะเบียนเงินนอกงบประมาณแยกตามบัญชีและโครงการ ปีงบประมาณ ' + fy;
    const headers = ['บัญชี','โครงการ','กิจกรรม','ยกมา','งบใหม่ตามแผน','รวมตามแผน','รับจริง','จ่ายจริง'];
    const lines = rows.map(r => [r.acc.name, r.project, r.activity,
      r.carry, r.plan, r.plan == null ? null : r.plan+r.carry, r.income, r.paid]);
    const sum = i => lines.reduce((s,r) => s + Math.round((r[i] || 0)*100),0)/100;
    const total = ['รวมทุกบัญชี','','',sum(3),null,null,sum(6),sum(7)];
    return {fy,title,school:school.name || '',headers,lines,total};
  }

  function annualExcel(report) {
    if (!window.XLSX) return U.toast('ยังโหลดไลบรารี Excel ไม่สำเร็จ','err');
    const {fy,title,school,headers,lines,total} = report;
    const data = [[title],[school],headers,...lines,total];
    const ws = Exporter.sheetFromAOA(data.map(row=>row.map(v=>v == null ? '—' : v)), {
      cols:[26,44,36,16,17,17,16,16], merges:['A1:H1','A2:H2'],
      font:{name:'TH Sarabun New',sz:14},numCols:[3,4,5,6,7]
    });
    const edge = {style:'thin',color:{rgb:'89969F'}};
    ws['!rows'] = data.map((row,i) => {
      const strong = i < 3 || i === data.length-1;
      row.forEach((v,j) => {
        const cell = ws[XLSX.utils.encode_cell({r:i,c:j})];
        cell.s.font.bold = strong;
        cell.s.alignment = {horizontal:i<3?'center':j<3?'left':'right',vertical:'center',wrapText:j<3 || i===2};
        if (i>=2) cell.s.border = {top:edge,bottom:edge,left:edge,right:edge};
        if (strong && i>=2) cell.s.fill = {patternType:'solid',fgColor:{rgb:'E0EBF1'}};
      });
      return {hpt:i<3 ? 30 : 23*Math.max(1,...[21,36,29].map((n,j)=>Math.ceil(String(row[j]).length/n)))};
    });
    Exporter.downloadA4('เงินนอกงบ_แยกบัญชีและโครงการ_'+fy+'.xlsx','รายปี '+fy,ws,{landscape:true,repeatRows:3});
  }

  async function annualPrint(report) {
    if (document.getElementById('annualPrint')) return;
    const {title,school,headers,lines,total} = report;
    const row = values => '<tr>'+values.map((v,i)=>'<td>'+ (i<3 ? U.esc(v) : v==null?'—':U.money(v))+'</td>').join('')+'</tr>';
    const paper = U.el(`<section id="annualPrint">
      <style>
        @media screen {#annualPrint{display:none}}
        @media print {
          @page annualFunds{size:A4 landscape;margin:10mm}
          body > :not(#annualPrint){display:none!important}
          #annualPrint{display:block!important;page:annualFunds;width:100%;color:black}
          #annualPrint table{width:100%;table-layout:fixed;border-collapse:collapse;font:13pt/1.1 'TH Sarabun New',sans-serif}
          #annualPrint thead{display:table-header-group}
          #annualPrint tr{break-inside:avoid}
          #annualPrint th,#annualPrint td{border:1px solid #444;padding:1mm;overflow-wrap:anywhere;text-align:left}
          #annualPrint th{text-align:center}
          #annualPrint .heading{border:0;font-size:16pt}
          #annualPrint td:nth-child(n+4){text-align:right}
          #annualPrint tbody tr:last-child{font-weight:bold}
          #annualPrint tbody tr:nth-last-child(2){break-after:avoid}
        }
      </style>
      <table><colgroup>${[15,24,18,8.5,9,8.5,8.5,8.5].map(w=>'<col style="width:'+w+'%">').join('')}</colgroup>
      <thead><tr><th colspan="8" class="heading">${U.esc(title)}<br>${U.esc(school)}</th></tr>
      <tr>${headers.map(h=>'<th>'+h+'</th>').join('')}</tr></thead>
      <tbody>${lines.map(row).join('')}${row(total)}</tbody></table></section>`);
    document.body.appendChild(paper);
    const clear = () => paper.remove();
    try {
      await Promise.all([document.fonts.load('13pt "TH Sarabun New"'),document.fonts.load('bold 13pt "TH Sarabun New"')]);
      window.addEventListener('afterprint',clear,{once:true});
      window.print();
    } catch (error) { clear(); U.toast('ไม่สามารถเปิดหน้าพิมพ์ได้','err'); }
  }

  function annualCard(accounts, school) {
    const rows = annualRows(accounts, Store.txnsFY(), school.name, Store.getFY());
    const card = U.el(`<details class="card no-print" open><summary style="cursor:pointer"><b>เงินนอกงบประมาณตามบัญชีและโครงการ · ปี ${Store.getFY()}</b></summary>
      <div class="sub">ทุกบัญชีตลอดปี · เลือกชื่อบัญชีเพื่อดูทะเบียนรายเดือนด้านล่าง · งบตามแผนแยกจากยอดรับจริง</div>
      <div class="table-wrap"><table class="data"><thead><tr><th>บัญชี</th><th>โครงการ</th><th>กิจกรรม</th>
      <th>ยกมา</th><th>งบใหม่ตามแผน</th><th>รวมตามแผน</th><th>รับจริง</th><th>จ่ายจริง</th></tr></thead><tbody></tbody></table></div></details>`);
    const report = annualReport(rows,school);
    const actions = U.el(`<div class="toolbar"><button class="btn print" id="annualPdf">PDF / พิมพ์ A4 ทุกบัญชี</button>
      <button class="btn excel" id="annualExcel">Excel ทุกบัญชีทั้งปี</button>
      <strong>จ่ายรวมทั้งปี ${U.money(report.total[7])} บาท</strong></div>`);
    actions.querySelector('#annualPdf').onclick = () => annualPrint(report);
    actions.querySelector('#annualExcel').onclick = () => annualExcel(report);
    card.querySelector('summary').after(actions);
    const body = card.querySelector('tbody');
    const cell = v => `<td class="num">${v == null ? '—' : U.money(v)}</td>`;
    for (const acc of accounts) {
      const list = rows.filter(r => r.acc === acc);
      const total = key => list.reduce((s,r) => s + r[key],0);
      const budget = list.some(r => r.plan != null) ? total('plan') : null;
      const head = U.el(`<tr class="sum"><td colspan="3"><button type="button" class="chip">${U.esc(acc.name)}</button></td>
        ${cell(total('carry'))}${cell(budget)}${cell(budget == null ? null : budget+total('carry'))}${cell(total('income'))}${cell(total('paid'))}</tr>`);
      head.querySelector('button').onclick = () => {
        accId = acc.id;
        const latest = accTxns(acc.id).at(-1);
        if (latest) filterMonth = U.ymOf(latest.txn_date);
        App.go('reg-offbudget');
        requestAnimationFrame(() => document.querySelector('.offbudget-sheet')?.scrollIntoView());
      };
      body.appendChild(head);
      for (const r of list) {
        if (r.project === acc.name && !r.activity && list.length === 1) continue;
        body.appendChild(U.el(`<tr><td></td><td>${U.esc(r.project)}</td><td>${U.esc(r.activity)}</td>
          ${cell(r.carry)}${cell(r.plan)}${cell(r.plan == null ? null : r.plan+r.carry)}${cell(r.income)}${cell(r.paid)}</tr>`));
      }
    }
    return card;
  }

  function render(c) {
    const D = Store.data();
    if (!D.accounts.length) { c.appendChild(U.el('<div class="card"><div class="empty">ยังไม่มีบัญชี — เพิ่มได้ที่ “ข้อมูลหลัก → บัญชี”</div></div>')); return; }
    const accounts = [...D.accounts].sort((a,b) => rank(a.name)-rank(b.name) || a.name.localeCompare(b.name,'th'));
    if (!accId || !Store.accountById(accId)) accId = accounts[0].id;
    const months = App.monthOptions();
    if (!months.includes(filterMonth)) filterMonth = months[0] || U.ymOf(U.todayISO());
    const acc = Store.accountById(accId);
    const s = D.school || {};

    // ----- เลือกบัญชี -----
    const chips = U.el('<div class="card no-print"><div class="sub">เลือกบัญชี</div><div class="chips" id="accChips"></div></div>');
    const box = chips.querySelector('#accChips');
    accounts.forEach(a => {
      const chip = U.el(`<div class="chip ${a.id === accId ? 'active' : ''}">${U.esc(a.name)}</div>`);
      chip.onclick = () => { accId = a.id; App.go('reg-offbudget'); };
      box.appendChild(chip);
    });
    c.appendChild(annualCard(accounts,s));
    c.appendChild(chips);

    // ----- toolbar -----
    const tools = U.el(`<div class="toolbar no-print">
      <div class="field"><label>เดือน</label><select id="mSel"></select></div>
      <div class="spacer"></div>
      <button class="btn print" id="printBtn">🖨️ พิมพ์ A4</button>
      <button class="btn excel" id="xlsBtn">⬇️ Excel เดือนนี้</button>
      <button class="btn excel" id="xlsAllBtn">⬇️ Excel ทั้งปี</button>
    </div>`);
    const mSel = tools.querySelector('#mSel');
    months.forEach(m => mSel.appendChild(U.el(`<option value="${m}" ${m === filterMonth ? 'selected' : ''}>${U.thaiMonthYear(m)}</option>`)));
    mSel.onchange = () => { filterMonth = mSel.value; App.go('reg-offbudget'); };
    tools.querySelector('#printBtn').onclick = () => window.print();
    tools.querySelector('#xlsBtn').onclick = () => exportMonth(acc, filterMonth);
    tools.querySelector('#xlsAllBtn').onclick = () => exportAll(acc);
    c.appendChild(tools);

    c.appendChild(buildSheet(acc, filterMonth, s));
    c.appendChild(buildActivitySummary(acc, filterMonth));
  }

  // สร้างข้อมูลแถวของเดือน (ใช้ทั้งแสดงและ export)
  function computeMonth(acc, m) {
    const txns = accTxns(acc.id);
    const start = balanceBefore(acc, txns, m);      // คงเหลือต้นเดือน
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

  function exportMonth(acc, m) {
    Exporter.download(`เงินนอกงบ_${acc.name}_${m}.xlsx`, U.thaiMonthYear(m), aoaOf(acc, m, Store.data().school || {}), opts());
  }
  function exportAll(acc) {
    const s = Store.data().school || {};
    const months = Array.from(new Set(accTxns(acc.id).map(t => U.ymOf(t.txn_date)))).sort();
    if (!months.length) { U.toast('บัญชีนี้ยังไม่มีรายการ', 'err'); return; }
    Exporter.downloadMulti(`เงินนอกงบ_${acc.name}_ทั้งปี.xlsx`,
      months.map(m => ({ name: U.thaiMonthYear(m).slice(0, 20), aoa: aoaOf(acc, m, s), opts: opts() })));
  }

  window.RegOffbudget = { select: id => { accId = id; } };

  App.register('reg-offbudget', {
    title: 'ทะเบียนคุมเงินนอกงบประมาณ',
    subtitle: 'เลือกบัญชี → ดูยอดรับ/จ่าย/คงเหลือแบบสะสม',
    render,
  });
})();
