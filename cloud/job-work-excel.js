function checkWorkbookArchive(raw) {
  const data = new DataView(raw);
  const length = data.byteLength;
  let end = length - 22;
  while (end >= Math.max(0,length-65557) && data.getUint32(end,true) !== 0x06054b50) end--;
  if (end < Math.max(0,length-65557)) fail('Choose an Excel .xlsx workbook.');
  const count = data.getUint16(end+10,true);
  let start = data.getUint32(end+16,true), expanded=0;
  if (count > 1500 || start > end) fail('This Excel workbook is too large.');
  for (let i=0;i<count;i++) {
    if (start+46>end || data.getUint32(start,true)!==0x02014b50) fail('This Excel workbook is damaged.');
    expanded+=data.getUint32(start+24,true);
    if (expanded>25_000_000) fail('This Excel workbook is too large. Import one job worker at a time.');
    start+=46+data.getUint16(start+28,true)+data.getUint16(start+30,true)+data.getUint16(start+32,true);
  }
}

async function previewWorkbook(request) {
  const raw = await request.arrayBuffer();
  if (raw.byteLength < 22 || raw.byteLength > 4_000_000) fail('Choose an Excel .xlsx file up to 4 MB.');
  checkWorkbookArchive(raw);
  const workbook = new (excelLibrary().Workbook)();
  try { await workbook.xlsx.load(raw); }
  catch { fail('Could not open this Excel workbook. Upload an unprotected .xlsx file.'); }
  const sheets = [];
  const label = value=>clean(value).toUpperCase();
  const cellValue = cell=>{
    const value=cell.value;
    if (value instanceof Date) return value;
    if (value && typeof value==='object') return value.result ?? value.text ?? value.richText?.map(item=>item.text).join('') ?? null;
    return value;
  };
  for (const sheet of workbook.worksheets) {
    if (sheet.rowCount>20000) fail('This workbook exceeds the 20,000-row limit.');
    const rows=Array.from({length:sheet.rowCount},(_,i)=>Array.from({length:28},(_,j)=>cellValue(sheet.getRow(i+1).getCell(j+1))));
    const starts=rows.map((row,i)=>label(row[0])==='GREY OUTWARD'&&row.some(item=>label(item)==='PRINT INWARD')?i:-1).filter(i=>i>=0);
    if (!starts.length) continue;
    const sections=new Map(),warnings=[];
    for (const [index,start] of starts.entries()) {
      const fabric=clean(rows[start-1]?.[0]);
      const inward=rows[start].findIndex(item=>label(item)==='PRINT INWARD');
      const headers=rows[start+1]??[];
      if (!fabric || ![8,9].includes(inward) || !['GREYMTR','GREY METRES'].includes(label(headers[3])) || !['MTR','METRES'].includes(label(headers[inward+2]))) {
        warnings.push(`Row ${start+1}: skipped a section with unrecognized headings.`);continue;
      }
      if (!sections.has(key(fabric))) sections.set(key(fabric),{fabric,allowance:null,entries:[]});
      const section=sections.get(key(fabric));
      const reached=new Set();
      for (let i=start+2;i<(starts[index+1]??rows.length);i++) {
        const row=rows[i];
        if (['SHORTAGE','FIXED SHORTAGE ALLOWANCE'].includes(label(row[1])) && ['DIS','DISCHPACHED','DISPATCHED'].includes(label(rows[i-1][1])) && Number(rows[i-1][2])>0 && row[2]!=null) {
          section.allowance=Number((100*row[2]/rows[i-1][2]).toFixed(6));
        }
        const convertedIn=inward+(inward===8 || label(headers[inward+5])==='FOLD-100 METRES'?5:6);
        for (const [direction,day,ch,metres,fold,converted] of [['out',0,2,3,4,inward===8 || label(headers[6])==='FOLD-100 METRES'?6:7],['in',inward,inward+1,inward+2,inward+3,convertedIn]]) {
          if (label(row[day])==='TOTAL') reached.add(direction);
          if (reached.has(direction) || row[metres]==null || row[metres]==='' || Number(row[metres])===0) continue;
          try {
            const values=entryValues({direction,day:row[day],challan:row[ch],metres:row[metres],fold:row[fold],lr:direction==='out'?row[1]:null,
              page:direction==='in'?row[converted+1]:null,bill:direction==='in'?row[converted+2]:null,notes:direction==='in'?row[converted+3]:'',
              design_number:direction==='in' && label(headers[converted+4])==='DESIGN NUMBER'?row[converted+4]:null},true);
            const calculated=Number(decimal(fold100(values)));
            if (typeof row[converted]==='number' && Math.abs(row[converted]-calculated)>0.005) warnings.push(`Row ${i+1} ${direction}: fold-100 metres recalculated to ${calculated.toFixed(2)}.`);
            section.entries.push(values);
          } catch (error) {
            if (!(error instanceof ClientError)) throw error;
            warnings.push(`Row ${i+1} ${direction}: ${error.message}`);
          }
        }
      }
    }
    sheets.push({sheet:sheet.name,sections:[...sections.values()],warnings});
  }
  if (!sheets.some(sheet=>sheet.sections.some(section=>section.entries.length))) fail('No transactions found in the supported Grey Outward / Print Inward layout.');
  return {sheets};
}

const outwardColumns=['Date','LR no.','Challan no.','Grey metres','Fold','Diff','Fold-100 metres'];
const inwardColumns=['Date','Receipt challan','Metres','Fold','Diff','Fold-100 metres','Register page no.','Process bill no.','Print / notes','Design number','Issued challan','Shrinkage mode','Final receipt','Process','Shortage %'];
const excelMode=mode=>mode==='lot'?'Lot-to-lot':mode==='fixed'?'Fixed shrinkage':'';
const excelNumber='#,##0.00;[Red](#,##0.00);0.00';
function excelRow(sheet,row,from,values) {
  values.forEach((value,i)=>{
    if (value==null) return;
    const cell=sheet.getCell(row,from+i);
    cell.value=value;
    cell.font={name:'Calibri',size:10,color:{argb:'FF172830'}};
    cell.alignment={vertical:'middle'};
    if (value instanceof Date) cell.numFmt='dd.mm.yyyy';
    else if (typeof value==='number') cell.numFmt=excelNumber;
  });
}
function excelBand(sheet,row,from,to,dark=false) {
  for (let j=from;j<=to;j++) {
    const cell=sheet.getCell(row,j);
    cell.font={name:'Calibri',size:dark?14:10,bold:true,color:{argb:dark?'FFFFFFFF':'FF17463D'}};
    cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:dark?'FF17463D':'FFE3EEEA'}};
    cell.alignment={vertical:'middle'};
  }
  sheet.getRow(row).height=dark?22:16;
}
function excelTab(book,name,widths,frozen) {
  const sheet=book.addWorksheet(name,{views:[{state:'frozen',ySplit:frozen,showGridLines:false}],
    pageSetup:{orientation:'landscape',paperSize:8,fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:`1:${frozen}`}});
  widths.forEach((width,i)=>sheet.getColumn(i+1).width=width);
  return sheet;
}

async function statementWorkbook(book,worker,quality,start,end) {
  if (!byId(book.workers,worker)) fail('Choose a job worker.');
  if (start) start=dateValue(start);
  if (end) end=dateValue(end);
  if (start&&end&&start>end) fail('The end date must be on or after the start date.');
  const state=snapshot(book,{through:end}), opening=start?snapshot(book,{before:start}):{accounts:[]};
  const accounts=state.accounts.filter(item=>item.worker_id===Number(worker)&&(!quality||item.id===Number(quality)));
  if (!accounts.length) fail('Choose a fabric quality for this job worker.');
  const name=byId(state.workers,worker).name;
  const issues=new Map(state.issues.map(row=>[row.id,row]));
  const wb=new (excelLibrary().Workbook)();
  accounts.forEach((account,index)=>{
    const sheet=excelTab(wb,`${index+1} ${account.fabric.replace(/[\\/*?:\[\]]/g,' ').replace(/^'+|'+$/g,'')}`.slice(0,31),[13,23,15,14,9,11,18,3,13,16,14,8,11,18,20,19,26,17,16,20,13,20,15],5);
    const width=23, inwardAt=9;
    sheet.mergeCells(1,1,1,width); excelRow(sheet,1,1,[`${name} | Fabric job-work statement`]); excelBand(sheet,1,1,width,true);
    if (start||end) {sheet.mergeCells(2,1,2,width);excelRow(sheet,2,1,[`${start||'First entry'} to ${end||'latest entry'}`]);}
    sheet.mergeCells(3,1,3,width);excelRow(sheet,3,1,[account.fabric]);excelBand(sheet,3,1,width,true);
    for (const [first,last,text,columns] of [[1,7,'GREY OUTWARD',outwardColumns],[inwardAt,width,'PRINT INWARD',inwardColumns]]) {
      sheet.mergeCells(4,first,4,last);excelRow(sheet,4,first,[text]);excelBand(sheet,4,first,last);
      excelRow(sheet,5,first,columns);excelBand(sheet,5,first,last);
    }
    const entries=state.entries.filter(row=>row.account_id===account.id&&(!start||row.day>=start)).reverse();
    const outward=entries.filter(row=>row.direction==='out'), inward=entries.filter(row=>row.direction==='in');
    outward.forEach((row,index)=>{
      const i=index+6;excelRow(sheet,i,1,[new Date(row.day),row.lr,row.challan,Number(row.metres),Number(row.fold),Number(row.fold)/100-1,Number(row.converted)]);
      sheet.getCell(i,6).numFmt='0.00%';
    });
    inward.forEach((row,index)=>{
      const i=index+6;excelRow(sheet,i,inwardAt,[new Date(row.day),row.challan,Number(row.metres),Number(row.fold),Number(row.fold)/100-1,Number(row.converted),row.page,row.bill,row.notes,row.design_number,issues.get(row.issued_entry_id)?.challan,excelMode(row.shrinkage_mode),row.settles_issue?'Yes':'',row.fabric_process||'',row.shortage_pct==null?null:Number(row.shortage_pct)]);
      sheet.getCell(i,13).numFmt='0.00%';
    });
    for (const [at,last,rows,raw,converted] of [[1,7,outward,4,7],[inwardAt,width,inward,11,14]]) {
      const i=rows.length+6;excelRow(sheet,i,at,['TOTAL']);excelRow(sheet,i,raw,[Number(decimal(sum(rows.map(row=>qty(row.metres)))))]);
      excelRow(sheet,i,converted,[Number(decimal(sum(rows.map(row=>qty(row.converted)))))]);excelBand(sheet,i,at,last);
    }
    const prior=byId(opening.accounts,account.id)??{};
    const amounts=[['Dispatched · fold 100','outward'],['Fixed shortage allowance','allowed'],['Received · fold 100','inward'],
      ['Settlement adjustment','settlement_adjustment'],['Quality-level inward · included in received','unlinked_inward']];
    const summary=amounts.map(([label,key])=>[label,qty(account[key])-qty(prior[key]??'0')]);
    if (start||end) summary.unshift(['Opening greige (fold 100 m)',qty(prior.pending??'0')]);
    summary.push([start||end?'Closing greige (fold 100 m)':'Remaining greige (fold 100 m)',qty(account.pending)]);
    summary.forEach(([label,value],index)=>{const i=outward.length+8+index;sheet.mergeCells(i,1,i,6);excelRow(sheet,i,1,[label]);excelRow(sheet,i,7,[Number(decimal(value))]);if(index===summary.length-1)excelBand(sheet,i,1,7);});
  });
  const accountIds=new Set(accounts.map(row=>row.id));
  const settled=excelTab(wb,'Challan settlement',[22,16,14,21,20,17,16,17,18,19,17,16,23],3);
  settled.mergeCells('A1:M1');excelRow(settled,1,1,[`${name} | Issued challan settlement`]);excelBand(settled,1,1,13,true);
  excelRow(settled,3,1,['Fabric quality','Issued challan','Issue date','Shrinkage mode','Status','Issued fold 100','Linked receipts','Fixed allowance','Actual shrinkage','Actual shrinkage %','Open difference','Open greige (fold 100 m)','Settlement adjustment']);excelBand(settled,3,1,13);
  state.issues.filter(row=>accountIds.has(row.account_id)).forEach((row,index)=>{
    const i=index+4,closed=Boolean(row.final_receipt_id),linked=Boolean(row.receipt_count);
    excelRow(settled,i,1,[byId(accounts,row.account_id).fabric,row.challan,new Date(row.day),excelMode(row.mode),closed?'Settled':row.mode==='fixed'?'By quality':linked?'Open':'No linked receipts',Number(row.issued),Number(row.received),Number(row.allowed),closed?Number(row.difference):null,closed?Number(row.difference_pct)/100:null,linked&&!closed?Number(row.difference):null,!closed&&row.mode==='lot'?Number(row.balance):null,closed?Number(row.settlement_adjustment):null]);
    if (closed) settled.getCell(i,10).numFmt='0.00%';
  });
  settled.autoFilter=`A3:M${Math.max(3,settled.rowCount)}`;
  const conflicts=state.invoices.filter(item=>item.worker_id===Number(worker)&&item.bills.length>1&&item.account_ids.some(id=>accountIds.has(id)));
  if (conflicts.length) {
    const sheet=excelTab(wb,'Invoice checks',[24,30,28],3);
    sheet.mergeCells('A1:C1');excelRow(sheet,1,1,[`${name} | Inward challans with multiple process bills`]);excelBand(sheet,1,1,3,true);
    excelRow(sheet,3,1,['Inward challan','Process bill number','Distinct bills on challan']);excelBand(sheet,3,1,3);
    let i=4;for(const item of conflicts)for(const bill of item.bills)excelRow(sheet,i++,1,[item.challan,bill,item.bills.length]);
  }
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
