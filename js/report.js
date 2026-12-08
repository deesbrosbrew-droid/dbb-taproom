// Builds the nightly report (model -> PDF + XLSX).
window.Report = (function () {
  const LISTS = [
    ['bartender-opening', 'Opening: Bartender'], ['manager-opening', 'Opening: Manager / Lead'],
    ['bartender-closing', 'Closing: Bartender'], ['manager-closing', 'Closing: Manager / Lead'],
  ];
  const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const tm = ts => ts ? new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
  const dateObj = d => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd); };
  const longDate = d => dateObj(d).toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  function periodicFor(cfg, date) {
    const d = dateObj(date); const dow = d.getDay();
    return cfg.periodic.filter(p => p.schedule.kind === 'weekly' ? (p.schedule.days || []).includes(dow) : (p.schedule.dow === dow && d.getDate() <= 7));
  }
  function stockValue(cfg, day, id) {
    const s = day.stock && day.stock[id]; if (s && s.v !== '' && s.v != null) return { v: Number(s.v), date: day.date, by: s.by, at: s.at };
    const l = cfg.lastCounts && cfg.lastCounts[id]; if (l && l.v !== '' && l.v != null) return { v: Number(l.v), date: l.date };
    return null;
  }
  const isLow = (item, val) => item.reorder != null && item.reorder !== '' && val && val.v <= Number(item.reorder);
  function vendorTasksFor(cfg, day) {
    const dow = dateObj(day.date).getDay(); const out = [];
    for (const v of cfg.vendors) {
      if (v.orderDay !== null && v.orderDay !== '' && Number(v.orderDay) === dow) {
        const low = cfg.stock.filter(s => s.vendor === v.id && isLow(s, stockValue(cfg, day, s.id))).map(s => `${s.name} (${stockValue(cfg, day, s.id).v} ${s.unit})`);
        out.push({ key: 'o:' + v.id, text: `Place order with ${v.name}${v.contact ? ' (' + v.contact + ')' : ''}`, detail: low.length ? 'Flagged low: ' + low.join(', ') : 'No items flagged low' });
      }
      if (v.deliveryDay !== null && v.deliveryDay !== '' && Number(v.deliveryDay) === dow)
        out.push({ key: 'd:' + v.id, text: `Check in the ${v.name} delivery against the order; note any shorts or damages`, detail: '' });
    }
    return out;
  }
  function coolerStatus(c, v) {
    if (v === '' || v == null || isNaN(Number(v))) return 'missing';
    v = Number(v); if (c.max != null && v > c.max) return 'high'; if (c.min != null && v < c.min) return 'low'; return 'ok';
  }
  function itemComplete(cfg, day, it) {
    const r = (day.readings || {})[it.id] || {};
    if (it.type === 'cash') return !!(((day.cash || {})[it.stage] || {}).savedAt);
    if (it.type === 'temps') return cfg.coolers.every(c => coolerStatus(c, (r[c.id] || {}).v) !== 'missing');
    if (it.type === 'co2') return r.v !== undefined && r.v !== '' && (r.safe === true || r.safe === false);
    if (it.type === 'sanitizer') return r.v !== undefined && r.v !== '' && !!r.time;
    if (it.type === 'text') return !!((day.text || {})[it.key] || '').trim();
    return !!(day.checks || {})[it.id];
  }
  // Runs of >= 6 check-offs by the same person within 2 minutes.
  function batches(day, lists) {
    const ev = [];
    for (const l of lists) for (const s of l.sections) for (const it of s.items) {
      const c = (day.checks || {})[it.id]; if (c && c.at) ev.push({ at: c.at, by: c.by, list: l.title });
    }
    ev.sort((a, b) => a.at - b.at); const out = []; let i = 0;
    while (i < ev.length) {
      let j = i; while (j + 1 < ev.length && ev[j + 1].by === ev[i].by && ev[j + 1].at - ev[i].at <= 120000) j++;
      if (j - i + 1 >= 6) { out.push({ by: ev[i].by, count: j - i + 1, from: ev[i].at, to: ev[j].at, list: [...new Set(ev.slice(i, j + 1).map(e => e.list))].join(', ') }); i = j + 1; } else i++;
    }
    return out;
  }

  function model(cfg, day) {
    const lists = LISTS.map(([key, title]) => ({ key, title, sections: cfg.checklists[key] || [] }));
    const f = { missing: [], range: [], low: [], unchecked: [], unsigned: [], batches: [], unconfirmed: [] };
    const readingRows = [];
    for (const l of lists) for (const s of l.sections) {
      const so = (day.signoffs || {})[l.key + ':' + s.id] || {};
      if (l.key.startsWith('bartender') && !so.checked) f.unsigned.push(`${l.title} > ${s.title}`);
      for (const it of s.items) {
        const done = itemComplete(cfg, day, it); const r = (day.readings || {})[it.id] || {};
        if (it.required && !done) f.missing.push(`${l.title} > ${it.text}`);
        if (l.key.startsWith('bartender') && it.type !== 'stock' && it.type !== 'text' && !(day.mchecks || {})[it.id]) f.unconfirmed.push(`${l.title} > ${s.title}: ${it.text}`);
        if (!done && !it.required && it.type !== 'stock') f.unchecked.push(`${l.title} > ${s.title}: ${it.text}`);
        if (it.type === 'temps') for (const c of cfg.coolers) {
          const e = r[c.id] || {}; const st = coolerStatus(c, e.v);
          readingRows.push([l.title.split(':')[0], c.name + ' temp', e.v === undefined || e.v === '' ? '' : e.v + '°F', st === 'ok' ? 'OK' : st === 'missing' ? 'MISSING' : (st === 'high' ? 'TOO WARM' : 'TOO COLD'), e.by || '', tm(e.at)]);
          if (st === 'high' || st === 'low') f.range.push(`${l.title.split(':')[0]}: ${c.name} ${e.v}°F (${c.min != null ? c.min + '–' : 'max '}${c.max}°F)`);
        }
        if (it.type === 'co2') {
          readingRows.push([l.title.split(':')[0], 'Walk-in CO2 monitor', r.v === undefined || r.v === '' ? '' : String(r.v), r.safe === true ? 'Safe' : r.safe === false ? 'NOT SAFE' : 'MISSING', r.by || '', tm(r.at)]);
          if (r.safe === false) f.range.push(`${l.title.split(':')[0]}: walk-in CO2 monitor NOT at a safe level (${r.v})`);
        }
        if (it.type === 'sanitizer') readingRows.push([l.title.split(':')[0], 'Sanitizer strip', r.v === undefined || r.v === '' ? '' : r.v + ' ppm', r.time ? 'Tested ' + r.time : 'MISSING', r.by || '', tm(r.at)]);
      }
    }
    const stockRows = cfg.stock.map(s => {
      const own = day.stock && day.stock[s.id]; const val = own && own.v !== '' && own.v != null ? { v: Number(own.v) } : null;
      const low = isLow(s, val); if (low) f.low.push(`${s.name}: ${val.v} ${s.unit} (re-order at ${s.reorder})`);
      const vend = cfg.vendors.find(v => v.id === s.vendor);
      return { s, val, low, vendor: vend ? vend.name : '', by: own ? own.by : '', at: own ? own.at : null };
    });
    f.batches = batches(day, lists);
    const cashSum = window.Cash ? Cash.summary(cfg, day) : { rows: [], flags: [] }; f.cash = cashSum.flags;
    const periodic = periodicFor(cfg, day.date).map(p => ({ p, c: (day.periodic || {})[p.id] }));
    const vendorTasks = vendorTasksFor(cfg, day).map(t => ({ t, c: (day.vendor || {})[t.key] }));
    periodic.forEach(x => { if (!x.c) f.unchecked.push(`Weekly/Monthly (${x.p.role}): ${x.p.text}`); });
    vendorTasks.forEach(x => { if (!x.c) f.unchecked.push(`Orders: ${x.t.text}`); });
    const certs = [];
    const today = dateObj(day.date);
    for (const p of cfg.staff) for (const c of (p.certs || [])) {
      if (!c.expires) continue; const days = Math.round((dateObj(c.expires) - today) / 86400000);
      if (days < 0) certs.push(`${p.name}: ${c.type} EXPIRED ${c.expires}`); else if (days <= (cfg.certWarnDays || 60)) certs.push(`${p.name}: ${c.type} expires ${c.expires} (${days} days)`);
    }
    return { cfg, day, lists, f, cashRows: cashSum.rows, readingRows, stockRows, periodic, vendorTasks, certs, itemComplete: it => itemComplete(cfg, day, it) };
  }

  function pdf(m) {
    const { cfg, day, f } = m; const D = new MiniPDF.Doc({ footer: `${cfg.businessName} Taproom Report, ${day.date}` });
    const RED = '#b03a2e', GRAY = '#666666', GREEN = '#2e7d32';
    D.para(`${cfg.businessName}: Taproom Nightly Report`, { size: 18, bold: true });
    D.para(longDate(day.date), { size: 12, color: GRAY });
    D.para(`Closed ${day.closed ? new Date(day.closed.at).toLocaleString() : ''}${day.closed ? ' by ' + day.closed.by : ''}`, { size: 10, color: GRAY, after: 8 });

    D.heading('Needs attention');
    const groups = [
      ['Missing required entries', f.missing], ['Out-of-range readings', f.range], ['Cash', f.cash], ['Low stock (at or below re-order point)', f.low],
      ['Bartender areas not initialed by a manager', f.unsigned],
      ['Bartender tasks not confirmed by a manager', f.unconfirmed],
      ['Checked off in a batch (6+ items within 2 minutes)', f.batches.map(b => `${b.by}: ${b.count} items between ${tm(b.from)} and ${tm(b.to)} (${b.list})`)],
      ['Certifications expiring or expired', m.certs], ['Tasks not checked off', f.unchecked],
    ];
    let any = false;
    for (const [t, arr] of groups) {
      if (!arr.length) continue; any = true;
      D.para(`${t} (${arr.length})`, { size: 10.5, bold: true, color: t.startsWith('Tasks') ? '#000000' : RED });
      arr.forEach(x => D.para('• ' + x, { size: 9.5, indent: 10 }));
      D.y -= 4;
    }
    if (!any) D.para('Nothing flagged. Every task and reading is complete.', { color: GREEN, bold: true });

    const texts = day.text || {};
    const labels = { otherNeeded: 'Other items needed (bartender)', openingNotes: 'Opening notes', coaching: 'Coaching notes', tomorrowStock: 'Low kegs, low stock, items to order', tomorrowNotes: "86'd items, repairs, incidents" };
    const tRows = Object.keys(labels).filter(k => (texts[k] || '').trim()).map(k => [labels[k], texts[k]]);
    const itemNotes = [];
    for (const l of m.lists) for (const s of l.sections) for (const it of s.items) { const n = (day.notes || {})[it.id]; if (n) itemNotes.push([`${l.title}: ${it.text}`, n]); }
    if (tRows.length || itemNotes.length) { D.heading('Notes'); D.table([{ label: 'Topic', w: 190 }, { label: 'Note', w: 342 }], [...tRows, ...itemNotes]); }

    if (m.cashRows.length) {
      D.heading('Cash drawers');
      D.table([{ label: 'Count', w: 90 }, { label: 'Item', w: 150 }, { label: 'Counted', w: 100 }, { label: 'Deposit', w: 100 }, { label: 'Over / short', w: 92 }], m.cashRows,
        (i, r) => (r[4] && r[4] !== '$0.00' ? { colColor: [null, null, null, null, RED] } : {}), 9);
    }
    D.heading('Readings');
    D.table([{ label: 'When', w: 62 }, { label: 'Reading', w: 140 }, { label: 'Value', w: 70 }, { label: 'Status', w: 90 }, { label: 'By', w: 110 }, { label: 'Time', w: 60 }], m.readingRows,
      (i, r) => (/MISSING|WARM|COLD|NOT SAFE/.test(r[3]) ? { colColor: [null, null, null, RED] } : {}));

    for (const l of m.lists) {
      D.heading(l.title);
      for (const s of l.sections) {
        const so = (day.signoffs || {})[l.key + ':' + s.id] || {};
        const sig = [so.done ? `Done: ${so.done.name} ${tm(so.done.at)}` : '', so.checked ? `Manager checked: ${so.checked.name} ${tm(so.checked.at)}` : (l.key.startsWith('bartender') ? 'Manager check: NOT INITIALED' : '')].filter(Boolean).join('   ');
        D.para(s.title, { size: 11, bold: true }); if (sig) D.para(sig, { size: 8.5, color: so.checked || !l.key.startsWith('bartender') ? GRAY : RED });
        const rows = s.items.filter(it => it.type !== 'stock').map(it => {
          const c = (day.checks || {})[it.id]; const r = (day.readings || {})[it.id] || {}; const done = m.itemComplete(it);
          const tl = it.type === 'temps' ? Object.values(r).filter(e => e && e.at).sort((a, b) => b.at - a.at)[0] : null;
          const who = c ? c.by : tl ? tl.by : (r.by || ''); const at = c ? c.at : tl ? tl.at : r.at;
          const note = (day.notes || {})[it.id] || '';
          const mc = (day.mchecks || {})[it.id]; const isB = l.key.startsWith('bartender');
          const row = [done ? 'Yes' : (it.required ? 'MISSING' : 'No'), it.text + (note ? `  [Note: ${note}]` : ''), who, tm(at)];
          if (isB) row.push(it.type === 'text' ? '' : mc ? `${mc.by} ${tm(mc.at)}` : 'No');
          return row;
        });
        const cols = l.key.startsWith('bartender')
          ? [{ label: 'Done', w: 44 }, { label: 'Task', w: 268 }, { label: 'By', w: 80 }, { label: 'Time', w: 50 }, { label: 'Mgr confirmed', w: 90 }]
          : [{ label: 'Done', w: 52 }, { label: 'Task', w: 330 }, { label: 'By', w: 90 }, { label: 'Time', w: 60 }];
        D.table(cols, rows, (i, r) => ({ colColor: [r[0] !== 'Yes' ? RED : null, null, null, null, r[4] === 'No' ? RED : null] }), 8.5);
      }
    }

    if (m.periodic.length || m.vendorTasks.length) {
      D.heading(`Weekly / monthly and orders (${DOW[dateObj(day.date).getDay()]})`);
      const rows = [...m.periodic.map(x => [x.c ? 'Yes' : 'No', `${x.p.role === 'manager' ? 'Manager' : 'Bartender'}: ${x.p.text}${x.c && x.c.note ? '  [Note: ' + x.c.note + ']' : ''}`, x.c ? x.c.by : '', x.c ? tm(x.c.at) : '']),
        ...m.vendorTasks.map(x => [x.c ? 'Yes' : 'No', `${x.t.text}${x.t.detail ? '. ' + x.t.detail : ''}${x.c && x.c.note ? '  [Note: ' + x.c.note + ']' : ''}`, x.c ? x.c.by : '', x.c ? tm(x.c.at) : ''])];
      D.table([{ label: 'Done', w: 52 }, { label: 'Task', w: 330 }, { label: 'By', w: 90 }, { label: 'Time', w: 60 }], rows, (i, r) => (r[0] !== 'Yes' ? { colColor: [RED] } : {}), 8.5);
    }

    D.heading('Stock check');
    D.table([{ label: 'Area', w: 95 }, { label: 'Item', w: 150 }, { label: 'On hand', w: 75 }, { label: 'Re-order at', w: 75 }, { label: 'Vendor', w: 60 }, { label: 'Status', w: 77 }],
      m.stockRows.map(r => [r.s.area, r.s.name, r.val ? `${r.val.v} ${r.s.unit}` : 'not counted', r.s.reorder != null && r.s.reorder !== '' ? `${r.s.reorder} ${r.s.unit}` : 'not set', r.vendor, r.low ? 'LOW' : (r.val ? 'OK' : '')]),
      (i, r) => (r[5] === 'LOW' ? { fill: '#fbebeb', colColor: [null, null, null, null, null, RED] } : {}), 8.5);

    D.heading('Sign-off');
    for (const role of ['bartender', 'manager']) {
      const sg = (day.signatures || {})[role];
      D.ensure(80); D.para(`${role === 'manager' ? 'Manager' : 'Closing bartender'}: ${sg ? sg.name : 'NOT SIGNED'}${sg ? '  ' + new Date(sg.at).toLocaleString() : ''}`, { bold: true, color: sg ? '#000000' : RED });
      if (sg && sg.img) { D.ensure(64); D.image(sg.img, D.m, D.y - 60, 180, 60); D.y -= 66; }
    }
    return D.output();
  }

  function xlsx(m) {
    const { day, f } = m; const H = v => ({ v, s: 1 }); const R = v => ({ v, s: 2 });
    const sum = [[H('Taproom nightly report'), H(day.date)], ['Closed', day.closed ? new Date(day.closed.at).toLocaleString() + ' by ' + day.closed.by : ''], []];
    const add = (t, arr) => { if (!arr.length) return; sum.push([{ v: `${t} (${arr.length})`, s: 3 }]); arr.forEach(x => sum.push(['', R(x)])); sum.push([]); };
    add('Missing required entries', f.missing); add('Out-of-range readings', f.range); add('Cash', f.cash); add('Low stock', f.low);
    add('Bartender areas not initialed by a manager', f.unsigned);
    add('Bartender tasks not confirmed by a manager', f.unconfirmed);
    add('Checked off in a batch', f.batches.map(b => `${b.by}: ${b.count} items ${tm(b.from)}–${tm(b.to)} (${b.list})`));
    add('Certifications', m.certs);
    if (f.unchecked.length) { sum.push([{ v: `Tasks not checked off (${f.unchecked.length})`, s: 3 }]); f.unchecked.forEach(x => sum.push(['', x])); sum.push([]); }
    const texts = day.text || {};
    Object.entries(texts).forEach(([k, v]) => { if ((v || '').trim()) sum.push([{ v: k, s: 3 }, v]); });
    for (const role of ['bartender', 'manager']) { const sg = (day.signatures || {})[role]; sum.push([{ v: role === 'manager' ? 'Manager signature' : 'Bartender signature', s: 3 }, sg ? `${sg.name}, ${new Date(sg.at).toLocaleString()}` : R('NOT SIGNED')]); }

    const chk = [[H('List'), H('Section'), H('Task'), H('Done'), H('By'), H('Time'), H('Note'), H('Manager confirmed'), H('Section done by'), H('Manager initialed area')]];
    for (const l of m.lists) for (const s of l.sections) {
      const so = (day.signoffs || {})[l.key + ':' + s.id] || {};
      for (const it of s.items) {
        if (it.type === 'stock') continue;
        const c = (day.checks || {})[it.id]; const r = (day.readings || {})[it.id] || {}; const done = m.itemComplete(it);
        const mc = (day.mchecks || {})[it.id];
        chk.push([l.title, s.title, it.text, done ? 'Yes' : R(it.required ? 'MISSING' : 'No'), c ? c.by : (r.by || ''), tm(c ? c.at : r.at), (day.notes || {})[it.id] || '',
          !l.key.startsWith('bartender') || it.type === 'text' ? '' : mc ? `${mc.by} ${tm(mc.at)}` : R('No'),
          so.done ? `${so.done.name} ${tm(so.done.at)}` : '', so.checked ? `${so.checked.name} ${tm(so.checked.at)}` : '']);
      }
    }
    m.periodic.forEach(x => chk.push(['Weekly/Monthly', x.p.role, x.p.text, x.c ? 'Yes' : R('No'), x.c ? x.c.by : '', x.c ? tm(x.c.at) : '', x.c && x.c.note || '', '', '', '']));
    m.vendorTasks.forEach(x => chk.push(['Orders', '', x.t.text + (x.t.detail ? '. ' + x.t.detail : ''), x.c ? 'Yes' : R('No'), x.c ? x.c.by : '', x.c ? tm(x.c.at) : '', x.c && x.c.note || '', '', '', '']));

    const rd = [[H('When'), H('Reading'), H('Value'), H('Status'), H('By'), H('Time')], ...m.readingRows.map(r => r.map((v, i) => (i === 3 && /MISSING|WARM|COLD|NOT/.test(v)) ? R(v) : v))];
    const sk = [[H('Area'), H('Item'), H('On hand'), H('Unit'), H('Re-order at'), H('Vendor'), H('Status'), H('Counted by'), H('Time')],
      ...m.stockRows.map(r => [r.s.area, r.s.name, r.val ? r.val.v : '', r.s.unit, r.s.reorder != null && r.s.reorder !== '' ? Number(r.s.reorder) : '', r.vendor, r.low ? R('LOW') : (r.val ? 'OK' : 'not counted'), r.by || '', tm(r.at)])];
    return MiniXLSX.build([
      { name: 'Summary', rows: sum, widths: [34, 90] },
      { name: 'Checklist', rows: chk, widths: [20, 16, 70, 9, 16, 10, 30, 20, 18, 20], freeze: true },
      { name: 'Readings', rows: rd, widths: [10, 22, 12, 14, 16, 10], freeze: true },
      { name: 'Stock', rows: sk, widths: [18, 24, 10, 10, 12, 12, 12, 16, 10], freeze: true },
    ]);
  }
  return { model, pdf, xlsx, periodicFor, vendorTasksFor, coolerStatus, itemComplete, isLow, LISTS, DOW, longDate, dateObj };
})();
