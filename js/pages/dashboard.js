// ============================================================
//  แดชบอร์ดสาธารณะ — เปอร์เซ็นต์การใช้เงินแยกตามบัญชีหลัก
// ============================================================
(function () {
  function usagePercent(main, D) {
    const ledgers = D.accounts.filter(a => a.school_account_id === main.id && a.active !== false);
    const ids = new Set(ledgers.map(a => a.id));
    const opening = ledgers.reduce((sum, a) => sum + Number(a.opening_cash || 0) + Number(a.opening_bank || 0) + Number(a.opening_govdeposit || 0) + Number(a.opening_debtor || 0), 0);
    const txns = Store.txnsFY().filter(t => ids.has(t.account_id));
    const received = txns.reduce((sum, t) => sum + Number(t.amount_in || 0), 0);
    const spent = txns.reduce((sum, t) => sum + Number(t.amount_out || 0), 0);
    return opening + received > 0 ? Math.max(0, spent / (opening + received) * 100) : (spent > 0 ? 100 : 0);
  }

  function render(c) {
    const D = Store.data();
    const year = Store.getFY();
    const overview = U.el('<section class="card"><div class="toolbar no-print"><label>ยอดถึงวันที่ <input type="date" required></label></div><div data-overview></div></section>');
    const date = overview.querySelector('input');
    date.min = (year - 544) + '-10-01';
    date.max = (year - 543) + '-09-30';
    const today = U.todayISO();
    date.value = today < date.min ? date.min : today > date.max ? date.max : today;
    const links = U.el('<div class="toolbar no-print"></div>');
    for (const [key,label] of [['daily','บันทึกรับ–จ่าย'],['reg-offbudget','ทะเบียนคุมเงิน'],['report-projects','รายงานงบโครงการ'],['print-center','พิมพ์และส่งออก'],['assessment-2544','แบบประเมิน 2544']]) {
      const link = U.el('<button class="btn ghost" type="button">' + label + '</button>');
      link.onclick = () => App.go(key);
      links.appendChild(link);
    }
    if(location.hash !== '#print-center') overview.appendChild(links);
    const labels = ['ยอดรับสะสม','ยอดจ่ายสะสม','เงินคงเหลือ ณ วันรายงาน'];
    function snapshot() {
      const rows = App.pages['report-daily-balance'].rowsAt(date.value);
      const amounts = rows.reduce((sum,r)=>[sum[0]+r.received,sum[1]+r.spent,sum[2]+r.total],[0,0,0]);
      return { amounts, date:date.value };
    }
    function refresh() {
      const output=overview.querySelector('[data-overview]');
      if (!date.checkValidity()) { output.textContent='เลือกวันที่ในปีงบประมาณ'; return; }
      const data = snapshot();
      output.innerHTML = '<h2>ภาพรวมการเงิน</h2><p>'+U.esc(D.school?.name||'')+' · ปีงบประมาณ '+year+' · '+U.esc(data.date)+'</p>'
        +'<table class="reg"><tbody>'+labels.map((label,i)=>'<tr><th scope="row">'+label+'</th><td class="num">'+U.money(data.amounts[i])+'</td></tr>').join('')+'</tbody></table>'
        +'<p>ยอดรับและจ่ายสะสมในปีงบประมาณ ส่วนยอดคงเหลือรวมยอดยกมา (บาท)</p>';
    }
    date.oninput = refresh;
    const actions = U.el('<div class="toolbar no-print"><button class="btn print" type="button">พิมพ์ / PDF</button><button class="btn excel" type="button">Excel ภาพรวม</button></div>');
    actions.querySelector('.print').onclick = () => { if(date.reportValidity()) window.print(); };
    actions.querySelector('.excel').onclick = () => {
      if(!date.reportValidity())return;
      const data=snapshot();
      Exporter.download('ภาพรวมการเงิน.xlsx','ภาพรวมการเงิน',[
        ['ภาพรวมการเงิน',D.school?.name||''],['ปีงบประมาณ',year],['วันที่รายงาน',data.date],
        ...labels.map((label,i)=>[label,data.amounts[i]])
      ],{cols:[36,30],numCols:[1]});
    };
    overview.appendChild(actions);
    c.appendChild(overview);
    refresh();
    const colors = [
      ['#6655e8','#a78bfa'], ['#0284c7','#22d3ee'], ['#f97316','#facc15'],
      ['#db2777','#fb7185'], ['#059669','#34d399'], ['#7c3aed','#d946ef'],
      ['#dc2626','#fb923c'], ['#2563eb','#60a5fa']
    ];
    const section = U.el(`<section class="card main-usage-section public-usage"><div class="main-usage-head"><div><span class="account-kicker">แดชบอร์ดสาธารณะ</span><h3>สัดส่วนการใช้เงินแต่ละบัญชีหลัก</h3></div><span class="usage-fy">ปีงบประมาณ ${Store.getFY()}</span></div><div class="main-usage-grid"></div></section>`);
    section.classList.add('no-print');
    section.querySelector('.account-kicker').remove();
    const grid = section.querySelector('.main-usage-grid');
    const accounts = D.schoolAccounts.filter(a => a.active !== false);
    if (!accounts.length) grid.appendChild(U.el('<div class="empty main-usage-empty">ยังไม่มีบัญชีหลัก</div>'));
    accounts.forEach((main, i) => {
      const percent = usagePercent(main, D), shown = Math.min(100, percent), palette = colors[i % colors.length];
      grid.appendChild(U.el(`<article class="main-usage-card" style="--usage:${shown};--ring-a:${palette[0]};--ring-b:${palette[1]}"><h4>${U.esc(main.name)}</h4><div class="usage-donut" role="img" aria-label="${U.esc(main.name)} ใช้ไปแล้ว ${percent.toFixed(1)} เปอร์เซ็นต์"><div><strong>${percent.toFixed(1)}%</strong><span>ใช้ไปแล้ว</span></div></div></article>`));
    });
    c.appendChild(section);
  }

  App.register('dashboard', { title: 'ภาพรวมการเงิน', subtitle: () => (Store.data().school || {}).name || '', render });
})();
