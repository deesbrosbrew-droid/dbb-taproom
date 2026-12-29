// Cash drawer counts: Start of Day, Shift Change, End of Day. Mirrors the Daily Cash Drawer Report spreadsheet.
window.Cash = (function () {
  const STAGES = [['start', 'Start of day'], ['shift', 'Shift change'], ['end', 'End of day']];
  const SHEET = { start: 'START OF DAY', shift: 'SHIFT CHANGE', end: 'END OF DAY' };
  const money = v => (v < 0 ? '-' : '') + '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const r2 = v => Math.round(v * 100) / 100;
  const dk = d => String(d); // denomination key
  const h = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const num = v => { const n = parseFloat(v); return isNaN(n) ? 0 : n; };
  const denomLabel = d => d < 1 ? `${Math.round(d * 100)}¢` : `$${d}`;

  const DEFAULTS = {
    denoms: [0.01, 0.05, 0.10, 0.25, 1, 2, 5, 10, 20, 50, 100],
    reset: { '0.01': 30, '0.05': 18, '0.1': 18, '0.25': 24, '1': 41, '2': 0, '5': 12, '10': 3, '20': 3, '50': 0, '100': 0 },
    drawers: [{ id: 'd1', name: 'Drawer #1', set: 200 }, { id: 'd2', name: 'Drawer #2', set: 200 }, { id: 'bt', name: 'Beer Tent', set: 200, optional: true }],
    rolls: [['$0.01 roll', 0.5], ['$0.05 roll', 2], ['$0.10 roll', 5], ['$0.25 roll', 10]],
    pettySet: 1400,
    extraPath: "/BEN's FOLDER/~Sales and Payroll Posting/~Petty Cash - Cash On Hand",
  };

  function stageData(day, st) {
    day.cash = day.cash || {};
    return day.cash[st] = day.cash[st] || { drawers: {}, petty: { q: {}, rolls: {}, out: [] }, arryved: '', bonus: '', notes: '' };
  }
  function used(cfg, sd, d) { const e = sd.drawers[d.id]; return d.optional ? !!(e && e.use) : true; }
  function incl(cfg, sd, d) { const e = sd.drawers[d.id]; return used(cfg, sd, d) && !(e && e.incl === false); }
  function calc(cfg, sd) {
    const C = cfg.cash; const out = { drawers: [], totalDeposit: 0 };
    for (const d of C.drawers) {
      const e = sd.drawers[d.id] || { q: {} }; const q = e.q || {};
      const use = used(cfg, sd, d);
      const total = r2(C.denoms.reduce((a, v) => a + num(q[dk(v)]) * v, 0));
      const counted = C.denoms.some(v => q[dk(v)] !== undefined && q[dk(v)] !== '');
      const deposit = r2(total - d.set);
      const pull = C.denoms.map(v => ({ v, n: num(q[dk(v)]) - (C.reset[dk(v)] || 0) }));
      const inc = incl(cfg, sd, d);
      out.drawers.push({ d, use, inc, counted, total, deposit, pull });
      if (inc && counted) out.totalDeposit = r2(out.totalDeposit + deposit);
    }
    out.arryved = sd.arryved === '' || sd.arryved == null ? null : num(sd.arryved);
    out.overShort = out.arryved === null ? null : r2(out.totalDeposit - out.arryved);
    const P = sd.petty || { q: {}, rolls: {}, out: [] };
    out.pettyRolls = r2(C.rolls.reduce((a, [n, v]) => a + num((P.rolls || {})[n]) * v, 0));
    out.pettyLoose = r2(C.denoms.reduce((a, v) => a + num((P.q || {})[dk(v)]) * v, 0));
    out.pettyCash = r2(out.pettyRolls + out.pettyLoose);
    out.receipts = r2((P.out || []).reduce((a, x) => a + num(x.amt), 0));
    out.pettyTotal = r2(out.pettyCash + out.receipts);
    out.pettyCounted = C.denoms.some(v => (P.q || {})[dk(v)]) || C.rolls.some(([n]) => (P.rolls || {})[n]);
    out.pettyOver = r2(out.pettyTotal - C.pettySet);
    return out;
  }

  function view(ctx, stage) {
    const { cfg, day, ro } = ctx; const C = cfg.cash; const sd = stageData(day, stage); const c = calc(cfg, sd);
    const dis = ro ? 'disabled' : '';
    let html = `<nav class="subtabs">${STAGES.map(([k, l]) => { const s = (day.cash || {})[k]; return `<button class="${stage === k ? 'on' : ''}" data-act="cash-stage" data-st="${k}">${l}${s && s.savedAt ? ' ✓' : ''}</button>`; }).join('')}</nav>`;
    html += `<div class="list-head"><h1>${STAGES.find(s => s[0] === stage)[1]}: cash drawer count</h1><span></span><span>${sd.savedAt ? `Saved by <b>${h(sd.by)}</b> ${new Date(sd.savedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Not saved yet'}</span></div>`;
    html += `<p class="muted">${stage === 'start' ? 'Verify each drawer is reset to its set amount and petty cash is at its set value.' : 'Close every tab first and confirm none are open on the Arryved Sales Summary. Count each drawer starting with pennies, then enter the Arryved cash sales.'}</p>`;
    // drawers table (phones show one drawer at a time)
    const S = ctx.S; if (!S.cashDrawer || !C.drawers.some(d => d.id === S.cashDrawer)) S.cashDrawer = C.drawers[0].id;
    const shown = ctx.phone ? c.drawers.filter(x => x.d.id === S.cashDrawer) : c.drawers;
    if (ctx.phone) html += `<div class="dpick">${c.drawers.map(x => `<button class="${x.d.id === S.cashDrawer ? 'on' : ''}" data-act="cash-drawer" data-d="${x.d.id}">${h(x.d.name.replace('Drawer ', ''))}<small>${x.use && x.counted ? money(x.total) : x.use ? '–' : 'off'}</small></button>`).join('')}</div>`;
    html += `<section class="card cash"><table class="ctable"><thead><tr><th>Value</th>${shown.map(x => `<th>${h(x.d.name)}${x.d.optional ? `<label class="ck small"><input type="checkbox" data-act="cash-use" data-st="${stage}" data-d="${x.d.id}" ${x.use ? 'checked' : ''} ${dis}> Used today</label>${x.use ? `<label class="ck small"><input type="checkbox" data-act="cash-incl" data-st="${stage}" data-d="${x.d.id}" ${x.inc ? 'checked' : ''} ${dis}> Include in deposit total</label>` : ''}` : ''}</th>`).join('')}<th class="rs">Reset to</th></tr></thead><tbody>`;
    for (const v of C.denoms) {
      html += `<tr><td class="dn">${denomLabel(v)}</td>${shown.map(x => { const q = ((sd.drawers[x.d.id] || {}).q || {})[dk(v)]; return `<td>${x.use ? `<input type="number" inputmode="numeric" min="0" data-act="cash-q" data-st="${stage}" data-d="${x.d.id}" data-v="${dk(v)}" value="${q != null ? h(q) : ''}" ${dis}><small>${q ? money(num(q) * v) : ''}</small>` : '<span class="muted">–</span>'}</td>`; }).join('')}<td class="rs">${C.reset[dk(v)] || 0}</td></tr>`;
    }
    html += `</tbody><tfoot>
      <tr><th>Total</th>${shown.map(x => `<td><b>${x.use ? money(x.total) : ''}</b></td>`).join('')}<td></td></tr>
      <tr><th>Set value</th>${shown.map(x => `<td>${x.use ? money(x.d.set) : ''}</td>`).join('')}<td></td></tr>
      <tr><th>Cash deposit</th>${shown.map(x => `<td class="${x.use && x.counted && x.deposit < 0 ? 'neg' : ''}"><b>${x.use && x.counted ? money(x.deposit) : ''}</b></td>`).join('')}<td></td></tr></tfoot></table>`;
    // reset guide
    if (stage !== 'start') {
      html += `<div class="pull">${shown.filter(x => x.use && x.counted).map(x => {
        const take = x.pull.filter(p => p.n > 0); const short = x.pull.filter(p => p.n < 0);
        return `<div><h4>${h(x.d.name)}: to reset to ${money(x.d.set)}</h4>${take.length ? `<p>Pull for the deposit: ${take.map(p => `<b>${p.n}</b> × ${denomLabel(p.v)}`).join(', ')}</p>` : '<p class="muted">Nothing to pull.</p>'}${short.length ? `<p class="warn-text">Short of reset: ${short.map(p => `${-p.n} × ${denomLabel(p.v)}`).join(', ')}. Make change from larger bills or petty cash.</p>` : ''}</div>`;
      }).join('')}</div>`;
    }
    html += `</section>`;
    // sales
    if (stage !== 'start') {
      const os = c.overShort;
      html += `<section class="card cash grid3 three">
        <label>Arryved cash sales<input type="number" inputmode="decimal" step="0.01" data-act="cash-f" data-st="${stage}" data-f="arryved" value="${h(sd.arryved)}" ${dis}></label>
        <div class="stat"><span>Total cash deposit${c.drawers.some(x => x.use && !x.inc) ? ` (without ${c.drawers.filter(x => x.use && !x.inc).map(x => h(x.d.name)).join(', ')})` : ''}</span><b>${money(c.totalDeposit)}</b></div>
        <div class="stat ${os === null ? '' : os === 0 ? 'good' : 'bad'}"><span>Over / short</span><b>${os === null ? 'Enter Arryved sales' : money(os)}</b></div></section>`;
    }
    // petty cash
    const P = sd.petty || { q: {}, rolls: {}, out: [] };
    html += `<details class="card cash petty" ${stage !== 'shift' ? 'open' : ''}><summary><h2>Petty cash</h2><span class="${!c.pettyCounted ? 'muted' : c.pettyOver === 0 ? 'okc' : 'neg'}">${c.pettyCounted ? `${money(c.pettyTotal)} of ${money(C.pettySet)} · ${c.pettyOver === 0 ? 'balanced' : (c.pettyOver > 0 ? 'over ' : 'short ') + money(Math.abs(c.pettyOver))}` : 'Not counted'}</span></summary>
      <div class="pgrid"><div><h4>Coin rolls</h4>${C.rolls.map(([n, v]) => `<label class="prow"><span>${h(n)}</span><input type="number" inputmode="numeric" min="0" data-act="cash-roll" data-st="${stage}" data-n="${h(n)}" value="${h((P.rolls || {})[n] || '')}" ${dis}><small>${(P.rolls || {})[n] ? money(num(P.rolls[n]) * v) : ''}</small></label>`).join('')}
      <h4>Loose cash</h4>${C.denoms.map(v => `<label class="prow"><span>${denomLabel(v)}</span><input type="number" inputmode="numeric" min="0" data-act="cash-pq" data-st="${stage}" data-v="${dk(v)}" value="${h((P.q || {})[dk(v)] || '')}" ${dis}><small>${(P.q || {})[dk(v)] ? money(num(P.q[dk(v)]) * v) : ''}</small></label>`).join('')}</div>
      <div><h4>Petty cash out (receipts)</h4>${(P.out || []).map((o, i) => `<div class="prow out"><input type="text" placeholder="What for" data-act="cash-out" data-st="${stage}" data-i="${i}" data-k="desc" value="${h(o.desc)}" ${dis}><input type="number" inputmode="decimal" step="0.01" placeholder="$" data-act="cash-out" data-st="${stage}" data-i="${i}" data-k="amt" value="${h(o.amt)}" ${dis}>${ro ? '' : `<button class="btn small danger" data-act="cash-out-del" data-st="${stage}" data-i="${i}">✕</button>`}</div>`).join('')}
      ${ro ? '' : `<button class="btn small" data-act="cash-out-add" data-st="${stage}">Add receipt</button>`}
      <table class="ptot"><tr><td>Cash total</td><td>${money(c.pettyCash)}</td></tr><tr><td>Receipts</td><td>${money(c.receipts)}</td></tr><tr><th>Total</th><th>${money(c.pettyTotal)}</th></tr><tr><td>Set value</td><td>${money(C.pettySet)}</td></tr><tr class="${c.pettyCounted && c.pettyOver !== 0 ? 'neg' : 'okc'}"><th>Over / (short)</th><th>${c.pettyCounted ? money(c.pettyOver) : ''}</th></tr></table></div></div></details>`;
    html += `<section class="card cash"><label class="notes">Notes (discrepancies, cash removal notes, etc.)<textarea rows="2" data-act="cash-f" data-st="${stage}" data-f="notes" ${dis}>${h(sd.notes)}</textarea></label></section>`;
    if (!ro) html += `<div class="close-box"><button class="btn big primary" data-act="cash-save" data-st="${stage}">${sd.savedAt ? 'Update' : 'Save'} ${STAGES.find(s => s[0] === stage)[1].toLowerCase()} count</button><p class="muted">Saved with tonight's report as the Daily Cash Drawer Report spreadsheet.</p></div>`;
    return html;
  }

  // returns true if handled
  function change(ctx, el) {
    const a = el.dataset.act; if (!a || !a.startsWith('cash-')) return false;
    const sd = stageData(ctx.day, el.dataset.st);
    if (a === 'cash-q') { const d = sd.drawers[el.dataset.d] = sd.drawers[el.dataset.d] || { q: {} }; d.q = d.q || {}; d.q[el.dataset.v] = el.value === '' ? '' : Number(el.value); }
    else if (a === 'cash-use') { const d = sd.drawers[el.dataset.d] = sd.drawers[el.dataset.d] || { q: {} }; d.use = el.checked; }
    else if (a === 'cash-incl') { const d = sd.drawers[el.dataset.d] = sd.drawers[el.dataset.d] || { q: {} }; d.incl = el.checked; }
    else if (a === 'cash-f') sd[el.dataset.f] = el.value;
    else if (a === 'cash-roll') { sd.petty.rolls = sd.petty.rolls || {}; sd.petty.rolls[el.dataset.n] = el.value === '' ? '' : Number(el.value); }
    else if (a === 'cash-pq') { sd.petty.q = sd.petty.q || {}; sd.petty.q[el.dataset.v] = el.value === '' ? '' : Number(el.value); }
    else if (a === 'cash-out') { sd.petty.out[Number(el.dataset.i)][el.dataset.k] = el.value; }
    else return false;
    sd.editedBy = ctx.person(); sd.editedById = ctx.staffId(); sd.editedAt = Date.now();
    return true;
  }
  function click(ctx, el) {
    const a = el.dataset.act; const st = el.dataset.st;
    if (a === 'cash-stage') { ctx.S.cashStage = st; return true; }
    if (a === 'cash-drawer') { ctx.S.cashDrawer = el.dataset.d; return true; }
    if (!a.startsWith('cash-')) return false;
    const sd = stageData(ctx.day, st);
    if (a === 'cash-out-add') { sd.petty.out = sd.petty.out || []; sd.petty.out.push({ desc: '', amt: '' }); return true; }
    if (a === 'cash-out-del') { sd.petty.out.splice(Number(el.dataset.i), 1); return true; }
    if (a === 'cash-save') { sd.by = ctx.person(); sd.staffId = ctx.staffId(); sd.savedAt = Date.now(); ctx.toast('Count saved'); return true; }
    return false;
  }
  function defaultStage(day) {
    const c = day.cash || {}; if (!(c.start && c.start.savedAt)) return 'start';
    return new Date().getHours() >= 21 || new Date().getHours() < 4 ? 'end' : 'shift';
  }

  // summary lines for the nightly report
  function summary(cfg, day) {
    const rows = []; const flags = [];
    for (const [st, label] of STAGES) {
      const sd = (day.cash || {})[st]; if (!sd || !(sd.savedAt || sd.editedAt)) continue;
      const c = calc(cfg, sd);
      for (const x of c.drawers) if (x.use && x.counted) rows.push([label, x.d.name, money(x.total), money(x.deposit), '']);
      if (st !== 'start') {
        rows.push([label, 'Arryved cash sales', c.arryved === null ? 'not entered' : money(c.arryved), money(c.totalDeposit), c.overShort === null ? '' : money(c.overShort)]);
        if (c.overShort !== null && c.overShort !== 0) flags.push(`${label}: drawers ${c.overShort > 0 ? 'over' : 'short'} ${money(Math.abs(c.overShort))} vs Arryved cash sales`);
        if (c.arryved === null) flags.push(`${label}: Arryved cash sales not entered`);
      }
      if (c.pettyCounted) { rows.push([label, 'Petty cash', money(c.pettyTotal), '', money(c.pettyOver)]); if (c.pettyOver !== 0) flags.push(`${label}: petty cash ${c.pettyOver > 0 ? 'over' : 'short'} ${money(Math.abs(c.pettyOver))}`); }
      if (!sd.savedAt) flags.push(`${label}: count started but not saved`);
      rows.push([label, 'Counted by', sd.by || sd.editedBy || '', '', '']);
    }
    if (!(day.cash && day.cash.end && day.cash.end.savedAt)) flags.push('End-of-day cash count not saved');
    return { rows, flags };
  }

  // Spreadsheet in the same layout as "Daily Cash Drawer Report.xlsx", with live formulas.
  function xlsx(cfg, day) {
    const C = cfg.cash; const H = v => ({ v, s: 1 }); const B = v => ({ v, s: 3 });
    const col = i => String.fromCharCode(65 + i);
    const dateLabel = day.date.replace(/-/g, '.');
    const sheets = STAGES.map(([st, label]) => {
      const sd = (day.cash || {})[st] || { drawers: {}, petty: { q: {}, rolls: {}, out: [] } };
      const rows = []; const n = C.denoms.length;
      rows.push([B(`${SHEET[st]} - CASH DRAWER REPORT:`)]);
      rows.push(['DATE', dateLabel, 'EMPLOYEE', sd.by || sd.editedBy || '']);
      const hdr = []; const sub = [];
      C.drawers.forEach(d => { hdr.push(H(d.name + (d.optional && !used(cfg, sd, d) ? ' (not used)' : '')), H(''), H('')); sub.push(H('Value'), H('Quantity'), H('Total')); });
      hdr.push(H('')); sub.push(H('DRAWER RESET VALUE'));
      rows.push(hdr); rows.push(sub);
      const first = 5;
      C.denoms.forEach((v, i) => {
        const r = first + i; const row = [];
        C.drawers.forEach((d, j) => {
          const q = used(cfg, sd, d) ? num(((sd.drawers[d.id] || {}).q || {})[dk(v)]) : 0;
          row.push(v, q, { f: `${col(j * 3)}${r}*${col(j * 3 + 1)}${r}`, v: r2(v * q) });
        });
        row.push(C.reset[dk(v)] || 0); rows.push(row);
      });
      const tr = first + n; const totals = [];
      C.drawers.forEach((d, j) => { const tc = col(j * 3 + 2); const val = r2(C.denoms.reduce((a, v) => a + v * (used(cfg, sd, d) ? num(((sd.drawers[d.id] || {}).q || {})[dk(v)]) : 0), 0)); totals.push('', '', { f: `SUM(${tc}${first}:${tc}${tr - 1})`, v: val }); });
      rows.push(totals);
      const setRow = []; const depRow = [];
      C.drawers.forEach((d, j) => { setRow.push(B(`${d.name} Set Value`), used(cfg, sd, d) ? d.set : 0, ''); const cd = calc(cfg, sd).drawers[j]; depRow.push(B('Cash Deposit'), { f: `${col(j * 3 + 2)}${tr}-${col(j * 3 + 1)}${tr + 1}`, v: cd.use ? cd.deposit : 0 }, ''); });
      rows.push(setRow); rows.push(depRow);
      const c = calc(cfg, sd); const depCells = C.drawers.map((d, j) => incl(cfg, sd, d) ? `${col(j * 3 + 1)}${tr + 2}` : null).filter(Boolean).join('+') || '0';
      rows.push([]);
      rows.push([B('Arryved Cash Sales'), c.arryved === null ? '' : c.arryved]);
      const ar = rows.length;
      rows.push([B('Total Cash Deposit'), { f: depCells, v: c.totalDeposit }, '', C.drawers.filter(d => used(cfg, sd, d) && !incl(cfg, sd, d)).map(d => `${d.name} not included`).join(', ')]);
      rows.push([B('Over/Short'), { f: `B${ar + 1}-B${ar}`, v: c.overShort || 0 }]);
      rows.push([]);
      rows.push([B('Petty Cash')]);
      rows.push([H('Value'), H('Quantity'), H('Total'), H(''), H('Petty Cash Out'), H('Total')]);
      const ps = rows.length + 1; const P = sd.petty || { q: {}, rolls: {}, out: [] };
      const outs = (P.out || []).filter(o => o.desc || o.amt);
      const items = [...C.rolls.map(([nm, v]) => [nm, v, num((P.rolls || {})[nm])]), ...C.denoms.map(v => [v, v, num((P.q || {})[dk(v)])])];
      items.forEach((it, i) => { const r = ps + i; const o = outs[i]; rows.push([typeof it[0] === 'string' ? it[0] : it[0], it[2], { f: `${typeof it[0] === 'string' ? it[1] : 'A' + r}*B${r}`, v: r2(it[1] * it[2]) }, '', o ? o.desc : '', o ? num(o.amt) : '']); });
      const pe = ps + items.length - 1;
      rows.push(['', '', '', '', B('Total'), { f: `SUM(F${ps}:F${pe})`, v: c.receipts }]);
      const rr = rows.length;
      rows.push([B('Cash Total'), '', { f: `SUM(C${ps}:C${pe})`, v: c.pettyCash }]);
      rows.push([B('Receipts:'), '', { f: `F${rr}`, v: c.receipts }]);
      rows.push([B('Total'), '', { f: `C${rr + 1}+C${rr + 2}`, v: c.pettyTotal }]);
      rows.push([B('Petty Cash Set Value'), '', C.pettySet]);
      rows.push([B('Over/(Short)'), '', { f: `C${rr + 3}-C${rr + 4}`, v: c.pettyOver }]);
      if (sd.notes) { rows.push([]); rows.push([B('Notes'), sd.notes]); }
      return { name: SHEET[st], rows, widths: [16, 10, 11, 16, 10, 11, 16, 10, 11, 20] };
    });
    return MiniXLSX.build(sheets);
  }
  return { DEFAULTS, STAGES, view, change, click, calc, summary, xlsx, defaultStage, stageData, money };
})();
