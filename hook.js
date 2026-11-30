// GoCharting Auto Block Size - page part.
// Reads the chart layout GoCharting loads/saves (/api/chart) and tells content.js what each chart is:
//   Market Profile / TPO visible  -> "mp"   (profile block)
//   footprint / orderflow visible -> "of"   (orderflow block)
//   anything else                 -> null   (left alone)
// It only READS GoCharting's own requests - nothing is changed or sent anywhere.
(function () {
  const PROFILE = /^(MarketProfile|MARKETPROFILE_TICK)$/;

  function kindOf(c) {
    const charts = (c.config && c.config.charts) || {};
    let mp = false, of = false;
    for (const ch of Object.values(charts)) {
      for (const [id, o] of Object.entries((ch && ch.objects) || {})) {
        if (!o || o.visible === false) continue;
        if (PROFILE.test(o.type)) mp = true;
        if (id === 'MAIN_SERIES' && o.type === 'FOOTPRINT') of = true;
      }
    }
    return mp ? 'mp' : of ? 'of' : null;   // a TPO chart drawn on footprint candles is still a TPO chart
  }

  function send(data, src) {
    try {
      if (typeof data === 'string') data = JSON.parse(data);
      const v = (data && data.payload && data.payload.value) || data;
      let cl = v && v.chartComponentList;
      if (!cl) return;
      const list = Object.entries(cl).map(([k, c]) => {
        if (typeof c === 'string') c = JSON.parse(c);
        return { idx: c.idx != null ? +c.idx : +k, kind: kindOf(c), interval: c.interval || '',
                 tick: c.config && c.config.settings ? c.config.settings.tickMultiplier : null };
      }).sort((a, b) => a.idx - b.idx);
      window.postMessage({ __gcAutoBlock: 1, src, list }, location.origin);
    } catch (e) {}
  }
  const isChartApi = url => /\/api\/chart\b/.test(String(url || ''));
  const isInstApi = url => /\/api\/instruments\/exactSearch\b/.test(String(url || ''));

  // GoCharting looks up every symbol it loads: exchange / segment (SPOT, FUTURE, ...) / is_index.
  // content.js uses it so only NSE cash stocks get a block size (no futures, no indices).
  function sendInst(data) {
    try {
      if (typeof data === 'string') data = JSON.parse(data);
      const res = (data && data.payload && data.payload.results) || [];
      const items = res.filter(x => x && x.symbol).map(x => ({ exchange: x.exchange, segment: x.segment,
                                                               symbol: String(x.symbol).toUpperCase(), is_index: !!x.is_index }));
      if (items.length) window.postMessage({ __gcAutoBlockInst: 1, items }, location.origin);
    } catch (e) {}
  }

  // fetch
  const ofetch = window.fetch;
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : input && input.url;
    if (isChartApi(url) && init && typeof init.body === 'string' && init.body.includes('chartComponentList')) send(init.body, 'save');
    const p = ofetch.apply(this, arguments);
    if (isChartApi(url)) p.then(r => r.clone().json().then(j => send(j, 'load')).catch(() => {})).catch(() => {});
    if (isInstApi(url)) p.then(r => r.clone().json().then(sendInst).catch(() => {})).catch(() => {});
    return p;
  };
  // XMLHttpRequest
  const oopen = XMLHttpRequest.prototype.open, osend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, url) { this.__gcUrl = url; return oopen.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (body) {
    if (isChartApi(this.__gcUrl)) {
      if (typeof body === 'string' && body.includes('chartComponentList')) send(body, 'save');
      this.addEventListener('load', () => { try { send(this.responseText, 'load'); } catch (e) {} });
    }
    if (isInstApi(this.__gcUrl))
      this.addEventListener('load', () => { try { sendInst(this.responseText); } catch (e) {} });
    return osend.apply(this, arguments);
  };
})();
