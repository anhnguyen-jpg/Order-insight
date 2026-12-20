/* Tính toán số liệu cho dashboard từ danh sách dòng đã chuẩn hoá */
(function (OI) {
  'use strict';

  /** Bộ lọc. sel[key] = null (tất cả) | mảng giá trị được chọn. skipStatus: bỏ qua lọc trạng thái */
  OI.makeFilter = (state) => (r, skipStatus) => {
    const s = state.sel;
    if (!skipStatus && s.status && !s.status.includes(r.status)) return false;
    if (!skipStatus && s.substatus && !s.substatus.includes(r.substatus)) return false;
    if (s.channel && !s.channel.includes(r.channel)) return false;
    if (s.category && !s.category.includes(r.category)) return false;
    if (state.from && r.date && r.date < state.from) return false;
    if (state.to && r.date && r.date > state.to) return false;
    return true;
  };

  OI.compute = (rows, state) => {
    const keep = OI.makeFilter(state);
    const f = rows.filter((r) => keep(r));
    const scope = rows.filter((r) => keep(r, true)); // mọi trạng thái — dùng cho tỷ lệ huỷ & insight
    const A = OI.agg(f), S = OI.agg(scope), ALL = OI.agg(rows);

    // Theo SKU
    const scopeBySku = OI.groupBy(scope.filter((r) => !r.isGift), (r) => r.sku);
    const sku = [...OI.groupBy(f.filter((r) => !r.isGift), (r) => r.sku)].map(([k, rs]) => {
      const a = OI.agg(rs), s = OI.agg(scopeBySku.get(k) || []);
      return {
        sku: k, product: rs[0].product, orders: a.orders, quantity: a.qty, gmv: a.gmv,
        share: A.gmv ? (a.gmv / A.gmv) * 100 : 0, aov: a.orders ? a.gmv / a.orders : 0,
        cancel: s.orders ? (s.cancelled / s.orders) * 100 : 0,
      };
    });

    // Theo ngày (lấp ngày trống = 0)
    const dates = rows.map((r) => r.date).filter(Boolean).sort();
    let d0 = state.from || dates[0], d1 = state.to || dates[dates.length - 1];
    const day = [];
    if (d0 && d1) {
      if (d0 < dates[0]) d0 = dates[0];
      if (d1 > dates[dates.length - 1]) d1 = dates[dates.length - 1];
      const byDay = OI.groupBy(f, (r) => r.date);
      const byDayS = OI.groupBy(scope, (r) => r.date);
      const d = new Date(d0 + 'T00:00:00Z'), e = new Date(d1 + 'T00:00:00Z');
      let guard = 0;
      while (d <= e && guard++ < 1000) {
        const k = d.toISOString().slice(0, 10);
        const a = OI.agg(byDay.get(k) || []), sa = OI.agg(byDayS.get(k) || []);
        day.push({ date: k, orders: a.orders, gmv: a.gmv, gmvValid: a.gmvValid, valid: a.valid, sOrders: sa.orders, sCancelled: sa.cancelled });
        d.setUTCDate(d.getUTCDate() + 1);
      }
    }

    // Theo giờ & thứ
    const hour = Array.from({ length: 24 }, (_, h) => ({ h, orders: 0, gmv: 0, ids: new Set() }));
    const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    const week = WD.map((n, i) => ({ name: n, i, ids: new Set(), gmv: 0 }));
    for (const r of f) {
      if (r.hour != null) { const o = hour[r.hour]; o.ids.add(r.order_id); o.gmv += r.gmv; }
      if (r.date) { const w = week[new Date(r.date + 'T00:00:00Z').getUTCDay()]; w.ids.add(r.order_id); w.gmv += r.gmv; }
    }
    hour.forEach((o) => { o.orders = o.ids.size; delete o.ids; });
    week.forEach((o) => { o.orders = o.ids.size; delete o.ids; });
    const weekOrdered = [1, 2, 3, 4, 5, 6, 0].map((i) => week[i]);

    const group = (key, src, skipEmpty) => {
      const g = OI.groupBy(src || f, (r) => r[key] || '');
      return [...g].filter(([k]) => !skipEmpty || k).map(([k, rs]) => ({ name: k || 'Không rõ', ...OI.agg(rs) }));
    };

    const reasons = [...OI.groupBy(f.filter((r) => r.isCancel), (r) => r.cancel_reason || 'Không ghi lý do')]
      .map(([name, rs]) => ({ name, orders: OI.uniq(rs.map((r) => r.order_id)) }))
      .sort((a, b) => b.orders - a.orders);

    /* So sánh nửa sau với nửa đầu của khoảng ngày đang xem (cùng số ngày) */
    let halves = null;
    if (day.length >= 2) {
      const n = Math.floor(day.length / 2);
      const pick = (arr) => arr.reduce((m, d) => {
        m.gmv += d.gmv; m.gmvValid += d.gmvValid; m.orders += d.orders; m.sOrders += d.sOrders; m.sCancelled += d.sCancelled; return m;
      }, { gmv: 0, gmvValid: 0, orders: 0, sOrders: 0, sCancelled: 0 });
      halves = { n, prev: pick(day.slice(0, n)), cur: pick(day.slice(day.length - n)) };
    }

    /* Sức khoẻ vận hành (tính trên mọi trạng thái) */
    const sValid = scope.filter((r) => !r.isCancel);
    const SV = OI.agg(sValid);
    const doneN = OI.uniq(sValid.filter((r) => r.isDone).map((r) => r.order_id));
    const retN = OI.uniq(scope.filter((r) => r.isReturn).map((r) => r.order_id));
    const goods = scope.filter((r) => !r.isGift);
    const hBefore = OI.sum(goods, (r) => r.before);
    const hShopDisc = OI.sum(goods, (r) => r.seller) + OI.sum(scope, (r) => r.shop_voucher);
    const health = {
      validRate: S.orders ? SV.valid / S.orders : null,
      doneRate: SV.valid ? doneN / SV.valid : null,
      noReturn: SV.valid ? 1 - retN / SV.valid : null,
      priceKeep: hBefore ? 1 - hShopDisc / hBefore : null,
    };

    /* Cơ cấu GMV theo SKU: top 4 + còn lại */
    const skuSorted = [...sku].sort((a, b) => b.gmv - a.gmv);
    const skuMix = skuSorted.slice(0, 4).map((d) => ({ name: d.sku, gmv: d.gmv, orders: d.orders }));
    if (skuSorted.length > 4) {
      const rest = skuSorted.slice(4);
      skuMix.push({ name: 'Còn lại (' + rest.length + ' SKU)', gmv: rest.reduce((t, d) => t + d.gmv, 0), orders: rest.reduce((t, d) => t + d.orders, 0), rest: true });
    }

    const ctx = {
      skus: OI.uniq(f.filter((r) => !r.isGift).map((r) => r.sku)),
      provinces: OI.uniq(f.filter((r) => r.province).map((r) => r.province)),
      creators: OI.uniq(f.filter((r) => r.creator).map((r) => r.creator)),
      d0: day.length ? day[0].date : '', d1: day.length ? day[day.length - 1].date : '',
    };

    return {
      halves, health, skuMix, ctx,
      f, scope, A, S, ALL, sku, day, hour, week: weekOrdered, reasons,
      status: group('substatus').sort((a, b) => b.orders - a.orders),
      channel: group('channel').sort((a, b) => b.gmv - a.gmv),
      creator: group('creator', null, true).sort((a, b) => b.gmv - a.gmv),
      payment: group('payment').sort((a, b) => b.orders - a.orders),
      province: group('province', null, true).sort((a, b) => b.gmv - a.gmv),
      wf: (() => {
        const p = f.filter((r) => !r.isGift);
        return { before: OI.sum(p, (r) => r.before), plat: OI.sum(p, (r) => r.plat), seller: OI.sum(p, (r) => r.seller), after: OI.sum(p, (r) => r.gmv),
          shopVoucher: OI.sum(f, (r) => r.shop_voucher), platVoucher: OI.sum(f, (r) => r.platform_voucher) };
      })(),
      gifts: { lines: f.filter((r) => r.isGift).length, qty: OI.sum(f.filter((r) => r.isGift), (r) => r.quantity), orders: OI.uniq(f.filter((r) => r.isGift).map((r) => r.order_id)) },
    };
  };
})(window.OI);

/* ===== So sánh kỳ: tiện ích ngày & số liệu cho một khoảng ngày bất kỳ ===== */
(function (OI) {
  'use strict';
  const D = {};
  const toD = (iso) => new Date(iso + 'T00:00:00Z');
  const toI = (d) => d.toISOString().slice(0, 10);
  D.add = (iso, n) => { const d = toD(iso); d.setUTCDate(d.getUTCDate() + n); return toI(d); };
  D.diff = (a, b) => Math.round((toD(b) - toD(a)) / 864e5); // số ngày từ a đến b
  D.len = (r) => D.diff(r.from, r.to) + 1;
  D.monday = (iso) => { const d = toD(iso); const w = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - w); return toI(d); };
  D.monthStart = (iso) => iso.slice(0, 8) + '01';
  D.monthEnd = (iso) => { const d = toD(D.monthStart(iso)); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return toI(d); };
  /** Lùi/tiến n tháng, giữ ngày trong tháng (ngày 31 → ngày cuối tháng nếu tháng đích ngắn hơn) */
  D.shiftMonth = (iso, n) => {
    const y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + n, day = +iso.slice(8, 10);
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return toI(new Date(Date.UTC(y, m, Math.min(day, last))));
  };
  D.isoWeek = (iso) => { const d = toD(iso); d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7)); const y = new Date(Date.UTC(d.getUTCFullYear(), 0, 4)); return 1 + Math.round(((d - y) / 864e5 - 3 + ((y.getUTCDay() + 6) % 7)) / 7); };
  D.dows = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  D.dow = (iso) => D.dows[toD(iso).getUTCDay()];
  D.label = (r) => (r.from === r.to ? D.dow(r.from) + ' ' + OI.fmt.dmy(r.from) : OI.fmt.dm(r.from) + ' – ' + OI.fmt.dmy(r.to));
  OI.D = D;

  /**
   * Số liệu cho đúng khoảng [from, to], vẫn theo bộ lọc trạng thái/kênh/ngành hàng (bỏ qua ô ngày chung).
   * Trả về cả số liệu theo ngày (hoặc theo giờ khi chỉ có 1 ngày), theo SKU và theo kênh.
   */
  OI.period = (rows, state, range, bounds) => {
    const st = { ...state, from: '', to: '' };
    const keep = OI.makeFilter(st);
    const inR = (r) => r.date && r.date >= range.from && r.date <= range.to;
    const f = rows.filter((r) => inR(r) && keep(r));
    const scope = rows.filter((r) => inR(r) && keep(r, true));
    const A = OI.agg(f), S = OI.agg(scope);
    const days = D.len(range);
    // Phần nào của kỳ có dữ liệu trong file
    const covFrom = range.from < bounds.min ? bounds.min : range.from;
    const covTo = range.to > bounds.max ? bounds.max : range.to;
    const covered = covFrom <= covTo ? D.diff(covFrom, covTo) + 1 : 0;
    // Theo ngày (index 0..days-1) và theo giờ
    const byDay = OI.groupBy(f, (r) => r.date);
    const daily = [];
    for (let i = 0; i < days; i++) {
      const iso = D.add(range.from, i), a = OI.agg(byDay.get(iso) || []);
      daily.push({ date: iso, gmv: a.gmv, orders: a.orders, gmvValid: a.gmvValid, inData: iso >= bounds.min && iso <= bounds.max });
    }
    const hourly = Array.from({ length: 24 }, (_, h) => ({ h, ids: new Set(), gmv: 0 }));
    f.forEach((r) => { if (r.hour != null) { hourly[r.hour].ids.add(r.order_id); hourly[r.hour].gmv += r.gmv; } });
    hourly.forEach((o) => { o.orders = o.ids.size; delete o.ids; });
    const sku = new Map();
    [...OI.groupBy(f.filter((r) => !r.isGift), (r) => r.sku)].forEach(([k, rs]) => { const a = OI.agg(rs); sku.set(k, { sku: k, product: rs[0].product, gmv: a.gmv, orders: a.orders, qty: a.qty, cancelled: a.cancelled }); });
    const channel = new Map();
    [...OI.groupBy(f, (r) => r.channel)].forEach(([k, rs]) => { const a = OI.agg(rs); channel.set(k, { name: k, gmv: a.gmv, orders: a.orders }); });
    return {
      range, days, covered, f, A, S,
      aov: A.orders ? A.gmv / A.orders : 0,
      aovValid: A.valid ? A.gmvValid / A.valid : 0,
      perDayGmv: covered ? A.gmv / covered : 0,
      perDayOrders: covered ? A.orders / covered : 0,
      daily, hourly, sku, channel,
    };
  };
})(window.OI);
