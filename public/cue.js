const $=id=>document.getElementById(id)
const copy=$('copy'),stage=$('stage'),main=document.querySelector('main'),area=document.querySelector('#editor textarea')
const demo=`Welcome to your first take.
Read at your own pace. The words will move with you.

Take a breath. When you pause, the words wait for you.

Try reading this sentence a little faster. Now slow down again.

To start over, say “Prompter” followed by the word “top.”

Pause here, then try it.

Tap Script to paste your own words.`
const PACE=140 // words per minute, a comfortable speed for reading to camera
let script=localStorage.cueScript||demo
let size=Number(localStorage.cueSize)||Math.round(Math.max(28,Math.min(innerWidth*.055,innerHeight*.10,68)))
let paragraphs=[],pos=0,units=[],nodes=[],lines=[],paused=false,session=null,timer
let lit=0,matching=false,walk // the lit word trails pos while the highlight catches up
const calm=matchMedia('(prefers-reduced-motion: reduce)')
function note(msg){
  $('note').textContent=msg
  $('note').hidden=false
  clearTimeout(timer)
  timer=setTimeout(()=>$('note').hidden=true,3500)
}
function render(place=0){
  copy.replaceChildren()
  nodes=[]; paragraphs=[]; let boundary=true
  for(const [i,paragraph] of script.split(/\n/).entries()){
    if(i)copy.append(document.createElement('br'))
    if(!paragraph.trim()){boundary=true;continue}
    if(boundary || !/\n\s*\n/.test(script))paragraphs.push(nodes.length)
    boundary=false
    for(const word of paragraph.match(/\S+/g)||[]){
      const span=document.createElement('span')
      span.textContent=word
      span.dataset.i=nodes.length
      copy.append(span,' ')
      nodes.push(span)
    }
  }
  units=Match.units(nodes.map(node=>node.textContent))
  pos=place
  matching=false
  forget()
  layout()
}
function layout(){
  copy.style.fontSize=size+'px'
  $('cue').style.marginTop=(size*.68-$('cue').offsetHeight/2)+'px'
  lines=[]
  for(let i=0;i<nodes.length;i++){
    const y=nodes[i].offsetTop
    if(!i||y!==lines.at(-1).y)lines.push({y,i})
  }
  show()
}
function show(matched=false){
  pos=Math.max(0,Math.min(nodes.length-1,pos))
  matching=matched
  clearTimeout(walk)
  // Vosk often delivers several words at once. Light them in turn.
  const behind=pos-lit
  if(matched&&!calm.matches&&behind>1&&behind<=12){
    const step=()=>{
      lit++
      paint()
      if(lit<pos)walk=setTimeout(step,Math.min(60,240/behind))
    }
    step()
  }else{
    lit=pos
    paint()
  }
  publish()
}
function paint(){
  const line=lines.findLastIndex(l=>l.i<=lit)
  copy.style.transform='translateY('+(lines[0].y-lines[line].y)+'px)'
  const end=lines[line+1]?.i??nodes.length
  nodes.forEach((node,i)=>{
    const cls=i<lines[line].i?'past':i<end?(matching&&i===lit?'matched current':'current'):''
    if(node.className!==cls)node.className=cls
  })
  $('bar').style.width=100*(lit+1)/nodes.length+'%'
}
// Move by hand or by command. Speech from before the move no longer counts.
function seek(i){
  pos=i
  matching=false
  forget()
  show()
}
function move(n){
  const line=lines.findLastIndex(l=>l.i<=pos)
  seek(lines[Math.max(0,Math.min(lines.length-1,line+n))].i)
}
function status(){
  $('status').textContent=!session?'Mic off':paused?'Paused':'Listening'
  main.classList.toggle('on',!!session)
  $('start').hidden=!!session
  $('stop').hidden=!session
  publish()
}
function command(action,n=1,unit='line'){
  let message
  if(action==='pause'||action==='resume'){
    paused=action==='pause'
    message=paused?'Paused · Mic on':'Following'
  }else if(action==='restart'||action==='bottom'){
    seek(action==='restart'?0:lines.at(-1).i)
    message=action==='restart'?'Back to start':'Last line'
  }else{
    const delta=action==='up'?-n:n
    if(unit==='paragraph'){
      const current=paragraphs.findLastIndex(i=>i<=pos)
      seek(paragraphs[Math.max(0,Math.min(paragraphs.length-1,current+delta))])
    }else move(delta)
    message=n===0?'Paragraph start':(delta<0?'↑ ':'↓ ')+n+' '+unit+(n===1?'':'s')
  }
  status()
  note(message)
}

function parseCommand(raw){
  const s=raw.replace(/^(?:(?:please|can you|could you|would you|let's|just) )+/,'')
    .replace(/ please$/,'').replace(/^(?:take me|bring me|scroll|jump|move|go|skip|head|return|rewind)(?: me)? /,'')
    .replace(/^(?:all the way |back |up |down )*(?:to )?(?:the |very )*(top|bottom|beginning|end|start)(?: of (?:the |my )?script)?$/,'$1')
  if(/^(top|beginning|start|restart|start over|from the top|reset)$/.test(s))return ['restart']
  if(/^(bottom|end)$/.test(s))return ['bottom']
  if(/^(pause|stop|hold|hold on|stop scrolling|pause scrolling)$/.test(s))return ['pause']
  if(/^(resume|continue|keep going|start following|start scrolling)$/.test(s))return ['resume']
  if(/^(?:(?:back )?to (?:the )?(?:start|beginning) of (?:this|the|the current) paragraph|(?:restart|repeat|start) (?:this|the|the current) paragraph(?: over)?)$/.test(s))return ['up',0,'paragraph']
  const numbers={a:1,one:1,two:2,to:2,too:2,three:3,four:4,for:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10}
  const move=s.replace(/^(?:back )?to (?:the )?(previous|next|last) /,'$1 ')
    .replace(/^(?:back )?up /,'up ').replace(/^(back|down|up|forward) by /,'$1 ')
    .replace(/^(.+?) (up|down|back|forward)$/,'$2 $1')
    .match(/^(up|back|backwards?|previous|last|down|forward[s]?|next)(?: (\w+))?(?: (lines?|paragraphs?))?$/)
  if(!move)return null
  let [,dir,count,unit]=move
  if(!unit&&/^(lines?|paragraphs?)$/.test(count)){unit=count;count=null}
  if(count&&!Object.hasOwn(numbers,count))return null
  if(!unit&&['to','for'].includes(count))return null
  return [/^(up|back|previous|last)/.test(dir)?'up':'down',numbers[count]||1,unit?.startsWith('paragraph')?'paragraph':'line']
}
// Speech since the last move. `spoken` holds the current utterance and `context` the words before it.
let spoken=[],context=[],fresh=0,longest=0
// For riffs, keep the finished words since the last settled place, spelled as they were recognized.
let spelled=[],trail=[],anchor=0,mark=0,rambling=false
const LONGEST=600 // words in a riff. Anything longer is conversation.
function forget(){
  context=[]
  fresh=mark=spoken.length
  trail=[]
  rambling=false
  // The current word has been read if speech led here, but not after a click or a command.
  anchor=units.length?unit()+(matching?1:0):0
}
function unit(){
  const i=units.findIndex(u=>u.node>=pos)
  return i<0?units.length-1:i
}
// Follow one heard word. Only new speech may pull the reader back, since a
// revised or shortened partial can briefly end on words already read.
function follow(k,latest,final){
  if(k<fresh)return false
  const heard=[...context,...spoken.slice(fresh,k+1)].slice(-Match.RECENT)
  const target=Match.align(units,unit(),heard,{unfinished:latest&&!final,back:latest&&spoken.length>longest})
  if(target<0)return false
  if(target<unit()){
    // Reading an earlier line again starts a new take from there.
    trail=[]
    rambling=false
    anchor=target+1
    mark=k+1
  }
  pos=units[target].node
  return true
}
let pending=null
const historyStack=[]
const review=$('review')
function sentences(){
  const starts=[0],boundaries=new Set(paragraphs)
  for(let i=1;i<nodes.length;i++){
    const last=nodes[i-1].textContent
    if(boundaries.has(i)||(/[.!?…]["'”’)\]]*$/.test(last)&&!/^(Mr|Ms|Mrs|Dr|Prof|e\.g|i\.e)\.$/i.test(last)))starts.push(i)
  }
  return starts
}
function editRange(which,unit){
  let starts
  if(unit==='paragraph')starts=paragraphs
  else if(unit==='line')starts=lines.map(l=>l.i)
  else starts=sentences()
  const index=starts.findLastIndex(i=>i<=pos)+(which==='next'?1:['previous','last'].includes(which)?-1:0)
  if(index<0||index>=starts.length)return null
  return [starts[index],starts[index+1]??nodes.length]
}
const EDIT=/^(remove|delete|cut out|cut|take out|get rid of|replace|change|rewrite) (?:(?:that|the) )?(?:(this|that|it|current|last|previous|next|the) )?(part|bit|line|sentence|paragraph|this|that|it)(?: out)?(?: (?:with|to|so it says) (.+))?$/
const CANCEL=/^(cancel|never mind|nevermind|keep it|discard)$/
const CONFIRM=/^(confirm|apply|do it|save|yes)$/
const UNDO=/^(undo|undo that|undo last edit|undo the last edit|put it back)$/
function propose(raw){
  const match=raw.match(EDIT)
  if(!match)return false
  const [,verb,which,target,dictation]=match
  const replace=['replace','change','rewrite'].includes(verb)
  if(replace!==!!dictation){note('Try “Prompter, replace this sentence with…”');return true}
  const unit=['paragraph','line'].includes(target)?target:'sentence'
  const range=editRange(which,unit)
  if(!range){note('No '+which+' '+unit);return true}
  const [first,end]=range
  const tokens=Array.from(script.matchAll(/\S+/g))
  const from=tokens[first].index,to=tokens[end-1].index+tokens[end-1][0].length
  const original=script.slice(from,to)
  let insert=''
  if(replace){
    insert=dictation.replace(/\bi\b/g,'I')
    if(unit!=='line'||/^[A-Z]/.test(original))insert=insert[0].toUpperCase()+insert.slice(1)
    insert+=original.match(/[.?!]$/)?.[0]||''
  }
  let next=script.slice(0,from)+insert+script.slice(to)
  if(!replace){
    const left=script.slice(0,from),right=script.slice(to)
    const gap=[left.match(/\s*$/)[0],right.match(/^\s*/)[0]]
    next=(left.trimEnd()+gap.sort((a,b)=>b.length-a.length)[0]+right.trimStart()).trim()
  }
  if(!next){note('That would remove the whole script. Use Script to clear it.');return true}
  pending={script:next,pos:first}
  $('question').textContent=(replace?'Replace ':'Remove ')+unit+'?'
  $('original').textContent=original
  $('replacement').textContent=insert
  $('replacement').hidden=!replace
  $('apply').textContent=replace?'Replace':'Remove'
  review.showModal()
  publish()
  return true
}
function dismiss(){
  pending=null
  review.close()
  publish()
}
function restore(state){
  localStorage.cueScript=state.script
  script=state.script
  render(state.pos)
}
function remember(state){
  historyStack.push(state)
  if(historyStack.length>100)historyStack.shift()
  $('undo').hidden=false
}
function applyEdit(){
  if(!pending)return
  remember({script,pos})
  restore(pending)
  dismiss()
  note('Saved · Say “Prompter, undo” to restore')
}
function undoEdit(){
  if(!historyStack.length)return note('No voice edits to undo')
  const state=historyStack.pop()
  if(state.riff)rewrite(state.script,state.riff.first,state.riff.added,state.riff.removed)
  else restore(state)
  $('undo').hidden=!historyStack.length
  note(state.riff?'Riff undone':'Edit undone')
}
// Change the script around the reader without moving them off the word they are on.
function rewrite(next,first,removed,added){
  const place=pos<first?pos:pos<first+removed?Math.max(0,first+added-1):pos-removed+added
  const read=matching
  localStorage.cueScript=script=next
  still(()=>{
    render(place)
    matching=read
    forget()
    show(read)
  })
}
// Text added above the reader should not make the page slide.
function still(change){
  copy.style.transition='none'
  change()
  copy.offsetHeight
  copy.style.transition=''
}
let riffing=localStorage.cueRiff==='true'
// Recognized speech has no punctuation or capitals, so borrow them from the place it lands.
function phrase(words,opens,closes){
  const kept=words.filter((word,i)=>word&&!/^(um|uh|uhm|er|erm|hm|hmm|mm)$/.test(word)&&word!==words[i-1])
  let text=kept.join(' ').replace(/\bi\b/g,'I')
  if(opens)text=text[0].toUpperCase()+text.slice(1)
  return text+closes
}
function applyRiff({from,to,words}){
  const starts=sentences()
  const after=(list,i)=>list.find(start=>start>i)??nodes.length
  let first=from?units[from-1].node+1:0,end=first
  if(to>from){
    // Replace what was passed over, but only as much as the riff could stand in for.
    const most=words.length*2+4
    first=units[from].node
    end=Math.min(units[to-1].node+1,after(paragraphs,first))
    if(end-first>most)end=Math.min(end,after(starts,first))
    if(end-first>most)first=end=after(starts,first)
  }
  const tokens=Array.from(script.matchAll(/\S+/g))
  const closing=end===nodes.length||starts.includes(end)
  const mark=end>first?tokens[end-1][0].match(/[.?!…,;:](?=["'”’)\]]*$)/)?.[0]:''
  const text=phrase(words,starts.includes(first)||first===nodes.length,mark||(closing?'.':''))
  const added=text.split(' ').length
  let next
  if(end>first)next=script.slice(0,tokens[first].index)+text+script.slice(tokens[end-1].index+tokens[end-1][0].length)
  else if(first){
    const cut=tokens[first-1].index+tokens[first-1][0].length
    next=script.slice(0,cut)+' '+text+script.slice(cut)
  }else next=script.slice(0,tokens[0].index)+text+' '+script.slice(tokens[0].index)
  remember({script,pos,riff:{first,removed:end-first,added}})
  rewrite(next,first,end-first,added)
  return text
}
// Run after each pause in speech. A riff goes in once the reader is back on the script.
function saveRiffs(){
  if(trail.length>LONGEST){
    // Keep just enough to notice the return.
    trail=trail.slice(-100)
    rambling=true
  }
  const {found,unit:settled,heard}=Match.riffs(units,anchor,trail.map(({word})=>word))
  if(rambling&&heard){
    if(found[0]?.from===anchor)found.shift()
    rambling=false
  }
  const left=trail.slice(heard),tail=units.length-settled,said=trail
  let text=''
  // Work backward so that earlier places keep their numbers.
  for(const {from,to,start,end} of found.reverse())text=applyRiff({from,to,words:said.slice(start,end).map(({raw})=>raw)})
  trail=left
  anchor=units.length-tail
  if(found.length)note('Riff saved · '+(text.length>42?text.slice(0,40)+'…':text))
}
$('riff').ariaPressed=String(riffing)
$('riff').onclick=()=>{
  riffing=!riffing
  $('riff').ariaPressed=String(riffing)
  localStorage.cueRiff=riffing
  trail=[]
  rambling=false
  mark=spoken.length
  anchor=unit()+(matching?1:0)
  note(riffing?'Riffs will change your script':'Script stays as written')
}
$('apply').onclick=applyEdit
$('keep').onclick=dismiss
$('undo').onclick=undoEdit
review.oncancel=dismiss
function tidy(raw){
  return raw.replace(/^(?:(?:oh|uh|um|all|okay|please|can you|could you|would you|let's|lets|let us|just) )+/,'').replace(/ please$/,'')
}
function isCommand(raw,reviewing=pending){
  const clean=tidy(raw)
  if(reviewing)return CANCEL.test(clean)||CONFIRM.test(clean)
  return UNDO.test(clean)||EDIT.test(clean)||!!parseCommand(raw)
}
function handleCommand(raw,canConfirm){
  const clean=tidy(raw)
  if(pending){
    if(CANCEL.test(clean))dismiss()
    else if(canConfirm&&CONFIRM.test(clean))applyEdit()
    else $('hint').textContent='Say “Prompter, confirm” or “Prompter, cancel” after a pause.'
    return
  }
  if(UNDO.test(clean))return undoEdit()
  if(propose(clean))return
  const parsed=parseCommand(raw)
  if(parsed)command(...parsed)
  else if(raw)note('Try “Prompter, back one paragraph”')
}

// Vosk also hears “prompter” as these phrases. All but the first are ordinary
// English, so they only count in front of a complete command.
const WAKE=/\b(prompter|prompters|prompt her|prompt or|prompted|from to|prompt to(?= (?:replace|change|remove|cut|delete)))\b/
let previous='',executed=0,fired=-2,carry='',expires=0,began=0
function newUtterance(){
  previous='';executed=0;fired=-2
  spoken=[];spelled=[];fresh=mark=0;longest=0
}
// Find “Prompter, up” in the script around the reading position. Reading it aloud is not a command.
function quoted(wake,raw,from){
  const said=Match.hear(raw)
  for(let i=from;i<=unit()+6;i++){
    for(const name of [['prompter'],Match.hear(wake)]){
      const matched=Match.agree(units,i,[...name,...said])-name.length
      if(matched===said.length||(matched>=0&&!isCommand(raw)))return i
    }
  }
  return -1
}
function transcript(text,final){
  if($('editor').open)return
  if(!previous){
    if(Date.now()>expires)carry=''
    began=unit()
  }
  const full=(carry+' '+text).trim()
  const parts=full.replace(/\btele prompter/g,'teleprompter').split(WAKE)
  const prior=spoken,commands=[]
  let same=true,moved=false,from=began
  spoken=[];spelled=[]
  const read=phrase=>{
    const words=Match.hear(phrase)
    for(const raw of phrase.split(/\s+/))Match.hear(raw).forEach((_,i)=>spelled.push(i?'':raw))
    words.forEach((word,i)=>{
      const k=spoken.push(word)-1
      if(same&&word===prior[k])return
      same=false
      if(!pending&&!paused&&follow(k,i===words.length-1,final))moved=true
    })
    if(pending||paused)forget()
  }
  read(parts[0])
  for(let i=1;i<parts.length;i+=2){
    const wake=parts[i],raw=parts[i+1].trim(),open=commands.at(-1)
    const inScript=open||pending||paused?-1:quoted(wake,raw,from)
    if(inScript>=0){
      // Hold a bare wake word until the next words show whether it was read or meant.
      if(raw){read('prompter '+raw);from=inScript+1}
    }else if(wake==='prompter'||(isCommand(raw)&&(final||i+2<parts.length)&&!(open&&tidy(open.raw).match(EDIT)?.[4]))){
      if(open)open.complete=true
      commands.push({raw,at:parts.slice(0,i).join(' ').split(/\s+/).length,complete:final})
    }else if(open)open.raw+=' '+wake+' '+raw
    else read(wake+' '+raw)
  }
  if(moved)show(true)
  longest=Math.max(longest,spoken.length)
  previous=full
  // Wait for a pause or another wake word. "Back" may grow into "back two paragraphs".
  // Revisions can add, drop or shift words, so check both the order and the place of each command.
  // An extra wake word followed by filler must not shift the command count.
  // Count both grammars because a previous partial may have opened an edit preview.
  let count=0
  commands.forEach(({raw,at,complete})=>{
    if(!isCommand(raw,false)&&!isCommand(raw,true)){
      if(final&&commands.length===1)handleCommand(raw,false)
      return
    }
    const i=count++
    if(!complete||i<executed||at<=fired+1)return
    executed=i+1
    fired=at
    handleCommand(raw,final&&commands.length===1)
  })
  if(final){
    carry=parts.length>1&&!parts.at(-1).trim()?parts.at(-2):''
    expires=Date.now()+3000
    const recent=[...context,...spoken.slice(fresh)].slice(-Match.RECENT)
    if(riffing&&!pending&&!paused){
      for(let k=mark;k<spoken.length;k++)trail.push({word:spoken[k],raw:spelled[k]})
      if(trail.length)saveRiffs()
    }
    context=recent
    newUtterance()
  }
}
// A short history of mic levels, oldest on the left.
const levels=Array(24).fill(0)
function drawLevel(level){
  levels.push(level)
  levels.shift()
  const wave=$('wave'),ink=wave.getContext('2d'),middle=wave.height/2
  ink.clearRect(0,0,wave.width,wave.height)
  ink.fillStyle='#8cf3ca'
  levels.forEach((value,i)=>{
    const half=Math.max(1,value*middle)
    ink.fillRect(i*6,middle-half,4,half*2)
  })
}
// Sidecar disconnects on display sleep. Keep only a visible, listening reader awake.
async function keepReaderAwake(s){
  if(!s?.mic || s.lockPending || document.hidden || (s.lock && !s.lock.released))return
  s.lockPending=true
  try{
    const lock=await navigator.wakeLock.request('screen')
    if(session!==s || document.hidden)await lock.release()
    else s.lock=lock
  }catch{
    if(session===s&&!document.hidden)note('Screen may sleep · Wake lock unavailable')
  }finally{
    s.lockPending=false
  }
}
document.addEventListener('visibilitychange',()=>keepReaderAwake(session))
function stop(){
  if(pending)dismiss()
  const s=session
  session=null
  s?.lock?.release()
  s?.stream?.getTracks().forEach(t=>t.stop())
  clearInterval(s?.watch)
  $('heard').textContent=''
  levels.fill(0)
  s?.ctx.close()
  s?.ws?.close()
  paused=false;carry=''
  newUtterance()
  forget()
  main.classList.remove('focus')
  status()
}
async function start(){
  if(session)return
  const s=session={ctx:new AudioContext({sampleRate:16000})}
  status()
  $('status').textContent='Starting…'
  try{
    await s.ctx.resume()
    const stream=await navigator.mediaDevices.getUserMedia({audio:true})
    if(session!==s){stream.getTracks().forEach(t=>t.stop());return}
    s.stream=stream
    await s.ctx.audioWorklet.addModule('/mic.js')
    if(session!==s)return
    const ws=s.ws=new WebSocket('ws://'+location.host+'/voice')
    const mic=s.mic=new AudioWorkletNode(s.ctx,'mic')
    let peak=0,quiet=false
    const label=stream.getAudioTracks()[0].label.replace(/^Default - /,'')
    s.lastSignal=s.lastText=Date.now()
    $('heard').textContent=label+' · Read the white line'
    s.watch=setInterval(()=>{
      if(Date.now()-s.lastSignal>3500)$('heard').textContent='No sound · Check '+label
      else if(Date.now()-s.lastText>5000)$('heard').textContent='Hearing sound · Read the white line'
    },500)
    mic.port.onmessage=e=>{
      if(session!==s||ws.readyState!==1)return
      const pcm=new Int16Array(e.data)
      let sum=0
      for(const x of pcm)sum+=x*x
      const rms=Math.sqrt(sum/pcm.length)/32768
      if(rms>0.001)s.lastSignal=Date.now()
      // Draw every other 40 ms chunk so the wave stays calm.
      peak=Math.max(peak,rms)
      if(quiet=!quiet){drawLevel(Math.min(1,Math.sqrt(peak)*3.5));peak=0}
      ws.send(e.data)
    }
    ws.onopen=()=>{
      if(session!==s)return
      keepReaderAwake(s)
      s.ctx.createMediaStreamSource(stream).connect(mic).connect(s.ctx.destination)
      status()
    }
    ws.onmessage=e=>{
      if(session!==s)return
      const [text,final]=JSON.parse(e.data)
      if(text){
        s.lastText=Date.now()
        $('heard').textContent='Heard “'+text.split(' ').slice(-5).join(' ')+'”'
      }
      transcript(text,final)
    }
    ws.onclose=()=>{if(session===s){stop();note('Lost connection. Reopen Cue on your Mac.')}}
  }catch(err){
    if(session===s){stop();note(err.name==='NotAllowedError'?'Allow the microphone in Chrome and Mac settings, then try again.':'Could not start microphone · '+err.name)}
  }
}
$('start').onclick=start
$('stop').onclick=stop
window.addEventListener('pagehide',stop)
$('help').onclick=()=>$('guide').showModal()
$('close').onclick=()=>$('guide').close()
function measure(){
  const count=Match.units(area.value.match(/\S+/g)||[]).length
  const seconds=Math.ceil(count/PACE*12)*5
  const time=[seconds>=60&&Math.floor(seconds/60)+' min',seconds%60&&seconds%60+' sec'].filter(Boolean).join(' ')
  $('length').textContent=count?count+(count===1?' word':' words')+' · about '+time:'No words yet'
}
area.oninput=measure
$('edit').onclick=()=>{area.value=script;measure();$('editor').showModal();area.select()}
$('cancel').onclick=()=>$('editor').close()
$('clear').onclick=()=>{area.value='';measure();area.focus()}
function useScript(value){
  historyStack.length=0
  $('undo').hidden=true
  script=value
  localStorage.cueScript=script
  render()
}
$('save').onclick=()=>{
  useScript(area.value.trim()||demo)
  $('editor').close()
}
$('reset').onclick=()=>command('restart')
function updateOrientation(){
  const x=$('mirror').ariaPressed==='true'?-1:1
  const y=$('vertical').ariaPressed==='true'?-1:1
  const transform='scale('+x+','+y+')'
  stage.style.transform=review.style.transform=transform
  $('note').style.transform='translateX(-50%) '+transform
}
for(const id of ['mirror','vertical']){
  const button=$(id)
  button.ariaPressed=String(localStorage.getItem('cue-'+id)==='true')
  button.onclick=()=>{
    button.ariaPressed=String(button.ariaPressed!=='true')
    updateOrientation()
    publish()
    localStorage.setItem('cue-'+id,button.ariaPressed)
  }
}
updateOrientation()
for(const [id,delta] of [['larger',4],['smaller',-4]]){
  $(id).onclick=()=>{size=Math.max(20,Math.min(120,size+delta));localStorage.cueSize=size;layout()}
}
$('focus').onclick=()=>main.classList.add('focus')
let y
stage.onpointerdown=e=>{y=e.clientY}
stage.onpointerup=e=>{
  const diff=(y-e.clientY)*($('vertical').ariaPressed==='true'?-1:1)
  if(Math.abs(diff)>25)move(Math.sign(diff)*Math.max(1,Math.round(Math.abs(diff)/(size*1.36))))
  else if(main.classList.contains('focus'))main.classList.remove('focus')
  else if(e.target.dataset.i!==undefined)seek(Number(e.target.dataset.i))
}
let wheel=0
stage.onwheel=e=>{wheel+=e.deltaY;if(Math.abs(wheel)>65){move(Math.sign(wheel));wheel=0}}
window.onkeydown=e=>{
  if($('editor').open&&(e.metaKey||e.ctrlKey)&&e.key==='Enter'){
    e.preventDefault()
    $('save').click()
    return
  }
  if(document.querySelector('dialog[open]'))return
  if(e.key.toLowerCase()==='s'&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.repeat){
    e.preventDefault()
    $('edit').click()
    return
  }
  if(e.key.toLowerCase()==='v'&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.repeat)$('vertical').click()
  if(e.key==='Escape')main.classList.remove('focus')
  if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();move(e.key==='ArrowUp'?-1:1)}
  if(e.code==='Space'&&!e.repeat){e.preventDefault();session?stop():start()}
}
const channel=new BroadcastChannel('cue-local-v1')
function setupReader(){
  $('pair').onclick=pair
  $('donePair').onclick=()=>$('pairing').close()
  $('unpair').onclick=()=>{unpair();$('pairing').close()}
  $('control').onchange=publish
  window.addEventListener('pagehide',unpair)

  const halo=$('halo')
  let fade
  document.addEventListener('pointermove',e=>{
    if(e.pointerType!=='mouse')return
    const parent=document.querySelector('dialog[open]')||document.body
    if(halo.parentNode!==parent)parent.append(halo)
    const rect=parent.getBoundingClientRect()
    // The preview is transformed for glass, so use its local coordinates.
    const flipped=parent===review
    const left=flipped&&$('mirror').ariaPressed==='true'?rect.right-e.clientX:e.clientX-rect.left
    const top=flipped&&$('vertical').ariaPressed==='true'?rect.bottom-e.clientY:e.clientY-rect.top
    halo.style.transform='translate('+ (flipped?left:e.clientX)+'px,'+ (flipped?top:e.clientY)+'px)'
    halo.hidden=false
    clearTimeout(fade)
    fade=setTimeout(()=>halo.hidden=true,1100)
  })
  document.documentElement.onpointerleave=()=>halo.hidden=true
  $('remoteButton').onclick=()=>window.open('/#remote','cueRemote','popup,width=720,height=780')
  channel.onmessage=({data})=>{
    const {action,value}=data
    let result=''
    if(action==='ping'||action==='load'){
      // Never replace an unsent draft on a heartbeat.
    }else if(document.querySelector('dialog[open]')){
      result='Close the open dialog on the prompter first.'
    }else if(action==='send'&&value?.trim()){
      useScript(value.trim())
      result='Script loaded'
    }else if(action==='focus')main.classList.toggle('focus')
    else if(['up','down','restart','pause','resume'].includes(action))command(action)
    channel.postMessage({state:$('status').textContent,paused,result,script:action==='load'?script:undefined})
  }
}
function setupRemote(){
  document.title='Cue • Mac remote'
  main.hidden=true
  $('remote').hidden=false
  window.onkeydown=null
  const draft=$('draft')
  draft.value=localStorage.cueScript||''
  let last=0
  function request(action){
    if(action==='send'&&!draft.value.trim()){
      $('result').textContent='Paste a script first.'
      return
    }
    channel.postMessage({action,value:action==='send'?draft.value:undefined})
  }
  function connected(on){
    for(const button of $('remote').querySelectorAll('button'))button.disabled=!on
    if(!on)$('linkState').textContent='Waiting for prompter'
  }
  channel.onmessage=({data})=>{
    if(!data.state)return
    last=Date.now()
    connected(true)
    $('linkState').textContent='Connected · '+data.state
    $('hold').textContent=data.paused?'Resume':'Pause'
    $('hold').dataset.action=data.paused?'resume':'pause'
    $('hold').disabled=data.state==='Mic off'
    if(data.script!==undefined){draft.value=data.script;$('result').textContent='Current script loaded'}
    if(data.result)$('result').textContent=data.result
  }
  draft.oninput=()=>$('result').textContent='Draft · ⌘ Enter to send'
  draft.onkeydown=e=>{
    if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();$('send').click()}
  }
  $('load').onclick=()=>request('load')
  $('send').onclick=()=>request('send')
  for(const button of document.querySelectorAll('[data-action]'))button.onclick=()=>request(button.dataset.action)
  connected(false)
  request('ping')
  setInterval(()=>{
    if(Date.now()-last>4000)connected(false)
    request('ping')
  },1500)
}
// The key lives only in this page. It lets the same link work again if the local server restarts.
let cast=null,castKey='',castRetry
function publish(){
  if(cast?.readyState!==1)return
  cast.send(JSON.stringify({script,pos,size,transform:stage.style.transform,matched:matching,
    edit:pending?[$('question').textContent,$('original').textContent,$('replacement').textContent]:null,
    control:$('control').checked,listening:!!session,paused}))
}
function pair(){
  $('pairing').showModal()
  if(!cast)share()
}
function unpair(){
  const ws=cast
  castKey=''
  unshared()
  ws?.close()
}
function unshared(){
  cast=null
  clearTimeout(castRetry)
  $('pair').textContent='iPad'
  $('pair').ariaPressed='false'
  $('qr').hidden=true
  $('address').textContent=$('others').textContent=''
}
function share(){
  clearTimeout(castRetry)
  $('pairStatus').textContent=castKey?'Restarting display…':'Opening display…'
  const ws=cast=new WebSocket('ws://'+location.host+'/cast')
  ws.onopen=()=>ws.send(JSON.stringify({resume:castKey}))
  ws.onmessage=e=>{
    if(cast!==ws)return
    const data=JSON.parse(e.data)
    if(data.error){if(!castKey)note(data.error);$('pairStatus').textContent=data.error;return}
    if(data.action)return fromDisplay(data.action)
    if(data.url){
      castKey=new URL(data.url).hash.slice(1)
      $('qr').src=data.qr
      $('address').textContent=data.url
      $('others').textContent=data.others.length?'If that does not open, try '+data.others.join(' or '):''
      $('qr').hidden=false
      publish()
    }
    $('pairStatus').textContent=data.connected?'Display connected':'Scan with the iPad camera on the same Wi-Fi'
    $('pair').textContent=data.connected?'iPad ✓':'iPad …'
    $('pair').ariaPressed='true'
    if(data.connected)$('pairing').close()
  }
  ws.onclose=()=>{
    if(cast!==ws)return
    if(castKey){
      cast=null
      $('pair').textContent='iPad …'
      castRetry=setTimeout(share,1500)
      return
    }
    unshared()
    if($('pairStatus').textContent==='Opening display…')$('pairStatus').textContent='Could not start sharing'
  }
}
function fromDisplay(action){
  if(!$('control').checked||$('editor').open||pending)return
  if(action==='toggle'){if(session)command(paused?'resume':'pause')}
  else if(action==='back')command('up',1,'paragraph')
  else if(['restart','up','down'].includes(action))command(action)
}
// Page-turner pedals act as keyboards and send one of these pairs.
const PEDAL={ArrowUp:'up',ArrowLeft:'up',PageUp:'up',ArrowDown:'down',ArrowRight:'down',PageDown:'down',' ':'toggle',b:'back',Home:'restart'}
function displayOnly(){
  document.title='Cue • Wireless display'
  main.classList.add('focus')
  window.onkeydown=stage.onpointerdown=stage.onpointerup=stage.onwheel=null
  const key=location.hash.slice(1)
  const banner=$('connection'),controls=$('controls')
  const awake=new AbortController()
  let socket=null,retry,seen=0,delay=500,lost=0,ended=false,control=false,settle
  function message(text,brief=false){
    clearTimeout(settle)
    banner.textContent=text
    banner.classList.toggle('brief',brief)
    banner.hidden=false
  }
  function connect(){
    clearTimeout(retry)
    const ws=socket=new WebSocket('ws://'+location.host+'/watch')
    seen=Date.now()
    ws.onopen=()=>ws.send(key)
    ws.onmessage=e=>{
      if(socket!==ws)return
      seen=Date.now()
      const data=JSON.parse(e.data)
      if(data.script!==undefined)update(data)
    }
    ws.onclose=e=>{if(socket===ws)drop(e.code)}
  }
  function drop(code){
    socket=null
    allow(false)
    review.close()
    if([1008,4000,4001].includes(code)){
      ended=true
      awake.abort()
      copy.replaceChildren()
      return message('Display ended. Scan the latest QR code on the Mac.')
    }
    // Keep the words up through a short drop. A presenter may be mid-sentence.
    lost||=Date.now()
    if(Date.now()-lost<30000)message('Reconnecting to Mac…',nodes.length>0)
    retry=setTimeout(connect,delay)
    delay=Math.min(delay*2,4000)
  }
  function update(data){
    delay=500
    if(lost&&nodes.length){
      message('Connected',true)
      settle=setTimeout(()=>banner.hidden=true,1500)
    }else if(!banner.classList.contains('brief'))banner.hidden=true
    lost=0
    stage.style.transform=review.style.transform=data.transform
    const scaled=Math.max(22,Math.round(data.size*Math.min(1,innerWidth/1000)))
    if(script!==data.script||!nodes.length){
      script=data.script
      size=scaled
      still(()=>render(data.pos))
    }else if(size!==scaled){size=scaled;layout()}
    pos=data.pos
    show(data.matched)
    if(data.edit){
      $('question').textContent=data.edit[0]
      $('original').textContent=data.edit[1]
      $('replacement').textContent=data.edit[2]
      $('replacement').hidden=!data.edit[2]
      $('apply').parentElement.hidden=true
      if(!review.open)review.showModal()
    }else review.close()
    allow(data.control)
    $('toggle').textContent=data.paused?'Resume':'Pause'
    $('toggle').disabled=!data.listening
  }
  function allow(on){
    if(control===on)return
    control=on
    controls.hidden=!on
  }
  function press(action){
    if(control&&socket?.readyState===1)socket.send(action)
  }
  for(const button of controls.querySelectorAll('button'))button.onclick=()=>press(button.dataset.press)
  window.onkeydown=e=>{
    const action=PEDAL[e.key]
    if(!action||e.metaKey||e.ctrlKey||e.altKey)return
    e.preventDefault()
    if(!e.repeat||action==='up'||action==='down')press(action)
  }
  // Tap the script to clear the controls off the glass.
  stage.onpointerup=()=>{if(control)controls.hidden=!controls.hidden}
  window.onhashchange=()=>location.reload()
  if(!key)return message('Scan the QR code in Cue on your Mac.')
  message('Connecting to Mac…')
  keepDisplayAwake(awake.signal)
  new ResizeObserver(()=>{if(nodes.length)layout()}).observe(stage)
  const wake=()=>{if(!socket&&!ended&&!document.hidden)connect()}
  document.addEventListener('visibilitychange',wake)
  window.addEventListener('online',wake)
  // Wi-Fi can vanish without closing the socket. The Mac sends something every few seconds.
  setInterval(()=>{
    if(socket&&Date.now()-seen>9000){
      const ws=socket
      drop()
      ws.close()
    }
    if(lost&&!ended&&Date.now()-lost>=30000)message('Still trying to reach the Mac. Check that both devices are on the same Wi-Fi.')
  },1000)
  connect()
}
// Wake locks need HTTPS, which a local link does not have. WebKit keeps the display on while a
// video with sound plays, but not if it is muted or set to loop, so rewind a silent one by hand.
async function keepDisplayAwake(signal){
  const video=document.createElement('video'),hint=$('awake')
  video.playsInline=true
  video.disableRemotePlayback=true
  video.ontimeupdate=()=>{if(video.currentTime>5)video.currentTime=0}
  video.onpause=()=>hint.hidden=false
  video.onplaying=()=>hint.hidden=true
  const play=()=>{if(video.paused)video.play().catch(()=>{})}
  // Browsers only allow sound after a touch or a key press.
  for(const type of ['pointerup','touchend','keydown'])window.addEventListener(type,play,{signal})
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&video.currentTime)play()},{signal})
  signal.addEventListener('abort',()=>{
    video.onpause=video.onplaying=video.ontimeupdate=null
    video.pause()
    if(video.src)URL.revokeObjectURL(video.src)
    hint.hidden=true
  })
  try{
    // Safari streams video with range requests. A blob avoids needing them on the server.
    const response=await fetch('/awake.mp4',{signal})
    const blob=await response.blob()
    if(signal.aborted)return
    video.src=URL.createObjectURL(blob)
    hint.hidden=false
  }catch{}
}

if(location.port==='8770')displayOnly()
else if(location.hash==='#remote')setupRemote()
else{
  render()
  new ResizeObserver(layout).observe(stage)
  setupReader()
}
