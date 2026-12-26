// More specific /online/ scope. No fetch handler: even authenticated GETs go
// directly to the network. Leave the offline game's root worker intact.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 await self.clients.claim();
 for(const name of await caches.keys()){
  if(!name.startsWith('wip-')||name==='wip-art')continue;
  const cache=await caches.open(name);
  for(const path of ['hero','status','history'])await cache.delete('/qa/hm/'+path);
 }
})()));
