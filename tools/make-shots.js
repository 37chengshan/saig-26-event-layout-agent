/* 生成 5 张关键成果图（放进 outputs/关键截图/）：点位图、两张效果图、物料清单、报价单
 * 物料清单和报价单按网页里的表格样式画成图片，数据与网页、Excel 完全同源。
 * 用法：node tools/make-shots.js（需要先运行 make-samples.js；装了 LibreOffice 会转 PNG） */
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const EL = require('../js/engine-core.js');
const OUT = path.join(__dirname, '..', 'outputs'), DIR = path.join(OUT, '关键截图');
fs.mkdirSync(DIR, { recursive: true });
const esc = EL.esc, fmt = EL.fmtMoney;
const FONT = `"PingFang SC","Microsoft YaHei","Noto Sans CJK SC","Noto Sans SC",sans-serif`;

function tableSVG(title, sub, cols, rows, foot) {
  const W = 1600, pad = 48, rh = 40, top = 150;
  const H = top + rh * (rows.length + 1) + (foot ? foot.length * 44 + 30 : 0) + 70;
  const tw = W - pad * 2, total = cols.reduce((s, c) => s + c.w, 0);
  let x = pad; const xs = cols.map(c => { const r = x; x += c.w / total * tw; return r; });
  const cw = cols.map(c => c.w / total * tw);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family='${FONT}'>`;
  s += `<rect width="${W}" height="${H}" fill="#F2F3F5"/><rect x="24" y="24" width="${W - 48}" height="${H - 48}" rx="6" fill="#fff" stroke="#E5E6EB"/>`;
  s += `<text x="${pad}" y="80" font-size="28" font-weight="600" fill="#1D2129">${esc(title)}</text><text x="${pad}" y="114" font-size="16" fill="#86909C">${esc(sub)}</text>`;
  s += `<rect x="${pad}" y="${top}" width="${tw}" height="${rh}" fill="#F7F8FA"/>`;
  cols.forEach((c, i) => { s += `<text x="${c.r ? xs[i] + cw[i] - 12 : xs[i] + 12}" y="${top + 26}" font-size="15" font-weight="600" fill="#1D2129" text-anchor="${c.r ? 'end' : 'start'}">${esc(c.t)}</text>`; });
  rows.forEach((r, j) => {
    const y = top + rh * (j + 1);
    s += `<line x1="${pad}" x2="${W - pad}" y1="${y}" y2="${y}" stroke="#E5E6EB"/>`;
    r.forEach((v, i) => { const c = cols[i]; let t = String(v); const max = Math.floor(cw[i] / 15.5); if (t.length > max) t = t.slice(0, max - 1) + '…'; s += `<text x="${c.r ? xs[i] + cw[i] - 12 : xs[i] + 12}" y="${y + 26}" font-size="15" fill="${c.m ? '#4E5969' : '#1D2129'}" text-anchor="${c.r ? 'end' : 'start'}" ${c.r ? 'font-variant-numeric="tabular-nums"' : ''}>${esc(t)}</text>`; });
  });
  let y = top + rh * (rows.length + 1);
  s += `<line x1="${pad}" x2="${W - pad}" y1="${y}" y2="${y}" stroke="#E5E6EB"/>`;
  (foot || []).forEach((f, i) => {
    const yy = y + 24 + i * 44;
    if (f.hl) s += `<rect x="${pad}" y="${yy}" width="${tw}" height="40" rx="4" fill="#E8F3FF"/>`;
    s += `<text x="${pad + 14}" y="${yy + 27}" font-size="${f.hl ? 18 : 16}" font-weight="${f.hl ? 600 : 400}" fill="${f.hl ? '#1D2129' : '#4E5969'}">${esc(f.l)}</text>`;
    s += `<text x="${W - pad - 14}" y="${yy + 27}" font-size="${f.hl ? 22 : 16}" font-weight="${f.hl ? 700 : 500}" fill="${f.hl ? '#165DFF' : '#1D2129'}" text-anchor="end">${esc(f.r)}</text>`;
  });
  return s + `</svg>`;
}

const jobs = [];
for (const [key, dir] of [['saig', '场地1_SAIG开幕式_室内'], ['street', '场地2_黎黄陂路老街市集_户外']]) {
  const needs = EL.parseNeedsText(EL.SAMPLE_NEEDS[key]);
  const plan = EL.layout(EL.VENUES[key], needs);
  const q = EL.quote(plan, EL.DEFAULT_PRICES, EL.DEFAULT_SETTINGS);
  jobs.push({ key, dir, plan, q });
}
const A = jobs[0], B = jobs[1];
const cp = (from, to) => fs.copyFileSync(path.join(OUT, from), path.join(DIR, to));
cp(`${A.dir}/01_点位图.png`, '1_点位图_SAIG开幕式.png');
cp(`${A.dir}/02_效果图1_整体鸟瞰效果视角A_示意.png`, '2_效果图_SAIG开幕式鸟瞰_示意.png');
cp(`${B.dir}/02_效果图3_主舞台效果_示意.png`, '3_效果图_老街市集主舞台_示意.png');
const m = A.q.materials;
fs.writeFileSync(path.join(DIR, '4_物料清单_SAIG开幕式.svg'), tableSVG(`物料清单 · ${A.plan.needs.title}`, `${A.plan.venue.name} · 共 ${m.length} 项，由点位自动汇总，“对应点位”可在点位图上找到`,
  [{ t: '序号', w: 5 }, { t: '物料名称', w: 20 }, { t: '规格尺寸(mm)', w: 20 }, { t: '材质/工艺', w: 26, m: 1 }, { t: '数量', w: 7, r: 1 }, { t: '单位', w: 6 }, { t: '对应点位', w: 18, m: 1 }],
  m.map(x => [x.no, x.name, x.size, x.material, x.qty, x.unit, x.pointText])));
const q = B.q, st = q.settings;
fs.writeFileSync(path.join(DIR, '5_报价单_老街市集.svg'), tableSVG(`报价单 · ${B.plan.needs.title}`, `${B.plan.venue.name} · 按价格表单价 × 数量 × 天数计算，自检 ${q.audit.filter(a => a.ok).length}/${q.audit.length} 项通过`,
  [{ t: '序号', w: 5 }, { t: '类别', w: 11 }, { t: '项目', w: 26 }, { t: '单位', w: 7 }, { t: '数量', w: 8, r: 1 }, { t: '单价', w: 10, r: 1 }, { t: '天数', w: 6, r: 1 }, { t: '金额(元)', w: 12, r: 1 }, { t: '计算依据', w: 22, m: 1 }],
  q.lines.map(l => [l.no, l.cat, l.name, l.unit, l.qty, fmt(Math.round(l.price * 100)), l.days, fmt(l.amount), l.basis]),
  [{ l: '小计', r: '¥' + fmt(q.subtotal) }, { l: `管理费 ${(st.mgmtRate * 100).toFixed(1)}%`, r: '¥' + fmt(q.mgmt) }, { l: `增值税 ${(st.taxRate * 100).toFixed(1)}%`, r: '¥' + fmt(q.tax) }, { l: `含税总计　人民币${q.upper}`, r: '¥' + fmt(q.total), hl: 1 }]));
try {
  execFileSync('soffice', ['--headless', '--convert-to', 'png', '--outdir', DIR, path.join(DIR, '4_物料清单_SAIG开幕式.svg'), path.join(DIR, '5_报价单_老街市集.svg')], { stdio: 'ignore', timeout: 180000 });
} catch (e) { console.log('没有 LibreOffice，表格图只输出 SVG'); }
console.log(fs.readdirSync(DIR).join('\n'));
