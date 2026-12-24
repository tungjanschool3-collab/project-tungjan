(function () {
  // Preserve the browser's Thai line breaks when html2canvas draws a cell.
  function freezeLines(sheet) {
    const range = document.createRange();
    const changes = [];
    for (const cell of sheet.querySelectorAll('th,td')) {
      const text = cell.firstChild;
      if (cell.childNodes.length!==1 || text.nodeType!==Node.TEXT_NODE || text.length<5) continue;
      range.selectNodeContents(cell);
      if (range.getClientRects().length<2) continue;
      const lines = [];
      let top = -Infinity;
      for (let i=0; i<text.length; i++) {
        range.setStart(text,i);
        range.setEnd(text,i+1);
        const y = range.getBoundingClientRect().top;
        if (y>top+6) { lines.push(''); top=y; }
        lines[lines.length-1] += text.data[i];
      }
      if (lines.length>1) changes.push([cell,lines]);
    }
    for (const [cell,lines] of changes) {
      cell.replaceChildren(...lines.map(line=>{
        const div=document.createElement('div');
        div.style.whiteSpace='nowrap';
        div.textContent=line;
        return div;
      }));
    }
  }

  // Split only between rows. Keep totals and signatures together.
  async function bookPdf(forms, host, check, {landscape,report,paymentVoucher,fitHeight}) {
    const innerWidth = landscape ? 281 : 194;
    const innerHeight = landscape ? 194 : 281;
    const options = {margin:8,jsPDF:{unit:'mm',format:'a4',orientation:landscape?'landscape':'portrait'},
      html2canvas:{scale:2,logging:false,backgroundColor:'#fff'},pagebreak:{mode:[]},
      image:{type:'jpeg',quality:0.96}};
    let pdf;
    for (const form of forms) {
      const sheet = report ? form : form.querySelector('.sheet');
      host.replaceChildren(U.el('<style>.html2pdf__container{left:0!important;top:0!important;margin:0!important;transform:none!important}</style>'),sheet);
      // Keep a small inset for fractional CSS pixels at non-default browser zoom.
      Object.assign(sheet.style,{width:'100%',boxSizing:'border-box',padding:'0 14px',margin:'0'});
      const table = sheet.querySelector('table');
      const offbudget = sheet.classList.contains('offbudget-sheet');
      const orders = sheet.classList.contains('order-sheet');
      if (!offbudget) {
        if (!report) sheet.classList.add(landscape ? 'order-card' : 'voucher-card');
        sheet.style.minWidth = '0';
        if (!report) sheet.querySelector('.sign-row').style.fontSize = '16px';
      }
      table.style.tableLayout='fixed';
      for (const cell of sheet.querySelectorAll('th,td')) {
        cell.style.overflowWrap='anywhere';
        if (paymentVoucher || orders) Object.assign(cell.style,{lineHeight:'1.2',paddingBlock:'2px'});
        if (!report && cell.classList.contains('num')) {
          Object.assign(cell.style,{whiteSpace:'nowrap',paddingInline:'1px',fontSize:offbudget?'15px':landscape?'16px':'14px'});
        }
      }
      await Promise.all([...sheet.querySelectorAll('img')].map(img=>img.decode()));
      await document.fonts.ready;
      // Try the workbook's one-page layout per form before freezing Thai line breaks.
      // Keep the original pagination for longer data sets at the minimum readable size.
      const maxHeight = sheet.offsetWidth * (innerHeight-4) / innerWidth;
      if (fitHeight===1 && !sheet.classList.contains('receipt-sheet') && sheet.offsetHeight>maxHeight) {
        const cells = [...table.querySelectorAll('th,td')];
        const sizes = cells.map(c=>parseFloat(getComputedStyle(c).fontSize));
        for (const size of [16,15,14,13,12,11]) {
          cells.forEach((cell,i)=>Object.assign(cell.style,{
            fontSize:Math.min(size,sizes[i])+'px',lineHeight:'1.15',
            paddingBlock:'1px',paddingInline:'1px'
          }));
          if (sheet.offsetHeight<=maxHeight-8) break;
        }
      }
      freezeLines(sheet);
      const body = sheet.querySelector('tbody');
      const signatures = report==='balance'
        ? [sheet.querySelector('.daily-balance-words'),sheet.querySelector('.daily-balance-signatures')]
        : [sheet.querySelector(report==='projects' ? '.project-report-signers' : '.sign-row')];
      const rows = Array.from(body.rows);
      const totals = rows.splice(report ? -1 : -body.querySelectorAll('tr.sum').length);
      body.replaceChildren();
      signatures.forEach(el=>el.remove());
      const draw = async () => {
        check();
        const canvas = await html2pdf().set(options).from(sheet).toCanvas().get('canvas');
        const width = Math.min(innerWidth,(innerHeight-1)*canvas.width/canvas.height);
        if (!pdf) {
          pdf = await html2pdf().set(options).from(canvas).toPdf().get('pdf');
        } else {
          pdf.addPage();
          pdf.addImage(canvas.toDataURL('image/jpeg',0.96),'JPEG',8,8,width,width*canvas.height/canvas.width);
        }
        canvas.width = canvas.height = 0;
      };
      // Match Excel's 16/14 split when both pages fit. Measure with the full signature block.
      if (paymentVoucher && rows.length>1) {
        body.append(...rows,...totals);
        sheet.append(...signatures);
        if (sheet.offsetHeight>maxHeight) {
          const cut = Math.round(rows.length * 8 / 15);
          body.replaceChildren(...rows.slice(cut),...totals);
          const fitsLast = sheet.offsetHeight<=maxHeight;
          signatures.forEach(el=>el.remove());
          body.replaceChildren(...rows.slice(0,cut));
          if (fitsLast && sheet.offsetHeight<=maxHeight) {
            await draw();
            body.replaceChildren(...rows.slice(cut),...totals);
            sheet.append(...signatures);
            await draw();
            continue;
          }
        } else {
          await draw();
          continue;
        }
        body.replaceChildren();
      }
      for (const [index,row] of rows.entries()) {
        body.appendChild(row);
        if (sheet.offsetHeight>maxHeight && body.rows.length>1) {
          row.remove();
          // Reserve a few entries for the final order page if only one or two remain.
          const carry = [];
          if (orders && rows.length-index < 3 && body.rows.length >= 6) {
            carry.push(...Array.from(body.rows).slice(-(3-(rows.length-index))));
            carry.forEach(r=>r.remove());
          }
          await draw();
          body.replaceChildren(...carry,row);
        }
      }
      body.append(...totals);
      sheet.append(...signatures);
      if (sheet.offsetHeight>maxHeight && body.rows.length>totals.length+1) {
        const count = body.rows.length-totals.length;
        const last = Array.from(body.rows).slice(orders && count>=6 ? count-3 : count-1,count);
        last.forEach(row=>row.remove());
        totals.forEach(t=>t.remove());
        signatures.forEach(el=>el.remove());
        await draw();
        body.replaceChildren(...last,...totals);
        sheet.append(...signatures);
      }
      await draw();
    }
    return new Uint8Array(pdf.output('arraybuffer'));
  }

  async function download(button, prefix, snapshot) {
    if (button.disabled) return;
    if (!window.XLSX || !window.html2pdf || !window.fflate)
      return U.toast('โหลดเครื่องมือส่งออกไม่ครบ กรุณาโหลดหน้าเว็บใหม่','err');
    const fy = Store.getFY(), label = button.textContent;
    const check = () => {
      if (!button.isConnected || Store.getFY()!==fy) throw new Error('ทะเบียนที่เลือกเปลี่ยนไป');
    };
    const host = U.el('<div aria-hidden="true" style="position:fixed;left:-5000px;top:0;width:281mm;pointer-events:none"></div>');
    button.disabled = true;
    document.body.appendChild(host);
    try {
      const files = {};
      // Snapshot both formats before rendering so a reload cannot mix balances.
      const books = snapshot();
      for (const [i,book] of books.entries()) {
        check();
        const layout = book.layout.schoolLogo ? {...book.layout,logo:await Exporter.schoolLogo()} : book.layout;
        host.style.width = layout.landscape ? '281mm' : '194mm';
        button.textContent = 'กำลังจัดเล่ม '+(i+1)+' / '+books.length;
        files['Excel/'+book.name+'.xlsx'] = Exporter.sheetsA4Bytes(book.sheets,layout);
        files['PDF/'+book.name+'.pdf'] = await bookPdf(book.forms,host,check,layout);
      }
      check();
      const blob = new Blob([fflate.zipSync(files,{level:0})],{type:'application/zip'});
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = prefix+'_'+fy+'_'+books.length+'เล่ม.zip';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    } catch (err) {
      console.error(err);
      U.toast('สร้าง ZIP ไม่สำเร็จ กรุณาเปิดทะเบียนเดิมค้างไว้แล้วลองอีกครั้ง','err');
    } finally {
      host.remove();
      button.disabled = false;
      button.textContent = label;
    }
  }


  function byType(landscape, kinds, groups, sheet, workbookSheet, school) {
    return kinds.map((kind,i)=>{
      const group = groups.find(g=>g.kind===kind) || {kind,rows:[],amount:0};
      return {
        name:String(i+1).padStart(2,'0')+' '+kind,
        layout:{landscape,repeatRows:3,paymentVoucher:!landscape && kind==='บจ'},
        forms:[sheet(group,'',school)],
        sheets:[workbookSheet(group,'',school,kind)]
      };
    });
  }
  function formBook(name, sheetName, form, data, landscape, kind) {
    const wrap = document.createElement('div');
    form.classList.remove('print-only');
    form.querySelectorAll('.receipt-no-input').forEach(el=>el.remove());
    form.querySelectorAll('.receipt-print-value').forEach(el=>el.style.display='block');
    // Keep footer totals on the final page only.
    const footer = form.querySelector('tfoot');
    if (footer) {
      form.querySelector('tbody').append(...Array.from(footer.rows));
      footer.remove();
    }
    wrap.appendChild(form);
    const ws = Exporter.ledgerSheet(data,Store.data().school||{},kind);
    return [{name, layout:{landscape,repeatRows:3,fitHeight:1}, forms:[wrap], sheets:[{name:sheetName,ws}]}];
  }

  async function balancePdf(node) {
    const host = U.el('<div aria-hidden="true" style="position:fixed;left:-5000px;top:0;width:194mm;pointer-events:none"></div>');
    const sheet = node.cloneNode(true);
    sheet.removeAttribute('id');
    document.body.appendChild(host);
    try {
      return await bookPdf([sheet],host,()=>{}, {landscape:false,report:'balance'});
    } finally {
      host.remove();
    }
  }
  window.RegisterZip = {download,byType,formBook,balancePdf};
})();
