/* Bộ máy Insight & đề xuất kiểu marketer trên sàn.
 * Mọi nhận định được tạo từ quy tắc bên dưới — chỉnh ngưỡng trong CONFIG cho hợp ngành hàng.
 * Mỗi nhận định: { sev, title, metric, summary, recs: [{ t: việc cần làm (ngắn), d: chi tiết, impact: ₫ bị ảnh hưởng }], kpi } */
(function (OI) {
  'use strict';

  const CONFIG = {
    cancelWarn: 0.12,      // tỷ lệ huỷ ≥ 12% → cần chú ý
    cancelBad: 0.25,       // ≥ 25% → rủi ro
    heroShare: 0.5,        // SKU #1 chiếm ≥ 50% GMV hợp lệ → phụ thuộc
    minOrders: 3,          // số đơn tối thiểu để xét một SKU/creator
    skuCancelBad: 0.4,     // SKU huỷ ≥ 40% → SKU có vấn đề
    minGroup: 5,           // số đơn tối thiểu để so sánh kênh / thanh toán
    gapPts: 0.10,          // chênh lệch tỷ lệ huỷ ≥ 10 điểm % → đáng chú ý
    sellerDiscWarn: 0.15,  // shop giảm (trợ giá + voucher) ≥ 15% giá gốc → cảnh báo biên lợi nhuận
    sellerDiscBad: 0.25,
    basketLow: 1.3,        // < 1,3 sản phẩm/đơn → nên đẩy combo
    videoLow: 0.15,        // video < 15% GMV → nên đẩy video
    liveHigh: 0.6,         // LIVE > 60% GMV → phụ thuộc live
    creatorTop: 0.4,       // 1 creator > 40% GMV affiliate → phụ thuộc
    creatorFew: 5,         // < 5 creator có đơn → nên mở rộng mạng lưới
    returnWarn: 0.05,      // trả hàng ≥ 5% đơn hợp lệ → cảnh báo
  };
  OI.INSIGHT_CONFIG = CONFIG;

  const F = OI.fmt;
  const pc = (x) => F.pct(x * 100);
  const isLive = (n) => /live/.test(OI.fold(n));
  const isVideo = (n) => /video/.test(OI.fold(n));
  const isCard = (n) => /(product card|the san pham|trang san pham)/.test(OI.fold(n));
  const isCOD = (n) => /(khi giao hang|khi nhan hang|cod|cash on delivery)/.test(OI.fold(n));
  const roundUp = (v, step) => Math.ceil(v / step) * step;
  const ids = (rs) => OI.uniq(rs.map((r) => r.order_id));

  /** Lý do huỷ → việc cần làm */
  function reasonAdvice(reason) {
    const r = OI.fold(reason);
    if (/(khong xu ly don hang dung han|nguoi ban (khong|huy)|seller|het hang|out of stock)/.test(r))
      return { t: 'Xử lý đơn đúng hạn, đồng bộ tồn kho', d: 'Đơn bị huỷ vì shop xử lý trễ/hết hàng ảnh hưởng điểm vận hành. Bật nhắc xử lý đơn, kiểm tra tồn kho mỗi sáng và tạm ẩn SKU sắp hết.' };
    if (/(thay doi (don hang|san pham)|doi san pham|phuong thuc thanh toan|dia chi|thong tin|change)/.test(r) && !/thu tuc/.test(r))
      return { t: 'Hướng dẫn khách đổi đơn thay vì huỷ', d: 'Khách huỷ để đổi sản phẩm/phân loại/địa chỉ. Thêm tin nhắn tự động hướng dẫn chỉnh đơn, trả lời chat trong 5 phút đầu sau khi đặt.' };
    if (/(chua (duoc )?thanh toan|tre han thanh toan|qua han|unpaid|payment (timeout|overdue))/.test(r))
      return { t: 'Nhắc khách hoàn tất thanh toán', d: 'Đơn bị hệ thống huỷ vì chưa thanh toán. Gửi tin nhắc trong 15–30 phút sau khi đặt, kèm hướng dẫn ví/thẻ/trả sau.' };
    if (/(thu tuc thanh toan|thanh toan.*(phuc tap|rac roi))/.test(r))
      return { t: 'Đơn giản hoá bước thanh toán', d: 'Khách thấy thanh toán rắc rối. Ghim hướng dẫn các phương thức phổ biến (ví, trả sau, thẻ nội địa) và bật thêm phương thức nếu sàn cho phép.' };
    if (/(khong con nhu cau|doi y|changed? mind|no longer)/.test(r))
      return { t: 'Giữ chân khách ngay sau khi đặt', d: 'Khách đổi ý. Nhắn xác nhận đơn kèm voucher nhỏ trong 1–2 giờ đầu và đóng gói trong ngày để khách nhận hàng sớm.' };
    if (/(gia (re|tot) hon|better price|cheaper)/.test(r))
      return { t: 'Rà lại giá so với đối thủ', d: 'Khách tìm được giá tốt hơn. So giá với shop khác và sàn khác; dùng voucher shop hoặc giá độc quyền cho SKU bị huỷ vì giá.' };
    if (/(giao.*(that bai|khong thanh cong)|failed delivery)/.test(r))
      return { t: 'Xác nhận đơn giá trị cao trước khi giao', d: 'Giao thất bại tốn phí ship hai chiều. Gọi/nhắn xác nhận đơn giá trị cao và theo dõi đơn vị vận chuyển.' };
    return null;
  }
  function channelAdvice(name) {
    if (isLive(name)) return { t: 'Chốt đơn chặt hơn trong LIVE', d: 'Nhắc "thanh toán ngay để giữ giá", ghim voucher thanh toán online và có người nhắn xác nhận ngay sau phiên live.' };
    if (isVideo(name)) return { t: 'Rà nội dung video bán hàng', d: 'Kiểm tra video có hứa hẹn quá mức hoặc giá không khớp với trang sản phẩm.' };
    if (isCard(name)) return { t: 'Tối ưu trang sản phẩm', d: 'Rà ảnh, mô tả, thời gian giao dự kiến và đánh giá để giảm đặt nhầm.' };
    return { t: 'Rà lại kênh ' + name, d: 'Kiểm tra nội dung chốt đơn và thông tin sản phẩm hiển thị ở kênh này.' };
  }

  /** rows: các dòng trong phạm vi (mọi trạng thái). Trả về { summary, cards, plan, counts } */
  OI.insights = (rows) => {
    const cards = [];
    const S = OI.agg(rows);
    if (!S.orders) return { summary: [], cards, plan: [], counts: {} };
    const valid = rows.filter((r) => !r.isCancel);
    const V = OI.agg(valid);
    const goods = (rs) => rs.filter((r) => !r.isGift); // bỏ dòng quà tặng khi xét SKU / giảm giá
    const aovValid = V.valid ? V.gmvValid / V.valid : 0;
    const push = (c) => cards.push(c);
    const lost = S.gmv - S.gmvValid;
    const cancelled = rows.filter((r) => r.isCancel);

    /* 1. Huỷ đơn */
    if (S.cancelled) {
      const sev = S.cancelRate >= CONFIG.cancelBad ? 'bad' : S.cancelRate >= CONFIG.cancelWarn ? 'warn' : 'good';
      const reasons = [...OI.groupBy(cancelled, (r) => r.cancel_reason || 'Không ghi lý do')]
        .map(([k, rs]) => ({ k, n: ids(rs), g: OI.sum(rs, (r) => r.gmv) })).sort((a, b) => b.n - a.n);
      const byWho = [...OI.groupBy(cancelled.filter((r) => r.cancel_by), (r) => r.cancel_by)].map(([k, rs]) => k + ' ' + ids(rs));
      const recs = [];
      reasons.forEach((x) => {
        const a = reasonAdvice(x.k); if (!a) return;
        const ex = recs.find((r) => r.t === a.t);
        if (ex) { ex.impact += x.g; ex.why += ', “' + x.k + '” (' + x.n + ')'; }
        else recs.push({ ...a, impact: x.g, why: '“' + x.k + '” (' + x.n + ' đơn)' });
      });
      recs.sort((a, b) => b.impact - a.impact);
      push({
        id: 'cancel', sev, title: 'Tỷ lệ huỷ đơn', metric: pc(S.cancelRate), impact: lost,
        summary: F.int(S.cancelled) + '/' + F.int(S.orders) + ' đơn bị huỷ, mất ' + F.short(lost) + ' ₫ GMV' + (byWho.length ? ' (' + byWho.join(', ') + ')' : '') + '.',
        detail: 'Lý do: ' + reasons.slice(0, 5).map((x) => x.k + ' (' + x.n + ')').join(' · '),
        recs: recs.slice(0, 4), kpi: 'Tỷ lệ huỷ < ' + pc(CONFIG.cancelWarn),
      });
    }

    /* 2. Kênh huỷ cao bất thường */
    const chAll = [...OI.groupBy(rows, (r) => r.channel)].map(([k, rs]) => ({ name: k, ...OI.agg(rs) }));
    const badCh = chAll.filter((c) => c.name !== 'Không rõ' && c.orders >= CONFIG.minGroup && c.cancelRate >= S.cancelRate + CONFIG.gapPts);
    if (badCh.length) {
      push({
        id: 'channel-cancel', sev: 'warn', title: 'Kênh có tỷ lệ huỷ cao hơn trung bình', metric: badCh.map((c) => c.name + ' ' + pc(c.cancelRate)).join(' · '),
        summary: 'Trung bình toàn shop ' + pc(S.cancelRate) + '; ' + badCh.map((c) => c.name + ' huỷ ' + c.cancelled + '/' + c.orders + ' đơn').join(', ') + '.',
        recs: badCh.map((c) => ({ ...channelAdvice(c.name), impact: c.gmv - c.gmvValid })), kpi: 'Tỷ lệ huỷ từng kênh ≈ trung bình',
      });
    }

    /* 3. SKU bị huỷ nhiều */
    const skuAll = [...OI.groupBy(goods(rows), (r) => r.sku)].map(([k, rs]) => ({ sku: k, ...OI.agg(rs) }));
    const badSku = skuAll.filter((s) => (s.orders >= CONFIG.minOrders && s.cancelRate >= CONFIG.skuCancelBad) || (s.orders >= 2 && s.cancelRate === 1))
      .sort((a, b) => (b.gmv - b.gmvValid) - (a.gmv - a.gmvValid)).slice(0, 4);
    if (badSku.length) {
      const imp = badSku.reduce((s, x) => s + x.gmv - x.gmvValid, 0);
      push({
        id: 'bad-sku', sev: 'bad', title: 'SKU bị huỷ nhiều', metric: badSku.length + ' SKU', impact: imp,
        summary: badSku.map((s) => s.sku + ' huỷ ' + s.cancelled + '/' + s.orders).join(' · '),
        recs: [{ t: 'Rà giá, nội dung & tồn kho của SKU huỷ nhiều', d: 'Kiểm tra ' + badSku.map((s) => s.sku).join(', ') + ': giá so với đối thủ, ảnh/mô tả, thời gian giao dự kiến, tồn kho; thêm FAQ (bảo hành, kích thước…) vào chat tự động.', impact: imp }],
        kpi: 'Tỷ lệ huỷ mỗi SKU < 20%',
      });
    }

    /* 4. Phụ thuộc SKU chủ lực */
    const skuV = [...OI.groupBy(goods(valid), (r) => r.sku)].map(([k, rs]) => ({ sku: k, ...OI.agg(rs) })).sort((a, b) => b.gmvValid - a.gmvValid);
    if (skuV.length && V.gmvValid) {
      const top = skuV[0], share = top.gmvValid / V.gmvValid;
      const top3 = skuV.slice(0, 3).reduce((s, x) => s + x.gmvValid, 0) / V.gmvValid;
      const next = skuV.slice(1, 3).map((x) => x.sku);
      if (share >= CONFIG.heroShare) {
        push({
          id: 'hero', sev: 'warn', title: 'Phụ thuộc vào 1 SKU chủ lực', metric: top.sku + ' · ' + pc(share),
          summary: top.sku + ' mang về ' + pc(share) + ' GMV hợp lệ; top 3 SKU chiếm ' + pc(top3) + '.',
          recs: [
            { t: 'Làm combo/bundle cho ' + top.sku, d: 'Ghép ' + top.sku + ' với phụ kiện hoặc SKU giá thấp hơn để tăng giá trị đơn.' },
            next.length ? { t: 'Đẩy SKU #2–#3: ' + next.join(', '), d: 'Voucher riêng, affiliate hoặc ads để giảm phụ thuộc vào một SKU.' } : null,
            { t: 'Giữ tồn kho & giá ' + top.sku + ' trước campaign', d: 'Một sự cố tồn kho/giá ở SKU này sẽ kéo cả doanh thu xuống.' },
          ].filter(Boolean),
          kpi: 'SKU #1 < ' + pc(CONFIG.heroShare) + ' GMV',
        });
      } else {
        push({
          id: 'spread', sev: 'info', title: 'Doanh thu phân bổ giữa nhiều SKU', metric: 'Top 3 = ' + pc(top3),
          summary: 'SKU dẫn đầu ' + top.sku + ' chiếm ' + pc(share) + ' GMV hợp lệ.',
          recs: [{ t: 'Chọn 1–2 SKU “hero” cho campaign tới', d: 'Ưu tiên SKU bán đều, ít huỷ; tập trung ngân sách ads/affiliate vào đó.' }], kpi: 'GMV hero SKU',
        });
      }
    }

    /* 5. SKU tiềm năng */
    const topName = skuV.length ? skuV[0].sku : null;
    const promising = skuAll.filter((s) => s.sku !== topName && s.valid >= 2 && s.cancelRate <= 0.1).sort((a, b) => b.gmvValid - a.gmvValid).slice(0, 3);
    if (promising.length) {
      push({
        id: 'promising', sev: 'good', title: 'SKU tiềm năng để scale', metric: promising.length + ' SKU',
        summary: promising.map((s) => s.sku + ' (' + s.valid + ' đơn, ' + F.short(s.gmvValid) + ')').join(' · '),
        recs: [{ t: 'Tăng ngân sách cho ' + promising.map((s) => s.sku).join(', '), d: 'Đơn ổn định, gần như không bị huỷ: thử tăng ads/affiliate 20–30% và theo dõi ROAS.' }],
        kpi: 'GMV các SKU tiềm năng',
      });
    }

    /* 6. Cơ cấu kênh bán */
    const chV = [...OI.groupBy(valid, (r) => r.channel)].map(([k, rs]) => ({ name: k, ...OI.agg(rs) })).sort((a, b) => b.gmvValid - a.gmvValid);
    const hasChannel = chV.some((c) => c.name !== 'Không rõ');
    if (hasChannel && V.gmvValid) {
      const share = (n) => chV.filter((c) => n(c.name)).reduce((s, c) => s + c.gmvValid, 0) / V.gmvValid;
      const live = share(isLive), video = share(isVideo);
      const bestAov = [...chV].filter((c) => c.valid >= 2).sort((a, b) => b.gmvValid / b.valid - a.gmvValid / a.valid)[0];
      const recs = [];
      if (live > CONFIG.liveHigh) recs.push({ t: 'Giảm phụ thuộc LIVE', d: 'LIVE chiếm ' + pc(live) + ' GMV: xây thêm video ngắn và affiliate để có đơn ngoài giờ live.' });
      if (!chV.some((c) => isLive(c.name))) recs.push({ t: 'Thử 2–3 phiên LIVE/tuần', d: 'Chưa có đơn từ LIVE; bắt đầu vào khung giờ vàng.' });
      if (video < CONFIG.videoLow) recs.push({ t: 'Đăng 1–2 video ngắn mỗi ngày', d: 'Video mới chiếm ' + pc(video) + ' GMV: cắt clip từ live, mời KOC review.' });
      if (bestAov) recs.push({ t: 'Đưa SKU giá cao/combo lên kênh ' + bestAov.name, d: 'Kênh này có AOV cao nhất (' + F.vnd(bestAov.gmvValid / bestAov.valid) + ').' });
      push({
        id: 'channel', sev: 'info', title: 'Cơ cấu kênh bán', metric: chV[0].name + ' ' + pc(chV[0].gmvValid / V.gmvValid),
        summary: chV.map((c) => c.name + ' ' + pc(c.gmvValid / V.gmvValid)).join(' · '),
        recs, kpi: 'Tỷ trọng video ≥ ' + pc(CONFIG.videoLow),
      });
    }

    /* 7. Creator / affiliate */
    const withCreator = rows.filter((r) => r.creator);
    if (withCreator.length) {
      const cr = [...OI.groupBy(withCreator, (r) => r.creator)].map(([k, rs]) => ({ name: k, ...OI.agg(rs) })).sort((a, b) => b.gmvValid - a.gmvValid);
      const crGmv = cr.reduce((s, c) => s + c.gmvValid, 0);
      const top = cr[0];
      const recs = [];
      if (top && top.gmvValid) recs.push({ t: 'Book thêm phiên với @' + top.name, d: 'GMV hợp lệ ' + F.short(top.gmvValid) + ' ₫, ' + top.valid + ' đơn, huỷ ' + pc(top.cancelRate) + '.' });
      cr.filter((c) => c.orders >= CONFIG.minOrders && c.cancelRate >= 0.5).forEach((c) =>
        recs.push({ t: 'Rà cách chốt đơn với @' + c.name, d: 'Huỷ ' + c.cancelled + '/' + c.orders + ' đơn (' + pc(c.cancelRate) + ').', impact: c.gmv - c.gmvValid }));
      if (cr.length < CONFIG.creatorFew) recs.push({ t: 'Mời thêm KOC cùng ngách', d: 'Mới có ' + cr.length + ' creator ra đơn: gửi mẫu, áp hoa hồng bậc thang theo doanh số.' });
      if (crGmv && top.gmvValid / crGmv > CONFIG.creatorTop) recs.push({ t: 'Có 2–3 creator dự phòng', d: '@' + top.name + ' chiếm ' + pc(top.gmvValid / crGmv) + ' GMV affiliate.' });
      push({
        id: 'creator', sev: 'info', title: 'Creator / affiliate', metric: pc(V.gmvValid ? crGmv / V.gmvValid : 0) + ' GMV',
        summary: cr.length + ' creator có đơn, mang về ' + F.short(crGmv) + ' ₫ GMV hợp lệ.',
        recs, kpi: 'Số creator có đơn / tháng',
      });
    }

    /* 8. Giảm giá (không tính quà tặng) */
    const g = goods(rows);
    const before = OI.sum(g, (r) => r.before), plat = OI.sum(g, (r) => r.plat), seller = OI.sum(g, (r) => r.seller);
    const shopV = OI.sum(rows, (r) => r.shop_voucher), platV = OI.sum(rows, (r) => r.platform_voucher);
    if (before && (plat || seller || shopV || platV)) {
      const sp = (seller + shopV) / before, pp = (plat + platV) / before;
      const sev = sp >= CONFIG.sellerDiscBad ? 'bad' : sp >= CONFIG.sellerDiscWarn ? 'warn' : 'good';
      const thr = roundUp(Math.max(aovValid * 1.2, 50000), 50000);
      const recs = [];
      if (sp >= CONFIG.sellerDiscWarn) recs.push({ t: 'Chuyển bớt giảm giá sang voucher có điều kiện', d: 'Shop đang giảm ' + pc(sp) + ' giá gốc. Dùng voucher đơn từ ' + F.short(thr) + ' ₫ để giữ biên lợi nhuận và kéo AOV.', impact: (sp - CONFIG.sellerDiscWarn) * before });
      recs.push({ t: 'Đăng ký campaign có sàn đồng tài trợ', d: 'Hiện sàn trợ ' + pc(pp) + ' giá gốc; flash sale/mega sale giúp tận dụng ngân sách sàn.' });
      const parts = ['shop trợ giá ' + F.short(seller)];
      if (shopV) parts.push('voucher shop ' + F.short(shopV));
      parts.push('sàn ' + F.short(plat + platV));
      push({
        id: 'discount', sev, title: 'Mức giảm giá', metric: 'Shop ' + pc(sp) + ' · Sàn ' + pc(pp),
        summary: 'Trên giá gốc ' + F.short(before) + ' ₫: ' + parts.join(', ') + ' ₫.', recs, kpi: 'Shop giảm ≤ ' + pc(CONFIG.sellerDiscWarn) + ' giá gốc',
      });
    }

    /* 9. Thanh toán */
    const cod = rows.filter((r) => isCOD(r.payment)), pre = rows.filter((r) => !isCOD(r.payment) && r.payment !== 'Không rõ');
    if (cod.length && pre.length) {
      const C = OI.agg(cod), P = OI.agg(pre);
      const enough = C.orders >= CONFIG.minGroup && P.orders >= CONFIG.minGroup;
      const codWorse = enough && C.cancelRate - P.cancelRate >= CONFIG.gapPts;
      const preWorse = enough && P.cancelRate - C.cancelRate >= CONFIG.gapPts;
      const recs = [];
      if (codWorse) recs.push({ t: 'Ưu đãi nhỏ cho thanh toán online', d: 'Đơn COD huỷ ' + pc(C.cancelRate) + ' so với ' + pc(P.cancelRate) + ' ở đơn trả trước.', impact: C.gmv - C.gmvValid });
      if (preWorse) recs.push({ t: 'Nhắc thanh toán, giữ COD cho SKU giá cao', d: 'Đơn trả trước huỷ ' + pc(P.cancelRate) + ' so với ' + pc(C.cancelRate) + ' ở COD: khách bỏ dở thanh toán.', impact: P.gmv - P.gmvValid });
      if (C.orders / S.orders > 0.6) recs.push({ t: 'Xác nhận đơn COD giá trị cao trước khi giao', d: 'Đơn COD từ ' + F.short(roundUp(aovValid, 100000)) + ' ₫ nên được nhắn xác nhận.' });
      push({
        id: 'payment', sev: codWorse || preWorse ? 'warn' : 'info', title: 'COD và trả trước', metric: 'COD ' + pc(C.orders / S.orders) + ' đơn',
        summary: 'COD huỷ ' + pc(C.cancelRate) + ' (' + C.orders + ' đơn) · trả trước huỷ ' + pc(P.cancelRate) + ' (' + P.orders + ' đơn).',
        recs, kpi: 'Tỷ lệ huỷ theo phương thức',
      });
    } else if (pre.length && !cod.length) {
      const P = [...OI.groupBy(rows, (r) => r.payment)].map(([k, rs]) => ({ k, ...OI.agg(rs) })).filter((x) => x.orders >= CONFIG.minGroup).sort((a, b) => b.cancelRate - a.cancelRate);
      const worst = P[0];
      if (worst && worst.cancelRate >= S.cancelRate + CONFIG.gapPts) {
        push({
          id: 'payment', sev: 'warn', title: 'Phương thức thanh toán huỷ nhiều', metric: worst.k + ' ' + pc(worst.cancelRate),
          summary: worst.k + ' huỷ ' + worst.cancelled + '/' + worst.orders + ' đơn, cao hơn trung bình ' + pc(S.cancelRate) + '.',
          recs: [{ t: 'Hướng dẫn thanh toán ' + worst.k, d: 'Ghim hướng dẫn và gửi nhắc thanh toán cho khách chọn phương thức này.', impact: worst.gmv - worst.gmvValid }],
          kpi: 'Tỷ lệ huỷ theo phương thức',
        });
      }
    }

    /* 10. Khung giờ vàng & ngày bán tốt */
    const hours = Array(24).fill(0).map(() => new Set());
    rows.forEach((r) => { if (r.hour != null) hours[r.hour].add(r.order_id); });
    const hc = hours.map((s) => s.size);
    if (hc.some(Boolean)) {
      let bh = 0, bs = -1;
      for (let h = 0; h < 24; h++) { const s = hc[h] + hc[(h + 1) % 24] + hc[(h + 2) % 24]; if (s > bs) { bs = s; bh = h; } }
      const win = bh + 'h–' + (bh + 3 <= 24 ? bh + 3 : (bh + 3) % 24) + 'h';
      const WD = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
      const wd = Array(7).fill(0);
      valid.forEach((r) => { if (r.date) wd[new Date(r.date + 'T00:00:00Z').getUTCDay()] += r.gmv; });
      const bw = wd.indexOf(Math.max(...wd));
      let trend = '';
      const ds = rows.map((r) => r.date).filter(Boolean).sort();
      if (ds.length) {
        const end = new Date(ds[ds.length - 1] + 'T00:00:00Z');
        if ((end - new Date(ds[0] + 'T00:00:00Z')) / 864e5 + 1 >= 14) {
          const iso = (d) => d.toISOString().slice(0, 10);
          const s1 = iso(new Date(end - 6 * 864e5)), e0 = iso(new Date(end - 7 * 864e5)), s0 = iso(new Date(end - 13 * 864e5));
          const g1 = OI.sum(valid.filter((r) => r.date >= s1), (r) => r.gmv), g0 = OI.sum(valid.filter((r) => r.date >= s0 && r.date <= e0), (r) => r.gmv);
          if (g0) trend = ' 7 ngày gần nhất ' + (g1 >= g0 ? 'tăng ' : 'giảm ') + pc(Math.abs(g1 / g0 - 1)) + ' GMV so với 7 ngày trước.';
        }
      }
      push({
        id: 'time', sev: 'info', title: 'Khung giờ vàng', metric: win + ' · ' + WD[bw],
        summary: pc(bs / S.orders) + ' số đơn rơi vào ' + win + '; ' + WD[bw] + ' có GMV hợp lệ cao nhất.' + trend,
        recs: [{ t: 'Live/đăng bài trước ' + bh + 'h, flash sale trong ' + win, d: 'Ưu tiên phiên lớn vào ' + WD[bw] + '.' }],
        kpi: 'GMV khung giờ vàng',
      });
    }

    /* 11. Giỏ hàng */
    if (V.valid) {
      const upo = V.qty / V.valid;
      const thr = roundUp(Math.max(aovValid * 1.25, 50000), 50000);
      const low = upo < CONFIG.basketLow;
      push({
        id: 'basket', sev: low ? 'warn' : 'good', title: 'Giỏ hàng', metric: F.short(aovValid) + ' ₫/đơn',
        summary: 'Trung bình ' + upo.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' sản phẩm/đơn hợp lệ (không tính quà tặng).',
        recs: low
          ? [{ t: 'Combo “mua 2 giảm thêm” hoặc quà cho đơn từ ' + F.short(thr) + ' ₫', d: 'Phần lớn khách mua 1 sản phẩm; bật thêm deal mua kèm phụ kiện giá thấp.' }]
          : [{ t: 'Thử voucher ngưỡng ' + F.short(thr) + ' ₫', d: 'Giỏ hàng đã nhiều sản phẩm; ngưỡng cao hơn AOV ~25% giúp kéo AOV thêm.' }],
        kpi: 'AOV · SP/đơn ≥ ' + CONFIG.basketLow.toLocaleString('vi-VN'),
      });
    }

    /* 12. Quà tặng */
    const gifts = rows.filter((r) => r.isGift && !r.isCancel);
    if (gifts.length && V.valid) {
      const go = ids(gifts), gq = OI.sum(gifts, (r) => r.quantity), gv = OI.sum(gifts, (r) => r.before);
      const top = [...OI.groupBy(gifts, (r) => r.product || r.sku)].map(([k, rs]) => ({ k, q: OI.sum(rs, (r) => r.quantity) })).sort((a, b) => b.q - a.q)[0];
      push({
        id: 'gift', sev: 'info', title: 'Quà tặng kèm', metric: pc(go / V.valid) + ' đơn có quà',
        summary: gq + ' quà trong ' + go + ' đơn hợp lệ' + (gv ? ', giá niêm yết ~' + F.short(gv) + ' ₫' : '') + '; nhiều nhất: ' + top.k + '.',
        recs: [{ t: 'Đo hiệu quả quà tặng', d: 'So AOV và tỷ lệ huỷ của đơn có/không có quà; giữ quà cho SKU giá cao, bỏ quà ở đơn nhỏ nếu không cải thiện.' }],
        kpi: 'AOV đơn có quà',
      });
    }

    /* 13. Khu vực */
    const prov = [...OI.groupBy(valid.filter((r) => r.province), (r) => r.province)].map(([k, rs]) => ({ k, ...OI.agg(rs) })).sort((a, b) => b.gmvValid - a.gmvValid);
    if (prov.length >= 3 && V.gmvValid) {
      const t3 = prov.slice(0, 3), sh = t3.reduce((s, p) => s + p.gmvValid, 0) / V.gmvValid;
      push({
        id: 'region', sev: 'info', title: 'Khu vực mua nhiều', metric: t3.map((p) => p.k).join(' · '),
        summary: 'Top 3 tỉnh/thành chiếm ' + pc(sh) + ' GMV hợp lệ; ' + prov.length + ' tỉnh/thành có đơn.',
        recs: [{ t: 'Nhắm quảng cáo theo ' + t3.map((p) => p.k).join(', '), d: 'Nếu có kho gần, gắn nhãn giao nhanh/freeship cho các khu vực này.' }],
        kpi: 'GMV top tỉnh',
      });
    }

    /* 14. Giao hàng & trả hàng */
    if (V.valid) {
      const done = ids(valid.filter((r) => r.isDone)), ship = ids(valid.filter((r) => !r.isDone && r.isShip));
      const retRows = rows.filter((r) => r.isReturn), ret = ids(retRows);
      if (done || ship || ret) {
        const recs = [];
        const bad = ret / V.valid >= CONFIG.returnWarn;
        if (ret) recs.push({ t: 'Đọc lý do ' + ret + ' đơn trả hàng/hoàn tiền', d: 'Cập nhật mô tả, hình ảnh hoặc cách đóng gói theo lý do trả hàng.', impact: OI.sum(retRows, (r) => r.gmv) });
        if (ship / V.valid > 0.4) recs.push({ t: 'Tải lại file sau 5–7 ngày', d: ship + ' đơn còn đang giao; đo lại tỷ lệ giao thành công và hoàn hàng.' });
        push({
          id: 'fulfil', sev: bad ? 'warn' : 'info', title: 'Giao hàng', metric: pc(done / V.valid) + ' đã giao',
          summary: done + ' đã giao · ' + ship + ' đang giao' + (ret ? ' · ' + ret + ' trả hàng/hoàn tiền' : '') + ' (trên ' + V.valid + ' đơn hợp lệ).',
          recs, kpi: 'Tỷ lệ giao thành công',
        });
      }
    }

    /* Sắp xếp: mức độ → tác động */
    const order = { bad: 0, warn: 1, good: 2, info: 3 };
    cards.sort((a, b) => order[a.sev] - order[b.sev] || (b.impact || 0) - (a.impact || 0));

    /* Kế hoạch hành động: ưu tiên theo mức độ, cùng mức thì việc ảnh hưởng nhiều tiền hơn lên trước */
    const prio = { bad: 1, warn: 2, good: 3, info: 3 };
    const plan = [];
    cards.forEach((c) => c.recs.forEach((r) => plan.push({ prio: prio[c.sev], t: r.t, d: r.d, why: r.why || (c.title + ' · ' + c.metric), impact: r.impact || 0, kpi: c.kpi, card: c.id })));
    plan.sort((a, b) => a.prio - b.prio || b.impact - a.impact);

    const counts = cards.reduce((m, c) => { m[c.sev] = (m[c.sev] || 0) + 1; return m; }, {});
    const topSku = skuV[0];
    const summary = [
      [['Có '], [F.int(S.orders) + ' đơn', 1], [', '], [F.int(V.valid) + ' đơn hợp lệ', 1], [' với GMV '], [F.vnd(V.gmvValid), 1], ['.']],
      S.cancelled ? [['Tỷ lệ huỷ '], [pc(S.cancelRate), 1], [', mất '], [F.short(lost) + ' ₫', 1], [' GMV.']] : [['Không có đơn huỷ.']],
      topSku ? [[topSku.sku, 1], [' dẫn đầu với '], [pc(topSku.gmvValid / (V.gmvValid || 1)), 1], [' GMV hợp lệ.']] : null,
    ].filter(Boolean);

    return { summary, cards, plan, counts };
  };
})(window.OI);
