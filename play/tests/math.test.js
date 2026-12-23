const test=require('node:test')
const assert=require('node:assert/strict')
const Calculator=require('../math')
for(const [sequence,expected] of [
  ['3−8=','-5'],['8+5=','13'],['2×2===','16'],['0.1+0.2=','0.3'],
  ['1÷3=×3=','1'],['999+1=','1000'],['2+3×4=','20'],['9+×2=','18'],
  ['3×±4=','-12'],['9÷0=','不能除以 0'],['9÷0=2+3=','5'],
  ['5+6=⌫','0'],['9⌫2.3.4','2.34'],['8−2==','4'],['4÷2=±×3=','-6'],
  ['2×==','8'],['2+3=4','4'],['99999999999999+1=','数字太大了']
]){
  test(sequence,()=>{
    const c=new Calculator()
    for(const key of sequence)c.press(key)
    assert.equal(c.error||c.input,expected)
  })
}

const {numberLine,previewLine,journey}=Calculator
test('整数每格一，小数按位细分，正反方向一致',()=>{
  for(const [a,b,expected] of [
    ['0.2','0.5',['0.2','0.3','0.4','0.5']],
    ['-0.01','0.02',['-0.01','0','0.01','0.02']],
    ['5','-4',['5','4','3','2','1','0','-1','-2','-3','-4']]
  ]){
    const line=numberLine(a,b), reverse=numberLine(b,a)
    assert.equal(line.steps,BigInt(expected.length-1))
    expected.forEach((s,i)=>{
      assert.equal(line.label(BigInt(i)),s)
      assert.equal(reverse.label(reverse.steps-BigInt(i)),s)
    })
  }
})
test('向左走到 −2.8 时保留 0.2，整排刻度长度稳定',()=>{
  const {label}=numberLine('-1.8','-2.8')
  assert.deepEqual(Array.from({length:9},(_,i)=>label(BigInt(5-i))),['-6.8','-5.8','-4.8','-3.8','-2.8','-1.8','-0.8','0.2','1.2'])
})
test('转向、换符号和负数预览均不改写操作数',()=>{
  const c=new Calculator()
  c.press('5')
  c.press('+')
  assert.equal(previewLine(c).facing,1)
  c.press('−')
  assert.equal(previewLine(c).facing,-1)
  c.press('9')
  assert.deepEqual(previewLine(c),{start:'5',target:'-4',equation:'5 − 9',facing:-1})
  c.press('±')
  assert.equal(previewLine(c).facing,1)
  assert.equal(c.press('=').result,'14')
  assert.equal(previewLine(c),undefined)
})
test('九格逐跳，长距离滑行后五格恢复原速',()=>{
  for(let i=0;i<=9;i++) assert.equal(journey(9n,i<=4?230*i:920+(i-4)*310).index,BigInt(i))
  for(const n of [100n,999999999999999999999n]){
    assert.ok(journey(n,900).glide>0)
    for(let i=0;i<=5;i++) assert.equal(journey(n,1270+i*310).index,n-5n+BigInt(i))
  }
})
test('长小数预览保留起点和终点，落地后高亮值完整可见',()=>{
  const {label,steps}=numberLine('0.00001','0.00003')
  const {tickBox}=Calculator
  assert.equal(label(steps),'0.00003')
  const start=tickBox(240,label(0n),true,true,false)
  const end=tickBox(360,label(steps),true,false,true)
  assert.ok(end.y>start.y+25)
  for(const p of [60,540]){
    const box=tickBox(p,label(steps),true,true,false)
    assert.ok(box.x-box.width/2>=30 && box.x+box.width/2<=570)
  }
})
