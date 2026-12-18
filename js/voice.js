(function(root){
// 语音主方案：浏览器本地 Web Speech API（Chrome/Edge 中文连续识别）+ OpenDesign eco 纠错（/api/asr-fix）+ 浏览器原生朗读。
// 不再依赖 DeepSeek 官方付费语音接口。
let sharedCtx;

function unlockAudio() {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return undefined;
  if (!sharedCtx || sharedCtx.state === 'closed') sharedCtx = new Context();
  if (sharedCtx.state !== 'running') void sharedCtx.resume().catch(() => {});
  return sharedCtx;
}

function speechRecognitionCtor() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

async function correctTranscript(text, signal) {
  const clean = String(text || '').trim();
  if (!clean) return { text: '', corrected: false, ok: true };
  try {
    const r = await fetch('/api/asr-fix', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean }),
      signal
    });
    if (!r.ok) {
      let j = {}; try { j = await r.json(); } catch {}
      throw new Error(j.message || '语音纠错服务暂不可用');
    }
    const data = await r.json();
    return { text: (data.text || clean).trim(), corrected: !!data.corrected, ok: data.ok !== false, model: data.model || '' };
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    return { text: clean, corrected: false, ok: false, error: e.message || '纠错失败' };
  }
}

// 浏览器原生 Web Speech Synthesis 朗读（零外部费用，支持随时打断）
async function speak(text, { onLevel, signal } = {}) {
  const clean = String(text || '').trim();
  if (!clean) return;
  signal?.throwIfAborted();
  const synth = window.speechSynthesis;
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
    throw new Error('当前浏览器不支持朗读，文字已保留。');
  }
  synth.cancel();
  const utter = new SpeechSynthesisUtterance(clean);
  utter.lang = 'zh-CN';
  utter.rate = 1.06;
  const voices = synth.getVoices?.() || [];
  const zh = voices.find(v => /^zh[-_]CN/i.test(v.lang)) || voices.find(v => /^zh/i.test(v.lang));
  if (zh) utter.voice = zh;
  let timer = 0;
  const stopPulse = () => { if (timer) { clearInterval(timer); timer = 0; } onLevel?.(0); };
  const onAbort = () => { stopPulse(); synth.cancel(); };
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    await new Promise((resolve, reject) => {
      utter.onstart = () => {
        if (onLevel) timer = setInterval(() => onLevel(0.28 + Math.random() * 0.45), 90);
      };
      utter.onend = () => { stopPulse(); resolve(); };
      utter.onerror = (ev) => {
        stopPulse();
        if (signal?.aborted || ev.error === 'interrupted' || ev.error === 'canceled') resolve();
        else reject(new Error('朗读暂不可用'));
      };
      synth.speak(utter);
    });
  } finally {
    stopPulse();
    signal?.removeEventListener('abort', onAbort);
  }
}

// Markdown → 适合朗读的短文本（最多约 260 字，按句号截断）
function toSpeech(md) {
  const t = String(md || '').replace(/```[\s\S]*?```/g, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, '')
    .replace(/[#>*_`|~-]+/g, ' ').replace(/\n+/g, '。').replace(/\s+/g, ' ').replace(/。{2,}/g, '。').replace(/^[。\s]+/, '').trim();
  if (t.length <= 260) return { text: t, cut: false };
  const head = t.slice(0, 260); const k = Math.max(head.lastIndexOf('。'), head.lastIndexOf('！'), head.lastIndexOf('？'));
  return { text: (k > 80 ? head.slice(0, k + 1) : head + '…') + '详细内容我放在屏幕上了。', cut: true };
}
root.Voice={unlockAudio,speechRecognitionCtor,correctTranscript,speak:(line,options)=>speak(toSpeech(line).text,options)};})(window);
