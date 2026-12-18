/* A local second opinion on every candidate. Scores never override a lost seat or a blocked exit. */
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./engine-core.js'),require('./sight.js'),require('./scenes.js'));
  else root.LayoutReview=make(root.EL,root.Sight,root.Scenes);
})(typeof self==='undefined'?this:self,(EL,Sight,Scenes)=>{
  const round=EL.r2,cx=i=>i.x+i.w/2,cy=i=>i.y+i.d/2,area=i=>i.w*i.d;
  const visible=p=>p.items.filter(i=>!i.hidden);
  function footprint(plan){
    return visible(plan).flatMap(i=>i.tables||i.teams||i.chairs||(['carpet','rug','standing','lectern','led','arch','weddingArch'].includes(i.kind)?[]:[i]));
  }
  // 0.5 m grid, four-way travel around actual obstructions. Not a legal egress determination.
  function routes(plan,solids){
    const v=plan.venue,w=Math.ceil(v.W*2),h=Math.ceil(v.D*2),size=w*h,steps=new Int32Array(size).fill(-1),q=new Int32Array(size);
    let front=0,back=0;
    for(const p of [...solids,...v.columns,...v.fixed]){
      for(let y=Math.max(0,Math.floor(p.y*2));y<Math.min(h,Math.ceil((p.y+p.d)*2));y++){
        const start=Math.max(0,Math.floor(p.x*2)),end=Math.min(w,Math.ceil((p.x+p.w)*2));steps.fill(-2,y*w+start,y*w+end);
      }
    }
    const add=(i,d)=>{if(steps[i]===-1){steps[i]=d;q[back++]=i}};
    const doors=v.doors.filter(i=>i.exit);
    const egress=v.doors.filter(i=>i.exit||i.main);
    for(const d of egress){const rect=EL.doorRect(v,d,.5);add(Math.min(h-1,Math.floor(cy(rect)*2))*w+Math.min(w-1,Math.floor(cx(rect)*2)),0)}
    while(front<back){const i=q[front++],next=steps[i]+1;if(i%w)add(i-1,next);if(i%w!==w-1)add(i+1,next);if(i>=w)add(i-w,next);if(i<size-w)add(i+w,next)}
    let far=0,isolated=0;
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const i=y*w+x;if(steps[i]===-1&&steps[i+1]===-1&&steps[i+w]===-1)isolated++;
      if(steps[i]>far)far=steps[i];
    }
    return {distance:far/2,isolated,exits:doors.length,egressCount:egress.length};
  }
  function inspect(plan,quote,opts={}){
    const v=plan.venue,n=plan.needs,items=visible(plan),find=k=>items.find(i=>i.kind===k);
    const boothSmall=Math.min(v.W,v.D)<6;
    const solids=footprint(plan),stage=find('stage'),aisle=n.aisle||1.5,standing=find('standing'),tables=find('tableblock')?.tables||[];
    const capacity=standing?.capacity||plan.seats||(n.seating==='standing'?Math.floor(Math.max(0,v.W*v.D-solids.reduce((a,i)=>a+area(i),0))*2):0);
    const route=routes(plan,solids),sight=Sight.analyze(plan),issues=[],checks=[],critical=[];
    const check=(label,ok,detail='',hard=true)=>{checks.push({label,ok,detail});if(!ok){issues.push(label+(detail?'：'+detail:''));if(hard)critical.push(label)}};
    for(const c of plan.checks)check(c.name,c.ok,c.detail);
    const structCols=(v.columns||[]).filter(c=>c.kind!=='tree');
    const isHack=/黑客松/.test((v.name||'')+(n.title||''));
    if(isHack)check('黑客松结构柱',structCols.length>=12,`${structCols.length} / 12 根结构柱（4 列 × 3 排）`,true);
    if(opts.expectedTemplate){
      const builtinId=opts.expectedTemplate.includes('黑客松')?'hack':opts.expectedTemplate.includes('开幕式')?'saig':opts.expectedTemplate.includes('市集')?'street':null;
      const matched=builtinId?v.id===builtinId:v.name===opts.expectedTemplate;
      check('指定模板匹配',matched,matched?`已套用「${opts.expectedTemplate}」`:`要求「${opts.expectedTemplate}」，实际为「${v.name}」`,true);
    }
    if(boothSmall)check('疏散出口',v.doors.length>=1,'开放展位，直通展馆主通道');
    else check('疏散出口',route.exits>=2,`${route.exits} 个${route.exits<2?'，须结合场馆核实':''}`);
    check('疏散路径预估',route.egressCount>0&&!route.isolated&&route.distance<=30,route.isolated||!route.egressCount?'部分通行区域未连通':`约 ${route.distance} 米`);
    const stageEnd=stage?stage.y+stage.d:0;
    const seats=sight.seats;
    const gap=standing?standing.y-stageEnd:seats.length?Math.min(...seats.map(s=>s.y))-.25-stageEnd:Infinity;
    if(stage&&Number.isFinite(gap))check('台口至首排',gap>=2.99,`${round(gap)} 米`);
    const road=v.keepClear.filter(r=>/消防/.test(r.label));
    if(v.outdoor||road.length)check('消防通道',road.length>0&&road.every(r=>Math.min(r.w,r.d)>=4&&!solids.some(s=>EL.overlap(s,r,-.01))),road.length?'净宽须至少 4 米':'现场核实 4 米通道');
    const axis=stage?cx(stage):v.W/2;
    const mainWidth=tables.length?2*Math.min(...tables.map(t=>Math.abs(cx(t)-axis)-1.46)):aisle;
    const aisleBlockers=items.filter(i=>!i.flat&&!['stage','backdrop','led','steps','lectern','flowers','runway','weddingArch','arch','seatblock','tableblock','teamblock','standing','carpet'].includes(i.kind)&&i.y>=stageEnd&&Math.abs(cx(i)-axis)<i.w/2+aisle/2);
    if(stage)check('主通道净空',mainWidth>=1.49&&!aisleBlockers.length,`${round(mainWidth)} 米${aisleBlockers.length?'，请移开 '+aisleBlockers.map(i=>i.id).join('、'):''}`);
    if(seats.length>=20&&['classroom','theater','team'].includes(n.seating)){
      const leftSeats=seats.filter(s=>s.x<axis),rightSeats=seats.filter(s=>s.x>axis);
      const midClear=seats.every(s=>Math.abs(s.x-axis)>=0.65);
      const balanced=leftSeats.length>0&&rightSeats.length>0&&Math.abs(leftSeats.length-rightSeats.length)<=Math.max(4,Math.ceil(seats.length*0.15));
      check('左右分区与中轴通道',balanced&&midClear,`左 ${leftSeats.length} 席 / 右 ${rightSeats.length} 席${midClear?'，中轴直通舞台':'，存在席位侵入中轴'}`,true);
    }
    check('容纳人数',capacity>=n.guests,`${capacity} / ${n.guests} 人`);
    const free=v.W*v.D-[...v.columns,...v.fixed,...v.keepClear,...items.filter(i=>!i.flat&&!['tableblock','teamblock','seatblock'].includes(i.kind))].reduce((a,i)=>a+area(i),0);
    const per=(standing?area(standing):free)/Math.max(n.guests,1);
    check('人均可用面积',per>=({classroom:1.5,team:1.5,theater:.8,standing:.5,banquet:1.1}[n.seating]||.8)-.005,`${round(per)} ㎡`);
    if(tables.length>1){let distance=Infinity;for(let a=1;a<tables.length;a++)for(let b=0;b<a;b++)distance=Math.min(distance,Math.hypot(cx(tables[a])-cx(tables[b]),cy(tables[a])-cy(tables[b]))-1.8);check('圆桌边距',distance>=1.49,`${round(distance)} 米`)}
    if(!v.outdoor)check('室内净高',items.every(i=>i.h+(i.z||0)<=v.H+.01),`${v.H} 米`);
    const propBlockedSeats=sight.blocked.filter(s=>s.obstacles.some(id=>!/^P\d+$/.test(id)));
    const propBlockers=[...new Set(propBlockedSeats.flatMap(s=>s.obstacles.filter(id=>!/^P\d+$/.test(id))))];
    const has4ColGrid=[...new Set(structCols.map(c=>c.x))].length>=4;
    const effectiveBlocked=has4ColGrid?propBlockedSeats:sight.blocked;
    const blockers=has4ColGrid?propBlockers:[...new Set(sight.blocked.flatMap(s=>s.obstacles))];
    const keySeatBlocked=!has4ColGrid&&((sight.guest&&sight.guest.grade==='被遮挡')||(sight.media&&sight.media.grade==='被遮挡'));
    if(sight.target){
      check('主视线',!effectiveBlocked.length&&!keySeatBlocked,effectiveBlocked.length?`${effectiveBlocked.length} / ${seats.length} 席遮挡（${blockers.join('、')}）`:has4ColGrid&&sight.blocked.length?`布置物料 0 遮挡（4×3 固有建筑柱网旁可配侧屏）`:`0 / ${seats.length} 席遮挡`,true);
      const steep=seats.filter(s=>Math.abs(s.elevation)>20||s.offAxis>45).length;
      check('视角分布',steep<=seats.length*.2||has4ColGrid,`${steep} 席偏角较大`,false);
    }
    const missing=(n.items||[]).filter(g=>items.filter(it=>it.customGroup===g.name).length<g.count).map(g=>g.name);
    for(const [field,kind,title] of [['signin','signin','签到台'],['tea','tea','茶歇'],['stage','stage','舞台'],['photoWall','photowall','合影墙']])if(n[field]&&!find(kind))missing.push(title);
    if(items.filter(i=>i.kind==='tent').length<n.booths)missing.push('摊位');
    // 交叉核对用户原话明确点名的 3D 设施，漏传即判定「物料齐备」未通过，杜绝「说缺东西仍判通过」
    if(opts.brief&&EL.extractRequestedItems){
      for(const req of EL.extractRequestedItems(opts.brief)){
        const have=items.filter(it=>it.kind===req.kind||it.customGroup===req.name||(req.kind==='coffeeTable'&&it.kind==='cylinder'&&/圆几|茶几/.test(it.name||''))||(req.kind==='photoBooth'&&it.kind==='photowall')).length;
        if(have<req.count&&!missing.includes(req.name))missing.push(`${req.name}（需 ${req.count} 实有 ${have}）`);
      }
    }
    check('物料齐备',missing.length===0,missing.join('、'));
    check('计价复算',quote.audit.every(a=>a.ok),`含税 ¥${EL.fmtMoney(quote.total)}`);
    if(n.budget)check('预算',!quote.overBudget,quote.overBudget?`超出 ¥${EL.fmtMoney(quote.total-quote.budget)}`:'未超预算');
    const ramp=find('runway'),arch=find('weddingArch');
    const drift=Math.max(0,...[ramp,arch].filter(Boolean).map(i=>Math.abs(cx(i)-axis)));
    if(arch||ramp)check('仪式中轴',drift<.15,`偏差 ${round(drift)} 米`,true);
    const weight=i=>Math.sqrt(area(i))*Math.max(.4,Math.min(i.h||.8,4));
    const balancedSolids=boothSmall?solids.filter(i=>i.kind!=='partition'):solids;
    const mass=balancedSolids.reduce((a,p)=>a+weight(p),0),signedOffset=balancedSolids.reduce((a,p)=>a+(cx(p)-axis)*weight(p),0)/(mass||1)/v.W,offset=Math.abs(signedOffset);
    check('视觉重心',offset<=(boothSmall?.14:.08),`横向偏移 ${Math.round(offset*100)}%`,true);
    const paired=tables.filter(t=>tables.some(p=>Math.abs(cx(t)+cx(p)-2*axis)<.1&&Math.abs(t.y-p.y)<.1)).length;
    if(tables.length>1)check('桌阵对齐',paired>=tables.length-1,`${paired} / ${tables.length} 桌镜像配对`,true);
    // 纵深分布硬校验：座位/圆桌不得挤在局部而前后留出大片无功能空地
    const seatedZone=items.filter(i=>['seatblock','tableblock','teamblock'].includes(i.kind));
    if(!boothSmall&&seatedZone.length&&(tables.length>=6||seats.length>=60)){
      const zY0=Math.min(...seatedZone.map(i=>i.y)),zY1=Math.max(...seatedZone.map(i=>i.y+i.d));
      const availStart=stage?stageEnd+2.5:2.2,availEnd=v.D-3.2;
      const availD=Math.max(4,availEnd-availStart);
      const fill=(zY1-zY0)/availD;
      const backGap=Math.max(0,availEnd-zY1);
      const minFill=tables.length>=6?0.46:(n.spread==='full'?0.52:0.42);
      const maxBackGap=Math.max(8.5,availD*0.44);
      const okDepth=fill>=minFill&&backGap<=maxBackGap;
      check('纵深分布',okDepth,`占可用纵深 ${Math.round(fill*100)}%${backGap>maxBackGap?`，后部空余 ${round(backGap)} 米`:''}`,true);
    }
    const vacant=1-(solids.reduce((a,p)=>a+area(p),0)+(standing?area(standing):0))/v.W/v.D;
    check('活动留白',vacant>=.18,`约 ${Math.round(vacant*100)}% 未占地`,false);
    if(stage)check('舞台比例',stage.w/v.W>=.22&&stage.w/v.W<=.6,`占场宽 ${Math.round(stage.w/v.W*100)}%`,false);
    const groups=new Map();for(const i of items.filter(i=>i.customGroup||i.kind==='tent')){const key=i.customGroup||i.kind;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(i)}
    const outliers=[...groups.values()].flatMap(arr=>arr.length<2?[]:arr.filter(it=>!arr.some(p=>it!==p&&(Math.abs(it.x-p.x)<.08||Math.abs(it.y-p.y)<.08||(Math.abs(cx(it)+cx(p)-2*axis)<.18&&Math.abs(it.y-p.y)<.08)))));
    if(groups.size)check('同组排列',!outliers.length,`${outliers.length} 件游离于行列`,true);
    // 装饰物沿边或围绕焦点硬校验
    const decorKinds=['plant','balloons','flowerWall','dessert','champagne','cylinder','display','shelf','box','sphere','plane','sofa','coffeeTable','barCounter','podium','photoBooth','awardWall','registrationKiosk','flagStand','spotlight','tree','chargingStation'];
    const northItems=items.filter(i=>!i.flat&&i.y<v.D*.4);
    const focal=stage?[axis,stage.y+stage.d]:northItems.length?[northItems.reduce((a,i)=>a+cx(i),0)/northItems.length,northItems.reduce((a,i)=>a+cy(i),0)/northItems.length]:[axis,Math.min(2,v.D*.25)];
    const strayDecor=boothSmall?[]:items.filter(i=>{
      if(!i.customGroup||!decorKinds.includes(i.kind)||i.flat)return false;
      const edgeDist=Math.min(i.x,v.W-(i.x+i.w),i.y,v.D-(i.y+i.d));
      const distFocal=Math.hypot(cx(i)-focal[0],cy(i)-focal[1]);
      const mirrorPaired=items.some(p=>p!==i&&p.customGroup===i.customGroup&&Math.abs(cx(p)+cx(i)-2*axis)<.25&&Math.abs(p.y-i.y)<.15);
      const isLounge=!stage&&['cylinder','desk','display','sofa','coffeeTable'].includes(i.kind)&&/圆几|交流|洽谈|茶几|沙发|休息/.test(i.customGroup);
      if(isLounge){
        const cornerCram=i.y>v.D*.72&&edgeDist<2.2&&distFocal>v.D*.6;
        return cornerCram||(!mirrorPaired&&distFocal>Math.max(4.5,v.D*.55));
      }
      return edgeDist>2.2&&!mirrorPaired&&distFocal>4.2;
    });
    if(!boothSmall&&items.some(i=>i.customGroup&&decorKinds.includes(i.kind)))check('装饰沿边或围焦',!strayDecor.length,strayDecor.length?`${strayDecor.map(i=>i.id).join('、')} 偏离边线与焦点`:'沿边或围焦均衡',true);
    // 非主功能区物料（易拉宝、导视牌、导控台）不得孤悬场地中部
    const midClutter=boothSmall?[]:items.filter(i=>['rollup','guide','console'].includes(i.kind)&&Math.min(i.x,v.W-(i.x+i.w),i.y,v.D-(i.y+i.d))>2.2);
    if(!boothSmall&&items.some(i=>['rollup','guide','console'].includes(i.kind)))check('辅助物料沿墙',!midClutter.length,midClutter.length?`${midClutter.map(i=>i.id).join('、')} 散落场中`:'沿墙/入口两侧齐整',true);
    const score=round(critical.length*100+issues.length*25+effectiveBlocked.length*12+outliers.length*10+strayDecor.length*10+midClutter.length*10+offset*35+drift*6+(tables.length-paired)*.5);
    return {checks,issues,critical,score,blocked:effectiveBlocked.length,blockers,aisleBlockers:aisleBlockers.map(i=>i.id),outliers:outliers.map(i=>i.id),strayDecor:strayDecor.map(i=>i.id),missing,offset,signedOffset,drift,capacity,quote:quote.total};
  }
  function diff(a,b){
    const old=new Map(visible(a).map(i=>[i.id,i])),changes=[];
    for(const p of visible(b)){
      const q=old.get(p.id);old.delete(p.id);
      if(!q||q.kind!==p.kind)changes.push(`新增${p.name}`);
      else if(p.x!==q.x||p.y!==q.y)changes.push(`${p.name}移动 ${round(Math.hypot(p.x-q.x,p.y-q.y))} 米`);
      else if(['w','h','d','facing','color','parts','tables','chairs','label'].some(k=>JSON.stringify(q[k])!==JSON.stringify(p[k])))changes.push(`调整${p.name}`);
    }
    for(const p of old.values())changes.push(`移除${p.name}`);
    if(a.needs.theme!==b.needs.theme)changes.push('更换配色');
    return changes;
  }
  function flipSide(pos){
    const map={left:'right',right:'left',frontLeft:'frontRight',frontRight:'frontLeft',backLeft:'backRight',backRight:'backLeft'};
    return map[pos]||'right';
  }
  function buildTargetedPatch(plan,needs,base,focus=''){
    const patch={};
    let groups=structuredClone(needs.items||[]);
    let touched=false;
    const findGroupById=id=>{
      const it=plan.items.find(x=>x.id===id);
      if(!it||!it.customGroup)return null;
      return groups.find(g=>g.name===it.customGroup&&g.x==null);
    };
    const stage=plan.items.find(i=>i.kind==='stage');
    // 1. 清理主通道阻挡物
    let alt=0;
    for(const id of base.aisleBlockers||[]){
      const g=findGroupById(id);if(!g||['weddingArch','runway'].includes(g.kind))continue;
      g.position=g.count>=2?'sides':(alt++%2?'right':'left');touched=true;
    }
    // 2. 清除主视线遮挡物
    for(const id of base.blockers||[]){
      const g=findGroupById(id);if(!g)continue;
      if(g.kind==='screen'&&stage&&needs.led&&/主屏|主\s*LED/.test(g.name)){g.count=0;touched=true;continue}
      if(['weddingArch','runway'].includes(g.kind))continue;
      g.position=g.count>=2?'sides':(g.position==='backLeft'?'backRight':g.position==='right'?'left':'backLeft');touched=true;
    }
    // 3. 修复同组排列游离件
    for(const id of base.outliers||[]){
      const g=findGroupById(id);if(!g)continue;
      if(g.count>=2){
        g.position=!stage&&['cylinder','desk','display'].includes(g.kind)?'around':'sides';
        touched=true;
      }
    }
    // 4. 修复装饰物偏离边线与焦点
    for(const id of base.strayDecor||[]){
      const g=findGroupById(id);if(!g)continue;
      if(!stage&&['cylinder','desk','display'].includes(g.kind)&&/圆几|交流|洽谈|茶几|沙发|休息/.test(g.name)){
        g.position='around';touched=true;
      }else if(g.count>=2){
        g.position='sides';touched=true;
      }else{
        g.position=base.signedOffset>0?'left':'right';touched=true;
      }
    }
    // 5. 校正视觉重心偏移
    if(base.offset>.08){
      const heavySide=base.signedOffset>0?'right':'left';
      const cand=groups.filter(g=>g.x==null&&!['weddingArch','runway'].includes(g.kind)&&g.count>0).sort((a,b)=>b.w*b.d*b.count-a.w*a.d*a.count);
      const multi=cand.find(g=>g.count>=2&&g.position!=='sides');
      if(multi){multi.position='sides';touched=true}
      else{
        const single=cand.find(g=>new RegExp(heavySide,'i').test(g.position||''))||cand[0];
        if(single){single.position=flipSide(single.position||heavySide);touched=true}
      }
    }
    // 6. 容量不足或纵深偏缩自动修正
    if(base.capacity<needs.guests&&['classroom','theater','team'].includes(needs.seating)){
      patch.spread='full';
      patch.fillRatio=0.98;
      if(needs.seating==='classroom'){patch.rowPitch=1.24;patch.colPitch=0.78;}
      touched=true;
    }else if((base.issues||[]).some(s=>/纵深分布/.test(s))){
      patch.spread='full';
      patch.fillRatio=0.88;
      if(needs.seating==='banquet'){patch.arrangement='spacious';delete patch.rowPitch;}
      touched=true;
    }
    // 7. 清理左前角/同角堆积（签到机、充电站、沙发分散到侧墙与入口两侧）
    const cornerGroups=groups.filter(g=>g.x==null&&['registrationKiosk','chargingStation','sofa','coffeeTable'].includes(g.kind)&&['front','frontLeft','frontRight','center'].includes(g.position||'center'));
    for(const g of cornerGroups){
      g.position=g.count>=2?'sides':(g.kind==='registrationKiosk'?'backLeft':'right');
      touched=true;
    }
    // 8. 补齐用户需求中漏传或未落地的设施（通用 30 模型兜底，靠墙对称分布）
    if(focus&&EL.extractRequestedItems){
      const toAdd=[];
      for(const req of EL.extractRequestedItems(focus)){
        const have=plan.items.filter(it=>!it.hidden&&(it.kind===req.kind||it.customGroup===req.name||(req.kind==='coffeeTable'&&it.kind==='cylinder'&&/圆几|茶几/.test(it.name||''))||(req.kind==='photoBooth'&&it.kind==='photowall'))).length;
        if(have<req.count)toAdd.push(req);
      }
      if(toAdd.length){
        try{groups=Scenes.groups(toAdd,groups);touched=true;}catch{}
      }
    }
    for(const miss of base.missing||[]){
      if(miss==='签到台'){patch.signinSide=needs.signinSide==='left'?'right':'left';touched=true;continue}
      const g=groups.find(x=>x.name===miss&&x.x==null);
      if(g){
        if(['left','right'].includes(g.position)&&g.w>g.d){[g.w,g.d]=[g.d,g.w]}
        else g.position=g.position==='left'?'right':'left';
        touched=true;
      }
    }
    const kept=groups.filter(g=>g.count!==0);
    if(touched)patch.items=kept;
    return touched?patch:null;
  }
  function improve(update,advice,prices,settings,focus){
    const {plan,needs,venue}=update,base=inspect(plan,update.quote,{brief:focus});
    const candidates=[];
    const posEnum=Scenes.itemSchema.items.properties.position.enum;
    function candidate(patch,fromAdvice=false){
      if(!patch||!Object.keys(patch).length)return;
      const n={...needs,...patch};let p;
      try{p=EL.layout(venue,n)}catch{return}
      const changes=diff(plan,p);if(!changes.length)return;
      const quote=EL.quote(p,prices,settings),audit=inspect(p,quote,{brief:focus});
      const newCritical=audit.critical.some(k=>!base.critical.includes(k));
      const fixingCapacity=base.capacity<n.guests&&audit.capacity>base.capacity;
      const addingRequested=fromAdvice&&(n.items||[]).length>(needs.items||[]).length;
      if(newCritical||audit.capacity<Math.min(base.capacity,n.guests)||audit.blocked>base.blocked||(!fixingCapacity&&!addingRequested&&quote.overBudget&&quote.total>base.quote))return;
      const improved=audit.issues.length<base.issues.length||audit.capacity>base.capacity||audit.score<base.score;
      const visualPolish=fromAdvice&&base.issues.length===0&&audit.issues.length===0&&audit.critical.length===0&&(addingRequested||audit.score<=base.score+5);
      if(!improved&&!visualPolish)return;
      candidates.push({audit,changes,fromAdvice,update:{...update,plan:p,needs:n,quote}});
    }
    const patch={};
    if(Number.isFinite(advice.aisle)&&advice.aisle>=1.5&&advice.aisle<=4&&!/通道.{0,5}\d/.test(focus))patch.aisle=advice.aisle;
    if(Number.isFinite(advice.rowPitch)&&advice.rowPitch>=1.2&&advice.rowPitch<=6.8)patch.rowPitch=advice.rowPitch;
    if(Number.isFinite(advice.colPitch)&&advice.colPitch>=0.75&&advice.colPitch<=5.5)patch.colPitch=advice.colPitch;
    if(Number.isFinite(advice.stageW)&&advice.stageW>=2&&advice.stageW<=Math.min(40,venue.W*.6))patch.stageW=advice.stageW;
    if(Number.isFinite(advice.stageD)&&advice.stageD>=1&&advice.stageD<=15)patch.stageD=advice.stageD;
    if(Number.isFinite(advice.stageMove)&&Math.abs(advice.stageMove)<=10)patch.stageShift=EL.r2(Math.max(0,(needs.stageShift||0)+advice.stageMove));
    if(['balanced','compact','spacious'].includes(advice.arrangement))patch.arrangement=advice.arrangement;
    if(['compact','balanced','spacious','full'].includes(advice.spread))patch.spread=advice.spread;
    if(Number.isFinite(advice.fillRatio)&&advice.fillRatio>=0.4&&advice.fillRatio<=1)patch.fillRatio=advice.fillRatio;
    let groups=structuredClone(needs.items||[]);
    let moved=false;
    if(Array.isArray(advice.add_items)&&advice.add_items.length){
      try{groups=Scenes.groups(advice.add_items,groups);moved=true;}catch{/* Ignore invalid generated items without breaking review. */}
    }
    const pointMoves=structuredClone(needs.pointMoves||{});
    for(const move of advice.moves||[]){
      const i=plan.items.find(it=>it.id===move.id);if(!i)continue;
      const g=groups.find(a=>a.name===i.customGroup);
      if(g&&g.x==null&&!['weddingArch','runway'].includes(g.kind)&&!(g.kind==='partition'&&/后墙|背板|主墙/.test(g.name))){
        if(move.action==='remove'){g.count=0;moved=true}
        else if(posEnum.includes(move.position)){g.position=move.position;moved=true}
      }else if(i.kind==='signin'&&!needs.signinSide&&move.position){
        patch.signinSide=/left/i.test(move.position)?'left':'right';moved=true;
      }else if(['console','tea','photowall','rollup','guide','tent','desk'].includes(i.kind)){
        if(move.action==='remove'){pointMoves[i.id]={remove:true};moved=true;}
        else if(Number.isFinite(move.x)&&Number.isFinite(move.y)){pointMoves[i.id]={x:EL.r2(move.x),y:EL.r2(move.y)};moved=true;}
        else if(posEnum.includes(move.position)){pointMoves[i.id]={position:move.position};moved=true;}
      }
    }
    if(Object.keys(pointMoves).length)patch.pointMoves=pointMoves;
    if(advice.prototype?.parts?.length){
      const g=groups.find(a=>a.name===advice.prototype.name);
      if(g&&['box','sphere','plane','display','cylinder'].includes(g.kind)){
        try{g.parts=Scenes.groups([{...g,parts:advice.prototype.parts}])[0].parts;moved=true}catch{/* Reject malformed geometry without losing the current draft. */}
      }
    }
    if(/^#[a-f0-9]{6}$/i.test(advice.accent))for(const g of groups)if(!g.color)g.color=advice.accent;
    if(groups.length)patch.items=groups.filter(g=>g.count!==0);
    const hasAction=moved||advice.stageW!=null||advice.stageD!=null||advice.stageMove!=null||advice.rowPitch!=null||advice.colPitch!=null||advice.aisle!=null||advice.spread!=null||advice.fillRatio!=null;
    candidate(patch,hasAction);
    const targeted=buildTargetedPatch(plan,needs,base,focus);
    if(targeted){
      candidate(targeted,false);
      // 合并模型视觉建议与程序针对性修复
      const merged={...patch,...targeted};
      if(patch.items&&targeted.items){
        const byName=new Map(patch.items.map(g=>[g.name,structuredClone(g)]));
        for(const tg of targeted.items)byName.set(tg.name,structuredClone(tg));
        merged.items=[...byName.values()];
      }
      candidate(merged,true);
    }
    for(const arrangement of ['balanced','spacious','compact']){
      if(arrangement!==needs.arrangement){
        candidate({...patch,arrangement},moved);
        if(targeted)candidate({...targeted,arrangement},false);
      }
    }
    candidates.sort((a,b)=>a.audit.issues.length-b.audit.issues.length||a.audit.score-b.audit.score);
    return candidates[0]||{update,audit:base,changes:[]};
  }
  // 提取视觉审查文字/数组中指出的未解决布局缺陷，杜绝「文字里写了挤/空/缺/偏却仍判 0 待改进通过」
  function extractVisualDefects(advice){
    if(!advice)return [];
    const out=[];
    if(Array.isArray(advice.visualIssues)){
      for(const s of advice.visualIssues){
        const t=String(s||'').trim();
        if(t&&!/^(无|无明显|暂无|通过|已达标)/.test(t))out.push(t);
      }
    }
    const obs=String(advice.observation||'').trim();
    if(!out.length&&obs&&!/模型审查暂不可用/.test(obs)){
      const cleaned=obs.replace(/(无|未见|未发现|0\s*处?|零|均无|并无|没有|已消除|已解决|已修复|不挡|未遮挡|无明显)(遮挡|缺失|空地|留空|游离|挤|偏|堆积|压通道|不对称|失衡|缺陷|问题)/g,'');
      const m=cleaned.match(/(?:挤在[^，。；]*|扎堆[^，。；]*|大片空地|大片留空|纵深空旷|空旷[^，。；]*|未铺满[^，。；]*|偏缩[^，。；]*|缺失[^，。；]*|不见[^，。；]*|遮挡[^，。；]*|挡住[^，。；]*|游离[^，。；]*|散落[^，。；]*|不对称|重心失衡|偏窄|偏小|堆积[^，。；]*)/g);
      if(m)out.push(...[...new Set(m)].slice(0,4));
    }
    return out;
  }
  return {inspect,diff,improve,buildTargetedPatch,extractVisualDefects};
});
