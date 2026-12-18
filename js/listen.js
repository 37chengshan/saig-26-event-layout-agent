// libfvad runs locally. Only voiced utterances and their partials leave the browser.
window.Listen=(()=>{
  let dependencies,worklet;
  function prepare(){
    const assets=window.eventAssets;
    dependencies??=Promise.all([
      assets?WebAssembly.compile(Uint8Array.from(atob(assets.detector),c=>c.charCodeAt(0))):WebAssembly.compileStreaming(fetch('vendor/fvad.wasm')),
      assets?URL.createObjectURL(new Blob([assets.processor],{type:'application/javascript'})):'js/mic-worklet.js'
    ]).catch(e=>{dependencies=null;throw e});
    return dependencies;
  }
  if(window.eventAssets){
    const warm=()=>prepare().catch(()=>{});
    if(window.requestIdleCallback)requestIdleCallback(warm,{timeout:1500});else window.addEventListener('load',warm,{once:true});
  }
  async function capture({ctx,signal,file,frame,end}){
    if(!ctx?.audioWorklet||(!file&&!navigator.mediaDevices?.getUserMedia))throw Error('请在 HTTPS 或本机浏览器打开语音。');
    const [module,url]=await prepare();
    worklet??=ctx.audioWorklet.addModule(url).catch(e=>{worklet=null;throw e});
    const [,instance]=await Promise.all([worklet,WebAssembly.instantiate(module)]);
    signal.throwIfAborted();
    let src,stream;
    if(file){
      if(file.size>10*1024*1024)throw Error('请选 10 MB 以内的录音。');
      src=ctx.createBufferSource();src.buffer=await ctx.decodeAudioData(await file.arrayBuffer());
      if(src.buffer.duration>90)throw Error('请选 90 秒内的录音。');
    }else{
      stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      stream.getTracks().forEach(t=>t.addEventListener('ended',end,{once:true}));
    }
    const lib=instance.exports,handle=lib.fvad_new(),ptr=lib.malloc(640);
    let proc;
    const close=()=>{
      if(proc){proc.port.close();proc.disconnect()}
      src?.disconnect();stream?.getTracks().forEach(t=>t.stop());
      if(file&&src){src.onended=null;src.stop()}
      lib.fvad_free(handle);lib.free(ptr);
    };
    try{
      if(!handle||!ptr||lib.fvad_set_sample_rate(handle,16000)||lib.fvad_set_mode(handle,2))throw Error('无法启动语音检测。');
      const pcm=new Int16Array(lib.memory.buffer,ptr,320);
      src??=ctx.createMediaStreamSource(stream);
      proc=new AudioWorkletNode(ctx,'event-pcm',{channelCount:1,channelCountMode:'explicit'});
      proc.port.onmessage=({data})=>{
        if(signal.aborted)return;
        pcm.set(data);let sum=0;for(const x of data)sum+=x*x;
        frame(data,lib.fvad_process(handle,ptr,320)===1,Math.sqrt(sum/320)/32768);
      };
      signal.throwIfAborted();src.connect(proc);proc.connect(ctx.destination);
      if(file){src.onended=end;src.start()}
      signal.addEventListener('abort',close,{once:true});
    }catch(e){close();throw e}
  }
  function bind({form,draft,status,cancel}){
    const $=s=>document.querySelector(s),mic=$('.mic'),call=$('#voiceCall'),wave=$('#wave'),caption=$('#listening'),fileInput=$('#recording'),cat=$('.cat');
    const bars=Array.from({length:45},()=>wave.appendChild(document.createElement('i')));
    let session,speech,held,working=false;
    function level(value){
      cat.style.setProperty('--voice',value);
      for(let i=0;i<bars.length;i++){
        const centre=(i-22)/10;
        const height=2+Math.round(8*value*Math.exp(-centre*centre)*(.65+.35*Math.sin(i*3+performance.now()/90)))*3;
        bars[i].style.height=height+'px';
      }
    }
    function phase(state,label){
      form.dataset.voice=state;caption.textContent=label;cat.dataset.voice=state;
      Qingqing.play(({listening:'waiting',hearing:'peek',processing:'thinking',speaking:'wave'})[state]||'idle');
    }
    function interrupt(){speech?.abort();speech=null;level(0)}
    function stop(note=''){
      interrupt();session?.abort();session=null;draft.readOnly=false;
      delete form.dataset.voice;delete cat.dataset.voice;caption.textContent='';
      call.textContent='语音对话';call.setAttribute('aria-pressed','false');mic.setAttribute('aria-pressed','false');
      if(!working)Qingqing.play('idle');if(note)status.textContent=note;
    }
    function listen(){phase('listening',session.file?'正在听录音':'正在听…')}
    async function read(text){
      if(!text||!session&&!$('#speak').checked)return;
      interrupt();const ticket=speech=new AbortController();
      if(session)phase('speaking','晴晴在说 · 可以打断');
      try{await Voice.speak(text,{signal:ticket.signal,onLevel:level})}
      catch{if(!ticket.signal.aborted)status.textContent='朗读暂不可用，文字已保留。'}
      finally{if(ticket===speech){speech=null;if(session){if(session.exhausted)stop();else listen()}}}
    }
    function submitting(){working=true;interrupt();if(session)phase('processing','晴晴在思考…')}
    function answered(text,interrupted){working=false;if(interrupted)return;if(!text){stop();return}void read(text)}
    async function start(loop,file){
      if(session){if(session.loop||loop)stop();else session.finish();return}
      if(file){
        status.textContent='当前版本使用浏览器实时语音识别，暂不支持导入离线录音文件，请直接开启语音对话或文字输入。';
        return;
      }
      const SR=Voice.speechRecognitionCtor();
      if(!SR){
        status.textContent='当前浏览器不支持语音，请用 Chrome。';
        return;
      }
      if(working)cancel(true);
      interrupt();const ctx=Voice.unlockAudio(),run=session=new AbortController();
      const {signal}=run;run.loop=loop;run.file=null;
      const prefix=draft.value.trim();draft.readOnly=true;
      call.textContent=loop?'结束对话':'取消';call.setAttribute('aria-pressed',String(loop));mic.setAttribute('aria-pressed','true');
      phase('listening','正在开启语音识别…');
      let voiced=0,quiet=0,active=false,finalizing=false,opened=false,release=false,rec=null,silenceTimer=0;
      let committed='',interim='',spokenAt=0;
      function clearSilence(){if(silenceTimer){clearTimeout(silenceTimer);silenceTimer=0}}
      function resetUtterance(){committed='';interim='';voiced=0;quiet=0;active=false;clearSilence();level(0)}
      function write(text){draft.value=prefix&&!loop?prefix+text:text;draft.scrollTop=draft.scrollHeight}
      function currentText(){return (committed+interim).trim()}
      async function finish(){
        if(!opened){release=true;return}
        if(signal.aborted||finalizing||working)return;
        const raw=currentText();
        if(!raw){
          if(!loop)stop('没有听到完整的话，请再说一次。');
          else resetUtterance();
          return;
        }
        finalizing=true;clearSilence();resetUtterance();
        phase('processing','正在核对文字…');
        try{
          const res=await Voice.correctTranscript(raw,AbortSignal.any([signal,AbortSignal.timeout(9000)]));
          if(signal.aborted)return;
          const text=(res.text||raw).trim();
          if(!text)throw Error('没有识别到文字。');
          write(text);
          if(!res.ok)status.textContent='模型纠错暂不可用，已使用本地识别文字。';
          if(loop){
            form.requestSubmit();
            if(!working)stop('请检查文字和需求后手动发送。');
          }else{
            stop('请检查文字后发送。');draft.focus();
          }
        }catch(e){
          if(!signal.aborted)stop(e.name==='TimeoutError'?'语音识别纠错超时，请重试。':'识别失败，请检查文字或重新说。');
        }finally{finalizing=false}
      }
      run.finish=finish;
      function scheduleFinish(){
        clearSilence();
        silenceTimer=setTimeout(()=>{if(!signal.aborted&&!finalizing&&!working&&currentText())void finish()},950);
      }
      function startRec(){
        if(signal.aborted)return;
        rec=new SR();
        rec.lang='zh-CN';rec.continuous=true;rec.interimResults=true;rec.maxAlternatives=1;
        rec.onstart=()=>{
          if(signal.aborted)return;
          opened=true;
          if(!active&&!working&&!speech)listen();
          if(release){release=false;void finish()}
        };
        rec.onresult=e=>{
          if(signal.aborted||finalizing)return;
          if(working)cancel(true);
          if(speech)interrupt();
          let fin='',tmp='';
          for(let i=e.resultIndex;i<e.results.length;i++){
            const r=e.results[i],t=r[0]?.transcript||'';
            if(r.isFinal)fin+=t;else tmp+=t;
          }
          if(fin)committed+=fin;
          interim=tmp;
          const text=currentText();
          if(text){
            active=true;spokenAt=performance.now();
            phase('hearing','正在听 · 实时转写中');
            write(text);
            scheduleFinish();
            if(fin&&!tmp)scheduleFinish();
          }
        };
        rec.onerror=e=>{
          if(signal.aborted)return;
          if(e.error==='no-speech'||e.error==='aborted')return;
          const map={
            'not-allowed':'麦克风未获允许，请在浏览器允许麦克风权限或改用文字。',
            'audio-capture':'未检测到可用麦克风，请检查录音设备。',
            'service-not-allowed':'浏览器语音识别服务未开启，请用 Chrome 并在 HTTPS 下打开。',
            'network':'浏览器语音识别网络异常，请稍后重试或改用文字。'
          };
          stop(map[e.error]||`语音识别失败（${e.error||'未知错误'}），请重试。`);
        };
        rec.onend=()=>{
          if(signal.aborted)return;
          if(loop){
            if(currentText()&&!finalizing&&!working)void finish();
            setTimeout(()=>{if(!signal.aborted&&session===run){try{startRec()}catch{stop('语音识别已中断，请重新开启。')}}},180);
          }else if(!finalizing){
            if(currentText())void finish();else stop('没有听到完整的话。');
          }
        };
        rec.start();
      }
      signal.addEventListener('abort',()=>{clearSilence();try{rec?.abort()}catch{}},{once:true});
      // 本地 libfvad VAD 与声波并行运行：用于音量动画、晴晴朗读/思考时的即时打断和静音断句
      function frame(_data,talk,rms){
        if(finalizing||signal.aborted)return;
        const loud=talk&&rms>(speech||working ? .045 : .004);
        if(!speech||active)level(Math.min(1,rms*12));
        if(loud){
          voiced++;quiet=0;
          if(voiced>=(speech||working?14:4)){
            if(working)cancel(true);
            if(speech)interrupt();
            if(!active){active=true;phase('hearing','正在听…')}
          }
        }else{
          voiced=Math.max(0,voiced-1);
          if(active){
            quiet++;
            if(quiet>=39&&currentText()&&performance.now()-spokenAt>350){void finish();return}
          }
        }
      }
      try{
        startRec();
        // VAD 声波/打断辅助并行开启；若无硬件麦克风权限错误则由 rec.onerror 统一提示
        capture({ctx,signal,file:null,frame,end(){}}).catch(()=>{});
      }catch(e){
        if(!signal.aborted)stop(e.name==='NotAllowedError'?'麦克风未获允许，请检查权限或改用文字。':'无法开启浏览器语音识别，请用 Chrome 重试。');
      }
    }
    document.addEventListener('keydown',e=>{if(e.target===draft&&draft.readOnly&&e.key==='Enter'){e.preventDefault();e.stopPropagation()}},true);
    mic.onpointerdown=e=>{held=performance.now();mic.setPointerCapture(e.pointerId);void start(false)};
    mic.onpointerup=()=>{if(session&&!session.loop&&performance.now()-held>370)void session.finish()};
    mic.onpointercancel=()=>stop();mic.onclick=e=>{if(!e.detail)void start(false)};
    call.onclick=()=>start(true);$('#importVoice').onclick=()=>fileInput.click();
    fileInput.onchange=()=>{const file=fileInput.files[0];fileInput.value='';if(file)void start(true,file)};
    $('#speak').onchange=e=>{if(e.target.checked)Voice.unlockAudio();else if(!session)interrupt()};
    $('#fresh').addEventListener('click',()=>stop());
    window.addEventListener('pagehide',()=>stop());
    document.addEventListener('visibilitychange',()=>{if(document.hidden&&(session||speech))stop('离开页面，语音已停止。')});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&session)stop()});
    return {submitting,answered,stop};
  }
  return {bind};
})();
