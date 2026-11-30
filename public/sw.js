/* Arkael Clipper: service worker minimal — tanpa cache, hanya passthrough,
 supaya tidak ada file lama yang nyangkut dan merusak web. */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',()=>{/* passthrough: biarkan browser ambil dari jaringan */});
