// Run with node and playwright installed, from the repository root.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({executablePath: process.env.TEST_BROWSER});
  try {
    const page = await browser.newPage();
    await page.setContent('<main></main>');
    await page.evaluate(() => {
      window.App = {register(){}, openModal(_,body,foot){document.body.replaceChildren(body,foot)}};
    });
    for (const path of ['js/util.js','js/store.js','js/pages/daily.js']) await page.addScriptTag({path});
    const result = await page.evaluate(async () => {
      Store.setFY(2570);
      const rows = Store.data().transactions;
      const counts = {'บค':4,'บร':3,'บจ':30,'บย':4};
      for (const [doc_type,n] of Object.entries(counts)) {
        for (let i=1;i<=n;i++) rows.push({doc_type,doc_no:i,txn_date:'2026-11-03'});
      }
      rows.push({doc_type:'บจ.',doc_no:70,txn_date:'2026-09-30'});
      TxnEditor.open();
      const field = id=>document.getElementById('f_'+id);
      const change = (id,value)=>{field(id).value=value; field(id).onchange(); return field('docno').value};
      const result = Object.keys(counts).map(k=>change('doctype',k));
      result.push(change('date','2027-09-30'), change('date','2027-10-01'));
      change('date','2026-10-01');
      change('doctype','บจ');
      Store.loadAll = async()=>{};
      U.toast = ()=>{};
      Store.insert = async(_,row)=>{
        result.push(row.doc_no);
        const saved={...row,doc_no:32};
        rows.push(saved);
        return saved;
      };
      field('desc').value='test';
      await document.querySelector('.btn-row button').onclick();
      result.push(field('docno').value);
      TxnEditor.open(rows[0]);
      result.push(field('docno').value,change('doctype','บร'),change('doctype','บค'));
      TxnEditor.open({txn_date:'2026-10-01',doc_type:null,doc_no:null});
      result.push(field('docno').value,field('doctype').value);
      return result;
    });
    assert.deepEqual(result,['5','4','31','5','5','1',null,'33','1','4','1','','']);
    console.log('Form checks passed',result);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
