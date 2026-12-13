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
 for(const path of ['js/util.js','js/store.js','js/export.js','js/pages/daily.js','js/pages/reg-orders.js'])await page.addScriptTag({path});
 const data=process.env.REGISTER_CSV?fs.readFileSync(process.env.REGISTER_CSV,'utf8').replace(/^\uFEFF/,''):null;
 for(const fy of data?[2569,2570]:[2570]){
   await page.evaluate(({csv,fy})=>{
     const d=Store.data();
     Store.setFY(fy);
     d.school={name:'โรงเรียนวัดทุ่งจาน'};
     if(csv){
       const rows=XLSX.utils.sheet_to_json(XLSX.read(csv,{type:'string',raw:true}).Sheets.Sheet1,{header:1,defval:''}).slice(1);
       d.teachers=[...new Set(rows.map(r=>r[19]))].map(name=>({id:name,name}));
       d.transactions=rows.reverse().map((r,i)=>({id:i,txn_date:r[0],doc_type:r[1],doc_no:r[2],description:r[3],amount_out:r[4],amount_in:r[5],po_no:r[11],hire_no:r[12],memo_no:r[13],project:r[14],travel:r[17]==='ใช่',teacher_id:r[19],clear_status:r[18]==='เช็คล้างหนี้'?'cleared':r[18]==='ไม่ทำ'?'none':'',notes:r[20]}));
     }else{
       d.transactions=['10/70','2/70','1/70'].map((n,i)=>({id:i,txn_date:'2026-11-01',po_no:n,hire_no:n,travel:true,memo_no:n,description:'รายการ',amount_out:30.25}));
       d.transactions.push({txn_date:'2026-11-01',project:'อื่น',amount_out:100});
     }
     const main=document.querySelector('main');
     main.replaceChildren();
     App.pages['reg-orders'].render(main);
   },{csv:data,fy});
   await page.evaluate(()=>document.fonts.ready);
   const groups=await page.locator('.order-reg').evaluateAll(ts=>ts.map(t=>Array.from(t.tBodies[0].rows).slice(0,-1).map(r=>r.cells[1].textContent)));
   if(data)assert.deepEqual(groups.map(g=>g.length),fy===2569?[29,5,1]:[1]);
   else for(const g of groups)assert.deepEqual(g,['1/70','2/70','10/70']);
   const dest=process.env.REGISTER_OUT;
   for(const id of ['xlsBtn','xlsAllBtn']){
     const [download]=await Promise.all([page.waitForEvent('download',{timeout:5000}),page.click('#'+id)]);
     if(dest)await download.saveAs(dest+'/orders'+fy+id+'.xlsx');
   }
   if(dest)await page.pdf({path:dest+'/orders'+fy+'.pdf',preferCSSPageSize:true,printBackground:true});
   await page.selectOption('#orderKind','ใบสั่งจ้าง');
   assert.equal(await page.locator('.order-reg').count(),1);
   await page.selectOption('#mSel','2026-12');
   assert.equal(await page.isDisabled('#xlsBtn'),true);
   await page.selectOption('#mSel','');
   await page.selectOption('#orderKind','');
   console.log(fy,groups);
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
