(function () {
  const documents = ['dashboard','daily','reg-receipts','reg-vouchers','reg-orders','reg-offbudget',
    'reg-subsidy','reg-utility','report-daily-balance','report-projects','assessment-2544'];
  let selected = 'report-daily-balance';

  const registers = [
    ['reg-offbudget','01 เงินนอกงบประมาณ'],
    ['reg-vouchers','02 บค บร บจ บย'],
    ['reg-orders','03 ใบสั่งซื้อ ใบสั่งจ้าง ไปราชการ'],
    ['report-daily-balance','04 รายงาน'],
    ['report-projects','04 รายงาน'],
    ['reg-subsidy','05 ทะเบียนเพิ่มเติม'],
    ['reg-receipts','05 ทะเบียนเพิ่มเติม'],
    ['reg-utility','05 ทะเบียนเพิ่มเติม']
  ];

  function allBooks() {
    return registers.flatMap(([key,folder]) => App.pages[key].zipBooks()
      .map(book => ({...book, name:folder+'/'+book.name})));
  }

  function render(container) {
    const toolbar = U.el('<div class="toolbar no-print"><label>เลือกเอกสาร <select></select></label></div>');
    const select = toolbar.querySelector('select');
    const count = registers.reduce((n,[key])=>n+App.pages[key].bookCount(),0);
    const zip = U.el(`<button type="button" class="btn primary" id="allRegistersZip" aria-live="polite">ดาวน์โหลด ZIP รวมทะเบียน ${count} เล่ม ปี ${Store.getFY()} (PDF + Excel)</button>`);
    zip.onclick = () => RegisterZip.download(zip,'รวมทะเบียน',allBooks);
    toolbar.appendChild(zip);
    for (const key of documents) {
      select.add(new Option(App.pages[key].title,key));
    }
    select.value = selected;
    const report = document.createElement('div');
    function showDocument() {
      selected = select.value;
      report.replaceChildren();
      App.pages[selected].render(report);
      App.enhanceThaiDateInputs(report);
    }
    select.onchange = showDocument;
    container.append(toolbar,report);
    showDocument();
  }

  App.register('print-center',{title:'พิมพ์และส่งออก',render});
})();
