class Input extends AudioWorkletProcessor {
  constructor(){
    super()
    this.samples=new Int16Array(640) // 40 ms at 16 kHz
    this.n=0
  }
  process(inputs){
    for(const x of inputs[0][0] || []){
      this.samples[this.n++]=Math.max(-1,Math.min(1,x))*32767
      if(this.n===this.samples.length){
        this.port.postMessage(this.samples.buffer)
        this.n=0
      }
    }
    return true
  }
}
registerProcessor('mic',Input)
