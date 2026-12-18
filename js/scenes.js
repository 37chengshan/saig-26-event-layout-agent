/* Parametric event builder. Model output describes geometry, not executable Three.js or prices. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./engine-core.js'));
  else root.Scenes=factory(root.EL);
})(typeof self!=='undefined'?self:this,function(EL){
  // kind: [name, zone, width, depth, height, price code]. No code means a separate supplier quote.
  const parts={
    weddingArch:['花艺拱门','D',4,.65,3],flowerWall:['花墙','D',4,.45,2.6],runway:['仪式 T 台','A',2,6,.35,'S01'],
    dessert:['甜品台','G',1.8,.75,.8,'F03'],champagne:['香槟塔','D',1.2,1.2,1.65],balloons:['气球装置','D',2,1,2.5],
    display:['展台','F',1.5,1,.95],shelf:['展架','F',1.8,.5,2],screen:['展示屏','D',3,.4,2,'B02'],partition:['隔断展墙','F',3,.3,2.4,'B01'],
    plant:['绿植','G',.85,.85,1.45,'P03'],desk:['长桌','F',1.8,.6,.75,'F03'],tent:['帐篷','F',3,3,2.6,'F05'],
    sofa:['休闲沙发','G',2,.85,.82],coffeeTable:['交流茶几','G',1.1,1.1,.55],barCounter:['吧台冷餐台','G',2.6,.75,1.05,'T01'],
    podium:['启动签约台','A',2.4,.75,1.05,'F02'],photoBooth:['主题拍照框','D',3.2,.8,2.6,'C02'],lightingTruss:['龙门灯光架','A',6,.6,4.2,'L03'],
    awardWall:['签名荣誉墙','D',4.5,.45,2.6,'C02'],registrationKiosk:['自助签到机','C',.65,.55,1.65,'G02'],flagStand:['迎宾道旗','E',.7,.45,2.6,'G01'],
    spotlight:['氛围灯柱','D',.5,.5,2.1,'L03'],tree:['景观装饰树','G',1.4,1.4,2.8,'P03'],chargingStation:['补给充电站','G',1.6,.65,1.45,'F03'],
    box:['定制造型','D',1,1,1],cylinder:['圆形展台','D',1,1,1],sphere:['球体','D',1,1,1],plane:['装饰平面','D',2,.1,2],rug:['地毯','B',3,2,.01,'P01']
  };
  const positions=['front','back','left','right','center','frontLeft','frontRight','backLeft','backRight','sides','around'];
  const number={type:'number'},str={type:'string'},choice=values=>({type:'string',enum:values});
  const rect={x:number,y:number,w:number,d:number};
  const itemSchema={type:'array',maxItems:20,description:'按组创建或改写；同名替换，count=0 删除。优先使用区域，明确坐标时 x,y 为左上角米数。',items:{type:'object',additionalProperties:false,required:['kind','name'],properties:{kind:choice(Object.keys(parts)),name:str,position:choice(positions),count:{type:'integer',minimum:0,maximum:40},...rect,h:number,color:str}}};
  const roomSchema={type:'object',additionalProperties:false,properties:{name:str,width:number,depth:number,height:number,outdoor:{type:'boolean'},entrance:choice(['bottom','top','left','right']),doorPosition:number,doorWidth:number,columns:{type:'array',items:{type:'object',properties:rect,required:['x','y','w','d'],additionalProperties:false}},clearances:{type:'array',items:{type:'object',properties:rect,required:['x','y','w','d'],additionalProperties:false}}}};
  const primitive={type:'object',additionalProperties:false,required:['shape','x','y','z','w','d','h'],properties:{shape:choice(['box','sphere','cylinder','plane']),...rect,z:number,h:number,color:str,text:str}};
  Object.assign(itemSchema.items.properties,{facing:choice(['S','E','N','W']),text:str,parts:{type:'array',description:'组合物件，每个部件的 x,y,z 和 w,d,h 是在物件包围盒内按 0–1 归一化的左上底角与尺寸；z 竖直向上。',items:primitive,maxItems:24}});
  roomSchema.properties.exit=choice(['bottom','top','left','right']);roomSchema.properties.exitPosition=number;
  const text=(v,n=36)=>typeof v==='string'?v.trim().slice(0,n):'';
  function num(v,min,max,fallback){if(v==null)return fallback;if(!Number.isFinite(v)||v<min||v>max)throw Error(`尺寸或数量超出范围 ${min}–${max}，请调整。`);return EL.r2(v)}
  function room(data,base){
    if(!data||typeof data!=='object')throw Error('缺少场地尺寸');
    const outdoor=data.outdoor??base?.outdoor??false;
    const W=num(data.width,3,150,base?.W||24),D=num(data.depth,3,150,base?.D||20),H=outdoor?0:num(data.height,2.5,50,base?.H||5);
    const wall=data.entrance||base?.doors.find(d=>d.main)?.wall||'bottom';
    if(!roomSchema.properties.entrance.enum.includes(wall))throw Error('请指定主入口方向');
    const size=['left','right'].includes(wall)?D:W,width=num(data.doorWidth,.9,size,EL.r2(Math.min(2.4,size*.4))),pos=num(data.doorPosition,0,size-width,EL.r2((size-width)/2));
    const regions=(values,label)=>{
      if(!Array.isArray(values)||values.length>48)throw Error('请核对场地障碍或通道数量');
      return values.map((r,i)=>{const w=num(r.w,.05,W,.5),d=num(r.d,.05,D,.5);return {x:num(r.x,0,W-w,0),y:num(r.y,0,D-d,0),w,d,label:label+(i+1)}});
    };
    const main={id:'M1',wall,width,pos,main:true,label:'主入口'};
    const v={id:'custom',name:text(data.name)||base?.name||'自建场地',address:'',W,D,H:outdoor?0:H,outdoor,wall:'#eadfce',floor:outdoor?'#92ae78':'#baaa96',doors:[main],windows:[],fixed:[],columns:regions(data.columns||base?.columns||[],'柱'),keepClear:regions(data.clearances||base?.keepClear||[],'预留通道')};
    let exitWall=data.exit||(['right','left'].includes(wall)?'bottom':'right');
    if(!roomSchema.properties.exit.enum.includes(exitWall))throw Error('请指定安全出口方向');
    if(Math.min(W,D)<6&&(exitWall===wall||exitWall==='top'))exitWall=wall==='right'?'left':'right';
    const length=['right','left'].includes(exitWall)?D:W,exitWidth=length<=5 ? .9 : 1.5;
    // 北墙(top)常放居中主舞台，出口须靠角留出舞台净宽；侧墙与南墙居中偏上利于缩短疏散距离
    const defaultExitPos=length<=5?EL.r2((length-exitWidth)*.82):exitWall==='top'?EL.r2(Math.max(1.0,length-exitWidth-1.6)):EL.r2(Math.max(1.2,Math.min(length-exitWidth-1.2,length*.38-exitWidth/2)));
    v.doors.push({id:'E1',wall:exitWall,pos:num(data.exitPosition,0,length-exitWidth,defaultExitPos),width:exitWidth,exit:true,label:'安全出口'});
    if(W>=10&&D>=10){
      const opposite={left:'right',right:'left',top:'bottom',bottom:'top'};
      const secondary=opposite[exitWall]!==wall?opposite[exitWall]:['left','right','bottom','top'].find(s=>s!==wall&&s!==exitWall);
      const span=['left','right'].includes(secondary)?D:W;
      const secPos=secondary==='top'?EL.r2(1.4):EL.r2(Math.max(1.2,Math.min(span-3,span*.42-.9)));
      v.doors.push({id:'E2',wall:secondary,pos:secPos,width:1.8,exit:true,label:'建议安全出口'});
      // 中大型室内厅（24–55m）与大型户外广场补足第三侧疏散口，避免对角疏散距离超 30m；超大未优化厅(>55m)仍保留告警供复核
      if((outdoor&&Math.max(W,D)>=40)||(!outdoor&&Math.max(W,D)>=24&&Math.max(W,D)<=55)){
        const used=new Set([wall,exitWall,secondary]);
        const fourth=['right','left','top','bottom'].find(s=>!used.has(s));
        if(fourth){
          const span4=['left','right'].includes(fourth)?D:W;
          const pos4=fourth==='top'?EL.r2(Math.max(1.2,span4-3.2)):EL.r2(Math.max(1.2,Math.min(span4-3,span4*.5-.9)));
          v.doors.push({id:'E3',wall:fourth,pos:pos4,width:1.8,exit:true,label:'建议安全出口'});
        }
        // 30m 以上大进深室内厅补足后半段两侧疏散出口，保证最远点疏散距离 <= 30m
        if(!outdoor&&Math.max(W,D)>=30&&Math.max(W,D)<=55){
          const backPos=EL.r2(Math.max(2,D*.74-.9));
          if(!v.doors.some(d=>d.wall==='left'&&Math.abs(d.pos-backPos)<4))v.doors.push({id:'E4',wall:'left',pos:backPos,width:1.8,exit:true,label:'西后安全出口'});
          if(!v.doors.some(d=>d.wall==='right'&&Math.abs(d.pos-backPos)<4))v.doors.push({id:'E5',wall:'right',pos:backPos,width:1.8,exit:true,label:'东后安全出口'});
        }
      }
      if(outdoor&&Math.max(W,D)>=50){
        v.doors.push({id:'E4',wall:'top',pos:EL.r2(Math.max(1.2,W*.20)),width:2.4,exit:true,label:'北西安全出口'});
        v.doors.push({id:'E5',wall:'top',pos:EL.r2(Math.max(1.2,W*.76)),width:2.4,exit:true,label:'北东安全出口'});
        v.doors.push({id:'E6',wall:'bottom',pos:EL.r2(Math.max(1.2,W*.22)),width:2.4,exit:true,label:'南西安全出口'});
        v.doors.push({id:'E7',wall:'bottom',pos:EL.r2(Math.max(1.2,W*.74)),width:2.4,exit:true,label:'南东安全出口'});
      }
      if(outdoor&&W>=24&&D>=22&&!v.keepClear.length)v.keepClear.push({x:0,y:D-5,w:W,d:4,label:'消防通道（预留 4 米）'});
    }
    if(Math.min(W,D)<6)v.booth=true;
    if(v.columns.some(c=>v.doors.some(d=>EL.overlap(c,EL.doorRect(v,d,d.exit?2:1.5)))))throw Error('立柱挡住出入口，请调整门或柱的位置。');
    return v;
  }
  function groups(incoming,old=[]){
    const items=new Map(old.map(g=>[g.name,g]));
    if(!Array.isArray(incoming)||incoming.length>20)throw Error('请分批添加物件。');
    for(const g of incoming){
      if(!g||!Object.hasOwn(parts,g.kind))throw Error('请指定要搭建的物料类型。');
      const [title,zone,w,d,h,price]=parts[g.kind],name=text(g.name,24)||title;
      const last=items.get(name);if(g.count===0){items.delete(name);continue}
      const count=num(g.count,1,40,last?.count||1);if(!Number.isInteger(count))throw Error('数量必须为整数');
      const value={kind:g.kind,name,zone,count,price,w:num(g.w,.05,60,last?.w||w),d:num(g.d,.01,60,last?.d||d),h:num(g.h,.01,20,last?.h||h),position:positions.includes(g.position)?g.position:last?.position||'center',color:/^#[a-f0-9]{6}$/i.test(g.color)?g.color:last?.color};
      value.facing=['N','S','E','W'].includes(g.facing)?g.facing:last?.facing||'S';value.label=text(g.text||name,18);
      if(g.parts!=null){
        if(!Array.isArray(g.parts)||g.parts.length>24)throw Error('每个物件最多组合 24 个部件');
        value.parts=g.parts.map(p=>{
          if(!primitive.properties.shape.enum.includes(p.shape))throw Error('不支持这个几何形状');
          const part={shape:p.shape,color:/^#[a-f0-9]{6}$/i.test(p.color)?p.color:value.color,text:text(p.text,18)};
          for(const [axis,span] of [['x','w'],['y','d'],['z','h']]){
            part[span]=num(p[span],0,1,1)||.01;part[axis]=Math.min(1-part[span],num(p[axis],0,1,0));
          }
          return part;
        });
      }else value.parts=last?.parts;
      if(g.x!=null&&g.y!=null){value.x=num(g.x,0,150);value.y=num(g.y,0,150)}
      else if(!g.position&&last?.x!=null){value.x=last.x;value.y=last.y}
      items.set(name,value);
    }
    const result=[...items.values()];if(result.reduce((n,g)=>n+g.count,0)>100)throw Error('定制物件总数不能超过 100 件。');return result;
  }
  function create(raw,prices,settings){
    const todayCN=new Date(Date.now()+8*3600*1000).toISOString().slice(0,10);
    const v=room(raw.room),n={...EL.DEFAULT_NEEDS,title:text(raw.title)||v.name,guests:num(raw.guests,1,2000,80),budget:num(raw.budget,0,1e8,0),date:text(raw.date,10)||todayCN,theme:Object.hasOwn(EL.THEMES,raw.theme)?raw.theme:'warm',seating:['team','theater','classroom','banquet','standing'].includes(raw.seating)?raw.seating:'banquet',stageW:num(raw.stageW,2,40,Math.min(8,v.W*.5)),stageD:num(raw.stageD,1,15,Math.min(3,v.D*.2)),lectern:false,carpet:false,flowers:false,tea:false,photoWall:false,av:false,led:false,signin:false,custom:true,items:groups(raw.items||[]),rollups:0,guides:0,type:'custom'};
    for(const flag of ['stage','signin','led','av','tea','flowers','lectern','photoWall','carpet','arch'])if(typeof raw[flag]==='boolean')n[flag]=raw[flag];
    n.booths=n.items.some(it=>it.kind==='tent')?0:num(raw.booths,0,80,0);n.desks=num(raw.desks,0,50,0);
    if(n.items.some(it=>it.kind==='weddingArch'))n.arch=false;
    if(n.items.some(it=>['flowerWall','photoBooth','awardWall'].includes(it.kind)||/合影|打卡|拍照/.test(it.name||'')))n.photoWall=false;
    // 中小厅多件气球/绿植按净周长自动适配单件体量，避免 14 件 2m 气球塞爆 14×12m 厅导致 0 件落地
    if(v.W*v.D<220){
      for(const it of n.items){
        if(it.kind==='balloons'&&it.count>=4&&it.w>1.1){it.w=0.9;it.d=Math.min(it.d,0.75);}
        if(it.kind==='plant'&&it.count>=4&&it.w>0.85){it.w=0.75;it.d=0.75;}
      }
    }
    if(Math.min(v.W,v.D)<6){n.stage=false;n.signin=false;n.seating='standing';n.arch=false;n.av=false;n.tea=false;n.photoWall=false;n.desks=0;n.booths=0}
    if(v.W<=5&&v.D<=5&&!n.items.length)n.items=groups([{name:'展位背板',kind:'partition',w:v.W-.1,d:.15,h:2.4,position:'front'}]);
    if(!Number.isInteger(n.guests))throw Error('请核对人数。');
    const plan=EL.layout(v,n),quote=EL.quote(plan,prices,settings);
    if(!plan.items.length)throw Error('没有适合的摆放空间，请补充可用尺寸。');
    const wall={top:'北',bottom:'南',left:'西',right:'东'};
    const openings=v.doors.map(d=>`${d.label}在${wall[d.wall]}侧 ${d.pos} 米处，宽 ${d.width} 米`).join('，');
    const capacity=plan.seats||plan.items.find(i=>i.kind==='standing')?.capacity||Math.floor(v.W*v.D/2);
    const notes=plan.warnings.filter(w=>!w.includes('待询价'));
    const estimate=quote.lines.some(l=>l.estimated)?'（含估价）':'';
    return {venue:v,venueKey:'blank',needs:n,plan,quote,photos:[],underlay:null,reply:`新建「${v.name}」：暂按 ${v.W} × ${v.D} 米、${v.outdoor?'户外无顶棚':'净高 '+v.H+' 米'}，${openings}，${plan.seats?'实排':'估算容量'} ${capacity} 人。含税 ¥${EL.fmtMoney(quote.total)}${estimate}。${notes.join(' ')}`};
  }
  return {roomSchema,itemSchema,room,groups,create};
});
