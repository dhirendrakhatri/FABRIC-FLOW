let staffRows = [];
let billBook;
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const when = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const backToWorker = () => button('Back to ledger', 'open-worker', { id: workerId });

async function manageProcessBills() {
  const worker = state.workers.find(item => item.id === workerId);
  if (!worker) return;
  const book = await api(`process-bills?worker=${worker.id}`);
  if (workerId !== worker.id || page !== 'bills') return;
  billBook = book;
  const nameById = new Map(state.accounts.map(a => [a.id, a.fabric]));
  const bills = book.records.map(bill => `<tr><td>${escape(bill.bill)}<span class="management-meta">${bill.bill_date.split('-').reverse().join('.')}</span></td>
    <td>${escape(bill.challans.join(', ') || '—')}</td><td class="numeric">${metres(bill.billed_metres)}</td>
    <td class="numeric">${metres(bill.received_metres)}<span class="management-meta">${bill.basis === 'raw' ? 'Original metres' : 'Fold 100'}</span></td>
    <td class="numeric">${metres(bill.metre_difference)}</td><td class="numeric">${rupees.format(bill.rate)}</td>
    <td class="numeric">${rupees.format(bill.expected_amount)}</td>
    <td class="numeric">${bill.invoice_amount === null ? '—' : rupees.format(bill.invoice_amount)}</td>
    <td class="numeric">${bill.amount_difference === null ? '—' : rupees.format(bill.amount_difference)}</td>
    <td>${state.user.owner ? button('Edit', 'edit-process-bill', { id: bill.id }) : ''}</td></tr>`).join('');
  const unbilled = book.pending.map(row => `<tr><td>${escape(row.challan || '—')}</td><td>${row.day.split('-').reverse().join('.')}</td><td>${escape(nameById.get(row.account_id))}</td><td class="numeric">${metres(row.metres)}</td><td class="numeric">${metres(row.converted)}</td></tr>`).join('');
  main.innerHTML = `<div class="top"><div><h1>Process bills</h1><p class="subtitle">${escape(worker.name)}</p></div><div class="actions">${backToWorker()}${state.user.owner ? button('Add process bill','add-process-bill',{primary:true}) : ''}</div></div>
    <section class="panel"><div class="section-head"><h2>Invoice register</h2></div>
      ${bills ? '<div class="table-wrap management-list" tabindex="0"><table><thead><tr><th>Bill</th><th>Inward challans</th><th class="numeric">Billed m</th><th class="numeric">Received m</th><th class="numeric">Difference m</th><th class="numeric">Rate / m</th><th class="numeric">Metres × rate</th><th class="numeric">Invoice amount</th><th class="numeric">Amount difference</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>' + bills + '</tbody></table></div>' : '<p class="hint">No process bills registered yet.</p>'}
      ${book.unregistered.length ? `<p class="hint management-list">Bill numbers awaiting registration: ${escape(book.unregistered.join(', '))}</p>` : ''}</section>
    <section class="panel"><div class="section-head"><h2>Fabric received · process bill pending</h2></div>${unbilled ?
      `<div class="table-wrap management-list" tabindex="0"><table><thead><tr><th>Inward challan</th><th>Date</th><th>Fabric quality</th><th class="numeric">Original m</th><th class="numeric">Fold-100 m</th></tr></thead><tbody>${unbilled}</tbody></table></div>`
      : '<p class="hint">Each recorded receipt has a process bill number.</p>'}</section>`;
}

function processBillForm(id) {
  const invoice = billBook.records.find(record => record.id === id);
  const target = workerId;
  const accountIds = new Set(state.accounts.filter(a => a.worker_id === target).map(a => a.id));
  const groups = new Map();
  for (const row of state.entries) {
    if (!accountIds.has(row.account_id) || row.direction !== 'in' || Number(row.metres) <= 0 || !row.challan || row.challan === '0') continue;
    const key = row.challan.toLowerCase();
    if (!groups.has(key)) groups.set(key, { challan: row.challan, bills: new Set(), total: 0 });
    const group = groups.get(key);
    if (row.bill) group.bills.add(row.bill.toLowerCase());
    group.total += Number(row.metres);
  }
  openDialog(id ? 'Edit process bill' : 'Register process bill', form(
    field('Process bill number', 'bill', invoice?.bill, `required maxlength="100" ${invoice ? 'readonly' : ''}`)
    + field('Bill date', 'bill_date', invoice?.bill_date || localDate(), 'required type="date"')
    + `<label class="wide">Bill measures<select name="basis">${option('raw', 'Original received metres', invoice?.basis ?? 'raw')}${option('fold100', 'Fold-100 received metres', invoice?.basis)}</select></label>`
    + field('Billed metres', 'billed_metres', invoice?.billed_metres, 'required type="number" min="0.00000001" step="any"')
    + field('Rate per metre (₹)', 'rate', invoice?.rate, 'required type="number" min="0" step="any"')
    + field('Invoice amount (₹)', 'invoice_amount', invoice?.invoice_amount ?? '', 'type="number" min="0" step="any"')
    + '<output class="hint" id="process-preview"></output><div class="wide"><label>Find inward challan<input id="bill-challan-search" type="search"></label>'
    + '<p class="hint">Select the inward challans covered by this bill. Existing references stay linked.</p><div class="invoice-picker" id="bill-challans"></div></div>', 'Save process bill'));
  const node = dialogContent.querySelector('form');
  const picker = node.querySelector('#bill-challans');
  const selected = new Set();
  const renderPicker = () => {
    const bill = node.elements.bill.value.trim().replace(/\s+/g, ' ').toLowerCase();
    const search = node.querySelector('#bill-challan-search').value.trim().toLowerCase();
    const options = [...groups.values()].filter(group => group.challan.toLowerCase().includes(search) &&
      (!group.bills.size || (group.bills.size === 1 && group.bills.has(bill))));
    picker.innerHTML = options.map(group => `<label class="management-check"><input type="checkbox" value="${escape(group.challan)}"
      ${selected.has(group.challan) || group.bills.has(bill) ? 'checked' : ''} ${group.bills.has(bill) ? 'disabled' : ''}>
      ${escape(group.challan)} · ${metres(group.total)} m</label>`).join('') || '<p class="hint">No available inward challans match.</p>';
  };
  const updateAmount = () => {
    const { billed_metres, rate, invoice_amount } = node.elements;
    let message = '';
    if (billed_metres.value && rate.value) {
      const value = Number(billed_metres.value) * Number(rate.value);
      message = `Metres × rate: ${rupees.format(value)}`;
      if (invoice_amount.value) message += ` · Difference: ${rupees.format(Number(invoice_amount.value) - value)}`;
    }
    node.querySelector('#process-preview').textContent = message;
  };
  picker.addEventListener('change', event => {
    if (event.target.checked) selected.add(event.target.value);
    else selected.delete(event.target.value);
  });
  node.elements.bill.addEventListener('input', renderPicker);
  node.querySelector('#bill-challan-search').addEventListener('input', renderPicker);
  node.addEventListener('input', updateAmount);
  renderPicker();
  updateAmount();
  bindForm(async data => {
    await api('process-bill', { ...data, id, worker_id: target, challans: [...selected] });
    await refresh();
    dialog.close();
    notice('Process bill saved.');
  });
}

async function manageStaff() {
  if (state.setup_required) return staffForm(null, true);
  staffRows = (await api('staff')).staff;
  if (page !== 'staff') return;
  const rows = staffRows.map(user => `<tr><td>${escape(user.label)}</td><td>${escape(user.username)}</td><td>${user.active ? 'Active' : 'Disabled'}</td>
    <td>${user.can_edit ? 'Add and edit open entries' : 'Add entries'}</td><td>${user.can_settle ? 'Yes' : 'No'}</td><td>${button('Edit','edit-staff',{id:user.id})}</td></tr>`).join('');
  main.innerHTML = `<div class="top"><div><h1>Staff access</h1><p class="subtitle">Personal sign-ins for this tracker</p></div>${button('Add staff','add-staff',{primary:true})}</div>
    <section class="panel">${rows ? `<div class="table-wrap" tabindex="0"><table><thead><tr><th>Name</th><th>Sign-in name</th><th>Status</th><th>Entry permissions</th><th>Can settle</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>${rows}</tbody></table></div>`
    : '<p class="hint">Add a staff sign-in when someone else will enter data.</p>'}</section>`;
}

function staffForm(id, setup = false) {
  const staff = staffRows.find(item => item.id === id);
  const check = (label, key, checked) => `<label class="management-check wide"><input type="checkbox" name="${key}" ${checked ? 'checked' : ''}>${label}</label>`;
  openDialog(setup ? 'Set up owner sign-in' : id ? 'Edit staff access' : 'Add staff sign-in', form(
    (setup ? '<p class="hint wide">Choose your owner password first. Sign-in will then be required for this tracker.</p>' : '')
    + field('Display name', 'label', staff?.label ?? (setup ? 'Owner' : ''), 'required maxlength="120"')
    + field('Sign-in name', 'username', staff?.username ?? (setup ? 'owner' : ''), 'required maxlength="120" autocomplete="username"')
    + field(id ? 'New password (optional)' : 'Password', 'password', '', `type="password" autocomplete="new-password" minlength="10" maxlength="200" ${id ? '' : 'required'}`, true)
    + (setup ? '' : check('Active account', 'active', staff?.active ?? true) + check('Can edit open transactions', 'can_edit', staff?.can_edit)
      + check('Can settle issued challans', 'can_settle', staff?.can_settle)), setup ? 'Enable sign-in' : 'Save staff access'));
  bindForm(async data => {
    await api(setup ? 'owner-setup' : 'staff', { ...data, id, active: data.active === 'on', can_edit: data.can_edit === 'on', can_settle: data.can_settle === 'on' });
    await refresh();
    dialog.close();
    if (setup) go('staff');
    notice(setup ? 'Owner sign-in enabled.' : 'Staff access saved.');
  });
}

function activityDescription(item) {
  const entry = data => data ? `${data.direction === 'out' ? 'Outward' : 'Inward'} · ${data.day} · challan ${data.challan || '—'} · ${metres(data.metres)} m · fold ${data.fold}`
    + `${data.design_number ? ` · design ${data.design_number}` : ''}${data.page ? ` · register page ${data.page}` : ''}${data.bill ? ` · bill ${data.bill}` : ''}${data.settles_issue ? ' · Final receipt' : ''}` : '';
  if ('before' in item || 'after' in item) {
    return [item.before && `Before: ${entry(item.before)}`, item.after && `After: ${entry(item.after)}`].filter(Boolean);
  }
  if (Array.isArray(item.rows)) {
    return item.rows.filter(row => row.some(Boolean)).map(row => `${row[0]} · challan ${row[1]} · ${item.movement === 'out' ? `${row[2]} m at fold ${row[3]}` : `${row[3]} m at fold ${row[4]}${row[2] ? ` · design ${row[2]}` : ''}${row[6] ? ` · bill ${row[6]}` : ''}`}`);
  }
  if (item.change?.bill) return [`Process bill ${item.change.bill} · ${item.change.billed_metres} m · ${rupees.format(item.change.rate)} per metre`];
  if (item.username) return [`Sign-in name: ${item.username} · ${item.active ? 'Active' : 'Disabled'}${item.can_edit ? ' · Can edit' : ''}${item.can_settle ? ' · Can settle' : ''}`];
  return [];
}

async function showActivity() {
  const { activity } = await api('activity');
  if (page !== 'activity') return;
  main.innerHTML = `<div class="top"><div><h1>Activity history</h1><p class="subtitle">Recent changes to transactions, invoices and staff access</p></div></div>
    <section class="panel">${activity.length ? `<div class="table-wrap" tabindex="0"><table><thead><tr><th>Date and time</th><th>Changed by</th><th>Action</th><th>Record</th></tr></thead><tbody>${activity.map(record => {
      const details = activityDescription(record.details);
      const info = details.length ? `<details class="activity-details"><summary>${escape(record.summary)}</summary>${details.map(line => `<p>${escape(line)}</p>`).join('')}</details>` : escape(record.summary);
      return `<tr><td>${when.format(new Date(record.utc_time))}</td><td>${escape(record.actor)}</td><td>${escape(record.action)}</td><td>${info}</td></tr>`;
    }).join('')}</tbody></table></div>` : '<p class="hint">New changes will appear here.</p>'}</section>`;
}
