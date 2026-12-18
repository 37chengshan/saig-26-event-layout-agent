/* 活动布置方案智能体 · 方案文档（可打印成 PDF 发客户；文字段落可直接改） */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine-core.js'), require('./engine-draw.js'), require('./sight.js'));
  else root.ELP = factory(root.EL, root.ELD, root.Sight);
})(typeof self !== 'undefined' ? self : this, function (EL, ELD, Sight) {
  'use strict';
  const { esc, mm, fmtMoney, THEMES, ZONES } = EL;
  const TYPE = { opening: '开幕式', launch: '发布会', market: '市集活动', forum: '论坛/峰会', banquet: '晚宴/年会' };
  const SEAT = { theater: '剧院式', classroom: '课桌式', banquet: '宴会圆桌', standing: '站立观演' };

  function conceptText(plan) {
    const n = plan.needs, th = THEMES[n.theme] || THEMES.tech, v = plan.venue;
    if (n.concept) return n.concept;
    const vibe = { tech: '以“光”和“网格”为视觉语言，深蓝到紫的渐变象征从想法到落地，红色点缀标记关键节点', guochao: '取老街红墙与鎏金招牌的颜色，用祥云回纹做边框，让现代市集和历史街区在同一画面里', warm: '暖橙与米白营造亲切的社区氛围，圆角与手写感元素降低距离感', fresh: '绿白配色呼应自然与可持续，材料尽量选可回收的', minimal: '黑白灰克制用色，靠比例和留白建立高级感，只用一种强调色' }[n.theme] || '';
    return `本次${TYPE[n.type] || '活动'}主题为“${n.title}”，整体风格为「${th.name}」：${vibe}。场地为${v.name}${v.outdoor ? '（户外）' : ''}，` +
      `布置按“入口签到 → ${n.photoWall ? '打卡互动 → ' : ''}${n.seating === 'standing' ? '观演' : '入座'} → 舞台聚焦”组织动线，主视觉在舞台、${n.photoWall ? '打卡墙、' : ''}签到台、导视上统一延展，保证来宾从进门到落座看到的是同一套画面。`;
  }
  function zoneText(plan) {
    const out = [];
    const items = plan.items.filter(i => !i.hidden);
    Object.keys(ZONES).forEach(z => {
      const list = items.filter(i => i.zone === z);
      if (!list.length) return;
      const names = [...new Set(list.map(i => i.name.replace(/（.*?）/g, '').replace(/\s*\d+$/, '').replace(/^[左右]/, '')))].slice(0, 6).join('、');
      out.push({ zone: z, name: ZONES[z].name, text: `${names}，共 ${list.length} 个点位（${EL.compressIds(list.map(i => i.id))}）。` });
    });
    return out;
  }
  function scheduleRows(plan) {
    const n = plan.needs, d = n.date || '活动日';
    const big = plan.items.some(i => i.kind === 'tent') || plan.venue.outdoor;
    return [
      ['T-5 天', '客户确认方案、画面定稿、签订合同'],
      ['T-3 天', '画面印刷、桁架与舞台备料、LED/灯光音响档期锁定'],
      ['T-1 天' + (big ? '（白天）' : '（晚上）'), `进场搭建：舞台 → 背景/LED → 灯光音响 → ${big ? '帐篷 → ' : '座椅 → '}导视物料；彩排走场`],
      [d + (n.time ? ' ' + n.time : ''), '活动执行：签到、开场、仪式、互动；现场执行人员值守'],
      ['活动结束后', '拆除清场、物料回收、场地恢复交还']
    ];
  }

  function coordTable(plan) {
    return plan.items.filter(i => !i.hidden).map(i => ({ id: i.id, zone: ZONES[i.zone] ? ZONES[i.zone].name : '', name: i.name, x: mm(i.x), y: mm(i.y), size: EL.sizeText(i) }));
  }

  function materialsHTML(mats) {
    return `<table class="tb"><thead><tr><th>序号</th><th>物料名称</th><th>规格尺寸(mm)</th><th>材质/工艺</th><th>数量</th><th>单位</th><th>对应点位</th></tr></thead><tbody>` +
      mats.map(m => `<tr><td>${m.no}</td><td>${esc(m.name)}</td><td>${esc(m.size)}</td><td>${esc(m.material)}</td><td class="num">${m.qty}</td><td>${esc(m.unit)}</td><td>${esc(m.pointText)}</td></tr>`).join('') + `</tbody></table>`;
  }
  function quoteHTML(q) {
    const s = q.settings;
    let h = `<table class="tb q"><thead><tr><th>序号</th><th>类别</th><th>项目</th><th>单位</th><th>数量</th><th>单价(元)</th><th>天数</th><th>金额(元)</th><th>计算依据</th></tr></thead><tbody>`;
    h += q.lines.map(l => `<tr><td>${l.no}</td><td>${esc(l.cat)}</td><td>${esc(l.name)}</td><td>${esc(l.unit)}</td><td class="num">${l.qty}</td><td class="num">${fmtMoney(Math.round(l.price * 100))}</td><td class="num">${l.days}</td><td class="num">${fmtMoney(l.amount)}</td><td class="basis">${esc(l.basis)}</td></tr>`).join('');
    h += `<tr class="sum"><td colspan="7">小计</td><td class="num">${fmtMoney(q.subtotal)}</td><td></td></tr>`;
    h += `<tr class="sum"><td colspan="7">管理费（小计 × ${(s.mgmtRate * 100).toFixed(1)}%）</td><td class="num">${fmtMoney(q.mgmt)}</td><td></td></tr>`;
    h += `<tr class="sum"><td colspan="7">税前合计</td><td class="num">${fmtMoney(q.pretax)}</td><td></td></tr>`;
    h += `<tr class="sum"><td colspan="7">增值税（税前合计 × ${(s.taxRate * 100).toFixed(1)}%）</td><td class="num">${fmtMoney(q.tax)}</td><td></td></tr>`;
    h += `<tr class="total"><td colspan="7">含税总计（小写）</td><td class="num">¥${fmtMoney(q.total)}</td><td></td></tr>`;
    h += `<tr class="total"><td colspan="2">大写</td><td colspan="7">人民币${esc(q.upper)}</td></tr>`;
    h += `</tbody></table>`;
    return h;
  }
  function auditHTML(q) {
    const okAll = q.audit.every(a => a.ok);
    return `<p class="audit ${okAll ? 'ok' : 'bad'}">${okAll ? '✓' : '✗'} 报价自检：${q.audit.filter(a => a.ok).length}/${q.audit.length} 项通过（逐行按价格表单价重算、合计重加、大写金额反解成数字后与小写比对${q.upperCheck != null ? '、并用开源库 nzh 独立生成大写交叉核对：' + (q.upperCheck ? '一致' : '不一致') : ''}）。${q.budget ? (q.overBudget ? `<b>超出预算 ¥${fmtMoney(q.total - q.budget)}</b>` : `在预算 ¥${fmtMoney(q.budget)} 以内，余 ¥${fmtMoney(q.budget - q.total)}`) : ''}</p>`;
  }

  function proposalHTML(plan, q, opt) {
    opt = opt || {};
    const n = plan.needs, v = plan.venue, th = THEMES[n.theme] || THEMES.tech;
    const renders = opt.renders || ELD.renderAll(plan);
    const planSvg = opt.planSvg || ELD.planSVG(plan);
    const no = opt.no || ('FN-' + new Date(plan.createdAt).toISOString().slice(0, 10).replace(/-/g, '') + '-' + String(plan.createdAt % 1000).padStart(3, '0'));
    const timing = opt.timing;
    const css = `body{font-family:'PingFang SC','Microsoft YaHei','Noto Sans SC',sans-serif;color:#1d1d1f;margin:0;background:#eceef2}
.page{background:#fff;max-width:1100px;margin:24px auto;padding:48px 56px;box-shadow:0 4px 24px rgba(0,0,0,.08)}
.cover{background:${th.bg};color:#fff;padding:0;overflow:hidden}
.cover .ct{padding:56px 56px 36px;display:grid;grid-template-columns:1fr auto;gap:24px;align-items:end}
.cover .eyebrow{font-size:13px;letter-spacing:4px;opacity:.7;margin-bottom:18px}
.cover h1{font-size:44px;line-height:1.25;margin:0 0 12px;font-weight:700;padding-left:18px;border-left:6px solid ${th.primary}}
.cover .k{opacity:.86;font-size:16px;line-height:1.9}.cover .meta{font-size:14px;line-height:2;opacity:.86;text-align:right}
.cover .hero{position:relative;background:#fff}.cover .hero svg{display:block;width:100%;height:auto}
h2{font-size:22px;font-weight:700;margin:36px 0 16px;padding-bottom:10px;border-bottom:1px solid #e5e6eb}h2 .n{color:${th.primary};margin-right:10px;font-variant-numeric:tabular-nums}h3{font-size:17px;margin:22px 0 8px}
p,li{line-height:1.85;font-size:15px}.edit{outline:1px dashed transparent}.edit:hover{outline-color:#bbb}
table.tb{border-collapse:collapse;width:100%;font-size:13px;margin:8px 0}table.tb th,table.tb td{border:1px solid #d9dde3;padding:6px 8px;text-align:left;vertical-align:top}
table.tb th{background:#f3f5f8}td.num{text-align:right;white-space:nowrap}td.basis{color:#666;font-size:12px}
tr.sum td{background:#fafbfc;font-weight:600}tr.total td{background:${th.light};font-weight:800;font-size:15px}
.kv{display:grid;grid-template-columns:140px 1fr;gap:6px 16px;font-size:15px}.kv div:nth-child(odd){color:#666}
.fig{margin:14px 0}.fig svg,.fig img{width:100%;height:auto;border:1px solid #e3e6ea;display:block}.cap{font-size:13px;color:#666;margin-top:6px}
.audit{padding:10px 14px;border-radius:8px;font-size:14px}.audit.ok{background:#e9f7ef;color:#155d33}.audit.bad{background:#fdecea;color:#8a1c1c}
.warn{background:#fff6e5;border:1px solid #f3c77a;padding:10px 14px;border-radius:8px;font-size:14px}
.photos{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.photos img{width:100%;border-radius:6px}
.foot{font-size:12px;color:#888;margin-top:30px;border-top:1px solid #eee;padding-top:12px}
.badge{display:inline-block;background:#d62828;color:#fff;padding:2px 10px;border-radius:4px;font-size:13px;margin-right:6px}
@media screen and (max-width:680px){
  .page{margin:0 0 10px;padding:16px;overflow-wrap:anywhere}.cover{padding:0}.cover .ct{grid-template-columns:1fr;gap:8px;padding:18px}
  .cover h1{font-size:23px;padding-left:10px}.cover .meta{text-align:left}.cover .k,.cover .meta,.kv,p,li{font-size:13px}
  .kv{grid-template-columns:78px minmax(0,1fr);gap:6px}.noprint{display:none}h2{font-size:17px;margin-top:20px}h3{font-size:15px}
  table.tb{display:block;overflow-x:auto;font-size:12px}table.tb tbody{display:table;min-width:510px} .photos{grid-template-columns:1fr 1fr}
}
@media print{body{background:#fff}.page{box-shadow:none;margin:0;max-width:none;page-break-after:always}.noprint{display:none}}`;
    let h = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(n.title)} · 布置方案</title><meta name="aigc-label" content="本文档中的效果图为 AI 辅助生成的示意图"><style>${css}</style></head><body>`;
    h += `<div class="noprint" style="max-width:1100px;margin:16px auto;font-size:14px;color:#555">提示：灰色虚线框内的文字可以直接点击修改；改好后按 Ctrl/⌘+P 另存为 PDF 发给客户。</div>`;
    // 封面
    const hero = renders[0];
    h += `<section class="page cover"><div class="ct"><div><div class="eyebrow">活动布置方案 · 点位 · 效果 · 物料 · 报价</div><h1 class="edit" contenteditable>${esc(n.title)}</h1><div class="k edit" contenteditable>${esc(n.subtitle || TYPE[n.type] || '')}</div></div>` +
      `<div class="meta">客户：<span class="edit" contenteditable>${esc(n.client || '（客户名称）')}</span><br>活动时间：${esc(n.date || '待定')} ${esc(n.time || '')}<br>场地：${esc(v.name)}<br>方案编号：${no}<br>出方案：<span class="edit" contenteditable>（设计师姓名）</span></div></div>` +
      (hero ? `<div class="hero">${hero.img?`<img style="width:100%" src="${esc(hero.img)}" alt="效果示意图">`:hero.svg}</div>` : '') + `</section>`;
    // 1 概况
    h += `<section class="page"><h2><span class="n">1</span>活动概况</h2><div class="kv">` +
      [['活动名称', n.title], ['活动类型', TYPE[n.type] || ''], ['时间', `${n.date || '待定'} ${n.time || ''}，共 ${n.days || 1} 天`], ['规模', `${n.guests} 人（${SEAT[n.seating] || ''}）`], ['场地', `${v.name}，${mm(v.W)}×${mm(v.D)} mm${v.H ? '，净高 ' + mm(v.H) + ' mm' : '，户外'}`], ['风格', (THEMES[n.theme] || {}).name || ''], ['预算', n.budget ? '¥' + fmtMoney(Math.round(n.budget * 100)) : '未提供'], ['含税报价', '¥' + fmtMoney(q.total)]]
        .map(([a, b]) => `<div>${a}</div><div>${esc(b)}</div>`).join('') + `</div>`;
    if (n.rawNeeds) h += `<h3>客户原始需求</h3><p class="edit" contenteditable style="background:#f7f8fa;padding:10px 14px;border-radius:8px">${esc(n.rawNeeds)}</p>`;
    h += `<h2><span class="n">2</span>设计理念</h2><p class="edit" contenteditable>${esc(conceptText(plan))}</p>`;
    h += `<h2><span class="n">3</span>场地分析</h2><p class="edit" contenteditable>${esc(v.note || '')}${v.outdoor ? ' 户外场地需关注天气、风力（帐篷与背景板加配重）和夜间照明。' : ''}</p>`;
    if (opt.photos && opt.photos.length) h += `<h3>客户提供的场地照片</h3><div class="photos">${opt.photos.map(p => `<img src="${p}">`).join('')}</div><p class="cap">以上为客户提供的现场照片，仅用于方案沟通。</p>`;
    h += `<h3>功能分区</h3><ul>${zoneText(plan).map(z => `<li class="edit" contenteditable><b>${z.zone} ${esc(z.name)}：</b>${esc(z.text)}</li>`).join('')}</ul>`;
    if (plan.warnings && plan.warnings.length) h += `<div class="warn">⚠ ${plan.warnings.map(esc).join('<br>⚠ ')}</div>`;
    h += `</section>`;
    // 4 点位图
    h += `<section class="page"><h2><span class="n">4</span>布置方案与点位图</h2><div class="fig">${planSvg}</div><p class="cap">尺寸单位 mm，坐标以场地左上角为原点。门口和消防通道的净空区不放任何物料。</p>`;
    h += `<h3>点位坐标表</h3><table class="tb"><thead><tr><th>点位</th><th>分区</th><th>名称</th><th>X(mm)</th><th>Y(mm)</th><th>尺寸 长×宽×高(mm)</th></tr></thead><tbody>` +
      coordTable(plan).map(r => `<tr><td><b>${r.id}</b></td><td>${esc(r.zone)}</td><td>${esc(r.name)}</td><td class="num">${r.x}</td><td class="num">${r.y}</td><td>${esc(r.size)}</td></tr>`).join('') + `</tbody></table>`;
    h += `<h3>安全检查</h3><ul>${plan.checks.map(c => `<li>${c.ok ? '✓' : '✗'} ${esc(c.name)}${c.detail ? '（' + esc(c.detail) + '）' : ''}</li>`).join('')}</ul></section>`;
    if(plan.reviews?.length){
      h+='<section class="page"><h3>布局审查记录</h3>'+plan.reviews.map(r=>`<p>第 ${r.round} 轮 · ${esc(r.detail)}</p>`).join('')+'<ul>'+plan.reviews.at(-1).checks.map(c=>`<li>${c.ok?'通过':'待核实'} · ${esc(c.label)} ${esc(c.detail)}</li>`).join('')+'</ul><p>出口与距离为按点位预估的风险提示，非消防验收结论。按现场复尺和属地要求复核。</p></section>';
    }
    h += `<section><h3>座位视野自检</h3><p>${esc(Sight.describe(Sight.analyze(plan)))}</p></section>`;
    // 5 效果图
    h += `<section class="page"><h2><span class="n">5</span>效果图 <span class="badge">示意</span></h2><p>以下效果图均为<b>示意图</b>，由系统按点位图尺寸同比例建模生成，用于沟通布置思路，<b>不是实景照片</b>；最终效果以现场搭建为准。</p>`;
    renders.forEach((r, i) => { h += `<div class="fig">${r.img ? `<img src="${r.img}" alt="${esc(r.title)}（示意图）">` : r.svg}</div><p class="cap">图 5-${i + 1}　${esc(r.title)}（示意图，非实景）</p>`; });
    h += `</section>`;
    // 6 物料清单
    h += `<section class="page"><h2><span class="n">6</span>物料清单</h2>${materialsHTML(q.materials)}<p class="cap">清单由点位自动汇总：每一行都能在点位图上找到对应编号；面积类按点位尺寸计算。</p></section>`;
    // 7 报价单
    h += `<section class="page"><h2><span class="n">7</span>报价单</h2><p>报价依据：《示例价格表》（可在系统中修改），报价有效期 ${q.settings.validDays || 15} 天。</p>${quoteHTML(q)}${auditHTML(q)}`;
    h += `<h2><span class="n">8</span>执行排期</h2><table class="tb"><tbody>${scheduleRows(plan).map(r => `<tr><td style="width:180px"><b>${esc(r[0])}</b></td><td class="edit" contenteditable>${esc(r[1])}</td></tr>`).join('')}</tbody></table>`;
    h += `<h2><span class="n">9</span>说明</h2><ul><li>效果图均标注“示意”，为 AI 辅助生成的示意图，不代表实景；已按《人工智能生成合成内容标识办法》做显式和隐式标识。</li><li>尺寸以点位图和物料清单为准，进场前现场复尺。</li><li>报价不含场地租金、餐饮、嘉宾费用；如增减物料按价格表单价结算。</li><li>户外活动需按属地要求报备，消防通道全程保持畅通。</li></ul>`;
    h += `<div class="foot">本方案由“活动布置方案智能体”生成，设计师可直接修改文字后发送。${timing ? `生成记录：接单 ${esc(timing.start)} → 四样出齐 ${esc(timing.end)}，用时 ${esc(timing.elapsed)}。` : ''}方案编号 ${no}</div></section>`;
    h += `</body></html>`;
    return h;
  }

  return { proposalHTML, materialsHTML, quoteHTML, auditHTML, coordTable, conceptText, zoneText, TYPE, SEAT };
});
