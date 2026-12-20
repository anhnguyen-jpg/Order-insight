/* Biểu đồ SVG/HTML không phụ thuộc thư viện — màu lấy từ biến CSS nên tự đổi theo sáng/tối */
(function (OI) {
  'use strict';
  const F = OI.fmt;
  const S = OI.svg;
  OI.PALETTE = ['var(--indigo)', 'var(--blue)', 'var(--teal)', 'var(--amber)', 'var(--rose)', 'var(--violet)', 'var(--sky)', 'var(--green)'];
  const P = OI.PALETTE;

  /* Tooltip */
  const tip = () => document.getElementById('tip');
  OI.showTip = (ev, title, lines) => {
    const t = tip();
    t.replaceChildren(OI.el('b', null, title));
    for (const [k, v] of lines) { const d = OI.el('div'); d.append(OI.el('span', null, k + ': '), document.createTextNode(v)); t.append(d); }
    const w = t.offsetWidth, h = t.offsetHeight;
    let x = ev.clientX + 14, y = ev.clientY - h - 10;
    if (x + w > innerWidth - 8) x = ev.clientX - w - 14;
    if (y < 8) y = ev.clientY + 16;
    t.style.left = Math.max(8, x) + 'px'; t.style.top = y + 'px'; t.style.opacity = 1;
  };
  OI.hideTip = () => { tip().style.opacity = 0; };

  OI.empty = (el, msg) => { el.replaceChildren(OI.el('div', 'empty', msg || 'Không có đơn nào khớp bộ lọc.')); };

  const niceMax = (v) => {
    if (!v) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    return [1, 2, 2.5, 5, 10].find((x) => x * p >= v) * p;
  };
  const gradient = (svg, id, c1, c2, vertical) => {
    const defs = S('defs', null, svg);
    const g = S('linearGradient', { id, x1: 0, y1: 0, x2: vertical ? 0 : 1, y2: vertical ? 1 : 0 }, defs);
    const s1 = S('stop', { offset: 0 }, g); s1.style.stopColor = c1;
    const s2 = S('stop', { offset: 1 }, g); s2.style.stopColor = c2; s2.style.stopOpacity = .75;
    return 'url(#' + id + ')';
  };
  const txt = (svg, attrs, text, cls) => { const t = S('text', attrs, svg); t.setAttribute('class', cls || 'axis'); t.textContent = text; return t; };

  /** Cột GMV + đường số đơn theo ngày */
  OI.chartDay = (el, day) => {
    el.replaceChildren();
    if (!day.some((d) => d.orders)) return OI.empty(el);
    const W = Math.max(300, el.clientWidth), H = 280, m = { l: 52, r: 48, t: 16, b: 30 };
    const svg = S('svg', { width: W, height: H, role: 'img', 'aria-label': 'Biểu đồ GMV và số đơn theo ngày' }, el);
    const fill = gradient(svg, 'gDay', 'var(--indigo)', 'var(--blue)', true);
    const n = day.length, iw = W - m.l - m.r, ih = H - m.t - m.b, step = iw / n, bw = Math.min(34, step * 0.6);
    const ymax = niceMax(Math.max(...day.map((d) => d.gmv)) * 1.05);
    const omax = Math.max(4, Math.ceil((Math.max(...day.map((d) => d.orders)) * 1.15) / 4) * 4);
    const y = (v) => m.t + ih - (v / ymax) * ih, yo = (v) => m.t + ih - (v / omax) * ih;
    for (let i = 0; i <= 4; i++) {
      const v = (ymax * i) / 4;
      S('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), class: 'gridline' }, svg);
      txt(svg, { x: m.l - 8, y: y(v), 'text-anchor': 'end', 'dominant-baseline': 'middle' }, F.short(v));
      if (i) txt(svg, { x: W - m.r + 8, y: yo((omax * i) / 4), 'dominant-baseline': 'middle' }, (omax * i) / 4 + (i === 4 ? ' đơn' : ''));
    }
    const every = Math.ceil(n / Math.max(1, Math.floor(iw / 46)));
    const hl = S('rect', { y: m.t, width: step, height: ih, rx: 8, opacity: 0 }, svg); hl.style.fill = 'var(--indigo)';
    day.forEach((d, i) => {
      const cx = m.l + step * i + step / 2;
      if (d.gmv > 0) { const r = S('rect', { x: cx - bw / 2, y: y(d.gmv), width: bw, height: Math.max(0, y(0) - y(d.gmv)), rx: Math.min(8, bw / 2.5) }, svg); r.style.fill = fill; }
      if (i % every === 0) txt(svg, { x: cx, y: H - 8, 'text-anchor': 'middle' }, F.dm(d.date));
    });
    const pts = day.map((d, i) => [m.l + step * i + step / 2, yo(d.orders)]);
    const path = S('path', { d: pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ',' + p[1]).join(''), fill: 'none', 'stroke-width': 2.4, 'stroke-linejoin': 'round' }, svg);
    path.style.stroke = 'var(--rose)';
    if (n <= 62) pts.forEach((p) => { const c = S('circle', { cx: p[0], cy: p[1], r: 3.5, 'stroke-width': 2 }, svg); c.style.fill = 'var(--card)'; c.style.stroke = 'var(--rose)'; });
    day.forEach((d, i) => {
      const r = S('rect', { x: m.l + step * i, y: m.t, width: step, height: ih, fill: 'transparent' }, svg);
      r.addEventListener('pointermove', (ev) => { hl.setAttribute('x', m.l + step * i); hl.setAttribute('opacity', 0.07);
        OI.showTip(ev, F.dmy(d.date), [['GMV', F.vnd(d.gmv)], ['Số đơn', F.int(d.orders)], ['GMV/đơn', d.orders ? F.vnd(d.gmv / d.orders) : '–']]); });
      r.addEventListener('pointerleave', () => { hl.setAttribute('opacity', 0); OI.hideTip(); });
    });
  };

  /** Cột dọc đơn giản (giờ, thứ). opts: {label(d), value(d), tip(d), highlight(d,i)} */
  OI.chartColumns = (el, items, opts) => {
    el.replaceChildren();
    if (!items.some((d) => opts.value(d))) return OI.empty(el);
    const W = Math.max(280, el.clientWidth), H = opts.height || 220, m = { l: 34, r: 8, t: 18, b: 26 };
    const svg = S('svg', { width: W, height: H, role: 'img', 'aria-label': opts.aria }, el);
    const fA = gradient(svg, opts.id + 'a', 'var(--indigo)', 'var(--blue)', true);
    const n = items.length, iw = W - m.l - m.r, ih = H - m.t - m.b, step = iw / n, bw = Math.max(3, Math.min(30, step * 0.62));
    const vmax = Math.max(4, Math.ceil(Math.max(...items.map(opts.value)) / 4) * 4);
    const y = (v) => m.t + ih - (v / vmax) * ih;
    for (let i = 0; i <= 4; i++) { const v = (vmax * i) / 4; S('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), class: 'gridline' }, svg); txt(svg, { x: m.l - 6, y: y(v), 'text-anchor': 'end', 'dominant-baseline': 'middle' }, F.short(v)); }
    const every = Math.ceil(n / Math.max(1, Math.floor(iw / 30)));
    items.forEach((d, i) => {
      const cx = m.l + step * i + step / 2, v = opts.value(d);
      if (opts.highlight && opts.highlight(d, i)) { const b = S('rect', { x: m.l + step * i, y: m.t, width: step, height: ih, rx: 6 }, svg); b.style.fill = 'var(--amber)'; b.style.opacity = .12; }
      if (v > 0) { const r = S('rect', { x: cx - bw / 2, y: y(v), width: bw, height: y(0) - y(v), rx: Math.min(6, bw / 2.5) }, svg); r.style.fill = opts.highlight && opts.highlight(d, i) ? 'var(--amber)' : fA; }
      if (i % every === 0) txt(svg, { x: cx, y: H - 8, 'text-anchor': 'middle' }, opts.label(d));
      const hit = S('rect', { x: m.l + step * i, y: m.t, width: step, height: ih, fill: 'transparent' }, svg);
      hit.addEventListener('pointermove', (ev) => OI.showTip(ev, opts.tipTitle(d), opts.tip(d)));
      hit.addEventListener('pointerleave', OI.hideTip);
    });
  };

  function arc(cx, cy, r0, r1, a0, a1) {
    const big = a1 - a0 > Math.PI ? 1 : 0;
    const p = (r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
    const [x0, y0] = p(r1, a0), [x1, y1] = p(r1, a1), [x2, y2] = p(r0, a1), [x3, y3] = p(r0, a0);
    return `M${x0},${y0}A${r1},${r1} 0 ${big} 1 ${x1},${y1}L${x2},${y2}A${r0},${r0} 0 ${big} 0 ${x3},${y3}Z`;
  }
  /** Biểu đồ tròn rỗng + chú thích */
  OI.donut = (el, legend, items, o) => {
    el.replaceChildren(); legend.replaceChildren();
    const total = items.reduce((s, d) => s + o.value(d), 0);
    if (!total) return OI.empty(el, 'Không có dữ liệu');
    const Z = 180, c = Z / 2, r1 = c - 4, r0 = r1 - 26;
    const svg = S('svg', { width: Z, height: Z, viewBox: `0 0 ${Z} ${Z}`, role: 'img', 'aria-label': o.aria }, el);
    let a = 0; const gap = items.length > 1 ? 0.025 : 0;
    items.forEach((d, i) => {
      const v = o.value(d); if (!v) return;
      const a1 = a + (v / total) * Math.PI * 2;
      const p = S('path', { d: items.filter((x) => o.value(x)).length === 1 ? arc(c, c, r0, r1, 0, Math.PI * 2 - 1e-4) : arc(c, c, r0, r1, a + gap / 2, Math.max(a + gap / 2 + 0.001, a1 - gap / 2)) }, svg);
      p.style.fill = o.color(d, i); p.style.cursor = 'pointer';
      p.addEventListener('pointermove', (ev) => OI.showTip(ev, d.name, o.tip(d, v / total)));
      p.addEventListener('pointerleave', OI.hideTip);
      a = a1;
    });
    const t1 = S('text', { x: c, y: c - 2, 'text-anchor': 'middle', 'font-size': 22, 'font-weight': 700 }, svg); t1.style.fill = 'var(--ink)'; t1.textContent = o.center(total);
    const t2 = S('text', { x: c, y: c + 18, 'text-anchor': 'middle', 'font-size': 11.5 }, svg); t2.style.fill = 'var(--muted)'; t2.textContent = o.sub;
    items.slice(0, 8).forEach((d, i) => {
      const li = OI.el('div', 'li'); const dot = OI.el('span', 'dot'); dot.style.background = o.color(d, i);
      const nm = OI.el('span', null, d.name); nm.style.minWidth = '0'; nm.style.overflow = 'hidden'; nm.style.textOverflow = 'ellipsis'; nm.style.whiteSpace = 'nowrap';
      li.append(dot, nm, OI.el('span', 'v', o.fmt(d)), OI.el('span', 'pc', F.pct((o.value(d) / total) * 100)));
      legend.append(li);
    });
    if (items.length > 8) legend.append(OI.el('div', 'sub-hint', '+ ' + (items.length - 8) + ' mục khác'));
  };

  /** Danh sách thanh ngang (HTML) */
  OI.barList = (el, items, o) => {
    el.replaceChildren();
    if (!items.length) return OI.empty(el, o.emptyMsg);
    if (o.title) el.append(OI.el('div', 'sub-hint', o.title));
    const mx = o.max || Math.max(...items.map(o.value)) || 1;
    items.forEach((d, i) => {
      const b = OI.el('div', 'bar'); const bl = OI.el('div', 'bl');
      bl.append(OI.el('b', null, o.label(d, i)), OI.el('span', null, o.right(d)));
      const tr = OI.el('div', 'track'); const fl = OI.el('div', 'fill');
      fl.style.width = '0%'; fl.style.background = o.color(d, i); tr.append(fl);
      b.append(bl, tr); el.append(b);
      requestAnimationFrame(() => { fl.style.width = (o.value(d) / mx) * 100 + '%'; });
      if (o.tip) { b.addEventListener('pointermove', (ev) => OI.showTip(ev, o.label(d, i), o.tip(d))); b.addEventListener('pointerleave', OI.hideTip); }
    });
  };

  /** Thác nước: giá gốc → trợ giá → doanh số SKU → voucher theo đơn → khách trả */
  OI.waterfall = (el, w) => {
    el.replaceChildren();
    if (!w.before) return OI.empty(el);
    const grad = (c) => 'linear-gradient(90deg, color-mix(in srgb, ' + c + ' 65%, white), ' + c + ')';
    const steps = [{ n: 'Giá gốc', v: w.before, from: 0, to: w.before, c: 'linear-gradient(90deg, var(--slate), color-mix(in srgb, var(--slate) 70%, var(--card)))' }];
    let cur = w.before;
    const minus = (n, v, c) => { if (v > 0) { steps.push({ n, v, from: cur - v, to: cur, c: grad(c), neg: 1 }); cur -= v; } };
    minus('Shop trợ giá', w.seller, 'var(--rose)');
    minus('Sàn trợ giá', w.plat, 'var(--amber)');
    steps.push({ n: 'Doanh số SKU (GMV)', v: w.after, from: 0, to: w.after, c: 'linear-gradient(90deg, var(--indigo), var(--blue))' });
    cur = w.after;
    if (w.shopVoucher || w.platVoucher) {
      minus('Voucher của shop', w.shopVoucher, 'var(--rose)');
      minus('Voucher của sàn', w.platVoucher, 'var(--amber)');
      steps.push({ n: 'Khách trả (chưa tính ship)', v: cur, from: 0, to: cur, c: 'linear-gradient(90deg, var(--teal), var(--green))' });
    }
    steps.forEach((s) => {
      const b = OI.el('div', 'bar'); const bl = OI.el('div', 'bl');
      bl.append(OI.el('b', null, s.n), OI.el('span', null, (s.neg ? '− ' : '') + F.vnd(s.v) + ' · ' + F.pct((s.v / w.before) * 100)));
      const tr = OI.el('div', 'track'); const fl = OI.el('div', 'fill');
      fl.style.left = Math.max(0, (s.from / w.before) * 100) + '%'; fl.style.width = Math.max(0.3, ((s.to - s.from) / w.before) * 100) + '%'; fl.style.background = s.c;
      tr.append(fl); b.append(bl, tr); el.append(b);
    });
  };

  /** Vòng tỷ lệ */
  OI.gauge = (el, pct, sub) => {
    el.replaceChildren();
    const Z = 150, r = 58, C = 2 * Math.PI * r;
    const svg = S('svg', { width: Z, height: Z, viewBox: `0 0 ${Z} ${Z}`, role: 'img', 'aria-label': 'Tỷ lệ ' + F.pct(pct) }, el);
    const bg = S('circle', { cx: Z / 2, cy: Z / 2, r, fill: 'none', 'stroke-width': 14 }, svg); bg.style.stroke = 'var(--soft)';
    const fg = S('circle', { cx: Z / 2, cy: Z / 2, r, fill: 'none', 'stroke-width': 14, 'stroke-linecap': 'round', 'stroke-dasharray': `${(C * Math.min(100, pct)) / 100} ${C}`, transform: `rotate(-90 ${Z / 2} ${Z / 2})` }, svg);
    fg.style.stroke = 'var(--rose)';
    const t = S('text', { x: Z / 2, y: Z / 2, 'text-anchor': 'middle', 'font-size': 24, 'font-weight': 700 }, svg); t.style.fill = 'var(--ink)'; t.textContent = F.pct(pct);
    const t2 = S('text', { x: Z / 2, y: Z / 2 + 20, 'text-anchor': 'middle', 'font-size': 11.5 }, svg); t2.style.fill = 'var(--muted)'; t2.textContent = sub;
  };

  /** Biểu đồ chồng 2 kỳ: A (đường đậm, có nền) và B (nét đứt). a, b: mảng số; labels: nhãn trục x; tipA/tipB(i): nhãn ngày */
  OI.chartCompare = (el, a, b, o) => {
    el.replaceChildren();
    const n = Math.max(a.length, b.length);
    if (!n || (!a.some(Boolean) && !b.some(Boolean))) return OI.empty(el, 'Hai kỳ đều không có đơn.');
    const W = Math.max(300, el.clientWidth), H = 260, m = { l: 52, r: 14, t: 14, b: 30 };
    const svg = S('svg', { width: W, height: H, role: 'img', 'aria-label': o.aria }, el);
    const defs = S('defs', null, svg); const g = S('linearGradient', { id: 'gCmp', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    const s1 = S('stop', { offset: 0 }, g); s1.style.stopColor = 'var(--indigo)'; s1.style.stopOpacity = .28;
    const s2 = S('stop', { offset: 1 }, g); s2.style.stopColor = 'var(--indigo)'; s2.style.stopOpacity = 0;
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const step = n > 1 ? iw / (n - 1) : 0;
    const ymax = niceMax(Math.max(1, ...a, ...b) * 1.08);
    const x = (i) => m.l + (n > 1 ? step * i : iw / 2), y = (v) => m.t + ih - (v / ymax) * ih;
    for (let i = 0; i <= 4; i++) { const v = (ymax * i) / 4; S('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), class: 'gridline' }, svg); txt(svg, { x: m.l - 8, y: y(v), 'text-anchor': 'end', 'dominant-baseline': 'middle' }, o.fmt(v)); }
    const every = Math.ceil(n / Math.max(1, Math.floor(iw / 44)));
    for (let i = 0; i < n; i += every) txt(svg, { x: x(i), y: H - 8, 'text-anchor': 'middle' }, o.labels[i] || '');
    const path = (arr) => arr.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1)).join('');
    if (b.length) { const pb = S('path', { d: path(b), fill: 'none', 'stroke-width': 2.2, 'stroke-dasharray': '6 5', 'stroke-linejoin': 'round' }, svg); pb.style.stroke = 'var(--slate)'; }
    if (a.length) {
      const area = S('path', { d: path(a) + `L${x(a.length - 1)},${y(0)}L${x(0)},${y(0)}Z` }, svg); area.style.fill = 'url(#gCmp)';
      const pa = S('path', { d: path(a), fill: 'none', 'stroke-width': 2.6, 'stroke-linejoin': 'round' }, svg); pa.style.stroke = 'var(--indigo)';
    }
    if (n <= 40) {
      b.forEach((v, i) => { const c = S('circle', { cx: x(i), cy: y(v), r: 3 }, svg); c.style.fill = 'var(--card)'; c.style.stroke = 'var(--slate)'; c.setAttribute('stroke-width', 2); });
      a.forEach((v, i) => { const c = S('circle', { cx: x(i), cy: y(v), r: 3.5 }, svg); c.style.fill = 'var(--card)'; c.style.stroke = 'var(--indigo)'; c.setAttribute('stroke-width', 2); });
    }
    const guide = S('line', { y1: m.t, y2: m.t + ih, opacity: 0 }, svg); guide.style.stroke = 'var(--muted)'; guide.setAttribute('stroke-dasharray', '3 3');
    const hw = n > 1 ? step : iw;
    for (let i = 0; i < n; i++) {
      const r = S('rect', { x: x(i) - hw / 2, y: m.t, width: hw, height: ih, fill: 'transparent' }, svg);
      r.addEventListener('pointermove', (ev) => {
        guide.setAttribute('x1', x(i)); guide.setAttribute('x2', x(i)); guide.setAttribute('opacity', .6);
        const lines = [];
        if (i < a.length) lines.push(['A · ' + o.tipA(i), o.fmtFull(a[i])]);
        if (i < b.length) lines.push(['B · ' + o.tipB(i), o.fmtFull(b[i])]);
        if (i < a.length && i < b.length && b[i]) lines.push(['Chênh lệch', F.pct((a[i] / b[i] - 1) * 100)]);
        OI.showTip(ev, o.labels[i] || '', lines);
      });
      r.addEventListener('pointerleave', () => { guide.setAttribute('opacity', 0); OI.hideTip(); });
    }
  };

  /** Đường nhỏ (sparkline) màu trắng trong thẻ KPI. values: mảng số */
  let sparkId = 0;
  OI.spark = (svg, values) => {
    svg.replaceChildren();
    const W = 300, H = 100; svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const v = (values || []).map((x) => (isFinite(x) ? x : 0));
    if (v.length < 2) return;
    const mx = Math.max(...v), mn = Math.min(0, ...v), rg = mx - mn || 1;
    const pts = v.map((x, i) => [(i / (v.length - 1)) * W, H - 6 - ((x - mn) / rg) * (H - 16)]);
    const id = 'gSp' + (++sparkId);
    const defs = S('defs', null, svg); const g = S('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    S('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 0.4 }, g); S('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': 0 }, g);
    const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('');
    S('path', { d: line + `L${W},${H}L0,${H}Z`, fill: 'url(#' + id + ')' }, svg);
    S('path', { d: line, fill: 'none', stroke: '#fff', 'stroke-width': 2.4, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }, svg);
  };
})(window.OI);
