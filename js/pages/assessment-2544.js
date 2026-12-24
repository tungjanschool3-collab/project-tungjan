(function () {
  const sections = ['การบริหารเงินของสถานศึกษา','การควบคุมเงินคงเหลือ','การเก็บรักษาเงิน','การควบคุมการรับเงิน',
    'การควบคุมการจ่ายเงิน','การจัดทำบัญชี','การจัดทำรายงานการเงิน','การตรวจสอบรับจ่ายประจำวัน','การควบคุมเงินยืม','การควบคุมใบเสร็จรับเงิน'];
  const headers = ['ข้อ','รายการประเมิน','ค่าคะแนน','คะแนนที่ได้','หลักฐาน / ข้อสังเกต'];
  const title = 'แบบสรุปผลการประเมินด้านการเงินและการบัญชี (2544–2)';
  const guide = 'https://www.cpn1.go.th/wp-content/uploads/2025/11/คู่มือ-2544.pdf#page=74';

  function render(container) {
    const year = Store.getFY(), school = Store.data().school || {};
    const schoolId = Store.getSession()?.school_id;
    if (!schoolId) { container.textContent = 'เข้าสู่ระบบด้วยบัญชีโรงเรียนเพื่อทำแบบประเมิน'; return; }
    const key = 'assessment-2544:' + schoolId + ':' + year;
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
    const form = U.el('<form class="card assessment-2544"><h2>'+title+'</h2><p data-school></p>'
      +'<div class="toolbar"><label>ประเมิน ณ วันที่ <input type="date" name="date" required></label>'
      +'<label>จำนวนนักเรียน <input type="number" name="students" min="0" step="1"></label></div>'
      +'<p class="no-print">บันทึกร่างไว้ในเบราว์เซอร์นี้ แยกตามโรงเรียนและปีงบประมาณ · <a href="'+guide+'" target="_blank" rel="noopener">คู่มือ สพฐ.</a></p>'
      +'<p class="print-only" data-meta></p><div data-sections></div><div class="assessment-end"><p data-result aria-live="polite"></p>'
      +'<div class="print-only assessment-signatures"><p>ลงชื่อ ................................ ผู้ประเมิน</p><p>ลงชื่อ ................................ ผู้ประเมิน</p><p>ลงชื่อ ................................ ผู้อำนวยการสถานศึกษา</p></div>'
      +'</div><div class="toolbar no-print"><button type="submit" class="btn primary">บันทึกร่าง</button>'
      +'<button type="button" data-print class="btn print">พิมพ์ / PDF</button><button type="button" data-excel class="btn excel">Excel</button></div></form>');
    form.querySelector('[data-school]').textContent = [school.name,school.office,'ปีงบประมาณ '+year].filter(Boolean).join(' · ');
    const date = form.elements.namedItem('date'), students = form.elements.namedItem('students');
    date.min = (year - 544) + '-10-01';
    date.max = (year - 543) + '-09-30';
    date.value = saved.date || Store.defaultDateForFY(year);
    students.value = saved.students ?? '';
    const fields = [];
    sections.forEach((name,index) => {
      const heading = (index+1) + '. ' + name;
      const section = U.el('<section><h3>'+heading+'</h3><table class="reg">'
        +'<colgroup><col><col><col><col><col></colgroup><thead>'
        +'<tr class="assessment-heading"><th colspan="5">'+heading+'</th></tr><tr>'
        +headers.map(label=>'<th scope="col">'+label+'</th>').join('')
        +'</tr></thead><tbody></tbody></table></section>');
      for (const [id,label,max,allowNA] of ASSESSMENT_2544_ITEMS.filter(item=>item[0].split('.')[0]===String(index+1))) {
        const row = U.el('<tr><td></td><td></td><td class="num"></td><td><select class="no-print"></select><span class="print-only"></span></td>'
          +'<td><textarea class="no-print" rows="2" maxlength="1000"></textarea><span class="print-only" style="white-space:pre-wrap;overflow-wrap:anywhere"></span></td></tr>');
        row.cells[0].textContent=id;
        row.cells[1].textContent=label;
        row.cells[2].textContent=max;
        const score=row.querySelector('select'), evidence=row.querySelector('textarea');
        score.setAttribute('aria-label','คะแนนข้อ '+id);
        evidence.setAttribute('aria-label','หลักฐานข้อ '+id);
        score.add(new Option('ยังไม่ให้คะแนน',''));
        for(let n=0;n<=max;n+=0.5)score.add(new Option(String(n),String(n)));
        if(allowNA)score.add(new Option('N/A','N/A'));
        score.value=saved.items?.[id]?.score ?? '';
        if(score.selectedIndex<0)score.value='';
        evidence.value=saved.items?.[id]?.evidence || '';
        fields.push({id,label,max,score,evidence,row});
        section.querySelector('tbody').appendChild(row);
      }
      form.querySelector('[data-sections]').appendChild(section);
    });
    function read() {
      const rows=fields.map(({id,label,max,score,evidence})=>[id,label,max,
        score.value===''||score.value==='N/A'?score.value:Number(score.value),evidence.value.trim()]);
      const total=rows.reduce((sum,row)=>sum+(typeof row[3]==='number'?row[3]:0),0);
      const pending=rows.filter(row=>row[3]==='').length;
      const na=rows.filter(row=>row[3]==='N/A').length;
      const level=pending||na?'รอตรวจทานคะแนน':total>=85?'ดีมาก':total>=70?'ดี':total>=60?'พอใช้':'ปรับปรุง';
      return {rows,total,level,pending,na};
    }
    function refresh() {
      const data=read();
      fields.forEach(({row},i)=>{
        row.cells[3].querySelector('span').textContent=data.rows[i][3]===''?'—':data.rows[i][3];
        row.cells[4].querySelector('span').textContent=data.rows[i][4]||'—';
      });
      form.querySelector('[data-meta]').textContent='ประเมิน ณ วันที่ '+U.thaiDate(date.value,{full:true,fullYear:true})+' · จำนวนนักเรียน '+(students.value||'—')+' คน';
      form.querySelector('[data-result]').textContent='คะแนนที่บันทึก '+data.total+' / 100 · '+data.level
        +(data.pending?' · ยังไม่ให้คะแนน '+data.pending+' ข้อ':'')+(data.na?' · N/A '+data.na+' ข้อ':'');
      return data;
    }
    form.addEventListener('input',refresh);
    form.addEventListener('change',refresh);
    form.onsubmit = event => {
      event.preventDefault();
      const items=Object.fromEntries(fields.map(f=>[f.id,{score:f.score.value,evidence:f.evidence.value}]));
      try {
        localStorage.setItem(key,JSON.stringify({date:date.value,students:students.value,items}));
        U.toast('บันทึกร่างในเบราว์เซอร์นี้แล้ว');
      } catch { U.toast('เบราว์เซอร์ไม่สามารถบันทึกร่างได้','err'); }
    };
    form.querySelector('[data-print]').onclick = () => {
      if(form.reportValidity()){refresh();window.print();}
    };
    form.querySelector('[data-excel]').onclick = () => {
      if(!form.reportValidity()) return;
      const data=refresh();
      Exporter.download('แบบประเมิน-2544-'+year+'.xlsx','แบบ 2544-2',[
        [title],['โรงเรียน',school.name||''],['สังกัด',school.office||''],['ปีงบประมาณ',year],['ประเมิน ณ วันที่',date.value],
        ['จำนวนนักเรียน',students.value===''?'':Number(students.value)],headers,...data.rows,
        ['', 'คะแนนที่บันทึก',100,data.total,data.level],
        ['', 'ยังไม่ให้คะแนน',data.pending],['','N/A',data.na],
        ['ผู้ประเมิน ................................'],['ผู้ประเมิน ................................'],['ผู้อำนวยการสถานศึกษา ................................']
      ],{cols:[12,68,12,15,45],numCols:[2,3],merges:['A1:E1']});
    };
    container.appendChild(form);
    refresh();
  }

  App.register('assessment-2544',{title:'แบบประเมิน 2544',render});
})();
