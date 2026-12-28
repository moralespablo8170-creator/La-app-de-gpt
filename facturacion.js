// Historial: "🧾 Facturación".
// Muestra la última venta con su botón para facturar (abrir el SII y copiar los datos en orden)
// y la lista de ventas recientes para facturar cualquiera de ellas. Usa la misma ventana
// "Datos para facturar" de siempre (openInvoiceDetail). Solo lee datos.
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const st={shown:30};
  const e$=v=>typeof esc==='function'?esc(v):String(v??'');
  const m$=n=>typeof money==='function'?money(n):'$'+Math.round(n||0);
  const sDate=s=>typeof saleDate==='function'?saleDate(s):String(s.fecha||'').slice(0,10);
  const nice=d=>typeof historyNiceDate==='function'?historyNiceDate(d,true):d;
  const state=s=>typeof saleInvoiceState==='function'?saleInvoiceState(s):'normal';
  const total=s=>typeof saleTotal==='function'?saleTotal(s):0;
  const byNewest=(a,b)=>sDate(b).localeCompare(sDate(a))||Number(b.folio||0)-Number(a.folio||0);
  function allSales(){let l=[];try{l=(typeof ownSales==='function'?ownSales():getSales())}catch(_){l=[]}return l.slice().sort(byNewest)}
  // Mismo período y búsqueda que arriba en Historial (Hoy, Esta semana, Desde/Hasta, Buscar).
  function inRange(all){
    const from=$('historyFrom')?.value||'',to=$('historyTo')?.value||'',text=String($('historySearch')?.value||'').trim().toLowerCase();
    return all.filter(s=>(!from||sDate(s)>=from)&&(!to||sDate(s)<=to)&&(typeof historyMatches!=='function'||historyMatches(s,text)));
  }
  function rangeLabel(){const f=$('historyFrom')?.value,t=$('historyTo')?.value;return f&&t?(f===t?nice(f):nice(f)+' → '+nice(t)):f?'Desde '+nice(f):t?'Hasta '+nice(t):'Todo'}
  // Una fila por CLIENTE atendido en el período (todas sus ventas juntas = una factura).
  function clientRow(e,i){
    const made=typeof clientRowMade==='function'&&clientRowMade(e),send=!!e.pending&&!made,c=e.client;
    const remIds=typeof remedyProductIds==='function'?remedyProductIds():new Set();
    const net=typeof invoiceSaleTotal==='function'?Math.round(e.sales.reduce((a,s)=>a+invoiceSaleTotal(s,remIds),0)/1.19):0;
    const dates=[...e.dates].sort().map(d=>typeof historyNiceDate==='function'?historyNiceDate(d):d);
    return '<article class="fact-row'+(send?' fact-send':'')+(made?' fact-made':'')+'"><div><strong>'+e$(e.name)+'</strong>'+(made?' <span class="badge badge-green">✔ Hecho</span>':'')+(send?' <span class="badge badge-red">Enviar factura</span>':'')+
      '<span>RUT: '+e$(c?.rut||'Sin RUT')+(c?.razonSocial?' · '+e$(c.razonSocial):'')+'</span>'+
      '<span>🛒 '+e$(dates.join(', '))+' · '+e.sales.length+(e.sales.length===1?' venta':' ventas')+' · '+m$(e.total)+(net?' · Neto a facturar '+m$(net):'')+'</span></div>'+
      '<div class="fact-btns"><button type="button" class="primary fact-client" data-i="'+i+'">📄 Facturar</button>'+(made?'<button type="button" class="secondary fact-made-toggle" data-i="'+i+'" data-on="0">↩️ Desmarcar</button>':'<button type="button" class="invoice-made-btn fact-made-toggle" data-i="'+i+'" data-on="1">✅ Hecho</button>')+'</div></article>';
  }
  let rows=[];
  function render(){
    const body=$('factBody');if(!body)return;
    rows=(typeof attendedClients==='function'?attendedClients():[]).filter(e=>e.sales&&e.sales.length);
    rows.forEach(e=>{if(e.total==null)e.total=e.sales.reduce((a,s)=>a+total(s),0)});
    const idx=rows.map((e,i)=>i),send=idx.filter(i=>rows[i].pending),grand=rows.reduce((a,e)=>a+e.total,0);
    body.innerHTML=
      '<p class="fact-range">📅 Período: <b>'+e$(rangeLabel())+'</b> <small>(se cambia arriba, en Hoy / Esta semana / flechas / Desde–Hasta)</small></p>'+
      '<p class="fact-sum"><b>'+rows.length+'</b> '+(rows.length===1?'cliente':'clientes')+' con ventas · '+m$(grand)+'</p>'+(rows.length?'<p class="invoice-made-count">✅ Hechos: <b>'+rows.filter(e=>typeof clientRowMade==='function'&&clientRowMade(e)).length+'</b> de '+rows.length+'</p>':'')+
      '<div class="fact-sii"><button type="button" class="secondary fact-sii-open" data-kind="afecta">🔗 Abrir SII · Factura normal</button><button type="button" class="secondary fact-sii-open" data-kind="exenta">🍂 Abrir SII · Factura exenta</button></div>'+
      (rows.length?'<button type="button" class="secondary wide fact-copy-list">📋 Copiar lista de clientes para facturar</button>':'')+
      '<h3 class="fact-h fact-h-send">🔴 Marcados "Enviar factura" ('+send.length+')</h3>'+
      (send.length?send.map(i=>clientRow(rows[i],i)).join(''):'<p class="muted">Ningún cliente marcado con "Enviar factura" en este período.</p>')+
      '<h3 class="fact-h">👥 Todos los clientes del período ('+rows.length+')</h3>'+
      (rows.length?idx.slice(0,st.shown).map(i=>clientRow(rows[i],i)).join('')+(rows.length>st.shown?'<button type="button" class="secondary wide fact-more">Ver más ('+(rows.length-st.shown)+')</button>':''):'<p class="muted empty-state">No hay ventas en este período.</p>');
  }
  let rt=null;const later=()=>{clearTimeout(rt);rt=setTimeout(()=>{st.shown=30;render()},120)};
  function build(){
    const view=$('historyView');if(!view||$('factCard'))return;
    const anchor=view.querySelector('section.history-card');if(!anchor)return;
    const card=document.createElement('section');card.className='card fact-card';card.id='factCard';
    card.innerHTML='<div class="kicker">SII</div><h2>🧾 Facturación</h2><p class="muted">Cada cliente atendido en el período, con todas sus ventas juntas. Toca <b>Facturar</b>: se abre el resumen con el botón para abrir el SII y copiar el RUT, nombre, cantidades y precios en orden.</p><div id="factBody"></div>';
    anchor.insertAdjacentElement('afterend',card);
    card.addEventListener('click',ev=>{
      const o=ev.target.closest('.fact-client');if(o){const r=rows[Number(o.dataset.i)];if(r&&typeof openClientInvoiceSummary==='function')openClientInvoiceSummary(r);return}
      const mt=ev.target.closest('.fact-made-toggle');if(mt){const r=rows[Number(mt.dataset.i)];if(r&&typeof setClientInvoiceMade==='function'&&setClientInvoiceMade(r,mt.dataset.on==='1')){render();try{if(typeof historyType!=='undefined'&&historyType==='clients')renderHistory()}catch(_){}}return}
      if(ev.target.closest('.fact-copy-list')){if(typeof copyAttendedClients==='function')copyAttendedClients(rows);return}
      const s=ev.target.closest('.fact-sii-open');if(s){const url=typeof SII_URL!=='undefined'&&SII_URL[s.dataset.kind];if(url){if(typeof openSii==='function')openSii(url);else window.open(url,'zipperSII')}return}
      if(ev.target.closest('.fact-more')){st.shown+=30;render()}
    });
    const css=document.createElement('style');css.textContent=
      '.fact-last{border:2px solid #be185d;border-radius:14px;padding:12px;margin:8px 0;background:#fdf2f8}.fact-last-head{font-size:12px;font-weight:900;color:#be185d;text-transform:uppercase;letter-spacing:.06em}.fact-last strong{font-size:16px}.fact-last span{display:block;color:#475569;margin:3px 0 10px}'+
      '.fact-sii{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0}.fact-sii button{min-height:46px}'+
      '.fact-row .badge,.fact-last .badge{display:inline-block!important;width:auto!important;margin:3px 0 0}.fact-range{margin:10px 0 4px;font-size:14px}.fact-range small{color:#64748b}.fact-h{margin:14px 0 4px;font-size:16px}.fact-h-send{color:#b91c1c}.fact-row.fact-send{background:#fef2f2;border:1px solid #fca5a5;border-radius:12px;padding:10px;margin:6px 0}'+
      '.fact-row .badge-red{background:#dc2626!important;color:#fff!important;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:800}.fact-row .badge{display:inline-block!important;width:auto!important;margin:3px 0 0}.fact-range{margin:10px 0 4px;font-size:14px}.fact-range small{color:#64748b}.fact-sum{margin:2px 0 8px;font-size:14px;color:#334155}.fact-h{margin:14px 0 4px;font-size:16px}.fact-h-send{color:#b91c1c}.fact-row.fact-send{background:#fef2f2;border:1px solid #fca5a5;border-radius:12px;padding:10px;margin:6px 0}.fact-row.fact-made{opacity:.62;background:#f0fdf4;border-radius:12px;padding:10px;margin:6px 0}.fact-btns{display:grid;gap:6px}.fact-btns button{min-height:40px;white-space:nowrap}'+
      '.fact-row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid #e5e7eb}.fact-row span{display:block;color:#6b7280;font-size:12.5px;margin-top:3px}.fact-row button{white-space:nowrap;min-height:40px}'+
      '@media(max-width:600px){.fact-sii{grid-template-columns:1fr}}';
    document.head.appendChild(css);
    render();
  }
  document.addEventListener('click',ev=>{if(ev.target.closest&&ev.target.closest('#historyTab'))setTimeout(()=>{build();render()},80)});
  document.addEventListener('click',ev=>{if(ev.target.closest&&ev.target.closest('#historyQuick, #historyPrev, #historyNext, .history-card .segmented, .history-card [data-quick]'))later()},true);
  document.addEventListener('change',ev=>{if(ev.target&&/^history(From|To|InvoiceOnly)$/.test(ev.target.id||''))later()},true);
  document.addEventListener('input',ev=>{if(ev.target&&ev.target.id==='historySearch')later()},true);
  window.addEventListener('storage',ev=>{if(ev.key==='zipperComprobantes'||ev.key==='zipperClientes')render()});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(build,350),{once:true});else setTimeout(build,350);
  window.zipperFacturacion={render};
})();
