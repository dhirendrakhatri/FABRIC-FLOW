async function jobWorkUser(db,env,person){
 if(person.owner)return {...person,label:'Owner',username:person.email,can_edit:true,can_settle:true};
 const row=await db.prepare("SELECT details FROM job_work_records WHERE kind='staff' AND json_extract(details,'$.username')=?").bind(person.email).first();
 const staff=row&&JSON.parse(row.details);
 return staff?.active?{...person,...staff}:null;
}
async function saveStaffRole(db,ledger,user,data){
 const book=ledger.book,username=key(data.username),label=line(data.label);
 const old=book.staff.find(s=>s.id===Number(data.id));
 if(!/^[a-z0-9_.@+-]{2,120}$/.test(username)||!label||username===user.email||book.staff.some(s=>s!==old&&s.username===username))fail('Choose a unique sign-in name and display name.');
 if(old&&old.username!==username)fail('Deactivate the previous sign-in and create another to rename it.');
 const record={id:old?.id||allocateId(book,'staff'),username,label,active:data.active===true,can_edit:data.can_edit===true,can_settle:data.can_settle===true};
 ledger.extra=[db.prepare('DELETE FROM sessions WHERE email=?').bind(username)];
 if(!old||data.password){
  if(!/^[0-9a-f]{64}$/.test(data.password))fail('Choose a password.');
  const salt='staff:'+randomKey();
  ledger.extra.push(db.prepare('INSERT OR REPLACE INTO auth VALUES(?,?,?,NULL)').bind(username,await digest(salt+data.password),salt));
 }
 if(old)Object.assign(old,record);else book.staff.push(record);
 audit(book,user,'Saved staff access',label,record);
 return {staff:record};
}
function migrateLocalLedger(book,user,data) {
  if (book.workers.length || book.accounts.length || book.entries.length || book.bills.length) fail('The hosted ledger already has records. Import an Excel statement to add more entries.',409);
  if (data.format !== 'fabric-job-work-ledger-v1' || !['workers','accounts','entries','bills','activity'].every(kind=>Array.isArray(data[kind]))) fail('Choose a Fabric Job Work ledger backup.');

  function checkedIds(rows) {
    const ids=new Set();
    for (const row of rows) {
      if (!Number.isSafeInteger(row.id) || row.id<1 || ids.has(row.id)) fail('The backup contains an invalid record reference.');
      ids.add(row.id);
    }
  }
  for (const kind of ['workers','accounts','entries','bills','activity']) checkedIds(data[kind]);
  book.workers=data.workers.map(row=>{
    const name=line(row.name); if(!name) fail('A job worker name is missing.');
    return {id:row.id,name};
  });
  book.accounts=data.accounts.map(row=>{
    const fabric=line(row.fabric),rate=quantity(row.allowance,'allowance');
    if(!fabric || !byId(book.workers,row.worker_id) || rate<0n || rate>100n*SCALE) fail('A fabric quality in the backup is invalid.');
    return {id:row.id,worker_id:Number(row.worker_id),fabric,allowance:decimal(rate)};
  });
  book.entries=data.entries.map(row=>{
    findAccount(book,row.account_id);
    return {id:row.id,account_id:Number(row.account_id),...withLink({...entryValues(row),page:line(row.page,100),bill:line(row.bill,100)},{...row,...receiptTerms(row,row.shrinkage_mode,true)}),import_key:/^[a-f0-9]{64}$/.test(row.import_key??'')?row.import_key:null};
  });
  const closed=new Set(),issueModes=new Map();
  for (const row of book.entries) {
    if (!row.issued_entry_id) {
      if (row.settles_issue) fail('The backup contains a final receipt without an issued challan.');
      continue;
    }
    const issued=byId(book.entries,row.issued_entry_id);
    if (row.direction!=='in'||issued?.direction!=='out'||issued.account_id!==row.account_id||!['lot','fixed'].includes(row.shrinkage_mode)) fail('The backup contains an invalid challan link.');
    if (issueModes.has(issued.id) && issueModes.get(issued.id)!==row.shrinkage_mode) fail('The backup contains inconsistent shrinkage methods.');
    issueModes.set(issued.id,row.shrinkage_mode);
    if (row.settles_issue) {
      if (closed.has(issued.id)||qty(row.metres)<=0n) fail('The backup contains an invalid final receipt.');
      closed.add(issued.id);
    }
  }
  book.bills=data.bills.map(row=>{
    const bill=line(row.bill,100);
    if (!bill||!byId(book.workers,row.worker_id)||!['raw','fold100'].includes(row.basis)) fail('The backup contains an invalid process bill.');
    return {id:row.id,worker_id:Number(row.worker_id),bill,basis:row.basis,bill_date:dateValue(row.bill_date),billed_metres:decimal(quantity(row.billed_metres)),rate:decimal(quantity(row.rate)),invoice_amount:row.invoice_amount==null?null:decimal(quantity(row.invoice_amount))};
  });
  book.activity=data.activity.map(row=>{
    const time=new Date(row.utc_time);
    if (!Number.isFinite(time.valueOf())) fail('The backup contains an invalid activity date.');
    return {id:row.id,utc_time:time.toISOString(),actor:line(row.actor,240),action:line(row.action,120),summary:line(row.summary,400),details:row.details??{}};
  });
  audit(book,user,'Restored online backup',`${book.entries.length} transactions`,{workers:book.workers.length,accounts:book.accounts.length});
  return {workers:book.workers.length,accounts:book.accounts.length,entries:book.entries.length};
}

function downloadable(body,type,name) {
  return new Response(body,{headers:{...securityHeaders,'content-type':type,'content-disposition':`attachment; filename="${name}"`,'cache-control':'no-store'}});
}
function balancesCSV(book) {
  const data=snapshot(book);
  const csvText=value=>`"${String(/^[=+@-]/.test(String(value))?`'${value}`:value).replaceAll('"','""')}"`;
  const rows=data.accounts.map(a=>[csvText(byId(data.workers,a.worker_id).name),csvText(a.fabric),a.outward,a.inward,a.allowance,a.allowed,a.pending].join(','));
  return downloadable('\ufeffJob worker,Fabric quality,Outward fold 100,Inward fold 100,Allowance %,Allowance m,Greige balance (fold 100 m)\r\n'+rows.join('\r\n'),'text/csv; charset=utf-8','fabric-balances.csv');
}

async function jobWorkApi(request,env,url,person) {
  const db=env.DB;
  const user=await jobWorkUser(db,env,person);
  if (!user) fail(person.id?'This account has no Job Work access.':'Sign in to FABRIC-FLOW.',person.id?403:401);
  const action=url.pathname.slice('/api/'.length),method=request.method;
  if (!['GET','POST'].includes(method)) fail('Method unavailable.',405);
  const ownerOnly=new Set(['staff','activity','backup','worker','account','remove-entry','import','preview','process-bill','restore','restore-preview']);
  if (ownerOnly.has(action)&&!user.owner) fail('This action is available to the owner.',403);
  if (method==='POST' && request.headers.get('origin')!==url.origin) fail('Submit from the FABRIC-FLOW site.',403);
  if (action==='preview'&&method==='POST') return json(await previewWorkbook(request));
  if (action==='bulk-paste'&&method==='POST') return json(pasteRows(await readBody(request,400000)));
  const ledger=await loadLedger(db);
  const {book}=ledger;
  if (method==='GET') {
    if (action==='state') return json({...snapshot(book),user:{...user,id:user.owner?1:2},setup_required:false});
    if (action==='staff') return json({staff:book.staff});
    if (action==='activity') return json({activity:[...book.activity].sort((a,b)=>b.id-a.id).slice(0,250)});
    if (action==='process-bills') return json(processBills(book,url.searchParams.get('worker')));
    if (action==='backup') return downloadable(JSON.stringify({format:'fabric-job-work-ledger-v1',workers:book.workers,accounts:book.accounts,entries:book.entries,bills:book.bills,activity:book.activity},null,2),'application/json; charset=utf-8','fabric-job-work-backup.json');
    if (action==='balances.csv') return balancesCSV(book);
    if (action==='statement.xlsx') return downloadable(await statementWorkbook(book,url.searchParams.get('worker'),Number(url.searchParams.get('quality')),url.searchParams.get('from'),url.searchParams.get('to')),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','fabric-job-work-statement.xlsx');
    fail('Page unavailable.',404);
  }
  const data=await readBody(request,action.startsWith('restore')?16000000:action==='import'?3_000_000:400000);
  if (data.settles_issue===true&&!user.can_settle) fail('Your staff account cannot settle a challan.',403);
  if (action==='bulk-preview') {
    const {link,...review}=reviewBatch(book,data);
    return json(review);
  }
  let result;
  switch(action) {
    case 'worker': result=saveWorker(book,user,data);break;
    case 'account': result=saveAccount(book,user,data);break;
    case 'entry': result=saveEntry(book,user,data);break;
    case 'bulk-save': result=saveBatch(book,user,data);break;
    case 'import': result=await importStatements(book,user,data);break;
    case 'process-bill': result=saveBill(book,user,data);break;
    case 'staff': result=await saveStaffRole(db,ledger,user,data);break;
    case 'restore-preview': case 'restore': {
      const next=Object.fromEntries(kinds.map(k=>[k,[]]));
      result=migrateLocalLedger(next,user,data.payload);
      snapshot(next);
      if(action==='restore-preview')return json({...result,bills:next.bills.length,revision:ledger.revision});
      if(data.revision!==ledger.revision)fail('Ledger changed. Preview again.',409);
      ledger.book={...next,staff:book.staff};
      break;
    }
    case 'remove-entry': {
      const old=byId(book.entries,data.id);
      if (!old) fail('That transaction no longer exists.',404);
      if (book.entries.some(row=>row.issued_entry_id===old.id)) fail('This issued challan has linked receipts.');
      book.entries=book.entries.filter(row=>row.id!==old.id);
      audit(book,user,'Deleted transaction',old.challan,{before:old,after:null});result={};break;
    }
    default: fail('Page unavailable.',404);
  }
  await commitLedger(db,ledger);
  return json(result);
}
