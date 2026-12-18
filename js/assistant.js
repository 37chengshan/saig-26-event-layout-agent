/* Only this allowlist can alter a plan. Monetary calculations stay in engine-core. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./engine-core.js'));
  else root.Planner=factory(root.EL);
})(typeof self!=='undefined'?self:this,function(EL){
  const limits={guests:[1,2000],addSeats:[-500,500],budget:[0,100000000],stageW:[2,40],stageD:[1,20],stageMove:[-20,20],booths:[0,80],desks:[0,50],rollups:[0,80],aisle:[1.2,5],days:[1,30],fillRatio:[0.35,1],rowPitch:[0.8,6],colPitch:[0.5,6]};
  const choices={theme:Object.keys(EL.THEMES),seating:['team','theater','standing','banquet','classroom'],spread:['compact','balanced','spacious','full'],signinSide:['left','right'],venue:['saig','street','hack']};
  const flags=['signin','led','av','flowers','tea','carpet','photoWall','stage','arch','lectern'];
  const properties={title:{type:'string',maxLength:48},date:{type:'string',format:'date'}};
  for(const [key,[minimum,maximum]] of Object.entries(limits))properties[key]={type:['guests','addSeats','days','booths','rollups'].includes(key)?'integer':'number',minimum,maximum};
  for(const [key,values] of Object.entries(choices))properties[key]={type:'string',enum:values};
  for(const key of flags)properties[key]={type:'boolean'};
  const tool={type:'function',function:{name:'edit_event',description:'修改活动；只填用户明确要求的字段。addSeats 为增量，guests 为总人数；stageMove 为移动米数，往后/远离屏幕为正；budget 为元。',parameters:{type:'object',properties,additionalProperties:false}}};
  const scenes=typeof module==='object'&&module.exports?require('./scenes.js'):window.Scenes;
  properties.room=scenes.roomSchema;properties.items=scenes.itemSchema;
  function validate(p){
    if(!p||typeof p!=='object'||Array.isArray(p)||!Object.keys(p).length)throw Error('请说出要改的人数、舞台、预算或签到位置。');
    for(const [k,v] of Object.entries(p)){
      const t=properties[k];
      if(k==='items'){scenes.groups(v);continue}
      if(k==='room'){if(!v||typeof v!=='object'||Array.isArray(v))throw Error('请核对场地尺寸。');continue}
      if(!Object.hasOwn(properties,k)||(t.type==='integer'?!Number.isInteger(v):typeof v!==t.type)||t.enum&&!t.enum.includes(v)||limits[k]&&(!Number.isFinite(v)||v<t.minimum||v>t.maximum)||k==='title'&&(!v.trim()||v.length>48))throw Error('请检查输入的项目或数值范围。');
    }
    if(p.guests!=null&&p.addSeats!=null)throw Error('请分别指定总人数或增减座位。');
    return p;
  }
  function apply(state,patch){
    validate(patch);
    const {venue,addSeats,stageMove,room,items,...fields}=patch;
    const key=room?'blank':venue||state.venueKey;
    const v=room?scenes.room(room,state.venue):EL.deep(venue?EL.VENUES[key]:state.venue);
    const n={...(venue?EL.parseNeedsText(EL.SAMPLE_NEEDS[key]):state.needs),...fields};
    if(items)n.items=scenes.groups(items,n.items);
    if(addSeats!=null)n.guests=(n.guests||0)+addSeats;
    if(patch.signinSide)n.signin=true;
    if(stageMove!=null)n.stageShift=EL.r2((n.stageShift||0)+stageMove);
    if(n.guests<1||n.guests>2000||n.stageShift<0||n.stageShift>v.D-6)throw Error('调整后超出场地范围，请减少人数或移动距离。');
    const plan=EL.layout(v,n),stage=plan.items.find(i=>i.kind==='stage'),sign=plan.items.find(i=>i.kind==='signin');
    if(stageMove!=null&&!stage)throw Error('未设置舞台，请先添加舞台。');
    if(patch.signinSide&&!sign)throw Error('入口这一侧没有空位，请调整入口或点位。');
    const quote=EL.quote(plan,state.prices,state.settings);
    const changes=[];
    if(room)changes.push(`场地 ${v.W} × ${v.D} 米`);
    if(items)changes.push('已更新定制物件');
    if(venue)changes.push(v.name);
    if(patch.guests||addSeats!=null)changes.push(plan.needs.seating==='standing'?`预计 ${n.guests} 人`:`需求 ${n.guests} 席，实排 ${plan.seats} 席`);
    if(stageMove!=null)changes.push(`舞台向${stageMove>0?'后':'前'}移 ${Math.abs(stageMove)} m`);
    if(patch.stageW||patch.stageD)changes.push(stage?`舞台 ${stage.w}×${stage.d} m`:'未设舞台');
    if(patch.budget!=null)changes.push(`预算 ¥${EL.fmtMoney(n.budget*100)}${quote.overBudget?'，仍超预算':''}`);
    if(patch.signinSide)changes.push(`签到台在入口${patch.signinSide==='left'?'左':'右'}侧`);
    if(patch.theme)changes.push(EL.THEMES[n.theme].name);
    if(patch.seating)changes.push(({team:'6人分组协作桌',classroom:'课桌式',theater:'剧院式',banquet:'宴会圆桌',standing:'站立式'})[n.seating]||n.seating);
    if(patch.spread==='full'||patch.fillRatio>=0.8)changes.push('按场地均匀铺排');
    if(patch.booths!=null)changes.push(`摊位 ${plan.items.filter(p=>p.kind==='tent').length} 组`);
    const diff=quote.total-(state.quote?.total||0);
    return {plan,quote,venue:v,venueKey:key,needs:n,reply:`${changes.join('，')||'已更新布置'}。含税 ¥${EL.fmtMoney(quote.total)}${state.quote?`，${diff===0?'报价不变':(diff>0?'增加':'减少')+' ¥'+EL.fmtMoney(Math.abs(diff))}`:''}。`};
  }
  return {tool,validate,apply};
});
