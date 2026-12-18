// Convert the device sample clock to WebRTC VAD's 20 ms / 16 kHz PCM frames.
class PcmCapture extends AudioWorkletProcessor {
  constructor(){
    super();this.phase=0;this.sum=0;this.count=0;this.pos=0;this.frame=new Int16Array(320);
  }
  process(inputs){
    const mono=inputs[0]?.[0];if(!mono)return true;
    for(const x of mono){
      this.sum+=x;this.count++;this.phase+=16000;
      if(this.phase<sampleRate)continue;
      this.phase-=sampleRate;
      this.frame[this.pos++]=Math.round(Math.min(1,Math.max(-1,this.sum/this.count))*32767);
      this.sum=0;this.count=0;
      if(this.pos===320){this.port.postMessage(this.frame);this.pos=0}
    }
    return true;
  }
}
registerProcessor('event-pcm',PcmCapture);
