// Caja diaria: "🎯 Meta del mes" (punto de equilibrio).
// Muestra, para el mes en curso: cuánto llevas de ganancia, cuánto te falta para cubrir los gastos fijos,
// cuánto tienes que vender para cubrirlos (con tu margen real) y cuánto necesitas vender por día.
// Solo lee datos. Los gastos fijos del mes se guardan en este teléfono (zipperGastosFijosMes).
(function(){
  'use strict';
  const KEY='zipperGastosFijosMes',DEF=2500000;
  const $=id=>document.getElementById(id);
  const m$=n=>typeof money==='function'?money(n):'$'+Math.round(n||0).toLocaleString('es-CL');
  const today=()=>typeof localDate==='function'?localDate():new Date().toISOString().slice(0,10);
  const fixed=()=>{const r=localStorage.getItem(KEY);if(r==null||r==='')return DEF;const n=Number(r);return Number.isFinite(n)&&n>=0?n:DEF};
  const MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  // Días de trabajo (lunes a sábado) entre dos fechas, ambas incluidas.

  function compute(){
    const t=today(),y=Number(t.slice(0,4)),m=Number(t.slice(5,7))-1,day=Number(t.slice(8,10)),ym=t.slice(0,7);
    const last=new Date(y,m+1,0).getDate();
    const list=(typeof ownSales==='function'?ownSales():(typeof getSales==='function'?getSales():[])).filter(s=>String(typeof saleDate==='function'?saleDate(s):(s.fecha||'')).startsWith(ym));
    const sales=list.reduce((a,s)=>a+(typeof saleTotal==='function'?saleTotal(s):0),0);
    // El margen se mide solo con los productos que tienen precio de compra (si no, se inflaría la ganancia);
    // luego se aplica a toda la venta del mes.
    let kSales=0,kCost=0;list.forEach(s=>(s.items||[]).forEach(i=>{const pp=Number(i.purchasePrice||0);if(pp>0){kSales+=Math.round(Number(i.qty||0)*Number(i.price||0));kCost+=Math.round(Number(i.qty||0)*pp)}}));
    const cost=kSales>0?Math.round(sales*(kCost/kSales)):0;
    const gross=kSales>0?sales-cost:0;
    // Los gastos fijos del mes son el presupuesto completo (incluye bencina, comida, casa…),
    // así que lo anotado en caja NO se descuenta aquí: la caja diaria sigue igual por su lado.
    const net=gross,F=fixed();
    const margin=sales>0?gross/sales:0;
    const missing=Math.max(0,F-net);
    const salesNeeded=margin>0?Math.round(missing/margin):0;       // lo que falta vender
    const breakEven=margin>0?Math.round(F/margin):0;                // venta total del mes para empatar
    // Días de trabajo según el historial: en las últimas 8 semanas, qué días de la semana vendiste
    // (así cuenta las semanas de 3 y de 4 días). Se calcula la probabilidad de trabajar cada día.
    const all=(typeof ownSales==='function'?ownSales():(typeof getSales==='function'?getSales():[]));
    const dOf=s=>String(typeof saleDate==='function'?saleDate(s):(s.fecha||'')).slice(0,10);
    const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    const todayD=new Date(y,m,day),start=new Date(todayD);start.setDate(start.getDate()-56);
    const s0=iso(start),histDays=new Set(all.map(dOf).filter(d=>d>=s0&&d<t));
    const wdCount=[0,0,0,0,0,0,0];histDays.forEach(d=>{const [a,b,c]=d.split('-').map(Number);wdCount[new Date(a,b-1,c).getDay()]++});
    const prob=wdCount.map(n=>Math.min(1,n/8));
    const perWeek=prob.reduce((a,b)=>a+b,0);
    let histSales=0;all.forEach(x=>{const d=dOf(x);if(histDays.has(d))histSales+=(typeof saleTotal==='function'?saleTotal(x):0)});
    const avgDay=histDays.size?Math.round(histSales/histDays.size):0;   // lo que vendes en un día normal de trabajo
    const workedDates=new Set(list.map(dOf));
    const done=workedDates.size;
    let left=0;for(let d=day+1;d<=last;d++)left+=prob[new Date(y,m,d).getDay()];
    left=histDays.size?Math.round(left*10)/10:0;
    const perDay=left>=0.5?Math.round(salesNeeded/left):salesNeeded;
    const perDayProfit=done?net/done:0;
    const projNet=Math.round(net+perDayProfit*left);               // si sigues al mismo ritmo
    const total=done+left;
    return {y,m,day,last,sales,cost,gross,net,perWeek,avgDay,total,F,margin,missing,salesNeeded,breakEven,done,left,perDay,projNet,pct:F>0?Math.max(0,Math.min(100,net/F*100)):100,count:list.length};
  }

  function render(){
    const body=$('peBody');if(!body)return;
    const r=compute();
    const ok=r.net>=r.F;
    const pace=r.total?Math.round(r.done/r.total*100):100;
    const color=ok?'#059669':r.pct>=pace?'#2563eb':'#dc2626';
    const nd=n=>String(n).replace('.',',');
    let msg;
    if(!r.sales)msg='Todavía no hay ventas este mes.';
    else if(ok)msg='✅ Ya cubriste los gastos fijos del mes. Desde aquí, lo que ganes es ganancia real.';
    else if(r.margin<=0)msg='No se puede calcular: faltan los precios de compra de los productos.';
    else msg='Te faltan <b>'+m$(r.missing)+'</b> de ganancia. Para eso necesitas vender unos <b>'+m$(r.salesNeeded)+'</b> más'+(r.left>=0.5?', o sea <b>'+m$(r.perDay)+' por día de trabajo</b> en los ~'+nd(r.left)+' días que te quedan.'+(r.avgDay?' Un día normal tuyo vende '+m$(r.avgDay)+'.':''):'.');
    const proj=r.sales&&!ok&&r.margin>0?'<p class="pe-proj '+(r.projNet>=r.F?'pe-good':'pe-bad')+'">'+(r.projNet>=r.F?'👍 A este ritmo cierras el mes con unos '+m$(r.projNet)+' de ganancia: alcanzas a cubrir.':'⚠️ A este ritmo cierras el mes con unos '+m$(r.projNet)+' de ganancia: te faltarían '+m$(r.F-r.projNet)+'.')+'</p>':'';
    body.innerHTML=
      '<div class="pe-bar" aria-label="Avance"><div class="pe-fill" style="width:'+r.pct.toFixed(1)+'%;background:'+color+'"></div><div class="pe-mark" style="left:'+pace+'%" title="Donde deberías ir hoy"></div></div>'+
      '<div class="pe-barlbl"><span><b>'+Math.round(r.pct)+'%</b> cubierto</span><span>Días de trabajo hechos: '+pace+'%</span></div>'+
      '<p class="pe-msg">'+msg+'</p>'+proj+
      '<div class="pe-grid">'+
        '<span><b>'+m$(r.sales)+'</b>vendido en el mes</span>'+
        '<span><b>'+(r.margin?(r.margin*100).toFixed(1).replace('.',',')+'%':'—')+'</b>tu margen real</span>'+
        '<span><b>'+m$(r.avgDay)+'</b>vendes en un día normal</span>'+
        '<span><b>'+r.done+'</b>días trabajados este mes</span>'+
        '<span class="pe-strong"><b>'+m$(r.net)+'</b>ganancia del mes</span>'+
        '<span class="pe-strong"><b>'+m$(r.F)+'</b>gastos fijos a cubrir</span>'+
      '</div>'+
      (r.perWeek?'<p class="pe-days">📅 Según tus últimas 8 semanas trabajas unos <b>'+nd(Math.round(r.perWeek*10)/10)+' días por semana</b>.</p>':'')+
      (r.margin>0?'<p class="pe-be">🎯 Punto de equilibrio: este mes necesitas vender en total unos <b>'+m$(r.breakEven)+'</b> para no perder ni ganar.</p>':'');
    const t=$('peTitleMonth');if(t)t.textContent=MONTHS[r.m]+' '+r.y;
  }

  function build(){
    const v=$('cashView');if(!v||$('peCard'))return;
    const card=document.createElement('section');card.className='card pe-card';card.id='peCard';
    card.innerHTML='<h3>🎯 Meta del mes · <span id="peTitleMonth"></span></h3>'+
      '<p class="muted pe-help">Cuánto llevas para cubrir los gastos fijos del mes (arriendo, cuentas, casa…). Se calcula con las ventas, tu margen real y los días que trabajas según tu historial.</p>'+
      '<div id="peBody"></div>'+
      '<details class="pe-edit"><summary>✏️ Cambiar gastos fijos del mes</summary><label>Gastos fijos al mes<input id="peFixed" type="number" min="0" step="50000" inputmode="numeric"></label><small class="muted">Pon el total que necesitas en el mes: arriendo, cuentas, casa, bencina, comida… Esto no cambia la caja diaria; solo es la meta a cubrir.</small></details>';
    const nav=v.querySelector('.caja-nav'),banner=v.querySelector('.page-banner');
    (nav||banner)?(nav||banner).after(card):v.prepend(card);
    $('peFixed').value=fixed();
    $('peFixed').onchange=()=>{const n=Math.max(0,Math.round(Number($('peFixed').value)||0));try{localStorage.setItem(KEY,String(n))}catch(_){}render()};
    const css=document.createElement('style');css.textContent=
      '.pe-card h3{margin:0 0 4px}.pe-help{font-size:13px;margin:0 0 10px}'+
      '.pe-bar{position:relative;height:22px;border-radius:999px;background:#e5e7eb;overflow:hidden}.pe-fill{height:100%;border-radius:999px;transition:width .4s}.pe-mark{position:absolute;top:-2px;bottom:-2px;width:3px;background:#111827;opacity:.6}'+
      '.pe-barlbl{display:flex;justify-content:space-between;font-size:12.5px;color:#475569;margin:4px 0 8px}.pe-barlbl b{font-size:15px;color:#0f172a}'+
      '.pe-msg{font-size:15px;margin:6px 0;line-height:1.4}.pe-proj{font-size:14px;margin:6px 0;padding:8px 10px;border-radius:10px}.pe-good{background:#ecfdf5;color:#065f46}.pe-bad{background:#fef2f2;color:#991b1b}'+
      '.pe-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:8px 0}.pe-grid span{background:#f8fafc;border-radius:10px;padding:7px 8px;font-size:12px;color:#64748b;display:flex;flex-direction:column}.pe-grid b{font-size:15px;color:#0f172a}.pe-grid .pe-strong{background:#eff6ff}'+
      '.pe-days{font-size:13.5px;margin:4px 0;color:#334155}.pe-be{font-size:14px;margin:6px 0;color:#334155}.pe-edit{margin-top:6px}.pe-edit summary{cursor:pointer;font-weight:700;color:#3730a3;padding:6px 0}.pe-edit small{display:block;margin-top:4px}';
    document.head.appendChild(css);
    render();
  }
  document.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('#cashTab'))setTimeout(()=>{build();render()},80)});
  window.addEventListener('storage',e=>{if(['zipperComprobantes','zipperGastosCaja',KEY].includes(e.key))render()});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(build,400),{once:true});else setTimeout(build,400);
  window.zipperMetaMes={render};
})();
