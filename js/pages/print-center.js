(function () {
  const documents = ['dashboard','daily','reg-receipts','reg-vouchers','reg-orders','reg-offbudget',
    'reg-subsidy','reg-utility','report-daily-balance','report-projects','assessment-2544'];
  let selected = 'report-daily-balance';

  function render(container) {
    const toolbar = U.el('<div class="toolbar no-print"><label>เลือกเอกสาร <select></select></label></div>');
    const select = toolbar.querySelector('select');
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
