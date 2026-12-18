/* Floor-plan image analyzer using unified OpenDesign multimodal LLM. */
import {setTimeout as sleep} from 'node:timers/promises';

const tool={
  type:'function',
  function:{
    name:'extract_floorplan',
    description:'识别场地平面图图片中的房间净尺寸、室内外属性、出入口、结构柱与禁放通道，输出结构化米制场地数据。',
    parameters:{
      type:'object',
      additionalProperties:false,
      required:['name','W','D','H','outdoor','doors','columns','keepClear','notes'],
      properties:{
        name:{type:'string',description:'场地名称（中文，20字内）'},
        W:{type:'number',minimum:3,maximum:150,description:'场地宽度（米，横向）'},
        D:{type:'number',minimum:3,maximum:150,description:'场地进深（米，纵向）'},
        H:{type:'number',minimum:0,maximum:50,description:'室内净高（米；户外填0；图上未标净高按空间规模合理估算如4.5–6）'},
        outdoor:{type:'boolean',description:'是否户外开放场地'},
        stageW:{type:'number',minimum:0,maximum:60,description:'若图上标有舞台宽度（米，如16×4m则填16），否则填0'},
        stageD:{type:'number',minimum:0,maximum:20,description:'若图上标有舞台进深（米，如16×4m则填4），否则填0'},
        doors:{
          type:'array',maxItems:10,
          items:{
            type:'object',additionalProperties:false,required:['wall','pos','width','main','exit','label'],
            properties:{
              wall:{type:'string',enum:['top','bottom','left','right']},
              pos:{type:'number',minimum:0,maximum:150},
              width:{type:'number',minimum:0.8,maximum:20},
              main:{type:'boolean'},
              exit:{type:'boolean'},
              label:{type:'string'}
            }
          }
        },
        columns:{
          type:'array',maxItems:48,
          items:{
            type:'object',additionalProperties:false,required:['x','y','w','d'],
            properties:{
              x:{type:'number',minimum:0,maximum:150},
              y:{type:'number',minimum:0,maximum:150},
              w:{type:'number',minimum:0.2,maximum:6},
              d:{type:'number',minimum:0.2,maximum:6},
              kind:{type:'string',enum:['','tree']}
            }
          }
        },
        keepClear:{
          type:'array',maxItems:12,
          items:{
            type:'object',additionalProperties:false,required:['x','y','w','d','label'],
            properties:{
              x:{type:'number',minimum:0,maximum:150},
              y:{type:'number',minimum:0,maximum:150},
              w:{type:'number',minimum:0.5,maximum:150},
              d:{type:'number',minimum:0.5,maximum:150},
              label:{type:'string'}
            }
          }
        },
        notes:{type:'string',description:'识别说明（中文40字内，写清哪些是图中读出、哪些是估算）'}
      }
    }
  }
};

const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number(v)||0));
const r2=v=>Math.round((Number(v)||0)*100)/100;

export async function analyzeFloorplan({image,hint},config,model,signal){
  if(typeof image!=='string'||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)||image.length>2400000){
    throw Error('invalid floorplan image');
  }
  const prompt=`你是专业活动空间测绘工程师。请仔细查看这张场地平面图，提取以下全部精确数据（单位：米，房间左上角为原点 (0,0)，右为 +X，下为 +Y）：
1. 房间名称 name、净宽 W（横向米数）、净深 D（纵向米数）、净高 H（从图上标注读取；毫米如 28000mm 换算为 28m）。
2. 若图上标有舞台（如「舞台 16×4m」），填入 stageW 和 stageD。
3. 每一根结构柱的左上角坐标 (x,y) 与截面 (w,d)：若图例写明柱网规律（如「柱网 4×3 (8m×7.5m)，柱 0.6×0.6m」），必须按规律逐根算出全部柱子（例如 4×3 必须返回全部 12 根，x 居中于 8/16/24/32 减去 w/2，y 居中于 7.5/15/22.5 减去 d/2），不得遗漏！
4. 全部出入口 doors：主入口 main:true（标明 wall: top/bottom/left/right、pos 起点米数、width 宽米数、label 如主入口 M1），安全出口 exit:true（如 E1 西墙 left、E2 东墙 right）。
5. 角落设备间、消防通道等不可占用区域全部放入 keepClear（标注准确 x,y,w,d 和名称如「设备间」）；注意：舞台区属于搭建区域，绝对不要把舞台区放进 keepClear！
6. 所有坐标必须在 [0,W]×[0,D] 内，不要把房间外墙画成柱子。
${hint?`用户补充说明：${String(hint).slice(0,240)}`:''}`;
  const reqBody={
    model,
    thinking:{type:'disabled'},
    max_tokens:1800,
    temperature:0.1,
    tool_choice:{type:'function',function:{name:'extract_floorplan'}},
    tools:[tool],
    messages:[
      {role:'system',content:'你是精准的建筑平面图结构化识别器，只通过 extract_floorplan 工具返回米制坐标，不编造越界数据。'},
      {role:'user',content:[{type:'text',text:prompt},{type:'image_url',image_url:{url:image}}]}
    ]
  };
  let lastErr;
  for(let attempt=0;attempt<2;attempt++){
    signal?.throwIfAborted();
    try{
      const r=await fetch(config.baseUrl+'/v1/chat/completions',{
        method:'POST',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+config.apiKey},
        body:JSON.stringify(reqBody),
        signal:AbortSignal.any([signal,AbortSignal.timeout(35000)].filter(Boolean))
      });
      if(!r.ok){await r.body?.cancel();throw Error('vision status '+r.status)}
      const j=await r.json();
      const rawArgs=j.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
      const p=JSON.parse(rawArgs);
      const W=r2(clamp(p.W,3,150)),D=r2(clamp(p.D,3,150)),outdoor=Boolean(p.outdoor);
      const H=outdoor?0:r2(clamp(p.H||5,2.5,50));
      const doors=(Array.isArray(p.doors)?p.doors:[]).slice(0,10).map((d,i)=>{
        const wall=['top','bottom','left','right'].includes(d.wall)?d.wall:'bottom';
        const span=['left','right'].includes(wall)?D:W;
        const width=r2(clamp(d.width||1.8,0.8,Math.min(12,span)));
        const pos=r2(clamp(d.pos,0,Math.max(0,span-width)));
        return {id:(d.main?'M':'E')+(i+1),wall,pos,width,main:Boolean(d.main),exit:Boolean(d.exit),label:String(d.label||(d.main?'主入口':'安全出口')).slice(0,12)};
      });
      if(!doors.some(d=>d.main))doors.unshift({id:'M1',wall:'bottom',pos:r2(Math.max(0,W/2-1.2)),width:Math.min(2.4,W),main:true,exit:false,label:'主入口'});
      if(!doors.some(d=>d.exit))doors.push({id:'E1',wall:'right',pos:r2(Math.max(0,D*0.35)),width:Math.min(1.8,D),main:false,exit:true,label:'安全出口'});
      const columns=(Array.isArray(p.columns)?p.columns:[]).slice(0,48).map(c=>{
        const w=r2(clamp(c.w||0.6,0.2,Math.min(4,W*0.25))),d=r2(clamp(c.d||0.6,0.2,Math.min(4,D*0.25)));
        return {x:r2(clamp(c.x,0,Math.max(0,W-w))),y:r2(clamp(c.y,0,Math.max(0,D-d))),w,d,kind:c.kind==='tree'?'tree':''};
      });
      const keepClear=(Array.isArray(p.keepClear)?p.keepClear:[]).slice(0,12).filter(k=>!/舞台/.test(String(k?.label||''))).map((k,i)=>{
        const w=r2(clamp(k.w||2,0.5,W)),d=r2(clamp(k.d||2,0.5,D));
        return {x:r2(clamp(k.x,0,Math.max(0,W-w))),y:r2(clamp(k.y,0,Math.max(0,D-d))),w,d,label:String(k.label||`预留区${i+1}`).slice(0,16)};
      });
      const stageW=p.stageW>=2?r2(clamp(p.stageW,2,Math.min(40,W*0.8))):0;
      const stageD=p.stageD>=1?r2(clamp(p.stageD,1,Math.min(15,D*0.4))):0;
      return {
        ok:true,model,
        venue:{id:'custom',name:String(p.name||'导入平面图场地').trim().slice(0,28)||'导入平面图场地',address:'',W,D,H,outdoor,wall:'#eadfce',floor:outdoor?'#92ae78':'#baaa96',doors,windows:[],fixed:[],columns,keepClear},
        stage:stageW&&stageD?{w:stageW,d:stageD}:null,
        notes:String(p.notes||'已按平面图识别尺寸与结构点位，可直接在左图拖拽微调').slice(0,80)
      };
    }catch(e){
      lastErr=e;
      signal?.throwIfAborted();
      if(attempt===0)await sleep(400);
    }
  }
  throw lastErr||Error('floorplan vision unavailable');
}
