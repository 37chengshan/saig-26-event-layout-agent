// 自写选择器：替换原生 select 下拉与日期选择器，原生元素保留做数据源（值、事件、disabled 都同步）
(function () {
  const W = ['日', '一', '二', '三', '四', '五', '六'];
  let open = null;

  function close() {
    if (!open) return;
    const { pop, trigger } = open; open = null;
    trigger.setAttribute('aria-expanded', 'false');
    pop.classList.remove('in');
    pop.inert=true;setTimeout(() => pop.remove(), 140);
  }
  document.addEventListener('pointerdown', e => { if (open && !open.pop.contains(e.target) && !open.trigger.contains(e.target)) close(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && open) { e.preventDefault();e.stopPropagation();const t = open.trigger; close(); t.focus(); } }, true);
  addEventListener('resize', close);
  document.addEventListener('scroll', e => { if (open && !open.pop.contains(e.target)) close(); }, true);

  function place(pop, trigger) {
    const dialog=trigger.closest('dialog');
    (dialog||document.body).appendChild(pop);
    if(dialog){pop.popover='manual';pop.showPopover()}
    const r = trigger.getBoundingClientRect(), h = pop.offsetHeight, w = Math.max(pop.offsetWidth, r.width);
    const up = r.bottom + h + 8 > innerHeight && r.top - h - 8 > 0;
    pop.style.minWidth = r.width + 'px';
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
    pop.style.top = Math.max(6,Math.min(innerHeight-h-6,up ? r.top - h - 6 : r.bottom + 6)) + 'px';
    pop.style.transformOrigin = up ? 'bottom left' : 'top left';
    requestAnimationFrame(() => pop.classList.add('in'));
  }
  function fire(el) { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
  function watchValue(el, refresh) {
    const proto = Object.getPrototypeOf(el);
    for (const k of ['value', 'selectedIndex']) {
      const d = Object.getOwnPropertyDescriptor(proto, k); if (!d || !d.set) continue;
      Object.defineProperty(el, k, { configurable: true, get() { return d.get.call(this); }, set(v) { d.set.call(this, v); refresh(); } });
    }
  }

  function enhanceSelect(sel) {
    if (sel.dataset.pk) return; sel.dataset.pk = '1';
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'pk-trigger'; btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', sel.getAttribute('aria-label') || '');
    btn.innerHTML = '<span class="pk-label"></span><svg class="pk-chev" viewBox="0 0 12 12" width="10" height="10"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    if (sel.className) btn.className += ' ' + sel.className.replace(/\binput\b/g, 'pk-input');
    sel.classList.add('pk-native'); sel.tabIndex = -1; sel.after(btn);
    const refresh = () => {
      const o = sel.options[sel.selectedIndex];
      btn.querySelector('.pk-label').textContent = o ? o.textContent : '';
      btn.classList.toggle('pk-empty', !o || o.value === '');
      btn.disabled = sel.disabled; btn.hidden = sel.hidden;
    };
    watchValue(sel, refresh);
    new MutationObserver(refresh).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden'] });
    sel.addEventListener('change', refresh); refresh();
    const choose = o => { if (sel.value !== o.value) { sel.value = o.value; fire(sel); } close(); btn.focus(); };
    btn.addEventListener('click', () => {
      if (open && open.trigger === btn) return close();
      close();
      const pop = document.createElement('div'); pop.className = 'pk-pop'; pop.setAttribute('role', 'listbox');
      [...sel.options].forEach((o, i) => {
        if (o.hidden) return;
        const it = document.createElement('div');
        it.className = 'pk-opt' + (i === sel.selectedIndex ? ' on' : '') + (o.disabled ? ' off' : '');
        it.setAttribute('role', 'option'); it.dataset.i = i; it.textContent = o.textContent;
        it.setAttribute('aria-selected',String(i===sel.selectedIndex));
        if(sel.id==='venueChoice'||sel.id==='venuePreset'){
          const img=document.createElement('img');img.alt='';
          img.src='vendor/'+(['hack','saig','street'].includes(o.value)?o.value:'custom')+'.webp?v=2';it.prepend(img);
        }
        it.addEventListener('click', () => !o.disabled && choose(o));
        pop.appendChild(it);
      });
      btn.setAttribute('aria-expanded', 'true');
      open = { pop, trigger: btn }; place(pop, btn);
      let cur = pop.querySelector('.on') || pop.firstChild; cur && cur.classList.add('hover'); cur && cur.scrollIntoView({ block: 'nearest' });
      open.key = e => {
        const items = [...pop.querySelectorAll('.pk-opt:not(.off)')];if(!items.length)return;let i = items.indexOf(pop.querySelector('.hover'));
        if(e.key==='Tab'){close();return}
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); i = (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const it = items[i]; it && choose(sel.options[+it.dataset.i]); return; }
        else return;
        items.forEach(x => x.classList.remove('hover')); items[i].classList.add('hover'); items[i].scrollIntoView({ block: 'nearest' });
      };
    });
    btn.addEventListener('keydown', e => { if (open && open.trigger === btn) open.key(e); else if (e.key === 'ArrowDown') { e.preventDefault(); btn.click(); } });
  }

  // 日期：中文日历浮层
  function openDate(input, anchor) {
    if (input.disabled) return;
    if (open && open.trigger === anchor) return close();
    close();
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const parse = v => { const [y, m, d] = (v || '').split('-').map(Number); return y ? new Date(y, m - 1, d) : null; };
    let picked = parse(input.value), view = new Date((picked || today).getFullYear(), (picked || today).getMonth(), 1);
    const pop = document.createElement('div'); pop.className = 'pk-pop pk-cal';
    const fmt = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const draw = () => {
      const y = view.getFullYear(), m = view.getMonth(), first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate();
      let h = `<div class="pk-cal-head"><button type="button" data-nav="-1" aria-label="上个月">‹</button><b>${y}年${m + 1}月</b><button type="button" data-nav="1" aria-label="下个月">›</button></div><div class="pk-cal-grid">`;
      h += W.map(w => `<i>${w}</i>`).join('') + '<span></span>'.repeat(first);
      for (let d = 1; d <= days; d++) {
        const dt = new Date(y, m, d), cls = [dt.getTime() === today.getTime() ? 'today' : '', picked && dt.getTime() === picked.getTime() ? 'on' : '', dt < today ? 'past' : ''].join(' ');
        h += `<button type="button" class="${cls}" data-d="${d}">${d}</button>`;
      }
      pop.innerHTML = h + '</div><div class="pk-cal-foot"><button type="button" data-q="0">今天</button><button type="button" data-q="1">明天</button><button type="button" data-q="7">下周</button></div>';
    };
    pop.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.nav) { view.setMonth(view.getMonth() + +b.dataset.nav); draw();pop.querySelector(`[data-nav="${b.dataset.nav}"]`).focus(); return; }
      const d = b.dataset.d ? new Date(view.getFullYear(), view.getMonth(), +b.dataset.d) : new Date(today.getTime() + (+b.dataset.q) * 864e5);
      input.value = fmt(d); fire(input); close();anchor.focus();
    });
    draw(); anchor.setAttribute('aria-expanded', 'true');
    pop.addEventListener('keydown',e=>{
      const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
      if(!delta||!e.target.dataset.d)return;
      e.preventDefault();const next=new Date(view.getFullYear(),view.getMonth(),+e.target.dataset.d+delta);
      if(next.getMonth()!==view.getMonth()){view=new Date(next.getFullYear(),next.getMonth(),1);draw()}
      pop.querySelector(`[data-d="${next.getDate()}"]`).focus();
    });
    open = { pop, trigger: anchor }; place(pop, anchor);
    (pop.querySelector('.on,.today')||pop.querySelector('[data-d]')).focus({preventScroll:true});
  }

  function enhanceDate(input) {
    if (input.dataset.pk) return; input.dataset.pk = '1';
    input.classList.add('pk-native'); input.tabIndex = -1;
    const anchor=document.createElement('button');anchor.type='button';anchor.className='pk-trigger';anchor.setAttribute('aria-label','日期');input.after(anchor);
    if(input.id==='when')anchor.append(document.querySelector('#dateLabel'));
    else{
      const update=()=>{const date=new Date(input.value+'T00:00:00');anchor.textContent=input.value?`${date.getMonth()+1}月${date.getDate()}日 周${W[date.getDay()]}`:'选日期'};
      watchValue(input,update);input.addEventListener('input',update);update();
    }
    anchor.onclick=()=>openDate(input,anchor);
  }
  function enhanceTime(input){
    input.dataset.pk='1';input.type='hidden';
    const row=document.createElement('span');row.className='time-pair';input.after(row);
    const values=(input.value||'09:00').split(':');
    const parts=[24,60].map((n,i)=>{
      const select=document.createElement('select');select.setAttribute('aria-label',i?'分钟':'小时');
      for(let j=0;j<n;j++)select.add(new Option(String(j).padStart(2,'0')));
      select.value=values[i];select.onchange=()=>{input.value=parts.map(p=>p.value).join(':');fire(input)};
      row.append(select);enhanceSelect(select);return select;
    });
  }
  function stepper(input){
    input.dataset.pk='1';input.inputMode='numeric';const label=input.parentElement;
    label.htmlFor=input.id;
    for(const dir of [-1,1]){
      const b=document.createElement('button');b.type='button';b.className='pk-step';b.textContent=dir<0?'−':'+';
      b.setAttribute('aria-label',(dir<0?'减少':'增加')+input.getAttribute('aria-label'));
      b.onclick=()=>{if(input.disabled)return;const step=input.id==='limit'?1000:1;input.value=Math.min(+input.max,Math.max(+input.min,+input.value+step*dir));fire(input)};
      if(dir<0)input.before(b);else label.append(b);
    }
  }

  function scan(root) {
    root.querySelectorAll('select:not([data-pk])').forEach(enhanceSelect);
    root.querySelectorAll('input[type="date"]:not([data-pk])').forEach(enhanceDate);
    root.querySelectorAll('input[type="time"]:not([data-pk])').forEach(enhanceTime);
    root.querySelectorAll('.prefs input[type="number"]:not([data-pk])').forEach(stepper);
  }
  const start = () => { scan(document); new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && scan(n.matches?.('select,input') ? n.parentElement || document : n)))).observe(document.body, { childList: true, subtree: true }); };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
  window.Pickers = { scan, close };
})();
