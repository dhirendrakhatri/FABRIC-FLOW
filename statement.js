// All balances come from the ledger snapshot. Issued challans can have old,
// unlinked receipts and must never be summed to estimate a worker's balance.
const paths = {
  overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  transactions:'M3 7h17l-4-4m5 14H4l4 4 M20 7l-4 4M4 17l4-4',
  challans:'M5 3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2z M9 9h6m-6 4h4',
  review:'M12 7v5m0 4h.01M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  bulk:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M3 9h18M3 15h18M9 9v12',
  staff:'M15 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M17 3.5a4 4 0 0 1 0 7.2m4 10.3v-2a4 4 0 0 0-3-3.8',
  activity:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2',
  backup:'M20 6c0 4-16 4-16 0s16-4 16 0zm0 0v12c0 4-16 4-16 0V6m16 6c0 4-16 4-16 0',
  plus:'M12 5v14M5 12h14', close:'M6 6l12 12M6 18 18 6',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
  next:'M9 6l6 6-6 6', down:'M6 9l6 6 6-6', link:'M6 18 18 6M7 6h11v11',
  download:'M12 3v12m5-5-5 5-5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  upload:'M12 15V3m5 5-5-5-5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  menu:'M4 3h16q2 0 2 2v14q0 2-2 2H4q-2 0-2-2V5q0-2 2-2M9 3v18',
  refresh:'M20 10a8 8 0 0 0-14-4l-3 4m0-6v6h6m-5 4a8 8 0 0 0 14 4l3-4m0 6v-6h-6',
  signout:'M10 4H5q-2 0-2 2v12q0 2 2 2h5m-1-8h12m-5-5 5 5-5 5',
  out:'M5 18 18 5M6 5h12v12', in:'M19 6 6 19M6 7v12h12',
  layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  sort:'M8 4v16M4 8l4-4 4 4m4-4v16m-4-4 4 4 4-4',
  edit:'M4 16 16 4a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4',
  calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 11h18',
  filter:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0'
};
const icon = name => `<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
const tool = (action, symbol, title, id = '') => `<button class="icon-button" type="button" data-action="${action}" data-id="${id}" aria-label="${escape(title)}" title="${escape(title)}">${icon(symbol)}</button>`;
const workerName = id => state.workers.find(w => w.id === id)?.name || '';
const initials = label => escape(label.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(s => s[0]).join('').toUpperCase());
const avatar = (name, id) => `<span class="avatar tint-${id % 6}" aria-hidden="true">${initials(name)}</span>`;
const fmtDate = day => new Date(day + 'T00:00:00').toLocaleDateString('en-GB', {day:'numeric',month:'short',year:'numeric'});
const qty = n => `${metres(n)} <small>m</small>`;
const countText = (n, word, plural = word + 's') => `${n} ${n === 1 ? word : plural}`;
const totals = accounts => ({
  outward: total(accounts,'outward'), inward: total(accounts,'inward'),
  allowed: total(accounts,'allowed'), adjustment: total(accounts,'settlement_adjustment'),
  due: accounts.reduce((n,a) => n + Math.max(0,pending(a.pending)),0),
  extra: accounts.reduce((n,a) => n + Math.max(0,-pending(a.pending)),0)
});
let page = 'overview', chartRange = 0, chartMode = 'cumulative';
let sortKey = 'due', sortDesc = true, balanceSearch = '', balanceFilter = '';
const cleanFilters = () => ({worker:0,from:'',to:'',check:'',status:''});
let filters = cleanFilters();
let workers, accountsById, issuesById, flagged, conflicts;
const labels = {overview:'Overview',transactions:'Transactions',challans:'Challans',review:'Needs review',qualities:'Fabric qualities',activity:'Activity history',staff:'Staff access',bills:'Process bills'};
const checks = {link:'Unlinked receipt',missing:'Missing outward challan',bill:'Missing bill number',conflict:'Multiple bills'};
const lower = v => String(v ?? '').trim().toLowerCase().replace(/\s+/g,' ');

function indexLedger() {
  accountsById = new Map(state.accounts.map(a => [a.id,a]));
  issuesById = new Map(state.issues.map(issue => [issue.id,issue]));
  conflicts = new Map(state.invoices.filter(i => i.bills.length > 1).map(i => [`${i.worker_id}/${lower(i.challan)}`, i.bills]));
  const counts = new Map();
  flagged = new Map();
  for (const e of state.entries) {
    const id = accountsById.get(e.account_id).worker_id;
    counts.set(id, (counts.get(id) || 0) + 1);
    const tags = [];
    if (e.direction === 'in') {
      if (!e.issued_entry_id && !e.shrinkage_mode) tags.push('link');
      if (Number(e.metres) > 0 && !e.bill) tags.push('bill');
      if (conflicts.has(`${id}/${lower(e.challan)}`)) tags.push('conflict');
    } else if (!e.challan) tags.push('missing');
    if (tags.length) flagged.set(e.id,tags);
  }
  workers = state.workers.map(w => {
    const accounts = state.accounts.filter(a => a.worker_id === w.id);
    const t = totals(accounts);
    const status = !counts.has(w.id) ? 'No entries' : t.due ? 'Pending' : t.extra ? 'Extra' : 'Cleared';
    return {...w, ...t, accounts, status};
  });
}

function renderWorkers() {
  const query = lower(workerSearch.value);
  const found = state.workers.filter(w => lower(w.name).includes(query));
  workerNav.innerHTML = found.map(w => `<button class="nav-button" data-action="open-worker" data-id="${w.id}" title="${escape(w.name)}" ${workerId === w.id ? 'aria-current="page"' : ''}>${avatar(w.name,w.id)}<span class="truncate">${escape(w.name)}</span></button>`).join('') ||
    `<span class="hint">${query ? 'No matching workers' : 'No job workers yet'}</span>`;
}

function movementMenu(worker=false) {
  const active = page==='transactions' && worker===Boolean(workerId);
  const id = worker ? 'worker-movements' : 'ledger-movements';
  const trigger = `<button class="${worker?'':'nav-button'}" data-action="toggle-transactions" aria-expanded="${active}" aria-controls="${id}" ${active?'aria-current="page"':''}>${worker?'':icon('transactions')}Transactions ${icon('down')}</button>`;
  const choices = `<div id="${id}" class="movement-options" ${active?'':'hidden'}>${['out','in'].map(k=>`<button class="nav-button" data-action="choose-direction" data-direction="${k}" ${active && direction===k?'aria-current="page"':''}>${icon(k)}${k==='out'?'Outward':'Inward'}</button>`).join('')}</div>`;
  return {trigger, choices};
}

function renderShell() {
  const nav = (key, symbol = key, badge = '') => `<button class="nav-button" data-action="${key}" ${page === key && !workerId ? 'aria-current="page"' : ''}>${icon(symbol)}${labels[key]}${badge ? `<span class="badge">${badge}</span>` : ''}</button>`;
  const {user} = state;
  const menu = movementMenu();
  document.querySelector('#workspace').innerHTML = `<div class="side-heading">Workspace</div>${nav('overview')}${menu.trigger}${menu.choices}${nav('challans')}${nav('review','review',flagged.size)}
    ${state.accounts.length ? `<a class="nav-button" href="${base}/bulk">${icon('bulk')}Bulk entry</a>` : ''}`;
  document.querySelector('#worker-tools').innerHTML = `${state.workers.length ? tool('find-worker','search','Find a job worker') : ''}${user.owner ? tool('worker','plus','Add job worker') : ''}`;
  renderWorkers();
  const person = user.label || user.username;
  const logout = base ? `<a class="icon-button" href="/signout-with-chatgpt?returnTo=%2Fjob-work" target="_top" aria-label="Sign out">${icon('signout')}</a>` : !state.setup_required ? tool('signout','signout','Sign out') : '';
  document.querySelector('#tracker-access').innerHTML = `
    ${user.owner ? `${nav('staff')}${nav('activity')}<a class="nav-button" href="${downloadPath}/backup">${icon('backup')}Download backup</a>
      ${!base ? '<button class="nav-button" data-action="restore">' + icon('backup') + 'Restore backup</button>' : ''}
      ${base ? `<a class="nav-button" href="/admin">${icon('link')}FABRIC-FLOW admin</a>` : ''}` : ''}
    <div class="profile">${avatar(person,0)}<div class="truncate" title="${escape(person)}">${escape(person)}<small>${user.owner ? 'Owner' : 'Staff'}</small></div>${logout}</div>`;
  document.querySelector('#toolbar').innerHTML = `${tool('toggle-nav','menu','Toggle menu')}
    <div class="crumb"><button data-action="overview">Job work</button>${icon('next')}<strong class="truncate">${workerId ? escape(workerName(workerId)) : labels[page]}</strong></div>
    <button class="global-search" data-action="search" aria-label="Search ledger">${icon('search')}<span>Search ledger…</span><kbd>Ctrl K</kbd></button>
    ${tool('refresh','refresh','Refresh ledger')}<button data-action="help" class="icon-button help" aria-label="How balances work" title="How balances work">?</button>`;
  document.title = `${workerId ? workerName(workerId) : page === 'overview' ? 'Fabric statement' : labels[page]} · FABRIC-FLOW`;
}

function actions() {
  const owner = state.user.owner;
  const accounts = state.accounts.filter(a => !workerId || a.worker_id === workerId);
  return `<div class="actions">
    ${owner && state.workers.length ? button(icon('upload')+'Import Excel','import') : ''}
    ${base && owner && !state.workers.length ? button(icon('upload')+'Import local ledger','migrate') : ''}
    ${accounts.length ? `${button(icon('download')+'Export','export')}${button(icon('plus')+'Add transaction','entry',{primary:true})}` :
      owner ? button(icon('plus')+(workerId ? 'Add quality' : 'Add job worker'), workerId ? 'account' : 'worker',{primary:true}) : ''}
    </div>`;
}
function exportDialog() {
  openDialog('Export ledger', `<div class="choices">
    <button data-action="report">${icon('bulk')}<span>Excel statement<small>One job worker · Choose fabric and dates</small></span>${icon('next')}</button>
    <a href="${downloadPath}/balances.csv" data-action="close">${icon('download')}<span>All balances · CSV<small>Every job worker and quality, all dates</small></span>${icon('next')}</a>
    </div>`);
}
function explainBalance() {
  const scope = scopeAccounts();
  const t = totals(scope);
  openDialog('How balances work', `<div class="explain"><p>Fold-100 metres = challan metres × actual fold ÷ 100. Each quality has its own balance.</p>
    ${[['Greige outward',t.outward],['Less net processed inward',t.inward],['Less shortage allowance',t.allowed],['Less settlement adjustments',t.adjustment],['Extra receipts kept separate',t.extra],['Pending greige',t.due]].map(([k,n])=>`<div>${k}<b>${qty(n)}</b></div>`).join('')}
    <p>For new fixed-rate returns, grey metres cleared = inward metres ÷ (1 − shortage % ÷ 100). Unreturned greige stays due in full. Older returns without a rate use the quality percentage. Lot-to-lot uses actual shrinkage on final receipt. Extras on one quality never reduce another quality’s pending metres.</p>
    <p>Totals use unrounded metres. Displayed amounts can differ by 0.01 m when added together.</p><p>Older unlinked receipts are already included in inward totals. Fixed returns are tracked by quality.</p></div>`);
}
function metrics(accounts, entries) {
  const t = totals(accounts);
  const outward = entries.filter(e => e.direction === 'out').length;
  const dueCount = new Set(accounts.filter(a => pending(a.pending) > 0).map(a => a.worker_id)).size;
  const item = (symbol,label,value,note,action) => `<button class="stat ${symbol}" data-action="${action}">
    <span class="stat-title"><i>${icon(symbol)}</i>${label}</span><strong>${value}</strong><span class="note">${note}</span></button>`;
  const pattern = `<svg aria-hidden="true" viewBox="0 0 280 140" preserveAspectRatio="none" class="threads">${Array.from({length:23},(_,i)=>`<path d="M${90+i*5} 150 Q${250-i*4} ${140-i*4} 300 ${10+i*4}"/>`).join('')}</svg>`;
  return `<div class="stats">
    ${item('clock','Pending greige',qty(t.due),pattern + (workerId ? (t.extra ? `${metres(t.extra)} m extra separately` : 'Fold 100 metres') : `Across ${countText(dueCount,'job worker')}`),'pending')}
    ${item('out','Greige outward',qty(t.outward),countText(outward,'outward entry','outward entries'),'outward')}
    ${item('in','Processed inward',qty(t.inward),countText(entries.length-outward,'inward entry','inward entries'),'inward')}
    ${workerId ? item('layers','Allowance',qty(t.allowed),'View balance calculation','help') : item('layers','Fabric qualities',accounts.length,`Across ${countText(workers.length,'job worker')}`,'qualities')}
    </div>`;
}

function showOverview() {
  const owner = state.user.owner;
  main.innerHTML = `<div class="top"><h1>Fabric statement</h1>${actions()}</div>
    ${state.entries.length ? `${metrics(state.accounts,state.entries)}
    <div class="insights">
      <section class="panel flow"><div class="section-head"><h2>Fabric movement</h2>
        <select id="chart-range" aria-label="Chart date range">${option(0,'All time',chartRange)}${option(6,'Last 6 months',chartRange)}${option(3,'Last 3 months',chartRange)}</select></div>
        <div class="chart-key"><span><i class="dot c0"></i>Outward</span><span><i class="dot mint"></i>Inward</span>
        <button data-action="chart-mode" title="Switch between running totals and period totals">${chartMode === 'cumulative' ? 'Cumulative' : 'Per period'} (m) ${icon('transactions')}</button></div>
        <div id="movement"></div>
      </section>
      <section class="panel split"><div class="section-head"><h2>Pending greige · Fold 100</h2>${tool('help','review','How balances work')}</div>${donut()}</section>
    </div>` : ''}
    ${workers.length ? `<section class="panel balances" id="balances">
      <div class="section-head"><h2>Job worker balances <span class="count">${workers.length}</span></h2>
      <div class="actions">${searchBox('balance-search','Worker or fabric',balanceSearch)}
        <select id="balance-status" aria-label="Filter by balance status">${option('','All statuses',balanceFilter)}${['Pending','Cleared','Extra','No entries'].map(s => option(s,s,balanceFilter)).join('')}</select>
        ${owner ? button(icon('plus')+'Add worker','worker') : ''}</div></div>
      <div id="balance-rows"></div>
    </section>` : `<section class="panel empty"><div class="empty-icon">${icon('layers')}</div><h2>${owner ? 'Add your first job worker' : 'No job workers yet'}</h2>
    <p>${owner ? 'Then import their Excel statement or add a fabric quality to record a dispatch.' : 'The owner can add workers and fabric qualities.'}</p></section>`}`;
  if (workers.length) renderBalances();
  if (state.entries.length) chartObserver.observe(document.querySelector('#movement'));
}
function searchBox(id, placeholder, value) {
  return `<label class="search-box">${icon('search')}<input id="${id}" type="search" placeholder="${placeholder}" aria-label="${placeholder}" value="${escape(value)}"></label>`;
}
const statusPill = status => `<span class="pill ${status.toLowerCase().replaceAll(' ','-')}">${status}</span>`;
const workerButton = w => `<button class="name-link" data-action="open-worker" data-id="${w.id}">${avatar(w.name,w.id)}<span>${escape(w.name)}</span></button>`;

function renderBalances() {
  const query = lower(balanceSearch);
  const list = workers.filter(w => (!balanceFilter || w.status === balanceFilter || (balanceFilter === 'Extra' && w.extra)) &&
    (!query || [w.name, ...w.accounts.map(a => a.fabric)].some(s => lower(s).includes(query))));
  list.sort((a,b) => (sortDesc ? -1 : 1) * (sortKey === 'name' ? a.name.localeCompare(b.name) : a[sortKey]-b[sortKey]));
  const heading = (key,title) => `<th ${key === sortKey ? `aria-sort="${sortDesc ? 'descending' : 'ascending'}"` : ''} class="${key === 'name' ? '' : 'numeric'}"><button data-action="sort" data-key="${key}">${title}${key === sortKey ? (sortDesc ? ' ↓' : ' ↑') : icon('sort')}</button></th>`;
  const rows = list.map(w => `<tr class="jump" data-action="open-worker" data-id="${w.id}">
    <td>${workerButton(w)}</td><td>${w.accounts.length === 1 ? escape(w.accounts[0].fabric) : countText(w.accounts.length,'quality','qualities')}</td>
    <td class="numeric" data-label="Outward">${metres(w.outward)}</td><td class="numeric" data-label="Inward">${metres(w.inward)}</td>
    <td class="numeric due" data-label="Greige due (m)">${metres(w.due)}${w.extra ? `<small>${metres(w.extra)} m extra</small>` : ''}</td>
    <td>${statusPill(w.status)}</td><td>${icon('next')}</td></tr>`).join('');
  document.querySelector('#balance-rows').innerHTML = rows ? `<div class="table-wrap"><table class="balance-table"><thead><tr>${heading('name','Job worker')}<th>Fabric quality</th>${heading('outward','Outward (m)')}${heading('inward','Inward (m)')}${heading('due','Greige due (m)')}<th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : noMatches();
}
function donut() {
  const rows = workers.filter(w => w.due).sort((a,b)=>b.due-a.due);
  const sum = total(rows,'due');
  if (!sum) return `<div class="empty"><div class="empty-icon">${icon('layers')}</div><h3>No pending fabric</h3><p>All quality balances are clear or in excess.</p></div>`;
  let offset = 0;
  const arcs = rows.map((w,i)=>{
    const share = w.due/sum*100;
    const length = rows.length === 1 ? share : share-Math.min(.65,share/8);
    const part = `<circle class="c${i%6}" data-action="open-worker" data-id="${w.id}" cx="80" cy="80" r="67" pathLength="100" stroke-dasharray="${length} ${100-length}" stroke-dashoffset="${-offset}"><title>${escape(w.name)} · ${metres(w.due)} m</title></circle>`;
    offset+=share;
    return part;
  }).join('');
  return `<div class="ring"><svg viewBox="0 0 160 160" role="img" aria-label="Pending share by worker">${arcs}</svg>
    <strong>${rows.length}</strong><span>${rows.length === 1 ? 'Job worker' : 'Job workers'}</span></div>
    <div class="shares">${rows.map((w,i)=>`<button data-action="open-worker" data-id="${w.id}" title="${escape(w.name)} · ${metres(w.due/sum*100)}%"><i class="dot c${i%6}"></i><span class="truncate">${escape(w.name)}</span><b>${qty(w.due)}</b></button>`).join('')}</div>`;
}

const chartObserver = new ResizeObserver(entries => {
  for (const {target,contentRect} of entries) if (target.isConnected && contentRect.width) drawChart(target,contentRect.width);
});
const monthNo = day => Number(day.slice(0,4))*12 + Number(day.slice(5,7))-1;
const monthDate = n => new Date(Math.floor(n/12),n%12,1);
function drawChart(node,width) {
  const first = monthNo(state.entries.at(-1).day), last = monthNo(state.entries[0].day);
  const end = chartRange ? monthNo(localDate()) : last;
  const start = chartRange ? end-chartRange+1 : first;
  const step = Math.max(1,Math.ceil((end-start+1)/12));
  const buckets = Array.from({length:Math.ceil((end-start+1)/step)},(_,i)=>{
    const begin = start+i*step, stop = Math.min(end,begin+step-1);
    const month = n => monthDate(n).toLocaleDateString('en-GB',{month:'short',year:'numeric'});
    return {begin,stop,out:0,in:0,label:month(begin)+(begin === stop ? '' : ` – ${month(stop)}`)};
  });
  for (const entry of state.entries) {
    const index = Math.floor((monthNo(entry.day)-start)/step);
    if (index >= 0 && index < buckets.length && monthNo(entry.day) <= end) buckets[index][entry.direction] += Number(entry.converted);
  }
  if (chartMode === 'cumulative') for (let i=1;i<buckets.length;i++) {
    for (const k of ['out','in']) buckets[i][k]+=buckets[i-1][k];
  }
  const data = buckets.flatMap(b=>[b.out,b.in]);
  const max = Math.max(0,...data), min = Math.min(0,...data);
  const rough = (max-min || 4)/4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const interval = [1,1.5,2,2.5,3,4,5,6,8,10].find(n=>n*magnitude >= rough)*magnitude;
  const low = Math.floor(min/interval), high = Math.max(low+1,Math.ceil(max/interval));
  const h=211, left=42, right=20, top=16, bottom=h-29;
  const x = i => left + (width-left-right)*(buckets.length === 1 ? .5 : i/(buckets.length-1));
  const y = v => bottom-(bottom-top)*(v/interval-low)/(high-low);
  const compact = new Intl.NumberFormat('en-US',{notation:'compact',maximumSignificantDigits:3});
  let grid='';
  for(let i=low;i<=high;i++){
    const pos=y(i*interval);
    grid+=`<path class="grid-line" d="M${left} ${pos}H${width-right}"/><text x="${left-10}" y="${pos+4}" text-anchor="end">${compact.format(i*interval)}</text>`;
  }
  const skip=Math.max(1,Math.ceil(buckets.length*43/(width-left)));
  const labels=buckets.map((b,i)=>i%skip===0 ? `<text x="${x(i)}" y="${h-4}" text-anchor="middle">${monthDate(b.begin).toLocaleDateString('en-GB',step > 1 ? {month:'short',year:'2-digit'} : {month:'short'})}</text>` : '').join('');
  const line = k => {
    let d = `M${x(0)} ${y(buckets[0][k])}`;
    buckets.slice(1).forEach((b,i) => {
      const middle=(x(i)+x(i+1))/2;
      d+=` C${middle} ${y(buckets[i][k])} ${middle} ${y(b[k])} ${x(i+1)} ${y(b[k])}`;
    });
    return `<g class="line-${k}"><defs><linearGradient id="fade-${k}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".16"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs>
      <path fill="url(#fade-${k})" d="${d} L${x(buckets.length-1)} ${y(0)} H${x(0)} Z"/>
      <path fill="none" stroke="currentColor" stroke-width="2.75" d="${d}"/>
      ${buckets.map((b,i)=>`<circle cx="${x(i)}" cy="${y(b[k])}" r="3.7" fill="currentColor" stroke="white" stroke-width="1.6"/>`).join('')}</g>`;
  };
  const hits=buckets.map((b,i)=>{
    const a=i ? (x(i)+x(i-1))/2 : left-6;
    const z=i===buckets.length-1 ? width : (x(i)+x(i+1))/2;
    const v = Math.max(1,Math.min(width-176,x(i)-87));
    return `<g class="chart-hit" data-point="${i}" tabindex="0" role="button" aria-label="${b.label}. Outward ${metres(b.out)} m, inward ${metres(b.in)} m. View included transactions.">
      <rect x="${a}" y="0" width="${z-a}" height="${h}" fill="transparent"/>
      <g class="tooltip"><path stroke="#959ab7" stroke-dasharray="3 3" d="M${x(i)} ${top}V${bottom}"/><rect x="${v}" y="43" width="175" height="82" rx="9" fill="#22273f"/>
      <text x="${v+12}" y="64">${b.label}</text><text x="${v+12}" y="87">Outward</text><text x="${v+163}" y="87" text-anchor="end">${metres(b.out)}</text>
      <text x="${v+12}" y="107">Inward</text><text x="${v+163}" y="107" text-anchor="end">${metres(b.in)}</text></g></g>`;
  }).join('');
  node.innerHTML=`<svg width="100%" height="${h}" viewBox="0 0 ${width} ${h}">${grid}${labels}${line('out')}${line('in')}${hits}</svg>`;
  const visit = event => {
    const point = event.target.closest('[data-point]');
    if (!point) return;
    const bucket = buckets[Number(point.dataset.point)];
    const day = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
    const to = monthDate(bucket.stop+1);
    to.setDate(0);
    go('transactions',0,{from:day(monthDate(chartMode === 'cumulative' ? start : bucket.begin)),to:day(to)});
  };
  node.onclick=visit;
  node.onkeydown=e=>{ if (['Enter',' '].includes(e.key)) { e.preventDefault(); visit(e); } };
}

function noMatches() {
  return `<div class="empty"><h3>No matching records</h3><p>Try a different search or clear the filters.</p>${button('Clear filters','clear')}</div>`;
}
function scopeAccounts() {
  return state.accounts.filter(a => (!workerId || a.worker_id === workerId) && (!filters.worker || a.worker_id === filters.worker) && (!accountId || a.id === accountId));
}
function matchEntry(e,query) {
  if (!query) return true;
  const a = accountsById.get(e.account_id);
  return [workerName(a.worker_id),a.fabric,e.day,e.challan,e.lr,e.notes,e.fabric_process,e.design_number,e.bill,e.page,issuesById.get(e.issued_entry_id)?.challan].some(s=>lower(s).includes(query));
}
function showList() {
  const worker = workers.find(w => w.id === workerId);
  const accounts = scopeAccounts();
  const qualities = state.accounts.filter(a => !(workerId || filters.worker) || a.worker_id === (workerId || filters.worker));
  const entries = state.entries.filter(e => accountsById.get(e.account_id).worker_id === workerId && (!accountId || accountId === e.account_id));
  const title = worker ? escape(worker.name) : labels[page];
  const menu = movementMenu(true);
  const nav = ['qualities','challans','review'];
  const canRead = !worker || worker.accounts.length;
  const qualityPicker = `<select id="quality-filter" aria-label="Filter by fabric quality">${option(0,'All fabric qualities',accountId)}${qualities.map(a=>option(a.id,`${a.fabric}${workerId || filters.worker ? '' : ' · '+workerName(a.worker_id)}`,accountId)).join('')}</select>`;
  const showDates = page !== 'qualities';
  const checkCounts = {};
  if (page === 'review') for (const e of (workerId ? entries : state.entries)) {
    for (const t of flagged.get(e.id) || []) checkCounts[t]=(checkCounts[t]||0)+1;
  }
  main.innerHTML = `
    <div class="top"><div><h1>${title}${worker && state.user.owner ? tool('worker','edit','Rename job worker',workerId) : ''}</h1></div>${actions()}</div>
    ${worker && canRead ? metrics(accounts,entries) : ''}
    ${worker && canRead ? `<div class="tabs">${menu.trigger}${nav.map(k=>`<button data-action="${k}" ${page === k ? 'aria-current="page"' : ''}>${labels[k]}</button>`).join('')}<button data-action="process-bills">Process bills</button><a href="${base}/bulk?worker=${workerId}&amp;quality=${accountId}">Bulk entry ${icon('link')}</a></div>${menu.choices}` : ''}
    ${canRead ? `<section class="panel register">
      <div class="section-head"><h2>${worker ? labels[page] : page === 'review' ? 'Review entries' : page === 'challans' ? 'Issued challans' : page === 'qualities' ? 'Quality balances' : 'Fabric movements'}</h2>
        <div class="actions">${worker && state.user.owner ? button(icon('plus')+'Add quality','account') : ''}${button('Clear filters','clear')}</div></div>
      ${page === 'review' ? '<p class="hint">Unlinked receipts already count toward inward metres. Check the process and shortage on older entries. A missing bill number may still be awaiting the invoice.</p>' : ''}
      ${page === 'challans' ? '<p class="hint">Fixed returns reduce the fabric quality balance. Only lot-to-lot challans show individual greige due at fold 100.</p>' : ''}
      <div class="controls">
        ${searchBox('entry-search',page === 'qualities' ? 'Worker or fabric' : 'Challan, process, design or bill',entrySearch)}
        ${worker ? '' : `<select id="worker-filter" aria-label="Filter by job worker">${option(0,'All job workers',filters.worker)}${workers.map(w=>option(w.id,w.name,filters.worker)).join('')}</select>`}
        ${qualityPicker}
        ${page==='transactions' ? `<select id="direction-filter" aria-label="Filter by movement">${option('','All movements',direction)}${option('out','Greige outward',direction)}${option('in','Processed inward',direction)}${option('reversal','Reversals only',direction)}</select>` : ''}
        ${page==='review' ? `<select id="check-filter" aria-label="Filter by issue">${option('','All checks',filters.check)}${Object.entries(checks).map(([k,v])=>option(k,`${v} (${checkCounts[k] || 0})`,filters.check)).join('')}</select>` : ''}
        ${page==='challans' ? `<select id="status-filter" aria-label="Filter by challan status">${option('','All statuses',filters.status)}${['Open','Settled','By quality','No linked receipts'].map(s=>option(s,s,filters.status)).join('')}</select>` : ''}
        ${showDates ? `<label>From<input id="from" type="date" value="${filters.from}"></label><label>To<input id="to" type="date" value="${filters.to}"></label>` : ''}
      </div><div id="transactions"></div>
    </section>` : '<div class="panel empty">Add a fabric quality or import an Excel statement to start the ledger.</div>'}`;
  if (canRead) renderTransactions();
  const tab = document.querySelector('.tabs [aria-current]');
  if (tab) tab.parentNode.scrollLeft = Math.max(0,tab.offsetLeft-tab.parentNode.offsetLeft-16);
}

const cell = (label,value,cls='') => `<td class="${cls}" data-label="${label}">${value}</td>`;
const labelFor = a => `<strong>${escape(a.fabric)}</strong>${workerId ? '' : `<small>${escape(workerName(a.worker_id))}</small>`}`;
function renderTransactions() {
  const target = document.querySelector('#transactions');
  if (!target) return;
  const query = lower(entrySearch);
  const accounts = scopeAccounts();
  const ids = new Set(accounts.map(a=>a.id));
  const inRange = e => ids.has(e.account_id) && (!filters.from || e.day >= filters.from) && (!filters.to || e.day <= filters.to);
  const list = (rows,header,makeRow,subtitle='') => {
    target.innerHTML = rows.length ? `<div class="result-count" role="status">${countText(rows.length,'record')}${subtitle}</div>
      <div class="table-wrap" tabindex="0"><table class="records"><thead><tr>${header.map(h=>`<th class="${h.endsWith('(m)') || h==='Fold' ? 'numeric' : ''}">${h}</th>`).join('')}</tr></thead>
      <tbody>${rows.slice(0,entryLimit).map(makeRow).join('')}</tbody></table></div>
      ${rows.length>entryLimit ? `<div class="controls">${button(`Show more (${rows.length-entryLimit} remaining)`,'more')}</div>` : ''}` :
      page==='review' && !flagged.size ? '<div class="empty"><h3>No entries need review</h3></div>' : noMatches();
  };
  if (filters.from && filters.to && filters.from > filters.to) {
    target.innerHTML='<p role="alert" class="form-error">The end date must be on or after the start date.</p>';
    return;
  }
  if (page==='qualities') {
    return list(accounts.filter(a=>[a.fabric,workerName(a.worker_id)].some(v=>lower(v).includes(query))),
      ['Fabric quality','Outward (m)','Inward (m)','Allowance','Greige balance (m)',''],a=>
      `<tr>${cell('Fabric',`<button class="name-link" data-action="show-quality" data-id="${a.id}"><span>${labelFor(a)}</span></button>`)}
      ${cell('Outward',metres(a.outward),'numeric')}${cell('Inward',metres(a.inward),'numeric')}
      ${cell('Allowance',`${escape(a.allowance)}%<small>${qty(a.allowed)}</small>`)}
      ${cell('Greige balance (m)',pending(a.pending) ? `<b>${qty(Math.abs(a.pending))}</b> ${a.pending > 0 ? 'pending' : 'extra'}` : statusPill('Cleared'))}
      ${cell('Actions',state.user.owner ? button('Edit','account',{id:a.id}) : '')}</tr>`);
  }
  if (page==='challans') {
    const status=i=>i.final_receipt_id ? 'Settled' : i.mode === 'fixed' ? 'By quality' : i.receipt_count ? 'Open' : 'No linked receipts';
    const matched = new Set(state.entries.filter(e=>inRange(e) && matchEntry(e,query)).map(e=>e.issued_entry_id || e.id));
    return list(state.issues.filter(i=>inRange(i) && matched.has(i.id) && (!filters.status || filters.status===status(i))),
      ['Issued challan','Fabric','Issued (m)','Linked (m)','Shrinkage','Greige due (m)','Status',''],i=>{
        const closed = !!i.final_receipt_id;
        const method = i.mode==='lot' ? 'Lot-to-lot' : i.mode==='fixed' ? 'Fixed' : '—';
        return `<tr>${cell('Challan',`<strong>${escape(i.challan || 'Missing')}</strong><small>${fmtDate(i.day)}</small>`)}
          ${cell('Fabric',labelFor(accountsById.get(i.account_id)))}
          ${cell('Issued',metres(i.issued),'numeric')}${cell('Linked',i.mode === 'fixed' && !i.receipt_count ? '—' : metres(i.received),'numeric')}
          ${cell('Shrinkage',`${method}${closed ? `<small>${qty(i.difference)} (${metres(i.difference_pct)}%)</small>` : ''}`)}
          ${cell('Greige due (m)',i.mode === 'fixed' ? '—' : metres(i.balance),'numeric')}${cell('Status',statusPill(status(i)))}
          ${cell('Action',closed ? (state.user.owner ? button('Edit final receipt','entry',{id:i.final_receipt_id}) : '') :
            i.challan ? button('Receive','receive',{id:i.id}) : (state.user.owner || state.user.can_edit ? button('Edit issue','entry',{id:i.id}) : ''))}</tr>`;
      });
  }
  const review = page==='review';
  const entries = state.entries.filter(e=>inRange(e) && (!direction || (direction==='reversal' ? +e.metres<0 : e.direction===direction)) &&
    (!review || (flagged.has(e.id) && (!filters.check || flagged.get(e.id).includes(filters.check)))) && matchEntry(e,query));
  const summary = ['out','in'].map(k=> {
    const rows = entries.filter(e=>e.direction===k);
    return rows.length ? ` · ${k==='out'?'Outward':'Net inward'} <b>${qty(total(rows,'converted'))}</b>` : '';
  }).join('');
  list(entries,['Date','Fabric','Movement','Challan','Original (m)','Fold','Fold 100 (m)',review?'Check':'Details',''],e=>{
    const issue = issuesById.get(e.issued_entry_id || e.id);
    const inward = e.direction==='in';
    const kind = +e.metres<0 ? 'Reversal' : inward ? 'Inward' : 'Outward';
    const canEdit = state.user.owner || (state.user.can_edit && !issue?.final_receipt_id);
    const details = [!inward && (issue?.mode === "lot" ? "Lot-to-lot" : "Fixed shrinkage"),inward && issue && `Issued ${issue.challan}`,e.settles_issue && 'Final receipt',inward && e.page && `Page ${e.page}`,inward && e.bill && `Bill ${e.bill}`,e.lr && `LR ${e.lr}`,e.notes].filter(Boolean).join(' · ');
    return `<tr>${cell('Date',fmtDate(e.day))}${cell('Fabric',labelFor(accountsById.get(e.account_id)))}
      ${cell('Movement',statusPill(kind)+(e.fabric_process ? `<small>${escape(e.fabric_process)}${e.shortage_pct != null ? ` · ${escape(e.shortage_pct)}%` : e.shrinkage_mode==='lot' ? ' · Lot-to-lot' : ''}</small>` : ''))}${cell('Challan',`${escape(e.challan || '—')}${inward && e.design_number ? `<small>Design ${escape(e.design_number)}</small>` : ''}`)}
      ${cell('Original',metres(e.metres),'numeric')}${cell('Fold',escape(e.fold),'numeric')}${cell('Fold 100',`<b>${metres(e.converted)}</b>`,'numeric')}
      ${cell(review ? 'Check' : 'Details',review ? flagged.get(e.id).map(t=>t==='conflict' ? `Multiple bills (${escape(conflicts.get(`${accountsById.get(e.account_id).worker_id}/${lower(e.challan)}`).join(', '))})` : checks[t]).join(' · ') : escape(details || '—'),'details')}
      ${cell('Action',canEdit ? button('Edit','entry',{id:e.id}) : '')}</tr>`;
  },summary);
}

function searchDialog() {
  openDialog('Search ledger',`${searchBox('quick-search','Worker, fabric, challan, design or bill','')}<div id="results" class="choices"></div>`);
  const input = document.querySelector('#quick-search');
  const find = () => {
    const q = lower(input.value);
    const found = state.workers.filter(w=>lower(w.name).includes(q)).slice(0,5);
    const fabrics = state.accounts.filter(a=>lower(a.fabric).includes(q)).slice(0,5);
    const entries = state.entries.filter(e=>matchEntry(e,q)).slice(0,8);
    const row = (action,id,title,note,mark) => `<button data-action="${action}" data-id="${id}">${icon(mark)}<span>${escape(title)}<small>${escape(note)}</small></span>${icon('next')}</button>`;
    document.querySelector('#results').innerHTML = found.map(w=>row('open-worker',w.id,w.name,'Job worker','staff')).join('') +
      fabrics.map(a=>row('show-quality',a.id,a.fabric,workerName(a.worker_id),'layers')).join('') +
      entries.map(e=>row('find-entry',e.id,`${e.direction==='out'?'Outward':e.metres<0?'Reversal':'Inward'} · ${e.challan || 'No challan'} · ${metres(e.converted)} m`,`${workerName(accountsById.get(e.account_id).worker_id)} · ${fmtDate(e.day)}`,'transactions')).join('') || '<p class="empty">No matching records</p>';
  };
  input.addEventListener('input',find);
  input.addEventListener('keydown',e=>{if(e.key==='Enter') document.querySelector('#results button')?.click();});
  find();
}
function openWorker(id) {
  workerId = id;
  page = id ? 'transactions' : 'overview';
  accountId = 0;
  direction = '';
  entrySearch = '';
  entryLimit = 75;
  filters = cleanFilters();
}
function go(next,id=0,options={}) {
  if (dialog.open) dialog.close();
  openWorker(id);
  page = next;
  accountId = options.account || 0;
  direction = options.direction || '';
  entrySearch = options.query || '';
  Object.assign(filters,options);
  if (page === 'overview') {
    balanceSearch='';
    balanceFilter=options.balance || '';
  }
  render();
  window.scrollTo(0,0);
}
function render() {
  indexLedger();
  if (workerId && !workerName(workerId)) openWorker(0);
  chartObserver.disconnect();
  renderShell();
  if (['activity','staff','bills'].includes(page)) main.innerHTML = '<p role="status">Loading…</p>';
  if (page === 'overview') showOverview();
  else if (page === 'activity') showActivity().catch(failure);
  else if (page === 'staff') manageStaff().catch(failure);
  else if (page === 'bills') manageProcessBills().catch(failure);
  else showList();
}
function failure(err) {
  if (main.querySelector(':scope > [role=status]')) main.textContent = err.message;
  notice(err.message);
}
const mobile = matchMedia('(max-width: 900px)');
function toggleMenu(open) {
  document.body.classList.toggle('menu-open',open);
  document.querySelector('.workspace').inert=open;
  document.querySelector('.sidebar').inert=mobile.matches && !open;
  if(open) document.querySelector('.mobile-close').focus();
}
mobile.addEventListener('change',()=>toggleMenu(false));
toggleMenu(false);

document.addEventListener('click', event => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;
  const id = Number(target.dataset.id || 0);
  if (action === 'toggle-nav') {
    if (mobile.matches) toggleMenu(!document.body.classList.contains('menu-open'));
    else document.body.classList.toggle('compact');
    return;
  }
  if (action === 'toggle-transactions') {
    const list = document.getElementById(target.getAttribute('aria-controls'));
    list.hidden = !list.hidden;
    target.setAttribute('aria-expanded', String(!list.hidden));
    return;
  }
  if (action !== 'find-worker' && document.body.classList.contains('menu-open')) toggleMenu(false);
  switch (action) {
    case 'overview': go('overview'); break;
    case 'open-worker': go('transactions',id); break;
    case 'choose-direction': {
      const scoped = Boolean(target.closest('#worker-movements'));
      go('transactions',scoped ? workerId : 0,{account:scoped ? accountId : 0,direction:target.dataset.direction});
      break;
    }
    case 'challans': case 'qualities': case 'review':
      go(action,target.closest('.tabs') ? workerId : 0,{account:target.closest('.tabs') ? accountId : 0});break;
    case 'outward': case 'inward': go('transactions',workerId,{account:accountId,direction:action==='outward'?'out':'in'});break;
    case 'pending':
      if (workerId) explainBalance();
      else { go('overview',0,{balance:'Pending'}); document.querySelector('#balances')?.scrollIntoView({block:'start'}); }
      break;
    case 'help': explainBalance(); break;
    case 'search': searchDialog();break;
    case 'find-worker':
      workerSearch.hidden = !workerSearch.hidden;
      if (workerSearch.hidden) {workerSearch.value='';renderWorkers();}
      else workerSearch.focus();
      break;
    case 'find-entry': {
      const e=state.entries.find(row=>row.id===id);
      go('transactions',accountsById.get(e.account_id).worker_id,{account:e.account_id,from:e.day,to:e.day,query:e.challan || '',direction:e.direction});
      break;
    }
    case 'sort':
      sortDesc=sortKey===target.dataset.key ? !sortDesc : target.dataset.key!=='name';
      sortKey=target.dataset.key;renderBalances();
      document.querySelector(`[data-key="${sortKey}"]`)?.focus();break;
    case 'clear': go(page,workerId,{direction});break;
    case 'chart-mode':
      chartMode=chartMode==='cumulative'?'period':'cumulative';render();
      document.querySelector('[data-action="chart-mode"]').focus({preventScroll:true});break;
    case 'refresh':
      target.disabled=true;
      refresh().then(()=>notice('Ledger refreshed.')).catch(failure).finally(()=>{target.disabled=false;});break;
    case 'worker': editWorker(id);break;
    case 'account': editAccount(id);break;
    case 'entry': editEntry(id);break;
    case 'receive': editEntry(0,issuesById.get(id));break;
    case 'show-quality': go('transactions',accountsById.get(id).worker_id,{account:id});break;
    case 'import': importDialog();break;
    case 'report': reportDialog();break;
    case 'export': exportDialog();break;
    case 'process-bills': go('bills',workerId);break;
    case 'add-process-bill': processBillForm();break;
    case 'edit-process-bill': processBillForm(id);break;
    case 'staff': if (state.setup_required) staffForm(null,true); else go('staff');break;
    case 'add-staff': staffForm();break;
    case 'edit-staff': staffForm(base ? target.dataset.id : id);break;
    case 'activity': go('activity');break;
    case 'migrate': migrateLedgerDialog();break;
    case 'restore': restoreDialog(); break;
    case 'signout': api('sign-out',{}).then(()=>location.assign('/sign-in')).catch(failure);break;
    case 'close': dialog.close();break;
    case 'remove-entry': confirmRemoval(id);break;
    case 'more': entryLimit+=75;renderTransactions();break;
  }
});
main.addEventListener('change',({target})=>{
  const {id,value}=target;
  entryLimit=75;
  switch (id) {
    case 'chart-range': chartRange=Number(value);render();break;
    case 'balance-status': balanceFilter=value;renderBalances();return;
    case 'worker-filter': filters.worker=Number(value);accountId=0;showList();break;
    case 'quality-filter': accountId=Number(value);showList();break;
    case 'direction-filter':
      direction=value;
      document.querySelectorAll('.movement-options button').forEach(btn=>{
        if (btn.dataset.direction===value && Boolean(workerId)===Boolean(btn.closest('#worker-movements'))) btn.setAttribute('aria-current','page');
        else btn.removeAttribute('aria-current');
      });
      renderTransactions();return;
    case 'status-filter': filters.status=value;renderTransactions();return;
    case 'check-filter': filters.check=value;renderTransactions();return;
    case 'from': case 'to': filters[id]=value;renderTransactions();return;
    default: return;
  }
  document.getElementById(id)?.focus({preventScroll:true});
});
main.addEventListener('input',({target})=>{
  if (target.id==='entry-search') {entrySearch=target.value;entryLimit=75;renderTransactions();}
  if (target.id==='balance-search') {balanceSearch=target.value;renderBalances();}
});
workerSearch.addEventListener('input',renderWorkers);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && document.body.classList.contains('menu-open')) toggleMenu(false);
  if (!dialog.open && (e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='k' && state.user) {
    e.preventDefault();toggleMenu(false);searchDialog();
  }
});
refresh().catch(error=>{
  main.removeAttribute('aria-busy');
  main.textContent=`Could not load the ledger. ${error.message}`;
  main.insertAdjacentHTML('beforeend',button('Retry','refresh'));
});

function restoreDialog() {
  openDialog('Restore backup', form(
    '<label class="wide">Fabric Flow backup<input type="file" name="backup" accept=".sqlite3" required></label>' +
    '<p class="wide hint">Choose the .sqlite3 file saved with Download backup (up to 15 MB). Excel reports cannot restore a ledger.</p>', 'Preview backup'));
  bindForm(async ({backup}, node) => {
    const info = await api('restore', backup);
    if (!dialog.open || !node.isConnected) return;
    openDialog('Replace current ledger?', form(`
      <div class="wide"><strong>${escape(backup.name)}</strong>
      <p>${info.workers} job workers &middot; ${info.accounts} qualities &middot; ${info.entries} transactions &middot; ${info.process_bills} bills</p>
      <p>This replaces your current ledger and activity history. A recovery copy will be saved in the backups folder. Current logins and permissions stay unchanged.</p></div>`, 'Replace and restore'));
    bindForm(async () => {
      await api('restore/' + info.confirmation, backup);
      location.replace('/');
    });
  });
}
