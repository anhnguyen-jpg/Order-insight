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
    if ((state.from || state.to) && !r.date) return false;
    if (state.from && r.date < state.from) return false;
    if (state.to && r.date > state.to) return false;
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

    /* So sánh các kỳ có ngày cụ thể; không dùng đơn thiếu ngày. */
    let halves = null, comparisonNote = '';
    const mode = state.compare || 'previous';
    if (mode !== 'none' && d0 && d1 && d0 <= d1) {
      const shift = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
      const length = Math.round((Date.parse(d1) - Date.parse(d0)) / 864e5) + 1;
      let curFrom = d0, curTo = d1, prevFrom, prevTo;
      if (mode === 'halves' && length >= 2) {
        const n = Math.floor(length / 2);
        prevFrom = d0; prevTo = shift(d0, n - 1); curFrom = shift(d1, 1 - n);
      } else if (mode === 'previous') {
        prevTo = shift(d0, -1); prevFrom = shift(d0, -length);
      }
      const rangeLabel = (a, b) => OI.fmt.dmy(a) + ' – ' + OI.fmt.dmy(b);
      if (prevFrom) {
        comparisonNote = 'So sánh ' + rangeLabel(curFrom, curTo) + ' với ' + rangeLabel(prevFrom, prevTo) + '.';
        if (prevFrom < dates[0] || prevTo > dates[dates.length - 1]) {
          comparisonNote += ' Chưa đủ khoảng dữ liệu kỳ trước để tính %; hãy nạp thêm file hoặc chọn khoảng ngày ngắn hơn.';
        } else {
          const totals = (from, to) => {
            const inRange = (r) => r.date && r.date >= from && r.date <= to;
            const filter = OI.makeFilter({ ...state, from, to });
            const a = OI.agg(rows.filter((r) => inRange(r) && filter(r)));
            const s = OI.agg(rows.filter((r) => inRange(r) && filter(r, true)));
            return { ...a, sOrders: s.orders, sCancelled: s.cancelled };
          };
          halves = { cur: totals(curFrom, curTo), prev: totals(prevFrom, prevTo) };
          if (mode === 'halves' && length % 2) comparisonNote += ' Bỏ ngày giữa để hai kỳ có cùng số ngày.';
          comparisonNote += ' Ngày không có đơn trong khoảng dữ liệu được tính là 0; không gồm dòng thiếu ngày.';
        }
      } else comparisonNote = 'Cần ít nhất 2 ngày để so sánh hai nửa kỳ.';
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
      halves, comparisonNote, health, skuMix, ctx,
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
