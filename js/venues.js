/* Templates include source images. IndexedDB avoids filling localStorage with base64. */
window.Venues = (() => {
  const $=s=>document.querySelector(s)
  let entries=[]
  const category=({name,needs})=>{
    const label=`${needs.title} ${name}`;
    const types=[/婚礼|婚宴|婚庆/,/生日|派对/,/年会|晚宴/,/音乐节|演唱会/,/市集|集市/,/展会|展位/,/发布会/];
    const i=types.findIndex(re=>re.test(label));return i<0?needs.title:i;
  };
  const touched=e=>e.updatedAt||e.plan?.createdAt||0;
  const db=new Promise((resolve,reject)=>{
    const req=indexedDB.open('event-venues',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('venues',{keyPath:'id'})
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
  const BUILTIN_PREFIXES=['黑客松赛场','SAIG 开幕式','老街市集'];
  const isBuiltinDuplicate=name=>BUILTIN_PREFIXES.some(p=>name===p||name.startsWith(p+' '));
  async function query(method,arg){
    const store=await db
    return new Promise((resolve,reject)=>{
      const tx=store.transaction('venues',method.startsWith('get')?'readonly':'readwrite')
      const request=tx.objectStore('venues')[method](arg)
      tx.oncomplete=()=>resolve(request.result)
      tx.onabort=()=>reject(tx.error)
    })
  }
  function validate(v){
    if(!v.name.trim()||![v.W,v.D].every(n=>n>=3&&n<=150)||!v.outdoor&&!(v.H>=2.5&&v.H<=50))throw Error('请填写场地名、宽深 3–150 米和室内净高 2.5–50 米')
    if(!v.doors.some(d=>d.main))throw Error('请在门和出口中指定主入口')
    for(const d of v.doors){const length=['left','right'].includes(d.wall)?v.D:v.W;if(!(d.pos>=0&&d.width>0&&d.pos+d.width<=length))throw Error('门的位置超出墙面，请检查起点与宽度')}
    for(const b of [...v.columns,...v.keepClear,...v.fixed])if(!(b.x>=0&&b.y>=0&&b.w>0&&b.d>0&&b.x+b.w<=v.W&&b.y+b.d<=v.D))throw Error('柱子、禁放区或原有设施超出边界，请核对尺寸')
  }
  function init(S,editor,launch){
    const dialog=$('#venueAction'),form=$('#venueActionForm'),field=$('#customName'),error=$('#saveError')
    function action(type,old){
      const remove=type==='删除'
      $('#actionTitle').textContent=type+'模板';field.readOnly=remove;field.value=old?.name||S.venue.name;error.textContent=''
      const btn=$('#actionConfirm');btn.textContent=remove?'确认删除':'保存';btn.classList.toggle('btn-danger-text',remove)
      form.onsubmit=async e=>{
        e.preventDefault();const name=field.value.trim();if(!name)return field.focus();btn.disabled=true
        try{
          if(remove)await query('delete',old.id)
          else {
            if((!old||old.name!==name)&&Studio.templateNames().includes(name))throw Error('这个模板名已在使用，请换一个名字')
            if(!old&&entries.length>=37)throw Error('本机最多保存 37 个自建模板')
            const keep=S.plan&&JSON.stringify(S.plan.venue)===JSON.stringify(S.venue)&&JSON.stringify(S.plan.needs)===JSON.stringify(S.needs);
            const entry=old?{...old,name}:{id:crypto.randomUUID(),name,venue:S.venue,needs:S.needs,needsText:$('#needsText').value,photos:S.photos,underlay:S.underlay,plan:keep?S.plan:null}
            validate(entry.venue)
            await query('put',{...entry,updatedAt:Date.now()})
          }
          await refresh();dialog.close();$('#chatState').textContent=remove?'模板已删除':'模板已保存在本机'
          if(!old)$('#drawerError').textContent='已存为模板：'+name
        }catch(e){error.textContent=e.name==='QuotaExceededError'?'空间不足，请减少照片':e.message}
        finally{btn.disabled=false}
      }
      Shell.open(dialog);if(!remove)field.select()
    }
    async function refresh(){
      const list=$('#customList'),more=$('#olderTemplates');
      const allEntries=await query('getAll');
      // 自动清理历史遗留的与内置模板同名的误建重复模板
      for(const e of allEntries){
        if(e.needs?.custom&&isBuiltinDuplicate(e.name||''))await query('delete',e.id).catch(()=>{});
      }
      entries=allEntries.filter(e=>!(e.needs?.custom&&isBuiltinDuplicate(e.name||''))).sort((a,b)=>touched(b)-touched(a));
      list.replaceChildren();more.replaceChildren();
      $('#moreCount').textContent=String(Math.max(0,entries.length-3));
      $('#moreTemplates').hidden=entries.length<=3;
      const select=$('#venueChoice'),previous=select.value
      select.querySelectorAll('[data-custom]').forEach(o=>o.remove())
      for(const [index,entry] of entries.entries()){
        const option=new Option(entry.name,'custom:'+entry.name);option.dataset.custom='';select.add(option,select.querySelector('option[value="blank"]'))
        const row=document.createElement('div');row.className='custom-row'
        row.innerHTML='<button class="og-sb-item">'+ICON.svg('box')+'<span class="og-sb-label"></span></button>'
        row.querySelector('span').textContent=entry.name;row.firstChild.title=entry.name
        row.firstChild.onclick=()=>{launch(entry.name);entry.updatedAt=Date.now();query('put',entry).then(refresh).catch(()=>window.__app.toast('最近记录未能更新'))}
        const fpBtn=document.createElement('button');fpBtn.className='og-icon-btn';fpBtn.title='查看与编辑平面图';fpBtn.setAttribute('aria-label','平面图 '+entry.name);fpBtn.innerHTML=ICON.svg('map-pin');fpBtn.onclick=()=>window.TemplateStudio?.open({templateName:entry.name});row.append(fpBtn);
        for(const [label,icon] of [['重命名','pen-line'],['删除','trash-2']]){
          const b=document.createElement('button');b.className='og-icon-btn';b.setAttribute('aria-label',label+entry.name);b.innerHTML=ICON.svg(icon);b.onclick=()=>action(label,entry);row.append(b)
        }
        const parent=index<3?list:more;
        parent.append(row);
      }
      if(previous)select.value=previous
    }
    generated=async update=>{
      validate(update.venue);
      const {venue,needs,plan}=update,original=venue.name.slice(0,32);
      if(isBuiltinDuplicate(original))return original;
      const existing=entries.find(e=>e.name===original)||entries.find(e=>e.needs.custom&&category(e)===category({name:original,needs})&&['W','D','H','outdoor'].every(k=>venue[k]===e.venue[k]));
      if(!existing&&entries.length>=37)throw Error('模板已满，请先删除不再使用的模板');
      const name=existing?.name||original;
      if(existing)update.reply=update.reply.replace(`新建「${venue.name}」`,`沿用「${name}」`);
      venue.name=plan.venue.name=name;
      // A manually saved venue (including its photos) must never be overwritten by a generated one.
      const entry=existing&&!existing.needs.custom?existing:{id:existing?.id||crypto.randomUUID(),name,venue,needs,plan,photos:[],underlay:null};
      await query('put',{...entry,updatedAt:Date.now()});await refresh();return name;
    }
    $('#newVenue').onclick=()=>window.TemplateStudio?TemplateStudio.open({create:true}):editor(true)
    $('#saveVenue').onclick=()=>{try{window.__app.readVenueBasics();validate(S.venue);action('保存')}catch(e){$('#venueFields').open=true;$('#venueFields').scrollIntoView();$('#drawerError').textContent=e.message}}
    saveEntryFn=async entry=>{
      validate(entry.venue);
      await query('put',{...entry,updatedAt:Date.now()});
      await refresh();
      return entry;
    };
    refresh().catch(()=>{$('#customList').textContent='本机存储不可用'})
  }
  let generated,saveEntryFn;
  return {init,validate,list:()=>entries,saveGenerated:update=>generated(update),saveEntry:entry=>saveEntryFn(entry)}
})();
