// Line up recognized speech with the script. Nothing here touches the page.
const Match=(()=>{
const REACH=160 // script words searched on each side of the current one
const RECENT=10 // heard words compared with the script
const FILLERS=new Set('um uh uhm er erm ah hm hmm mm like'.split(' '))
// Words too common to justify moving far on their own.
const COMMON=new Set([...FILLERS,...('a an and are as at be but by do for from had has have he her his i if in is it its '+
  'me my no not of on or our she so that the their them then there they this to two was we were what will with you your').split(' ')])
const HOMOPHONES=new Map(`to too two|for four fore|there their theyre|your youre|one won|eight ate|zero oh o
  |by buy bye|hear here|know no|knew new|right write rite|see sea|be bee|our hour|weather whether|where wear ware|which witch
  |whole hole|week weak|wait weight|way weigh|would wood|threw through|then than|peace piece|plain plane|principal principle
  |break brake|son sun|some sum|sale sail|scene seen|site sight cite|steal steel|tail tale|waste waist|meet meat|made maid
  |male mail|main mane|pair pear pare|passed past|role roll|root route|affect effect|accept except|cell sell
  |cent sent scent|dear deer|fair fare|flour flower|great grate|heard herd|higher hire|idle idol|knight night|lead led
  |lessen lesson|loan lone|none nun|allowed aloud|bare bear|board bored|capital capitol|complement compliment|course coarse
  |council counsel|die dye|find fined|guessed guest|key quay|need knead|not knot|pause paws|poor pour|real reel|sweet suite
  |stationary stationery|time thyme|toe tow|wholly holy|ok okay|mr mister|mrs missus|dr doctor|vs versus`
  .split('|').flatMap(group=>{const all=group.trim().split(/\s+/);return all.map(word=>[word,all[0]])}))
const sound=word=>HOMOPHONES.get(word)||word
const weight=word=>COMMON.has(word)?.5:1

const ONES='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const TENS='0 0 twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
const ORDINALS={one:'first',two:'second',three:'third',five:'fifth',eight:'eighth',nine:'ninth',twelve:'twelfth'}
function cardinal(n){
  for(const [size,name] of [[1e9,'billion'],[1e6,'million'],[1000,'thousand'],[100,'hundred']]){
    if(n>=size)return [...cardinal(Math.floor(n/size)),name,...(n%size?cardinal(n%size):[])]
  }
  if(n<20)return [ONES[n]]
  return [TENS[Math.floor(n/10)],...(n%10?[ONES[n%10]]:[])]
}
const ending=(spoken,change)=>[...spoken.slice(0,-1),change(spoken.at(-1))]
const ordinal=word=>ORDINALS[word]||word.replace(/y$/,'ie')+'th'
const plural=word=>word.replace(/y$/,'ie')+'s'

// Every common way to say a number, most likely first.
function readings(text){
  const [,currency,whole,decimal,suffix]=text.match(/^([$£€])?([\d,]+)(?:\.(\d+))?(st|nd|rd|th|s|%)?$/)
  const digits=whole.replace(/,/g,'')
  const each=number=>[...number].map(digit=>ONES[digit])
  if(digits.length>12||/^0\d/.test(digits))return [each(digits)]
  const n=Number(digits)
  let ways=[cardinal(n)]
  if(digits.length===4&&n%1000>=10){
    const low=n%100
    ways.push([...cardinal(Math.floor(n/100)),...(!low?['hundred']:low<10?['oh',ONES[low]]:cardinal(low))])
  }
  if(decimal){
    if(currency){
      const cents=cardinal(Number(decimal))
      return [[...ways[0],'dollars',...cents,'cents'],[...ways[0],'dollars',...cents],[...ways[0],...cents],[...ways[0],'point',...each(decimal)]]
    }
    ways=[[...ways[0],'point',...each(decimal)]]
  }else if(digits.length>2&&!suffix&&!currency)ways.push(each(digits))
  if(/^1(0{2}|0{3}|0{6}|0{9})$/.test(digits))ways.push(['a',...ways[0].slice(1)])
  if(suffix==='%')ways=ways.map(way=>[...way,'percent'])
  else if(suffix)ways=ways.map(way=>ending(way,suffix==='s'?plural:ordinal))
  if(currency)ways=ways.flatMap(way=>[[...way,{$:'dollars','£':'pounds','€':'euros'}[currency]],way])
  return ways
}

// Turn one written word into the lists of spoken words that could stand for it.
function forms(written){
  const text=written.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’‘]/g,'').replace(/(\d):00\b/g,'$1')
  const pieces=text.match(/[$£€]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:(?:st|nd|rd|th|s)\b|%)?|[a-z]+|&/g)||[]
  if(!pieces.length)return []
  let ways=[[]]
  for(const piece of pieces){
    const options=/\d/.test(piece)?readings(piece):[[piece==='&'?'and':piece]]
    ways=ways.flatMap(way=>options.map(option=>[...way,...option])).slice(0,12)
  }
  if(pieces.length>1&&!/[\d&]/.test(text))ways.push([pieces.join('')])
  return ways
}
const hear=text=>text.split(/\s+/).flatMap(word=>forms(word)[0]||[])
const units=words=>words.map((word,node)=>{
  const ways=forms(word)
  return {node,forms:ways,text:ways[0]?.join('')}
}).filter(unit=>unit.forms.length)

function distance(a,b){
  let row=Array.from({length:b.length+1},(_,j)=>j)
  for(let i=1;i<=a.length;i++){
    const next=[i]
    for(let j=1;j<=b.length;j++)next[j]=Math.min(row[j]+1,next[j-1]+1,row[j-1]+(a[i-1]===b[j-1]?0:1))
    row=next
  }
  return row[b.length]
}
// 1 for the same sound, about .7 to .9 for a near miss, otherwise 0.
function similar(a,b){
  if(a===b||sound(a)===sound(b))return 1
  const [short,long]=a.length<b.length?[a,b]:[b,a]
  if(short.length<4)return 0
  if(long.length-short.length<=3&&long.startsWith(short))return .75
  const allowed=Math.floor(long.length*.3)
  if(long.length-short.length>allowed)return 0
  const edits=distance(a,b)
  return edits<=allowed?1-edits/long.length:0
}
// Joined words lose their boundary, so accept only a close match.
function joined(a,b){
  if(a===b)return 1
  if(Math.min(a.length,b.length)<7)return 0
  const score=similar(a,b)
  return score>=.8?score:0
}

// Match a whole spoken form ending at heard[k]. “And” is optional inside numbers.
function fit(form,heard,k){
  let j=k,value=0,loss=0
  for(let f=form.length-1;f>=0;f--,j--){
    if(f<form.length-1)while(heard[j]==='and'&&form[f]!=='and')j--
    const score=j<0?0:similar(form[f],heard[j])
    if(!score)return null
    value+=score*weight(form[f])
    loss+=1-score
  }
  return {words:1,heard:k-j,value,loss}
}
// Ways the script ending at unit i can account for the speech ending at heard[k].
function steps(script,i,heard,k,unfinished){
  const unit=script[i],found=[]
  const add=(words,count,score)=>score&&found.push({words,heard:count,value:score*weight(unit.text),loss:1-score})
  for(const form of unit.forms){
    const whole=fit(form,heard,k)
    if(whole)found.push(whole)
    if(!unfinished)continue
    for(let n=1;n<form.length;n++){
      const part=fit(form.slice(0,n),heard,k)
      if(part)found.push(part)
    }
  }
  const word=heard[k]
  if(unfinished&&word.length>=3&&word.length*3>=unit.text.length&&unit.text.startsWith(word)&&word!==unit.text)add(1,1,.6)
  if(unit.text.length>=4){
    for(let n=2;n<=3&&n<=k+1;n++)add(1,n,joined(unit.text,heard.slice(k-n+1,k+1).join('')))
  }
  if(i&&word.length>=4)add(2,1,joined(script[i-1].text+unit.text,word))
  return found
}

// Find the script unit for the last heard word, or -1 to stay put.
// Each cell holds the best chain of matches ending at one unit and one heard word.
// `unfinished` marks a word still being spoken. `back` allows a return to an earlier line.
function align(script,pos,heard,{unfinished=false,back=false}={}){
  const end=heard.length-1
  if(end<0||!script.length)return -1
  const first=Math.max(0,pos-REACH),last=Math.min(script.length-1,pos+REACH)
  const grid=[]
  for(let i=first;i<=last;i++){
    grid[i]=[]
    for(let k=0;k<=end;k++){
      let best=null
      for(const step of steps(script,i,heard,k,unfinished&&k===end)){
        const from=i-step.words,before=k-step.heard
        // A long number is many spoken words but only one script word of evidence.
        const gain=i>pos?Math.min(step.words,step.value):0
        const chain={score:step.value,ahead:gain,run:step.words,loss:step.loss,value:step.value,
          // A chain is tied to the reader's place if it passes through it.
          tied:from<pos||(heard.length<RECENT&&before<1&&from<pos+2)}
        if(!best||chain.score>best.score)best=chain
        for(let j=before,missed=0;j>=0&&missed<=2;j--){
          for(let skipped=0;skipped<=2;skipped++){
            const prior=grid[from-skipped]?.[j]
            if(!prior)continue
            const score=prior.score+step.value-skipped*.5-missed*.3
            if(score<best.score)continue
            const unbroken=!skipped&&!missed
            best={score,ahead:prior.ahead+gain,tied:prior.tied,
              run:step.words+(unbroken?prior.run:0),
              loss:step.loss+(unbroken?prior.loss:0),
              value:step.value+(unbroken?prior.value:0)}
          }
          if(!FILLERS.has(heard[j]))missed++
        }
      }
      grid[i][k]=best
    }
  }
  const ends=[]
  for(let i=first;i<=last;i++)if(grid[i][end])ends.push([i,grid[i][end]])
  const behind=Math.max(0,...ends.filter(([i])=>i<pos).map(([,chain])=>chain.score))
  // Long moves need a near-perfect run of five words found nowhere else nearby.
  const certain=(i,chain)=>chain.run>=5&&chain.loss<=.6&&chain.value>=3&&
    ends.every(([other,rival])=>other===i||rival.score<=chain.score-1.5)
  let best=-Infinity,target=-1
  for(const [i,chain] of ends){
    const away=i-pos
    let allowed
    if(away<0)allowed=back&&certain(i,chain)
    else if(!away)allowed=true
    else if(away===1)allowed=chain.ahead>=(chain.tied?.35:1)
    else if(away<=3&&chain.tied)allowed=chain.ahead>=1
    else if(away<=18)allowed=chain.ahead>=(away<=6?1.5:2.5)&&chain.score>=behind
    else allowed=certain(i,chain)
    const score=chain.score-Math.min(18,Math.max(0,away))*.06
    if(allowed&&score>best){best=score;target=i}
  }
  return target
}
// Count how many spoken words agree exactly with the script starting at a unit.
function agree(script,start,spoken){
  let n=0
  for(let i=start;i<script.length&&n<spoken.length;i++){
    for(const word of script[i].forms[0]){
      if(n===spoken.length)break
      if(sound(word)!==sound(spoken[n]))return n
      n++
    }
  }
  return n
}

// Riffs: words the reader added or swapped in before returning to the script.
const RIFF=4 // fewer new words than this is a stumble or a recognition error
const AHEAD=160 // script words searched for the place where the reader returned
// Pair up heard words with the script from `start` on. Starting a run of matches has a cost,
// so a stray “the” inside a riff does not count as reading.
function pair(script,start,heard){
  const rows=Math.min(script.length-start,AHEAD),cols=heard.length
  const run=[],rest=[]
  for(let i=0;i<=rows;i++){
    run.push(Array(cols+1).fill(null))
    rest.push(Array(cols+1).fill(null))
    for(let k=0;k<=cols;k++){
      let best=i||k?null:{score:0}
      const consider=(cell,cost)=>{if(cell&&(!best||cell.score-cost>best.score))best={...cell,score:cell.score-cost}}
      if(k)consider(rest[i][k-1],0)
      if(i)consider(rest[i-1][k],.02)
      if(i&&k){
        for(const step of steps(script,start+i-1,heard,k-1,false)){
          const a=i-step.words,b=k-step.heard
          if(a<0||b<0)continue
          for(const [from,bonus] of [[run[a][b],.5],[rest[a][b],-1]]){
            if(!from)continue
            const score=from.score+step.value+bonus
            if(!run[i][k]||score>run[i][k].score)run[i][k]={score,last:{unit:start+a,words:step.words,at:b,heard:step.heard,value:step.value,prior:from.last}}
          }
        }
        consider(run[i][k],0)
      }
      rest[i][k]=best
    }
  }
  let end=null
  for(let i=0;i<=rows;i++)if(!end||rest[i][cols].score>end.score)end=rest[i][cols]
  const matches=[]
  for(let m=end.last;m;m=m.prior)matches.unshift(m)
  return matches
}
// Longest run of heard words, in order, that also appear in a stretch of script.
function shared(heard,words){
  let row=Array(words.length+1).fill(0)
  for(const word of heard){
    const next=[0]
    words.forEach((other,j)=>next.push(similar(word,other)>=.7?row[j]+1:Math.max(row[j+1],next[j])))
    row=next
  }
  return row.at(-1)
}
const alike=(a,b)=>1-distance(a,b)/Math.max(a.length,b.length)
const loosely=(a,b)=>alike(a,b)>=.4
const spokenForm=(script,from,to)=>script.slice(Math.max(0,from),to).flatMap(unit=>unit.forms[0])
// Find finished riffs. `from` and `to` bound the script units passed over, `start` and `end` the new words.
// `unit` and `heard` say how far both sides are settled. A riff without a return stays open.
function riffs(script,start,heard){
  const passages=[]
  for(const m of pair(script,start,heard)){
    const open=passages.at(-1)
    if(open&&m.unit-open.to<=2&&m.at-open.end<=2){
      open.to=m.unit+m.words;open.end=m.at+m.heard;open.words+=m.words;open.value+=m.value
    }else passages.push({from:m.unit,to:m.unit+m.words,start:m.at,end:m.at+m.heard,words:m.words,value:m.value})
  }
  const found=[]
  let unit=start,at=0
  for(const p of passages){
    const next=p.start<=1&&p.from<=start+1&&(p.words>=2||p.value>=1)
    if(!next&&!(p.words>=3&&p.value>=2.5))continue
    let from=unit,to=p.from,first=at,last=p.start
    // A word or two passed over was more likely misheard than replaced. Keep it and drop its echo.
    if(to-from<=2){
      const missed=spokenForm(script,from,to)
      if(missed.length&&last>first&&loosely(heard[last-1],missed.at(-1)))last--
      else if(missed.length&&last>first&&loosely(heard[first],missed[0])){first++;from++}
      to=from
    }
    const words=heard.slice(first,last),fresh=words.filter(word=>!FILLERS.has(word))
    const passed=spokenForm(script,unit,p.from)
    // Rereading a line, or reading one the recognizer garbled, is not a riff.
    const telling=fresh.filter(word=>!COMMON.has(word)),subject=telling.length>1?telling:fresh
    const reread=shared(subject,spokenForm(script,unit-60,p.from))>=subject.length*.5
    const garbled=passed.length&&alike(words.join(''),passed.join(''))>=.55
    if(fresh.length>=RIFF&&!reread&&!garbled)found.push({from,to,start:first,end:last})
    unit=p.to
    at=p.end
  }
  return {found,unit,heard:at}
}
return {RECENT,hear,units,align,agree,riffs}
})()
if(typeof module!=='undefined')module.exports=Match
