/* 独立「模板与平面图工作台」：支持导入平面图 AI 识别、可视化拖拽编辑柱网/门洞/禁放区、查看任意模板平面图并一键保存生成。 */
window.TemplateStudio = (() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const deep = o => JSON.parse(JSON.stringify(o));
  const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v) || 0));

  let state = null; // { mode:'create'|'edit', entryId, origName, venue, needs, photos, underlay, underlayOpacity, showLayout, sel:null }
  let bound = false;

  function blankVenue() {
    return {
      id: 'custom', name: '新建场地模板', address: '', outdoor: false,
      W: 24, D: 18, H: 5, floor: '#9a958e', wall: '#d9d4cc', wallTexture: 'none',
      doors: [
        { id: 'M1', wall: 'bottom', pos: 10.8, width: 2.4, main: true, exit: false, label: '主入口' },
        { id: 'E1', wall: 'right', pos: 6, width: 1.8, main: false, exit: true, label: '安全出口' },
        { id: 'E2', wall: 'left', pos: 6, width: 1.8, main: false, exit: true, label: '安全出口' }
      ],
      windows: [], columns: [], fixed: [], keepClear: []
    };
  }

  function fileToDataURL(f, maxSide = 1600) {
    return new Promise((res, rej) => {
      const img = new Image(), url = URL.createObjectURL(f);
      img.onerror = () => { URL.revokeObjectURL(url); rej(Error('图片无法读取，请上传 PNG / JPG / WEBP')); };
      img.onload = () => {
        URL.revokeObjectURL(url);
        const k = Math.min(1, maxSide / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k));
        c.height = Math.max(1, Math.round(img.height * k));
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', 0.86));
      };
      img.src = url;
    });
  }

  function setStatus(msg, kind = '') {
    const el = $('#tsStatus');
    if (!el) return;
    el.textContent = msg || '';
    el.dataset.kind = kind;
  }

  function renderCanvas() {
    if (!state) return;
    const v = state.venue;
    const W = Math.max(3, Number(v.W) || 20), D = Math.max(3, Number(v.D) || 15);
    const padL = 78, padT = 64, padR = 54, padB = 56;
    const s = Math.min(720 / W, 520 / D);
    const PW = W * s, PD = D * s;
    const TW = Math.round(padL + PW + padR), TH = Math.round(padT + PD + padB);
    const X = x => +(padL + x * s).toFixed(2), Y = y => +(padT + y * s).toFixed(2);
    const esc = EL.esc;

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${TW} ${TH}" class="ts-svg" data-s="${s}" data-pl="${padL}" data-pt="${padT}">`;
    svg += `<defs>
      <pattern id="tsCol" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="#5b6a67" stroke-width="1.8"/></pattern>
      <pattern id="tsClr" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="12" stroke="#d9483b" stroke-width="2.2" stroke-opacity="0.3"/></pattern>
    </defs>`;
    svg += `<rect width="${TW}" height="${TH}" fill="#fbfcfc"/>`;
    // 顶部总尺寸标尺
    svg += `<text x="${padL}" y="26" font-size="15" font-weight="700" fill="#172421">${esc(v.name || '未命名场地')}</text>`;
    svg += `<text x="${padL}" y="44" font-size="11.5" fill="#637370">${Math.round(W * 1000)} × ${Math.round(D * 1000)} mm${v.outdoor ? ' · 户外' : ` · 净高 ${Math.round((v.H || 0) * 1000)} mm`} · 柱 ${(v.columns || []).length} · 门 ${(v.doors || []).length}</text>`;

    // 房间底面与 1m 网格
    svg += `<rect x="${padL}" y="${padT}" width="${PW}" height="${PD}" fill="#ffffff"/>`;
    if (state.underlay?.src) {
      svg += `<image href="${state.underlay.src}" x="${padL}" y="${padT}" width="${PW}" height="${PD}" preserveAspectRatio="none" opacity="${state.underlayOpacity ?? 0.45}"/>`;
    }
    for (let i = 0; i <= W; i++) {
      svg += `<line x1="${X(i)}" y1="${Y(0)}" x2="${X(i)}" y2="${Y(D)}" stroke="${i % 5 ? '#eff3f2' : '#d8e2df'}" stroke-width="1"/>`;
      if (i % 5 === 0 || i === Math.round(W)) svg += `<text x="${X(i)}" y="${Y(0) - 8}" font-size="10.5" fill="#7c8a87" text-anchor="middle">${i}m</text>`;
    }
    for (let j = 0; j <= D; j++) {
      svg += `<line x1="${X(0)}" y1="${Y(j)}" x2="${X(W)}" y2="${Y(j)}" stroke="${j % 5 ? '#eff3f2' : '#d8e2df'}" stroke-width="1"/>`;
      if (j % 5 === 0 || j === Math.round(D)) svg += `<text x="${X(0) - 8}" y="${Y(j) + 3.5}" font-size="10.5" fill="#7c8a87" text-anchor="end">${j}m</text>`;
    }

    // 可选叠加：按当前场地实时排出的方案点位预览
    if (state.showLayout) {
      try {
        const previewPlan = EL.layout(v, state.needs);
        for (const it of previewPlan.items.filter(i => !i.hidden)) {
          if (it.kind === 'seatblock') {
            for (const c of it.chairs || []) {
              svg += `<rect x="${X(c.x)}" y="${Y(c.y)}" width="${Math.max(2, c.w * s)}" height="${Math.max(2, c.d * s)}" fill="#e9f6f2" stroke="#53a895" stroke-width="0.6" opacity="0.85"/>`;
            }
          } else if (it.kind === 'tableblock') {
            for (const t of it.tables || []) {
              svg += `<circle cx="${X(t.x + t.w / 2)}" cy="${Y(t.y + t.d / 2)}" r="${t.w * s / 2}" fill="#e9f6f2" stroke="#53a895" stroke-width="0.9" opacity="0.85"/>`;
            }
          } else {
            svg += `<rect x="${X(it.x)}" y="${Y(it.y)}" width="${Math.max(3, it.w * s)}" height="${Math.max(3, it.d * s)}" rx="2" fill="#00a58b" fill-opacity="0.12" stroke="#008c75" stroke-width="1" stroke-dasharray="3 2"/>`;
            if (it.w * s > 28) svg += `<text x="${X(it.x + it.w / 2)}" y="${Y(it.y + it.d / 2) + 3.5}" font-size="9.5" fill="#0e5f4f" text-anchor="middle">${esc(it.name.slice(0, 6))}</text>`;
          }
        }
      } catch { /* ignore invalid draft dims while typing */ }
    }

    // 禁放区（可拖拽）
    (v.keepClear || []).forEach((k, idx) => {
      const active = state.sel?.type === 'clear' && state.sel.idx === idx;
      svg += `<g class="ts-drag" data-type="clear" data-idx="${idx}" style="cursor:move">`;
      svg += `<rect x="${X(k.x)}" y="${Y(k.y)}" width="${k.w * s}" height="${k.d * s}" fill="url(#tsClr)" stroke="${active ? '#b91c1c' : '#e05a4f'}" stroke-width="${active ? 2.4 : 1.3}" stroke-dasharray="6 4"/>`;
      svg += `<text x="${X(k.x + k.w / 2)}" y="${Y(k.y + k.d / 2) + 4}" font-size="11" font-weight="600" fill="#a82c22" text-anchor="middle">${esc(k.label || '禁放区')}</text>`;
      svg += `</g>`;
    });

    // 外墙框
    svg += `<rect x="${padL}" y="${padT}" width="${PW}" height="${PD}" fill="none" stroke="#1f2c2a" stroke-width="${v.outdoor ? 2 : 5}" ${v.outdoor ? 'stroke-dasharray="10 5"' : ''}/>`;

    // 门与安全出口（可沿墙拖拽）
    (v.doors || []).forEach((dr, idx) => {
      const r = EL.doorRect(v, dr, 0.01), z = EL.doorRect(v, dr, dr.exit ? 2.0 : 1.5);
      const hz = dr.wall === 'top' || dr.wall === 'bottom';
      const active = state.sel?.type === 'door' && state.sel.idx === idx;
      svg += `<g class="ts-drag" data-type="door" data-idx="${idx}" style="cursor:${hz ? 'ew-resize' : 'ns-resize'}">`;
      svg += `<rect x="${X(z.x)}" y="${Y(z.y)}" width="${z.w * s}" height="${z.d * s}" fill="${dr.main ? '#0ea5e9' : '#00a58b'}" fill-opacity="0.07" stroke="${dr.main ? '#0284c7' : '#00a58b'}" stroke-dasharray="4 3" stroke-width="${active ? 1.8 : 0.9}"/>`;
      svg += hz
        ? `<rect x="${X(r.x)}" y="${Y(r.y) - 5}" width="${r.w * s}" height="10" rx="2" fill="#fff" stroke="${active ? '#006953' : (dr.main ? '#0369a1' : '#0f766e')}" stroke-width="${active ? 2.5 : 1.8}"/>`
        : `<rect x="${X(r.x) - 5}" y="${Y(r.y)}" width="10" height="${r.d * s}" rx="2" fill="#fff" stroke="${active ? '#006953' : (dr.main ? '#0369a1' : '#0f766e')}" stroke-width="${active ? 2.5 : 1.8}"/>`;
      const lx = X(r.x + r.w / 2), ly = Y(r.y + r.d / 2);
      const off = { bottom: [0, 18], top: [0, -10], left: [-10, 4], right: [10, 4] }[dr.wall];
      const anchor = dr.wall === 'left' ? 'end' : dr.wall === 'right' ? 'start' : 'middle';
      svg += `<text x="${lx + off[0]}" y="${ly + off[1]}" font-size="11" font-weight="600" fill="${dr.main ? '#0369a1' : '#0f766e'}" text-anchor="${anchor}">${esc(dr.label || dr.id)} ${dr.width}m</text>`;
      svg += `</g>`;
    });

    // 结构柱与树（带 0.6m 净空框，可拖拽）
    (v.columns || []).forEach((c, idx) => {
      const active = state.sel?.type === 'col' && state.sel.idx === idx;
      svg += `<g class="ts-drag" data-type="col" data-idx="${idx}" style="cursor:move">`;
      if (c.kind === 'tree') {
        svg += `<circle cx="${X(c.x + c.w / 2)}" cy="${Y(c.y + c.d / 2)}" r="${Math.max(7, c.w * s * 0.75)}" fill="#a7d7b0" stroke="${active ? '#006953' : '#3c7a49'}" stroke-width="${active ? 2.4 : 1.3}"/>`;
        svg += `<text x="${X(c.x + c.w / 2)}" y="${Y(c.y + c.d / 2) + 3.5}" font-size="10" fill="#1e4d29" text-anchor="middle">树</text>`;
      } else {
        svg += `<rect x="${X(c.x - 0.6)}" y="${Y(c.y - 0.6)}" width="${(c.w + 1.2) * s}" height="${(c.d + 1.2) * s}" fill="none" stroke="${active ? '#00a58b' : '#94a3b8'}" stroke-width="${active ? 1.4 : 0.9}" stroke-dasharray="3 3"/>`;
        svg += `<rect x="${X(c.x)}" y="${Y(c.y)}" width="${Math.max(6, c.w * s)}" height="${Math.max(6, c.d * s)}" fill="url(#tsCol)" stroke="${active ? '#008c75' : '#1f2937'}" stroke-width="${active ? 2.4 : 1.5}"/>`;
        svg += `<text x="${X(c.x + c.w / 2)}" y="${Y(c.y + c.d) + 12}" font-size="10" font-weight="600" fill="#2c3a37" text-anchor="middle">P${String(idx + 1).padStart(2, '0')}</text>`;
      }
      svg += `</g>`;
    });

    svg += `</svg>`;
    const host = $('#tsCanvas');
    host.innerHTML = svg;
    bindCanvasDrag();
  }

  function bindCanvasDrag() {
    const svg = $('#tsCanvas svg');
    if (!svg || !state) return;
    const s = +svg.dataset.s;
    let drag = null;
    const toSvg = e => {
      const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
      return p.matrixTransform(svg.getScreenCTM().inverse());
    };
    svg.querySelectorAll('g.ts-drag').forEach(g => {
      g.addEventListener('pointerdown', e => {
        e.preventDefault(); e.stopPropagation();
        const type = g.dataset.type, idx = +g.dataset.idx;
        state.sel = { type, idx };
        g.setPointerCapture(e.pointerId);
        const v = state.venue;
        const obj = type === 'col' ? v.columns[idx] : type === 'clear' ? v.keepClear[idx] : v.doors[idx];
        drag = { g, type, idx, obj, p0: toSvg(e), orig: deep(obj) };
      });
      g.addEventListener('pointermove', e => {
        if (!drag || drag.g !== g) return;
        const p = toSvg(e);
        const dx = (p.x - drag.p0.x) / s, dy = (p.y - drag.p0.y) / s;
        const v = state.venue;
        if (drag.type === 'col' || drag.type === 'clear') {
          drag.obj.x = r2(clamp(Math.round((drag.orig.x + dx) * 20) / 20, 0, Math.max(0, v.W - drag.obj.w)));
          drag.obj.y = r2(clamp(Math.round((drag.orig.y + dy) * 20) / 20, 0, Math.max(0, v.D - drag.obj.d)));
        } else if (drag.type === 'door') {
          const hz = drag.obj.wall === 'top' || drag.obj.wall === 'bottom';
          const span = hz ? v.W : v.D;
          const delta = hz ? dx : dy;
          drag.obj.pos = r2(clamp(Math.round((drag.orig.pos + delta) * 10) / 10, 0, Math.max(0, span - drag.obj.width)));
        }
        renderCanvas();
      });
      g.addEventListener('pointerup', () => {
        if (!drag || drag.g !== g) return;
        drag = null;
        renderTables();
      });
    });
    svg.addEventListener('pointerdown', e => {
      if (!e.target.closest('g.ts-drag')) { state.sel = null; renderCanvas(); }
    });
  }

  function renderTables() {
    if (!state) return;
    const v = state.venue, n = state.needs, esc = EL.esc;
    $('#tsName').value = v.name || '';
    $('#tsW').value = v.W; $('#tsD').value = v.D; $('#tsH').value = v.H;
    $('#tsOutdoor').checked = !!v.outdoor;
    $('#tsGuests').value = n.guests || 100;
    $('#tsSeating').value = n.seating || 'classroom';
    $('#tsTheme').value = n.theme || 'tech';
    $('#tsBudget').value = n.budget || '';
    $('#tsShowLayout').checked = !!state.showLayout;
    $('#tsOpacityWrap').hidden = !state.underlay?.src;
    $('#tsOpacity').value = state.underlayOpacity ?? 0.45;
    const ab = $('#tsAnalyzeBtn');
    if (ab) {
      ab.disabled = false;
      ab.classList.toggle('btn-outline', !!state.underlay?.src);
      ab.classList.toggle('btn-secondary', !state.underlay?.src);
      ab.querySelector('span').textContent = state.underlay?.src ? 'AI 识别图纸' : 'AI 识别图纸';
      ab.title = state.underlay?.src ? '调用多模态模型重新识别当前平面图' : '点击先选择平面图并启动 AI 识别';
    }

    const wallOpt = w => [['top', '上(舞台)'], ['bottom', '下'], ['left', '左'], ['right', '右']].map(([a, b]) => `<option value="${a}" ${w === a ? 'selected' : ''}>${b}</option>`).join('');
    $('#tsDoorsTbl').innerHTML = `<table class="t edit"><tr><th>墙</th><th>起点</th><th>宽</th><th>类型</th><th>名称</th><th></th></tr>` +
      (v.doors || []).map((d, i) => `<tr>
        <td><select data-td="${i}" data-f="wall">${wallOpt(d.wall)}</select></td>
        <td><input data-td="${i}" data-f="pos" type="number" step="0.1" value="${d.pos}"></td>
        <td><input data-td="${i}" data-f="width" type="number" step="0.1" value="${d.width}"></td>
        <td><select data-td="${i}" data-f="type"><option value="main" ${d.main ? 'selected' : ''}>主入口</option><option value="exit" ${d.exit ? 'selected' : ''}>出口</option><option value="door" ${!d.main && !d.exit ? 'selected' : ''}>门</option></select></td>
        <td><input data-td="${i}" data-f="label" value="${esc(d.label || '')}"></td>
        <td><button type="button" class="btn btn-sm btn-icon" data-deltd="${i}">×</button></td>
      </tr>`).join('') + `</table>`;

    $('#tsColsTbl').innerHTML = (v.columns || []).length
      ? `<table class="t edit"><tr><th>编号</th><th>类型</th><th>X</th><th>Y</th><th>宽</th><th>深</th><th></th></tr>` +
        v.columns.map((c, i) => `<tr>
          <td>P${String(i + 1).padStart(2, '0')}</td>
          <td><select data-tc="${i}" data-f="kind"><option value="">柱</option><option value="tree" ${c.kind === 'tree' ? 'selected' : ''}>树</option></select></td>
          ${['x', 'y', 'w', 'd'].map(f => `<td><input data-tc="${i}" data-f="${f}" type="number" step="0.05" value="${c[f]}"></td>`).join('')}
          <td><button type="button" class="btn btn-sm btn-icon" data-deltc="${i}">×</button></td>
        </tr>`).join('') + `</table>`
      : '<div class="muted xs">暂无柱子，可点上方「+ 柱子」或「柱网生成」。</div>';

    $('#tsClearsTbl').innerHTML = (v.keepClear || []).length
      ? `<table class="t edit"><tr><th>名称</th><th>X</th><th>Y</th><th>宽</th><th>深</th><th></th></tr>` +
        v.keepClear.map((c, i) => `<tr>
          <td><input data-tk="${i}" data-f="label" value="${esc(c.label || '')}"></td>
          ${['x', 'y', 'w', 'd'].map(f => `<td><input data-tk="${i}" data-f="${f}" type="number" step="0.1" value="${c[f]}"></td>`).join('')}
          <td><button type="button" class="btn btn-sm btn-icon" data-deltk="${i}">×</button></td>
        </tr>`).join('') + `</table>`
      : '<div class="muted xs">暂无禁放区或消防通道。</div>';

    $('#tsPhotos').innerHTML = (state.photos || []).map((p, i) => `<div><img src="${esc(p)}" alt="场地照片 ${i + 1}"><button type="button" data-deltp="${i}">×</button></div>`).join('');

    $('#tsDoorsTbl').querySelectorAll('[data-td]').forEach(el => el.onchange = () => {
      const d = v.doors[+el.dataset.td], f = el.dataset.f;
      if (f === 'type') { d.main = el.value === 'main'; d.exit = el.value === 'exit'; }
      else d[f] = el.type === 'number' ? +el.value : el.value;
      renderCanvas();
    });
    $('#tsDoorsTbl').querySelectorAll('[data-deltd]').forEach(el => el.onclick = () => { v.doors.splice(+el.dataset.deltd, 1); renderTables(); renderCanvas(); });
    $('#tsColsTbl').querySelectorAll('[data-tc]').forEach(el => el.onchange = () => { const c = v.columns[+el.dataset.tc]; c[el.dataset.f] = el.type === 'number' ? +el.value : el.value; renderCanvas(); });
    $('#tsColsTbl').querySelectorAll('[data-deltc]').forEach(el => el.onclick = () => { v.columns.splice(+el.dataset.deltc, 1); renderTables(); renderCanvas(); });
    $('#tsClearsTbl').querySelectorAll('[data-tk]').forEach(el => el.onchange = () => { const c = v.keepClear[+el.dataset.tk]; c[el.dataset.f] = el.type === 'number' ? +el.value : el.value; renderCanvas(); });
    $('#tsClearsTbl').querySelectorAll('[data-deltk]').forEach(el => el.onclick = () => { v.keepClear.splice(+el.dataset.deltk, 1); renderTables(); renderCanvas(); });
    $('#tsPhotos').querySelectorAll('[data-deltp]').forEach(el => el.onclick = () => { state.photos.splice(+el.dataset.deltp, 1); renderTables(); });
  }

  async function analyzeUnderlay(hintOverride = '') {
    if (!state?.underlay?.src) {
      $('#tsImportFile')?.click();
      return;
    }
    const btn = $('#tsAnalyzeBtn'), banner = $('#tsBusyBanner');
    btn.disabled = true;
    btn.classList.add('is-busy');
    if (btn.querySelector('span')) btn.querySelector('span').textContent = 'AI 识别中…';
    if (banner) banner.hidden = false;
    setStatus('正在用 OpenDesign 多模态模型识别平面图尺寸、门洞与柱网…', 'info');
    try {
      const r = await fetch('/api/analyze-floorplan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: state.underlay.src, hint: hintOverride || $('#tsName').value.trim() }),
        signal: AbortSignal.timeout(45000)
      });
      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        throw Error(err.message || '模型暂不可用，请手动录入尺寸并在左图拖放柱子');
      }
      const data = await r.json();
      if (data.venue) {
        state.venue = { ...state.venue, ...data.venue, id: 'custom' };
        state.needs.title = state.venue.name + '方案';
        if (data.stage?.w && data.stage?.d) {
          state.needs.stage = true;
          state.needs.stageW = data.stage.w;
          state.needs.stageD = data.stage.d;
        }
        renderTables();
        renderCanvas();
        const stInfo = data.stage ? `，舞台 ${data.stage.w}×${data.stage.d}m` : '';
        setStatus(`识别完成（${data.model || 'eco'}）：${data.venue.W}×${data.venue.D}m（净高 ${data.venue.H}m），${data.venue.columns.length} 根柱子，${data.venue.doors.length} 个出入口${stInfo}`, 'ok');
      }
    } catch (e) {
      setStatus(e.message || '平面图识别失败，请手动填写尺寸并点击左图编辑', 'err');
    } finally {
      btn.disabled = false;
      btn.classList.remove('is-busy');
      if (btn.querySelector('span')) btn.querySelector('span').textContent = 'AI 识别图纸';
      if (banner) banner.hidden = true;
    }
  }
  async function loadSampleFloorplan(url, name) {
    try {
      setStatus(`正在载入示例平面图「${name}」…`, 'info');
      const r = await fetch(url);
      if (!r.ok) throw Error('示例图纸加载失败');
      const blob = await r.blob();
      const src = await fileToDataURL(blob, 1600);
      state.underlay = { src };
      state.venue.name = name;
      renderTables();
      renderCanvas();
      await analyzeUnderlay(name);
    } catch (e) {
      setStatus(e.message || '示例图纸加载失败', 'err');
    }
  }

  function syncInputsToState() {
    if (!state) return;
    const v = state.venue, n = state.needs;
    v.name = $('#tsName').value.trim() || '未命名场地';
    v.W = Math.max(3, Math.min(150, +$('#tsW').value || 20));
    v.D = Math.max(3, Math.min(150, +$('#tsD').value || 15));
    v.outdoor = $('#tsOutdoor').checked;
    v.H = v.outdoor ? 0 : Math.max(2.5, Math.min(50, +$('#tsH').value || 5));
    n.guests = Math.max(1, Math.min(2000, Math.round(+$('#tsGuests').value || 80)));
    n.seating = $('#tsSeating').value || 'classroom';
    n.theme = $('#tsTheme').value || 'tech';
    n.budget = Math.max(0, +$('#tsBudget').value || 0);
    if (!n.title || n.title === '未命名活动') n.title = v.name;
  }

  async function saveTemplate(andGenerate = false) {
    try {
      syncInputsToState();
      Venues.validate(state.venue);
      let name = state.venue.name.trim();
      const builtinNames = Studio.builtinNames ? Studio.builtinNames() : [];
      const isEditingBuiltin = builtinNames.includes(name) && !state.entryId;
      if (isEditingBuiltin) {
        name = (name.split(' · ')[0] + ' · 自定义').slice(0, 32);
        state.venue.name = name;
        $('#tsName').value = name;
      }
      const plan = EL.layout(state.venue, state.needs);
      plan.venue = deep(state.venue);
      const entry = {
        id: state.entryId || crypto.randomUUID(),
        name,
        venue: deep(state.venue),
        needs: deep(state.needs),
        needsText: `${name}，${state.needs.guests} 人${state.needs.budget ? `，预算 ${state.needs.budget} 元` : ''}`,
        photos: (state.photos || []).slice(),
        underlay: state.underlay ? deep(state.underlay) : null,
        plan,
        updatedAt: Date.now()
      };
      await Venues.saveEntry(entry);
      state.entryId = entry.id;
      setStatus(`模板「${name}」已保存`, 'ok');
      if (andGenerate) {
        $('#templateStudio').close();
        const app = window.__app;
        const proj = {
          app: '活动布置方案智能体', version: 1, venueKey: 'blank',
          venue: entry.venue, needsText: entry.needsText, needs: entry.needs,
          prices: deep(app.S.prices), settings: deep(app.S.settings),
          plan: entry.plan, photos: entry.photos, underlay: entry.underlay, shots: []
        };
        Studio.begin(true);
        Studio.preview(true);
        app.loadProject(proj);
        app.S.underlayOpacity = state.underlayOpacity ?? 0.45;
        Studio.ready();
        app.showTab('t3d');
        app.toast(`已按「${name}」平面图生成完整方案`, 3000, 'ok');
      } else {
        window.__app.toast(`模板「${name}」已保存，可在左侧随时查看平面图`, 3000, 'ok');
      }
    } catch (e) {
      setStatus(e.message || '保存失败', 'err');
    }
  }

  function bindOnce() {
    if (bound) return;
    bound = true;
    const thSel = $('#tsTheme');
    if (thSel && !thSel.options.length) {
      for (const [k, v] of Object.entries(EL.THEMES)) thSel.add(new Option(v.name, k));
    }
    ['#tsName', '#tsW', '#tsD', '#tsH', '#tsOutdoor', '#tsGuests', '#tsSeating', '#tsTheme', '#tsBudget'].forEach(sel => {
      $(sel)?.addEventListener('change', () => { syncInputsToState(); renderCanvas(); });
    });
    $('#tsShowLayout').onchange = e => { state.showLayout = e.target.checked; renderCanvas(); };
    $('#tsOpacity').oninput = e => { state.underlayOpacity = +e.target.value; renderCanvas(); };
    $('#tsClearUnderlay').onclick = () => { state.underlay = null; renderTables(); renderCanvas(); setStatus('已移除平面图底图'); };
    $('#tsImportBtn').onclick = () => $('#tsImportFile').click();
    $('#tsImportFile').onchange = async e => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      try {
        const src = await fileToDataURL(f, 1600);
        state.underlay = { src };
        renderTables(); renderCanvas();
        await analyzeUnderlay();
      } catch (err) { setStatus(err.message, 'err'); }
    };
    const posMenu = (btn, menu) => {
      const r = btn.getBoundingClientRect();
      menu.style.top = (r.bottom + 6) + 'px';
      menu.style.right = Math.max(12, innerWidth - r.right) + 'px';
    };
    $('#tsSampleBtn').onclick = () => posMenu($('#tsSampleBtn'), $('#tsSampleMenu'));
    $('#tsMoreBtn').onclick = () => posMenu($('#tsMoreBtn'), $('#tsMoreMenu'));
    document.querySelectorAll('#tsSampleMenu [data-sample-fp]').forEach(b => {
      b.onclick = () => {
        try { $('#tsSampleMenu').hidePopover(); } catch {}
        loadSampleFloorplan(b.dataset.sampleFp, b.dataset.sampleName);
      };
    });
    $('#tsExportSvgMore').onclick = () => {
      try { $('#tsMoreMenu').hidePopover(); } catch {}
      $('#tsExportSvg').click();
    };
    $('#tsAnalyzeBtn').onclick = () => analyzeUnderlay();
    $('#tsAddCol').onclick = () => {
      const v = state.venue;
      (v.columns = v.columns || []).push({ x: r2(v.W / 2 - 0.35), y: r2(v.D / 2 - 0.35), w: 0.7, d: 0.7, kind: '' });
      state.sel = { type: 'col', idx: v.columns.length - 1 };
      renderTables(); renderCanvas();
    };
    $('#tsGenGrid').onclick = () => {
      const v = state.venue;
      const cols = clamp(Math.round(+$('#tsGridC').value || 4), 1, 8);
      const rows = clamp(Math.round(+$('#tsGridR').value || 3), 1, 8);
      const cw = 0.8, cd = 0.8;
      const list = [];
      const padX = Math.min(2.2, v.W * 0.08), padY = Math.min(5.0, v.D * 0.22);
      const spanX = Math.max(1, v.W - 2 * padX - cw), spanY = Math.max(1, v.D - 2 * padY - cd);
      for (let r = 0; r < rows; r++) {
        const y = rows === 1 ? r2(v.D / 2 - cd / 2) : r2(padY + r * spanY / (rows - 1));
        for (let c = 0; c < cols; c++) {
          const x = cols === 1 ? r2(v.W / 2 - cw / 2) : r2(padX + c * spanX / (cols - 1));
          list.push({ x, y, w: cw, d: cd, kind: '' });
        }
      }
      v.columns = list;
      renderTables(); renderCanvas();
      setStatus(`已生成 ${cols} 列 × ${rows} 排共 ${list.length} 根柱网，可直接在左图拖动微调`, 'ok');
    };
    $('#tsAddDoor').onclick = () => {
      const v = state.venue;
      (v.doors = v.doors || []).push({ id: 'E' + (v.doors.length + 1), wall: 'right', pos: r2(v.D * 0.3), width: 1.8, main: false, exit: true, label: '安全出口' });
      renderTables(); renderCanvas();
    };
    $('#tsAddClear').onclick = () => {
      const v = state.venue;
      (v.keepClear = v.keepClear || []).push({ x: 0, y: r2(Math.max(0, v.D - 4.5)), w: v.W, d: 4, label: '消防通道' });
      renderTables(); renderCanvas();
    };
    $('#tsPhotoFile').onchange = async e => {
      try {
        for (const f of e.target.files) (state.photos = state.photos || []).push(await fileToDataURL(f, 1400));
        renderTables();
      } catch (err) { setStatus(err.message, 'err'); }
      e.target.value = '';
    };
    $('#tsExportSvg').onclick = () => {
      const svgEl = $('#tsCanvas svg');
      if (!svgEl) return;
      window.__app.download(`${(state.venue.name || '场地').replace(/\s+/g, '')}_平面图.svg`, svgEl.outerHTML, 'image/svg+xml');
    };
    $('#tsSaveOnly').onclick = () => saveTemplate(false);
    $('#tsSaveGen').onclick = () => saveTemplate(true);
  }

  function open(opts = {}) {
    bindOnce();
    const dlg = $('#templateStudio');
    if (opts.create) {
      state = {
        mode: 'create', entryId: null, origName: '',
        venue: blankVenue(),
        needs: { ...deep(EL.DEFAULT_NEEDS), title: '新活动方案', guests: 100, seating: 'classroom', theme: 'tech' },
        photos: [], underlay: null, underlayOpacity: 0.45, showLayout: false, sel: null
      };
      $('#tsTitle').textContent = '新建场地模板 · 平面图工作台';
    } else if (opts.templateName) {
      const t = Studio.resolveTemplate(opts.templateName);
      const custom = (Venues.list?.() || []).find(e => e.name === opts.templateName);
      if (!t) return;
      state = {
        mode: 'edit', entryId: custom?.id || null, origName: opts.templateName,
        venue: deep(t.venue),
        needs: deep(t.needs || EL.DEFAULT_NEEDS),
        photos: (t.photos || []).slice(),
        underlay: t.underlay ? deep(t.underlay) : null,
        underlayOpacity: 0.45, showLayout: false, sel: null
      };
      state.venue.name = opts.templateName;
      $('#tsTitle').textContent = `平面图与模板 · ${opts.templateName}`;
    } else {
      const S = window.__app.S;
      state = {
        mode: 'current', entryId: null, origName: S.venue.name,
        venue: deep(S.venue),
        needs: deep(S.needs || EL.DEFAULT_NEEDS),
        photos: (S.photos || []).slice(),
        underlay: S.underlay ? deep(S.underlay) : null,
        underlayOpacity: S.underlayOpacity ?? 0.45, showLayout: true, sel: null
      };
      $('#tsTitle').textContent = `当前场地平面图 · ${S.venue.name}`;
    }
    setStatus(opts.create ? '可上传平面图 AI 自动识别，或在左侧直接拖放柱子、门洞与通道' : '左图可直接拖拽柱子/门洞/通道微调，改完点保存并生成');
    renderTables();
    renderCanvas();
    if (!dlg.open) Shell.open(dlg);
  }

  return { open };
})();
