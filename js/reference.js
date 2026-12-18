window.Reference=(()=>{
  const titles={edit_event:'整理需求',relayout_zone:'重新布局区域',lookup_price:'查物料单价',search_reference:'查找布置参考',create_template:'新建场地模板'};
  const words={team:'6人协作桌',theater:'剧院式',banquet:'宴会圆桌',standing:'站立式',classroom:'课桌式',...titles,...Object.fromEntries(Object.entries(EL.THEMES).map(([k,v])=>[k,v.name]))};
  const clean=line=>line.replace(/\b[a-z_]+\b/gi,word=>Object.hasOwn(words,word)?words[word]:word);
  function show(images,msg){
    const refs=document.createElement('div');refs.className='scene-refs';
    for(const {thumb,source,title} of images){
      const a=document.createElement('a'),img=new Image(),label=document.createElement('small');
      a.target='_blank';a.rel='noopener noreferrer';a.href=source;a.title=title;
      img.referrerPolicy='no-referrer';img.alt=title;img.src=thumb;
      label.textContent=new URL(source).hostname.replace(/^www\./,'');a.append(img,label);refs.append(a);
    }
    msg.before(refs);
  }
  async function palette(file){
    if(!file?.type.startsWith('image/')||file.size>12*1024*1024)throw Error('请使用 12 MB 以内的图片');
    const image=await createImageBitmap(file,{resizeWidth:48,resizeHeight:48});
    const canvas=document.createElement('canvas');canvas.width=canvas.height=48;
    const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);image.close();
    const data=ctx.getImageData(0,0,48,48).data,bins=new Map();
    for(let i=0;i<data.length;i+=4){
      const rgb=[data[i],data[i+1],data[i+2]],s=Math.max(...rgb)-Math.min(...rgb);
      if(data[i+3]<128)continue;
      const key=rgb.map(c=>(Math.floor(c/32)*32+16).toString(16)).join('');
      bins.set(key,(bins.get(key)||0)+s+1);
    }
    if(!bins.size)throw Error('图片没有可用颜色，请换一张');
    return '#'+[...bins].sort((a,b)=>b[1]-a[1])[0][0];
  }
  function ask(msg,retry){
    msg.textContent='暂时没找到可用的参考图。你想直接搭建，还是给我一张图来参考配色？';
    const options=document.createElement('div');options.className='reference-choice';
    options.innerHTML='<button class="og-chip" type="button">直接搭建</button><button class="og-chip" type="button">我来给参考图</button><input type="file" accept="image/*" hidden><button type="button" class="og-chip" hidden>拍照</button><input type="file" accept="image/*" capture="environment" hidden><small>可拖放图片，只取主色，不上传原图</small>';
    const [skip,give,upload,camera,capture,hint]=options.children;
    const submit=value=>{if(document.querySelector('.send').disabled)return;options.remove();retry(value)};
    async function choose(file){if(!file)return;try{const color=await palette(file);submit(color)}catch{hint.textContent='请换一张可读取的图片（12 MB 以内）'}}
    skip.onclick=()=>submit('direct');give.onclick=()=>upload.click();camera.hidden=!matchMedia('(pointer:coarse)').matches;camera.onclick=()=>capture.click();
    capture.onchange=upload.onchange=e=>choose(e.target.files[0]);options.ondragover=e=>e.preventDefault();options.ondrop=e=>{e.preventDefault();choose(e.dataTransfer.files[0])};
    msg.append(options);
  }
  return {titles,clean,show,ask};
})();