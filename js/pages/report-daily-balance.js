// ============================================================
//  รายงานเงินคงเหลือประจำวัน
// ============================================================
(function () {
  let reportDate = U.todayISO();
  let reportNote = '';
  const committeeStatement = 'คณะกรรมการเก็บรักษาเงินได้ตรวจนับเงินสดคงเหลือประจำวันถูกต้อง ตามรายการข้างต้นแล้ว และได้นำเงินสดเก็บรักษาไว้ในตู้นิรภัยเป็นที่เรียบร้อยแล้ว';

  function normalize(v) { return String(v || '').toLowerCase().replace(/\s+/g, ''); }
  const REPORT_NAMES = [
    ['เงินรายได้แผ่นดิน', ['raidai_pandin', 'รายได้แผ่นดิน']],
    ['ดอกเบี้ยเงินอุดหนุน', ['ดอกเบี้ยเงินอุดหนุน']],
    ['ดอกเบี้ยเงินอาหารกลางวัน', ['ดอกเบี้ยเงินอาหารกลางวัน', 'ดอกเบี้ยอาหารกลางวัน']],
    ['ภาษีหัก ณ ที่จ่าย', ['ภาษีหักณที่จ่าย', 'ภาษีหัก']],
    ['เงินประกันสัญญา (เงินส่วนราชการเป็นผู้เบิก)', ['เงินประกันสัญญา', 'ประกันสัญญา']],
    ['เงินรายได้สถานศึกษา', ['raidai', 'เงินรายได้สถานศึกษา', 'รายได้สถานศึกษา']],
    ['เงินบริจาคกองทุนเพื่อการศึกษา', ['kongtun', 'เงินบริจาคกองทุน', 'กองทุนเพื่อการศึกษา']],
    ['เงินอุดหนุนรายหัวอนุบาล', ['anuban_udnun', 'อนุบาลอุดหนุน', 'อุดหนุนรายหัวอนุบาล']],
    ['เงินอุดหนุนรายหัวประถม', ['prathom_udnun', 'ประถมอุดหนุน', 'อุดหนุนรายหัวประถม']],
    ['เงินกิจกรรมพัฒนาผู้เรียน', ['pattana', 'กิจกรรมพัฒนาผู้เรียน', 'พัฒนาผู้เรียน']],
    ['เงินค่าหนังสือเรียน', ['book', 'หนังสือเรียน']],
    ['เงินค่าเครื่องแบบนักเรียน', ['uniform', 'เครื่องแบบนักเรียน']],
    ['เงินค่าอุปกรณ์การเรียน', ['upakorn', 'อุปกรณ์การเรียน']],
    ['เงินอุดหนุนปัจจัยพื้นฐานนักเรียนยากจน', ['yakjon', 'ปัจจัยพื้นฐานนักเรียนยากจน']],
    ['เงินอุดหนุนนักเรียนยากจนพิเศษแบบมีเงื่อนไข', ['yakjon_special', 'ปัจจัยพื้นฐานนักเรียนยากจนพิเศษ', 'ยากจนพิเศษ', 'แบบมีเงื่อนไข']],
    ['เงินอุดหนุนโครงการอาหารกลางวัน', ['ahan_klangwan', 'โครงการอาหารกลางวัน', 'อาหารกลางวัน']],
  ];
  const MAPPING_KEY = 'dailyBalanceAccountMapping';
  function mappingData() {
    try { return JSON.parse(localStorage.getItem(MAPPING_KEY) || '{}'); } catch (e) { return {}; }
  }
  function saveMapping(data) {
    localStorage.setItem(MAPPING_KEY, JSON.stringify(data));
  }
  function inferredName(a) {
    const text = normalize(`${a.code || ''} ${a.name || ''}`);
    let name = a.name || 'ไม่ระบุชื่อบัญชี';
    let matchLength = 0;
    for (const [reportName, keys] of REPORT_NAMES) {
      for (const key of keys) {
        const alias = normalize(key);
        if (alias.length > matchLength && text.includes(alias)) {
          name = reportName;
          matchLength = alias.length;
        }
      }
    }
    return name;
  }
  function officialName(a) {
    const setting = mappingData()[a.id] || {};
    return String(setting.label || setting.target || inferredName(a)).trim();
  }
  function isBudgetAccount(a) {
    const target = (mappingData()[a.id] || {}).target;
    if (target) return REPORT_NAMES.slice(0, 3).some(([name]) => name === target);
    const text = normalize(`${a.category || ''} ${a.name || ''} ${a.code || ''}`);
    return text.includes('เงินงบประมาณ') || text.includes('budget') || text.includes('รายได้แผ่นดิน') ||
      text.includes('raidai_pandin') || text.includes('ดอกเบี้ยเงินอุดหนุน') || text.includes('ดอกเบี้ยอาหารกลางวัน') ||
      text.includes('ดอกเบี้ยเงินอาหารกลางวัน');
  }

  function rowsAt(date) {
    const D = Store.data();
    const transactions = Store.txnsFY();
    return D.accounts.filter(a => a.active !== false).map(a => {
      const openingFY = a.opening_date ? Store.fyOfDate(a.opening_date) : Store.START_FY;
      const useOpening = openingFY === Store.getFY() && (!a.opening_date || a.opening_date <= date);
      const bal = {
        cash: useOpening ? Number(a.opening_cash || 0) : 0,
        bank: useOpening ? Number(a.opening_bank || 0) : 0,
        gov: useOpening ? Number(a.opening_govdeposit || 0) : 0,
      };
      let received = 0, spent = 0;
      transactions.filter(t => t.account_id === a.id && t.txn_date <= date &&
        (!a.opening_date || t.txn_date >= a.opening_date)).forEach(t => {
        const key = t.bal_type === 'cash' ? 'cash' : t.bal_type === 'govdeposit' ? 'gov' : 'bank';
        const incoming = Number(t.amount_in || 0), outgoing = Number(t.amount_out || 0);
        received += incoming;
        spent += outgoing;
        bal[key] += incoming - outgoing;
      });
      return { account: a, ...bal, received, spent, total: bal.cash + bal.bank + bal.gov };
    }).sort((a, b) => Number(a.account.sort || 0) - Number(b.account.sort || 0));
  }

  function totals(rows) {
    return rows.reduce((s, r) => ({ cash: s.cash + r.cash, bank: s.bank + r.bank,
      gov: s.gov + r.gov, total: s.total + r.total }), { cash: 0, bank: 0, gov: 0, total: 0 });
  }

  function accountHierarchy(rows) {
    const D = Store.data();
    const byParent = new Map();
    rows.forEach(r => {
      const parentId = r.account.school_account_id || '';
      if (!byParent.has(parentId)) byParent.set(parentId, []);
      byParent.get(parentId).push(r);
    });
    const parentIds = new Set(D.schoolAccounts.map(a => a.id));
    const parents = [...D.schoolAccounts]
      .sort((a, b) => Number(a.sort || 0) - Number(b.sort || 0))
      .map(account => {
        const children = byParent.get(account.id) || [];
        return { account, children, ...totals(children) };
      });
    const unassigned = [...(byParent.get('') || [])];
    byParent.forEach((children, parentId) => {
      if (parentId && !parentIds.has(parentId)) unassigned.push(...children);
    });
    return { parents, unassigned, all: totals(rows) };
  }

  function groupedRows(rows) {
    const grouped = new Map();
    rows.forEach(r => {
      const name = officialName(r.account);
      const key = `${isBudgetAccount(r.account) ? 'budget' : 'other'}|${name}`;
      if (!grouped.has(key)) grouped.set(key, { account: r.account, name, budget: isBudgetAccount(r.account), cash: 0, bank: 0, gov: 0, total: 0 });
      const g = grouped.get(key);
      g.cash += r.cash; g.bank += r.bank; g.gov += r.gov; g.total += r.total;
    });
    const order = new Map(REPORT_NAMES.map(([name], i) => [name, i]));
    return [...grouped.values()].sort((a, b) => (order.get(a.name) ?? 999) - (order.get(b.name) ?? 999) || Number(a.account.sort || 0) - Number(b.account.sort || 0));
  }

  function thaiBahtText(value) {
    const number = Math.abs(Number(value || 0)).toFixed(2);
    const [integer, satang] = number.split('.');
    const digit = ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
    const unit = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];
    function underMillion(text) {
      const chars = text.replace(/^0+/, '').split('');
      if (!chars.length) return '';
      return chars.map((c, i) => {
        const n = Number(c), pos = chars.length - i - 1;
        if (!n) return '';
        if (pos === 1 && n === 1) return 'สิบ';
        if (pos === 1 && n === 2) return 'ยี่สิบ';
        if (pos === 0 && n === 1 && chars.length > 1) return 'เอ็ด';
        return digit[n] + unit[pos];
      }).join('');
    }
    function integerText(text) {
      if (text === '0') return 'ศูนย์';
      if (text.length <= 6) return underMillion(text);
      return integerText(text.slice(0, -6)) + 'ล้าน' + underMillion(text.slice(-6));
    }
    const prefix = Number(value) < 0 ? 'ลบ' : '';
    return prefix + integerText(integer) + 'บาท' + (satang === '00' ? 'ถ้วน' : underMillion(satang) + 'สตางค์');
  }

  function reportRows(date) {
    const rows = groupedRows(rowsAt(date));
    const noteLines = reportNote.split(/\r?\n/);
    const other = rows.filter(r => !r.budget);
    other.forEach((row, index) => {
      row.note = index === other.length - 1 ? noteLines.slice(index).join('\n') : noteLines[index] || '';
    });
    return rows;
  }

  function reportNode(date) {
    const s = Store.data().school || {}, rows = reportRows(date), grand = totals(rows);
    const node = U.el(`<section class="daily-balance-page" id="dailyBalanceDocument">
      <div class="report-top"><div class="report-fy">ปีงบประมาณ ${Store.getFY()}</div>
        <div class="report-org">ส่วนราชการ ${U.esc(s.name || '')}</div>
        <div class="report-title">รายงานเงินคงเหลือประจำวัน</div>
        <div class="report-date">ประจำวันที่ ${U.esc(U.thaiDate(date, { full: true, fullYear: true }))}</div></div>
    <table class="daily-balance-table"><colgroup>${[33, 10, 14, 13, 13, 17].map(width => `<col style="width:${width}%">`).join('')}</colgroup>
      <thead><tr><th>ประเภท</th><th>เงินสด</th><th>เงินฝาก<br>ธนาคาร</th>
        <th>เงินฝาก<br>ส่วนราชการ<br>ผู้เบิก</th><th>รวม</th><th>หมายเหตุ</th></tr></thead><tbody></tbody></table>
      <div class="daily-balance-words"><b>รวมเป็นเงิน</b>&nbsp;&nbsp; (${U.esc(thaiBahtText(grand.total))})</div>
      <div class="daily-balance-signatures"><div class="sign-two">
        <div>ลงชื่อ........................................ ผู้จัดทำรายการ<br>(${U.esc(s.finance_officer || '')})<br>ตำแหน่ง ครู</div>
        <div>ลงชื่อ........................................ ผู้ตรวจ<br>(${U.esc(s.auditor || '')})<br>ตำแหน่ง ครู</div></div>
        <div>${committeeStatement}</div>
        <div class="committee">${[1,2,3].map(() => '<div><div class="line"></div>กรรมการ</div>').join('')}</div>
        <div class="sign-one">ลงชื่อ........................................ หัวหน้าหน่วยงานย่อย<br>(${U.esc(s.director || '')})<br>ตำแหน่ง ผู้อำนวยการ${U.esc(s.name || 'โรงเรียน')}</div></div>
    </section>`);
    const body = node.querySelector('tbody');
    [['เงินงบประมาณ', rows.filter(r => r.budget)],
      ['เงินนอกงบประมาณ', rows.filter(r => !r.budget)]].forEach(([label, group]) => {
      body.appendChild(U.el(`<tr class="section"><td colspan="6">${label}</td></tr>`));
      if (!group.length) body.appendChild(U.el('<tr><td>ไม่มีรายการ</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td></td></tr>'));
      group.forEach(r => {
        const rowClass = r.name === 'เงินประกันสัญญา (เงินส่วนราชการเป็นผู้เบิก)' ? ' class="contract-deposit-row"' : '';
        body.appendChild(U.el(`<tr${rowClass}><td>${U.esc(r.name)}</td><td class="num">${U.money0(r.cash) || '-'}</td>
          <td class="num">${U.money0(r.bank) || '-'}</td><td class="num">${U.money0(r.gov) || '-'}</td><td class="num">${U.money0(r.total) || '-'}</td>
          <td class="daily-report-note">${U.esc(r.note || '')}</td></tr>`));
      });
    });
    body.appendChild(U.el(`<tr class="total"><td class="c">รวมเป็นเงิน</td><td class="num">${U.money(grand.cash)}</td><td class="num">${U.money(grand.bank)}</td>
      <td class="num">${U.money(grand.gov)}</td><td class="num">${U.money(grand.total)}</td><td></td></tr>`));
    return node;
  }

  function mappingPanel(date, rebuild) {
    const rows = rowsAt(date), saved = mappingData(), hierarchy = accountHierarchy(rows);
    const panel = U.el(`<div class="card no-print daily-mapping-panel">
      <div class="daily-mapping-head"><div><h3>ตั้งค่าบัญชีโรงเรียนสำหรับรายงาน</h3>
        <div class="sub">บัญชีหลักดึงจากข้อมูลโรงเรียน โดยทะเบียนคุมจะแสดงเป็นรายการย่อย ยอดบัญชีหลักคำนวณจากผลรวมทะเบียนย่อยโดยไม่นับซ้ำ</div></div>
        <button class="btn ghost sm" id="resetMapping">คืนค่าจับคู่อัตโนมัติ</button></div>
      <div class="table-wrap"><table class="data daily-mapping-table"><thead><tr>
        <th>บัญชีหลัก / ทะเบียนคุมย่อย</th><th>นำไปรวมในรายการ</th><th>ชื่อที่แสดงในรายงาน</th>
        <th class="num">เงินสด</th><th class="num">เงินฝากธนาคาร</th><th class="num">ฝากส่วนราชการ</th><th class="num">รวม</th>
      </tr></thead><tbody></tbody></table></div>
      <div class="mapping-hint">ยอดแถวบัญชีหลักเป็นผลรวมเพื่อการตรวจสอบเท่านั้น สูตรรายงานจะรวมจากทะเบียนคุมย่อยแต่ละรายการเพียงครั้งเดียว</div>
    </div>`);
    const body = panel.querySelector('tbody');
    const appendLedger = r => {
      const current = saved[r.account.id] || {};
      const target = current.target || inferredName(r.account);
      const label = current.label || target;
      const tr = U.el(`<tr class="mapping-ledger-row"><td><div class="mapping-ledger-name"><span class="mapping-tree">└</span><div><b>${U.esc(r.account.name || '')}</b><div class="sub">ทะเบียนคุม · ${U.esc(r.account.code || r.account.id || '')}</div></div></div></td>
        <td><select class="mapping-target"></select></td>
        <td><input class="mapping-label" value="${U.esc(label)}" aria-label="ชื่อที่แสดงของ ${U.esc(r.account.name || '')}"></td>
        <td class="num">${U.money(r.cash)}</td><td class="num">${U.money(r.bank)}</td><td class="num">${U.money(r.gov)}</td><td class="num"><b>${U.money(r.total)}</b></td></tr>`);
      const select = tr.querySelector('.mapping-target');
      REPORT_NAMES.forEach(([name]) => select.appendChild(U.el(`<option value="${U.esc(name)}" ${name === target ? 'selected' : ''}>${U.esc(name)}</option>`)));
      const storeRow = () => {
        const data = mappingData();
        data[r.account.id] = { target: select.value, label: tr.querySelector('.mapping-label').value.trim() || select.value };
        saveMapping(data); rebuild();
      };
      select.onchange = () => { tr.querySelector('.mapping-label').value = select.value; storeRow(); };
      tr.querySelector('.mapping-label').onchange = storeRow;
      body.appendChild(tr);
    };
    const appendParent = (parent, children, sum) => {
      body.appendChild(U.el(`<tr class="mapping-parent-row"><td><div class="mapping-parent-name"><span>🏦</span><div><b>${U.esc(parent.name || '')}</b><div class="sub">บัญชีหลัก${parent.account_no ? ` · ${U.esc(parent.account_no)}` : ''}</div></div></div></td>
        <td colspan="2"><span class="mapping-child-count">${children.length} ทะเบียนคุมย่อย</span></td>
        <td class="num">${U.money(sum.cash)}</td><td class="num">${U.money(sum.bank)}</td><td class="num">${U.money(sum.gov)}</td><td class="num"><b>${U.money(sum.total)}</b></td></tr>`));
      if (!children.length) body.appendChild(U.el('<tr class="mapping-empty-row"><td colspan="7">ยังไม่มีทะเบียนคุมภายใต้บัญชีหลักนี้</td></tr>'));
      children.forEach(appendLedger);
    };
    hierarchy.parents.forEach(p => appendParent(p.account, p.children, p));
    if (hierarchy.unassigned.length) {
      const sum = totals(hierarchy.unassigned);
      appendParent({ name: 'ยังไม่จัดเข้าบัญชีหลัก' }, hierarchy.unassigned, sum);
    }
    if (!hierarchy.parents.length && !hierarchy.unassigned.length) {
      body.appendChild(U.el('<tr><td colspan="7"><div class="empty">ยังไม่มีบัญชีหลักหรือทะเบียนคุม</div></td></tr>'));
    }
    body.appendChild(U.el(`<tr class="mapping-grand-row"><td colspan="3">รวมทุกบัญชีหลัก</td><td class="num">${U.money(hierarchy.all.cash)}</td>
      <td class="num">${U.money(hierarchy.all.bank)}</td><td class="num">${U.money(hierarchy.all.gov)}</td><td class="num"><b>${U.money(hierarchy.all.total)}</b></td></tr>`));
    panel.querySelector('#resetMapping').onclick = () => { localStorage.removeItem(MAPPING_KEY); rebuild(); U.toast('คืนค่าการจับคู่อัตโนมัติแล้ว'); };
    return panel;
  }

  async function downloadPdf(node) {
    if (!window.html2pdf) { U.toast('ยังโหลดตัวสร้าง PDF ไม่สำเร็จ', 'err'); return; }
    U.toast('กำลังสร้างไฟล์ PDF...');
    try {
      const faces = await Promise.all([400, 700].map(weight => document.fonts.load(weight + ' 16px "TH Sarabun New"', 'รายงาน')));
      if (faces.some(matches => !matches.length)) throw new Error('Missing report font');
    } catch {
      U.toast('โหลดฟอนต์ TH Sarabun New ไม่สำเร็จ กรุณาลองใหม่', 'err');
      return;
    }
    // Use a fixed capture width inside the A4 margins, independent of the viewport.
    const printable = node.cloneNode(true);
    Object.assign(printable.style, { boxSizing: 'border-box', width: '190mm', maxWidth: 'none', margin: '0', padding: '1mm' });
    await html2pdf().set({ margin: [8, 9, 8, 9], filename: `รายงานเงินคงเหลือประจำวัน_${reportDate}.pdf`,
      image: { type: 'jpeg', quality: 0.98 }, html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css'], avoid: ['tr', '.daily-balance-signatures'] }
    }).from(printable).save().catch(() => U.toast('สร้าง PDF ไม่สำเร็จ กรุณาลองใหม่', 'err'));
  }

  function balanceSheet(date) {
    if (!window.XLSX) { U.toast('ยังโหลดไลบรารี Excel ไม่สำเร็จ', 'err'); return; }
    const school = Store.data().school || {}, rows = reportRows(date), grand = totals(rows);
    const values = [], merges = [], heights = [], styles = [];
    const add = (cells, { spans = [], height, bold, align, table } = {}) => {
      values.push(cells);
      const row = values.length;
      spans.forEach(([first, last]) => merges.push(`${first}${row}:${last}${row}`));
      heights.push(height ? { hpt: height } : {});
      styles.push({ bold, align, table });
    };
    const full = [['A', 'F']], halves = [['A', 'C'], ['D', 'F']];
    const centered = { spans: full, align: 'center' };
    const paired = { spans: halves, align: 'center' };
    const columns = r => [r.cash, r.bank, r.gov, r.total];
    add([`ปีงบประมาณ ${Store.getFY()}`], { spans: full, align: 'right', height: 20 });
    add([`ส่วนราชการ ${school.name || ''}`], { ...centered, bold: true, height: 19 });
    add(['รายงานเงินคงเหลือประจำวัน'], { ...centered, bold: true, height: 19 });
    add([`ประจำวันที่ ${U.thaiDate(date, { full: true, fullYear: true })}`], { ...centered, bold: true, height: 22 });
    add(['ประเภท', 'เงินสด', 'เงินฝาก\nธนาคาร', 'เงินฝาก\nส่วนราชการ\nผู้เบิก', 'รวม', 'หมายเหตุ'],
      { table: 'heading', align: 'center', bold: true, height: 58 });
    for (const [label, budget] of [['เงินงบประมาณ', true], ['เงินนอกงบประมาณ', false]]) {
      add([label, '', '', '', '', ''], { spans: full, table: 'section', bold: true, height: 18 });
      const group = rows.filter(r => r.budget === budget);
      group.forEach(r => add([r.name, ...columns(r), r.note || ''], { table: 'body' }));
      if (!group.length) add(['ไม่มีรายการ', '-', '-', '-', '-', ''], { table: 'body' });
    }
    add(['รวมทั้งสิ้น', ...columns(grand), ''], { table: 'body', bold: true, height: 20 });
    add([`รวมเป็นเงิน (${thaiBahtText(grand.total)})`], { ...centered, height: 22 });
    const pairedRow = (left, right) => add([left, null, null, right], { ...paired, height: 18 });
    pairedRow('ลงชื่อ............................ ผู้จัดทำรายการ', 'ลงชื่อ............................ ผู้ตรวจ');
    pairedRow(`(${school.finance_officer || ''})`, `(${school.auditor || ''})`);
    pairedRow('ตำแหน่ง ครู', 'ตำแหน่ง ครู');
    add([committeeStatement], { ...centered, height: 34 });
    add(['............................', null, '............................', null, '............................', null],
      { spans: [['A', 'B'], ['C', 'D'], ['E', 'F']], align: 'center', height: 17 });
    add(['กรรมการ', null, 'กรรมการ', null, 'กรรมการ', null],
      { spans: [['A', 'B'], ['C', 'D'], ['E', 'F']], align: 'center', height: 17 });
    add(['ลงชื่อ............................ หัวหน้าหน่วยงานย่อย'], { ...centered, height: 22 });
    add([`(${school.director || ''})`], { ...centered, height: 18 });
    add([`ตำแหน่ง ผู้อำนวยการ${school.name || 'โรงเรียน'}`], { ...centered, height: 18 });

    const ws = Exporter.sheetFromAOA(values, {
      merges, cols: [43, 13, 16, 16, 17, 21], numCols: [1, 2, 3, 4],
      font: { name: 'TH Sarabun New', sz: 14 }
    });
    ws['!registerForm']=true;
    ws['!rows'] = heights.map((h,i)=>{
      if (styles[i].table==='body') {
        const note = String(values[i][5]||'').split(/\r?\n/).reduce((a,t)=>a+Math.max(1,Math.ceil(t.length/19)),0);
        return {hpt:Math.min(409,4+22*Math.max(note,Math.ceil(values[i][0].length/36)))};
      }
      return {hpt:Math.max(23,(h.hpt||0)+4)};
    });
    const edge = { style: 'thin', color: { rgb: '111111' } };
    values.forEach((cells, row) => cells.forEach((_, col) => {
      const cell = ws[XLSX.utils.encode_cell({ r: row, c: col })];
      if (!cell) return;
      const { bold, align, table } = styles[row];
      cell.s.font.bold = Boolean(bold);
      cell.s.alignment = {
        horizontal: table && col === 0 ? 'left' : align || (col === 5 ? 'center' : undefined),
        vertical: 'center', wrapText: table!=='body' || col===0 || col===5,
        shrinkToFit: table==='body' && col>0 && col<5
      };
      if (table) {
        cell.s.border = table === 'section'
          ? { top: edge, bottom: edge, ...(col === 0 ? { left: edge } : {}), ...(col === 5 ? { right: edge } : {}) }
          : { top: edge, bottom: edge, left: edge, right: edge };
        if (table !== 'body') cell.s.fill = { patternType: 'solid', fgColor: { rgb: 'F4F5F1' } };
      }
    }));
    return ws;
  }

  function downloadExcel(date) {
    const ws = balanceSheet(date);
    if (!ws) return;
    Exporter.downloadA4(`รายงานเงินคงเหลือ-${date}.xlsx`, 'เงินคงเหลือประจำวัน', ws);
  }

  function zipBooks() {
    const date = Store.fyOfDate(reportDate) === Store.getFY() ? reportDate : Store.defaultDateForFY();
    const node = reportNode(date);
    node.removeAttribute('id');
    return [{
      name:'01 รายงานเงินคงเหลือประจำวัน_'+date,
      layout:{landscape:false,fitHeight:1,report:'balance'},
      sheets:[{name:'เงินคงเหลือประจำวัน',ws:balanceSheet(date)}],
      forms:[node]
    }];
  }

  function render(c) {
    if (Store.fyOfDate(reportDate) !== Store.getFY()) reportDate = Store.defaultDateForFY();
    const endYear = Store.getFY() - 543;
    const fyStart = `${endYear - 1}-10-01`, fyEnd = `${endYear}-09-30`;
    const toolbar = U.el(`<div class="toolbar no-print"><div class="field"><label>วันที่รายงาน</label><input type="date" id="balanceDate" min="${fyStart}" max="${fyEnd}" value="${reportDate}"></div>
      <div class="field daily-note-field"><label>หมายเหตุ (พิมพ์แยกบรรทัดได้)</label><textarea id="balanceNote" rows="3" placeholder="เช่น ไม่มีการรับจ่ายเงิน&#10;15 ส.ค. 69&#10;ถึง&#10;27 ส.ค. 69&#10;(ชื่อผู้รับผิดชอบ)"></textarea></div>
      <button class="btn ghost" id="refreshBalance">🔄 คำนวณใหม่</button><div class="spacer"></div>
      <button class="btn print" id="printBalance">🖨️ พิมพ์ A4</button><button class="btn primary" id="pdfBalance">⬇️ ดาวน์โหลด PDF</button></div>`);
    const card = U.el('<div class="card daily-balance-card"></div>');
    const editor = U.el(`<details class="card no-print" style="margin-bottom:12px">
      <summary style="cursor:pointer;font-weight:bold">เพิ่มข้อความหรือรูปภาพในช่องหมายเหตุ</summary>
      <div class="toolbar" style="margin-top:10px">
        <label class="field">เลือกแถว<select id="noteRow"></select></label>
        <label class="field">ข้อความเพิ่มเติม<textarea id="rowText" rows="2" maxlength="100"></textarea></label>
        <label class="field">รูปภาพ PNG, JPG หรือ WebP (ไม่เกิน 5 MB)<input type="file" accept="image/png,image/jpeg,image/webp" id="rowImage"></label>
        <button type="button" class="btn ghost" id="clearImage">ลบรูป</button>
        <button type="button" class="btn ghost" id="clearRow">ล้างส่วนที่เพิ่มในแถวนี้</button>
      </div>
      <small>คลิกช่องหมายเหตุในตารางเพื่อเลือกแถว ใช้กับพิมพ์ A4 และ PDF หน้านี้เท่านั้น ข้อมูลที่เพิ่มจะหายเมื่อเปลี่ยนวันหรือออกจากหน้า</small>
    </details>`);
    const select = editor.querySelector('#noteRow'), text = editor.querySelector('#rowText');
    const file = editor.querySelector('#rowImage'), extras = new Map();
    let cells = new Map();
    function syncEditor() {
      const item = extras.get(select.value);
      text.value = item?.text || '';
      file.value = '';
      editor.querySelector('#clearImage').disabled = !item?.src;
    }
    function paint(name) {
      const cell = cells.get(name);
      if (!cell) return;
      const item = extras.get(name);
      cell.textContent = [cell.dataset.original, item?.text].filter(Boolean).join('\n');
      if (item?.src) {
        const img = new Image();
        img.alt = 'ภาพประกอบ ' + name;
        img.style.cssText = 'display:block;max-width:100%;max-height:16mm;margin:auto';
        img.src = item.src;
        cell.appendChild(img);
      }
    }
    function bindNotes() {
      const prev = select.value;
      select.replaceChildren();
      cells.clear();
      card.querySelectorAll('.daily-report-note').forEach(cell => {
        const name = cell.parentElement.cells[0].textContent.trim();
        cells.set(name, cell);
        select.add(new Option(name, name));
        cell.dataset.original = cell.textContent;
        cell.style.cursor = 'pointer';
        cell.title = 'เพิ่มข้อความหรือรูปภาพ';
        cell.onclick = () => {
          editor.open = true;
          select.value = name;
          syncEditor();
          text.focus();
        };
        paint(name);
      });
      if (cells.has(prev)) select.value = prev;
      syncEditor();
    }
    select.onchange = syncEditor;
    text.oninput = () => {
      const name = select.value;
      extras.set(name, {...extras.get(name), text:text.value});
      paint(name);
    };
    file.onchange = async () => {
      const f = file.files[0], name = select.value;
      if (!f) return;
      try {
        if (f.size > 5*1024*1024 || !['image/png','image/jpeg','image/webp'].includes(f.type)) throw Error();
        const bitmap = await createImageBitmap(f);
        if (file.files[0] !== f) { bitmap.close(); return; }
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 720/bitmap.width, 480/bitmap.height);
        canvas.width = Math.max(1, Math.round(bitmap.width*scale));
        canvas.height = Math.max(1, Math.round(bitmap.height*scale));
        canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
        bitmap.close();
        extras.set(name, {...extras.get(name), src:canvas.toDataURL()});
        paint(name);
        syncEditor();
      } catch {
        file.value = '';
        U.toast('กรุณาเลือกรูป PNG, JPG หรือ WebP ไม่เกิน 5 MB', 'err');
      }
    };
    editor.querySelector('#clearImage').onclick = () => {
      extras.set(select.value, {text:text.value});
      paint(select.value); syncEditor();
    };
    editor.querySelector('#clearRow').onclick = () => {
      extras.delete(select.value); paint(select.value); syncEditor();
    };
    async function output(pdf) {
      const page = card.querySelector('#dailyBalanceDocument');
      try {
        await document.fonts.ready;
        await Promise.all(Array.from(page.querySelectorAll('img'), img => img.decode()));
      } catch { U.toast('โหลดรูปไม่สำเร็จ กรุณาเลือกรูปใหม่', 'err'); return; }
      if (pdf) await downloadPdf(page);
      else window.print();
    }
    const mapping = U.el('<div></div>');
    const rebuild = () => {
      card.innerHTML = ''; card.appendChild(reportNode(reportDate));
      bindNotes();
      mapping.innerHTML = ''; mapping.appendChild(mappingPanel(reportDate, rebuild));
    };
    toolbar.querySelector('#balanceDate').onchange = e => {
      const next = e.target.value || Store.defaultDateForFY();
      if (Store.fyOfDate(next) !== Store.getFY()) {
        U.toast(`กรุณาเลือกวันที่ในปีงบประมาณ ${Store.getFY()}`, 'err');
        e.target.value = reportDate;
        return;
      }
      if (next !== reportDate) extras.clear();
      reportDate = next; rebuild();
    };
    toolbar.querySelector('#balanceNote').oninput = e => { reportNote = e.target.value; rebuild(); };
    toolbar.querySelector('#refreshBalance').onclick = async () => { await App.reload(true); rebuild(); U.toast('ซิงค์และคำนวณยอดใหม่แล้ว'); };
    toolbar.querySelector('#printBalance').onclick = () => output(false);
    toolbar.querySelector('#pdfBalance').onclick = () => output(true);
    const excel = U.el('<button class="btn excel" type="button">Excel</button>');
    excel.onclick = () => downloadExcel(reportDate);
    toolbar.appendChild(excel);
    c.append(toolbar, editor, card, mapping); rebuild();
  }

  App.register('report-daily-balance', {
    title: 'รายงานเงินคงเหลือประจำวัน',
    subtitle: 'ซิงค์ยอดจากทุกบัญชี คำนวณถึงวันที่เลือก และดาวน์โหลดเป็น PDF A4',
    render, rowsAt, zipBooks, bookCount:()=>1,
  });
})();
