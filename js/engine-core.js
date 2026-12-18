/* 活动布置方案智能体 · 核心引擎（浏览器与 Node 通用）
 * 负责：价格表、场地预设、需求解析、自动布点、物料清单、报价核算、大写金额。
 * 坐标约定：平面图原点在左上角，x 向右，y 向下，单位米；舞台所在墙为上方（y=0）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EL = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------------- 工具 ---------------- */
  const r2 = v => Math.round(v * 100) / 100;
  const r1 = v => Math.round(v * 10) / 10;
  const mm = v => Math.round(v * 1000);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const snap = (v, s) => Math.round(v / s) * s;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const deep = o => JSON.parse(JSON.stringify(o));
  function overlap(a, b, m) {
    m = m || 0;
    return a.x < b.x + b.w + m && a.x + a.w + m > b.x && a.y < b.y + b.d + m && a.y + a.d + m > b.y;
  }
  const fmtMoney = c => (c < 0 ? '-' : '') + (Math.abs(c) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  /* ---------------- 人民币大写（本系统算法，另用 nzh 开源库交叉核对） ---------------- */
  function rmbUpper(cents) {
    cents = Math.round(cents);
    if (cents === 0) return '零元整';
    const neg = cents < 0; cents = Math.abs(cents);
    const D = '零壹贰叁肆伍陆柒捌玖', U = ['', '拾', '佰', '仟'], BIG = ['', '万', '亿', '万亿'];
    const yuan = Math.floor(cents / 100), jiao = Math.floor(cents / 10) % 10, fen = cents % 10;
    let s = '';
    if (yuan > 0) {
      const ds = String(yuan).split('').map(Number), len = ds.length;
      let zero = false;
      for (let i = 0; i < len; i++) {
        const dg = ds[i], pos = len - 1 - i, u = pos % 4, big = Math.floor(pos / 4);
        if (dg === 0) zero = true;
        else { if (zero) { s += '零'; zero = false; } s += D[dg] + U[u]; }
        if (u === 0 && big > 0) {
          const grp = Math.floor(yuan / Math.pow(10000, big)) % 10000;
          if (grp > 0) { s += BIG[big]; zero = false; }
        }
      }
      s += '元';
    }
    if (jiao === 0 && fen === 0) s += '整';
    else {
      if (jiao > 0) s += D[jiao] + '角';
      else if (yuan > 0) s += '零';
      if (fen > 0) s += D[fen] + '分';
    }
    return (neg ? '负' : '') + s;
  }
  // 把大写金额反解为分，用于“大小写一致”自检
  function parseRmbUpper(s) {
    const D = { 零: 0, 壹: 1, 贰: 2, 叁: 3, 肆: 4, 伍: 5, 陆: 6, 柒: 7, 捌: 8, 玖: 9 };
    const U = { 拾: 10, 佰: 100, 仟: 1000 };
    s = s.replace(/^人民币/, '').replace(/整$/, '');
    let yuanPart = s, rest = '';
    const yi = s.indexOf('元');
    if (yi >= 0) { yuanPart = s.slice(0, yi); rest = s.slice(yi + 1); } else { yuanPart = ''; rest = s; }
    function sec(t) { let total = 0, num = 0; for (const ch of t) { if (ch in D) num = D[ch]; else if (ch in U) { total += (num || 1) * U[ch]; num = 0; } } return total + num; }
    let yuan = 0;
    let t = yuanPart;
    let idx = t.indexOf('亿');
    if (idx >= 0) { yuan += sec(t.slice(0, idx)) * 1e8; t = t.slice(idx + 1); }
    idx = t.indexOf('万');
    if (idx >= 0) { yuan += sec(t.slice(0, idx)) * 1e4; t = t.slice(idx + 1); }
    yuan += sec(t);
    let jiao = 0, fen = 0;
    const mj = rest.match(/([壹贰叁肆伍陆柒捌玖])角/); if (mj) jiao = D[mj[1]];
    const mf = rest.match(/([壹贰叁肆伍陆柒捌玖])分/); if (mf) fen = D[mf[1]];
    return yuan * 100 + jiao * 10 + fen;
  }

  /* ---------------- 示例价格表（可在系统中修改、导入、导出） ---------------- */
  // basis: face=立面面积(长边×高) floor=占地面积(长×宽) count=按个 length=按长度 skirt=舞台裙边(前沿+两侧)
  const DEFAULT_PRICES = [
    { code: 'S01', cat: '舞台搭建', name: '舞台（钢架+木板+地毯面）', unit: '㎡', price: 120, perDay: false, basis: 'floor', material: '镀锌钢架、18mm 多层板台面、灰色展览地毯包面' },
    { code: 'S02', cat: '舞台搭建', name: '舞台台阶', unit: '个', price: 280, perDay: false, basis: 'count', material: '钢木结构、地毯包面、踏步防滑条' },
    { code: 'S03', cat: '舞台搭建', name: '舞台裙边', unit: '米', price: 35, perDay: false, basis: 'skirt', material: '黑色阻燃绒布、魔术贴固定' },
    { code: 'B01', cat: '背景与视觉', name: '主背景板/KV 画面（桁架+喷绘）', unit: '㎡', price: 85, perDay: false, basis: 'face', material: '300×300 镀锌方桁架、防火喷绘布 UV 写真' },
    { code: 'B02', cat: '背景与视觉', name: 'LED 屏租赁（P3.9 室内/户外）', unit: '㎡·天', price: 260, perDay: true, basis: 'face', material: 'P3.9 全彩 LED 模组 500×500mm、含拼装与视频处理器' },
    { code: 'C01', cat: '入口与签到', name: '签到台', unit: '个', price: 650, perDay: false, basis: 'count', material: '木结构烤漆、正面 KV 喷绘、台面亚克力' },
    { code: 'C02', cat: '入口与签到', name: '签到/打卡墙', unit: '㎡', price: 150, perDay: false, basis: 'face', material: '木龙骨+9mm 板、UV 直喷画面、底部配重' },
    { code: 'C03', cat: '入口与签到', name: '桁架拱门', unit: '个', price: 1600, perDay: false, basis: 'count', material: '300×300 桁架、正反喷绘、配重块 4 只' },
    { code: 'G01', cat: '导视物料', name: '易拉宝（80×200cm）', unit: '个', price: 110, perDay: false, basis: 'count', material: '铝合金底座、PP 背胶画面' },
    { code: 'G02', cat: '导视物料', name: '立式导视牌（60×160cm）', unit: '个', price: 180, perDay: false, basis: 'count', material: '铝合金框架、KT 板双面画面' },
    { code: 'G03', cat: '导视物料', name: '座位贴/桌卡', unit: '个', price: 3, perDay: false, basis: 'count', material: '铜版纸覆哑膜' },
    { code: 'F01', cat: '家具租赁', name: '会议椅（含椅套）', unit: '把·天', price: 15, perDay: true, basis: 'count', material: '钢架软包会议椅、白色弹力椅套' },
    { code: 'F02', cat: '家具租赁', name: '演讲台', unit: '个·天', price: 350, perDay: true, basis: 'count', material: '亚克力+木质、正面贴 LOGO' },
    { code: 'F03', cat: '家具租赁', name: '长条桌（含桌布）', unit: '张·天', price: 60, perDay: true, basis: 'count', material: '1.8×0.6m 折叠桌、弹力桌布' },
    { code: 'F04', cat: '家具租赁', name: '圆桌（含桌布，10 人位）', unit: '张·天', price: 120, perDay: true, basis: 'count', material: 'Φ1.8m 圆桌、桌布、椅另计' },
    { code: 'F05', cat: '家具租赁', name: '市集帐篷（3×3m）', unit: '顶·天', price: 280, perDay: true, basis: 'count', material: '铝合金折叠框架、防水牛津布、配重沙袋 4 只' },
    { code: 'L01', cat: '灯光音响视频', name: '灯光套餐（面光+染色+光束）', unit: '套·天', price: 3800, perDay: true, basis: 'count', material: 'LED 面光 8 台、染色灯 8 台、光束灯 4 台、控台' },
    { code: 'L02', cat: '灯光音响视频', name: '音响套餐（全频音箱+无线话筒+调音台）', unit: '套·天', price: 3200, perDay: true, basis: 'count', material: '全频音箱 2 只+支架、无线话筒 4 支、16 路调音台' },
    { code: 'L03', cat: '灯光音响视频', name: '灯光桁架立柱', unit: '根', price: 300, perDay: false, basis: 'count', material: '300×300 桁架 3.5m、底座配重' },
    { code: 'P01', cat: '地面与花艺', name: '展览地毯（含铺设）', unit: '㎡', price: 18, perDay: false, basis: 'floor', material: '针刺展览地毯、双面胶固定' },
    { code: 'P02', cat: '地面与花艺', name: '舞台前沿花艺', unit: '米', price: 220, perDay: false, basis: 'length', material: '时令鲜花+绿植、花泥、内衬托盘' },
    { code: 'P03', cat: '地面与花艺', name: '绿植盆栽', unit: '盆·天', price: 40, perDay: true, basis: 'count', material: '1.2m 高绿植、陶盆' },
    { code: 'T01', cat: '茶歇', name: '茶歇区布置（不含餐饮）', unit: '套', price: 600, perDay: false, basis: 'count', material: '桌布、餐具架、桌面摆件' },
    { code: 'W01', cat: '人工与运输', name: '搭建及拆除人工', unit: '工日', price: 450, perDay: false, basis: 'calc', material: '搭建师傅（含拆除、清场）' },
    { code: 'W02', cat: '人工与运输', name: '运输（4.2m 厢货往返）', unit: '车次', price: 650, perDay: false, basis: 'calc', material: '武汉市区内' },
    { code: 'W03', cat: '人工与运输', name: '现场执行人员', unit: '人·天', price: 500, perDay: false, basis: 'calc', material: '现场执行、物料管理' },
    { code: 'D01', cat: '设计', name: '方案与画面设计', unit: '项', price: 3000, perDay: false, basis: 'calc', material: '主 KV 延展、点位图、效果图深化' }
  ];
  const DEFAULT_SETTINGS = { mgmtRate: 0.05, taxRate: 0.06, currency: '元', validDays: 15 };

  /* ---------------- 主题配色 ---------------- */
  const THEMES = {
    rose: {name:'玫瑰香槟',bg:'#652739',primary:'#bb7880',secondary:'#e5b67d',accent:'#f6d6bc',light:'#fff3ed',ink:'#572c35',carpet:'#eed2c3'},
    party: {name:'蜜桃薄荷',bg:'#393064',primary:'#8668b5',secondary:'#58b9aa',accent:'#ffb660',light:'#f9f1ff',ink:'#281d4c',carpet:'#e8dafa'},
    tech: { name: '科技蓝紫', bg: '#0e1740', primary: '#2f5bff', secondary: '#8b5cf6', accent: '#ff2d3d', light: '#e9edff', ink: '#0b1030', carpet: '#7a1020' },
    guochao: { name: '国潮红金', bg: '#7d1416', primary: '#c1272d', secondary: '#d9a441', accent: '#f3d27a', light: '#fff4dc', ink: '#2a0c0c', carpet: '#9b1b1f' },
    warm: { name: '温暖橙米', bg: '#5a2d0c', primary: '#f08a24', secondary: '#ffc36b', accent: '#2c7a7b', light: '#fff6ea', ink: '#3b2414', carpet: '#b5562a' },
    fresh: { name: '清新绿白', bg: '#0f3d2e', primary: '#1f9d6b', secondary: '#8fd6a8', accent: '#ffb000', light: '#effaf3', ink: '#0d2a20', carpet: '#2f6f4f' },
    minimal: { name: '简约黑白', bg: '#141414', primary: '#3a3a3a', secondary: '#9a9a9a', accent: '#e63946', light: '#f5f5f5', ink: '#111111', carpet: '#444444' }
  };

  /* ---------------- 场地预设（自绘平面图） ---------------- */
  const VENUES = {
    hack: {
      id: 'hack', name: 'SAIG 黑客松赛场（实景建模）', address: '武汉 · SAIG 现场', outdoor: false,
      W: 26, D: 23, H: 5.6, floor: '#a7a49d', wall: '#bc8770', wallTexture: 'brick',
      note: '据赛场实拍视频关键帧校准 4 列 × 3 排结构柱网（12 根 0.8×0.8m 包柱，柱周留 0.6m 净空）与单人独立课桌布局；柱距为视频目测估算，施工前请现场复尺。',
      doors: [{id:'M1',wall:'bottom',pos:11.5,width:3,main:true,label:'主入口'}, {id:'E1',wall:'left',pos:18,width:1.8,exit:true,label:'出口'}, {id:'E2',wall:'right',pos:18,width:1.8,exit:true,label:'安全出口'}],
      windows: [], columns: [6.2,12.2,18.2].flatMap(y=>[0.8,9.4,15.8,24.4].map(x=>({x,y,w:.8,d:.8}))),
      fixed: [{id:'X1',kind:'fixedLed',name:'积分排行榜',x:8,y:0,w:10,d:.32,h:4.1,z:.4}],keepClear:[]
    },
    saig: {
      id: 'saig', name: 'SAIG 比赛主厅（工业风厂房）', address: '武汉市江岸区（比赛现场）', outdoor: false,
      W: 24, D: 20, H: 6, floor: '#8d8a86', wall: '#a45a3f', wallTexture: 'brick',
      note: '参照比赛现场照片自绘：红砖墙、裸露风管、前墙整面 LED、右侧整排窗。尺寸为估测值，现场复尺后可在系统里改。',
      doors: [
        { id: 'M1', wall: 'bottom', pos: 3.0, width: 2.4, main: true, label: '主入口' },
        { id: 'E1', wall: 'right', pos: 1.2, width: 1.5, exit: true, label: '安全出口' },
        { id: 'E2', wall: 'left', pos: 15.5, width: 1.5, exit: true, label: '安全出口' }
      ],
      windows: [{ wall: 'right', pos: 4, width: 10 }],
      columns: [{ x: 7.75, y: 11.25, w: 0.5, d: 0.5 }, { x: 15.75, y: 11.25, w: 0.5, d: 0.5 }],
      fixed: [{ id: 'X1', kind: 'fixedLed', name: '场地自带 LED 墙（不计费）', x: 6, y: 0, w: 12, d: 0.3, h: 4.5, z: 0.6 }],
      keepClear: []
    },
    street: {
      id: 'street', name: '黎黄陂路老街口广场（户外）', address: '武汉市江岸区黎黄陂路（示例场地）', outdoor: true,
      W: 40, D: 16, H: 0, floor: '#b9b2a6', wall: '#c9a27e', wallTexture: 'none',
      note: '户外步行街广场，按公开地图比例自绘示意，长 40m、宽 16m；两端为街口，北侧为历史建筑立面。正式使用前请现场复尺并报街道备案。',
      doors: [
        { id: 'M1', wall: 'left', pos: 4, width: 6, main: true, label: '西街口·主入口' },
        { id: 'E1', wall: 'right', pos: 4, width: 6, exit: true, label: '东街口' },
        { id: 'E2', wall: 'bottom', pos: 16, width: 4, exit: true, label: '南侧巷口' }
      ],
      windows: [],
      columns: [{ x: 11.2, y: 15.0, w: 0.8, d: 0.8, kind: 'tree' }, { x: 27.6, y: 15.0, w: 0.8, d: 0.8, kind: 'tree' }],
      fixed: [],
      keepClear: [{ x: 0, y: 7.6, w: 40, d: 4.0, label: '4m 消防通道（全程保持畅通）' }]
    }
  };

  /* ---------------- 需求示例 ---------------- */
  const SAMPLE_NEEDS = {
    hack: '【活动】SAIG 黑客松赛场，12月18日上午10点，108 人，单人独立课桌赛位，左右两侧各一半在柱子间排满场地，舞台 8×2 米，自带LED排行榜，签到台、导视牌、灯光音响。预算 6 万。',
    saig: '【活动】SAIG AI 大赛开幕式，12月18日上午10点，约180人，剧院式座位。客户：数命SPU社区。风格要科技感，蓝紫色为主、红色点缀。需要：舞台和讲台、入口签到台、拍照打卡墙、易拉宝、导视牌、中间过道铺红毯、舞台前花艺、灯光音响、茶歇区，另外后排要 6 个导师答疑席（T01-T06）。场地自带LED墙。预算 8 万以内，活动 1 天，前一天晚上进场搭建。',
    street: '【活动】江岸老街冬日 OPC 市集开幕，12月20日下午2点，户外老街广场，预计 300 人流动、开幕仪式站立观看。客户：黎黄陂路 OPC 市集。风格国潮红金。需要：舞台 10×4 米、背景板、LED屏、西街口拱门、签到台、打卡墙、16 个市集帐篷摊位、导视牌、灯光音响。预算 10 万，活动 2 天。'
  };
  const DEFAULT_NEEDS = {
    aisle: 1.5, spread: 'balanced', fillRatio: 0, rowPitch: 0, colPitch: 0,
    title: '活动开幕式', subtitle: '', client: '', date: '', time: '', type: 'opening', guests: 150, seating: 'theater',
    stage: true, stageW: 0, stageD: 0, led: true, signin: true, photoWall: true, arch: false, rollups: 0, guides: 0,
    carpet: true, flowers: true, lectern: true, av: true, tea: true, desks: 0, deskPrefix: 'T', booths: 0,
    theme: 'tech', budget: 0, days: 1, organizer: '', notes: ''
  };

  /* ---------------- 规则解析需求（无大模型时使用） ---------------- */
  function parseNeedsText(text, base) {
    const n = Object.assign(deep(DEFAULT_NEEDS), base || {});
    const t = String(text || '');
    const has = re => re.test(t);
    const found = [];
    let m;
    if ((m = t.match(/[《“"](.+?)[》”"]/))) { n.title = m[1]; found.push('活动名称'); }
    else if ((m = t.match(/活动(?:名称)?[】:：\]]\s*([^，,。；;\n]+)/))) { n.title = m[1].trim().replace(/[，,].*$/, ''); found.push('活动名称'); }
    if ((m = t.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/))) { n.date = `2026-${String(m[1]).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`; found.push('日期'); }
    else if ((m = t.match(/(20\d\d)[.\-/年](\d{1,2})[.\-/月](\d{1,2})/))) { n.date = `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`; found.push('日期'); }
    if ((m = t.match(/(上午|下午|晚上)?\s*(\d{1,2})\s*[点:：时](\d{1,2})?/))) {
      let h = +m[2]; if ((m[1] === '下午' || m[1] === '晚上') && h < 12) h += 12;
      n.time = `${String(h).padStart(2, '0')}:${String(m[3] || '00').padStart(2, '0')}`;
    }
    if ((m = t.match(/(\d{2,5})\s*(?:人|位|名)/))) { n.guests = +m[1]; found.push('人数'); }
    if ((m = t.match(/预算[^\d]{0,6}(\d+(?:\.\d+)?)\s*(万|w|W|千|元)?/))) {
      let v = +m[1]; if (m[2] === '万' || m[2] === 'w' || m[2] === 'W') v *= 10000; if (m[2] === '千') v *= 1000; n.budget = v; found.push('预算');
    }
    if ((m = t.match(/(?:活动|共|为期)?\s*(\d)\s*天/))) { n.days = +m[1]; }
    if ((m = t.match(/客户[:：是为]?\s*([^，,。；;\n]+)/))) { n.client = m[1].trim(); n.organizer = n.client; }
    if (has(/市集|集市|摊位|帐篷/)) n.type = 'market';
    else if (has(/发布会/)) n.type = 'launch';
    else if (has(/论坛|峰会|沙龙|大会/)) n.type = 'forum';
    else if (has(/年会|晚宴|答谢宴/)) n.type = 'banquet';
    else if (has(/开幕|启动|揭幕/)) n.type = 'opening';
    if (has(/站立|站着|流动/)) n.seating = 'standing';
    else if (has(/圆桌|宴会式|晚宴/)) n.seating = 'banquet';
    else if (has(/6\s*人.*拼桌|对坐拼桌|团队拼桌|小组拼桌/)) { n.seating='team'; n.spread='full'; n.fillRatio=0.88; n.carpet=false; n.flowers=false; n.tea=false; n.lectern=false; n.photoWall=false; }
    else if (has(/课桌|一人一桌|单人.*桌|黑客松|分组协作/)) { n.seating='classroom'; n.spread='full'; n.fillRatio=0.92; n.carpet=false; n.flowers=false; n.tea=false; n.lectern=false; n.photoWall=false; }
    else if (has(/剧院|排排坐|座位|椅子/)) n.seating = 'theater';
    if (has(/排开|散开|铺满|排满|拉宽|宽松/)) { n.spread='full'; n.fillRatio=0.92; }
    if (n.type === 'market' && !has(/剧院/)) n.seating = 'standing';
    if (has(/国潮|中国风|红金|老街|非遗/)) n.theme = 'guochao';
    else if (has(/科技|蓝紫|未来|AI|数字/)) n.theme = 'tech';
    else if (has(/温馨|温暖|橙/)) n.theme = 'warm';
    else if (has(/清新|绿色|自然|环保/)) n.theme = 'fresh';
    else if (has(/简约|黑白|极简/)) n.theme = 'minimal';
    n.signin = has(/签到/) || n.signin;
    n.photoWall = has(/打卡|拍照|合影/) ? true : n.photoWall;
    n.arch = has(/拱门/);
    n.led = has(/自带\s*LED|自带\s*大屏/) ? false : (has(/LED|大屏|屏幕/) ? true : n.led);
    if (has(/不要\s*(LED|大屏)/)) n.led = false;
    n.carpet = has(/红毯|地毯/) ? true : (n.type === 'market' ? false : n.carpet);
    n.flowers = has(/花艺|鲜花/) ? true : (n.type === 'market' ? false : n.flowers);
    n.tea = has(/茶歇/) ? true : (n.type === 'market' ? false : n.tea);
    n.lectern = has(/讲台|演讲台/) ? true : n.lectern;
    n.av = has(/灯光|音响/) ? true : n.av;
    if ((m = t.match(/(\d{1,2})\s*个?\s*(?:导师|答疑|洽谈|咨询)\s*(?:答疑)?(?:席|桌|台)/))) { n.desks = +m[1]; found.push('洽谈席'); }
    if ((m = t.match(/[（(]\s*([A-Z])\d{2}\s*[-–~]\s*[A-Z]?\d{2}\s*[)）]/))) n.deskPrefix = m[1];
    if ((m = t.match(/(\d{1,3})\s*个\s*(?:市集)?\s*(?:帐篷|摊位|展位)/))) { n.booths = +m[1]; found.push('摊位数'); }
    if ((m = t.match(/舞台\s*(\d+(?:\.\d+)?)\s*[x×*乘]\s*(\d+(?:\.\d+)?)\s*米?/))) { n.stageW = +m[1]; n.stageD = +m[2]; found.push('舞台尺寸'); }
    if ((m = t.match(/(\d+)\s*个?\s*易拉宝/))) n.rollups = +m[1];
    n._found = found;
    return n;
  }

  /* ---------------- 自动布点 ---------------- */
  const ZONES = {
    A: { name: '舞台区', color: '#e4572e' }, B: { name: '观众区', color: '#4c78a8' }, C: { name: '入口签到区', color: '#2a9d8f' },
    D: { name: '互动打卡区', color: '#b5179e' }, E: { name: '导视物料', color: '#f4a261' }, F: { name: '洽谈/摊位区', color: '#6a4c93' },
    G: { name: '服务保障区', color: '#6c757d' }
  };

  function doorRect(v, dr, depth) {
    // 返回门洞在平面上的矩形（向室内延伸 depth 米），用作疏散净空区
    const p = dr.pos, w = dr.width;
    if (dr.wall === 'top') return { x: p, y: 0, w, d: depth };
    if (dr.wall === 'bottom') return { x: p, y: v.D - depth, w, d: depth };
    if (dr.wall === 'left') return { x: 0, y: p, w: depth, d: w };
    return { x: v.W - depth, y: p, w: depth, d: w };
  }

  function layout(venueIn, needsIn) {
    const v = deep(venueIn), n = Object.assign(deep(DEFAULT_NEEDS), deep(needsIn || {}));
    const W = v.W, D = v.D;
    const items = [], warnings = [], obstacles = [];
    const counters = {};
    const nextId = z => { counters[z] = (counters[z] || 0) + 1; return z + String(counters[z]).padStart(2, '0'); };
    let hid = 0;
    function add(o) {
      o.id = o.id || (o.hidden ? 'H' + (++hid) : nextId(o.zone));
      o.z = o.z || 0;
      ['x', 'y', 'w', 'd', 'h', 'z'].forEach(k => { o[k] = r2(o[k]); });
      items.push(o);
      if (!o.flat) obstacles.push({ x: o.x, y: o.y, w: o.w, d: o.d, ref: o.id });
      return o;
    }
    const isFree = (r, m) => r.x >= -0.001 && r.y >= -0.001 && r.x + r.w <= W + 0.001 && r.y + r.d <= D + 0.001 && !obstacles.some(o => overlap(r, o, m || 0));
    // 固定障碍：柱（含结构柱周 0.6m 净空）、固定设施、门口疏散净空、消防通道
    const boothSmall = Math.min(W, D) < 6;
    const doorDepth = dr => boothSmall ? (dr.main ? 0.55 : 0.45) : (dr.exit ? 2.0 : 1.5);
    (v.columns || []).forEach((c, i) => {
      const pad = c.kind === 'tree' ? 0 : 0.6;
      obstacles.push({ x: c.x - pad, y: c.y - pad, w: c.w + pad * 2, d: c.d + pad * 2, ref: (c.kind === 'tree' ? '树' : '柱') + (i + 1), colPad: pad > 0 });
    });
    (v.fixed || []).forEach(f => obstacles.push({ x: f.x, y: f.y, w: f.w, d: f.d, ref: f.id }));
    const doorZones = (v.doors || []).map(dr => Object.assign(doorRect(v, dr, doorDepth(dr)), { ref: dr.id, door: true }));
    doorZones.forEach(z => obstacles.push(z));
    (v.keepClear || []).forEach(k => obstacles.push(Object.assign({}, k, { ref: 'keepClear' })));

    const g = n.guests || 100;
    const fixedLed = (v.fixed || []).find(f => f.kind === 'fixedLed');

    /* A 舞台区 */
    let stage = null, backdrop = null;
    if (n.stage) {
      let sw = n.stageW || (g <= 80 ? 6 : g <= 200 ? 10 : g <= 400 ? 12 : 14);
      let sd = n.stageD || (g <= 80 ? 3 : 4);
      if (fixedLed) sw = Math.min(sw, fixedLed.w);
      sw = Math.min(sw, W * 0.6); sw = snap(sw, 1.22) > 0 ? r1(sw) : sw; // 台板 1.22m 模数仅作参考
      const sh = g <= 80 ? 0.4 : 0.6;
      const cx = fixedLed ? fixedLed.x + fixedLed.w / 2 : W / 2;
      let y0 = 0.3;
      if (fixedLed) y0 = fixedLed.y + fixedLed.d + 0.3;
      else {
        const bw = r1(sw + 2), bh = v.outdoor ? 4.5 : Math.min(v.H - 0.6, 4.5);
        backdrop = add({ zone: 'A', kind: 'backdrop', name: '主背景板（KV 画面）', price: 'B01', x: cx - bw / 2, y: 0.3, w: bw, d: 0.6, h: bh, facing: 'S' });
        y0 = backdrop.y + backdrop.d;
      }
      y0 += n.stageShift || 0;
      stage = add({ zone: 'A', kind: 'stage', name: '主舞台', price: 'S01', x: cx - sw / 2, y: y0, w: sw, d: sd, h: sh });
      add({ zone: 'A', kind: 'skirt', name: '舞台裙边', price: 'S03', x: stage.x, y: stage.y, w: stage.w, d: stage.d, h: sh, flat: true, hidden: true, refs: [stage.id], qty: r2(stage.w + stage.d * 2) });
      if (backdrop && n.led) {
        let lw = snap(sw * 0.55, 0.5), lh = snap(lw * 9 / 16, 0.5);
        lh = Math.min(lh, backdrop.h - 0.8);
        add({ zone: 'A', kind: 'led', name: 'LED 屏（嵌背景板）', price: 'B02', x: cx - lw / 2, y: backdrop.y + backdrop.d - 0.12, w: lw, d: 0.12, h: lh, z: r1((backdrop.h - lh) / 2 + 0.3), facing: 'S', flat: true });
      }
      if (fixedLed) {
        // 自带 LED 两侧 KV 立面（贴墙薄装，避免遮挡侧席视线）
        const kw = 2.0, kh = Math.min(fixedLed.h + fixedLed.z, v.H - 0.6);
        [fixedLed.x - kw - 0.2, fixedLed.x + fixedLed.w + 0.2].forEach((x, i) => {
          if (x >= 0 && x + kw <= W) add({ zone: 'A', kind: 'kvpanel', name: (i ? '右' : '左') + '侧 KV 立面', price: 'B01', x, y: 0.05, w: kw, d: 0.28, h: kh, facing: 'S' });
        });
      }
      // 台阶
      const stepW = 1.2, stepD = 0.9;
      add({ zone: 'A', kind: 'steps', name: '舞台台阶（左）', price: 'S02', x: stage.x + 0.4, y: stage.y + stage.d, w: stepW, d: stepD, h: sh });
      add({ zone: 'A', kind: 'steps', name: '舞台台阶（右）', price: 'S02', x: stage.x + stage.w - 0.4 - stepW, y: stage.y + stage.d, w: stepW, d: stepD, h: sh });
      if (n.lectern) add({ zone: 'A', kind: 'lectern', name: '演讲台', price: 'F02', x: stage.x + stage.w * 0.8 - 0.3, y: stage.y + 0.9, w: 0.6, d: 0.5, h: 1.1, z: sh, flat: true, facing: 'S' });
      if (n.flowers) {
        const fl = r1(stage.w - 2 * (0.4 + stepW + 0.2));
        const ramp=n.items?.find(it=>it.kind==='runway');
        if(ramp){
          const sideWidth=r2((fl-ramp.w)/2-.12);
          if(sideWidth>.2)for(const side of [-1,1])add({zone:'A',kind:'flowers',name:'舞台两翼花艺',price:'P02',x:cx+side*(ramp.w/2+.12+sideWidth/2)-sideWidth/2,y:stage.y+stage.d,w:sideWidth,d:.35,h:.45});
        }else if (fl > 1) add({ zone: 'A', kind: 'flowers', name: '舞台前沿花艺', price: 'P02', x: stage.x + (stage.w - fl) / 2, y: stage.y + stage.d, w: fl, d: 0.35, h: 0.45 });
      }
      if (n.av) {
        // 桁架与音箱贴台口后侧外沿摆放，避开舞台与自带 LED 宽度，不伸入侧席主视线锥
        const leftEdge = fixedLed ? Math.min(stage.x, fixedLed.x) : stage.x;
        const rightEdge = fixedLed ? Math.max(stage.x + stage.w, fixedLed.x + fixedLed.w) : stage.x + stage.w;
        const trussOff = W - (rightEdge - leftEdge) >= 4.4 ? 1.6 : 1.0;
        const trussY = fixedLed ? stage.y + 0.1 : stage.y + Math.min(0.9, Math.max(0.2, stage.d * 0.22));
        [leftEdge - trussOff, rightEdge + trussOff - 0.6].forEach((x, i) => {
          const r = { x, y: trussY, w: 0.6, d: 0.6 };
          if (isFree(r)) add({ zone: 'A', kind: 'truss', name: (i ? '右' : '左') + '灯光桁架立柱', price: 'L03', x: r.x, y: r.y, w: 0.6, d: 0.6, h: 3.5 });
        });
        [leftEdge - 1.0, rightEdge + 0.4].forEach((x, i) => {
          const r = { x, y: stage.y + 0.1, w: 0.6, d: 0.6 };
          if (isFree(r)) add({ zone: 'A', kind: 'speaker', name: (i ? '右' : '左') + '主扩音箱（含支架）', price: null, note: '含在音响套餐内', x: r.x, y: r.y, w: 0.6, d: 0.6, h: 2.2 });
        });
      }
    }
    if(n.custom&&stage&&((n.stageW&&Math.abs(n.stageW-stage.w)>.05)||stage.y+stage.d+1>D))throw Error('舞台尺寸与场地不符，请缩短舞台或扩大场地。');
    const stageFront = stage ? stage.y + stage.d + 0.9 : 2;

    /* 主入口 */
    const main = (v.doors || []).find(d0 => d0.main) || (v.doors || [])[0];
    const mainZone = main ? doorRect(v, main, 0.01) : { x: 0, y: D, w: 1, d: 0 };
    const mainC = { x: mainZone.x + mainZone.w / 2, y: mainZone.y + mainZone.d / 2 };
    const inward = main ? { bottom: [0, -1], top: [0, 1], left: [1, 0], right: [-1, 0] }[main.wall] : [0, -1];

    /* 后区预留：洽谈席 + 控台 */
    let backReserve = 1.6;
    const deskRow = n.desks > 0 && !v.outdoor;
    if (deskRow) backReserve = 3.2;

    /* G 控台：一律靠后侧墙摆放，避免孤零零摆在场地正中 */
    let consoleItem = null;
    const consoleReserve = (n.av && n.stage && !v.outdoor) ? 1.8 : 0;
    function placeConsole(cy, candsIn) {
      if (!(n.av && n.stage)) return;
      const cw = 2.4, cd = 1.2;
      const cands = candsIn || [W - cw - 0.5, 0.5, W - cw - 1.4, 1.4];
      const yTries = [Math.min(D - cd - 0.5, cy), D - cd - 0.5, Math.max(stageFront + 1, D - cd - 2.2), Math.max(stageFront + 1, cy - 1.5)];
      for (const yy of yTries) {
        for (const cx of cands) {
          const r = { x: r2(cx), y: r2(yy), w: cw, d: cd };
          if (isFree(r, 0.25)) { consoleItem = add({ zone: 'G', kind: 'console', name: '灯光音响导控台', price: 'F03', qtyOverride: 2, note: '2 张长条桌拼接', x: r.x, y: r.y, w: cw, d: cd, h: 0.75 }); return; }
        }
      }
    }

    if(n.custom&&stage&&n.seating==='standing'){
      const large=v.outdoor&&g>=300;
      const w=Math.min(W-2,Math.max(stage.w+6,Math.sqrt(g/2)*1.6,large?W*.56:0));
      const d=Math.min(D-stageFront-(v.outdoor?7.5:4.6),Math.max(3,Math.ceil(g/2/w*10)/10,large?D*.47:0));
      if(d<=0)throw Error('舞台前方没有站立空间。');
      const audience={x:(W-w)/2,y:stageFront+2.1,w,d};
      if(!isFree(audience,-.01))throw Error('观演区与门柱或通道重合，请调整场地或缩小舞台。');
      const cap=Math.min(g,Math.floor(w*d*2));
      add({...audience,zone:'B',kind:'standing',name:`站立观演区（约 ${Math.min(cap,g)} 人）`,note:'地面区域，不计费',h:0,flat:true,capacity:cap});
      obstacles.push(audience);
      if(cap<g)warnings.push(`站立区容量约 ${cap} 人，需分流。`);
    }
    // Place requested feature groups before filling seats. Explicit coordinates never silently move.
    const axisX = stage ? stage.x + stage.w / 2 : W / 2;
    const aisleClear = Math.max(n.aisle || 1.5, 1.5);
    const customSorted = [...(n.items || [])].sort((a, b) => {
      const rank = it => (boothSmall && /后墙|背板|主背景/.test(it.name || '')) ? -1 : it.kind === 'runway' ? 0 : it.kind === 'weddingArch' ? 1 : (it.kind === 'partition' && it.position === 'front') ? 2 : it.position === 'front' ? 3 : it.count > 1 ? 4 : 5;
      return rank(a) - rank(b);
    });
    for (const group of customSorted) {
      const { count, ...spec0 } = group;
      const spec = { ...spec0 };
      let position = spec.position || 'center';
      let { w, d, h, kind } = spec;
      const anchored = spec.x != null;
      const runway = kind === 'runway';
      const inset = boothSmall ? 0.05 : 0.25;
      const margin = runway ? -0.001 : boothSmall ? 0.04 : 0.18;
      // 小展位后墙/背板强制贴北墙并适配净宽，避免误放南入口或超宽失败
      if (!anchored && boothSmall && /后墙|背板|主背景/.test(group.name || '')) {
        position = 'front';
        spec.position = 'front';
        if (w > W - 2 * inset) { w = r2(W - 2 * inset); spec.w = w; }
        if (d > 0.24) { d = 0.16; spec.d = d; }
      }
      // 小展位与侧墙扁平件自动顺墙定向并贴合可用长度
      if (!anchored && ['left', 'right'].includes(position) && ['partition', 'flowerWall', 'shelf', 'dessert', 'desk', 'screen', 'awardWall', 'photoBooth', 'barCounter'].includes(kind) && w > d * 1.4) {
        [w, d] = [d, w];
        spec.w = w; spec.d = d;
        spec.facing = position === 'left' ? 'E' : 'W';
      }
      if (!anchored && boothSmall && ['partition', 'plane', 'flowerWall', 'screen'].includes(kind)) {
        if (position === 'front' && w > W - 2 * inset) { w = r2(W - 2 * inset); spec.w = w; }
        if (['left', 'right'].includes(position) && d > D - 0.55) { d = r2(Math.max(0.6, D - 0.55)); spec.d = d; }
      }
      if (!anchored && runway && stage) {
        const maxRunway = Math.max(2, D - (stage.y + stage.d) - 4.2);
        if (d > maxRunway) { d = r2(maxRunway); spec.d = d; }
      }
      const ramp = items.find(i => i.kind === 'runway');
      const portal = kind === 'weddingArch' && ramp;
      // 舞台背景花墙紧贴背景板，不与舞台冲突漂移到后角
      if (!anchored && stage && kind === 'flowerWall' && position === 'front' && !/合影|打卡|拍照/.test(group.name) && count === 1) {
        const fw = r2(Math.min(w, stage.w + 1)), fd = r2(Math.min(d, 0.35));
        const fx = r2(axisX - fw / 2), fy = r2(backdrop ? Math.max(0.05, backdrop.y + backdrop.d - fd) : Math.max(0.05, stage.y - fd));
        add({ ...spec, x: fx, y: fy, w: fw, d: fd, flat: true, customGroup: group.name, name: group.name, note: group.price ? '' : '定制项目，按相似材料估价，待供应商确认' });
        continue;
      }
      // 配套功能道具靠墙或入口两侧摆放，杜绝挤在左前角或舞台前
      if (!anchored && !boothSmall) {
        if (kind === 'registrationKiosk' && ['center', 'front', 'frontLeft', 'frontRight'].includes(position)) {
          position = count >= 2 ? 'sides' : 'backLeft'; spec.position = position;
        }
        if (kind === 'chargingStation' && ['center', 'front', 'frontLeft', 'frontRight'].includes(position)) {
          position = count >= 2 ? 'sides' : 'right'; spec.position = position;
        }
        if (['sofa', 'coffeeTable'].includes(kind) && stage && ['center', 'front', 'frontLeft', 'frontRight'].includes(position)) {
          position = count >= 2 ? 'sides' : 'backLeft'; spec.position = position;
        }
      }
      // 自动识别对称两侧与围焦交流组
      const autoSides = !anchored && count >= 2 && (position === 'sides' || (['center', 'left', 'right'].includes(position) && ['plant', 'balloons', 'cylinder', 'box', 'chargingStation', 'flagStand', 'spotlight'].includes(kind) && /两侧|通道|迎宾|花柱|立柱|路引|对称|充电|道旗|灯柱/.test(group.name)));
      const autoAround = !anchored && !stage && !boothSmall && (position === 'around' || (['cylinder', 'desk', 'display'].includes(kind) && /圆几|交流|洽谈|茶几|沙发|休息/.test(group.name)));
      const autoTentWings = !anchored && kind === 'tent' && count >= 2;
      const inAisle = (x, y) => {
        if (!stage || runway || kind === 'weddingArch' || anchored || boothSmall) return false;
        if (y + d < stage.y + stage.d) return false;
        return Math.abs(x + w / 2 - axisX) < w / 2 + aisleClear / 2 + 0.15;
      };
      const inSightFront = (x, y) => {
        if (!stage || !n.seating || n.seating === 'standing' || runway || kind === 'weddingArch' || anchored || boothSmall || h <= 1.15) return false;
        if (y + d < stage.y + stage.d || y > D - 4.5) return false;
        // 保护舞台至观众席之间的主视觉走廊（居中宽段留给座位，侧墙 2.2m 带可供装饰）
        const leftBand = Math.min(2.4, W * 0.12), rightBand = W - leftBand;
        return x + w > leftBand && x < rightBand;
      };
      const fits = (x, y, relaxSight = false) => {
        const r = { x: r2(x), y: r2(y), w, d };
        if (!isFree(r, margin)) return null;
        if (inAisle(r.x, r.y)) return null;
        if (!relaxSight && inSightFront(r.x, r.y)) return null;
        return r;
      };
      const extraPrice = kind === 'tent' ? [{ code: 'F03', qty: 1 }] : kind === 'desk' ? [{ code: 'F01', qty: 4 }] : [];
      const flatFlag = kind === 'rug' ? { flat: true } : {};
      const emitCustom = (slot, idx) => add({ ...spec, ...flatFlag, ...slot, extraPrice, customGroup: group.name, name: group.name + (count > 1 ? ' ' + (idx + 1) : ''), note: group.price ? '' : '定制项目，按相似材料估价，待供应商确认' });
      const gapStep = n.arrangement === 'compact' ? 0.45 : n.arrangement === 'spacious' ? 1.35 : 0.85;
      let placed = 0;
      if (v.outdoor || h <= v.H) {
        if (autoSides) {
          // 沿左右侧墙镜像成对排布，保证同组严齐、中轴对称、零遮挡
          const pairs = Math.ceil(count / 2);
          const xL = r2(inset + 0.25), xR = r2(W - inset - 0.25 - w);
          const yStartSide = r2(stage ? Math.max(stageFront + 1.2, stage.y + stage.d + 1.5) : inset + 1.6);
          const yEndSide = r2(D - inset - d - (v.outdoor && v.keepClear.length ? 5.6 : 2.2));
          const spanY = Math.max(d + 0.4, yEndSide - yStartSide);
          const stepY = pairs > 1 ? Math.max(d + 0.55, Math.min(d + 2.4, spanY / Math.max(pairs - 1, 1))) : d + 1;
          const validYs = [];
          const tryYs = [];
          const blockSpan = (pairs - 1) * stepY;
          const baseStart = r2(clamp((yStartSide + yEndSide - blockSpan) / 2, yStartSide, yEndSide));
          for (let k = 0; k < pairs * 5 && validYs.length < pairs; k++) {
            const y = r2(baseStart + (k < pairs ? k * stepY : (k - pairs + 0.5) * (d + 0.5)));
            if (y < yStartSide || y > yEndSide) continue;
            tryYs.push(y);
          }
          for (let y = yStartSide; y <= yEndSide; y = r2(y + d + 0.5)) tryYs.push(y);
          const seenY = new Set();
          for (const y of tryYs) {
            if (validYs.length >= pairs) break;
            const ky = Math.round(y * 10);
            if (seenY.has(ky)) continue;
            if (validYs.some(prev => Math.abs(prev - y) < d + margin + 0.08)) continue;
            const rL = { x: xL, y, w, d }, rR = { x: xR, y, w, d };
            if (isFree(rL, margin) && isFree(rR, margin)) { seenY.add(ky); validYs.push(y); }
          }
          for (const y of validYs) {
            if (placed < count) { emitCustom({ x: xL, y, w, d, facing: 'E' }, placed++); }
            if (placed < count) { emitCustom({ x: xR, y, w, d, facing: 'W' }, placed++); }
          }
          // 奇数或剩余件按对齐列补齐
          if (placed < count) {
            for (const colX of [xL, xR]) {
              for (let y = yStartSide; y <= yEndSide && placed < count; y = r2(y + d + 0.5)) {
                const slot = fits(colX, y, true);
                if (slot) emitCustom({ ...slot, facing: colX < W / 2 ? 'E' : 'W' }, placed++);
              }
            }
          }
        } else if (autoAround) {
          // 围绕主墙焦点在前方中段对称围合，杜绝圆几孤立或挤入死角
          const frontObs = items.filter(i => !i.hidden && i.y < D * 0.42);
          const focalBottom = frontObs.length ? Math.max(...frontObs.map(i => i.y + i.d)) : inset + 1.4;
          const rowY0 = r2(clamp(focalBottom + 2.0, D * 0.36, D - d - 2.6));
          const stepX = r2(w + clamp(W * 0.14, 1.2, 2.6));
          const yCandidates = [rowY0, r2(rowY0 + d + 1.0), r2(rowY0 - d - 0.8), r2(D * 0.52)].filter(y => y >= inset + 1.0 && y <= D - d - 2.0);
          for (const y of yCandidates) {
            if (placed >= count) break;
            const rowSlots = [];
            for (let i = 0; i < count - placed; i++) {
              const x = r2(axisX + (i - (count - placed - 1) / 2) * stepX - w / 2);
              const slot = fits(x, y, true);
              if (slot) rowSlots.push(slot);
            }
            if (rowSlots.length === count - placed) {
              for (const s of rowSlots) emitCustom(s, placed++);
              break;
            }
          }
          // 若同排受柱门阻挡，按对称水平槽位逐对放置
          for (const y of yCandidates) {
            for (let dx = stepX / 2; dx < W / 2 - inset - w && placed < count; dx += w + 0.8) {
              const sL = fits(axisX - dx - w / 2, y, true), sR = fits(axisX + dx - w / 2, y, true);
              if (sL && sR && count - placed >= 2) { emitCustom(sL, placed++); emitCustom(sR, placed++); }
              else if (sL && count - placed === 1) { emitCustom(sL, placed++); }
            }
          }
        } else if (autoTentWings) {
          // 露营/市集多顶帐篷：按左右双翼严格对齐网格镜像排布，重心平衡、0 游离
          const stepX = r2(w + 0.6), stepY = r2(d + 0.8);
          const yTop = r2(stage ? stageFront + 1.0 : inset + 0.8);
          const yBot = r2(D - inset - d - (v.keepClear.length ? 5.6 : 1.5));
          const colsL = [], colsR = [];
          for (let col = 0; ; col++) {
            const xL = r2(inset + 0.4 + col * stepX);
            const xR = r2(W - inset - 0.4 - w - col * stepX);
            if (xL + w + 1.5 >= xR) break;
            colsL.push(xL); colsR.push(xR);
          }
          const rows = [];
          for (let y = yTop; y <= yBot; y = r2(y + stepY)) rows.push(y);
          // 从外侧列向内对称成对填充
          for (let col = 0; col < colsL.length && placed < count; col++) {
            for (const y of rows) {
              if (placed >= count) break;
              const rL = fits(colsL[col], y, true), rR = fits(colsR[col], y, true);
              if (rL && rR && placed + 2 <= count) {
                emitCustom({ ...rL, facing: 'E' }, placed++);
                emitCustom({ ...rR, facing: 'W' }, placed++);
              } else if (rL && placed < count) {
                emitCustom({ ...rL, facing: 'E' }, placed++);
              } else if (rR && placed < count) {
                emitCustom({ ...rR, facing: 'W' }, placed++);
              }
            }
          }
        } else if (anchored) {
          for (let i = 0; i < count; i++) {
            const slot = i === 0 ? fits(spec.x, spec.y, true) : fits(spec.x + i * (w + gapStep), spec.y, true);
            if (!slot && i === 0) throw Error(`${group.name} 与门、柱或已有布置冲突，请调整位置。`);
            if (!slot) break;
            emitCustom(slot, placed++);
          }
        } else if (count >= 2) {
          // 通用多件组：严格正交行列对齐，禁止极坐标螺旋散乱
          const side = /left/i.test(position) ? 0 : /right/i.test(position) ? 1 : 0.5;
          const depth = /front/i.test(position) ? 0 : /back/i.test(position) ? 1 : 0.5;
          const horizontal = side === 0.5 || depth !== 0.5;
          const stepX = r2(w + gapStep), stepY = r2(d + gapStep);
          const xBase = side === 0 ? inset : side === 1 ? W - inset - w : axisX - w / 2;
          const yBase = depth === 0 ? inset : depth === 1 ? D - inset - d : (D - d) / 2;
          const tryLine = (relax, tight) => {
            const sx = tight ? r2(w + 0.22) : stepX, sy = tight ? r2(d + 0.22) : stepY;
            if (horizontal) {
              const ys = [yBase, r2(yBase + sy), r2(yBase - sy), inset, r2(D - inset - d)].filter(y => y >= inset - 0.01 && y <= D - inset - d + 0.01);
              for (const y of ys) {
                if (placed >= count) return;
                const slots = [];
                for (let k = 0; k < count * 3 && slots.length < count - placed; k++) {
                  const idx = k === 0 ? 0 : (k % 2 ? Math.ceil(k / 2) : -Math.ceil(k / 2));
                  const x = side === 0 ? r2(xBase + k * sx) : side === 1 ? r2(xBase - k * sx) : r2(xBase + (idx - ((count - 1) % 2 ? 0.5 : 0)) * sx);
                  const s = fits(x, y, relax);
                  if (s && !slots.some(p => Math.abs(p.x - s.x) < w + 0.05)) slots.push(s);
                }
                if (slots.length >= count - placed) { for (const s of slots) emitCustom(s, placed++); return; }
                if (tight && slots.length >= 2) {
                  const take = slots.length % 2 === 1 && count - placed > slots.length ? slots.slice(0, -1) : slots;
                  for (const s of take) emitCustom(s, placed++);
                }
              }
            }
            // 沿左右侧墙补齐：指定 left/right 时先排指定侧，居中/对称时成对镜像补齐
            const xs = side === 0 ? [inset, r2(W - inset - w)] : [r2(W - inset - w), inset];
            const yTopS = r2(stage ? stageFront + 1.0 : inset + 0.4);
            if (placed < count) {
              if (side === 0.5) {
                for (let y = yTopS; y <= D - inset - d && placed < count; y = r2(y + sy)) {
                  const sL = fits(inset, y, relax), sR = fits(r2(W - inset - w), y, relax);
                  if (sL && sR && placed + 2 <= count) {
                    emitCustom({ ...sL, facing: 'E' }, placed++);
                    emitCustom({ ...sR, facing: 'W' }, placed++);
                  } else if (tight) {
                    for (const x of xs) {
                      if (placed >= count) break;
                      const s = fits(x, y, relax);
                      if (s) emitCustom({ ...s, facing: x < W / 2 ? 'E' : 'W' }, placed++);
                    }
                  }
                }
              } else {
                for (const x of xs) {
                  for (let y = yTopS; y <= D - inset - d && placed < count; y = r2(y + sy)) {
                    const s = fits(x, y, relax);
                    if (s) emitCustom({ ...s, facing: x < W / 2 ? 'E' : 'W' }, placed++);
                  }
                }
              }
            }
          };
          tryLine(false, false);
          if (placed < count) tryLine(true, false);
          if (placed < count) tryLine(true, true);
        } else {
          // 单件：优先贴合指定区域边线，严禁误入主通道或遮挡座椅主视线
          const side = /left/i.test(position) ? 0 : /right/i.test(position) ? 1 : 0.5;
          const depth = /front/i.test(position) ? 0 : /back/i.test(position) ? 1 : 0.5;
          let x0 = runway || portal ? axisX - w / 2 : side * (W - w - 2 * inset) + inset;
          let y0 = portal ? ramp.y + ramp.d + 0.22 : runway && stage ? stage.y + stage.d : inset + depth * (D - d - 2 * inset);
          // 舞台两侧辅助屏幕优先放台口两侧而非漂去后墙
          if (stage && kind === 'screen' && ['front', 'frontLeft', 'frontRight', 'center'].includes(position)) {
            const screenTries = [
              [stage.x - w - 0.6, stage.y + 0.2],
              [stage.x + stage.w + 0.6, stage.y + 0.2],
              [inset + 0.2, stage.y + 0.2],
              [W - inset - 0.2 - w, stage.y + 0.2]
            ];
            let slot = null;
            for (const [sx, sy] of screenTries) { slot = fits(sx, sy, true); if (slot) break; }
            if (slot) { emitCustom({ ...slot, facing: 'S' }, placed++); }
          }
          if (!placed) {
            // 小展位中非背板展件避开北墙图文区
            if (boothSmall && !['partition'].includes(kind) && position !== 'front' && y0 < 0.65) y0 = 0.65;
            let slot = fits(x0, y0, portal || runway);
            if (!slot && portal) {
              for (let dy = 0.3; dy <= D - y0 && !slot; dy += 0.3) slot = fits(x0, y0 + dy, true);
            }
            // 正交沿边扫描（先同墙沿线，再对侧墙）
            if (!slot && !runway) {
              const step = boothSmall ? 0.12 : Math.max(0.45, Math.min(1.0, Math.max(W, D) / 40));
              const cands = [];
              if (side === 0 || side === 1) {
                const wx = side === 0 ? inset : W - inset - w;
                const wxIn = side === 0 ? Math.min(W - w - inset, inset + 0.2) : Math.max(inset, W - inset - w - 0.2);
                const ox = side === 0 ? W - inset - w : inset;
                const oxIn = side === 0 ? Math.max(inset, W - inset - w - 0.2) : Math.min(W - w - inset, inset + 0.2);
                for (let dy = 0; dy <= D; dy += step) {
                  cands.push([wx, y0 + dy], [wx, y0 - dy]);
                  if (boothSmall) cands.push([wxIn, y0 + dy], [wxIn, y0 - dy]);
                }
                for (let dy = 0; dy <= D; dy += step) {
                  cands.push([ox, y0 + dy], [ox, y0 - dy]);
                  if (boothSmall) cands.push([oxIn, y0 + dy], [oxIn, y0 - dy]);
                }
                if (boothSmall) {
                  for (let y = 0.45; y <= D - d - 0.1; y += step) {
                    for (let x = inset; x <= W - w - inset; x += step) cands.push([x, y]);
                  }
                }
              } else {
                const wy = depth === 0 ? inset : depth === 1 ? D - inset - d : y0;
                for (let dx = 0; dx <= W; dx += step) {
                  cands.push([x0 + dx, wy], [x0 - dx, wy]);
                }
                for (let dy = step; dy <= D; dy += step) {
                  cands.push([inset, y0 + dy], [W - inset - w, y0 + dy], [inset, y0 - dy], [W - inset - w, y0 - dy]);
                }
              }
              for (const relax of [false, true]) {
                for (const [cx0, cy0] of cands) {
                  slot = fits(cx0, cy0, relax);
                  if (slot) break;
                }
                if (slot) break;
              }
            }
            if (!slot && boothSmall && position === 'front' && w > 1.6) {
              // 小展位背板若边缘轻擦侧门，微缩宽度贴北墙居中放置，确保不丢背板
              for (let nw = r2(w - 0.15); nw >= 1.5 && !slot; nw = r2(nw - 0.15)) {
                const rTry = { x: r2((W - nw) / 2), y: inset, w: nw, d };
                if (isFree(rTry, 0.02)) { w = nw; spec.w = nw; slot = rTry; }
              }
            }
            if (slot) {
              const facing = (spec.facing && spec.facing !== 'S') ? spec.facing : (slot.x <= inset + 0.4 && w <= d ? 'E' : slot.x + w >= W - inset - 0.4 && w <= d ? 'W' : slot.y + d >= D - inset - 0.4 ? 'N' : 'S');
              emitCustom({ ...slot, facing }, placed++);
            }
          }
        }
      }
      if (placed < count) warnings.push(`${spec.name} 需要 ${count} 件，当前尺寸只能放下 ${placed} 件。`);
    }
    /* B 观众区 / 参赛协作区 */
    let seats = 0;
    const chairsAll = [];
    const wantSpread = n.spread === 'full' || n.spread === 'spacious' || (n.fillRatio && n.fillRatio > 0) || (n.rowPitch && n.rowPitch > 0) || (n.colPitch && n.colPitch > 0);
    if (n.seating === 'team') {
      // 6 人分组协作桌（2.2 × 1.1m 拼桌 + 南北各 3 把椅），按可用场地网格均匀铺满并自动避开所有柱周 0.6m 净空
      const tw = 2.2, td = 1.1, chairPad = 0.55; // 单组含椅总占 2.2 × 2.2m
      const needTables = Math.max(1, Math.ceil(g / 6));
      const aisleMid = Math.max(clamp(n.aisle || 1.8, 1.5, 5), 1.6);
      // 若有对称中跨内柱网（如黑客松 3×4 柱网），优先在无柱通透中跨内居中对称排满，确保全部席位零遮挡
      const innerLeftCols = (v.columns || []).filter(c => c.kind !== 'tree' && c.x + c.w < W / 2 - 4 && c.x > 2.2);
      const innerRightCols = (v.columns || []).filter(c => c.kind !== 'tree' && c.x > W / 2 + 4 && c.x + c.w < W - 2.2);
      const arenaL = innerLeftCols.length ? Math.max(...innerLeftCols.map(c => c.x + c.w + 0.68)) : 1.6;
      const arenaR = innerRightCols.length ? Math.min(...innerRightCols.map(c => c.x - 0.68)) : W - 1.6;
      const xL = arenaR - arenaL >= 11 ? arenaL : 1.6;
      const xR = arenaR - arenaL >= 11 ? arenaR : W - 1.6;
      const yStart = stage ? Math.max(stageFront + 2.35, stage.y + stage.d + 3.25) : 2.2;
      const yEnd = D - Math.max(backReserve, 3.2);
      const availDepth = Math.max(2.4, yEnd - yStart);
      const fill = clamp(n.fillRatio || (n.spread === 'full' ? 0.92 : n.spread === 'spacious' ? 0.86 : 0.84), 0.45, 0.98);
      const targetDepth = availDepth * fill;
      const halfW = (xR - xL - aisleMid) / 2;
      const midL = W / 2 - aisleMid / 2, midR = W / 2 + aisleMid / 2;
      // 枚举对称 (halfCols, rowCount) 网格，优先放满 needTables 且纵向铺开覆盖率高、左右对称
      const maxHalfCols = Math.max(1, Math.floor((halfW + 0.5) / (tw + 0.55)));
      let bestTeams = [];
      let bestMetric = -1;
      for (let hc = 1; hc <= maxHalfCols; hc++) {
        const minRows = Math.max(1, Math.ceil(needTables / (hc * 2)));
        const maxRows = Math.min(12, Math.floor((availDepth + 0.5) / (td + chairPad * 2 + 0.5)));
        for (let rc = minRows; rc <= Math.max(minRows, maxRows); rc++) {
          const stepX = n.colPitch > 0 ? Math.max(tw + 0.5, n.colPitch) : (hc > 1 ? Math.max(tw + 0.55, (halfW - tw) / (hc - 1)) : 0);
          const spanX = (hc - 1) * stepX + tw;
          if (spanX > halfW + 0.05) continue;
          const xPad = Math.max(0, (halfW - spanX) / 2);
          const stepY = n.rowPitch > 0 ? Math.max(td + chairPad * 2 + 0.45, n.rowPitch) : (rc > 1 ? clamp((targetDepth - (td + chairPad * 2)) / (rc - 1), td + chairPad * 2 + 0.45, 5.2) : 0);
          const spanY = (rc - 1) * stepY + td + chairPad * 2;
          if (yStart + spanY > yEnd + 0.05) continue;
          const yOff = Math.max(0, (availDepth - spanY) * 0.25);
          const cand = [];
          for (let r = 0; r < rc; r++) {
            const ty = r2(yStart + yOff + chairPad + r * stepY);
            for (let c = 0; c < hc; c++) {
              const txL = r2(midL - xPad - tw - c * stepX);
              const txR = r2(midR + xPad + c * stepX);
              const fpL = { x: txL, y: ty - chairPad, w: tw, d: td + chairPad * 2 };
              const fpR = { x: txR, y: ty - chairPad, w: tw, d: td + chairPad * 2 };
              const okL = isFree(fpL, 0.08);
              const okR = isFree(fpR, 0.08);
              if (okL) cand.push({ x: txL, y: ty, w: tw, d: td, row: r + 1, side: 0 });
              if (okR) cand.push({ x: txR, y: ty, w: tw, d: td, row: r + 1, side: 1 });
            }
          }
          // 优先选足额的对称方案；若不足也保留最多组
          const picked = cand.slice(0, needTables);
          if (!picked.length) continue;
          const minY = Math.min(...picked.map(t => t.y)), maxY = Math.max(...picked.map(t => t.y + t.d));
          const coverage = (maxY - minY) / availDepth;
          const symDiff = Math.abs(picked.filter(t => t.side === 0).length - picked.filter(t => t.side === 1).length);
          const metric = (picked.length >= needTables ? 1000 : picked.length * 40) + coverage * 120 - symDiff * 15 - Math.abs(rc - Math.max(2, Math.round(availDepth / 3.6))) * 2;
          if (metric > bestMetric) { bestMetric = metric; bestTeams = picked; }
        }
      }
      // 若柱网较密导致规则对称格不足，按 0.5m 步进在未占网格补齐剩余桌位
      if (bestTeams.length < needTables) {
        const extra = bestTeams.slice();
        const usedObs = extra.map(t => ({ x: t.x, y: t.y - chairPad, w: tw, d: td + chairPad * 2 }));
        for (let ty = r2(yStart + chairPad); ty + td + chairPad <= yEnd && extra.length < needTables; ty = r2(ty + 2.65)) {
          for (let dx = aisleMid / 2; W / 2 - dx - tw >= xL && extra.length < needTables; dx = r2(dx + tw + 0.65)) {
            for (const tx of [r2(W / 2 - dx - tw), r2(W / 2 + dx)]) {
              if (extra.length >= needTables) break;
              const fp = { x: tx, y: ty - chairPad, w: tw, d: td + chairPad * 2 };
              if (!isFree(fp, 0.08) || usedObs.some(u => overlap(fp, u, 0.12))) continue;
              extra.push({ x: tx, y: ty, w: tw, d: td, row: Math.floor((ty - yStart) / 2.65) + 1, side: tx < W / 2 ? 0 : 1 });
              usedObs.push(fp);
            }
          }
        }
        if (extra.length > bestTeams.length) bestTeams = extra;
      }
      if (bestTeams.length) {
        bestTeams.sort((a, b) => a.y - b.y || a.x - b.x);
        bestTeams.forEach((t, idx) => {
          t.label = 'T' + String(idx + 1).padStart(2, '0');
          t.seats = [];
          for (let k = 0; k < 3; k++) {
            const cx = r2(t.x + 0.36 + k * 0.74 - 0.25);
            t.seats.push({ x: cx, y: r2(t.y - 0.48), w: 0.48, d: 0.46, row: idx + 1, facing: 'S' });
            t.seats.push({ x: cx, y: r2(t.y + t.d + 0.02), w: 0.48, d: 0.46, row: idx + 1, facing: 'N' });
          }
          chairsAll.push(...t.seats);
          obstacles.push({ x: t.x, y: t.y - chairPad, w: t.w, d: t.d + chairPad * 2, ref: t.label });
        });
        seats = bestTeams.length * 6;
        const x0 = Math.min(...bestTeams.map(t => t.x)), x1 = Math.max(...bestTeams.map(t => t.x + t.w));
        const y0 = Math.min(...bestTeams.map(t => t.y - chairPad)), y1 = Math.max(...bestTeams.map(t => t.y + t.d + chairPad));
        add({
          zone: 'B', kind: 'teamblock', name: `团队协作桌（${bestTeams.length} 组 · ${seats} 人）`,
          price: 'F03', qtyOverride: bestTeams.length * 2, extraPrice: [{ code: 'F01', qty: seats }],
          x: x0, y: y0, w: x1 - x0, d: y1 - y0, h: 0.75, teams: bestTeams, flat: true
        });
      }
      if (seats < g) warnings.push(`协作桌只排下 ${seats} 位（${bestTeams.length} 组），少于 ${g} 人。`);
    } else if (n.seating === 'theater' || n.seating === 'classroom') {
      const classroom = n.seating === 'classroom';
      const runway=n.items?.find(i=>i.kind==='runway');
      const aisleSide=1.5,aisleMid=Math.max(clamp(n.aisle||(classroom?2.0:1.5),n.custom?1.5:1.2,5),runway?runway.w+1.5:0),chairW=.5,chairD=.5;
      const structCols = (v.columns || []).filter(c => c.kind !== 'tree');
      const hasCols = structCols.length > 0;
      const minColPitch = classroom ? 0.78 : 0.52;
      const minRowPitch = classroom ? 1.20 : 0.88;
      const basePitch=classroom ? .88 : .55, baseRow=classroom ? 1.55 : .95;
      const yStart=stage ? Math.max(stageFront+(n.custom?2.2:2.35), stage.y+stage.d+(classroom?3.0:3.25)) : 2.2;
      const yEnd = D - Math.max(backReserve, classroom ? 1.85 : backReserve) - (classroom ? 0.25 : consoleReserve);
      const availDepth = Math.max(2, yEnd - yStart);
      const midL = W / 2 - aisleMid / 2, midR = W / 2 + aisleMid / 2;
      const halfTargets = [Math.ceil(g / 2), Math.floor(g / 2)];
      // 检测 4 列对称柱网（如黑客松 4 列 × 3 排）：左右各一半整齐排在左两列柱子中间与右两列柱子中间，中间两列柱子之间留直通舞台的主通道
      const colXs = [...new Set(structCols.map(c => c.x))].sort((a, b) => a - b);
      const colW0 = structCols[0]?.w || 0.8;
      let bayL = null, bayR = null;
      if (colXs.length === 4) {
        const l0 = r2(colXs[0] + colW0 + 0.62), l1 = r2(colXs[1] - 0.62);
        const r0 = r2(colXs[2] + colW0 + 0.62), r1 = r2(colXs[3] - 0.62);
        const bayW = Math.min(l1 - l0, r1 - r0);
        if (bayW >= minColPitch * 4 && (colXs[2] - (colXs[1] + colW0)) >= 2.0) {
          bayL = [l0, l1]; bayR = [r0, r1];
        }
      }
      const xL = bayL ? bayL[0] : aisleSide;
      const xR = bayR ? bayR[1] : W - aisleSide;
      const half = bayL ? Math.min(bayL[1] - bayL[0], bayR[1] - bayR[0]) : (xR - xL - aisleMid) / 2;
      // 计算在安全下限（单人课桌排距 ≥1.20m、列距 ≥0.78m、保留柱周 0.6m 净空）下的物理上限，用于人数自适应压缩与超限提示
      const maxColsSafe = Math.min(16, Math.max(2, Math.floor(half / minColPitch)));
      const maxRowsSafe = Math.max(1, Math.floor(availDepth / minRowPitch) + 1);
      const maxPhysicalCap = maxColsSafe * maxRowsSafe * 2;
      // 需求超过宽松容量时自动在安全下限内压缩列距/排距，充分用满前后空间，不静默少排
      const looseCap = Math.max(1, Math.floor(half / basePitch)) * Math.max(1, Math.floor(availDepth / baseRow) + 1) * 2;
      const needCompact = g > looseCap;
      let pitch = n.colPitch > 0 ? Math.max(minColPitch, n.colPitch) : (needCompact ? minColPitch : basePitch);
      let row = n.rowPitch > 0 ? Math.max(minRowPitch, n.rowPitch) : (needCompact ? minRowPitch : baseRow);
      let perHalf = Math.min(16, Math.max(1, Math.floor(half / pitch)));
      const ledTarget = fixedLed || items.find(i => i.kind === 'led') || backdrop;
      const segHitBox2D = (ax, ay, bx, by, x0, y0, x1, y1) => {
        let t0 = 0, t1 = 1;
        for (const [a, b, lo, hi] of [[ax, bx, x0, x1], [ay, by, y0, y1]]) {
          const dd = b - a;
          if (Math.abs(dd) < 1e-9) { if (a < lo || a > hi) return false; continue; }
          const tA = (lo - a) / dd, tB = (hi - a) / dd;
          t0 = Math.max(t0, Math.min(tA, tB)); t1 = Math.min(t1, Math.max(tA, tB));
          if (t0 > t1) return false;
        }
        return true;
      };
      const colSightBlocked = (sx, sy) => {
        if (!ledTarget || !hasCols || bayL) return false;
        const lcx = ledTarget.x + ledTarget.w / 2, lcy = ledTarget.y + ledTarget.d + 0.05;
        if (sy <= lcy + 0.5) return false;
        let hit = 0;
        for (let i = -4; i <= 4; i++) {
          const ex = lcx + i * ledTarget.w * 0.12;
          if (structCols.some(col => segHitBox2D(sx, sy, ex, lcy, col.x, col.y, col.x + col.w, col.y + col.d))) hit++;
        }
        return hit / 9 >= 0.2;
      };
      const naiveRows = Math.ceil(halfTargets[0] / Math.max(1, perHalf));
      const autoBalance = !n.rowPitch && !n.colPitch && halfTargets[0] >= 20 && naiveRows * row < availDepth * 0.52;
      if (wantSpread || bayL || needCompact || autoBalance) {
        // 齐整方阵铺排：选择最优 (colsPerHalf, targetRows) 使左右两区成完美对称矩形并均匀铺满前后纵深
        const fill = clamp(n.fillRatio || (needCompact ? 0.98 : n.spread === 'full' ? 0.94 : autoBalance ? 0.72 : 0.88), 0.55, 0.99);
        const effMinCol = needCompact ? minColPitch : basePitch;
        const effMinRow = needCompact ? minRowPitch : baseRow;
        const maxCols = Math.min(16, Math.max(2, Math.floor(half / effMinCol)));
        const maxRows = Math.max(1, Math.floor(availDepth / effMinRow) + 1);
        let bestCols = clamp(Math.ceil(halfTargets[0] / maxRows), 2, maxCols);
        let bestRows = Math.min(maxRows, Math.ceil(halfTargets[0] / bestCols));
        let bestScore = Infinity;
        for (let c = Math.max(2, Math.ceil(halfTargets[0] / maxRows)); c <= maxCols; c++) {
          const rNeeded = Math.ceil(halfTargets[0] / c);
          if (rNeeded > maxRows) continue;
          const remainder = c * rNeeded - halfTargets[0];
          const rowGap = rNeeded > 1 ? (availDepth * fill) / (rNeeded - 1) : effMinRow;
          const idealGap = needCompact ? 1.38 : (classroom ? 1.70 : 1.25);
          const score = remainder * 14 + Math.abs(rowGap - idealGap) * 8;
          if (score < bestScore) { bestScore = score; bestCols = c; bestRows = rNeeded; }
        }
        perHalf = bestCols;
        if (!n.colPitch) pitch = clamp(half / Math.max(perHalf, 1), effMinCol, classroom ? 1.02 : 0.95);
        if (!n.rowPitch) row = bestRows > 1 ? clamp((availDepth * fill) / (bestRows - 1), effMinRow, classroom ? 2.05 : 1.65) : effMinRow;
      }
      const blocks = [[], []];
      const tryFill = (skipSight, pUse = pitch, rUse = row, colsUse = perHalf, bxL = xL, bxR = xR) => {
        blocks[0] = []; blocks[1] = []; seats = 0;
        const rowsUse = Math.max(1, Math.floor((yEnd - yStart) / rUse) + 1);
        const candidates = [[], []];
        const spanW = colsUse * pUse;
        const leftStartX = bayL ? r2((bayL[0] + bayL[1] - spanW) / 2) : null;
        const rightStartX = bayR ? r2((bayR[0] + bayR[1] - spanW) / 2) : null;
        const deskW = Math.min(0.8, r2(pUse - 0.02));
        for (let r = 0; r < rowsUse; r++) {
          const y = r2(yStart + r * rUse);
          if (y + chairD > yEnd + 0.05) break;
          for (let s = 0; s < colsUse; s++) {
            const xLpos = bayL ? r2(leftStartX + s * pUse + (pUse - chairW) / 2) : r2(midL - (s + 1) * pUse + (pUse - chairW) / 2);
            const xRpos = bayR ? r2(rightStartX + s * pUse + (pUse - chairW) / 2) : r2(midR + s * pUse + (pUse - chairW) / 2);
            const cL = { x: xLpos, y, w: chairW, d: chairD, row: r + 1 };
            const cR = { x: xRpos, y, w: chairW, d: chairD, row: r + 1 };
            const fpL = classroom ? { x: cL.x - (deskW - chairW) / 2, y: cL.y - 0.54, w: deskW, d: 1.04 } : cL;
            const fpR = classroom ? { x: cR.x - (deskW - chairW) / 2, y: cR.y - 0.54, w: deskW, d: 1.04 } : cR;
            const okL = xLpos >= (bayL ? bayL[0] : bxL) - 0.05 && (!bayL || xLpos + chairW <= bayL[1] + 0.05) && isFree(fpL, 0.02) && (!skipSight || !colSightBlocked(cL.x + chairW / 2, cL.y + chairD / 2));
            const okR = xRpos >= (bayR ? bayR[0] : midR) - 0.05 && xRpos + chairW <= (bayR ? bayR[1] : bxR) + 0.05 && isFree(fpR, 0.02) && (!skipSight || !colSightBlocked(cR.x + chairW / 2, cR.y + chairD / 2));
            if (okL) candidates[0].push(cL);
            if (okR) candidates[1].push(cR);
          }
        }
        // 左右两侧各按目标人数均匀取满，若一侧不足由另一侧补齐
        for (let side = 0; side < 2; side++) {
          const list = candidates[side];
          const take = Math.min(list.length, halfTargets[side]);
          for (let i = 0; i < take; i++) { blocks[side].push(list[i]); seats++; }
        }
        for (let side = 0; side < 2 && seats < g; side++) {
          const list = candidates[side];
          for (let i = blocks[side].length; i < list.length && seats < g; i++) { blocks[side].push(list[i]); seats++; }
        }
      };
      tryFill(true);
      if (seats < g) {
        // 压到安全下限（单人课桌 0.78×1.20m，保留柱周 0.6m 净空）再排满左右两区
        tryFill(true, minColPitch, minRowPitch, maxColsSafe, xL, xR);
      }
      if (seats < g && !bayL) {
        tryFill(false, minColPitch, minRowPitch, Math.min(16, Math.floor((W - 2 * aisleSide - aisleMid) / 2 / minColPitch)), aisleSide, W - aisleSide);
      }
      blocks.forEach((cs, side) => {
        if (!cs.length) return;
        const x0 = Math.min(...cs.map(c => c.x)), x1 = Math.max(...cs.map(c => c.x + c.w));
        const y0 = Math.min(...cs.map(c => c.y)), y1 = Math.max(...cs.map(c => c.y + c.d));
        const rows = new Set(cs.map(c => c.row)).size;
        const blk = add({ zone: 'B', kind: 'seatblock', name: (side ? '右' : '左') + `区座椅（${rows} 排）`, price: 'F01', x: x0, y: y0, w: x1 - x0, d: y1 - y0, h: 0.85, chairs: cs, qtyOverride: cs.length, flat: true });
        if (classroom) {
          blk.extraPrice = [{ code:'F03', qty:cs.length }];
          blk.name = (side?'右':'左')+'区课桌式赛位';
        }
        cs.forEach(c => obstacles.push({ x: c.x, y: c.y, w: c.w, d: c.d, ref: blk.id }));
        chairsAll.push(...cs);
      });
      if (seats < g) {
        const capShown = Math.max(seats, maxPhysicalCap);
        warnings.push(`当前场地在保留柱周 0.6m 净空与安全排距（≥${minRowPitch}m）下最多可排 ${capShown} 人（当前需求 ${g} 人，实排 ${seats} 人）。可选方案：① 将人数减至 ${capShown} 人以内；② 更换更大的场地。`);
      }
      if (n.carpet && seats) {
        const cy0 = stageFront - 0.9 + 0.9, cy1 = Math.max(...chairsAll.map(c => c.y + c.d));
        add({ zone: 'B', kind: 'carpet', name: '中央过道红毯', price: 'P01', x: W / 2 - 0.6, y: stage ? stage.y + stage.d + 0.9 : cy0, w: 1.2, d: r2(cy1 - (stage ? stage.y + stage.d + 0.9 : cy0)), h: 0.01, flat: true });
      }
      const firstRow = chairsAll.filter(c => c.row === 1).length;
      if (firstRow) add({ zone: 'E', kind: 'seatcard', name: '嘉宾席座位贴', price: 'G03', x: Math.min(...chairsAll.filter(c => c.row === 1).map(c => c.x)), y: yStart, w: 0.3, d: 0.3, h: 0, flat: true, hidden: true, refs: items.filter(i => i.kind === 'seatblock').map(i => i.id), qtyOverride: firstRow });
    } else if (n.seating === 'banquet') {
      const tr = 1.8;
      const needTables = Math.max(1, Math.ceil(g / 10));
      const yStart = stageFront + (n.custom ? 2.9 : 1.5), yEnd = D - backReserve - consoleReserve;
      const usableD = Math.max(tr + 1, yEnd - yStart);
      const ramp = items.find(i => i.kind === 'runway');
      const gap = Math.max((n.aisle || 1.5) + 1.4, ramp ? ramp.w + 3.2 : 2.8);
      const customRowPitch = Number.isFinite(n.rowPitch) && n.rowPitch >= 3.4 ? clamp(n.rowPitch, 3.4, 8.2) : null;
      const customColPitch = Number.isFinite(n.colPitch) && n.colPitch >= 3.4 ? clamp(n.colPitch, 3.4, 6.2) : null;
      const basePitchX = customColPitch || 3.8;
      const basePitchY = customRowPitch || (n.custom ? ({ compact: 3.4, spacious: 4.6, balanced: 4.0 }[n.arrangement] || 4.0) : 3.6);
      const sideW = Math.max(0, W / 2 - gap / 2 - 1.2);
      const maxColsPerSide = Math.max(1, Math.floor((sideW - tr) / 3.4) + 1);
      // 根据人数与场地纵横比自动选择每侧列数，确保圆桌在左右两翼对称排布且均匀铺满纵深，避免挤在中段留大片空地
      let colsPerSide = Math.min(maxColsPerSide, Math.max(1, Math.round(Math.sqrt(needTables * W / Math.max(D, 1)) / 2)));
      while (colsPerSide > 1 && Math.ceil(needTables / (colsPerSide * 2)) < 3 && Math.ceil(needTables / ((colsPerSide - 1) * 2)) * 3.5 <= usableD) {
        colsPerSide--;
      }
      while (colsPerSide < maxColsPerSide && Math.ceil(needTables / (colsPerSide * 2)) * 3.4 > usableD) {
        colsPerSide++;
      }
      const targetRows = Math.max(1, Math.ceil(needTables / (colsPerSide * 2)));
      const targetFill = n.fillRatio ? clamp(n.fillRatio, 0.55, 0.96) : (n.spread === 'full' ? 0.9 : n.spread === 'spacious' ? 0.86 : 0.8);
      const spreadPitchY = targetRows > 1 ? clamp(((usableD - tr) * targetFill) / (targetRows - 1), 3.5, 8.2) : basePitchY;
      const pitchY = customRowPitch ? customRowPitch : Math.max(basePitchY, spreadPitchY);
      const pitchX = customColPitch || (colsPerSide > 1 ? clamp((sideW - tr - 0.8) / (colsPerSide - 1), 3.4, Math.max(basePitchX, 5.6)) : basePitchX);
      const tableX = [], overflow = [];
      for (let c = 0; c < colsPerSide; c++) {
        const dx = gap / 2 + tr + c * pitchX;
        if (W / 2 - dx >= 1.1 && W / 2 + dx <= W - 1.1) tableX.push(r2(W / 2 - dx), r2(W / 2 + dx - tr));
      }
      for (let c = colsPerSide; c < maxColsPerSide; c++) {
        const dx = gap / 2 + tr + c * 3.4;
        if (W / 2 - dx >= 1.1 && W / 2 + dx <= W - 1.1) overflow.push(r2(W / 2 - dx), r2(W / 2 + dx - tr));
      }
      const actualSpan = (targetRows - 1) * pitchY + tr;
      const yOffset = actualSpan < usableD - 2.0 ? r2(Math.min(1.8, (usableD - actualSpan) * 0.22)) : 0;
      const fillBanquet = (cols, overCols, pY, yOff) => {
        const placed = [];
        let cnt = 0;
        const localObs = [];
        for (const columns of [cols, overCols]) for (let y = yStart + yOff; y + tr <= yEnd + 0.05 && cnt < g; y += pY) {
          for (const x of columns) {
            if (cnt >= g) break;
            const r = { x: r2(x), y: r2(y), w: tr, d: tr };
            if (!isFree(r, n.custom ? .75 : .65) || localObs.some(o => overlap(o, r, 0.75))) continue;
            placed.push(r); cnt += 10; localObs.push(r);
          }
        }
        return { placed, cnt };
      };
      let res = fillBanquet(tableX, overflow, pitchY, yOffset);
      // 若疏朗铺排在较小场馆放不下全部宾客，自动回退紧凑 3.4m 桌距确保不丢座
      if (res.cnt < g) {
        const compactCols = [];
        for (let dx = tr + gap / 2; W / 2 - dx >= 1.1; dx += 3.4) compactCols.push(r2(W / 2 - dx), r2(W / 2 + dx - tr));
        const fallback = fillBanquet(compactCols, [], 3.4, 0);
        if (fallback.cnt > res.cnt) res = fallback;
      }
      const tables = res.placed;
      seats += res.cnt;
      for (const r of tables) obstacles.push(r);
      if (tables.length) {
        const x0 = Math.min(...tables.map(c => c.x)), x1 = Math.max(...tables.map(c => c.x + c.w));
        const y0 = Math.min(...tables.map(c => c.y)), y1 = Math.max(...tables.map(c => c.y + c.d));
        add({ zone: 'B', kind: 'tableblock', name: `宴会圆桌（${tables.length} 桌）`, price: 'F04', x: x0, y: y0, w: x1 - x0, d: y1 - y0, h: 0.75, tables, qtyOverride: tables.length, flat: true });
        add({ zone: 'B', kind: 'chairsx', name: '宴会椅', price: 'F01', x: x0, y: y0, w: 0.5, d: 0.5, h: 0.85, hidden: true, flat: true, refs: items.filter(i => i.kind === 'tableblock').map(i => i.id), qtyOverride: tables.length * 10 });
        // 若有花艺拱门且落在桌席之前，安全顺延到桌席后沿，避免遮挡后排圆桌看舞台主屏的视线
        const archItem = items.find(i => i.kind === 'weddingArch');
        const rampItem = items.find(i => i.kind === 'runway');
        if (archItem && archItem.y < y1 + 0.5 && y1 + 0.8 + archItem.d <= D - 2.2) {
          const nextY = r2(y1 + 0.8);
          const archSlot = { x: archItem.x, y: nextY, w: archItem.w, d: archItem.d };
          if (isFree(archSlot, 0.05)) {
            archItem.y = nextY;
            if (rampItem && rampItem.y + rampItem.d < archItem.y - 0.1) rampItem.d = r2(archItem.y - 0.22 - rampItem.y);
          }
        }
      }
      if (seats < g) warnings.push(`圆桌只排下 ${seats} 位，少于 ${g} 人。`);
    } else {
      // 站立观演区（地面区域，不计费）
      if (stage&&!n.custom) {
        const kc = (v.keepClear || [])[0];
        const standY = stage.y + stage.d + 3.0;
        const maxD = Math.max(3.2, D - standY - (n.booths > 0 ? 3.8 : 1.0));
        const needArea = g / 2;
        let sw = Math.min(W - 4, Math.max(stage.w + 8, Math.ceil(needArea / Math.max(3.5, maxD * 0.85))));
        let sd = clamp(needArea / sw, 3.2, maxD);
        if (sw * sd * 2 < g && sw < W - 2) { sw = Math.min(W - 2, Math.ceil(needArea / sd)); }
        const cap = Math.floor(sw * r1(sd) * 2);
        add({ zone: 'B', kind: 'standing', name: `站立观演区（约 ${Math.min(cap, g)} 人，2 人/㎡）`, price: null, note: '地面区域，不计费', x: r2(W / 2 - sw / 2), y: r2(standY), w: r2(sw), d: r1(sd), h: 0, flat: true, capacity: cap });
        if (cap < g) warnings.push(`舞台前站立区约 ${r1(sw * sd)}㎡，按 2 人/㎡ 可容纳约 ${cap} 人，少于预计 ${g} 人；其余为在摊位区流动的客流，开幕仪式时请安保引导。`);
        if (kc && standY + sd > kc.y && standY < kc.y + kc.d) warnings.push(`站立区与“${kc.label}”有重叠：仪式期间观众可短时站立，但通道内不放任何物料，仪式后立即疏散保持畅通。`);
      }
      seats = 0;
    }

    /* G 控台：放在观众区后侧靠墙 */
    {
      const blocks = items.filter(i => ['seatblock', 'tableblock', 'teamblock', 'standing'].includes(i.kind));
      const back = blocks.length ? Math.max(...blocks.map(b => b.y + b.d)) : stageFront + 6;
      if (v.outdoor && stage) placeConsole(0.5, [0.5, W - 2.9, stage.x - 3.6, stage.x + stage.w + 1.2]);
      else placeConsole(back + 0.8);
    }

    /* C 入口签到 */
    function placeNearMain(w, d, dist, lateralList, margin) {
      for (const lat of lateralList) {
        for (const dd of [dist, dist + 1, dist + 2, dist - 0.5]) {
          let cx, cy;
          if (inward[0] === 0) { cx = mainC.x + lat; cy = mainC.y + inward[1] * dd; }
          else { cx = mainC.x + inward[0] * dd; cy = mainC.y + lat; }
          const r = { x: r2(cx - w / 2), y: r2(cy - d / 2), w, d };
          if (isFree(r, margin == null ? 0.4 : margin)) return r;
        }
      }
      return null;
    }
    if (n.arch && main) {
      const span = main.width + 1.2;
      const horiz = inward[0] === 0;
      const aw = horiz ? span : 0.6, ad = horiz ? 0.6 : span;
      let ax = horiz ? mainC.x - span / 2 : (inward[0] > 0 ? 0.8 : W - 1.4), ay = horiz ? (inward[1] > 0 ? 0.8 : D - 1.4) : mainC.y - span / 2;
      ax = clamp(ax, 0, W - aw); ay = clamp(ay, 0, D - ad);
      add({ zone: 'C', kind: 'arch', name: '入口桁架拱门', price: 'C03', x: ax, y: ay, w: aw, d: ad, h: 4.0, facing: inward[0] > 0 ? 'W' : inward[0] < 0 ? 'E' : inward[1] < 0 ? 'S' : 'N', flat: true, span: r1(span) });
    }
    if (n.signin && main) {
      const horiz = inward[0] === 0;
      const sw = horiz ? 3.0 : 0.6, sd = horiz ? 0.6 : 3.0;
      const left = main.wall==='bottom'||main.wall==='left' ? -1 : 1;
      const sign = n.signinSide==='left' ? left : -left;
      const offsets = n.signinSide ? [3,3.5,4,5,6,7,8,10].map(x=>x*sign) : [4,-4,5.5,-5.5,3,-3,7,-7,9.5,-9.5];
      let r = placeNearMain(sw,sd,n.signinSide?1.8:n.custom&&v.outdoor&&v.keepClear.length?6.2:2.2,offsets,0.25);
      if (!r) r = placeNearMain(sw, sd, 1.4, offsets, 0.2);
      if (!r && v.outdoor) r = placeNearMain(sw, sd, 7.2, [4, -4, 6, -6, 8, -8, 12, -12, 16, -16], 0.2);
      if (r) add({ zone: 'C', kind: 'signin', name: '签到台', price: 'C01', x: r.x, y: r.y, w: r.w, d: r.d, h: 1.05, facing: horiz ? (inward[1] < 0 ? 'S' : 'N') : (inward[0] > 0 ? 'W' : 'E') });
      else warnings.push('入口附近没有放下签到台的空位，请手动调整。');
    }
    /* D 打卡墙（空间偏紧时自动降级宽度/退距并扫描四周，不轻言放不下） */
    if (n.photoWall) {
      const pd = 0.4, ph = 2.5;
      let placed = null;
      const step = 0.5;
      for (const [pw, clearDist] of [[4.0, 2.5], [3.2, 2.0], [2.4, 1.6]]) {
        if (placed) break;
        const tries = [];
        if (!v.outdoor) {
          for (let y = D - backReserve - pw; y >= (stage ? stageFront + 1.5 : 0.8); y -= step) {
            tries.push({ x: 0.3, y, w: pd, d: pw, facing: 'E' });
            tries.push({ x: W - 0.3 - pd, y, w: pd, d: pw, facing: 'W' });
          }
          if (!stage) {
            for (let x = 0.8; x <= W - 0.8 - pw; x += step) {
              tries.push({ x, y: 0.3, w: pw, d: pd, facing: 'S' });
              tries.push({ x, y: D - 0.3 - pd, w: pw, d: pd, facing: 'N' });
            }
          }
        } else {
          for (let x = 4; x < W - 4 - pw; x += step) { tries.push({ x, y: 0.5, w: pw, d: pd, facing: 'S' }); }
          for (let x = 4; x < W - 4 - pw; x += step) { tries.push({ x, y: D - 0.9, w: pw, d: pd, facing: 'N' }); }
        }
        tries.sort((a, b) => Math.hypot(a.x - mainC.x, a.y - mainC.y) - Math.hypot(b.x - mainC.x, b.y - mainC.y));
        for (const t of tries) {
          const front = t.facing === 'E' ? { x: t.x + t.w, y: t.y, w: clearDist, d: t.d } : t.facing === 'W' ? { x: t.x - clearDist, y: t.y, w: clearDist, d: t.d } : t.facing === 'S' ? { x: t.x, y: t.y + t.d, w: t.w, d: clearDist } : { x: t.x, y: t.y - clearDist, w: t.w, d: clearDist };
          if (isFree(t, 0.22) && isFree(front, 0.08)) { placed = t; break; }
        }
      }
      if (placed) add({ zone: 'D', kind: 'photowall', name: '拍照打卡墙', price: 'C02', x: placed.x, y: placed.y, w: placed.w, d: placed.d, h: ph, facing: placed.facing });
      else warnings.push('没有找到能留出 2.5m 拍照距离的打卡墙位置，请手动调整。');
    }
    /* F 洽谈/导师席：沿后墙对称成排对齐 */
    if (n.desks > 0) {
      const dw = 1.8, dd = 0.6, gap = 0.9;
      let k = 0;
      const y = D - 0.35 - dd;
      const xs = [];
      const midSkip = Math.max((n.aisle || 1.5) / 2 + 0.25, 1.0);
      for (let step = 0; step < Math.ceil(W / (dw + gap)); step++) {
        const xl = r2(W / 2 - midSkip - dw - step * (dw + gap));
        const xr = r2(W / 2 + midSkip + step * (dw + gap));
        if (xl >= 0.6) xs.push(xl);
        if (xr + dw <= W - 0.6) xs.push(xr);
      }
      for (const x of xs) {
        if (k >= n.desks) break;
        const r = { x, y: y - 0.7, w: dw, d: dd + 0.7 };
        if (!isFree(r, 0.2)) continue;
        k++;
        add({ zone: 'F', kind: 'desk', name: `${n.deskPrefix}${String(k).padStart(2, '0')} 洽谈/答疑席`, label: `${n.deskPrefix}${String(k).padStart(2, '0')}`, price: 'F03', x, y, w: dw, d: dd, h: 0.75, facing: 'N', deskChairs: 2 });
        obstacles.push({ x, y: y - 0.7, w: dw, d: 0.7 });
      }
      if (k) add({ zone: 'F', kind: 'deskchairs', name: '洽谈席座椅', price: 'F01', x: 0, y: 0, w: 0.5, d: 0.5, h: 0.85, hidden: true, flat: true, refs: items.filter(i => i.kind === 'desk').map(i => i.id), qtyOverride: k * 2 });
      if (k < n.desks) warnings.push(`洽谈席只放下 ${k} 个（需要 ${n.desks} 个）。`);
    }
    /* F 市集帐篷 */
    if (n.booths > 0) {
      const tw = 3, td = 3, gap = 0.5;
      let k = 0;
      const kc = (v.keepClear || [])[0];
      const rows=n.custom&&v.outdoor?[D-8.6,.5,D-13.6,5.5]:[D-.5-td,.5];
      if (kc && kc.y - td - 0.4 > 4) rows.push(r1(kc.y - td - 0.4));
      const placedTents = [];
      for (const y of rows) {
        for (let x = 0.5; x + tw <= W - 0.5 && k < n.booths; x += 0.5) {
          const r = { x, y, w: tw, d: td };
          // 避开舞台中轴主通道，使市集摊位在主轴两侧整齐成排
          if (stage && y >= stage.y + stage.d && Math.abs(x + tw / 2 - axisX) < tw / 2 + aisleClear / 2 + 0.15) continue;
          if (!isFree(r, 0.3)) continue;
          if (y > 2 && y < D / 2 && items.some(i => i.kind === 'standing' && overlap(r, i, 0.5))) continue;
          // 帐篷前留 1.5m 逛摊空间
          k++;
          placedTents.push(add({ zone: 'F', kind: 'tent', name: `市集摊位 ${String(k).padStart(2, '0')}`, label: String(k).padStart(2, '0'), price: 'F05', x, y, w: tw, d: td, h: 2.6, facing: y < D / 2 ? 'S' : 'N' }));
          x += tw + gap - 0.5;
        }
      }
      if (k) add({ zone: 'F', kind: 'tenttables', name: '摊位长条桌', price: 'F03', x: 0, y: 0, w: 1.8, d: 0.6, h: 0.75, hidden: true, flat: true, refs: items.filter(i => i.kind === 'tent').map(i => i.id), qtyOverride: k });
      if (k < n.booths) warnings.push(`帐篷只放下 ${k} 顶（需要 ${n.booths} 顶），其余可放到相邻街段。`);
    }
    /* G 茶歇（3.6m 放不下时自动降级 1.8m 单桌沿墙放置） */
    if (n.tea) {
      const tryTea = (tw, td) => {
        for (let y = D - backReserve - 0.5; y > stageFront + 1.5; y -= 0.5) {
          for (const x of [0.35, W - 0.35 - td]) {
            const c = { x, y: y - tw, w: td, d: tw };
            const front = { x: x < W / 2 ? x + td : x - 1.2, y: y - tw, w: 1.2, d: tw };
            if (isFree(c, 0.25) && isFree(front, 0)) return { ...c, facing: x < W / 2 ? 'E' : 'W', tables: tw >= 3 ? 2 : 1 };
          }
        }
        // 也尝试靠后墙或前侧墙横放
        for (const y of [D - 0.35 - td, 0.35]) {
          for (let x = 0.6; x + tw <= W - 0.6; x += 0.6) {
            const c = { x, y, w: tw, d: td };
            const front = { x, y: y < D / 2 ? y + td : y - 1.2, w: tw, d: 1.2 };
            if (isFree(c, 0.25) && isFree(front, 0)) return { ...c, facing: y < D / 2 ? 'S' : 'N', tables: tw >= 3 ? 2 : 1 };
          }
        }
        return null;
      };
      const r = tryTea(3.6, 0.6) || tryTea(1.8, 0.6);
      if (r) add({ zone: 'G', kind: 'tea', name: `茶歇台（${r.tables} 张长条桌）`, price: 'T01', x: r.x, y: r.y, w: r.w, d: r.d, h: 0.75, facing: r.facing, extraPrice: [{ code: 'F03', qty: r.tables }] });
      else warnings.push('茶歇台没有找到合适位置。');
    }
    /* E 导视物料：易拉宝与导视牌一律沿墙或入口两侧对称贴边放置，严禁散落场中 */
    const rollN = n.custom ? n.rollups : (n.rollups || (g > 200 ? 6 : 4));
    let rk = 0;
    const rollSlots = [];
    if (main) {
      const horiz = inward[0] === 0;
      const wallOffset = 0.42;
      // 入口两侧优先成对镜像放置，避免一边被签到台占住而全部挤到另一侧
      for (const lat of [2.8, 4.4, 6.2, 7.8]) {
        const sR = horiz
          ? { x: r2(mainC.x + lat - 0.4), y: r2(main.wall === 'bottom' ? D - wallOffset - 0.4 : wallOffset), w: 0.8, d: 0.4, facing: main.wall === 'bottom' ? 'N' : 'S' }
          : { x: r2(main.wall === 'left' ? wallOffset : W - wallOffset - 0.4), y: r2(mainC.y + lat - 0.4), w: 0.4, d: 0.8, facing: main.wall === 'left' ? 'E' : 'W' };
        const sL = horiz
          ? { x: r2(mainC.x - lat - 0.4), y: sR.y, w: 0.8, d: 0.4, facing: sR.facing }
          : { x: sR.x, y: r2(mainC.y - lat - 0.4), w: 0.4, d: 0.8, facing: sR.facing };
        if (isFree(sL, 0.35) && isFree(sR, 0.35)) rollSlots.push(sL, sR);
      }
    }
    for (let y = r2(stageFront + 2.0); y <= D - 3.0; y = r2(y + 3.2)) {
      rollSlots.push({ x: 0.35, y, w: 0.4, d: 0.8, facing: 'E' }, { x: r2(W - 0.75), y, w: 0.4, d: 0.8, facing: 'W' });
    }
    for (const s of rollSlots) {
      if (rk >= rollN) break;
      if (isFree(s, 0.35)) { rk++; add({ zone: 'E', kind: 'rollup', name: `易拉宝 ${rk}`, price: 'G01', x: s.x, y: s.y, w: s.w, d: s.d, h: 2.0, facing: s.facing }); }
    }
    // 导视牌：仅贴门边墙面放置，绝不向场地中心螺旋散落
    const guideDoors = (v.doors || []).map(d0 => ({ label: d0.main ? '欢迎/活动导览' : '出口方向', door: d0 }));
    guideDoors.slice(0, n.custom ? n.guides : (n.guides || 4)).forEach(gt => {
      const dr = gt.door;
      const horiz = dr.wall === 'top' || dr.wall === 'bottom';
      const c = dr.pos + dr.width / 2;
      const tries = [];
      for (const side of [1, -1]) {
        for (const off of [dr.width / 2 + 0.55, dr.width / 2 + 1.25]) {
          if (horiz) {
            const y = dr.wall === 'bottom' ? D - 0.65 : 0.25;
            tries.push({ x: r2(c + side * off - 0.3), y: r2(y), w: 0.6, d: 0.4, facing: dr.wall === 'bottom' ? 'N' : 'S' });
          } else {
            const x = dr.wall === 'left' ? 0.25 : W - 0.65;
            tries.push({ x: r2(x), y: r2(c + side * off - 0.3), w: 0.4, d: 0.6, facing: dr.wall === 'left' ? 'E' : 'W' });
          }
        }
      }
      const ok = tries.find(r => isFree(r, 0.2));
      if (ok) add({ zone: 'E', kind: 'guide', name: `导视牌（${gt.label}）`, price: 'G02', x: ok.x, y: ok.y, w: ok.w, d: ok.d, h: 1.6, facing: ok.facing });
    });
    // 绿植：舞台两侧
    if (stage && !v.outdoor&&!n.custom) {
      [[stage.x - 1.0, stage.y + stage.d + 0.2], [stage.x + stage.w + 0.4, stage.y + stage.d + 0.2]].forEach(([x, y], i) => {
        const r = { x, y, w: 0.6, d: 0.6 };
        if (isFree(r, 0.05)) add({ zone: 'G', kind: 'plant', name: `绿植（${i ? '右' : '左'}）`, price: 'P03', x, y, w: 0.6, d: 0.6, h: 1.2 });
      });
    }

    /* 通用代理点位微调（模型在审查轮中移动/移除任意内置点位，安全校验不越界不碰门柱） */
    if (n.pointMoves && typeof n.pointMoves === 'object') {
      const staticObs = [
        ...(v.columns || []).map(c => ({ x: c.x - (c.kind === 'tree' ? 0 : 0.6), y: c.y - (c.kind === 'tree' ? 0 : 0.6), w: c.w + (c.kind === 'tree' ? 0 : 1.2), d: c.d + (c.kind === 'tree' ? 0 : 1.2) })),
        ...(v.fixed || []),
        ...doorZones,
        ...(v.keepClear || [])
      ];
      const posAnchor = (pos, w, d) => {
        const m = 0.4;
        const map = {
          left: [m, D / 2 - d / 2], right: [W - m - w, D / 2 - d / 2],
          front: [W / 2 - w / 2, m], back: [W / 2 - w / 2, D - m - d],
          frontLeft: [m, m], frontRight: [W - m - w, m],
          backLeft: [m, D - m - d], backRight: [W - m - w, D - m - d],
          center: [W / 2 - w / 2, D / 2 - d / 2]
        };
        return map[pos] || null;
      };
      for (const [pid, mv] of Object.entries(n.pointMoves)) {
        const idx = items.findIndex(it => it.id === pid);
        if (idx < 0) continue;
        if (mv.remove) { items.splice(idx, 1); continue; }
        const it = items[idx];
        const coords = (Number.isFinite(mv.x) && Number.isFinite(mv.y)) ? [mv.x, mv.y] : posAnchor(mv.position, it.w, it.d);
        if (!coords) continue;
        const nx = r2(clamp(coords[0], 0.25, W - it.w - 0.25)), ny = r2(clamp(coords[1], 0.25, D - it.d - 0.25));
        const cand = { x: nx, y: ny, w: it.w, d: it.d };
        const hitsStatic = staticObs.some(o => overlap(cand, o, 0.05));
        const hitsOther = items.some(o => o !== it && !o.hidden && !o.flat && overlap(cand, o, 0.05));
        if (!hitsStatic && !hitsOther) { it.x = nx; it.y = ny; }
      }
    }
    const checks = checkPlan({ venue: v, needs: n, items, chairs: chairsAll });
    if(n.custom&&checks.some(c=>!c.ok))throw Error('请调整场地：'+checks.filter(c=>!c.ok).map(c=>c.name+' '+c.detail).join('；'));
    return { venue: v, needs: n, items, seats, warnings, checks, chairs: chairsAll, createdAt: Date.now() };
  }


  /* ---------------- 校验（自动布点和手动拖点后都会跑） ---------------- */
  function checkPlan(plan) {
    const v = plan.venue, n = plan.needs, items = plan.items, W = v.W, D = v.D, chairsAll = plan.chairs || [];
    const boothSmall = Math.min(W, D) < 6;
    const doorDepth = dr => boothSmall ? (dr.main ? 0.55 : 0.45) : (dr.exit ? 2.0 : 1.5);
    const doorZones = (v.doors || []).map(dr => Object.assign(doorRect(v, dr, doorDepth(dr)), { ref: dr.id, door: true, depth: doorDepth(dr), label: dr.label }));
    const checks = [];
    const solid = items.filter(i => !i.hidden && i.kind !== 'standing' && i.kind !== 'carpet');
    const hitsZone = (it, z, m = 0) => it.kind === 'seatblock' ? (it.chairs || []).some(c => overlap(c, z, m)) : it.kind === 'tableblock' ? (it.tables || []).some(t => overlap(t, z, m)) : it.kind === 'teamblock' ? (it.teams || []).some(t => overlap({ x: t.x, y: t.y - 0.5, w: t.w, d: t.d + 1.0 }, z, m)) : overlap(it, z, m);
    doorZones.forEach(z => {
      const hit = solid.filter(i => hitsZone(i, z) && i.kind !== 'arch');
      checks.push({ name: `${z.ref}${z.label ? '（' + z.label + '）' : ''} 门口 ${z.depth}m 净空`, ok: hit.length === 0, detail: hit.map(h => h.id).join(',') });
    });
    (v.keepClear || []).forEach(k => {
      const hit = solid.filter(i => hitsZone(i, k) && !i.flat);
      checks.push({ name: k.label, ok: hit.length === 0, detail: hit.map(h => h.id).join(',') });
    });
    const outside = items.filter(i => !i.hidden && (i.x < -0.01 || i.y < -0.01 || i.x + i.w > W + 0.01 || i.y + i.d > D + 0.01));
    checks.push({ name: '所有点位在场地范围内', ok: outside.length === 0, detail: outside.map(i => i.id).join(',') });
    const cols = (v.columns || []);
    const colHit = items.filter(i => !i.hidden && (!i.flat || ['seatblock', 'tableblock', 'teamblock'].includes(i.kind)) && cols.some(c => hitsZone(i, c, c.kind === 'tree' ? 0 : 0.58)));
    checks.push({ name: '点位不压柱子且柱周留 0.6m 净空', ok: colHit.length === 0, detail: colHit.map(i => i.id).join(',') });
    const hard = items.filter(i => !i.hidden && !i.flat && !['standing', 'carpet', 'seatblock', 'tableblock', 'teamblock', 'truss', 'speaker', 'led'].includes(i.kind));
    const clash = [];
    for (let i = 0; i < hard.length; i++) for (let j = i + 1; j < hard.length; j++) if (overlap(hard[i], hard[j], -0.02)) clash.push(hard[i].id + '/' + hard[j].id);
    checks.push({ name: '实体物料互不重叠', ok: clash.length === 0, detail: clash.slice(0, 6).join('，') });
    if (['classroom','theater'].includes(n.seating) && chairsAll.length) {
      const aisle = clamp(n.aisle||1.5,1.2,5);
      const clear = chairsAll.every(c=>c.x>=1.39 && c.x+c.w<=W-1.39 && Math.abs(c.x+c.w/2-W/2)>=aisle/2+c.w/2-.01);
      checks.push({name:`中央过道 ${aisle} m、两侧过道 ≥1.4 m`,ok:clear,detail:clear?'':'检查座椅位置'});
    }
    return checks;
  }

  /* ---------------- 物料清单 ---------------- */
  function qtyFor(item, p) {
    if (item.qtyOverride != null) return item.qtyOverride;
    if (item.qty != null) return item.qty;
    if (!p) return 1;
    switch (p.basis) {
      case 'floor': return r2(item.w * item.d);
      case 'face': return r2(Math.max(item.w, item.d) * item.h);
      case 'length': return r2(Math.max(item.w, item.d));
      case 'skirt': return r2(item.w + item.d * 2);
      default: return 1;
    }
  }
  function sizeText(item) {
    if (item.kind === 'seatblock') return `座椅 500×500×850（${item.chairs.length} 把，排距 950）`;
    if (item.kind === 'tableblock') return `Φ1800×750（${item.tables.length} 桌）`;
    if (item.kind === 'teamblock') return `协作拼桌 2200×1100×750（${item.teams.length} 组 · ${item.teams.length * 6} 座）`;
    return `${mm(item.w)}×${mm(item.d)}×${mm(item.h)}`;
  }
  function priceMap(prices) { const m = {}; prices.forEach(p => { m[p.code] = p; }); return m; }

  function materials(plan, prices) {
    const pm = priceMap(prices);
    const rows = [];
    const key = (code, size) => code + '|' + size;
    const idx = {};
    plan.items.forEach(it => {
      const list = [];
      if (it.price) list.push({ code: it.price, qty: qtyFor(it, pm[it.price]) });
      (it.extraPrice || []).forEach(e => list.push(e));
      list.forEach(({ code, qty }) => {
        const p = pm[code];
        if (!p) return;
        const size = code === 'F01' ? '500×500×850' : code === 'F03' && it.kind !== 'desk' ? '1800×600×750' : code === 'G03' ? '100×200' : (it.hidden ? sizeText(it) : sizeText(it));
        const k = key(code, size);
        if (!idx[k]) { idx[k] = { code, name: it.customGroup&&code===it.price?it.customGroup:p.name, size, material: p.material, qty: 0, unit: p.unit.replace(/·天$/, ''), priceUnit: p.unit, points: [], basis: p.basis, notes: [] }; rows.push(idx[k]); }
        const row = idx[k];
        row.qty = r2(row.qty + qty);
        row.points.push(...(it.refs || [it.id]));
        if (it.note) row.notes.push(it.note);
      });
      if (!it.price && !it.hidden) {
        const k = key('-', (it.customGroup||it.kind)+sizeText(it));
        if (!idx[k]) { idx[k] = { code: '—', name: it.customGroup||it.name.replace(/（.*$/, '').replace(/^[左右]/, ''), size: sizeText(it), material: it.note || '—', qty: 0, unit: '个', priceUnit: '', points: [], basis: 'count', notes: [] }; rows.push(idx[k]); }
        idx[k].qty += it.kind === 'standing' ? 0 : 1; idx[k].points.push(it.id);
        if (it.kind === 'standing') { idx[k].unit = '㎡'; idx[k].qty = r2(it.w * it.d); }
      }
    });
    rows.forEach((r, i) => { r.no = i + 1; r.pointText = compressIds(r.points); r.qtyText = (r.basis === 'face' || r.basis === 'floor') ? `${r.qty}` : `${r.qty}`; });
    return rows;
  }
  function compressIds(ids) {
    const u = [...new Set(ids)];
    const byZ = {};
    u.forEach(id => { const z = id[0], n = +id.slice(1); (byZ[z] = byZ[z] || []).push(n); });
    const out = [];
    Object.keys(byZ).sort().forEach(z => {
      const ns = byZ[z].sort((a, b) => a - b);
      let s = ns[0], p = ns[0];
      const flush = () => out.push(s === p ? z + String(s).padStart(2, '0') : `${z}${String(s).padStart(2, '0')}–${z}${String(p).padStart(2, '0')}`);
      for (let i = 1; i < ns.length; i++) { if (ns[i] === p + 1) p = ns[i]; else { flush(); s = p = ns[i]; } }
      flush();
    });
    return out.join('、');
  }

  /* ---------------- 报价核算（全部以“分”为单位的整数运算） ---------------- */
  function quote(plan, prices, settings) {
    settings = Object.assign({}, DEFAULT_SETTINGS, settings || {});
    const pm = priceMap(prices);
    const days = Math.max(1, plan.needs.days || 1);
    const mats = materials(plan, prices);
    const lines = [];
    const byCode = {};
    mats.forEach(m => { if (m.code !== '—') byCode[m.code] = (byCode[m.code] || 0) + m.qty; });
    const pushLine = (code, qty, basisText) => {
      const p = pm[code]; if (!p || !(qty > 0)) return;
      const qC = Math.round(qty * 100), pC = Math.round(p.price * 100), d = p.perDay ? days : 1;
      const amount = Math.round(qC * pC * d / 100);
      const range=p.marketRange;
      const comparable=Array.isArray(range)&&range.length===2&&range.every(Number.isFinite)&&range[0]>=0&&range[0]<=range[1];
      const source=`价格表 ${code}`+(comparable?` · 市场参考 ¥${range[0]}–${range[1]}/${p.unit}`:'');
      lines.push({code,cat:p.cat,name:p.name,unit:p.unit,qty:qC/100,price:p.price,days:d,amount,source,basis:source+' · '+basisText});
    };
    // 物料项
    prices.forEach(p => {
      if (byCode[p.code] != null) {
        const pts = mats.filter(m => m.code === p.code).map(m => m.pointText).join('、');
        let b = `点位 ${pts}`;
        if (p.basis === 'face') b += '；按立面面积（长×高）';
        if (p.basis === 'floor') b += '；按占地面积（长×宽）';
        if (p.basis === 'skirt') b += '；前沿+两侧长度';
        if (p.basis === 'length') b += '；按长度';
        pushLine(p.code, r2(byCode[p.code]), b);
      }
    });
    // 套餐与人工（规则计算，计算依据写在报价单里）
    const items = plan.items, n = plan.needs;
    const stage = items.find(i => i.kind === 'stage');
    for(const m of mats.filter(row=>row.code==='—')){
      const it=items.find(i=>i.id===m.points[0]);if(!it?.customGroup)continue;
      const code=({weddingArch:'C03',flowerWall:'C02',champagne:'C01',balloons:'P02'})[it.kind]||'B01';
      const price=pm[code];if(!price)throw Error(`缺少估价参照 ${code}，请先补充价格表`);
      const unitQty=qtyFor(it,price),basis=`估价 · 参照 ${code} ${price.name}`;
      pushLine(code,r2(m.qty*unitQty),`${m.pointText}，${m.qty} 件 × ${unitQty} ${price.unit}`);
      const line=lines.at(-1);line.estimated=true;line.name=m.name+'（估价）';line.source=basis;line.basis=basis+'；'+line.basis;
    }
    if (n.av && stage) { pushLine('L01', 1, '舞台灯光 1 套'); pushLine('L02', 1, `覆盖 ${n.guests} 人`); }
    const area = k => items.filter(i => i.kind === k).reduce((s, i) => s + i.w * i.d, 0);
    const face = k => items.filter(i => i.kind === k).reduce((s, i) => s + Math.max(i.w, i.d) * i.h, 0);
    const chairs = (byCode.F01 || 0), tents = items.filter(i => i.kind === 'tent').length, arches = items.filter(i => i.kind === 'arch').length;
    const buildLoad = area('stage') / 12 + (face('backdrop') + face('kvpanel') + face('photowall')) / 15 + face('led') / 10 + chairs / 120 + tents * 0.5 + arches * 1 + 2;
    const workdays = Math.ceil(buildLoad * 1.5);
    pushLine('W01', workdays, `搭建量折算 ${r1(buildLoad)} 工日 ×1.5（含拆除）向上取整`);
    const trucks = Math.max(1, Math.ceil(area('stage') / 40 + (face('backdrop') + face('kvpanel') + face('photowall')) / 60 + chairs / 200 + tents / 8 + arches / 2));
    pushLine('W02', trucks, '按物料体量折算车次');
    const staff = 2 + Math.ceil((n.guests || 0) / 150);
    pushLine('W03', staff * days, `${staff} 人 × ${days} 天`);
    pushLine('D01', 1, '含主 KV 延展');
    lines.forEach((l, i) => { l.no = i + 1; });
    const subtotal = lines.reduce((s, l) => s + l.amount, 0);
    const mgmt = Math.round(subtotal * settings.mgmtRate);
    const pretax = subtotal + mgmt;
    const tax = Math.round(pretax * settings.taxRate);
    const total = pretax + tax;
    const upper = rmbUpper(total);
    // 自检：逐行重算 + 大写反解
    const audit = [];
    lines.forEach(l => {
      const re = Math.round(Math.round(l.qty * 100) * Math.round(l.price * 100) * l.days / 100);
      audit.push({ what: `第 ${l.no} 行 ${l.name}`, ok: re === l.amount });
      const p = pm[l.code];
      audit.push({ what: `第 ${l.no} 行单价取自价格表 ${l.code}`, ok: !!p && p.price === l.price });
    });
    audit.push({ what: '小计 = 各行金额之和', ok: subtotal === lines.reduce((s, l) => s + l.amount, 0) });
    audit.push({ what: '大写金额反解 = 小写合计', ok: parseRmbUpper(upper) === total });
    const budget = n.budget ? Math.round(n.budget * 100) : 0;
    return { lines, subtotal, mgmt, pretax, tax, total, upper, settings, days, audit, budget, overBudget: budget && total > budget, materials: mats };
  }

  /* ---------------- 通用设施需求提取（覆盖全部 30 种模型，供工具层与审查层交叉核对） ---------------- */
  const CN_NUM = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  const PROP_PATTERNS = [
    ['registrationKiosk', '自助签到机', /自助签到机|电子签到机/],
    ['chargingStation', '补给充电站', /补给充电站|充电站|能量补给站/],
    ['sofa', '休闲沙发', /休闲沙发|沙发/],
    ['coffeeTable', '交流茶几', /交流茶几|茶几|圆几/],
    ['barCounter', '吧台冷餐台', /吧台|冷餐台|饮品吧台/],
    ['podium', '启动签约台', /启动台|签约台|启动签约台/],
    ['photoBooth', '主题拍照框', /主题拍照框|拍照框|打卡框/],
    ['lightingTruss', '龙门灯光架', /龙门灯光架|龙门架/],
    ['awardWall', '签名荣誉墙', /签名荣誉墙|荣誉墙|签名墙/],
    ['flagStand', '迎宾道旗', /迎宾道旗|道旗/],
    ['spotlight', '氛围灯柱', /氛围灯柱|灯光柱/],
    ['tree', '景观装饰树', /景观装饰树|景观树|许愿树/],
    ['dessert', '甜品台', /甜品台|蛋糕台/],
    ['champagne', '香槟塔', /香槟塔/],
    ['weddingArch', '花艺拱门', /花艺拱门|花拱门|仪式拱门/],
    ['flowerWall', '花墙', /合影花墙|背景花墙|花墙/],
    ['runway', '仪式 T 台', /仪式\s*T\s*台|仪式通道|T\s*台/],
    ['balloons', '气球装置', /气球装置|迎宾气球|气球柱/]
  ];
  function extractRequestedItems(text) {
    const t = String(text || '');
    if (!t.trim()) return [];
    const found = [];
    for (const [kind, name, re] of PROP_PATTERNS) {
      const m = t.match(re);
      if (!m) continue;
      const before = t.slice(Math.max(0, m.index - 10), m.index);
      if (/不要|去掉|移除|删除|取消|不放|别放|无需/.test(before)) continue;
      let count = 1;
      const numM = before.match(/(\d{1,2}|[一两二三四五六七八九十])\s*(?:台|个|组|根|座|张|套|盆|面|处)?\s*$/);
      if (numM) count = CN_NUM[numM[1]] || Math.min(20, Math.max(1, parseInt(numM[1], 10) || 1));
      else if (kind === 'coffeeTable' && /沙发茶几/.test(t)) {
        const sm = t.match(/(\d{1,2}|[一两二三四五六七八九十])\s*(?:组|套|张)?\s*(?:休闲)?沙发茶几/);
        if (sm) count = CN_NUM[sm[1]] || Math.min(20, Math.max(1, parseInt(sm[1], 10) || 1));
      }
      const position = kind === 'runway' || kind === 'weddingArch' ? 'center' : (count >= 2 ? 'sides' : ['registrationKiosk', 'sofa', 'coffeeTable', 'dessert'].includes(kind) ? 'backLeft' : 'right');
      found.push({ kind, name, count, position });
    }
    return found;
  }

  return {
    r2, r1, mm, esc, deep, overlap, fmtMoney, rmbUpper, parseRmbUpper, compressIds,
    DEFAULT_PRICES, DEFAULT_SETTINGS, THEMES, VENUES, SAMPLE_NEEDS, DEFAULT_NEEDS, ZONES,
    parseNeedsText, extractRequestedItems, layout, checkPlan, materials, quote, sizeText, doorRect, priceMap, qtyFor
  };
});
