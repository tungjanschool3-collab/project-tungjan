// ============================================================
//  Export — นำออกเป็นไฟล์ Excel (.xlsx) ด้วย SheetJS
//  ใช้รูปแบบ AOA (array of arrays) + การผสานเซลล์ (merges)
// ============================================================
window.Exporter = (function () {

  // สร้าง worksheet จาก AOA พร้อม merges และความกว้างคอลัมน์
  function sheetFromAOA(aoa, { merges = [], cols = [], numCols = [], font = { name: 'Sarabun', sz: 11 }, leftCols = [], wrapCols = [] } = {}) {
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    if (merges.length) ws['!merges'] = merges.map(m => XLSX.utils.decode_range(m));
    if (cols.length) ws['!cols'] = cols.map(w => ({ wch: w }));
    const range = XLSX.utils.decode_range(ws['!ref']);
    for (let R = range.s.r; R <= range.e.r; R++) {
      for (let C = range.s.c; C <= range.e.c; C++) {
        const addr = XLSX.utils.encode_cell({ r: R, c: C });
        const cell = ws[addr];
        if (cell) {
          cell.s = { ...(cell.s || {}), font: { ...((cell.s || {}).font || {}), ...font } };
          if (leftCols.includes(C)) cell.s.alignment = { horizontal: 'left' };
          if (wrapCols.includes(C)) cell.s.alignment = { ...cell.s.alignment, wrapText: true };
        }
      }
      for (const C of numCols) {
        const addr = XLSX.utils.encode_cell({ r: R, c: C });
        const cell = ws[addr];
        if (cell && typeof cell.v === 'number') cell.z = '#,##0.00';
      }
    }
    return ws;
  }

  // นำออกไฟล์ (หนึ่งชีต)
  function download(filename, sheetName, aoa, opts) {
    if (!window.XLSX) { U.toast('ยังโหลดไลบรารี Excel ไม่สำเร็จ', 'err'); return; }
    const wb = XLSX.utils.book_new();
    const ws = sheetFromAOA(aoa, opts);
    XLSX.utils.book_append_sheet(wb, ws, (sheetName || 'Sheet1').slice(0, 31));
    XLSX.writeFile(wb, filename, { compression: true });
  }

  // นำออกหลายชีต: sheets = [{name, aoa, opts}]
  function downloadMulti(filename, sheets) {
    if (!window.XLSX) { U.toast('ยังโหลดไลบรารี Excel ไม่สำเร็จ', 'err'); return; }
    const wb = XLSX.utils.book_new();
    sheets.forEach((s, i) => {
      const ws = sheetFromAOA(s.aoa, s.opts);
      XLSX.utils.book_append_sheet(wb, ws, (s.name || ('Sheet' + (i + 1))).slice(0, 31));
    });
    XLSX.writeFile(wb, filename, { compression: true });
  }

  function downloadA4(filename, sheetName, ws, { landscape = false, repeatRows = 0, fitHeight = landscape ? 0 : 1 } = {}) {
    downloadSheetsA4(filename, [{ name: sheetName, ws }], { landscape, repeatRows, fitHeight });
  }

  // The four voucher and three order books share the same seven-column form.
  function registerSheet(aoa, school, landscape) {
    const end = aoa.length;
    const cols = landscape ? [16,18,16,75,19,16,29] : [14,9,8,47,18,19,30];
    const merges = ['A1:G1','A2:G2','A'+end+':D'+end,'F'+end+':G'+end];
    const total = aoa[end-1];
    total[0] = total[3];
    total[3] = '';
    const signers = [['เจ้าหน้าที่การเงิน',school.finance_officer],
      ['ผู้ตรวจสอบ',school.auditor],['ผู้อำนวยการ',school.director]];
    aoa.push([]);
    for (const line of [0,1]) {
      const labels = signers.map(([role,name]) => line ? '('+(name||'')+')' : 'ลงชื่อ.................... '+role);
      aoa.push([labels[0],'','',labels[1],labels[2],'','']);
      merges.push('A'+aoa.length+':C'+aoa.length,'E'+aoa.length+':G'+aoa.length);
    }
    const ws = sheetFromAOA(aoa,{cols,merges,numCols:[4]});
    const edge = {style:'thin',color:{rgb:'333333'}};
    const lengths = landscape ? [13,15,13,75,16,13,24] : [12,8,7,47,16,18,30];
    ws['!rows'] = aoa.map((row,i) => {
      const n=i+1, grid=n>=3 && n<=end, head=n===3, sum=n===end;
      let lines=1;
      for (let c=0;c<7;c++) {
        const address=XLSX.utils.encode_cell({r:i,c});
        const cell=ws[address] || (ws[address]={t:'s',v:''});
        const numeric=grid && !head && c===4;
        const wrap=grid && !numeric && !sum && (head || c!==0);
        const horizontal=numeric?'right':!grid || head || sum || c<3 || c===5?'center':'left';
        cell.s={font:{name:'TH Sarabun New',sz:n===1?17:n>end?13:14,bold:n<=3 || sum},
          alignment:{horizontal,vertical:'center',wrapText:wrap,shrinkToFit:!wrap}};
        if (grid) cell.s.border={top:edge,bottom:edge,left:edge,right:edge};
        if (head || sum) cell.s.fill={patternType:'solid',fgColor:{rgb:head?'F1F1F1':'FAFAFA'}};
        if (wrap && !head) {
          const count=String(row[c]??'').split(/\r?\n/).reduce((a,line)=>a+Math.max(1,Math.ceil(line.length/lengths[c])),0);
          lines=Math.max(lines,count);
        }
      }
      return {hpt:n===1?30:n===2?25:head?44:sum?27:n>end?(n===end+1?16:23):Math.min(409,5+22*lines)};
    });
    ws['!registerForm']=true;
    return ws;
  }

  // One print layout for the standalone and bundled copies of each register.
  function ledgerSheet({aoa,opts}, school, kind) {
    const data = aoa.slice();
    const last = data.length, count = opts.cols.length;
    const receipt = kind === 'receipts', subsidy = kind === 'subsidy';
    const cols = receipt ? [16,21,56,19,33] : subsidy ?
      count===3 ? [30,43,30] : [8,43,...Array(count-2).fill(count===4?30:24)] : [24,17,18,17,18,17,18,20];
    const merges = [...opts.merges];
    const starts = receipt ? [0,2,3] : subsidy ?
      count===3 ? [0,1,2] : [0,Math.max(2,Math.floor(count/3)),Math.max(3,Math.floor(count*2/3))] : [0,3,6];
    data.push([]);
    for (const labels of [['ลงชื่อ................ เจ้าหน้าที่การเงิน','ลงชื่อ................ ผู้ตรวจสอบ','ลงชื่อ................ ผู้อำนวยการ'],
        [school.finance_officer,school.auditor,school.director].map(n=>'('+(n||'')+')')]) {
      const row = [];
      starts.forEach((col,i)=>{
        row[col] = labels[i];
        const end = (starts[i+1] ?? count)-1;
        if (end>col) merges.push(XLSX.utils.encode_range({r:data.length,c:col},{r:data.length,c:end}));
      });
      data.push(row);
    }
    const ws = sheetFromAOA(data,{...opts,cols,merges});
    const edge = {style:'thin',color:{rgb:'222222'}};
    ws['!rows'] = data.map((row,i)=>{
      const n=i+1, grid=n>=3 && n<=last, heading=n===3, total=n===last;
      let lines=1;
      row.forEach((v,c)=>{
        const cell=ws[XLSX.utils.encode_cell({r:i,c})];
        if (!cell) return;
        const numeric=opts.numCols.includes(c) && !heading;
        const wrap=grid && !numeric;
        const left=receipt ? c===2 || c===4 : subsidy && c===1;
        cell.s={font:{name:'TH Sarabun New',sz:n===1?17:n>last?13:14,bold:n===1 || heading || total},
          alignment:{vertical:'center',horizontal:!grid || heading?'center':numeric?'right':left?'left':'center',
            wrapText:wrap,shrinkToFit:!wrap}};
        if (grid) cell.s.border={top:edge,bottom:edge,left:edge,right:edge};
        if (heading || total) cell.s.fill={patternType:'solid',fgColor:{rgb:heading?'F1F1F1':'FAFAFA'}};
        if (wrap) lines=Math.max(lines,String(v??'').split(/\r?\n/).reduce((a,t)=>a+Math.max(1,Math.ceil(t.length/cols[c])),0));
      });
      return {hpt:n===1?32:n===2?8:n>last?(n===last+1?17:25):Math.min(409,Math.max(heading?46:27,22*lines+5))};
    });
    ws['!registerForm']=true;
    return ws;
  }

  let logoBytes;
  async function schoolLogo() {
    if (logoBytes) return logoBytes;
    const image = new Image();
    image.src = 'assets/logo.png';
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 180;
    canvas.getContext('2d').drawImage(image,0,0,180,180);
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
    logoBytes = new Uint8Array(await blob.arrayBuffer());
    return logoBytes;
  }

  // SheetJS does not write drawings. Attach the same school seal to each monthly tab.
  function addLogo(bytes, count, logo) {
    const {unzipSync,zipSync,strFromU8,strToU8} = window.fflate;
    const files = unzipSync(bytes);
    const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const drawing = 'http://schemas.openxmlformats.org/drawingml/2006/';
    const relationship = (type,target) => strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdSeal" Type="${rel}/${type}" Target="${target}"/></Relationships>`);
    const types = '[Content_Types].xml';
    let content = strFromU8(files[types]);
    files['xl/media/seal.png'] = logo;
    for(let i=1;i<=count;i++) {
      const sheet = 'xl/worksheets/sheet'+i+'.xml';
      files[sheet] = strToU8(strFromU8(files[sheet]).replace('</worksheet>',`<drawing xmlns:r="${rel}" r:id="rIdSeal"/></worksheet>`));
      files['xl/worksheets/_rels/sheet'+i+'.xml.rels'] = relationship('drawing','../drawings/drawing'+i+'.xml');
      files['xl/drawings/_rels/drawing'+i+'.xml.rels'] = relationship('image','../media/seal.png');
      files['xl/drawings/drawing'+i+'.xml'] = strToU8(`<xdr:wsDr xmlns:xdr="${drawing}spreadsheetDrawing" xmlns:a="${drawing}main" xmlns:r="${rel}">
        <xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>20000</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>10000</xdr:rowOff></xdr:from>
        <xdr:ext cx="590000" cy="590000"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="School seal"/><xdr:cNvPicPr/></xdr:nvPicPr>
        <xdr:blipFill><a:blip r:embed="rIdSeal"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>
        <xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`);
      content = content.replace('</Types>',`<Override PartName="/xl/drawings/drawing${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`);
    }
    files[types] = strToU8(content.replace('</Types>','<Override PartName="/xl/media/seal.png" ContentType="image/png"/></Types>'));
    return zipSync(files);
  }

  function sheetsA4Bytes(sheets, { landscape = false, repeatRows = 0, fitHeight = 0, logo = null, centerPrint = false } = {}) {
    const wb = XLSX.utils.book_new();
    const names = [];
    if (sheets[0]?.ws['!registerForm']) centerPrint=true;
    sheets.forEach(({name,ws}, i) => {
      ws['!margins'] = { left: 0.35, right: 0.35, top: 0.35, bottom: 0.35, header: 0, footer: 0 };
      XLSX.utils.book_append_sheet(wb, ws, name);
      if (repeatRows) names.push({ Name: '_xlnm.Print_Titles', Sheet: i,
        Ref: `'${name.replace(/'/g, "''")}'!$1:$${repeatRows}` });
    });
    if (names.length) wb.Workbook = { Names: names };
    // The styled XLSX writer supports margins but omits the worksheet's fit-to-page settings.
    const zip = XLSX.CFB.read(new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })), { type: 'array' });
    sheets.forEach(({fitHeight: pageHeight = fitHeight},i) => {
      const sheet = XLSX.CFB.find(zip, `/xl/worksheets/sheet${i+1}.xml`);
      const original = new TextDecoder().decode(sheet.content);
      const orientation = landscape ? 'landscape' : 'portrait';
      const xml = original.replace(/(<worksheet\b[^>]*>)/, '$1<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>')
        .replace(/(<pageMargins\b[^>]*\/>)/, `${centerPrint ? '<printOptions horizontalCentered="1"/>' : ''}$1<pageSetup paperSize="9" orientation="${orientation}" fitToWidth="1" fitToHeight="${pageHeight}"/>`);
      sheet.content = new TextEncoder().encode(xml);
      sheet.size = sheet.content.length;
    });
    const bytes = XLSX.CFB.write(zip, { type: 'array', fileType: 'zip', compression: true });
    return logo ? addLogo(new Uint8Array(bytes),sheets.length,logo) : new Uint8Array(bytes);
  }

  function downloadSheetsA4(filename, sheets, options) {
    const url = URL.createObjectURL(new Blob([sheetsA4Bytes(sheets, options)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return { ledgerSheet, registerSheet, schoolLogo, download, downloadMulti, downloadA4, downloadSheetsA4, sheetsA4Bytes, sheetFromAOA };
})();
