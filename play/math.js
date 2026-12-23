// Decimal inputs are fractions. Round only when displaying a result.
function decimal(s) {
  return [BigInt(s.replace('.', '')), 10n ** BigInt((s.split('.')[1] || '').length)]
}
function calculate([a,b], op, [c,d]) {
  let [x,y] = op === '+' ? [a*d+b*c,b*d] : op === '−' ? [a*d-b*c,b*d] :
    op === '×' ? [a*c,b*d] : [a*d,b*c]
  if (!y) throw Error('不能除以 0')
  if (y < 0) { x = -x; y = -y }
  if (x >= y*10n**14n || x <= -y*10n**14n) throw Error('数字太大了')
  let m = x < 0 ? -x : x, n = y
  while (n) [m,n] = [n,m%n]
  return [x/m,y/m]
}
function format([x,y]) {
  const mag = x < 0 ? -x : x
  const places = 14 - String(mag/y).length
  const scaled = mag*10n**BigInt(places)
  const digits = String((scaled+y/2n)/y).padStart(places+1,'0')
  const value = places ? digits.slice(0,-places)+'.'+digits.slice(-places) : digits
  return (x<0?'-':'') + (places ? value.replace(/0+$/,'').replace(/\.$/,'') : value)
}
class Calculator {
  constructor(){ this.reset() }
  reset(){
    this.input='0'
    this.value=null
    this.op=null
    this.repeat=null
    this.wait=false
    this.done=false
    this.caption=''
    this.error=''
  }
  press(key){
    if(key==='AC'||this.error) this.reset()
    if(key==='AC') return
    if(/[0-9.]/.test(key)){
      if(this.done) this.reset()
      if(this.wait) { this.input='0'; this.wait=false }
      if(key==='.') {
        if(!this.input.includes('.')) this.input+='.'
      } else if(this.input.replace(/\D/g,'').length<14){
        this.input=this.input.replace(/^(-?)0$/,'$1')+key
      }
      return
    }
    if(key==='⌫'){
      if(this.done) return this.reset()
      if(this.wait){ this.op=null; this.caption=''; this.wait=false; this.done=true; return }
      this.input=this.input.slice(0,-1).replace(/^-?$/,'0')
      return
    }
    if(key==='±'){
      if(this.wait){this.input='0';this.wait=false}
      this.input=this.input.startsWith('-')?this.input.slice(1):'-'+this.input
      if(this.done){this.value=[-this.value[0],this.value[1]];this.caption='';this.repeat=null}
      return
    }
    let record
    const equals=key==='='
    if(this.op && this.wait && !equals){
      this.op=key
      this.caption=format(this.value)+' '+key
      return
    }
    if(!this.done && !this.op) this.value=decimal(this.input)
    const step=this.op ? [this.op,this.wait?this.value:decimal(this.input)] : equals?this.repeat:null
    if(step){
      const [op,rhs]=step, lhs=this.value
      try {
        this.value=calculate(lhs,op,rhs)
        const a=format(lhs), b=format(rhs), result=format(this.value)
        if(this.value[0] && !Number(result)) throw Error('数字太小了')
        const approximate=[lhs,rhs,this.value].some(([n,d])=>{
          const [p,q]=decimal(format([n,d]))
          return n*q!==p*d
        })
        this.caption=a+' '+op+' '+(b.startsWith('-')?'('+b+')':b)+(approximate?' ≈':' =')
        this.input=result
        record={a,b,op,result,label:this.caption+' '+result}
        this.repeat=step
      } catch(e){this.error=e.message;return}
    }
    this.done=equals
    this.wait=!equals
    this.op=equals?null:key
    if(!equals){this.caption=format(this.value)+' '+key;this.repeat=null}
    return record
  }
}
if(typeof module!=='undefined') module.exports=Calculator
