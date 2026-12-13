// ============================================================
//  หน้า "ข้อมูลหลัก" — โรงเรียน / ครู-ตำแหน่ง / บัญชี-ยอดยกมา / ปฏิทิน
// ============================================================
(function () {
  let tab = 'school';
  const TABS = [
    { k: 'school', label: '🏫 ข้อมูลโรงเรียน' },
    { k: 'staff', label: '👩‍🏫 ครู & ตำแหน่ง' },
    { k: 'accounts', label: '🏦 บัญชีโรงเรียน' },
    { k: 'projects', label: '📁 โครงการ' },
    { k: 'fiscalyears', label: '🗓️ ปีงบประมาณ' },
    { k: 'calendar', label: '📅 ปฏิทิน' },
  ];

  async function refresh() { await Store.loadAll(); App.go('settings'); }

  function render(c) {
    const D = Store.data();
    // แถบแท็บ
    const bar = U.el('<div class="card"><div class="chips" id="tabbar"></div></div>');
    const tb = bar.querySelector('#tabbar');
    TABS.forEach(t => {
      const chip = U.el(`<div class="chip ${tab === t.k ? 'active' : ''}">${t.label}</div>`);
      chip.onclick = () => { tab = t.k; App.go('settings'); };
      tb.appendChild(chip);
    });
    c.appendChild(bar);
    const body = U.el('<div></div>');
    c.appendChild(body);
    if (tab === 'school') renderSchool(body, D);
    if (tab === 'staff') renderStaff(body, D);
    if (tab === 'accounts') renderAccounts(body, D);
    if (tab === 'projects') renderProjects(body, D);
    if (tab === 'fiscalyears') renderFiscalYears(body, D);
    if (tab === 'calendar') renderCalendar(body, D);
  }

  // ---------------- โรงเรียน ----------------
  function renderSchool(c, D) {
    const s = D.school || {};
    const emailCard = U.el(`<div class="card"><h3>อีเมลประจำบัญชีโรงเรียน</h3>
      <div class="sub">ใช้สำหรับยืนยันตัวตนและกู้คืนรหัสผ่านในขั้นถัดไป</div>
      <div class="btn-row"><div class="field" style="flex:1;min-width:240px"><label>อีเมล</label>
        <input id="schoolAccountEmail" type="email" autocomplete="email" value="${U.esc(Store.getSession()?.email || '')}" placeholder="school@example.com"></div>
        <button class="btn primary" id="saveSchoolEmail">💾 บันทึกอีเมล</button></div></div>`);
    emailCard.querySelector('#saveSchoolEmail').onclick = async () => {
      const email = emailCard.querySelector('#schoolAccountEmail').value.trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { U.toast('รูปแบบอีเมลไม่ถูกต้อง', 'err'); return; }
      try { await Store.setAccountEmail(email); U.toast('บันทึกอีเมลแล้ว'); }
      catch (e) { U.toast('บันทึกอีเมลไม่สำเร็จ: ' + (e.message || e), 'err'); }
    };
    c.appendChild(emailCard);
    const card = U.el(`<div class="card">
      <h3>ข้อมูลโรงเรียน</h3>
      <div class="sub">ใช้แสดงหัวกระดาษของทุกทะเบียนคุมและช่องลงชื่อท้ายกระดาษ</div>
      <div class="grid c2" id="sf"></div>
      <div class="btn-row" style="margin-top:16px"><button class="btn primary" id="saveSchool">💾 บันทึกข้อมูลโรงเรียน</button></div>
    </div>`);
    const f = card.querySelector('#sf');
    const fields = [
      { n: 'name', l: 'ชื่อโรงเรียน', col: 1 },
      { n: 'office', l: 'สังกัด / สำนักงานเขต (เช่น สพป.นม.3)' },
      { n: 'fiscal_year', l: 'ปีงบประมาณ (พ.ศ.)', t: 'number' },
      { n: 'district', l: 'อำเภอ' },
      { n: 'province', l: 'จังหวัด' },
      { n: 'finance_officer', l: 'เจ้าหน้าที่การเงิน (ลงชื่อ)' },
      { n: 'auditor', l: 'ผู้ตรวจสอบ (ลงชื่อ)' },
      { n: 'director', l: 'ผู้อำนวยการ (ลงชื่อ)' },
    ];
    const inputs = {};
    fields.forEach(fd => {
      const w = U.el(`<div class="field" style="${fd.col === 1 ? 'grid-column:span 2' : ''}"><label>${fd.l}</label><input type="${fd.t || 'text'}" value="${U.esc(s[fd.n] ?? '')}"></div>`);
      inputs[fd.n] = w.querySelector('input');
      f.appendChild(w);
    });
    card.querySelector('#saveSchool').onclick = async () => {
      const patch = {};
      Object.entries(inputs).forEach(([k, i]) => patch[k] = k === 'fiscal_year' ? Number(i.value || 0) : i.value.trim());
      try { await Store.upsertSchool(patch); U.toast('บันทึกข้อมูลโรงเรียนแล้ว'); App.go('settings'); }
      catch (e) { U.toast('บันทึกไม่สำเร็จ: ' + (e.message || e), 'err'); }
    };
    c.appendChild(card);
  }

  // ---------------- ครู & ตำแหน่ง ----------------
  function renderStaff(c, D) {
    // ตำแหน่ง
    const posCard = U.el(`<div class="card"><div style="display:flex;justify-content:space-between;align-items:center">
      <div><h3>ตำแหน่ง</h3><div class="sub">รายการตำแหน่งสำหรับเลือกให้ครู</div></div>
      <button class="btn primary sm" id="addPos">+ เพิ่มตำแหน่ง</button></div>
      <div class="table-wrap"><table class="data"><thead><tr><th>ตำแหน่ง</th><th style="width:90px"></th></tr></thead><tbody id="posBody"></tbody></table></div></div>`);
    const pb = posCard.querySelector('#posBody');
    if (!D.positions.length) pb.appendChild(U.el('<tr><td colspan="2"><div class="empty">ยังไม่มีตำแหน่ง</div></td></tr>'));
    D.positions.forEach(p => {
      const tr = U.el(`<tr><td>${U.esc(p.name)}</td><td><div class="row-actions">
        <button class="icon-btn" title="แก้ไข">✏️</button><button class="icon-btn del" title="ลบ">🗑️</button></div></td></tr>`);
      tr.querySelectorAll('button')[0].onclick = () => editPos(p);
      tr.querySelectorAll('button')[1].onclick = () => delRow('positions', p.id, `ลบตำแหน่ง "${p.name}"?`);
      pb.appendChild(tr);
    });
    posCard.querySelector('#addPos').onclick = () => editPos(null);
    c.appendChild(posCard);

    // ครู
    const tCard = U.el(`<div class="card"><div style="display:flex;justify-content:space-between;align-items:center">
      <div><h3>ครู / บุคลากร</h3><div class="sub">ใช้เลือกเป็น "ครูที่รับผิดชอบ" ในทะเบียนคุม</div></div>
      <button class="btn primary sm" id="addT">+ เพิ่มครู</button></div>
      <div class="table-wrap"><table class="data"><thead><tr><th>ชื่อ–สกุล</th><th>ตำแหน่ง</th><th style="width:90px"></th></tr></thead><tbody id="tBody"></tbody></table></div></div>`);
    const tbb = tCard.querySelector('#tBody');
    if (!D.teachers.length) tbb.appendChild(U.el('<tr><td colspan="3"><div class="empty">ยังไม่มีข้อมูลครู</div></td></tr>'));
    D.teachers.forEach(t => {
      const pos = Store.positionById(t.position_id);
      const tr = U.el(`<tr><td>${U.esc(t.name)}</td><td>${U.esc(pos ? pos.name : '—')}</td><td><div class="row-actions">
        <button class="icon-btn">✏️</button><button class="icon-btn del">🗑️</button></div></td></tr>`);
      tr.querySelectorAll('button')[0].onclick = () => editTeacher(t);
      tr.querySelectorAll('button')[1].onclick = () => delRow('teachers', t.id, `ลบครู "${t.name}"?`);
      tbb.appendChild(tr);
    });
    tCard.querySelector('#addT').onclick = () => editTeacher(null);
    c.appendChild(tCard);
  }

  function editPos(p) {
    App.formModal({
      title: p ? 'แก้ไขตำแหน่ง' : 'เพิ่มตำแหน่ง',
      fields: [
        { name: 'name', label: 'ชื่อตำแหน่ง', required: true, col: 1 },
        { name: 'sort', label: 'ลำดับ', type: 'number' },
      ],
      values: p || { sort: (Store.data().positions.length + 1) * 10 },
      onSubmit: async (v) => {
        if (p) await Store.update('positions', p.id, v); else await Store.insert('positions', v);
        U.toast('บันทึกแล้ว'); await refresh();
      },
    });
  }
  function editTeacher(t) {
    App.formModal({
      title: t ? 'แก้ไขครู' : 'เพิ่มครู',
      fields: [
        { name: 'name', label: 'ชื่อ–สกุล', required: true, col: 1 },
        { name: 'position_id', label: 'ตำแหน่ง', type: 'select',
          options: [{ value: '', label: '— ไม่ระบุ —' }].concat(Store.data().positions.map(p => ({ value: p.id, label: p.name }))) },
        { name: 'sort', label: 'ลำดับ', type: 'number' },
      ],
      values: t || { sort: (Store.data().teachers.length + 1) * 10 },
      onSubmit: async (v) => {
        if (!v.position_id) v.position_id = null;
        if (t) await Store.update('teachers', t.id, v); else await Store.insert('teachers', v);
        U.toast('บันทึกแล้ว'); await refresh();
      },
    });
  }

  // ---------------- บัญชี & ยอดยกมา ----------------
  function renderAccounts(c, D) {
    const parents=D.schoolAccounts||[],activeLedgers=D.accounts.filter(a=>a.active!==false),opening=a=>Number(a.opening_cash||0)+Number(a.opening_bank||0)+Number(a.opening_govdeposit||0)+Number(a.opening_debtor||0),total=activeLedgers.reduce((s,a)=>s+opening(a),0),unassigned=D.accounts.filter(a=>!a.school_account_id);
    const head=U.el(`<div><div class="school-account-head"><div><span class="account-kicker">โครงสร้างบัญชีแม่–ลูก</span><h2>บัญชีหลักของโรงเรียนและทะเบียนคุม</h2><p>บัญชีหลักหนึ่งบัญชีสามารถแยกทะเบียนคุมได้หลายทะเบียน โดยยอดรับ–จ่ายของแต่ละทะเบียนยังแยกกัน</p></div><button class="btn primary" id="addMainAcc">＋ เพิ่มบัญชีหลัก</button></div><div class="account-stats"><div><span>บัญชีหลัก</span><strong>${parents.length}</strong><small>บัญชี</small></div><div><span>ทะเบียนคุมทั้งหมด</span><strong>${D.accounts.length}</strong><small>ทะเบียน</small></div><div><span>ยอดยกมารวม</span><strong>${U.money(total)}</strong><small>บาท</small></div></div></div>`);
    head.querySelector('#addMainAcc').onclick=()=>editSchoolAccount(null);c.appendChild(head);
    const ledgerCard=(a,i)=>{const enabled=a.active!==false,card=U.el(`<section class="school-account-card ledger-card ${enabled?'':'inactive'}"><div class="account-card-top"><span class="account-icon">📒</span><div><span class="account-order">ทะเบียนคุมที่ ${i+1}</span><h3>${U.esc(a.name)}</h3></div><span class="account-status">${enabled?'กำลังคุม':'ปิดใช้งาน'}</span></div><div class="account-meta"><span>ประเภท <b>${U.esc(a.category||'อื่นๆ')}</b></span><span>วันที่ยกมา <b>${U.esc(a.opening_date?U.thaiDate(a.opening_date):'ยังไม่ระบุ')}</b></span></div><div class="account-opening"><span>ยอดยกมารวม</span><strong>${U.money(opening(a))}</strong><small>บาท</small></div><div class="account-balance-grid"><div><span>เงินสด</span><b>${U.money(a.opening_cash)}</b></div><div><span>ธนาคาร</span><b>${U.money(a.opening_bank)}</b></div><div><span>ส่วนราชการ</span><b>${U.money(a.opening_govdeposit)}</b></div><div><span>ลูกหนี้</span><b>${U.money(a.opening_debtor)}</b></div></div><div class="account-actions"><button class="btn ghost sm editAcc">✏️ แก้ไขทะเบียน</button><button class="icon-btn del delAcc" title="ลบทะเบียนคุม">🗑️</button></div></section>`);card.querySelector('.editAcc').onclick=()=>editAccount(a);card.querySelector('.delAcc').onclick=()=>delRow('accounts',a.id,`ลบทะเบียนคุม "${a.name}"? (ประวัติที่ผูกกับทะเบียนนี้จะไม่ถูกลบแต่จะไม่มีบัญชีอ้างอิง)`);return card;};
    if(!parents.length)c.appendChild(U.el('<div class="card account-empty"><b>ยังไม่มีบัญชีหลักของโรงเรียน</b><span>กด “เพิ่มบัญชีหลัก” แล้วจึงเพิ่มทะเบียนคุมภายในบัญชี</span></div>'));
    parents.forEach(parent=>{const ledgers=D.accounts.filter(a=>a.school_account_id===parent.id),section=U.el(`<section class="main-account-card ${parent.active===false?'inactive':''}"><header><div class="main-account-title"><span class="main-account-icon">🏦</span><div><span>บัญชีหลักของโรงเรียน</span><h3>${U.esc(parent.name)}</h3><small>${[parent.bank_name,parent.account_no].filter(Boolean).map(U.esc).join(' · ')||'ยังไม่ได้ระบุธนาคาร/เลขบัญชี'}</small></div></div><div class="btn-row"><button class="btn primary sm addLedger">＋ เพิ่มทะเบียนคุม</button><button class="btn ghost sm editMain">✏️ แก้ไขบัญชีหลัก</button><button class="icon-btn del delMain" title="ลบบัญชีหลัก">🗑️</button></div></header><div class="main-account-summary"><span>ทะเบียนคุมภายในบัญชีนี้</span><strong>${ledgers.length}</strong><small>ทะเบียน</small></div><div class="school-account-grid ledgerGrid"></div></section>`),grid=section.querySelector('.ledgerGrid');if(!ledgers.length)grid.appendChild(U.el('<div class="account-empty"><b>ยังไม่มีทะเบียนคุม</b><span>กด “เพิ่มทะเบียนคุม” เพื่อแยกเงินในบัญชีนี้</span></div>'));ledgers.forEach((a,i)=>grid.appendChild(ledgerCard(a,i)));section.querySelector('.addLedger').onclick=()=>editAccount(null,parent.id);section.querySelector('.editMain').onclick=()=>editSchoolAccount(parent);section.querySelector('.delMain').onclick=()=>delRow('school_accounts',parent.id,`ลบบัญชีหลัก "${parent.name}"? ทะเบียนคุมภายในจะยังอยู่แต่จะถูกย้ายไปส่วนที่ยังไม่จัดบัญชีหลัก`);c.appendChild(section);});
    if(unassigned.length){const section=U.el(`<section class="main-account-card unassigned"><header><div class="main-account-title"><span class="main-account-icon">📂</span><div><span>รอจัดกลุ่ม</span><h3>ทะเบียนคุมที่ยังไม่อยู่ในบัญชีหลัก</h3><small>แก้ไขทะเบียนแล้วเลือกบัญชีหลักที่ต้องการ</small></div></div></header><div class="school-account-grid ledgerGrid"></div></section>`),grid=section.querySelector('.ledgerGrid');unassigned.forEach((a,i)=>grid.appendChild(ledgerCard(a,i)));c.appendChild(section);}
  }
  function editSchoolAccount(a){
    App.formModal({width:'620px',title:a?'แก้ไขบัญชีหลักของโรงเรียน':'เพิ่มบัญชีหลักของโรงเรียน',fields:[{name:'name',label:'ชื่อบัญชีหลัก',required:true,col:1,hint:'เช่น โรงเรียนวัดทุ่งจาน-เงินอุดหนุนอื่นๆ'},{name:'bank_name',label:'ธนาคาร'},{name:'account_no',label:'เลขที่บัญชี'},{name:'note',label:'หมายเหตุ',type:'textarea',col:1},{name:'sort',label:'ลำดับการแสดง',type:'number'},{name:'active',label:'เปิดใช้งานบัญชีนี้',type:'checkbox'}],values:a||{active:true,sort:(Store.data().schoolAccounts.length+1)*10},onSubmit:async v=>{const duplicate=Store.data().schoolAccounts.find(x=>x.id!==(a&&a.id)&&(x.name||'').trim().toLowerCase()===String(v.name||'').trim().toLowerCase());if(duplicate)throw new Error('มีบัญชีหลักชื่อนี้อยู่แล้ว');if(a)await Store.update('school_accounts',a.id,v);else await Store.insert('school_accounts',v);U.toast(a?'บันทึกบัญชีหลักแล้ว':'เพิ่มบัญชีหลักแล้ว');await refresh();}});
  }
  function editAccount(a, schoolAccountId) {
    App.formModal({
      width: '620px',
      title: a ? 'แก้ไขทะเบียนคุม' : 'เพิ่มทะเบียนคุม',
      fields: [
        { name: 'school_account_id', label: 'บัญชีหลักของโรงเรียน', type: 'select', col: 1, options: [{value:'',label:'— ยังไม่จัดเข้าบัญชีหลัก —'}].concat(Store.data().schoolAccounts.map(x=>({value:x.id,label:x.name}))) },
        { name: 'name', label: 'ชื่อทะเบียนคุม', required: true, col: 1, hint: 'เช่น อนุบาลอุดหนุน, ประถมอุดหนุน หรือพัฒนาผู้เรียน' },
        { name: 'category', label: 'ประเภท', type: 'select',
          options: ['อนุบาล', 'ประถม', 'อื่นๆ'].map(x => ({ value: x, label: x })) },
        { name: 'sort', label: 'ลำดับการแสดง', type: 'number' },
        { name: 'active', label: 'เปิดใช้งานบัญชีนี้', type: 'checkbox', col: 1 },
        { name: 'opening_cash', label: 'ยอดยกมา: เงินสด', type: 'number', step: '0.01' },
        { name: 'opening_bank', label: 'ยอดยกมา: เงินฝากธนาคาร', type: 'number', step: '0.01' },
        { name: 'opening_govdeposit', label: 'ยอดยกมา: เงินฝากส่วนราชการ', type: 'number', step: '0.01' },
        { name: 'opening_debtor', label: 'ยอดยกมา: ลูกหนี้', type: 'number', step: '0.01' },
        { name: 'opening_date', label: 'วันที่ยกยอดมา', type: 'date', col: 1 },
      ],
      values: a || { school_account_id:schoolAccountId||'', category: 'อื่นๆ', active: true, sort: (Store.data().accounts.length + 1) * 10 },
      onSubmit: async (v) => {
        const duplicate=Store.data().accounts.find(x=>x.id!==(a&&a.id)&&(x.name||'').trim().toLowerCase()===String(v.name||'').trim().toLowerCase());
        if(duplicate)throw new Error('มีบัญชีชื่อนี้อยู่แล้ว กรุณาใช้ชื่ออื่น');
        if(!v.school_account_id)v.school_account_id=null;
        if (!v.opening_date) v.opening_date = null;
        if (!a) v.code = 'acc_' + U.uid();
        if (a) await Store.update('accounts', a.id, v); else await Store.insert('accounts', v);
        U.toast(a?'บันทึกทะเบียนคุมแล้ว':'เพิ่มทะเบียนคุมแล้ว'); await refresh();
      },
    });
  }

  // ---------------- โครงการ + กิจกรรมย่อย ----------------
  // CSV แบบเรียบ: 1 แถว = 1 กิจกรรมย่อย (โครงการที่ซ้ำจะถูกจับกลุ่มให้เอง)
  const PROJ_COLS = [
    { key: 'project',     header: 'โครงการ',      match: ['โครงการ', 'project'] },
    { key: 'total',       header: 'งบประมาณรวม',  match: ['งบประมาณรวม', 'งบรวม', 'รวม', 'total'] },
    { key: 'activity',    header: 'กิจกรรม',      match: ['กิจกรรม', 'activity'] },
    { key: 'sub',         header: 'งบประมาณย่อย', match: ['ย่อย', 'งบกิจกรรม', 'sub'] },
    { key: 'level',       header: 'ระดับ',        match: ['ระดับ', 'level'] },
    { key: 'responsible', header: 'ผู้รับผิดชอบ',  match: ['รับผิดชอบ', 'ผู้รับ', 'responsible', 'owner'] },
  ];
  const netBudget = p => Number(p.budget || 0) + Number(p.budget_adjust || 0);
  const actsOf = pid => (Store.data().projectActivities || []).filter(a => a.project_id === pid).sort((x, y) => (x.sort || 0) - (y.sort || 0));

  function parseNum(v) {
    if (typeof v === 'number') return v;
    const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(n) ? n : 0;
  }

  function renderProjects(c, D) {
    const projects = Store.projectsFY();  // เฉพาะปีงบที่เลือก
    // แถบเครื่องมือ
    const bar = U.el(`<div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <div><h3>โครงการ &amp; กิจกรรมย่อย <span class="sub" style="font-weight:400">(ปีงบ ${Store.getFY()})</span></h3><div class="sub">แต่ละโครงการมีงบประมาณรวม แตกเป็นกิจกรรมย่อย (งบย่อย/ระดับ/ผู้รับผิดชอบ) — นำเข้า/ส่งออก CSV ได้</div></div>
        <div class="btn-row" style="flex-wrap:wrap">
          <button class="btn primary sm" id="addProj">+ เพิ่มโครงการ</button>
          <button class="btn excel sm" id="expProj">⬇️ ส่งออก CSV</button>
          <button class="btn sm" id="impProj">⬆️ นำเข้า CSV/Excel</button>
          <button class="btn ghost sm" id="tplProj">📄 ไฟล์ตัวอย่าง</button>
          <input type="file" id="impFile" accept=".csv,.xlsx,.xls" style="display:none">
        </div>
      </div>
    </div>`);
    bar.querySelector('#addProj').onclick = () => editProject(null);
    bar.querySelector('#expProj').onclick = exportProjectsCSV;
    bar.querySelector('#tplProj').onclick = downloadProjectTemplate;
    const fileInput = bar.querySelector('#impFile');
    bar.querySelector('#impProj').onclick = () => fileInput.click();
    fileInput.onchange = () => { if (fileInput.files[0]) importProjectsFile(fileInput.files[0]); fileInput.value = ''; };
    c.appendChild(bar);

    if (!projects.length) {
      c.appendChild(U.el(`<div class="card"><div class="empty">ยังไม่มีโครงการในปีงบ ${Store.getFY()} — กด “+ เพิ่มโครงการ” หรือ “นำเข้า CSV/Excel”</div></div>`));
      return;
    }

    projects.forEach(p => {
      const list = actsOf(p.id);
      const subTotal = list.reduce((s, a) => s + Number(a.budget || 0), 0);
      const net = netBudget(p);
      const adjust = Number(p.budget_adjust || 0);
      const over = subTotal > net;
      const card = U.el(`<div class="card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px">
          <div>
            <h3 style="margin:0 0 2px">${U.esc(p.name)}</h3>
            <div class="sub">งบประมาณรวม <b>${U.money(p.budget)}</b>${adjust ? ` ${adjust > 0 ? '+' : '−'} เพิ่ม/ปรับ ${U.money(Math.abs(adjust))} = งบสุทธิ <b>${U.money(net)}</b>` : ''} · รวมงบกิจกรรมย่อย ${U.money(subTotal)}${over ? ' <span style="color:#c0392b">(เกินงบ)</span>' : ''}</div>
          </div>
          <div class="btn-row">
            <button class="btn primary sm addAct">+ เพิ่มกิจกรรม</button>
            <button class="icon-btn editP" title="แก้ไขโครงการ">✏️</button>
            <button class="icon-btn del delP" title="ลบโครงการ">🗑️</button>
          </div>
        </div>
        <div class="table-wrap"><table class="data">
          <thead><tr><th>กิจกรรมย่อย</th><th class="num">งบประมาณย่อย</th><th>ระดับ</th><th>ผู้รับผิดชอบ</th><th style="width:90px"></th></tr></thead>
          <tbody class="actBody"></tbody>
        </table></div>
      </div>`);
      const tb = card.querySelector('.actBody');
      if (!list.length) tb.appendChild(U.el('<tr><td colspan="5"><div class="empty" style="padding:10px 0">ยังไม่มีกิจกรรมย่อย — กด “+ เพิ่มกิจกรรม”</div></td></tr>'));
      list.forEach(a => {
        const tr = U.el(`<tr>
          <td>${U.esc(a.name)}</td>
          <td class="num">${U.money(a.budget)}</td>
          <td>${U.esc(a.level || '')}</td>
          <td>${U.esc(a.responsible || '')}</td>
          <td><div class="row-actions"><button class="icon-btn">✏️</button><button class="icon-btn del">🗑️</button></div></td></tr>`);
        tr.querySelectorAll('button')[0].onclick = () => editActivity(p, a);
        tr.querySelectorAll('button')[1].onclick = () => delRow('project_activities', a.id, `ลบกิจกรรม "${a.name}"?`);
        tb.appendChild(tr);
      });
      card.querySelector('.addAct').onclick = () => editActivity(p, null);
      card.querySelector('.editP').onclick = () => editProject(p);
      card.querySelector('.delP').onclick = () => delRow('projects', p.id, `ลบโครงการ "${p.name}"? (กิจกรรมย่อยทั้งหมดจะถูกลบด้วย)`);
      c.appendChild(card);
    });

    const gBudget = projects.reduce((s, p) => s + netBudget(p), 0);
    c.appendChild(U.el(`<div class="card" style="font-weight:700;background:#f7f9fe">รวมงบประมาณสุทธิทุกโครงการ (${projects.length} โครงการ): ${U.money(gBudget)}</div>`));
  }

  function editProject(p) {
    const prefix = '[PROJECT_REPORT]';
    let reportNote;
    if (p?.note?.startsWith(prefix)) {
      try { reportNote = JSON.parse(p.note.slice(prefix.length)); } catch {}
    }
    App.formModal({
      width: '620px',
      title: p ? 'แก้ไขโครงการ' : 'เพิ่มโครงการ',
      fields: [
        { name: 'name', label: 'ชื่อโครงการ', required: true, col: 1 },
        { name: 'budget', label: 'งบประมาณรวม (บาท)', type: 'number', step: '0.01' },
        { name: 'budget_adjust', label: 'เพิ่ม/ปรับงบ (กรณีเกินหรือเหลือ, ใส่ − ได้)', type: 'number', step: '0.01', hint: 'บวกเพิ่มเมื่อได้เงินเพิ่ม, ใส่เลขติดลบเมื่อถูกหักคืน' },
        { name: 'note', label: 'หมายเหตุ', type: 'textarea', col: 1 },
      ],
      values: p ? { ...p, note: reportNote ? reportNote.note : p.note } : { budget: 0, budget_adjust: 0 },
      onSubmit: async (v) => {
        if (p) {
          if (reportNote) v.note = prefix + JSON.stringify({ ...reportNote, note: v.note });
          await Store.update('projects', p.id, v);
        }
        else { v.sort = (Store.projectsFY().length + 1) * 10; v.active = true; v.fiscal_year = Store.getFY(); await Store.insert('projects', v); }
        U.toast('บันทึกโครงการแล้ว'); await refresh();
      },
    });
  }

  function editActivity(project, a) {
    App.formModal({
      width: '620px',
      title: (a ? 'แก้ไขกิจกรรม' : 'เพิ่มกิจกรรม') + ' — ' + project.name,
      fields: [
        { name: 'name', label: 'ชื่อกิจกรรมย่อย', required: true, col: 1 },
        { name: 'budget', label: 'งบประมาณย่อย (บาท)', type: 'number', step: '0.01' },
        { name: 'level', label: 'ระดับ', type: 'select',
          options: [{ value: '', label: '— ไม่ระบุ —' }].concat(['อนุบาล', 'ประถม', 'รวม', 'อื่นๆ'].map(x => ({ value: x, label: x }))) },
        { name: 'responsible', label: 'ผู้รับผิดชอบ' },
      ],
      values: a || { budget: 0 },
      onSubmit: async (v) => {
        if (a) { await Store.update('project_activities', a.id, v); }
        else {
          v.project_id = project.id;
          v.sort = (actsOf(project.id).length + 1) * 10;
          await Store.insert('project_activities', v);
        }
        U.toast('บันทึกกิจกรรมแล้ว'); await refresh();
      },
    });
  }

  // ---- CSV: ดาวน์โหลด (มี BOM ให้ Excel อ่านภาษาไทยได้) ----
  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function downloadCSV(filename, aoa) {
    const BOM = String.fromCharCode(0xFEFF); // ให้ Excel เปิดไฟล์แล้วภาษาไทยไม่เพี้ยน
    const text = BOM + aoa.map(row => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function exportProjectsCSV() {
    const projects = Store.projectsFY();
    if (!projects.length) { U.toast('ยังไม่มีโครงการให้ส่งออก', 'err'); return; }
    const rows = [PROJ_COLS.map(c => c.header)];
    projects.forEach(p => {
      const list = actsOf(p.id);
      if (!list.length) rows.push([p.name || '', Number(p.budget || 0), '', '', '', '']);
      else list.forEach(a => rows.push([p.name || '', Number(p.budget || 0), a.name || '', Number(a.budget || 0), a.level || '', a.responsible || '']));
    });
    downloadCSV('โครงการและกิจกรรม.csv', rows);
    U.toast('ส่งออก CSV แล้ว');
  }
  function downloadProjectTemplate() {
    downloadCSV('แม่แบบโครงการ.csv', [
      PROJ_COLS.map(c => c.header),
      ['อาหารกลางวัน', 200000, 'จัดซื้อวัตถุดิบ', 150000, 'รวม', 'ครูสมชาย'],
      ['อาหารกลางวัน', 200000, 'จ้างแม่ครัว', 50000, 'รวม', 'ครูสมหญิง'],
      ['เรียนฟรี 15 ปี', 80000, 'ค่าอุปกรณ์การเรียน', 80000, 'ประถม', 'ครูสมศรี'],
    ]);
    U.toast('ดาวน์โหลดไฟล์ตัวอย่างแล้ว');
  }

  // ---- นำเข้า CSV/Excel (1 แถว = 1 กิจกรรมย่อย, จับกลุ่มตามโครงการ) ----
  async function importProjectsFile(file) {
    if (!window.XLSX) { U.toast('ยังโหลดไลบรารีอ่านไฟล์ไม่สำเร็จ', 'err'); return; }
    let aoa;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
      aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, blankrows: false, defval: '' });
    } catch (e) { U.toast('อ่านไฟล์ไม่สำเร็จ: ' + (e.message || e), 'err'); return; }
    if (!aoa || aoa.length < 2) { U.toast('ไฟล์ว่าง หรือไม่มีข้อมูล', 'err'); return; }

    const headers = aoa[0].map(h => String(h || '').toLowerCase().trim());
    const idx = {};
    PROJ_COLS.forEach(col => { idx[col.key] = headers.findIndex(h => col.match.some(m => h.includes(m.toLowerCase()))); });
    if (idx.project < 0) { U.toast('ไม่พบคอลัมน์ "โครงการ" ในไฟล์', 'err'); return; }

    // จับกลุ่มแถวตามชื่อโครงการ (คงลำดับ)
    const order = [], groups = {};
    for (let r = 1; r < aoa.length; r++) {
      const g = k => idx[k] >= 0 ? aoa[r][idx[k]] : '';
      const pname = String(g('project') || '').trim();
      if (!pname) continue;
      if (!groups[pname]) { groups[pname] = { total: parseNum(g('total')), acts: [] }; order.push(pname); }
      else if (!groups[pname].total) { groups[pname].total = parseNum(g('total')); }
      const aname = String(g('activity') || '').trim();
      if (aname) groups[pname].acts.push({ name: aname, budget: parseNum(g('sub')), level: String(g('level') || '').trim() || null, responsible: String(g('responsible') || '').trim() || null });
    }
    if (!order.length) { U.toast('ไม่พบข้อมูลโครงการในไฟล์', 'err'); return; }

    const totalActs = order.reduce((s, n) => s + groups[n].acts.length, 0);
    App.confirmDialog(
      `พบ ${order.length} โครงการ และ ${totalActs} กิจกรรมย่อย — ยืนยันนำเข้า? (โครงการชื่อซ้ำจะใช้ของเดิม แล้วเพิ่มกิจกรรมที่ยังไม่มี)`,
      async () => {
        try {
          const D = Store.data();
          const fy = Store.getFY();
          const byName = {};
          Store.projectsFY(fy).forEach(p => byName[(p.name || '').trim()] = p);  // จับคู่ชื่อซ้ำเฉพาะปีงบนี้
          const baseSort = Store.projectsFY(fy).length;
          const toCreate = order.filter(n => !byName[n]).map((n, i) => ({ name: n, budget: groups[n].total, fiscal_year: fy, sort: (baseSort + i + 1) * 10, active: true }));
          let created = [];
          if (toCreate.length) created = await Store.insertMany('projects', toCreate);
          created.forEach(p => byName[(p.name || '').trim()] = p);

          const existActs = new Set((D.projectActivities || []).map(a => a.project_id + '|' + (a.name || '').trim()));
          const actRows = [];
          order.forEach(n => {
            const proj = byName[n]; if (!proj) return;
            groups[n].acts.forEach((a, i) => {
              const key = proj.id + '|' + a.name;
              if (existActs.has(key)) return;
              existActs.add(key);
              actRows.push(Object.assign({}, a, { project_id: proj.id, sort: (i + 1) * 10 }));
            });
          });
          if (actRows.length) await Store.insertMany('project_activities', actRows);
          U.toast(`นำเข้า ${created.length} โครงการใหม่ + ${actRows.length} กิจกรรม`); await refresh();
        } catch (e) { U.toast('นำเข้าไม่สำเร็จ: ' + (e.message || e), 'err'); }
      },
      { danger: false, yes: 'นำเข้า' }
    );
  }

  // ---------------- จัดการปีงบประมาณ ----------------
  function renderFiscalYears(c, D) {
    const fys = Store.fyList();        // มาก → น้อย
    const cur = Store.getFY();
    const KEEP = 5;

    const startCard = U.el(`<div class="card">
      <h3>ปีงบประมาณ</h3>
      <div class="sub">แยกข้อมูลรายการรับ-จ่ายและโครงการตามปีงบ (ต.ค.–ก.ย.) — เก็บไว้ประมาณ ${KEEP} ปี พอเกินก็ลบปีเก่าทิ้งได้ · เริ่มปี ${Store.START_FY}</div>
      <div class="btn-row" style="margin-top:12px;align-items:flex-end">
        <div class="field" style="max-width:200px"><label>เปิด/เริ่มปีงบ (พ.ศ.)</label><input id="newFY" type="number" value="${cur}"></div>
        <button class="btn primary" id="goFY">เปิดปีงบนี้</button>
      </div>
      <div class="hint" style="margin-top:6px">พิมพ์ปีใหม่ (เช่น ${cur + 1}) แล้วกด “เปิดปีงบนี้” เพื่อเริ่มบันทึกข้อมูลปีถัดไป</div>
    </div>`);
    startCard.querySelector('#goFY').onclick = () => {
      const v = Number(startCard.querySelector('#newFY').value || 0);
      if (v < 2500 || v > 2700) { U.toast('กรุณาใส่ปี พ.ศ. ให้ถูกต้อง', 'err'); return; }
      Store.setFY(v); U.toast('เปิดปีงบ ' + v + ' แล้ว'); App.go('settings');
    };
    c.appendChild(startCard);

    const suggestedFY = Math.min(2700, Math.max(cur + 1, (fys[0] || cur) + 1));
    const copyCard = U.el(`<div class="card">
      <h3>สร้างปีงบประมาณใหม่จากปีเดิม</h3>
      <div class="sub">ข้อมูลโรงเรียน ครู ตำแหน่ง และโครงสร้างบัญชีใช้ร่วมกันอยู่แล้ว ระบบจะไม่คัดลอกรายการรับ–จ่ายเดิม</div>
      <div class="grid c2">
        <div class="field"><label>ปีต้นแบบ</label><select id="sourceFY"></select></div>
        <div class="field"><label>ปีงบประมาณใหม่ (พ.ศ.)</label><input id="targetFY" type="number" min="2500" max="2700" value="${suggestedFY}"></div>
      </div>
      <div class="fy-copy-options">
        <label><input id="copyProjects" type="checkbox" checked> คัดลอกโครงการและกิจกรรมย่อย</label>
        <label><input id="copyEvents" type="checkbox"> คัดลอกกิจกรรมในปฏิทินและเลื่อนปีให้ตรงกับปีใหม่</label>
        <label><input id="carryBalances" type="checkbox" checked> นำยอดคงเหลือปลายปีไปเป็นยอดยกมาต้นปีใหม่</label>
      </div>
      <div class="hint">ยอดยกมาจะบันทึกเป็นรายการวันที่ 1 ตุลาคมของปีใหม่ และมีเครื่องหมายป้องกันการสร้างซ้ำ</div>
      <div class="fy-copy-preview" id="fyCopyPreview" aria-live="polite"></div>
      <button class="btn primary" id="createFY" style="margin-top:14px">✨ สร้างปีงบประมาณใหม่</button>
    </div>`);
    const sourceSelect = copyCard.querySelector('#sourceFY');
    fys.forEach(fy => sourceSelect.appendChild(U.el(`<option value="${fy}" ${fy === cur ? 'selected' : ''}>ปีงบประมาณ ${fy}</option>`)));
    const updateCopyPreview = () => {
      const sourceFY = Number(sourceSelect.value), targetFY = Number(copyCard.querySelector('#targetFY').value || 0);
      const projects = Store.projectsFY(sourceFY);
      const projectIds = new Set(projects.map(p => p.id));
      const activities = (Store.data().projectActivities || []).filter(a => projectIds.has(a.project_id));
      const events = Store.eventsFY(sourceFY);
      const carryRows = Store.accountBalancesAtFYEnd(sourceFY)
        .reduce((n, x) => n + Object.values(x.balance).filter(amount => Number(amount) !== 0).length, 0);
      const existing = Store.txnsFY(targetFY).length + Store.projectsFY(targetFY).length + Store.eventsFY(targetFY).length;
      copyCard.querySelector('#fyCopyPreview').innerHTML = `<b>ตัวอย่างก่อนสร้างปี ${targetFY || '—'}</b>
        <div class="fy-preview-grid">
          <span>ใช้ร่วมอัตโนมัติ<strong>${Store.data().teachers.length} ครู · ${Store.data().accounts.length} บัญชี</strong></span>
          <span>โครงการ/กิจกรรม<strong>${copyCard.querySelector('#copyProjects').checked ? `${projects.length} / ${activities.length}` : 'ไม่คัดลอก'}</strong></span>
          <span>กิจกรรมปฏิทิน<strong>${copyCard.querySelector('#copyEvents').checked ? events.length : 'ไม่คัดลอก'}</strong></span>
          <span>ยอดยกมา<strong>${copyCard.querySelector('#carryBalances').checked ? `${carryRows} รายการ` : 'ไม่นำไป'}</strong></span>
        </div>${existing ? `<div class="fy-preview-warning">⚠️ ปี ${targetFY} มีข้อมูลอยู่แล้ว ${existing} รายการ ระบบจะข้ามข้อมูลที่ซ้ำ</div>` : ''}`;
    };
    ['#sourceFY','#targetFY','#copyProjects','#copyEvents','#carryBalances'].forEach(id => {
      copyCard.querySelector(id).addEventListener('change', updateCopyPreview);
      copyCard.querySelector(id).addEventListener('input', updateCopyPreview);
    });
    updateCopyPreview();
    copyCard.querySelector('#createFY').onclick = () => {
      const sourceFY = Number(sourceSelect.value), targetFY = Number(copyCard.querySelector('#targetFY').value || 0);
      const copyProjects = copyCard.querySelector('#copyProjects').checked;
      const copyEvents = copyCard.querySelector('#copyEvents').checked;
      const carryBalances = copyCard.querySelector('#carryBalances').checked;
      if (targetFY < 2500 || targetFY > 2700) { U.toast('กรุณาใส่ปีงบประมาณใหม่ให้ถูกต้อง', 'err'); return; }
      if (targetFY === sourceFY) { U.toast('ปีใหม่ต้องไม่ซ้ำกับปีต้นแบบ', 'err'); return; }
      const existing = Store.txnsFY(targetFY).length + Store.projectsFY(targetFY).length;
      const warning = existing ? `ปีงบ ${targetFY} มีข้อมูลอยู่แล้ว ระบบจะเพิ่มเฉพาะรายการที่ยังไม่มี` : `สร้างปีงบ ${targetFY} จากปี ${sourceFY}`;
      App.confirmDialog(`${warning} — ยืนยันดำเนินการ?`, async () => {
        try {
          const result = await createFiscalYear(sourceFY, targetFY, { copyProjects, copyEvents, carryBalances });
          U.toast(`สร้างปีงบ ${targetFY} แล้ว: ${result.projects} โครงการ, ${result.activities} กิจกรรมย่อย, ${result.events} ปฏิทิน, ${result.carryRows} ยอดยกมา`);
          App.go('settings');
        } catch (e) { U.toast('สร้างปีงบไม่สำเร็จ: ' + (e.message || e), 'err'); }
      }, { danger: false, yes: 'สร้างปีงบประมาณ' });
    };
    c.appendChild(copyCard);

    const card = U.el(`<div class="card">
      <h3>ข้อมูลแยกตามปีงบ</h3>
      <div class="sub">ปีที่เกิน ${KEEP} ปีล่าสุดจะขึ้น “เก่า (ลบได้)” — ลบเพื่อล้างข้อมูลเก่าออก</div>
      <div class="table-wrap"><table class="data">
      <thead><tr><th>ปีงบ (พ.ศ.)</th><th class="num">รายการรับ-จ่าย</th><th class="num">โครงการ</th><th class="num">บิล</th><th class="num">กิจกรรม</th><th>สถานะ</th><th style="width:130px"></th></tr></thead>
      <tbody id="fyBody"></tbody></table></div>
    </div>`);
    const tb = card.querySelector('#fyBody');
    fys.forEach((fy, i) => {
      const txnN = Store.txnsFY(fy).length;
      const projN = Store.projectsFY(fy).length;
      const billN = Store.utilitiesFY(fy).length;
      const eventN = Store.eventsFY(fy).length;
      const isCur = fy === cur;
      const isOld = i >= KEEP;
      const status = isCur ? '<span class="pill" style="background:var(--brand-soft);color:var(--brand-d)">กำลังใช้งาน</span>'
        : isOld ? '<span class="pill" style="background:#fdecea;color:#c0392b">เก่า (ลบได้)</span>'
          : '<span class="pill" style="background:#eef7ee;color:#2e7d32">เก็บไว้</span>';
      const tr = U.el(`<tr>
        <td><b>${fy}</b></td>
        <td class="num">${txnN}</td>
        <td class="num">${projN}</td>
        <td class="num">${billN}</td>
        <td class="num">${eventN}</td>
        <td>${status}</td>
        <td><button class="btn danger sm delFY">🗑️ ลบปีนี้</button></td></tr>`);
      tr.querySelector('.delFY').onclick = () => confirmDeleteFY(fy, txnN, projN, billN, eventN);
      tb.appendChild(tr);
    });
    if (!fys.length) tb.appendChild(U.el('<tr><td colspan="7"><div class="empty">ยังไม่มีข้อมูล</div></td></tr>'));
    c.appendChild(card);
  }

  async function createFiscalYear(sourceFY, targetFY, options) {
    const previousFY = Store.getFY();
    const sourceProjects = Store.projectsFY(sourceFY).map(project => ({
      project,
      activities: (Store.data().projectActivities || []).filter(a => a.project_id === project.id),
    }));
    const sourceEvents = options.copyEvents ? Store.eventsFY(sourceFY) : [];
    const balances = options.carryBalances ? Store.accountBalancesAtFYEnd(sourceFY) : [];
    let projectCount = 0, activityCount = 0, eventCount = 0, carryCount = 0;
    Store.setFY(targetFY);
    try {
      const targetProjects = new Map(Store.projectsFY(targetFY).map(p => [String(p.name || '').trim().toLowerCase(), p]));
      if (options.copyProjects) {
        for (const item of sourceProjects) {
          const key = String(item.project.name || '').trim().toLowerCase();
          let target = targetProjects.get(key);
          if (!target) {
            target = await Store.insert('projects', {
              name: item.project.name, fiscal_year: targetFY, budget: Number(item.project.budget || 0),
              budget_adjust: Number(item.project.budget_adjust || 0), level: item.project.level || null,
              note: item.project.note || null, sort: Number(item.project.sort || 0), active: item.project.active !== false,
            });
            targetProjects.set(key, target); projectCount++;
          }
          const existingActivities = new Set((Store.data().projectActivities || [])
            .filter(a => a.project_id === target.id).map(a => String(a.name || '').trim().toLowerCase()));
          const activityRows = item.activities.filter(a => !existingActivities.has(String(a.name || '').trim().toLowerCase())).map(a => ({
            project_id: target.id, name: a.name, budget: Number(a.budget || 0), level: a.level || null,
            responsible: a.responsible || null, sort: Number(a.sort || 0),
          }));
          if (activityRows.length) { await Store.insertMany('project_activities', activityRows); activityCount += activityRows.length; }
        }
      }
      if (options.carryBalances) {
        const existingMarkers = new Set(Store.txnsFY(targetFY).map(t => String(t.notes || '')).filter(n => n.startsWith('[FY_CARRY:')));
        const startDate = `${targetFY - 543 - 1}-10-01`;
        const labels = { cash: 'เงินสด', bank: 'เงินฝากธนาคาร', govdeposit: 'เงินฝากส่วนราชการผู้เบิก' };
        const rows = [];
        balances.forEach(({ account, balance }) => Object.entries(balance).forEach(([type, amount]) => {
          const marker = `[FY_CARRY:${sourceFY}:${targetFY}:${account.id}:${type}]`;
          if (!amount || existingMarkers.has(marker)) return;
          rows.push({ txn_date: startDate, doc_type: null, doc_no: null,
            description: `ยอดยกมาต้นปีงบประมาณ ${targetFY} (${labels[type]})`, account_id: account.id, bal_type: type,
            amount_in: amount > 0 ? amount : 0, amount_out: amount < 0 ? Math.abs(amount) : 0,
            notes: marker });
        }));
        if (rows.length) { await Store.insertMany('transactions', rows); carryCount = rows.length; }
      }
      if (options.copyEvents) {
        const shift = targetFY - sourceFY;
        const shiftedEvents = sourceEvents.map(event => ({
          event_date: shiftYear(event.event_date, shift), title: event.title, detail: event.detail || null,
        }));
        const existingEvents = new Set(Store.eventsFY(targetFY).map(e => `${e.event_date}|${String(e.title || '').trim().toLowerCase()}`));
        const eventRows = shiftedEvents.filter(e => !existingEvents.has(`${e.event_date}|${String(e.title || '').trim().toLowerCase()}`));
        if (eventRows.length) { await Store.insertMany('calendar_events', eventRows); eventCount = eventRows.length; }
      }
      await Store.loadAll();
      return { projects: projectCount, activities: activityCount, events: eventCount, carryRows: carryCount };
    } catch (e) {
      await Store.loadAll().catch(() => {});
      Store.setFY(previousFY);
      throw e;
    }
  }

  function shiftYear(iso, years) {
    const parts = String(iso || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
    const targetYear = parts[0] + years;
    const lastDay = new Date(Date.UTC(targetYear, parts[1], 0)).getUTCDate();
    return `${targetYear}-${String(parts[1]).padStart(2, '0')}-${String(Math.min(parts[2], lastDay)).padStart(2, '0')}`;
  }

  function confirmDeleteFY(fy, txnN, projN, billN, eventN) {
    App.confirmDialog(
      `ลบข้อมูลปีงบ ${fy} ทั้งหมด? — รายการรับ-จ่าย ${txnN}, โครงการ ${projN}, บิล ${billN} และกิจกรรมปฏิทิน ${eventN} รายการ จะถูกลบถาวร แต่ข้อมูลโรงเรียน ครู และบัญชียังคงอยู่`,
      async () => {
        try {
          await Store.deleteFY(fy);
          await Store.loadAll();
          if (Store.getFY() === fy) {
            const remaining = Store.fyList().filter(y => y !== fy);
            Store.setFY(remaining[0] || Store.START_FY);
          }
          U.toast(`ลบข้อมูลปีงบ ${fy} แล้ว`); App.go('settings');
        } catch (e) { U.toast('ลบไม่สำเร็จ: ' + (e.message || e), 'err'); }
      },
      { danger: true, yes: 'ลบปีงบนี้' }
    );
  }

  // ---------------- ปฏิทิน ----------------
  function renderCalendar(c, D) {
    const events = Store.eventsFY();
    const card = U.el(`<div class="card"><div style="display:flex;justify-content:space-between;align-items:center">
      <div><h3>ปฏิทินกิจกรรม ปีงบประมาณ ${Store.getFY()}</h3><div class="sub">แสดงเฉพาะกิจกรรมของปีงบประมาณที่เลือก</div></div>
      <button class="btn primary sm" id="addEv">+ เพิ่มกิจกรรม</button></div>
      <div class="table-wrap"><table class="data"><thead><tr><th style="width:150px">วันที่</th><th>เรื่อง</th><th>รายละเอียด</th><th style="width:90px"></th></tr></thead><tbody id="evBody"></tbody></table></div></div>`);
    const b = card.querySelector('#evBody');
    if (!events.length) b.appendChild(U.el('<tr><td colspan="4"><div class="empty">ยังไม่มีกิจกรรมในปีงบประมาณนี้</div></td></tr>'));
    events.forEach(ev => {
      const tr = U.el(`<tr><td><b>${U.esc(U.thaiDate(ev.event_date))}</b></td><td>${U.esc(ev.title)}</td><td>${U.esc(ev.detail || '')}</td>
        <td><div class="row-actions"><button class="icon-btn">✏️</button><button class="icon-btn del">🗑️</button></div></td></tr>`);
      tr.querySelectorAll('button')[0].onclick = () => editEvent(ev);
      tr.querySelectorAll('button')[1].onclick = () => delRow('calendar_events', ev.id, `ลบกิจกรรม "${ev.title}"?`);
      b.appendChild(tr);
    });
    card.querySelector('#addEv').onclick = () => editEvent(null);
    c.appendChild(card);
  }
  function editEvent(ev) {
    App.formModal({
      title: ev ? 'แก้ไขกิจกรรม' : 'เพิ่มกิจกรรม',
      fields: [
        { name: 'event_date', label: 'วันที่', type: 'date', required: true },
        { name: 'title', label: 'เรื่อง', required: true },
        { name: 'detail', label: 'รายละเอียด', type: 'textarea', col: 1 },
      ],
      values: ev || { event_date: Store.defaultDateForFY() },
      onSubmit: async (v) => {
        if (ev) await Store.update('calendar_events', ev.id, v); else await Store.insert('calendar_events', v);
        U.toast('บันทึกกิจกรรมแล้ว'); await refresh();
      },
    });
  }

  // ---------------- ลบทั่วไป ----------------
  function delRow(table, id, msg) {
    App.confirmDialog(msg, async () => {
      try { await Store.remove(table, id); U.toast('ลบแล้ว'); await refresh(); }
      catch (e) { U.toast('ลบไม่สำเร็จ: ' + (e.message || e), 'err'); }
    });
  }

  App.register('settings', {
    title: 'ข้อมูลหลัก',
    subtitle: 'ตั้งค่าโรงเรียน ครู บัญชี และยอดยกมา',
    render,
  });
})();
