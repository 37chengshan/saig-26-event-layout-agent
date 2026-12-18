/* 江城有路 AppShell / Resizer / Overlay and Chat adapted for the event workbench. */
window.Shell=(()=>{
  const $=s=>document.querySelector(s),all=s=>Array.from(document.querySelectorAll(s));
  const narrow=matchMedia('(max-width:1000px)'),still=matchMedia('(prefers-reduced-motion:reduce)');
  function animate(el,frames,options={}){if(!still.matches)Motion.animate(el,frames,{duration:.2,ease:[.16,1,.3,1],...options})}
  function count(el,label){const n=parseInt(label);if(!still.matches&&Number.isFinite(n))Motion.animate(0,n,{duration:.4,onUpdate:v=>el.textContent=label.replace(/^\d+/,Math.round(v))})}
  function sheet(on){$('.shell').classList.toggle('drawer-on',on);$('#scrim').hidden=!on}
  function collapseSheet(){sheet(false)}
  const escHtml=s=>String(s||'').replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
  function formatInline(s){
    return escHtml(s)
      .replace(/`([^`\n]+)`/g,'<code>$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>')
      .replace(/((?:含税|预算|报价(?:增加|减少)?)\s*¥[\d,]+(?:\.\d{1,2})?)/g,'<span class="msg-amt">$1</span>');
  }
  function renderMsg(el,raw){
    const text=String(raw||'');
    el.dataset.raw=text;
    if(!text.trim()){el.innerHTML='';return}
    // 拆分结尾的 3D 看图复核 与 审查结论，渲染为清爽结构化信息块
    let main=text,reviewNote='',statusText='',statusOk=true;
    const stM=main.match(/\s*(审查(?:通过|未通过)（[^）]*）)[。.]?\s*$/);
    if(stM){statusText=stM[1];statusOk=/^审查通过/.test(statusText);main=main.slice(0,stM.index).trimEnd();}
    const rvM=main.match(/\s*3D\s*看图复核[：:]\s*([^\n]+?)\s*$/);
    if(rvM){reviewNote=rvM[1].replace(/[。.]$/,'');main=main.slice(0,rvM.index).trimEnd();}
    const blocks=[],lines=main.split('\n');
    let listType='',listItems=[],para=[];
    const flushPara=()=>{if(para.length){blocks.push('<p>'+para.map(formatInline).join('<br>')+'</p>');para=[]}};
    const flushList=()=>{if(listItems.length){blocks.push(`<${listType} class="msg-${listType}">${listItems.map(i=>`<li>${formatInline(i)}</li>`).join('')}</${listType}>`);listItems=[];listType=''}};
    for(const line of lines){
      const t=line.trim();
      if(!t){flushPara();flushList();continue}
      const hM=t.match(/^#{1,3}\s+(.+)/);
      if(hM){flushPara();flushList();blocks.push(`<div class="msg-h">${formatInline(hM[1])}</div>`);continue}
      const ulM=t.match(/^[-*•]\s+(.+)/);
      if(ulM){flushPara();if(listType!=='ul'){flushList();listType='ul'}listItems.push(ulM[1]);continue}
      const olM=t.match(/^\d+[.、]\s+(.+)/);
      if(olM){flushPara();if(listType!=='ol'){flushList();listType='ol'}listItems.push(olM[1]);continue}
      flushList();para.push(t);
    }
    flushPara();flushList();
    if(reviewNote)blocks.push(`<div class="msg-note"><span class="msg-note-k">3D 复核</span><span>${formatInline(reviewNote)}</span></div>`);
    if(statusText)blocks.push(`<div class="msg-badge ${statusOk?'ok':'fail'}">${escHtml(statusText)}</div>`);
    el.innerHTML=blocks.join('');
  }
  function open(d){const trigger=document.activeElement,r=trigger.getBoundingClientRect();d.showModal();d.addEventListener('close',()=>trigger.focus(),{once:true});const box=d.firstElementChild;box.style.transformOrigin=`calc(50% + ${r.left+r.width/2-innerWidth/2}px) calc(50% + ${r.top+r.height/2-innerHeight/2}px)`;animate(box,{opacity:[0,1],scale:[.95,1]})}
  function init(S,commit){
    Studio.init(S,open,sheet);
    for(const d of all('dialog')){
      function close(){if(still.matches)return d.close();d.animate({opacity:[1,0]},{duration:100}).finished.then(()=>d.close())}
      d.oncancel=e=>{e.preventDefault();close()};d.onclick=e=>{if(e.target===d||e.target.closest('[data-close]'))close()};
    }
    function zoom(img){$('#photoZoom img').src=img.src;open($('#photoZoom'))}
    $('#underlayZoom').onclick=()=>zoom($('#underlayZoom img'));$('#photoList').onclick=e=>{if(e.target.tagName==='IMG')zoom(e.target)};
    const tools=all('#sceneTools button');
    function reveal(active){for(const b of tools){b.setAttribute('aria-expanded',String(active===b));$('#'+b.dataset.pane).hidden=active!==b}}
    for(const b of tools)b.onclick=()=>reveal($('#'+b.dataset.pane).hidden?b:null);
    document.addEventListener('pointerdown',e=>{if(!e.target.closest('.toolPane,#sceneTools,.pk-pop'))reveal()});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('dialog[open]')){reveal();collapseSheet()}});
    $('#stage3d').addEventListener('click',e=>{const b=e.target.closest('.toolPane button:not(.pk-trigger)');if(!b)return;if(b.dataset.view)$('#viewName').textContent=b.textContent;reveal()});
    $('#seatList').addEventListener('change',()=>reveal());
    const titles=new MutationObserver(()=>{for(const td of all('table.t td:not([title])'))if(!td.children.length)td.title=td.textContent});
    for(const box of [$('#matBox'),$('#quoteBox')])titles.observe(box,{childList:true});
    chat(S,commit);
  }
  function chat(S,commit){
    const form=$('.composer'),draft=$('#draft'),status=$('#chatState'),thread=$('.thread');
    let fade;
    new MutationObserver(()=>{clearTimeout(fade);status.classList.remove('fade');if(status.textContent)fade=setTimeout(()=>status.classList.add('fade'),2400)}).observe(status,{childList:true});
    draft.onfocus=()=>{if(!$('.send').disabled)Qingqing.play('peek','waiting')};
    draft.onblur=()=>{if(!$('.send').disabled)Qingqing.play('idle')};
    function bubble(text,who,pane){const msg=document.createElement('div');msg.className='msg-'+who;msg.textContent=text;pane.append(msg);animate(msg,{opacity:[0,1],y:[12,0],scale:[.98,1]});if(!pane.hidden)thread.scrollTop=thread.scrollHeight;return msg}
    draft.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey){e.preventDefault();form.requestSubmit()}};
    let interrupted=false;
    function cancel(byVoice=false){
      const job=Studio.getJob();if(!job?.running||!job.controller)return;
      interrupted=byVoice;job.controller.abort();$('#stopBuild').disabled=true;
    }
    $('#stopBuild').onclick=()=>cancel();
    window.addEventListener('keydown',e=>{if(e.key==='Escape'&&Studio.getJob()?.running&&!$('dialog[open]'))cancel()});
    const voice=Listen.bind({form,draft,status,cancel});
    const mode=$('#thinkingMode');mode.value=localStorage.getItem('event.thinking')==='max'?'max':'high';
    mode.onchange=()=>localStorage.setItem('event.thinking',mode.value);
    async function answer(payload,trace,msg,again=false){
      const request=trace.task('DeepSeek · '+(payload.mode==='max'?'max':'high'),'正在连接');
      let response;
      try{
        response=await fetch('/api/assistant',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.any([trace.signal,AbortSignal.timeout(150000)])});
        if(!response.ok)throw Object.assign(Error('model'),{status:response.status});
      }catch(error){
        request.end(false);
        trace.signal.throwIfAborted();
        if(again||error.status&&error.status<500&&error.status!==408)throw error;
        request.update('连接中断，正在重连');
        return answer(payload,trace,msg,true);
      }
      let pending='',answer='',patch,done=false,frame=0,edit,scene,ask=false;const calls=new Map();
      function paint(){frame=0;renderMsg(msg,Reference.clean(answer));thread.scrollTop=thread.scrollHeight}
      try{
        for await(const block of response.body.pipeThrough(new TextDecoderStream())){
          const lines=(pending+block).split('\n');pending=lines.pop();
          for(const line of lines){
            if(!line.startsWith('data:'))continue;
            const evt=JSON.parse(line.slice(5));
            if(evt.type==='error')throw Error('model');
            if(evt.type==='retry'){
              const design=evt.stage==='design';
              request.update(`${design?'场地建模':'对话'}自动重试 ${evt.index}/2`);
              for(const [id,task] of calls)if(!design||id>=100){task.end(false);calls.delete(id)}
              if(!design){answer='';paint()}
            }
            if(evt.type==='start')request.update(`已连接 ${evt.model||''}，等待回复`);
            if(evt.type==='thinking')request.update(`思考中 · 已处理 ${evt.characters} 字`);
            if(evt.type==='text'){answer+=evt.text;if(!frame)frame=requestAnimationFrame(paint)}
            if(evt.type==='tool')calls.set(evt.id,trace.task(Reference.titles[evt.name]||'处理需求'));
            if(evt.type==='references'){
              ask=!evt.images.length;
              if(!ask)Reference.show(evt.images,msg);
              const task=calls.get(evt.id);task.update(ask?'暂未找到图片':`${evt.images.length} 张场景参考`);task.end(!ask);
            }
            if(evt.type==='create'){scene=evt.scene;edit=calls.get(evt.id)}
            if(evt.type==='price'){answer+=' '+evt.text;calls.get(evt.id).end()}
            if(evt.type==='patch'){const {template,...rest}=evt.patch;patch=Object.keys(rest).length?Planner.validate(rest):{};if(typeof template==='string')patch.template=template;edit=calls.get(evt.id)}
            if(evt.type==='done')done=true;
          }
        }
        if(!done)throw TypeError('stream interrupted');
        request.update(answer?'已收到回复': '已收到工具调用');request.end();return {patch,answer:Reference.clean(answer),edit,scene,ask};
      }catch(e){
        trace.signal.throwIfAborted();
        request.end(false);
        if(!again&&e instanceof TypeError&&!scene&&!patch){
          request.update('连接中断，正在重连');cancelAnimationFrame(frame);frame=0;
          for(const item of calls.values())item.end(false);
          if(msg.previousElementSibling?.classList.contains('scene-refs'))msg.previousElementSibling.remove();
          return answer(payload,trace,msg,true);
        }
        throw e;
      }finally{cancelAnimationFrame(frame);paint()}
    }
    form.onsubmit=async e=>{
      e.preventDefault();const demo=form.hasAttribute('data-demo'),raw=draft.value.trim(),text=demo?raw:Studio.prompt(raw);
      const convId=Studio.currentId();
      if(Studio.getJob(convId)?.running)return;
      if(!text||text.length>600){status.textContent=text?'请把需求缩短至 600 字。':'请先输入需求或修改上方偏好。';draft.focus();return}
      form.removeAttribute('data-demo');
      const started=Date.now();
      const reference=form.dataset.reference;delete form.dataset.reference;
      const pane=Studio.paneFor(convId);
      const isFg=()=>Studio.currentId()===convId;
      const history=[...pane.querySelectorAll('.msg-u,.msg-a')].filter(m=>(m.dataset.raw||m.textContent)&&!m.dataset.failed).slice(-16).map(m=>({role:m.classList.contains('msg-u')?'user':'assistant',content:(m.dataset.raw||m.textContent).slice(0,600)}));
      const baseSnap={venue:EL.deep(S.venue),venueKey:S.venueKey,needs:EL.deep(S.needs),prices:EL.deep(S.prices),settings:EL.deep(S.settings),plan:S.plan?EL.deep(S.plan):null,quote:S.quote?EL.deep(S.quote):null,photos:S.photos.slice(),underlay:S.underlay};
      const n0=baseSnap.needs,context=baseSnap.plan?{venue:baseSnap.venueKey,name:baseSnap.venue.name,width:baseSnap.venue.W,depth:baseSnap.venue.D,title:n0.title,guests:n0.guests,seats:baseSnap.plan.seats,seating:n0.seating,stageW:n0.stageW,stageShift:n0.stageShift||0,budget:n0.budget,totalYuan:baseSnap.quote?.total/100,date:n0.date}:{};
      if(baseSnap.needs.items)context.items=baseSnap.needs.items.map(({name,kind,count,position})=>({name,kind,count,position}));
      if(baseSnap.plan)context.points=baseSnap.plan.items.filter(i=>!i.hidden).slice(0,44).map(i=>[i.id,i.name,i.x,i.y,i.w,i.d]);
      context.templates=Studio.templateNames();Studio.begin(demo);voice.submitting();
      const user=bubble(text,'u',pane);draft.value='';draft.blur();status.textContent='';
      const trace=Qingqing.trace(pane),msg=document.createElement('div');msg.className='msg-a';pane.append(msg);
      const op=new AbortController();interrupted=false;trace.signal=op.signal;
      Studio.setJob(convId,{id:convId,title:text.slice(0,28),running:true,controller:op});
      let ok=false,changed=false,received=false;
      try{
        const result=await answer({text,context,history,mode:mode.value,demo,reference},trace,msg);
        trace.signal.throwIfAborted();
        if(result.ask){
          Reference.ask(msg,value=>{form.dataset.reference=value;draft.value=text;form.requestSubmit()});
          if(demo&&isFg())window.__app.endBuild(false);ok=true;return;
        }
        received=true;let line=result.answer;
        if(result.patch||result.scene){
          trace.work('执行布置工具');
          const patch=result.patch;
          const base=demo?{...baseSnap,prices:EL.deep(EL.DEFAULT_PRICES),settings:EL.deep(EL.DEFAULT_SETTINGS),quote:null}:baseSnap;
          let update;
          if(result.scene){
            update=Scenes.create(result.scene,base.prices,base.settings);
            update.needs.rawNeeds=text;
          }else if(patch.template){
            const t=Studio.resolveTemplate(patch.template);if(!t)throw Error('没找到这个场地模板');
            const {template,...rest}=patch;
            const updateBase={...base,...t,plan:null};
            if(Object.keys(rest).length)update=Planner.apply(updateBase,rest);
            else{
              const plan=t.plan||EL.layout(t.venue,t.needs);plan.venue=t.venue;
              const quote=EL.quote(plan,base.prices,base.settings);
              update={...t,plan,quote,reply:`含税 ¥${EL.fmtMoney(quote.total)}。`};
            }
            update.reply=`已套用「${template}」模板。`+update.reply;
            update.photos=t.photos;update.underlay=t.underlay;
          }else update=Planner.apply(base,patch);
          const n=update.needs,incremental=!!baseSnap.plan&&!demo&&!result.scene&&!patch.template;
          if(isFg()){
            if(demo){
              update.prices=base.prices;update.settings=base.settings;update.photos=[];update.underlay=null;update.needs.rawNeeds=text;
            }else window.__app.startBuild(started,incremental);
            if(!incremental){
              const values=[];await Studio.reveal(update,v=>{values.push(v);result.edit?.update(values.join(' · '))});
            }
            trace.signal.throwIfAborted();
            result.edit?.update(`${update.venue.name} · ${n.guests} 人 · ${n.budget?'¥'+n.budget:'未提供预算'}`);result.edit?.end();
            await commit(update,trace,demo,incremental,text);changed=true;
            if(result.scene){
              const saving=trace.task('保存为本机场地模板');
              try{saving.update(await Venues.saveGenerated(update));saving.end();Studio.ready()}
              catch{saving.end(false);update.reply+='本机未能保存模板，请下载项目。'}
            }
          }else{
            // 用户已切换至其他会话或新对话：后台完成自动排布、程序硬校验与保存，不抢占当前前台画面
            result.edit?.update(`${update.venue.name} · ${n.guests} 人（后台完成）`);result.edit?.end();
            const bgCheck=trace.task('后台硬校验与自修');
            const best=LayoutReview.improve(update,{observation:'后台程序硬校验',moves:[]},base.prices,base.settings,text);
            if(best.changes.length)Object.assign(update,best.update);
            const expectedTemplate=Studio.templateNames().find(nm=>text&&(text.includes(nm)||text.includes(nm.split(' · ')[0])));
            const finalAudit=LayoutReview.inspect(update.plan,update.quote,{expectedTemplate,brief:text});
            update.plan.reviews=[{round:1,visual:false,detail:`后台校验：待改进 ${finalAudit.issues.length} 项`,changes:best.changes,fixed:[],checks:finalAudit.checks,remaining:finalAudit.issues.length}];
            update.plan.reviewPassed=finalAudit.issues.length===0;
            bgCheck.update(finalAudit.issues.length===0?'后台硬校验全部通过（待改进 0）':`后台校验发现 ${finalAudit.issues.length} 项待改进`);
            bgCheck.end(finalAudit.issues.length===0);
            update.reply+=finalAudit.issues.length===0?' 审查通过（待改进项 0）。':` 审查未通过（仍有 ${finalAudit.issues.length} 项待改进：${finalAudit.issues.join('；')}）。`;
            changed=true;
          }
          line=incremental?update.reply:line+(line?'\n':'')+update.reply;
          if(update.plan.reviews){
            const list=document.createElement('details');list.className='review-result';
            const summary=document.createElement('summary'),checks=update.plan.reviews.at(-1).checks,failed=checks.filter(c=>!c.ok);
            summary.textContent=failed.length?`审查未通过（失败） · 仍有 ${failed.length} 项待改进`:`审查通过（共 ${update.plan.reviews.length} 轮） · ${checks.length}/${checks.length} 项全部通过（待改进 0）`;
            list.append(summary);
            for(const rv of update.plan.reviews){
              const rline=document.createElement('p');rline.textContent=`[第 ${rv.round} 轮] ${rv.detail}`;list.append(rline);
            }
            for(const c of checks){const row=document.createElement('p');row.textContent=`${c.ok?'通过':'未通过'} · ${c.label} ${c.detail}`;list.append(row)}
            msg.after(list);
          }
          const projSnapshot={app:'活动布置方案智能体',version:1,savedAt:new Date().toISOString(),venueKey:update.venueKey||'blank',venue:update.venue,needsText:text,needs:update.needs,prices:base.prices,settings:base.settings,plan:update.plan,photos:[],underlay:null,shots:[]};
          Studio.saveFor(convId,text.slice(0,28),projSnapshot,pane);
          if(!isFg())window.__app.toast(`后台方案「${update.needs.title}」已就绪，点击左侧查看`,4000,'ok');
        }
        renderMsg(msg,line);ok=true;if(isFg())Studio.remember();
      }catch(error){
        if(trace.signal.aborted){user.dataset.failed=msg.dataset.failed='true';msg.textContent='已停止，未保存本次调整。';if(isFg()&&!interrupted&&!draft.value)draft.value=raw;return}
        user.dataset.failed=msg.dataset.failed='true';msg.textContent=received?error.message:'模型暂不可用，请重试。';
        const retry=document.createElement('button');retry.className='og-chip';retry.textContent='重试';
        retry.onclick=()=>{if(Studio.getJob()?.running)return;retry.remove();draft.value=raw;form.requestSubmit()};msg.append(' ',retry);
      }finally{
        const stopped=trace.signal.aborted;
        Studio.setJob(convId,{running:false,controller:null});
        if(isFg()){window.__app.endBuild(ok);Studio.finish()}
        trace.end(ok,changed,stopped);Studio.syncControls();
        if(isFg())voice.answered(ok&&!msg.querySelector('.reference-choice')?(msg.dataset.raw||msg.textContent):'',interrupted);
      }
    };
  }
  return {init,open,collapseSheet,count,renderMsg};
})();
