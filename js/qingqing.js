/* 江城有路 Mascot.jsx double buffer and agent-web StepsTrace, rendered without a React runtime. */
window.Qingqing=(()=>{
  const cat=document.querySelector('.cat'),still=cat.querySelector('img'),videos=[...cat.querySelectorAll('video')];
  const reduced=matchMedia('(prefers-reduced-motion:reduce)');
  const alpha=videos[0].canPlayType('video/webm; codecs="vp9"') && !/^((?!chrome|android).)*safari/i.test(navigator.userAgent);
  let front=-1,sequence=0,clip='';
  function play(name,next){
    if(!alpha||reduced.matches||clip===name)return;
    clip=name;const ticket=++sequence,slot=front===0?1:0,v=videos[slot];
    v.loop=!next;v.muted=true;v.onended=()=>{if(ticket===sequence&&next)play(next)};
    v.oncanplay=async()=>{
      if(ticket!==sequence)return;
      try{await v.play()}catch{return}
      if(ticket!==sequence)return;
      if(front>=0){videos[front].pause();videos[front].style.opacity='0'}
      v.style.opacity='1';still.style.opacity='0';front=slot;
    };
    v.src='mascot/'+name+'.webm';v.load();
  }
  function orbital(canvas){
    const ctx=canvas.getContext('2d'),count=88,start=performance.now();
    const points=Array.from({length:count},(_,i)=>{
      const y=1-(2*i+1)/count,r=Math.sqrt(1-y*y),angle=i*2.399963;
      return [Math.cos(angle)*r,y,Math.sin(angle)*r];
    });
    let frame,ending=0,visible=true;
    function paint(now){
      frame=0;const t=reduced.matches?1:(now-start)/1000;
      const s=ending?Math.max(0,1-(now-ending)/260):1-Math.pow(1-Math.min(t/.55,1),3);
      const yaw=t*.9+Math.tanh(Math.sin(t*2.5)*3)*.7,pitch=Math.sin(t*1.7)*.64;
      const ca=Math.cos(yaw),sa=Math.sin(yaw),cb=Math.cos(pitch),sb=Math.sin(pitch);
      ctx.clearRect(0,0,60,60);ctx.fillStyle='#24302e';
      for(const [x,y,z] of points){
        const a=x*ca-z*sa,b=z*ca+x*sa,c=y*cb-b*sb,depth=b*cb+y*sb;
        const wave=canvas.dataset.scan?Math.cos(c*4+t*6):Math.sin(a*4+t*3);
        ctx.globalAlpha=Math.min(1,.52+.31*depth+.16*wave);
        ctx.beginPath();ctx.arc(30+a*25*s,30+c*25*s,2.2+depth*.8+.45*wave,0,Math.PI*2);ctx.fill();
      }
      if(visible&&!reduced.matches&&s>0)frame=requestAnimationFrame(paint);
      if(ending&&!s)canvas.remove();
    }
    const io=new IntersectionObserver(([e])=>{visible=e.isIntersecting;if(visible&&!frame)frame=requestAnimationFrame(paint)});
    io.observe(canvas);frame=requestAnimationFrame(paint);
    return ()=>{io.disconnect();ending=performance.now();if(!visible||reduced.matches){cancelAnimationFrame(frame);canvas.remove()}else if(!frame)frame=requestAnimationFrame(paint)};
  }
  let report;
  function trace(thread){
    const start=performance.now(),d=document.createElement('details');d.className='jc-trace live';
    d.innerHTML='<summary class="jc-trace-head"><canvas width="60" height="60" class="grok-orb" aria-hidden="true"></canvas><span class="jc-trace-txt">思考中</span><time></time></summary><ol></ol>';
    const orb=d.querySelector('canvas'),stopOrb=orbital(orb),clock=d.querySelector('time');
    const timer=setInterval(()=>{clock.textContent=Math.floor((performance.now()-start)/1000)+' 秒'},1000);
    thread.append(d);cat.classList.add('busy');play('thinking');
    const text=d.querySelector('.jc-trace-txt'),list=d.querySelector('ol');let current;
    const elapsed=t=>{const ms=performance.now()-t;return ms<1?'不足 1 毫秒':ms<1000?`${Math.round(ms)} 毫秒`:`${(ms/1000).toFixed(2)} 秒`};
    const scroll=()=>{thread.scrollTop=thread.scrollHeight};
    function task(label,detail=''){
      const li=document.createElement('li'),time=document.createElement('span'),info=document.createElement('small'),t=performance.now();
      const title=document.createElement('b');title.textContent=label;
      li.append(title,time,info);time.textContent='进行中';info.textContent=detail;list.append(li);
      orb.toggleAttribute('data-scan',label.includes('参考'));text.textContent=label.startsWith('DeepSeek')?'正在思考':label;scroll();
      if(d.open)list.scrollTop=list.scrollHeight;
      const item={update(value){info.textContent=value;li.title=value;if(value.includes('自动重试'))text.textContent=value},end(ok=true){time.textContent=(ok?'':'失败 · ')+elapsed(t);li.className=ok?'done':'failed';if(item===current)current=null}};
      current=item;return item;
    }
    report=task;
    return {task,work(source){text.textContent=source;play('working')},end(ok,changed=ok,cancelled=false){
      current?.end(ok);report=null;d.classList.remove('live');cat.classList.remove('busy');play('idle');
      text.textContent=`${cancelled?'已停止':ok?'已完成':'未完成'} · ${list.children.length} 步 · ${elapsed(start)}`;
      clearInterval(timer);clock.remove();stopOrb();d.open=false;
      scroll();
    }};
  }
  cat.onclick=()=>play('wave','idle');
  window.addEventListener('load',()=>setTimeout(()=>{if(!clip)play('wave','idle')},1100),{once:true});
  return {play,trace,step:label=>report?.(label)};
})();
