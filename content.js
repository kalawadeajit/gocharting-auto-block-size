// GoCharting Auto Block Size v1.0
// Whenever a chart opens or ANY chart gets a new symbol, its block size is set automatically:
//   Market Profile / TPO chart -> profile formula   (0.05% of price, tiers <250 .01 | <1000 .05 | <4750 .1 | <10000 .5 | <20000 1 | else 5)
//   footprint / orderflow chart -> orderflow formula (0.02% of price, tiers <250 .01 | <1000 .05 | <5000 .1 | <10000 .5 | <20000 1 | else 5)
//   other charts (candles etc.) -> left alone
// Which chart is which comes from GoCharting's own layout data (hook.js), so it works with ANY layout.
// Separate from "MomenTrade - open symbol from dashboard" (v2.8): while that one is busy with a
// dashboard click, this one waits and does not touch the charts.
(function () {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const shown = e => e && e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 0;
  async function waitFor(fn, ms) { const end = Date.now() + ms; for (;;) { const v = fn(); if (v || Date.now() > end) return v; await sleep(100); } }

  // ---------------------------------------------------------------- block size formulas
  function tierBlock(price, pct, tiers) {
    for (const [below, tick] of tiers) if (price < below) return Math.max(1, Math.round(price * pct / tick));
  }
  const orderflowBlock = p => tierBlock(p, 0.0002, [[250, .01], [1000, .05], [5000, .1], [10000, .5], [20000, 1], [Infinity, 5]]);
  const profileBlock = p => tierBlock(p, 0.0005, [[250, .01], [1000, .05], [4750, .1], [10000, .5], [20000, 1], [Infinity, 5]]);

  // ---------------------------------------------------------------- small status box
  let box = null, boxTimer = null;
  function status(text, color) {
    if (!document.body) return;
    if (!box) {
      box = document.createElement('div');
      box.style.cssText = 'position:fixed;z-index:2147483647;bottom:14px;right:14px;padding:7px 12px;border-radius:9px;' +
        'font:600 12px Segoe UI,sans-serif;color:#fff;box-shadow:0 6px 20px rgba(0,0,0,.35);pointer-events:none';
      document.body.appendChild(box);
    }
    box.textContent = 'Auto block: ' + text;
    box.style.background = color || '#7c3aed';
    box.style.display = 'block';
    clearTimeout(boxTimer);
    boxTimer = setTimeout(() => { box.style.display = 'none'; }, 5000);
  }

  // ---------------------------------------------------------------- GoCharting helpers (same proven steps as v2.8)
  function setValue(input, v) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    input.focus();
    setter.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function press(el, key, code, keyCode) {
    for (const type of ['keydown', 'keyup'])
      el.dispatchEvent(new KeyboardEvent(type, { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true }));
  }
  function mouseAt(t, x, y) {
    const o = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, view: window };
    t.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 1 }, o)));
    t.dispatchEvent(new MouseEvent('mousedown', Object.assign({ buttons: 1 }, o)));
    t.dispatchEvent(new PointerEvent('pointerup', Object.assign({ pointerId: 1, pointerType: 'mouse', isPrimary: true }, o)));
    t.dispatchEvent(new MouseEvent('mouseup', o));
    t.dispatchEvent(new MouseEvent('click', o));
  }
  // Select a chart with a click on EMPTY chart area. Classic has a hidden zoom/maximize button low in the
  // chart: clicking it would maximize the chart and change your view - so buttons/links/inputs are avoided.
  const BUTTONISH = 'button,a,input,select,textarea,[role=button],[class*="zoom"],[class*="button"],[class*="Button"],' +
                    '[class*="popover"],[class*="legend"],[class*="market-info"],[class*="toolbar"]';
  function freePoint(root) {
    const r = root.getBoundingClientRect();
    for (const fy of [0.9, 0.82, 0.72, 0.6, 0.5, 0.4])
      for (const fx of [0.5, 0.35, 0.65, 0.2, 0.8]) {
        const x = r.left + r.width * fx, y = r.top + r.height * fy;
        const t = document.elementFromPoint(x, y);
        if (t && root.contains(t) && !t.closest(BUTTONISH)) return [t, x, y];
      }
    return null;
  }
  function selectChart(root) {
    const p = freePoint(root);
    if (!p) throw new Error('no free spot to select chart ' + (rootIdx(root) + 1));
    mouseAt(p[0], p[1], p[2]);
  }
  const tickBox = () => [...document.querySelectorAll('input[aria-label="Tick multiplier"]')].find(shown) ||
    [...document.querySelectorAll('input.interval-window')].find(i => {
      if (!shown(i)) return false;
      const dlg = i.closest('#react-confirm-alert, .react-confirm-alert, [role=dialog]') || i.closest('form') && i.closest('form').parentElement;
      return /block size|tick multiplier/i.test(((dlg && dlg.textContent) || '') + ' ' + ((document.querySelector('#react-confirm-alert') || {}).textContent || ''));
    });
  const escapeKey = () => document.dispatchEvent(new KeyboardEvent('keydown',
    { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true }));
  const allRoots = () => [...document.querySelectorAll('[id^="chart-root-"]')]
    .sort((a, b) => +a.id.replace(/\D/g, '') - +b.id.replace(/\D/g, ''));
  const rootIdx = r => +r.id.replace(/\D/g, '');
  const wide = e => e.getBoundingClientRect().width > 0;
  function selectedIdx() {
    const rs = allRoots(), vis = rs.filter(wide);
    if (vis.length === 1) return rs.indexOf(vis[0]);
    const sel = document.activeElement && document.activeElement.closest && document.activeElement.closest('[id^="chart-root-"]');
    return sel ? rs.indexOf(sel) : -1;
  }
  async function settledIdx(ms) {
    const end = Date.now() + ms;
    let last = -2, same = 0;
    for (;;) {
      const s = selectedIdx();
      same = s === last && s !== -1 ? same + 1 : 0;
      if (same >= 2 || Date.now() > end) return s;
      last = s;
      await sleep(60);
    }
  }
  function tabKey() {
    for (const type of ['keydown', 'keyup'])
      document.body.dispatchEvent(new KeyboardEvent(type, { key: 'Tab', code: 'Tab', keyCode: 9, which: 9, bubbles: true, cancelable: true }));
  }
  async function goToChart(pos) {   // pos = position in allRoots()
    const rs = allRoots(), n = rs.length;
    if (rs.filter(wide).length === n) { selectChart(rs[pos]); await sleep(120); return; }
    let cur = await settledIdx(1500);
    for (let i = 0; i < n + 1 && cur !== pos; i++) {
      tabKey();
      await waitFor(() => { const s = selectedIdx(); return s !== -1 && s !== cur; }, 2000);
      cur = await settledIdx(1500);
    }
    if (cur !== pos) throw new Error('could not switch to chart ' + (pos + 1));
    await sleep(150);
  }
  async function setBlock(pos, value) {
    await goToChart(pos);
    let bx = null;
    const key = (type, kc, cc) => document.body.dispatchEvent(new KeyboardEvent(type,
      { key: ';', code: 'Semicolon', keyCode: kc, charCode: cc, which: kc || cc, bubbles: true, cancelable: true }));
    if (tickBox()) { escapeKey(); await waitFor(() => !tickBox(), 600); }
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    for (let i = 0; i < 3 && !bx; i++) {
      key('keydown', 186, 0); key('keypress', 59, 59); key('keyup', 186, 0);
      bx = await waitFor(tickBox, 900);
    }
    if (!bx) throw new Error('";" block size box did not open');
    await waitFor(() => document.activeElement === tickBox(), 400);
    await sleep(30);
    bx = tickBox() || bx;
    const want = String(value);
    for (let i = 0; i < 5 && bx.value !== want; i++) {
      bx.focus();
      setValue(bx, want);
      bx.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(40);
    }
    if (bx.value !== want) throw new Error('could not type ' + want);
    const form = bx.form || bx.closest('form');
    if (form && form.requestSubmit) form.requestSubmit();
    else {
      press(bx, 'Enter', 'Enter', 13);
      bx.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', code: 'Enter', keyCode: 13, charCode: 13, which: 13, bubbles: true }));
    }
    const classic = bx.classList.contains('interval-window');   // Classic never closes the box itself
    await waitFor(() => !bx.isConnected || !shown(bx), classic ? 150 : 800);
    if (bx.isConnected && shown(bx)) {
      const err = document.querySelector('#react-confirm-alert .error-message');
      if (err && shown(err)) { escapeKey(); throw new Error('GoCharting said "' + err.textContent.trim() + '"'); }
      escapeKey();
      await waitFor(() => !bx.isConnected || !shown(bx), 800);
      if (bx.isConnected && shown(bx)) {
        const host = document.getElementById('react-confirm-alert');
        if (host) host.remove();
        document.body.classList.remove('react-confirm-alert-body-element');
      }
    }
    await sleep(60);
  }

  // ---------------------------------------------------------------- symbol + price of one chart
  // "NSE:ENRIN" / "NSE:ENRIN (5m)" / "NSE:SPOT:ENRIN-EQ" -> "ENRIN"
  const cleanSym = t => String(t || '').replace(/\(.*?\)/g, '').trim().split(/\s+/)[0].split(':').pop().toUpperCase().replace(/-EQ$/, '');
  // V2 terminal: .ohlc-symbol-button   |   Classic terminal: .expanded-market-info ("NSE:ENRIN (5m)")
  const chartSym = root => cleanSym((root.querySelector('.ohlc-symbol-button') ||
                                     root.querySelector('.expanded-market-info') || {}).textContent);
  function titleQuote() {   // "769.3 (3.59%) @ NSE:DLF" -> {sym, price}
    const m = document.title.match(/^\s*([\d,]+(?:\.\d+)?)\s*\(.*@\s*(?:[A-Z_]+:)*([A-Z0-9&_-]+)\s*$/i);
    return m ? { sym: m[2].toUpperCase().replace(/-EQ$/, ''), price: parseFloat(m[1].replace(/,/g, '')) } : null;
  }
  const legendClose = root => {
    const m = (root.textContent || '').match(/\bC\s*:?\s*([\d,]+(?:\.\d+)?)/);
    return m ? parseFloat(m[1].replace(/,/g, '')) : NaN;
  };
  async function priceOf(root, sym) {
    let prev = NaN;
    for (let i = 0; i < 60; i++) {   // up to ~9 s
      if (chartSym(root) !== sym) return NaN;            // symbol changed again meanwhile
      const t = titleQuote();
      if (t && t.sym === sym && t.price > 0) return t.price;   // exact live price of the selected chart
      const c = legendClose(root);
      if (c > 0 && c === prev) return c;                 // legend, once two reads agree
      prev = c;
      await sleep(150);
    }
    return NaN;
  }

  // ---------------------------------------------------------------- layout (from hook.js)
  let layout = null;          // [{idx, kind: 'mp'|'of'|null, tick}]
  window.addEventListener('message', e => {
    if (e.source === window && e.data && e.data.__gcAutoBlock && Array.isArray(e.data.list)) layout = e.data.list;
  });
  const kindOf = idx => { const c = layout && layout.find(x => x.idx === idx); return c ? c.kind : null; };

  // ---------------------------------------------------------------- NSE stocks only (from hook.js)
  const inst = {};            // "NSE:SBIN" -> {exchange, segment, is_index}
  window.addEventListener('message', e => {
    if (e.source === window && e.data && e.data.__gcAutoBlockInst && Array.isArray(e.data.items))
      for (const x of e.data.items) inst[(x.exchange || '').toUpperCase() + ':' + x.symbol] = x;
  });
  const chartExchange = root => {
    const t = ((root.querySelector('.ohlc-symbol-button') || root.querySelector('.expanded-market-info') || {}).textContent || '').trim();
    return t.includes(':') ? t.split(':')[0].trim().toUpperCase() : '';
  };
  const firstSeen = {};
  // 'yes' = NSE cash stock | 'no' = future / index / other exchange | 'wait' = GoCharting has not said yet
  function stockCheck(root, sym) {
    const ex = chartExchange(root);
    if (ex && ex !== 'NSE') return 'no';
    const x = inst['NSE:' + sym];
    if (x) return x.segment === 'SPOT' && !x.is_index ? 'yes' : 'no';
    if (/-I{1,3}$|FUT$/.test(sym)) return 'no';           // continuous / monthly futures, even before the data arrives
    const k = rootIdx(root) + ':' + sym;
    if (!firstSeen[k]) firstSeen[k] = Date.now();
    return Date.now() - firstSeen[k] > 15000 ? 'no' : 'wait';   // never confirmed as a stock: leave it alone
  }
  const whyNot = sym => {
    const x = inst['NSE:' + sym];
    return !x ? 'not confirmed as an NSE stock' : x.is_index ? 'index' : x.segment === 'FUTURE' ? 'future' : x.segment.toLowerCase();
  };
  const savedTick = idx => { const c = layout && layout.find(x => x.idx === idx); return c ? c.tick : null; };

  // ---------------------------------------------------------------- the v2.8 dashboard extension at work?
  function dashboardBusy() {   // v2.8 keeps 'dash_pending' only while it works (the #dash_sym in the URL can stay)
    try {
      const p = JSON.parse(localStorage.getItem('dash_pending') || 'null');
      return !!(p && Date.now() - p.t < 10 * 60 * 1000);
    } catch (e) { return false; }
  }

  // ---------------------------------------------------------------- main loop
  const done = {};            // chart idx -> {sym, value} last block size set (or found) for that symbol
  const fails = {};           // "idx:SYM" -> failed attempts
  let busy = false, dashWasBusy = false;

  // ---------------------------------------------------------------- plan: TPO block size is Pro, orderflow is free
  // MyExtPlan comes from content/plan-helper.js (cached plan written by the extension background/popup).
  // This is a convenience gate: the cache lives in the user's browser. The real source of truth is the server.
  let plan = 'free';
  const refreshPlan = () => MyExtPlan.getCachedPlan().then(p => {
    if (p === plan) return;
    plan = p;
    if (p === 'pro') for (const k of Object.keys(done)) if (done[k].locked) delete done[k];   // just upgraded: do the TPO charts now
  }).catch(() => {});
  refreshPlan();
  MyExtPlan.onPlanChanged(refreshPlan);

  function userTyping() {
    const a = document.activeElement;
    return a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && shown(a);
  }

  async function check() {
    if (busy || !document.body || !layout) return;
    if (dashboardBusy()) { dashWasBusy = true; return; }
    if (dashWasBusy) {        // v2.8 just finished: it already set the blocks for this symbol
      dashWasBusy = false;
      for (const r of allRoots()) if (kindOf(rootIdx(r))) done[rootIdx(r)] = { sym: chartSym(r), value: null };
      return;
    }
    const tq = titleQuote();
    if (!tq || userTyping() || tickBox()) return;        // chart not ready / you are typing / a block box is open
    const todo = [], skipped = new Set(), locked = new Set();
    for (const r of allRoots()) {
      const idx = rootIdx(r), sym = chartSym(r);
      if (!kindOf(idx) || !sym || (done[idx] && done[idx].sym === sym)) continue;
      if (kindOf(idx) === 'mp' && plan !== 'pro') { done[idx] = { sym, value: null, locked: true }; locked.add(sym); continue; }
      const ok = stockCheck(r, sym);
      if (ok === 'yes') todo.push(r);
      else if (ok === 'no') { done[idx] = { sym, value: null }; skipped.add(sym + ' (' + whyNot(sym) + ')'); }
    }
    if (skipped.size) status([...skipped].join(', ') + ' - only NSE stocks get a block size, not changed', '#475569');
    if (locked.size) status([...locked].join(', ') + ' - TPO block size is a Pro feature (click the extension icon to upgrade)', '#b45309');
    if (!todo.length) return;
    busy = true;
    const rs = allRoots();
    let start = rs.filter(wide).length === 1 ? selectedIdx() : -1;
    const out = [], typed = [], syms = new Set();
    try {
      for (const r of todo) {
        const idx = rootIdx(r), sym = chartSym(r), kind = kindOf(idx);
        const price = await priceOf(r, sym);
        if (!(price > 0)) continue;                       // try again on the next check
        syms.add(sym);
        const value = kind === 'mp' ? profileBlock(price) : orderflowBlock(price);
        const first = !done[idx];
        if (first && +savedTick(idx) === value) {         // opened with the right block already: nothing to type
          done[idx] = { sym, value };
          out.push((kind === 'mp' ? 'TPO ' : 'orderflow ') + value + ' ✓');
          continue;
        }
        await setBlock(rs.indexOf(r), value);
        done[idx] = { sym, value };
        typed.push(idx);
        out.push((kind === 'mp' ? 'TPO ' : 'orderflow ') + value);
      }
      if (typed.length && start >= 0) {                  // maximized view: go back to the chart you were on
        await waitFor(() => !tickBox(), 600);
        for (let i = 0; i < 2; i++) {
          if (allRoots().filter(wide).length !== 1) break;
          if ((await settledIdx(1200)) === start) break;
          if (i) await sleep(400);
          try { await goToChart(start); } catch (e) {}
        }
      }
      if (out.length) status([...syms].join('/') + ' · ' + out.join(', '), typed.length ? '#16a34a' : '#475569');
    } catch (e) {
      status('not set - ' + e.message, '#dc2626');
      for (const r of todo) {                              // retry later - at most 3 times per symbol
        const k = rootIdx(r) + ':' + chartSym(r);
        fails[k] = (fails[k] || 0) + 1;
        if (!done[rootIdx(r)] || done[rootIdx(r)].sym !== chartSym(r))
          if (fails[k] >= 3) done[rootIdx(r)] = { sym: chartSym(r), value: null };
      }
      await sleep(3000);
    } finally {
      busy = false;
    }
  }
  setInterval(check, 700);
})();
