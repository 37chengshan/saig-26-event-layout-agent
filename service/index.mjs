import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {streamChat,catalog} from './chat.mjs';
import {reviewLayout} from './review.mjs';
import {analyzeFloorplan} from './floorplan.mjs';
const root = fileURLToPath(new URL('../',import.meta.url));
const env=process.env;
const llmKey=env.LLM_API_KEY||env.OPENDESIGN_API_KEY||'';
const llm={
  baseUrl:(env.LLM_BASE_URL||'https://amr-link.open-design.ai').replace(/\/v1\/?$/,'').replace(/\/$/,''),
  apiKey:llmKey,
  model:env.LLM_MODEL||'deepseek-v4.1-flash-eco'
};
const model=llm.model;
// 语音转写后用 OpenDesign eco 模型按活动布置词表纠正同音错字，超时或失败保留原文并标记状态
async function fixTranscript(text){
  const clean=String(text||'').trim().slice(0,300);
  if(!clean||!llm.apiKey)return {text:clean,corrected:false,ok:false};
  try{
    const r=await fetch(llm.baseUrl+'/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+llm.apiKey},signal:AbortSignal.timeout(8000),body:JSON.stringify({model:llm.model,thinking:{type:'disabled'},max_tokens:220,temperature:0,messages:[{role:'system',content:'你是语音识别纠错器。场景：活动布置助手。常用词：黑客松、赛场、场地、开幕式、老街市集、舞台、座位、嘉宾席、媒体机位、签到台、展架、易拉宝、桁架、LED屏、灯光、音响、预算、报价、人数、课桌式、剧院式、圆桌、入场动线、消防通道、晴晴、补给充电站、自助签到机。只修正明显的同音/近音错字和标点，不增删内容、不改意思、不回答问题。只输出修正后的句子。'},{role:'user',content:clean}]})});
    if(!r.ok)return {text:clean,corrected:false,ok:false,status:r.status};
    const j=await r.json();const out=(j.choices?.[0]?.message?.content||'').trim();
    const numbers=s=>s.match(/[零一二三四五六七八九十百千万两\d]+/g)?.join('|')||'';
    const valid=out&&out.length<=clean.length*2+10&&numbers(out)===numbers(clean);
    return {text:valid?out:clean,corrected:Boolean(valid&&out!==clean),ok:true};
  }catch{return {text:clean,corrected:false,ok:false}}
}
const media={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.webm':'video/webm'};
media['.wasm']='application/wasm';
// Bundle once at startup: the first paint makes no blocking subrequests through the tunnel.
const assets=new Map();
function cache(path,raw){
  const data=Buffer.isBuffer(raw)?raw:Buffer.from(raw);
  const gzip=/\.(html|css|js)$/.test(path)?gzipSync(data,{level:6}):null;
  const etag='"'+createHash('sha256').update(data).digest('base64url').slice(0,16)+'"';
  const asset={data,gzip,etag};assets.set(path,asset);return asset;
}
let page=await readFile(root+'index.html','utf8');
for(const [tag,file] of page.matchAll(/<(?:link rel="stylesheet" href|script src)="([\w./-]+)"[^>]*>(?:<\/script>)?/g)){
  const text=await readFile(root+file,'utf8');
  const inline=file.endsWith('.css')?'<style>'+text.replaceAll('../vendor/','/vendor/')+'</style>':'<script>'+text.replace(/<\/script/gi,'<\\/script')+'</script>';
  page=page.replace(tag,()=>inline);
}
page=page.replaceAll('mascot/idle.webp','data:image/webp;base64,'+(await readFile(root+'mascot/idle.webp')).toString('base64'));
// One server snapshot per document, not one tunnel round trip per line item.
const resources={catalog,detector:(await readFile(root+'vendor/fvad.wasm')).toString('base64'),processor:await readFile(root+'js/mic-worklet.js','utf8')};
page=page.replace('</head>',()=>`<script>window.eventAssets=${JSON.stringify(resources).replaceAll('<','\\u003c')}</script></head>`);
cache('/index.html',page);
const limits=new Map();let presses=0;
setInterval(()=>limits.clear(),60000).unref();
setInterval(()=>{presses=0},3600000).unref(); // 总量按小时复位，原来只累加不复位，90 次后模型永久停用
const maxCalls=Number(env.EVENT_MAX_CALLS||300);

// 市场价查询：走同网络自建 SearXNG，只从搜索摘要里抽「数字+元」，给出区间和来源链接；查不到就说查不到，不编价格
async function price({name,unit}){
  if(typeof name!=='string'||!name.trim()||name.length>40)throw Error('input');
  const u=typeof unit==='string'?unit.slice(0,6):'';
  const q=`武汉 ${name} 租赁 价格 元${u?'/'+u:''}`;
  const base=env.SEARXNG_URL||'http://searxng:8080';
  const r=await fetch(base+'/search?format=json&language=zh-CN&q='+encodeURIComponent(q),{signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error('search');
  const j=await r.json(),out=[],all=[];
  for(const x of (j.results||[]).slice(0,12)){
    const text=((x.title||'')+' '+(x.content||'')).replace(/\s+/g,' ');
    const nums=[...text.matchAll(/(?:¥|￥)?\s?(\d{1,6}(?:\.\d{1,2})?)\s?(?:元|块)(?:\s?\/\s?([^\s，。,;；]{1,4}))?/g)].map(m=>({v:+m[1],per:m[2]||''})).filter(n=>n.v>=1&&n.v<=500000);
    if(!nums.length)continue;
    out.push({title:(x.title||'').slice(0,60),url:x.url,snippet:(x.content||'').slice(0,120),prices:nums.slice(0,4)});
    nums.forEach(n=>all.push(n.v));
    if(out.length>=6)break;
  }
  all.sort((a,b)=>a-b);
  const pick=f=>all[Math.min(all.length-1,Math.floor(f*(all.length-1)))];
  return {query:q,count:all.length,range:all.length>=3?[pick(.25),pick(.75)]:null,results:out};
}
const server=createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  function send(status,value,type='application/json; charset=utf-8'){res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store'});res.end(Buffer.isBuffer(value)?value:JSON.stringify(value))}
  const path=req.url.split('?')[0];
  if(req.method==='GET'||req.method==='HEAD'){
    if(path==='/api/health')return send(200,{ok:true,model:llm.model,assistant:!!llm.apiKey,voice:'browser-webspeech',asrFix:!!llm.apiKey});
    const file=path==='/'?'/index.html':path;
    if(file.includes('..')||!/^\/(?:index\.html|(?:css|js|vendor|samples|mascot)\/[\w./-]+)$/.test(file)||!media[extname(file)])return send(404,{});
    let asset=assets.get(file);
    if(!asset){try{asset=cache(file,await readFile(root+file.slice(1)))}catch{return send(404,{})}}
    const gzip=asset.gzip&&/\bgzip\b/.test(req.headers['accept-encoding']||'');
    res.setHeader('Vary','Accept-Encoding');res.setHeader('ETag',asset.etag);
    res.setHeader('Cache-Control',file==='/index.html'?'no-cache':'public, max-age=86400');
    if(req.headers['if-none-match']===asset.etag){res.writeHead(304);return res.end()}
    const bytes=gzip?asset.gzip:asset.data;
    if(gzip)res.setHeader('Content-Encoding','gzip');
    res.writeHead(200,{'Content-Type':media[extname(file)],'Content-Length':bytes.length});return res.end(bytes);
  }
  if(req.method!=='POST'||!['/api/assistant','/api/review','/api/analyze-floorplan','/api/asr-fix','/api/asr','/api/tts','/api/price'].includes(path))return send(404,{});
  if(req.headers['sec-fetch-site']==='cross-site')return send(403,{});
  if(path==='/api/asr'||path==='/api/tts')return send(501,{code:'use_browser_speech',message:'当前浏览器不支持语音，请用 Chrome'});
  const needLlm=path==='/api/assistant'||path==='/api/review'||path==='/api/analyze-floorplan'||path==='/api/asr-fix';
  if(needLlm&&!llm.apiKey)return send(503,{message:'模型暂不可用，请稍后重试'});
  const ip=req.headers['cf-connecting-ip']||req.socket.remoteAddress;
  const bucket=ip+':'+path,quota=path==='/api/asr-fix'||path==='/api/review'?80:30;
  if((limits.get(bucket)||0)>=quota||presses>=maxCalls)return send(429,{message:'本次体验额度已用完，请稍后重试'});
  const limit=path==='/api/analyze-floorplan'?2600000:path==='/api/review'?480000:path==='/api/assistant'?40000:8192;
  if(!(req.headers['content-type']||'').startsWith('application/json'))return send(415,{});
  let length=0;const chunks=[];
  try{
    for await(const chunk of req){length+=chunk.length;if(length>limit)return send(413,{});chunks.push(chunk)}
    const body=Buffer.concat(chunks);
    if(presses>=maxCalls||(limits.get(bucket)||0)>=quota)return send(429,{});
    limits.set(bucket,(limits.get(bucket)||0)+1);presses++;
    const data=JSON.parse(body);
    if(path==='/api/asr-fix'){
      const fixed=await fixTranscript(data.text);
      return send(200,{text:fixed.text,corrected:fixed.corrected,ok:fixed.ok,model:llm.model});
    }
    if(path==='/api/review'){
      const controller=new AbortController();res.once('close',()=>controller.abort());
      return send(200,await reviewLayout(data,llm,llm.model,controller.signal));
    }
    if(path==='/api/analyze-floorplan'){
      const controller=new AbortController();res.once('close',()=>controller.abort());
      return send(200,await analyzeFloorplan(data,llm,llm.model,controller.signal));
    }
    if(path==='/api/assistant')return await streamChat(data,res,llm,llm.model);
    if(path==='/api/price')return send(200,await price(data));
  }catch(e){
    console.warn('request failed',path,e.code||e.name);
    if(res.headersSent)return res.end('data: {"type":"error"}\n\n');
    send(502,{message:'暂时无法完成，请改用文字或稍后再试'});
  }
});
server.listen(Number(env.PORT||3054),env.HOST||'127.0.0.1');
