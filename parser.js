/* Đọc file xlsx/csv → bảng thô → ghép cột theo nền tảng → danh sách dòng chuẩn hoá */
(function (OI) {
  'use strict';

  /** Nền tảng hỗ trợ. signature: các cột (không dấu, chữ thường) đặc trưng để nhận diện file. */
  const PLATFORMS = {
    tiktok: { label: 'TikTok Shop', file: 'File “Tất cả đơn hàng” (.xlsx/.csv) trong Seller Center', signature: ['seller sku', 'sku subtotal after discount', 'order substatus'] },
    shopee: { label: 'Shopee', file: 'File “Order.all…” (.xlsx) trong Kênh Người Bán › Tất cả đơn', signature: ['ma don hang', 'trang thai don hang', 'sku phan loai hang'] },
  };
  OI.PLATFORMS = PLATFORMS;

  /**
   * Các trường dashboard dùng. Tên cột viết KHÔNG DẤU, chữ thường (so khớp sau khi OI.fold).
   * tiktok / shopee: tên cột chính xác theo file của từng sàn (ưu tiên nền tảng đang chọn).
   * common: tên cột chung, cho phép khớp phần đầu — dùng cho file khác.
   * order: true = giá trị theo cả đơn (lặp lại trên mọi dòng), chỉ tính 1 lần mỗi đơn.
   */
  const FIELDS = [
    { key: 'order_id', label: 'Mã đơn (Order ID)', required: true, tiktok: ['order id'], shopee: ['ma don hang'], common: ['order sn', 'ma don', 'id don hang'] },
    { key: 'status', label: 'Trạng thái đơn', required: true, tiktok: ['order status'], shopee: ['trang thai don hang'], common: ['trang thai'] },
    { key: 'substatus', label: 'Trạng thái phụ (Substatus)', tiktok: ['order substatus'], common: ['trang thai phu'] },
    { key: 'return_status', label: 'Trả hàng / hoàn tiền', tiktok: ['cancelation/return type'], shopee: ['trang thai tra hang/hoan tien'] },
    { key: 'sku', label: 'Seller SKU (phân loại)', required: true, tiktok: ['seller sku'], shopee: ['sku phan loai hang'], common: ['ma sku', 'sku'] },
    { key: 'sku_parent', label: 'SKU sản phẩm (dự phòng)', shopee: ['sku san pham'] },
    { key: 'product', label: 'Tên sản phẩm', tiktok: ['product name'], shopee: ['ten san pham'], common: ['ten san pham'] },
    { key: 'variation', label: 'Phân loại', tiktok: ['variation'], shopee: ['ten phan loai hang'] },
    { key: 'quantity', label: 'Số lượng', tiktok: ['quantity'], shopee: ['so luong'], common: ['so luong'] },
    { key: 'gmv', label: 'Doanh số dòng SKU sau giảm giá (GMV)', required: true, tiktok: ['sku subtotal after discount'], shopee: ['tong so tien nguoi mua thanh toan', 'tong gia ban (san pham)'], common: ['thanh tien'] },
    { key: 'before', label: 'Thành tiền trước giảm giá', tiktok: ['sku subtotal before discount'] },
    { key: 'unit_price', label: 'Đơn giá gốc', tiktok: ['sku unit original price'], shopee: ['gia goc'] },
    { key: 'platform_discount', label: 'Sàn trợ giá (tổng dòng)', tiktok: ['sku platform discount'] },
    { key: 'platform_discount_unit', label: 'Sàn trợ giá (mỗi sản phẩm)', shopee: ['duoc shopee tro gia'] },
    { key: 'seller_discount', label: 'Shop trợ giá (tổng dòng)', tiktok: ['sku seller discount'], shopee: ['tong so tien duoc nguoi ban tro gia'] },
    { key: 'shop_voucher', label: 'Voucher của shop (theo đơn)', shopee: ['ma giam gia cua shop'], order: true },
    { key: 'platform_voucher', label: 'Voucher của sàn (theo đơn)', shopee: ['ma giam gia cua shopee'], order: true },
    { key: 'created', label: 'Thời gian đặt đơn', required: true, tiktok: ['created time'], shopee: ['ngay dat hang'], common: ['thoi gian dat hang', 'ngay dat hang', 'order creation time'] },
    { key: 'channel', label: 'Kênh bán (LIVE/Video…)', tiktok: ['order channel'] },
    { key: 'creator', label: 'Creator / Affiliate', tiktok: ['creator handle'] },
    { key: 'payment', label: 'Phương thức thanh toán', tiktok: ['payment method'], shopee: ['phuong thuc thanh toan'], common: ['phuong thuc thanh toan'] },
    { key: 'province', label: 'Tỉnh/Thành', tiktok: ['province'], shopee: ['tinh/thanh pho'], common: ['tinh/thanh pho'] },
    { key: 'cancel_reason', label: 'Lý do huỷ', tiktok: ['cancel reason'], shopee: ['ly do huy'], common: ['ly do huy'] },
    { key: 'cancel_by', label: 'Bên huỷ', tiktok: ['cancel by'] },
    { key: 'category', label: 'Ngành hàng', tiktok: ['product category'], common: ['nganh hang'] },
  ];
  OI.FIELDS = FIELDS;

  /** Đọc 1 File → { name, rows } */
  OI.readFile = (file) =>
    new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onerror = () => reject(new Error('Không đọc được file ' + file.name));
      fr.onload = () => {
        try {
          const isCsv = /\.csv$/i.test(file.name);
          const wb = isCsv
            ? XLSX.read(new TextDecoder('utf-8').decode(new Uint8Array(fr.result)), { type: 'string', raw: true })
            : XLSX.read(new Uint8Array(fr.result), { type: 'array', cellDates: false, cellNF: true });
          let best = null;
          for (const name of wb.SheetNames) {
            const ws = wb.Sheets[name];
            // Giữ đúng phân biệt ngày/giờ theo định dạng ô, kể cả 00:00 và lịch Excel 1904.
            for (const address of Object.keys(ws)) {
              const cell = ws[address];
              if (address[0] === '!' || cell.t !== 'n' || !cell.z || !XLSX.SSF.is_date(cell.z)) continue;
              const d = XLSX.SSF.parse_date_code(cell.v, { date1904: !!(wb.Workbook && wb.Workbook.WBProps && wb.Workbook.WBProps.date1904) });
              if (!d) continue;
              const pad = (n) => String(n).padStart(2, '0');
              const timeFormat = /[hs]/i.test(cell.z.replace(/"[^"]*"|\\./g, ''));
              cell.t = 's';
              cell.v = d.y + '-' + pad(d.m) + '-' + pad(d.d) + (timeFormat ? ' ' + pad(d.H) + ':' + pad(d.M) : '');
              delete cell.w; delete cell.z;
            }
            fixRange(ws);
            const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
            if (!best || rows.length > best.rows.length) best = { sheet: name, rows };
          }
          resolve({ name: file.name, sheet: best ? best.sheet : '', rows: best ? best.rows : [] });
        } catch (e) { reject(new Error('File ' + file.name + ' không đúng định dạng Excel/CSV')); }
      };
      fr.readAsArrayBuffer(file);
    });

  /** Một số file xuất từ sàn ghi sai vùng dữ liệu (!ref) — tính lại từ các ô thực có */
  function fixRange(ws) {
    let r1 = Infinity, c1 = Infinity, r2 = -1, c2 = -1;
    for (const k in ws) {
      if (k[0] === '!') continue;
      const a = XLSX.utils.decode_cell(k);
      if (a.r < r1) r1 = a.r; if (a.c < c1) c1 = a.c; if (a.r > r2) r2 = a.r; if (a.c > c2) c2 = a.c;
    }
    if (r2 >= 0) ws['!ref'] = XLSX.utils.encode_range({ s: { r: r1, c: c1 }, e: { r: r2, c: c2 } });
  }

  /** Tiêu đề trùng tên (Shopee có 2 cột “Tổng số tiền người mua thanh toán”) → thêm (2), (3)… */
  function uniqueHeaders(row) {
    const seen = new Map();
    return (row || []).map((h) => {
      const s = String(h == null ? '' : h).trim();
      const k = OI.fold(s); const n = (seen.get(k) || 0) + 1; seen.set(k, n);
      return n > 1 && s ? s + ' (' + n + ')' : s;
    });
  }
  OI.headersOf = (file, headerRow) => uniqueHeaders(file.rows[headerRow]);

  function score(header, f, platform) {
    const h = OI.fold(header);
    if (!h) return 0;
    const own = f[platform] || [];
    for (let i = 0; i < own.length; i++) if (h === own[i]) return 300 - i;
    for (const p of Object.keys(PLATFORMS)) if (p !== platform) { const a = f[p] || []; for (let i = 0; i < a.length; i++) if (h === a[i]) return 200 - i; }
    const c = f.common || [];
    for (let i = 0; i < c.length; i++) if (h === c[i]) return 150 - i;
    for (let i = 0; i < c.length; i++) if (c[i].length > 3 && h.startsWith(c[i])) return 50 - i;
    return 0;
  }

  /** Nhận diện nền tảng theo tiêu đề cột */
  function sniff(headers) {
    const fh = new Set(headers.map(OI.fold));
    let best = null, bs = 0;
    for (const [k, p] of Object.entries(PLATFORMS)) {
      const s = p.signature.filter((x) => fh.has(x)).length;
      if (s > bs) { bs = s; best = k; }
    }
    return bs >= 2 ? best : null;
  }

  /** Tìm dòng tiêu đề trong 15 dòng đầu + ghép cột theo nền tảng đã chọn */
  OI.detect = (rows, platform) => {
    let best = { idx: 0, hits: -1 };
    for (let i = 0; i < Math.min(15, rows.length); i++) {
      const hs = uniqueHeaders(rows[i]);
      const hits = FIELDS.reduce((s, f) => s + (hs.some((h) => score(h, f, platform) > 0) ? 1 : 0), 0);
      if (hits > best.hits) best = { idx: i, hits };
    }
    const headers = uniqueHeaders(rows[best.idx]);
    const mapping = {};
    const used = new Set();
    for (const f of FIELDS) {
      let bi = -1, bs = 0;
      headers.forEach((h, i) => { const s = score(h, f, platform); if (s > bs && !used.has(i)) { bs = s; bi = i; } });
      if (bi >= 0) { mapping[f.key] = headers[bi]; used.add(bi); }
    }
    return { headerRow: best.idx, headers, mapping, sniffed: sniff(headers) };
  };

  OI.missingRequired = (mapping) => FIELDS.filter((f) => f.required && !mapping[f.key]);

  /* ---------- Hiểu trạng thái & lý do huỷ ---------- */
  const DONE_RE = /(da giao|giao thanh cong|hoan thanh|da nhan|completed|delivered)/;
  const SHIP_RE = /(dang giao|dang van chuyen|da van chuyen|trung chuyen|cho giao|cho lay hang|in transit|shipped|to ship|awaiting)/;
  const RETURN_RE = /(tra hang|hoan tien|return|refund)/;
  const isCancelText = (s) => /(^|\s)(da huy|huy|cancel+ed|cancel)(\s|$)/.test(OI.fold(s));

  /** Trạng thái quá dài của Shopee → nhãn ngắn */
  function shortStatus(s) {
    const f = OI.fold(s);
    if (f.startsWith('nguoi mua xac nhan da nhan duoc hang')) return 'Đã nhận hàng';
    if (s.length > 40) return s.split(/[,.]/)[0].trim();
    return s;
  }
  /** “Hủy bởi người mua  lí do là: X” → { by: 'Khách huỷ', reason: 'X' } */
  function splitCancel(text, byCol) {
    const t = OI.nfc(text);
    let by = OI.nfc(byCol), reason = t;
    const m = t.match(/^(.*?)\s*l[íi]\s*do\s*l[àa]\s*[:：]\s*(.+)$/i);
    if (m) { reason = m[2].trim(); if (!by) by = m[1]; }
    const f = OI.fold(by);
    if (/(nguoi mua|buyer|user|khach)/.test(f)) by = 'Khách huỷ';
    else if (/(he thong|system|tu dong)/.test(f)) by = 'Hệ thống huỷ';
    else if (/(nguoi ban|seller)/.test(f)) by = 'Shop huỷ';
    return { by, reason };
  }

  /** Chuẩn hoá các file đã đọc theo mapping → mảng dòng */
  OI.normalize = (files, mapping, headerRows) => {
    const out = [];
    const seen = new Map(), vouchers = new Map();
    const audit = { files: [], duplicates: 0, skipped: 0 };
    files.forEach((file, fi) => {
      const hr = headerRows[fi];
      const fm = Array.isArray(mapping) ? mapping[fi] : mapping;
      const stats = { name: file.name || 'File ' + (fi + 1), sheet: file.sheet || '', accepted: 0, skipped: 0, duplicates: 0 };
      audit.files.push(stats);
      const headers = uniqueHeaders(file.rows[hr]);
      const col = {};
      for (const f of FIELDS) col[f.key] = fm[f.key] ? headers.indexOf(fm[f.key]) : -1;
      const has = (k) => col[k] >= 0;
      const get = (row, k) => (has(k) ? row[col[k]] : '');
      const occ = new Map();
      const fileVouchers = new Map();
      for (let r = hr + 1; r < file.rows.length; r++) {
        const row = file.rows[r];
        const id = OI.nfc(get(row, 'order_id'));
        // Bỏ dòng trống và dòng mô tả cột (TikTok có 1 dòng giải thích ngay dưới tiêu đề)
        if (!id || /\s/.test(id)) {
          if (row.some((v) => String(v == null ? '' : v).trim())) { stats.skipped++; audit.skipped++; }
          continue;
        }
        stats.accepted++;
        const rawStatus = OI.nfc(get(row, 'status'));
        const status = shortStatus(rawStatus) || '(trống)';
        const substatus = has('substatus') ? (shortStatus(OI.nfc(get(row, 'substatus'))) || status) : status;
        const st = OI.fold(status + ' ' + substatus);
        const qty = has('quantity') ? OI.num(get(row, 'quantity')) : 1;
        const gmv = OI.num(get(row, 'gmv'));
        const plat = OI.num(get(row, 'platform_discount')) + OI.num(get(row, 'platform_discount_unit')) * (qty || 1);
        const seller = OI.num(get(row, 'seller_discount'));
        let before = OI.num(get(row, 'before'));
        if (!before && has('unit_price')) before = OI.num(get(row, 'unit_price')) * (qty || 1);
        if (!before) before = gmv + plat + seller;
        const ov = fileVouchers.get(id) || {};
        for (const k of ['shop_voucher', 'platform_voucher']) {
          const v = get(row, k);
          if (has(k) && String(v == null ? '' : v).trim() !== '' && ov[k] == null) ov[k] = OI.num(v);
        }
        fileVouchers.set(id, ov);
        const t = OI.date(get(row, 'created'));
        const product = OI.nfc(get(row, 'product'));
        const sku = OI.nfc(get(row, 'sku')) || OI.nfc(get(row, 'sku_parent')) || product || '(không có SKU)';
        const isCancel = isCancelText(rawStatus);
        const cancel = isCancel ? splitCancel(get(row, 'cancel_reason'), get(row, 'cancel_by')) : { by: '', reason: '' };
        const retText = OI.fold(get(row, 'return_status'));
        const rec = {
          order_id: id, status, substatus, sku, product, skuMissing: !OI.nfc(get(row, 'sku')) && !OI.nfc(get(row, 'sku_parent')), variation: OI.nfc(get(row, 'variation')),
          quantity: qty, gmv, before, plat, seller,
          // Gán voucher ở cấp đơn sau khi hoàn tất loại trùng.
          shop_voucher: 0, platform_voucher: 0,
          date: t ? t.date : '', hour: t ? t.hour : null, ts: t ? t.ts : '',
          channel: OI.nfc(get(row, 'channel')) || 'Không rõ',
          creator: OI.nfc(get(row, 'creator')),
          payment: OI.nfc(get(row, 'payment')) || 'Không rõ',
          province: cleanProvince(get(row, 'province')),
          cancel_reason: cancel.reason, cancel_by: cancel.by,
          category: OI.nfc(get(row, 'category')) || 'Không rõ',
          // Quà tặng: dòng 0 ₫ có giá gốc > 0 hoặc tên có [Quà tặng]/gift → không tính vào SKU & giảm giá
          isGift: gmv === 0 && (before > 0 || /(qua tang|gift|tang kem)/.test(OI.fold(product))),
          isCancel,
          isDone: !isCancel && DONE_RE.test(st),
          isShip: !isCancel && SHIP_RE.test(st),
          isReturn: (retText && RETURN_RE.test(retText)) || RETURN_RE.test(OI.fold(status).slice(0, 12)),
        };
        // Bỏ trùng giữa nhiều file: cùng đơn + SKU + phân loại (+ thứ tự xuất hiện) → giữ bản ở file sau
        const base = JSON.stringify([id, sku, rec.variation]);
        const n = (occ.get(base) || 0) + 1; occ.set(base, n);
        const key = base + '|' + n;
        if (seen.has(key)) { out[seen.get(key)] = rec; stats.duplicates++; audit.duplicates++; }
        else { seen.set(key, out.length); out.push(rec); }
      }
      for (const [id, v] of fileVouchers) vouchers.set(id, { ...vouchers.get(id), ...v });
    });
    const assigned = new Set();
    for (const row of out) {
      if (!assigned.has(row.order_id)) {
        Object.assign(row, vouchers.get(row.order_id)); assigned.add(row.order_id);
      }
    }
    audit.rows = out.length;
    audit.orders = assigned.size;
    audit.missingDate = out.filter((r) => !r.date).length;
    audit.missingHour = out.filter((r) => r.hour == null).length;
    audit.missingSku = out.filter((r) => r.skuMissing).length;
    Object.defineProperty(out, 'audit', { value: audit });
    return out;
  };

  function cleanProvince(v) {
    const s = OI.nfc(v);
    if (!s || /^\*+$/.test(s)) return '';
    return s.replace(/^(Thành phố|Tỉnh|TP\.?)\s+/i, '');
  }
})(window.OI);
