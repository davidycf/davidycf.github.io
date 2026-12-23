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
    }
    const preview=previewLine(calc)
    if(preview){
      view=preview
      plot(true)
    } else if(r){
      follow(r)
    } else if(!calc.error){
      move(calc.input.replace(/\.$/,'').replace(/^-0$/,'0'))
    }
  }
  buttons.set(key,b)
  $('keys').append(b)
}
window.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey||e.isComposing) return
  if(document.documentElement.classList.contains('expanded')){
    if(e.key==='Escape') $('expand').click()
    return
  }
  if(e.key==='Enter'&&e.target.matches('button:focus-visible')) return
  const key=({'*':'×','/':'÷','-':'−',Enter:'=',Escape:'AC',Backspace:'⌫'})[e.key]||e.key
  const b=buttons.get(key)
  if(b){e.preventDefault();b.classList.add('down');setTimeout(()=>b.classList.remove('down'),110);b.click()}
})

// 手动走一步只改变数轴，不影响未完成的算式。
let view={start:'0',target:'0'}, frame, previewX
function move(to,from=to,label=''){
  if(!view.facing || view.start!==from) previewX=undefined
  view={start:from,target:to,equation:label}
  plot(true)
}
function follow(r){
  move(r.result,['+','−'].includes(r.op)?r.a:r.result,r.label)
}
function robot(facing){
  const face=facing?`<g transform="scale(${facing} 1)">
    <rect x="-22" y="-50" width="44" height="23" rx="8" fill="#213944"/>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="M-4-43v6m22-6v6M5-36q3 4 6 0" stroke="#fffbdc" stroke-width="4"/>
      <path d="M-13-96h27m-8-8 8 8-8 8" stroke="#df7439" stroke-width="4"/>
    </g></g>`:''
  return `<image href="robot.svg" width="78" height="80" x="-39" y="-81"/>${face}`
}
function plot(animate){
  cancelAnimationFrame(frame)
  if($('line').hidden) return
  const {start,target,equation,facing}=view
  const {direction,steps,label}=numberLine(start,target)
  const cursor=facing?start:target
  $('position').textContent=(equation||cursor).replaceAll('-','−')
  $('position').classList.toggle('long',$('position').textContent.length>17)
  $('replay').hidden=!!facing||!steps
  $('left').disabled=cursor<=-99999999999999
  $('right').disabled=cursor>=99999999999999
  const axis=$('axis')
  axis.setAttribute('aria-label','从 '+start+' 到 '+target)
  axis.innerHTML=`<defs><clipPath id="window"><rect x="30" y="0" width="540" height="260"/></clipPath></defs>
    <path d="M18 170H582m-11-8 11 8-11 8" stroke="#365760" stroke-width="4" fill="none" stroke-linejoin="round"/>
    <g clip-path="url(#window)"><g id="ruler"></g></g>
    <g id="speed" stroke="#df7439" stroke-width="4" stroke-linecap="round" display="none"><path d="M-49-24h-44m53-16h-82m77-16h-30"/></g>
    <g id="buddy">${robot(facing)}</g>`
  const ruler=$('ruler'), buddy=$('buddy'), speed=$('speed')
  const long=steps>8n
  const shortOffset=Math.round(Number(steps)/2)
  const animated=animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches
  const origin=300-direction*60*(long?3:shortOffset)
  const pan=animated && (facing||previewX!=null)?(previewX??300)-origin:0
  previewX=undefined
  // 截取二次贝塞尔曲线的前一段，虚线从脚下沿原轨迹延伸。
  const curve=(x,y,h,t=1)=>`M${x} 151Q${x+(y-x)*t/2} ${151-h*2*t} ${x+(y-x)*t} ${151-4*h*t*(1-t)}`
  const arc=(x,y,h)=>`<path d="${curve(x,y,h)}" fill="none" stroke="#df7439" stroke-width="4" stroke-dasharray="6 6"/>`
  let previous, previewArc
  function drawFrame({index,fraction,glide=0},slide=0){
    // 以行进方向为正，短程固定视窗，长程让刻度从脚下滚过。
    const center=long?(index<3n?3n:index>steps-3n?steps-3n:index):BigInt(shortOffset)
    const shift=long && index>=3n && index<steps-3n?fraction:0
    const x=i=>300+direction*60*Number(i-center)
    const offset=slide-direction*60*shift
    const px=x(index)+offset+direction*60*fraction
    if(facing) previewX=px
    const height=glide?48*glide:196*fraction*(1-fraction)
    buddy.setAttribute('transform',`translate(${px} ${153-height})`)
    speed.setAttribute('display',glide?'inline':'none')
    speed.setAttribute('transform',`translate(${px} ${153-height}) scale(${direction*glide} 1)`)
    ruler.setAttribute('transform',`translate(${offset} 0)`)
    if(previous===index) return
    previous=index
    const ticks=[]
    const extra=index===0n?Math.sign(direction*pan)*Math.ceil(Math.abs(pan)/60):0
    const last=long&&!facing&&center<steps-3n?5:4
    for(let k=-4-Math.max(0,extra);k<=last+Math.max(0,-extra);k++){
      const i=center+BigInt(k)
      const gap=facing&&long&&k===0
      const value=facing&&long&&k>0?steps+BigInt(k-3):i
      ticks.push({i,p:x(i),gap,value,s:gap?'…':label(value).replace('-','−')})
    }
    const width=Math.max(...ticks.filter(t=>t.p>=60&&t.p<=540).map(t=>t.s.length))
    const size=width>6?19:Math.min(29,80/width)
    let art=''
    for(const {i,p,s,gap,value} of ticks){
      if(!gap) art+=`<path d="M${p} 156v28" stroke="#365760" stroke-width="4" stroke-linecap="round"/>`
      const box=tickBox(p,s,width>6,i===index,facing&&!gap&&value===steps)
      if(box){
        const {x,y,width:w}=box
        if(i===index) art+=`<rect x="${x-w/2}" y="${y-24}" width="${w}" height="45" rx="14" fill="#ffce68"/>`
        art+=`<text x="${x}" y="${y+(width>6?6:8)}" fill="#283f49" text-anchor="middle" font-weight="bold" font-size="${size}">${s}</text>`
      }
      if(!facing && i>=0n && i<steps && i<=index) art+=arc(p,p+direction*60,49)
    }
    ruler.innerHTML=art
  }
  const t0=performance.now()
  const panTime=pan?Math.min(360,140+Math.abs(pan)*0.9):0
  function hop(t){
    const ms=Math.max(0,t-t0)
    if(ms<panTime){
      const u=ms/panTime
      drawFrame({index:0n,fraction:0},pan*(1-u*u*(3-2*u)))
      frame=requestAnimationFrame(hop)
    } else if(facing){
      drawFrame({index:0n,fraction:0})
      if(!steps) return
      const progress=animated?Math.min(1,(ms-panTime)/460):1
      if(!previewArc){
        ruler.insertAdjacentHTML('beforeend',arc(origin,origin,0))
        previewArc=ruler.lastElementChild
      }
      const end=origin+direction*60*(long?6:Number(steps))
      previewArc.setAttribute('d',curve(origin,end,steps===1n?49:88,progress))
      if(progress<1) frame=requestAnimationFrame(hop)
    } else {
      const state=animated?journey(steps,ms-panTime):{index:steps,fraction:0}
      drawFrame(state)
      if(state.index<steps) frame=requestAnimationFrame(hop)
    }
  }
  hop(t0)
}
$('replay').onclick=()=>plot(true)
$('home').onclick=()=>move('0')
function walk(delta){
  const cursor=view.facing?view.start:view.target
  const [n,d]=decimal(cursor)
  move(format([n+delta*d,d]),cursor)
}
$('left').onclick=()=>walk(-1n)
$('right').onclick=()=>walk(1n)
window.addEventListener('resize',()=>{render();plot(false)})
plot(false)

const draw=$('draw'), ink=$('ink'), expand=$('expand')
expand.onclick=()=>{
  if(active)return
  const large=document.documentElement.classList.toggle('expanded')
  const label=large?'缩小':'放大'
  expand.setAttribute('aria-expanded',large)
  expand.setAttribute('aria-label',label+'草稿纸')
  expand.querySelector('span').textContent=label
  if(!large)render()
}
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
  ink.append(path)
  return path
}
strokes.forEach(stroke)
// 保留旧草稿的坐标范围，留白处也能画。只在布局改变时取景，落笔时不移动纸面。
new ResizeObserver(()=>{
  if(!draw.clientWidth||!draw.clientHeight)return
  const box=ink.getBBox()
  const left=Math.min(0,box.x), top=Math.min(0,box.y)
  const width=Math.max(600,box.x+box.width)-left
  const height=Math.max(450,box.y+box.height)-top
  const margin=8*Math.max(width/draw.clientWidth,height/draw.clientHeight)
  draw.setAttribute('viewBox',[left-margin,top-margin,width+2*margin,height+2*margin].join(' '))
}).observe(draw)
function point(e){
  const box=draw.getBoundingClientRect()
  const x=Math.max(box.left,Math.min(box.right,e.clientX))
  const y=Math.max(box.top,Math.min(box.bottom,e.clientY))
  const p=new DOMPoint(x,y).matrixTransform(draw.getScreenCTM().inverse())
  return Math.round(p.x)+' '+Math.round(p.y)
}
// iPad Safari 上阻止从画布开始的触摸拖动被页面滚动接管。
draw.addEventListener('touchmove',e=>{
  if(e.cancelable)e.preventDefault()
},{passive:false})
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
  strokes.pop();ink.lastElementChild?.remove();save('ink',strokes)
}
let timer
$('clear').onclick=()=>{
  if(active)return
  if(timer){
    strokes=[];ink.replaceChildren();save('ink',strokes)
    clearTimeout(timer);timer=null;$('clear').textContent='清空'
  } else {
    $('clear').textContent='确定'
    timer=setTimeout(()=>{timer=null;$('clear').textContent='清空'},2500)
  }
}
if(location.protocol!=='file:' && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js')
