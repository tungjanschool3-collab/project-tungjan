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
  async function bookPdf(forms, host, check, {landscape,report}) {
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
      if (offbudget) {
        const columns = document.createElement('colgroup');
        // Resolve the original two-tier heading before splitting the body across pages.
        for (const width of [7,6,4,30,8,7,7,7,8,8,8]) {
          const col = document.createElement('col');
          col.style.width = width+'%';
          columns.appendChild(col);
        }
        table.prepend(columns);
      } else {
        if (!report) sheet.classList.add(landscape ? 'order-card' : 'voucher-card');
        sheet.style.minWidth = '0';
        if (!report) sheet.querySelector('.sign-row').style.fontSize = '16px';
      }
      table.style.tableLayout='fixed';
      for (const cell of sheet.querySelectorAll('th,td')) {
        cell.style.overflowWrap='anywhere';
        if (!report && cell.classList.contains('num')) {
          Object.assign(cell.style,{whiteSpace:'nowrap',paddingInline:'1px',fontSize:offbudget?'13px':landscape?'16px':'14px'});
        }
      }
      await Promise.all([...sheet.querySelectorAll('img')].map(img=>img.decode()));
      await document.fonts.ready;
      freezeLines(sheet);
      const body = sheet.querySelector('tbody');
      const signatures = report==='balance'
        ? [sheet.querySelector('.daily-balance-words'),sheet.querySelector('.daily-balance-signatures')]
        : [sheet.querySelector(report==='projects' ? '.project-report-signers' : '.sign-row')];
      const rows = Array.from(body.rows);
      const totals = rows.splice(report ? -1 : -body.querySelectorAll('tr.sum').length);
      body.replaceChildren();
      signatures.forEach(el=>el.remove());
      const maxHeight = sheet.offsetWidth * (innerHeight-4) / innerWidth;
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
      for (const row of rows) {
        body.appendChild(row);
        if (sheet.offsetHeight>maxHeight && body.rows.length>1) {
          row.remove();
          await draw();
          body.replaceChildren(row);
        }
      }
      body.append(...totals);
      sheet.append(...signatures);
      if (sheet.offsetHeight>maxHeight && body.rows.length>totals.length+1) {
        const last = body.rows[body.rows.length-totals.length-1];
        last.remove();
        totals.forEach(t=>t.remove());
        signatures.forEach(el=>el.remove());
        await draw();
        body.replaceChildren(last,...totals);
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
        const layout = book.layout;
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
        layout:{landscape,repeatRows:3},
        forms:[sheet(group,'',school)],
        sheets:[workbookSheet(group,'',school,kind)]
      };
    });
  }
  function formBook(name, sheetName, form, {aoa, opts}, landscape) {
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
    const ws = Exporter.sheetFromAOA(aoa, {...opts, font:{name:'TH Sarabun New',sz:14},
      wrapCols:opts.cols.map((_,i)=>i)});
    ws['!rows'] = aoa.map((row,i)=>({hpt:i===2 ? 46 : i===1 ? 8 : 30}));
    return [{name, layout:{landscape,repeatRows:3}, forms:[wrap], sheets:[{name:sheetName,ws}]}];
  }

  window.RegisterZip = {download,byType,formBook};
})();
