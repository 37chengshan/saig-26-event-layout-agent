const clean=t=>String(t||'').replace(/<[^>]*>/g,'').replace(/\s+/g,' ').slice(0,64);
function link(value){
  try{
    const url=new URL(value);
    if(['https:','http:'].includes(url.protocol)&&!url.username&&!url.password&&url.hostname.includes('.')&&!/^[\d.]+$/.test(url.hostname))return url.href;
  }catch{return ''}
  return '';
}
async function search(url,params){
  const u=new URL(url);u.search=new URLSearchParams(params);
  const r=await fetch(u,{signal:AbortSignal.timeout(5500)});if(!r.ok)throw Error('search');return r.json();
}
export async function searchReference(topic){
  const keyword=clean(topic).replace(/[^\p{Script=Han}]/gu,'').slice(0,16);
  if(!keyword)return {images:[],captions:[]};
  const q=keyword+' 活动现场 布置 空景';
  const base=process.env.SEARXNG_URL||'http://searxng:8080';
  const meta=await search(base+'/search',{q,format:'json',categories:'images',safesearch:2}).catch(()=>({results:[]}));
  const found=[];
  function add(title,src,url){
    const thumb=link(src),source=link(url);title=clean(title);
    if(!title||!source||!thumb.startsWith('https://')||/人像|肖像|人物|个人写真/.test(title)||found.some(x=>x.thumb===thumb))return;
    found.push({title,thumb,source});
  }
  for(const x of meta.results||[])add(x.title,x.thumbnail_src||x.img_src,x.url);
  // Some private SearXNG deployments expose only web engines. Supplement their captions with image-search links.
  if(found.length<4){
    const extra=await search('https://image.so.com/j',{q,src:'srp'}).catch(()=>({list:[]}));
    for(const x of extra.list||[])add(x.title,x.thumb,x.link);
  }
  return {images:found.slice(0,4),captions:(meta.results||[]).slice(0,4).map(x=>clean(x.title))};
}
