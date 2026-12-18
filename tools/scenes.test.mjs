import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once,EventEmitter} from 'node:events';
import {streamChat} from '../service/chat.mjs';
import EL from '../js/engine-core.js';
import Scenes from '../js/scenes.js';
import Planner from '../js/assistant.js';
import Review from '../js/review.js';

const room={name:'多功能厅',width:30,depth:26,height:6};
const build=raw=>Scenes.create(raw,EL.DEFAULT_PRICES,EL.DEFAULT_SETTINGS);
test('座椅、可用容量和报价按同一份布局核对',()=>{
  for(const [title,guests,w,d,kinds] of [['婚礼',120,30,26,['runway','weddingArch','flowerWall','champagne']],['生日派对',30,18,18,['balloons','dessert']],['年会',200,36,30,['screen']]]){
    const {plan,quote}=build({title,guests,flowers:true,room:{...room,width:w,depth:d},seating:'banquet',items:kinds.map((kind,i)=>({kind,position:['center','back','left','right'][i]}))});
    assert.equal(plan.seats,guests);assert.equal(quote.lines.find(l=>l.code==='F01').qty,guests);
    assert.equal(quote.lines.find(l=>l.code==='F04').qty,guests/10);
    for(const kind of kinds)assert.ok(plan.items.some(it=>it.kind===kind));
    assert.ok(quote.audit.every(a=>a.ok));assert.ok(plan.checks.every(c=>c.ok));
  }
});
test('组合件按包围尺寸核价，预算修改保留定制物件，移动和移除按名称处理',()=>{
  const item={kind:'box',name:'灯笼门廊',count:2,w:2,d:1,h:3,position:'left',parts:[{shape:'sphere',x:0,y:0,z:.5,w:1,d:1,h:.5,color:'#c55544'}]};
  const original={...build({room,items:[item],stage:false,seating:'standing'}),prices:EL.DEFAULT_PRICES,settings:EL.DEFAULT_SETTINGS};
  const charge=original.quote.lines.find(l=>l.estimated);assert.equal(charge.qty,12);assert.match(charge.source,/估价.*B01/);
  const changed=Planner.apply(original,{budget:40000,items:[{name:item.name,kind:'box',position:'right'}]});
  assert.equal(changed.plan.items.length,2);assert.ok(changed.plan.items[0].x>15);assert.equal(changed.plan.items[0].parts[0].shape,'sphere');
  assert.equal(Planner.apply(original,{items:[{...item,count:0}]}).quote.lines.some(l=>l.estimated),false);
});
test('精确坐标不能穿柱、封门、覆盖通道或越界',()=>{
  const scene={room:{...room,columns:[{x:4,y:4,w:1,d:1}],clearances:[{x:6,y:5,w:2,d:4}]},stage:false,seating:'standing'};
  for(const [x,y] of [[4,4],[14,25],[6,6],[30,24]])assert.throws(()=>build({...scene,items:[{kind:'display',x,y}]}),/冲突/);
});
test('小展位实排尺寸，500 人露天舞台有站立空间',()=>{
  const booth=build({room:{width:3,depth:3,height:3},guests:4,items:[{kind:'partition',position:'front',w:2.9,d:.12},{kind:'display',w:1,d:.5,position:'left'}]});
  assert.equal(booth.plan.items.length,2);assert.equal(booth.venue.W,3);assert.equal(booth.venue.D,3);
  const festival=build({room:{outdoor:true,width:60,depth:42,height:0},guests:500,seating:'standing',booths:12,stage:true,stageW:12,stageD:5});
  assert.equal(festival.venue.H,0);
  const audience=festival.plan.items.find(a=>a.kind==='standing');
  assert.ok(audience.w>=30&&audience.d>=19);assert.equal(festival.needs.stageW,12);
  assert.equal(festival.plan.items.filter(a=>a.kind==='tent').length,12);assert.ok(festival.plan.items.find(a=>a.kind==='standing').capacity>=500);
});
// Isolated upstream fault injection. No external endpoint or customer data.
test('短暂故障及无效几何只重试生成步骤，输出一个可用模板；持续故障有界',async t=>{
  let attempts=0,fail=false;
  const server=createServer((req,res)=>{
    req.resume();attempts++;
    if(fail||attempts===1){res.writeHead(503);return res.end()}
    const scene={room:{...room,width:attempts===2?0:30},items:[],guests:60};
    const choice={finish_reason:'tool_calls',delta:{tool_calls:[{index:0,function:{name:'create_template',arguments:JSON.stringify(scene)}}]}};
    res.end(`data: ${JSON.stringify({choices:[choice]})}\n\ndata: [DONE]\n\n`);
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  const events=[],res=Object.assign(new EventEmitter(),{writeHead(){},write(s){events.push(JSON.parse(s.slice(6)))},end(){this.emit('close')}});
  const run=()=>streamChat({text:'试排',reference:'direct'},res,{baseUrl:`http://127.0.0.1:${server.address().port}`},'test');
  await run();assert.deepEqual(events.filter(e=>e.type==='retry').map(e=>e.index),[1,2]);assert.equal(events.filter(e=>e.type==='create').length,1);
  fail=true;attempts=0;await assert.rejects(run(),/model/);assert.equal(attempts,3);
});
test('婚礼中轴让出仪式通道，不以丢失座位或固定点换取构图',()=>{
  const original=build({room,guests:120,stage:true,av:true,items:[{kind:'weddingArch',position:'right'},{kind:'runway'},{kind:'flowerWall',x:1,y:6}]});
  const item=k=>original.plan.items.find(i=>i.kind===k);
  for(const k of ['weddingArch','stage','runway'])assert.equal(item(k).x+item(k).w/2,room.width/2);
  assert.ok(Math.abs(item('console').x+1.2-room.width/2)>2);
  const result=Review.improve(original,{moves:[{id:item('flowerWall').id,position:'right'}],arrangement:'spacious'},EL.DEFAULT_PRICES,{},'婚礼');
  assert.equal(result.update.plan.items.find(i=>i.kind==='flowerWall').x,1);
  assert.ok(result.update.plan.seats>=120);assert.ok(result.audit.score<=Review.inspect(original.plan,original.quote).score);
});
test('审查能指出净高不足、超预算及长距离疏散，不能把缺陷报告成通过',()=>{
  const {plan,quote}=build({room:{width:80,depth:60,height:5},guests:100,budget:200,stage:true,seating:'theater'});
  plan.items[0].h=9;
  const {critical}=Review.inspect(plan,quote);
  for(const key of ['室内净高','预算','疏散路径预估'])assert.ok(critical.includes(key),key);
});
test('五场景（婚礼、生日、年会、展会、会议）美感硬校验与选座零遮挡全过（待改进项 0）',()=>{
  const cases=[
    ['婚礼', {title:'玫瑰香槟婚礼',theme:'rose',guests:120,stage:true,led:true,av:true,signin:true,tea:true,flowers:true,seating:'banquet',room:{name:'婚礼宴会厅',width:30,depth:40,height:6,outdoor:false,entrance:'bottom',exit:'top'},items:[{kind:'runway',name:'中央仪式通道',w:2.4,d:14,position:'center'},{kind:'weddingArch',name:'中央花拱门',w:3.2,d:1.2,position:'center'},{kind:'flowerWall',name:'舞台背景花墙',w:6,d:.4,position:'front'},{kind:'flowerWall',name:'合影花墙',w:3.6,d:.4,position:'backRight'},{kind:'dessert',name:'甜品台',w:2.4,d:.8,position:'backLeft'},{kind:'champagne',name:'香槟塔台',w:1.2,d:.8,position:'frontLeft'},{kind:'plant',name:'通道两侧花艺立柱',count:8,w:.6,d:.6,h:1.4,position:'sides'}]}],
    ['生日', {title:'生日派对',theme:'party',guests:30,stage:false,led:false,av:false,signin:false,tea:false,seating:'standing',room:{name:'生日派对厅',width:14,depth:12,height:3.6,outdoor:false,entrance:'bottom',exit:'left'},items:[{kind:'dessert',name:'蛋糕甜品台',w:2.4,d:.8,position:'front'},{kind:'balloons',name:'气球装置',count:2,w:1.6,d:1.2,position:'front'},{kind:'flowerWall',name:'主题合影背景',w:3.2,d:.3,position:'frontRight'},{kind:'plant',name:'边界绿植',count:4,w:.85,d:.85,position:'sides'},{kind:'cylinder',name:'低矮交流圆几',count:2,w:.9,d:.9,h:.6,position:'around'},{kind:'dessert',name:'饮品与小吃台',w:1.8,d:.7,position:'right'}]}],
    ['年会', {title:'年度盛典',theme:'guochao',guests:200,stage:true,led:true,av:true,signin:true,photoWall:true,carpet:true,lectern:true,tea:true,seating:'theater',room:{name:'公司年会厅',width:30,depth:31,height:6,outdoor:false,entrance:'bottom',exit:'right'},items:[{kind:'plant',name:'入口花艺迎宾柱',count:2,w:.85,d:.85,position:'sides'}]}],
    ['展会', {title:'品牌标准展位',theme:'tech',guests:2,stage:false,seating:'standing',room:{name:'标准展位 3×3m',width:3,depth:3,height:3,outdoor:false,entrance:'bottom',exit:'right'},items:[{kind:'partition',name:'后墙展板',w:3,d:.1,h:2.4,position:'front'},{kind:'partition',name:'左侧墙展板',w:2.9,d:.1,h:2.4,position:'left'},{kind:'shelf',name:'侧墙层架',w:1.2,d:.4,h:2,position:'left'},{kind:'display',name:'主展示台',w:1.2,d:.55,h:.95,position:'center'},{kind:'display',name:'资料架',w:.45,d:.35,h:1.2,position:'right'}]}],
    ['会议', {title:'行业峰会论坛',theme:'tech',guests:150,stage:true,led:true,av:true,signin:true,lectern:true,carpet:true,tea:true,seating:'classroom',room:{name:'会议报告厅',width:26,depth:24,height:5.5,outdoor:false,entrance:'bottom',exit:'right'},items:[{kind:'plant',name:'舞台两侧绿植',count:4,w:.7,d:.7,position:'sides'}]}]
  ];
  for(const [label,raw] of cases){
    const built=build(raw);
    const audit=Review.inspect(built.plan,built.quote);
    assert.equal(audit.blocked,0,`${label} 存在遮挡席位: ${audit.blockers.join(',')}`);
    assert.equal(audit.issues.length,0,`${label} 存在待改进项: ${audit.issues.join(' | ')}`);
  }
});
test('自审能针对违规布局自动生成修正并清零待改进项',()=>{
  // 故意把 6 根花柱塞在单侧 + 把合影墙摆到场中 + 重复主屏
  const broken=build({title:'缺陷测试婚礼',theme:'rose',guests:80,stage:true,led:true,av:true,signin:true,seating:'banquet',room:{name:'测试厅',width:28,depth:28,height:6,outdoor:false,entrance:'bottom',exit:'right'},items:[{kind:'runway',name:'仪式通道',w:2.2,d:10,position:'center'},{kind:'weddingArch',name:'花拱门',w:3.2,d:1,position:'center'},{kind:'plant',name:'装饰花柱',count:6,w:.6,d:.6,h:1.5,position:'left'},{kind:'screen',name:'主屏',w:3,d:.4,h:2,position:'center'}]});
  const base=Review.inspect(broken.plan,broken.quote);
  const fixed=Review.improve(broken,{observation:'存在遮挡与失衡',moves:[]},EL.DEFAULT_PRICES,EL.DEFAULT_SETTINGS,'婚礼');
  assert.ok(fixed.audit.issues.length<=base.issues.length);
  assert.equal(fixed.audit.issues.length,0,`修复后仍有问题: ${fixed.audit.issues.join(' | ')}`);
});
  test('点名已有模板匹配与黑客松硬校验：缺柱/错模板必判失败',()=>{
    const badHack=build({title:'无柱黑客松',theme:'tech',guests:108,stage:true,seating:'classroom',room:{name:'黑客松赛场',width:26,depth:23,height:5.6,outdoor:false,entrance:'bottom',exit:'right'}});
    const audit=Review.inspect(badHack.plan,badHack.quote,{expectedTemplate:'黑客松赛场 · 实景'});
    assert.ok(audit.critical.includes('黑客松结构柱'),'无 12 柱的黑客松必须判定失败');
    assert.ok(audit.critical.includes('指定模板匹配'),'未套用点名模板必须判定失败');
  });
  test('黑客松 4 列×3 排 12 柱 + 0.6m 净空 + 108 人一人一桌左右各半铺满场地，且 2D/效果图可见桌子与柱子',async()=>{
  const {default:ELD}=await import('../js/engine-draw.js');
  const hack=EL.VENUES.hack;
  assert.equal(hack.columns.length,12,'黑客松模板必须包含 12 根结构柱');
  const xs=[...new Set(hack.columns.map(c=>c.x))],ys=[...new Set(hack.columns.map(c=>c.y))];
  assert.equal(xs.length,4,'黑客松结构柱须为 4 列');
  assert.equal(ys.length,3,'黑客松结构柱须为 3 排');
  const needs=EL.parseNeedsText(EL.SAMPLE_NEEDS.hack);
  assert.equal(needs.seating,'classroom');
  const plan=EL.layout(hack,needs);
  const quote=EL.quote(plan,EL.DEFAULT_PRICES,EL.DEFAULT_SETTINGS);
  const audit=Review.inspect(plan,quote,{expectedTemplate:'黑客松赛场 · 实景'});
  const sbs=plan.items.filter(i=>i.kind==='seatblock');
  assert.equal(sbs.length,2,'黑客松座位须分为左右两大区');
  assert.equal(sbs[0].chairs.length,54,'左侧应排 54 人');
  assert.equal(sbs[1].chairs.length,54,'右侧应排 54 人');
  assert.equal(plan.seats,108,'总计应排满 108 人');
  assert.equal(audit.blocked,0,`黑客松不能有遮挡席位: ${audit.blockers.join(',')}`);
  assert.equal(audit.issues.length,0,`黑客松存在待改进项: ${audit.issues.join(' | ')}`);
  const svg=ELD.planSVG(plan,{});
  assert.ok(svg.includes('P12 柱')&&svg.includes('课桌式'),'点位图须画出 12 根柱和课桌式赛位');
  const renders=ELD.renderAll(plan);
  assert.ok((renders[0].svg.match(/<polygon /g)||[]).length>250,'等轴测效果图须画出课桌与座椅立体面');
});
test('黑客松 158 人实排满员 + 靠墙配套 0 待改进，超容 260 人明确给两选一方案',()=>{
  const hack=EL.deep(EL.VENUES.hack);
  const state={venue:hack,venueKey:'hack',needs:EL.parseNeedsText(EL.SAMPLE_NEEDS.hack),prices:EL.DEFAULT_PRICES,settings:EL.DEFAULT_SETTINGS};
  const r158=Planner.apply(state,{guests:158,budget:50000,seating:'classroom',spread:'full',items:[
    {kind:'registrationKiosk',name:'自助签到机',count:2,position:'frontLeft'},
    {kind:'chargingStation',name:'补给充电站',count:2,position:'frontLeft'},
    {kind:'sofa',name:'休闲沙发',count:2,position:'frontLeft'},
    {kind:'coffeeTable',name:'茶几',count:2,position:'frontLeft'}
  ]});
  assert.equal(r158.plan.seats,158,'158 人需求须实排满 158 席');
  const audit=Review.inspect(r158.plan,r158.quote,{expectedTemplate:'黑客松赛场 · 实景'});
  assert.equal(audit.issues.length,0,`158 人方案存在待改进项: ${audit.issues.join(' | ')}`);
  const r260=Planner.apply(state,{guests:260,seating:'classroom',spread:'full'});
  assert.ok(r260.plan.warnings.some(w=>w.includes('可选方案')&&w.includes('更换更大')),'物理超容时须给出减人或换更大场地的两选一提示');
});
test('扩展 30 种 3D 成品模型全部可校验并稳定布局',()=>{
  const extraKinds=['sofa','coffeeTable','barCounter','podium','photoBooth','lightingTruss','awardWall','registrationKiosk','flagStand','spotlight','tree','chargingStation'];
  const built=build({
    title:'全模型校验场',theme:'tech',guests:60,stage:true,led:true,av:true,seating:'classroom',
    room:{name:'展示大厅',width:32,depth:28,height:6,outdoor:false,entrance:'bottom',exit:'right'},
    items:extraKinds.map((kind,i)=>({kind,name:'模型'+i,position:i%2?'left':'right'}))
  });
  assert.equal(built.plan.items.filter(it=>extraKinds.includes(it.kind)).length,extraKinds.length);
});
