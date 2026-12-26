// The build supplies the complete asset inventory, including the exact league shell.
const files={"index.html":"ddb2ac82f5af01ec61effe514b092a13d97f8031c3c4db62983b30e700ac886b","manifest.webmanifest":"913f29c7f2d477a48a3e1b3491087b0574fa5804cddd4f42285f047bbd98b264","apple-touch-icon.png":"2377928d2fb3e6eccde3d40f0676c2ba393d8214f4c331ac140031c0f2e820c3","icon-192.png":"225d5a0c41b89c93e0a4bf0a1ff63830957a25cdae95b943a6d4c4bb8b34662d","icon-512.png":"c1384020180428825ba2522743520de7bf3112fc7c41d769393327a0aee7b968","icon-maskable-512.png":"77d574f29b2d0b9f7dc0d893b9527ef2e9ea9b10b9bae8c430ae213ba10d1322","favicon.ico":"e3a04d0812d9b6cad3c67d3cfd02a9372f383b81c858fdc208f82df89d69c8ea","favicon.svg":"93b3d6ab0f2aa10ea216689eca70c07b16b991babc94a5951a7773793fd22825"}
const feed="https://wgflvznbwppfhlwfyqwm.supabase.co/rest/v1/league_scores?id=eq.1&select=as_of,payload"
const scope=new URL(self.registration.scope)
const prefix='bfb:shell:'+scope.pathname+':'
const version=prefix+'50769cdd8aec13645689'
const scores='bfb:scores:v1:'+scope.pathname
const absolute=path=>new URL(path,scope).href

async function checkedAsset(path,hash) {
  const url=absolute(path)
  const response=await fetch(url,{cache:'no-store',credentials:'omit',redirect:'error'})
  if (!response.ok || response.url!==url) throw Error('Missing app asset')
  const bytes=await response.clone().arrayBuffer()
  const digest=await crypto.subtle.digest('SHA-256',bytes)
  const actual=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
  if (actual!==hash) throw Error('App files are from different builds')
  return [url,response]
}

self.addEventListener('install',event=>event.waitUntil((async ()=>{
  const assets=await Promise.all(Object.entries(files).map(([path,hash])=>checkedAsset(path,hash)))
  const cache=await caches.open(version)
  await Promise.all(assets.map(([url,response])=>cache.put(url,response)))
  await self.skipWaiting()
})()))

self.addEventListener('activate',event=>event.waitUntil((async ()=>{
  const names=await caches.keys()
  await Promise.all(names.filter(name=>name.startsWith(prefix) && name!==version).map(name=>caches.delete(name)))
  await self.clients.claim()
})()))

// Never cache the outgoing feed request. The dashboard writes the verified projection.
async function scoresFirst(request) {
  let response
  try {
    response=await fetch(request)
    if (response.ok) return response
  } catch (error) {
    if (!(error instanceof TypeError) && error.name!=='AbortError') throw error
  }
  const saved=await caches.match(absolute('verified-scores.json'),{cacheName:scores})
  if (saved) return new Response(saved.body,{headers:{'Content-Type':'application/json','X-BFB-Source':'cache'}})
  return response||new Response(null,{status:503})
}

async function navigate(request) {
  try {
    const response=await fetch(request)
    if (response.ok || response.status<500) return response
  } catch (error) {
    if (!(error instanceof TypeError)) throw error
  }
  return (await caches.match(absolute('index.html'),{cacheName:version}))||new Response(null,{status:503})
}

self.addEventListener('fetch',event=>{
  const request=event.request
  if (request.method!=='GET' || request.headers.has('Range')) return
  if (request.url===feed && request.credentials==='omit') {
    event.respondWith(scoresFirst(request))
    return
  }
  const url=new URL(request.url)
  if (url.origin!==scope.origin || !url.pathname.startsWith(scope.pathname)) return
  const path=url.pathname.slice(scope.pathname.length)
  if (request.mode==='navigate' && (!path || path==='index.html')) {
    event.respondWith(navigate(request))
  } else if (path!=='index.html' && !url.search && Object.hasOwn(files,path)) {
    event.respondWith(caches.match(absolute(path),{cacheName:version}).then(hit=>hit||fetch(request)))
  }
})
