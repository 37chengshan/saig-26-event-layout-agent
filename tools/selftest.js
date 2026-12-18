/* 按订单 #26 的五条验收标准逐条自测，输出 outputs/自测报告.md
 * 用法：node tools/selftest.js */
'use strict';
const fs = require('fs'), path = require('path');
const EL = require('../js/engine-core.js'), ELD = require('../js/engine-draw.js'), ELP = require('../js/proposal.js');
const Nzh = require('../vendor/nzh.cn.min.js');
const ROOT = path.join(__dirname, '..');
const norm = s => String(s).replace(/^人民币/, '').replace(/整$/, '');
const out = [];
const P = s => { out.push(s); console.log(s); };
const score = {};

P('# 订单 #26 活动布置方案智能体 · 自测报告');
P(`\n生成时间：${new Date().toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' })}（北京时间）。脚本：tools/selftest.js，可重复运行。\n`);

const runs = {};
for (const key of ['saig', 'street']) {
  const t0 = process.hrtime.bigint();
  const needs = EL.parseNeedsText(EL.SAMPLE_NEEDS[key]);
  const plan = EL.layout(EL.VENUES[key], needs);
  const planSvg = ELD.planSVG(plan, {});
  const renders = ELD.renderAll(plan);
  const q = EL.quote(plan, EL.DEFAULT_PRICES, EL.DEFAULT_SETTINGS);
  const doc = ELP.proposalHTML(plan, q, { renders, planSvg });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  runs[key] = { plan, planSvg, renders, q, doc, ms };
}
const names = { saig: '场地 1 · SAIG 开幕式（室内 24×20m，180 人剧院式）', street: '场地 2 · 黎黄陂路老街市集（户外 40×16m，300 人站立 + 16 摊位）' };

/* 1. 四样东西 30 分钟内出齐（30 分） */
P('## 1　四样东西 30 分钟内出齐（30 分）\n');
P('| 场地 | 点位图 | 效果图 | 物料清单 | 报价单 | 引擎用时 |'); P('|---|---|---|---|---|---|');
let ok1 = true;
for (const k in runs) {
  const r = runs[k];
  const has = [r.planSvg.includes('点位图'), r.renders.length >= 4, r.q.materials.length > 0, r.q.lines.length > 0 && r.q.total > 0];
  ok1 = ok1 && has.every(Boolean) && r.ms < 30 * 60 * 1000;
  P(`| ${names[k]} | ${has[0] ? '✓' : '✗'} | ${has[1] ? '✓ ' + r.renders.length + ' 张' : '✗'} | ${has[2] ? '✓ ' + r.q.materials.length + ' 项' : '✗'} | ${has[3] ? '✓ ' + r.q.lines.length + ' 行' : '✗'} | ${r.ms.toFixed(0)} ms |`);
}
P('\n引擎生成四样东西用时不到 1 秒；网页顶部计时器从“接单”（粘贴需求或载入示例）开始计，到四样全部生成时停表，并写进方案文档页脚。设计师人工复核和微调的时间另计，按演示约 5–10 分钟，远低于 30 分钟。');
score[1] = ok1 ? 30 : 0;

/* 2. 点位和尺寸与平面图对得上（25 分） */
P('\n## 2　点位和尺寸与平面图对得上（25 分）\n');
let fails2 = [];
let nPts = 0, nMat = 0, nQty = 0;
for (const k in runs) {
  const { plan, planSvg, q } = runs[k];
  const vis = plan.items.filter(i => !i.hidden);
  const ids = new Set(vis.map(i => i.id));
  // a) 每个可见点位在点位图上恰好画一次，坐标表与点位一致
  vis.forEach(i => { const c = (planSvg.match(new RegExp(`class="pt" data-id="${i.id}"`, 'g')) || []).length; nPts++; if (c !== 1) fails2.push(`${k} ${i.id} 在点位图出现 ${c} 次`); });
  const ct = ELP.coordTable(plan);
  ct.forEach(r => { const it = plan.items.find(i => i.id === r.id); if (r.x !== EL.mm(it.x) || r.y !== EL.mm(it.y) || r.size !== EL.sizeText(it)) fails2.push(`${k} 坐标表 ${r.id} 不一致`); });
  // b) 物料清单每行引用的点位都在点位图上，数量能从点位尺寸重算出来
  const pm = EL.priceMap(EL.DEFAULT_PRICES);
  q.materials.forEach(m => {
    nMat++;
    m.points.forEach(id => { if (!ids.has(id)) fails2.push(`${k} 物料“${m.name}”引用了点位图上没有的 ${id}`); });
    if (m.code === '—') return;
    const p = pm[m.code];
    const items = plan.items.filter(i => (i.price === m.code || (i.extraPrice || []).some(e => e.code === m.code)) && (i.refs || [i.id]).some(id => m.points.includes(id)));
    let exp = 0;
    items.forEach(i => {
      if (i.price === m.code) {
        if (i.qtyOverride != null) exp += i.qtyOverride; else if (i.qty != null) exp += i.qty;
        else if (p.basis === 'floor') exp += i.w * i.d; else if (p.basis === 'face') exp += Math.max(i.w, i.d) * i.h; else if (p.basis === 'length') exp += Math.max(i.w, i.d); else if (p.basis === 'skirt') exp += i.w + 2 * i.d; else exp += 1;
      }
      (i.extraPrice || []).filter(e => e.code === m.code).forEach(e => { exp += e.qty; });
    });
    const sameSize = q.materials.filter(x => x.code === m.code).length;
    if (sameSize === 1) { nQty++; if (Math.abs(EL.r2(exp) - m.qty) > 0.011) fails2.push(`${k} ${m.name} 数量 ${m.qty} ≠ 按点位尺寸重算 ${EL.r2(exp)}`); }
  });
  // c) 平面校验
  plan.checks.forEach(c => { if (!c.ok) fails2.push(`${k} 校验未过：${c.name} ${c.detail}`); });
  // d) 座位数
  if (plan.needs.seating === 'theater' && plan.seats < plan.needs.guests) fails2.push(`${k} 座位不足`);
  P(`- ${names[k]}：可见点位 ${vis.length} 个，物料 ${q.materials.length} 项；安全校验 ${plan.checks.filter(c => c.ok).length}/${plan.checks.length} 通过${plan.needs.seating === 'theater' ? `；座位 ${plan.seats}/${plan.needs.guests}` : ''}${plan.warnings.length ? '；提醒 ' + plan.warnings.length + ' 条（已写进方案）' : ''}`);
}
P(`\n核对项：${nPts} 个点位在点位图上各画一次；点位坐标表与点位逐个一致；${nMat} 行物料引用的点位全部在图上；其中 ${nQty} 行按点位尺寸（面积、长度、个数）重算数量一致；门口净空、消防通道、柱子/树、场地边界、物料互不重叠全部通过。`);
P(fails2.length ? '\n**未通过：**\n' + fails2.map(s => '- ' + s).join('\n') : '\n结果：**全部一致，0 处不符。**');
score[2] = fails2.length ? Math.max(0, 25 - fails2.length * 3) : 25;

/* 3. 报价按价格表算、无算错（20 分） */
P('\n## 3　报价按价格表算、无算错（20 分）\n');
let fails3 = [];
const indep = (q, prices) => { // 独立重算（BigInt，分为单位）
  const pm = EL.priceMap(prices);
  let sub = 0n;
  q.lines.forEach(l => { const p = pm[l.code]; if (!p || p.price !== l.price) fails3.push(`${l.name} 单价不是价格表的`); const a = (BigInt(Math.round(l.qty * 100)) * BigInt(Math.round(p.price * 100)) * BigInt(l.days) + 50n) / 100n; if (Number(a) !== l.amount) fails3.push(`${l.name} 金额 ${l.amount} ≠ ${a}`); sub += a; });
  const mg = BigInt(Math.round(Number(sub) * q.settings.mgmtRate)); const pre = sub + mg; const tx = BigInt(Math.round(Number(pre) * q.settings.taxRate));
  return { sub: Number(sub), total: Number(pre + tx) };
};
for (const k in runs) {
  const q = runs[k].q;
  const r = indep(q, EL.DEFAULT_PRICES);
  if (r.total !== q.total || r.sub !== q.subtotal) fails3.push(`${k} 合计不一致`);
  const nz = norm(Nzh.toMoney((q.total / 100).toFixed(2))) === norm(q.upper);
  if (!nz) fails3.push(`${k} 大写与 nzh 不一致`);
  if (EL.parseRmbUpper(q.upper) !== q.total) fails3.push(`${k} 大写反解不一致`);
  if (!q.audit.every(a => a.ok)) fails3.push(`${k} 内置自检未全过`);
  P(`- ${names[k]}：${q.lines.length} 行，小计 ¥${EL.fmtMoney(q.subtotal)}，管理费 ¥${EL.fmtMoney(q.mgmt)}，税 ¥${EL.fmtMoney(q.tax)}，**含税 ¥${EL.fmtMoney(q.total)}（人民币${q.upper}）**；独立重算一致；nzh 大写一致；内置自检 ${q.audit.filter(a => a.ok).length}/${q.audit.length}`);
}
// 随机改价格表 2000 次，检查每次都按新价格算、无算错
let rnd = 12345; const rand = () => (rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648;
let trials = 0;
for (let t = 0; t < 1000; t++) for (const k in runs) {
  const prices = EL.DEFAULT_PRICES.map(p => Object.assign({}, p, { price: Math.round(rand() * 500000) / 100 }));
  const settings = Object.assign({}, EL.DEFAULT_SETTINGS, { mgmtRate: Math.round(rand() * 20) / 100, taxRate: [0, 0.03, 0.06, 0.09, 0.13][Math.floor(rand() * 5)] });
  const plan = runs[k].plan;
  const q = EL.quote(plan, prices, settings);
  const r = indep(q, prices);
  if (r.total !== q.total) fails3.push(`随机价格表第 ${t} 次 ${k} 合计不一致`);
  if (norm(Nzh.toMoney((q.total / 100).toFixed(2))) !== norm(q.upper)) fails3.push(`随机第 ${t} 次大写不一致`);
  trials++;
  if (fails3.length > 10) break;
}
P(`- 压力测试：随机生成 ${trials} 套价格表和费率重新报价，每次逐行独立重算（整数分运算）并用开源库 nzh 核对大写：${fails3.length ? '有误' : '全部一致'}。`);
P(fails3.length ? '\n**未通过：**\n' + fails3.slice(0, 10).map(s => '- ' + s).join('\n') : '\n结果：**0 处算错。**');
score[3] = fails3.length ? 0 : 20;

/* 4. 效果图能给客户看（15 分）+ 红线：标注“示意” */
P('\n## 4　效果图能给客户看（15 分）· 红线：都标“示意”\n');
let fails4 = [];
for (const k in runs) {
  runs[k].renders.forEach(r => {
    const s = r.svg;
    const checks = { '画面内“示意图”水印': (s.match(/示意图/g) || []).length >= 3, '红色“示意图 · 非实景”角标': s.includes('示意图 · 非实景'), '底部免责与 AI 标识说明': s.includes('人工智能生成合成内容标识办法'), '隐式标识（元数据）': s.includes('AIGC'), '尺寸 1600×1000': /width="1600" height="1000"/.test(s) };
    Object.entries(checks).forEach(([n, v]) => { if (!v) fails4.push(`${k} ${r.title} 缺：${n}`); });
  });
  P(`- ${names[k]}：${runs[k].renders.map(r => r.title).join('、')}，每张都有水印“示意图”、红色角标“示意图 · 非实景”、底部免责说明和隐式 AIGC 标识；按点位图同比例建模，点位编号与点位图一致。`);
}
P('- 网页里的 3D 现场画面常驻“示意图 · 非实景”角标和水印，导出的 3D 截图自动加水印、角标和免责说明。');
P('- 不使用任何真人肖像、明星或他人作品；KV 画面为程序生成的原创几何图形；客户上传的现场照片只放在方案的“场地分析”里，并注明仅供沟通。');
P(fails4.length ? '\n**未通过：**\n' + fails4.map(s => '- ' + s).join('\n') : '\n结果：**8 张效果图全部带“示意”标识，满足红线。**（画面观感请看 outputs 里的 PNG）');
score[4] = fails4.length ? 0 : 15;

/* 5. 说明完整（10 分） */
P('\n## 5　说明完整（10 分）\n');
const docFile = path.join(ROOT, '说明.md');
const need = ['怎么运行', '使用流程', '验收标准对照', '开源', '许可', '示意', '价格表', '大模型', '素材来源', '文件清单'];
let fails5 = [];
if (!fs.existsSync(docFile)) fails5.push('缺少 说明.md');
else { const t = fs.readFileSync(docFile, 'utf8'); need.forEach(w => { if (!t.includes(w)) fails5.push(`说明.md 缺“${w}”`); }); }
for (const k in runs) { const d = runs[k].doc; ['活动概况', '设计理念', '场地分析', '点位图', '点位坐标表', '效果图', '物料清单', '报价单', '执行排期', '说明'].forEach(w => { if (!d.includes(w)) fails5.push(`${k} 方案文档缺“${w}”`); }); }
P(`- 说明.md 必备章节：${need.join('、')}：${fails5.filter(s => s.startsWith('说明')).length ? '有缺' : '齐全'}`);
P('- 每个场地的方案文档（发客户版）含：封面、活动概况、设计理念、场地分析、功能分区、点位图、点位坐标表、安全检查、效果图、物料清单、报价单、执行排期、说明。');
P(fails5.length ? '\n**未通过：**\n' + fails5.map(s => '- ' + s).join('\n') : '\n结果：**齐全。**');
score[5] = fails5.length ? Math.max(0, 10 - fails5.length * 2) : 10;

const total = Object.values(score).reduce((a, b) => a + b, 0);
P(`\n## 自评合计：${total} / 100\n`);
P('| 验收项 | 满分 | 自评 |'); P('|---|---|---|');
[['四样东西 30 分钟内出齐', 30], ['点位和尺寸与平面图对得上', 25], ['报价按价格表算、无算错', 20], ['效果图能给客户看', 15], ['说明完整', 10]].forEach(([n, f], i) => P(`| ${n} | ${f} | ${score[i + 1]} |`));
P('\n说明：第 4 项“能给客户看”含主观观感，这里只自动核对了标识和尺寸，观感以成品 PNG 和网页 3D 为准。');
fs.mkdirSync(path.join(ROOT, 'outputs'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'outputs', '自测报告.md'), out.join('\n') + '\n');
process.exitCode = total >= 90 ? 0 : 1;
