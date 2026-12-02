// Fotos miniatura de los productos (las mismas del catálogo para clientes).
// Lee el catálogo publicado (público) para saber qué foto corresponde a cada producto de la app.
// Lo usan la app del dueño (carrito) y la app del vendedor.
(function(){
  const API='https://firestore.googleapis.com/v1/projects/zipper-a12f1/databases/(default)/documents/publico/';
  const KEY='AIzaSyAFYoHdqS1QP04MXzHbMpcpuvzNLqElZF4';
  const CACHE='zipperFotosProductos';
  let byProduct={},custom={},loaded=false;
  const listeners=[];
  try{const c=JSON.parse(localStorage.getItem(CACHE)||'null');if(c&&c.byProduct){byProduct=c.byProduct;loaded=true}}catch(_){}
  // Unidades que trae cada display/paquete, según el catálogo (ej. Tifany: "Display x 20" → 20).
  const unitsOf=it=>Number(it?.units)>1?Number(it.units):(()=>{const m=String(it?.fmt||'').match(/(\d+)/);const u=m?Number(m[1]):0;return u>1&&u<=500?u:0})();
  let baseUnits={};
  function build(pub){
    const map={};const photos=pub?.photos||{};
    // Solo si la app vende lo mismo que el catálogo (display completo); si vendes por unidad no aplica.
    const unitsFor=key=>{const m=pub?.items?.[key]?.mode;if(m==='dual'||m==='boxonly')return 0;const x=(pub?.extra||[]).find(y=>y.key===key);return x?unitsOf(x):(baseUnits[key]||0)};
    Object.entries(pub?.links||{}).forEach(([key,pid])=>{if(!pid||pid==='none'||map[pid])return;const ph=photos[key];if(ph==='none')return;map[String(pid)]={key,custom:!!ph,ver:ph||0,remedio:/^rem-/.test(key),units:unitsFor(key)}});
    // Remedios sin foto propia usan la imagen común de farmacia.
    (pub?.extra||[]).forEach(x=>{if(!x?.productId||map[x.productId])return;const ph=photos[x.key];if(ph&&ph!=='none')map[String(x.productId)]={key:x.key,custom:true,ver:ph,units:unitsOf(x)};else if(x.section==='Remedios'&&ph!=='none')map[String(x.productId)]={key:x.key,custom:false,remedio:true,units:unitsOf(x)};else{const u=unitsOf(x);if(u)map[String(x.productId)]={key:x.key,none:true,units:u}}});
    return map;
  }
  async function load(){
    try{
      const r=await fetch(API+'catalogo?key='+KEY,{cache:'no-store'});if(!r.ok)return;
      const j=await r.json();const pub=JSON.parse(j.fields?.data?.stringValue||'null');if(!pub)return;
      try{const b=await (await fetch('catalogo/catalogo.json')).json();const u={};(b.sections||[]).forEach(sec=>(sec.items||[]).forEach(it=>{const n=unitsOf(it);if(n)u[it.key]=n}));baseUnits=u}catch(_){}
      byProduct=build(pub);loaded=true;
      try{localStorage.setItem(CACHE,JSON.stringify({byProduct,at:Date.now()}))}catch(_){}
      listeners.forEach(fn=>{try{fn()}catch(_){}});
      Object.values(byProduct).forEach(h=>{if(h.custom&&!custom[h.key])loadCustom(h.key,h.ver)});
    }catch(_){}
  }
  // Fotos propias (las que tomaste tú): se guardan en el teléfono (almacén aparte, no ocupa el espacio de los datos)
  // y se piden a internet solo si no están o si cambiaste la foto. Si una descarga falla, se reintenta más tarde.
  const PHOTO_STORE='zipper-fotos';let notifyTimer=null;
  function notify(){clearTimeout(notifyTimer);notifyTimer=setTimeout(()=>listeners.forEach(fn=>{try{fn()}catch(_){}}),150)}
  function storeReq(key,ver){return new Request(location.origin+'/__zipper-foto/'+encodeURIComponent(key)+'?v='+encodeURIComponent(ver||0))}
  function show(key){if(custom[key])document.querySelectorAll('img[data-photo-key="'+key+'"]').forEach(img=>{img.src=custom[key];img.style.visibility=''});notify()}
  async function loadCustom(key,ver){
    if(custom[key]||loadCustom.busy?.[key])return;(loadCustom.busy=loadCustom.busy||{})[key]=true;
    try{
      let store=null;try{store=window.caches?await caches.open(PHOTO_STORE):null}catch(_){}
      if(store){const hit=await store.match(storeReq(key,ver));if(hit){custom[key]=await hit.text();if(custom[key]){show(key);return}}}
      const r=await fetch(API+'foto-'+String(key).toLowerCase().replace(/[^a-z0-9-]/g,'-').slice(0,80)+'?key='+KEY);if(!r.ok)return;
      const j=await r.json();const data=j.fields?.data?.stringValue||'';if(!data)return;
      custom[key]=data;show(key);
      if(store){try{(await store.keys()).forEach(k=>{if(k.url.includes('/__zipper-foto/'+encodeURIComponent(key)+'?'))store.delete(k)});await store.put(storeReq(key,ver),new Response(data))}catch(_){}}
    }catch(_){}finally{delete loadCustom.busy[key]}
  }
  // URL de la foto del producto (o '' si no tiene).
  function url(p){
    if(!p)return '';
    const hit=byProduct[String(p.id)]||(p.baseProductId!=null?byProduct[String(p.baseProductId)]:null);
    if(!hit||hit.none)return '';
    if(hit.custom){if(!custom[hit.key])loadCustom(hit.key,hit.ver);return custom[hit.key]||''}
    if(hit.remedio)return 'catalogo/img/remedios.jpg';
    return 'catalogo/img/'+hit.key+'.jpg';
  }
  // HTML de la miniatura; si no hay foto devuelve el respaldo (por ejemplo el punto de color).
  function thumb(p,fallback){
    const hit=p&&(byProduct[String(p.id)]||(p.baseProductId!=null?byProduct[String(p.baseProductId)]:null));
    if(!hit||hit.none)return fallback||'';
    const u=url(p);
    return '<img class="pthumb" data-photo-key="'+hit.key+'" src="'+(u||'data:image/gif;base64,R0lGODlhAQABAAAAACw=')+'" alt="" loading="lazy"'+(u?'':' style="visibility:hidden"')+' onerror="this.style.visibility=\'hidden\'">';
  }
  const css=document.createElement('style');
  css.textContent='.unit-price{display:block;color:#0f766e;font-weight:800;font-size:.85em}.pthumb{width:44px;height:44px;flex:none;object-fit:contain;background:#fff;border-radius:9px;border:1px solid #e2e8f0;padding:2px}';
  (document.head||document.documentElement).appendChild(css);
  // Precio por unidad de un display: "$215 c/u · 20 und" (vacío si no se sabe o si se vende por unidad).
  function unitInfo(p,price){const hit=p&&(byProduct[String(p.id)]||(p.baseProductId!=null?byProduct[String(p.baseProductId)]:null));const u=Number(hit?.units)||0;const pr=Number(price??p?.price)||0;if(!(u>1)||!(pr>u))return '';return '$'+Math.round(pr/u).toLocaleString('es-CL')+' c/u · '+u+' und'}
  window.zipperProductPhotos={url,thumb,load,unitInfo,onChange:fn=>listeners.push(fn),get loaded(){return loaded}};
  load();
})();
// App del dueño: cambia el punto de color por la foto en las sugerencias, el producto elegido y la bandeja.
(function(){
  if(typeof window.renderCart!=='function'&&!document.getElementById('cartSection'))return;
  function decorate(){
    const P=window.zipperProductPhotos,byId=typeof productById==='function'?productById:null;if(!P||!byId)return;
    document.querySelectorAll('#productSuggestions .suggestion[data-id]').forEach(b=>{const dot=b.querySelector('.color-dot');const p=byId(b.dataset.id);if(dot&&p){const t=P.thumb(p,'');if(t)dot.outerHTML=t}
      const sm=b.querySelector('strong + small');if(p&&sm&&!b.querySelector('.unit-price')){const u=P.unitInfo(p);if(u)sm.insertAdjacentHTML('afterend','<small class="unit-price">'+u+'</small>')}});
    const dInfo=document.querySelector('#productDraft .draft-info');if(dInfo&&!dInfo.querySelector('.unit-price')&&typeof draftProductId!=='undefined'&&draftProductId){const u=P.unitInfo(byId(draftProductId));if(u)(dInfo.querySelector('div')||dInfo).insertAdjacentHTML('beforeend','<small class="unit-price">'+u+'</small>')}
    const d=document.querySelector('#productDraft .draft-info .color-dot');if(d&&typeof draftProductId!=='undefined'&&draftProductId){const t=P.thumb(byId(draftProductId),'');if(t)d.outerHTML=t}
    document.querySelectorAll('#chosenProducts .chosen-line').forEach(line=>{if(line.querySelector('.pthumb'))return;const id=line.querySelector('[data-id]')?.dataset.id;const p=id&&byId(id);const t=p?P.thumb(p,''):'';const info=line.querySelector('.chosen-product-info');if(t&&info)info.insertAdjacentHTML('afterbegin',t)});
    document.querySelectorAll('#chosenProducts .chosen-line').forEach(line=>{if(line.querySelector('.unit-price'))return;const id=line.querySelector('[data-id]')?.dataset.id;const p=id&&byId(id);const u=p?P.unitInfo(p):'';const sp=line.querySelector('.chosen-product-info span')||line.querySelector('.chosen-product-info');if(u&&sp)sp.insertAdjacentHTML('afterend','<small class="unit-price">'+u+'</small>')});
  }
  function wrap(){const fn=window.renderCart;if(typeof fn!=='function'||fn.__withPhotos)return;window.renderCart=function(){const r=fn.apply(this,arguments);try{decorate()}catch(e){console.warn(e)}return r};window.renderCart.__withPhotos=true}
  const css=document.createElement('style');css.textContent='.unit-price{display:block;color:#0f766e;font-weight:800;font-size:.85em}#productSuggestions .suggestion .pthumb,#productDraft .pthumb{width:46px;height:46px}.chosen-product-info{display:flex;align-items:center;gap:10px}.chosen-product-info .pthumb{width:40px;height:40px}';document.head.appendChild(css);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(wrap,0),{once:true});else setTimeout(wrap,0);
  window.zipperProductPhotos?.onChange(()=>{try{if(typeof renderCart==='function')renderCart()}catch(_){}});
})();
