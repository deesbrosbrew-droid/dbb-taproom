(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const h = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const tm = ts => ts ? new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
  const uid = p => (p || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const clone = o => JSON.parse(JSON.stringify(o));
  const APP_VERSION = '2026-12-29';
  const DOW = Report.DOW;
  const LIST_TITLE = { 'bartender-opening': 'Opening', 'bartender-closing': 'Closing', 'manager-opening': 'Opening', 'manager-closing': 'Closing' };

  // ---------- storage ----------
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('This tablet is out of storage space. Ask a manager to check History.', true); } },
  };
  let cfg = LS.get('tp_config', null) || clone(SEED);
  let day = LS.get('tp_day', null);
  const S = { role: null, person: null, staffId: null, tab: null, admin: false, adminTab: 'staff', adminList: 'bartender-closing', pickRole: null, open: {}, toastAt: 0 };

  const ctx = () => ({ cfg, day, ro: !!(day && day.closed), person, staffId, S, toast, phone: S.phone });
  function saveCfg(backup) { LS.set('tp_config', cfg); if (backup !== false) scheduleBackup(); }
  function saveDay() { day.updated = Date.now(); LS.set('tp_day', day); }

  function businessDate(d) {
    d = new Date((d || new Date()).getTime() - (cfg.dayCutoffHour || 4) * 3600000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function newDay(date) {
    return { date: date || businessDate(), created: Date.now(), checks: {}, notes: {}, readings: {}, stock: {}, text: {}, signoffs: {}, mchecks: {}, periodic: {}, vendor: {}, signatures: {}, closed: null };
  }
  function ensureDay() {
    if (!day) { day = newDay(); saveDay(); return; }
    if (!day.mchecks) day.mchecks = {};
    if (day.closed && day.date !== businessDate()) { day = newDay(); saveDay(); }
  }

  // ---------- small UI helpers ----------
  function toast(msg, bad) {
    const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.classList.add('show'), 10);
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, bad ? 6000 : 3500);
  }
  function modal(html, onMount) {
    const m = document.createElement('div'); m.className = 'modal-bg';
    m.innerHTML = `<div class="modal">${html}</div>`; document.body.appendChild(m);
    const close = () => m.remove();
    m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) close(); });
    if (onMount) onMount(m.querySelector('.modal'), close);
    return close;
  }
  function ask(title, opts) {
    opts = opts || {};
    return new Promise(res => {
      modal(`<h2>${h(title)}</h2>${opts.body || ''}${opts.input !== false ? `<${opts.multiline ? 'textarea rows="4"' : 'input'} class="big" id="askv" type="${opts.type || 'text'}" ${opts.inputmode ? `inputmode="${opts.inputmode}"` : ''} placeholder="${h(opts.placeholder || '')}" value="${h(opts.value || '')}">${opts.multiline ? h(opts.value || '') + '</textarea>' : ''}` : ''}
        <div class="row end"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="askok">${h(opts.ok || 'OK')}</button></div>`, (el, close) => {
        const inp = el.querySelector('#askv'); if (inp) setTimeout(() => inp.focus(), 50);
        el.querySelector('#askok').onclick = () => { const v = inp ? inp.value : true; close(); res(v); };
        el.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => res(null)));
        if (inp && !opts.multiline) inp.addEventListener('keydown', e => { if (e.key === 'Enter') el.querySelector('#askok').click(); });
      });
    });
  }
  const confirmBox = (msg, ok) => ask(msg, { input: false, ok: ok || 'Yes' }).then(v => v === true);
  const initials = n => String(n || '').split(/\s+/).filter(Boolean).map(w => w[0].toUpperCase()).join('').slice(0, 3);

  // ---------- derived ----------
  function staffFor(role) { return cfg.staff.filter(p => (p.roles || []).includes(role)); }
  function certAlerts() {
    const today = Report.dateObj(businessDate()); const out = [];
    for (const p of cfg.staff) for (const c of (p.certs || [])) {
      if (!c.expires) continue; const d = Math.round((Report.dateObj(c.expires) - today) / 86400000);
      if (d < 0) out.push({ p, c, d, level: 'expired' }); else if (d <= (cfg.certWarnDays || 60)) out.push({ p, c, d, level: 'soon' });
    }
    return out;
  }
  function listProgress(key) {
    let done = 0, total = 0;
    for (const s of cfg.checklists[key] || []) for (const it of s.items) { if (it.type === 'stock') continue; total++; if (Report.itemComplete(cfg, day, it)) done++; }
    return { done, total };
  }
  function scheduled(role) {
    const p = Report.periodicFor(cfg, day.date).filter(x => x.role === role);
    const v = role === 'manager' ? Report.vendorTasksFor(cfg, day) : [];
    return { p, v, count: p.length + v.length, done: p.filter(x => day.periodic[x.id]).length + v.filter(x => day.vendor[x.key]).length };
  }

  // ---------- render ----------
  function deviceMode() { return LS.get('tp_device', 'auto'); }
  function isPhone() { const m = deviceMode(); return m === 'phone' || (m === 'auto' && Math.min(screen.width, screen.height, window.innerWidth) < 600); }
  function render() {
    ensureDay();
    S.phone = isPhone(); document.body.classList.toggle('phone', S.phone);
    const app = $('#app'); const y = window.scrollY;
    const ae = document.activeElement;
    // Remember exactly which box has focus (every data- attribute: drawer, denomination, row…) so it comes back after the redraw.
    const fk = ae && ae.dataset && Object.keys(ae.dataset).length && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)
      ? ae.tagName.toLowerCase() + Object.entries(ae.dataset).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())}="${CSS.escape(v)}"]`).join('') : null;
    app.innerHTML = header() + (S.admin ? adminView() : S.role ? roleView() : homeView());
    window.scrollTo(0, y);
    if (fk) { const n = app.querySelector(fk); if (n && n.focus) n.focus({ preventScroll: true }); }
    mountSpecial();
  }
  let rsTimer = null;
  function renderSoon() { clearTimeout(rsTimer); rsTimer = setTimeout(render, 40); }
  function header() {
    const dbx = DBX.connected();
    const pending = LS.get('tp_pending', []).length;
    return `<header class="top">
      <div class="brand" data-act="home"><span class="logo">DBB</span><span><b>${S.phone ? 'Taproom' : 'Taproom Checklist'}</b><small>${h(S.phone ? Report.dateObj(day.date).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) : Report.longDate(day.date))}</small></span></div>
      <div class="top-r">
        ${pending ? `<button class="chip warn" data-act="retry">${pending} report${pending > 1 ? 's' : ''} not uploaded. Retry</button>` : ''}
        ${S.phone ? `<button class="dot ${dbx ? 'ok' : 'off'}" data-act="dbx-status" aria-label="${dbx ? 'Dropbox connected' : 'Dropbox not connected'}"></button>` : `<button class="chip ${dbx ? 'ok' : 'off'}" data-act="dbx-status" title="Dropbox">${dbx ? 'Dropbox connected' : 'Dropbox not connected: tap to fix'}</button>`}
        ${S.person ? `<button class="chip person" data-act="switch">${h(S.phone ? S.person.split(' ')[0] : S.person)}${S.phone ? '' : ` · ${S.role === 'manager' ? 'Manager / Lead' : 'Bartender'}`} <u>Switch</u></button>` : ''}
        <button class="icon" data-act="admin" aria-label="Admin">⚙</button>
      </div></header>`;
  }
  function homeView() {
    const alerts = certAlerts();
    const stale = !day.closed && day.date !== businessDate();
    let html = `<main class="home">`;
    if (stale) html += `<div class="banner bad">This is the checklist for <b>${h(Report.longDate(day.date))}</b>, which was never closed. A manager should finish it with <b>Close &amp; Save Report</b>, or start today's checklist from Admin &gt; Settings.</div>`;
    if (day.closed) html += `<div class="banner ok">Tonight's checklist was closed and saved at ${tm(day.closed.at)} by ${h(day.closed.by)}. A new checklist starts automatically at ${cfg.dayCutoffHour || 4}:00 AM.</div>`;
    if (!DBX.connected()) { const pend = LS.get('tp_pending', []).length; html += `<div class="banner bad"><b>Dropbox isn't connected on this device.</b> Checklists still save here${pend ? `, and ${pend} closed night${pend > 1 ? 's are' : ' is'} waiting to upload` : ''}. A manager can reconnect in <b>Admin &gt; Settings &gt; Connect Dropbox</b>; waiting reports upload automatically after that.</div>`; }
    if (alerts.length) html += `<div class="banner warn"><b>Certifications:</b> ${alerts.map(a => `${h(a.p.name)}: ${h(a.c.type)} ${a.level === 'expired' ? '<b>expired</b>' : `expires in ${a.d} days`}`).join(' · ')}</div>`;
    if (!S.pickRole) {
      html += `<h1>Who's checking in?</h1><div class="tiles">
        <button class="tile" data-act="pick" data-role="bartender"><span class="t-ic"><svg viewBox="0 0 48 48" width="52" height="52" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"><path d="M10 14h22v26a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3z"/><path d="M32 19h5a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5"/><path d="M10 14c0-4 3-7 7-6 2-3 7-3 9 0 4-1 6 2 6 6" fill="#f3e3c7"/><path d="M16 22v14M22 22v14M27 22v14"/></svg></span>Bartender</button>
        <button class="tile" data-act="pick" data-role="manager"><span class="t-ic"><svg viewBox="0 0 48 48" width="52" height="52" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"><rect x="10" y="8" width="28" height="35" rx="3"/><rect x="17" y="5" width="14" height="7" rx="2" fill="#f3e3c7"/><path d="M16 21l3 3 6-6M16 32l3 3 6-6M29 22h4M29 33h4"/></svg></span>Manager / Lead</button>
        <button class="tile disabled" disabled><span class="t-ic"><svg viewBox="0 0 48 48" width="52" height="52" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><circle cx="20" cy="26" r="13"/><path d="M33 26h11"/><circle cx="20" cy="26" r="5" fill="#f3e3c7"/></svg></span>Kitchen<small>Coming soon</small></button></div>`;
    } else {
      const ppl = staffFor(S.pickRole);
      html += `<h1>${S.pickRole === 'manager' ? 'Manager / Lead' : 'Bartender'}: tap your name</h1><div class="names">
        ${ppl.map(p => `<button class="name" data-act="person" data-pid="${h(p.id)}" data-name="${h(p.name)}">${h(p.name)}</button>`).join('')}
        <button class="name other" data-act="person-other">Someone else…</button></div>
        ${ppl.length ? '' : `<p class="muted">No ${S.pickRole === 'manager' ? 'managers or leads' : 'bartenders'} are set up yet. A manager can add staff in Admin &gt; Staff.</p>`}
        <button class="btn ghost" data-act="unpick">Back</button>`;
    }
    const lists = ['bartender-opening', 'manager-opening', 'bartender-closing', 'manager-closing'].map(k => { const p = listProgress(k); return `<div><span>${k.startsWith('manager') ? 'Manager / Lead' : 'Bartender'} ${LIST_TITLE[k].toLowerCase()}</span><div class="bar"><i style="width:${p.total ? p.done / p.total * 100 : 0}%"></i></div><small>${p.done}/${p.total}</small></div>`; }).join('');
    html += `<section class="today"><h3>Today so far</h3>${lists}</section></main>`;
    return html;
  }
  function tabsFor(role) {
    const sc = scheduled(role);
    const t = [['opening', 'Opening'], ['closing', 'Closing']];
    t.push(['cash', 'Cash', day.cash && day.cash.end && day.cash.end.savedAt ? '✓' : '']);
    if (role === 'manager') t.push(['review', S.phone ? 'Review' : 'Review bartender']);
    t.push(['scheduled', role === 'manager' && !S.phone ? 'Weekly & orders' : 'Weekly', sc.count ? `${sc.done}/${sc.count}` : '']);
    return t;
  }
  function roleView() {
    if (!S.tab) S.tab = new Date().getHours() < 15 && new Date().getHours() >= cfg.dayCutoffHour ? 'opening' : 'closing';
    const tabs = tabsFor(S.role);
    let html = `<nav class="tabs">${tabs.map(([k, l, b]) => `<button class="${S.tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}">${l}${b ? ` <em>${b}</em>` : ''}</button>`).join('')}</nav><main>`;
    if (day.closed) html += `<div class="banner ok">This checklist is closed and saved. Changes now won't be in tonight's report.</div>`;
    if (S.tab === 'opening' || S.tab === 'closing') html += listView(`${S.role}-${S.tab}`, false);
    else if (S.tab === 'cash') html += Cash.view(ctx(), S.cashStage || (S.cashStage = Cash.defaultStage(day)));
    else if (S.tab === 'review') html += reviewView();
    else html += scheduledView();
    if (S.role === 'manager' && S.tab === 'closing' && !day.closed) html += `<div class="close-box"><p>When every area is done and initialed:</p><button class="btn big primary" data-act="close-day">Close &amp; Save Report</button><p class="muted">Builds the PDF and spreadsheet and saves them to Dropbox.</p></div>`;
    return html + '</main>';
  }
  function listView(key, review) {
    const p = listProgress(key);
    let html = `<div class="list-head"><h1>${S.role === 'manager' && !review ? 'Manager / Lead' : 'Bartender'} ${LIST_TITLE[key].toLowerCase()}</h1><div class="bar big"><i style="width:${p.total ? p.done / p.total * 100 : 0}%"></i></div><span>${p.done} of ${p.total} done</span></div>`;
    for (const s of cfg.checklists[key] || []) html += sectionView(key, s, review);
    return html;
  }
  function sectionView(key, s, review) {
    const so = day.signoffs[key + ':' + s.id] || {};
    const items = s.items; const done = items.filter(it => it.type === 'stock' || Report.itemComplete(cfg, day, it)).length;
    const isBart = key.startsWith('bartender');
    const open = review ? S.open[key + s.id] !== false : true;
    const conf = review ? items.filter(it => it.type !== 'stock' && it.type !== 'text' && day.mchecks[it.id]).length : 0;
    const confTotal = items.filter(it => it.type !== 'stock' && it.type !== 'text').length;
    let html = `<section class="card ${done === items.length ? 'complete' : ''}"><div class="sec-head" ${review ? `data-act="toggle" data-k="${key + s.id}"` : ''}><h2>${h(s.title)}</h2><span class="count">${review ? `Bartender ${done}/${items.length} · <b class="${conf === confTotal ? 'okc' : ''}">Confirmed ${conf}/${confTotal}</b>` : `${done}/${items.length}`}</span>${review ? `<span class="caret">${open ? '▾' : '▸'}</span>` : ''}</div>`;
    if (open) html += `<ul class="items">${items.map(it => itemView(it, review)).join('')}</ul>`;
    html += `<div class="signoff">`;
    if (isBart || !review) html += so.done ? `<span class="sig ok">Done: <b>${h(so.done.name)}</b> ${tm(so.done.at)}</span>` : (!review ? `<button class="btn small" data-act="sign" data-k="${key}:${s.id}" data-w="done">Initial this area</button>` : `<span class="sig muted">Not initialed by bartender yet</span>`);
    if (isBart) html += so.checked ? `<span class="sig ok">Manager checked: <b>${h(so.checked.name)}</b> ${tm(so.checked.at)}</span>` : (S.role === 'manager' ? `<button class="btn small mgr" data-act="sign" data-k="${key}:${s.id}" data-w="checked">Manager: initial area</button>` : `<span class="sig muted">Waiting for manager check</span>`);
    html += `</div></section>`;
    return html;
  }
  function stamp(c) { return c ? `<span class="stamp">✓ ${h(c.by)} · ${tm(c.at)}</span>` : ''; }
  function itemView(it, ro) {
    const c = day.checks[it.id]; const note = day.notes[it.id]; const r = day.readings[it.id] || {};
    const cls = ['item', it.highlight ? 'hl' : '', it.required ? 'req' : '', ro ? 'rv' : ''].join(' ');
    const mc = day.mchecks[it.id];
    const noteBtn = ro ? `<button class="mcheck ${mc ? 'on' : ''}" data-act="mcheck" data-id="${it.id}">${mc ? `✓ ${h(initials(mc.by))} ${tm(mc.at)}` : 'Confirm'}</button>` : `<button class="note-btn" data-act="note" data-id="${it.id}" aria-label="Add note">✎</button>`;
    const noteHtml = note ? `<div class="note">Note: ${h(note)}</div>` : '';
    const tag = it.required ? '<span class="req-tag">Required</span>' : '';
    if (it.type === 'temps') {
      return `<li class="${cls} block"><div class="txt">${tag}${h(it.text)}</div><div class="temps">${cfg.coolers.map(cl => {
        const e = r[cl.id] || {}; const st = Report.coolerStatus(cl, e.v);
        return `<label class="temp ${st}"><span>${h(cl.name)}<small>${cl.min != null ? cl.min + '–' : 'flag above '}${cl.max}°F${cl.note ? ' · ' + h(cl.note) : ''}</small></span>
          <input type="number" inputmode="decimal" step="0.1" data-act="temp" data-id="${it.id}" data-c="${cl.id}" value="${e.v != null ? h(e.v) : ''}" ${ro ? 'disabled' : ''}><b>°F</b>
          ${st === 'high' ? '<em>Too warm</em>' : st === 'low' ? '<em>Too cold</em>' : ''}${e.at ? `<small class="who">${h(e.by)} ${tm(e.at)}</small>` : ''}</label>`;
      }).join('')}</div>${noteHtml}${noteBtn}</li>`;
    }
    if (it.type === 'co2') {
      return `<li class="${cls} block"><div class="txt">${tag}${h(it.text)}</div><div class="co2">
        <label>Monitor reading <input type="text" inputmode="decimal" data-act="co2v" data-id="${it.id}" value="${h(r.v || '')}" placeholder="e.g. 800 ppm" ${ro ? 'disabled' : ''}></label>
        <div class="seg"><span>Safe level?</span><button class="${r.safe === true ? 'on ok' : ''}" data-act="co2s" data-id="${it.id}" data-v="1" ${ro ? 'disabled' : ''}>Yes, safe</button><button class="${r.safe === false ? 'on bad' : ''}" data-act="co2s" data-id="${it.id}" data-v="0" ${ro ? 'disabled' : ''}>No: alarm or high</button></div>
        ${r.safe === false ? '<div class="alert">Not safe: leave the walk-in, prop the door open, and call the GM or owners now.</div>' : ''}
        ${r.at ? `<small class="who">${h(r.by)} ${tm(r.at)}</small>` : ''}</div>${noteHtml}${noteBtn}</li>`;
    }
    if (it.type === 'sanitizer') {
      return `<li class="${cls} block"><div class="txt">${tag}${h(it.text)}</div><div class="co2">
        <label>Strip reading (ppm) <input type="number" inputmode="numeric" data-act="sanv" data-id="${it.id}" value="${h(r.v || '')}" ${ro ? 'disabled' : ''}></label>
        <label>Time tested <input type="time" data-act="sant" data-id="${it.id}" value="${h(r.time || '')}" ${ro ? 'disabled' : ''}></label>
        ${ro ? '' : `<button class="btn small ghost" data-act="sannow" data-id="${it.id}">Now</button>`}
        ${r.at ? `<small class="who">${h(r.by)} ${tm(r.at)}</small>` : ''}</div>${noteHtml}${noteBtn}</li>`;
    }
    if (it.type === 'text') {
      return `<li class="${cls} block"><div class="txt">${h(it.text)}</div><textarea rows="2" data-act="text" data-key="${h(it.key)}" ${ro ? 'disabled' : ''} placeholder="Type here">${h(day.text[it.key] || '')}</textarea></li>`;
    }
    if (it.type === 'stock') return `<li class="item block"><div class="txt">${h(it.text)}</div>${stockView(ro)}</li>`;
    if (it.type === 'cash') {
      const sd = (day.cash || {})[it.stage] || {};
      return `<li class="${cls} ${sd.savedAt ? 'done' : ''}"><button class="check" data-act="gocash" data-st="${it.stage}"><span>${sd.savedAt ? '✓' : ''}</span></button><div class="txt" data-act="gocash" data-st="${it.stage}">${h(it.text)}${sd.savedAt ? `<span class="stamp">✓ Count saved by ${h(sd.by)} · ${tm(sd.savedAt)}</span>` : `<span class="golink">Open the Cash tab →</span>`}</div>${noteBtn}</li>`;
    }
    const drawer = it.type === 'drawer' ? `<details class="drawer"><summary>Drawer setup: $200</summary><table>${cfg.drawer.map(([n, c, v]) => `<tr><td>${h(n)}</td><td>${c}</td><td>$${(c * v).toFixed(2)}</td></tr>`).join('')}<tr><th>Total</th><th></th><th>$${cfg.drawer.reduce((a, [, c, v]) => a + c * v, 0).toFixed(2)}</th></tr></table></details>` : '';
    return `<li class="${cls} ${c ? 'done' : ''}"><button class="check" data-act="check" data-id="${it.id}" ${ro ? 'disabled' : ''} aria-label="Check off"><span>${c ? '✓' : ''}</span></button><div class="txt" data-act="check" data-id="${ro ? '' : it.id}">${it.highlight ? '<span class="hl-tag">Health code</span>' : ''}${h(it.text)}${stamp(c)}${drawer}${noteHtml}</div>${noteBtn}</li>`;
  }
  function stockView(ro) {
    const areas = [...new Set(cfg.stock.map(s => s.area))];
    return `<div class="stock">${areas.map(a => `<h4>${h(a)}</h4>${cfg.stock.filter(s => s.area === a).map(s => {
      const e = day.stock[s.id] || {}; const val = e.v !== undefined && e.v !== '' ? { v: Number(e.v) } : null; const low = Report.isLow(s, val);
      return `<label class="srow ${low ? 'low' : ''}"><span class="sn">${h(s.name)}<small>${s.reorder != null && s.reorder !== '' ? `re-order at ${s.reorder} ${h(s.unit)}` : 're-order point not set'}</small></span>
        <input type="number" inputmode="decimal" step="0.25" data-act="stock" data-id="${s.id}" value="${val ? val.v : ''}" ${ro ? 'disabled' : ''}><span class="unit">${h(s.unit)}</span>${low ? '<em>LOW</em>' : ''}</label>`;
    }).join('')}`).join('')}</div>`;
  }
  function reviewView() {
    let html = `<p class="muted">Walk each area and check the bartender's work. Tap <b>Confirm</b> on each task you've checked, then <b>Manager: initial area</b>. Times show when the bartender checked each task off.</p>`;
    for (const key of ['bartender-opening', 'bartender-closing']) {
      const p = listProgress(key);
      html += `<div class="list-head"><h1>Bartender ${LIST_TITLE[key].toLowerCase()}</h1><div class="bar big"><i style="width:${p.total ? p.done / p.total * 100 : 0}%"></i></div><span>${p.done} of ${p.total} done</span></div>`;
      for (const s of cfg.checklists[key]) html += sectionView(key, s, true);
    }
    return html;
  }
  function scheduledView() {
    const sc = scheduled(S.role); const dname = DOW[Report.dateObj(day.date).getDay()];
    if (!sc.count) return `<div class="empty"><h2>Nothing scheduled for ${dname}</h2><p class="muted">Weekly and monthly tasks${S.role === 'manager' ? ', vendor orders, and deliveries' : ''} show up here on their day.</p></div>`;
    let html = `<div class="list-head"><h1>${dname}: scheduled tasks</h1></div><section class="card"><ul class="items">`;
    for (const p of sc.p) { const c = day.periodic[p.id]; html += `<li class="item ${c ? 'done' : ''}"><button class="check" data-act="pcheck" data-id="${p.id}"><span>${c ? '✓' : ''}</span></button><div class="txt" data-act="pcheck" data-id="${p.id}">${p.schedule.kind === 'monthly' ? '<span class="tag">Monthly</span>' : '<span class="tag">Weekly</span>'}${h(p.text)}${stamp(c)}${c && c.note ? `<div class="note">Note: ${h(c.note)}</div>` : ''}</div><button class="note-btn" data-act="pnote" data-id="${p.id}">✎</button></li>`; }
    for (const v of sc.v) { const c = day.vendor[v.key]; html += `<li class="item ${c ? 'done' : ''}"><button class="check" data-act="vcheck" data-id="${v.key}"><span>${c ? '✓' : ''}</span></button><div class="txt" data-act="vcheck" data-id="${v.key}"><span class="tag">${v.key[0] === 'o' ? 'Order' : 'Delivery'}</span>${h(v.text)}${v.detail ? `<div class="detail">${h(v.detail)}</div>` : ''}${stamp(c)}${c && c.note ? `<div class="note">Note: ${h(c.note)}</div>` : ''}</div><button class="note-btn" data-act="vnote" data-id="${v.key}">✎</button></li>`; }
    return html + '</ul></section>';
  }

  // ---------- admin ----------
  const ADMIN_TABS = [['staff', 'Staff'], ['lists', 'Checklists'], ['stock', 'Stock'], ['vendors', 'Vendors'], ['schedule', 'Weekly/Monthly'], ['coolers', 'Coolers'], ['cash', 'Cash drawers'], ['settings', 'Settings'], ['history', 'History']];
  const dowSel = (v, attrs) => `<select ${attrs}><option value="">Not set</option>${DOW.map((d, i) => `<option value="${i}" ${v !== null && v !== '' && Number(v) === i ? 'selected' : ''}>${d}</option>`).join('')}</select>`;
  function adminView() {
    let html = `<nav class="tabs admin">${ADMIN_TABS.map(([k, l]) => `<button class="${S.adminTab === k ? 'on' : ''}" data-act="atab" data-tab="${k}">${l}</button>`).join('')}<button data-act="admin-exit" class="exit">Done</button></nav><main class="admin">`;
    const T = S.adminTab;
    if (T === 'staff') {
      html += `<div class="row between"><h1>Staff</h1><div><button class="btn" data-act="print-certs">Print certifications</button> <button class="btn primary" data-act="staff-add">Add person</button></div></div>`;
      html += cfg.staff.length ? '' : '<p class="muted">No staff yet. Add each bartender and manager so they can tap their name.</p>';
      cfg.staff.forEach((p, i) => {
        html += `<section class="card"><div class="row between"><input class="big" data-cfg="staff.${i}.name" value="${h(p.name)}"><button class="btn small danger" data-act="del" data-path="staff" data-i="${i}">Remove</button></div>
          <div class="row"><label class="ck"><input type="checkbox" data-act="role" data-i="${i}" data-role="bartender" ${(p.roles || []).includes('bartender') ? 'checked' : ''}> Bartender</label>
          <label class="ck"><input type="checkbox" data-act="role" data-i="${i}" data-role="manager" ${(p.roles || []).includes('manager') ? 'checked' : ''}> Manager / Lead</label></div>
          <h4>Certifications</h4>${(p.certs || []).map((c, j) => {
            const d = c.expires ? Math.round((Report.dateObj(c.expires) - Report.dateObj(businessDate())) / 86400000) : null;
            const st = d === null ? '' : d < 0 ? '<em class="bad">Expired</em>' : d <= cfg.certWarnDays ? `<em class="warn">Expires in ${d} days</em>` : '<em class="ok">Current</em>';
            return `<div class="row"><select data-cfg="staff.${i}.certs.${j}.type">${['ServSafe Alcohol', 'ServSafe Food Handler', 'ServSafe Manager', 'Other'].map(o => `<option ${c.type === o ? 'selected' : ''}>${o}</option>`).join('')}</select>
              <label>Expires <input type="date" data-cfg="staff.${i}.certs.${j}.expires" value="${h(c.expires || '')}"></label>${st}
              <button class="btn small ghost" data-act="del" data-path="staff.${i}.certs" data-i="${j}">Remove</button></div>`;
          }).join('')}<button class="btn small" data-act="cert-add" data-i="${i}">Add certification</button></section>`;
      });
    } else if (T === 'lists') {
      const keys = Object.keys(LIST_TITLE);
      html += `<div class="row between"><h1>Checklists</h1><select data-act="alist">${keys.map(k => `<option value="${k}" ${S.adminList === k ? 'selected' : ''}>${k.startsWith('manager') ? 'Manager / Lead' : 'Bartender'} ${LIST_TITLE[k].toLowerCase()}</option>`).join('')}</select></div>
        <p class="muted">Edit the wording, reorder, add, or remove tasks. Changes apply right away.</p>`;
      const L = cfg.checklists[S.adminList];
      L.forEach((s, si) => {
        html += `<section class="card"><div class="row between"><input class="big" data-cfg="checklists.${S.adminList}.${si}.title" value="${h(s.title)}">
          <span><button class="btn small ghost" data-act="mv" data-path="checklists.${S.adminList}" data-i="${si}" data-d="-1">↑</button><button class="btn small ghost" data-act="mv" data-path="checklists.${S.adminList}" data-i="${si}" data-d="1">↓</button><button class="btn small danger" data-act="del" data-path="checklists.${S.adminList}" data-i="${si}" data-confirm="Remove the whole ${h(s.title)} section?">Remove section</button></span></div>`;
        s.items.forEach((it, ii) => {
          const p = `checklists.${S.adminList}.${si}.items`;
          html += `<div class="erow"><textarea rows="2" data-cfg="${p}.${ii}.text">${h(it.text)}</textarea>
            <div class="eopts">${it.type !== 'check' ? `<span class="tag">${it.type === 'temps' ? 'Cooler temps' : it.type === 'co2' ? 'CO2 reading' : it.type === 'sanitizer' ? 'Sanitizer reading' : it.type === 'stock' ? 'Stock check' : it.type === 'text' ? 'Text box' : 'Drawer table'}</span>` : ''}
            <label class="ck"><input type="checkbox" data-cfgb="${p}.${ii}.required" ${it.required ? 'checked' : ''}> Required</label>
            <label class="ck"><input type="checkbox" data-cfgb="${p}.${ii}.highlight" ${it.highlight ? 'checked' : ''}> Highlight</label>
            <button class="btn small ghost" data-act="mv" data-path="${p}" data-i="${ii}" data-d="-1">↑</button><button class="btn small ghost" data-act="mv" data-path="${p}" data-i="${ii}" data-d="1">↓</button>
            <button class="btn small danger" data-act="del" data-path="${p}" data-i="${ii}">✕</button></div></div>`;
        });
        html += `<button class="btn small" data-act="item-add" data-si="${si}">Add task</button></section>`;
      });
      html += `<button class="btn" data-act="sec-add">Add section</button>`;
    } else if (T === 'stock') {
      html += `<div class="row between"><h1>Stock items</h1><button class="btn primary" data-act="stock-add">Add item</button></div><p class="muted">Re-order point: the amount on hand that triggers an order, in the item's unit (0.5 = half a case). Items at or below it turn red and go on that vendor's order list.</p>
        <table class="etable"><tr><th>Area</th><th>Item</th><th>Unit</th><th>Re-order at</th><th>Vendor</th><th></th></tr>${cfg.stock.map((s, i) => `<tr>
        <td><input data-cfg="stock.${i}.area" value="${h(s.area)}"></td><td><input data-cfg="stock.${i}.name" value="${h(s.name)}"></td><td><input data-cfg="stock.${i}.unit" value="${h(s.unit)}" size="7"></td>
        <td><input type="number" step="0.25" data-cfgn="stock.${i}.reorder" value="${s.reorder != null ? s.reorder : ''}" style="width:80px"></td>
        <td><select data-cfg="stock.${i}.vendor"><option value="">-</option>${cfg.vendors.map(v => `<option value="${v.id}" ${s.vendor === v.id ? 'selected' : ''}>${h(v.name)}</option>`).join('')}</select></td>
        <td><button class="btn small ghost" data-act="mv" data-path="stock" data-i="${i}" data-d="-1">↑</button><button class="btn small danger" data-act="del" data-path="stock" data-i="${i}">✕</button></td></tr>`).join('')}</table>`;
    } else if (T === 'vendors') {
      html += `<div class="row between"><h1>Vendors</h1><button class="btn primary" data-act="vendor-add">Add vendor</button></div><p class="muted">Order and delivery tasks appear on the manager's Weekly &amp; orders tab on these days.</p>`;
      cfg.vendors.forEach((v, i) => {
        html += `<section class="card grid2"><label>Vendor<input data-cfg="vendors.${i}.name" value="${h(v.name)}"></label><label>Contact (name, phone, email)<input data-cfg="vendors.${i}.contact" value="${h(v.contact)}"></label>
          <label class="span2">What we order<input data-cfg="vendors.${i}.what" value="${h(v.what)}"></label>
          <label>Order day${dowSel(v.orderDay, `data-cfgd="vendors.${i}.orderDay"`)}</label><label>Delivery day${dowSel(v.deliveryDay, `data-cfgd="vendors.${i}.deliveryDay"`)}</label>
          <div class="span2 row end"><button class="btn small danger" data-act="del" data-path="vendors" data-i="${i}">Remove vendor</button></div></section>`;
      });
    } else if (T === 'schedule') {
      html += `<div class="row between"><h1>Weekly &amp; monthly tasks</h1><button class="btn primary" data-act="per-add">Add task</button></div>`;
      cfg.periodic.forEach((p, i) => {
        html += `<section class="card"><div class="row"><select data-cfg="periodic.${i}.role"><option value="bartender" ${p.role === 'bartender' ? 'selected' : ''}>Bartender</option><option value="manager" ${p.role === 'manager' ? 'selected' : ''}>Manager</option></select>
          <input class="grow" data-cfg="periodic.${i}.text" value="${h(p.text)}"><button class="btn small danger" data-act="del" data-path="periodic" data-i="${i}">✕</button></div>
          <div class="row"><select data-act="pkind" data-i="${i}"><option value="weekly" ${p.schedule.kind === 'weekly' ? 'selected' : ''}>Weekly on</option><option value="monthly" ${p.schedule.kind === 'monthly' ? 'selected' : ''}>Monthly, first</option></select>
          ${p.schedule.kind === 'weekly' ? DOW.map((d, di) => `<label class="ck day"><input type="checkbox" data-act="pday" data-i="${i}" data-d="${di}" ${(p.schedule.days || []).includes(di) ? 'checked' : ''}>${d.slice(0, 3)}</label>`).join('')
            : `<select data-act="pdow" data-i="${i}">${DOW.map((d, di) => `<option value="${di}" ${p.schedule.dow === di ? 'selected' : ''}>${d}</option>`).join('')}</select> <span class="muted">of the month</span>`}</div></section>`;
      });
    } else if (T === 'coolers') {
      html += `<h1>Coolers</h1><p class="muted">Readings outside the range are flagged. Leave the low end blank to only flag readings that are too warm.</p><table class="etable"><tr><th>Cooler</th><th>Low °F</th><th>High °F</th><th>Note</th><th></th></tr>${cfg.coolers.map((c, i) => `<tr><td><input data-cfg="coolers.${i}.name" value="${h(c.name)}"></td><td><input type="number" data-cfgn="coolers.${i}.min" value="${c.min != null ? c.min : ''}" style="width:70px"></td><td><input type="number" data-cfgn="coolers.${i}.max" value="${c.max != null ? c.max : ''}" style="width:70px"></td><td><input data-cfg="coolers.${i}.note" value="${h(c.note || '')}"></td><td><button class="btn small danger" data-act="del" data-path="coolers" data-i="${i}">✕</button></td></tr>`).join('')}</table><button class="btn" data-act="cooler-add">Add cooler</button>`;
    } else if (T === 'settings') {
      const dbx = DBX.connected();
      html += `<h1>Settings</h1><section class="card grid2">
        <h3 class="span2">Dropbox</h3>
        <label class="span2">Dropbox app key<input data-cfg="dropboxAppKey" value="${h(cfg.dropboxAppKey)}" placeholder="From the Dropbox App Console"></label>
        <p class="span2 muted">Redirect URI to add in the Dropbox App Console: <code>${h(DBX.redirectUri())}</code></p>
        <label class="span2">Reports folder<input data-cfg="reportsPath" value="${h(cfg.reportsPath)}"></label>
        <p class="span2 muted">Reports save to <code>${h(cfg.reportsPath)}/2026/12-December/2026-12-07 Taproom Report.pdf</code> (and .xlsx).</p>
        ${(() => { const lg = DBX.log(); const pend = LS.get('tp_pending', []); return `<div class="span2 muted">${pend.length ? `<p class="bad-text">${pend.length} closed night(s) waiting to upload: ${pend.map(h).join(', ')}</p>` : ''}${lg.length ? `<p>Recent Dropbox activity: ${lg.slice(0, 5).map(x => `${new Date(x.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}: ${h(x.msg)}`).join(' · ')}</p>` : ''}</div>`; })()}
        <div class="span2 row">${dbx ? `<span class="chip ok">Connected</span><button class="btn" data-act="dbx-off">Disconnect</button><button class="btn" data-act="backup">Back up settings to Dropbox</button><button class="btn" data-act="restore">Restore settings from Dropbox</button>` : `<button class="btn primary" data-act="dbx-on" ${cfg.dropboxAppKey ? '' : 'disabled'}>Connect Dropbox</button>`}</div></section>
        <section class="card grid2"><h3 class="span2">This device</h3>
        <label>Screen layout<select data-act="device"><option value="auto" ${deviceMode() === 'auto' ? 'selected' : ''}>Automatic (${isPhone() ? 'phone' : 'tablet'} detected)</option><option value="phone" ${deviceMode() === 'phone' ? 'selected' : ''}>Phone (e.g. Galaxy A21)</option><option value="tablet" ${deviceMode() === 'tablet' ? 'selected' : ''}>Tablet</option></select></label>
        <p class="muted">Only changes this device. Other phones and tablets keep their own setting.</p><p class="muted span2">App version: <b>${APP_VERSION}</b></p></section>
        <section class="card grid2"><h3 class="span2">Checklist</h3>
        <label>New day starts at (hour, 0–23)<input type="number" min="0" max="12" data-cfgn="dayCutoffHour" value="${cfg.dayCutoffHour}"></label>
        <label>Warn about certifications (days ahead)<input type="number" data-cfgn="certWarnDays" value="${cfg.certWarnDays}"></label>
        <label>Admin PIN<input type="password" inputmode="numeric" data-cfg="pin" value="${h(cfg.pin)}"></label>
        <div class="span2 row"><button class="btn" data-act="export">Download settings file</button><label class="btn">Load settings file<input type="file" accept=".json" data-act="import" hidden></label></div></section>
        <section class="card"><h3>Today's checklist</h3><p class="muted">Business date: ${h(day.date)}${day.closed ? ' (closed)' : ''}</p>
        <div class="row"><button class="btn" data-act="preview">Preview tonight's report</button><button class="btn danger" data-act="reset-day">Start a fresh checklist for today</button></div></section>`;
    } else if (T === 'cash') {
      const C = cfg.cash;
      html += `<h1>Cash drawers</h1><section class="card grid2">
        ${C.drawers.map((d, i) => `<label>${h(d.name)} set value ($)<input type="number" step="1" data-cfgn="cash.drawers.${i}.set" value="${d.set}"></label>`).join('')}
        <label>Petty cash set value ($)<input type="number" step="1" data-cfgn="cash.pettySet" value="${C.pettySet}"></label>
        <label class="span2">Also save the cash report to this Dropbox folder (optional)<input data-cfg="cash.extraPath" value="${h(C.extraPath || '')}" placeholder="/BEN's FOLDER/~Sales and Payroll Posting/~Petty Cash - Cash On Hand"></label></section>
        <section class="card"><h3>Drawer reset quantities</h3><p class="muted">How many of each the drawer should hold after it's reset. The app uses this to tell staff what to pull for the deposit.</p>
        <table class="etable"><tr>${C.denoms.map(v => `<th>${v < 1 ? Math.round(v * 100) + '¢' : '$' + v}</th>`).join('')}<th>Total</th></tr><tr>${C.denoms.map(v => `<td><input type="number" min="0" data-cfgn="cash.reset.${String(v).replace('.', '_')}" value="${C.reset[String(v)] || 0}" style="width:60px"></td>`).join('')}<td><b>$${C.denoms.reduce((a, v) => a + v * (C.reset[String(v)] || 0), 0).toFixed(2)}</b></td></tr></table></section>`;
    } else if (T === 'history') {
      const hist = LS.get('tp_history', []); const pend = LS.get('tp_pending', []);
      html += `<h1>History</h1><p class="muted">The last 30 closed checklists are kept on this tablet. You can download the reports again here.</p>`;
      if (pend.length) html += `<div class="banner warn">${pend.length} report(s) waiting to upload: ${pend.map(h).join(', ')} <button class="btn small" data-act="retry">Retry now</button></div>`;
      html += `<table class="etable"><tr><th>Date</th><th>Closed by</th><th></th></tr>${hist.map((d, i) => `<tr><td>${h(Report.longDate(d.date))}</td><td>${h(d.closed ? d.closed.by : '')}</td><td><button class="btn small" data-act="hdl" data-i="${i}" data-f="pdf">PDF</button> <button class="btn small" data-act="hdl" data-i="${i}" data-f="xlsx">Spreadsheet</button></td></tr>`).join('') || '<tr><td colspan="3" class="muted">Nothing yet</td></tr>'}</table>`;
    }
    return html + '</main>';
  }

  // ---------- cfg path helpers ----------
  function getPath(path) { return path.split('.').reduce((o, k) => o[k], cfg); }
  function setPath(path, v) { const ks = path.split('.').map(k => k.replace(/_/g, '.')); const last = ks.pop(); ks.reduce((o, k) => o[k], cfg)[last] = v; saveCfg(); }

  // ---------- actions ----------
  function person() { return S.person || 'Unknown'; }
  // Every record keeps the person's staff ID beside their name. IDs come from cfg.staff[].id and never change,
  // even when a name is edited. staffId is null for a typed-in name that isn't on the staff list.
  function staffId() { return S.staffId || null; }
  function staffIdByName(n) {
    const k = String(n || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const m = cfg.staff.filter(p => String(p.name || '').trim().replace(/\s+/g, ' ').toLowerCase() === k);
    return k && m.length === 1 ? m[0].id : null;
  }
  let lastChecks = [];
  function nudge() {
    const now = Date.now(); lastChecks = lastChecks.filter(t => now - t < 60000); lastChecks.push(now);
    if (lastChecks.length >= 5 && now - S.toastAt > 600000) { S.toastAt = now; toast('Tip: check each task off as you finish it. Check-off times go on the nightly report.'); }
  }
  function canEdit() { if (day.closed) { toast('This checklist is already closed and saved.', true); return false; } return true; }

  async function onClick(e) {
    const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
    const a = el.dataset.act; const id = el.dataset.id;
    if (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') return;
    if (a === 'cash-stage') { S.cashStage = el.dataset.st; window.scrollTo(0, 0); render(); return; }
    if (a === 'cash-drawer') { S.cashDrawer = el.dataset.d; render(); return; }
    if (a.startsWith('cash-')) { if (!canEdit()) return; if (Cash.click(ctx(), el)) { saveDay(); render(); } return; }
    if (a === 'gocash') { S.tab = 'cash'; S.cashStage = el.dataset.st; window.scrollTo(0, 0); render(); return; }
    switch (a) {
      case 'home': if (!S.admin) { S.role = null; S.person = null; S.staffId = null; S.pickRole = null; S.tab = null; } render(); break;
      case 'pick': S.pickRole = el.dataset.role; render(); break;
      case 'unpick': S.pickRole = null; render(); break;
      case 'person': S.person = el.dataset.name; S.staffId = el.dataset.pid || null; S.role = S.pickRole; S.pickRole = null; S.tab = null; render(); break;
      case 'person-other': { const n = await ask('Your name', { placeholder: 'First and last name' }); if (n && n.trim()) { S.person = n.trim(); S.staffId = staffIdByName(n); S.role = S.pickRole; S.pickRole = null; S.tab = null; render(); } break; }
      case 'switch': S.role = null; S.person = null; S.staffId = null; S.pickRole = null; S.tab = null; S.admin = false; render(); break;
      case 'tab': S.tab = el.dataset.tab; window.scrollTo(0, 0); render(); break;
      case 'toggle': S.open[el.dataset.k] = S.open[el.dataset.k] === false; render(); break;
      case 'mcheck': {
        if (!id || !canEdit()) return;
        if (S.role !== 'manager') { toast('Only a manager can confirm tasks.', true); return; }
        if (day.mchecks[id]) delete day.mchecks[id]; else day.mchecks[id] = { by: person(), staffId: staffId(), at: Date.now() };
        saveDay(); render(); break;
      }
      case 'check': {
        if (!id || !canEdit()) return;
        if (day.checks[id]) { if (day.checks[id].by !== person() && !await confirmBox(`Un-check this? It was checked by ${day.checks[id].by}.`)) return; delete day.checks[id]; }
        else { day.checks[id] = { by: person(), staffId: staffId(), at: Date.now() }; nudge(); }
        saveDay(); render(); break;
      }
      case 'note': { if (!canEdit()) return; const v = await ask('Note for this task', { multiline: true, value: day.notes[id] || '', placeholder: "e.g. out of stock, broken, couldn't finish because…" }); if (v !== null) { if (v.trim()) day.notes[id] = v.trim(); else delete day.notes[id]; saveDay(); render(); } break; }
      case 'co2s': { if (!canEdit()) return; const r = day.readings[id] = day.readings[id] || {}; r.safe = el.dataset.v === '1'; r.by = person(); r.staffId = staffId(); r.at = Date.now(); saveDay(); render(); if (!r.safe) toast('CO2 not safe: leave the walk-in and call the GM or owners now.', true); break; }
      case 'sannow': { if (!canEdit()) return; const r = day.readings[id] = day.readings[id] || {}; const d = new Date(); r.time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; r.by = person(); r.staffId = staffId(); r.at = Date.now(); saveDay(); render(); break; }
      case 'sign': {
        if (!canEdit()) return; const k = el.dataset.k; const w = el.dataset.w;
        day.signoffs[k] = day.signoffs[k] || {}; day.signoffs[k][w] = { name: person(), staffId: staffId(), initials: initials(person()), at: Date.now() };
        saveDay(); render(); break;
      }
      case 'pcheck': case 'vcheck': {
        if (!canEdit()) return; const store = a === 'pcheck' ? day.periodic : day.vendor;
        if (store[id]) delete store[id]; else store[id] = { by: person(), staffId: staffId(), at: Date.now() }; saveDay(); render(); break;
      }
      case 'pnote': case 'vnote': {
        if (!canEdit()) return; const store = a === 'pnote' ? day.periodic : day.vendor;
        const v = await ask('Note', { multiline: true, value: (store[id] || {}).note || '' });
        if (v !== null) { store[id] = store[id] || { by: person(), staffId: staffId(), at: Date.now() }; store[id].note = v.trim(); saveDay(); render(); } break;
      }
      case 'close-day': closeDayDialog(); break;
      case 'dbx-status': {
        if (DBX.connected()) { const i = DBX.info() || {}; toast(`Dropbox connected${i.connectedAt ? ' since ' + new Date(i.connectedAt).toLocaleDateString() : ''}.`); break; }
        if (!S.admin) { const pin = await ask('Admin PIN to reconnect Dropbox', { type: 'password', inputmode: 'numeric' }); if (pin === null) return; if (pin !== cfg.pin) { toast('Wrong PIN', true); return; } S.admin = true; }
        S.adminTab = 'settings'; window.scrollTo(0, 0); render(); break;
      }
      case 'retry': retryPending(); break;
      case 'admin': {
        if (S.admin) return;
        const pin = await ask('Admin PIN', { type: 'password', inputmode: 'numeric' });
        if (pin === null) return; if (pin !== cfg.pin) { toast('Wrong PIN', true); return; }
        S.admin = true; render(); break;
      }
      case 'admin-exit': S.admin = false; render(); break;
      case 'atab': S.adminTab = el.dataset.tab; window.scrollTo(0, 0); render(); break;
      case 'del': {
        if (el.dataset.confirm && !await confirmBox(el.dataset.confirm)) return;
        if (!el.dataset.confirm && el.dataset.path === 'staff' && !await confirmBox('Remove this person?')) return;
        getPath(el.dataset.path).splice(Number(el.dataset.i), 1); saveCfg(); render(); break;
      }
      case 'mv': { const arr = getPath(el.dataset.path); const i = Number(el.dataset.i); const j = i + Number(el.dataset.d); if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; saveCfg(); render(); break; }
      case 'staff-add': { const n = await ask('Name', { placeholder: 'First and last name' }); if (n && n.trim()) { cfg.staff.push({ id: uid('p'), name: n.trim(), roles: ['bartender'], certs: [{ type: 'ServSafe Alcohol', expires: '' }, { type: 'ServSafe Food Handler', expires: '' }] }); saveCfg(); render(); } break; }
      case 'cert-add': cfg.staff[Number(el.dataset.i)].certs = cfg.staff[Number(el.dataset.i)].certs || []; cfg.staff[Number(el.dataset.i)].certs.push({ type: 'ServSafe Alcohol', expires: '' }); saveCfg(); render(); break;
      case 'item-add': { const t = await ask('New task', { multiline: true }); if (t && t.trim()) { cfg.checklists[S.adminList][Number(el.dataset.si)].items.push({ id: uid('i'), text: t.trim(), type: 'check' }); saveCfg(); render(); } break; }
      case 'sec-add': { const t = await ask('Section name'); if (t && t.trim()) { cfg.checklists[S.adminList].push({ id: uid('s'), title: t.trim(), items: [] }); saveCfg(); render(); } break; }
      case 'stock-add': cfg.stock.push({ id: uid('k'), area: 'Bar', name: 'New item', unit: 'case', reorder: null, vendor: '' }); saveCfg(); render(); break;
      case 'vendor-add': cfg.vendors.push({ id: uid('v'), name: 'New vendor', what: '', contact: '', orderDay: null, deliveryDay: null }); saveCfg(); render(); break;
      case 'per-add': cfg.periodic.push({ id: uid('p'), role: 'bartender', text: 'New task', schedule: { kind: 'weekly', days: [2] } }); saveCfg(); render(); break;
      case 'cooler-add': cfg.coolers.push({ id: uid('c'), name: 'New cooler', min: 34, max: 40 }); saveCfg(); render(); break;
      case 'print-certs': printCerts(); break;
      case 'dbx-on': try { await DBX.connect(cfg.dropboxAppKey.trim()); } catch (err) { toast(err.message, true); } break;
      case 'dbx-off': if (await confirmBox('Disconnect Dropbox on this tablet?')) { DBX.disconnect(); render(); } break;
      case 'backup': try {
        try { await backupNow(); } catch (err) { if (!err.keepBackup) throw err; if (!await confirmBox("The Dropbox backup has staff who aren't on this device. Replacing it loses their staff IDs. Replace it anyway?", 'Replace backup')) return; await backupNow(true); }
        toast('Settings backed up to Dropbox');
      } catch (err) { toast(err.message, true); } break;
      case 'restore': try {
        const t = await DBX.download(cfg.dropboxAppKey, appPath('settings.json'));
        if (!t) { toast('No settings backup found in Dropbox', true); return; }
        if (!await confirmBox('Replace this tablet\'s settings with the Dropbox backup?')) return;
        const keep = { dropboxAppKey: cfg.dropboxAppKey }; cfg = Object.assign(JSON.parse(t), keep); saveCfg(false); render(); toast('Settings restored');
      } catch (err) { toast(err.message, true); } break;
      case 'export': download(new Blob([JSON.stringify(cfg, null, 2)], { type: 'application/json' }), `taproom-settings-${businessDate()}.json`); break;
      case 'preview': { const m = Report.model(cfg, Object.assign(clone(day), { closed: day.closed || { at: Date.now(), by: '(preview)' } })); download(Report.pdf(m), `PREVIEW ${day.date} Taproom Report.pdf`); break; }
      case 'reset-day': if (await confirmBox('Start a fresh, empty checklist for today? Anything checked off on the current checklist will be lost unless it was already closed and saved.')) { day = newDay(); saveDay(); toast('Fresh checklist started'); render(); } break;
      case 'hdl': { const d = LS.get('tp_history', [])[Number(el.dataset.i)]; if (!d) return; const m = Report.model(cfg, d); const f = el.dataset.f; download(f === 'pdf' ? Report.pdf(m) : Report.xlsx(m), `${d.date} Taproom Report.${f}`); break; }
    }
  }
  function onChange(e) {
    const el = e.target; const a = el.dataset.act;
    if (a && a.startsWith('cash-') && a !== 'cash-stage') { if (!canEdit()) { render(); return; } if (Cash.change(ctx(), el)) { saveDay(); renderSoon(); } return; }
    if (el.dataset.cfg) { setPath(el.dataset.cfg, el.dataset.cfg === 'dropboxAppKey' ? el.value.trim() : el.value); if (el.tagName === 'SELECT' || el.type === 'date' || ['dropboxAppKey', 'reportsPath'].includes(el.dataset.cfg)) render(); return; }
    if (el.dataset.cfgn) { setPath(el.dataset.cfgn, el.value === '' ? null : Number(el.value)); return; }
    if (el.dataset.cfgd) { setPath(el.dataset.cfgd, el.value === '' ? null : Number(el.value)); return; }
    if (el.dataset.cfgb) { setPath(el.dataset.cfgb, el.checked); return; }
    if (!a) return;
    const id = el.dataset.id;
    if (['temp', 'co2v', 'sanv', 'sant', 'stock'].includes(a) && !canEdit()) { render(); return; }
    if (a === 'temp') { const r = day.readings[id] = day.readings[id] || {}; r[el.dataset.c] = { v: el.value === '' ? '' : Number(el.value), by: person(), staffId: staffId(), at: Date.now() }; saveDay(); renderSoon(); const cl = cfg.coolers.find(c => c.id === el.dataset.c); const st = Report.coolerStatus(cl, el.value); if (st === 'high' || st === 'low') toast(`${cl.name} is ${st === 'high' ? 'too warm' : 'too cold'}. Tell the manager.`, true); }
    else if (a === 'co2v' || a === 'sanv' || a === 'sant') { const r = day.readings[id] = day.readings[id] || {}; if (a === 'sant') r.time = el.value; else r.v = el.value; r.by = person(); r.staffId = staffId(); r.at = Date.now(); saveDay(); renderSoon(); }
    else if (a === 'stock') {
      if (el.value === '') delete day.stock[id]; else { day.stock[id] = { v: Number(el.value), by: person(), staffId: staffId(), at: Date.now() }; cfg.lastCounts[id] = { v: Number(el.value), date: day.date }; saveCfg(false); }
      saveDay(); renderSoon();
    }
    else if (a === 'role') { const p = cfg.staff[Number(el.dataset.i)]; p.roles = p.roles || []; const r = el.dataset.role; if (el.checked) { if (!p.roles.includes(r)) p.roles.push(r); } else p.roles = p.roles.filter(x => x !== r); saveCfg(); }
    else if (a === 'alist') { S.adminList = el.value; render(); }
    else if (a === 'device') { LS.set('tp_device', el.value); render(); }
    else if (a === 'pkind') { const p = cfg.periodic[Number(el.dataset.i)]; p.schedule = el.value === 'weekly' ? { kind: 'weekly', days: [2] } : { kind: 'monthly', dow: 1 }; saveCfg(); render(); }
    else if (a === 'pday') { const p = cfg.periodic[Number(el.dataset.i)]; const d = Number(el.dataset.d); p.schedule.days = (p.schedule.days || []).filter(x => x !== d); if (el.checked) p.schedule.days.push(d); p.schedule.days.sort(); saveCfg(); }
    else if (a === 'pdow') { cfg.periodic[Number(el.dataset.i)].schedule.dow = Number(el.value); saveCfg(); }
    else if (a === 'import') {
      const f = el.files[0]; if (!f) return; f.text().then(t => { const j = JSON.parse(t); if (!j.checklists) throw new Error('Not a settings file'); cfg = j; saveCfg(); render(); toast('Settings loaded'); }).catch(err => toast(err.message, true));
    }
  }
  function onInput(e) {
    const el = e.target;
    if (el.dataset.act === 'text') { if (day.closed) return; day.text[el.dataset.key] = el.value; saveDay(); }
  }

  // ---------- signatures, close & save ----------
  function sigPad(canvas) {
    const ctx = canvas.getContext('2d'); const r = canvas.getBoundingClientRect();
    canvas.width = r.width * 2; canvas.height = r.height * 2; ctx.scale(2, 2);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, r.width, r.height); ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.strokeStyle = '#111';
    let drawing = false, empty = true;
    const pos = e => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    canvas.addEventListener('pointerdown', e => { drawing = true; empty = false; canvas.setPointerCapture(e.pointerId); const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); });
    canvas.addEventListener('pointermove', e => { if (!drawing) return; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); });
    canvas.addEventListener('pointerup', () => { drawing = false; });
    return {
      clear() { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, r.width, r.height); empty = true; },
      isEmpty: () => empty,
      data() { const c = document.createElement('canvas'); c.width = 600; c.height = 200; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 200); x.drawImage(canvas, 0, 0, 600, 200); return c.toDataURL('image/jpeg', 0.75); },
    };
  }
  function closeDayDialog() {
    const m = Report.model(cfg, day); const f = m.f;
    const item = (t, arr, cls) => arr.length ? `<details ${cls === 'bad' ? 'open' : ''}><summary class="${cls}">${t}: ${arr.length}</summary><ul>${arr.slice(0, 40).map(x => `<li>${h(x)}</li>`).join('')}${arr.length > 40 ? `<li>…and ${arr.length - 40} more</li>` : ''}</ul></details>` : '';
    const barts = staffFor('bartender');
    modal(`<h2>Close &amp; Save Report</h2>
      <div class="summary">${item('Missing required entries', f.missing, 'bad')}${item('Out-of-range readings', f.range, 'bad')}${item('Low stock', f.low, 'warn')}${item('Bartender areas not initialed by a manager', f.unsigned, 'warn')}${item('Bartender tasks not confirmed by a manager', f.unconfirmed, 'warn')}${item('Cash', f.cash, 'bad')}${item('Tasks not checked off', f.unchecked, 'warn')}
      ${!f.missing.length && !f.range.length && !f.unchecked.length ? '<p class="ok-text">Everything is checked off and every reading is in.</p>' : '<p class="muted">You can still close. Anything missing is flagged on the report.</p>'}</div>
      <div class="sigs"><div><label>Closing bartender <select id="sb">${barts.map(p => `<option value="${h(p.id)}">${h(p.name)}</option>`).join('')}<option value="">Other / none</option></select></label><canvas id="padB"></canvas><button class="btn small ghost" id="clrB">Clear</button></div>
      <div><label>Manager / Lead: <b>${h(person())}</b></label><canvas id="padM"></canvas><button class="btn small ghost" id="clrM">Clear</button></div></div>
      <div class="row end"><button class="btn ghost" data-close>Cancel</button><button class="btn primary big" id="doClose">Close &amp; Save Report</button></div>`, (el, close) => {
      const pb = sigPad(el.querySelector('#padB')); const pm = sigPad(el.querySelector('#padM'));
      el.querySelector('#clrB').onclick = () => pb.clear(); el.querySelector('#clrM').onclick = () => pm.clear();
      el.querySelector('#doClose').onclick = async () => {
        if (pm.isEmpty()) { toast('The manager needs to sign before closing.', true); return; }
        let bid = el.querySelector('#sb').value || null; let bn = bid ? (cfg.staff.find(p => p.id === bid) || {}).name : '';
        if (!bid && !pb.isEmpty()) { bn = ((await ask('Bartender name')) || '').trim() || 'Bartender'; bid = staffIdByName(bn); }
        day.signatures = { manager: { name: person(), staffId: staffId(), img: pm.data(), at: Date.now() } };
        if (!pb.isEmpty()) day.signatures.bartender = { name: bn, staffId: bid, img: pb.data(), at: Date.now() };
        day.closed = { at: Date.now(), by: person(), staffId: staffId() }; saveDay();
        const hist = LS.get('tp_history', []); hist.unshift(clone(day)); LS.set('tp_history', hist.slice(0, 30));
        close(); await saveReport(day); render();
      };
    });
  }
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function reportPath(date, ext) { const [y, mo] = date.split('-'); return `${cfg.reportsPath.replace(/\/+$/, '')}/${y}/${mo}-${MONTHS[Number(mo) - 1]}/${date} Taproom Report.${ext}`; }
  function appPath(name) { return `${cfg.reportsPath.replace(/\/+$/, '')}/_app data/${name}`; }
  // Uploads one closed night (PDF, spreadsheet, cash report, raw data). Throws on failure.
  async function uploadDay(d, setP) {
    const m = Report.model(cfg, d); const pdf = Report.pdf(m); const xlsx = Report.xlsx(m);
    if (!DBX.connected() || !cfg.dropboxAppKey) throw new Error('Dropbox is not connected on this device');
    setP('Uploading the PDF to Dropbox…'); await DBX.upload(cfg.dropboxAppKey, reportPath(d.date, 'pdf'), pdf);
    setP('Uploading the spreadsheet…'); await DBX.upload(cfg.dropboxAppKey, reportPath(d.date, 'xlsx'), xlsx);
    if (d.cash && Object.keys(d.cash).length) {
      setP('Uploading the cash drawer report…'); const cx = Cash.xlsx(cfg, d); const nm = `${d.date.replace(/-/g, '.')} - Daily Cash Drawer Report.xlsx`;
      await DBX.upload(cfg.dropboxAppKey, reportPath(d.date, 'pdf').replace(/[^/]+$/, nm), cx);
      if (cfg.cash.extraPath && cfg.cash.extraPath.trim() && !(d.cashCopied)) { setP('Copying the cash report to Ben\'s folder…'); await DBX.upload(cfg.dropboxAppKey, cfg.cash.extraPath.trim().replace(/\/+$/, '') + '/' + nm, cx, true); d.cashCopied = true; if (day && day.date === d.date) { day.cashCopied = true; saveDay(); } LS.set('tp_history', LS.get('tp_history', []).map(x => x.date === d.date ? Object.assign(x, { cashCopied: true }) : x)); }
    }
    setP('Saving the day\'s data…'); await DBX.upload(cfg.dropboxAppKey, appPath(`days/${d.date}.json`), new Blob([JSON.stringify(d)], { type: 'application/json' }));
    LS.set('tp_pending', LS.get('tp_pending', []).filter(x => x !== d.date)); DBX.note(`Saved report for ${d.date}`);
    return { pdf, xlsx };
  }
  function markPending(d, err) { const pend = LS.get('tp_pending', []); if (!pend.includes(d.date)) pend.push(d.date); LS.set('tp_pending', pend); DBX.note(`Report for ${d.date} not uploaded: ${String(err.message).slice(0, 120)}`); }
  async function saveReport(d) {
    const prog = modal(`<h2>Saving tonight's report…</h2><p id="prog">Building the PDF and spreadsheet</p>`);
    const setP = t => { const p = document.querySelector('#prog'); if (p) p.textContent = t; };
    try {
      const { pdf } = await uploadDay(d, setP);
      prog(); modal(`<h2>Saved</h2><p>Tonight's report is in Dropbox:</p><p><code>${h(reportPath(d.date, 'pdf'))}</code><br><code>${h(reportPath(d.date, 'xlsx'))}</code></p><div class="row end"><button class="btn" id="dl">Download a copy</button><button class="btn primary" data-close>Done</button></div>`, el => { el.querySelector('#dl').onclick = () => { download(pdf, `${d.date} Taproom Report.pdf`); }; });
    } catch (err) {
      markPending(d, err); const m = Report.model(cfg, d);
      prog(); modal(`<h2>Closed, but not uploaded yet</h2><p class="bad-text">${h(err.message)}</p><p>The checklist is closed and saved on this device. It uploads automatically once Dropbox is connected again; you can also tap <b>Retry</b> at the top of the screen. You can download the files now as a backup.</p>
        <div class="row end"><button class="btn" id="dp">Download PDF</button><button class="btn" id="dx">Download spreadsheet</button><button class="btn primary" data-close>OK</button></div>`, el => {
        el.querySelector('#dp').onclick = () => download(Report.pdf(m), `${d.date} Taproom Report.pdf`); el.querySelector('#dx').onclick = () => download(Report.xlsx(m), `${d.date} Taproom Report.xlsx`);
      });
    }
  }
  let retrying = false;
  // Uploads every waiting night with one progress window; stops at the first failure.
  async function retryPending() {
    if (retrying) return; const pend = LS.get('tp_pending', []); if (!pend.length) return;
    retrying = true; const hist = LS.get('tp_history', []);
    const prog = modal(`<h2>Uploading waiting reports…</h2><p id="prog">Starting</p>`);
    const done = []; let fail = null; const missing = [];
    for (const date of [...pend].sort()) {
      const d = hist.find(x => x.date === date); if (!d) { missing.push(date); continue; }
      try { await uploadDay(d, t => { const p = document.querySelector('#prog'); if (p) p.textContent = `${Report.longDate(date)} (${done.length + 1} of ${pend.length}): ${t}`; }); done.push(date); }
      catch (err) { markPending(d, err); fail = err; break; }
    }
    if (missing.length) LS.set('tp_pending', LS.get('tp_pending', []).filter(x => !missing.includes(x)));
    retrying = false; prog();
    modal(`<h2>${fail ? 'Some reports are still waiting' : 'All caught up'}</h2>${done.length ? `<p>Uploaded ${done.length} night${done.length > 1 ? 's' : ''} to Dropbox: ${done.map(x => h(Report.dateObj(x).toLocaleDateString([], { month: 'short', day: 'numeric' }))).join(', ')}.</p>` : ''}${fail ? `<p class="bad-text">${h(fail.message)}</p><p>${LS.get('tp_pending', []).length} still waiting. They'll upload once this is fixed.</p>` : ''}${missing.length ? `<p class="muted">${missing.length} older night(s) were no longer on this device and were skipped: ${missing.map(h).join(', ')}.</p>` : ''}<div class="row end"><button class="btn primary" data-close>OK</button></div>`);
    render();
  }
  function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }

  let backupTimer = null;
  function scheduleBackup() { if (!DBX.connected() || !cfg.dropboxAppKey) return; clearTimeout(backupTimer); backupTimer = setTimeout(() => backupNow().catch(err => { if (err.keepBackup) toast(err.message, true); }), 8000); }
  // A wiped or brand-new device has none of the staff in the Dropbox backup. Never let it replace that backup by itself,
  // or everyone's staff IDs would be lost.
  async function backupNow(force) {
    if (!force) {
      const t = await DBX.download(cfg.dropboxAppKey, appPath('settings.json')); let old = null;
      try { old = t ? JSON.parse(t) : null; } catch (e) { old = null; }
      const theirs = ((old && old.staff) || []).map(p => p.id);
      if (theirs.length && !cfg.staff.some(p => theirs.includes(p.id))) {
        const err = new Error(`Not backed up: the Dropbox backup has ${theirs.length} staff who aren't on this device. Use Restore settings from Dropbox first.`);
        err.keepBackup = true; throw err;
      }
    }
    return DBX.upload(cfg.dropboxAppKey, appPath('settings.json'), new Blob([JSON.stringify(cfg, null, 2)], { type: 'application/json' }));
  }

  function printCerts() {
    const w = window.open('', '_blank');
    const rows = cfg.staff.map(p => (p.certs || []).map(c => {
      const d = c.expires ? Math.round((Report.dateObj(c.expires) - Report.dateObj(businessDate())) / 86400000) : null;
      return `<tr><td>${h(p.name)}</td><td>${h((p.roles || []).join(', '))}</td><td>${h(c.type)}</td><td>${h(c.expires || 'not entered')}</td><td>${d === null ? '' : d < 0 ? '<b style="color:#b03a2e">EXPIRED</b>' : d <= cfg.certWarnDays ? `<b style="color:#b26a00">Expires in ${d} days</b>` : 'Current'}</td></tr>`;
    }).join('')).join('');
    const doc = `<html><head><title>Staff certifications</title><style>body{font:14px system-ui;padding:24px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px 8px;text-align:left}</style></head><body><h2>${h(cfg.businessName)}: staff certifications</h2><p>Printed ${new Date().toLocaleDateString()}</p><table><tr><th>Name</th><th>Role</th><th>Certification</th><th>Expires</th><th>Status</th></tr>${rows}</table><script>print()<\/script></body></html>`;
    if (w) { w.document.write(doc); w.document.close(); } else download(new Blob([doc], { type: 'text/html' }), 'certifications.html');
  }

  function mountSpecial() { }
  // v2: drawer-count steps point at the Cash tab.
  function migrateV2() {
    const mo = cfg.checklists['manager-opening'] || []; const mc = cfg.checklists['manager-closing'] || [];
    for (const s of mo) {
      s.items = s.items.filter(it => !/^Start a new Daily Cash Drawer Report/.test(it.text));
      for (const it of s.items) if (/^Count each drawer to \$200/.test(it.text)) Object.assign(it, { type: 'cash', stage: 'start', required: true, text: 'Count the drawers and petty cash on the Cash tab (Start of day). One drawer on weekdays; two on Friday nights, Saturdays, and Sundays' });
    }
    for (const s of mc) for (const it of s.items) if (/^Count down each cash drawer/.test(it.text)) Object.assign(it, { type: 'cash', stage: 'end', required: true, text: 'Count down each drawer and petty cash on the Cash tab (End of day) and enter the Arryved cash sales' });
    cfg.version = 2; saveCfg(false);
  }

  // ---------- start ----------
  document.addEventListener('click', onClick);
  document.addEventListener('change', onChange);
  document.addEventListener('input', onInput);
  window.addEventListener('focus', () => { const was = day && day.date; ensureDay(); if (day.date !== was) render(); });
  setInterval(() => { const was = day.date; ensureDay(); if (day.date !== was) render(); }, 60000);

  (async function init() {
    // migrate any new seed keys
    for (const k of Object.keys(SEED)) if (cfg[k] === undefined) cfg[k] = clone(SEED[k]);
    if (!cfg.cash) cfg.cash = clone(Cash.DEFAULTS);
    if ((cfg.version || 1) < 2) migrateV2();
    if ((cfg.version || 1) < 3) { if (!cfg.cash.extraPath) cfg.cash.extraPath = Cash.DEFAULTS.extraPath; cfg.version = 3; saveCfg(false); }
    if ((cfg.version || 1) < 4) {
      // v4: rinse out trash cans (bartender closing, Final)
      const bc = cfg.checklists['bartender-closing'] || [];
      if (!bc.some(sec => sec.items.some(it => /rinse out the trash cans/i.test(it.text)))) {
        const sec = bc.find(x => x.items.some(it => /^Empty every trash can/i.test(it.text))) || bc.find(x => x.title === 'Final') || bc[bc.length - 1];
        if (sec) { const i = sec.items.findIndex(it => /^Empty every trash can/i.test(it.text)); sec.items.splice(i < 0 ? sec.items.length : i + 1, 0, { id: uid('i'), text: 'Rinse out the trash cans and let them dry before re-bagging', type: 'check' }); }
      }
      cfg.version = 4; saveCfg();
    }
    if ((cfg.version || 1) < 5) {
      // v5: trash cans in order: empty -> rinse -> re-bag once dry
      for (const sec of cfg.checklists['bartender-closing'] || []) {
        const e = sec.items.find(it => /^Empty every trash can/i.test(it.text));
        const r = sec.items.find(it => /rinse out the trash cans/i.test(it.text));
        if (e && /re-bag/i.test(e.text)) e.text = 'Empty every trash can and take all trash to the dumpster';
        if (r) {
          r.text = 'Rinse out the trash cans and clean the lids';
          if (!sec.items.some(it => /put in new trash bags/i.test(it.text))) sec.items.splice(sec.items.indexOf(r) + 1, 0, { id: uid('i'), text: 'Once the cans are dry, put in new trash bags', type: 'check' });
        }
      }
      cfg.version = 5; saveCfg();
    }
    // Ask the browser to keep this app's data (settings, Dropbox sign-in, unsent reports) even when the phone is low on space.
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    saveCfg(false); ensureDay(); render();
    if (cfg.dropboxAppKey) {
      try { if (await DBX.handleRedirect(cfg.dropboxAppKey.trim())) { toast('Dropbox connected'); S.admin = true; S.adminTab = 'settings'; render(); backupNow().catch(err => { if (err.keepBackup) toast('Dropbox has a saved staff list. Tap Restore settings from Dropbox to bring it back.', true); }); } }
      catch (err) { toast(err.message, true); }
      if (DBX.connected() && LS.get('tp_pending', []).length && navigator.onLine) retryPending();
    }
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      // Pick up new versions right away: check on every open and reload once when a new version takes over.
      const hadController = !!navigator.serviceWorker.controller; let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded && !document.querySelector('.modal-bg')) { reloaded = true; location.reload(); } });
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { r.update(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update(); }); }).catch(() => {});
    }
  })();
  let rzT; window.addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => { if (isPhone() !== S.phone && !document.querySelector('.modal-bg')) render(); }, 300); });
  window.addEventListener('online', () => { if (DBX.connected() && LS.get('tp_pending', []).length) retryPending(); });
})();
