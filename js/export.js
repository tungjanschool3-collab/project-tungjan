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

  function downloadA4(filename, sheetName, ws, { landscape = false, repeatRows = 0 } = {}) {
    downloadSheetsA4(filename, [{ name: sheetName, ws }], { landscape, repeatRows, fitHeight: landscape ? 0 : 1 });
  }

  function sheetsA4Bytes(sheets, { landscape = false, repeatRows = 0, fitHeight = 0 } = {}) {
    const wb = XLSX.utils.book_new();
    const names = [];
    sheets.forEach(({name,ws}, i) => {
      ws['!margins'] = { left: 0.35, right: 0.35, top: 0.35, bottom: 0.35, header: 0, footer: 0 };
      XLSX.utils.book_append_sheet(wb, ws, name);
      if (repeatRows) names.push({ Name: '_xlnm.Print_Titles', Sheet: i,
        Ref: `'${name.replace(/'/g, "''")}'!$1:$${repeatRows}` });
    });
    if (names.length) wb.Workbook = { Names: names };
    // The styled XLSX writer supports margins but omits the worksheet's fit-to-page settings.
    const zip = XLSX.CFB.read(new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })), { type: 'array' });
    sheets.forEach((_,i) => {
      const sheet = XLSX.CFB.find(zip, `/xl/worksheets/sheet${i+1}.xml`);
      const original = new TextDecoder().decode(sheet.content);
      const orientation = landscape ? 'landscape' : 'portrait';
      const xml = original.replace(/(<worksheet\b[^>]*>)/, '$1<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>')
        .replace(/(<pageMargins\b[^>]*\/>)/, `$1<pageSetup paperSize="9" orientation="${orientation}" fitToWidth="1" fitToHeight="${fitHeight}"/>`);
      sheet.content = new TextEncoder().encode(xml);
      sheet.size = sheet.content.length;
    });
    const bytes = XLSX.CFB.write(zip, { type: 'array', fileType: 'zip', compression: true });
    return new Uint8Array(bytes);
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

  return { download, downloadMulti, downloadA4, downloadSheetsA4, sheetsA4Bytes, sheetFromAOA };
})();
