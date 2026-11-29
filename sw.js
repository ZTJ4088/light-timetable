'use strict';
const CACHE='light-timetable-web-c04fcf8f4916d04f';
const FILES=["app.css","app.js","core.js","icon-192.png","icon-512.png","index.html","manifest.webmanifest","pdf-import.js","web.css","web.js","wechat-contact.jpg"];
const urls=FILES.map(file=>new URL(file,self.registration.scope).href);
const indexURL=new URL('index.html',self.registration.scope).href;
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  // addAll is atomic: a failed asset prevents declaring the shell ready.
  await cache.addAll(urls.map(url=>new Request(url,{cache:'reload',credentials:'same-origin'})));
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith('light-timetable-web-')&&name!==CACHE)await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  if(url.origin!==self.location.origin||!url.href.startsWith(self.registration.scope))return;
  const path=url.origin+url.pathname;
  const key=event.request.mode==='navigate'&&(path===self.registration.scope||path===indexURL)?indexURL:urls.find(asset=>asset===path);
  if(!key)return;
  event.respondWith((async()=>{const cache=await caches.open(CACHE);return await cache.match(key)||fetch(event.request);})());
});
self.addEventListener('message',event=>{
  if(event.data?.type==='APPLY_UPDATE'){event.waitUntil(self.skipWaiting());return;}
  if(event.data?.type!=='CHECK_OFFLINE')return;
  event.waitUntil((async()=>{const cache=await caches.open(CACHE);const found=await Promise.all(urls.map(url=>cache.match(url)));event.ports[0]?.postMessage({type:'OFFLINE_READY',ready:found.every(Boolean)});})());
});
