/* Tiện ích dùng chung: định dạng số, ngày, chuẩn hoá chữ */
window.OI = window.OI || {};
(function (OI) {
  'use strict';

  const NF = new Intl.NumberFormat('vi-VN');
  const N1 = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  OI.fmt = {
    int: (v) => NF.format(Math.round(v || 0)),
    pct: (v) => N1.format(v || 0) + '%',
    vnd: (v) => NF.format(Math.round(v || 0)) + ' ₫',
    short: (v) => {
      const a = Math.abs(v || 0);
      if (a >= 1e9) return N1.format(v / 1e9) + ' tỷ';
      if (a >= 1e6) return N1.format(v / 1e6) + ' tr';
      if (a >= 1e3) return NF.format(Math.round(v / 1e3)) + 'k';
      return NF.format(Math.round(v || 0));
    },
    dm: (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : ''),
    dmy: (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : ''),
  };

  /** Bỏ dấu tiếng Việt, viết thường, gộp khoảng trắng — dùng để so khớp tên cột / trạng thái */
  OI.fold = (s) =>
    String(s == null ? '' : s)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'D')
      .toLowerCase().replace(/\s+/g, ' ').trim();

  OI.nfc = (s) => (s == null ? '' : String(s)).normalize('NFC').trim();

  /** Đọc số tiền/số lượng: 1857000 | "1.857.000" | "1,857,000" | "1857000.5" | "₫1.857.000" */
  OI.num = (v) => {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    let s = String(v).replace(/[^\d.,\-]/g, '');
    if (!s) return 0;
    if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    else if (/^-?\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
    else if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(,\d{3})+\.\d+$/.test(s)) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
    const n = parseFloat(s);
    return isFinite(n) ? n : 0;
  };

  const pad = (n) => String(n).padStart(2, '0');
  /** Đọc ngày giờ → { date: 'YYYY-MM-DD', hour, ts } hoặc null.
   *  Hỗ trợ: Date, số serial Excel, "dd/mm/yyyy hh:mm:ss", "yyyy-mm-dd hh:mm", "dd-mm-yyyy" */
  OI.date = (v) => {
    if (v == null || v === '') return null;
    let y, mo, d, h = 0, mi = 0, hasTime = true;
    if (v instanceof Date && !isNaN(v)) {
      y = v.getFullYear(); mo = v.getMonth() + 1; d = v.getDate(); h = v.getHours(); mi = v.getMinutes();
    } else if (typeof v === 'number' && v > 20000 && v < 80000) {
      hasTime = !Number.isInteger(v);
      const ms = Math.round((v - 25569) * 86400000);
      const t = new Date(ms);
      y = t.getUTCFullYear(); mo = t.getUTCMonth() + 1; d = t.getUTCDate(); h = t.getUTCHours(); mi = t.getUTCMinutes();
    } else {
      const s = String(v).trim();
      let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})(?:[ T](\d{1,2}):(\d{2}))?/);
      if (m) { d = +m[1]; mo = +m[2]; y = +m[3]; hasTime = m[4] != null; h = +(m[4] || 0); mi = +(m[5] || 0); }
      else {
        m = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
        if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; hasTime = m[4] != null; h = +(m[4] || 0); mi = +(m[5] || 0); }
        else return null;
      }
    }
    if (!y || mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
    const check = new Date(Date.UTC(y, mo - 1, d));
    if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
    const date = y + '-' + pad(mo) + '-' + pad(d);
    return { date, hour: hasTime ? h : null, ts: date + (hasTime ? ' ' + pad(h) + ':' + pad(mi) : '') };
  };

  OI.uniq = (arr) => new Set(arr).size;
  OI.sum = (arr, f) => arr.reduce((s, r) => s + (f(r) || 0), 0);
  OI.groupBy = (arr, keyFn) => {
    const m = new Map();
    for (const r of arr) { const k = keyFn(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
    return m;
  };
  /** Tóm tắt một nhóm dòng: số đơn, đơn huỷ, GMV, GMV hợp lệ, số lượng (không tính quà tặng) */
  OI.agg = (rows) => {
    const ids = new Set(), cIds = new Set();
    let gmv = 0, gmvValid = 0, qty = 0;
    for (const r of rows) {
      ids.add(r.order_id); gmv += r.gmv; if (!r.isGift) qty += r.quantity;
      if (r.isCancel) cIds.add(r.order_id); else gmvValid += r.gmv;
    }
    const orders = ids.size, cancelled = cIds.size;
    return { orders, cancelled, valid: orders - cancelled, gmv, gmvValid, qty, cancelRate: orders ? cancelled / orders : 0 };
  };

  /** Phần tử DOM nhanh, luôn dùng textContent (an toàn với dữ liệu người dùng) */
  OI.el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  OI.svg = (tag, attrs, parent) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
})(window.OI);
