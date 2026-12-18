/* agent-web OpenGameStudioPage + StudioRightPreview. The event engine owns all project fields. */
window.Studio=(()=>{
  const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
  const root=$('#studio'),thread=$('.thread'),card=$('#editCard'),drawer=$('#panel');
  const labels={
    hack:'黑客松赛场 · 实景',
    saig:'SAIG 开幕式 · 室内',
    street:'老街市集 · 户外',
    wedding:'婚礼宴会厅 · 圆桌',
    annual:'公司年会厅 · 剧院',
    conference:'行业会议厅 · 课桌',
    party:'生日派对厅 · 社交',
    exhibit:'标准展位 · 3×3m',
    festival:'户外音乐节 · 草坪'
  };
  const sceneSpecs={
    wedding:{title:'玫瑰香槟婚礼',theme:'rose',guests:120,budget:80000,stage:true,led:true,av:true,signin:true,tea:true,flowers:true,seating:'banquet',room:{name:'婚礼宴会厅 · 圆桌',width:30,depth:40,height:6,outdoor:false,entrance:'bottom',exit:'top'},items:[{kind:'runway',name:'中央仪式通道',w:2.4,d:14,position:'center'},{kind:'weddingArch',name:'中央花拱门',w:3.2,d:1.2,position:'center'},{kind:'flowerWall',name:'舞台背景花墙',w:6,d:.4,position:'front'},{kind:'flowerWall',name:'合影花墙',w:3.6,d:.4,position:'backRight'},{kind:'dessert',name:'甜品台',w:2.4,d:.8,position:'backLeft'},{kind:'champagne',name:'香槟塔台',w:1.2,d:.8,position:'frontLeft'},{kind:'plant',name:'通道两侧花艺立柱',count:8,w:.6,d:.6,h:1.4,position:'sides'}]},
    annual:{title:'年度盛典',theme:'guochao',guests:200,budget:120000,stage:true,led:true,av:true,signin:true,photoWall:true,carpet:true,lectern:true,tea:true,seating:'theater',room:{name:'公司年会厅 · 剧院',width:30,depth:31,height:6,outdoor:false,entrance:'bottom',exit:'right'},items:[{kind:'plant',name:'入口花艺迎宾柱',count:2,w:.85,d:.85,position:'sides'},{kind:'awardWall',name:'签名荣誉墙',w:4.5,d:.45,position:'left'}]},
    conference:{title:'行业峰会论坛',theme:'tech',guests:150,budget:90000,stage:true,led:true,av:true,signin:true,lectern:true,carpet:true,tea:true,seating:'classroom',room:{name:'行业会议厅 · 课桌',width:26,depth:24,height:5.5,outdoor:false,entrance:'bottom',exit:'right'},items:[{kind:'plant',name:'舞台两侧绿植',count:4,w:.7,d:.7,position:'sides'},{kind:'registrationKiosk',name:'自助签到机',count:2,position:'backLeft'}]},
    party:{title:'蜜桃薄荷生日派对',theme:'party',guests:30,budget:20000,stage:false,led:false,av:false,signin:false,tea:false,seating:'standing',room:{name:'生日派对厅 · 社交',width:14,depth:12,height:3.6,outdoor:false,entrance:'bottom',exit:'left'},items:[{kind:'dessert',name:'蛋糕甜品台',w:2.4,d:.8,position:'front'},{kind:'balloons',name:'气球装置',count:2,w:1.6,d:1.2,position:'front'},{kind:'photoBooth',name:'主题合影背景',w:3.2,d:.5,position:'frontRight'},{kind:'plant',name:'边界绿植',count:4,w:.85,d:.85,position:'sides'},{kind:'coffeeTable',name:'低矮交流圆几',count:2,w:.9,d:.9,h:.6,position:'around'},{kind:'barCounter',name:'饮品与小吃台',w:2.2,d:.7,position:'right'}]},
    exhibit:{title:'品牌标准展位',theme:'tech',guests:4,budget:15000,stage:false,seating:'standing',room:{name:'标准展位 · 3×3m',width:3,depth:3,height:3,outdoor:false,entrance:'bottom',exit:'right'},items:[{kind:'partition',name:'后墙展板',w:3,d:.1,h:2.4,position:'front'},{kind:'partition',name:'左侧墙展板',w:2.9,d:.1,h:2.4,position:'left'},{kind:'shelf',name:'侧墙层架',w:1.2,d:.4,h:2,position:'left'},{kind:'display',name:'主展示台',w:1.2,d:.55,h:.95,position:'center'},{kind:'display',name:'资料架',w:.45,d:.35,h:1.2,position:'right'}]},
    festival:{title:'户外草坪音乐节',theme:'warm',guests:500,budget:180000,stage:true,stageW:16,stageD:6,led:true,av:true,signin:true,booths:12,seating:'standing',room:{name:'户外音乐节 · 草坪',width:60,depth:42,height:0,outdoor:true,entrance:'bottom',exit:'right'},items:[{kind:'flagStand',name:'迎宾道旗',count:6,position:'sides'},{kind:'barCounter',name:'补给饮品吧台',count:2,position:'sides'}]}
  };
  const mobile=matchMedia('(max-width:1000px)');
  let S,open,sheet,id=crypto.randomUUID(),records=[],prefs={};
  const panes=new Map(),liveJobs=new Map();
  try{records=JSON.parse(localStorage.getItem('event.records')||'[]')}catch{records=[]}
  const editor=$('#needsDrawer');let beforeEdit;
  function paneFor(sid=id){
    let p=panes.get(sid);
    if(!p){p=document.createElement('div');p.className='conv-pane';p.dataset.sid=sid;panes.set(sid,p);thread.append(p)}
    return p;
  }
  function showPane(sid){
    for(const [k,p] of panes)p.hidden=k!==sid;
    const active=paneFor(sid);active.hidden=false;
    return active;
  }
  function clearThread(){card.hidden=true;$('#stream').append(card);showPane(id).replaceChildren()}
  function syncControls(){
    const job=liveJobs.get(id),running=!!job?.running;
    const send=$('.send');if(send)send.disabled=running;
    const stop=$('#stopBuild');if(stop){stop.hidden=!running;stop.disabled=!running}
    if(!running){
      $('#studio').classList.remove('demo-running');$('#demoStatus').hidden=true;
      $('#showPreview').disabled=false;$('.work').inert=false;
    }
    const cat=$('.chat-top .cat');if(cat)cat.classList.toggle('busy',running);
  }
  function setJob(sid,patch){
    const cur=liveJobs.get(sid)||{id:sid,title:'新对话',running:false};
    Object.assign(cur,patch);liveJobs.set(sid,cur);
    syncControls();recent();
  }
  function getJob(sid=id){return liveJobs.get(sid)}
  function currentId(){return id}
  function dateLabel(){const value=$('#when').value,d=new Date(value+'T00:00:00');$('#dateLabel').textContent=value?`${d.getMonth()+1}月${d.getDate()}日 周${'日一二三四五六'[d.getDay()]}`:'选日期'}
  function preview(show){
    root.classList.toggle('without-preview',!show);root.classList.remove('immersive');
    $('#showPreview').textContent=show?'收起预览':'预览方案';
    $('#showPreview').setAttribute('aria-expanded',String(show));
    if(show)requestAnimationFrame(()=>{window.__app.viewer?.resize();if($('#t3d').classList.contains('on'))window.__app.viewer?.resume()});else window.__app.viewer?.pause();
  }
  function begin(show=true){root.classList.add('started');root.classList.remove('is-mini');sheet(false);$('#showPreview').hidden=!show&&!S.plan;if(show)preview(true);card.hidden=true}
  function finish(){const pane=paneFor(id);if(S.plan){pane.append(card);card.hidden=false}else card.hidden=true;thread.scrollTop=thread.scrollHeight}
  function setPrefs(data){
    const sel=$('#venueChoice');sel.value=!S.plan?'':S.venueKey==='blank'?'custom:'+S.venue.name:S.venueKey;
    if(sel.selectedIndex<0)sel.value=S.plan?'blank':'';
    for(const [k,field] of [['guests','headcount'],['date','when'],['budget','limit']])$('#'+field).value=data[k]||'';
    prefs={};dateLabel();
  }
  function ready(){
    begin();const p=S.plan;
    const venue=labels[S.venueKey]?.split(' · ')[0]||p.venue.name;
    const budget=p.needs.budget?'¥'+p.needs.budget.toLocaleString('zh-CN'):'预算待定';
    $('#editSummary').textContent=`${venue} · ${p.needs.guests} 人 · ${budget} · ${EL.THEMES[p.needs.theme].name}`;
    card.title=$('#editSummary').textContent;
    $('#previewBar b').textContent=p.needs.title;setPrefs(p.needs);
    const pane=paneFor(id);
    if(!pane.querySelector('.msg-u')){const div=document.createElement('div');div.className='msg-u';div.textContent=`布置${venue}，${p.needs.guests} 人，${budget}。`;pane.append(div)}
    finish();
    pane.querySelector('.summary-note')?.remove();
    if(!pane.querySelector('.jc-trace.live') && !pane.querySelector('.msg-a')){
      const result=document.createElement('div');result.className='summary-note';
      const stage=p.items.find(item=>item.kind==='stage');
      result.textContent=(stage?`舞台 ${stage.w} × ${stage.d} m，`:'')+(p.seats?`已排 ${p.seats} 席。`:'已留出站立观演区。');
      card.before(result);thread.scrollTop=thread.scrollHeight;
    }
  }
  function switchTo(targetId){
    $('#records').close();
    if(id===targetId&&paneFor(targetId).childElementCount)return syncControls();
    id=targetId;
    try{localStorage.setItem('event.activeId',id)}catch{}
    card.hidden=true;$('#stream').append(card);
    const pane=showPane(id);
    const rec=records.find(r=>r.id===id),job=liveJobs.get(id);
    if(!pane.childElementCount&&rec?.messages?.length){
      for(const [cls,text] of rec.messages){const m=document.createElement('div');m.className=cls;if(cls==='msg-a'&&window.Shell?.renderMsg)Shell.renderMsg(m,text);else m.textContent=text;pane.append(m)}
    }
    const proj=job?.project||rec?.project;
    if(proj){
      begin(true);window.__app.loadProject(structuredClone(proj));ready();preview(true);
    }else if(pane.childElementCount||job?.running){
      begin(false);preview(false);
    }else{
      root.classList.remove('started');preview(false);
    }
    syncControls();recent();thread.scrollTop=thread.scrollHeight;
  }
  function recent(){
    const runningList=[...liveJobs.values()].filter(j=>j.running);
    const merged=[...runningList.map(j=>({id:j.id,title:j.title||'生成中…',running:true})),...records.filter(r=>!runningList.some(j=>j.id===r.id)).map(r=>({...r,running:false}))];
    $('#recordCount').textContent=merged.length;
    for(const container of [$('#historyList'),$('#recent')]){
      container.replaceChildren();if(!merged.length)container.textContent='暂无方案记录';
      for(const r of merged.slice(0,container.id==='recent'?9:18)){
        const b=document.createElement('button');b.className='og-sb-item';b.title=r.title;b.dataset.active=String(r.id===id);
        b.innerHTML=`<i class="og-ok-dot${r.running?' running':''}"></i><span class="og-sb-label"></span>${r.running?'<small class="bg-tag">后台中</small>':''}`;
        b.querySelector('.og-sb-label').textContent=r.title;
        b.onclick=()=>switchTo(r.id);container.append(b);
      }
    }
  }
  function saveFor(sid,title,project,paneEl){
    if(!project?.plan)return;
    const clean=structuredClone(project);clean.shots=[];clean.renders=[];clean.photos=[];clean.underlay=null;
    const messages=[...(paneEl||paneFor(sid)).querySelectorAll('.msg-u,.msg-a')].slice(-16).map(m=>[m.className,m.dataset.raw||m.textContent]);
    const label=title||messages.filter(m=>m[0]==='msg-u').at(-1)?.[1]||clean.needs?.title||'活动方案';
    records=[{id:sid,title:label,project:clean,messages},...records.filter(r=>r.id!==sid)].slice(0,18);
    if(liveJobs.has(sid))liveJobs.get(sid).project=clean;
    try{localStorage.setItem('event.records',JSON.stringify(records));if(sid===id)localStorage.setItem('event.activeId',sid)}catch{
      records=records.slice(0,6);
      try{localStorage.setItem('event.records',JSON.stringify(records));if(sid===id)localStorage.setItem('event.activeId',sid)}catch{window.__app.toast('本机空间不足，请下载项目保存')}
    }
    recent();
  }
  function save(){
    if(!S.plan)return;const project=JSON.parse(window.__app.projectJSON());
    saveFor(id,null,project,paneFor(id));
  }
  function edit(create=false){
    if(editor.open)return;
    sheet(false);$('#drawerError').textContent='';
    const {venue,venueKey,needs,needsText,plan,photos,underlay}=S;
    beforeEdit={venue,venueKey,needs,needsText,plan,photos,underlay};
    S.venue=EL.deep(venue);S.needs=EL.deep(needs);S.photos=photos.slice();
    if(create===true){
      S.plan=null;S.photos=[];S.underlay=null;S.needs=EL.deep(EL.DEFAULT_NEEDS);S.needs.guests=60;S.needsText='';$('#needsText').value='';
      window.__app.setPreset('blank');
    }else window.__app.fillVenueForm();
    window.__app.renderNeedsForm();
    $('#needsBox').open=create!==true;$('#venueFields').open=create===true;
    $('#venueFields').querySelectorAll('details').forEach(el=>el.open=create===true&&!!el.querySelector('input[type=file]'));
    open(editor);editor.querySelector('.panel-scroll').scrollTop=0;
  }
  function acceptEdits(){beforeEdit=null;editor.close()}
  // 点侧栏场地模板：直接打开右侧 3D/点位图预览查看模板，不强制发起对话；同时记下偏好，用户随时可发话让晴晴调整
  function inspectTemplate(name){
    const t=resolveTemplate(name);if(!t)return;
    const plan=t.plan||EL.layout(t.venue,t.needs);plan.venue=t.venue;
    const proj={app:'活动布置方案智能体',version:1,venueKey:t.venueKey||'blank',venue:t.venue,needsText:t.needs.rawNeeds||t.needs.title,needs:t.needs,prices:EL.deep(S.prices),settings:EL.deep(S.settings),plan,photos:t.photos||[],underlay:t.underlay||null,shots:[]};
    sheet(false);
    $('#showPreview').hidden=false;
    preview(true);
    window.__app.loadProject(proj);
    setPrefs(t.needs);
    prefs.venue=name;
    $('#previewBar b').textContent=`模板预览 · ${name}`;
    all('#templates .og-sb-item, #customList .og-sb-item, #olderTemplates .og-sb-item').forEach(el=>{
      el.dataset.active=String(el.querySelector('.og-sb-label')?.textContent===name);
    });
  }
  function launch(name){inspectTemplate(name)}
  function templateNames(){return [...Object.values(labels),...(window.Venues?.list?.()||[]).map(e=>e.name)]}
  // 模型选中模板后，前端把它换成可用的场地状态
  function resolveTemplate(name){
    const key=Object.keys(labels).find(k=>labels[k]===name);
    if(key&&EL.VENUES[key]){const text=EL.SAMPLE_NEEDS[key],needs=EL.parseNeedsText(text);needs.rawNeeds=text;return {venueKey:key,venue:EL.deep(EL.VENUES[key]),needs,photos:[],underlay:null}}
    if(key&&sceneSpecs[key]){const built=Scenes.create(sceneSpecs[key],S.prices||EL.DEFAULT_PRICES,S.settings||EL.DEFAULT_SETTINGS);built.needs.rawNeeds=built.needs.title;return {venueKey:'blank',venue:built.venue,needs:built.needs,plan:built.plan,photos:[],underlay:null}}
    const t=(window.Venues?.list?.()||[]).find(e=>e.name===name);if(!t)return null;
    const c=structuredClone(t);c.venue.name=c.name;return {venueKey:'blank',venue:c.venue,needs:c.needs,photos:c.photos||[],underlay:c.underlay||null,plan:c.plan||null};
  }
  function template(key){launch(labels[key])}
  function init(state,dialog,drawerFn){
    S=state;open=dialog;sheet=drawerFn;
    Venues.init(S,edit,launch);card.onclick=()=>edit();
    editor.addEventListener('close',()=>{
      if(!beforeEdit)return;
      Object.assign(S,beforeEdit);$('#needsText').value=S.needsText;beforeEdit=null;
      window.__app.fillVenueForm();window.__app.renderNeedsForm();
    });
    $('#when').addEventListener('input',dateLabel);
    
    const bar=$('#resizeBar'),width=x=>root.style.setProperty('--og-sb-w',Math.max(180,Math.min(320,x))+'px');
    bar.onpointerdown=e=>{bar.setPointerCapture(e.pointerId);root.dataset.resizing=''};bar.onpointermove=e=>{if(bar.hasPointerCapture(e.pointerId))width(e.clientX)};bar.onlostpointercapture=()=>delete root.dataset.resizing;
    bar.onkeydown=e=>{if(e.key.startsWith('Arrow'))width(drawer.offsetWidth+(e.key==='ArrowLeft'?-20:20))};
    for(const group of all('.og-group')){
      const key='event.sidebar.'+group.id;
      const value=localStorage.getItem(key);
      if(value!==null)group.open=value==='open';
      group.ontoggle=()=>localStorage.setItem(key,group.open?'open':'closed');
    }
    for(const list of [$('#templates'),$('#customList'),$('#olderTemplates')]){
      list.addEventListener('click',e=>e.target.closest('.og-sb-item')?.blur(),true);
    }
    $('#menu').onclick=()=>mobile.matches?sheet(true):root.classList.toggle('folded');$('#collapse').onclick=()=>mobile.matches?sheet(false):root.classList.toggle('folded');$('#scrim').onclick=()=>sheet(false);
    $('#history').onclick=()=>open($('#records'));
    function startFresh(){
      // 旧对话若正在生成，保留其在后台继续执行，不打断、不清空其消息流
      if(S.plan)save();
      try{localStorage.removeItem('event.activeId')}catch{}
      id=crypto.randomUUID();card.hidden=true;$('#stream').append(card);showPane(id);
      root.classList.remove('started');sheet(false);
      Object.assign(S,{plan:null,quote:null,photos:[],underlay:null,shots:[],renders:[],needsText:'',needs:EL.parseNeedsText(EL.SAMPLE_NEEDS.hack)});
      $('#draft').value=$('#needsText').value=$('#chatState').textContent='';
      window.__app.setPreset('hack');window.__app.renderNeedsForm();setPrefs({});
      preview(false);Qingqing.play('wave','idle');syncControls();recent();$('#draft').focus();
    }
    $('#fresh').onclick=startFresh;
    const iconMap={hack:'box',saig:'users',street:'map-pin',wedding:'image',annual:'users',conference:'armchair',party:'image',exhibit:'layers',festival:'map-pin'};
    const sel=$('#venueChoice');
    for(const [key,title] of Object.entries(labels)){
      const row=document.createElement('div');row.className='custom-row';
      const b=document.createElement('button');b.className='og-sb-item';b.dataset.template=key;
      b.innerHTML=ICON.svg(iconMap[key]||'box')+`<span class="og-sb-label">${title}</span>`;
      b.onclick=()=>template(key);
      const fp=document.createElement('button');fp.className='og-icon-btn';fp.title='查看与编辑平面图';fp.setAttribute('aria-label','查看平面图 '+title);fp.innerHTML=ICON.svg('map-pin');
      fp.onclick=()=>window.TemplateStudio?.open({templateName:title});
      row.append(b,fp);
      $('#templates').append(row);
      if(sceneSpecs[key]&&sel&&!sel.querySelector(`option[value="custom:${title}"]`)){
        sel.add(new Option(title.split(' · ')[0],'custom:'+title),sel.querySelector('option[value="blank"]'));
      }
    }
    const scenes=[['hack','黑客松赛场','实景 · 课桌式'],['saig','室内开幕式','演讲 · 剧院式'],['street','老街市集','户外 · 开放式'],['custom','上传我的场地','平面图识别建模']];
    scenes.forEach(([key,title,note],i)=>{
      const b=document.createElement('button');b.className='wcard';b.style.setProperty('--delay',i*55+'ms');
      b.innerHTML=`<span class="wcard-ph"><img decoding="async" src="vendor/${key}.webp?v=2" alt=""></span><span class="wcard-t"><b>${title}</b><small>${note}</small></span>`+ICON.svg(key==='custom'?'upload':'chevron-right');
      b.onclick=()=>key==='custom'?(window.TemplateStudio?TemplateStudio.open({create:true}):edit(true)):template(key);$('#shortcuts').append(b);
    });
    $('#host').onclick=$('#openChat').onclick=()=>{sheet(false);const d=$('#draft');d?.focus();};$('#editNeeds').onclick=edit;
    $('#showPreview').onclick=()=>preview(root.classList.contains('without-preview'));
    $('#previewGrip').onclick=$('#hidePreview').onclick=()=>preview(false);
    // Reserve the title strip for a swipe; dragging on the scene still orbits the camera.
    const strip=$('#previewBar');let origin;
    strip.onpointerdown=e=>{
      if(!mobile.matches||!e.isPrimary||e.target.closest('button:not(#previewGrip),label'))return;
      origin=e.clientY;e.target.setPointerCapture(e.pointerId);
    };
    strip.onpointerup=e=>{if(e.isPrimary&&origin!=null){if(origin-e.clientY>30)preview(false);origin=null}};
    strip.onpointercancel=()=>{origin=null};
    // iOS can pan the visual viewport while keeping the layout viewport at full height.
    const viewport=window.visualViewport;
    function fitKeyboard(){
      const active=mobile.matches&&viewport?.scale===1&&root.querySelector('.composer :focus');
      root.style.setProperty('--screen',active?viewport.height+'px':'100dvh');
      root.style.setProperty('--pan',active?viewport.offsetTop+'px':'0px');
      root.classList.toggle('typing',!!active&&(viewport.height<540||innerHeight-viewport.height>100));
    }
    viewport?.addEventListener('resize',fitKeyboard);viewport?.addEventListener('scroll',fitKeyboard);
    $('.composer').addEventListener('focusin',fitKeyboard);
    $('.composer').addEventListener('focusout',()=>requestAnimationFrame(fitKeyboard));
    $('#full').onclick=()=>root.classList.toggle('immersive');document.addEventListener('keydown',e=>{if(e.key==='Escape')root.classList.remove('immersive')});
    $('#share').onclick=async()=>{if(!S.plan)return window.__app.toast('请先生成方案');const file=new File([window.__app.projectJSON()],'活动方案.json',{type:'application/json'});if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError')window.__app.toast('无法分享，请下载方案')} }else window.__app.download(file.name,file)};
    for(const [field,k] of [['venueChoice','venue'],['headcount','guests'],['limit','budget'],['when','date']])$('#'+field).onchange=e=>{
      if(k==='venue'&&e.target.value==='blank'){e.target.value=S.plan?S.venueKey:'';edit(true);return}
      const value=e.target.value;
      if(!value)delete prefs[k];else prefs[k]=k==='venue'?labels[value]||value.slice(7):value;
    };
    if($('#btnDemo'))$('#btnDemo').addEventListener('click',()=>{if(S.plan)save();id=crypto.randomUUID();card.hidden=true;$('#stream').append(card);showPane(id);setPrefs({});$('#venueChoice').selectedIndex=-1;syncControls()},{capture:true});
    mobile.onchange=()=>{sheet(false);fitKeyboard()};
    const commands=$('#commands');
    function compact(){const narrow=$('.work').clientWidth<680;commands.toggleAttribute('popover',narrow);$('#more').hidden=!narrow;}
    new ResizeObserver(compact).observe($('.work'));compact();
    commands.addEventListener('click',e=>{if(e.target.closest('button,label')&&commands.matches(':popover-open'))commands.hidePopover()});
    for(const b of [$('#more'),$('.summaryToggle')])b.onclick=()=>{const r=b.getBoundingClientRect(),p=b.popoverTargetElement;p.style.top=r.bottom+6+'px';p.style.right=Math.max(8,innerWidth-r.right)+'px'};
    recent();
  }
  function prompt(text){
    const {venue,guests,budget,date}=prefs;
    const parts=[venue&&`套用「${venue}」模板`,guests&&`人数 ${guests} 人`,date&&`日期 ${date}`,budget&&`预算 ${budget} 元`].filter(Boolean);
    if(!parts.length)return text;
    return `请调整方案：${parts.join('，')}。${text}`;
  }
  async function reveal(update,progress){
    const {venueKey,needs}=update;
    const choice=venueKey==='blank'?'custom:'+update.venue.name:venueKey;
    for(const [id,value,label] of [['venueChoice',choice,labels[venueKey]||update.venue.name],['headcount',needs.guests,needs.guests+' 人'],['when',needs.date,needs.date],['limit',needs.budget||'',needs.budget?'预算 ¥'+needs.budget.toLocaleString('zh-CN'):'未提供预算']]){
      const input=$('#'+id);input.value=value;dateLabel();if(label)progress(label);
    }
  }
  return {templateNames,builtinNames:()=>Object.values(labels),resolveTemplate,init,begin,ready,finish,save,saveFor,switchTo,currentId,paneFor,setJob,getJob,syncControls,acceptEdits,remember:save,prompt,reveal,preview,start:()=>{
    setPrefs({});syncControls();$('#draft').placeholder='告诉晴晴，你想办什么活动？';
    let active=null;try{active=localStorage.getItem('event.activeId')}catch{}
    if(active&&records.some(r=>r.id===active))switchTo(active);
  }};
})();
