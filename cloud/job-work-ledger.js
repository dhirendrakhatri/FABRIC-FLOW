const kinds = ['workers', 'accounts', 'entries', 'bills', 'staff', 'activity', 'batches'];
const SCALE = 10n ** 28n;
const fail = (message, status = 400) => { throw new ClientError(message, status); };
const clean = value => String(value ?? '').trim().replace(/\s+/g, ' ');
const key = value => clean(value).toLowerCase();
const same = (a, b) => key(a) === key(b);
const byId = (rows, id) => rows.find(row => row.id === Number(id));
const line = (value, max = 120) => {
  const result = clean(value);
  if (result.length > max) fail(`Keep the field within ${max} characters.`);
  return result;
};

function qty(value) {
  const [whole, fraction = ''] = String(value).replace(/^-/, '').split('.');
  return (String(value).startsWith('-') ? -1n : 1n) *
    (BigInt(whole || 0) * SCALE + BigInt(fraction.padEnd(28, '0').slice(0, 28) || 0));
}
function decimal(value) {
  const abs = value < 0n ? -value : value;
  const tail = String(abs % SCALE).padStart(28, '0').replace(/0+$/, '');
  return `${value < 0n ? '-' : ''}${abs / SCALE}${tail ? '.' + tail : ''}`;
}
function quantity(input, field = 'number') {
  const value = String(input ?? '').trim().replaceAll(',', '');
  if (!/^-?(?:\d{1,12}(?:\.\d{0,8})?|\.\d{1,8})$/.test(value) || Math.abs(Number(value)) > 1e9) fail(`Enter a valid ${field} with up to eight decimal places.`);
  return qty(value);
}
const mul = (a, b) => a * b / SCALE;
const fold100 = row => mul(qty(row.metres), qty(row.fold)) / 100n;
const sum = values => values.reduce((total, value) => total + value, 0n);

function dateValue(input, excel = false) {
  if (input instanceof Date) return input.toISOString().slice(0, 10);
  let day = clean(input);
  if (excel) {
    const parts = day.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/);
    if (parts) day = `${parts[3].length === 2 ? (Number(parts[3]) < 69 ? '20' : '19') + parts[3] : parts[3]}-${parts[2].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
  }
  const date = new Date(day);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== day) fail('Enter a valid transaction date.');
  return day;
}

function entryValues(data, excel = false) {
  if (!['out', 'in'].includes(data.direction)) fail('Choose inward or outward.');
  const inward = data.direction === 'in';
  const metres = quantity(data.metres, 'metres');
  const fold = quantity(data.fold, 'fold');
  if (metres === 0n || (!inward && metres < 0n) || fold <= 0n || fold > 1000n * SCALE) fail('Enter positive metres and a fold greater than 0 and up to 1,000. Use Receipt reversal for rejected goods.');
  return {direction: data.direction, day: dateValue(data.day, excel), challan: line(data.challan), metres: decimal(metres),
    fold: decimal(fold), lr: line(data.lr, 150), page: inward ? line(data.page, 100) : '', bill: inward ? line(data.bill, 100) : '',
    notes: line(data.notes, 400), design_number: inward ? line(data.design_number) : ''};
}

function findAccount(book, id, worker) {
  const account = byId(book.accounts, id);
  if (!account || (worker != null && account.worker_id !== Number(worker))) fail('Choose a fabric quality from this job worker.');
  return account;
}

function receiptTerms(data,mode,legacy=false) {
  const process = clean(data.fabric_process);
  if (!process && legacy && data.shortage_pct == null) return {};
  if (!process && legacy && data.shortage_pct === '') return {};
  if (!['PIGMENT','PROCION','DISCHARGE','BLOCH','PIGMENT GOLD','BATIK','DYED','TIE AND DYED','RFD','GRAIGE'].includes(process)) fail('Choose the process done on this fabric.');
  const rate = mode==='fixed' ? quantity(data.shortage_pct,'shortage percentage') : null;
  if (rate !== null && (rate<0n || rate>=100n*SCALE)) fail('Enter shortage from 0% to below 100%.');
  return {fabric_process:process,shortage_pct:rate===null?null:decimal(rate)};
}

function outwardLink(book,data,previous) {
  const mode=data.shrinkage_mode;
  if (!['fixed','lot'].includes(mode)) fail('Choose the return method on the outward challan.');
  if (previous && book.entries.some(r=>r.issued_entry_id===previous.id && r.shrinkage_mode!==mode)) fail('Keep the method of linked receipts.');
  return {shrinkage_mode:mode};
}

function receiptLink(book, account, data, previous, reversal) {
  if (!data.issued_entry_id) {
    if (data.shrinkage_mode==='fixed') {
      if (data.settles_issue) fail('Only lots can be settled by challan.');
      const legacy=previous?.direction==='in' && !previous.issued_entry_id;
      if (!legacy && !snapshot(book).issues.some(i=>i.account_id===account.id && i.mode==='fixed' && !i.final_receipt_id && i.id!==previous?.id)) fail('Record a fixed-shrinkage outward issue first.');
      return {...receiptTerms(data,'fixed',legacy && !previous.fabric_process),issued_entry_id:null,shrinkage_mode:'fixed',settles_issue:false};
    }
    fail('Select the issued challan this fabric was received against.');
  }
  const issue = byId(book.entries, data.issued_entry_id);
  const mode = data.shrinkage_mode;
  if (!issue || issue.direction !== 'out' || !issue.challan || issue.account_id !== account.id || issue.id === previous?.id) fail('Choose an issued challan from this fabric quality.');
  if (!['fixed', 'lot'].includes(mode)) fail('Choose Lot-to-lot or Fixed shrinkage.');
  const receipts = book.entries.filter(row => row.issued_entry_id === issue.id && row.id !== previous?.id);
  const prior = previous?.issued_entry_id===issue.id;
  const declared = issue.shrinkage_mode || receipts[0]?.shrinkage_mode || (prior && previous.shrinkage_mode);
  if (declared!==mode || (mode==='fixed' && !prior)) fail('Select a matching lot-to-lot issue.');
  if (receipts.some(row => row.shrinkage_mode !== mode)) fail('Use the same shrinkage method as earlier receipts on this challan.');
  const closed = receipts.some(row => row.settles_issue);
  if (closed && previous?.issued_entry_id !== issue.id) fail('This challan is settled. The owner can reopen it.');
  const settles = data.settles_issue === true;
  if (settles && (closed || reversal)) fail('Only one positive final receipt can settle a challan.');
  return {...receiptTerms(data,mode,previous?.direction==="in" && !previous.fabric_process),issued_entry_id:issue.id, shrinkage_mode:mode, settles_issue:settles, issue, receipts, closed};
}

function issueAmounts(issued, received, mode, rate, closed, receipts=[]) {
  let allowed = 0n;
  if (mode==='fixed') {
    allowed=sum(receipts.map(row=>{
      const pct=qty(row.shortage_pct ?? rate);
      return pct<100n*SCALE ? fold100(row)*pct/(100n*SCALE-pct) : 0n;
    }));
  }
  const difference = issued - received;
  const balance = difference - allowed;
  return {issued, received, allowed, difference, difference_pct: issued ? difference * 100n * SCALE / issued : 0n,
    balance: closed ? 0n : balance, settlement_adjustment: closed ? balance : 0n};
}
const strings = amounts => Object.fromEntries(Object.entries(amounts).map(([name, value]) => [name, decimal(value)]));

function invoiceNumbers(entries, accounts) {
  const owner = new Map(accounts.map(account => [account.id, account.worker_id]));
  const groups = new Map();
  for (const entry of entries) {
    if (entry.direction !== 'in' || Number(entry.metres) < 0 || ['', '0'].includes(entry.challan) || !entry.bill) continue;
    const workerId = owner.get(entry.account_id);
    const identifier = `${workerId}:${key(entry.challan)}`;
    if (!groups.has(identifier)) groups.set(identifier, {worker_id:workerId, challan:entry.challan, bills:new Map(), account_ids:new Set()});
    const group = groups.get(identifier);
    if (!group.bills.has(key(entry.bill))) group.bills.set(key(entry.bill), entry.bill);
    group.account_ids.add(entry.account_id);
  }
  return [...groups.values()].map(group => ({...group, bills:[...group.bills.values()].sort(), account_ids:[...group.account_ids].sort((a,b)=>a-b)}));
}

function snapshot(book, {before, through} = {}) {
  const workers = [...book.workers].sort((a,b)=>a.name.localeCompare(b.name));
  const accounts = [...book.accounts].sort((a,b)=>a.fabric.localeCompare(b.fabric));
  const entries = book.entries.filter(row => (!before || row.day < before) && (!through || row.day <= through))
    .sort((a,b)=>b.day.localeCompare(a.day) || b.id-a.id).map(({import_key, ...row}) => ({...row, converted:decimal(fold100(row))}));
  const totals = new Map(accounts.map(account => [account.id, {outward:0n,inward:0n,allowed:0n,settlement_adjustment:0n,unlinked_inward:0n}]));
  const rates = new Map(accounts.map(account => [account.id, account.allowance]));
  const receipts = new Map();
  const issues = [];
  for (const row of entries) {
    if (row.direction === 'out') continue;
    const total = totals.get(row.account_id);
    total.inward += qty(row.converted);
    if (row.issued_entry_id) {
      if (!receipts.has(row.issued_entry_id)) receipts.set(row.issued_entry_id, []);
      receipts.get(row.issued_entry_id).push(row);
    } else {
      total.unlinked_inward += qty(row.converted);
      const pct = qty(row.shortage_pct ?? rates.get(row.account_id));
      if (pct < 100n*SCALE) total.allowed += qty(row.converted)*pct/(100n*SCALE-pct);
    }
  }
  for (const row of entries) {
    if (row.direction !== 'out') continue;
    const matched = receipts.get(row.id) ?? [];
    const final = matched.find(entry => entry.settles_issue)?.id ?? null;
    const mode = row.shrinkage_mode || matched[0]?.shrinkage_mode || 'fixed';
    const amounts = issueAmounts(qty(row.converted), sum(matched.map(entry=>qty(entry.converted))), mode, rates.get(row.account_id), Boolean(final),matched);
    const total = totals.get(row.account_id);
    total.outward += amounts.issued;
    total.allowed += amounts.allowed;
    total.settlement_adjustment += amounts.settlement_adjustment;
    issues.push({id:row.id, account_id:row.account_id, challan:row.challan, day:row.day, mode, final_receipt_id:final,
      receipt_count:matched.length, ...strings(amounts)});
  }
  return {workers, entries, issues, invoices:invoiceNumbers(entries, accounts), accounts:accounts.map(account => {
    const amounts = totals.get(account.id);
    return {...account, ...strings({...amounts, pending:amounts.outward-amounts.inward-amounts.allowed-amounts.settlement_adjustment})};
  })};
}

async function loadLedger(db) {
  const [version, rows] = await db.batch([db.prepare('SELECT revision FROM job_work_revision WHERE id=1'), db.prepare('SELECT kind, id, details FROM job_work_records')]);
  const original = new Map(rows.results.map(row => [`${row.kind}:${row.id}`, row.details]));
  const book = Object.fromEntries(kinds.map(kind => [kind, []]));
  for (const row of rows.results) book[row.kind].push(JSON.parse(row.details));
  return {book, original, revision:version.results[0].revision};
}

async function commitLedger(db, {book, original, revision,extra=[]}) {
  const changes = [db.prepare('UPDATE job_work_revision SET revision=CASE WHEN revision=? THEN revision+1 ELSE -1 END WHERE id=1').bind(revision)];
  const retained = new Set();
  for (const kind of kinds) for (const record of book[kind]) {
    const id = String(record.id);
    const k = `${kind}:${id}`;
    const data = JSON.stringify(record);
    retained.add(k);
    if (original.get(k) !== data) changes.push(db.prepare(`INSERT INTO job_work_records(kind,id,details) VALUES(?,?,?)
        ON CONFLICT(kind,id) DO UPDATE SET details=excluded.details`).bind(kind,id,data));
  }
  for (const k of original.keys()) if (!retained.has(k)) {
    const pos = k.indexOf(':');
    changes.push(db.prepare('DELETE FROM job_work_records WHERE kind=? AND id=?').bind(k.slice(0,pos), k.slice(pos+1)));
  }
  changes.push(...extra);
  if (changes.length === 1) return;
  if(changes.length>40){
    const rows=kinds.flatMap(kind=>book[kind].map(record=>[kind,String(record.id),JSON.stringify(record)]));
    changes.splice(1,changes.length-1,db.prepare('DELETE FROM job_work_records'));
    let chunk=[],size=0;
    function flush(){
      if(chunk.length)changes.push(db.prepare("INSERT INTO job_work_records SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]') FROM json_each(?)").bind(JSON.stringify(chunk)));
      chunk=[];size=0;
    }
    for(const row of rows){const n=JSON.stringify(row).length;if(size+n>450000)flush();chunk.push(row);size+=n;}
    flush();changes.push(...extra);
  }
  try { await db.batch(changes); }
  catch (error) {
    if (/CHECK constraint failed.*revision/i.test(error.message)) fail('The ledger changed while you were saving. Reload and try again.', 409);
    throw error;
  }
}

function allocateId(book, kind) {
  return Math.max(0, ...book[kind].map(row => Number(row.id))) + 1;
}

function audit(book, user, action, summary, details) {
  book.activity.push({id:allocateId(book,'activity'), utc_time:new Date().toISOString(),
    actor:user.email, action, summary, details});
}

function withLink(values, link) {
  return {...values, fabric_process:link?.fabric_process??null, shortage_pct:link?.shortage_pct??null, issued_entry_id:link?.issued_entry_id ?? null, shrinkage_mode:link?.shrinkage_mode ?? null,
    settles_issue:Boolean(link?.settles_issue)};
}

function saveEntry(book, user, data) {
  const previous = data.id ? byId(book.entries,data.id) : null;
  if (data.id && !previous) fail('That transaction no longer exists.',404);
  const account = findAccount(book,previous?.account_id ?? data.account_id);
  if (previous && !user.owner) {
    if (!user.can_edit) fail('This staff account can add entries only.',403);
    if (book.entries.some(row=>row.settles_issue && row.issued_entry_id === (previous.issued_entry_id || previous.id))) fail('Only the owner can edit settled challans.',403);
  }
  const values = entryValues(data);
  if (!previous && !values.challan) fail('Enter the challan number.');
  if (previous && (values.direction !== 'out' || !values.challan) && book.entries.some(row=>row.issued_entry_id === previous.id)) fail('The issued challan has linked receipts. Keep its outward movement and challan number.');
  const link = values.direction === 'in' ? receiptLink(book,account,data,previous,qty(values.metres)<0n) : outwardLink(book,data,previous);
  const after = {id:previous?.id ?? allocateId(book,'entries'), account_id:account.id, ...withLink(values,link), import_key:previous?.import_key ?? null};
  if (previous) book.entries[book.entries.indexOf(previous)] = after;
  else book.entries.push(after);
  audit(book,user,previous ? 'Edited transaction' : 'Added transaction',`${account.fabric} · ${after.challan}`,{before:previous,after});
  return {id:after.id};
}

const outwardFields = ['day','challan','metres','fold'];
const inwardFields = ['day','challan','design_number','metres','fold','page','bill'];
const headersFor = {day:['date','day'],challan:['challan','challanno','challannumber','ch','chno'],design_number:['design','designno','designnumber'],
  metres:['metres','meters','mtr','mtrs','greymtr'],fold:['fold','actualfold','lfold'],page:['page','pageno','pagenumber','registerpage','registerpagenumber'],
  bill:['bill','billno','billnumber','processbill','processbillnumber','invoice','invoicenumber']};
const movementFields = movement => {
  if (!['out','in','reversal'].includes(movement)) fail('Choose a movement first.');
  return movement === 'out' ? outwardFields : inwardFields;
};

function pasteRows({text,movement}) {
  const fields = movementFields(movement);
  if (typeof text !== 'string' || text.length > 200000) fail('Paste up to 200 rows at a time.');
  const rows = [];
  let row = [], field = '', quoted = false;
  const source = text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n') + '\n';
  for (let i=0;i<source.length;i++) {
    const ch = source[i];
    if (quoted && ch === '"') {
      if (source[i+1] === '"') {field += '"'; i++;}
      else quoted = false;
    } else if (quoted) field += ch;
    else if (ch === '"' && !field) quoted = true;
    else if (ch === '\t' || ch === '\n') {
      row.push(field); field = '';
      if (ch === '\n') {rows.push(row); row = [];}
    } else field += ch;
  }
  if (quoted) fail('A pasted cell has an unfinished quotation. Copy the cells again from Excel.');
  while (rows.length && !rows.at(-1).some(clean)) rows.pop();
  if (rows[0]?.length >= (movement === 'out' ? 4 : 5) && rows[0].length <= fields.length
      && rows[0].every((cell,i)=>headersFor[fields[i]].includes(key(cell).replace(/[^a-z0-9]/g,'')))) rows.shift();
  if (!rows.length || rows.length > 200) fail('Paste 1–200 rows at a time.');
  if (rows.some(item=>item.length>fields.length)) fail('Copy only the columns shown for this movement.');
  return {rows:rows.map(item=>fields.map((_,i)=>item[i] ?? ''))};
}

function reviewBatch(book,data) {
  const account = findAccount(book,data.account_id,data.worker_id);
  const fields = movementFields(data.movement);
  const link = data.movement === 'out' ? outwardLink(book,data) : receiptLink(book,account,data,null,data.movement==='reversal');
  if (!Array.isArray(data.rows) || data.rows.length > 200) fail('Enter up to 200 rows per batch.');
  const rows = [], errors = [];
  for (const [i,row] of data.rows.entries()) {
    if (!Array.isArray(row) || row.length !== fields.length) fail('The grid does not match the selected movement.');
    if (!row.some(clean)) continue;
    try {
      const dataRow = Object.fromEntries(fields.map((field,column)=>[field,row[column]]));
      if (!clean(dataRow.challan)) fail('Enter a challan number.');
      const inputMetres = quantity(dataRow.metres,'metres');
      if (inputMetres <= 0n) fail('Enter positive metres and choose Receipt reversal for rejected goods.');
      const values = entryValues({...dataRow, direction:data.movement === 'out' ? 'out' : 'in',
        metres:decimal(data.movement === 'reversal' ? -inputMetres : inputMetres)},true);
      rows.push({...values,row:i+2,converted:decimal(fold100(values))});
    } catch (error) {
      if (!(error instanceof ClientError)) throw error;
      errors.push({row:i+2,message:error.message});
    }
  }
  if (!rows.length && !errors.length) fail('Enter at least one transaction in the grid.');
  const settled = Boolean(link?.closed || (link?.settles_issue && !errors.length));
  const issue = link?.issue ? {challan:link.issue.challan,mode:link.shrinkage_mode,settled,
    ...strings(issueAmounts(fold100(link.issue),sum(link.receipts.map(fold100))+sum(rows.map(fold100)),link.shrinkage_mode,account.allowance,settled,[...link.receipts,...rows.map(r=>({...r,shortage_pct:link.shortage_pct}))]))} : null;
  const checked = new Set(rows.filter(row=>row.direction==='in' && row.bill).map(row=>key(row.challan)));
  const invoices = checked.size ? invoiceNumbers([...book.entries,...rows.map(row=>({...row,account_id:account.id}))],book.accounts)
    .filter(item=>item.worker_id===account.worker_id && checked.has(key(item.challan)) && item.bills.length>1) : [];
  return {rows,errors,issue,invoices,link};
}

function saveBatch(book,user,data) {
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(data.batch_id || '')) fail('Review the batch again before saving.');
  const values = [data.worker_id,data.account_id,data.movement,data.issued_entry_id,data.shrinkage_mode,data.settles_issue,data.rows,data.fabric_process,data.shortage_pct];
  const id = data.batch_id.toLowerCase();
  const fingerprint = JSON.stringify(values);
  const prior = book.batches.find(row=>row.id===id);
  if (prior) {
    if (prior.fingerprint !== fingerprint) fail('That batch was already saved with different values.',409);
    return {saved:prior.saved,already_saved:true};
  }
  const result = reviewBatch(book,data);
  if (result.errors.length) fail('Fix the flagged rows before saving.');
  const first = allocateId(book,'entries');
  const account = findAccount(book,data.account_id,data.worker_id);
  result.rows.forEach(({row,converted,...entry},i)=>book.entries.push({id:first+i,account_id:account.id,
    ...withLink(entry,{...result.link,settles_issue:result.link?.settles_issue && i===result.rows.length-1}),import_key:null}));
  book.batches.push({id,fingerprint,saved:result.rows.length});
  audit(book,user,'Saved bulk entry',`${account.fabric} · ${result.rows.length} transactions`,data);
  return {saved:result.rows.length,already_saved:false};
}

function saveWorker(book,user,data) {
  const name = line(data.name);
  if (!name || book.workers.some(row=>row.id!==Number(data.id) && same(row.name,name))) fail('Enter a unique job worker name.');
  const worker = data.id ? byId(book.workers,data.id) : {id:allocateId(book,'workers')};
  if (!worker) fail('Choose an existing job worker.');
  worker.name = name;
  if (!data.id) book.workers.push(worker);
  audit(book,user,'Saved job worker',name,{});
  return {id:worker.id};
}

function saveAccount(book,user,data) {
  const rate = quantity(data.allowance,'allowance');
  if (rate < 0n || rate > 100n*SCALE) fail('Enter an allowance between 0% and 100%.');
  const account = data.id ? byId(book.accounts,data.id) : {id:allocateId(book,'accounts'),worker_id:Number(data.worker_id)};
  if (!account || !byId(book.workers,account.worker_id)) fail('Choose a job worker.');
  const fabric = line(data.fabric);
  if (!fabric || book.accounts.some(row=>row.worker_id===account.worker_id && row.id!==account.id && same(row.fabric,fabric))) fail('Enter a unique fabric quality for this worker.');
  Object.assign(account,{fabric,allowance:decimal(rate)});
  if (!data.id) book.accounts.push(account);
  if (user) audit(book,user,'Saved fabric quality',fabric,{});
  return {id:account.id};
}

async function importStatements(book,user,data) {
  if (!byId(book.workers,data.worker_id) || !Array.isArray(data.sections) || !data.sections.length) fail('Choose a job worker and worksheet.');
  let added=0,skipped=0;
  const encoder=new TextEncoder();
  for (const section of data.sections) {
    let account = book.accounts.find(row=>row.worker_id===Number(data.worker_id) && same(row.fabric,section.fabric));
    if (!account) account = byId(book.accounts,saveAccount(book,null,{...section,worker_id:data.worker_id}).id);
    if (qty(account.allowance)!==quantity(section.allowance,'allowance')) fail(`${account.fabric} already uses a different shortage allowance.`);
    if (!Array.isArray(section.entries)) fail('The workbook has invalid entries.');
    const seen=new Map();
    const keys=new Set(book.entries.filter(row=>row.account_id===account.id && row.import_key).map(row=>row.import_key));
    for (const entry of section.entries) {
      const values=entryValues(entry);
      // Match the local tracker's original import fingerprints.
      const base='['+Object.entries(values).filter(([name])=>name!=='design_number').map(([,value])=>JSON.stringify(value)).join(', ')+']';
      const count=(seen.get(base)??0)+1;
      seen.set(base,count);
      const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(`${count}:${base}`)));
      const import_key=Array.from(hash,byte=>byte.toString(16).padStart(2,'0')).join('');
      if (keys.has(import_key)) {skipped++;continue;}
      book.entries.push({id:allocateId(book,'entries'),account_id:account.id,...withLink(values),import_key});
      keys.add(import_key);added++;
    }
  }
  audit(book,user,'Imported workbook',`${added} transactions`,{sections:data.sections.map(item=>item.fabric),added,skipped});
  return {added,skipped};
}

function processBills(book,id) {
  const worker = byId(book.workers,id);
  if (!worker) fail('Choose a job worker.');
  const accountIds = new Set(book.accounts.filter(account=>account.worker_id===worker.id).map(account=>account.id));
  const receipts=book.entries.filter(entry=>accountIds.has(entry.account_id) && entry.direction==='in' && qty(entry.metres)>0n);
  const bills=book.bills.filter(bill=>bill.worker_id===worker.id).sort((a,b)=>b.bill_date.localeCompare(a.bill_date)||b.id-a.id);
  const registered=new Set(bills.map(bill=>key(bill.bill)));
  const records=bills.map(bill=>{
    const linked=receipts.filter(entry=>same(entry.bill,bill.bill));
    const received=sum(linked.map(entry=>bill.basis==='fold100'?fold100(entry):qty(entry.metres)));
    const expected=mul(qty(bill.billed_metres),qty(bill.rate));
    return {...bill,challans:[...new Set(linked.map(entry=>entry.challan).filter(Boolean))].sort(),received_metres:decimal(received),
      expected_amount:decimal(expected),metre_difference:decimal(qty(bill.billed_metres)-received),
      amount_difference:bill.invoice_amount==null?null:decimal(qty(bill.invoice_amount)-expected)};
  });
  return {records,pending:receipts.filter(entry=>!entry.bill).map(entry=>({...entry,converted:decimal(fold100(entry))})),
    unregistered:[...new Set(receipts.filter(entry=>entry.bill&&!registered.has(key(entry.bill))).map(entry=>entry.bill))].sort()};
}

function saveBill(book,user,data) {
  const worker=byId(book.workers,data.worker_id), bill=line(data.bill,100);
  if (!worker || !bill || !['raw','fold100'].includes(data.basis)) fail('Choose a worker, process bill number and measurement basis.');
  const existing=book.bills.find(row=>row.worker_id===worker.id && same(row.bill,bill));
  if (data.id ? existing?.id!==Number(data.id) : Boolean(existing)) fail('That process bill number is already registered or unavailable.');
  const billed=quantity(data.billed_metres,'billed metres'), rate=quantity(data.rate,'rate');
  const amount=clean(data.invoice_amount)===''?null:quantity(data.invoice_amount,'amount');
  if (billed<=0n || rate<0n || (amount!==null && amount<0n)) fail('Enter positive billed metres and a non-negative rate and amount.');
  if (!Array.isArray(data.challans) || data.challans.length>500) fail('Choose up to 500 inward challans.');
  const selected=new Set(data.challans.map(key));
  const accounts=new Set(book.accounts.filter(row=>row.worker_id===worker.id).map(row=>row.id));
  const matched=book.entries.filter(row=>accounts.has(row.account_id)&&row.direction==='in'&&qty(row.metres)>0n&&selected.has(key(row.challan)));
  if ([...selected].some(challan=>!matched.some(row=>key(row.challan)===challan))) fail('Choose existing inward challans for this worker.');
  const conflict=matched.find(row=>row.bill&&!same(row.bill,bill));
  if (conflict) fail(`Inward challan ${conflict.challan} already has a different process bill.`);
  const record={id:existing?.id??allocateId(book,'bills'),worker_id:worker.id,bill,bill_date:dateValue(data.bill_date),basis:data.basis,
    billed_metres:decimal(billed),rate:decimal(rate),invoice_amount:amount===null?null:decimal(amount)};
  if (existing) Object.assign(existing,record); else book.bills.push(record);
  for (const entry of matched) entry.bill=bill;
  audit(book,user,'Saved process bill',bill,{change:data,result:{id:record.id,linked:matched.length}});
  return {id:record.id,linked:matched.length};
}
