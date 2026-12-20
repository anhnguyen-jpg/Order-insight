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
      const d = new Date(d0 + 'T00:00:00Z'), e = new Date(d1 + 'T00:00:00Z');
      let guard = 0;
      while (d <= e && guard++ < 1000) {
        const k = d.toISOString().slice(0, 10);
        const a = OI.agg(byDay.get(k) || []);
        day.push({ date: k, orders: a.orders, gmv: a.gmv });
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

    return {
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
