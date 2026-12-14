import { CellValueType } from '@univerjs/core';
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import enUS from '@univerjs/preset-sheets-core/locales/en-US';
import { createUniver, LocaleType, mergeLocales } from '@univerjs/presets';
import '@univerjs/preset-sheets-core/lib/index.css';

const find = id => document.getElementById(id);
const worker = find('bulk-worker');
const account = find('bulk-account');
const movement = find('bulk-movement');
const receipt = find('bulk-receipt');
const paste = find('paste-excel');
const reviewPanel = find('bulk-review');
const reviewButton = find('review-batch');
const saveButton = find('save-batch');
const clearButton = find('clear-grid');
const grid = find('bulk-grid');
const status = find('grid-status');
const error = find('bulk-error');
const success = find('bulk-success');
const query = new URLSearchParams(location.search);
const format = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 8 });
const outwardHeadings = ['Date', 'Challan', 'Metres', 'Fold'];
const inwardHeadings = ['Date', 'Challan', 'Design number', 'Metres', 'Fold', 'Register page number', 'Process bill number'];
const rowLimit = 200;

let ledger;
let sheet;
let inputRange;
let activeMovement = '';
let reviewed;
let busy = false;

async function api(endpoint, data) {
  const options = data === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Ledger-Token': ledger.token },
    body: JSON.stringify(data)
  };
  const response = await fetch(`/api/${endpoint}`, options);
  if (response.status === 401) location.replace(`/sign-in?returnTo=${encodeURIComponent(location.pathname + location.search)}`);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Could not complete the request.');
  return result;
}

function setOptions(select, rows, placeholder, selected) {
  select.replaceChildren(new Option(placeholder, ''));
  for (const [value, label] of rows) select.add(new Option(label, value));
  if (selected && rows.some(([value]) => String(value) === String(selected))) select.value = selected;
  else if (rows.length === 1) select.value = rows[0][0];
}

function selectAccounts(selected) {
  const choices = ledger.accounts.filter(item => String(item.worker_id) === worker.value);
  setOptions(account, choices.map(item => [item.id, item.fabric]), 'Choose fabric quality', selected);
}

function configureReceipt() {
  const accountId = Number(account.value);
  receipt.configure(ledger.issues, { accountId, movement: movement.value,
    rate: ledger.accounts.find(item => item.id === accountId)?.allowance, batch: true, canSettle: Boolean(ledger.user.can_settle) });
}

function updateControls() {
  const ready = Boolean(inputRange && ledger) && !busy;
  worker.disabled = !ready;
  account.disabled = !ready || !worker.value;
  movement.disabled = !ready;
  paste.disabled = !ready || !movement.value;
  clearButton.disabled = !ready;
  reviewButton.disabled = !ready;
  saveButton.disabled = !ready || !reviewed;
}

function resetReview() {
  reviewed = undefined;
  saveButton.disabled = true;
  reviewPanel.hidden = true;
}

function report(node, message = '') {
  node.textContent = message;
  node.hidden = !message;
}

async function run(action) {
  if (busy || !inputRange || !ledger) return;
  busy = true;
  report(error);
  report(success);
  updateControls();
  try {
    await action();
  } catch (failure) {
    report(error, failure.message);
  } finally {
    busy = false;
    updateControls();
  }
}

function replaceGrid(rows) {
  // Paste the displayed Excel text so identifiers such as 00123 keep their zeros.
  const columns = !activeMovement || activeMovement === 'out' ? outwardHeadings : inwardHeadings;
  const matrix = Array.from({ length: rowLimit }, (_, row) => columns.map((_, column) => ({
    v: rows[row]?.[column] || null,
    t: CellValueType.STRING,
    f: null
  })));
  inputRange.setValues(matrix);
  resetReview();
}

function batchData() {
  if (!worker.value || !account.value || !movement.value) {
    throw new Error('Choose a job worker, fabric quality and movement.');
  }
  if (inputRange.getFormulas().some(row => row.some(Boolean))) {
    throw new Error('The grid contains a formula. Paste the calculated values from Excel.');
  }
  const rows = inputRange.getRawValues().map(row => row.map(cell => String(cell ?? '')));
  while (rows.length && rows.at(-1).every(cell => !cell.trim())) rows.pop();
  return { worker_id: Number(worker.value), account_id: Number(account.value), movement: movement.value,
    ...receipt.values(), rows };
}

function showReview(result, payload) {
  const inward = payload.movement !== 'out';
  const labels = ['Grid row', 'Date', 'Challan', ...(inward ? ['Design number'] : []),
    'Metres', 'Fold', 'Fold 100 · m', ...(inward ? ['Register page number', 'Process bill number'] : [])];
  const numericStart = inward ? 4 : 3;
  find('review-headings').replaceChildren(...labels.map((label, index) => {
    const cell = document.createElement('th');
    cell.textContent = label;
    if (index >= numericStart && index < numericStart + 3) cell.className = 'numeric';
    return cell;
  }));
  const rows = find('review-rows');
  rows.replaceChildren(...result.rows.map(entry => {
    const tr = document.createElement('tr');
    const values = [entry.row, entry.day.split('-').reverse().join('/'), entry.challan, ...(inward ? [entry.design_number || '—'] : []),
      format.format(entry.metres), entry.fold, format.format(entry.converted), ...(inward ? [entry.page || '—', entry.bill || '—'] : [])];
    values.forEach((value, index) => {
      const td = tr.insertCell();
      td.textContent = value;
      if (index >= numericStart && index < numericStart + 3) td.className = 'numeric';
    });
    return tr;
  }));
  const errors = find('review-errors');
  errors.replaceChildren(...result.errors.map(item => {
    const li = document.createElement('li');
    li.textContent = `Grid row ${item.row}: ${item.message}`;
    return li;
  }));
  errors.hidden = !result.errors.length;
  report(find('review-invoices'), result.invoices.length ? `Check process bills before saving. ${result.invoices.map(item =>
    `Inward challan ${item.challan} has bills ${item.bills.join(', ')}.`).join(' ')}` : '');
  const count = result.rows.length;
  const details = [worker.selectedOptions[0].text, account.selectedOptions[0].text, movement.selectedOptions[0].text];
  find('review-summary').textContent = `${details.join(' · ')} · ${count} valid ${count === 1 ? 'row' : 'rows'}`
    + (result.errors.length ? ` · ${result.errors.length} to fix before saving` : '');
  const issue = result.issue;
  const settled = issue?.settled && !result.errors.length;
  report(find('review-settlement'), issue ? `Issued challan ${issue.challan} · Issued ${format.format(issue.issued)} m · Linked inward ${format.format(issue.received)} m · `
    + (settled ? `Actual shrinkage ${format.format(issue.difference)} m (${format.format(issue.difference_pct)}%). The challan will settle when saved.`
      : `Open balance ${format.format(issue.balance)} m${result.errors.length ? ' based on valid rows.' : '.'}`) : '');
  if (!result.errors.length) reviewed = { payload, batch_id: crypto.randomUUID() };
  reviewPanel.hidden = false;
  find('review-heading').focus();
}

async function loadPaste(text) {
  if (!text.trim()) return;
  await run(async () => {
    const result = await api('bulk-paste', { text, movement: movement.value });
    replaceGrid(result.rows);
    paste.value = '';
    status.textContent = `${result.rows.length} ${result.rows.length === 1 ? 'row' : 'rows'} loaded. Review before saving.`;
  });
}

paste.addEventListener('paste', event => {
  const text = event.clipboardData.getData('text/plain');
  event.preventDefault();
  loadPaste(text);
});
paste.addEventListener('change', () => loadPaste(paste.value));

worker.addEventListener('change', () => {
  selectAccounts();
  configureReceipt();
  resetReview();
  updateControls();
});
account.addEventListener('change', () => {
  configureReceipt();
  resetReview();
});
movement.addEventListener('change', () => {
  const outwardLayout = value => !value || value === 'out';
  const layoutChanges = outwardLayout(movement.value) !== outwardLayout(activeMovement);
  if (layoutChanges && (inputRange.getRawValues().some(row => row.some(value => value != null && value !== ''))
    || inputRange.getFormulas().some(row => row.some(Boolean)))) {
    movement.value = activeMovement;
    report(error, 'Save the current rows or clear the grid before switching between outward and inward.');
    return;
  }
  report(error);
  activeMovement = movement.value;
  configureGrid();
  configureReceipt();
  resetReview();
  updateControls();
});
receipt.addEventListener('change', resetReview);
clearButton.addEventListener('click', () => run(() => {
  replaceGrid([]);
  paste.value = '';
  status.textContent = 'Grid cleared.';
}));
reviewButton.addEventListener('click', () => run(async () => {
  resetReview();
  const payload = batchData();
  const result = await api('bulk-preview', payload);
  if (JSON.stringify(payload) !== JSON.stringify(batchData())) {
    throw new Error('The grid changed. Review the updated rows again.');
  }
  showReview(result, payload);
}));
saveButton.addEventListener('click', () => run(async () => {
  if (!reviewed || JSON.stringify(reviewed.payload) !== JSON.stringify(batchData())) {
    resetReview();
    throw new Error('The grid changed. Review the updated rows before saving.');
  }
  const { payload, batch_id } = reviewed;
  const result = await api('bulk-save', { ...payload, batch_id });
  if (JSON.stringify(payload) === JSON.stringify(batchData())) replaceGrid([]);
  else resetReview();
  ledger = await api('state');
  configureReceipt();
  status.textContent = '';
  report(success, `Saved ${result.saved} ${result.saved === 1 ? 'transaction' : 'transactions'}.`);
}));

const { univerAPI } = createUniver({
  locale: LocaleType.EN_US,
  locales: { [LocaleType.EN_US]: mergeLocales(enUS) },
  presets: [UniverSheetsCorePreset({ container: grid, header: false, toolbar: false,
    footer: false, formulaBar: false, contextMenu: false, disableAutoFocus: true })]
});

function configureGrid() {
  const outward = !activeMovement || activeMovement === 'out';
  const headings = outward ? outwardHeadings : inwardHeadings;
  const extra = inwardHeadings.length - outwardHeadings.length;
  if (outward) sheet.hideColumns(outwardHeadings.length, extra);
  else sheet.showColumns(outwardHeadings.length, extra);
  sheet.getRange(0, 0, 1, headings.length).setValues([headings]).setFontWeight('bold').setBackground('#e1f0e8');
  inputRange = sheet.getRange(1, 0, rowLimit, headings.length);
  find('paste-help').textContent = !activeMovement ? 'Choose a movement to see which columns to copy.'
    : `Copy these columns in order: ${headings.join(', ')}. ${outward ? '' : 'The last two columns are optional. '}`
      + 'You can include the headings. Use DD/MM/YYYY or YYYY-MM-DD for dates. Pasting here replaces the grid.';
}

async function start() {
  ledger = await api('state');
  const workerIds = new Set(ledger.accounts.map(item => item.worker_id));
  setOptions(worker, ledger.workers.filter(item => workerIds.has(item.id)).map(item => [item.id, item.name]),
    'Choose job worker', query.get('worker'));
  selectAccounts(query.get('quality'));
  configureReceipt();
  find('grid-loading')?.remove();
  const book = univerAPI.createWorkbook({ name: 'Bulk fabric entry', sheetOrder: ['entries'], sheets: {
    entries: { id: 'entries', name: 'Fabric entries', rowCount: rowLimit + 1, columnCount: inwardHeadings.length }
  } });
  sheet = book.getActiveSheet();
  [115, 132, 140, 105, 76, 161, 159].forEach((width, column) => sheet.setColumnWidth(column, width));
  sheet.setFrozenRows(1);
  sheet.getRange(1, 0, rowLimit, inwardHeadings.length).setNumberFormat('@');
  configureGrid();
  univerAPI.addEvent(univerAPI.Event.SheetValueChanged, resetReview);
  grid.removeAttribute('aria-busy');
  updateControls();
}

start().catch(failure => report(error, `Could not open bulk entry. ${failure.message}`));
