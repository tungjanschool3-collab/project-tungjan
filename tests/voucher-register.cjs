// Run from repository root with playwright, TEST_BROWSER and XLSX_BUNDLE.
const fs = require('node:fs');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.TEST_BROWSER});
 try{
 const page=await browser.newPage();
 page.on('pageerror',e=>console.error(e.message));
 await page.route('**/*',route=>{
   const path=new URL(route.request().url()).pathname.slice(1);
   if (!path) return route.fulfill({contentType:'text/html',body:'<main id="view"></main>'});
   if (/^(assets|css)\//.test(path) && fs.existsSync(path)) return route.fulfill({path});
   return route.abort();
 });
 await page.goto('http://localhost/');
 await page.addStyleTag({url:'/css/styles.css'});
 await page.addScriptTag({path:process.env.XLSX_BUNDLE});
 await page.evaluate(()=>window.App={pages:{},register(k,v){this.pages[k]=v},monthOptions(){return ['2026-12','2026-11','2026-10']}});
 for(const path of ['js/util.js','js/store.js','js/export.js','js/pages/daily.js','js/pages/reg-vouchers.js'])await page.addScriptTag({path});
 const data=process.env.REGISTER_CSV?fs.readFileSync(process.env.REGISTER_CSV,'utf8').replace(/^\uFEFF/,''):null;
 await page.evaluate(csv=>{
  const d=Store.data();
  Store.setFY(2570);
  d.school={name:'โรงเรียนวัดทุ่งจาน'};
  const rows=csv?XLSX.utils.sheet_to_json(XLSX.read(csv,{type:'string',raw:true}).Sheets.Sheet1,{header:1,defval:''}).slice(1):
    ['บค','บร','บจ','บย'].flatMap(k=>[10,2,1].map(n=>['2026-11-03',k+'.',n,'รายการ '+n,10.25,0,'บัญชี']));
  d.accounts=[...new Set(rows.map(r=>r[6]))].map(name=>({id:name,name}));
  d.transactions=rows.reverse().map((r,i)=>({id:i,txn_date:r[0],doc_type:r[1],doc_no:r[2]?Number(r[2]):null,description:r[3],amount_out:r[4],amount_in:r[5],account_id:r[6],project:r[14],notes:r[20]}));
  App.pages['reg-vouchers'].render(document.querySelector('main'));
 },data);
 await page.evaluate(()=>document.fonts.ready);
 const tables=async()=>page.locator('.voucher-reg').evaluateAll(ts=>ts.map(t=>Array.from(t.tBodies[0].rows).slice(0,-1).map(r=>[r.cells[1].textContent,+r.cells[2].textContent,r.cells[4].textContent])));
 const groups=await tables();
 assert.deepEqual(groups.map(g=>g[0][0]),['บค','บร','บจ','บย']);
 for(const g of groups)assert.deepEqual(g.map(row=>row[1]),data?Array.from({length:g.length},(_,i)=>i+1):[1,2,10]);
 if(data)assert.deepEqual(groups.map(g=>g.length),[4,3,30,4]);
 const dest=process.env.REGISTER_OUT;
 const exportFile=async(id,file)=>{
   const [download]=await Promise.all([page.waitForEvent('download',{timeout:5000}),page.click(id)]);
   if(dest)await download.saveAs(dest+'/'+file+'.xlsx');
 };
 await exportFile('#xlsBtn','register');
 await exportFile('#xlsAllBtn','months');
 if(dest)await page.pdf({path:dest+'/register.pdf',preferCSSPageSize:true,printBackground:true});
 await page.selectOption('#vKind','บจ');
 assert.deepEqual(await tables(),[groups[2]]);
 await page.selectOption('#mSel','2026-11');
 const nov=await tables();
 assert.equal(nov.length,1);
 assert.equal(nov[0].length,data?23:3);
 await exportFile('#xlsBtn','nov');
 if(dest)await page.pdf({path:dest+'/nov.pdf',preferCSSPageSize:true});
 await page.selectOption('#mSel','2026-10');
 await page.selectOption('#vKind','บย');
 assert.equal(await page.isDisabled('#xlsBtn'),true);
 console.log('PASS: all types, numeric sorting, type/month filters, workbook downloads and empty month');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
