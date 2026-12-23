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
