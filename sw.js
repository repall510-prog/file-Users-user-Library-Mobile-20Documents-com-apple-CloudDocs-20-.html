// 一度使った部品を端末に残し、次からは速く開く。本体は毎回新しいものを優先する
const C='koga-2';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==C).map(n=>caches.delete(n)))).then(()=>clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  const net=()=>(e.request.mode==='navigate'?fetch(u.href,{cache:'no-cache'}):fetch(e.request)).then(r=>{if(r.ok&&r.status===200){const c=r.clone();e.waitUntil(caches.open(C).then(x=>x.put(e.request,c)))}return r});
  e.respondWith(e.request.mode==='navigate'?net().catch(()=>caches.match(e.request)):caches.match(e.request).then(r=>r||net()))});
