const main = document.querySelector('#main');
const workerNav = document.querySelector('#workers');
const workerSearch = document.querySelector('#worker-search');
const dialog = document.querySelector('#dialog');
const dialogContent = document.querySelector('#dialog-content');
const toast = document.querySelector('#toast');
const formatter = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

let state = { workers: [], accounts: [], entries: [] };
let workerId = 0;
let accountId = 0;
let direction = '';
let entrySearch = '';
let entryLimit = 75;
let toastTimer;

const escape = value => String(value ?? '').replace(/[&<>"']/g, character => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]
));
const metres = value => formatter.format(Number(value));
const pending = value => Math.abs(Number(value)) < 0.005 ? 0 : Number(value);
const total = (accounts, key) => accounts.reduce((sum, account) => sum + Number(account[key]), 0);
const option = (value, label, selected) => `<option value="${escape(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${escape(label)}</option>`;
const button = (label, action, { id, primary = false } = {}) =>
  `<button type="button" class="button${primary ? ' primary' : ''}" data-action="${action}" ${id ? `data-id="${escape(id)}"` : ''}>${label}</button>`;

async function api(path, data) {
  const options = data === undefined ? {} : {
    method: 'POST', headers: { ...(base ? {} : { 'X-Ledger-Token': state.token }), 'Content-Type': data instanceof File ? 'application/octet-stream' : 'application/json' },
    body: data instanceof File ? data : JSON.stringify(data)
  };
  const response = await fetch(`${base}/api/${path}`, options);
  if (response.status === 401) location.replace(`${base}/sign-in`);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Could not complete the request.');
  return result;
}

async function refresh() {
  state = await api('state');
  main.removeAttribute('aria-busy');
  render();
}

function notice(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 5000);
}

const base = document.documentElement.dataset.base;
const downloadPath = base ? `${base}/api` : '';

function workerField(selected, workers = state.workers, wide = true) {
  return `<label ${wide ? 'class="wide"' : ''}>Job worker<select required name="worker_id">${option('', 'Choose job worker', selected)}${workers.map(w => option(w.id, w.name, selected)).join('')}</select></label>`;
}

function reportDialog(id = workerId || filters.worker || accountsById.get(accountId)?.worker_id) {
  const workers = state.workers.filter(w => state.accounts.some(a => a.worker_id === w.id));
  if (!id && workers.length === 1) id = workers[0].id;
  openDialog('Excel statement', form(workerField(id, workers)
    + '<label class="wide">Fabric quality<select name="quality"></select></label>'
    + field('From date', 'from', filters.from, 'type="date"') + field('To date', 'to', filters.to, 'type="date"')
    + '<p class="hint wide">Includes both movements and challan settlement for the selected quality and dates. Leave dates blank for the full statement.</p>', 'Download Excel'));
  const node = dialogContent.querySelector('form');
  const update = () => {
    const accounts = state.accounts.filter(a => a.worker_id === Number(node.elements.worker_id.value));
    node.elements.quality.innerHTML = option(0, 'All fabric qualities', accountId) + accounts.map(a => option(a.id, a.fabric, accountId)).join('');
    node.elements.quality.disabled = !accounts.length;
  };
  update();
  node.elements.worker_id.addEventListener('change', update);
  bindForm(data => {
    if (data.from && data.to && data.from > data.to) throw new Error('The end date must be on or after the start date.');
    const link = document.createElement('a');
    link.href = `${downloadPath}/statement.xlsx?${new URLSearchParams({worker: data.worker_id, quality: Number(data.quality), from: data.from, to: data.to})}`;
    link.download = 'fabric-job-work-statement.xlsx';
    document.body.append(link);
    link.click();
    link.remove();
    dialog.close();
  });
}


function openDialog(title, content) {
  dialogContent.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${title}</h2><button class="icon-button" type="button" data-action="close" aria-label="Close">${icon("close")}</button></div>${content}`;
  dialog.scrollTop = 0;
  if (!dialog.open) dialog.showModal();
  dialog.querySelector("input:not([type=hidden]),select")?.focus();
}

function field(label, key, value = '', attributes = '', wide = false) {
  return `<label ${wide ? 'class="wide"' : ''}>${label}<input name="${key}" value="${escape(value)}" ${attributes}></label>`;
}

function form(fields, submit, extra = '') {
  return `<form><div class="fields">${fields}</div><p class="form-error" role="alert" hidden></p><div class="form-actions">${extra}${button('Cancel', 'close')}<button class="button primary" type="submit">${submit}</button></div></form>`;
}

function bindForm(callback) {
  const node = dialogContent.querySelector('form');
  node.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = node.querySelector('[type="submit"]');
    const error = node.querySelector('.form-error');
    submit.disabled = true;
    error.hidden = true;
    try {
      await callback(Object.fromEntries(new FormData(node)), node);
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    } finally {
      submit.disabled = false;
    }
  });
}

function editWorker(id) {
  const worker = state.workers.find(item => item.id === id);
  openDialog(id ? 'Rename job worker' : 'Add job worker', form(field('Job worker name', 'name', worker?.name, 'required maxlength="120"', true), 'Save job worker'));
  bindForm(async data => {
    const result = await api('worker', { ...data, id });
    openWorker(result.id);
    await refresh();
    dialog.close();
    notice('Job worker saved.');
  });
}

function editAccount(id) {
  const account = state.accounts.find(item => item.id === id);
  openDialog(id ? 'Edit fabric quality' : 'Add fabric quality', form(
    field('Fabric quality', 'fabric', account?.fabric, 'required maxlength="120"', true)
    + field('Shortage allowance (%)', 'allowance', account?.allowance ?? '', 'type="number" min="0" max="100" step="any" required')
    + '<p class="hint wide">Used for older receipts without a rate. Enter the actual agreement on each inward receipt. Enter 0 if there is no agreed allowance.</p>', 'Save quality'));
  bindForm(async data => {
    await api('account', { ...data, id, worker_id: account?.worker_id || workerId });
    await refresh();
    dialog.close();
    notice('Fabric quality saved.');
  });
}

function localDate() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function editEntry(id, issue) {
  const entry = state.entries.find(item => item.id === id);
  const active = state.accounts.find(a => a.id === (entry?.account_id || issue?.account_id || accountId));
  const eligible = state.workers.filter(w => state.accounts.some(a => a.worker_id === w.id));
  const selectedWorker = active?.worker_id || workerId || filters.worker || (eligible.length === 1 ? eligible[0].id : 0);
  let accounts = state.accounts.filter(account => account.worker_id === selectedWorker);
  const reverse = Number(entry?.metres) < 0;
  const movement = reverse ? 'reversal' : entry?.direction || (issue ? 'in' : direction === 'in' ? 'in' : 'out');
  const context = `${escape(state.workers.find(w => w.id === selectedWorker)?.name)} · ${escape(active?.fabric)}`;
  const quality = entry || issue ? `<p class="wide entry-context">${context}</p>` + (issue ? `<input type="hidden" name="account_id" value="${issue.account_id}">` : '')
    : (workerId ? `<p class="wide entry-context">${escape(state.workers.find(w => w.id === workerId)?.name)}</p>` : workerField(selectedWorker, eligible, false))
      + `<label ${workerId ? 'class="wide"' : ''}>Fabric quality<select name="account_id" required></select></label>`;

  openDialog(id ? 'Edit transaction' : issue ? 'Receive fabric' : 'Add transaction', form(quality + `
    <label>Movement<select name="movement" ${issue ? 'disabled' : ''}>${option('out', 'Greige outward', movement)}${option('in', 'Processed inward', movement)}${option('reversal', 'Receipt reversal', movement)}</select></label>`
    + field('Date', 'day', entry?.day ?? localDate(), 'type="date" required')
    + field('Metres on challan', 'metres', entry ? Math.abs(Number(entry.metres)) : '', 'type="number" min="0.00000001" step="any" required')
    + field('Actual fold', 'fold', entry?.fold ?? '', 'type="number" min="0.00000001" max="1000" step="any" required')
    + '<output class="hint wide" id="conversion">Fold-100 metres will appear here.</output>'
    + field('Challan number', 'challan', entry?.challan, 'maxlength="120"')
    + field('LR number', 'lr', entry?.lr, 'maxlength="150"')
    + '<receipt-fields class="wide" hidden></receipt-fields>'
    + `<div id="inward-details" class="wide" hidden><div class="fields">${field('Design number', 'design_number', entry?.design_number, 'maxlength="120"')}
        ${field('Register page number', 'page', entry?.page, 'maxlength="100"')}${field('Process bill number', 'bill', entry?.bill, 'maxlength="100"')}
        <p class="invoice-warning wide" role="status" hidden></p></div></div>`
    + field('Notes / print', 'notes', entry?.notes, 'maxlength="400"', true), 'Save transaction',
    id && state.user.owner ? `<button type="button" class="button danger" data-action="remove-entry" data-id="${id}">Delete</button>` : ''));
  const formNode = dialogContent.querySelector('form');
  const receipt = formNode.querySelector('receipt-fields');
  const inwardDetails = formNode.querySelector('#inward-details');
  const configureReceipt = () => {
    const current = entry?.account_id || Number(formNode.elements.account_id.value);
    receipt.configure(state.issues, { accountId: current, movement: formNode.elements.movement.value,
      previous: entry, rate: accounts.find(item => item.id === current)?.allowance, canSettle: Boolean(state.user.can_settle) });
    formNode.elements.challan.required = !entry && formNode.elements.movement.value === 'out';
    inwardDetails.hidden = formNode.elements.movement.value === 'out';
    inwardDetails.querySelectorAll('input').forEach(input => { input.disabled = inwardDetails.hidden; });
  };
  const showInvoiceWarning = () => {
    const clean = value => value.trim().replace(/\s+/g, ' ').toLowerCase();
    const challan = clean(formNode.elements.challan.value);
    const bill = clean(formNode.elements.bill.value);
    const accountIds = new Set(accounts.map(account => account.id));
    const otherBills = new Map();
    if (formNode.elements.movement.value === 'in' && challan && challan !== '0' && bill) {
      for (const other of state.entries) {
        if (other.id !== entry?.id && accountIds.has(other.account_id) && other.direction === 'in' && Number(other.metres) > 0
          && clean(other.challan) === challan && other.bill && clean(other.bill) !== bill) otherBills.set(clean(other.bill), other.bill);
      }
    }
    const warning = inwardDetails.querySelector('.invoice-warning');
    warning.hidden = !otherBills.size;
    warning.textContent = otherBills.size ? `This inward challan already has process bill ${[...otherBills.values()].join(', ')}. Check the invoice before saving.` : '';
  };
  const showConversion = () => {
    const qty = Number(formNode.elements.metres.value);
    const fold = Number(formNode.elements.fold.value);
    const sign = formNode.elements.movement.value === 'reversal' ? -1 : 1;
    formNode.querySelector('#conversion').textContent = qty && fold ? `${metres(sign * qty * fold / 100)} m at fold 100` : 'Fold-100 metres will appear here.';
    receipt.preview(sign * qty * fold / 100);
  };
  formNode.addEventListener('input', showConversion);
  formNode.elements.bill.addEventListener('input', showInvoiceWarning);
  formNode.elements.challan.addEventListener('input', showInvoiceWarning);
  formNode.addEventListener('change', event => {
    if (['account_id', 'movement'].includes(event.target.name)) configureReceipt();
    showConversion();
    showInvoiceWarning();
  });
  const fillQualities = () => {
    const target = workerId || Number(formNode.elements.worker_id.value);
    accounts = state.accounts.filter(a => a.worker_id === target);
    formNode.elements.account_id.innerHTML = option('', 'Choose fabric quality', '') +
      accounts.map(a => option(a.id, a.fabric, accounts.length === 1 ? a.id : accountId)).join('');
    formNode.elements.account_id.disabled = !target;
  };
  if (!entry && !issue) fillQualities();
  formNode.elements.worker_id?.addEventListener('change', () => {
    fillQualities();
    configureReceipt();
  });
  configureReceipt();
  if (issue) {
    receipt.forced = issue.mode;
    receipt.radios.forEach(r => { r.checked = r.value === issue.mode; });
    receipt.select.value = issue.id;
    receipt.sync();
    receipt.locked = true;
    receipt.select.disabled = true;
  }
  showConversion();
  showInvoiceWarning();
  bindForm(async data => {
    if (issue) data.movement = 'in';
    const negative = data.movement === 'reversal';
    await api('entry', { ...data, ...receipt.values(), id, direction: negative ? 'in' : data.movement, metres: negative ? `-${data.metres}` : data.metres });
    await refresh();
    dialog.close();
    notice('Transaction saved.');
  });
}

function importDialog() {
  openDialog('Import Excel statement', form(
    `<label class="wide">Job worker<select name="worker_id" required>${option('', 'Choose job worker', workerId)}${state.workers.map(worker => option(worker.id, worker.name, workerId)).join('')}</select></label>`
    + '<label class="wide">Excel workbook<input type="file" name="workbook" accept=".xlsx" required></label>'
    + '<p class="hint wide">Use a Grey Outward / Print Inward statement. You’ll choose one tab and review allowances before saving.</p>', 'Read workbook'));
  bindForm(async data => {
    const preview = await api('preview', data.workbook);
    reviewImport(Number(data.worker_id), preview.sheets);
  });
}

function reviewImport(target, sheets) {
  openDialog('Review Excel import', form(
    `<label class="wide">Worksheet<select name="sheet">${sheets.map((sheet, index) => option(index, sheet.sheet, 0)).join('')}</select></label>`
    + '<div class="wide" id="sheet-details"></div>', 'Import transactions'));
  const node = dialogContent.querySelector('form');
  function showSheet() {
    const sheet = sheets[Number(node.elements.sheet.value)];
    const sections = sheet.sections.filter(section => section.entries.length);
    const existing = state.accounts.filter(account => account.worker_id === target);
    const summary = sections.map((section, index) => {
      const account = existing.find(item => item.fabric.toLowerCase() === section.fabric.toLowerCase());
      const rate = account?.allowance ?? section.allowance ?? '';
      const outward = section.entries.filter(entry => entry.direction === 'out').length;
      const key = e => JSON.stringify([e.day, e.direction, lower(e.challan), Number(e.metres), Number(e.fold)]);
      const existingKeys = new Set(state.entries.filter(e => e.account_id === account?.id).map(key));
      const matches = section.entries.filter(e => existingKeys.has(key(e))).length;
      return `<div class="import-section"><p><strong>${escape(section.fabric)}</strong><br><span class="hint">${outward} outward · ${section.entries.length - outward} inward movements</span></p>
        ${matches ? `<p class="invoice-warning">${countText(matches, "possible duplicate")} in this ledger. Check the date, challan, quantity and fold before importing.</p>` : ''}
        ${field('Shortage allowance (%)', `rate_${index}`, rate, 'type="number" min="0" max="100" step="any" required')}</div>`;
    }).join('');
    node.querySelector('#sheet-details').innerHTML = `
      <p class="hint">Only import new movements. Importing a report over existing entries can double-count fabric. Excel imports leave receipts unlinked and do not restore settlements. Use a backup to restore the ledger.</p>
      <div class="import-sections">${summary}</div>
      ${sheet.warnings.length ? `<ul class="warning-list">${sheet.warnings.map(message => `<li>${escape(message)}</li>`).join('')}</ul>` : ''}
      ${sections.length ? '' : '<p class="empty">This tab contains no importable transactions.</p>'}`;
    node.querySelector('[type="submit"]').disabled = !sections.length;
  }
  node.elements.sheet.addEventListener('change', showSheet);
  showSheet();
  bindForm(async data => {
    const sections = sheets[Number(data.sheet)].sections.filter(section => section.entries.length)
      .map((section, index) => ({ ...section, allowance: data[`rate_${index}`] }));
    const result = await api('import', { worker_id: target, sections });
    openWorker(target);
    await refresh();
    dialog.close();
    notice(`Imported ${result.added} transaction${result.added === 1 ? '' : 's'}.${result.skipped ? ` ${result.skipped} already imported.` : ''}`);
  });
}

function confirmRemoval(id) {
  openDialog('Delete transaction?', form('<p class="wide">This entry will be removed and the fabric balance will be recalculated.</p>', 'Delete transaction'));
  bindForm(async () => {
    await api('remove-entry', { id });
    await refresh();
    dialog.close();
    notice('Transaction deleted.');
  });
}
