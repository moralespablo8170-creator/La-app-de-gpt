// Historial: botones de acceso rápido bajo el título para ir directo a cada sección
// (Ventas, Respaldo, Firebase, Vendedores, Catálogo…) y, en cada sección, un botón para volver arriba.
// Las secciones se detectan solas, así que si se agrega una nueva también aparece su botón.
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const ICON={'RESPALDO':'💾','FIREBASE':'☁️','CLIENTES':'📒','CATÁLOGO':'📒'};
  // Ícono y color propio de cada botón (dibujo blanco sobre un cuadro de color).
  const ART={
    ventas:['#16a34a','#4ade80','<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>'],
    factura:['#db2777','#fb7185','<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>'],
    cliente:['#7c3aed','#c084fc','<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'],
    respaldo:['#d97706','#fbbf24','<path d="M12 2v8"/><path d="m16 6-4 4-4-4"/><rect width="20" height="8" x="2" y="14" rx="2"/><path d="M6 18h.01"/><path d="M10 18h.01"/>'],
    nube:['#ea580c','#fb923c','<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/><path d="m9 13 2 2 4-4"/>'],
    catalogo:['#0d9488','#2dd4bf','<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>'],
    vendedores:['#2563eb','#60a5fa','<rect width="20" height="14" x="2" y="7" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>'],
    editar:['#4f46e5','#a5b4fc','<path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/>'],
    cobranza:['#dc2626','#f87171','<path d="M12 2v20"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>'],
    sincompra:['#0284c7','#38bdf8','<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'],
    informe:['#4f46e5','#a5b4fc','<path d="M3 3v18h18"/><path d="M7 16v-4"/><path d="M12 16V8"/><path d="M17 16v-7"/>'],
    otro:['#475569','#94a3b8','<path d="M20 10c0 4.99-5.54 10.19-7.4 11.8a1 1 0 0 1-1.2 0C9.54 20.19 4 14.99 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>']
  };
  function btn(key,txt,attr){const a=ART[key]||ART.otro;return '<button type="button" '+attr+' style="--c1:'+a[0]+';--c2:'+a[1]+'"><i class="ha-ico"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+a[2]+'</svg></i>'+txt+'</button>'}
  function label(card){
    if(card.classList.contains('history-card'))return {key:'ventas',txt:'Ventas y facturas'};
    const k=(card.querySelector('.kicker')?.textContent||'').trim().toUpperCase();
    let h=(card.querySelector('h2')?.textContent||'').replace(/[\u{1F300}-\u{1FAFF}☀-➿]/gu,'').trim();
    if(card.id==='hcCard')return {key:'cliente',txt:'Por cliente'};
    if(card.id==='factCard')return {key:'factura',txt:'Facturación'};
    if(/catálogo/i.test(h))return {key:'catalogo',txt:'Catálogo'};
    if(k==='FIREBASE'||/nube/i.test(h))return {key:'nube',txt:'Firebase'};
    if(/respaldo/i.test(h))return {key:'respaldo',txt:'Respaldo'};
    return {key:'otro',txt:h.split(/\s+/).slice(0,2).join(' ')||k||'Sección'};
  }
  function cards(view){return [...view.children].filter(e=>e.matches('section.card')&&!e.classList.contains('hidden')&&e.id!=='paymentHistoryEdit')}
  function go(el){el.scrollIntoView({behavior:'smooth',block:'start'})}
  function render(){
    const view=$('historyView');if(!view)return;
    let nav=$('historyShortcuts');
    if(!nav){nav=document.createElement('nav');nav.id='historyShortcuts';nav.className='hist-atajos';nav.setAttribute('aria-label','Ir a una sección');
      const banner=view.querySelector('.page-banner');if(banner)banner.insertAdjacentElement('afterend',nav);else view.prepend(nav);
      nav.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
        if(b.dataset.act){$(b.dataset.act)?.click();return}
        if(b.dataset.hist){try{setHistoryType(b.dataset.hist)}catch(_){}const hc=view.querySelector('section.history-card');if(hc)go(hc);return}
        const el=b.dataset.id&&$(b.dataset.id);if(el)go(el)})}
    const list=cards(view);
    list.forEach((c,i)=>{if(!c.id)c.id='histSec'+i;
      if(!c.classList.contains('history-card')&&!c.querySelector(':scope > .hist-arriba')){const up=document.createElement('button');up.type='button';up.className='hist-arriba';up.textContent='⬆ Volver arriba';up.onclick=()=>go(nav);c.appendChild(up)}});
    // Botón "Subir al inicio" al costado del título de cada sección (igual que en Productos).
    list.forEach(c=>{if(c.querySelector(':scope > .hist-subir-top'))return;const b=document.createElement('button');b.type='button';b.className='subir-inicio subir-mini hist-subir-top';b.textContent='⬆️ Subir al inicio';b.onclick=e=>{e.preventDefault();e.stopPropagation();window.scrollTo({top:0,behavior:'smooth'})};
      const h=c.querySelector(':scope > h2');if(h)h.insertAdjacentElement('afterend',b);else c.prepend(b)});
    const btns=[];list.forEach(c=>{const l=label(c);if(c.classList.contains('history-card')){btns.push(btn('ventas','Ventas y facturas','data-hist="sales"'));btns.push(btn('cobranza','Cobranza','data-hist="pending"'));btns.push(btn('sincompra','Sin comprar','data-hist="lost"'))}else btns.push(btn(l.key,l.txt,'data-id="'+c.id+'"'))});
    btns.push(btn('informe','Informe de ventas por vendedor','data-hist="sellers"'));
    if($('sellerAdminOpen'))btns.push(btn('vendedores','Control de vendedores','data-act="sellerAdminOpen"'));
    const html=btns.join('');if(nav.innerHTML!==html)nav.innerHTML=html;
  }
  function start(){
    const view=$('historyView');if(!view)return;
    const css=document.createElement('style');
    css.textContent='.hist-atajos{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;margin:0 0 14px;scroll-margin-top:12px}.hist-atajos button{display:flex!important;align-items:center;gap:10px;min-height:56px;padding:7px 10px 7px 7px!important;border-radius:16px!important;border:2px solid color-mix(in srgb,var(--c1) 35%,#fff)!important;background:#fff!important;color:#0f172a!important;font-weight:900;font-size:15px;text-align:left;margin:0;box-shadow:0 3px 10px color-mix(in srgb,var(--c1) 18%,transparent)}.hist-atajos button:active{transform:scale(.97)}.hist-atajos .ha-ico{flex:0 0 40px;width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:linear-gradient(135deg,var(--c1),var(--c2));box-shadow:inset 0 -2px 0 rgba(0,0,0,.12),0 2px 6px color-mix(in srgb,var(--c1) 40%,transparent)}.hist-atajos .ha-ico svg{width:23px;height:23px}#historyView > section.card{scroll-margin-top:12px}.hist-arriba{display:block;width:100%;margin:14px 0 0;min-height:44px;border-radius:12px;border:1px solid #cbd5e1;background:#f1f5f9;color:#0f172a;font-weight:800}';
    document.head.appendChild(css);
    render();
    let t=null;new MutationObserver(()=>{clearTimeout(t);t=setTimeout(render,150)}).observe(view,{childList:true,attributes:true,attributeFilter:['class']});
  }
  // Botón flotante ⬆️ cuando bajas mucho en Historial.
  let flot=null;
  function flotante(){
    const v=$('historyView');
    if(!flot){flot=document.createElement('button');flot.type='button';flot.id='histSubirFlotante';flot.className='subir-flotante';flot.setAttribute('aria-label','Subir al inicio');flot.textContent='⬆️';flot.onclick=()=>window.scrollTo({top:0,behavior:'smooth'});document.body.appendChild(flot)}
    flot.classList.toggle('visible',!!v&&!v.classList.contains('hidden')&&window.scrollY>600);
  }
  window.addEventListener('scroll',flotante,{passive:true});
  document.addEventListener('click',()=>setTimeout(flotante,50),true);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(start,0),{once:true});else setTimeout(start,0);
})();
