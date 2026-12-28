// Historial: "🧾 Facturación".
// Muestra la última venta con su botón para facturar (abrir el SII y copiar los datos en orden)
// y la lista de ventas recientes para facturar cualquiera de ellas. Usa la misma ventana
// "Datos para facturar" de siempre (openInvoiceDetail). Solo lee datos.
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const st={filter:'send',shown:20};
  const e$=v=>typeof esc==='function'?esc(v):String(v??'');
  const m$=n=>typeof money==='function'?money(n):'$'+Math.round(n||0);
  const sDate=s=>typeof saleDate==='function'?saleDate(s):String(s.fecha||'').slice(0,10);
  const nice=d=>typeof historyNiceDate==='function'?historyNiceDate(d,true):d;
  const today=()=>typeof localDate==='function'?localDate():new Date().toISOString().slice(0,10);
  const state=s=>typeof saleInvoiceState==='function'?saleInvoiceState(s):'normal';
  const badge=s=>typeof invoiceBadge==='function'?invoiceBadge(state(s)):'';
  const total=s=>typeof saleTotal==='function'?saleTotal(s):0;
  function sales(){
    let list=[];try{list=(typeof ownSales==='function'?ownSales():getSales())}catch(_){list=[]}
    return list.slice().sort((a,b)=>sDate(b).localeCompare(sDate(a))||Number(b.folio||0)-Number(a.folio||0));
  }
  function filtered(all){
    const t=today(),d7=new Date();d7.setDate(d7.getDate()-6);
    const w=d7.getFullYear()+'-'+String(d7.getMonth()+1).padStart(2,'0')+'-'+String(d7.getDate()).padStart(2,'0');
    if(st.filter==='send')return all.filter(s=>state(s)==='send'&&sDate(s)>=w);
    if(st.filter==='today')return all.filter(s=>sDate(s)===t);
    return all.filter(s=>sDate(s)>=w);
  }
  function row(s){
    return '<article class="fact-row"><div><strong>#'+e$(s.folio)+' · '+e$(s.cliente)+'</strong> '+badge(s)+'<span>'+e$(nice(sDate(s)))+' · '+m$(total(s))+'</span></div><button type="button" class="primary fact-open" data-id="'+e$(s.id)+'">📄 Facturar</button></article>';
  }
  function render(){
    const body=$('factBody');if(!body)return;
    const all=sales(),last=all[0];
    const list=filtered(all);
    body.innerHTML=
      (last?'<div class="fact-last"><div class="fact-last-head">Última venta</div><strong>#'+e$(last.folio)+' · '+e$(last.cliente)+'</strong> '+badge(last)+'<span>'+e$(nice(sDate(last)))+' · '+m$(total(last))+'</span>'+
        '<button type="button" class="primary wide fact-open" data-id="'+e$(last.id)+'">📄 Datos para facturar: abrir SII y copiar todo en orden</button></div>':'<p class="muted">Todavía no hay ventas.</p>')+
      '<div class="fact-sii"><button type="button" class="secondary fact-sii-open" data-kind="afecta">🔗 Abrir SII · Factura normal</button><button type="button" class="secondary fact-sii-open" data-kind="exenta">🍂 Abrir SII · Factura exenta</button></div>'+
      '<div class="segmented fact-filter">'+[['send','Por facturar'],['today','Hoy'],['week','Últimos 7 días']].map(([k,t])=>'<button type="button" data-f="'+k+'"'+(st.filter===k?' class="active"':'')+'>'+t+'</button>').join('')+'</div>'+
      (list.length?list.slice(0,st.shown).map(row).join('')+(list.length>st.shown?'<button type="button" class="secondary wide fact-more">Ver más ('+(list.length-st.shown)+')</button>':''):'<p class="muted empty-state">'+(st.filter==='send'?'No hay ventas con "Enviar factura" en los últimos 7 días.':'No hay ventas en este período.')+'</p>');
  }
  function build(){
    const view=$('historyView');if(!view||$('factCard'))return;
    const anchor=view.querySelector('section.history-card');if(!anchor)return;
    const card=document.createElement('section');card.className='card fact-card';card.id='factCard';
    card.innerHTML='<div class="kicker">SII</div><h2>🧾 Facturación</h2><p class="muted">Toca <b>Facturar</b> en una venta: se abre la ventana con el botón para abrir el SII y copiar el RUT, nombre, cantidades y precios en orden.</p><div id="factBody"></div>';
    anchor.insertAdjacentElement('afterend',card);
    card.addEventListener('click',ev=>{
      const o=ev.target.closest('.fact-open');if(o){if(typeof openInvoiceDetail==='function')openInvoiceDetail(o.dataset.id);return}
      const s=ev.target.closest('.fact-sii-open');if(s){const url=typeof SII_URL!=='undefined'&&SII_URL[s.dataset.kind];if(url){if(typeof openSii==='function')openSii(url);else window.open(url,'zipperSII')}return}
      const f=ev.target.closest('.fact-filter button');if(f){st.filter=f.dataset.f;st.shown=20;render();return}
      if(ev.target.closest('.fact-more')){st.shown+=20;render()}
    });
    const css=document.createElement('style');css.textContent=
      '.fact-last{border:2px solid #be185d;border-radius:14px;padding:12px;margin:8px 0;background:#fdf2f8}.fact-last-head{font-size:12px;font-weight:900;color:#be185d;text-transform:uppercase;letter-spacing:.06em}.fact-last strong{font-size:16px}.fact-last span{display:block;color:#475569;margin:3px 0 10px}'+
      '.fact-sii{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0}.fact-sii button{min-height:46px}'+
      '.fact-filter{grid-template-columns:repeat(3,1fr)!important;margin:10px 0}'+
      '.fact-row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid #e5e7eb}.fact-row span{display:block;color:#6b7280;font-size:12.5px;margin-top:3px}.fact-row button{white-space:nowrap;min-height:40px}'+
      '@media(max-width:600px){.fact-sii{grid-template-columns:1fr}}';
    document.head.appendChild(css);
    render();
  }
  document.addEventListener('click',ev=>{if(ev.target.closest&&ev.target.closest('#historyTab'))setTimeout(()=>{build();render()},80)});
  window.addEventListener('storage',ev=>{if(ev.key==='zipperComprobantes'||ev.key==='zipperClientes')render()});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(build,350),{once:true});else setTimeout(build,350);
  window.zipperFacturacion={render};
})();
