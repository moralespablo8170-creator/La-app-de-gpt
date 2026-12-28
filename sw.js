const CACHE_NAME = 'zipper-app-pwa-20261228-hecho1';
const APP_SHELL = [
  "./",
  "./index.html",
  "./seguridad.js?v=20261126-1",
  "./styles.css?v=20261228-hecho1",
  "./tema-colores.css?v=20261117-avisos-2",
  "./assets/ilustraciones/ruta.svg",
  "./assets/ilustraciones/clientes.svg",
  "./assets/ilustraciones/productos.svg",
  "./assets/ilustraciones/caja.svg",
  "./assets/ilustraciones/historial.svg",
  "./assets/ilustraciones/factura.svg",
  "./assets/ilustraciones/vendedores.svg",
  "./assets/ilustraciones/nube.svg",
  "./assets/ilustraciones/carrito.svg",
  "./app.js?v=20261228-hecho1",
  "./whatsapp.js?v=20261223-wa1",
  "./cobranza.js?v=20261228-borrado1",
  "./ideas.js?v=20261125-nosug",
  "./caja-nav.js?v=20261223-meta1",
  "./punto-equilibrio.js?v=20261223-2",
  "./informe-vendedores.js?v=20261117-4",
  "./vendedores-caja.js?v=20261116-2",
  "./catalogo-admin.js?v=20261124-unid1",
  "./facturacion.js?v=20261228-hecho1",
  "./historial-clientes.js?v=20261223-1",
  "./historial-atajos.js?v=20261228-iconos1",
  "./pedidos-catalogo.js?v=20261203-anteriores1",
  "./avisos-inicio.js?v=20261119-1",
  "./inventario-contador.js?v=20261214-inv2",
  "./factura-precios.js?v=20261214-nav1",
  "./productos-navegacion.js?v=20261214-nav2",
  "./fotos-productos.js?v=20261202-vend1",
  "./producto-foto.js?v=20261119-confirma1",
  "./rutas-clientes.js?v=20261119-confirma1",
  "./proyecciones.js?v=20261223-total1",
  "./firebase-cloud.js?v=20261223-clientes1",
  "./firebase-config.js",
  "./firebase-test-config.js",
  "./seller-assignments.js?v=zipper-seller-bulk-20261115-v2",
  "./vendedor.html",
  "./repartidor.html",
  "./repartidor-manifest.json?v=1",
  "./driver-app.js?v=20261223-horario1",
  "./vendedor-manifest.json?v=1",
  "./seller-app.js?v=20261228-borrado1",
  "./vendedor-catalogo.js?v=20261117-3",
  "./seller-admin.html",
  "./seller-admin.js?v=20261228-borrado1",
  "./route-position-migration.js?v=1.2",
  "./route-position-migration-b.js?v=1.0",
  "./herramientas.js?v=20261228-borrado1",
  "./pwa.js?v=20261101-chrome-update-v20",
  "./manifest.json?v=20261015-icono-exterior-v2",
  "./data/zipper-seed.json",
  "./assets/zipper-compact.webp",
  "./assets/zipper-panel.webp",
  "./assets/icono-512.png?v=20261015-icono-exterior-v2"
];
// Librerías de Firebase de la app del dueño (11.10.0) y de la app de vendedores (13.1.0).
const FIREBASE_FILES = ["11.10.0","13.1.0"].flatMap(v => ["app","auth","firestore"].map(n => "https://www.gstatic.com/firebasejs/"+v+"/firebase-"+n+".js"));
self.addEventListener('install', event => {
  event.waitUntil((async () => { const cache=await caches.open(CACHE_NAME); const fresh=url=>cache.add(new Request(url,{cache:'reload'})); await fresh('./index.html'); await Promise.allSettled(APP_SHELL.filter(url=>url!=='./index.html').map(fresh));await Promise.allSettled(FIREBASE_FILES.map(url=>cache.add(new Request(url,{mode:'cors'})))); await self.skipWaiting(); })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('zipper-app-') && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
// Carga rápida con señal débil o SIN internet:
// - La app (páginas, scripts, estilos) se intenta traer de internet, pero si no responde en 3 segundos
//   se usa la copia guardada en el teléfono. La descarga sigue por detrás y deja la copia al día.
// - Al abrir la app (aunque el enlace tenga ?algo) siempre hay una copia guardada de la pantalla principal.
// - Las librerías de Firebase (www.gstatic.com) se guardan en el teléfono la primera vez: así la app
//   abre y guarda los cambios en la cola local sin internet, y los sube solos cuando vuelve la señal.
// - Nada espera para siempre: si no hay copia y la red no contesta en 8 segundos, se corta.
const NETWORK_TIMEOUT_MS = 3000;
const NO_COPY_TIMEOUT_MS = 8000;
const FIREBASE_SDK = 'https://www.gstatic.com/firebasejs/';
const withTimeout = (promise, ms) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Librerías de Firebase: la versión va en la dirección y nunca cambia, así que se usa la copia guardada.
  if (url.href.startsWith(FIREBASE_SDK)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request, {ignoreVary: true});
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })());
    return;
  }
  if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  const isPage = request.mode === 'navigate';
  const network = (async () => {
    // Páginas: se pregunta siempre al servidor si hay versión nueva (sin usar la copia de 10 minutos del navegador).
    const response = isPage ? await fetch(request.url, {cache: 'no-cache', credentials: 'same-origin'}) : await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, response.clone());
      if (isPage && new URL(response.url || request.url).pathname.endsWith('/')) await cache.put('./index.html', response.clone()).catch(() => {});
    }
    return response;
  })();
  event.waitUntil(network.catch(() => {}));
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    let cached = await cache.match(request);
    if (!cached && isPage) cached = (await cache.match(request, {ignoreSearch: true})) || (await cache.match('./index.html')) || (await cache.match('./'));
    if (cached) {
      const timeout = new Promise(resolve => setTimeout(() => resolve(cached), NETWORK_TIMEOUT_MS));
      const fresh = network.then(r => (r.ok ? r : cached), () => cached);
      return Promise.race([fresh, timeout]);
    }
    try {
      return await withTimeout(network, NO_COPY_TIMEOUT_MS);
    } catch (error) {
      // Sin red y sin copia exacta: sirve otra versión guardada del mismo archivo si existe.
      const similar = await cache.match(request, {ignoreSearch: true});
      if (similar) return similar;
      if (isPage) return (await cache.match('./index.html')) || Response.error();
      return Response.error();
    }
  })());
});
