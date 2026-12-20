/* Điều khiển giao diện: tải file, ghép cột, bộ lọc, vẽ dashboard, sáng/tối */
(function (OI) {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const F = OI.fmt;

  const state = {
    files: [], detect: [], mapping: {}, platform: '', rows: [], hasSub: false,
    sel: { status: null, substatus: null, channel: null, category: null },
    from: '', to: '', skuMetric: 'gmv', skuSort: { k: 'gmv', dir: -1 }, rowLimit: 10, insView: 'plan', last: null, ins: null,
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

  /* ================= Sáng / tối ================= */
  function setTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('oi-theme', t); } catch (e) { /* trình duyệt chặn lưu trữ */ }
  }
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
    $('#dz-title').textContent = k ? 'Kéo thả file ' + pLabel(k) + ' vào đây' : 'Chọn sàn ở bước 1 trước';
    $('#dz-sub').textContent = k ? 'hoặc bấm để chọn · thả nhiều file một lúc cũng được' : 'Sau đó kéo thả file vào đây hoặc bấm để chọn';
    try { if (k) localStorage.setItem('oi-platform', k); } catch (e) { /* bỏ qua */ }
    if (k) say('');
  }
  $$('.plat').forEach((b) => b.addEventListener('click', () => choosePlatform(b.dataset.p)));
  try { const saved = localStorage.getItem('oi-platform'); if (saved && OI.PLATFORMS[saved]) choosePlatform(saved); } catch (e) { /* bỏ qua */ }
  const needPlatform = () => { if (state.platform) return false; say('Hãy chọn file của bạn là TikTok Shop hay Shopee ở bước 1.', true); $('#platforms').scrollIntoView({ block: 'center', behavior: 'smooth' }); return true; };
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
    // Mapping lấy theo file đầu; các file sau dùng cùng tên cột
    state.mapping = { ...det[0].mapping };
    const miss = OI.missingRequired(state.mapping);
    if (miss.length) { say(''); openMapper('Chưa nhận ra: ' + miss.map((m) => m.label).join(', ') + '. Hãy chọn cột tương ứng.'); return; }
    build();
  }

  function build() {
    const headerRows = state.files.map((f, i) => {
      // Dùng dòng tiêu đề của từng file; nếu file sau thiếu cột theo mapping thì vẫn đọc phần có
      return state.detect[i].headerRow;
    });
    const rows = OI.normalize(state.files, state.mapping, headerRows);
    if (!rows.length) { $('#screen-dash').hidden = true; $('#screen-upload').hidden = false; say('Không tìm thấy dòng đơn hàng nào. Kiểm tra lại file hoặc bấm “Ghép cột”.', true); return; }
    state.rows = rows;
    state.sel = { status: null, substatus: null, channel: null, category: null };
    const ds = rows.map((r) => r.date).filter(Boolean).sort();
    state.from = ''; state.to = '';
    $('#d-from').value = ''; $('#d-to').value = '';
    $('#d-from').min = $('#d-to').min = ds[0] || ''; $('#d-from').max = $('#d-to').max = ds[ds.length - 1] || '';
    state.hasSub = !!state.mapping.substatus;
    const label = pLabel(state.platform);
    $('#side-platform').textContent = label;
    const pp = $('#p-platform'); pp.replaceChildren(document.createTextNode('Nền tảng '), OI.el('b', null, label));
    $('#side-foot').textContent = 'Nguồn: ' + state.files.map((f) => f.name).join(', ') + ' · ' + F.int(rows.length) + ' dòng. Dữ liệu chỉ nằm trên trình duyệt này.';
    $('#top-sub').textContent = label + ' · ' + (ds.length ? F.dmy(ds[0]) + ' – ' + F.dmy(ds[ds.length - 1]) : 'không có ngày') + ' · GMV = cột “' + state.mapping.gmv + '” · Số đơn = mã đơn không trùng';
    document.title = 'Order Insight · ' + label + ' · ' + (ds.length ? F.dmy(ds[0]) + '–' + F.dmy(ds[ds.length - 1]) : '');
    buildFilters();
    $('#screen-upload').hidden = true; $('#screen-dash').hidden = false;
    say('');
    window.scrollTo(0, 0);
    update();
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
  $('#btn-map').addEventListener('click', () => openMapper());
  $('#btn-new').addEventListener('click', () => { $('#screen-dash').hidden = true; $('#screen-upload').hidden = false; say(''); window.scrollTo(0, 0); });
  $('#btn-print').addEventListener('click', () => window.print());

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
  ['#d-from', '#d-to'].forEach((id) => $(id).addEventListener('change', (e) => {
    const el = e.target; if (el.value && !el.validity.valid) return;
    state.from = $('#d-from').value; state.to = $('#d-to').value; update();
  }));
  $$('.preset').forEach((b) => b.addEventListener('click', () => {
    const p = b.dataset.p;
    state.sel = { status: null, substatus: null, channel: null, category: null };
    state.from = state.to = ''; $('#d-from').value = $('#d-to').value = '';
    const stVals = $('.dd[data-key=status]')._vals || [], subVals = $('.dd[data-key=substatus]')._vals || [];
    const isC = (v) => /\bhuy\b|cancel/.test(OI.fold(v));
    if (p === 'valid') state.sel.status = stVals.filter((v) => !isC(v));
    if (p === 'cancel') state.sel.status = stVals.filter(isC);
    if (p === 'done') {
      const d = subVals.filter((v) => /da giao|hoan thanh|delivered|completed/.test(OI.fold(v)));
      if (d.length) state.sel.substatus = d;
      else state.sel.status = stVals.filter((v) => /da giao|hoan thanh|delivered|completed/.test(OI.fold(v)));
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
    $$('.dd').forEach((dd) => {
      const key = dd.dataset.key, s = state.sel[key]; if (!s) return; any = true;
      if (!s.length) { chips.append(OI.el('span', 'chip', dd.dataset.title + ': (không chọn mục nào)')); return; }
      s.forEach((v) => {
        const c = OI.el('span', 'chip', dd.dataset.title + ': ' + v);
        const x = OI.el('button', null, '×'); x.type = 'button'; x.title = 'Bỏ';
        x.onclick = () => { state.sel[key] = state.sel[key].filter((y) => y !== v); update(); };
        c.append(x); chips.append(c);
      });
    });
    if (state.from || state.to) { any = true; chips.append(OI.el('span', 'chip', 'Ngày: ' + (state.from ? F.dmy(state.from) : '…') + ' → ' + (state.to ? F.dmy(state.to) : '…'))); }
    if (!any) chips.append(OI.el('span', 'chip none', 'Đang xem toàn bộ đơn. Mở từng bộ lọc để chọn một hoặc nhiều mục.'));
    const isC = (v) => /\bhuy\b|cancel/.test(OI.fold(v));
    const stVals = $('.dd[data-key=status]')._vals || [];
    const s = state.sel, clean = !s.channel && !s.category && !state.from && !state.to;
    $$('.preset').forEach((b) => {
      const p = b.dataset.p; let on = false;
      if (p === 'all') on = clean && !s.status && !s.substatus;
      if (p === 'cancel') on = clean && !s.substatus && s.status && s.status.length && s.status.every(isC) && s.status.length === stVals.filter(isC).length;
      if (p === 'valid') on = clean && !s.substatus && s.status && s.status.length && s.status.every((v) => !isC(v)) && s.status.length === stVals.filter((v) => !isC(v)).length;
      if (p === 'done') on = clean && ((s.substatus && !s.status) || (s.status && !s.substatus)) && [...(s.substatus || s.status)].every((v) => /da giao|hoan thanh|delivered|completed/.test(OI.fold(v)));
      b.classList.toggle('on', !!on);
    });
  }

  /* ================= Vẽ ================= */
  function update() {
    syncFilters();
    const c = OI.compute(state.rows, state);
    state.last = c;
    kpis(c); insight(c);
    OI.chartDay($('#c-day'), c.day);
    OI.donut($('#c-status'), $('#l-status'), c.status, {
      value: (d) => d.orders, fmt: (d) => F.int(d.orders) + ' đơn', center: F.int, sub: 'đơn', aria: 'Cơ cấu trạng thái đơn',
      color: (d, i) => STATUS_COLOR(d.name) || OI.PALETTE[i % OI.PALETTE.length],
      tip: (d, s) => [['Số đơn', F.int(d.orders)], ['GMV', F.vnd(d.gmv)], ['Tỷ trọng', F.pct(s * 100)]],
    });
    timeCharts(c); skuBars(c); channel(c); skuTable(c);
    OI.waterfall($('#c-wf'), c.wf);
    OI.gauge($('#c-gauge'), c.S.cancelRate * 100, c.S.cancelled + '/' + c.S.orders + ' đơn huỷ');
    OI.barList($('#c-reason'), c.reasons, { label: (d) => d.name, value: (d) => d.orders, right: (d) => d.orders + ' đơn', color: () => 'linear-gradient(90deg, color-mix(in srgb, var(--rose) 65%, white), var(--rose))', emptyMsg: 'Bộ lọc đang chọn không có đơn huỷ.' });
    OI.barList($('#c-pay'), c.payment, {
      label: (d) => d.name, value: (d) => d.orders, right: (d) => d.orders + ' đơn · huỷ ' + F.pct(d.cancelRate * 100),
      color: (d, i) => OI.PALETTE[i % OI.PALETTE.length], tip: (d) => [['Số đơn', F.int(d.orders)], ['GMV', F.vnd(d.gmv)], ['Đơn huỷ', F.int(d.cancelled)]],
    });
    OI.barList($('#c-prov'), c.province.slice(0, 8), {
      label: (d) => d.name, value: (d) => d.gmv, right: (d) => F.short(d.gmv) + ' ₫ · ' + d.orders + ' đơn',
      color: () => 'linear-gradient(90deg, var(--teal), var(--blue))', emptyMsg: 'File không có cột tỉnh/thành.',
    });
    ordersTable(c);
  }

  function kpis(c) {
    const A = c.A, ALL = c.ALL;
    $('#p-orders').textContent = F.int(A.orders); $('#p-all').textContent = F.int(ALL.orders);
    $('#k-gmv').textContent = F.short(A.gmv) + ' ₫';
    $('#k-gmv-s').textContent = F.vnd(A.gmv) + (A.cancelled ? ' · hợp lệ ' + F.short(A.gmvValid) + ' ₫' : '');
    $('#k-share').textContent = ALL.gmv ? F.pct((A.gmv / ALL.gmv) * 100) + ' tổng file' : '–';
    $('#k-orders').textContent = F.int(A.orders);
    $('#k-orders-s').textContent = F.int(A.valid) + ' hợp lệ · ' + F.int(A.cancelled) + ' huỷ';
    $('#k-qty').textContent = F.int(A.qty);
    $('#k-qty-s').textContent = (A.orders ? (A.qty / A.orders).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' sản phẩm/đơn' : '–') + (c.gifts.qty ? ' · chưa tính ' + F.int(c.gifts.qty) + ' quà tặng' : '');
    $('#k-aov').textContent = A.orders ? F.short(A.gmv / A.orders) + ' ₫' : '–';
    $('#k-aov-s').textContent = A.orders ? F.vnd(A.gmv / A.orders) : 'không có đơn';
    $('#k-cancel').textContent = F.pct(c.S.cancelRate * 100);
    $('#k-cancel-s').textContent = F.int(c.S.cancelled) + '/' + F.int(c.S.orders) + ' đơn · mất ' + F.short(c.S.gmv - c.S.gmvValid) + ' ₫';
    OI.spark($('#spark'), c.day);
  }

  /* ---------- Insight: Việc cần làm (theo ưu tiên) & Nhận định chi tiết ---------- */
  const SEV = { bad: 'Rủi ro', warn: 'Cần chú ý', good: 'Tốt', info: 'Nhận định' };
  const PRIO = { 1: 'Ưu tiên cao', 2: 'Ưu tiên vừa', 3: 'Nên làm' };
  let showAllActs = false;

  function insight(c) {
    const ins = OI.insights(c.scope);
    state.ins = ins;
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

    renderPlan(ins);
    renderList(ins);
    setInsView(state.insView);
  }

  function renderPlan(ins) {
    const box = $('#ins-plan'); box.replaceChildren();
    if (!ins.plan.length) return OI.empty(box, 'Chưa đủ dữ liệu để đề xuất.');
    const list = OI.el('div', 'acts');
    const LIMIT = 5;
    const items = showAllActs ? ins.plan : ins.plan.slice(0, LIMIT);
    items.forEach((p, i) => {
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
    if (ins.plan.length > LIMIT) {
      const more = OI.el('button', 'more-btn', showAllActs ? 'Thu gọn' : 'Xem thêm ' + (ins.plan.length - LIMIT) + ' việc nên làm');
      more.type = 'button';
      more.addEventListener('click', () => { showAllActs = !showAllActs; renderPlan(state.ins); });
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

  function channel(c) {
    // Sàn không có cột kênh bán (vd. Shopee) → ẩn khối kênh, cho Top SKU rộng hết hàng
    const noCh = !c.channel.some((d) => d.name !== 'Không rõ') && !c.creator.length;
    $('#kenh').hidden = noCh;
    $('#sku').classList.toggle('s12', noCh); $('#sku').classList.toggle('s7', !noCh);
    $$('#nav a[href="#kenh"]').forEach((a) => { a.hidden = noCh; });
    if (noCh) return;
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
    else $('#c-creator').replaceChildren();
  }

  function skuTable(c) {
    const tb = $('#t-sku tbody'), tf = $('#t-sku tfoot'); tb.replaceChildren(); tf.replaceChildren();
    const { k, dir } = state.skuSort;
    const items = [...c.sku].sort((a, b) => (typeof a[k] === 'string' ? dir * a[k].localeCompare(b[k]) : dir * (a[k] - b[k])));
    $$('#t-sku th.sort').forEach((th) => { th.querySelector('.ar').textContent = th.dataset.k === k ? (dir < 0 ? '▼' : '▲') : '↕'; });
    const td = (t, cl) => OI.el('td', cl, t);
    if (!items.length) { const tr = OI.el('tr'); const x = td('Không có đơn nào khớp bộ lọc.', 'empty'); x.colSpan = 8; tr.append(x); tb.append(tr); return; }
    const mxs = Math.max(...items.map((d) => d.share)) || 1;
    items.forEach((d) => {
      const tr = OI.el('tr');
      const sh = OI.el('td', 'num'); const mn = OI.el('div', 'mini'); const tk = OI.el('div', 'track'); const fl = OI.el('div', 'fill');
      fl.style.width = (d.share / mxs) * 100 + '%'; fl.style.background = 'linear-gradient(90deg, var(--indigo), var(--blue))'; tk.append(fl); mn.append(tk, document.createTextNode(F.pct(d.share))); sh.append(mn);
      const cr = OI.el('td', 'num'); cr.append(OI.el('span', 'st ' + (d.cancel >= 50 ? 'bad' : d.cancel > 0 ? 'oth' : 'ok'), F.pct(d.cancel)));
      tr.append(td(d.sku, 'sku'), td(d.product || '', 'prod'), td(F.int(d.orders), 'num'), td(F.int(d.quantity), 'num'), td(F.int(d.gmv), 'num'), sh, td(F.int(d.aov), 'num'), cr);
      tb.append(tr);
    });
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

  function ordersTable(c) {
    const tb = $('#t-orders tbody'); tb.replaceChildren();
    const items = [...c.f].sort((a, b) => (b.ts || '').localeCompare(a.ts || ''));
    const show = state.rowLimit === 'all' ? items : items.slice(0, state.rowLimit);
    const td = (t, cl) => OI.el('td', cl, t);
    if (!show.length) { const tr = OI.el('tr'); const x = td('Không có đơn nào khớp bộ lọc.', 'empty'); x.colSpan = 8; tr.append(x); tb.append(tr); return; }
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

  /* ================= Menu & cuộn ================= */
  $('#burger').addEventListener('click', (e) => { e.stopPropagation(); $('#side').classList.toggle('show'); });
  document.addEventListener('click', (e) => { if (!$('#side').contains(e.target)) $('#side').classList.remove('show'); });
  const navLinks = $$('#nav a');
  navLinks.forEach((a) => a.addEventListener('click', () => { navLinks.forEach((x) => x.classList.toggle('active', x === a)); $('#side').classList.remove('show'); }));
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) navLinks.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + e.target.id)); }), { rootMargin: '-40% 0px -55% 0px' });
    navLinks.forEach((a) => { const t = $(a.getAttribute('href')); if (t) io.observe(t); });
  }
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (state.last) { OI.chartDay($('#c-day'), state.last.day); timeCharts(state.last); } }, 150); });
  window.addEventListener('beforeprint', () => { $('#ins-plan').hidden = false; $('#ins-list').hidden = false; });
  window.addEventListener('afterprint', () => setInsView(state.insView));

  // Cho phép test/nhúng: OI.loadFiles(FileList)
  OI.loadFiles = handleFiles;
})(window.OI);
