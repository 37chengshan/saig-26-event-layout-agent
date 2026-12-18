/* 活动布置方案智能体 · 界面逻辑 */
(function () {
  'use strict';
  const { EL, ELD, ELP, ELT } = window;
  const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
  const esc = EL.esc, mm = EL.mm, fmt = EL.fmtMoney;
  const deep = o => JSON.parse(JSON.stringify(o));

  const S = {
    venueKey: 'saig', venue: deep(EL.VENUES.saig), needsText: '', needs: null,
    prices: deep(EL.DEFAULT_PRICES), settings: deep(EL.DEFAULT_SETTINGS),
    plan: null, quote: null, renders: [], shots: [], photos: [], underlay: null, underlayOpacity: 0.45,
    selected: null, selectedSub: null, concept: '', timer: { start: 0, marks: {}, end: 0 }
  };
  let viewer = null;

  /* ---------- 小工具 ---------- */
  const IC = (n, s) => (window.ICON ? ICON.svg(n, s) : '');
  function toast(msg, ms, type) {
    type = type || (/失败|打不开|不能|出错/.test(msg) ? 'err' : /先|需要|超出|提醒/.test(msg) ? 'warn' : /已|成功|出齐|更新/.test(msg) ? 'ok' : 'info');
    const box = $('#toast'), el = document.createElement('div');
    el.className = 'msg ' + type;
    el.innerHTML = IC({ ok: 'circle-check', warn: 'triangle-alert', err: 'circle-alert', info: 'info' }[type], 16) + '<span></span>';
    el.lastChild.textContent = msg;
    box.replaceChildren(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 100); }, ms||3000);
    return el;
  }
  function countUp(el, cents, prefix) {
    const from = +(el.dataset.v || 0), to = cents, t0 = performance.now(), dur = matchMedia('(prefers-reduced-motion:reduce)').matches ? 1 : 400;
    el.dataset.v = to;
    const step = now => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = (prefix || '') + fmt(Math.round(from + (to - from) * e)); if (k < 1) requestAnimationFrame(step); };
    if (from === to || typeof requestAnimationFrame === 'undefined') el.textContent = (prefix || '') + fmt(to); else requestAnimationFrame(step);
  }
  function busy(on) {
    const b=$('#btnGenerate'),bd=$('#btnDemo'); b.disabled=on; if(bd)bd.disabled=on;
    b.classList.toggle('loading',on); $('#topProgress').hidden=!on;
    b.querySelector('.txt').textContent=on?'生成中 0/4':S.plan?'重新生成方案':'生成方案';
    for (const id of ['#matBox','#quoteBox','#docFrame']) $(id).classList.toggle('skeleton',on);
  }
  function download(name, data, type) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: type || 'text/plain;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    const note=toast('已导出 '+name);const open=document.createElement('button');open.textContent='打开';open.className='btn btn-text';
    open.onclick=()=>{if(/\.(html|png|svg)$/.test(name))window.open(a.href,'_blank','noopener');else a.click()};note.append(open);
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 10000);
  }
  function dataURLtoBlob(u) { const [h, b] = u.split(','); const bin = atob(b); const arr = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i); return new Blob([arr], { type: h.match(/:(.*?);/)[1] }); }
  function svgToPng(svg, width) {
    return new Promise((res, rej) => {
      const m = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/); const vw = m ? +m[1] : 1600, vh = m ? +m[2] : 1000;
      const w = width || Math.min(2400, vw * 1.5), h = Math.round(w * vh / vw);
      const img = new Image();
      img.onload = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h); res(c.toDataURL('image/png')); };
      img.onerror = rej;
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }
  function fileToDataURL(f, maxSide) {
    return new Promise((res,rej)=>{
      const img=new Image(),url=URL.createObjectURL(f);
      img.onerror=()=>{URL.revokeObjectURL(url);rej(Error('图片无法读取，请用 PNG 或 JPEG'))};
      img.onload=()=>{URL.revokeObjectURL(url);const k=Math.min(1,maxSide/Math.max(img.width,img.height)),c=document.createElement('canvas');
        c.width=Math.max(1,Math.round(img.width*k));c.height=Math.max(1,Math.round(img.height*k));const ctx=c.getContext('2d');
        ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);res(c.toDataURL('image/jpeg',.88));
      };img.src=url;
    });
  }
  const nowStr = t => { const d = new Date(t); return d.toLocaleTimeString('zh-CN', { hour12: false }); };
  const mmss = ms => { const s = Math.max(0, Math.round(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const slug = () => (S.needs && S.needs.title ? S.needs.title.replace(/[\\/:*?"<>|\s]+/g, '') : '活动') + '_' + (S.venue.name || '场地').replace(/[（(].*$/, '').replace(/[\\/:*?"<>|\s]+/g, '');

  /* ---------- 计时：证明 30 分钟内四样出齐 ---------- */
  function startTimer(force) { if (!S.timer.start || force) { S.timer = { start: Date.now(), marks: {}, end: 0 }; } updateClock(); }
  function mark(k) { if (!S.timer.start) startTimer(); if (!S.timer.marks[k]) S.timer.marks[k] = Date.now(); if (['plan', 'render', 'mat', 'quote'].every(x => S.timer.marks[x]) && !S.timer.end) S.timer.end = Math.max(...['plan', 'render', 'mat', 'quote'].map(x => S.timer.marks[x])); updateClock(); }
  function updateClock() {
    const t = S.timer, c = $('#clock'), lab = $('#clockLabel'), box = $('#clockBox');
    if (!t.start) { c.textContent = '00:00'; lab.textContent = '未开始接单'; box.classList.remove('done'); }
    else if (t.end) { const e = t.end - t.start; c.textContent = mmss(e); lab.textContent = e <= 30 * 60000 ? '四样出齐，用时不到 30 分钟' : '四样出齐，超过 30 分钟'; box.classList.add('done'); }
    else { c.textContent = mmss(Date.now() - t.start); lab.textContent = nowStr(t.start) + ' 接单'; box.classList.remove('done'); }
    if($('#btnGenerate').disabled){const n=Object.keys(t.marks).length;$('#btnGenerate .txt').textContent=`生成中 ${n}/4`;$('#btnGenerate').style.setProperty('--progress',n*25+'%')}
    const steps = $$('.step');
    steps.forEach(st => { const m = t.marks[st.dataset.k]; st.classList.toggle('ok', !!m); st.querySelector('.t').textContent = m ? mmss(m - t.start) : ''; });
    $$('.steps .line').forEach((ln, i) => ln.classList.toggle('ok', !!(steps[i] && steps[i].classList.contains('ok') && steps[i + 1] && steps[i + 1].classList.contains('ok'))));
  }
  setInterval(() => { if (S.timer.start && !S.timer.end) updateClock(); }, 1000);
  function timingInfo() { const t = S.timer; if (!t.start) return null; return { start: new Date(t.start).toLocaleString('zh-CN', { hour12: false }), end: t.end ? new Date(t.end).toLocaleString('zh-CN', { hour12: false }) : '—', elapsed: t.end ? mmss(t.end - t.start) : '—', marks: Object.fromEntries(Object.entries(t.marks).map(([k, v]) => [k, mmss(v - t.start)])) }; }

  /* ---------- 需求 ---------- */
  const NF = [
    ['title', '活动名称', 'text', 2], ['subtitle', '副标题/口号', 'text', 2], ['client', '客户', 'text'], ['date', '日期', 'date'], ['time', '开始时间', 'time'],
    ['type', '活动类型', ['opening:开幕式', 'launch:发布会', 'market:市集', 'forum:论坛', 'banquet:晚宴/年会','custom:自定义活动']], ['guests', '人数', 'number'],
    ['seating', '观众形式', ['team:6人协作桌', 'classroom:课桌式','theater:剧院式', 'banquet:圆桌', 'standing:站立']], ['theme', '风格', Object.keys(EL.THEMES).map(k => k + ':' + EL.THEMES[k].name)], ['aisle','主通道宽（米）','number'],
    ['budget', '预算（元）', 'number'], ['days', '活动天数', 'number'], ['stageW', '舞台宽（米，0=自动）', 'number'], ['stageD', '舞台深（米，0=自动）', 'number'],
    ['desks', '洽谈/答疑席', 'number'], ['booths', '帐篷摊位', 'number'], ['rollups', '易拉宝（0=自动）', 'number'],
    ['led', '租 LED 屏', 'bool'], ['signin', '签到台', 'bool'], ['photoWall', '打卡墙', 'bool'], ['arch', '拱门', 'bool'], ['carpet', '红毯/地毯', 'bool'],
    ['flowers', '舞台花艺', 'bool'], ['lectern', '演讲台', 'bool'], ['av', '灯光音响', 'bool'], ['tea', '茶歇区', 'bool']
  ];
  function renderNeedsForm() {
    const n = S.needs || deep(EL.DEFAULT_NEEDS), found = new Set(n._found || []);
    const map = { 活动名称: 'title', 日期: 'date', 人数: 'guests', 预算: 'budget', 洽谈席: 'desks', 摊位数: 'booths', 舞台尺寸: 'stageW' };
    const f2 = new Set([...found].map(x => map[x] || x));
    $('#needsForm').innerHTML = NF.map(([k, lab, type, span]) => {
      const v = n[k];
      let inp;
      if (type === 'bool') return `<label class="check ${f2.has(k) ? 'found' : ''}"><input type="checkbox" data-nk="${k}" ${v ? 'checked' : ''}><span>${lab}</span></label>`;
      if (Array.isArray(type)) inp = `<select data-nk="${k}">${type.map(o => { const [a, b] = o.split(':'); return `<option value="${a}" ${v === a ? 'selected' : ''}>${b}</option>`; }).join('')}</select>`;
      else inp = `<input data-nk="${k}" type="${type}" value="${esc(v == null ? '' : v)}">`;
      return `<label class="${span ? 'span2' : ''} ${f2.has(k) ? 'found' : ''}">${lab}${inp}</label>`;
    }).join('');
    $('#budgetForm').replaceChildren(...['budget','theme'].map(k=>$(`[data-nk="${k}"]`).closest('label')));
    $$('[data-nk]').forEach(el => el.addEventListener('change', () => {
      const k = el.dataset.nk; let v = el.type === 'checkbox' ? el.checked : el.value;
      if (el.type === 'number') v = +v || 0;
      el.closest('label').classList.add('confirmed');
      if(k==='aisle'){ v=EL.clamp(v,1.2,5); el.value=v; }
      S.needs[k] = v; persist();
    }));
  }
  async function parseNeeds() {
    const text = $('#needsText').value.trim();
    S.needsText = text;
    if (!text) { toast('先把客户需求粘进来'); return false; }
    startTimer();
    let n = EL.parseNeedsText(text);
    let by = '规则引擎';
    n.rawNeeds = text;
    S.needs = n;
    $('#parseInfo').textContent=`已识别 ${n._found.length} 项`;
    renderNeedsForm(); $('#needsBox').open = true; persist();
    return true;
  }

  /* ---------- 场地 ---------- */
  function fillVenueForm() {
    const v = S.venue;
    $('#venuePreset').value = S.venueKey; $('#vName').value = v.name; $('#vW').value = v.W; $('#vD').value = v.D; $('#vH').value = v.H; $('#vOutdoor').checked = !!v.outdoor;
    const wallOpt = w => ['top:上（舞台墙）', 'bottom:下', 'left:左', 'right:右'].map(o => { const [a, b] = o.split(':'); return `<option value="${a}" ${w === a ? 'selected' : ''}>${b}</option>`; }).join('');
    $('#doorsTbl').innerHTML = `<table class="t edit"><tr><th>编号</th><th>墙</th><th>起点m</th><th>宽m</th><th>类型</th><th>名称</th><th></th></tr>` + v.doors.map((d, i) =>
      `<tr><td><input data-d="${i}" data-f="id" value="${esc(d.id)}"></td><td><select data-d="${i}" data-f="wall">${wallOpt(d.wall)}</select></td><td><input data-d="${i}" data-f="pos" type="number" step="0.1" value="${d.pos}"></td><td><input data-d="${i}" data-f="width" type="number" step="0.1" value="${d.width}"></td><td><select data-d="${i}" data-f="type"><option value="main" ${d.main ? 'selected' : ''}>主入口</option><option value="exit" ${d.exit ? 'selected' : ''}>安全出口</option><option value="door" ${!d.main && !d.exit ? 'selected' : ''}>普通门</option></select></td><td><input data-d="${i}" data-f="label" value="${esc(d.label || '')}"></td><td><button class="btn btn-sm btn-icon" title="删除" data-deld="${i}">×</button></td></tr>`).join('') + `</table>`;
    $('#colsTbl').innerHTML = `<table class="t edit"><tr><th>类型</th><th>x</th><th>y</th><th>宽</th><th>深</th><th></th></tr>` + (v.columns || []).map((c, i) =>
      `<tr><td><select data-c="${i}" data-f="kind"><option value="">柱子</option><option value="tree" ${c.kind === 'tree' ? 'selected' : ''}>树</option></select></td>${['x', 'y', 'w', 'd'].map(f => `<td><input data-c="${i}" data-f="${f}" type="number" step="0.05" value="${c[f]}"></td>`).join('')}<td><button class="btn btn-sm btn-icon" title="删除" data-delc="${i}">×</button></td></tr>`).join('') + `</table>`;
    $('#clearTbl').innerHTML = (v.keepClear || []).length ? `<table class="t edit"><tr><th>名称</th><th>x</th><th>y</th><th>宽</th><th>深</th><th></th></tr>` + v.keepClear.map((c, i) =>
      `<tr><td><input data-k="${i}" data-f="label" value="${esc(c.label)}"></td>${['x', 'y', 'w', 'd'].map(f => `<td><input data-k="${i}" data-f="${f}" type="number" step="0.1" value="${c[f]}"></td>`).join('')}<td><button class="btn btn-sm btn-icon" title="删除" data-delk="${i}">×</button></td></tr>`).join('') + `</table>` : '';
    $$('#doorsTbl [data-d]').forEach(el => el.addEventListener('change', () => { const d = v.doors[+el.dataset.d], f = el.dataset.f; if (f === 'type') { d.main = el.value === 'main'; d.exit = el.value === 'exit'; } else d[f] = el.type === 'number' ? +el.value : el.value; venueChanged(); }));
    $$('#doorsTbl [data-deld]').forEach(el => el.addEventListener('click', () => { v.doors.splice(+el.dataset.deld, 1); fillVenueForm(); venueChanged(); }));
    $$('#colsTbl [data-c]').forEach(el => el.addEventListener('change', () => { const c = v.columns[+el.dataset.c]; c[el.dataset.f] = el.type === 'number' ? +el.value : el.value; venueChanged(); }));
    $$('#colsTbl [data-delc]').forEach(el => el.addEventListener('click', () => { v.columns.splice(+el.dataset.delc, 1); fillVenueForm(); venueChanged(); }));
    $$('#clearTbl [data-k]').forEach(el => el.addEventListener('change', () => { const c = v.keepClear[+el.dataset.k]; c[el.dataset.f] = el.type === 'number' ? +el.value : el.value; venueChanged(); }));
    $$('#clearTbl [data-delk]').forEach(el => el.addEventListener('click', () => { v.keepClear.splice(+el.dataset.delk, 1); fillVenueForm(); venueChanged(); }));
    renderPhotos();
  }
  function venueChanged() { if (!$('#needsDrawer').open && S.plan) { S.plan.venue = S.venue; afterEdit(); } }
  function readVenueBasics() {
    const v = S.venue;
    v.name=$('#vName').value.trim();v.W=+$('#vW').value;v.D=+$('#vD').value;v.H=+$('#vH').value;v.outdoor=$('#vOutdoor').checked;
  }
  function setPreset(k) {
    S.venueKey = k;
    if (k === 'blank') S.venue = { id: 'custom', name: '客户场地', address: '', outdoor: false, W: 20, D: 15, H: 5, floor: '#9a958e', wall: '#d9d4cc', wallTexture: 'none', note: '按客户平面图录入的尺寸，现场复尺后确认。', doors: [{ id: 'M1', wall: 'bottom', pos: 2, width: 2, main: true, label: '主入口' }, { id: 'E1', wall: 'right', pos: 1.5, width: 1.5, exit: true, label: '安全出口' }], windows: [], columns: [], fixed: [], keepClear: [] };
    else S.venue = deep(EL.VENUES[k]);
    fillVenueForm(); persist();
  }
  function renderPhotos() {
    $('#underlayZoom').hidden=!S.underlay;if(S.underlay)$('#underlayZoom img').src=S.underlay.src;
    $('#photoList').innerHTML = S.photos.map((p,i)=>`<div><img tabindex="0" alt="现场照片 ${i+1}" src="${esc(p)}"><button data-delp="${i}" aria-label="移除现场照片">×</button></div>`).join('');
    $$('[data-delp]').forEach(b=>b.onclick=()=>{ S.photos.splice(+b.dataset.delp,1);renderPhotos();renderDoc();persist(); });
  }

  /* ---------- 价格表 ---------- */
  const BASIS = { floor: '占地面积 长×宽', face: '立面面积 长×高', count: '按个数', length: '按长度', skirt: '舞台前沿+两侧', calc: '规则计算' };
  function renderPrices() {
    $('#priceCount').textContent = `${S.prices.length} 项单价`; $('#priceInfo').textContent = `管理费 ${(S.settings.mgmtRate * 100).toFixed(1)}% · 税率 ${(S.settings.taxRate * 100).toFixed(1)}%`;
    $('#priceTbl').innerHTML = `<table class="t edit"><tr><th>编码</th><th>类别</th><th>名称</th><th>单位</th><th class="num">单价(元)</th><th>按天计</th><th>计量方式</th><th>材质/工艺</th><th></th></tr>` +
      S.prices.map((p, i) => `<tr><td><input data-p="${i}" data-f="code" value="${esc(p.code)}" style="width:56px"></td><td><input data-p="${i}" data-f="cat" value="${esc(p.cat)}"></td><td><input data-p="${i}" data-f="name" value="${esc(p.name)}"></td><td><input data-p="${i}" data-f="unit" value="${esc(p.unit)}" style="width:64px"></td><td><input data-p="${i}" data-f="price" type="number" step="0.01" value="${p.price}" style="width:90px;text-align:right"></td><td><input data-p="${i}" data-f="perDay" type="checkbox" ${p.perDay ? 'checked' : ''}></td><td><select data-p="${i}" data-f="basis">${Object.keys(BASIS).map(b => `<option value="${b}" ${p.basis === b ? 'selected' : ''}>${BASIS[b]}</option>`).join('')}</select></td><td><input data-p="${i}" data-f="material" value="${esc(p.material || '')}"></td><td><button class="btn btn-sm btn-icon" title="删除" data-delp2="${i}">×</button></td></tr>`).join('') + `</table>`;
    $$('#priceTbl [data-p]').forEach(el => el.addEventListener('change', () => { const p = S.prices[+el.dataset.p], f = el.dataset.f; p[f] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Math.round((+el.value || 0) * 100) / 100 : el.value; pricesChanged(); }));
    $$('#priceTbl [data-delp2]').forEach(el => el.addEventListener('click', () => { S.prices.splice(+el.dataset.delp2, 1); renderPrices(); pricesChanged(); }));
  }
  function pricesChanged(){ $('#priceCount').textContent=`${S.prices.length} 项单价`; if(S.plan){recalcQuote();renderDoc()} persist(); }
  function priceSheetAOA() { return [['编码', '类别', '名称', '单位', '单价(元)', '按天计', '计量方式', '材质/工艺']].concat(S.prices.map(p => [p.code, p.cat, p.name, p.unit, p.price, p.perDay ? '是' : '否', BASIS[p.basis] || p.basis, p.material || ''])); }
  let excel;
  function loadExcel(){
    if(!excel)excel=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='vendor/xlsx.full.min.js';script.onload=resolve;
      script.onerror=()=>{excel=null;toast('表格组件加载失败，请重试');reject(Error('Excel'))};document.head.append(script);
    });
    return excel;
  }
  function importPrices(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const wb = XLSX.read(r.result, { type: 'array' });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames.includes('价格表') ? '价格表' : wb.SheetNames[0]], { header: 1 });
        const hdr = rows[0].map(String); const ix = k => hdr.findIndex(h => h.indexOf(k) >= 0);
        const rb = Object.fromEntries(Object.entries(BASIS).map(([a, b]) => [b, a]));
        const list = rows.slice(1).filter(r => r[ix('编码')]).map(r => ({ code: String(r[ix('编码')]).trim(), cat: r[ix('类别')] || '', name: r[ix('名称')] || '', unit: r[ix('单位')] || '个', price: Math.round((+r[ix('单价')] || 0) * 100) / 100, perDay: /是|true|1/i.test(String(r[ix('按天')] || '')), basis: rb[r[ix('计量')]] || r[ix('计量')] || 'count', material: r[ix('材质')] || '' }));
        if (!list.length) throw new Error('没读到数据行');
        S.prices = list; renderPrices(); pricesChanged(); toast(`已导入 ${list.length} 项单价`);
      } catch (e) { toast('导入失败：' + e.message); }
    };
    r.readAsArrayBuffer(file);
  }

  /* ---------- 生成方案 ---------- */
  let previous;
  function startBuild(start,incremental=false){
    previous={...S};Shell.collapseSheet();Studio.begin(true);
    // 已有预览时不强制切 tab、不盖灰蒙层、不禁用右侧交互，避免画面闪烁重置
    if(!previous.plan)showTab('t3d');
    S.timer={start,marks:{},end:0};updateClock();
    $('#demoStatus').hidden=true;
  }
  function endBuild(ok){
    if(!previous)return;
    $('#studio').classList.remove('demo-running');$('#demoStatus').hidden=true;
    $('#showPreview').disabled=false;$('.work').inert=false;
    if(!ok){
      const changed=S.plan!==previous.plan;
      Object.assign(S,previous);$('#needsText').value=S.needsText;fillVenueForm();renderNeedsForm();updateClock();
      if(S.plan){
        Studio.ready();
        if(changed){fillVenueForm();renderNeedsForm();renderPlan();render3D(false,null,true);recalcQuote();renderRenders(true);renderDoc()}
      }else{$('#showPreview').hidden=true;Studio.start();Studio.preview(false)}
    }
    previous=null;
  }
  async function reviewPlan(update,trace,brief,incremental=false){
    const log=[],signal=trace.signal;
    const maxRounds=3;
    let last='';
    for(let round=1;round<=maxRounds;round++){
      signal.throwIfAborted();
      const check=trace.task(`审查 · 第 ${round} 轮`,'核对点位与 3D 画面');
      const expectedTemplate=(Studio.templateNames?.()||[]).find(nm=>brief&&(brief.includes(nm)||brief.includes(nm.split(' · ')[0])));
      const before=LayoutReview.inspect(S.plan,S.quote,{expectedTemplate,brief});
      const points=S.plan.items.filter(i=>!i.hidden).map(i=>[i.id,i.name,i.x,i.y,i.w,i.d,i.h,i.customGroup||i.kind==='signin'?'可动':'固定']);
      const report={size:[S.venue.W,S.venue.D,S.venue.H],people:S.needs.guests,seats:S.plan.seats,seating:S.needs.seating,spread:S.needs.spread,issues:before.issues,blockers:before.blockers,aisleBlockers:before.aisleBlockers,outliers:before.outliers,strayDecor:before.strayDecor,checks:before.checks,previous:last,points};
      check.update(`发现 ${before.issues.length} 项待改进，回灌模型并查看 3D 鸟瞰与入口画面`);
      const images=await viewer.reviewViews(signal);let visual=false,advice;
      try{
        const r=await fetch('/api/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({round,report,images,brief}),signal:AbortSignal.any([signal,AbortSignal.timeout(51000)])});
        if(!r.ok)throw Error('review');({visual,advice}=await r.json());
      }catch{signal.throwIfAborted();advice={observation:'模型审查暂不可用，本轮执行程序针对性修复。',visualIssues:[],moves:[]}}
      signal.throwIfAborted();
      const visualDefects=LayoutReview.extractVisualDefects?LayoutReview.extractVisualDefects(advice):[];
      // 若模型在看图里指出了挤/空/偏/缺但程序硬校验未触发，也强制补入针对性扩排/对称参数触发返工
      if(visualDefects.length&&!advice.spread&&/挤|空地|留空|空旷|未铺满|偏缩/.test(visualDefects.join(' '))){
        advice.spread='full';advice.fillRatio=0.88;
        if(S.needs.seating==='banquet')advice.arrangement='spacious';
      }
      const best=LayoutReview.improve(update,advice,S.prices,S.settings,brief);
      if(best.changes.length){
        Object.assign(update,best.update);Object.assign(S,update);renderPlan();render3D(false,null,true);
      }
      const finalChecks=best.audit.checks.slice();
      const finalIssues=best.audit.issues.slice();
      // 视觉审查指出了未解决缺陷且本轮未能改掉时，绝不允许判 0 待改进通过
      const unresolvedVisual=visual&&visualDefects.length>0&&best.changes.length===0;
      if(unresolvedVisual){
        finalChecks.push({label:'视觉构图复核',ok:false,detail:visualDefects.join('；')});
        finalIssues.push('视觉构图复核：'+visualDefects.join('；'));
      }
      const fixed=before.issues.filter(v=>!finalIssues.includes(v));
      const obs=Reference.clean(advice.observation);
      const statusText=finalIssues.length===0&&(best.changes.length===0||!visualDefects.length)?'已清零':best.changes.length?'已按审查修改待复验':'未能消项';
      const detail=`第 ${round} 轮${visual?'看图':'点位'}审查：${before.issues.length+(visualDefects.length&&!before.issues.length?visualDefects.length:0)} → ${finalIssues.length} 项待改进（${statusText}）。${obs} ${best.changes.length?'已改：'+best.changes.slice(0,4).join('，'):(finalIssues.length?'无有效改法':'已达标')}`;
      log.push({round,visual,observation:obs,detail,changes:best.changes,fixed,checks:finalChecks,remaining:finalIssues.length});last=detail;
      check.update(detail);check.end(finalIssues.length===0||finalIssues.length<before.issues.length||best.changes.length>0);
      // 只有当硬校验与视觉缺陷均清零，且本轮无需再复验改动时才提前结束
      if(finalIssues.length===0&&visualDefects.length===0&&best.changes.length===0)break;
      if(finalIssues.length===0&&visualDefects.length===0&&round>=2&&!advice.moves?.length)break;
    }
    S.plan.reviews=log;
    const remaining=log.at(-1).checks.filter(c=>!c.ok).map(c=>c.label);
    S.plan.reviewPassed=remaining.length===0;
    if(remaining.length)S.plan.warnings.push('审查未通过（失败）：'+remaining.join('、'));
    renderChecks();renderNeedsForm();
  }
  async function buildPlan(update,trace,demo,incremental,brief){
    const layout=trace.task('自动布置');
    const sameVenue=!!(viewer&&previous?.plan&&previous.plan.venue?.id===update.venue?.id&&previous.plan.venue?.W===update.venue?.W&&previous.plan.venue?.D===update.venue?.D);
    Object.assign(S,update,{shots:[],selected:null});S.needsText=$('#needsText').value=S.needs.rawNeeds||S.needs.title;
    fillVenueForm();renderNeedsForm();renderPlan();mark('plan');
    layout.update(`${S.plan.items.filter(i=>!i.hidden).length} 个点位 · ${S.plan.seats} 席`);layout.end();
    $('#previewBar b').textContent=S.needs.title;$('#demoStatus').hidden=true;
    // 新方案保留分步 3D 搭建与镜头跟随巡航；同方案增量微调仅原地更新变化部件，不重播搭建也不闪烁
    await render3D(!incremental,incremental?null:trace,incremental);
    trace.signal.throwIfAborted();
    if(!viewer)throw Error('当前设备无法创建 3D 现场。');
    // 每次建场或改动后均必须查看 3D 截图并自审一遍再回复
    await reviewPlan(update,trace,brief,incremental);
    trace.signal.throwIfAborted();
    // 离屏静默生成多视角效果图，全部就绪后再一次性更新效果图列表，不来回切 tab、不清空闪烁
    const images=trace.task('生成效果图');
    const nextRenders=[];
    await viewer.views(image=>{
      nextRenders.push(image);images.update(`${image.title} · ${nextRenders.length} 张`);
    },trace.signal);
    S.renders=nextRenders;
    await renderRenders(true);images.end();mark('render');
    // 静默核价并一次性刷新报价单，不切 tab、不清空重建闪烁
    const prices=trace.task('查价格库');
    const pricesByCode=new Map((demo?window.eventAssets.catalog:S.prices).map(p=>[p.code,p]));
    const verified=[];
    for(const line of update.quote.lines){
      const price=pricesByCode.get(line.code);
      if(!price||price.price!==line.price)throw Error('价格表已变化，请刷新重试。');
      verified.push(price);
    }
    prices.update(`已核对 ${verified.length} 项价格库单价`);prices.end();
    const sum=trace.task('物料与含税报价');
    const byCode=new Map(verified.map(p=>[p.code,p]));S.prices=S.prices.map(p=>byCode.get(p.code)||p);
    recalcQuote();mark('mat');mark('quote');sum.update(`${S.quote.materials.length} 项 · ¥${fmt(S.quote.total)}`);sum.end();
    renderDoc();persist();Studio.ready();
    const changes=incremental?LayoutReview.diff(previous.plan,S.plan):[];
    if(incremental){
      const delta=S.quote.total-previous.quote.total;
      const cost=delta?`报价${delta>0?'增加':'减少'} ¥${fmt(Math.abs(delta))}`:'报价不变';
      const result=changes.length?changes.slice(0,4).join('，')+(changes.length>4?`等 ${changes.length} 处`:''):'点位与造型没有变化';
      update.reply=`${result}。${S.needs.budget!==previous.needs.budget?'预算改为 ¥'+S.needs.budget+'。':''}${cost}，含税 ¥${fmt(S.quote.total)}。`;
    }
    if(S.plan.reviews){
      if(!incremental)update.reply=update.reply.replace(/含税 ¥[\d,.]+/,`含税 ¥${fmt(S.quote.total)}`);
      const lastRound=S.plan.reviews.at(-1);
      const pending=lastRound.checks.filter(c=>!c.ok);
      const seen=lastRound.visual&&lastRound.observation?` 3D 看图复核：${lastRound.observation}`:'';
      update.reply+=seen+(pending.length
        ?` 审查未通过（失败，经 ${S.plan.reviews.length} 轮仍有 ${pending.length} 项待改进：${pending.map(c=>c.label).join('、')}）。`
        :` 审查通过（共 ${S.plan.reviews.length} 轮，待改进项 0）。`);
    }
  }
  async function generate(o) {
    o = o || {};
    busy(true);
    try {
      readVenueBasics();
      Venues.validate(S.venue);
      if (!S.needs || ($('#needsText').value.trim() && $('#needsText').value.trim() !== S.needsText)) { const ok = await parseNeeds(); if (!ok) return; }
      startTimer(!!S.timer.end);
      // ① 布置方案 + 点位图
      const layout=Qingqing.step('自动布置');
      S.plan = o.plan || EL.layout(S.venue, S.needs);
      S.shots=[];
      S.plan.needs.rawNeeds = S.needsText;
      S.selected = null;
      mark('plan');
      Studio.ready();renderPlan();layout?.end();
      const model=Qingqing.step('3D 建模');render3D(true);model?.end();
      // ③ 物料清单 ④ 报价单
      recalcQuote(); mark('mat'); mark('quote');
      // ② 效果图
      const shots=Qingqing.step('出效果图');await renderRenders();mark('render');shots?.end();
      renderDoc();Studio.save();
      const summary=$('.summary-note');
      if(summary){const amount=document.createElement('b');amount.textContent='含税 ¥'+fmt(S.quote.total);summary.append(' ',amount)}
      $$('.tabs>button').forEach(b => { if (!b.querySelector('.dot')) b.insertAdjacentHTML('beforeend', '<span class="dot"></span>'); });
      const w = S.plan.warnings.length ? `，${S.plan.warnings.length} 条提醒在点位图页` : '';
      if(!o.initial)toast(`已生成 ${S.plan.items.filter(i=>!i.hidden).length} 个点位 · ¥${fmt(S.quote.total)}${w}`,3000,'ok');
      persist();
    } finally { busy(false); }
  }

  function syncDerived() {
    const items = S.plan.items, vis = items.filter(i => !i.hidden);
    items.filter(i => i.hidden).forEach(h => {
      if (h.kind === 'skirt') { const st = items.find(i => i.id === (h.refs || [])[0]); if (st) Object.assign(h, { x: st.x, y: st.y, w: st.w, d: st.d, qty: EL.r2(st.w + st.d * 2) }); }
      if (h.kind === 'deskchairs') { const ds = vis.filter(i => i.kind === 'desk'); h.refs = ds.map(i => i.id); h.qtyOverride = ds.reduce((s, d) => s + (d.deskChairs || 2), 0); }
      if (h.kind === 'tenttables') { const ts = vis.filter(i => i.kind === 'tent'); h.refs = ts.map(i => i.id); h.qtyOverride = ts.length; }
      if (h.kind === 'chairsx') { const ts = vis.filter(i => i.kind === 'tableblock'); h.refs = ts.map(i => i.id); h.qtyOverride = ts.reduce((s, t) => s + t.tables.length * 10, 0); }
      if (h.kind === 'seatcard') { h.refs = (h.refs || []).filter(id => items.some(i => i.id === id)); }
    });
    S.plan.items = items.filter(i => !i.hidden || !i.refs || i.refs.length);
    vis.forEach(i => { if (i.kind === 'seatblock') i.qtyOverride = i.chairs.length; });
    S.plan.chairs=vis.flatMap(i=>i.chairs||(i.teams?i.teams.flatMap(t=>t.seats||[]):[]));
    S.plan.seats=vis.reduce((sum,it)=>sum+(it.chairs?.length||0)+10*(it.tables?.length||0)+6*(it.teams?.length||0)+(it.kind==='singleDesk'?1:it.kind==='roundTable'?10:0),0);
    S.plan.checks = EL.checkPlan(S.plan);
  }
  function recalcQuote() {
    S.quote = EL.quote(S.plan, S.prices, S.settings);
    try { const N = window.Nzh && (window.Nzh.cn || window.Nzh); const norm = s => String(s).replace(/^人民币/, '').replace(/整$/, ''); S.quote.upperCheck = N ? norm(N.toMoney((S.quote.total / 100).toFixed(2))) === norm(S.quote.upper) : null; } catch (e) { S.quote.upperCheck = null; }
    renderMaterials(); renderQuote(); renderKpis();
  }
  function renderKpis() {
    if (!S.plan || !S.quote) { $('#kpis').innerHTML = ''; return; }
    const p = S.plan, vis = p.items.filter(i => !i.hidden), st = p.items.find(i => i.kind === 'standing');
    const cap = p.needs.seating === 'standing' ? `${st ? (st.capacity || Math.floor(st.w * st.d * 2)) : 0} 人站立` : `${p.seats} 座`;
    $('#kpis').innerHTML = `<div class="kpi"><small>场地</small><b>${p.venue.W}×${p.venue.D} m</b></div><div class="kpi"><small>点位</small><b>${vis.length} 个</b></div><div class="kpi"><small>容量</small><b>${cap}</b></div><div class="kpi"><small>含税报价</small><b id="kpiTotal"></b></div>`;
    countUp($('#kpiTotal'),S.quote.total,'¥');
    Shell.count($('#kpis .kpi:nth-child(3) b'),cap);
    $('#projName').textContent = `${p.needs.title || '未命名活动'} · ${(p.venue.name || '').replace(/（.*$/, '')}`;
  }
  let editTimer = 0;
  function afterEdit(light) {
    syncDerived();
    renderPlan(); renderChecks();
    clearTimeout(editTimer);
    editTimer = setTimeout(async () => { recalcQuote(); render3D(false,null,true); await renderRenders(); renderDoc(); persist(); }, light ? 350 : 60);
  }

  /* ---------- 点位图（可拖拽编辑，含单张小桌/圆桌独立拖拽编辑） ---------- */
  function renderPlan() {
    if (!S.plan) return;
    const svg = ELD.planSVG(S.plan, { selected: S.selected, selectedSub: S.selectedSub, underlay: S.underlay && S.underlay.src, underlayOpacity: S.underlayOpacity });
    $('#planBox').innerHTML = svg;
    renderChecks(); renderInspectPlan(); bindDrag();
  }
  function recomputeBlockBounds(it) {
    const list = it.kind === 'seatblock' ? (it.chairs || []) : it.kind === 'tableblock' ? (it.tables || []) : it.kind === 'teamblock' ? (it.teams || []) : [];
    if (!list.length) return;
    const x0 = Math.min(...list.map(c => c.x)), x1 = Math.max(...list.map(c => c.x + c.w));
    const y0 = Math.min(...list.map(c => c.y)), y1 = Math.max(...list.map(c => c.y + c.d));
    it.x = EL.r2(x0); it.y = EL.r2(y0); it.w = EL.r2(x1 - x0); it.d = EL.r2(y1 - y0);
  }
  function renderChecks() {
    if (!S.plan) return;
    $('#checksBox').innerHTML = S.plan.checks.map(c => `<span class="${c.ok ? '' : 'bad'}">${IC(c.ok ? 'check' : 'x', 13)}${esc(c.name)}${c.detail ? '：' + esc(c.detail) : ''}</span>`).join('') +
      S.plan.warnings.map(w => `<span class="warn">${IC('triangle-alert', 13)}${esc(w)}</span>`).join('') +
      `<span class="info">${IC('users', 13)}座位/容量：${S.plan.needs.seating === 'standing' ? '站立区约 ' + Math.floor(((S.plan.items.find(i => i.kind === 'standing') || {}).w || 0) * ((S.plan.items.find(i => i.kind === 'standing') || {}).d || 0) * 2) + ' 人 / 预计 ' + S.plan.needs.guests + ' 人' : S.plan.seats + ' / ' + S.plan.needs.guests + ' 座'}</span>`;
  }
  function bindDrag() {
    const svg = $('#planBox svg'); if (!svg) return;
    const s = +svg.dataset.s;
    let drag = null;
    const toSvg = e => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); };
    // 单张小桌 / 单个圆桌 / 单个协作桌独立点选与拖拽
    svg.querySelectorAll('g.sub-pt').forEach(subG => {
      subG.addEventListener('pointerdown', e => {
        e.preventDefault(); e.stopPropagation();
        const parentId = subG.dataset.parent, sub = subG.dataset.sub, idx = +subG.dataset.idx;
        const it = S.plan.items.find(i => i.id === parentId); if (!it) return;
        subG.setPointerCapture(e.pointerId);
        drag = { g: subG, it, sub, idx, p0: toSvg(e), moved: false, isSub: true };
        $('#planBox').classList.add('dragging');
      });
      subG.addEventListener('pointermove', e => {
        if (!drag || !drag.isSub || drag.g !== subG) return;
        const p = toSvg(e), dx = p.x - drag.p0.x, dy = p.y - drag.p0.y;
        if (Math.hypot(dx, dy) > 2) drag.moved = true;
        subG.setAttribute('transform', `translate(${dx},${dy})`);
      });
      subG.addEventListener('pointerup', e => {
        if (!drag || !drag.isSub || drag.g !== subG) return;
        const p = toSvg(e), dx = Math.round(((p.x - drag.p0.x) / s) * 20) / 20, dy = Math.round(((p.y - drag.p0.y) / s) * 20) / 20;
        const { it, sub, idx, moved } = drag;
        $('#planBox').classList.remove('dragging');
        drag = null;
        if (moved && (dx || dy)) {
          const arr = sub === 'chair' ? it.chairs : sub === 'table' ? it.tables : it.teams;
          const u = arr?.[idx];
          if (u) {
            u.x = EL.r2(u.x + dx); u.y = EL.r2(u.y + dy);
            if (sub === 'team' && u.seats) u.seats.forEach(c => { c.x = EL.r2(c.x + dx); c.y = EL.r2(c.y + dy); });
            recomputeBlockBounds(it);
          }
        }
        S.selected = it.id; S.selectedSub = { parentId: it.id, sub, idx };
        if (viewer) viewer.select(it.id);
        renderInspect3D();
        if (moved) afterEdit(true); else renderPlan();
      });
    });
    svg.querySelectorAll('g.pt').forEach(g => {
      g.addEventListener('pointerdown', e => {
        if (e.target.closest('g.sub-pt')) return;
        const id = g.dataset.id, it = S.plan.items.find(i => i.id === id); if (!it) return;
        e.preventDefault(); g.setPointerCapture(e.pointerId);
        drag = { g, it, p0: toSvg(e), moved: false }; g.classList.add('drag');
        $('#planBox').classList.add('dragging');
      });
      g.addEventListener('pointermove', e => {
        if (!drag || drag.isSub || drag.g !== g) return;
        const p = toSvg(e), dx = p.x - drag.p0.x, dy = p.y - drag.p0.y;
        if (Math.hypot(dx, dy) > 2) drag.moved = true;
        g.setAttribute('transform', `translate(${dx},${dy})`);
      });
      g.addEventListener('pointerup', e => {
        if (!drag || drag.isSub || drag.g !== g) return;
        const p = toSvg(e), dx = (p.x - drag.p0.x) / s, dy = (p.y - drag.p0.y) / s, it = drag.it;
        $('#planBox').classList.remove('dragging');
        const moved = drag.moved; drag = null;
        if (moved) { moveItem(it, Math.round(dx * 20) / 20, Math.round(dy * 20) / 20); }
        S.selectedSub = null;
        selectItem(it.id);
        if (moved) afterEdit(true); else renderPlan();
      });
    });
    svg.addEventListener('pointerdown', e => { if (!e.target.closest('g.pt')) { S.selectedSub = null; selectItem(null); renderPlan(); } });
  }
  function moveItem(it, dx, dy) {
    if (!dx && !dy) return;
    const followers = S.plan.items.filter(o => o !== it && !o.hidden && (
      (it.kind === 'stage' && ['lectern', 'steps', 'flowers'].includes(o.kind) && EL.overlap(o, it, 1.0)) ||
      (it.kind === 'backdrop' && o.kind === 'led' && EL.overlap(o, it, 0.3))));
    [it].concat(followers).forEach(o => {
      o.x = EL.r2(o.x + dx); o.y = EL.r2(o.y + dy);
      (o.chairs || []).forEach(c => { c.x = EL.r2(c.x + dx); c.y = EL.r2(c.y + dy); });
      (o.tables || []).forEach(c => { c.x = EL.r2(c.x + dx); c.y = EL.r2(c.y + dy); });
      (o.teams || []).forEach(t => { t.x = EL.r2(t.x + dx); t.y = EL.r2(t.y + dy); (t.seats || []).forEach(c => { c.x = EL.r2(c.x + dx); c.y = EL.r2(c.y + dy); }); });
    });
  }
  function selectItem(id) { S.selected = id; if (!id) S.selectedSub = null; if (viewer) viewer.select(id); renderInspect3D(); renderInspectPlan(); }
  const KIND_NAME = {
    stage: '主舞台', backdrop: '背景板', kvpanel: 'KV 立面', led: 'LED 大屏', steps: '舞台台阶', lectern: '演讲台', flowers: '舞台花艺',
    truss: '灯光桁架', speaker: '补声音箱', seatblock: '座椅区', tableblock: '宴会圆桌区', teamblock: '协作桌区', carpet: '地毯',
    standing: '站立观演区', console: '导控台', signin: '签到台', photowall: '打卡墙', desk: '洽谈长桌', tea: '茶歇台',
    rollup: '易拉宝', guide: '导视牌', plant: '绿植', arch: '桁架拱门', tent: '市集帐篷',
    singleDesk: '单人课桌椅', roundTable: '宴会圆桌(10座)',
    weddingArch: '花艺拱门', flowerWall: '合影花墙', runway: '仪式 T 台', dessert: '甜品台', champagne: '香槟塔',
    balloons: '气球装置', display: '展台', shelf: '展架', screen: '展示屏', partition: '隔断展墙',
    sofa: '休闲沙发', coffeeTable: '交流茶几', barCounter: '吧台冷餐台', podium: '启动签约台', photoBooth: '主题拍照框',
    lightingTruss: '龙门灯光架', awardWall: '签名荣誉墙', registrationKiosk: '自助签到机', flagStand: '迎宾道旗',
    spotlight: '氛围灯柱', tree: '景观装饰树', chargingStation: '补给充电站', box: '定制造型', cylinder: '圆形展台', rug: '区域地毯'
  };
  const SWATCHES = ['#00a58b', '#1f5f54', '#2c5282', '#d97706', '#c0392b', '#b85d79', '#5b6a67', '#f4efe4'];
  function itemInfo(it) {
    const price=S.prices.find(p=>p.code===it.price);
    return `<h4><span class="idtag">${esc(it.id)}</span>${esc(it.name)}</h4><svg viewBox="0 0 260 68" class="locator" aria-label="物料位置"><rect x="1" y="1" width="258" height="66" fill="#f5f8f7" stroke="#d4ddda"/><rect x="${it.x/S.venue.W*258}" y="${it.y/S.venue.D*66}" width="${Math.max(4,it.w/S.venue.W*258)}" height="${Math.max(4,it.d/S.venue.D*66)}" fill="#00a58b"/></svg><div class="kv"><div>位置</div><div>X ${mm(it.x)} · Y ${mm(it.y)} mm</div><div>尺寸</div><div>${esc(EL.sizeText(it))}</div><div>材质</div><div>${esc(price?.material||it.note||'场地现有')}</div><div>单价</div><div>${price?'¥'+fmt(Math.round(price.price*100))+'/'+esc(price.unit):'不单独计费'}</div><div>数量</div><div>${price?EL.qtyFor(it,price):1}</div></div>`;
  }
  function bindItemQuickEdits(box, it, block) {
    box.querySelectorAll('[data-e]').forEach(el => el.addEventListener('change', () => {
      const f = el.dataset.e;
      if (f === 'x' || f === 'y') { const nv = Math.round((+el.value || 0) * 100) / 100; moveItem(it, f === 'x' ? nv - it.x : 0, f === 'y' ? nv - it.y : 0); }
      else if (['w', 'd', 'h'].includes(f)) it[f] = Math.max(0.05, Math.round((+el.value || 0) * 100) / 100);
      else it[f] = el.value;
      afterEdit();
    }));
    box.querySelectorAll('[data-color]').forEach(b => b.onclick = () => { it.color = b.dataset.color; afterEdit(); });
    const rot = box.querySelector('[data-act="rot90"]'); if (rot) rot.onclick = () => { if (block) return toast('座椅区/站立区不能旋转'); const cx = it.x + it.w / 2, cy = it.y + it.d / 2; [it.w, it.d] = [it.d, it.w]; it.x = EL.r2(cx - it.w / 2); it.y = EL.r2(cy - it.d / 2); if (it.facing) it.facing = { S: 'W', W: 'N', N: 'E', E: 'S' }[it.facing]; afterEdit(); };
    const dup = box.querySelector('[data-act="dup"]'); if (dup) dup.onclick = () => { if (block) return toast('座椅区请用下方重排或点单张小桌复制'); const c = deep(it); c.id = nextId(it.zone); c.x = EL.r2(it.x + 0.6); c.y = EL.r2(it.y + 0.6); S.plan.items.push(c); selectItem(c.id); afterEdit(); };
    const del = box.querySelector('[data-act="del"]'); if (del) del.onclick = () => { S.plan.items = S.plan.items.filter(i => i !== it && !(it.kind === 'backdrop' && i.kind === 'led' && EL.overlap(i, it, 0.3))); S.plan.items.forEach(h => { if (h.refs) h.refs = h.refs.filter(r => r !== it.id); }); selectItem(null); afterEdit(); };
  }
  function renderInspect3D() {
    const box = $('#inspect3d'); if (!S.plan || !S.selected) { box.hidden = true; return; }
    const it = S.plan.items.find(i => i.id === S.selected); if (!it) { box.hidden = true; return; }
    const block = ['seatblock', 'tableblock', 'teamblock', 'standing'].includes(it.kind);
    box.hidden = false;
    box.innerHTML = itemInfo(it) +
      `<div class="inspect-zone-grid"><label>X (m)<input data-e="x" type="number" step="0.1" value="${it.x}"></label><label>Y (m)<input data-e="y" type="number" step="0.1" value="${it.y}"></label>${block ? '' : `<label>宽 W (m)<input data-e="w" type="number" step="0.1" value="${it.w}"></label><label>深 D (m)<input data-e="d" type="number" step="0.1" value="${it.d}"></label>`}</div>` +
      (block ? '' : `<div class="color-swatches">${SWATCHES.map(c => `<button type="button" class="color-dot${it.color === c ? ' on' : ''}" data-color="${c}" style="background:${c}" title="配色 ${c}"></button>`).join('')}</div>`) +
      `<div class="acts"><button class="btn btn-sm btn-secondary" id="goPlan">${IC('map-pin', 14)}点位图细调</button>${block ? '' : `<button class="btn btn-sm btn-secondary" data-act="rot90">${IC('rotate-cw', 13)}90°</button><button class="btn btn-sm btn-secondary" data-act="dup">${IC('copy', 13)}复制</button><button class="btn btn-sm btn-danger-text" data-act="del">${IC('trash-2', 13)}删</button>`}<button class="btn btn-sm btn-text" id="closeIns">关闭</button></div>`;
    $('#closeIns').onclick = () => selectItem(null);
    $('#goPlan').onclick = () => showTab('tplan');
    bindItemQuickEdits(box, it, block);
  }
  function renderInspectPlan() {
    const box = $('#inspectPlan');
    box.hidden=!S.plan||!S.selected;if(box.hidden){box.replaceChildren();return;}
    const it = S.plan.items.find(i => i.id === S.selected); if (!it) return;
    // 1. 单个小桌子 / 单个圆桌 / 单个协作桌独立编辑面板
    if (S.selectedSub && S.selectedSub.parentId === it.id) {
      const { sub, idx } = S.selectedSub;
      const arr = sub === 'chair' ? it.chairs : sub === 'table' ? it.tables : it.teams;
      const u = arr?.[idx];
      if (u) {
        const label = sub === 'chair' ? (S.plan.needs.seating === 'classroom' ? `单人课桌 #${idx + 1}` : `单个座椅 #${idx + 1}`) : sub === 'table' ? `宴会圆桌 #${idx + 1}（10 座）` : `协作桌 #${idx + 1}（6 座）`;
        box.innerHTML = `<button id="closePlan" class="btn btn-text">关闭</button><h4><span class="idtag">${esc(it.id)}</span>${label}</h4>
          <div class="form2">
            <label>X（m）<input data-su="x" type="number" step="0.05" value="${u.x}"></label>
            <label>Y（m）<input data-su="y" type="number" step="0.05" value="${u.y}"></label>
            ${sub === 'chair' && S.plan.needs.seating === 'classroom' ? `<label>桌宽（m）<input data-su="deskW" type="number" step="0.05" min="0.5" max="2.4" value="${u.deskW || 0.78}"></label><label>桌深（m）<input data-su="deskD" type="number" step="0.05" min="0.35" max="1.2" value="${u.deskD || 0.48}"></label>` : `<label>宽 W（m）<input data-su="w" type="number" step="0.05" value="${u.w}"></label><label>深 D（m）<input data-su="d" type="number" step="0.05" value="${u.d}"></label>`}
          </div>
          <div class="acts">
            <button class="btn btn-sm btn-secondary" id="dupSub">${IC('copy', 14)}复制一张</button>
            <button class="btn btn-sm btn-danger-text" id="delSub">${IC('trash-2', 14)}删除这张</button>
            <button class="btn btn-sm btn-text" id="backZone">选中整区</button>
          </div>`;
        $('#closePlan').onclick = () => { S.selectedSub = null; selectItem(null); renderPlan(); };
        $('#backZone').onclick = () => { S.selectedSub = null; renderPlan(); };
        box.querySelectorAll('[data-su]').forEach(el => el.addEventListener('change', () => {
          const f = el.dataset.su, nv = Math.max(0.05, Math.round((+el.value || 0) * 100) / 100);
          if (sub === 'team' && (f === 'x' || f === 'y')) {
            const dx = f === 'x' ? nv - u.x : 0, dy = f === 'y' ? nv - u.y : 0;
            u.x = EL.r2(u.x + dx); u.y = EL.r2(u.y + dy);
            (u.seats || []).forEach(c => { c.x = EL.r2(c.x + dx); c.y = EL.r2(c.y + dy); });
          } else u[f] = nv;
          recomputeBlockBounds(it); afterEdit();
        }));
        $('#dupSub').onclick = () => {
          const c = deep(u); c.x = EL.r2(c.x + (sub === 'table' ? 2.4 : 0.9)); c.y = EL.r2(c.y);
          if (sub === 'team' && c.seats) c.seats.forEach(s0 => { s0.x = EL.r2(s0.x + 0.9); });
          arr.push(c); S.selectedSub = { parentId: it.id, sub, idx: arr.length - 1 };
          recomputeBlockBounds(it); afterEdit(); toast('已复制一张，可直接拖动调位');
        };
        $('#delSub').onclick = () => {
          arr.splice(idx, 1); S.selectedSub = null;
          if (!arr.length) { S.plan.items = S.plan.items.filter(i => i !== it); selectItem(null); }
          else recomputeBlockBounds(it);
          afterEdit(); toast('已删除该单张桌椅');
        };
        return;
      }
    }
    const block = ['seatblock', 'tableblock', 'teamblock', 'standing'].includes(it.kind);
    const n = S.needs || S.plan.needs;
    box.innerHTML = `<button id="closePlan" class="btn btn-text">关闭</button>`+itemInfo(it) + `<div class="divider"></div>
      <div class="form2"><label class="span2">名称<input data-e="name" value="${esc(it.name)}"></label><label>X（m）<input data-e="x" type="number" step="0.05" value="${it.x}"></label><label>Y（m）<input data-e="y" type="number" step="0.05" value="${it.y}"></label>
      ${block ? '' : `<label>长 W（m）<input data-e="w" type="number" step="0.05" value="${it.w}"></label><label>宽 D（m）<input data-e="d" type="number" step="0.05" value="${it.d}"></label><label>高 H（m）<input data-e="h" type="number" step="0.05" value="${it.h}"></label>`}
      ${it.facing ? `<label>朝向<select data-e="facing">${['S:朝下（观众）', 'N:朝上', 'E:朝右', 'W:朝左'].map(o => { const [a, b] = o.split(':'); return `<option value="${a}" ${it.facing === a ? 'selected' : ''}>${b}</option>`; }).join('')}</select></label>` : ''}</div>` +
      (block ? `<div class="divider"></div><div class="inspect-zone-grid">
        <label>观众形式<select id="zSeating">${[['classroom','一人一桌'],['team','6人协作桌'],['theater','剧院式'],['banquet','宴会圆桌'],['standing','站立']].map(([k,v])=>`<option value="${k}" ${n.seating===k?'selected':''}>${v}</option>`).join('')}</select></label>
        <label>人数<input id="zGuests" type="number" min="1" max="2000" value="${n.guests || 100}"></label>
        <label>排距 (m)<input id="zRowPitch" type="number" step="0.05" min="0.85" max="7" placeholder="自动" value="${n.rowPitch || ''}"></label>
        <label>列距 (m)<input id="zColPitch" type="number" step="0.05" min="0.55" max="6" placeholder="自动" value="${n.colPitch || ''}"></label>
        <label>主通道 (m)<input id="zAisle" type="number" step="0.1" min="1.2" max="5" value="${n.aisle || 1.6}"></label>
        <label>铺排方式<select id="zSpread">${[['','自动'],['compact','紧凑'],['balanced','均衡'],['spacious','疏朗'],['full','铺满全场']].map(([k,v])=>`<option value="${k}" ${(n.spread||'')===k?'selected':''}>${v}</option>`).join('')}</select></label>
      </div><div class="acts"><button class="btn btn-sm btn-outline" id="applyZone">应用并重排座位</button><button class="btn btn-sm btn-secondary" id="addOneUnit">+ 单加一张桌</button></div>` : `<div class="color-swatches">${SWATCHES.map(c => `<button type="button" class="color-dot${it.color === c ? ' on' : ''}" data-color="${c}" style="background:${c}" title="配色 ${c}"></button>`).join('')}</div>`) +
      `<div class="acts"><button class="btn btn-sm btn-secondary" data-act="rot90">${IC('rotate-cw', 14)}旋转 90°</button><button class="btn btn-sm btn-secondary" data-act="dup">${IC('copy', 14)}复制</button><button class="btn btn-sm btn-danger-text" data-act="del">${IC('trash-2', 14)}删除</button></div>`;
    $('#closePlan').onclick=()=>{selectItem(null);renderPlan()};
    bindItemQuickEdits(box, it, block);
    if (block) {
      $('#applyZone').onclick = () => {
        S.needs.seating = $('#zSeating').value;
        S.needs.guests = Math.max(1, Math.round(+$('#zGuests').value || 100));
        const rp = +$('#zRowPitch').value, cp = +$('#zColPitch').value;
        if (rp > 0) S.needs.rowPitch = rp; else delete S.needs.rowPitch;
        if (cp > 0) S.needs.colPitch = cp; else delete S.needs.colPitch;
        S.needs.aisle = Math.max(1.2, Math.min(5, +$('#zAisle').value || 1.6));
        const sp = $('#zSpread').value;
        if (sp) S.needs.spread = sp; else delete S.needs.spread;
        S.plan = EL.layout(S.venue, S.needs); S.plan.venue = S.venue;
        S.selected = null; S.selectedSub = null;
        renderNeedsForm(); afterEdit(); toast('已按新参数重排座位区', 2500, 'ok');
      };
      $('#addOneUnit').onclick = () => addItem(it.kind === 'tableblock' ? 'roundTable' : 'singleDesk');
    }
  }
  function nextId(zone) { const ns = S.plan.items.filter(i => i.id[0] === zone && !i.hidden).map(i => +i.id.slice(1)); return zone + String((ns.length ? Math.max(...ns) : 0) + 1).padStart(2, '0'); }
  const ADD_GROUPS = [
    ['桌椅与座席', {
      singleDesk: { zone: 'B', kind: 'singleDesk', name: '单人课桌椅', price: 'F03', w: 0.85, d: 1.05, h: 0.75, facing: 'S' },
      roundTable: { zone: 'B', kind: 'roundTable', name: '宴会圆桌（10座）', price: 'F04', w: 1.8, d: 1.8, h: 0.75 },
      desk: { zone: 'F', kind: 'desk', name: '洽谈长桌', label: '洽谈', price: 'F03', w: 1.8, d: 0.6, h: 0.75, facing: 'S', deskChairs: 2 },
      sofa: { zone: 'G', kind: 'sofa', name: '休闲沙发', w: 2, d: 0.85, h: 0.82, facing: 'S' },
      coffeeTable: { zone: 'G', kind: 'coffeeTable', name: '交流茶几', w: 1.1, d: 1.1, h: 0.55 }
    }],
    ['舞台与仪式', {
      stage: { zone: 'A', kind: 'stage', name: '主舞台', price: 'S01', w: 8, d: 3.5, h: 0.6, facing: 'S' },
      backdrop: { zone: 'A', kind: 'backdrop', name: '主背景板', price: 'B01', w: 8, d: 0.4, h: 4, facing: 'S' },
      led: { zone: 'A', kind: 'led', name: 'LED 大屏', price: 'B02', w: 6, d: 0.3, h: 3.4, facing: 'S' },
      kvpanel: { zone: 'A', kind: 'kvpanel', name: 'KV 立面', price: 'B01', w: 2, d: 0.6, h: 3, facing: 'S' },
      lectern: { zone: 'A', kind: 'lectern', name: '演讲台', price: 'F02', w: 0.8, d: 0.6, h: 1.15, facing: 'S' },
      podium: { zone: 'A', kind: 'podium', name: '启动签约台', price: 'F02', w: 2.4, d: 0.75, h: 1.05, facing: 'S' },
      runway: { zone: 'A', kind: 'runway', name: '仪式 T 台', price: 'S01', w: 2.2, d: 8, h: 0.35, facing: 'S' },
      weddingArch: { zone: 'D', kind: 'weddingArch', name: '花艺拱门', w: 3.6, d: 0.8, h: 3.2, facing: 'S', flat: true },
      arch: { zone: 'C', kind: 'arch', name: '桁架拱门', price: 'C03', w: 6, d: 0.6, h: 4, facing: 'S', flat: true }
    }],
    ['签到与导视', {
      signin: { zone: 'C', kind: 'signin', name: '签到台', price: 'C01', w: 3, d: 0.6, h: 1.05, facing: 'S' },
      registrationKiosk: { zone: 'C', kind: 'registrationKiosk', name: '自助签到机', price: 'G02', w: 0.65, d: 0.55, h: 1.65, facing: 'S' },
      photowall: { zone: 'D', kind: 'photowall', name: '拍照打卡墙', price: 'C02', w: 4, d: 0.4, h: 2.5, facing: 'S' },
      photoBooth: { zone: 'D', kind: 'photoBooth', name: '主题拍照框', price: 'C02', w: 3.2, d: 0.8, h: 2.6, facing: 'S' },
      awardWall: { zone: 'D', kind: 'awardWall', name: '签名荣誉墙', price: 'C02', w: 4.5, d: 0.45, h: 2.6, facing: 'S' },
      rollup: { zone: 'E', kind: 'rollup', name: '易拉宝', price: 'G01', w: 0.8, d: 0.4, h: 2, facing: 'S' },
      guide: { zone: 'E', kind: 'guide', name: '导视牌', price: 'G02', w: 0.6, d: 0.4, h: 1.6, facing: 'S' },
      flagStand: { zone: 'E', kind: 'flagStand', name: '迎宾道旗', price: 'G01', w: 0.7, d: 0.45, h: 2.6, facing: 'S' }
    }],
    ['展陈与摊位', {
      tent: { zone: 'F', kind: 'tent', name: '市集帐篷', price: 'F05', w: 3, d: 3, h: 2.6, facing: 'S' },
      display: { zone: 'F', kind: 'display', name: '产品展台', w: 1.5, d: 1, h: 0.95, facing: 'S' },
      shelf: { zone: 'F', kind: 'shelf', name: '资料展架', w: 1.8, d: 0.5, h: 2, facing: 'S' },
      screen: { zone: 'D', kind: 'screen', name: '独立展示屏', price: 'B02', w: 3, d: 0.4, h: 2, facing: 'S' },
      partition: { zone: 'F', kind: 'partition', name: '隔断展墙', price: 'B01', w: 3, d: 0.3, h: 2.4, facing: 'S' },
      cylinder: { zone: 'D', kind: 'cylinder', name: '圆形展台', w: 1, d: 1, h: 0.9 },
      box: { zone: 'D', kind: 'box', name: '定制立方体', w: 1.2, d: 1.2, h: 1.2 }
    }],
    ['餐饮与补给', {
      tea: { zone: 'G', kind: 'tea', name: '茶歇台', price: 'T01', w: 3.6, d: 0.6, h: 0.75, facing: 'S', extraPrice: [{ code: 'F03', qty: 2 }] },
      barCounter: { zone: 'G', kind: 'barCounter', name: '吧台冷餐台', price: 'T01', w: 2.6, d: 0.75, h: 1.05, facing: 'S' },
      dessert: { zone: 'G', kind: 'dessert', name: '甜品台', price: 'F03', w: 1.8, d: 0.75, h: 0.8, facing: 'S' },
      champagne: { zone: 'D', kind: 'champagne', name: '香槟塔', w: 1.2, d: 1.2, h: 1.65 },
      chargingStation: { zone: 'G', kind: 'chargingStation', name: '补给充电站', price: 'F03', w: 1.6, d: 0.65, h: 1.45, facing: 'S' }
    }],
    ['装饰与设备', {
      flowerWall: { zone: 'D', kind: 'flowerWall', name: '合影花墙', w: 4, d: 0.45, h: 2.6, facing: 'S' },
      balloons: { zone: 'D', kind: 'balloons', name: '气球装置', w: 1.8, d: 1, h: 2.4 },
      plant: { zone: 'G', kind: 'plant', name: '绿植', price: 'P03', w: 0.75, d: 0.75, h: 1.4 },
      tree: { zone: 'G', kind: 'tree', name: '景观装饰树', price: 'P03', w: 1.4, d: 1.4, h: 2.8 },
      rug: { zone: 'B', kind: 'rug', name: '区域地毯', price: 'P01', w: 3, d: 2, h: 0.01, flat: true },
      lightingTruss: { zone: 'A', kind: 'lightingTruss', name: '龙门灯光架', price: 'L03', w: 6, d: 0.6, h: 4.2, facing: 'S' },
      spotlight: { zone: 'D', kind: 'spotlight', name: '氛围灯柱', price: 'L03', w: 0.5, d: 0.5, h: 2.1 },
      speaker: { zone: 'A', kind: 'speaker', name: '补声音箱', w: 0.6, d: 0.6, h: 2.2 },
      console: { zone: 'G', kind: 'console', name: '导控台', w: 2.4, d: 1.2, h: 0.75 }
    }]
  ];
  const ADD = Object.assign({}, ...ADD_GROUPS.map(([, items]) => items));
  function addItem(kind) {
    const t = ADD[kind]; if (!t || !S.plan) return;
    const v = S.plan.venue, it = Object.assign(deep(t), { id: nextId(t.zone), z: 0 });
    // 找一个空位：从场地中心向外螺旋搜索
    const solid = S.plan.items.filter(i => !i.hidden && !['carpet', 'standing'].includes(i.kind));
    let best = null;
    for (let r = 0; r < Math.max(v.W, v.D) && !best; r += 0.5) for (let a = 0; a < 360 && !best; a += 20) {
      const x = EL.r2(v.W / 2 + Math.cos(a * Math.PI / 180) * r - it.w / 2), y = EL.r2(v.D / 2 + Math.sin(a * Math.PI / 180) * r - it.d / 2);
      const rect = { x, y, w: it.w, d: it.d };
      if (x < 0.2 || y < 0.2 || x + it.w > v.W - 0.2 || y + it.d > v.D - 0.2) continue;
      if (solid.some(i => EL.overlap(i, rect, 0.3)) || (v.keepClear || []).some(k => EL.overlap(k, rect)) || (v.columns || []).some(c => EL.overlap(c, rect, 0.2))) continue;
      best = rect;
    }
    Object.assign(it, best || { x: v.W / 2, y: v.D / 2 });
    S.plan.items.push(it); selectItem(it.id); afterEdit(); toast(`已添加 ${it.id} ${it.name}，拖到想放的位置`);
  }

  /* ---------- 3D ---------- */
  function render3D(animate,staged,incremental) {
    if (!S.plan) return;
    $('#empty3d').hidden = true;
    if (!viewer) {
      if (!ELT.available()) { $('#empty3d').hidden = false; $('#empty3d').innerHTML = '<h4>这台电脑的浏览器没有开启 WebGL</h4><p>3D 现场无法显示，效果图页的 4 张示意效果图不受影响。</p>'; return; }
      viewer = ELT.create($('#view3d'), { onSelect: id => { S.selected = id; renderInspect3D(); renderInspectPlan(); if ($('#tplan').classList.contains('on')) renderPlan(); }, onHover: id => $('#view3d').classList.toggle('hover', !!id), onState: (k, v) => { const c = $(`[data-state="${k}"]`); if (c) c.checked = v; } });
      if (window.Seat3D) Seat3D.attach(viewer, () => S.plan);
    }
    const assembled=viewer.setPlan(S.plan,{animate,resetCamera:animate&&!incremental,selected:S.selected,staged,incremental});
    $('#pickSeat').hidden=$('#seatBar').hidden;
    if(animate&&!incremental)$('#viewName').textContent='鸟瞰';
    renderInspect3D();
    return assembled;
  }
  async function snapshot3D() {
    if (!viewer) return toast('先生成方案');
    const name = { bird: '3D 鸟瞰', audience: '观众席视角', entrance: '入口视角', stage: '舞台看台下', top: '俯视' }[$('.seg.on') ? $('.seg.on').dataset.view : 'bird'] || '3D 视角';
    const img = await viewer.snapshot({ width: 1920, title: `${S.plan.needs.title} · ${name}（示意图）` });
    S.shots.push({ key: '3d-' + (S.shots.length + 1), title: `3D 现场 · ${name}`, img });
    await renderRenders(true); renderDoc(); mark('render');
    toast('已加入效果图页和方案文档');
  }

  /* ---------- 效果图 ---------- */
  async function renderRenders(keep) {
    if (!S.plan) return;
    if(!keep){
      let next;
      try{next=viewer?await viewer.views():ELD.renderAll(S.plan)}
      catch{next=ELD.renderAll(S.plan);toast('三维截图失败，改用点位示意图。',3000,'err')}
      if(!next)return;
      S.renders=next;
    }
    const all = S.renders.concat(S.shots);
    $('#renderGrid').innerHTML = all.map((r, i) => `<div class="rcard" style="animation-delay:${i * 50}ms"><div class="img">${r.img ? `<img src="${r.img}" alt="${esc(r.title)}">` : r.svg}</div><div class="cap"><span class="tag">示意</span><b title="${esc(r.title)}">${esc(r.title)}</b>${r.svg ? `<button class="btn btn-sm btn-text" data-rsvg="${i}">SVG</button>` : ''}<button class="btn btn-sm btn-text" data-rpng="${i}">${IC('download', 14)}PNG</button>${r.img ? `<button class="btn btn-sm btn-icon" title="移除" data-rdel="${i - S.renders.length}">${IC('trash-2', 14)}</button>` : ''}</div></div>`).join('');
    $$('[data-rsvg]').forEach(b => b.onclick = () => { const r = all[+b.dataset.rsvg]; download(`${slug()}_效果图_${r.title}.svg`, r.svg, 'image/svg+xml'); });
    $$('[data-rpng]').forEach(b => b.onclick = async () => { const r = all[+b.dataset.rpng]; const u = r.img || await svgToPng(r.svg, 2400); download(`${slug()}_效果图_${r.title}.png`, dataURLtoBlob(u)); });
    $$('[data-rdel]').forEach(b=>{if(+b.dataset.rdel<0)b.remove();else b.onclick=()=>{S.shots.splice(+b.dataset.rdel,1);renderRenders(true);renderDoc()}});
  }

  /* ---------- 物料清单 / 报价单 ---------- */
  function renderMaterials() {
    const ms = S.quote.materials;
    $('#matInfo').textContent = `共 ${ms.length} 项物料`;
    $('#matBox').innerHTML = `<table class="t"><tr><th>序号</th><th>物料名称</th><th>规格尺寸(mm)</th><th>材质/工艺</th><th class="num">数量</th><th>单位</th><th>对应点位</th></tr>` +
      ms.map(m => `<tr><td>${m.no}</td><td>${esc(m.name)}</td><td>${esc(m.size)}</td><td>${esc(m.material)}</td><td class="num">${m.qty}</td><td>${esc(m.unit)}</td><td class="idc">${esc(m.pointText)}</td></tr>`).join('') + `</table>`;
  }
  function renderQuote() {
    const q = S.quote;
    $('#rateMgmt').value = +(S.settings.mgmtRate * 100).toFixed(2); $('#rateTax').value = +(S.settings.taxRate * 100).toFixed(2); $('#validDays').value = S.settings.validDays || 15;
    let h = `<table class="t"><tr><th>序号</th><th>类别</th><th>项目</th><th>单位</th><th class="num">数量</th><th class="num">单价</th><th class="num">天数</th><th class="num">金额(元)</th><th>计算依据</th></tr>`;
    h += q.lines.map(l => `<tr><td>${l.no}</td><td>${esc(l.cat)}</td><td>${esc(l.name)}<small class="basis">${esc(l.source)}</small></td><td>${esc(l.unit)}</td><td class="num">${l.qty}</td><td class="num">${fmt(Math.round(l.price * 100))}</td><td class="num">${l.days}</td><td class="num">${fmt(l.amount)}</td><td class="muted">${esc(l.basis)}</td></tr>`).join('');
    const s = q.settings;
    h += `<tr class="sum"><td colspan="7">小计</td><td class="num">${fmt(q.subtotal)}</td><td></td></tr><tr class="sum"><td colspan="7">管理费 ${(s.mgmtRate * 100).toFixed(1)}%</td><td class="num">${fmt(q.mgmt)}</td><td></td></tr><tr class="sum"><td colspan="7">税前合计</td><td class="num">${fmt(q.pretax)}</td><td></td></tr><tr class="sum"><td colspan="7">增值税 ${(s.taxRate * 100).toFixed(1)}%</td><td class="num">${fmt(q.tax)}</td><td></td></tr>`;
    h += `<tr class="total"><td colspan="7">含税总计</td><td class="num">¥${fmt(q.total)}</td><td>人民币${esc(q.upper)}</td></tr></table>`;
    const okN = q.audit.filter(a => a.ok).length;
    const allOk = okN === q.audit.length && q.upperCheck !== false;
    $('#quoteSum').innerHTML = `<div class="s"><small>小计</small><b data-k="subtotal"></b></div><div class="s"><small>管理费 ${(s.mgmtRate * 100).toFixed(1)}%</small><b data-k="mgmt"></b></div><div class="s"><small>增值税 ${(s.taxRate * 100).toFixed(1)}%</small><b data-k="tax"></b></div><div class="s main"><small>含税总计</small><b data-k="total"></b><em title="人民币${esc(q.upper)}">人民币${esc(q.upper)}</em></div>`;
    ['subtotal', 'mgmt', 'tax', 'total'].forEach(k => { const el = $(`#quoteSum [data-k="${k}"]`); el.dataset.v = (renderQuote.last || {})[k] || 0; countUp(el, q[k], '¥'); });
    renderQuote.last = { subtotal: q.subtotal, mgmt: q.mgmt, tax: q.tax, total: q.total };
    h += `<div class="audit ${allOk ? 'ok' : 'bad'}">${IC(allOk ? 'circle-check' : 'circle-alert', 16)}<div>核验 ${okN}/${q.audit.length} 通过 · 大写核对${q.upperCheck == null ? '待检' : q.upperCheck ? '一致' : '不一致'}${q.budget ? (q.overBudget ? ` · <b>超预算 ¥${fmt(q.total - q.budget)}</b>` : ` · 预算余 ¥${fmt(q.budget - q.total)}`) : ''}</div></div>`;
    $('#quoteBox').innerHTML = h;
  }
  async function exportXlsx(which) {
    await loadExcel();
    if (!S.quote) return toast('先生成方案');
    const q = S.quote, wb = XLSX.utils.book_new();
    const head = [[`${S.plan.needs.title} · 布置方案报价单`], [`客户：${S.plan.needs.client || ''}　场地：${S.plan.venue.name}　日期：${S.plan.needs.date || ''}　报价有效期 ${q.settings.validDays || 15} 天`], []];
    const qa = head.concat([['序号', '类别', '项目', '单位', '数量', '单价(元)', '天数', '金额(元)', '计算依据']], q.lines.map(l => [l.no, l.cat, l.name, l.unit, l.qty, l.price, l.days, l.amount / 100, l.basis]),
      [[], ['', '', '小计', '', '', '', '', q.subtotal / 100], ['', '', `管理费 ${(q.settings.mgmtRate * 100).toFixed(1)}%`, '', '', '', '', q.mgmt / 100], ['', '', '税前合计', '', '', '', '', q.pretax / 100], ['', '', `增值税 ${(q.settings.taxRate * 100).toFixed(1)}%`, '', '', '', '', q.tax / 100], ['', '', '含税总计', '', '', '', '', q.total / 100], ['', '', '大写', '人民币' + q.upper], [], ['说明：金额按价格表单价 × 数量 × 天数计算，全部以“分”为单位整数运算；效果图均为示意图。']]);
    const ws1 = XLSX.utils.aoa_to_sheet(qa); ws1['!cols'] = [6, 12, 34, 8, 8, 10, 6, 12, 48].map(w => ({ wch: w }));
    const ws2 = XLSX.utils.aoa_to_sheet([['序号', '物料名称', '规格尺寸(mm)', '材质/工艺', '数量', '单位', '对应点位']].concat(q.materials.map(m => [m.no, m.name, m.size, m.material, m.qty, m.unit, m.pointText]))); ws2['!cols'] = [6, 28, 26, 40, 8, 6, 22].map(w => ({ wch: w }));
    const ws3 = XLSX.utils.aoa_to_sheet([['点位', '分区', '名称', 'X(mm)', 'Y(mm)', '尺寸 长×宽×高(mm)']].concat(ELP.coordTable(S.plan).map(r => [r.id, r.zone, r.name, r.x, r.y, r.size]))); ws3['!cols'] = [8, 12, 28, 10, 10, 32].map(w => ({ wch: w }));
    const ws4 = XLSX.utils.aoa_to_sheet(priceSheetAOA()); ws4['!cols'] = [8, 12, 30, 8, 10, 8, 16, 40].map(w => ({ wch: w }));
    if (which === 'mat') { XLSX.utils.book_append_sheet(wb, ws2, '物料清单'); XLSX.utils.book_append_sheet(wb, ws3, '点位坐标'); XLSX.writeFile(wb, `${slug()}_物料清单.xlsx`); return; }
    XLSX.utils.book_append_sheet(wb, ws1, '报价单'); XLSX.utils.book_append_sheet(wb, ws2, '物料清单'); XLSX.utils.book_append_sheet(wb, ws3, '点位坐标'); XLSX.utils.book_append_sheet(wb, ws4, '价格表');
    XLSX.writeFile(wb, `${slug()}_报价单.xlsx`);
  }
  function matCSV() { const rows = [['序号', '物料名称', '规格尺寸(mm)', '材质/工艺', '数量', '单位', '对应点位']].concat(S.quote.materials.map(m => [m.no, m.name, m.size, m.material, m.qty, m.unit, m.pointText])); return '\ufeff' + rows.map(r => r.map(c => { const s = String(c); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n'); }

  /* ---------- 方案文档 ---------- */
  function docHTML() { return ELP.proposalHTML(S.plan, S.quote, { renders: S.renders.concat(S.shots), planSvg: ELD.planSVG(S.plan, {}), photos: S.photos, timing: timingInfo() }); }
  function renderDoc() { if (!S.plan) return; $('#docFrame').srcdoc = docHTML(); }

  /* ---------- 保存 / 打开 ---------- */
  function persist() {
    try { localStorage.setItem('el.project.v1', JSON.stringify({ venueKey: S.venueKey, venue: S.venue, needsText: $('#needsText').value, needs: S.needs, prices: S.prices, settings: S.settings, plan: S.plan })); } catch (e) { /* 存储满了就算了 */ }
  }
  function projectJSON() { return JSON.stringify({ app: '活动布置方案智能体', version: 1, savedAt: new Date().toISOString(), venueKey: S.venueKey, venue: S.venue, needsText: $('#needsText').value, needs: S.needs, prices: S.prices, settings: S.settings, plan: S.plan, photos: S.photos, underlay: S.underlay, shots: S.shots, timer: S.timer }, null, 1); }
  function loadProject(o) {
    Object.assign(S, { venueKey: o.venueKey || 'blank', venue: o.venue, needs: o.needs, prices: o.prices || S.prices, settings: o.settings || S.settings, plan: o.plan, photos: o.photos || [], underlay: o.underlay || null, shots: o.shots || [], timer: o.timer || S.timer });
    $('#needsText').value = o.needsText || ''; S.needsText = o.needsText || '';
    fillVenueForm(); renderNeedsForm(); renderPrices();
    if (S.plan) { S.plan.venue = S.venue; syncDerived(); renderPlan(); recalcQuote(); render3D(false); renderRenders().then(renderDoc); }
    updateClock();
  }

  /* ---------- 标签页 ---------- */
  function showTab(id) {
    $$('.tabs>button').forEach(b=>{const active=b.dataset.tab===id;b.classList.toggle('on',active);b.setAttribute('aria-selected',String(active));if(active)b.scrollIntoView({block:'nearest',inline:'nearest'})});
    moveInk();
    $$('.tab').forEach(t => t.classList.toggle('on', t.id === id));
    if (id === 't3d' && viewer) { viewer.resume(); viewer.resize(); } else if (viewer) viewer.pause();
    if (id === 'tplan') renderPlan();
  }

  function moveInk() { const b = $('.tabs>button.on'), ink = $('#tabInk'); if (!b || !ink) return; ink.style.width = (b.offsetWidth - 24) + 'px'; ink.style.transform = `translateX(${b.offsetLeft + 12}px)`; }

  /* ---------- 绑定 ---------- */
  function bind() {
    $$('.tabs>button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
    window.addEventListener('resize', moveInk);
    $('#btnOpenNeeds')?.addEventListener('click', () => $('#editNeeds')?.click());
    document.addEventListener('keydown', e => {
      if (e.target.closest('input,textarea,select,[contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if ($('dialog[open]')) return;
      if (e.key === 'Escape' && S.selected) { selectItem(null); if ($('#tplan').classList.contains('on')) renderPlan(); return; }
      if (!$('#t3d').classList.contains('on')) return;
      const v = ['bird', 'audience', 'entrance', 'stage', 'top'][+e.key - 1];
      if (v) { const b = $(`[data-view="${v}"]`); if (b) b.click(); }
    });
    $$('[data-sample]').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.sample; $('#needsText').value = EL.SAMPLE_NEEDS[k]; setPreset(k); startTimer(true); parseNeeds();
    }));
    $('#needsText').addEventListener('input', () => { if ($('#needsText').value.trim()) startTimer(); });
    $('#btnParse').addEventListener('click', parseNeeds);
    $('#btnGenerate').onclick=async()=>{
      try{readVenueBasics();Venues.validate(S.venue);if(!S.needs.title.trim()||S.needs.guests<1)throw Error('请填写活动名和人数');
        Studio.acceptEdits();await generate();
      }catch(e){if($('#needsDrawer').open)$('#drawerError').textContent=e.message;else toast(e.message,3000,'err')}
    };
    // 不再内置一键演示捷径；所有方案均走真实用户输入或需求单流程
    $('#venuePreset').addEventListener('change', e => { setPreset(e.target.value); if (S.plan) toast('场地已换，点“一键出方案”重新布点'); });
    ['#vName', '#vW', '#vD', '#vH', '#vOutdoor'].forEach(s => $(s).addEventListener('change', () => { readVenueBasics(); venueChanged(); }));
    $('#addDoor').onclick = () => { S.venue.doors.push({ id: 'E' + (S.venue.doors.length + 1), wall: 'right', pos: 1, width: 1.5, exit: true, label: '安全出口' }); fillVenueForm(); venueChanged(); };
    $('#addCol').onclick = () => { (S.venue.columns = S.venue.columns || []).push({ x: S.venue.W / 2, y: S.venue.D / 2, w: 0.5, d: 0.5 }); fillVenueForm(); venueChanged(); };
    $('#addClear').onclick = () => { (S.venue.keepClear = S.venue.keepClear || []).push({ x: 0, y: S.venue.D / 2 - 2, w: S.venue.W, d: 4, label: '4m 消防通道' }); fillVenueForm(); venueChanged(); };
    $('#fileUnderlay').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{S.underlay={src:await fileToDataURL(f,2000)};renderPhotos()}catch(err){$('#drawerError').textContent=err.message}};
    $('#ulOpacity').addEventListener('input', e => { S.underlayOpacity = +e.target.value; renderPlan(); });
    $('#ulClear').onclick=()=>{S.underlay=null;renderPhotos();renderPlan()};
    $('#filePhotos').onchange=async e=>{try{for(const f of e.target.files)S.photos.push(await fileToDataURL(f,1400));renderPhotos()}catch(err){$('#drawerError').textContent=err.message}};
    $('#btnPrices').onclick=()=>{renderPrices();Shell.open($('#mPrices'))};
    $('#addPrice').onclick = () => { S.prices.push({ code: 'X' + String(S.prices.length + 1).padStart(2, '0'), cat: '其他', name: '新项目', unit: '个', price: 0, perDay: false, basis: 'count', material: '' }); renderPrices(); };
    $('#dlPrices').onclick = async () => { await loadExcel();const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(priceSheetAOA()), '价格表'); XLSX.writeFile(wb, '价格表.xlsx'); };
    $('#filePrices').addEventListener('change', async e => { const file=e.target.files[0];if(file){await loadExcel();importPrices(file)} e.target.value = ''; });
    $('#resetPrices').onclick = () => { S.prices = deep(EL.DEFAULT_PRICES); renderPrices(); pricesChanged(); };
    // 3D 工具栏
    $$('[data-view]').forEach(b => b.onclick = () => { $$('[data-view]').forEach(x => x.classList.toggle('on', x === b)); if (viewer) viewer.setView(b.dataset.view); });
    $$('[data-state]').forEach(c => c.onchange = () => { if (viewer) viewer.setState(c.dataset.state, c.checked); });
    $('#btnReplay').onclick = () => { if (viewer) viewer.replay(); };
    $('#btnShot').onclick = snapshot3D;
    // 点位图（36 种分类物料库 + 独立平面图工作台入口）
    $('#addKind').innerHTML = '<option value="">+ 添加物料（36种）…</option>' + ADD_GROUPS.map(([groupName, items]) =>
      `<optgroup label="${groupName}">${Object.entries(items).map(([k, v]) => `<option value="${k}">${KIND_NAME[k] || v.name}</option>`).join('')}</optgroup>`
    ).join('');
    $('#addKind').onchange = e => { if (e.target.value) addItem(e.target.value); e.target.value = ''; };
    $('#btnFloorplan')?.addEventListener('click', () => window.TemplateStudio?.open({}));
    $('#btnPreviewFloorplan')?.addEventListener('click', () => window.TemplateStudio?.open({}));
    $('#btnAutoLayout').onclick = () => { if (confirm('按需求重新自动布点？手动调整会被覆盖。')) generate({ noLLM: true }); };
    $('#dlPlanSvg').onclick = () => S.plan && download(`${slug()}_点位图.svg`, ELD.planSVG(S.plan, {}), 'image/svg+xml');
    $('#dlPlanPng').onclick = async () => { if (!S.plan) return; download(`${slug()}_点位图.png`, dataURLtoBlob(await svgToPng(ELD.planSVG(S.plan, {}), 2600))); };
    $('#dlAllRenders').onclick = async () => { const all = S.renders.concat(S.shots); for (const r of all) { const u = r.img || await svgToPng(r.svg, 2400); download(`${slug()}_效果图_${r.title}.png`, dataURLtoBlob(u)); await new Promise(z => setTimeout(z, 300)); } };
    $('#dlMatXlsx').onclick = () => exportXlsx('mat');
    $('#dlMatCsv').onclick = () => S.quote && download(`${slug()}_物料清单.csv`, matCSV(), 'text/csv;charset=utf-8');
    $('#dlQuoteXlsx').onclick = () => exportXlsx('all');
    ['#rateMgmt', '#rateTax', '#validDays'].forEach(s => $(s).addEventListener('change', () => { S.settings.mgmtRate = (+$('#rateMgmt').value || 0) / 100; S.settings.taxRate = (+$('#rateTax').value || 0) / 100; S.settings.validDays = +$('#validDays').value || 15; if (S.plan) { recalcQuote(); renderDoc(); } persist(); }));
    // 文档
    $('#dlDoc').onclick = () => { if (!S.plan) return; const fr = $('#docFrame'); const html = fr.contentDocument && fr.contentDocument.documentElement ? '<!DOCTYPE html>' + fr.contentDocument.documentElement.outerHTML : docHTML(); download(`${slug()}_布置方案.html`, html, 'text/html;charset=utf-8'); };
    $('#btnPrint').onclick = () => { const fr = $('#docFrame'); if (fr.contentWindow) fr.contentWindow.print(); };
    // 项目
    $('#btnSave').onclick = () => download(`${slug()}_项目.json`, projectJSON(), 'application/json');
    $('#fileProject').addEventListener('change', e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { try { loadProject(JSON.parse(r.result)); toast('项目已打开'); } catch (er) { toast('打不开：' + er.message); } }; r.readAsText(f); e.target.value = ''; });
  }

  /* ---------- 启动 ---------- */
  if (window.ICON) ICON.hydrate();
  bind();
  Shell.init(S,buildPlan);
  setPreset('hack'); S.needs=EL.parseNeedsText(EL.SAMPLE_NEEDS.hack); renderNeedsForm();renderPrices();
  updateClock(); renderInspectPlan(); busy(false);
  requestAnimationFrame ? requestAnimationFrame(moveInk) : moveInk();
  window.__app = { S, generate, startBuild, endBuild, parseNeeds, showTab, snapshot3D,loadProject,projectJSON,toast,download,readVenueBasics,setPreset,fillVenueForm,renderNeedsForm,get viewer() { return viewer; } };
  Studio.start();Studio.preview(false);performance.mark('event-ready');
})();
