/* Điều khiển giao diện: tải file, ghép cột, tab, bộ lọc, tìm kiếm, vẽ dashboard, sáng/tối */
(function (OI) {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const F = OI.fmt;

  const state = {
    files: [], detect: [], mapping: {}, platform: '', rows: [], hasSub: false,
    sel: { status: null, substatus: null, channel: null, category: null },
    from: '', to: '', q: '', tab: 'overview', bounds: { min: '', max: '' },
    cmp: { mode: '', a: null, b: null, metric: 'gmv', skuF: 'all', skuAll: false },
    skuMetric: 'gmv', skuSort: { k: 'gmv', dir: -1 }, rowLimit: 10, insView: 'plan', last: null, ins: null,
  };
  const COLS = { status: 'status', substatus: 'substatus', channel: 'channel', category: 'category' };
  const STATUS_COLOR = (name) => {
    const f = OI.fold(name);
    if (/\bhuy\b|cancel/.test(f)) return 'var(--rose)';
    if (/da nhan|delivered/.test(f)) return 'var(--green)';
    if (/da giao/.test(f)) return 'var(--teal)';
    if (/hoan thanh|completed/.test(f)) return 'var(--sky)';
    if (/van chuyen|trung chuyen|dang giao|shipped|transit/.test(f)) return 'var(--blue)';
    if (/tra hang|hoan tien|return|refund/.test(f)) return 'var(--amber)';
    return null;
  };
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* trình duyệt chặn lưu trữ */ } },
    del: (k) => { try { localStorage.removeItem(k); } catch (e) { /* bỏ qua */ } },
  };

  /* ================= Sáng / tối ================= */
  function setTheme(t) { document.documentElement.setAttribute('data-theme', t); store.set('oi-theme', t); }
  $$('.theme-toggle').forEach((b) => b.addEventListener('click', () => {
    setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  }));

  /* ================= Tải file ================= */
  const dz = $('#dropzone'), input = $('#file-input'), msg = $('#upload-msg');
  const say = (t, err) => { msg.replaceChildren(document.createTextNode(t)); msg.classList.toggle('err', !!err); };
  const pLabel = (k) => (OI.PLATFORMS[k] ? OI.PLATFORMS[k].label : 'Sàn TMĐT');

  /* Bước 1: chọn nền tảng (nhớ lựa chọn cho lần sau) */
  function choosePlatform(k) {
    state.platform = k;
    $$('.plat').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.p === k)));
    dz.classList.toggle('locked', !k);
    $('#dz-title').textContent = k ? 'Kéo thả file vào đây' : 'Chọn sàn ở bước 1 trước';
    if (k) store.set('oi-platform', k);
    if (k) say('');
  }
  $$('.plat').forEach((b) => b.addEventListener('click', () => choosePlatform(b.dataset.p)));
  { const saved = store.get('oi-platform'); if (saved && OI.PLATFORMS[saved]) choosePlatform(saved); }
  const needPlatform = () => {
    if (state.platform) return false;
    say('Hãy chọn file của bạn là TikTok Shop hay Shopee ở bước 1.', true);
    $('#platforms').scrollIntoView({ block: 'center', behavior: 'smooth' });
    return true;
  };
  dz.addEventListener('click', (ev) => { if (needPlatform()) ev.preventDefault(); });
  ['dragenter', 'dragover'].forEach((e) => dz.addEventListener(e, (ev) => { ev.preventDefault(); dz.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((e) => dz.addEventListener(e, (ev) => { ev.preventDefault(); dz.classList.remove('drag'); }));
  dz.addEventListener('drop', (ev) => { if (!needPlatform()) handleFiles(ev.dataTransfer.files); });
  dz.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (!needPlatform()) input.click(); } });
  input.addEventListener('change', () => { handleFiles(input.files); input.value = ''; });
  // Thả file thẳng vào dashboard cũng được
  document.addEventListener('dragover', (ev) => ev.preventDefault());
  document.addEventListener('drop', (ev) => { if (!dz.contains(ev.target)) { ev.preventDefault(); if (ev.dataTransfer.files.length && !needPlatform()) handleFiles(ev.dataTransfer.files); } });

  async function handleFiles(list) {
    const files = [...list].filter((f) => /\.(xlsx|xls|csv)$/i.test(f.name));
    if (!files.length) return say('Hãy chọn file .xlsx, .xls hoặc .csv', true);
    say('Đang đọc ' + files.length + ' file…');
    try {
      state.files = await Promise.all(files.map(OI.readFile));
      const sniffed = OI.detect(state.files[0].rows, state.platform).sniffed;
      if (sniffed && sniffed !== state.platform) return askPlatform(sniffed);
      parseWith(state.platform);
    } catch (e) { say(e.message || String(e), true); }
  }

  /** File có vẻ thuộc sàn khác với lựa chọn → hỏi lại */
  function askPlatform(sniffed) {
    $('#screen-dash').hidden = true; $('#screen-upload').hidden = false;
    msg.replaceChildren(document.createTextNode('File này có vẻ là file ' + pLabel(sniffed) + ', không phải ' + pLabel(state.platform) + '.'));
    msg.classList.add('err');
    const box = OI.el('div', 'msg-actions');
    const a = OI.el('button', 'btn primary', 'Đọc theo ' + pLabel(sniffed)); a.type = 'button';
    a.onclick = () => { choosePlatform(sniffed); parseWith(sniffed); };
    const b = OI.el('button', 'btn', 'Vẫn đọc theo ' + pLabel(state.platform)); b.type = 'button';
    b.onclick = () => parseWith(state.platform);
    box.append(a, b); msg.append(box);
  }

  function parseWith(platform) {
    const det = state.files.map((f) => OI.detect(f.rows, platform));
    state.detect = det;
    state.mapping = { ...det[0].mapping };
    const miss = OI.missingRequired(state.mapping);
    if (miss.length) { say(''); openMapper('Chưa nhận ra: ' + miss.map((m) => m.label).join(', ') + '. Hãy chọn cột tương ứng.'); return; }
    build();
  }

  function build() {
    const headerRows = state.files.map((f, i) => state.detect[i].headerRow);
    const rows = OI.normalize(state.files, state.mapping, headerRows);
    if (!rows.length) { $('#screen-dash').hidden = true; $('#screen-upload').hidden = false; say('Không tìm thấy dòng đơn hàng nào. Kiểm tra lại file hoặc bấm “Ghép cột”.', true); return; }
    state.rows = rows;
    state.sel = { status: null, substatus: null, channel: null, category: null };
    state.q = ''; $('#q').value = '';
    const ds = rows.map((r) => r.date).filter(Boolean).sort();
    state.bounds = { min: ds[0] || '', max: ds[ds.length - 1] || '' };
    state.cmp.mode = ''; // chọn lại kỳ mặc định cho file mới
    state.from = ''; state.to = '';
    $('#d-from').value = ds[0] || ''; $('#d-to').value = ds[ds.length - 1] || '';
    $('#d-from').min = $('#d-to').min = ds[0] || ''; $('#d-from').max = $('#d-to').max = ds[ds.length - 1] || '';
    state.hasSub = !!state.mapping.substatus;
    const label = pLabel(state.platform);
    $('#side-platform').textContent = label;
    $('#side-foot').textContent = 'Nguồn: ' + state.files.map((f) => f.name).join(', ') + ' · ' + F.int(rows.length) + ' dòng. Dữ liệu chỉ nằm trên trình duyệt này.';
    $('#top-sub').textContent = 'Số liệu đọc trực tiếp từ file ' + label + ' · GMV = cột “' + state.mapping.gmv + '” · số đơn = mã đơn không trùng.';
    document.title = 'Order Insight · ' + label + ' · ' + (ds.length ? F.dmy(ds[0]) + '–' + F.dmy(ds[ds.length - 1]) : '');
    loadTargets();
    buildFilters();
    $('#screen-upload').hidden = true; $('#screen-dash').hidden = false;
    say('');
    const fromHash = (location.hash || '').slice(1);
    setTab(TAB_TITLES[fromHash] ? fromHash : 'overview', true);
  }

  /* ================= Ghép cột ================= */
  function openMapper(hint) {
    const det = state.detect[0];
    $('#mapper-hint').textContent = hint || 'Kiểm tra cột nào trong file ' + pLabel(state.platform) + ' tương ứng với từng trường.';
    const tb = $('#mapper-rows'); tb.replaceChildren();
    const sample = state.files[0].rows.slice(det.headerRow + 1).find((r) => r.some((c) => c !== '' && !/\s.*\s.*\s/.test(String(c)))) || [];
    OI.FIELDS.forEach((f) => {
      const tr = OI.el('tr');
      const td1 = OI.el('td'); td1.append(document.createTextNode(f.label)); if (f.required) td1.append(OI.el('span', 'req', ' *'));
      const sel = OI.el('select'); sel.dataset.key = f.key;
      sel.append(new Option('— không dùng —', ''));
      det.headers.forEach((h) => { if (h) sel.append(new Option(h, h)); });
      sel.value = state.mapping[f.key] || '';
      const ex = OI.el('td', 'ex');
      const showEx = () => { const i = det.headers.indexOf(sel.value); ex.textContent = i >= 0 ? String(sample[i] == null ? '' : sample[i]).slice(0, 60) : ''; };
      sel.addEventListener('change', showEx); showEx();
      const td2 = OI.el('td'); td2.append(sel);
      tr.append(td1, td2, ex); tb.append(tr);
    });
    $('#mapper').hidden = false;
  }
  $('#mapper-close').addEventListener('click', () => { $('#mapper').hidden = true; });
  $('#mapper-apply').addEventListener('click', () => {
    const m = {};
    $$('#mapper-rows select').forEach((s) => { if (s.value) m[s.dataset.key] = s.value; });
    const miss = OI.missingRequired(m);
    if (miss.length) { $('#mapper-hint').textContent = 'Còn thiếu: ' + miss.map((x) => x.label).join(', '); return; }
    state.mapping = m; $('#mapper').hidden = true; build();
  });

  /* ================= Tab & menu ================= */
  const TAB_TITLES = { overview: 'Tổng quan bán hàng', compare: 'So sánh kỳ', insight: 'Insight & đề xuất', product: 'Sản phẩm (SKU)', channel: 'Kênh & khách hàng', orders: 'Đơn hàng & huỷ' };
  function setTab(t, initial) {
    state.tab = t;
    $$('.pane').forEach((p) => { p.hidden = p.dataset.pane !== t; });
    $$('#tabs button').forEach((b) => { b.classList.toggle('on', b.dataset.tab === t); b.setAttribute('aria-selected', String(b.dataset.tab === t)); });
    $$('#nav a[data-tab]').forEach((a) => a.classList.toggle('active', a.dataset.tab === t));
    $('#page-title').textContent = TAB_TITLES[t];
    $$('.daterange').forEach((d) => { d.hidden = t === 'compare'; });
    if (history.replaceState) history.replaceState(null, '', '#' + t);
    $('#side').classList.remove('show');
    update(); // vẽ lại để biểu đồ lấy đúng chiều rộng của tab vừa mở
    if (!initial) window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  $$('#tabs button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
  $$('#nav a[data-tab]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); setTab(a.dataset.tab); }));
  document.addEventListener('click', (e) => { const g = e.target.closest('[data-goto]'); if (g) setTab(g.dataset.goto); });
  const actions = {
    new: () => { $('#screen-dash').hidden = true; $('#screen-upload').hidden = false; say(''); window.scrollTo(0, 0); },
    map: () => openMapper(),
    print: () => window.print(),
  };
  $$('#nav a[data-act]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); $('#side').classList.remove('show'); actions[a.dataset.act](); }));
  $('#burger').addEventListener('click', (e) => { e.stopPropagation(); $('#side').classList.toggle('show'); });
  document.addEventListener('click', (e) => { if (!$('#side').contains(e.target)) $('#side').classList.remove('show'); });

  /* Tên shop trong lời chào (nhớ trên trình duyệt) */
  const shop = $('#shop-name');
  { const n = store.get('oi-shop'); if (n) shop.textContent = n; }
  shop.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); shop.blur(); } });
  shop.addEventListener('blur', () => {
    const v = shop.textContent.replace(/\s+/g, ' ').trim().slice(0, 40);
    shop.textContent = v || 'anh em';
    if (v && v !== 'anh em') store.set('oi-shop', v); else store.del('oi-shop');
  });

  /* ================= Tìm kiếm ================= */
  let qt;
  $('#q').addEventListener('input', (e) => {
    clearTimeout(qt);
    qt = setTimeout(() => { state.q = e.target.value.trim(); syncFilters(); drawTables(state.last); }, 150);
  });
  $('#q').addEventListener('keydown', (e) => { if (e.key === 'Enter' && state.q && state.tab === 'overview') setTab('orders'); });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !$('#screen-dash').hidden) { e.preventDefault(); $('#q').focus(); $('#q').select(); }
  });
  const matchQ = (...vals) => { if (!state.q) return true; const q = OI.fold(state.q); return vals.some((v) => OI.fold(v).includes(q)); };

  /* ================= Bộ lọc ================= */
  function buildFilters() {
    $$('.dd').forEach((dd) => {
      dd.replaceChildren();
      const key = dd.dataset.key, col = COLS[key];
      const cnt = new Map();
      state.rows.forEach((r) => { const v = r[col]; if (!v) return; if (!cnt.has(v)) cnt.set(v, new Set()); cnt.get(v).add(r.order_id); });
      const vals = [...cnt.keys()].sort((a, b) => cnt.get(b).size - cnt.get(a).size);
      dd._vals = vals;
      dd.hidden = (vals.length < 2 && key !== 'status') || (key === 'substatus' && !state.hasSub);
      const btn = OI.el('button'); btn.type = 'button';
      const panel = OI.el('div', 'panel');
      vals.forEach((v) => {
        const l = OI.el('label'); const i = OI.el('input'); i.type = 'checkbox'; i.value = v;
        l.append(i, OI.el('span', null, v), OI.el('span', 'n', cnt.get(v).size + ' đơn'));
        panel.append(l);
        i.addEventListener('change', () => {
          const on = $$('input', panel).filter((x) => x.checked).map((x) => x.value);
          state.sel[key] = on.length === vals.length ? null : on; update();
        });
      });
      const acts = OI.el('div', 'acts');
      const a1 = OI.el('button', null, 'Chọn tất cả'); a1.type = 'button'; a1.onclick = () => { state.sel[key] = null; update(); };
      const a2 = OI.el('button', null, 'Bỏ chọn hết'); a2.type = 'button'; a2.onclick = () => { state.sel[key] = []; update(); };
      acts.append(a1, a2); panel.append(acts);
      btn.addEventListener('click', (e) => { e.stopPropagation(); const o = dd.classList.contains('open'); $$('.dd').forEach((x) => x.classList.remove('open')); if (!o) dd.classList.add('open'); });
      panel.addEventListener('click', (e) => e.stopPropagation());
      dd.append(btn, panel); dd._btn = btn;
    });
  }
  document.addEventListener('click', () => $$('.dd').forEach((x) => x.classList.remove('open')));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { $$('.dd').forEach((x) => x.classList.remove('open')); $('#mapper').hidden = true; } });

  /* Khoảng ngày: chỉ áp dụng khi bấm “Áp dụng” (hoặc Enter) */
  function applyDates() {
    const a = $('#d-from'), b = $('#d-to');
    if ((a.value && !a.validity.valid) || (b.value && !b.validity.valid)) return;
    let from = a.value, to = b.value;
    if (from && to && from > to) { [from, to] = [to, from]; a.value = from; b.value = to; }
    state.from = from === a.min ? '' : from; state.to = to === b.max ? '' : to;
    update();
  }
  $('#btn-apply').addEventListener('click', applyDates);
  ['#d-from', '#d-to'].forEach((id) => $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') applyDates(); }));
  const resetDates = () => { state.from = state.to = ''; $('#d-from').value = $('#d-from').min; $('#d-to').value = $('#d-to').max; };

  $$('#presets .preset').forEach((b) => b.addEventListener('click', () => {
    const p = b.dataset.p;
    state.sel = { status: null, substatus: null, channel: null, category: null };
    resetDates();
    const stVals = $('.dd[data-key=status]')._vals || [], subVals = $('.dd[data-key=substatus]')._vals || [];
    const isC = (v) => /\bhuy\b|cancel/.test(OI.fold(v));
    const isD = (v) => /da giao|da nhan|hoan thanh|delivered|completed/.test(OI.fold(v));
    if (p === 'valid') state.sel.status = stVals.filter((v) => !isC(v));
    if (p === 'cancel') state.sel.status = stVals.filter(isC);
    if (p === 'done') {
      const d = state.hasSub ? subVals.filter(isD) : [];
      if (d.length) state.sel.substatus = d; else state.sel.status = stVals.filter(isD);
    }
    update();
  }));

  function syncFilters() {
    $$('.dd').forEach((dd) => {
      const key = dd.dataset.key, s = state.sel[key], vals = dd._vals || [];
      $$('input', dd).forEach((i) => { i.checked = !s || s.includes(i.value); });
      if (!dd._btn) return;
      dd._btn.replaceChildren(document.createTextNode(dd.dataset.title));
      dd._btn.append(OI.el('span', 'cnt', s ? s.length + '/' + vals.length : 'Tất cả'), OI.el('span', null, '▾'));
    });
    const chips = $('#chips'); chips.replaceChildren(); let any = false;
    const chip = (text, onX) => {
      const c = OI.el('span', 'chip', text);
      if (onX) { const x = OI.el('button', null, '×'); x.type = 'button'; x.title = 'Bỏ'; x.onclick = onX; c.append(x); }
      chips.append(c); any = true;
    };
    $$('.dd').forEach((dd) => {
      const key = dd.dataset.key, s = state.sel[key]; if (!s) return;
      if (!s.length) return chip(dd.dataset.title + ': (không chọn mục nào)', () => { state.sel[key] = null; update(); });
      s.forEach((v) => chip(dd.dataset.title + ': ' + v, () => { state.sel[key] = state.sel[key].filter((y) => y !== v); update(); }));
    });
    if (state.from || state.to) chip('Ngày: ' + F.dmy(state.from || $('#d-from').min) + ' → ' + F.dmy(state.to || $('#d-to').max), () => { resetDates(); update(); });
    if (state.q) chip('Tìm: “' + state.q + '”', () => { state.q = ''; $('#q').value = ''; syncFilters(); drawTables(state.last); });
    if (!any) chips.append(OI.el('span', 'chip none', 'Đang xem toàn bộ đơn. Mở từng bộ lọc để chọn một hoặc nhiều mục.'));
    const isC = (v) => /\bhuy\b|cancel/.test(OI.fold(v));
    const isD = (v) => /da giao|da nhan|hoan thanh|delivered|completed/.test(OI.fold(v));
    const stVals = $('.dd[data-key=status]')._vals || [];
    const s = state.sel, clean = !s.channel && !s.category && !state.from && !state.to;
    $$('#presets .preset').forEach((b) => {
      const p = b.dataset.p; let on = false;
      if (p === 'all') on = clean && !s.status && !s.substatus;
      if (p === 'cancel') on = clean && !s.substatus && s.status && s.status.length && s.status.every(isC) && s.status.length === stVals.filter(isC).length;
      if (p === 'valid') on = clean && !s.substatus && s.status && s.status.length && s.status.every((v) => !isC(v)) && s.status.length === stVals.filter((v) => !isC(v)).length;
      if (p === 'done') on = clean && ((s.substatus && !s.status) || (s.status && !s.substatus)) && [...(s.substatus || s.status)].every(isD);
      b.classList.toggle('on', !!on);
    });
  }

  /* ================= Vẽ ================= */
  function update() {
    if (!state.rows.length) return;
    syncFilters();
    const c = OI.compute(state.rows, state);
    state.last = c;
    const ins = OI.insights(c.scope); state.ins = ins;
    header(c);
    const t = state.tab;
    if (t === 'overview') overview(c, ins);
    if (t === 'compare') compare();
    if (t === 'insight') insight(c, ins);
    if (t === 'product') product(c);
    if (t === 'channel') channel(c);
    if (t === 'orders') orders(c);
  }
  function drawTables(c) {
    if (!c) return;
    if (state.tab === 'overview') topSku(c);
    if (state.tab === 'product') skuTable(c);
    if (state.tab === 'orders') ordersTable(c);
    if (state.tab === 'compare') compare();
  }

  function header(c) {
    $('#p-orders').textContent = F.int(c.A.orders); $('#p-all').textContent = F.int(c.ALL.orders);
    const ctx = $('#ctx'); ctx.replaceChildren();
    const pill = (icon, text) => { const s = OI.el('span'); if (icon === 'live') s.append(OI.el('i', 'live')); else s.insertAdjacentHTML('afterbegin', icon); s.append(document.createTextNode(text)); ctx.append(s); };
    const I = {
      box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8"/></svg>',
      cart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 2-1.6L21 7H6"/></svg>',
      pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s7-6.1 7-12a7 7 0 0 0-14 0c0 5.9 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>',
      user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    };
    pill('live', pLabel(state.platform) + ' · ' + (c.ctx.d0 ? F.dm(c.ctx.d0) + ' – ' + F.dmy(c.ctx.d1) : ''));
    pill(I.box, F.int(c.ctx.skus) + ' SKU');
    pill(I.cart, F.int(c.A.orders) + ' đơn');
    if (c.ctx.provinces) pill(I.pin, F.int(c.ctx.provinces) + ' tỉnh/thành');
    if (c.ctx.creators) pill(I.user, F.int(c.ctx.creators) + ' creator');
  }

  /* ----- Tab Tổng quan ----- */
  function deltaChip(el, cur, prev, opts = {}) {
    el.className = 'delta';
    if (prev == null || cur == null || (!prev && !cur)) { el.textContent = ''; return; }
    let txt, good;
    if (opts.points) {
      const d = (cur - prev) * 100;
      if (Math.abs(d) < 0.05) { el.classList.add('flat'); el.textContent = '● 0 điểm %'; return; }
      txt = (d >= 0 ? '▲ +' : '▼ −') + F.pct(Math.abs(d)).replace('%', ' điểm %'); good = opts.lowerIsBetter ? d <= 0 : d >= 0;
    }
    else {
      if (!prev) { el.textContent = '▲ mới'; return; }
      const d = (cur / prev - 1) * 100; txt = (d >= 0 ? '▲ +' : '▼ −') + F.pct(Math.abs(d)); good = d >= 0;
    }
    if (!good) el.classList.add('bad');
    el.textContent = txt;
  }

  function overview(c, ins) {
    const A = c.A, S = c.S, h = c.halves;
    $('#kc-gmv').textContent = F.short(A.gmv) + ' ₫';
    $('#kc-gmv-s').textContent = 'AOV ' + (A.orders ? F.short(A.gmv / A.orders) + ' ₫' : '–');
    $('#kc-valid').textContent = F.short(A.gmvValid) + ' ₫';
    $('#kc-valid-s').textContent = 'giữ lại ' + F.pct(A.gmv ? (A.gmvValid / A.gmv) * 100 : 0) + ' GMV';
    $('#kc-orders').textContent = F.int(A.orders);
    $('#kc-orders-s').textContent = F.int(A.valid) + ' hợp lệ · ' + (A.orders ? (A.qty / A.orders).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) : '0') + ' SP/đơn';
    $('#kc-cancel').textContent = F.pct(S.cancelRate * 100);
    $('#kc-cancel-s').textContent = F.int(S.cancelled) + '/' + F.int(S.orders) + ' đơn · mất ' + F.short(S.gmv - S.gmvValid) + ' ₫';
    // % thay đổi: so với kỳ liền trước có cùng số ngày (khớp đúng khung thời gian đang xem)
    const D = OI.D, bd = state.bounds;
    const cur = { from: state.from || bd.min, to: state.to || bd.max };
    const len = D.len(cur);
    const prev = { from: D.add(cur.from, -len), to: D.add(cur.from, -1) };
    const P = OI.period(state.rows, state, prev, bd);
    const note = $('#delta-note'); note.replaceChildren(); note.classList.remove('warn');
    const goCmp = () => { const l = OI.el('button', 'link', 'Mở So sánh kỳ →'); l.type = 'button'; l.dataset.goto = 'compare'; return l; };
    if (!P.covered) {
      ['gmv', 'valid', 'orders', 'cancel'].forEach((k) => { $('#kc-' + k + '-d').textContent = ''; });
      note.append(document.createTextNode('Chưa có dữ liệu kỳ trước (' + D.label(prev) + ') nên chưa tính % thay đổi. Tải thêm file kỳ trước, hoặc so các ngày/tuần trong file:'), goCmp());
    } else {
      deltaChip($('#kc-gmv-d'), A.gmv, P.A.gmv);
      deltaChip($('#kc-valid-d'), A.gmvValid, P.A.gmvValid);
      deltaChip($('#kc-orders-d'), A.orders, P.A.orders);
      deltaChip($('#kc-cancel-d'), S.cancelRate, P.S.cancelRate, { points: true, lowerIsBetter: true });
      const part = P.covered < len;
      if (part) note.classList.add('warn');
      note.append(document.createTextNode('% thay đổi: ' + D.label(cur) + ' so với kỳ liền trước ' + D.label(prev) + ' (' + len + ' ngày)' +
        (part ? ' · lưu ý: file chỉ có ' + P.covered + '/' + len + ' ngày của kỳ trước nên % có thể bị phóng đại.' : '.')), goCmp());
    }
    OI.spark($('#kc-gmv-sp'), c.day.map((d) => d.gmv));
    OI.spark($('#kc-valid-sp'), c.day.map((d) => d.gmvValid));
    OI.spark($('#kc-orders-sp'), c.day.map((d) => d.orders));
    OI.spark($('#kc-cancel-sp'), c.day.map((d) => (d.sOrders ? d.sCancelled / d.sOrders : 0)));

    OI.chartDay($('#c-day'), c.day);
    OI.donut($('#c-skumix'), $('#l-skumix'), c.skuMix, {
      value: (d) => d.gmv, fmt: (d) => F.short(d.gmv), center: (t) => F.short(t), sub: 'GMV (₫)', aria: 'Cơ cấu GMV theo SKU',
      color: (d, i) => (d.rest ? 'var(--slate)' : OI.PALETTE[i % OI.PALETTE.length]),
      tip: (d, s) => [['GMV', F.vnd(d.gmv)], ['Số đơn', F.int(d.orders)], ['Tỷ trọng', F.pct(s * 100)]],
    });
    healthCard(c);
    topSku(c);
    kpiTargets(c);
    renderPlan(ins, $('#ov-acts'), 3, false);
  }

  const HICON = {
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6L9 17l-5-5"/></svg>',
    truck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/></svg>',
    ret: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>',
    tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 12l-8 8-9-9V3h8z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
  };
  function healthCard(c) {
    const h = c.health, box = $('#health'); box.replaceChildren();
    // [nhãn, giá trị, ngưỡng tốt, ngưỡng tạm, biểu tượng, ghi chú]
    const items = [
      ['Đơn thành công (không huỷ)', h.validRate, 0.88, 0.75, HICON.ok, ''],
      ['Đã giao / đã nhận', h.doneRate, null, null, HICON.truck, 'trên đơn hợp lệ'],
      ['Không trả hàng / hoàn tiền', h.noReturn, 0.97, 0.93, HICON.ret, ''],
      ['Giá giữ lại sau giảm giá shop', h.priceKeep, 0.85, 0.75, HICON.tag, ''],
    ];
    let warn = false;
    items.forEach(([label, v, good, ok, icon, note]) => {
      if (v == null) return;
      const color = good == null ? 'var(--blue)' : v >= good ? 'var(--green)' : v >= ok ? 'var(--amber)' : 'var(--rose)';
      if (good != null && v < good) warn = true;
      const row = OI.el('div', 'hrow');
      const hi = OI.el('div', 'hi'); hi.insertAdjacentHTML('afterbegin', icon);
      const body = OI.el('div');
      const ht = OI.el('div', 'ht'); const lb = OI.el('span', null, label); if (note) lb.title = note;
      ht.append(lb, OI.el('b', null, F.pct(v * 100)));
      const tr = OI.el('div', 'track'); const fl = OI.el('div', 'fill'); fl.style.width = Math.max(1, v * 100) + '%'; fl.style.background = color; tr.append(fl);
      body.append(ht, tr); row.append(hi, body); box.append(row);
    });
    const tag = $('#health-tag');
    tag.className = 'tag ' + (warn ? 'warn' : 'ok'); tag.textContent = warn ? 'Cần chú ý' : 'Ổn định';
  }

  function topSku(c) {
    const tb = $('#t-top tbody'); tb.replaceChildren();
    const items = [...c.sku].filter((d) => matchQ(d.sku, d.product)).sort((a, b) => b.gmv - a.gmv).slice(0, 5);
    if (!items.length) { const tr = OI.el('tr'); const x = OI.el('td', 'empty', state.q ? 'Không có SKU khớp “' + state.q + '”.' : 'Không có dữ liệu.'); x.colSpan = 4; tr.append(x); tb.append(tr); return; }
    const mx = Math.max(...items.map((d) => d.share)) || 1;
    items.forEach((d, i) => {
      const tr = OI.el('tr');
      const c1 = OI.el('td'); const sc = OI.el('div', 'skucell');
      const sq = OI.el('span', 'sq', String(i + 1)); sq.style.background = OI.PALETTE[i % OI.PALETTE.length];
      const nm = OI.el('div', 'nm'); nm.append(OI.el('b', null, d.sku), OI.el('small', null, d.product || '')); nm.title = d.product || '';
      sc.append(sq, nm); c1.append(sc);
      const c2 = OI.el('td'); const pg = OI.el('div', 'prog'); const tk = OI.el('div', 'track'); const fl = OI.el('div', 'fill');
      fl.style.width = (d.share / mx) * 100 + '%'; fl.style.background = 'linear-gradient(90deg, var(--indigo), var(--blue))'; tk.append(fl);
      pg.append(tk, OI.el('span', null, F.pct(d.share))); c2.append(pg);
      const c3 = OI.el('td', 'num', F.int(d.orders));
      const c4 = OI.el('td');
      const st = d.cancel >= 40 ? ['rose', 'Huỷ cao'] : i === 0 || d.share >= 15 ? ['indigo', 'Chủ lực'] : d.orders >= 2 && d.cancel <= 10 ? ['green', 'Ổn định'] : ['gray', 'Theo dõi'];
      c4.append(OI.el('span', 'pillx ' + st[0], st[1]));
      tr.append(c1, c2, c3, c4); tb.append(tr);
    });
  }

  /* KPI mục tiêu — sửa trực tiếp, lưu theo nền tảng */
  let targets = {};
  const tKey = () => 'oi-targets-' + state.platform;
  function loadTargets() { try { targets = JSON.parse(store.get(tKey()) || '{}') || {}; } catch (e) { targets = {}; } }
  const nice = (v) => { if (!v) return 0; const p = Math.pow(10, Math.floor(Math.log10(v)) - 1); return Math.ceil(v / p) * p; };
  $('#btn-kpi-reset').addEventListener('click', () => { targets = {}; store.del(tKey()); if (state.last) kpiTargets(state.last); });
  function kpiTargets(c) {
    const A = c.A, S = c.S;
    const aov = A.valid ? A.gmvValid / A.valid : 0;
    const KI = {
      up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 17l6-6 4 4 8-8M15 7h6v6"/></svg>',
      cart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 2-1.6L21 7H6"/></svg>',
      bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 7h12l1 14H5zM9 7a3 3 0 0 1 6 0"/></svg>',
      x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/></svg>',
    };
    const rows = [
      { k: 'gmv', name: 'GMV hợp lệ', icon: KI.up, cur: A.gmvValid, def: nice(A.gmvValid * 1.2), fmt: (v) => F.short(v) + ' ₫', op: '≥' },
      { k: 'orders', name: 'Số đơn hợp lệ', icon: KI.cart, cur: A.valid, def: Math.ceil(A.valid * 1.2), fmt: F.int, op: '≥' },
      { k: 'aov', name: 'Giá trị đơn (AOV)', icon: KI.bag, cur: aov, def: nice(aov * 1.1), fmt: (v) => F.short(v) + ' ₫', op: '≥' },
      { k: 'cancel', name: 'Tỷ lệ huỷ', icon: KI.x, cur: S.cancelRate * 100, def: 12, fmt: (v) => F.pct(v), op: '≤', lower: true },
    ];
    const tb = $('#t-kpi tbody'); tb.replaceChildren();
    rows.forEach((r) => {
      const tgt = targets[r.k] != null ? targets[r.k] : r.def;
      const pct = r.lower ? (r.cur <= tgt ? 100 : tgt > 0 ? (tgt / r.cur) * 100 : 0) : (tgt > 0 ? (r.cur / tgt) * 100 : 0);
      const tr = OI.el('tr', 'kpi-row');
      const c1 = OI.el('td'); const kn = OI.el('div', 'kpi-name'); const hi = OI.el('span', 'hi'); hi.insertAdjacentHTML('afterbegin', r.icon); kn.append(hi, document.createTextNode(r.name)); c1.append(kn);
      const c2 = OI.el('td', 'num', r.fmt(r.cur));
      const c3 = OI.el('td', 'num');
      const inp = OI.el('input', 'tgt'); inp.type = 'text'; inp.inputMode = 'decimal'; inp.setAttribute('aria-label', 'Mục tiêu ' + r.name);
      inp.value = r.op + ' ' + (r.k === 'cancel' ? tgt.toLocaleString('vi-VN') + '%' : F.int(tgt));
      inp.addEventListener('focus', () => { inp.value = r.k === 'cancel' ? String(tgt).replace('.', ',') : String(Math.round(tgt)); inp.select(); });
      const commit = () => {
        const v = OI.num(inp.value.replace(',', r.k === 'cancel' ? '.' : ','));
        if (v > 0) { targets[r.k] = v; store.set(tKey(), JSON.stringify(targets)); }
        kpiTargets(state.last);
      };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); if (e.key === 'Escape') { inp.value = ''; inp.blur(); } });
      inp.addEventListener('blur', commit);
      c3.append(inp);
      const c4 = OI.el('td'); const pg = OI.el('div', 'prog'); const tk = OI.el('div', 'track'); const fl = OI.el('div', 'fill');
      fl.style.width = Math.min(100, pct) + '%';
      fl.style.background = pct >= 100 ? 'var(--green)' : pct >= 70 ? 'var(--blue)' : 'var(--amber)';
      tk.append(fl); pg.append(tk, OI.el('span', null, F.pct(Math.min(999, pct)))); c4.append(pg);
      tr.append(c1, c2, c3, c4); tb.append(tr);
    });
  }

  /* ----- Tab So sánh kỳ ----- */
  const D = OI.D;
  const MODE_HINT = { day: 'Diễn biến theo giờ', week: 'Diễn biến theo ngày trong tuần', month: 'Diễn biến theo ngày trong tháng', custom: 'Diễn biến theo ngày' };
  const aligned = (mode, r) => {
    if (!r) return false;
    if (mode === 'day') return r.from === r.to;
    if (mode === 'week') return D.monday(r.from) === r.from && D.len(r) === 7;
    if (mode === 'month') return r.from === D.monthStart(r.from) && r.to === D.monthEnd(r.from);
    return true;
  };
  function cmpDefaults(mode) {
    const { min, max } = state.bounds, C = state.cmp;
    C.mode = mode;
    if (mode === 'day') { C.a = { from: max, to: max }; C.b = { from: D.add(max, -1), to: D.add(max, -1) }; }
    if (mode === 'week') {
      let m = D.monday(max);
      if (D.add(m, 6) > max && D.add(m, -7) >= min) m = D.add(m, -7); // ưu tiên tuần đủ 7 ngày gần nhất
      C.a = { from: m, to: D.add(m, 6) }; C.b = { from: D.add(m, -7), to: D.add(m, -1) };
    }
    if (mode === 'month') {
      const ms = D.monthStart(max);
      const pm = D.shiftMonth(ms, -1);
      C.a = { from: ms, to: D.monthEnd(ms) }; C.b = { from: pm, to: D.monthEnd(pm) };
    }
    if (mode === 'custom') { const f = D.add(max, -6) < min ? min : D.add(max, -6); C.a = { from: f, to: max }; const l = D.len(C.a); C.b = { from: D.add(f, -l), to: D.add(f, -1) }; }
  }
  $$('#cmp-mode button').forEach((b) => b.addEventListener('click', () => { cmpDefaults(b.dataset.m); compare(); }));
  $('#cmp-swap').addEventListener('click', () => { const C = state.cmp; [C.a, C.b] = [C.b, C.a]; compare(); });
  $$('.cmp-quick [data-q]').forEach((btn) => btn.addEventListener('click', () => {
    const C = state.cmp, a = C.a, q = btn.dataset.q, l = D.len(a);
    if (q === 'prev') C.b = C.mode === 'month' ? { from: D.shiftMonth(a.from, -1), to: D.monthEnd(D.shiftMonth(a.from, -1)) } : { from: D.add(a.from, -l), to: D.add(a.from, -1) };
    if (q === 'w1') C.b = { from: D.add(a.from, -7), to: D.add(a.to, -7) };
    if (q === 'm1') C.b = C.mode === 'month' ? { from: D.shiftMonth(a.from, -1), to: D.monthEnd(D.shiftMonth(a.from, -1)) } : { from: D.shiftMonth(a.from, -1), to: D.shiftMonth(a.to, -1) };
    if (!aligned(C.mode, C.b)) C.mode = 'custom';
    compare();
  }));
  $$('#cmp-metric button').forEach((b) => b.addEventListener('click', () => { state.cmp.metric = b.dataset.v; compare(); }));
  $$('#cmp-skuf button').forEach((b) => b.addEventListener('click', () => { state.cmp.skuF = b.dataset.v; state.cmp.skuAll = false; compare(); }));
  $('#cmp-more').addEventListener('click', () => { state.cmp.skuAll = !state.cmp.skuAll; compare(); });

  /** Ô chọn kỳ theo chế độ */
  function cmpPicker(box, key) {
    const C = state.cmp, r = C[key], { min, max } = state.bounds;
    box.replaceChildren();
    const setR = (nr) => { C[key] = nr; compare(); };
    const dateIn = (val, on) => { const i = OI.el('input'); i.type = 'date'; i.value = val; i.addEventListener('change', () => { if (i.value && i.validity.valid) on(i.value); }); return i; };
    if (C.mode === 'day') box.append(dateIn(r.from, (v) => setR({ from: v, to: v })), OI.el('span', null, D.dow(r.from)));
    else if (C.mode === 'week' || C.mode === 'month') {
      const sel = OI.el('select'); sel.setAttribute('aria-label', key === 'a' ? 'Kỳ A' : 'Kỳ B');
      const opts = [];
      if (C.mode === 'week') {
        for (let m = D.add(D.monday(min), -28); m <= max; m = D.add(m, 7)) {
          const e = D.add(m, 6), part = m < min || e > max, none = e < min;
          opts.push({ v: m, t: 'Tuần ' + D.isoWeek(m) + ' · ' + D.label({ from: m, to: e }) + (none ? ' (không có dữ liệu)' : part ? ' (thiếu ngày)' : '') });
        }
      } else {
        for (let m = D.shiftMonth(D.monthStart(min), -2); m <= max; m = D.shiftMonth(m, 1)) {
          const e = D.monthEnd(m), part = m < min || e > max, none = e < min;
          opts.push({ v: m, t: 'Tháng ' + m.slice(5, 7) + '/' + m.slice(0, 4) + (none ? ' (không có dữ liệu)' : part ? ' (thiếu ngày)' : '') });
        }
      }
      opts.reverse().forEach((o) => sel.append(new Option(o.t, o.v)));
      sel.value = r.from;
      sel.addEventListener('change', () => setR(C.mode === 'week' ? { from: sel.value, to: D.add(sel.value, 6) } : { from: sel.value, to: D.monthEnd(sel.value) }));
      box.append(sel);
    } else {
      box.append(dateIn(r.from, (v) => setR({ from: v, to: v > r.to ? v : r.to })), OI.el('span', null, '→'), dateIn(r.to, (v) => setR({ from: v < r.from ? v : r.from, to: v })));
    }
    box.append(OI.el('span', 'len', D.len(r) + ' ngày · ' + D.label(r)));
  }

  const pctTxt = (a, b) => (b ? (a >= b ? '+' : '−') + F.pct(Math.abs((a / b - 1) * 100)) : a ? 'mới' : '0%');
  function dchip(a, b, opts = {}) {
    const el = OI.el('span', 'dchip');
    if (opts.noB) { el.classList.add('eq'); el.textContent = 'không có dữ liệu B'; return el; }
    if (opts.points) {
      const d = (a - b) * 100;
      if (Math.abs(d) < 0.05) { el.classList.add('eq'); el.textContent = '0 điểm %'; return el; }
      el.classList.add((opts.lower ? d < 0 : d > 0) ? 'up' : 'dn');
      el.textContent = (d > 0 ? '▲ +' : '▼ −') + F.pct(Math.abs(d)).replace('%', ' điểm %'); return el;
    }
    if (a === b) { el.classList.add('eq'); el.textContent = '0%'; return el; }
    el.classList.add(a > b ? 'up' : 'dn');
    el.textContent = (a > b ? '▲ ' : '▼ ') + pctTxt(a, b); return el;
  }

  function compare() {
    if (!state.rows.length || state.tab !== 'compare') return;
    const C = state.cmp, bd = state.bounds;
    if (!C.mode || !C.a) {
      // Mặc định: 2 tuần lịch trọn vẹn nếu file có; không thì 7 ngày gần nhất so với 7 ngày trước đó; file ngắn thì so ngày
      const span = D.diff(bd.min, bd.max) + 1;
      if (span >= 14) {
        cmpDefaults('week');
        if (C.b.from < bd.min || C.a.to > bd.max) { C.mode = 'custom'; C.a = { from: D.add(bd.max, -6), to: bd.max }; C.b = { from: D.add(bd.max, -13), to: D.add(bd.max, -7) }; }
      } else cmpDefaults('day');
    }
    $$('#cmp-mode button').forEach((b) => b.classList.toggle('on', b.dataset.m === C.mode));
    $$('#cmp-metric button').forEach((b) => b.classList.toggle('on', b.dataset.v === C.metric));
    $$('#cmp-skuf button').forEach((b) => b.classList.toggle('on', b.dataset.v === C.skuF));
    cmpPicker($('#cmp-a'), 'a'); cmpPicker($('#cmp-b'), 'b');
    const A = OI.period(state.rows, state, C.a, bd), B = OI.period(state.rows, state, C.b, bd);
    const la = D.label(C.a), lb = D.label(C.b);

    // Cảnh báo phủ dữ liệu & số ngày lệch
    const warn = [];
    const fileR = D.label({ from: bd.min, to: bd.max });
    [['A', A], ['B', B]].forEach(([k, P]) => {
      if (!P.covered) warn.push('Kỳ ' + k + ' (' + D.label(P.range) + ') nằm ngoài dữ liệu file (file có ' + fileR + '). Tải thêm file đơn của kỳ này để so sánh.');
      else if (P.covered < P.days) warn.push('Kỳ ' + k + ' chỉ có ' + P.covered + '/' + P.days + ' ngày dữ liệu trong file (file có ' + fileR + ').');
    });
    if (A.days !== B.days && C.mode !== 'month') warn.push('Hai kỳ dài khác nhau (A ' + A.days + ' ngày, B ' + B.days + ' ngày). Nên xem thẻ “GMV TB/ngày” để so cho công bằng.');
    const w = $('#cmp-warn'); w.replaceChildren(); w.hidden = !warn.length;
    warn.forEach((t) => w.append(OI.el('div', null, '⚠ ' + t)));
    // Tháng đang dở (file chưa hết tháng): gợi ý so cùng số ngày với tháng trước cho công bằng
    if (A.covered && A.covered < A.days && C.a.from >= bd.min && C.a.to > bd.max) {
      const na = { from: C.a.from, to: bd.max }, nb = { from: D.shiftMonth(na.from, -1), to: D.shiftMonth(na.to, -1) };
      const btn = OI.el('button', 'link', '→ So cùng kỳ cho công bằng: ' + D.label(na) + ' với ' + D.label(nb));
      btn.type = 'button';
      btn.addEventListener('click', () => { C.mode = 'custom'; C.a = na; C.b = nb; compare(); });
      w.append(btn);
    }
    const noB = !B.covered;

    // Thẻ so sánh
    const cards = [
      ['GMV', A.A.gmv, B.A.gmv, (v) => F.short(v) + ' ₫', 'var(--indigo)'],
      ['GMV hợp lệ (không huỷ)', A.A.gmvValid, B.A.gmvValid, (v) => F.short(v) + ' ₫', 'var(--green)'],
      ['Số đơn', A.A.orders, B.A.orders, F.int, 'var(--violet)'],
      ['Đơn hợp lệ', A.A.valid, B.A.valid, F.int, 'var(--blue)'],
      ['Giá trị đơn (AOV)', A.aov, B.aov, (v) => F.short(v) + ' ₫', 'var(--teal)'],
      ['Sản phẩm bán ra', A.A.qty, B.A.qty, F.int, 'var(--amber)'],
      ['Tỷ lệ huỷ', A.S.cancelRate, B.S.cancelRate, (v) => F.pct(v * 100), 'var(--rose)', { points: true, lower: true }],
      A.days === 1 && B.days === 1
        ? ['AOV đơn hợp lệ', A.aovValid, B.aovValid, (v) => F.short(v) + ' ₫', 'var(--sky)']
        : ['GMV TB/ngày', A.perDayGmv, B.perDayGmv, (v) => F.short(v) + ' ₫', 'var(--sky)'],
    ];
    const box = $('#cmp-cards'); box.replaceChildren();
    cards.forEach(([l, a, b, fmt, col, opts = {}]) => {
      const cc = OI.el('div', 'cc'); cc.style.setProperty('--c', col);
      const row = OI.el('div', 'row'); row.append(dchip(a, b, { ...opts, noB }));
      if (!noB && !opts.points) { const d = a - b; row.append(OI.el('span', 'abs', (d >= 0 ? '+' : '−') + fmt(Math.abs(d)))); }
      cc.append(OI.el('div', 'l', l), OI.el('div', 'v', fmt(a)), OI.el('div', 'b', 'Kỳ B: ' + (noB ? '—' : fmt(b))), row);
      box.append(cc);
    });

    // SKU thay đổi
    const keys = new Set([...A.sku.keys(), ...B.sku.keys()]);
    const skus = [...keys].map((k) => {
      const x = A.sku.get(k) || {}, y = B.sku.get(k) || {};
      return { sku: k, product: x.product || y.product || '', gA: x.gmv || 0, gB: y.gmv || 0, oA: x.orders || 0, oB: y.orders || 0, d: (x.gmv || 0) - (y.gmv || 0) };
    });
    const ups = skus.filter((x) => x.d > 0).sort((p, q) => q.d - p.d), downs = skus.filter((x) => x.d < 0).sort((p, q) => p.d - q.d);

    // Câu tóm tắt
    const st = $('#cmp-story'); st.replaceChildren();
    const add = (t, cls) => st.append(cls ? OI.el(cls === 'b' ? 'b' : 'span', cls === 'b' ? null : cls, t) : document.createTextNode(t));
    if (noB) { add('Kỳ B (' + lb + ') chưa có dữ liệu trong file. Hãy tải thêm file đơn của kỳ B (chọn nhiều file cùng lúc khi tải lên) hoặc chọn kỳ B khác.'); }
    else {
      const g = A.A.gmv - B.A.gmv;
      add('Kỳ A (' + la + ') có GMV '); add(F.vnd(A.A.gmv), 'b'); add(', ');
      add(g >= 0 ? 'tăng ' + pctTxt(A.A.gmv, B.A.gmv).replace('+', '') : 'giảm ' + pctTxt(A.A.gmv, B.A.gmv).replace('−', ''), g >= 0 ? 'up' : 'dn');
      add(' so với kỳ B (' + lb + ', ' + F.short(B.A.gmv) + ' ₫). Số đơn '); add(pctTxt(A.A.orders, B.A.orders), A.A.orders >= B.A.orders ? 'up' : 'dn');
      add(', AOV '); add(pctTxt(A.aov, B.aov), A.aov >= B.aov ? 'up' : 'dn');
      add(', tỷ lệ huỷ ' + F.pct(A.S.cancelRate * 100) + ' (kỳ B ' + F.pct(B.S.cancelRate * 100) + ').');
      if (ups[0]) { add(' Tăng mạnh nhất: '); add(ups[0].sku, 'b'); add(' (+' + F.short(ups[0].d) + ' ₫)'); }
      if (downs[0]) { add(ups[0] ? '; giảm mạnh nhất: ' : ' Giảm mạnh nhất: '); add(downs[0].sku, 'b'); add(' (−' + F.short(-downs[0].d) + ' ₫)'); }
      add('.');
    }

    // Biểu đồ chồng
    const hourly = A.days === 1 && B.days === 1;
    $('#cmp-chart-t').textContent = MODE_HINT[hourly ? 'day' : C.mode] || 'Diễn biến theo ngày';
    $('#cmp-chart-h').textContent = hourly ? 'Từng giờ của 2 ngày đặt cạnh nhau' : 'Ngày thứ 1, 2, 3… của mỗi kỳ đặt cạnh nhau';
    $('#cmp-la').textContent = 'A · ' + la; $('#cmp-lb').textContent = 'B · ' + lb;
    const met = C.metric;
    const ser = (P) => (hourly ? P.hourly : P.daily).map((d) => d[met]);
    const n = hourly ? 24 : Math.max(A.days, B.days);
    const labels = Array.from({ length: n }, (_, i) => (hourly ? i + 'h' : C.mode === 'week' ? D.dow(D.add(C.a.from, i)) + ' ' + F.dm(D.add(C.a.from, i)) : C.mode === 'month' ? 'Ngày ' + (i + 1) : i < A.days ? F.dm(D.add(C.a.from, i)) : 'Ngày ' + (i + 1)));
    OI.chartCompare($('#c-cmp'), ser(A), ser(B), {
      aria: 'So sánh ' + (met === 'gmv' ? 'GMV' : 'số đơn') + ' giữa hai kỳ', labels,
      fmt: met === 'gmv' ? F.short : (v) => F.int(v), fmtFull: met === 'gmv' ? F.vnd : (v) => F.int(v) + ' đơn',
      tipA: (i) => (hourly ? F.dm(C.a.from) + ' ' + i + 'h' : D.dow(D.add(C.a.from, i)) + ' ' + F.dm(D.add(C.a.from, i))),
      tipB: (i) => (hourly ? F.dm(C.b.from) + ' ' + i + 'h' : D.dow(D.add(C.b.from, i)) + ' ' + F.dm(D.add(C.b.from, i))),
    });

    // Vì sao GMV thay đổi: hiệu ứng số đơn & hiệu ứng AOV (cộng lại đúng bằng chênh lệch GMV)
    const why = $('#cmp-why'); why.replaceChildren();
    if (noB) OI.empty(why, 'Cần dữ liệu kỳ B để phân tích.');
    else {
      const dG = A.A.gmv - B.A.gmv;
      const eOrders = (A.A.orders - B.A.orders) * B.aov, eAov = (A.aov - B.aov) * A.A.orders;
      const mx = Math.max(Math.abs(eOrders), Math.abs(eAov), 1);
      const drow = (label, v, note) => {
        const r = OI.el('div', 'why-row'); const t = OI.el('div', 't');
        t.append(OI.el('span', null, label), OI.el('b', null, (v >= 0 ? '+' : '−') + F.short(Math.abs(v)) + ' ₫'));
        const tr = OI.el('div', 'div-track'); const fl = OI.el('div', 'div-fill'); const w2 = (Math.abs(v) / mx) * 50;
        fl.style.left = v >= 0 ? '50%' : 50 - w2 + '%'; fl.style.width = w2 + '%'; fl.style.background = v >= 0 ? 'var(--green)' : 'var(--rose)';
        tr.append(fl); r.append(t, tr); if (note) r.append(OI.el('div', 'hint', note)); why.append(r);
      };
      drow('Do số đơn thay đổi', eOrders, (A.A.orders - B.A.orders >= 0 ? '+' : '') + F.int(A.A.orders - B.A.orders) + ' đơn × AOV kỳ B');
      drow('Do giá trị đơn (AOV) thay đổi', eAov, 'AOV ' + F.short(B.aov) + ' → ' + F.short(A.aov) + ' ₫');
      const tot = OI.el('div', 'why-row'); const tt = OI.el('div', 't'); tt.append(OI.el('b', null, 'Tổng chênh lệch GMV'), OI.el('b', null, (dG >= 0 ? '+' : '−') + F.short(Math.abs(dG)) + ' ₫')); tot.append(tt); why.append(tot);
      const mv = (title, list, cls) => { if (!list.length) return; why.append(OI.el('div', 'why-sub', title)); list.slice(0, 3).forEach((x) => { const r = OI.el('div', 'mover'); const nm = OI.el('span', null, x.sku); nm.title = x.product; r.append(nm, OI.el('span', cls, (x.d >= 0 ? '+' : '−') + F.short(Math.abs(x.d)) + ' ₫')); why.append(r); }); };
      mv('SKU tăng mạnh nhất', ups, 'up'); mv('SKU giảm mạnh nhất', downs, 'dn');
    }

    // Bảng SKU
    cmpTable($('#t-cmp tbody'), skus.filter((x) => matchQ(x.sku, x.product)).filter((x) => C.skuF === 'all' || (C.skuF === 'up' ? x.d > 0 : x.d < 0)), true, noB);
    // Bảng kênh
    const hasCh = [...A.channel.keys(), ...B.channel.keys()].some((k) => k !== 'Không rõ');
    $('#cmp-ch-card').hidden = !hasCh;
    if (hasCh) {
      const ks = new Set([...A.channel.keys(), ...B.channel.keys()]);
      cmpTable($('#t-cmp-ch tbody'), [...ks].map((k) => { const x = A.channel.get(k) || {}, y = B.channel.get(k) || {}; return { sku: k, gA: x.gmv || 0, gB: y.gmv || 0, oA: x.orders || 0, oB: y.orders || 0, d: (x.gmv || 0) - (y.gmv || 0) }; }), false, noB);
    }
  }

  function cmpTable(tb, items, isSku, noB) {
    tb.replaceChildren();
    items.sort((p, q) => Math.abs(q.d) - Math.abs(p.d));
    const more = $('#cmp-more');
    const LIM = 30, show = isSku && !state.cmp.skuAll ? items.slice(0, LIM) : items;
    if (isSku) { more.hidden = items.length <= LIM; more.textContent = state.cmp.skuAll ? 'Thu gọn' : 'Xem tất cả ' + items.length + ' SKU'; }
    const td = (t, cl) => OI.el('td', cl, t);
    if (!show.length) { const tr = OI.el('tr'); const x = td(state.q && isSku ? 'Không có SKU khớp “' + state.q + '”.' : 'Không có dữ liệu.', 'empty'); x.colSpan = 7; tr.append(x); tb.append(tr); return; }
    const mx = Math.max(...show.map((x) => Math.abs(x.d)), 1);
    show.forEach((x) => {
      const tr = OI.el('tr');
      const c1 = OI.el('td', 'sku'); c1.append(document.createTextNode(x.sku));
      if (!noB && x.gB === 0 && x.gA > 0) c1.append(OI.el('span', 'tagx new', 'Mới'));
      if (x.gA === 0 && x.gB > 0) c1.append(OI.el('span', 'tagx lost', 'Không bán'));
      if (isSku && x.product) c1.append(OI.el('span', 'sub', x.product));
      const c4 = OI.el('td'); const db = OI.el('div', 'dbar'); const tr2 = OI.el('div', 'div-track'); const fl = OI.el('div', 'div-fill');
      const w2 = (Math.abs(x.d) / mx) * 50; fl.style.left = x.d >= 0 ? '50%' : 50 - w2 + '%'; fl.style.width = w2 + '%'; fl.style.background = x.d >= 0 ? 'var(--green)' : 'var(--rose)';
      tr2.append(fl); db.append(tr2, OI.el('span', null, (x.d >= 0 ? '+' : '−') + F.short(Math.abs(x.d)))); c4.append(db);
      const p = OI.el('td', 'num', noB ? '—' : pctTxt(x.gA, x.gB)); p.style.color = x.d > 0 ? 'var(--green)' : x.d < 0 ? 'var(--rose)' : '';
      tr.append(c1, td(F.int(x.gA), 'num'), td(noB ? '—' : F.int(x.gB), 'num'), c4, p, td(F.int(x.oA), 'num'), td(noB ? '—' : F.int(x.oB), 'num'));
      tb.append(tr);
    });
  }

  /* ----- Tab Insight ----- */
  const SEV = { bad: 'Rủi ro', warn: 'Cần chú ý', good: 'Tốt', info: 'Nhận định' };
  const PRIO = { 1: 'Ưu tiên cao', 2: 'Ưu tiên vừa', 3: 'Nên làm' };
  let showAllActs = false;

  function insight(c, ins) {
    const s = state.sel;
    $('#ins-scope').textContent = 'Phân tích ' + F.int(c.S.orders) + ' đơn' + (s.channel || s.category || state.from || state.to ? ' theo bộ lọc kênh/ngành hàng/ngày' : '') +
      ', gồm mọi trạng thái để đo được huỷ đơn. Gợi ý tự động theo quy tắc, nên đối chiếu thêm chi phí và tồn kho.';
    const sum = $('#ins-summary'); sum.replaceChildren();
    ins.summary.forEach((line) => { const p = OI.el('p'); line.forEach(([t, b]) => p.append(b ? OI.el('b', null, t) : document.createTextNode(t))); sum.append(p); });
    sum.hidden = !ins.summary.length;
    const cnt = $('#ins-counts'); cnt.replaceChildren();
    ['bad', 'warn', 'good', 'info'].forEach((k) => {
      if (!ins.counts[k]) return;
      const b = OI.el('button', 'cnt-pill ' + k); b.type = 'button'; b.title = 'Xem nhận định ' + SEV[k];
      b.append(OI.el('span', 'd'), OI.el('b', null, String(ins.counts[k])), document.createTextNode(SEV[k]));
      b.addEventListener('click', () => { setInsView('list'); const g = $('#grp-' + k); if (g) g.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      cnt.append(b);
    });
    renderPlan(ins, $('#ins-plan'), showAllActs ? Infinity : 5, true);
    renderList(ins);
    setInsView(state.insView);
  }

  function renderPlan(ins, box, limit, withMore) {
    box.replaceChildren();
    if (!ins.plan.length) return OI.empty(box, 'Chưa đủ dữ liệu để đề xuất.');
    const list = OI.el('div', 'acts');
    ins.plan.slice(0, limit).forEach((p, i) => {
      const row = OI.el('div', 'act p' + p.prio);
      const btn = OI.el('button'); btn.type = 'button'; btn.setAttribute('aria-expanded', 'false');
      const main = OI.el('div', 'am'); main.append(OI.el('div', 'tt', p.t), OI.el('div', 'wy', p.why));
      const imp = OI.el('div', 'imp');
      if (p.impact > 0) { imp.append(OI.el('b', null, F.short(p.impact) + ' ₫')); imp.append(document.createTextNode('GMV liên quan')); }
      btn.append(OI.el('span', 'n', String(i + 1)), main, imp, OI.el('span', 'pr', PRIO[p.prio]), OI.el('span', 'chev', '▶'));
      const body = OI.el('div', 'body');
      body.append(OI.el('div', null, p.d || ''));
      if (p.kpi) { const k = OI.el('div', 'kp'); k.append(OI.el('b', null, 'KPI theo dõi: '), document.createTextNode(p.kpi)); body.append(k); }
      btn.addEventListener('click', () => { const o = row.classList.toggle('open'); btn.setAttribute('aria-expanded', String(o)); });
      row.append(btn, body); list.append(row);
    });
    box.append(list);
    if (withMore && ins.plan.length > 5) {
      const more = OI.el('button', 'more-btn', showAllActs ? 'Thu gọn' : 'Xem thêm ' + (ins.plan.length - 5) + ' việc nên làm');
      more.type = 'button';
      more.addEventListener('click', () => { showAllActs = !showAllActs; renderPlan(state.ins, box, showAllActs ? Infinity : 5, true); });
      box.append(more);
    }
  }

  function renderList(ins) {
    const box = $('#ins-list'); box.replaceChildren();
    if (!ins.cards.length) return OI.empty(box, 'Chưa đủ dữ liệu để đưa ra nhận định.');
    ['bad', 'warn', 'good', 'info'].forEach((k) => {
      const cs = ins.cards.filter((c) => c.sev === k); if (!cs.length) return;
      const h = OI.el('div', 'grp-h ' + k); h.id = 'grp-' + k; h.append(OI.el('span', 'd'), document.createTextNode(SEV[k] + ' (' + cs.length + ')'));
      box.append(h);
      cs.forEach((c, i) => {
        const d = OI.el('details', 'fd ' + k); if (k === 'bad' && i === 0) d.open = true;
        const sm = OI.el('summary'); const mid = OI.el('div'); mid.append(OI.el('div', 'tt', c.title), OI.el('div', 'sm', c.summary));
        sm.append(OI.el('span', 'bar-c'), mid, OI.el('span', 'mt', c.metric), OI.el('span', 'chev', '▶'));
        const fb = OI.el('div', 'fb');
        if (c.detail) fb.append(OI.el('div', null, c.detail));
        if (c.recs.length) {
          const ul = OI.el('ul');
          c.recs.forEach((r) => { const li = OI.el('li'); li.append(OI.el('b', null, r.t), OI.el('span', null, r.d ? ' · ' + r.d : '')); ul.append(li); });
          fb.append(ul);
        }
        d.append(sm, fb); box.append(d);
      });
    });
  }
  function setInsView(v) {
    state.insView = v;
    $$('#seg-ins button').forEach((x) => x.classList.toggle('on', x.dataset.v === v));
    $('#ins-plan').hidden = v !== 'plan'; $('#ins-list').hidden = v !== 'list';
  }
  $$('#seg-ins button').forEach((b) => b.addEventListener('click', () => setInsView(b.dataset.v)));

  /* ----- Tab Sản phẩm ----- */
  function product(c) { skuBars(c); OI.waterfall($('#c-wf'), c.wf); skuTable(c); }
  function skuBars(c) {
    const k = state.skuMetric;
    const items = [...c.sku].sort((a, b) => b[k] - a[k] || b.gmv - a.gmv).slice(0, 10);
    OI.barList($('#c-sku'), items, {
      label: (d) => d.sku, value: (d) => d[k],
      right: (d) => k === 'gmv' ? F.short(d.gmv) + ' ₫ · ' + d.orders + ' đơn' : k === 'orders' ? d.orders + ' đơn · ' + F.short(d.gmv) + ' ₫' : d.quantity + ' sp · ' + F.short(d.gmv) + ' ₫',
      color: (d, i) => `linear-gradient(90deg, ${OI.PALETTE[i % OI.PALETTE.length]}, ${OI.PALETTE[(i + 1) % OI.PALETTE.length]})`,
      tip: (d) => [['Sản phẩm', (d.product || '').slice(0, 50) + ((d.product || '').length > 50 ? '…' : '')], ['Số đơn', F.int(d.orders)], ['Số lượng', F.int(d.quantity)], ['GMV', F.vnd(d.gmv)], ['% GMV', F.pct(d.share)], ['Tỷ lệ huỷ*', F.pct(d.cancel)]],
    });
  }
  $$('#seg-sku button').forEach((b) => b.addEventListener('click', () => {
    state.skuMetric = b.dataset.m; $$('#seg-sku button').forEach((x) => x.classList.toggle('on', x === b)); skuBars(state.last);
  }));
  function skuTable(c) {
    const tb = $('#t-sku tbody'), tf = $('#t-sku tfoot'); tb.replaceChildren(); tf.replaceChildren();
    const { k, dir } = state.skuSort;
    const items = [...c.sku].filter((d) => matchQ(d.sku, d.product)).sort((a, b) => (typeof a[k] === 'string' ? dir * a[k].localeCompare(b[k]) : dir * (a[k] - b[k])));
    $$('#t-sku th.sort').forEach((th) => { th.querySelector('.ar').textContent = th.dataset.k === k ? (dir < 0 ? '▼' : '▲') : '↕'; });
    const td = (t, cl) => OI.el('td', cl, t);
    if (!items.length) { const tr = OI.el('tr'); const x = td(state.q ? 'Không có SKU khớp “' + state.q + '”.' : 'Không có đơn nào khớp bộ lọc.', 'empty'); x.colSpan = 8; tr.append(x); tb.append(tr); return; }
    const mxs = Math.max(...items.map((d) => d.share)) || 1;
    items.forEach((d) => {
      const tr = OI.el('tr');
      const sh = OI.el('td', 'num'); const mn = OI.el('div', 'mini'); const tk = OI.el('div', 'track'); const fl = OI.el('div', 'fill');
      fl.style.width = (d.share / mxs) * 100 + '%'; fl.style.background = 'linear-gradient(90deg, var(--indigo), var(--blue))'; tk.append(fl); mn.append(tk, document.createTextNode(F.pct(d.share))); sh.append(mn);
      const cr = OI.el('td', 'num'); cr.append(OI.el('span', 'st ' + (d.cancel >= 50 ? 'bad' : d.cancel > 0 ? 'oth' : 'ok'), F.pct(d.cancel)));
      tr.append(td(d.sku, 'sku'), td(d.product || '', 'prod'), td(F.int(d.orders), 'num'), td(F.int(d.quantity), 'num'), td(F.int(d.gmv), 'num'), sh, td(F.int(d.aov), 'num'), cr);
      tb.append(tr);
    });
    if (state.q) return;
    const tr = OI.el('tr');
    [['Tổng', ''], ['', ''], [F.int(c.A.orders), 'num'], [F.int(c.A.qty), 'num'], [F.int(c.A.gmv), 'num'], ['100%', 'num'], [c.A.orders ? F.int(c.A.gmv / c.A.orders) : '–', 'num'], ['', '']]
      .forEach(([t, cl]) => tr.append(td(t, cl)));
    tf.append(tr);
  }
  $$('#t-sku th.sort').forEach((th) => th.addEventListener('click', () => {
    const k = th.dataset.k; const s = state.skuSort;
    state.skuSort = s.k === k ? { k, dir: -s.dir } : { k, dir: k === 'sku' ? 1 : -1 }; skuTable(state.last);
  }));
  $('#btn-csv').addEventListener('click', () => {
    if (!state.last) return;
    const q = (v) => '"' + String(v).replace(/"/g, '""') + '"';
    const head = ['Seller SKU', 'Sản phẩm', 'Số đơn', 'Số lượng', 'GMV', '% GMV', 'GMV/đơn', 'Tỷ lệ huỷ (%)'];
    const lines = [head.map(q).join(',')].concat([...state.last.sku].sort((a, b) => b.gmv - a.gmv)
      .map((d) => [d.sku, d.product, d.orders, d.quantity, Math.round(d.gmv), d.share.toFixed(1), Math.round(d.aov), d.cancel.toFixed(1)].map(q).join(',')));
    const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'tong_hop_theo_sku.csv';
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  /* ----- Tab Kênh & khách hàng ----- */
  function channel(c) {
    const noCh = !c.channel.some((d) => d.name !== 'Không rõ') && !c.creator.length;
    $('#kenh').hidden = noCh;
    if (!noCh) {
      OI.donut($('#c-channel'), $('#l-channel'), c.channel, {
        value: (d) => d.gmv, fmt: (d) => F.short(d.gmv), center: F.short, sub: 'GMV (₫)', aria: 'GMV theo kênh',
        color: (d, i) => OI.PALETTE[i % OI.PALETTE.length],
        tip: (d, s) => [['Số đơn', F.int(d.orders)], ['GMV', F.vnd(d.gmv)], ['Tỷ trọng', F.pct(s * 100)], ['Tỷ lệ huỷ', F.pct(d.cancelRate * 100)]],
      });
      const cr = c.creator.slice(0, 6);
      if (cr.length) OI.barList($('#c-creator'), cr, {
        title: 'Top creator (affiliate/KOC) theo GMV', label: (d) => '@' + d.name, value: (d) => d.gmv,
        right: (d) => F.short(d.gmv) + ' ₫ · ' + d.orders + ' đơn', color: () => 'linear-gradient(90deg, var(--violet), var(--indigo))',
        tip: (d) => [['Số đơn', F.int(d.orders)], ['GMV', F.vnd(d.gmv)], ['Tỷ lệ huỷ', F.pct(d.cancelRate * 100)]],
      });
      else OI.empty($('#c-creator'), 'File không có đơn từ creator/affiliate.');
    }
    timeCharts(c);
    OI.barList($('#c-prov'), c.province.slice(0, 8), {
      label: (d) => d.name, value: (d) => d.gmv, right: (d) => F.short(d.gmv) + ' ₫ · ' + d.orders + ' đơn',
      color: () => 'linear-gradient(90deg, var(--teal), var(--blue))', emptyMsg: 'File không có cột tỉnh/thành.',
    });
    OI.barList($('#c-pay'), c.payment, {
      label: (d) => d.name, value: (d) => d.orders, right: (d) => d.orders + ' đơn · huỷ ' + F.pct(d.cancelRate * 100),
      color: (d, i) => OI.PALETTE[i % OI.PALETTE.length], tip: (d) => [['Số đơn', F.int(d.orders)], ['GMV', F.vnd(d.gmv)], ['Đơn huỷ', F.int(d.cancelled)]],
    });
  }
  function timeCharts(c) {
    const hc = c.hour.map((h) => h.orders);
    let bh = -1, bs = 0;
    for (let h = 0; h < 24; h++) { const s = hc[h] + hc[(h + 1) % 24] + hc[(h + 2) % 24]; if (s > bs) { bs = s; bh = h; } }
    const inGold = (h) => bh >= 0 && ((h - bh + 24) % 24) < 3;
    OI.chartColumns($('#c-hour'), c.hour, {
      id: 'gH', aria: 'Số đơn theo giờ', value: (d) => d.orders, label: (d) => d.h + 'h',
      highlight: (d) => inGold(d.h), tipTitle: (d) => d.h + 'h – ' + (d.h + 1) + 'h',
      tip: (d) => [['Số đơn', F.int(d.orders)], ['GMV', F.vnd(d.gmv)]],
    });
    const wmax = Math.max(...c.week.map((w) => w.gmv));
    OI.chartColumns($('#c-week'), c.week, {
      id: 'gW', aria: 'GMV theo thứ', value: (d) => d.gmv, label: (d) => d.name,
      highlight: (d) => wmax > 0 && d.gmv === wmax, tipTitle: (d) => d.name,
      tip: (d) => [['GMV', F.vnd(d.gmv)], ['Số đơn', F.int(d.orders)]],
    });
  }

  /* ----- Tab Đơn hàng & huỷ ----- */
  function orders(c) {
    OI.donut($('#c-status'), $('#l-status'), c.status, {
      value: (d) => d.orders, fmt: (d) => F.int(d.orders) + ' đơn', center: F.int, sub: 'đơn', aria: 'Cơ cấu trạng thái đơn',
      color: (d, i) => STATUS_COLOR(d.name) || OI.PALETTE[i % OI.PALETTE.length],
      tip: (d, s) => [['Số đơn', F.int(d.orders)], ['GMV', F.vnd(d.gmv)], ['Tỷ trọng', F.pct(s * 100)]],
    });
    OI.gauge($('#c-gauge'), c.S.cancelRate * 100, c.S.cancelled + '/' + c.S.orders + ' đơn huỷ');
    OI.barList($('#c-reason'), c.reasons, { label: (d) => d.name, value: (d) => d.orders, right: (d) => d.orders + ' đơn', color: () => 'linear-gradient(90deg, color-mix(in srgb, var(--rose) 65%, white), var(--rose))', emptyMsg: 'Bộ lọc đang chọn không có đơn huỷ.' });
    ordersTable(c);
  }
  function ordersTable(c) {
    const tb = $('#t-orders tbody'); tb.replaceChildren();
    const items = [...c.f].filter((r) => matchQ(r.order_id, r.sku, r.product, r.creator)).sort((a, b) => (b.ts || '').localeCompare(a.ts || ''));
    const show = state.rowLimit === 'all' ? items : items.slice(0, state.rowLimit);
    const td = (t, cl) => OI.el('td', cl, t);
    if (!show.length) { const tr = OI.el('tr'); const x = td(state.q ? 'Không có đơn khớp “' + state.q + '”.' : 'Không có đơn nào khớp bộ lọc.', 'empty'); x.colSpan = 8; tr.append(x); tb.append(tr); return; }
    show.forEach((r) => {
      const tr = OI.el('tr'); const st = OI.el('td');
      const cls = r.isCancel ? 'bad' : r.isReturn ? 'oth' : r.isDone ? 'ok' : r.isShip ? 'ship' : 'oth';
      st.append(OI.el('span', 'st ' + cls, r.substatus || r.status));
      const dt = r.ts ? r.ts.slice(8, 10) + '/' + r.ts.slice(5, 7) + ' ' + r.ts.slice(11, 16) : '';
      tr.append(td(r.order_id), td(dt), td(r.sku, 'sku'), td(r.channel), td(r.creator ? '@' + r.creator : '—'), td(F.int(r.quantity), 'num'), td(F.int(r.gmv), 'num'), st);
      tb.append(tr);
    });
  }
  $$('#seg-rows button').forEach((b) => b.addEventListener('click', () => {
    state.rowLimit = b.dataset.n === 'all' ? 'all' : +b.dataset.n; $$('#seg-rows button').forEach((x) => x.classList.toggle('on', x === b)); ordersTable(state.last);
  }));

  /* ================= Khác ================= */
  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(update, 150); });
  // In: hiện mọi tab rồi vẽ đủ biểu đồ
  window.addEventListener('beforeprint', () => {
    if (!state.last) return;
    const c = state.last, ins = state.ins;
    $$('.pane').forEach((p) => { p.hidden = false; });
    overview(c, ins); insight(c, ins); product(c); channel(c); orders(c);
    const t0 = state.tab; state.tab = 'compare'; compare(); state.tab = t0;
    $('#ins-plan').hidden = false; $('#ins-list').hidden = false;
  });
  window.addEventListener('afterprint', () => { if (state.last) setTab(state.tab, true); });

  // Cho phép test/nhúng: OI.loadFiles(FileList)
  OI.loadFiles = handleFiles;
})(window.OI);
