const prefix='number-lab-'
const current=prefix+'v12'
const preview=new URL(self.registration.scope).origin==='http://127.0.0.1:8073'
const files=['./','index.html','app.js','math.js','style.css','robot.svg','icon.png','apple-touch-icon-180.png','apple-touch-icon-167.png','apple-touch-icon-152.png','app.webmanifest']
const urls=files.map(path=>new URL(path,self.registration.scope).href)
self.addEventListener('install',event=>{
  if(preview) return event.waitUntil(self.skipWaiting())
  event.waitUntil(caches.open(current).then(cache=>
    cache.addAll(urls.map(url=>new Request(url,{cache:'reload'})))))
})
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const name of await caches.keys()){
      if(name.startsWith(prefix)&&name!==current) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch',event=>{
  const request=event.request
  if(request.method!=='GET'||!urls.includes(request.url)) return
  if(preview) return event.respondWith(fetch(request,{cache:'no-store'}))
  event.respondWith(caches.open(current).then(async cache=>
    await cache.match(request)||fetch(request)))
})
