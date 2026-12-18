/* 活动布置方案智能体 · 可交互 3D 现场（three.js r160，MIT）
 * 平面坐标 (x 向右, y 向下, 单位 m) → 三维 (X = x - W/2, Z = y - D/2, Y 向上)
 * 所有画面均为按点位尺寸同比例建模的示意图，画面常驻“示意图 · 非实景”标识，导出图片自动加水印。 */
(function (root) {
  'use strict';
  const EL = root.EL, ELD = root.ELD;
  const FACE = { S: [0, 1], N: [0, -1], E: [1, 0], W: [-1, 0] };
  const ROT = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };
  const DISCLAIM = (ELD && ELD.DISCLAIM) || '效果图为示意，仅用于方案沟通，不代表实景';

  function hex(c) { return new THREE.Color(c); }
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function texFromCanvas(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

  // KV 画面：直接复用 2D 引擎的原创 KV 版式（SVG）栅格化成贴图，保证 2D / 3D 画面一致
  const kvCache = {};
  function kvTexture(plan, wm, hm, opt) {
    const th = EL.THEMES[plan.needs.theme] || EL.THEMES.tech;
    const n = plan.needs;
    const date = [n.date ? n.date.replace(/^(\d{4})-(\d\d)-(\d\d)$/, '$1.$2.$3') : '', n.time || ''].filter(Boolean).join(' ');
    const texts = Object.assign({ title: n.title, subtitle: n.subtitle, date, org: n.organizer || n.client || '' }, opt && opt.texts || {});
    const pxPerM = 204;
    const W = Math.max(64, Math.min(2048, Math.round(wm * pxPerM))), H = Math.max(64, Math.min(2048, Math.round(hm * pxPerM)));
    const key = [plan.needs.theme, texts.title, texts.subtitle, texts.date, texts.org, W, H].join('|');
    if (kvCache[key]) return kvCache[key];
    const c = canvas(W, H), g = c.getContext('2d');
    g.fillStyle = th.bg; g.fillRect(0, 0, W, H);
    const tex = texFromCanvas(c);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
      ELD.kvArt(0, 0, W, H, th, texts, { style: plan.needs.theme === 'guochao' ? 'guochao' : '' }) + '</svg>';
    const img = new Image();
    img.onload = () => { g.drawImage(img, 0, 0, W, H); tex.needsUpdate = true; };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    kvCache[key] = tex;
    return tex;
  }
  function brickTexture(base, limewash) {
    const c = canvas(512, 512), g = c.getContext('2d');
    g.fillStyle = '#d8cfc4'; g.fillRect(0, 0, 512, 512);
    const bw = 64, bh = 24;
    const b = new THREE.Color(base).convertLinearToSRGB();
    for (let r = 0; r < 512 / bh; r++) for (let i = -1; i < 512 / bw + 1; i++) {
      const x = i * bw + (r % 2 ? bw / 2 : 0), y = r * bh;
      const k = 0.82 + Math.random() * 0.3;
      g.fillStyle = `rgb(${Math.min(255, b.r * 255 * k) | 0},${Math.min(255, b.g * 255 * k) | 0},${Math.min(255, b.b * 255 * k) | 0})`;
      g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
    }
    if (limewash) {
      g.fillStyle='#c8c1b5cf';g.fillRect(0,0,512,512);
      for(let i=0;i<4500;i++){
        g.fillStyle=i%3?'#f2ede418':'#66574522';
        g.fillRect(Math.random()*512,Math.random()*512,1+Math.random()*12,1+Math.random()*5);
      }
    }
    const t = texFromCanvas(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  function floorTexture(color, outdoor) {
    const c = canvas(512, 512), g = c.getContext('2d');
    g.fillStyle = color; g.fillRect(0, 0, 512, 512);
    if (outdoor) { // 青石板铺装
      for (let y = 0; y < 512; y += 64) for (let x = (y / 64) % 2 ? -48 : 0; x < 512; x += 96) {
        g.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.06})`; g.fillRect(x + 2, y + 2, 92, 60);
      }
    } else { // 水磨石/环氧地坪颗粒
      for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.08})`; g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2); }
    }
    const t = texFromCanvas(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  function facadeTexture(seed) {
    const c = canvas(256, 512), g = c.getContext('2d');
    const walls = ['#a85a3c', '#c9b79c', '#8d4a38', '#d8c7a8', '#9c6b4f'];
    g.fillStyle = walls[seed % walls.length]; g.fillRect(0, 0, 256, 512);
    g.fillStyle = 'rgba(255,255,255,0.15)'; for (let y = 60; y < 512; y += 120) g.fillRect(0, y, 256, 6);
    for (let y = 80; y < 470; y += 120) for (let x = 24; x < 240; x += 76) {
      g.fillStyle = '#3c3a38'; g.fillRect(x, y, 46, 70);
      g.fillStyle = Math.random() > 0.6 ? '#ffd27a' : '#6f8796'; g.fillRect(x + 4, y + 4, 38, 62);
      g.fillStyle = '#e9e2d4'; g.beginPath(); g.moveTo(x - 4, y); g.lineTo(x + 23, y - 16); g.lineTo(x + 50, y); g.fill();
    }
    g.fillStyle = '#5b2a1d'; g.fillRect(0, 470, 256, 42);
    return texFromCanvas(c);
  }
  function textTexture(lines, opt) {
    opt = opt || {};
    const W = opt.w || 256, H = opt.h || 128;
    const c = canvas(W*2,H*2),g=c.getContext('2d');g.scale(2,2);
    g.fillStyle = opt.bg || '#ffffff'; g.fillRect(0, 0, W, H);
    if (opt.bar) { g.fillStyle = opt.bar; g.fillRect(0, 0, W, H * 0.16); }
    g.fillStyle = opt.color || '#111'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const fs = opt.fs || Math.min(H / (lines.length + 0.8), W / Math.max(...lines.map(s => s.length)) * 1.05);
    lines.forEach((s, i) => { g.font = `${i === 0 ? 800 : 500} ${i === 0 ? fs : fs * 0.7}px "PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif`; g.fillText(s, W / 2, H * (0.55 + (i - (lines.length - 1) / 2) * 0.32)); });
    return texFromCanvas(c);
  }
  function labelSprite(text, color) {
    const c = canvas(128, 64), g = c.getContext('2d');
    // 白底标签 + 品牌蓝文字，和界面里的编号标签同一套样式
    const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    g.shadowColor = 'rgba(0,0,0,0.18)'; g.shadowBlur = 6; g.shadowOffsetY = 2;
    g.fillStyle = '#ffffff'; rr(8, 12, 112, 40, 6); g.fill();
    g.shadowColor = 'transparent';
    g.fillStyle = color || '#165DFF'; rr(8, 12, 6, 40, 3); g.fill();
    g.fillStyle = '#1D2129'; g.font = '600 26px "SF Mono",Menlo,Consolas,monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 67, 33);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texFromCanvas(c), depthTest: false, transparent: true }));
    s.scale.set(0.9, 0.45, 1); s.renderOrder = 10; return s;
  }

  // PNG iTXt chunk inserted before IEND, without re-encoding compressed pixels.
  function markPNG(url){
    const base=url.indexOf(',')+1,b64=url.slice(base);
    const i=b64.length-24,tail=atob(b64.slice(i));
    const payload=new TextEncoder().encode('iTXtAIGC\0\0\0\0\0AI辅助生成 · 示意图 · 非实景');
    let crc=0xffffffff;
    for(const v of payload){crc^=v;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
    const uint=n=>String.fromCharCode(n>>>24,n>>>16&255,n>>>8&255,n&255);
    return url.slice(0,base+i)+btoa(tail.slice(0,-12)+uint(payload.length-4)+String.fromCharCode(...payload)+uint(~crc)+tail.slice(-12));
  }
  function create(el, opts) {
    opts = opts || {};
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    const reduced=matchMedia('(prefers-reduced-motion:reduce)');
    renderer.setPixelRatio(Math.min(devicePixelRatio||1, innerWidth<760 ? 1.5 : 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    el.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('tabindex', '0');
    renderer.domElement.style.display = 'block';
    // Only the interactive survey model is unbadged; snapshot() marks every exported image.
    const ov = document.createElement('div');
    ov.className = 'tv-overlay';
    ov.innerHTML='<div class="tv-badge">示意图</div>';
    el.appendChild(ov);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping=true; controls.dampingFactor=.12; controls.maxPolarAngle=Math.PI-.01;controls.minDistance=.3;controls.maxDistance=140;

    // 环境光照：three.js 自带的 RoomEnvironment（MIT），让材质有柔和的反光和体积感
    let envTex = null;
    try { if (THREE.RoomEnvironment && THREE.PMREMGenerator) { const pm = new THREE.PMREMGenerator(renderer); envTex = pm.fromScene(new THREE.RoomEnvironment(), 0.04).texture; pm.dispose(); } } catch (e) { envTex = null; }
    scene.environment = envTex;
    const hemi = new THREE.HemisphereLight(0xffffff, 0x8a7f72, 0.9); scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 1.5);
    const shadowSize=innerWidth<760?1024:2048;
    sun.castShadow=true;sun.shadow.mapSize.set(shadowSize,shadowSize);sun.shadow.bias=-.00025;sun.shadow.normalBias=.015;renderer.shadowMap.autoUpdate=false;
    scene.add(sun); scene.add(sun.target);

    let world = new THREE.Group(); scene.add(world);
    let plan = null, state = { night: false, flow: false, labels: false, crowd: true, rotate: false };
    let pickables = [], walls = [], animated = [], flowDots = [], ledTex = [], grows = [], growsStart = 0, labels = [], moves = [];
    let itemMeshes = new Map(), flowGroup = null, venueSig = '', lastUpdate = { mode: 'none', changed: 0, total: 0 };
    let selBox = null, selFoot = null, hoverBox = null, hoverId = null, camAnim = null, W = 20, D = 20, H = 6;
    const walk=Walk.bind(renderer.domElement,camera,controls,()=>plan,()=>!!camAnim||!running);
    const roof=[];
    const BG = { day: '#E9ECF1', out: '#CBDDEB', night: '#05070f' };
    const clock = new THREE.Clock();

    function std(color, o) { return new THREE.MeshStandardMaterial(Object.assign({ color: hex(color), roughness: 0.75, metalness: 0.05 }, o || {})); }
    const M = {
      black: std('#1b1b1f', { roughness: 0.6 }), white: std('#f4f4f2'), metal: std('#c9ccd2', { metalness: 0.8, roughness: 0.35 }),
      wood: std('#b98a5e'), chair: std('#f2f2ef'), chairLeg: std('#444'), green: std('#3f8f4e'), pot: std('#6b4b3a'), glass: std('#a8d4ff', { emissive: hex('#9fd2ff'), emissiveIntensity: 0.35, transparent: true, opacity: 0.75 })
    };

    function P(x, y) { return [x - W / 2, y - D / 2]; } // 平面坐标 → 三维 X,Z
    function box(w, h, d, mat, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; m.receiveShadow = true; return m; }
    function cyl(r1, r2, h, mat, seg) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg || 16), mat); m.castShadow = true; m.receiveShadow = true; return m; }

    // 一个“立面”物件（背景板、KV、打卡墙、签到台正面…）：局部坐标里正面朝 +Z，再按 facing 旋转
    function itemGroup(it) {
      const g = new THREE.Group();
      const [cx, cz] = P(it.x + it.w / 2, it.y + it.d / 2);
      g.position.set(cx, it.z || 0, cz);
      const f = it.facing || 'S';
      g.rotation.y = ROT[f] || 0;
      const long = (f === 'E' || f === 'W') ? it.d : it.w, thick = (f === 'E' || f === 'W') ? it.w : it.d;
      g.userData = { id: it.id, long, thick, item: it };
      return g;
    }

    function buildVenue() {
      const v = plan.venue, th = EL.THEMES[plan.needs.theme] || EL.THEMES.tech;
      // 地面
      const fsize = v.outdoor ? 3 : 1;
      if (v.outdoor) {
        const gt = floorTexture('#a9a296', true); gt.repeat.set((W + 60) / 4, (D + 60) / 4);
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(W + 60, D + 60), std('#ffffff', { map: gt }));
        ground.rotation.x = -Math.PI / 2; ground.position.y = -0.01; ground.receiveShadow = true; world.add(ground);
      }
      const ft = floorTexture(v.floor || '#8d8a86', v.outdoor); ft.repeat.set(W / (4 * fsize), D / (4 * fsize));
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), std('#ffffff', { map: ft, roughness: v.outdoor ? 0.95 : 0.45 }));
      floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; world.add(floor);
      // 1m 网格（方便对照点位图尺寸）
      const grid = new THREE.GridHelper(Math.max(W, D), Math.max(W, D), 0xffffff, 0xffffff);
      grid.material.transparent = true; grid.material.opacity = 0.07; grid.position.y = 0.005;
      grid.scale.set(W / Math.max(W, D), 1, D / Math.max(W, D)); world.add(grid);
      // 场地边界线
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W, 0.01, D)), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }));
      edge.position.y = 0.01; world.add(edge);

      if(v.id==='custom'&&!v.outdoor&&Math.min(W,D)<6){
        // An exhibition stand is an open footprint inside a hall, not a sealed room.
        world.add(box(W,.045,D,std('#c3cdd2'),0,-.019,0));
        for(const c of v.columns){const [x,z]=P(c.x+c.w/2,c.y+c.d/2);world.add(box(c.w,H,c.d,M.metal,x,H/2,z))}
      }else if (!v.outdoor) {
        const bt = v.id==='custom'?null:brickTexture(v.wall || '#a45a3f', v.id==='hack');
        const mk = (len, side) => { const t = bt.clone(); t.needsUpdate = true; t.repeat.set(len / 3, H / 1.2); return std('#ffffff', { map: t, transparent: true, opacity: 1, side }); };
        const T = 0.25;
        const defs = [
          { w: W + 2 * T, x: 0, z: -D / 2 - T / 2, ry: 0, nrm: [0, -1], name: 'top' },
          { w: W + 2 * T, x: 0, z: D / 2 + T / 2, ry: 0, nrm: [0, 1], name: 'bottom' },
          { w: D, x: -W / 2 - T / 2, z: 0, ry: Math.PI / 2, nrm: [-1, 0], name: 'left' },
          { w: D, x: W / 2 + T / 2, z: 0, ry: Math.PI / 2, nrm: [1, 0], name: 'right' }
        ];
        defs.forEach(d => {
          const m = box(d.w,H,T,bt?mk(d.w):std(v.wall||'#eee6dd'),d.x,H/2,d.z);m.rotation.y=d.ry;m.castShadow=false;
          m.userData.nrm = d.nrm; walls.push(m); world.add(m);
        });
        // 门、安全出口
        v.doors.forEach(dr => {
          const leaf = std(dr.exit ? '#3b4048' : '#2d2a28');
          const r = doorPos(dr, -0.02);
          const m = box(dr.width, 2.4, 0.08, leaf, r.x, 1.2, r.z); m.rotation.y = r.ry; world.add(m); m.userData.nrm = r.nrm; walls.push(m);
          const sign = box(0.6, 0.25, 0.06, std('#19a463', { emissive: hex('#19c46f'), emissiveIntensity: 0.9 }), r.x, 2.75, r.z); sign.rotation.y = r.ry; world.add(sign); sign.userData.nrm = r.nrm; walls.push(sign);
        });
        // 窗
        (v.windows || []).forEach(wd => {
          const r = doorPos({ wall: wd.wall, pos: wd.pos, width: wd.width }, -0.03);
          const m = box(wd.width, 2.2, 0.05, M.glass, r.x, 3.1, r.z); m.rotation.y = r.ry; world.add(m); m.userData.nrm = r.nrm; walls.push(m);
        });
        // 裸露风管（参照现场工业风）
        if(v.id==='hack') Hall.factory(world,v,box,std,roof,walls);
        else if(v.id!=='custom')[0.3,0.68].forEach(k=>{const d=cyl(.35,.35,W-.6,M.metal,20);d.rotation.z=Math.PI/2;d.position.set(0,H-.6,-D/2+D*k);d.castShadow=false;world.add(d)});
        // 柱
        (v.columns || []).forEach(c => { const [x, z] = P(c.x + c.w / 2, c.y + c.d / 2); world.add(box(c.w, H, c.d, std('#b9b4ad'), x, H / 2, z)); });
      } else {
        // 老街历史建筑立面（北侧）+ 两侧
        let x = -W / 2 - 6, i = 0;
        while (v.id==='street'&&x < W / 2 + 6) {
          const w = 6 + (i * 37 % 5), h = 9 + (i * 53 % 6);
          const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 8), [std('#8c5a44'), std('#8c5a44'), std('#6d4535'), std('#6d4535'), std('#ffffff', { map: facadeTexture(i) }), std('#8c5a44')]);
          m.position.set(x + w / 2, h / 2, -D / 2 - 6.5); m.castShadow = true; m.receiveShadow = true; world.add(m);
          x += w + 0.4; i++;
        }
        (v.columns || []).forEach(c => {
          const [x, z] = P(c.x + c.w / 2, c.y + c.d / 2);
          const trunk = cyl(0.18, 0.25, 3, std('#6b4b35')); trunk.position.set(x, 1.5, z); world.add(trunk);
          const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(2.0, 1), std('#4f8a43', { flatShading: true })); crown.position.set(x, 4.2, z); crown.castShadow = true; world.add(crown);
        });
      }
      // 消防通道 / 净空区
      (v.keepClear || []).forEach(k => {
        const c = canvas(256, 64), g = c.getContext('2d');
        g.fillStyle = 'rgba(255,214,0,0.25)'; g.fillRect(0, 0, 256, 64);
        g.strokeStyle = 'rgba(255,190,0,0.9)'; g.lineWidth = 6; for (let i = -64; i < 256; i += 28) { g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 64, 0); g.stroke(); }
        const t = texFromCanvas(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(k.w / 4, k.d / 1);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(k.w, k.d), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
        const [x, z] = P(k.x + k.w / 2, k.y + k.d / 2); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.02, z); world.add(m);
      });
      (v.fixed || []).forEach(f => { buildItem(Object.assign({ facing: 'S' }, f), true); });
    }
    function doorPos(dr, inset) {
      const c = dr.pos + dr.width / 2;
      if (dr.wall === 'top') { const [x, z] = P(c, -inset); return { x, z, ry: 0, nrm: [0, -1] }; }
      if (dr.wall === 'bottom') { const [x, z] = P(c, D + inset); return { x, z, ry: 0, nrm: [0, 1] }; }
      if (dr.wall === 'left') { const [x, z] = P(-inset, c); return { x, z, ry: Math.PI / 2, nrm: [-1, 0] }; }
      const [x, z] = P(W + inset, c); return { x, z, ry: Math.PI / 2, nrm: [1, 0] };
    }

    function ledScreen(w, h, title, th) {
      const c=canvas(1024,Math.max(128,Math.round(1024*h/w))),g=c.getContext('2d');
      const tex = texFromCanvas(c);
      const draw = (t) => {
        const W2 = c.width, H2 = c.height;
        const gr = g.createLinearGradient(0, 0, W2, H2);
        const s = (Math.sin(t * 0.6) + 1) / 2;
        gr.addColorStop(0, th.bg); gr.addColorStop(0.4 + s * 0.3, th.primary); gr.addColorStop(1, th.secondary);
        g.fillStyle = gr; g.fillRect(0, 0, W2, H2);
        g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 1;
        for (let x = (t * 30) % 24; x < W2; x += 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H2); g.stroke(); }
        for (let i = 0; i < 18; i++) { const px = (i * 97 + t * 40 * (1 + i % 3)) % W2, py = (i * 53) % H2; g.fillStyle = `rgba(255,255,255,${0.25 + 0.25 * Math.sin(t * 2 + i)})`; g.fillRect(px, py, 3, 3); }
        g.fillStyle = th.accent; g.fillRect(W2 * 0.06, H2 * 0.2, 6, H2 * 0.4);
        g.fillStyle = '#fff'; g.textBaseline = 'middle';
        const fs = Math.min(H2 * 0.24, (W2 * 0.82) / Math.max(4, title.length));
        g.font = `800 ${fs}px "PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif`; g.fillText(title, W2 * 0.1, H2 * 0.42);
        g.globalAlpha = 0.8; g.font = `500 ${fs * 0.36}px sans-serif`; g.fillText('WELCOME · 欢迎莅临', W2 * 0.1, H2 * 0.68); g.globalAlpha = 1;
        const sy = (t * 60) % (H2 * 1.5); g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(0, sy - 10, W2, 10);
        tex.needsUpdate = true;
      };
      draw(0); ledTex.push(draw);
      return tex;
    }

    function chairMesh(count) {
      const seat = new THREE.BoxGeometry(0.46, 0.06, 0.44); seat.translate(0, 0.45, 0);
      const back = new THREE.BoxGeometry(0.46, 0.45, 0.05); back.translate(0, 0.7, 0.2);
      const legs = new THREE.BoxGeometry(0.42, 0.42, 0.38); legs.translate(0, 0.21, 0);
      const ms = [new THREE.InstancedMesh(seat, M.chair, count), new THREE.InstancedMesh(back, M.chair, count), new THREE.InstancedMesh(legs, std('#555', { transparent: true, opacity: 0.35 }), count)];
      ms.forEach(m => { m.castShadow = true; m.receiveShadow = true; });
      return ms;
    }
    const PEOPLE_COLORS = ['#2b3a55', '#5b6b7f', '#a33b3b', '#c9a227', '#2f6b5a', '#3d3d3d', '#7a5c99', '#d0d4da', '#1f4e8c'];
    function peopleMesh(count, seated) {
      const body = new THREE.CapsuleGeometry(0.19, seated ? 0.35 : 0.75, 4, 8); body.translate(0, seated ? 0.78 : 0.75, 0);
      const head = new THREE.SphereGeometry(0.12, 10, 8); head.translate(0, seated ? 1.24 : 1.58, 0);
      const mb = new THREE.InstancedMesh(body, std('#ffffff'), count), mh = new THREE.InstancedMesh(head, std('#e0b89a'), count);
      mb.castShadow = true; mh.castShadow = true;
      return [mb, mh];
    }

    function buildItem(it, fixed) {
      const th = EL.THEMES[plan.needs.theme] || EL.THEMES.tech;
      const g = itemGroup(it);
      const L = g.userData.long, T = g.userData.thick, h = it.h || 0.1;
      const k = it.kind;
      const kvFront = (w, hh, opt) => [std('#2a2a2e'), std('#2a2a2e'), std('#2a2a2e'), std('#2a2a2e'), std('#ffffff', { map: kvTexture(plan, w, hh, opt), roughness: 0.55 }), std('#2a2a2e')];
      if(it.customGroup&&Decor.draw({g,it,L,T,h,th,std,box,cyl,textTexture})){
        // Geometry shares the parent point ID, transform and picking contract.
      } else if (k === 'stage') {
        const ceremony=plan.items.some(p=>p.kind==='weddingArch'||p.kind==='runway');
        g.add(box(L,h,T,std(ceremony?th.secondary:'#2b2b30',{roughness:.85}),0,h/2,0));
        g.add(box(L-.02,.02,T-.02,std(ceremony?th.light:'#3a3a40',{roughness:.95}),0,h+.01,0));
        const lip = box(L, 0.04, 0.04, std(th.accent, { emissive: hex(th.accent), emissiveIntensity: 0.6 }), 0, h - 0.04, T / 2 + 0.02); g.add(lip); animated.push({ mesh: lip, glow: true });
      } else if (k === 'backdrop' || k === 'kvpanel' || k === 'photowall') {
        const hasLed = k === 'backdrop' && plan.items.some(i => i.kind === 'led');
        const opt = hasLed ? { texts: { title: '' } } : (k === 'photowall' ? { texts: { subtitle: '拍照打卡 · #' + (plan.needs.title || '').slice(0, 10) } } : null);
        const m = new THREE.Mesh(new THREE.BoxGeometry(L, h, Math.max(0.08, T * 0.4)), kvFront(L, h, opt));
        m.position.set(0, h / 2, 0); m.castShadow = true; g.add(m);
        // 桁架框
        [-L / 2, L / 2].forEach(x => g.add(box(0.3, h + 0.1, 0.3, M.metal, x, (h + 0.1) / 2, -T * 0.25)));
        g.add(box(L + 0.3, 0.3, 0.3, M.metal, 0, h + 0.15, -T * 0.25));
        if (k === 'photowall') { const fl = box(L * 0.8, 0.01, 1.4, std(th.secondary, { transparent: true, opacity: 0.5 }), 0, 0.006, T / 2 + 0.75); g.add(fl); }
      } else if (k === 'led' || k === 'fixedLed') {
        const tex = plan.venue.id==='hack' ? Hall.ranking() : ledScreen(L,h,plan.needs.title||'活动主题',th);
        const m = new THREE.Mesh(new THREE.BoxGeometry(L, h, Math.max(0.06, T)), [M.black, M.black, M.black, M.black, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), M.black]);
        m.position.set(0, h / 2, k === 'led' ? T / 2 + 0.05 : 0.05); g.add(m);
        const glow = new THREE.PointLight(hex(th.primary), 0, 12); glow.position.set(0, h / 2, 2); g.add(glow); animated.push({ light: glow, ledGlow: true });
      } else if (k === 'steps') {
        const n = 2; for (let i = 0; i < n; i++) g.add(box(L, h * (i + 1) / n, T / n, std('#2b2b30'), 0, h * (i + 1) / n / 2, T / 2 - T / n * (i + 0.5) ));
      } else if (k === 'lectern') {
        g.add(box(L, h, T, std('#e9edf5', { transparent: true, opacity: 0.85, roughness: 0.2 }), 0, h / 2, 0));
        g.add(box(L * 0.8, h * 0.35, 0.02, std(th.primary, { emissive: hex(th.primary), emissiveIntensity: 0.4 }), 0, h * 0.62, T / 2 + 0.01));
        const mic = cyl(0.01, 0.01, 0.35, M.black); mic.position.set(0.1, h + 0.15, 0.05); mic.rotation.x = 0.5; g.add(mic);
      } else if (k === 'flowers') {
        g.add(box(L, 0.2, T, std('#5a3d2b'), 0, 0.1, 0));
        const cols = [th.accent, '#ffffff', th.secondary, '#ffb3c1'];
        const n = Math.round(L * 6);
        for (let i = 0; i < n; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.07 + Math.random() * 0.05, 8, 6), std(cols[i % cols.length])); s.position.set(-L / 2 + (i + 0.5) * L / n, 0.25 + Math.random() * 0.2, (Math.random() - 0.5) * T * 0.6); g.add(s); }
        for (let i = 0; i < n / 2; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), M.green); s.position.set(-L / 2 + Math.random() * L, 0.22, (Math.random() - 0.5) * T); g.add(s); }
      } else if (k === 'truss') {
        const t = box(0.3, h, 0.3, std('#d7dade', { metalness: 0.85, roughness: 0.3, wireframe: false }), 0, h / 2, 0); g.add(t);
        const wire = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.BoxGeometry(0.3, h, 0.3, 1, 8, 1)), new THREE.LineBasicMaterial({ color: 0x9aa0a8 })); wire.position.y = h / 2; g.add(wire);
        g.add(box(.28,.3,.28,M.black,0,h+.15,0));
      } else if (k === 'speaker') {
        const pole = cyl(0.03, 0.03, h - 0.8, M.metal); pole.position.y = (h - 0.8) / 2; g.add(pole);
        g.add(box(0.45, 0.8, 0.4, M.black, 0, h - 0.4, 0));
        const cone = cyl(0.13, 0.13, 0.02, std('#555')); cone.rotation.x = Math.PI / 2; cone.position.set(0, h - 0.5, 0.21); g.add(cone);
      } else if (k === 'seatblock') {
        g.rotation.y = 0; g.position.set(0, 0, 0);
        const ch = it.chairs || [];
        const [cm1, cm2, cm3] = chairMesh(ch.length);
        const mat = new THREE.Matrix4();
        ch.forEach((c, i) => { const [x, z] = P(c.x + c.w / 2, c.y + c.d / 2); mat.makeTranslation(x, 0, z); cm1.setMatrixAt(i, mat); cm2.setMatrixAt(i, mat); cm3.setMatrixAt(i, mat); });
        g.add(cm1, cm2, cm3);
        if(plan.needs.seating==='classroom') Hall.classroom(g,ch.map(c=>({x:c.x+c.w/2,y:c.y+c.d/2,deskW:c.deskW,deskD:c.deskD})),W,D);
        if (state.crowd) {
          const sit = ch.filter((c, i) => (i * 7919) % 10 < 7);
          const [pb, ph] = peopleMesh(sit.length, true);
          sit.forEach((c, i) => { const [x, z] = P(c.x + c.w / 2, c.y + c.d / 2); mat.makeTranslation(x, 0, z + 0.05); pb.setMatrixAt(i, mat); ph.setMatrixAt(i, mat); pb.setColorAt(i, hex(PEOPLE_COLORS[(i * 31) % PEOPLE_COLORS.length])); });
          pb.userData.seated=ph.userData.seated=true;g.add(pb,ph);
        }
        // 用于点选的透明包围盒
        const [bx, bz] = P(it.x + it.w / 2, it.y + it.d / 2);
        const hit = box(it.w, 1, it.d, new THREE.MeshBasicMaterial({ visible: false }), bx, 0.5, bz); hit.castShadow = false; hit.userData.pickOnly = true; g.add(hit);
        g.userData.center = [bx, bz];
      } else if (k === 'tableblock') {
        g.rotation.y = 0; g.position.set(0, 0, 0);
        const clothMat=std(th.light),frame=std(th.secondary),sash=std(th.primary);
        const settings=new THREE.InstancedMesh(new THREE.CylinderGeometry(.115,.104,.015,16),M.white,it.tables.length*10);
        const place=new THREE.Matrix4();g.add(settings);
        (it.tables || []).forEach((tb,table)=>{
          const [x, z] = P(tb.x + tb.w / 2, tb.y + tb.d / 2);
          const top=cyl(.9,.9,.04,clothMat,32);top.position.set(x,.75,z);g.add(top);
          const cloth=cyl(.9,.92,.7,clothMat,32);cloth.position.set(x,.38,z);g.add(cloth);
          g.add(box(.36,.012,1.74,sash,x,.78,z));
          const vase=cyl(.09,.13,.2,frame);vase.position.set(x,.88,z);g.add(vase);
          for(let j=0;j<7;j++){
            const flower=new THREE.Mesh(new THREE.IcosahedronGeometry(.095,1),j%3===0?M.white:sash);
            flower.position.set(x+.13*Math.cos(j*2.4),1.04+.05*Math.sin(j*3),z+.13*Math.sin(j*2.4));g.add(flower);
          }
          for(let i=0;i<10;i++){
            const a=i*Math.PI/5,chair=new THREE.Group();chair.position.set(x+Math.cos(a)*1.25,0,z+Math.sin(a)*1.25);chair.rotation.y=Math.PI/2-a;
            settings.setMatrixAt(table*10+i,place.makeTranslation(x+Math.cos(a)*.7,.793,z+Math.sin(a)*.7));
            chair.add(box(.42,.07,.43,clothMat,0,.46,0),box(.42,.45,.07,clothMat,0,.68,.2),box(.43,.08,.08,frame,0,.72,.21));
            for(const dx of [-.16,.16])for(const dz of [-.15,.15])chair.add(box(.03,.44,.03,frame,dx,.22,dz));g.add(chair);
          }
        });
        const [bx, bz] = P(it.x + it.w / 2, it.y + it.d / 2);
        const hit = box(it.w, 1, it.d, new THREE.MeshBasicMaterial({ visible: false }), bx, 0.5, bz); hit.userData.pickOnly = true; g.add(hit); g.userData.center = [bx, bz];
      } else if (k === 'teamblock') {
        g.rotation.y = 0; g.position.set(0, 0, 0);
        const topMat = std('#f6f2e9', { roughness: 0.52, metalness: 0.04 });
        const trimMat = std('#2b313c', { roughness: 0.5, metalness: 0.25 });
        const railMat = std('#1d2430', { roughness: 0.6 });
        const laptopBase = std('#9aa7b8', { metalness: 0.45, roughness: 0.35 });
        const screenMat = new THREE.MeshBasicMaterial({ color: 0x589cff });
        const chairSeat = std('#f1f3f6', { roughness: 0.65 });
        const chairFrame = std('#2c323c', { roughness: 0.55 });
        const allChairs = [];
        (it.teams || []).forEach(tb => {
          const [tx, tz] = P(tb.x + tb.w / 2, tb.y + tb.d / 2);
          // 清晰厚桌面 + 深色桌沿钢架 + 中央电源槽 + 4 腿
          g.add(box(tb.w, 0.06, tb.d, topMat, tx, 0.74, tz));
          g.add(box(tb.w + 0.02, 0.03, tb.d + 0.02, trimMat, tx, 0.70, tz));
          g.add(box(tb.w - 0.36, 0.035, 0.14, railMat, tx, 0.775, tz));
          for (const dx of [-tb.w / 2 + 0.12, tb.w / 2 - 0.12]) {
            for (const dz of [-tb.d / 2 + 0.1, tb.d / 2 - 0.1]) {
              g.add(box(0.055, 0.70, 0.055, trimMat, tx + dx, 0.35, tz + dz));
            }
          }
          // 桌号牌
          const lab = textTexture([tb.label || ''], { w: 128, h: 64, bg: th.primary, color: '#fff', fs: 34 });
          const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.16), new THREE.MeshBasicMaterial({ map: lab, side: THREE.DoubleSide }));
          badge.position.set(tx, 0.87, tz); g.add(badge);
          // 6 台笔记本电脑 + 6 把椅（南北各 3 位）
          for (let j = 0; j < 3; j++) {
            const lx = tx - tb.w / 2 + 0.38 + j * ((tb.w - 0.76) / 2);
            for (const side of [-1, 1]) {
              const lz = tz + side * (tb.d / 2 - 0.22);
              g.add(box(0.32, 0.02, 0.21, laptopBase, lx, 0.78, lz));
              const scr = box(0.32, 0.21, 0.015, trimMat, lx, 0.885, lz - side * 0.1);
              scr.rotation.x = side * 0.22; g.add(scr);
              const glow = box(0.29, 0.18, 0.01, screenMat, lx, 0.885, lz - side * 0.092);
              glow.rotation.x = side * 0.22; g.add(glow);
              // 椅子
              const cz = tz + side * (tb.d / 2 + 0.26);
              const ch = new THREE.Group(); ch.position.set(lx, 0, cz);
              if (side < 0) ch.rotation.y = Math.PI;
              ch.add(box(0.44, 0.06, 0.42, chairSeat, 0, 0.45, 0), box(0.44, 0.42, 0.05, chairSeat, 0, 0.68, 0.19), box(0.38, 0.42, 0.36, chairFrame, 0, 0.21, 0));
              g.add(ch);
              allChairs.push({ x: lx, z: cz, side });
            }
          }
        });
        if (state.crowd && allChairs.length) {
          const sit = allChairs.filter((_, i) => (i * 7919) % 10 < 8);
          const [pb, ph] = peopleMesh(sit.length, true);
          const mat = new THREE.Matrix4();
          sit.forEach((c, i) => { mat.makeTranslation(c.x, 0, c.z + c.side * 0.03); pb.setMatrixAt(i, mat); ph.setMatrixAt(i, mat); pb.setColorAt(i, hex(PEOPLE_COLORS[(i * 29) % PEOPLE_COLORS.length])); });
          pb.userData.seated = ph.userData.seated = true; g.add(pb, ph);
        }
        const [bx, bz] = P(it.x + it.w / 2, it.y + it.d / 2);
        const hit = box(it.w, 1, it.d, new THREE.MeshBasicMaterial({ visible: false }), bx, 0.5, bz); hit.userData.pickOnly = true; g.add(hit); g.userData.center = [bx, bz];
      } else if (k === 'singleDesk') {
        const topMat = std(it.color || '#f4efe4', { roughness: 0.5 });
        const legMat = std('#2b313c', { roughness: 0.48, metalness: 0.25 });
        const chairMat = std(th.primary || '#1f5f54', { roughness: 0.65 });
        const dw = Math.max(0.6, it.w), dd = Math.max(0.42, it.d * 0.48);
        g.add(box(dw, 0.045, dd, topMat, 0, 0.74, -it.d * 0.22));
        for (const dx of [-dw / 2 + 0.06, dw / 2 - 0.06]) for (const dz of [-dd / 2 + 0.06, dd / 2 - 0.06]) {
          g.add(box(0.04, 0.72, 0.04, legMat, dx, 0.36, -it.d * 0.22 + dz));
        }
        g.add(box(0.32, 0.02, 0.21, std('#9aa7b8', { metalness: 0.4 }), 0, 0.77, -it.d * 0.22));
        g.add(box(0.44, 0.06, 0.44, chairMat, 0, 0.45, it.d * 0.24), box(0.44, 0.42, 0.06, chairMat, 0, 0.66, it.d * 0.43));
        for (const dx of [-0.18, 0.18]) for (const dz of [-0.17, 0.17]) g.add(box(0.03, 0.44, 0.03, legMat, dx, 0.22, it.d * 0.24 + dz));
      } else if (k === 'roundTable') {
        const rad = Math.min(it.w, it.d) / 2;
        const clothMat = std(it.color || th.light), frame = std(th.secondary), sash = std(th.primary);
        const top = cyl(rad, rad, 0.04, clothMat, 32); top.position.set(0, 0.75, 0); g.add(top);
        const cloth = cyl(rad, rad + 0.02, 0.7, clothMat, 32); cloth.position.set(0, 0.38, 0); g.add(cloth);
        g.add(box(0.32, 0.012, rad * 1.9, sash, 0, 0.78, 0));
        for (let i = 0; i < 10; i++) {
          const a = i * Math.PI / 5, ch = new THREE.Group();
          ch.position.set(Math.cos(a) * (rad + 0.35), 0, Math.sin(a) * (rad + 0.35)); ch.rotation.y = Math.PI / 2 - a;
          ch.add(box(0.42, 0.07, 0.43, clothMat, 0, 0.46, 0), box(0.42, 0.45, 0.07, clothMat, 0, 0.68, 0.2));
          for (const dx of [-0.16, 0.16]) for (const dz of [-0.15, 0.15]) ch.add(box(0.03, 0.44, 0.03, frame, dx, 0.22, dz));
          g.add(ch);
        }
      } else if (k === 'carpet') {
        g.rotation.y = 0;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(it.w, it.d), std(th.carpet || '#7a1020', { roughness: 1 })); m.rotation.x = -Math.PI / 2; m.position.y = 0.012; m.receiveShadow = true; g.add(m);
      } else if (k === 'standing') {
        g.rotation.y = 0;
        const c = canvas(256, 256), cg = c.getContext('2d'); cg.strokeStyle = 'rgba(255,255,255,0.55)'; cg.lineWidth = 6; cg.setLineDash([18, 12]); cg.strokeRect(4, 4, 248, 248);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(it.w, it.d), new THREE.MeshBasicMaterial({ map: texFromCanvas(c), color: hex(th.primary), transparent: true, opacity: 0.55, depthWrite: false }));
        m.rotation.x = -Math.PI / 2; m.position.y = 0.015; g.add(m);
        if (state.crowd) {
          const n=plan.needs.custom?Math.min(plan.needs.guests,it.capacity,1500):Math.min(260,Math.round(it.w*it.d*.9));
          const [pb, ph] = peopleMesh(n, false); const mat = new THREE.Matrix4();
          for (let i = 0; i < n; i++) { const x = (((i * 0.6180339) % 1) - 0.5) * (it.w - 0.6), z = (((i * 0.4142135 + 0.13) % 1) - 0.5) * (it.d - 0.6); mat.makeTranslation(x, 0, z); pb.setMatrixAt(i, mat); ph.setMatrixAt(i, mat); pb.setColorAt(i, hex(PEOPLE_COLORS[(i * 17) % PEOPLE_COLORS.length])); }
          g.add(pb, ph);
        }
        const hit = box(it.w, 1.6, it.d, new THREE.MeshBasicMaterial({ visible: false }), 0, 0.8, 0); hit.userData.pickOnly = true; g.add(hit);
      } else if (k === 'console') {
        g.add(box(L, 0.05, T, M.black, 0, h, 0)); g.add(box(L, h, 0.05, std('#333'), 0, h / 2, T / 2 - 0.03));
        g.add(box(L * 0.4, 0.12, T * 0.5, std('#222', { emissive: hex('#3cf'), emissiveIntensity: 0.25 }), -L * 0.2, h + 0.08, 0));
        g.add(box(L * 0.3, 0.3, 0.04, std('#111', { emissive: hex(th.primary), emissiveIntensity: 0.5 }), L * 0.25, h + 0.2, -T * 0.2));
      } else if (k === 'signin') {
        const m = new THREE.Mesh(new THREE.BoxGeometry(L, h, T), kvFront(L, h, { texts: { subtitle: '签到处 SIGN IN' } })); m.position.y = h / 2; m.castShadow = true; g.add(m);
        g.add(box(L + 0.1, 0.03, T + 0.1, std('#ffffff', { transparent: true, opacity: 0.6, roughness: 0.1 }), 0, h + 0.015, 0));
        const book = box(0.4, 0.02, 0.3, M.white, 0, h + 0.04, 0); g.add(book);
        if (state.crowd) { const [pb, ph] = peopleMesh(2, false); const mat = new THREE.Matrix4(); [-0.6, 0.6].forEach((x, i) => { mat.makeTranslation(x, 0, -T / 2 - 0.5); pb.setMatrixAt(i, mat); ph.setMatrixAt(i, mat); pb.setColorAt(i, hex(th.primary)); }); g.add(pb, ph); }
      } else if (k === 'desk' || k === 'tea') {
        const isTea = k === 'tea';
        g.add(box(L, 0.04, T, isTea ? M.white : std('#f5f5f5'), 0, 0.73, 0));
        g.add(box(L, 0.7, 0.02, std(isTea ? '#ffffff' : th.primary), 0, 0.37, T / 2));
        if (isTea) { for (let i = 0; i < Math.round(L * 3); i++) { const c = cyl(0.04, 0.03, 0.1, std(i % 3 ? '#ffffff' : th.accent)); c.position.set(-L / 2 + 0.2 + i * 0.33, 0.8, (i % 2 - 0.5) * 0.2); g.add(c); } }
        else {
          const lab = textTexture([it.label || it.id], { w: 256, h: 96, bg: th.primary, color: '#fff' });
          const card = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.15), new THREE.MeshBasicMaterial({ map: lab })); card.position.set(0, 0.85, T / 2 - 0.1); card.rotation.x = -0.4; g.add(card);
          for (let i = 0; i < (it.deskChairs || 2); i++) { const c = box(0.45, 0.85, 0.45, M.chair, (i - 0.5) * 0.8, 0.43, -T / 2 - 0.35); g.add(c); }
          for (let i = 0; i < 2; i++) { const c = box(0.45, 0.85, 0.45, M.chair, (i - 0.5) * 0.8, 0.43, T / 2 + 0.4); g.add(c); }
        }
      } else if (k === 'rollup') {
        const tex = kvTexture(plan, 0.8, 2, { texts: { subtitle: '' } });
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.95), std('#ffffff', { map: tex, side: THREE.DoubleSide })); m.position.y = 1.05; m.castShadow = true; g.add(m);
        g.add(box(0.85, 0.08, 0.25, M.metal, 0, 0.04, 0));
      } else if (k === 'guide') {
        const label = (it.name.match(/（(.+?)）/) || [0, '导视'])[1];
        const tex = textTexture([label.replace(/\/.*/, ''), '→'], { w: 256, h: 420, bg: '#ffffff', bar: th.primary, color: th.ink || '#111', fs: 40 });
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.0, 0.04), [M.white, M.white, M.white, M.white, std('#ffffff', { map: tex }), std('#ffffff', { map: tex })]); m.position.y = 1.1; m.castShadow = true; g.add(m);
        const p = cyl(0.025, 0.025, 0.6, M.metal); p.position.y = 0.3; g.add(p); g.add(box(0.4, 0.04, 0.3, M.metal, 0, 0.02, 0));
      } else if (k === 'plant') {
        const pot = cyl(0.22, 0.16, 0.4, M.pot); pot.position.y = 0.2; g.add(pot);
        const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), std('#3f8f4e', { flatShading: true })); leaf.position.y = 0.95; leaf.scale.set(1, 1.3, 1); leaf.castShadow = true; g.add(leaf);
      } else if (k === 'arch') {
        [-L / 2 + 0.15, L / 2 - 0.15].forEach(x => g.add(box(0.3, h, 0.3, M.metal, x, h / 2, 0)));
        const beam = new THREE.Mesh(new THREE.BoxGeometry(L, 1.0, 0.32), kvFront(L, 1.0, { texts: { subtitle: '欢迎光临 WELCOME' } }));
        beam.position.y = h - 0.5; beam.castShadow = true; g.add(beam);
        const back = beam.clone(); back.rotation.y = Math.PI; back.position.z = -0.001; g.add(back);
        [-L / 2 + 0.15, L / 2 - 0.15].forEach(x => g.add(box(0.6, 0.25, 0.6, std('#555'), x, 0.12, 0)));
      } else if (k === 'tent') {
        const colors = [th.primary, '#ffffff'];
        const roofH = 0.9, legH = h - roofH;
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { const l = cyl(0.03, 0.03, legH, M.metal); l.position.set(a * (L / 2 - 0.05), legH / 2, b * (T / 2 - 0.05)); g.add(l); });
        const roof = new THREE.Mesh(new THREE.ConeGeometry(L * 0.72, roofH, 4, 1), [std(colors[0], { flatShading: true })]); roof.rotation.y = Math.PI / 4; roof.position.y = legH + roofH / 2; roof.castShadow = true; g.add(roof);
        const val = box(L, 0.3, 0.02, std(th.secondary || '#d9a441'), 0, legH - 0.15, T / 2); g.add(val);
        const num = textTexture([(it.name.match(/\d+/) || [it.id])[0]], { w: 128, h: 64, bg: th.secondary || '#d9a441', color: th.ink || '#000', fs: 44 });
        const nm = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.28), new THREE.MeshBasicMaterial({ map: num })); nm.position.set(0, legH - 0.15, T / 2 + 0.015); g.add(nm);
        g.add(box(1.8, 0.04, 0.6, M.white, 0, 0.75, T / 2 - 0.6)); g.add(box(1.8, 0.7, 0.02, std(th.primary), 0, 0.37, T / 2 - 0.3));
        for (let i = 0; i < 4; i++) { const s = box(0.25, 0.18, 0.25, std(['#f3d27a', '#c1272d', '#ffffff', '#2c7a7b'][i]), -0.6 + i * 0.4, 0.86, T / 2 - 0.6); g.add(s); }
      } else {
        g.add(box(Math.max(0.2, L), Math.max(0.1, h), Math.max(0.2, T), std('#999'), 0, Math.max(0.1, h) / 2, 0));
      }
      g.traverse(o => { if (o.isMesh) { o.userData.itemId = it.id; } });
      if (!fixed) pickables.push(g);
      // 点位编号气泡
      let labelObj = null;
      if (!fixed) {
        const zc = (EL.ZONES[it.zone] || {}).color || '#1d4ed8';
        const s = labelSprite(it.id, zc);
        const c = g.userData.center;
        if (c) s.position.set(c[0], 2.2, c[1]); else s.position.set(0, Math.max(1.4, (it.h || 0) + (it.z || 0) + 0.5), 0);
        s.visible = state.labels; g.add(s); labels.push(s); labelObj = s;
        // 精确尺寸：seatblock/standing 已用世界坐标，其余在局部坐标
      }
      world.add(g);
      if (!fixed) itemMeshes.set(it.id, { g, geomSig: itemGeomSig(it), posSig: itemPosSig(it), item: it, label: labelObj });
      return g;
    }

    function venueSignature(p) {
      return JSON.stringify([p.venue.id, p.venue.W, p.venue.D, p.venue.H, p.venue.outdoor, p.venue.doors, p.venue.columns, p.venue.fixed, p.venue.keepClear, p.needs.theme, state.crowd]);
    }
    function itemGeomSig(it) {
      return JSON.stringify([it.kind, it.w, it.d, it.h, it.color, it.label, it.parts, it.tables, it.teams, it.chairs, it.customGroup]);
    }
    function itemPosSig(it) {
      return JSON.stringify([it.x, it.y, it.z || 0, it.facing || 'S']);
    }
    const sharedMats = new Set(Object.values(M));
    function disposeObject(obj, id) {
      if (!obj) return;
      obj.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
            if (sharedMats.has(m)) return;
            if (m.map && !Object.values(kvCache).includes(m.map)) m.map.dispose();
            m.dispose();
          });
        }
      });
      world.remove(obj);
      if (id != null) {
        const rec = itemMeshes.get(id);
        if (rec) {
          pickables = pickables.filter(p => p !== rec.g);
          if (rec.label) labels = labels.filter(l => l !== rec.label);
          animated = animated.filter(a => !(a.mesh && rec.g.children.includes(a.mesh)) && !(a.light && rec.g.children.includes(a.light)));
          moves = moves.filter(m => m.g !== rec.g);
          grows = grows.filter(gr => gr.g !== rec.g);
          itemMeshes.delete(id);
        }
      }
    }
    function clearFlow() {
      if (!flowGroup) return;
      disposeObject(flowGroup);
      flowGroup = null;
      flowDots = [];
      animated = animated.filter(a => !a.ring);
    }

    function buildFlow() {
      clearFlow();
      const v = plan.venue, items = plan.items;
      const main = v.doors.find(d => d.main) || v.doors[0];
      if (!main) return;
      const pts = [];
      const c = main.pos + main.width / 2;
      const inPt = main.wall === 'bottom' ? [c, D - 0.6] : main.wall === 'top' ? [c, 0.6] : main.wall === 'left' ? [0.6, c] : [W - 0.6, c];
      const outPt = main.wall === 'bottom' ? [c, D + 2] : main.wall === 'top' ? [c, -2] : main.wall === 'left' ? [-2, c] : [W + 2, c];
      pts.push(outPt, inPt);
      const front = (it, dist) => { const f = FACE[it.facing || 'S']; const cx = it.x + it.w / 2, cy = it.y + it.d / 2; const half = (it.facing === 'E' || it.facing === 'W') ? it.w / 2 : it.d / 2; return [cx + f[0] * (half + dist), cy + f[1] * (half + dist)]; };
      const sign = items.find(i => i.kind === 'signin'); if (sign) pts.push(front(sign, 0.9));
      const pw = items.find(i => i.kind === 'photowall'); if (pw) pts.push(front(pw, 1.2));
      const carpet = items.find(i => i.kind === 'carpet');
      const stand = items.find(i => i.kind === 'standing');
      const seats = items.filter(i => i.kind === 'seatblock' || i.kind === 'teamblock' || i.kind === 'tableblock');
      if (carpet) { pts.push([carpet.x + carpet.w / 2, carpet.y + carpet.d + 0.6]); pts.push([carpet.x + carpet.w / 2, carpet.y + carpet.d * 0.35]); }
      else if (seats.length) { pts.push([W / 2, Math.min(D - 1.5, Math.max(...seats.map(s => s.y + s.d)) + 0.5)]); pts.push([W / 2, Math.min(...seats.map(s => s.y)) + 1.0]); }
      else if (stand) { pts.push([stand.x + stand.w / 2, stand.y + stand.d * 0.5]); }
      const v3 = pts.map(([x, y]) => { const [X, Z] = P(x, y); return new THREE.Vector3(X, 0.08, Z); });
      const curve = new THREE.CatmullRomCurve3(v3, false, 'catmullrom', 0.2);
      flowGroup = new THREE.Group(); flowGroup.userData.flow = true;
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 200, 0.05, 6, false), new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.55 }));
      tube.userData.flow = true; flowGroup.add(tube);
      const n = 14;
      for (let i = 0; i < n; i++) {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), new THREE.MeshBasicMaterial({ color: 0x67e8f9 }));
        dot.userData = { curve, t: i / n, flow: true }; flowDots.push(dot); flowGroup.add(dot);
      }
      // 动线终点光环
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.6, 32), new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.copy(v3[v3.length - 1]); ring.userData.flow = true; animated.push({ ring }); flowGroup.add(ring);
      flowGroup.visible = state.flow;
      world.add(flowGroup);
    }

    function disposeWorld() {
      world.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.map && !Object.values(kvCache).includes(m.map)) m.map.dispose(); m.dispose(); }); } });
      scene.remove(world); world = new THREE.Group(); scene.add(world);
      pickables = []; walls = []; animated = []; flowDots = []; ledTex = []; grows = []; labels = []; moves = []; itemMeshes = new Map(); flowGroup = null; selBox = null; selFoot = null; hoverBox = null; hoverId = null;
    }

    function setPlan(p, o) {
      o = o || {};
      const first = !plan;
      if (reduced.matches) o.animate = false;
      const nextSig = venueSignature(p);
      const canIncremental = !first && !o.staged && !o.forceRebuild && !o.animate && nextSig === venueSig;
      if (canIncremental) {
        // 增量更新：保留未变物件，仅平滑移动或局部替换变化项，绝不重播整场搭建
        plan = p;
        const vis = p.items.filter(i => !i.hidden);
        const seen = new Set();
        let changed = 0;
        const now = clock.getElapsedTime();
        for (const it of vis) {
          seen.add(it.id);
          const rec = itemMeshes.get(it.id);
          const gSig = itemGeomSig(it), pSig = itemPosSig(it);
          if (rec && rec.geomSig === gSig) {
            if (rec.posSig !== pSig) {
              const worldPlaced = ['seatblock', 'tableblock', 'teamblock'].includes(it.kind);
              const [cx, cz] = worldPlaced ? [0, 0] : P(it.x + it.w / 2, it.y + it.d / 2);
              const ty = worldPlaced ? 0 : (it.z || 0);
              const tRot = ['seatblock', 'tableblock', 'teamblock', 'carpet', 'standing'].includes(it.kind) ? 0 : (ROT[it.facing || 'S'] || 0);
              moves = moves.filter(m => m.g !== rec.g);
              if (reduced.matches || worldPlaced) {
                rec.g.position.set(cx, ty, cz); rec.g.rotation.y = tRot;
              } else {
                moves.push({ g: rec.g, fromPos: rec.g.position.clone(), toPos: new THREE.Vector3(cx, ty, cz), fromRot: rec.g.rotation.y, toRot: tRot, start: now, dur: 0.36 });
              }
              rec.posSig = pSig; rec.item = it; rec.g.userData.item = it;
              changed++;
            }
          } else {
            if (rec) disposeObject(rec.g, it.id);
            const g = buildItem(it);
            // 增量替换立即可见，避免 growsStart 丢失或后台帧节流导致桌椅/物件消失
            g.visible = true;
            changed++;
          }
        }
        for (const [id, rec] of [...itemMeshes.entries()]) {
          if (!seen.has(id)) { disposeObject(rec.g, id); changed++; }
        }
        if (changed) { buildFlow(); renderer.shadowMap.needsUpdate = true; }
        if (o.selected) select(o.selected);
        lastUpdate = { mode: 'incremental', changed, total: vis.length };
        invalidate();
        return;
      }
      walk.exit();camAnim=null;roof.length=0;renderer.shadowMap.needsUpdate=true;
      plan = p; W = p.venue.W; D = p.venue.D; H = p.venue.H || 6; venueSig = nextSig;
      disposeWorld();
      const v = p.venue;
      ov.hidden=v.id==='hack';
      scene.background = hex(state.night ? BG.night : (v.outdoor ? BG.out : BG.day));
      scene.fog=v.outdoor&&v.id!=='custom'?new THREE.Fog(hex(state.night?BG.night:BG.out),60,160):null;
      buildVenue();
      const order = { A: 0, B: 1, C: 2, D: 3, F: 4, E: 5, G: 6 };
      const vis = p.items.filter(i => !i.hidden).sort((a, b) => (order[a.zone] ?? 9) - (order[b.zone] ?? 9));
      if(!o.staged)vis.forEach((it,i)=>{
        const g=buildItem(it);if(!o.animate)return;
        grows.push({g,y:g.position.y,delay:Math.min(.94,i*.012),dur:.21});g.visible=false;
      });
      if(!o.staged)buildFlow();
      const span = Math.max(W, D);
      sun.position.set(-W * 0.3, span * 1.4, D * 0.6); sun.target.position.set(0, 0, 0);
      const sc = sun.shadow.camera; sc.left = -span * 0.8; sc.right = span * 0.8; sc.top = span * 0.8; sc.bottom = -span * 0.8; sc.far = span * 4; sc.updateProjectionMatrix();
      applyNight();
      if (first && o.animate) { // 首次出方案：镜头从高空远处缓缓推进到鸟瞰
        camera.position.set(-W*.55,span*.84,D*1.08);controls.target.set(0,0,0);controls.update();
        setView('bird',false,.75);
      } else if (first || o.resetCamera) setView('bird', !o.animate);
      if (o.selected) select(o.selected);
      growsStart = clock.getElapsedTime();
      lastUpdate = { mode: 'full', changed: vis.length, total: vis.length };
      invalidate();
      if(o.staged)return assemble(vis,o.staged);
    }
    async function assemble(items,trace){
      const categories=['舞台与主屏','布置座位','搭建主题装置','签到与展架','灯光音响'];
      const group=k=>['stage','backdrop','led','lectern','flowers','runway'].includes(k)?0:['seatblock','tableblock','teamblock','standing'].includes(k)?1:['truss','speaker','light'].includes(k)?4:['signin','rollup','guide','arch','desk','tea','plant','console'].includes(k)?3:2;
      const frame=async()=>{await new Promise(resolve=>requestAnimationFrame(resolve));trace.signal.throwIfAborted()};
      const settle=async()=>{do{await frame()}while(camAnim||grows.length)};
      const venue=trace.task('搭建场地',`${W} × ${D} m`);
      await settle();venue.end();
      for(const [index,label] of categories.entries()){
        const batch=items.filter(it=>group(it.kind)===index);if(!batch.length)continue;
        const task=trace.task(label,`${batch.length} 个点位`);
        const centre=new THREE.Vector3();
        for(const it of batch)centre.add(new THREE.Vector3(it.x+it.w/2-W/2,1,it.y+it.d/2-D/2));
        centre.divideScalar(batch.length);
        const span=Math.max(W,D),z=index===0?.49:.8;
        flyTo({pos:centre.clone().add(new THREE.Vector3((index%2?-.26:.26)*span,span*.53,span*z)),target:centre},1.55);
        for(const [i,it] of batch.entries()){
          const g=buildItem(it);task.update(`${it.id} · ${it.name}　${i+1}/${batch.length}`);
          if(!reduced.matches){
            if(!grows.length)growsStart=clock.getElapsedTime();
            grows.push({g,y:g.position.y,delay:Math.max(0,clock.getElapsedTime()-growsStart),dur:.54});g.visible=false;
          }
          invalidate();await frame();
        }
        await settle();task.end();
      }
      buildFlow();applyNight();renderer.shadowMap.needsUpdate=true;setView('bird',false,1.25);await settle();
    }

    let fitBird=false;
    function overview(aspect=camera.aspect){
      const direction=new THREE.Vector3(-.38,.92,1).normalize();
      const side=new THREE.Vector3(direction.z,0,-direction.x).normalize();
      const up=new THREE.Vector3().crossVectors(direction,side);
      const target=new THREE.Vector3(0,H*.28,0),tan=Math.tan(camera.fov*Math.PI/360);
      let distance=0;
      for(const x of [-W/2,W/2])for(const z of [-D/2,D/2])for(const y of [0,H]){
        const v=new THREE.Vector3(x,y,z).sub(target);
        const span=Math.max(Math.abs(side.dot(v))/aspect,Math.abs(up.dot(v)));
        distance=Math.max(distance,direction.dot(v)+span*1.09/tan);
      }
      return {pos:direction.multiplyScalar(distance).add(target).toArray(),target:target.toArray()};
    }
    controls.addEventListener('start',()=>{fitBird=false});
    const VIEWS = {
      bird: () => overview(),
      top: () => ({ pos: [0, Math.max(W, D) * 1.25, 0.01], target: [0, 0, 0] }),
      audience: () => {
        const seats = plan.items.filter(i => ['seatblock', 'standing', 'tableblock', 'teamblock'].includes(i.kind));
        const yb = seats.length ? Math.max(...seats.map(s => s.y + s.d)) : D * 0.7;
        const st = plan.items.find(i => i.kind === 'stage');
        const sx = st ? st.x + st.w / 2 : W / 2;
        if(plan.venue.id==='hack')return {pos:[-3.2,1.64,Math.min(D*.28,yb-D/2)],target:[.6,2.15,-D*.39]};
        const [x, z] = P(sx, Math.min(D - 0.5, yb + 0.6)); const [tx, tz] = P(sx, st ? st.y + st.d / 2 : 2);
        return { pos: [x, 2.1, z], target: [tx, 2.2, tz] };
      },
      entrance: () => {
        const m = plan.venue.doors.find(d => d.main) || plan.venue.doors[0];
        if (!m) return VIEWS.audience();
        const c = m.pos + m.width / 2;
        const ip = m.wall === 'bottom' ? [c, D - 0.4] : m.wall === 'top' ? [c, 0.4] : m.wall === 'left' ? [0.4, c] : [W - 0.4, c];
        const [x, z] = P(ip[0], ip[1]);
        return { pos: [x, 1.7, z], target: [x * 0.2, 1.5, z * 0.2] };
      },
      stage: () => {
        const st = plan.items.find(i => i.kind === 'stage');
        if (!st) return VIEWS.bird();
        const [x, z] = P(st.x + st.w / 2, st.y + st.d * 0.6);
        return { pos: [x, 2.3, z], target: [x, 1.2, z + D * 0.5] };
      }
    };
    function flyTo(to, dur) {
      fitBird=false;
      walk.exit();controls.enabled=false;
      const from = { pos: camera.position.clone(), target: controls.target.clone() };
      const dist = from.pos.distanceTo(to.pos) + from.target.distanceTo(to.target);
      const span = Math.max(W, D);
      // 时长随距离变化，远距离转场时镜头先抬高再落下，像无人机飞过去
      camAnim={from,to,t0:clock.getElapsedTime(),dur:reduced.matches?.001:dur||.9,lift:Math.min(span*.12,dist*.09)};
      invalidate();
    }
    function setView(name, instant, dur) {
      walk.exit();
      if (!plan) return;
      const v = (VIEWS[name] || VIEWS.bird)();
      const to = { pos: new THREE.Vector3(...v.pos), target: new THREE.Vector3(...v.target) };
      state.rotate = state.rotate && name !== 'top';
      if(instant){camera.position.copy(to.pos);controls.target.copy(to.target);controls.update();camAnim=null;}
      else flyTo(to,dur);
      fitBird=name==='bird';
    }
    function focus(id) { // 双击：飞到物料跟前
      const g = pickables.find(p => p.userData.id === id); if (!g) return;
      const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
      const r = Math.max(2.5, Math.max(sz.x, sz.y, sz.z) * 1.6);
      const dir = camera.position.clone().sub(controls.target).setY(0); if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1); dir.normalize();
      flyTo({ pos: c.clone().add(dir.multiplyScalar(r)).setY(Math.max(1.6, c.y + r * 0.55)), target: c.clone() });
    }

    function applyNight() {
      const n = state.night, out = plan && plan.venue.outdoor;
      hemi.intensity = n ? 0.18 : (envTex ? (out ? 0.55 : 0.45) : (out ? 1.0 : 0.85));
      sun.intensity = n ? 0.15 : (envTex ? (out ? 1.8 : 0.95) : (out ? 2.2 : 1.2));
      renderer.toneMappingExposure=n?1.25:plan?.needs.custom ? .88 : 1.05;
      scene.background = hex(n ? BG.night : (out ? BG.out : BG.day));
      if (scene.fog) scene.fog.color = hex(n ? BG.night : BG.out);
      scene.environment = n ? null : envTex;
      animated.forEach(a => { if (a.ledGlow) a.light.intensity = n ? 25 : 4; });
      walls.forEach(w => { (Array.isArray(w.material) ? w.material : [w.material]).forEach(m => { if (m.color && m.map) m.color.set(n ? '#6a6670' : '#ffffff'); }); });
    }

    function boxOf(g) { // 包围盒不计编号标签
      const b = new THREE.Box3();
      g.traverse(o => { if (o.isMesh || o.isInstancedMesh) { if (!o.isSprite) b.expandByObject(o); } });
      return b.isEmpty() ? new THREE.Box3().setFromObject(g) : b;
    }
    function select(id) {
      invalidate();
      if (selBox) { world.remove(selBox); selBox.geometry.dispose(); selBox = null; }
      if (selFoot) { world.remove(selFoot); selFoot.geometry.dispose(); selFoot.material.dispose(); selFoot = null; }
      if (!id) return;
      const g = pickables.find(p => p.userData.id === id); if (!g) return;
      const b = boxOf(g).expandByScalar(0.04);
      selBox = new THREE.Box3Helper(b, 0x165dff); selBox.material.depthTest = false; selBox.renderOrder = 8; world.add(selBox); selBox.userData.id = id; if (hoverBox) { world.remove(hoverBox); hoverBox.geometry.dispose(); hoverBox = null; }
      // 地面投影：选中物料脚下一块淡蓝色，呼吸闪烁
      const sz = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
      selFoot = new THREE.Mesh(new THREE.PlaneGeometry(sz.x + 0.3, sz.z + 0.3), new THREE.MeshBasicMaterial({ color: 0x165dff, transparent: true, opacity: 0.25, depthWrite: false }));
      selFoot.rotation.x = -Math.PI / 2; selFoot.position.set(c.x, b.min.y + 0.02, c.z); selFoot.renderOrder = 7; world.add(selFoot);
    }
    function hover(id) {
      if (id === hoverId) return;
      hoverId = id;
      invalidate();
      if (hoverBox) { world.remove(hoverBox); hoverBox.geometry.dispose(); hoverBox = null; }
      if (opts.onHover) opts.onHover(id);
      if (!id || id === (selBox && selBox.userData.id)) return;
      const g = pickables.find(p => p.userData.id === id); if (!g) return;
      hoverBox = new THREE.Box3Helper(boxOf(g).expandByScalar(0.03), 0x7fb0ff); hoverBox.material.transparent = true; hoverBox.material.opacity = 0.9; world.add(hoverBox);
    }

    // 点选 → 回调（与 2D 点位图同步）
    const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
    let down = null;
    function pick(e) {
      const r = renderer.domElement.getBoundingClientRect();
      mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(mouse, camera);
      const hits = ray.intersectObjects(pickables, true).filter(h => h.object.userData.itemId && !h.object.isSprite);
      return hits.length ? hits[0].object.userData.itemId : null;
    }
    let lastMove = 0, dragging = false;
    renderer.domElement.addEventListener('pointerdown',e=>{if(camAnim)return;down=[e.clientX,e.clientY];dragging=true;if(state.rotate){state.rotate=false;controls.autoRotate=false;opts.onState?.('rotate',false)}});
    renderer.domElement.addEventListener('pointermove', e => {
      if (dragging && down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) { hover(null); return; }
      const now = performance.now(); if (now - lastMove < 60) return; lastMove = now;
      hover(pick(e));
    });
    renderer.domElement.addEventListener('pointerleave', () => hover(null));
    renderer.domElement.addEventListener('pointerup', e => {
      dragging = false;
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      const id = pick(e);
      select(id);
      if (opts.onSelect) opts.onSelect(id);
    });
    renderer.domElement.addEventListener('dblclick', e => { const id = pick(e); if (id) focus(id); });

    function resize() {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%';
      camera.aspect = w / h; camera.updateProjectionMatrix();
      if(plan&&fitBird){const v=overview();if(camAnim)camAnim.to.pos.fromArray(v.pos);else{camera.position.fromArray(v.pos);camera.lookAt(controls.target)}}
      if(plan)invalidate();
    }
    const ro = (typeof ResizeObserver !== 'undefined') ? new ResizeObserver(resize) : null; if (ro) ro.observe(el); else window.addEventListener('resize', resize);
    resize();

    let raf=0,lastLed=0,running=true,movingUntil=0;
    function invalidate(){if(running&&!raf&&!document.hidden)raf=requestAnimationFrame(tick)}
    controls.addEventListener('change',invalidate);
    const events=new AbortController();
    document.addEventListener('visibilitychange',invalidate,{signal:events.signal});
    window.addEventListener('keydown',e=>{if(renderer.domElement.classList.contains('walking'))invalidate()},{signal:events.signal});
    renderer.domElement.addEventListener('pointermove',()=>{if(renderer.domElement.classList.contains('walking'))invalidate()});
    document.querySelector('[data-state="heat"]').addEventListener('change',()=>{movingUntil=performance.now()+650;invalidate()},{signal:events.signal});
    const tmp = new THREE.Vector3();
    function tick() {
      raf=0;if(!running||document.hidden)return;
      const t = clock.getElapsedTime();
      if (camAnim) {
        const k = Math.min(1, (t - camAnim.t0) / camAnim.dur), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        camera.position.lerpVectors(camAnim.from.pos, camAnim.to.pos, e); controls.target.lerpVectors(camAnim.from.target, camAnim.to.target, e);
        if(camAnim.dur<=.91)camera.position.y+=Math.sin(Math.PI*e)*(camAnim.lift||0);
        if(k>=1){const seated=camAnim.to.seated;camAnim=null;controls.enabled=true;if(seated){camera.lookAt(controls.target);walk.enter(plan.venue)}}
      }
      controls.autoRotate=state.rotate&&!camAnim&&!reduced.matches;controls.autoRotateSpeed=.8;
      const walking=walk.step();if(!walking)controls.update();
      for(const part of roof)part.visible=camera.position.y<H;
      if (selFoot) selFoot.material.opacity = 0.16 + (Math.sin(t * 3.2) + 1) * 0.08;
      if(grows.length){
        let done=true;
        for(const gr of grows){const rawK=(t-growsStart-gr.delay)/gr.dur;const k=Number.isFinite(rawK)?THREE.MathUtils.clamp(rawK,0,1):1;gr.g.visible=k>0;gr.g.position.y=gr.y+.24*(1-k)**3;if(k<1)done=false;}
        if(done){grows=[];renderer.shadowMap.needsUpdate=true;}
      }
      if(moves.length){
        const rest=[];
        for(const mv of moves){
          const k=THREE.MathUtils.clamp((t-mv.start)/mv.dur,0,1),e=1-Math.pow(1-k,3);
          mv.g.position.lerpVectors(mv.fromPos,mv.toPos,e);
          let dr=mv.toRot-mv.fromRot;if(dr>Math.PI)dr-=Math.PI*2;if(dr<-Math.PI)dr+=Math.PI*2;
          mv.g.rotation.y=mv.fromRot+dr*e;
          if(k<1)rest.push(mv);
        }
        moves=rest;
        if(!moves.length)renderer.shadowMap.needsUpdate=true;
      }
      // 墙体剖切：镜头所在一侧的墙变半透明，像“剖面模型”
      let fading=false;
      if (walls.length) {
        walls.forEach(w => {
          const n = w.userData.nrm; if (!n) return;
          const out = n[0] !== 0 ? camera.position.x * n[0] > W / 2 - 0.5 : camera.position.z * n[1] > D / 2 - 0.5;
          const highCam = camera.position.y > H * 1.6;
          const op = out ? 0.08 : (highCam && (n[1] === 1) ? 0.25 : 1);
          const mat=w.material;
          if(!mat.transparent){mat.transparent=true;mat.needsUpdate=true}
          if(Math.abs(op-mat.opacity)>.01){mat.opacity+=(op-mat.opacity)*.24;fading=true}else mat.opacity=op;
          mat.depthWrite=mat.opacity>.9;
        });
      }
      animated.forEach(a => { if (a.ring) { const s = 1 + (t % 1.5) * 0.6; a.ring.scale.set(s, s, s); a.ring.material.opacity = 0.8 - (t % 1.5) / 1.5 * 0.8; } if (a.glow) a.mesh.material.emissiveIntensity = 0.5 + Math.sin(t * 3) * 0.3; });
      flowDots.forEach(d => { const u = (d.userData.t + t * 0.06) % 1; d.userData.curve.getPointAt(u, tmp); d.position.copy(tmp); d.position.y = 0.15; });
      if (t - lastLed > 0.05) { ledTex.forEach(f => f(t)); lastLed = t; }
      renderer.render(scene, camera);
      if(camAnim||grows.length||moves.length||controls.autoRotate||walking||fading||performance.now()<movingUntil)invalidate();
      if(plan&&!el.dataset.painted){el.dataset.painted='true';performance.mark('event-3d');}
    }
    invalidate();

    // 离屏 GPU 色调映射 + sRGB 翻转 blitter（截图全程不碰屏幕可见画布，彻底消除渲染闪烁）
    const blitCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const blitMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, exposure: { value: 1.05 } },
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
      fragmentShader: 'uniform sampler2D tDiffuse;uniform float exposure;varying vec2 vUv;vec3 aces(vec3 x){x*=exposure*0.6;return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0);}vec3 toSRGB(vec3 c){vec3 lo=c*12.92;vec3 hi=1.055*pow(max(c,vec3(0.0)),vec3(1.0/2.4))-0.055;return mix(lo,hi,step(vec3(0.0031308),c));}void main(){vec4 t=texture2D(tDiffuse,vec2(vUv.x,1.0-vUv.y));gl_FragColor=vec4(toSRGB(aces(t.rgb)),1.0);}',
      depthTest: false, depthWrite: false, toneMapped: false
    });
    const blitScene = new THREE.Scene();
    blitScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blitMat));

    // 导出带水印的效果图 PNG（红线：标注“示意”）
    async function snapshot(o) {
      o = o || {};
      const src=renderer.domElement, Wd=o.width||src.width, Hd=o.height||Math.round(Wd/camera.aspect);
      const c=canvas(Wd,Hd), g=c.getContext('2d');
      const shot=camera.clone();shot.aspect=Wd/Hd;
      if(o.preset){shot.position.set(...o.preset.pos);shot.lookAt(...o.preset.target);shot.fov=o.preset.fov||52;}
      shot.updateProjectionMatrix();
      const restore=[];
      const visibility=(m,on)=>{restore.push([m,m.visible]);m.visible=on};
      const falling=grows.map(gr=>[gr.g,gr.g.position.y,gr.g.visible]);
      for(const gr of grows){gr.g.position.y=gr.y;gr.g.visible=true;}
      const sliding=moves.map(mv=>[mv.g,mv.g.position.clone(),mv.g.rotation.y]);
      for(const mv of moves){mv.g.position.copy(mv.toPos);mv.g.rotation.y=mv.toRot;}
      if(o.seated)world.traverse(m=>{if(m.userData.seated)visibility(m,false)});
      for(const m of roof)visibility(m,shot.position.y<H);
      for(const m of walls){const n=m.userData.nrm;if(n)visibility(m,n[0]*shot.position.x<W/2-.1&&n[1]*shot.position.z<D/2-.1)}
      labels.forEach(m=>visibility(m,false));
      if(o.preset)world.traverse(m=>{if(m.userData.flow||m===selBox||m===selFoot||m===hoverBox)visibility(m,false)});
      let rt1, rt2;
      try{
        const isGL2 = renderer.capabilities.isWebGL2;
        const canHalf = isGL2 && renderer.extensions.has('EXT_color_buffer_float');
        rt1 = new THREE.WebGLRenderTarget(Wd, Hd, {
          type: canHalf ? THREE.HalfFloatType : THREE.UnsignedByteType,
          samples: isGL2 ? 4 : 0
        });
        rt2 = new THREE.WebGLRenderTarget(Wd, Hd, { type: THREE.UnsignedByteType, depthBuffer: false, stencilBuffer: false });
        renderer.shadowMap.needsUpdate = true;
        renderer.setRenderTarget(rt1);
        renderer.render(scene, shot);
        blitMat.uniforms.tDiffuse.value = rt1.texture;
        blitMat.uniforms.exposure.value = renderer.toneMappingExposure || 1.05;
        renderer.setRenderTarget(rt2);
        renderer.render(blitScene, blitCam);
        const pixels = new Uint8Array(Wd * Hd * 4);
        renderer.readRenderTargetPixels(rt2, 0, 0, Wd, Hd, pixels);
        renderer.setRenderTarget(null);
        g.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), Wd, Hd), 0, 0);
      }catch{
        renderer.setRenderTarget(null);
        const size=renderer.getSize(new THREE.Vector2()),ratio=renderer.getPixelRatio();
        renderer.setDrawingBufferSize(Wd,Hd,1); renderer.shadowMap.needsUpdate=true;
        renderer.render(scene,shot);g.drawImage(src,0,0);
        renderer.setDrawingBufferSize(size.x,size.y,ratio);renderer.render(scene,camera);
      }finally{
        if(rt1)rt1.dispose();
        if(rt2)rt2.dispose();
        renderer.setRenderTarget(null);
        for(const [m,on] of restore)m.visible=on;
        for(const [m,y,on] of falling){m.position.y=y;m.visible=on;}
        for(const [m,p,ry] of sliding){m.position.copy(p);m.rotation.y=ry;}
      }
      if(o.review)return c.toDataURL('image/jpeg',.74);
      const fs = Math.round(Wd / 22);
      g.save(); g.globalAlpha = 0.13; g.fillStyle = '#ffffff'; g.font = `800 ${fs}px "PingFang SC","Microsoft YaHei",sans-serif`;
      g.translate(Wd / 2, Hd / 2); g.rotate(-Math.PI / 9);
      for (let y = -Hd; y < Hd; y += fs * 3.2) for (let x = -Wd; x < Wd; x += fs * 6) g.fillText('示意图', x + ((y / (fs * 3.2)) % 2 ? fs * 3 : 0), y);
      g.restore();
      const bfs = Math.round(Wd / 48);
      g.fillStyle = '#d62828'; g.fillRect(Wd - bfs * 11.2, bfs * 0.8, bfs * 10.4, bfs * 2);
      g.fillStyle = '#fff'; g.font = `800 ${bfs * 1.05}px "PingFang SC","Microsoft YaHei",sans-serif`; g.textBaseline = 'middle'; g.fillText('示意图 · 非实景', Wd - bfs * 10.4, bfs * 1.8);
      if (o.title) { g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, 0, Wd * 0.6, bfs * 3.2); g.fillStyle = '#fff'; g.font = `700 ${bfs * 1.1}px "PingFang SC","Microsoft YaHei",sans-serif`; g.fillText(o.title, bfs, bfs * 1.6); }
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(0, Hd - bfs * 2, Wd, bfs * 2);
      g.fillStyle = '#fff'; g.font = `500 ${bfs * 0.72}px "PingFang SC","Microsoft YaHei",sans-serif`; g.fillText(DISCLAIM, bfs * 0.8, Hd - bfs);
      const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));
      const reader=new FileReader();
      const url=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob)});
      return markPNG(url);
    }

    async function views(onImage,signal){
      const source=plan;
      const angles=[['鸟瞰',overview(16/9)],['入口',VIEWS.entrance()],['舞台视角',VIEWS.stage()],['观众席',VIEWS.audience()]];
      const report=Sight.analyze(plan),s=report.guest;
      if(s){const [x,z]=P(s.x,s.y),[cx,cy,h]=report.target;angles.push([s.label,{pos:[x,1.2,z],target:[cx-W/2,h,cy-D/2],fov:62}])}
      const result=[];
      for(const [title,preset] of angles){
        await new Promise(resolve=>requestAnimationFrame(resolve));
        signal?.throwIfAborted();
        if(source!==plan)return null;
        const img=await snapshot({title:'现场 · '+title,preset,width:1600,height:900,seated:title===s?.label});
        signal?.throwIfAborted();
        if(source!==plan)return null;
        result.push({title,key:'view-'+title,img});
        onImage?.(result.at(-1));
      }
      return result;
    }

    function setState(k, v) {
      state[k] = v;
      invalidate();
      if (k === 'night') applyNight();
      if (k === 'labels') labels.forEach(l => { l.visible = v; });
      if (k === 'flow') { if (flowGroup) flowGroup.visible = v; else world.traverse(o => { if (o.userData && o.userData.flow) o.visible = v; }); }
      if (k === 'crowd' && plan) setPlan(plan, { forceRebuild: true });
    }

    return {
      setPlan, setView, select, focus, snapshot, resize, setState, getState: () => Object.assign({}, state),
      views,
      async reviewViews(signal){
        const images=[];
        for(const preset of [overview(16/9),VIEWS.entrance()]){
          signal.throwIfAborted();images.push(await snapshot({preset,review:true,width:672,height:378}));
        }
        return images;
      },
      _internals: () => ({ scene, camera, controls, renderer, el, W, D, H, flyTo, getPlan: () => plan, lastUpdate: () => lastUpdate }),
      lastUpdate: () => lastUpdate,
      replay() { if (plan) setPlan(plan, { animate: true, forceRebuild: true }); },
      pause(){running=false;cancelAnimationFrame(raf);raf=0},resume(){running=true;invalidate()},
      dispose(){events.abort();running=false;cancelAnimationFrame(raf);if(ro)ro.disconnect();disposeWorld();renderer.dispose();el.innerHTML=''}
    };
  }

  root.ELT = { create, available: () => { try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch (e) { return false; } } };
})(typeof self !== 'undefined' ? self : this);
