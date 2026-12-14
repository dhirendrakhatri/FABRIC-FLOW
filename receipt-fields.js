class ReceiptFields extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `<fieldset class="receipt-fields">
      <legend>Processing &amp; shrinkage</legend>
      <label>Process done<select name="fabric_process"><option value="">Choose process</option>
        ${['PIGMENT','PROCION','DISCHARGE','BLOCH','PIGMENT GOLD','BATIK','DYED','TIE AND DYED','RFD','GRAIGE'].map(p=>`<option>${p}</option>`).join('')}
      </select></label>
      <div class="mode-switch">
        <label><input type="radio" name="receipt_mode" value="fixed" checked><span>Fixed shrinkage</span></label>
        <label><input type="radio" name="receipt_mode" value="lot"><span>Lot-to-lot</span></label>
      </div>
      <label>Agreed shortage (%)<input name="shortage_pct" type="number" inputmode="decimal" min="0" max="99.99999999" step="any" placeholder="Enter percentage, e.g. 5 or 7"></label>
      <label>Issued challan<select name="issued_challan"></select></label>
      <label class="check-line"><input type="checkbox" name="final_receipt">Final receipt · settle this challan</label>
      <p class="hint" data-receipt-hint></p>
      <output class="hint" data-receipt-preview></output>
    </fieldset>`;
    this.select = this.querySelector('[name=issued_challan]');
    this.process = this.querySelector('[name=fabric_process]');
    this.shortage = this.querySelector('[name=shortage_pct]');
    this.process.addEventListener('change', () => {
      this.shortage.value = '';
      this.sync();
    });
    this.final = this.querySelector('[name="final_receipt"]');
    this.radios = [...this.querySelectorAll('[type="radio"]')];
    this.select.addEventListener('change', () => this.sync());
    this.radios.forEach(input => input.addEventListener('change', () => this.sync()));
  }

  configure(issues, { accountId, movement, previous, rate, batch = false, canSettle = true }) {
    const accountChanged = this.accountId !== accountId;
    const current = accountChanged ? previous?.issued_entry_id : this.select.value;
    if (accountChanged || this.movement !== movement) {
      this.process.value = previous?.fabric_process || '';
      this.shortage.value = previous?.shortage_pct ?? '';
    }
    this.movement = movement;
    this.accountId = accountId;
    this.previous = previous;
    this.rate = Number(rate || 0);
    this.batch = batch;
    this.canSettle = canSettle;
    this.outward = movement === 'out';
    this.hidden = !movement;
    this.reversal = movement === 'reversal';
    const available = issues.filter(i => i.account_id === accountId && i.id !== previous?.id &&
      (!i.final_receipt_id || i.id === previous?.issued_entry_id));
    this.issues = available.filter(i => i.mode === 'lot' && i.challan);
    const prior = issues.find(i => i.id === previous?.id);
    const fixed = available.some(i => i.mode !== 'lot');
    const existing = previous?.direction === 'in' && !this.outward;
    this.forced = this.outward ? (prior?.receipt_count ? prior.mode : null)
      : existing ? previous.shrinkage_mode || 'fixed'
      : this.issues.length && !fixed ? 'lot' : !this.issues.length ? 'fixed' : null;
    const initial = this.forced || (this.outward ? prior?.mode : this.mode || 'fixed');
    this.radios.forEach(input => { input.checked = input.value === initial; });
    this.select.replaceChildren(new Option('Choose issued challan', ''));
    for (const issue of this.issues) {
      const date = issue.day.split('-').reverse().join('/');
      this.select.add(new Option(`${issue.challan} · ${date} · ${this.quantity(issue.issued)} m`, issue.id));
    }
    if (current && this.issues.some(issue => issue.id === Number(current))) this.select.value = current;
    if (accountChanged) this.final.checked = Boolean(previous?.settles_issue);
    this.sync();
  }

  get issue() { return this.issues?.find(issue => issue.id === Number(this.select.value)); }
  get mode() { return this.radios.find(input => input.checked)?.value || ''; }

  sync() {
    const lot = !this.outward && this.mode === 'lot';
    this.querySelector('legend').textContent = this.outward ? 'Return method' : 'Process & return method';
    this.querySelector('.mode-switch').hidden = !this.outward && !!this.forced;
    for (const input of this.radios) {
      if (this.forced) input.checked = input.value === this.forced;
      input.disabled = this.hidden || !!this.forced;
      input.required = this.outward && !this.forced;
    }
    this.process.parentElement.hidden = this.process.disabled = this.hidden || this.outward;
    this.process.required = !this.process.disabled && !(this.previous?.direction === 'in' && !this.previous.fabric_process);
    this.shortage.parentElement.hidden = this.shortage.disabled = this.process.disabled || lot;
    this.shortage.required = !this.shortage.disabled && (this.process.required || !!this.process.value);
    this.select.parentElement.hidden = !lot;
    this.select.disabled = !lot || !!this.locked;
    this.select.required = lot;
    this.final.parentElement.hidden = !lot || this.reversal;
    this.final.disabled = !lot || this.reversal || !this.issue || !this.canSettle ||
      Boolean(this.issue.final_receipt_id && this.issue.final_receipt_id !== this.previous?.id);
    if (this.final.disabled) this.final.checked = false;
    this.querySelector('[data-receipt-hint]').textContent = (this.batch ? 'One method per batch. ' : '') +
      (this.outward ? 'Fixed returns reduce the quality balance. Lot-to-lot returns clear a specific challan.'
       : lot ? 'Lot-to-lot: select the issue and mark the last receipt to calculate shrinkage.'
       : 'Fixed shrinkage: enter the agreed percentage for this return. Use 0 for no shortage.');
  }

  values() {
    if (this.outward) return {shrinkage_mode:this.mode};
    const historical = this.previous?.direction === 'in' && this.previous.shrinkage_mode === 'fixed' && this.previous.issued_entry_id;
    return {issued_entry_id: this.mode === 'lot' ? Number(this.select.value) || null : historical || null,
      fabric_process:this.process.value, shortage_pct:this.shortage.disabled ? null : this.shortage.value,
      shrinkage_mode:this.mode, settles_issue:historical ? !!this.previous.settles_issue : !this.final.disabled && this.final.checked};
  }

  quantity(value) { return Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 }); }

  preview(value) {
    const issue = this.issue;
    const output = this.querySelector('[data-receipt-preview]');
    output.textContent = '';
    if (this.hidden || this.outward || !value || this.batch) return;
    if (this.mode === 'fixed') {
      const pct = Number(this.shortage.value);
      if (this.shortage.value !== '' && pct >= 0 && pct < 100)
        output.textContent = this.quantity(value*100/(100-pct)) + ' m greige at fold 100, including ' + this.quantity(value*pct/(100-pct)) + ' m shortage.';
      return;
    }
    if (!issue) return;
    const issued = Number(issue.issued);
    const previous = this.previous?.issued_entry_id === issue.id ? Number(this.previous.converted) : 0;
    const received = Number(issue.received) - previous + value;
    const difference = issued - received;
    const settles = this.values().settles_issue || (issue.final_receipt_id && issue.final_receipt_id !== this.previous?.id);
    const balance = difference;
    const result = settles ? `Actual shrinkage ${this.quantity(difference)} m (${this.quantity(difference / issued * 100)}%). Greige balance at fold 100: 0.00 m.`
      : `Pending greige at fold 100 ${this.quantity(balance)} m after this receipt.`;
    output.textContent = `Issued ${this.quantity(issued)} m · Linked receipts ${this.quantity(received)} m. ${result}`;
  }
}

customElements.define('receipt-fields', ReceiptFields);
