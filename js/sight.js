/* Sight lines in plan coordinates (metres); shared by the viewport and exported proposal. */
(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Sight = factory();
})(typeof self !== 'undefined' ? self : this, function() {
  'use strict';
  const eye = 1.2, deg = 180 / Math.PI;
  const colors = { 好: '#16b599', 一般: '#efb338', 被遮挡: '#dd5141' };
  // Slab test on a finite segment: a prop behind the viewer/screen must not count.
  function intersects(a, b, box) {
    let near = 0, far = 1;
    for (let i = 0; i < 3; i++) {
      const d = b[i] - a[i], lo = box[i], hi = box[i+3];
      if (Math.abs(d) < 1e-9) { if (a[i] < lo || a[i] > hi) return false; continue; }
      const t = (lo-a[i])/d, u = (hi-a[i])/d;
      near = Math.max(near, Math.min(t,u)); far = Math.min(far, Math.max(t,u));
      if (near > far) return false;
    }
    return true;
  }
  function obstacles(plan) {
    const result = [];
    function add(id, p, w=p.w, d=p.d, z=p.z||0, h=p.h) {
      const x=p.x+(p.w-w)/2, y=p.y+(p.d-d)/2;
      result.push({id, box:[x,y,z,x+w,y+d,z+h]});
    }
    (plan.venue.columns||[]).forEach((p,i)=>add('P'+String(i+1).padStart(2,'0'),p,p.w,p.d,0,p.h||plan.venue.H||4));
    for (const p of plan.items) {
      if (p.hidden) continue;
      if (p.kind==='speaker') {
        add(p.id,p,.45,.4,(p.z||0)+p.h-.8,.8);
        add(p.id,p,.06,.06,p.z||0,p.h-.8);
      } else if (p.kind==='truss') add(p.id,p,.3,.3);
      else if(p.kind==='weddingArch'){
        for(const x of [p.x,p.x+p.w-.14])add(p.id,{...p,x,w:.14});
        add(p.id,p,p.w,p.d,p.h-.28,.28);
      }else if (p.customGroup||['rollup','guide','photowall','kvpanel','lectern','console','desk','signin','tea'].includes(p.kind)) add(p.id,p);
    }
    return result;
  }
  function analyze(plan) {
    const items = plan.items.filter(i=>!i.hidden), v = plan.venue;
    const screen = items.find(i=>i.kind==='led') || (v.fixed||[]).find(i=>i.kind==='fixedLed') || items.find(i=>i.kind==='backdrop');
    const seats = [], blocks = new Map();
    for (const p of items) {
      const entries=[];
      if (p.kind==='seatblock') (p.chairs||[]).forEach(c=>entries.push({x:c.x+c.w/2,y:c.y+c.d/2,row:c.row}));
      if (p.kind==='tableblock') (p.tables||[]).forEach((t,j)=>{
        for(let i=0;i<10;i++) entries.push({x:t.x+t.w/2+1.25*Math.cos(i*Math.PI/5),y:t.y+t.d/2+1.25*Math.sin(i*Math.PI/5),row:j+1,table:true});
      });
      if (p.kind==='teamblock') (p.teams||[]).forEach((t,j)=>{
        (t.seats||[]).forEach(c=>entries.push({x:c.x+c.w/2,y:c.y+c.d/2,row:j+1,table:true}));
      });
      if (!entries.length) continue;
      blocks.set(p.id,entries);
      entries.forEach((s,i)=>{s.block=p.id;s.index=i;seats.push(s);});
    }
    const summary={seats,blocks,blocked:[],screen,eye};
    if (!seats.length || !screen) return summary;
    const cx=screen.x+screen.w/2, cy=screen.y+screen.d+(screen.kind==='led'?screen.d/2+.05:screen.kind==='fixedLed'?.05:0), cz=(screen.z||0)+screen.h/2;
    summary.target=[cx,cy,cz];
    const rays=[];
    for(let i=-4;i<=4;i++) for(let j=-2;j<=2;j++) rays.push([cx+i*screen.w*.12,cy,cz+j*screen.h*.23]);
    const objects=obstacles(plan), numbers=new Map();
    for (const s of seats.slice().sort((a,b)=>a.row-b.row||a.x-b.x)) {
      s.num=(numbers.get(s.row)||0)+1;numbers.set(s.row,s.num);
      s.label=`${s.row}${s.table?' 桌':' 排'} ${s.num} 座`;
      const dx=cx-s.x, dy=Math.abs(cy-s.y), dist=Math.hypot(dx,dy);
      s.distance=dist;
      s.horizontal=(Math.atan2(dx+screen.w/2,dy)-Math.atan2(dx-screen.w/2,dy))*deg;
      s.elevation=Math.atan2(cz-eye,dist)*deg;
      s.offAxis=Math.atan2(Math.abs(dx),dy)*deg;
      const ids=new Set(), origin=[s.x,s.y,eye];let blocked=0;
      for(const end of rays){let hit=false;for(const obj of objects) if(intersects(origin,end,obj.box)){ids.add(obj.id);hit=true;}if(hit)blocked++;}
      s.obstacles=[...ids];s.coverage=blocked/rays.length;
      // 只挡住主屏边角（<20% 采样线）记为「一般」并保留遮挡物编号，超过 20% 才算被遮挡
      const heavy=s.coverage>=.2;
      s.grade=heavy?'被遮挡':(!blocked && s.offAxis<=32 && s.horizontal>=28 && s.horizontal<=82 && Math.abs(s.elevation)<=20)?'好':'一般';
      if(heavy)summary.blocked.push(s);
    }
    const clear=seats.filter(s=>s.grade!=='被遮挡');
    function best(target, excluded){
      let score=Infinity,pick;
      for(const s of clear){if(s===excluded)continue;
        const value=Math.abs(s.horizontal-target)+s.offAxis*1.6+Math.abs(s.elevation)*.5+(s.grade==='一般'?20:0);
        if(value<score){score=value;pick=s;}
      }
      return pick;
    }
    summary.guest=best(62);summary.media=best(38,summary.guest);
    return summary;
  }
  function describe(report){
    if(!report.seats.length)return '本方案不设观众座位。';
    if(!report.target)return '未设置主屏或主背景，无法测算视野。';
    const {seats,blocked,guest,media}=report;
    const rows = blocked.map(s=>`${s.label}（${s.obstacles.join('、')}）`).join('；');
    return `${seats.length} 席中有 ${blocked.length} 席可能被遮挡。${rows?rows+'。':''}嘉宾席建议：${guest?.label||'需调整布置'}；媒体机位建议：${media?.label||'需另选位置'}。坐姿眼高 1.2 m，按主画面 45 条采样射线估算，不含人群；须现场复核。`;
  }
  return {analyze,describe,colors,intersects};
});
