const $=id=>document.getElementById(id)
const calc=new Calculator()
function read(key, fallback){
  try { return JSON.parse(localStorage.getItem('play:'+key))??fallback } catch { return fallback }
}
function save(key,value){
  try { localStorage.setItem('play:'+key,JSON.stringify(value)) } catch {}
}
let sound=read('sound',true), audio
function tone(hz){
  if(!sound || !window.AudioContext) return
  try {
    audio??=new AudioContext()
    if(audio.state==='suspended') audio.resume()
    const osc=audio.createOscillator(), gain=audio.createGain(), t=audio.currentTime
    osc.frequency.value=hz
    gain.gain.setValueAtTime(.07,t)
    gain.gain.exponentialRampToValueAtTime(.0001,t+.13)
    osc.connect(gain).connect(audio.destination)
    osc.start(t); osc.stop(t+.14)
  } catch {}
}
$('sound').setAttribute('aria-pressed',sound)
$('sound').onclick=()=>{
  sound=!sound
  $('sound').setAttribute('aria-pressed',sound)
  save('sound',sound)
  tone(640)
}
let records=read('history',[])
function page(name){
  for(const b of document.querySelectorAll('nav button')){
    const active=b.dataset.page===name
    b.setAttribute('aria-pressed',active)
    $(b.dataset.page).hidden=!active
  }
  if(name==='history') showRecords()
  if(name==='line') plot(false)
}
for(const b of document.querySelectorAll('nav button')) b.onclick=()=>page(b.dataset.page)
function showRecords(){
  $('list').textContent=records.length?'':'按下等号，算式就会留在这里。'
  for(const r of records){
    const b=document.createElement('button')
    b.textContent=r.label
    b.onclick=()=>{
      calc.reset()
      calc.input=r.result
      calc.value=decimal(r.result)
      calc.done=true
      calc.caption=r.label.slice(0,-r.result.length)
      render()
      page('line')
      follow(r)
    }
    $('list').append(b)
  }
}
function fit(el){
  el.style.fontSize=''
  if(el.scrollWidth>el.clientWidth && el.clientWidth)
    el.style.fontSize=Math.floor(parseFloat(getComputedStyle(el).fontSize)*el.clientWidth/el.scrollWidth)+'px'
}
function render(){
  $('formula').textContent=calc.caption
  $('display').textContent=calc.error||calc.input.replace('-','−')
  fit($('display'))
  $('formula').scrollLeft=$('formula').scrollWidth
}
const buttons=new Map()
for(const key of 'AC ± ⌫ ÷ 7 8 9 × 4 5 6 − 1 2 3 + 0 . ='.split(' ')){
  const b=document.createElement('button')
  b.textContent=key
  b.className=key==='0'?'zero':key==='='?'eq':'÷×−+'.includes(key)?'op':/\d|\./.test(key)?'':'fn'
  if(key==='⌫') b.setAttribute('aria-label','退格')
  b.onclick=()=>{
    tone(key==='='?720:b.className==='op'?510:350)
    const r=calc.press(key)
    render()
    if(r){
      records.unshift(r)
      records.length=Math.min(50,records.length)
      save('history',records)
      if(!$('history').hidden) showRecords()
      follow(r)
    } else if(!calc.error && !calc.wait){
      move(Number(calc.input))
    }
  }
  buttons.set(key,b)
  $('keys').append(b)
}
window.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey||e.isComposing) return
  if(e.key==='Enter'&&e.target.matches('button:focus-visible')) return
  const key=({'*':'×','/':'÷','-':'−',Enter:'=',Escape:'AC',Backspace:'⌫'})[e.key]||e.key
  const b=buttons.get(key)
  if(b){e.preventDefault();b.classList.add('down');setTimeout(()=>b.classList.remove('down'),110);b.click()}
})

// A separate cursor lets children walk without changing a pending calculation.
let target=0, start=0, equation='', frame
const clean=n=>Number(n.toPrecision(15))
function move(to,from=to,label=''){
  target=to;start=from;equation=label
  plot(true)
}
function follow(r){
  const to=Number(r.result)
  move(to,['+','−'].includes(r.op)?Number(r.a):to,r.label)
}
function plot(animate){
  cancelAnimationFrame(frame)
  if($('line').hidden) return
  const diff=target-start, span=Math.abs(diff)
  const steps=span ? (Number.isInteger(clean(span)) ?
    [8,7,6,5,4,3,2,1].find(k=>clean(span)%k===0) : 1) : 0
  const unit=steps ? span/steps : 1
  const offset=Math.sign(diff)*Math.round(steps/2)
  const center=start+offset*unit
  const x=300-offset*60, end=x+Math.sign(diff)*steps*60
  const count=steps
  $('position').textContent=equation||String(target).replace('-','−')
  $('position').classList.toggle('long',$('position').textContent.length>17)
  $('replay').hidden=!diff
  $('left').disabled=target<=-99999999999999
  $('right').disabled=target>=99999999999999
  const axis=$('axis')
  axis.setAttribute('aria-label','从 '+start+' 到 '+target)
  let art='<path d="M18 170H582m-11-8 11 8-11 8M29 162l-11 8 11 8" stroke="#365760" stroke-width="4" fill="none" stroke-linejoin="round"/>'
  const ticks=[]
  for(let i=-4;i<=4;i++){
    const p=300+i*60
    const raw=p===end?target:p===x?start:center+i*unit
    const n=Math.abs(raw)<unit*1e-12 && p!==end && p!==x?0:clean(raw)
    const s=String(n).replace('-','−')
    ticks.push({p,s,selected:p===end})
  }
  // Fit the whole row together so a minus sign never hides alternate ticks.
  const width=Math.max(...ticks.map(t=>t.s.length))
  const size=Math.min(29,80/Math.min(width,6))
  for(const {p,s,selected} of ticks){
    art+='<path d="M'+p+' 156v28" stroke="#365760" stroke-width="4" stroke-linecap="round"/>'
    if(s.length>6) continue
    if(selected) art+='<rect x="'+(p-24)+'" y="191" width="48" height="45" rx="14" fill="#ffce68"/>'
    art+='<text x="'+p+'" y="223" fill="#283f49" text-anchor="middle" font-weight="bold" font-size="'+size+'">'+s+'</text>'
  }
  const points=[x]
  for(let i=1;i<=count;i++){
    const p=i===count?end:x+Math.sign(diff)*60*i
    art+='<path d="M'+points.at(-1)+' 151 Q'+(points.at(-1)+p)/2+' 53 '+p+' 151" fill="none" stroke="#df7439" stroke-width="4" stroke-dasharray="6 6"/>'
    points.push(p)
  }
  axis.innerHTML=art+'<g id="buddy"><image href="robot.svg" width="78" height="80" x="-39" y="-81"/></g>'
  const buddy=$('buddy')
  const place=(p,y)=>buddy.setAttribute('transform','translate('+p+' '+(153-y)+')')
  place(end,0)
  if(!animate||!count||matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const t0=performance.now()
  function hop(t){
    const progress=Math.max(0,(t-t0)/310),i=Math.floor(progress),u=progress-i
    if(i>=count) return place(end,0)
    place(points[i]*(1-u)+points[i+1]*u,196*u*(1-u))
    frame=requestAnimationFrame(hop)
  }
  place(x,0)
  frame=requestAnimationFrame(hop)
}
$('replay').onclick=()=>plot(true)
$('home').onclick=()=>move(0)
$('left').onclick=()=>move(clean(target-1),target)
$('right').onclick=()=>move(clean(target+1),target)
window.addEventListener('resize',()=>{render();plot(false)})
plot(false)

// Store paths in a fixed coordinate space so rotating the tablet keeps the ink.
const draw=$('draw')
let color, active, pointer, strokes=read('ink',[])
for(const [name,hex] of Object.entries({蓝黑:'#25485c',橙:'#e56936',蓝:'#3776d5',绿:'#239879'})){
  const b=document.createElement('button')
  b.className='ink'; b.setAttribute('aria-label',name+'色笔')
  b.style.background=hex
  b.onclick=()=>{
    color=hex
    for(const pen of document.querySelectorAll('.ink')) pen.setAttribute('aria-pressed',pen===b)
  }
  $('pens').insertBefore(b,$('undo'))
  if(!color)b.click()
}
function stroke(s){
  const path=document.createElementNS('http://www.w3.org/2000/svg','path')
  for(const [k,v] of Object.entries({d:s.d,stroke:s.color,fill:'none','stroke-width':4,'stroke-linecap':'round','stroke-linejoin':'round','vector-effect':'non-scaling-stroke'})) path.setAttribute(k,v)
  draw.append(path)
  return path
}
strokes.forEach(stroke)
function point(e){
  const box=draw.getBoundingClientRect()
  return Math.round((e.clientX-box.left)*600/box.width)+' '+Math.round((e.clientY-box.top)*450/box.height)
}
draw.onpointerdown=e=>{
  if(active)return
  pointer=e.pointerId
  draw.setPointerCapture(pointer)
  const s={d:'M'+point(e)+'l.1 0',color}
  strokes.push(s)
  active=stroke(s)
}
draw.onpointermove=e=>{
  if(!active||pointer!==e.pointerId)return
  const s=strokes.at(-1)
  s.d+='L'+point(e)
  active.setAttribute('d',s.d)
}
draw.onlostpointercapture=e=>{
  if(e.pointerId===pointer){active=null;save('ink',strokes)}
}
$('undo').onclick=()=>{
  if(active)return
  strokes.pop();draw.lastElementChild?.remove();save('ink',strokes)
}
let timer
$('clear').onclick=()=>{
  if(active)return
  if(timer){
    strokes=[];draw.replaceChildren();save('ink',strokes)
    clearTimeout(timer);timer=null;$('clear').textContent='清空'
  } else {
    $('clear').textContent='确定'
    timer=setTimeout(()=>{timer=null;$('clear').textContent='清空'},2500)
  }
}
if(location.protocol!=='file:' && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js')
