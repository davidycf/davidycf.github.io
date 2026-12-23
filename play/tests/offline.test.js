const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')

test('离线资源齐全，清理只涉及本应用',async()=>{
  const root=path.join(__dirname,'..')
  const scope='https://example.org/play/'
  const events={}, saved=new Set(), removed=[]
  const cache={
    addAll(requests){
      for(const r of requests){
        assert.ok(r.url.startsWith(scope))
        const name=r.url.slice(scope.length)||'index.html'
        assert.ok(fs.statSync(path.join(root,name)).size)
        saved.add(r.url)
      }
    },
    match:r=>saved.has(r.url)?r.url:null
  }
  const caches={
    open:()=>Promise.resolve(cache),
    keys:()=>['jp27-other','number-lab-old','other-app'],
    delete:name=>removed.push(name)
  }
  const self={registration:{scope},clients:{claim(){}},addEventListener:(k,f)=>events[k]=f}
  vm.runInNewContext(fs.readFileSync(path.join(root,'sw.js'),'utf8'),{self,caches,Request,URL})
  let pending
  const waitUntil=p=>pending=p
  events.install({waitUntil})
  await pending
  events.activate({waitUntil})
  await pending
  assert.deepEqual(removed,['number-lab-old'])
  for(const name of ['','index.html','math.js','app.js','style.css','robot.svg','icon.png','apple-touch-icon-180.png','apple-touch-icon-167.png','apple-touch-icon-152.png','app.webmanifest']){
    pending=null
    events.fetch({request:new Request(scope+name),respondWith:waitUntil})
    assert.equal(await pending,scope+name)
  }
  events.fetch({request:new Request(new URL('/',scope)),respondWith:()=>assert.fail()})
})

test('主屏幕图标声明和 PNG 实际尺寸一致',()=>{
  const root=path.join(__dirname,'..')
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8')
  for(const n of [180,167,152]){
    const file=`apple-touch-icon-${n}.png`
    assert.ok(html.includes(`rel="apple-touch-icon" sizes="${n}x${n}" href="${file}"`))
    const png=fs.readFileSync(path.join(root,file))
    assert.equal(png.readUInt32BE(16),n)
    assert.equal(png.readUInt32BE(20),n)
  }
})

test('固定开发地址刷新直读文件，localhost 同端口保留离线缓存',async()=>{
  for(const host of ['127.0.0.1:8073','localhost:8073','127.0.0.1:8000']){
    const scope='http://'+host+'/play/'
    const events={}
    let skipped=false, response
    const self={registration:{scope},addEventListener:(k,f)=>events[k]=f,
      skipWaiting:async()=>{skipped=true}}
    const caches={open:async()=>({addAll:async()=>{},match:async()=>'cached'})}
    const fetch=async(request,options)=>options.cache
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../sw.js'),'utf8'),{self,caches,fetch,Request,URL})
    events.install({waitUntil:p=>response=p})
    await response
    assert.equal(skipped,host==='127.0.0.1:8073')
    for(const file of ['','index.html','app.js','style.css']){
      response=null
      events.fetch({request:new Request(scope+file),respondWith:p=>response=p})
      assert.equal(await response,skipped?'no-store':'cached')
    }
  }
})
