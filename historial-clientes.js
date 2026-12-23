// Historial: "👥 Ventas por cliente".
// Busca clientes por nombre, dirección o RUT, filtra por semana y día de ruta, y muestra por cliente:
// cuántas veces compró, total, promedio por compra, promedio al mes, ganancia y cada venta con su detalle.
// Se pueden marcar varios clientes y compararlos lado a lado y mes a mes.
// Solo lee datos (no modifica ventas ni clientes).
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const LIMIT_KEY='zipperHcLimiteMes';
  const st={period:'3m',from:'',to:'',q:'',week:'',day:'',sort:'total',open:new Set(),sel:new Set(),shown:40};
  const DAYS_LIST=(typeof DAYS!=='undefined'&&DAYS)||['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
  const m$=n=>typeof money==='function'?money(n):'$'+Math.round(n||0).toLocaleString('es-CL');
  const e$=s=>typeof esc==='function'?esc(s):String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const nice=(d,y)=>typeof historyNiceDate==='function'?historyNiceDate(d,y):d;
  const today=()=>typeof localDate==='function'?localDate():new Date().toISOString().slice(0,10);
  const sDate=s=>String(s.fecha||s.date||'').slice(0,10);
  const sTotal=s=>typeof saleTotal==='function'?saleTotal(s):(s.items||[]).reduce((a,i)=>a+Math.round((+i.qty||0)*(+i.price||0)),0);
  const sProfit=s=>(s.items||[]).reduce((a,i)=>a+(Number(i.purchasePrice)>0?Math.round((+i.qty||0)*((+i.price||0)-(+i.purchasePrice||0))):0),0);
  const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  const parse=s=>{const [y,m,d]=String(s).split('-').map(Number);return new Date(y,(m||1)-1,d||1)};
  const daysBetween=(a,b)=>Math.round((parse(b)-parse(a))/864e5);
  const MONTHS=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  const limit=()=>{const raw=localStorage.getItem(LIMIT_KEY);if(raw==null||raw==='')return 40000;const n=Number(raw);return Number.isFinite(n)&&n>=0?n:40000};

  function range(){
    const t=today(),d=parse(t);
    if(st.period==='custom')return {from:st.from,to:st.to||t};
    if(st.period==='month')return {from:t.slice(0,8)+'01',to:t};
    if(st.period==='year')return {from:t.slice(0,4)+'-01-01',to:t};
    if(st.period==='all')return {from:'',to:t};
    const months=st.period==='6m'?6:st.period==='1m'?1:3;
    const f=new Date(d);f.setMonth(f.getMonth()-months);f.setDate(f.getDate()+1);
    return {from:iso(f),to:t};
  }
  function routeText(c){
    if(typeof clientRoute!=='function')return '';
    return ['A','B'].map(w=>{const r=clientRoute(c,w);return r&&r.day?'Sem '+w+' · '+r.day:''}).filter(Boolean).join(' / ');
  }
  function routeMatch(c){
    if(!st.week&&!st.day)return true;
    if(typeof clientRoute!=='function')return true;
    const weeks=st.week?[st.week]:['A','B'];
    return weeks.some(w=>{const r=clientRoute(c,w);if(!r)return false;return !st.day||norm(r.day)===norm(st.day)});
  }
  function clients(){
    try{return (typeof getClients==='function'?getClients():JSON.parse(localStorage.getItem('zipperClientes')||'[]'))}catch(_){return []}
  }
  function sales(){
    try{return typeof salesRO==='function'?salesRO():(typeof getSales==='function'?getSales():JSON.parse(localStorage.getItem('zipperComprobantes')||'[]'))}catch(_){return []}
  }

  // Calcula las cifras de cada cliente dentro del período.
  function compute(){
    const {from,to}=range(),q=norm(st.q);
    const byClient=new Map();
    sales().forEach(s=>{const d=sDate(s);if(!d||(from&&d<from)||(to&&d>to))return;const k=String(s.clienteId??'');if(!byClient.has(k))byClient.set(k,[]);byClient.get(k).push(s)});
    const lastEver=new Map(),firstEver=new Map();
    sales().forEach(s=>{const k=String(s.clienteId??''),d=sDate(s);if(!d)return;if(!lastEver.has(k)||d>lastEver.get(k))lastEver.set(k,d);if(!firstEver.has(k)||d<firstEver.get(k))firstEver.set(k,d)});
    const t=today();
    const rows=clients().filter(c=>{
      if(!routeMatch(c))return false;
      if(!q)return true;
      return [c.name,c.address,c.comuna,c.rut,c.razonSocial].some(v=>norm(v).includes(q));
    }).map(c=>{
      const list=(byClient.get(String(c.id))||[]).slice().sort((a,b)=>sDate(b).localeCompare(sDate(a))||Number(b.folio||0)-Number(a.folio||0));
      const days=new Set(list.map(sDate));
      const total=list.reduce((a,s)=>a+sTotal(s),0),profit=list.reduce((a,s)=>a+sProfit(s),0);
      const first=list.length?sDate(list[list.length-1]):'',last=list.length?sDate(list[0]):'';
      // Meses que abarca: desde el inicio del período (o la 1ª compra si el período es "Todo") hasta hoy/fin.
      // Si el cliente empezó a comprar después del inicio del período, se cuenta desde su primera compra.
      const fe=firstEver.get(String(c.id))||first;const start=from&&fe&&fe>from?fe:(from||first);
      const months=start?Math.max(1,daysBetween(start,to||t)/30.44):1;
      const visits=days.size;
      const lastAny=lastEver.get(String(c.id))||'';
      return {c,list,visits,total,profit,avg:visits?Math.round(total/visits):0,perMonth:Math.round(total/months),first,last,
        since:lastAny?daysBetween(lastAny,t):null,lastAny,every:visits>1?Math.round(daysBetween(first,last)/(visits-1)):null};
    });
    const S={total:(a,b)=>b.total-a.total,avg:(a,b)=>b.avg-a.avg,visits:(a,b)=>b.visits-a.visits,month:(a,b)=>b.perMonth-a.perMonth,
      low:(a,b)=>a.perMonth-b.perMonth||a.total-b.total,last:(a,b)=>String(b.last).localeCompare(String(a.last)),
      old:(a,b)=>(b.since??1e9)-(a.since??1e9),name:(a,b)=>String(a.c.name).localeCompare(String(b.c.name),'es')};
    rows.sort(S[st.sort]||S.total);
    return {rows,from,to};
  }

  function itemsText(s){return (s.items||[]).map(i=>'<li><span>'+(+i.qty||0)+' × '+e$(i.desc||'Producto')+'</span><b>'+m$(Math.round((+i.qty||0)*(+i.price||0)))+'</b></li>').join('')}
  function topProducts(list,n){
    const m=new Map();list.forEach(s=>(s.items||[]).forEach(i=>{const k=i.desc||'Producto',o=m.get(k)||{q:0,t:0};o.q+=+i.qty||0;o.t+=Math.round((+i.qty||0)*(+i.price||0));m.set(k,o)}));
    return [...m].sort((a,b)=>b[1].t-a[1].t).slice(0,n);
  }
  function flag(r){
    if(!r.visits)return '<span class="hc-badge hc-gray">Sin compras en el período</span>';
    if(r.perMonth<limit())return '<span class="hc-badge hc-red">⚠️ Bajo: '+m$(r.perMonth)+' al mes</span>';
    return '';
  }
  function row(r){
    const id=String(r.c.id),open=st.open.has(id),sel=st.sel.has(id);
    const since=r.since==null?'Nunca ha comprado':r.since===0?'Compró hoy':'Última compra hace '+r.since+(r.since===1?' día':' días');
    return '<article class="hc-row'+(sel?' hc-selected':'')+'" data-id="'+e$(id)+'">'+
      '<div class="hc-head"><label class="hc-check"><input type="checkbox" class="hc-sel" data-id="'+e$(id)+'"'+(sel?' checked':'')+' aria-label="Marcar para comparar"></label>'+
      '<div class="hc-name"><strong>'+e$(r.c.name)+'</strong><small>'+e$([r.c.address,r.c.comuna].filter(Boolean).join(', ')||'Sin dirección')+(routeText(r.c)?' · '+e$(routeText(r.c)):'')+'</small>'+flag(r)+'</div></div>'+
      '<div class="hc-stats"><span><b>'+m$(r.total)+'</b>total</span><span><b>'+r.visits+'</b>'+(r.visits===1?'compra':'compras')+'</span><span><b>'+m$(r.avg)+'</b>por compra</span><span><b>'+m$(r.perMonth)+'</b>al mes</span>'+(r.profit?'<span><b>'+m$(r.profit)+'</b>ganancia</span>':'')+'<span><b>'+(r.every!=null?'c/'+r.every+' d':'—')+'</b>frecuencia</span></div>'+
      '<div class="hc-foot"><small>'+e$(since)+(r.lastAny?' ('+e$(nice(r.lastAny,true))+')':'')+'</small>'+(r.list.length?'<button type="button" class="secondary hc-toggle" data-id="'+e$(id)+'">'+(open?'▾ Ocultar compras':'▸ Ver compras ('+r.list.length+')')+'</button>':'')+'</div>'+
      (open?'<div class="hc-detail">'+(()=>{const tp=topProducts(r.list,5);return tp.length?'<div class="hc-top"><b>Lo que más compra:</b> '+tp.map(([k,o])=>e$(k)+' ('+o.q+')').join(' · ')+'</div>':''})()+
        r.list.map(s=>'<details class="hc-sale"><summary><span>📅 '+e$(nice(sDate(s),true))+' · #'+e$(s.folio)+'</span><b>'+m$(sTotal(s))+'</b></summary><ul>'+itemsText(s)+'</ul>'+(s.paymentStatus==='pending'||s.paymentMethod==='pending'?'<small class="hc-pend">Pendiente de pago</small>':'')+'</details>').join('')+'</div>':'')+
    '</article>';
  }
  function monthKeys(from,to,rows){
    let start=from;if(!start){const f=rows.flatMap(r=>r.list.map(sDate)).sort()[0];start=f||to}
    const keys=[];let d=parse(start.slice(0,7)+'-01');const end=parse(to.slice(0,7)+'-01');
    while(d<=end&&keys.length<36){keys.push(iso(d).slice(0,7));d.setMonth(d.getMonth()+1)}
    return keys;
  }
  function compare(rows,from,to){
    const pick=rows.filter(r=>st.sel.has(String(r.c.id)));
    if(pick.length<1)return '';
    const keys=monthKeys(from,to,pick);
    const head='<tr><th></th>'+pick.map(r=>'<th>'+e$(r.c.name)+'</th>').join('')+'</tr>';
    const line=(label,fn)=>'<tr><td>'+label+'</td>'+pick.map(r=>'<td>'+fn(r)+'</td>').join('')+'</tr>';
    const best=(fn)=>{const v=pick.map(fn);return Math.max(...v)};
    const hi=(fn,fmt)=>r=>{const v=fn(r);return (pick.length>1&&v===best(fn)&&v>0?'<b class="hc-best">':'<b>')+fmt(v)+'</b>'};
    const body=line('Total',hi(r=>r.total,m$))+line('Compras',hi(r=>r.visits,v=>v))+line('Promedio por compra',hi(r=>r.avg,m$))+line('Promedio al mes',hi(r=>r.perMonth,m$))+
      (pick.some(r=>r.profit)?line('Ganancia',hi(r=>r.profit,m$)):'')+line('Compra cada',r=>r.every!=null?r.every+(r.every===1?' día':' días'):'—')+line('Última compra',r=>r.lastAny?e$(nice(r.lastAny)):'—')+
      '<tr class="hc-sub"><td colspan="'+(pick.length+1)+'">Mes a mes</td></tr>'+
      keys.map(k=>{const [y,m]=k.split('-');return line(MONTHS[Number(m)-1]+' '+y.slice(2),r=>{const list=r.list.filter(s=>sDate(s).startsWith(k));const t=list.reduce((a,s)=>a+sTotal(s),0);const v=new Set(list.map(sDate)).size;return t?m$(t)+'<small> · '+v+(v===1?' compra':' compras')+'</small>':'<span class="hc-zero">—</span>'})}).join('')+
      '<tr class="hc-sub"><td colspan="'+(pick.length+1)+'">Lo que más compra</td></tr>'+
      line('Top 3',r=>topProducts(r.list,3).map(([k,o])=>e$(k)+' ('+o.q+')').join('<br>')||'—');
    return '<div class="hc-compare"><div class="hc-compare-head"><strong>⚖️ Comparando '+pick.length+(pick.length===1?' cliente':' clientes')+'</strong><button type="button" class="ghost" id="hcClearSel">Quitar marcas</button></div><div class="hc-table-wrap"><table class="hc-table"><thead>'+head+'</thead><tbody>'+body+'</tbody></table></div></div>';
  }

  function render(){
    const box=$('hcBody');if(!box)return;
    const {rows,from,to}=compute();
    const withSales=rows.filter(r=>r.visits),tot=withSales.reduce((a,r)=>a+r.total,0),low=withSales.filter(r=>r.perMonth<limit()).length;
    $('hcRangeLabel').textContent=(from?nice(from,true):'Desde el inicio')+' → '+nice(to,true);
    const list=rows.slice(0,st.shown);
    box.innerHTML='<div class="hc-summary"><span><b>'+rows.length+'</b>'+(rows.length===1?'cliente':'clientes')+'</span><span><b>'+withSales.length+'</b>con compras</span><span><b>'+m$(tot)+'</b>vendido</span><span><b>'+low+'</b>bajo el mínimo</span></div>'+
      compare(rows,from,to)+
      (st.sel.size?'':'<p class="muted hc-tip">Marca la casilla ☐ de dos o más clientes para compararlos mes a mes.</p>')+
      (list.length?list.map(row).join(''):'<p class="muted empty-state">No hay clientes con esos filtros.</p>')+
      (rows.length>st.shown?'<button type="button" class="secondary hc-more" id="hcMore">Ver más clientes ('+(rows.length-st.shown)+' más)</button>':'');
  }

  function build(){
    const view=$('historyView');if(!view||$('hcCard'))return;
    const anchor=view.querySelector('section.history-card');if(!anchor)return;
    const card=document.createElement('section');card.className='card hc-card';card.id='hcCard';
    card.innerHTML='<div class="kicker">CLIENTES</div><h2>👥 Ventas por cliente</h2><p class="muted">Cuánto y cada cuánto compra cada cliente. Marca varios para compararlos.</p>'+
      '<div class="quick-periods" id="hcPeriod" role="group" aria-label="Período">'+[['1m','Último mes'],['3m','3 meses'],['6m','6 meses'],['year','Este año'],['all','Todo'],['custom','Fechas']].map(([k,t])=>'<button type="button" data-p="'+k+'"'+(k===st.period?' class="active"':'')+'>'+t+'</button>').join('')+'</div>'+
      '<div class="grid two hc-dates hidden" id="hcDates"><label>Desde<input id="hcFrom" type="date"></label><label>Hasta<input id="hcTo" type="date"></label></div>'+
      '<p class="hc-range" id="hcRangeLabel"></p>'+
      '<label class="search-field">🔍 Buscar cliente<input id="hcSearch" type="search" placeholder="Nombre, dirección, comuna o RUT"></label>'+
      '<div class="grid two"><label>Semana de ruta<select id="hcWeek"><option value="">Todas</option><option value="A">Semana A</option><option value="B">Semana B</option></select></label>'+
      '<label>Día de ruta<select id="hcDay"><option value="">Todos</option>'+DAYS_LIST.map(d=>'<option>'+d+'</option>').join('')+'</select></label></div>'+
      '<div class="grid two"><label>Ordenar por<select id="hcSort"><option value="total">Más vendido</option><option value="month">Mayor promedio al mes</option><option value="avg">Mayor promedio por compra</option><option value="visits">Más compras</option><option value="low">Menos rentables primero</option><option value="old">Más tiempo sin comprar</option><option value="last">Compra más reciente</option><option value="name">Nombre (A-Z)</option></select></label>'+
      '<label>Marcar bajo si vende menos de (al mes)<input id="hcLimit" type="number" min="0" step="5000" inputmode="numeric"></label></div>'+
      '<div id="hcBody"></div>';
    anchor.insertAdjacentElement('afterend',card);
    $('hcLimit').value=limit();
    card.querySelectorAll('#hcPeriod button').forEach(b=>b.onclick=()=>{st.period=b.dataset.p;card.querySelectorAll('#hcPeriod button').forEach(x=>x.classList.toggle('active',x===b));$('hcDates').classList.toggle('hidden',st.period!=='custom');if(st.period==='custom'){const r=range();if(!$('hcFrom').value){const f=parse(today());f.setMonth(f.getMonth()-1);$('hcFrom').value=iso(f)}if(!$('hcTo').value)$('hcTo').value=today();st.from=$('hcFrom').value;st.to=$('hcTo').value}render()});
    $('hcFrom').onchange=()=>{st.from=$('hcFrom').value;render()};$('hcTo').onchange=()=>{st.to=$('hcTo').value;render()};
    let tm;$('hcSearch').oninput=()=>{clearTimeout(tm);tm=setTimeout(()=>{st.q=$('hcSearch').value;st.shown=40;render()},200)};
    $('hcWeek').onchange=()=>{st.week=$('hcWeek').value;st.shown=40;render()};
    $('hcDay').onchange=()=>{st.day=$('hcDay').value;st.shown=40;render()};
    $('hcSort').onchange=()=>{st.sort=$('hcSort').value;render()};
    $('hcLimit').onchange=()=>{const n=Math.max(0,Math.round(Number($('hcLimit').value)||0));try{localStorage.setItem(LIMIT_KEY,String(n))}catch(_){}render()};
    card.addEventListener('click',e=>{
      const t=e.target.closest('.hc-toggle');if(t){const id=t.dataset.id;st.open.has(id)?st.open.delete(id):st.open.add(id);render();return}
      if(e.target.closest('#hcMore')){st.shown+=40;render();return}
      if(e.target.closest('#hcClearSel')){st.sel.clear();render();return}
    });
    card.addEventListener('change',e=>{const c=e.target.closest('.hc-sel');if(!c)return;c.checked?st.sel.add(c.dataset.id):st.sel.delete(c.dataset.id);render();if(c.checked&&st.sel.size>=2)setTimeout(()=>card.querySelector('.hc-compare')?.scrollIntoView({behavior:'smooth',block:'start'}),60)});
    const css=document.createElement('style');css.textContent=
      '.hc-range{margin:4px 0 8px;color:#475569;font-size:13px;font-weight:700}'+
      '.hc-summary{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:10px 0}.hc-summary span{background:#eff6ff;border-radius:10px;padding:8px 4px;text-align:center;font-size:11.5px;color:#475569;display:flex;flex-direction:column}.hc-summary b{font-size:15px;color:#0f172a}'+
      '.hc-row{border:1px solid #e2e8f0;border-radius:14px;padding:10px 12px;margin:8px 0;background:#fff}.hc-row.hc-selected{border-color:#2563eb;box-shadow:0 0 0 2px #bfdbfe}'+
      '.hc-head{display:flex;gap:10px;align-items:flex-start}.hc-check input{width:22px;height:22px;margin-top:2px}.hc-name{display:flex;flex-direction:column;gap:2px;min-width:0}.hc-name small{color:#64748b;font-size:12.5px}'+
      '.hc-badge{align-self:flex-start;border-radius:999px;padding:2px 9px;font-size:12px;font-weight:800;margin-top:3px}.hc-red{background:#fee2e2;color:#b91c1c}.hc-gray{background:#f1f5f9;color:#64748b}'+
      '.hc-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:8px 0}.hc-stats span{background:#f8fafc;border-radius:10px;padding:6px 4px;text-align:center;font-size:11.5px;color:#64748b;display:flex;flex-direction:column}.hc-stats b{color:#0f172a;font-size:14px}'+
      '.hc-foot{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}.hc-foot small{color:#64748b}.hc-foot button{padding:6px 10px;font-size:13px}'+
      '.hc-detail{margin-top:8px;border-top:1px dashed #cbd5e1;padding-top:8px}.hc-top{font-size:13px;margin-bottom:6px;color:#334155}'+
      '.hc-sale{border-radius:10px;background:#f8fafc;margin:4px 0;padding:0 10px}.hc-sale summary{display:flex;justify-content:space-between;padding:8px 0;cursor:pointer;font-size:13.5px}.hc-sale ul{margin:0 0 8px;padding:0;list-style:none}.hc-sale li{display:flex;justify-content:space-between;gap:8px;font-size:13px;padding:2px 0;border-bottom:1px dotted #e2e8f0}.hc-pend{color:#b45309;font-weight:700}'+
      '.hc-compare{border:2px solid #2563eb;border-radius:14px;padding:10px;margin:10px 0;background:#f8fbff}.hc-compare-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}'+
      '.hc-table-wrap{overflow-x:auto}.hc-table{border-collapse:collapse;width:100%;font-size:13px;min-width:320px}.hc-table th,.hc-table td{border-bottom:1px solid #e2e8f0;padding:6px;text-align:right;vertical-align:top}.hc-table th{background:#dbeafe;font-size:12.5px}.hc-table td:first-child,.hc-table th:first-child{text-align:left;color:#475569;position:sticky;left:0;background:#f8fbff}.hc-table small{color:#64748b}.hc-best{color:#047857}.hc-zero{color:#cbd5e1}.hc-sub td{background:#eef2ff!important;font-weight:800;color:#3730a3!important;text-align:left}'+
      '.hc-tip{font-size:13px}.hc-more{width:100%;margin-top:6px}';
    document.head.appendChild(css);
    render();
  }
  // Se vuelve a calcular al entrar a Historial (por si hubo ventas nuevas).
  document.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('#historyTab'))setTimeout(()=>{build();render()},80)});
  window.addEventListener('storage',e=>{if(e.key==='zipperComprobantes'||e.key==='zipperClientes')render()});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(build,300),{once:true});else setTimeout(build,300);
  window.zipperHistorialClientes={render};
})();
