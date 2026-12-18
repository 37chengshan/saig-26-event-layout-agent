/* 活动布置方案智能体 · 出图模块：点位图、效果图（等轴测鸟瞰 + 立面）、方案文档
 * 效果图的立体部分用开源库 isomer（MIT, github.com/jdan/isomer）计算光影，这里把它的画布输出转成 SVG。
 * 红线：每张效果图都有“示意图”水印、角标和底部说明，并写入 SVG <desc> 隐式标识。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine-core.js'), require('../vendor/isomer.min.js'));
  else root.ELD = factory(root.EL, root.Isomer);
})(typeof self !== 'undefined' ? self : this, function (EL, Isomer) {
  'use strict';
  const { esc, mm, r2, ZONES, THEMES } = EL;
  const FONT = "'PingFang SC','Microsoft YaHei','Noto Sans SC','Source Han Sans SC','WenQuanYi Zen Hei',sans-serif";
  let uid = 0;
  const nid = p => (p || 'g') + (++uid);
  const f1 = v => Math.round(v * 10) / 10;
  const AIGC_DESC = 'AIGC 标识：本图为 AI 辅助生成的示意效果图，非实景照片，尺寸以点位图为准。';
  const DISCLAIM = '效果图为示意，仅用于方案沟通，不代表实景；尺寸以点位图为准 · AI 辅助生成内容（按《人工智能生成合成内容标识办法》标识）';

  function hexToRgb(h) { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function mix(a, b, t) { const A = hexToRgb(a), B = hexToRgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); }

  /* ---------- KV 画面（主视觉）：在任意局部坐标的矩形里画 ---------- */
  function kvArt(x, y, w, h, th, t, opt) {
    opt = opt || {};
    const g1 = nid('kv'), g2 = nid('kg'), clip = nid('kc');
    const title = t.title == null ? '活动主题' : t.title, sub = t.subtitle || '', date = t.date || '', org = t.org || '';
    const vertical = h > w * 1.3;
    let out = `<defs><linearGradient id="${g1}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${th.bg}"/><stop offset="0.6" stop-color="${mix(th.bg, th.primary, 0.55)}"/><stop offset="1" stop-color="${th.secondary}"/></linearGradient>` +
      `<radialGradient id="${g2}" cx="0.7" cy="0.3" r="0.6"><stop offset="0" stop-color="${th.accent}" stop-opacity="0.55"/><stop offset="1" stop-color="${th.accent}" stop-opacity="0"/></radialGradient>` +
      `<clipPath id="${clip}"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath></defs>`;
    out += `<g clip-path="url(#${clip})"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#${g1})"/>`;
    out += `<circle cx="${x + w * 0.72}" cy="${y + h * 0.3}" r="${Math.max(w, h) * 0.55}" fill="url(#${g2})"/>`;
    if (opt.style === 'guochao') {
      // 祥云与回纹边框（原创几何图形）
      for (let i = 0; i < 6; i++) {
        const cx = x + w * (0.1 + i * 0.17), cy = y + h * (0.82 + (i % 2) * 0.06), r = Math.min(w, h) * 0.08;
        out += `<path d="M${cx - r * 2} ${cy} a${r} ${r} 0 0 1 ${r * 2} 0 a${r * 0.7} ${r * 0.7} 0 0 1 ${r * 1.4} 0 a${r * 0.6} ${r * 0.6} 0 0 1 ${r * 0.6} ${r * 0.6} h${-r * 4}z" fill="${th.secondary}" opacity="0.35"/>`;
      }
      const b = Math.min(w, h) * 0.04;
      out += `<rect x="${x + b}" y="${y + b}" width="${w - 2 * b}" height="${h - 2 * b}" fill="none" stroke="${th.secondary}" stroke-width="${b * 0.35}"/>`;
      out += `<rect x="${x + b * 1.8}" y="${y + b * 1.8}" width="${w - 3.6 * b}" height="${h - 3.6 * b}" fill="none" stroke="${th.secondary}" stroke-width="${b * 0.12}"/>`;
    } else {
      const step = Math.min(w, h) / 8;
      for (let i = -4; i < 14; i++) out += `<line x1="${x + i * step * 1.4}" y1="${y + h}" x2="${x + i * step * 1.4 + h * 0.7}" y2="${y}" stroke="${th.light}" stroke-opacity="0.07" stroke-width="${step * 0.18}"/>`;
      for (let i = 1; i < 6; i++) out += `<line x1="${x}" y1="${y + h * i / 6}" x2="${x + w}" y2="${y + h * i / 6}" stroke="${th.light}" stroke-opacity="0.05" stroke-width="${h * 0.004}"/>`;
      out += `<path d="M${x} ${y + h * 0.78} L${x + w * 0.45} ${y + h * 0.62} L${x + w} ${y + h * 0.7} L${x + w} ${y + h} L${x} ${y + h}Z" fill="${th.primary}" opacity="0.35"/>`;
      out += `<rect x="${x + w * 0.06}" y="${y + h * 0.12}" width="${w * 0.012 + 0.5}" height="${h * 0.28}" fill="${th.accent}"/>`;
    }
    // 文字
    const pad = w * 0.07;
    if (vertical) {
      const fs = Math.min(w * 0.42, h * 0.8 / Math.max(4, title.length));
      const chars = title.slice(0, 12).split('');
      chars.forEach((c, i) => { out += `<text x="${x + w / 2}" y="${y + h * 0.12 + fs * (i + 1) * 1.05}" font-size="${fs}" font-weight="800" fill="#fff" text-anchor="middle" font-family="${FONT}">${esc(c)}</text>`; });
      if (date) out += `<text x="${x + w / 2}" y="${y + h * 0.93}" font-size="${w * 0.09}" fill="${th.light}" text-anchor="middle" font-family="${FONT}">${esc(date)}</text>`;
    } else {
      const tl = Math.max(4, title.length);
      const fs = Math.min(h * 0.18, (w - 2 * pad) / (tl * 0.98));
      out += `<text x="${x + pad}" y="${y + h * 0.18 + fs * 0.4}" font-size="${fs * 0.32}" fill="${th.secondary === '#d9a441' ? th.accent : th.light}" letter-spacing="${fs * 0.05}" font-family="${FONT}" opacity="0.9">${esc(org)}</text>`;
      out += `<text x="${x + pad}" y="${y + h * 0.18 + fs * 1.45}" font-size="${fs}" font-weight="800" fill="#ffffff" font-family="${FONT}">${esc(title)}</text>`;
      if (sub) out += `<text x="${x + pad}" y="${y + h * 0.18 + fs * 2.2}" font-size="${fs * 0.36}" fill="${th.light}" font-family="${FONT}">${esc(sub)}</text>`;
      if (date) out += `<text x="${x + pad}" y="${y + h * 0.88}" font-size="${Math.min(h * 0.06, fs * 0.36)}" fill="${th.light}" font-family="${FONT}" letter-spacing="1">${esc(date)}</text>`;
    }
    out += `</g>`;
    return out;
  }
  function kvTexts(plan) {
    const n = plan.needs;
    const date = [n.date ? n.date.replace(/^(\d{4})-(\d\d)-(\d\d)$/, '$1.$2.$3') : '', n.time || ''].filter(Boolean).join(' ');
    return { title: n.title, subtitle: n.subtitle, date, org: n.organizer || n.client || '' };
  }
  function watermark(W, H, big) {
    let s = `<g pointer-events="none" font-family="${FONT}">`;
    const step = big ? 360 : 260;
    for (let y = 80; y < H + step; y += step) for (let x = -100; x < W + step; x += step * 1.6) {
      s += `<text x="${x}" y="${y}" transform="rotate(-24 ${x} ${y})" font-size="${big ? 64 : 44}" fill="#ffffff" fill-opacity="0.13" stroke="#000" stroke-opacity="0.06" font-weight="700">示意图</text>`;
    }
    s += `<rect x="20" y="20" width="236" height="52" rx="8" fill="#d62828"/><text x="138" y="55" font-size="26" font-weight="800" fill="#fff" text-anchor="middle">示意图 · 非实景</text>`;
    s += `<rect x="0" y="${H - 44}" width="${W}" height="44" fill="#000" fill-opacity="0.72"/><text x="${W / 2}" y="${H - 16}" font-size="17" fill="#fff" text-anchor="middle">${esc(DISCLAIM)}</text>`;
    s += `</g>`;
    return s;
  }

  /* ---------- 点位图 ---------- */
  function planSVG(plan, opt) {
    opt = opt || {};
    const v = plan.venue, n = plan.needs, W = v.W, D = v.D;
    const s = Math.min(1500 / W, 900 / D);
    const ML = 160, MT = 150, panel = 330, GAP = 150;
    const PW = W * s, PD = D * s;
    const TW = ML + PW + GAP + panel, TH = Math.max(MT + PD + 150, 900);
    const X = x => ML + x * s, Y = y => MT + y * s;
    const ratio = Math.round(1000 / (s * 0.254 * 420 / 420)) ; // 仅示意
    let o = `<svg xmlns="http://www.w3.org/2000/svg" width="${TW}" height="${TH}" viewBox="0 0 ${TW} ${TH}" font-family="${FONT}" data-s="${s}" data-ml="${ML}" data-mt="${MT}">`;
    o += `<desc>点位图（平面布置图）· ${esc(v.name)} · 单位 mm · 由活动布置方案智能体按平面图尺寸生成</desc>`;
    o += `<defs><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="#888" stroke-width="2"/></pattern>` +
      `<pattern id="hatchR" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="14" stroke="#e63946" stroke-width="3" stroke-opacity="0.35"/></pattern>` +
      `<marker id="arr" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 2 L5 5 L0 8" fill="none" stroke="#333" stroke-width="1.5"/></marker></defs>`;
    o += `<rect width="${TW}" height="${TH}" fill="#fff"/>`;
    o += `<text x="${ML}" y="48" font-size="30" font-weight="800" fill="#111">点位图 · ${esc(n.title)}</text>`;
    o += `<text x="${ML}" y="82" font-size="17" fill="#555">场地：${esc(v.name)}　净尺寸 ${mm(W)}×${mm(D)} mm${v.H ? '　净高 ' + mm(v.H) + ' mm' : '（户外）'}　单位：mm　图中网格 1m　舞台方向在上</text>`;
    // 网格
    for (let i = 0; i <= W; i++) o += `<line x1="${X(i)}" y1="${Y(0)}" x2="${X(i)}" y2="${Y(D)}" stroke="${i % 5 ? '#eef1f6' : '#d5dbe6'}" stroke-width="1"/>`;
    for (let j = 0; j <= D; j++) o += `<line x1="${X(0)}" y1="${Y(j)}" x2="${X(W)}" y2="${Y(j)}" stroke="${j % 5 ? '#eef1f6' : '#d5dbe6'}" stroke-width="1"/>`;
    for (let i = 0; i <= W; i += 5) o += `<text x="${X(i)}" y="${Y(0) - 8}" font-size="12" fill="#888" text-anchor="middle">${i}m</text>`;
    for (let j = 5; j <= D; j += 5) o += `<text x="${X(0) - 8}" y="${Y(j) + 4}" font-size="12" fill="#888" text-anchor="end">${j}m</text>`;
    o += '<!--UNDERLAY-->';
    // 消防通道等禁放区
    (v.keepClear || []).forEach(k => {
      o += `<rect x="${X(k.x)}" y="${Y(k.y)}" width="${k.w * s}" height="${k.d * s}" fill="url(#hatchR)" stroke="#e63946" stroke-dasharray="8 5" stroke-width="1.5"/>`;
      o += `<text x="${X(k.x + k.w / 2)}" y="${Y(k.y + k.d / 2) + 6}" font-size="17" fill="#c1121f" text-anchor="middle" font-weight="700">${esc(k.label)}</text>`;
    });
    // 墙
    o += `<rect x="${X(0)}" y="${Y(0)}" width="${PW}" height="${PD}" fill="none" stroke="#222" stroke-width="${v.outdoor ? 2.5 : 7}" ${v.outdoor ? 'stroke-dasharray="14 6"' : ''}/>`;
    if (v.outdoor) o += `<text x="${X(W) - 6}" y="${Y(0) - 8}" font-size="12" fill="#c1121f" text-anchor="end">虚线为活动红线范围</text>`;
    (v.windows || []).forEach(wd => {
      const r = EL.doorRect(v, Object.assign({}, wd, { width: wd.width }), 0.01);
      const hz = wd.wall === 'top' || wd.wall === 'bottom';
      o += hz ? `<rect x="${X(r.x)}" y="${Y(r.y) - 4}" width="${r.w * s}" height="8" fill="#cfe8ff" stroke="#4a90d9"/>` : `<rect x="${X(r.x) - 4}" y="${Y(r.y)}" width="8" height="${r.d * s}" fill="#cfe8ff" stroke="#4a90d9"/>`;
      o += hz ? '' : `<text x="${X(r.x) + (wd.wall === 'right' ? 14 : -14)}" y="${Y(r.y + r.d / 2)}" font-size="12" fill="#4a90d9" transform="rotate(90 ${X(r.x) + (wd.wall === 'right' ? 14 : -14)} ${Y(r.y + r.d / 2)})" text-anchor="middle">窗</text>`;
    });
    (v.doors || []).forEach(dr => {
      const r = EL.doorRect(v, dr, 0.01), z = EL.doorRect(v, dr, dr.exit ? 2.0 : 1.5);
      const hz = dr.wall === 'top' || dr.wall === 'bottom';
      o += `<rect x="${X(z.x)}" y="${Y(z.y)}" width="${z.w * s}" height="${z.d * s}" fill="#2a9d8f" fill-opacity="0.06" stroke="#2a9d8f" stroke-dasharray="5 4"/>`;
      o += hz ? `<rect x="${X(r.x)}" y="${Y(r.y) - 6}" width="${r.w * s}" height="12" fill="#fff"/>` : `<rect x="${X(r.x) - 6}" y="${Y(r.y)}" width="12" height="${r.d * s}" fill="#fff"/>`;
      const lx = X(r.x + r.w / 2), ly = Y(r.y + r.d / 2);
      const off = { bottom: [0, 26], top: [0, -14], left: [-12, 0], right: [12, 0] }[dr.wall];
      o += `<text x="${lx + off[0]}" y="${ly + off[1] + 4}" font-size="14" font-weight="700" fill="${dr.exit ? '#1b7f3b' : '#0b5394'}" text-anchor="${dr.wall === 'left' ? 'end' : dr.wall === 'right' ? 'start' : 'middle'}">${esc(dr.label)} ${mm(dr.width)}</text>`;
      // 入口箭头
      const inv = { bottom: [0, -1], top: [0, 1], left: [1, 0], right: [-1, 0] }[dr.wall];
      if (dr.main) o += `<line x1="${lx - inv[0] * 40}" y1="${ly - inv[1] * 40}" x2="${lx + inv[0] * 30}" y2="${ly + inv[1] * 30}" stroke="#0b5394" stroke-width="3" marker-end="url(#arr)"/>`;
    });
    (v.columns || []).forEach((c, i) => {
      if (c.kind === 'tree') o += `<circle cx="${X(c.x + c.w / 2)}" cy="${Y(c.y + c.d / 2)}" r="${c.w * s * 0.8}" fill="#9bc59d" stroke="#4f8a52"/><text x="${X(c.x + c.w / 2)}" y="${Y(c.y + c.d / 2) + 4}" font-size="11" text-anchor="middle" fill="#2d5a30">树</text>`;
      else {
        // 柱周 0.6m 净空虚线框 + 实心斜线柱体 + 编号
        o += `<rect x="${X(c.x - 0.6)}" y="${Y(c.y - 0.6)}" width="${(c.w + 1.2) * s}" height="${(c.d + 1.2) * s}" fill="none" stroke="#94a3b8" stroke-width="0.9" stroke-dasharray="4 3"/>`;
        o += `<rect x="${X(c.x)}" y="${Y(c.y)}" width="${c.w * s}" height="${c.d * s}" fill="url(#hatch)" stroke="#222" stroke-width="1.8"/><text x="${X(c.x + c.w / 2)}" y="${Y(c.y + c.d) + 14}" font-size="11" font-weight="700" text-anchor="middle" fill="#333">P${String(i+1).padStart(2,'0')} 柱</text>`;
      }
    });
    (v.fixed || []).forEach(f => {
      o += `<rect x="${X(f.x)}" y="${Y(f.y)}" width="${f.w * s}" height="${Math.max(f.d * s, 6)}" fill="url(#hatch)" stroke="#333"/>`;
      o += `<text x="${X(f.x + f.w / 2)}" y="${Y(f.y) - 6}" font-size="13" text-anchor="middle" fill="#333">${esc(f.name)} ${mm(f.w)}</text>`;
    });
    // 点位
    const vis = plan.items.filter(i => !i.hidden);
    const order = ['standing', 'carpet'];
    vis.sort((a, b) => (order.includes(a.kind) ? 0 : 1) - (order.includes(b.kind) ? 0 : 1));
    vis.forEach(it => {
      o += `<g class="pt" data-id="${it.id}" style="cursor:move">`;
      const z = ZONES[it.zone] || { color: '#555' };
      const x = X(it.x), y = Y(it.y), w = it.w * s, d = it.d * s;
      if (it.kind === 'seatblock') {
        const isClass = plan.needs.seating === 'classroom';
        it.chairs.forEach((c, idx) => {
          const isSelSub = opt.selectedSub && opt.selectedSub.parentId === it.id && opt.selectedSub.sub === 'chair' && opt.selectedSub.idx === idx;
          o += `<g class="sub-pt" data-parent="${it.id}" data-sub="chair" data-idx="${idx}">`;
          if (isClass) o += `<rect x="${X(c.x - 0.14)}" y="${Y(c.y - 0.52)}" width="${(c.deskW || 0.78) * s}" height="${(c.deskD || 0.48) * s}" rx="2" fill="${isSelSub ? '#d1fae5' : '#f7f1e3'}" stroke="${isSelSub ? '#008c75' : '#2c5282'}" stroke-width="${isSelSub ? 2.2 : 1.2}"/>`;
          o += `<rect x="${X(c.x)}" y="${Y(c.y)}" width="${c.w * s}" height="${c.d * s}" rx="1.5" fill="${isSelSub ? '#ecfdf5' : '#fff'}" stroke="${isSelSub ? '#008c75' : z.color}" stroke-width="${isSelSub ? 2 : 1}"/>`;
          o += `</g>`;
        });
        o += `<rect x="${x}" y="${y}" width="${w}" height="${d}" fill="none" stroke="${z.color}" stroke-dasharray="3 3" pointer-events="none"/>`;
      } else if (it.kind === 'teamblock') {
        (it.teams || []).forEach((t, idx) => {
          const isSelSub = opt.selectedSub && opt.selectedSub.parentId === it.id && opt.selectedSub.sub === 'team' && opt.selectedSub.idx === idx;
          o += `<g class="sub-pt" data-parent="${it.id}" data-sub="team" data-idx="${idx}">`;
          o += `<rect x="${X(t.x)}" y="${Y(t.y)}" width="${t.w * s}" height="${t.d * s}" rx="3" fill="${isSelSub ? '#d1fae5' : '#f7f1e3'}" stroke="${isSelSub ? '#006953' : '#00897b'}" stroke-width="${isSelSub ? 2.6 : 1.8}"/>`;
          (t.seats || []).forEach(c => { o += `<rect x="${X(c.x)}" y="${Y(c.y)}" width="${c.w * s}" height="${c.d * s}" rx="1.5" fill="#fff" stroke="#4c78a8" stroke-width="1"/>`; });
          o += `<text x="${X(t.x + t.w / 2)}" y="${Y(t.y + t.d / 2) + 4}" font-size="11" font-weight="700" fill="#1d3557" text-anchor="middle">${esc(t.label || '')}</text>`;
          o += `</g>`;
        });
        o += `<rect x="${x}" y="${y}" width="${w}" height="${d}" fill="none" stroke="${z.color}" stroke-dasharray="4 4" pointer-events="none"/>`;
      } else if (it.kind === 'tableblock') {
        it.tables.forEach((t, idx) => {
          const isSelSub = opt.selectedSub && opt.selectedSub.parentId === it.id && opt.selectedSub.sub === 'table' && opt.selectedSub.idx === idx;
          o += `<g class="sub-pt" data-parent="${it.id}" data-sub="table" data-idx="${idx}">`;
          o += `<circle cx="${X(t.x + t.w / 2)}" cy="${Y(t.y + t.d / 2)}" r="${t.w * s / 2}" fill="${isSelSub ? '#d1fae5' : '#fff'}" stroke="${isSelSub ? '#008c75' : z.color}" stroke-width="${isSelSub ? 2.6 : 1.2}"/>`;
          o += `<text x="${X(t.x + t.w / 2)}" y="${Y(t.y + t.d / 2) + 4}" font-size="10.5" fill="#334155" text-anchor="middle">${idx + 1}</text>`;
          o += `</g>`;
        });
      } else if (it.kind === 'singleDesk') {
        o += `<rect x="${x}" y="${y}" width="${w}" height="${d * 0.52}" rx="2" fill="#f7f1e3" stroke="#2c5282" stroke-width="1.5"/>`;
        o += `<rect x="${x + w * 0.18}" y="${y + d * 0.56}" width="${w * 0.64}" height="${d * 0.42}" rx="2" fill="#fff" stroke="${z.color}" stroke-width="1.3"/>`;
      } else if (it.kind === 'roundTable') {
        o += `<circle cx="${x + w / 2}" cy="${y + d / 2}" r="${Math.min(w, d) / 2}" fill="#fff" stroke="${z.color}" stroke-width="1.8"/>`;
      } else if (it.kind === 'standing') {
        o += `<rect x="${x}" y="${y}" width="${w}" height="${d}" fill="${z.color}" fill-opacity="0.07" stroke="${z.color}" stroke-dasharray="10 6"/>`;
      } else if (it.kind === 'carpet') {
        o += `<rect x="${x}" y="${y}" width="${w}" height="${d}" fill="#c0392b" fill-opacity="0.25" stroke="#c0392b"/>`;
      } else if (it.kind === 'tent') {
        o += `<rect x="${x}" y="${y}" width="${w}" height="${d}" fill="${z.color}" fill-opacity="0.12" stroke="${z.color}" stroke-width="1.5"/><path d="M${x} ${y}L${x + w} ${y + d}M${x + w} ${y}L${x} ${y + d}" stroke="${z.color}" stroke-opacity="0.4"/>`;
      } else if (it.kind === 'desk') {
        o += `<rect x="${x}" y="${y}" width="${w}" height="${d}" fill="${z.color}" fill-opacity="0.18" stroke="${z.color}" stroke-width="1.5"/>`;
        [0.25, 0.75].forEach(f => { o += `<rect x="${x + w * f - 0.25 * s}" y="${y - 0.6 * s}" width="${0.5 * s}" height="${0.5 * s}" rx="1.5" fill="#fff" stroke="${z.color}"/>`; });
      } else {
        o += `<rect x="${x}" y="${y}" width="${w}" height="${Math.max(d, 3)}" fill="${z.color}" fill-opacity="${it.kind === 'stage' ? 0.16 : 0.28}" stroke="${z.color}" stroke-width="${it.kind === 'stage' ? 2.5 : 1.5}"/>`;
      }
      // 编号气泡
      let cx = x + w / 2, cy = y + d / 2;
      if (it.kind === 'led' || it.kind === 'backdrop' || it.kind === 'kvpanel') cy = y + d / 2 + (it.kind === 'led' ? 22 : -2);
      if (it.kind === 'flowers') cy = y + d + 12;
      if (it.kind === 'steps') cy = y + d + 12;
      const rr = 13;
      o += `<circle cx="${cx}" cy="${cy}" r="${rr}" fill="${z.color}" stroke="#fff" stroke-width="2"/><text x="${cx}" y="${cy + 4.5}" font-size="12" font-weight="700" fill="#fff" text-anchor="middle">${it.id}</text>`;
      // 名称/尺寸
      const big = w > 90 && d > 40;
      if (big) {
        const label = it.kind === 'seatblock' ? `${it.name} ${it.chairs.length} 座` : it.kind === 'tableblock' || it.kind === 'teamblock' ? it.name : it.kind === 'standing' ? it.name : `${it.name.replace(/（.*?）/, '')}`;
        o += `<text x="${cx}" y="${cy + 30}" font-size="14" font-weight="700" fill="#222" text-anchor="middle">${esc(label)}</text>`;
        if (!['seatblock', 'tableblock', 'teamblock', 'standing'].includes(it.kind)) o += `<text x="${cx}" y="${cy + 48}" font-size="12.5" fill="#444" text-anchor="middle">${mm(it.w)}×${mm(it.d)}${it.h ? '×H' + mm(it.h) : ''}</text>`;
      }
      if (it.kind === 'desk' || it.kind === 'tent') o += `<text x="${cx}" y="${y - (it.kind === 'desk' ? 0.75 * s : -d + 10) + (it.kind === 'tent' ? -d + 26 : 0)}" font-size="12" fill="#333" text-anchor="middle">${esc(it.label || '')}</text>`;
      if (opt.selected === it.id) o += `<rect x="${x - 4}" y="${y - 4}" width="${w + 8}" height="${Math.max(d, 3) + 8}" fill="none" stroke="#ff006e" stroke-width="3" stroke-dasharray="6 4"/>`;
      o += `</g>`;
    });
    if (opt.underlay) o = o.replace('<!--UNDERLAY-->', `<image href="${opt.underlay}" x="${X(0)}" y="${Y(0)}" width="${PW}" height="${PD}" preserveAspectRatio="none" opacity="${opt.underlayOpacity || 0.45}"/>`);
    // 关键尺寸标注（舞台定位）
    const dim = (x1, y1, x2, y2, txt, offs, vertical) => {
      let s0 = '';
      if (!vertical) {
        const yy = y1 + offs;
        s0 += `<line x1="${x1}" y1="${y1}" x2="${x1}" y2="${yy}" stroke="#666" stroke-width="0.8"/><line x1="${x2}" y1="${y2}" x2="${x2}" y2="${yy}" stroke="#666" stroke-width="0.8"/>`;
        s0 += `<line x1="${x1}" y1="${yy}" x2="${x2}" y2="${yy}" stroke="#333" stroke-width="1.2" marker-start="url(#arr)" marker-end="url(#arr)"/>`;
        s0 += `<rect x="${(x1 + x2) / 2 - txt.length * 4.2}" y="${yy - 17}" width="${txt.length * 8.4}" height="15" fill="#fff" opacity="0.85"/><text x="${(x1 + x2) / 2}" y="${yy - 5}" font-size="13" fill="#111" text-anchor="middle">${txt}</text>`;
      } else {
        const xx = x1 + offs;
        s0 += `<line x1="${x1}" y1="${y1}" x2="${xx}" y2="${y1}" stroke="#666" stroke-width="0.8"/><line x1="${x2}" y1="${y2}" x2="${xx}" y2="${y2}" stroke="#666" stroke-width="0.8"/>`;
        s0 += `<line x1="${xx}" y1="${y1}" x2="${xx}" y2="${y2}" stroke="#333" stroke-width="1.2" marker-start="url(#arr)" marker-end="url(#arr)"/>`;
        s0 += `<text x="${xx - 6}" y="${(y1 + y2) / 2}" font-size="13" fill="#111" text-anchor="middle" transform="rotate(-90 ${xx - 6} ${(y1 + y2) / 2})">${txt}</text>`;
      }
      return s0;
    };
    o += dim(X(0), Y(0), X(W), Y(0), `${mm(W)}`, -38, false);
    o += dim(X(0), Y(0), X(0), Y(D), `${mm(D)}`, -52, true);
    const st = plan.items.find(i => i.kind === 'stage');
    if (st) {
      o += dim(X(0), Y(st.y + st.d) + 0, X(st.x), Y(st.y + st.d), `${mm(st.x)}`, -0.5 * s - 4, false);
      o += dim(X(st.x), Y(st.y), X(st.x + st.w), Y(st.y), `舞台 ${mm(st.w)}`, st.d * s + 0.9 * s + 34, false);
      o += dim(X(st.x + st.w), Y(st.y), X(st.x + st.w), Y(st.y + st.d), `${mm(st.d)}`, 0.9 * s + 24, true);
    }
    const blocks = plan.items.filter(i => i.kind === 'seatblock');
    if (blocks.length === 2) {
      const a = blocks[0], b = blocks[1];
      o += dim(X(a.x + a.w), Y(a.y + a.d), X(b.x), Y(b.y + b.d), `过道 ${mm(b.x - a.x - a.w)}`, 28, false);
      o += dim(X(0), Y(a.y + a.d), X(a.x), Y(a.y + a.d), `${mm(a.x)}`, 28, false);
    }
    // 图例 + 说明面板
    const px = ML + PW + GAP;
    o += `<rect x="${px}" y="${MT}" width="${panel - 10}" height="${Math.max(PD, 560)}" fill="#f8f9fb" stroke="#dde2ea"/>`;
    o += `<text x="${px + 18}" y="${MT + 34}" font-size="18" font-weight="800">图例</text>`;
    let ly = MT + 64;
    Object.keys(ZONES).forEach(k => {
      if (!plan.items.some(i => i.zone === k && !i.hidden)) return;
      o += `<circle cx="${px + 30}" cy="${ly - 5}" r="10" fill="${ZONES[k].color}"/><text x="${px + 30}" y="${ly - 1}" font-size="10" fill="#fff" text-anchor="middle" font-weight="700">${k}</text><text x="${px + 50}" y="${ly}" font-size="15">${ZONES[k].name}（${plan.items.filter(i => i.zone === k && !i.hidden).length} 个点位）</text>`;
      ly += 30;
    });
    o += `<rect x="${px + 20}" y="${ly - 14}" width="20" height="14" fill="#2a9d8f" fill-opacity="0.1" stroke="#2a9d8f" stroke-dasharray="4 3"/><text x="${px + 50}" y="${ly}" font-size="15">门口疏散净空（禁放物料）</text>`; ly += 28;
    if ((v.columns || []).length) { o += `<rect x="${px + 20}" y="${ly - 14}" width="20" height="14" fill="url(#hatch)" stroke="#333"/><text x="${px + 50}" y="${ly}" font-size="15">柱/树/固定设施</text>`; ly += 28; }
    if ((v.keepClear || []).length) { o += `<rect x="${px + 20}" y="${ly - 14}" width="20" height="14" fill="url(#hatchR)" stroke="#e63946"/><text x="${px + 50}" y="${ly}" font-size="15">消防通道（禁放）</text>`; ly += 28; }
    ly += 10;
    o += `<text x="${px + 18}" y="${ly}" font-size="15" font-weight="800">比例尺</text>`; ly += 16;
    o += `<rect x="${px + 20}" y="${ly}" width="${5 * s}" height="8" fill="#111"/><rect x="${px + 20 + 2.5 * s}" y="${ly}" width="${2.5 * s}" height="8" fill="#fff" stroke="#111"/><text x="${px + 20}" y="${ly + 26}" font-size="12">0</text><text x="${px + 20 + 5 * s}" y="${ly + 26}" font-size="12" text-anchor="middle">5m</text>`;
    ly += 54;
    o += `<text x="${px + 18}" y="${ly}" font-size="15" font-weight="800">统计</text>`; ly += 24;
    const stats = [
      `点位总数：${vis.length} 个`,
      plan.seats ? `座位：${plan.seats} / 需求 ${n.guests} 人` : `容纳：约 ${n.guests} 人`,
      st ? `舞台：${mm(st.w)}×${mm(st.d)}，台高 ${mm(st.h)}` : '',
      ...plan.checks.map(c => `${c.ok ? '✓' : '✗'} ${c.name}`)
    ].filter(Boolean);
    stats.forEach(t => { o += `<text x="${px + 20}" y="${ly}" font-size="13.5" fill="${/✗/.test(t) ? '#c1121f' : '#333'}">${esc(t)}</text>`; ly += 21; });
    (plan.warnings || []).forEach(t => { o += `<text x="${px + 20}" y="${ly}" font-size="12.5" fill="#c1121f">⚠ ${esc(t).slice(0, 26)}</text>`; ly += 20; });
    o += `<text x="${ML}" y="${TH - 30}" font-size="13" fill="#777">点位坐标以场地左上角为原点（x 向右、y 向下），详见方案文档“点位坐标表”。生成：活动布置方案智能体 · ${new Date(plan.createdAt).toLocaleString('zh-CN', { hour12: false })}</text>`;
    o += `</svg>`;
    return o;
  }

  /* ---------- 等轴测鸟瞰效果图（isomer 计算光影 → SVG） ---------- */
  function recorderCanvas(width, height, ops) {
    let cur = [];
    const ctx = {
      globalAlpha: 1, fillStyle: '#000', strokeStyle: '#000', lineWidth: 1,
      beginPath() { cur = []; }, moveTo(x, y) { cur.push([x, y]); }, lineTo(x, y) { cur.push([x, y]); }, closePath() {},
      save() {}, restore() {}, stroke() {}, clearRect() {},
      fill() { ops.push({ poly: cur.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '), fill: this.fillStyle, a: this.globalAlpha }); }
    };
    return { width, height, getContext: () => ctx };
  }

  function isoSVG(plan, opt) {
    opt = opt || {};
    const view = opt.view || 'SW';
    const v = plan.venue, n = plan.needs, th = THEMES[n.theme] || THEMES.tech;
    const W = v.W, D = v.D, H = v.outdoor ? 0 : v.H;
    const CW = 1600, CH = 1000;
    const facade = v.outdoor ? 3 : 0; // 户外北侧建筑立面进深
    const XR = view === 'SW' ? W : D + facade, YR = view === 'SW' ? D + facade : W;
    const ZR = v.outdoor ? 10 : H + 0.5;
    const sc = Math.min((CW - 140) / ((XR + YR) * 0.866), (CH - 230) / ((XR + YR) / 2 + ZR));
    const ox = (CW - (XR + YR) * sc * 0.866) / 2 + YR * sc * 0.866;
    const oy = CH - 70 - (CH - 230 - ((XR + YR) / 2 + ZR) * sc) / 2;
    const ops = [];
    const iso = new Isomer(recorderCanvas(CW, CH, ops), { scale: sc, originX: ox, originY: oy });
    const { Point, Shape, Color } = Isomer;
    const C = hex => { const [r, g, b] = hexToRgb(hex); return new Color(r, g, b); };
    // 平面 → 等轴测
    const toIso = (x, y) => view === 'SW' ? [x, D - y] : [D - y, W - x];
    const boxIso = (x, y, w, d) => view === 'SW' ? [x, D - y - d, w, d] : [D - y - d, W - x - w, d, w];
    const P = (x, y, z) => { const [X, Y] = toIso(x, y); return [ox + (X - Y) * sc * 0.866, oy - (X + Y) * sc * 0.5 - z * sc]; };
    const prism = (x, y, z, w, d, h, color) => { const [X, Y, dx, dy] = boxIso(x, y, w, d); iso.add(Shape.Prism(new Point(X, Y, z), dx, dy, Math.max(h, 0.005)), C(color)); };
    const pyramid = (x, y, z, w, d, h, color) => { const [X, Y, dx, dy] = boxIso(x, y, w, d); iso.add(Shape.Pyramid(new Point(X, Y, z), dx, dy, h), C(color)); };
    const cyl = (cx, cy, z, r, h, color) => { const [X, Y] = toIso(cx, cy); iso.add(Shape.Cylinder(new Point(X, Y, z), r, 10, h), C(color)); };
    const svgOp = s0 => ops.push({ svg: s0 });
    const visible = f => view === 'SW' ? (f === 'S' || f === 'W') : (f === 'S' || f === 'E');
    // 面贴图矩阵：A 为面左上角（平面坐标+顶高），U 为水平方向单位向量；局部单位 cm
    function faceMatrix(ax, ay, ztop, ux, uy) {
      const p0 = P(ax, ay, ztop), pu = P(ax + ux * 0.01, ay + uy * 0.01, ztop), pv = P(ax, ay, ztop - 0.01);
      return `matrix(${(pu[0] - p0[0]).toFixed(4)} ${(pu[1] - p0[1]).toFixed(4)} ${(pv[0] - p0[0]).toFixed(4)} ${(pv[1] - p0[1]).toFixed(4)} ${p0[0].toFixed(2)} ${p0[1].toFixed(2)})`;
    }
    function faceOf(it, facing, ztop) {
      const f = facing || it.facing || 'S';
      const z = ztop == null ? it.z + it.h : ztop;
      if (f === 'S') return { m: faceMatrix(it.x, it.y + it.d, z, 1, 0), len: it.w, f };
      if (f === 'N') return { m: faceMatrix(it.x + it.w, it.y, z, -1, 0), len: it.w, f };
      if (f === 'E') return { m: faceMatrix(it.x + it.w, it.y + it.d, z, 0, -1), len: it.d, f };
      return { m: faceMatrix(it.x, it.y, z, 0, 1), len: it.d, f };
    }
    function topMatrix(x, y, z) {
      const p0 = P(x, y, z), pu = P(x + 0.01, y, z), pv = P(x, y + 0.01, z);
      return `matrix(${(pu[0] - p0[0]).toFixed(4)} ${(pu[1] - p0[1]).toFixed(4)} ${(pv[0] - p0[0]).toFixed(4)} ${(pv[1] - p0[1]).toFixed(4)} ${p0[0].toFixed(2)} ${p0[1].toFixed(2)})`;
    }
    const texts = kvTexts(plan);
    const style = n.theme === 'guochao' ? 'guochao' : 'tech';
    const tags = [];
    const tag = (it, z) => { const c = P(it.x + it.w / 2, it.y + it.d / 2, (z != null ? z : it.z + it.h) + 0.2); tags.push({ x: c[0], y: c[1], id: it.id, name: it.name.replace(/（.*?）/g, '') }); };

    // 地面与墙
    prism(0, 0, -0.2, W, D, 0.2, v.floor || '#9a968f');
    if (!v.outdoor) {
      // 远端两面墙（视角背后的两面墙）
      const walls = view === 'SW' ? [{ x: 0, y: -0.3, w: W + 0.3, d: 0.3, face: 'S', ax: 0, ay: 0, ux: 1, uy: 0, len: W, wall: 'top' }, { x: W, y: -0.3, w: 0.3, d: D + 0.3, face: 'W', ax: W, ay: 0, ux: 0, uy: 1, len: D, wall: 'right' }]
        : [{ x: -0.3, y: -0.3, w: W + 0.3, d: 0.3, face: 'S', ax: 0, ay: 0, ux: 1, uy: 0, len: W, wall: 'top' }, { x: -0.3, y: -0.3, w: 0.3, d: D + 0.3, face: 'E', ax: 0, ay: D, ux: 0, uy: -1, len: D, wall: 'left' }];
      walls.forEach(wl => {
        prism(wl.x, wl.y, 0, wl.w, wl.d, H, v.wall || '#b5b0a8');
        const m = faceMatrix(wl.ax, wl.ay, H, wl.ux, wl.uy);
        let s0 = `<g transform="${m}">`;
        if (v.wallTexture === 'brick') {
          const pid = nid('brick');
          s0 += `<defs><pattern id="${pid}" width="48" height="14" patternUnits="userSpaceOnUse"><rect width="48" height="14" fill="${v.wall}"/><path d="M0 13.5H48M24 0V7M0 7H48M12 7V14M36 7V14" stroke="#e8d3c4" stroke-opacity="0.5" stroke-width="1.2"/></pattern></defs>`;
          s0 += `<rect x="0" y="0" width="${wl.len * 100}" height="${H * 100}" fill="url(#${pid})" opacity="0.9"/>`;
        }
        s0 += `<rect x="0" y="0" width="${wl.len * 100}" height="${H * 100}" fill="url(#${'shade'})" opacity="0.5"/>`;
        (v.windows || []).filter(w0 => w0.wall === wl.wall).forEach(w0 => {
          const u0 = wl.uy < 0 ? (D - w0.pos - w0.width) : w0.pos;
          s0 += `<rect x="${u0 * 100}" y="${H * 100 * 0.18}" width="${w0.width * 100}" height="${H * 100 * 0.45}" fill="#bcd7ee" stroke="#333" stroke-width="10"/>`;
          for (let k = 1; k < w0.width; k += 1.2) s0 += `<line x1="${(u0 + k) * 100}" y1="${H * 18}" x2="${(u0 + k) * 100}" y2="${H * 63}" stroke="#333" stroke-width="6"/>`;
        });
        (v.doors || []).filter(d0 => d0.wall === wl.wall).forEach(d0 => {
          const u0 = wl.uy < 0 ? (D - d0.pos - d0.width) : d0.pos;
          s0 += `<rect x="${u0 * 100}" y="${(H - 2.4) * 100}" width="${d0.width * 100}" height="240" fill="#2b2b2b"/>`;
          if (d0.exit) s0 += `<rect x="${u0 * 100 + d0.width * 50 - 40}" y="${(H - 2.4) * 100 - 50}" width="80" height="34" fill="#1b9e4b"/><text x="${u0 * 100 + d0.width * 50}" y="${(H - 2.4) * 100 - 25}" font-size="22" fill="#fff" text-anchor="middle" font-family="${FONT}">出口</text>`;
        });
        s0 += `</g>`;
        svgOp(s0);
      });
      // 屋顶风管（工业风点缀）
      if (v.wallTexture === 'brick') {
        prism(W * 0.15, D * 0.25, H - 0.6, 0.8, D * 0.6, 0.5, '#8c9196');
      }
    } else {
      // 户外：北侧历史建筑立面（示意）
      const fy = -facade, fh = 9;
      const segs = [[0, W * 0.3, 8.5], [W * 0.3, W * 0.62, 9.5], [W * 0.62, W, 8]];
      segs.forEach(([a, b, hh], i) => {
        prism(a, fy, 0, b - a, facade, hh, ['#c9a27e', '#b98e6c', '#d1b08f'][i]);
        let s0 = `<g transform="${faceMatrix(a, 0, hh, 1, 0)}">`;
        for (let fl = 0; fl < 3; fl++) for (let k = 0.8; k < b - a - 1; k += 2.2) {
          const yy = 80 + fl * (hh * 100 - 200) / 3;
          s0 += `<path d="M${k * 100} ${yy + 160}V${yy + 40}a60 60 0 0 1 120 0V${yy + 160}Z" fill="#5e4a3a" opacity="0.75"/>`;
        }
        s0 += `<rect x="0" y="${hh * 100 - 40}" width="${(b - a) * 100}" height="40" fill="#7d5c44"/>`;
        s0 += `</g>`;
        svgOp(s0);
      });
    }
    // 柱与树
    (v.columns || []).forEach(c => {
      if (c.kind === 'tree') { cyl(c.x + c.w / 2, c.y + c.d / 2, 0, 0.15, 2.2, '#6b4f3a'); pyramid(c.x - 0.6, c.y - 0.6, 1.8, c.w + 1.2, c.d + 1.2, 3.2, '#4f8a4a'); }
      else prism(c.x, c.y, 0, c.w, c.d, H, '#9a9590');
    });
    // 固定设施（如场地自带 LED）
    (v.fixed || []).forEach(f => {
      prism(f.x, f.y, f.z || 0, f.w, f.d, f.h, '#15151c');
      if (f.kind === 'fixedLed') {
        const ff = faceOf({ x: f.x, y: f.y, w: f.w, d: f.d, z: f.z || 0, h: f.h }, 'S');
        svgOp(`<g transform="${ff.m}">${kvArt(8, 8, f.w * 100 - 16, f.h * 100 - 16, th, texts, { style })}</g>`);
      }
    });
    // 物料：平铺物先画，其余按远近排序
    const items = plan.items.filter(i => !i.hidden);
    const depth = it => { const [X, Y, dx, dy] = boxIso(it.x, it.y, it.w, it.d); return X + dx / 2 + Y + dy / 2; };
    const flatKinds = ['standing', 'carpet'];
    const sorted = items.slice().sort((a, b) => {
      const fa = flatKinds.includes(a.kind) ? 1 : 0, fb = flatKinds.includes(b.kind) ? 1 : 0;
      if (fa !== fb) return fb - fa;
      return depth(b) - depth(a);
    });
    // 座椅单独排序加入
    const drawList = [];
    sorted.forEach(it => {
      if (it.kind === 'seatblock') it.chairs.forEach(c => drawList.push({ chair: c, classroom: n.seating === 'classroom', d: depth(c) }));
      else if (it.kind === 'teamblock') (it.teams || []).forEach(t => drawList.push({ team: t, d: depth(t) }));
      else drawList.push({ it, d: flatKinds.includes(it.kind) ? 1e9 : depth(it) });
    });
    drawList.sort((a, b) => b.d - a.d);
    const people = [];
    drawList.forEach(dl => {
      if (dl.chair) {
        const c = dl.chair;
        if (dl.classroom) {
          prism(c.x - 0.14, c.y - 0.52, 0, 0.78, 0.48, 0.72, '#3a414c');
          prism(c.x - 0.14, c.y - 0.52, 0.72, 0.78, 0.48, 0.05, '#f5efe4');
        }
        prism(c.x + 0.02, c.y + 0.02, 0, 0.46, 0.46, 0.46, '#eeeeee');
        prism(c.x + 0.02, c.y + 0.4, 0.46, 0.46, 0.08, 0.42, '#f6f6f6');
        return;
      }
      if (dl.team) {
        const t = dl.team;
        prism(t.x + 0.05, t.y + 0.05, 0, t.w - 0.1, t.d - 0.1, 0.71, '#2f3640');
        prism(t.x, t.y, 0.71, t.w, t.d, 0.06, '#f6f1e6');
        (t.seats || []).forEach(c => {
          prism(c.x + 0.02, c.y + 0.02, 0, 0.44, 0.42, 0.45, '#e8ecf0');
        });
        return;
      }
      const it = dl.it;
      switch (it.kind) {
        case 'standing': {
          const pts = [P(it.x, it.y, 0.01), P(it.x + it.w, it.y, 0.01), P(it.x + it.w, it.y + it.d, 0.01), P(it.x, it.y + it.d, 0.01)].map(p => p.join(',')).join(' ');
          svgOp(`<polygon points="${pts}" fill="${th.primary}" fill-opacity="0.12" stroke="${th.primary}" stroke-dasharray="6 4"/>`);
          for (let i = 0; i < Math.min(28, n.guests / 10); i++) people.push([it.x + 0.6 + ((i * 7.3) % (it.w - 1.2)), it.y + 0.8 + ((i * 3.7) % (it.d - 1.4))]);
          break;
        }
        case 'carpet': prism(it.x, it.y, 0, it.w, it.d, 0.015, th.carpet); break;
        case 'stage':
          prism(it.x, it.y, 0, it.w, it.d, it.h - 0.03, '#25252d');
          prism(it.x, it.y, it.h - 0.03, it.w, it.d, 0.03, '#4a4d58');
          tag(it); break;
        case 'backdrop': case 'kvpanel': {
          prism(it.x, it.y, 0, it.w, it.d, it.h, mix(th.bg, '#000000', 0.2));
          const led = plan.items.find(i => i.kind === 'led');
          if (visible('S')) { const ff = faceOf(it, 'S'); svgOp(`<g transform="${ff.m}">${kvArt(0, 0, it.w * 100, it.h * 100, th, led && it.kind === 'backdrop' ? { title: '', org: '', date: '' } : texts, { style })}</g>`); }
          if (led && it.kind === 'backdrop' && visible('S')) {
            const ff = faceOf({ x: led.x, y: it.y, w: led.w, d: it.d, z: led.z, h: led.h }, 'S');
            svgOp(`<g transform="${ff.m}"><rect x="-6" y="-6" width="${led.w * 100 + 12}" height="${led.h * 100 + 12}" fill="#0a0a0a"/>${kvArt(0, 0, led.w * 100, led.h * 100, Object.assign({}, th, { bg: '#05070f' }), texts, { style: 'tech' })}</g>`);
          }
          tag(it); break;
        }
        case 'led': break; // 画在背景板上
        case 'steps': prism(it.x, it.y, 0, it.w, it.d, it.h * 0.5, '#2f3038'); prism(it.x, it.y, it.h * 0.5, it.w, it.d * 0.5, it.h * 0.5, '#2f3038'); break;
        case 'lectern': {
          prism(it.x, it.y, it.z, it.w, it.d, it.h, th.light);
          if (visible('S')) { const ff = faceOf(it, 'S'); svgOp(`<g transform="${ff.m}"><rect x="8" y="20" width="${it.w * 100 - 16}" height="22" fill="${th.primary}"/></g>`); }
          break;
        }
        case 'flowers': {
          prism(it.x, it.y, 0, it.w, it.d, 0.2, '#3b6e35');
          for (let k = 0.15; k < it.w; k += 0.32) cyl(it.x + k, it.y + it.d / 2, 0.2, 0.13, 0.22, ['#f2a7c3', '#ffffff', '#f7d26a', '#e86f8c'][Math.floor(k / 0.32) % 4]);
          break;
        }
        case 'truss': prism(it.x + 0.1, it.y + 0.1, 0, 0.4, 0.4, it.h, '#b9bec4'); prism(it.x, it.y, it.h - 0.3, 0.6, 0.6, 0.3, '#2b2b2b'); break;
        case 'speaker': prism(it.x + 0.25, it.y + 0.25, 0, 0.1, 0.1, 1.4, '#333'); prism(it.x + 0.05, it.y + 0.05, 1.4, 0.5, 0.5, 0.8, '#151515'); break;
        case 'console': prism(it.x, it.y, 0, it.w, it.d, it.h, '#3a3a40'); prism(it.x + 0.2, it.y + 0.2, it.h, 0.9, 0.6, 0.15, '#111'); prism(it.x + 1.3, it.y + 0.2, it.h, 0.8, 0.5, 0.35, '#222'); tag(it); break;
        case 'signin': {
          prism(it.x, it.y, 0, it.w, it.d, it.h, th.light);
          const ff = faceOf(it); if (visible(ff.f)) svgOp(`<g transform="${ff.m}">${kvArt(0, 0, ff.len * 100, it.h * 100, th, { title: '签到 SIGN IN', org: texts.title, date: '' }, { style })}</g>`);
          tag(it); for (let i = 0; i < 3; i++) people.push([it.x + it.w / 2 + (i - 1) * 0.7 + (it.facing === 'W' || it.facing === 'E' ? -1.2 : 0), it.y + it.d / 2 + (it.facing === 'S' ? 1.2 : it.facing === 'N' ? -1.2 : (i - 1) * 0.8)]);
          break;
        }
        case 'photowall': {
          prism(it.x, it.y, 0, it.w, it.d, it.h, th.bg);
          const ff = faceOf(it); if (visible(ff.f)) svgOp(`<g transform="${ff.m}">${kvArt(0, 0, ff.len * 100, it.h * 100, th, { title: texts.title, subtitle: '打卡合影点', date: texts.date, org: texts.org }, { style })}</g>`);
          tag(it); break;
        }
        case 'desk': {
          prism(it.x, it.y, 0, it.w, it.d, it.h, '#f1f1f1');
          [0.25, 0.75].forEach(f => { prism(it.x + it.w * f - 0.23, it.y - 0.6, 0, 0.46, 0.46, 0.46, '#e9e9e9'); prism(it.x + it.w * f - 0.23, it.y - 0.6, 0.46, 0.46, 0.08, 0.42, '#f6f6f6'); });
          svgOp(`<g transform="${topMatrix(it.x, it.y, it.h)}"><text x="${it.w * 50}" y="${it.d * 60}" font-size="34" font-weight="800" fill="${th.primary}" text-anchor="middle" font-family="${FONT}">${esc(it.label || '')}</text></g>`);
          break;
        }
        case 'tea': prism(it.x, it.y, 0, it.w, it.d, it.h, th.light); for (let k = 0.3; k < Math.max(it.w, it.d) - 0.2; k += 0.6) { const cx = it.w > it.d ? it.x + k : it.x + it.w / 2, cy = it.w > it.d ? it.y + it.d / 2 : it.y + k; cyl(cx, cy, it.h, 0.12, 0.12, '#d9d9d9'); } tag(it); break;
        case 'rollup': case 'guide': {
          const pw = it.kind === 'rollup' ? 0.8 : 0.6;
          prism(it.x, it.y + it.d / 2 - 0.12, 0, it.w, 0.24, 0.06, '#999');
          prism(it.x + (it.w - pw) / 2, it.y + it.d / 2 - 0.02, 0.06, pw, 0.04, it.h - 0.06, it.kind === 'rollup' ? th.primary : th.light);
          if (visible('S')) { const ff = faceOf({ x: it.x + (it.w - pw) / 2, y: it.y + it.d / 2 - 0.02, w: pw, d: 0.04, z: 0.06, h: it.h - 0.06 }, 'S'); svgOp(`<g transform="${ff.m}">${it.kind === 'rollup' ? kvArt(0, 0, pw * 100, (it.h - 0.06) * 100, th, { title: texts.title.slice(0, 8), date: '' }, { style }) : `<rect width="${pw * 100}" height="${(it.h - 0.06) * 100}" fill="${th.light}"/><rect width="${pw * 100}" height="30" fill="${th.primary}"/><text x="${pw * 50}" y="80" font-size="16" text-anchor="middle" font-family="${FONT}" fill="${th.ink}">${esc(it.name.replace(/^导视牌（|）$/g, '').slice(0, 6))}</text><path d="M${pw * 50 - 14} 110h20l-8-10m8 10l-8 10" stroke="${th.ink}" stroke-width="3" fill="none"/>`}</g>`); }
          break;
        }
        case 'plant': cyl(it.x + it.w / 2, it.y + it.d / 2, 0, 0.22, 0.4, '#8a5a3b'); pyramid(it.x + 0.05, it.y + 0.05, 0.4, it.w - 0.1, it.d - 0.1, 1.0, '#3f7d3a'); break;
        case 'tent': {
          [[0, 0], [it.w - 0.06, 0], [0, it.d - 0.06], [it.w - 0.06, it.d - 0.06]].forEach(([dx, dy]) => prism(it.x + dx, it.y + dy, 0, 0.06, 0.06, 2.1, '#cccccc'));
          prism(it.x + 0.6, it.y + (it.facing === 'S' ? it.d - 1.0 : 0.4), 0, 1.8, 0.6, 0.75, th.light);
          prism(it.x, it.y, 2.1, it.w, it.d, 0.25, (+it.label) % 2 ? '#ffffff' : th.primary);
          pyramid(it.x, it.y, 2.35, it.w, it.d, 0.9, (+it.label) % 2 ? th.primary : '#ffffff');
          const ff = faceOf({ x: it.x, y: it.y, w: it.w, d: it.d, z: 2.1, h: 0.25 }, it.facing === 'N' ? 'S' : 'S');
          if (visible('S')) svgOp(`<g transform="${ff.m}"><text x="${it.w * 50}" y="20" font-size="18" font-weight="700" text-anchor="middle" fill="${(+it.label) % 2 ? th.primary : '#fff'}" font-family="${FONT}">摊位 ${esc(it.label)}</text></g>`);
          break;
        }
        case 'arch': {
          const horiz = it.w > it.d;
          const pl = 0.6;
          if (horiz) { prism(it.x, it.y, 0, pl, it.d, it.h, '#b9bec4'); prism(it.x + it.w - pl, it.y, 0, pl, it.d, it.h, '#b9bec4'); prism(it.x, it.y, it.h - 1.0, it.w, it.d, 1.0, th.bg); }
          else { prism(it.x, it.y, 0, it.w, pl, it.h, '#b9bec4'); prism(it.x, it.y + it.d - pl, 0, it.w, pl, it.h, '#b9bec4'); prism(it.x, it.y, it.h - 1.0, it.w, it.d, 1.0, th.bg); }
          const beam = { x: it.x, y: it.y, w: it.w, d: it.d, z: it.h - 1.0, h: 1.0 };
          const ff = faceOf(beam, it.facing);
          if (visible(ff.f)) svgOp(`<g transform="${ff.m}">${kvArt(0, 0, ff.len * 100, 100, th, { title: texts.title, org: '', date: '' }, { style })}</g>`);
          const pillars = horiz ? [{ x: it.x, y: it.y, w: pl, d: it.d }, { x: it.x + it.w - pl, y: it.y, w: pl, d: it.d }] : [{ x: it.x, y: it.y, w: it.w, d: pl }, { x: it.x, y: it.y + it.d - pl, w: it.w, d: pl }];
          pillars.forEach(pp => { const f2 = faceOf(Object.assign({ z: 0, h: it.h - 1.0 }, pp), it.facing); if (visible(f2.f)) svgOp(`<g transform="${f2.m}"><rect width="${f2.len * 100}" height="${(it.h - 1) * 100}" fill="${th.primary}"/><text x="${f2.len * 50}" y="${(it.h - 1) * 50}" font-size="30" font-weight="800" fill="#fff" text-anchor="middle" font-family="${FONT}" writing-mode="tb">欢迎光临</text></g>`); });
          tag(it, it.h); break;
        }
        default: prism(it.x, it.y, it.z || 0, it.w, it.d, Math.max(it.h, 0.05), '#999');
      }
    });
    // 尺度人（示意剪影）
    people.forEach(([x, y], i) => { cyl(x, y, 0, 0.2, 1.35, ['#4a4e69', '#6d597a', '#355070', '#5c677d'][i % 4]); cyl(x, y, 1.4, 0.13, 0.28, '#e0c3a8'); });

    // 灯光：桁架 → 舞台的光束（半透明叠加）
    const st = plan.items.find(i => i.kind === 'stage');
    let beams = '';
    if (st) plan.items.filter(i => i.kind === 'truss').forEach((t, k) => {
      const src = P(t.x + 0.3, t.y + 0.3, t.h);
      for (let j = 0; j < 3; j++) {
        const tx = st.x + st.w * (0.2 + 0.3 * j), ty = st.y + st.d * 0.5;
        const a = P(tx - 0.7, ty, st.h), b = P(tx + 0.7, ty, st.h);
        beams += `<polygon points="${src.join(',')} ${a.join(',')} ${b.join(',')}" fill="${k ? th.secondary : th.light}" fill-opacity="0.13"/>`;
      }
    });
    // 输出 SVG
    const bgId = nid('bg');
    let o = `<svg xmlns="http://www.w3.org/2000/svg" width="${CW}" height="${CH}" viewBox="0 0 ${CW} ${CH}" font-family="${FONT}">`;
    o += `<desc>${esc(AIGC_DESC)} 视角：${view === 'SW' ? '左后方' : '右后方'}鸟瞰。</desc>`;
    o += `<defs><linearGradient id="${bgId}" x1="0" y1="0" x2="0" y2="1">${v.outdoor ? '<stop offset="0" stop-color="#9cc3e6"/><stop offset="1" stop-color="#eef3f8"/>' : '<stop offset="0" stop-color="#1d2030"/><stop offset="1" stop-color="#3a3f55"/>'}</linearGradient>` +
      `<linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.45"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient></defs>`;
    o += `<rect width="${CW}" height="${CH}" fill="url(#${bgId})"/>`;
    ops.forEach(op => {
      if (op.svg) o += op.svg;
      else o += `<polygon points="${op.poly}" fill="${op.fill}" stroke="${op.fill}" stroke-width="0.6" stroke-linejoin="round"${op.a < 1 ? ` fill-opacity="${op.a}"` : ''}/>`;
    });
    o += beams;
    // 点位标签
    tags.forEach(t => {
      const w0 = 16 + t.name.length * 14 + 40;
      o += `<g><line x1="${t.x}" y1="${t.y}" x2="${t.x}" y2="${t.y - 34}" stroke="#fff" stroke-width="1.5"/><rect x="${t.x - w0 / 2}" y="${t.y - 60}" width="${w0}" height="26" rx="13" fill="#111" fill-opacity="0.78"/><text x="${t.x}" y="${t.y - 42}" font-size="14" fill="#fff" text-anchor="middle"><tspan font-weight="800" fill="#ffd166">${t.id}</tspan> ${esc(t.name)}</text></g>`;
    });
    o += `<text x="${CW - 24}" y="52" font-size="22" font-weight="700" fill="${v.outdoor ? '#1d2030' : '#fff'}" text-anchor="end">${esc(n.title)} · 整体鸟瞰效果（${view === 'SW' ? '视角 A' : '视角 B'}）</text>`;
    o += `<text x="${CW - 24}" y="80" font-size="15" fill="${v.outdoor ? '#333' : '#ccd'}" text-anchor="end">${esc(v.name)} · ${THEMES[n.theme] ? THEMES[n.theme].name : ''} · 物料按点位图同比例建模</text>`;
    o += watermark(CW, CH, true);
    o += `</svg>`;
    return o;
  }

  /* ---------- 主舞台立面效果图 ---------- */
  function stageSVG(plan) {
    const v = plan.venue, n = plan.needs, th = THEMES[n.theme] || THEMES.tech;
    const CW = 1600, CH = 1000;
    const st = plan.items.find(i => i.kind === 'stage');
    const bd = plan.items.find(i => i.kind === 'backdrop');
    const fled = (v.fixed || []).find(f => f.kind === 'fixedLed');
    const kvs = plan.items.filter(i => i.kind === 'kvpanel');
    const span = [st ? st.x : 0, st ? st.x + st.w : v.W];
    [bd, fled, ...kvs, ...plan.items.filter(i => ['truss', 'speaker', 'plant'].includes(i.kind))].filter(Boolean).forEach(i => { span[0] = Math.min(span[0], i.x); span[1] = Math.max(span[1], i.x + i.w); });
    const x0 = span[0] - 1.5, x1 = span[1] + 1.5;
    const topZ = Math.max(v.outdoor ? 7 : v.H, 5);
    const s = Math.min((CW - 80) / (x1 - x0), (CH - 220) / (topZ + 0.6));
    const gy = CH - 150; // 地面线
    const X = x => 40 + (x - x0) * s + ((CW - 80) - (x1 - x0) * s) / 2, Z = z => gy - z * s;
    const texts = kvTexts(plan), style = n.theme === 'guochao' ? 'guochao' : 'tech';
    let o = `<svg xmlns="http://www.w3.org/2000/svg" width="${CW}" height="${CH}" viewBox="0 0 ${CW} ${CH}" font-family="${FONT}">`;
    o += `<desc>${esc(AIGC_DESC)} 主舞台正立面效果。</desc>`;
    const bgId = nid('sb'), flId = nid('fl');
    o += `<defs><linearGradient id="${bgId}" x1="0" y1="0" x2="0" y2="1">${v.outdoor ? '<stop offset="0" stop-color="#8fb8e0"/><stop offset="1" stop-color="#dfe9f2"/>' : '<stop offset="0" stop-color="#14151d"/><stop offset="1" stop-color="#2c2f40"/>'}</linearGradient><linearGradient id="${flId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b3d48"/><stop offset="1" stop-color="#15161c"/></linearGradient></defs>`;
    o += `<rect width="${CW}" height="${CH}" fill="url(#${bgId})"/>`;
    if (!v.outdoor && v.wallTexture === 'brick') {
      const pid = nid('br');
      o += `<defs><pattern id="${pid}" width="${0.24 * s}" height="${0.07 * s}" patternUnits="userSpaceOnUse"><rect width="${0.24 * s}" height="${0.07 * s}" fill="${v.wall}"/><path d="M0 ${0.07 * s - 0.5}H${0.24 * s}M${0.12 * s} 0V${0.035 * s}M0 ${0.035 * s}H${0.24 * s}M${0.06 * s} ${0.035 * s}V${0.07 * s}" stroke="#e8d3c4" stroke-opacity="0.45"/></pattern></defs>`;
      o += `<rect x="0" y="${Z(v.H)}" width="${CW}" height="${gy - Z(v.H)}" fill="url(#${pid})"/><rect x="0" y="${Z(v.H)}" width="${CW}" height="${gy - Z(v.H)}" fill="#000" opacity="0.35"/>`;
      o += `<rect x="0" y="${Z(v.H) - 30}" width="${CW}" height="40" fill="#6f7378"/>`;
    }
    if (v.outdoor) {
      [[0, 0.33, 8.5, '#c9a27e'], [0.33, 0.66, 9.5, '#b98e6c'], [0.66, 1, 8, '#d1b08f']].forEach(([a, b, h, c]) => {
        o += `<rect x="${CW * a}" y="${Z(h)}" width="${CW * (b - a)}" height="${h * s}" fill="${c}"/>`;
        for (let k = CW * a + 30; k < CW * b - 60; k += 1.6 * s) for (let fl = 0; fl < 3; fl++) o += `<path d="M${k} ${Z(h) + 40 + fl * h * s / 3.3 + 0.9 * s}v${-0.7 * s}a${0.3 * s} ${0.3 * s} 0 0 1 ${0.6 * s} 0v${0.7 * s}z" fill="#5e4a3a" opacity="0.7"/>`;
      });
    }
    o += `<rect x="0" y="${gy}" width="${CW}" height="${CH - gy}" fill="url(#${flId})"/>`;
    if (fled) {
      o += `<rect x="${X(fled.x) - 6}" y="${Z(fled.z + fled.h) - 6}" width="${fled.w * s + 12}" height="${fled.h * s + 12}" fill="#050505"/>`;
      o += kvArt(X(fled.x), Z(fled.z + fled.h), fled.w * s, fled.h * s, Object.assign({}, th), texts, { style });
    }
    kvs.forEach(k => { o += kvArt(X(k.x), Z(k.h), k.w * s, k.h * s, th, texts, { style }); });
    if (bd) {
      o += `<rect x="${X(bd.x) - 4}" y="${Z(bd.h) - 4}" width="${bd.w * s + 8}" height="${bd.h * s + 8}" fill="#9aa0a6"/>`;
      const led = plan.items.find(i => i.kind === 'led');
      o += kvArt(X(bd.x), Z(bd.h), bd.w * s, bd.h * s, th, led ? { title: '', org: '', date: '' } : texts, { style });
      if (led) { o += `<rect x="${X(led.x) - 5}" y="${Z(led.z + led.h) - 5}" width="${led.w * s + 10}" height="${led.h * s + 10}" fill="#050505"/>`; o += kvArt(X(led.x), Z(led.z + led.h), led.w * s, led.h * s, Object.assign({}, th, { bg: '#05070f' }), texts, { style: 'tech' }); }
    }
    // 灯光束
    plan.items.filter(i => i.kind === 'truss').forEach((t, k) => {
      const sx = X(t.x + 0.3), sy = Z(t.h);
      for (let j = 0; j < 3; j++) { const tx = X(st.x + st.w * (0.2 + 0.3 * j)); o += `<polygon points="${sx},${sy} ${tx - 0.6 * s},${Z(st.h)} ${tx + 0.6 * s},${Z(st.h)}" fill="${k ? th.secondary : '#fff'}" fill-opacity="0.12"/>`; }
    });
    if (st) {
      o += `<rect x="${X(st.x)}" y="${Z(st.h)}" width="${st.w * s}" height="${st.h * s}" fill="#121216"/>`;
      o += `<rect x="${X(st.x)}" y="${Z(st.h)}" width="${st.w * s}" height="${0.05 * s}" fill="#585c68"/>`;
      plan.items.filter(i => i.kind === 'steps').forEach(sp => { o += `<rect x="${X(sp.x)}" y="${Z(sp.h / 2)}" width="${sp.w * s}" height="${sp.h / 2 * s}" fill="#24242c" stroke="#444"/>`; });
      const lec = plan.items.find(i => i.kind === 'lectern');
      if (lec) { o += `<path d="M${X(lec.x)} ${Z(st.h + lec.h)}h${lec.w * s}l${-0.06 * s} ${lec.h * s}h${-(lec.w - 0.12) * s}z" fill="${th.light}"/><rect x="${X(lec.x) + 0.12 * s}" y="${Z(st.h + lec.h) + 0.25 * s}" width="${(lec.w - 0.24) * s}" height="${0.14 * s}" fill="${th.primary}"/>`; }
      const fl = plan.items.find(i => i.kind === 'flowers');
      if (fl) { o += `<rect x="${X(fl.x)}" y="${Z(0.25)}" width="${fl.w * s}" height="${0.25 * s}" fill="#2f5a2a"/>`; for (let k = 0.1; k < fl.w; k += 0.22) o += `<circle cx="${X(fl.x + k)}" cy="${Z(0.3 + 0.08 * Math.sin(k * 7))}" r="${0.1 * s}" fill="${['#f2a7c3', '#ffffff', '#f7d26a', '#e86f8c'][Math.floor(k / 0.22) % 4]}"/>`; }
    }
    plan.items.filter(i => i.kind === 'truss').forEach(t => { o += `<rect x="${X(t.x + 0.1)}" y="${Z(t.h)}" width="${0.4 * s}" height="${t.h * s}" fill="none" stroke="#c9ced4" stroke-width="2"/>`; for (let z = 0; z < t.h; z += 0.4) o += `<path d="M${X(t.x + 0.1)} ${Z(z)}L${X(t.x + 0.5)} ${Z(z + 0.4)}" stroke="#c9ced4"/>`; o += `<rect x="${X(t.x)}" y="${Z(t.h)}" width="${0.6 * s}" height="${0.3 * s}" fill="#222"/>`; });
    plan.items.filter(i => i.kind === 'speaker').forEach(t => { o += `<rect x="${X(t.x + 0.27)}" y="${Z(1.4)}" width="${0.06 * s}" height="${1.4 * s}" fill="#444"/><rect x="${X(t.x + 0.05)}" y="${Z(2.2)}" width="${0.5 * s}" height="${0.8 * s}" rx="4" fill="#111"/><circle cx="${X(t.x + 0.3)}" cy="${Z(1.75)}" r="${0.16 * s}" fill="#2a2a2a"/>`; });
    plan.items.filter(i => i.kind === 'plant').forEach(t => { o += `<rect x="${X(t.x + 0.12)}" y="${Z(0.4)}" width="${0.36 * s}" height="${0.4 * s}" fill="#8a5a3b"/><path d="M${X(t.x - 0.05)} ${Z(0.4)}L${X(t.x + 0.3)} ${Z(1.3)}L${X(t.x + 0.65)} ${Z(0.4)}z" fill="#3f7d3a"/>`; });
    // 前排观众剪影（尺度参照）
    for (let x = x0 + 0.6; x < x1; x += 0.6) o += `<path d="M${X(x) - 0.22 * s} ${CH}v${-0.35 * s}a${0.22 * s} ${0.22 * s} 0 0 1 ${0.44 * s} 0v${0.35 * s}z" fill="#0b0b0f"/><circle cx="${X(x)}" cy="${CH - 0.5 * s}" r="${0.11 * s}" fill="#0b0b0f"/>`;
    // 尺寸说明
    if (st) o += `<text x="${X(st.x)}" y="${gy + 34}" font-size="15" fill="#ddd">舞台 ${mm(st.w)}×${mm(st.d)}×H${mm(st.h)}${bd ? `　背景板 ${mm(bd.w)}×H${mm(bd.h)}` : ''}${fled ? `　场地 LED ${mm(fled.w)}×${mm(fled.h)}` : ''}　（与点位图 ${st.id}${bd ? '、' + bd.id : ''} 一致）</text>`;
    o += `<text x="${CW - 24}" y="52" font-size="22" font-weight="700" fill="#fff" text-anchor="end">${esc(n.title)} · 主舞台效果</text>`;
    o += watermark(CW, CH, true) + `</svg>`;
    return o;
  }

  /* ---------- 入口签到与打卡区立面效果图（各物料按同一比例并排） ---------- */
  function entranceSVG(plan) {
    const v = plan.venue, n = plan.needs, th = THEMES[n.theme] || THEMES.tech;
    const CW = 1600, CH = 1000;
    const texts = kvTexts(plan), style = n.theme === 'guochao' ? 'guochao' : 'tech';
    const pw = plan.items.find(i => i.kind === 'photowall'), si = plan.items.find(i => i.kind === 'signin'), arch = plan.items.find(i => i.kind === 'arch');
    const rolls = plan.items.filter(i => i.kind === 'rollup').slice(0, 2), guide = plan.items.find(i => i.kind === 'guide');
    const parts = [];
    if (arch) parts.push({ it: arch, w: arch.span || Math.max(arch.w, arch.d), h: arch.h });
    rolls.forEach(r => parts.push({ it: r, w: 0.8, h: 2.0 }));
    if (si) parts.push({ it: si, w: Math.max(si.w, si.d), h: si.h });
    if (pw) parts.push({ it: pw, w: Math.max(pw.w, pw.d), h: pw.h });
    if (guide) parts.push({ it: guide, w: 0.6, h: 1.6 });
    const gap = 1.0;
    const total = parts.reduce((s0, p) => s0 + p.w, 0) + gap * (parts.length + 1);
    const s = Math.min((CW - 80) / total, (CH - 260) / 4.6);
    const gy = CH - 170;
    let x = 40 + ((CW - 80) - total * s) / 2 + gap * s;
    let o = `<svg xmlns="http://www.w3.org/2000/svg" width="${CW}" height="${CH}" viewBox="0 0 ${CW} ${CH}" font-family="${FONT}">`;
    o += `<desc>${esc(AIGC_DESC)} 入口签到与打卡区效果。</desc>`;
    const bgId = nid('eb');
    o += `<defs><linearGradient id="${bgId}" x1="0" y1="0" x2="0" y2="1">${v.outdoor ? '<stop offset="0" stop-color="#a9cbea"/><stop offset="1" stop-color="#f2f5f8"/>' : '<stop offset="0" stop-color="#2a2d3c"/><stop offset="1" stop-color="#4b4f63"/>'}</linearGradient></defs><rect width="${CW}" height="${CH}" fill="url(#${bgId})"/>`;
    if (!v.outdoor && v.wallTexture === 'brick') o += `<rect x="0" y="80" width="${CW}" height="${gy - 80}" fill="${v.wall}" opacity="0.35"/>`;
    o += `<rect x="0" y="${gy}" width="${CW}" height="${CH - gy}" fill="${v.outdoor ? '#b9b2a6' : '#55524f'}"/>`;
    const lab = [];
    parts.forEach(p => {
      const X0 = x, Wp = p.w * s, Hp = p.h * s, top = gy - Hp, it = p.it;
      if (it.kind === 'arch') {
        o += `<rect x="${X0}" y="${top}" width="${0.6 * s}" height="${Hp}" fill="${th.primary}"/><rect x="${X0 + Wp - 0.6 * s}" y="${top}" width="${0.6 * s}" height="${Hp}" fill="${th.primary}"/>`;
        o += kvArt(X0, top, Wp, 1.0 * s, th, { title: texts.title, org: '', date: '' }, { style });
        o += `<text x="${X0 + 0.3 * s}" y="${top + 1.6 * s}" font-size="${0.3 * s}" fill="#fff" text-anchor="middle" writing-mode="tb" font-weight="800">欢迎光临</text>`;
      } else if (it.kind === 'rollup') {
        o += `<rect x="${X0 - 0.05 * s}" y="${gy - 0.08 * s}" width="${Wp + 0.1 * s}" height="${0.08 * s}" fill="#aaa"/>` + kvArt(X0, top, Wp, Hp - 0.08 * s, th, { title: texts.title.slice(0, 8), date: texts.date, org: '' }, { style });
      } else if (it.kind === 'signin') {
        o += kvArt(X0, top, Wp, Hp, th, { title: '签到 SIGN IN', org: texts.title, date: '' }, { style });
        o += `<rect x="${X0 - 0.05 * s}" y="${top - 0.04 * s}" width="${Wp + 0.1 * s}" height="${0.06 * s}" fill="${th.light}"/>`;
      } else if (it.kind === 'photowall') {
        o += kvArt(X0, top, Wp, Hp, th, { title: texts.title, subtitle: '打卡合影点', date: texts.date, org: texts.org }, { style });
        o += `<rect x="${X0 + Wp * 0.62}" y="${top + Hp * 0.35}" width="${Wp * 0.28}" height="${Hp * 0.4}" rx="8" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="10 6"/><text x="${X0 + Wp * 0.76}" y="${top + Hp * 0.58}" font-size="${0.14 * s}" fill="#fff" text-anchor="middle">合影框</text>`;
      } else if (it.kind === 'guide') {
        o += `<rect x="${X0 + Wp / 2 - 3}" y="${top + 0.6 * s}" width="6" height="${Hp - 0.6 * s}" fill="#888"/><rect x="${X0}" y="${top}" width="${Wp}" height="${1.0 * s}" fill="${th.light}"/><rect x="${X0}" y="${top}" width="${Wp}" height="${0.18 * s}" fill="${th.primary}"/><text x="${X0 + Wp / 2}" y="${top + 0.45 * s}" font-size="${0.09 * s}" text-anchor="middle" fill="${th.ink}">${esc(it.name.replace(/^导视牌（|）$/g, ''))}</text><path d="M${X0 + Wp / 2 - 0.12 * s} ${top + 0.7 * s}h${0.2 * s}l${-0.06 * s} ${-0.06 * s}m${0.06 * s} ${0.06 * s}l${-0.06 * s} ${0.06 * s}" stroke="${th.ink}" stroke-width="3" fill="none"/>`;
      }
      lab.push({ x: X0 + Wp / 2, txt: `${it.id} ${it.name.replace(/（.*?）/g, '').replace(/\s*\d+$/, '')}`, sz: `${mm(p.w)}×H${mm(p.h)}` });
      x += Wp + gap * s;
    });
    // 尺度人
    const hx = 40 + 0.5 * s;
    o += `<g fill="#1f1f26" opacity="0.85"><circle cx="${hx}" cy="${gy - 1.6 * s}" r="${0.11 * s}"/><rect x="${hx - 0.2 * s}" y="${gy - 1.48 * s}" width="${0.4 * s}" height="${0.75 * s}" rx="${0.1 * s}"/><rect x="${hx - 0.16 * s}" y="${gy - 0.75 * s}" width="${0.13 * s}" height="${0.75 * s}"/><rect x="${hx + 0.03 * s}" y="${gy - 0.75 * s}" width="${0.13 * s}" height="${0.75 * s}"/></g><text x="${hx}" y="${gy + 22}" font-size="13" fill="#ddd" text-anchor="middle">人高 1.7m</text>`;
    lab.forEach(l => { o += `<text x="${l.x}" y="${gy + 50}" font-size="17" font-weight="700" fill="#fff" text-anchor="middle">${esc(l.txt)}</text><text x="${l.x}" y="${gy + 74}" font-size="14" fill="#ddd" text-anchor="middle">${l.sz}</text>`; });
    o += `<text x="${CW - 24}" y="52" font-size="22" font-weight="700" fill="#fff" text-anchor="end">${esc(n.title)} · 入口签到与打卡区效果</text>`;
    o += `<text x="${CW - 24}" y="80" font-size="15" fill="#e5e5e5" text-anchor="end">各物料按真实尺寸同比例并排展示，实际摆放位置见点位图</text>`;
    o += watermark(CW, CH, true) + `</svg>`;
    return o;
  }

  function renderAll(plan) {
    return [
      { key: 'iso-a', title: '整体鸟瞰效果（视角 A）', svg: isoSVG(plan, { view: 'SW' }) },
      { key: 'iso-b', title: '整体鸟瞰效果（视角 B）', svg: isoSVG(plan, { view: 'SE' }) },
      { key: 'stage', title: '主舞台效果', svg: stageSVG(plan) },
      { key: 'entrance', title: '入口签到与打卡区效果', svg: entranceSVG(plan) }
    ];
  }

  return { planSVG, isoSVG, stageSVG, entranceSVG, renderAll, kvArt, DISCLAIM, AIGC_DESC };
});
