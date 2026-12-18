/* 座位视角（参考 zuonaar-cinema-simulator 的「坐进座位看银幕」思路，MIT，代码为本项目自写）
 * 点任意座位 → 镜头飞到坐姿眼高看主屏；视角数据卡；视野热力图；嘉宾席 / 媒体机位推荐；进场漫游。
 * 计算全部来自 js/sight.js，这里只负责三维呈现和交互。 */
(function (root) {
  'use strict';
  const $ = s => document.querySelector(s);
  const EYE = 1.2;

  function attach(viewer, getPlan) {
    if (!viewer || !viewer._internals || !root.Sight) return;
    const I = () => viewer._internals();
    let labelsWas = false, report = null, heatOn = false, heatGroup = null, ring = null, current = null, walking = false;
    let walkTimer;
    function stopWalk(){clearTimeout(walkTimer);walking=false}

    const bar = $('#seatBar'), count = $('#seatCount'), list = $('#seatList'), hud = $('#seatHud'), legend = $('#legend');
    const heatBox = document.querySelector('[data-state="heat"]');

    function P(x, y) { const k = I(); return [x - k.W / 2, y - k.D / 2]; }
    function target3() { const t = report.target; const [x, z] = P(t[0], t[1]); return new THREE.Vector3(x, t[2], z); }
    function seatPos(s) { const [x, z] = P(s.x, s.y); return new THREE.Vector3(x, EYE, z); }

    // ---------- 热力图：每个座位脚下一枚小圆片 ----------
    function clearHeat() {
      if (!heatGroup) return;
      I().scene.remove(heatGroup);
      heatGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      heatGroup = null;
    }
    function buildHeat(animate) {
      clearHeat();
      if (!heatOn || !report || !report.seats.length || !report.target) return;
      const k = I();
      heatGroup = new THREE.Group();
      const geo = new THREE.CircleGeometry(0.24, 20); geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.88, depthWrite: false });
      const mesh = new THREE.InstancedMesh(geo, mat, report.seats.length);
      const m4 = new THREE.Matrix4(), col = new THREE.Color(), grey = new THREE.Color('#c9cdd4');
      const t = report.target;
      const order = report.seats.map((s, i) => ({ i, d: Math.hypot(s.x - t[0], s.y - t[1]) }));
      const maxD = Math.max(...order.map(o => o.d)) || 1;
      report.seats.forEach((s,i)=>{const [x,z]=P(s.x,s.y);m4.makeTranslation(x,s.table?1.01:1.4,z);mesh.setMatrixAt(i,m4);mesh.setColorAt(i,grey)});
      heatGroup.add(mesh); k.scene.add(heatGroup);
      // 从舞台往后一排排染色，600ms 波纹
      const t0 = performance.now(), dur = animate ? 600 : 0;
      (function step() {
        if (!heatGroup || heatGroup.children[0] !== mesh) return;
        const p = dur ? Math.min(1, (performance.now() - t0) / dur) : 1;
        order.forEach(o => { const s = report.seats[o.i]; mesh.setColorAt(o.i, o.d / maxD <= p ? col.set(root.Sight.colors[s.grade]) : grey); });
        mesh.instanceColor.needsUpdate = true;
        if (p < 1) requestAnimationFrame(step);
      })();
    }

    // ---------- 选中座位的光圈 ----------
    function mark(s) {
      const k = I();
      if (ring) { k.scene.remove(ring); ring.geometry.dispose(); ring.material.dispose(); ring = null; }
      if (!s) return;
      const g = new THREE.RingGeometry(0.3, 0.4, 32); g.rotateX(-Math.PI / 2);
      ring = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#00A58B', transparent: true, opacity: 0.95, depthWrite: false }));
      const [x, z] = P(s.x, s.y); ring.position.set(x, 0.05, z); k.scene.add(ring);
    }

    // ---------- 视角数据卡 ----------
    const f1 = v => (Math.round(v * 10) / 10).toFixed(1);
    function showHud(s) {
      if (!hud) return;
      if (!s) { hud.hidden = true; return; }
      const bad=s.grade==='被遮挡';
      hud.className = 'seat-hud' + (bad ? ' warn' : '');
      hud.innerHTML =
        `<div class="sh-h"><b>${s.label}</b><span class="sh-g" style="--c:${root.Sight.colors[s.grade]}">${s.grade}</span><button class="sh-x" aria-label="退出座位视角">×</button></div>` +
        `<div class="sh-r"><span>离主屏</span><b class="num">${f1(s.distance)} m</b></div>` +
        `<div class="sh-r"><span>主屏视角</span><b class="num">${f1(s.horizontal)}°</b></div>` +
        `<div class="sh-r"><span>仰角</span><b class="num">${f1(s.elevation)}°</b></div>` +
        (bad ? `<div class="sh-w">被 ${s.obstacles.join('、')} 挡住 ${Math.round(s.coverage * 100)}%</div>` : '');
      hud.hidden = false;
      hud.querySelector('.sh-x').onclick = exit;
    }

    // ---------- 坐下 / 退出 ----------
    function sit(s, dur) {
      if (!s || !report || !report.target) return;
      I().scene.traverse(m=>{if(m.userData.seated)m.visible=false});
      stopWalk();
      if (!current) { labelsWas = viewer.getState().labels; if (labelsWas) viewer.setState('labels', false); }
      if(viewer.getState().rotate){viewer.setState('rotate',false);$('[data-state="rotate"]').checked=false}
      if(heatOn&&heatGroup)heatGroup.visible=false;
      $('#viewName').textContent='座位视角';
      current = s; mark(s); showHud(s);
      if (list) list.value = String(report.seats.indexOf(s));
      I().flyTo({pos:seatPos(s),target:target3(),seated:true},dur??.9);
    }
    function release(){
      stopWalk();current=null;mark(null);showHud(null);list.value='';
      I().scene.traverse(m=>{if(m.userData.seated)m.visible=true});
      if(heatGroup)heatGroup.visible=true;
      if(labelsWas)viewer.setState('labels',true);labelsWas=false;
    }
    function exit(){release();$('#viewName').textContent='鸟瞰';viewer.setView('bird')}

    // ---------- 进场漫游：入口 → 过道 → 座位，第一人称 ----------
    function walk(s) {
      s = s || current || (report && (report.guest || report.seats[0]));
      if (!s || walking) return;
      const plan = getPlan(), k = I();
      const door = (plan.venue.doors || []).find(d => d.main) || (plan.venue.doors || [])[0];
      if (!door) return sit(s);
      const c = door.pos + door.width / 2, W = k.W, D = k.D;
      const ip = door.wall === 'bottom' ? [c, D - 0.6] : door.wall === 'top' ? [c, 0.6] : door.wall === 'left' ? [0.6, c] : [W - 0.6, c];
      const aisleX = (plan.items.find(i => i.kind === 'stage') || { x: W / 2 - 0.5, w: 1 });
      const ax = aisleX.x + aisleX.w / 2;
      const pts = [ip, [ax, ip[1]], [ax, s.y], [s.x, s.y]].map(p => { const [x, z] = P(p[0], p[1]); return new THREE.Vector3(x, 1.6, z); });
      walking = true; mark(s); showHud(null);
      k.camera.position.copy(pts[0]); k.controls.target.copy(pts[1]);
      let i = 1;
      (function next() {
        if (i >= pts.length) { walking = false; return sit(s, 0.8); }
        const from = pts[i - 1], to = pts[i], ahead = pts[i + 1] || target3();
        const dur = Math.max(0.6, from.distanceTo(to) / 2.2);
        k.flyTo({ pos: to.clone(), target: (i + 1 < pts.length ? ahead.clone().setY(1.5) : target3()) }, dur);
        i++;walkTimer=setTimeout(next,dur*1000);
      })();
    }

    // ---------- 点选座位：点到座椅区域时取最近的座位 ----------
    const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.45);
    let down = null;
    function nearestSeat(e) {
      if(!report?.target||!report.seats.length||current)return null;
      const k = I(), r = k.renderer.domElement.getBoundingClientRect();
      mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(mouse, k.camera);
      const hit = new THREE.Vector3(); if (!ray.ray.intersectPlane(plane, hit)) return null;
      const px = hit.x + k.W / 2, py = hit.z + k.D / 2;
      let best = null, bd = 0.55;
      for (const s of report.seats) { const d = Math.hypot(s.x - px, s.y - py); if (d < bd) { bd = d; best = s; } }
      return best;
    }
    function bindCanvas() {
      const cv = I().renderer.domElement;
      if (cv.__seat3d) return; cv.__seat3d = true;
      cv.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; }, true);
      cv.addEventListener('pointerup', e => {
        if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5 || walking) return;
        const s = nearestSeat(e);
        if (s) { e.stopImmediatePropagation(); sit(s); }
      }, true);
      window.addEventListener('keydown',e=>{if(e.key==='Escape'&&(current||walking))exit()});
    }

    // ---------- 面板 ----------
    function refreshBar() {
      if (!bar) return;
      const has = report && report.seats.length && report.target;
      bar.hidden = !has;
      if (!has) return;
      count.textContent = `${report.seats.length} 席 · ${report.blocked.length} 席遮挡`;
      list.innerHTML='<option value="">选座位看视角</option>'+report.seats.map((s,i)=>`<option value="${i}">${s.label}${s.grade==='被遮挡'?' · 遮挡':''}</option>`).join('');
      if (current) { const j = report.seats.findIndex(s => s.block === current.block && s.index === current.index); list.value = j >= 0 ? String(j) : ''; }
      $('#guest').disabled = !report.guest; $('#media').disabled = !report.media;
    }
    if(list)list.onchange=()=>{if(list.value==='')return exit();const s=report?.seats[+list.value];if(s)sit(s)};
    if ($('#guest')) $('#guest').onclick = () => report && sit(report.guest);
    if ($('#media')) $('#media').onclick = () => report && sit(report.media);
    if ($('#walk')) $('#walk').onclick = () => walk();
    if (heatBox) heatBox.addEventListener('change', () => { heatOn = heatBox.checked; if (legend) legend.hidden = !heatOn; buildHeat(true); });

    // ---------- 方案变化时重算 ----------
    function recompute(animate) {
      const plan = getPlan(); if (!plan) return;
      report = root.Sight.analyze(plan);
      refreshBar(); buildHeat(animate);
      if (current) {
        const s = report.seats.find(x => x.block === current.block && x.index === current.index);
        if(s&&report.target)sit(s,.12);else exit();
      }
    }
    const orig = viewer.setPlan;
    const preset=viewer.setView;
    viewer.setView=(...args)=>{release();preset(...args)};
    viewer.setPlan=function(p,opts){if(opts?.resetCamera)release();else stopWalk();const r=orig(p,opts);bindCanvas();recompute(true);return r};
    viewer.seat = { sit, walk, exit, report: () => report }; root.__seat = viewer.seat;
    bindCanvas(); recompute(false);
  }

  root.Seat3D = { attach };
})(typeof self !== 'undefined' ? self : this);
