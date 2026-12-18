/* 用和网页同一套引擎，批量生成两个示例场地的成品（点位图、效果图、物料清单、报价单、方案文档）
 * 用法：node tools/make-samples.js            （需要 Node 18+；装了 LibreOffice 时会顺带把 SVG 转成 PNG） */
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const EL = require('../js/engine-core.js'), ELD = require('../js/engine-draw.js'), ELP = require('../js/proposal.js');
const XLSX = require('../vendor/xlsx.full.min.js');
const Nzh = require('../vendor/nzh.cn.min.js');
const OUT = path.join(__dirname, '..', 'outputs');
const norm = s => String(s).replace(/^人民币/, '').replace(/整$/, '');
const csv = rows => '\ufeff' + rows.map(r => r.map(c => { const s = String(c); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');
const BASIS = { floor: '占地面积 长×宽', face: '立面面积 长×高', count: '按个数', length: '按长度', skirt: '舞台前沿+两侧', calc: '规则计算' };

function run(key, dirName) {
  const dir = path.join(OUT, dirName); fs.mkdirSync(dir, { recursive: true });
  const t0 = Date.now(), marks = {};
  const needsText = EL.SAMPLE_NEEDS[key];
  const needs = EL.parseNeedsText(needsText); needs.rawNeeds = needsText;
  const plan = EL.layout(EL.VENUES[key], needs); plan.needs.rawNeeds = needsText;
  const planSvg = ELD.planSVG(plan, {}); marks['① 布置方案和点位图'] = Date.now();
  const renders = ELD.renderAll(plan); marks['② 效果图（4 张）'] = Date.now();
  const q = EL.quote(plan, EL.DEFAULT_PRICES, EL.DEFAULT_SETTINGS); marks['③ 物料清单'] = Date.now();
  q.upperCheck = norm(Nzh.toMoney((q.total / 100).toFixed(2))) === norm(q.upper); marks['④ 报价单'] = Date.now();
  const t1 = Date.now();
  const timing = { start: new Date(t0).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' }), end: new Date(t1).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' }), elapsed: ((t1 - t0) / 1000).toFixed(2) + ' 秒' };
  // 写文件
  fs.writeFileSync(path.join(dir, '01_点位图.svg'), planSvg);
  renders.forEach((r, i) => fs.writeFileSync(path.join(dir, `02_效果图${i + 1}_${r.title.replace(/[（）()\s]/g, '')}_示意.svg`), r.svg));
  const matRows = [['序号', '物料名称', '规格尺寸(mm)', '材质/工艺', '数量', '单位', '对应点位']].concat(q.materials.map(m => [m.no, m.name, m.size, m.material, m.qty, m.unit, m.pointText]));
  fs.writeFileSync(path.join(dir, '03_物料清单.csv'), csv(matRows));
  const coord = [['点位', '分区', '名称', 'X(mm)', 'Y(mm)', '尺寸 长×宽×高(mm)']].concat(ELP.coordTable(plan).map(r => [r.id, r.zone, r.name, r.x, r.y, r.size]));
  fs.writeFileSync(path.join(dir, '01_点位坐标表.csv'), csv(coord));
  const wb = XLSX.utils.book_new();
  const qa = [[`${plan.needs.title} · 布置方案报价单`], [`客户：${plan.needs.client || ''}　场地：${plan.venue.name}　日期：${plan.needs.date || ''}　报价有效期 ${q.settings.validDays} 天`], [],
    ['序号', '类别', '项目', '单位', '数量', '单价(元)', '天数', '金额(元)', '计算依据']].concat(q.lines.map(l => [l.no, l.cat, l.name, l.unit, l.qty, l.price, l.days, l.amount / 100, l.basis]),
    [[], ['', '', '小计', '', '', '', '', q.subtotal / 100], ['', '', `管理费 ${(q.settings.mgmtRate * 100).toFixed(1)}%`, '', '', '', '', q.mgmt / 100], ['', '', '税前合计', '', '', '', '', q.pretax / 100], ['', '', `增值税 ${(q.settings.taxRate * 100).toFixed(1)}%`, '', '', '', '', q.tax / 100], ['', '', '含税总计', '', '', '', '', q.total / 100], ['', '', '大写', '人民币' + q.upper]]);
  const ws1 = XLSX.utils.aoa_to_sheet(qa); ws1['!cols'] = [6, 12, 34, 8, 8, 10, 6, 12, 48].map(w => ({ wch: w }));
  const ws2 = XLSX.utils.aoa_to_sheet(matRows); ws2['!cols'] = [6, 28, 26, 40, 8, 6, 22].map(w => ({ wch: w }));
  const ws3 = XLSX.utils.aoa_to_sheet(coord); ws3['!cols'] = [8, 12, 28, 10, 10, 32].map(w => ({ wch: w }));
  const ws4 = XLSX.utils.aoa_to_sheet([['编码', '类别', '名称', '单位', '单价(元)', '按天计', '计量方式', '材质/工艺']].concat(EL.DEFAULT_PRICES.map(p => [p.code, p.cat, p.name, p.unit, p.price, p.perDay ? '是' : '否', BASIS[p.basis], p.material])));
  XLSX.utils.book_append_sheet(wb, ws1, '报价单'); XLSX.utils.book_append_sheet(wb, ws2, '物料清单'); XLSX.utils.book_append_sheet(wb, ws3, '点位坐标'); XLSX.utils.book_append_sheet(wb, ws4, '价格表');
  fs.writeFileSync(path.join(dir, '04_报价单_含物料清单和价格表.xlsx'), XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  fs.writeFileSync(path.join(dir, '05_布置方案_发客户版.html'), ELP.proposalHTML(plan, q, { renders, planSvg, timing }));
  fs.writeFileSync(path.join(dir, '项目文件_可在网页里打开.json'), JSON.stringify({ app: '活动布置方案智能体', version: 1, venueKey: key, venue: plan.venue, needsText, needs: plan.needs, prices: EL.DEFAULT_PRICES, settings: EL.DEFAULT_SETTINGS, plan }, null, 1));
  const log = [`# ${plan.needs.title} · 出方案记录`, '', `- 场地：${plan.venue.name}（${plan.venue.W}×${plan.venue.D} m）`, `- 接收需求：${timing.start}（北京时间）`,
    ...Object.entries(marks).map(([k, v]) => `- ${k}：+${((v - t0) / 1000).toFixed(2)} 秒`), `- 四样出齐用时：**${timing.elapsed}**（要求 ≤ 30 分钟）`, '',
    `- 点位 ${plan.items.filter(i => !i.hidden).length} 个；${plan.needs.seating === 'standing' ? '站立观演区' : '座位 ' + plan.seats + '/' + plan.needs.guests}`,
    `- 物料 ${q.materials.length} 项；报价 ${q.lines.length} 行，含税 ¥${EL.fmtMoney(q.total)}（人民币${q.upper}）`,
    `- 报价自检 ${q.audit.filter(a => a.ok).length}/${q.audit.length} 通过；nzh 大写交叉核对：${q.upperCheck ? '一致' : '不一致'}`,
    `- 安全检查：${plan.checks.map(c => (c.ok ? '✓' : '✗') + c.name).join('；')}`, ...(plan.warnings.length ? ['- 提醒：' + plan.warnings.join('；')] : [])].join('\n');
  fs.writeFileSync(path.join(dir, '00_出方案记录.md'), log + '\n');
  // SVG → PNG（有 LibreOffice 时）
  try {
    const svgs = fs.readdirSync(dir).filter(f => f.endsWith('.svg')).map(f => path.join(dir, f));
    execFileSync('soffice', ['--headless', '--convert-to', 'png', '--outdir', dir].concat(svgs), { stdio: 'ignore', timeout: 300000 });
  } catch (e) { console.log('  （未转 PNG：本机没有 LibreOffice，SVG 可直接用浏览器打开）'); }
  console.log(log.split('\n').slice(0, 9).join('\n'));
  return { plan, q, timing };
}
fs.mkdirSync(OUT, { recursive: true });
run('saig', '场地1_SAIG开幕式_室内');
run('street', '场地2_黎黄陂路老街市集_户外');
