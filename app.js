const $=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0}).format(Number(n)||0);
const norm=v=>String(v??'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const DAYS=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
const DEFAULT_CATEGORIES=['Tabaquería','Caramelos','Arcor','Nestlé','Remedios','Otros'];
let currentView='home',selectedClientId='',cart=[],editingSaleId='',editingProductId=null,editingProductVariant='',editingClientId=null,currentPromos=[],statType='route',statPeriod='day',totalPeriod='week',clientFilter='all',historyType='sales',showVisited=false,routePickerOpen=false,draftProductId='',draftQty='',showCartTray=false;
let lastClientAlertId='',lastClientAlertAt=0;
let currentPaymentHistoryClientId='',editingDebtPaymentId='';

function readArray(k){try{const v=JSON.parse(localStorage.getItem(k)||'[]');return Array.isArray(v)?v:[]}catch(e){return[]}}
// ===== Lectura rápida (solo lectura) =====
// Con miles de ventas, leer y convertir todas las ventas para CADA cliente dejaba la app congelada varios
// segundos (Inicio calcula la deuda de cada cliente). Ahora la lectura se reutiliza mientras no cambie
// el dato guardado. Solo para cálculos que NO modifican las filas.
const storeVersion={};
(function(){
 const bump=k=>{storeVersion[k]=(storeVersion[k]||0)+1};
 const proto=Storage.prototype,nSet=proto.setItem,nRemove=proto.removeItem,nClear=proto.clear;
 proto.setItem=function(k,v){if(this===window.localStorage)bump(String(k));return nSet.call(this,k,v)};
 proto.removeItem=function(k){if(this===window.localStorage)bump(String(k));return nRemove.call(this,k)};
 proto.clear=function(){if(this===window.localStorage)Object.keys(storeVersion).forEach(bump);return nClear.call(this)};
 window.addEventListener('storage',e=>{if(e.key)bump(e.key);else Object.keys(storeVersion).forEach(bump)});
})();
const roCache={};
function readArrayRO(k){const v=storeVersion[k]||0,c=roCache[k];if(c&&c.v===v)return c.rows;const rows=readArray(k);roCache[k]={v,rows};return rows}
function salesRO(){return readArrayRO('zipperComprobantes')}
function paymentsRO(){return readArrayRO('zipperPagos')}
// Deuda de todos los clientes calculada de una sola pasada (se recalcula solo si cambian ventas o abonos).
let debtMapCache=null;
function debtMap(){const v=(storeVersion.zipperComprobantes||0)+'|'+(storeVersion.zipperPagos||0);if(debtMapCache&&debtMapCache.v===v)return debtMapCache.map;const credit=new Map(),paid=new Map();salesRO().forEach(s=>{if(s&&(paymentMethodOf(s)==='pending'||s.paymentStatus==='pending')){const k=String(s.clienteId);credit.set(k,(credit.get(k)||0)+saleTotal(s))}});paymentsRO().forEach(p=>{if(p){const k=String(p.clienteId);paid.set(k,(paid.get(k)||0)+Number(p.amount||0))}});const map=new Map();credit.forEach((c,k)=>map.set(k,Math.max(0,c-(paid.get(k)||0))));debtMapCache={v,map};return map}
function writeArray(k,a){try{if(k==='zipperClientes'&&Array.isArray(a))a=keepDeletedClients(a);localStorage.setItem(k,JSON.stringify(a));return true}catch(e){alert('No se pudo guardar en este dispositivo.');return false}}
function localDate(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function routeSession(){try{const x=JSON.parse(localStorage.getItem('zipperRutaSesion')||'null');return x&&x.date===localDate()&&x.week&&x.day?x:null}catch(e){return null}}
function setRouteSession(week,day){if(!['A','B'].includes(week)||!DAYS.includes(day)){alert('Selecciona semana y día para comenzar la ruta.');return}localStorage.setItem('zipperRutaSesion',JSON.stringify({date:localDate(),week,day,routes:[{week,day}],viewedRoute:{week,day}}));routePickerOpen=false;showVisited=false;renderHome()}
function viewedRoute(){const session=routeSession();if(!session)return null;const r=session.viewedRoute;return r&&['A','B'].includes(r.week)&&DAYS.includes(r.day)?r:{week:session.week,day:session.day}}
function browseRoute(week,day){const session=routeSession();if(!session)return;if(!['A','B'].includes(week)||!DAYS.includes(day))return;const routes=Array.isArray(session.routes)?session.routes:[{week:session.week,day:session.day}];if(!routes.some(r=>r.week===week&&r.day===day))routes.push({week,day});session.routes=routes;session.viewedRoute={week,day};localStorage.setItem('zipperRutaSesion',JSON.stringify(session));routePickerOpen=false;showVisited=false;$('homeName').value='';$('homeAddress').value='';$('visitedReview').classList.add('hidden');$('visitedSales').innerHTML='';renderHome()}
function returnDailyRoute(){const session=routeSession();if(session)browseRoute(session.week,session.day)}
function clearRouteSession(){localStorage.removeItem('zipperRutaSesion');$('homeWeek').value='';$('homeDay').value='';routePickerOpen=false;showVisited=false;selectedClientId='';editingSaleId='';cart=[];draftProductId='';draftQty='';showCartTray=false;$('homeName').value='';$('homeAddress').value='';$('cartSection').classList.add('hidden');$('visitedReview').classList.add('hidden');$('visitedSales').classList.add('hidden');$('visitedSales').innerHTML='';showView('home')}
// Cambia entre visitados y pendientes y lleva la pantalla al primer cliente de la lista nueva.
function toggleVisitedList(show){showVisited=show;renderHome();requestAnimationFrame(()=>{const list=$('routeClients');const first=list&&list.querySelector('.route-client');const target=first||list;if(target)target.scrollIntoView({behavior:'smooth',block:'start'});if(first){first.classList.add('flash-target');setTimeout(()=>first.classList.remove('flash-target'),1400)}})}
function visitedIds(){return readArray('zipperVisitados-'+localDate())}
function zipperToast(message){let el=document.getElementById('zipperToast');if(!el){el=document.createElement('div');el.id='zipperToast';el.className='zipper-toast';el.setAttribute('role','status');document.body.appendChild(el)}el.textContent=message;el.classList.add('show');clearTimeout(el._timer);el._timer=setTimeout(()=>el.classList.remove('show'),3500)}
function markClientVisited(id){const c=clientById(id);if(!c)return;markVisited(c.id);selectedClientId='';editingSaleId='';cart=[];draftProductId='';draftQty='';showCartTray=false;showVisited=false;$('cartSection').classList.add('hidden');renderHome();$('saleStatus').textContent='Cliente marcado como visitado sin registrar una venta.';zipperToast('👣 '+c.name+' quedó como visitado sin venta.');}
function cartVisitedNoSale(){if(!selectedClientId)return;if(editingSaleId){alert('Estás editando una venta ya guardada. Guarda o cancela la edición antes de marcar la visita sin venta.');return}if(cart.length&&!confirm('El carrito tiene productos. Si marcas la visita sin venta, se descartan. ¿Continuar?'))return;markClientVisited(selectedClientId)}
function markVisited(id){const a=visitedIds().map(String).filter(x=>x!==String(id));a.unshift(String(id));writeArray('zipperVisitados-'+localDate(),a)}
function uid(){return crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random()}
function esc(v){return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))}

function confirmDelete(title,detail,onConfirm){const modal=$('deleteConfirmModal');if(!modal){if(window.confirm(detail))onConfirm();return}$('deleteConfirmTitle').textContent=title||'Confirmar borrado';$('deleteConfirmMessage').textContent=detail||'¿Estás seguro que quieres borrar?';modal.classList.remove('hidden');const accept=$('deleteConfirmAccept'),cancel=$('deleteConfirmCancel');accept.textContent=title==='Restaurar respaldo'?'Sí, restaurar':/^anular/i.test(title||'')?'Sí, anular':/^quitar/i.test(title||'')?'Sí, quitar':/^desconectar/i.test(title||'')?'Sí, desconectar':/^vaciar/i.test(title||'')?'Sí, vaciar':/^recrear/i.test(title||'')?'Sí, recrear':/^dejar/i.test(title||'')?'Sí, dejar como borrado':'Sí, borrar';const close=()=>{modal.classList.add('hidden');accept.onclick=null;cancel.onclick=null;accept.textContent='Sí, borrar'};cancel.onclick=close;accept.onclick=()=>{close();onConfirm()};setTimeout(()=>accept.focus(),0)}
function getCategories(){const removed=readArray('zipperCategoriasEliminadas').map(String);const saved=readArray('zipperCategorias').filter(x=>String(x).trim()).map(String);return [...new Set([...DEFAULT_CATEGORIES,...saved].filter(x=>!removed.some(r=>norm(r)===norm(x))))].sort((a,b)=>a.localeCompare(b,'es'))}
// Un cliente borrado queda guardado con deleted:true solo para que su historial antiguo cuadre; para todo lo demás no existe.
function keepDeletedClients(a){try{const ids=new Set(a.map(c=>String(c?.id)));const old=JSON.parse(localStorage.getItem('zipperClientes')||'[]');const keep=(Array.isArray(old)?old:[]).filter(c=>c&&c.deleted&&!ids.has(String(c.id)));return keep.length?a.concat(keep):a}catch(_){return a}}
function getClients(){return readArray('zipperClientes').filter(c=>c&&c.id!=null&&!c.deleted&&String(c.name||'').trim()).map(c=>({...c,name:String(c.name).trim(),rut:String(c.rut||'').toUpperCase(),phone:String(c.phone||''),address:String(c.address||''),route:String(c.route||''),routeWeek:(c.routeWeek==='1'||c.week==='1')?'A':(c.routeWeek==='2'||c.week==='2')?'B':(c.routeWeek||c.week||'A'),routeDay:c.routeDay||c.day||'',active:c.active!==false}))}
function clientRoute(c,week){const w=String(week||'A');const ra=c&&c.routeAssignments&&c.routeAssignments[w];if(ra)return ra.day?{week:w,day:ra.day,position:Number(ra.position)||999999}:null;if(w==='B'&&c&&c.routeWeekB)return {week:'B',day:c.routeDayB||'',position:Number(c.routePositionB)||999999};if(c&&String(c.routeWeek||'A')===w)return {week:w,day:c.routeDay||c.day||'',position:Number(c.routePosition)||999999};return null}
function clearClientRoute(c,week){const w=String(week||'A');c.routeAssignments=c.routeAssignments&&typeof c.routeAssignments==='object'?c.routeAssignments:{};c.routeAssignments[w]={day:'',position:999999};if(w==='A'){c.routeDay='';c.routePosition=999999}else{c.routeWeekB='';c.routeDayB='';c.routePositionB=999999}const other=w==='A'?'B':'A',o=clientRoute(c,other);if(String(c.routeWeek||'A')===w||!c.routeWeek){if(o){c.routeWeek=other;if(other==='B'){c.routeDay=o.day;c.routePosition=o.position}}}}
function setClientRoute(c,week,day,position){const w=String(week||'A');c.routeAssignments=c.routeAssignments&&typeof c.routeAssignments==='object'?c.routeAssignments:{};c.routeAssignments[w]={day:day||'',position:Number(position)||999999};if(w==='A'){c.routeWeek='A';c.routeDay=day||'';c.routePosition=Number(position)||999999}else{c.routeWeekB='B';c.routeDayB=day||'';c.routePositionB=Number(position)||999999;if(!c.routeWeek||c.routeWeek==='B'){c.routeWeek='B';c.routeDay=day||'';c.routePosition=Number(position)||999999}}}
function defaultPromos(name){const n=norm(name);const p=[];if(/ron[ ._-]*son.*trans|ron[ ._-]*trans/.test(n))p.push({minQty:10,price:3300,label:'Desde 10 unidades: $3.300'});if(/bigtime.*ultra/.test(n))p.push({minQty:3,price:11200,label:'Desde 3 unidades: $11.200'});if(tabsinLimonadaText(n))p.push(TABSIN_BOX_PROMO);return p}
// Tabsin limonada: caja de 60 a $27.500, se puede armar mezclando día y noche (ej. 30 + 30).
const TABSIN_BOX_PROMO={minQty:60,price:27500/60,label:'Caja de 60 (día y noche mezclados): $27.500'};
// Acepta 'Tabsin', 'Tapsin' o 'Tab sin' + limonada/caliente (día o noche); no las pastillas.
function tabsinLimonadaText(n){return /\bta[bp]s?[ ._-]*sin/.test(n)&&/limon|calient/.test(n)&&!/pastilla/.test(n)}
function isTabsinLimonada(p){return tabsinLimonadaText(norm((p?.name||'')+' '+(p?.flavor||'')))}
function withTabsinPromo(p,promos){promos=Array.isArray(promos)?promos:[];return isTabsinLimonada(p)?promos.filter(x=>Number(x.minQty)<60).concat([TABSIN_BOX_PROMO]):promos}

function getRawProducts(){return readArray('zipperProductos').filter(p=>p&&p.id!=null&&String(p.name||'').trim()).map(p=>({...p,name:String(p.name).trim(),category:p.category||'Otros',pricePurchase:Math.max(0,Number(p.pricePurchase??p.purchasePrice)||0),price:Math.max(0,Number(p.price??p.priceSale)||0),stock:Math.max(0,Number(p.stock)||0),active:p.active!==false,promotions:withTabsinPromo(p,Array.isArray(p.promotions)&&p.promotions.length?p.promotions:defaultPromos(p.name))}))}
function canonicalUltraRows(raw){const defs=[{color:'negro',flavor:'Menta fuerte'},{color:'azul',flavor:'Aqua azul'},{color:'rojo',flavor:'Sandía'},{color:'verde',flavor:'Menta'}];const rows=raw.filter(p=>{const n=norm(p.name);return p.variantKey==='bigtime-ultra'||n.includes('bigtime ultra')});if(!rows.length)return [];const base=rows[0];const sums={negro:0,azul:0,rojo:0,verde:0};rows.forEach(p=>{const f=norm(p.flavor),c=norm(p.color),n=norm(p.name);let k='';if(f.includes('menta fuerte')||c==='negro'||n.includes('menta fuerte')||n.includes(' negro'))k='negro';else if(f.includes('aqua azul')||c==='azul'||n.includes('aqua azul')||n.includes(' azul'))k='azul';else if(f.includes('sandia')||c==='rojo'||n.includes('sandia')||n.includes(' rojo'))k='rojo';else if(f==='menta'||c==='verde'||n.includes(' menta')||n.includes(' verde'))k='verde';if(k)sums[k]+=Number(p.stock||0)});return defs.map(d=>({...base,id:(rows.find(p=>norm(p.color)===d.color)?.id||base.id),name:String((rows.find(p=>norm(p.color)===d.color)||{}).name||'Big Time Ultra · '+d.flavor).trim(),color:d.color,flavor:d.flavor,variantKey:'bigtime-ultra',category:base.category||'Tabaquería',stock:sums[d.color]||0,pricePurchase:Math.max(0,Number(base.pricePurchase??base.purchasePrice)||0),price:Math.max(0,Number(base.price??base.priceSale)||0),active:base.active!==false,promotions:[{minQty:3,price:11200,label:'Oferta desde 3 unidades: $11.200'}]}))}
function getProducts(){const raw=readArray('zipperProductos').filter(p=>p&&p.id!=null&&String(p.name||'').trim());const hasBT=raw.some(p=>p.variantKey==='bigtime'&&p.flavor);const hasBU=raw.some(p=>p.variantKey==='bigtime-ultra'&&p.flavor);const hasAL=raw.some(p=>p.variantKey==='alka2'&&p.flavor);const hasLA=raw.some(p=>p.variantKey==='languetazo'&&p.color);let bt=0,bu=0,al=0,la=0;const colorsBT=[{color:'verde',flavor:'Menta'},{color:'negro',flavor:'Menta fuerte'},{color:'rojo',flavor:'Sandía'},{color:'aqua',flavor:'Aqua azul'},{color:'celeste',flavor:'Refrescante'},{color:'rosado',flavor:'Bubble Gum'}],colorsBU=[{color:'negro',flavor:'Menta fuerte'},{color:'azul',flavor:'Aqua azul'},{color:'rojo',flavor:'Sandía'},{color:'verde',flavor:'Menta'}],colorsAL=['rosado','azul','verde'],colorsLA=['verde','naranja'];const tabacoSabores=['Chocolate','Cherry','Caramelo','Vainilla','Original','Mango','Uva','Arándano','Menta','Sandía','Maracuyá','Coco','Virginia','Café turco','Chicle'];const ultraRows=canonicalUltraRows(raw);return raw.filter(p=>{const n=norm(p.name);return !(p.variantKey==='bigtime-ultra'||n.includes('bigtime ultra'))}).flatMap(p=>{const original=String(p.name).trim(),n=norm(original);if(n.includes('tabaco bristol')&&!p.variantKey&&norm(original)==='tabaco bristol 45 gr'){return tabacoSabores.map((s,ix)=>({...p,id:String(p.id)+'::tabaco::'+ix,name:'Tabaco Bristol 45 gr · '+s,flavor:s,baseProductId:p.id,variantKey:'tabaco-bristol',category:p.category||'Tabaquería',pricePurchase:Math.max(0,Number(p.pricePurchase??p.purchasePrice)||0),price:Math.max(0,Number(p.price??p.priceSale)||0),stock:Math.max(0,Number(p.stock)||0),active:p.active!==false,promotions:withTabsinPromo(p,Array.isArray(p.promotions)&&p.promotions.length?p.promotions:defaultPromos(p.name))}))}if(p.variantKey==='tabaco-bristol'&&p.flavor)return [{...p,baseProductId:p.id,name:String(p.name).trim(),category:p.category||'Tabaquería',promotions:withTabsinPromo(p,Array.isArray(p.promotions)&&p.promotions.length?p.promotions:defaultPromos(p.name))}];if(p.variantKey==='bigtime'&&p.flavor)return [{...p,name:String(p.name).trim(),category:p.category||'Tabaquería',pricePurchase:Math.max(0,Number(p.pricePurchase??p.purchasePrice)||0),price:Math.max(0,Number(p.price??p.priceSale)||0),stock:Math.max(0,Number(p.stock)||0),active:p.active!==false,promotions:withTabsinPromo(p,Array.isArray(p.promotions)&&p.promotions.length?p.promotions:defaultPromos(p.name))}];if(p.variantKey==='bigtime-ultra'&&p.flavor){const f=norm(p.flavor),col=norm(p.color);const canon=f.includes('menta fuerte')?'negro':f.includes('aqua azul')?'azul':f.includes('sandia')?'rojo':f==='menta'?'verde':col;return [{...p,name:String(p.name).trim(),color:canon||'negro',flavor:canon==='negro'?'Menta fuerte':canon==='azul'?'Aqua azul':canon==='rojo'?'Sandía':'Menta',category:p.category||'Tabaquería',pricePurchase:Math.max(0,Number(p.pricePurchase??p.purchasePrice)||0),price:Math.max(0,Number(p.price??p.priceSale)||0),stock:Math.max(0,Number(p.stock)||0),active:p.active!==false,promotions:withTabsinPromo(p,Array.isArray(p.promotions)&&p.promotions.length?p.promotions:defaultPromos(p.name))}]};if(p.variantKey==='alka2'&&p.flavor)return [{...p,name:String(p.name).trim(),category:p.category||'Caramelos',pricePurchase:Math.max(0,Number(p.pricePurchase??p.purchasePrice)||0),price:Math.max(0,Number(p.price??p.priceSale)||0),stock:Math.max(0,Number(p.stock)||0),active:p.active!==false,promotions:withTabsinPromo(p,Array.isArray(p.promotions)&&p.promotions.length?p.promotions:defaultPromos(p.name))}];if(p.variantKey==='languetazo'&&p.color)return [{...p,name:String(p.name).trim(),category:p.category||'Caramelos',pricePurchase:Math.max(0,Number(p.pricePurchase??p.purchasePrice)||0),price:Math.max(0,Number(p.price??p.priceSale)||0),stock:Math.max(0,Number(p.stock)||0),active:p.active!==false,promotions:withTabsinPromo(p,Array.isArray(p.promotions)&&p.promotions.length?p.promotions:defaultPromos(p.name))}];if(n.includes('bigtime ultra')){if(hasBU)return [];if(/promo|11200/.test(n))return [];const ix=bu++;if(ix>=4)return [];p={...p,name:'Big Time Ultra · '+colorsBU[ix].flavor,color:colorsBU[ix].color,flavor:colorsBU[ix].flavor,variantKey:'bigtime-ultra',category:p.category||'Tabaquería',promotions:[{minQty:3,price:11200,label:'Oferta desde 3 unidades: $11.200'}]}}else if(/^bigtime\b/.test(n)){if(hasBT)return [];const ix=bt++;if(ix>=6)return [];p={...p,name:'Big Time · '+colorsBT[ix].flavor,color:colorsBT[ix].color,flavor:colorsBT[ix].flavor,variantKey:'bigtime',category:p.category||'Tabaquería'}}else if(n.includes('alka 2')){if(hasAL)return [];const ix=al++;if(ix>=3)return [];p={...p,name:'Alka 2 · '+colorsAL[ix],color:colorsAL[ix],variantKey:'alka2',category:p.category||'Caramelos'}}else if(n.includes('languetaz')){if(hasLA)return [];const ix=la++;if(ix>=2)return [];p={...p,name:'Languetazo · '+colorsLA[ix],color:colorsLA[ix],variantKey:'languetazo',category:p.category||'Caramelos'}}return p?[{...p,name:String(p.name).trim(),category:p.category||'Otros',pricePurchase:Math.max(0,Number(p.pricePurchase??p.purchasePrice)||0),price:Math.max(0,Number(p.price??p.priceSale)||0),stock:Math.max(0,Number(p.stock)||0),active:p.active!==false,promotions:withTabsinPromo(p,Array.isArray(p.promotions)&&p.promotions.length?p.promotions:defaultPromos(p.name))}]:[]}).concat(ultraRows).filter(Boolean).filter(p=>!(p.baseProductId&&p.disabledVariants&&p.disabledVariants[norm(p.flavor||p.color||'')])).reduce((acc,p)=>{const key=p.variantKey==='bigtime'||p.variantKey==='bigtime-ultra'||p.variantKey==='alka2'||p.variantKey==='languetazo'||p.variantKey==='tabaco-bristol'?(p.variantKey+'|'+norm(p.flavor||p.color||p.name)):null;if(key){const old=acc.find(x=>x.__variantKey===key);if(old){if(Number(p.stock||0)>Number(old.stock||0)){old.stock=p.stock;old.id=p.id;old.baseProductId=p.id}return acc}p.__variantKey=key}acc.push(p);return acc},[]).map(p=>{delete p.__variantKey;return p}).sort((a,b)=>{const order={'bigtime':1,'bigtime-ultra':2,'alka2':3,'languetazo':4,'tabaco-bristol':5};const oa=order[a.variantKey]||9,ob=order[b.variantKey]||9;return oa-ob||String(a.name).localeCompare(String(b.name),'es')})}
function getSales(){return readArray('zipperComprobantes')}
// Ventas tomadas por vendedores (llevan stockDeductions o estado de entrega). Van aparte: no se mezclan con la caja ni el historial del dueño.
function isSellerSale(s){return !!(s&&(s.stockDeductions||['awaiting_delivery','collected','delivery_rejected','cancelled'].includes(s.collectionStatus)))}
function ownSales(){return getSales().filter(s=>!isSellerSale(s))}
function clientById(id){return getClients().find(c=>String(c.id)===String(id))}
function productById(id){const ps=getProducts();const visible=ps.find(p=>String(p.id)===String(id));if(visible)return visible;const raw=getRawProducts().find(p=>String(p.id)===String(id)&&p.variantKey&&String(p.flavor||p.color||'').trim());if(raw)return{...raw,name:String(raw.name).trim(),category:raw.category||'Otros',pricePurchase:Math.max(0,Number(raw.pricePurchase??raw.purchasePrice)||0),price:Math.max(0,Number(raw.price??raw.priceSale)||0),stock:Math.max(0,Number(raw.stock)||0),active:raw.active!==false,promotions:Array.isArray(raw.promotions)&&raw.promotions.length?raw.promotions:defaultPromos(raw.name)};return String(id).startsWith('ultra-display-')?ps.find(p=>p.variantKey==='bigtime-ultra'&&p.color===String(id).slice(14)):null}
function saleItemStockId(i){const id=i.baseProductId||i.productId;const p=productById(id);return p?(p.baseProductId||p.id):id}
function saleTotal(s){return(s.items||[]).reduce((a,i)=>a+Math.round(Number(i.qty||0)*Number(i.price||0)),0)}
// ===== Facturación SII =====
// Remedios: NO se facturan. Tabacos: van en factura EXENTA (aparte). El resto: factura normal (afecta a IVA).
const SII_URL={afecta:'https://www1.sii.cl/cgi-bin/Portal001/mipeLaunchPage.cgi?OPCION=33&TIPO=4',exenta:'https://www1.sii.cl/cgi-bin/Portal001/mipeLaunchPage.cgi?OPCION=34&TIPO=4'};
function remedyProductIds(){const set=new Set();getProducts().forEach(p=>{if(norm(p.category).includes('remedio'))set.add(String(p.id))});return set}
function productForItem(i){const ps=getProducts();return ps.find(x=>String(x.id)===String(i?.productId))||ps.find(x=>String(x.id)===String(i?.baseProductId))||null}
function isRemedyItem(i,ids){if(norm(i?.category).includes('remedio'))return true;ids=ids||remedyProductIds();return ids.has(String(i?.productId))||ids.has(String(i?.baseProductId))}
function isTobaccoItem(i){const p=productForItem(i);return /\btabaco\b/.test(norm(i?.desc))||/\btabaco\b/.test(norm(p?.name))}
function splitInvoiceItems(items,ids){ids=ids||remedyProductIds();const afecta=[],exenta=[],no=[];(items||[]).forEach(i=>(isRemedyItem(i,ids)?no:isTobaccoItem(i)?exenta:afecta).push(i));return{afecta,exenta,no,yes:afecta.concat(exenta)}}
function itemsTotal(items){return(items||[]).reduce((a,i)=>a+Math.round(Number(i.qty||0)*Number(i.price||0)),0)}
function invoiceSaleTotal(s,ids){return itemsTotal(splitInvoiceItems(s.items,ids).yes)}
function siiNum(n){return String(Math.round(Number(n||0)*100)/100).replace('.',',')}
function groupInvoiceLines(items){const lines={};(items||[]).forEach(i=>{const k=(i.desc||'Producto')+'|'+Number(i.price||0);if(!lines[k])lines[k]={desc:i.desc||'Producto',price:Number(i.price)||0,qty:0};lines[k].qty+=Number(i.qty)||0});return Object.values(lines).sort((a,b)=>a.desc.localeCompare(b.desc))}
let siiScope='';
function copyChip(value,label,key){key=siiScope+'¦'+(key||value);return '<span class="sii-chip-wrap"><button type="button" class="sii-chip'+(siiCopied.has(key)?' copied':'')+'" data-key="'+esc(key)+'" data-copy="'+esc(value)+'">'+esc(label??value)+' <span>📋</span></button><button type="button" class="sii-unmark" data-key="'+esc(key)+'" aria-label="Desmarcar">✕</button></span>'}
function saveSiiCopied(){try{sessionStorage.setItem('zipperSiiCopied',JSON.stringify([...siiCopied]))}catch(e){}}
function unmarkSii(key){siiCopied.delete(key);saveSiiCopied();document.querySelectorAll('.sii-chip').forEach(b=>{if(b.dataset.key===key)b.classList.remove('copied','last')})}
function clearSiiMarks(){siiCopied.clear();saveSiiCopied();document.querySelectorAll('.sii-chip').forEach(b=>b.classList.remove('copied','last'));const m=$('siiLastCopied');if(m)m.innerHTML=''}
// RUT para el SII: el número va sin puntos (el SII los pone solo) y el dígito verificador en su casilla aparte.
function siiRutParts(rut){const c=String(rut||'').toUpperCase().replace(/[^0-9K]/g,'');return c.length>1?{num:c.slice(0,-1),dv:c.slice(-1)}:null}
// Copia un dato suelto (RUT, producto, cantidad o precio) para pegarlo en el formulario del SII.
// Usa el método clásico (funciona en todos los teléfonos) y además el moderno. Lo copiado queda marcado en verde.
const siiCopied=new Set((()=>{try{return JSON.parse(sessionStorage.getItem('zipperSiiCopied')||'[]')}catch(e){return[]}})());
function copyTextNow(v){let ok=false;try{const t=document.createElement('textarea');t.value=v;t.setAttribute('readonly','');t.style.cssText='position:fixed;top:0;left:0;opacity:0;font-size:16px';document.body.appendChild(t);t.focus();t.select();t.setSelectionRange(0,v.length);ok=document.execCommand('copy');t.remove()}catch(e){}
 try{if(navigator.clipboard?.writeText){navigator.clipboard.writeText(v).catch(()=>{});ok=true}}catch(e){}return ok}
function copySiiValue(btn){const v=btn.dataset.copy||'';if(!copyTextNow(v)){prompt('Copia este dato (mantén apretado y Copiar):',v);return}
 siiCopied.add(btn.dataset.key||v);saveSiiCopied();
 document.querySelectorAll('.sii-chip.last').forEach(x=>x.classList.remove('last'));btn.classList.add('copied','last');const m=$('siiLastCopied');if(m)m.innerHTML='Copiado: <strong>'+esc(v)+'</strong> → ahora pégalo en el SII'}
// Copia todos los datos de una factura uno tras otro, del último al primero, para que en el portapapeles
// del teclado (lo más nuevo arriba) queden de arriba hacia abajo en el orden del formulario.
// El teclado guarda un valor repetido UNA sola vez. Para que nada se pierda, un número repetido se copia
// con ceros adelante (1 → 01 → 001): para el SII vale lo mismo, pero el teclado lo ve como dato distinto.
// Un nombre repetido lleva un espacio invisible al final.
let siiCopyRunning=false;
function siiUniqueValue(v,used,isNum){let out=v;while(used.has(out))out=isNum?'0'+out:out+' ';used.add(out);return out}
async function copyAllSii(kind){
 if(siiCopyRunning)return;
 const box=document.querySelector('.sii-'+kind);if(!box)return;
 const rut=[...document.querySelectorAll('.sii-rut .sii-chip')];
 const rows=[...box.querySelectorAll('tbody tr')].map(tr=>[...tr.querySelectorAll('.sii-chip')]).filter(r=>r.length===3);
 const now=new Date(),hh=[now.getHours(),now.getMinutes(),now.getSeconds()].map(x=>String(x).padStart(2,'0')).join(':'),used=new Set(),seq=[],zeros=[];
 // Encabezado único (lleva la hora) para que siempre quede arriba y marque dónde empieza esta factura.
 seq.push({v:siiUniqueValue('▶ FACTURA '+(kind==='exenta'?'EXENTA':'NORMAL')+(rut.length===2?' · RUT '+rut[0].dataset.copy+'-'+rut[1].dataset.copy:'')+' · '+hh,used,false),chips:[]});
 rut.forEach(c=>seq.push({v:siiUniqueValue(c.dataset.copy,used,false),chips:[c]}));
 rows.forEach(r=>r.forEach((c,k)=>{const v=siiUniqueValue(c.dataset.copy,used,k>0);if(k>0&&v!==c.dataset.copy)zeros.push(v);seq.push({v,chips:[c]})}));
 if(!seq.length)return;
 siiCopyRunning=true;const m=$('siiLastCopied'),order=seq.slice().reverse();
 try{
  for(let n=0;n<order.length;n++){
   const x=order[n];
   if(n===0)copyTextNow(x.v);else await navigator.clipboard.writeText(x.v);
   x.chips.forEach(c=>{siiCopied.add(c.dataset.key);c.classList.add('copied')});
   if(m)m.innerHTML='Copiando '+(n+1)+' de '+order.length+'… no cambies de pantalla';
   await new Promise(r=>setTimeout(r,1000));
  }
  saveSiiCopied();
  if(m)m.innerHTML='✅ Listo. En el 📋 del teclado, de arriba hacia abajo: ▶ encabezado, RUT, dígito y por cada producto: nombre, cantidad y precio. Todo se pega.'+(zeros.length?'<br>ℹ️ Los números repetidos van con un 0 adelante (ej: <b>01</b> = 1): el SII los toma igual.':'')+'<br>Si no borraste el 📋 antes, algún dato antiguo puede quedar más abajo.';
 }catch(e){
  if(m)m.innerHTML='⚠️ El teléfono cortó la copia a la mitad. Mantén la app en pantalla mientras copia y vuelve a tocar el botón.';
 }finally{siiCopyRunning=false}
}
function openSii(url){const w=window.open(url,'zipperSII');if(!w)location.href=url}
// Precio unitario para el SII en número ENTERO (el SII no acepta la coma al pegar): ,5 o más sube 1; menos de ,5 queda igual.
function siiSection(kind,items){
 if(!items.length)return '';
 const ex=kind==='exenta',lines=groupInvoiceLines(items),charged=itemsTotal(items);
 const calc=lines.map(l=>{const unit=Math.round(ex?l.price:l.price/1.19);return{...l,unit,line:l.qty*unit}});
 const net=calc.reduce((a,l)=>a+l.line,0),iva=Math.round(net*0.19),siiTotal=ex?net:net+iva,diff=siiTotal-charged;
 const rows=calc.map((l,n)=>{const k=kind+n+'|'+l.desc+'|';return '<tr><td>'+copyChip(l.desc,null,k+'d')+'</td><td>'+copyChip(String(l.qty),null,k+'q'+l.qty)+'</td><td>'+copyChip(String(l.unit),'$'+l.unit,k+'p'+l.unit)+'</td><td>'+money(l.line)+'</td></tr>'}).join('');
 return '<section class="sii-box sii-'+kind+'"><h3>'+(ex?'🍂 Factura EXENTA (tabacos)':'🧾 Factura normal (con IVA)')+'</h3>'
  +'<button type="button" class="primary wide sii-open" data-url="'+SII_URL[kind]+'">🔗 Abrir SII · '+(ex?'Factura exenta':'Factura electrónica')+' (pestaña aparte)</button>'
  +'<button type="button" class="secondary wide sii-copy-all" data-kind="'+kind+'">📋 Copiar todo en orden (RUT, dígito, nombre, cantidad y precio)</button>'+'<div class="invoice-table-scroll"><table class="invoice-table"><thead><tr><th>Producto</th><th>Cant.</th><th>'+(ex?'Precio unit.':'Precio unit. neto')+'</th><th>'+(ex?'Total':'Neto')+'</th></tr></thead><tbody>'+rows+'</tbody></table></div>'
  +(ex?'<p><strong>Total exento: '+money(siiTotal)+'</strong> (sin IVA)</p>':'<p>Neto: '+money(net)+' · IVA 19%: '+money(iva)+'</p><p><strong>Total factura SII aprox.: '+money(siiTotal)+'</strong></p>')
  +(diff?'<p class="muted">Cobrado en la venta: '+money(charged)+' (diferencia de '+money(Math.abs(diff))+' por redondear los precios a entero).</p>':'')
  +'</section>';
}
// Arma la ventana "para facturar": factura normal y factura exenta por separado; los remedios quedan fuera.
function renderInvoiceBody(title,headHtml,info,allItems){
 siiScope=String(info.rut||'')+'¦'+String(info.ref||'');
 const {afecta,exenta,no}=splitInvoiceItems(allItems),noTotal=itemsTotal(no);
 const excluded=no.length?'<p class="muted">💊 No se facturan (Remedios): '+plural(groupInvoiceLines(no).length,'producto','productos')+' · '+money(noTotal)+'.</p>':'';
 const both=afecta.length&&exenta.length?'<p class="sii-note">Este cliente lleva <strong>2 facturas</strong>: una normal y una exenta por los tabacos.</p>':'';
 const help='<div class="sii-help"><strong>Cómo usarlo:</strong><br>1) Toca <b>Abrir SII</b> y entra con tu clave.<br>2) Toca <b>Copiar todo en orden</b> y espera el ✅ (o toca los datos uno por uno): quedan en <span style="color:#166534">verde</span>. Si marcaste uno por error, toca su <b>✕</b>.<br>3) En el SII, toca la casilla y abre el <b>portapapeles del teclado</b> (ícono 📋 de SwiftKey): ahí están todos los datos que copiaste, toca el que va en esa casilla.<br>4) Cambia entre la app y el SII con apps recientes ▢, <b>nunca con la flecha atrás</b>.</div><div class="actions"><button id="siiClearMarks" class="secondary" type="button">↺ Desmarcar todo</button></div><p id="siiLastCopied" class="sii-last"></p>';
 const body=afecta.length||exenta.length?both+help+siiSection('afecta',afecta)+siiSection('exenta',exenta)+excluded+'<p class="muted">Los valores netos son referenciales y pueden diferir por redondeos del SII.</p>':'<p><strong>Esta venta es solo de remedios: no se factura.</strong></p>'+excluded;
 $('invoiceDetailBody').innerHTML='<h2>'+esc(title)+'</h2>'+headHtml.replace(/RUT: <strong>([^<]*)<\/strong>/,(m,r)=>{const rp=siiRutParts(info.rut);return 'RUT: <strong>'+r+'</strong>'+(rp?'<br><span class="sii-rut">Para el SII: número '+copyChip(rp.num,null,'rutnum'+rp.num)+' – dígito '+copyChip(rp.dv,null,'rutdv'+rp.num)+'</span>':'')})+body;
 $('invoiceDetailBody').querySelectorAll('.sii-chip').forEach(b=>b.onclick=()=>copySiiValue(b));
 $('invoiceDetailBody').querySelectorAll('.sii-open').forEach(b=>b.onclick=()=>openSii(b.dataset.url));
 $('invoiceDetailBody').querySelectorAll('.sii-unmark').forEach(b=>b.onclick=ev=>{ev.stopPropagation();unmarkSii(b.dataset.key)});
 const cl=$('siiClearMarks');if(cl)cl.onclick=clearSiiMarks;
 $('invoiceDetailBody').querySelectorAll('.sii-copy-all').forEach(b=>b.onclick=()=>copyAllSii(b.dataset.kind));
}
function saleCost(s){return(s.items||[]).reduce((a,i)=>a+Math.round(Number(i.qty||0)*Number(i.purchasePrice||0)),0)}
function saleProfit(s){return saleTotal(s)-saleCost(s)}
function saleDate(s){return String(s.fecha||s.date||'').slice(0,10)}
function periodMatch(date,period){const d=String(date||'');const now=localDate();if(period==='day')return d===now;const n=new Date(now+'T12:00:00');const x=new Date(d+'T12:00:00');if(Number.isNaN(x.getTime()))return false;if(period==='month')return d.slice(0,7)===now.slice(0,7);if(period==='year')return d.slice(0,4)===now.slice(0,4);const start=new Date(n);start.setDate(n.getDate()-((n.getDay()+6)%7));return x>=start&&x<=n}
function promotionGroup(p){return p.variantKey==='bigtime-ultra'?'bigtime-ultra':isTabsinLimonada(p)?'tabsin-limonada':null}
function effectivePrice(p,qty){let price=Number(p.price)||0,applied=null;const group=promotionGroup(p);let effectiveQty=qty;if(group)effectiveQty=cart.reduce((a,i)=>{const x=productById(i.productId);return a+(x&&promotionGroup(x)===group?Number(i.qty||0):0)},0);withTabsinPromo(p,p.promotions).slice().sort((a,b)=>Number(b.minQty)-Number(a.minQty)).some(pr=>{if(effectiveQty>=Number(pr.minQty)&&Number(pr.price)>=0){price=Number(pr.price);applied=pr;return true}return false});return{price,applied,effectiveQty}}
function productLabel(p){return p.name}
function normalizeClientFields(){if(!$('clientRut')||!$('clientPhone'))return;$('clientRut').value=formatRut($('clientRut').value);$('clientPhone').value=formatPhone($('clientPhone').value)}
function showView(name){
  // Changing sections must not be blocked by an unfinished client form.
  currentView=name;const map={home:'homeView',cash:'cashView',products:'productsView',clients:'clientsView',history:'historyView'};Object.entries(map).forEach(([k,id])=>$(id).classList.toggle('hidden',k!==name));const labels={home:'Inicio',cash:'Caja diaria',products:'Productos',clients:'Clientes',history:'Historial'};$('pageTitle').textContent=labels[name];document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.id===name+'Tab'));window.scrollTo(0,0);if(name==='home')renderHome();if(name==='cash')renderCash();if(name==='products'){renderProductForm();renderInventory();renderCategories()}if(name==='clients'){renderClients()}if(name==='history')renderHistory()}
function bindNav(){
  [['homeTab','home'],['cashTab','cash'],['productsTab','products'],['clientsTab','clients'],['historyTab','history']]
  .forEach(([id,v])=>{
    $(id).onclick=e=>{
      e.preventDefault();
      showView(v)
    }
  })
}
function migrateVariantInventory(){
  const ps=getRawProducts();
  let changed=false;
  const out=[];
  const btColors=[{color:'verde',flavor:'Menta'},{color:'negro',flavor:'Menta fuerte'},{color:'rojo',flavor:'Sandía'},{color:'aqua',flavor:'Aqua azul'},{color:'celeste',flavor:'Refrescante'},{color:'rosado',flavor:'Bubble Gum'}];
  const buColors=[{color:'negro',flavor:'Menta fuerte'},{color:'azul',flavor:'Aqua azul'},{color:'rojo',flavor:'Sandía'},{color:'verde',flavor:'Menta'}];
  const alColors=['rosado','azul','verde'];
  const laColors=['verde','naranja'];
  const tabacoSabores=['Chocolate','Cherry','Caramelo','Vainilla','Original','Mango','Uva','Arándano','Menta','Sandía','Maracuyá','Coco','Virginia','Café turco','Chicle'];

  // If old Tabaco was a single product, split its stock into the 15 independent flavors.
  ps.forEach(p=>{
    const n=norm(p.name);
    if(n.includes('tabaco bristol') && !p.flavor){
      tabacoSabores.forEach((flavor,i)=>out.push({...p,id:i===0?p.id:uid(),name:'Tabaco Bristol 45 gr · '+flavor,flavor,variantKey:'tabaco-bristol',stock:i===4?Number(p.stock||0):0}));
      changed=true;
    }else out.push(p);
  });

  // Ensure all BigTime/Ultra/Alka 2/Languetazo variants exist even when an older localStorage
  // version had only one generic product. Existing stock stays on the first available variant.
  const ensureGroup=(match,defs,variantKey)=>{
    const rows=out.filter(p=>match(norm(p.name)) && p.variantKey!==variantKey);
    const existing=out.filter(p=>p.variantKey===variantKey);
    if(existing.length>=defs.length)return;
    const base=rows[0]||existing[0];
    if(!base)return;
    if(rows.length){
      const ix=out.indexOf(base);
      out.splice(ix,1);
    }
    const stock=Number(base.stock||0);
    const pricePurchase=Number(base.pricePurchase??base.purchasePrice)||0;
    const price=Number(base.price??base.priceSale)||0;
    const category=base.category;
    defs.forEach((d,i)=>{
      const ex=existing[i];
      if(ex){ return; }
      out.push({...base,id:i===0?base.id:uid(),name:(variantKey==='bigtime'?'Big Time · ':variantKey==='bigtime-ultra'?'Big Time Ultra · ':variantKey==='alka2'?'Alka 2 · ':'Languetazo · ')+d.flavor,flavor:d.flavor,color:d.color,variantKey,category,pricePurchase,price,stock:i===0?stock:0});
    });
    changed=true;
  };
  ensureGroup(n=>/^bigtime\b/.test(n)&&!n.includes('ultra')&&n!=='bigtime',btColors,'bigtime');
  ensureGroup(n=>n.includes('bigtime ultra')&&!/promo|11200/.test(n),buColors,'bigtime-ultra');
  ensureGroup(n=>n.includes('alka 2'),alColors,'alka2');
  ensureGroup(n=>n.includes('languetaz'),laColors,'languetazo');

  if(changed){writeArray('zipperProductos',out);return true}
  return false;
}

function repairUltraVariants(){const ps=getRawProducts();const rows=ps.filter(p=>p.variantKey==='bigtime-ultra'&&p.flavor);if(!rows.length)return false;const defs=[{color:'negro',flavor:'Menta fuerte'},{color:'azul',flavor:'Aqua azul'},{color:'rojo',flavor:'Sandía'},{color:'verde',flavor:'Menta'}];const generic=ps.filter(p=>!(p.variantKey==='bigtime-ultra'&&p.flavor));const base=rows[0];const sums={negro:0,azul:0,rojo:0,verde:0};rows.forEach(p=>{const f=norm(p.flavor),col=norm(p.color),name=norm(p.name);let key='';if(f.includes('menta fuerte')||col==='negro'||name.includes('menta fuerte')||name.includes(' negro'))key='negro';else if(f.includes('aqua azul')||col==='azul'||name.includes('aqua azul')||name.includes(' azul'))key='azul';else if(f.includes('sandia')||col==='rojo'||name.includes('sandia')||name.includes(' rojo'))key='rojo';else if(f==='menta'||col==='verde'||name.includes('menta')||name.includes(' verde'))key='verde';if(key)sums[key]+=Number(p.stock||0)});const out=defs.map(def=>({...base,id:(rows.find(p=>norm(p.color)===def.color)?.id||uid()),name:'Big Time Ultra · '+def.flavor,color:def.color,flavor:def.flavor,variantKey:'bigtime-ultra',category:base.category||'Tabaquería',stock:sums[def.color]||0,pricePurchase:Number(base.pricePurchase??base.purchasePrice)||0,price:Number(base.price??base.priceSale)||0,promotions:[{minQty:3,price:11200,label:'Oferta desde 3 unidades: $11.200'}]}));writeArray('zipperProductos',[...generic,...out]);return true}
function applyInventoryUpdate(){
  const VERSION='inventory-format-1';
  if(localStorage.getItem('zipperInventoryUpdateVersion')===VERSION)return false;
  const ps=getRawProducts();
  if(!ps.length)return false;
  const setNameStock=(test,name,stock)=>{
    const p=ps.find(test);
    if(!p)return false;
    p.name=name;p.stock=Math.max(0,Number(stock)||0);p.active=true;return true
  };
  const byName=s=>p=>norm(p.name)===norm(s);
  const byContains=s=>p=>norm(p.name).includes(norm(s));

  // Uniform spelling/format while preserving the requested product names.
  setNameStock(byContains('pañuelo elite'),'Pañuelo Elite',11);
  setNameStock(byContains('vaso 10oz'),'Vaso chico 10 oz',21);
  setNameStock(byContains('vaso rojo'),'Vaso rojo 16 oz',0);
  setNameStock(byContains('vaso 160z'),'Vaso grande 16 oz',25);
  setNameStock(byContains('huincha'),'Wincha de embalaje',14);
  setNameStock(byContains('ron.clasic'),'Ronson clásico',52);
  setNameStock(byContains('ron. diseño'),'Ronson diseño',28);
  setNameStock(p=>norm(p.name).includes('ron.trans'), 'Ronson transparente',66);
  setNameStock(byName('CHISPER'),'Chispero',12);
  setNameStock(byContains('clipper'),'Clipper',2);
  setNameStock(byContains('filtro verso mentol'),'Filtro Verso Mentol',38);
  setNameStock(byContains('filtro verso grueso'),'Filtro Verso Azul',71);
  setNameStock(byContains('filtro verso clasico'),'Filtro Verso Rojo',31);
  setNameStock(byContains('filtro verso organico'),'Filtro Verso Café Orgánico',33);
  setNameStock(byContains('enrolador'),'Enrolador',22);
  setNameStock(byName('moledor'),'Moledor',48);
  setNameStock(byContains('pipas con moledor'),'Pipas con moledor',57);
  setNameStock(byName('pipas'),'Pipas con malla',0);
  setNameStock(byContains('ocb c/ boquilla'),'OCB con boquilla',2);
  setNameStock(byContains('amster con boquilla'),'Amsterdam papelillo con boquilla',5);
  setNameStock(byContains('boquilla  ocb'),'Boquilla OCB',3);
  setNameStock(byContains('boquilla amsterdam'),'Boquilla Amsterdam',7);
  setNameStock(byContains('amsterda'),'Papelillo Amsterdam',3);
  setNameStock(byContains('ocb organico'),'OCB Orgánico',2);
  setNameStock(byContains('ocb        gris'),'OCB Gris Expert',2);
  setNameStock(byContains('ocb negro'),'OCB Negro',14);
  setNameStock(byContains('cono rosa'),'Papelillo cono rosa',2);
  setNameStock(byContains('blunt de rosa'),'Blun pétalos de rosa',8);
  setNameStock(byContains('blunt                '),'Blunt',569);
  setNameStock(byContains('raw c/ boqui'),'RAW',106);
  const rawBox=ps.find(byContains('raw c/    boquilla'));
  if(rawBox)rawBox.active=false;
  const kitBox=ps.find(byContains('kit-kat'));
  if(kitBox)kitBox.active=false;
  setNameStock(byContains('kit - kat'),'Kit Kat unidad',240);
  setNameStock(byContains('bolsa botillera'),'Bolsa botillera',9);
  setNameStock(byContains('bolsa de basura    80x100'),'Bolsa de basura 80x110',9);
  setNameStock(byContains('bolsa de basura    90x120'),'Bolsa de basura 90x120',14);
  setNameStock(byContains('pila aa'),'Pila Eveready doble A',6);
  setNameStock(byContains('pila aaa'),'Pila Eveready triple A',17);
  setNameStock(byContains('pila d'),'Pila Eveready D',5);

  // Caramelos / Arcor / Nestlé.
  setNameStock(byContains('bazooka'),'Bazooka',18);
  setNameStock(byContains('bon o bon'),'Bonobon',61);
  setNameStock(byName('nikolo'),'Nikolo',4);
  setNameStock(byName('chubi'),'Chubi',20);
  setNameStock(byName('tifany'),'Tiffany',11);
  setNameStock(byContains('rocklet  naranjo'),'Rocklet naranja',7);
  setNameStock(byContains('rocklet  negro'),'Rocklet negro',9);
  setNameStock(byName('amberry'),'Gomitas Amberry',5);
  setNameStock(byName('ambrosit'),'Gomitas Ambrosito',0);
  setNameStock(byName('flippy'),'Gomitas Flippy',0);
  setNameStock(byContains('frutillas con crema'),'Gomitas Ambrosoli frutillas con crema',6);
  setNameStock(byName('loop'),'Gomitas Loop',4);
  setNameStock(byName('turron'),'Turrón',10);
  setNameStock(byContains('menta chocolate'),'Caramelo menta chocolate',13);
  setNameStock(byContains('tofee surtido'),'Tofi/Tofee surtido 400g',13);
  setNameStock(byContains('chupete    bowlings'),'Coyac bowling',8);
  setNameStock(byName('mentitas'),'Mentitas Ambrosoli',8);
  setNameStock(byName('full'),'Full de Ambrosoli',1);
  const free=ps.filter(p=>norm(p.name).includes('freegells'));
  [['amarillo',7],['rojo',2],['azul',10]].forEach((x,i)=>{if(free[i]){free[i].name='Freegels '+x[0];free[i].stock=x[1];free[i].active=true}});
  const alka2=ps.filter(p=>norm(p.name).includes('alka 2'));
  ['rosado','azul','verde'].forEach((color,i)=>{if(alka2[i]){alka2[i].name='Alka 2 · '+color;alka2[i].flavor=color;alka2[i].color=color;alka2[i].variantKey='alka2';alka2[i].stock=[27,20,13][i];alka2[i].active=true}});
  const lang=ps.filter(p=>norm(p.name).includes('languetaz'));
  [['verde',3],['naranja',1]].forEach((x,i)=>{if(lang[i]){lang[i].name='Languetazo · '+x[0];lang[i].color=x[0];lang[i].variantKey='languetazo';lang[i].stock=x[1];lang[i].active=true}});
  setNameStock(byContains('conquista rollo'),'Conquista palmerita',64);
  setNameStock(byName('cracker'),'Cracker',86);
  setNameStock(byContains('galleta vino'),'Galleta de vino',78);
  setNameStock(byContains('triton chocolate'),'Tritón chocolate',178);
  setNameStock(byContains('triton vainilla'),'Tritón vainilla',195);
  setNameStock(byContains('super 8'),'Super 8',9);
  setNameStock(byContains('trencito'),'Trencito 80g',43);

  // Bristol: 15 variants, with the exact stocks dictated by the user.
  const br=ps.filter(p=>p.variantKey==='tabaco-bristol' || norm(p.name).includes('tabaco bristol'));
  const brStocks={uva:24,caramelo:39,menta:21,coco:10,virginia:5,arandano:9,cherry:18,berry:10,mango:32,vainilla:35,original:57,'mango maracuya':15,chicle:3,chocolate:36,'cafe turco':10};
  const brRows=br.length?br:[];
  Object.entries(brStocks).forEach(([key,stock])=>{
    const p=brRows.find(x=>norm(x.flavor||x.name).includes(key));
    if(p){p.name='Tabaco Bristol 45 gr · '+({'arandano':'Arándano','mango maracuya':'Mango maracuyá','cafe turco':'Café turco'}[key]||key.replace(/(^| )\\w/g,m=>m.toUpperCase()));p.stock=stock;p.variantKey='tabaco-bristol';p.flavor=p.name.split(' · ')[1];p.active=true}
  });

  // Big Time and Big Time Ultra variants.
  const bt=ps.filter(p=>p.variantKey==='bigtime');
  const btStocks={menta:132,'menta fuerte':195,'sandia':130,'aqua azul':82,refrescante:78,'bubble gum':44};
  bt.forEach(p=>{const f=norm(p.flavor||p.name);const k=Object.keys(btStocks).find(x=>f.includes(x));if(k){const label={'menta':'Menta','menta fuerte':'Menta fuerte','sandia':'Rojo','aqua azul':'Azul','refrescante':'Celeste','bubble gum':'Rosado'}[k];p.name='Big Time '+label;p.stock=btStocks[k];p.active=true}});
  const bu=ps.filter(p=>p.variantKey==='bigtime-ultra');
  const buStocks={'menta fuerte':25,'aqua azul':9,sandia:7,menta:13};
  bu.forEach(p=>{const f=norm(p.flavor||p.name);const k=Object.keys(buStocks).find(x=>f.includes(x));if(k){const label={'menta fuerte':'Negro','aqua azul':'Azul',sandia:'Rojo',menta:'Verde'}[k];p.name='Big Time Ultra '+label;p.stock=buStocks[k];p.active=true}});

  // Alka, Alka Ice and Enora keep their requested product words; only spelling/case is normalized.
  setNameStock(byName('alka'),'Alka',34);
  setNameStock(byName('alka ice'),'Alka Ice',4);
  setNameStock(byName('en hora'),'Enora',2);
  const eno=ps.find(byName('eno'));
  if(eno){eno.name='Eno azul';eno.stock=4;eno.active=true;const ev={...eno,id:uid(),name:'Eno verde',stock:1};ps.push(ev)}

  // Medicines.
  const med={
    ibuprofeno:18,loperamida:4,famotidina:2,clorfenamina:4,ketoprofeno:6,ketorolaco:6,colmax:5,
    paracetamol:16,domperidona:4,'pastilla carbon':14,naproxeno:13,loratadina:4,migranol:9,
    amoxicilina:2,diclofenaco:11,desloratadina:6,omeprasol:1,cefalmin:10,preservativos:155,
    'parche curitas':1
  };
  Object.entries(med).forEach(([needle,stock])=>{
    const p=ps.find(x=>norm(x.name).includes(needle));
    if(p){p.stock=stock;p.active=true}
  });
  // Tapsin variants.
  setNameStock(byContains('tapsin dia'),'Tabsin limonada día',118);
  setNameStock(byContains('tapsin noche'),'Tabsin limonada noche',33);
  setNameStock(byContains('tapsin calnte dia'),'Tabsin rojo pastilla día',4);
  setNameStock(byContains('tapsin calnte noche'),'Tabsin morado pastilla noche',53);
  // Explicitly requested Alka naming and remaining variant stocks.
  const alka=ps.filter(p=>p.variantKey==='alka2');
  if(alka.length>=3)[27,20,13].forEach((v,i)=>alka[i].stock=v);

  writeArray('zipperProductos',ps);
  localStorage.setItem('zipperInventoryUpdateVersion',VERSION);
  return true
}

function installDictatedInventory(s){
 const version=s.inventoryBaselineVersion;
 if(!version||localStorage.getItem('zipperDictatedInventoryVersion')===version)return false;
 if(getRawProducts().length>0){localStorage.setItem('zipperDictatedInventoryVersion',version);return false}
 if(s.products.some(p=>!p.id||!String(p.name||'').trim()||!Number.isInteger(p.stock)||p.stock<0)||new Set(s.products.map(p=>String(p.id))).size!==s.products.length)throw Error('Inventario base inválido');
 const existing=getRawProducts(),clean=v=>norm(v).replace(/\s+/g,' ');
 const products=s.products.map(p=>{const aliases=(p.baselineAliases||[p.name]).map(clean);let found=p.variantKey?existing.find(x=>x.variantKey===p.variantKey&&clean(x.flavor||x.color||'')===clean(p.flavor||p.color||'')):existing.find(x=>!x.variantKey&&aliases.includes(clean(x.name)));const next={...p};delete next.baselineAliases;if(found){next.price=found.price;next.pricePurchase=found.pricePurchase;next.promotions=found.promotions}return next});
 const targets=['zipperProductos','zipperComprobantes','zipperInventoryUpdateVersion','zipperDictatedInventoryVersion','zipperSeedVersion',...Object.keys(localStorage).filter(k=>k.startsWith('zipperVisitados-'))],before={};targets.forEach(k=>before[k]=localStorage.getItem(k));
 localStorage.setItem('zipperRespaldoAntesBaseDictada',JSON.stringify({date:new Date().toISOString(),data:before}));
 try{localStorage.setItem('zipperProductos',JSON.stringify(products));/* IMPORTANTE: una actualización de inventario nunca debe borrar ventas ni visitas históricas. */localStorage.setItem('zipperInventoryUpdateVersion','inventory-format-1');localStorage.setItem('zipperSeedVersion',String(s.version));localStorage.setItem('zipperDictatedInventoryVersion',version)}
 catch(e){targets.forEach(k=>{if(before[k]===null)localStorage.removeItem(k);else localStorage.setItem(k,before[k])});throw e}
 cart=[];selectedClientId='';editingSaleId='';return true
}
function loadSeed(){return fetch('./data/zipper-seed.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('No se pudo cargar el inventario');return r.json()}).then(s=>{
 if(!s||!Array.isArray(s.clients)||!Array.isArray(s.products))throw Error('Base inválida');
 installDictatedInventory(s);
 const ver=String(s.version||'1');
 if(localStorage.getItem('zipperSeedVersion')!==ver||!getClients().length){const cs=getClients();s.clients.forEach(x=>{const name=String(x.name||'').trim();if(name&&!cs.some(c=>norm(c.name)===norm(name)&&norm(c.address)===norm(x.address)))cs.push({...x,id:uid(),route:x.route||'',routeWeek:x.routeWeek||'A',routeDay:x.routeDay||'',active:x.active!==false})});writeArray('zipperClientes',cs);writeArray('zipperCategorias',[...(s.categories||[]),...getCategories()]);localStorage.setItem('zipperSeedVersion',ver)}
 /* Completar solamente campos vacíos desde la base consolidada, sin modificar rutas ni identificadores. */
 const cs2=getClients(),clean=v=>norm(v).replace(/[^a-z0-9]/g,'');
 let changed=false;
 cs2.forEach(c=>{
  const matches=s.clients.filter(x=>clean(x.name)===clean(c.name)&&clean(x.address)===clean(c.address)&&clean(x.address));
  if(matches.length!==1)return;
  const src=matches[0];
  ['rut','phone','razonSocial','comuna'].forEach(k=>{
   const old=String(c[k]||'').trim(),fresh=String(src[k]||'').trim();
   if(!old&&fresh&&!(k==='rut'&&!/^[0-9.]+-[0-9Kk]$/.test(fresh))){c[k]=fresh;changed=true}
  });
 });
 if(changed)writeArray('zipperClientes',cs2);
 return fetch('./data/zzz-rutas.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('No se cargaron las rutas ZZZ');return r.json()}).then(routes=>{
  if(!Array.isArray(routes)||routes.length!==154)throw Error('Las rutas ZZZ no contienen 154 registros');
  if(localStorage.getItem('zipperZZZRoutesApplied')==='v2'||getClients().length>0||getSales().length>0){renderHome();renderInventory();renderClients();renderCash();renderHistory();return}
  const clients=getClients(),key=v=>norm(String(v||'')).replace(/[^a-z0-9]/g,'');
  const address=v=>key(v).replace(/^(av|avenida|calle|psj|pasaje)/,'');
  let added=0,linked=0,uncertain=0;
  routes.forEach(src=>{
   if(!src.name||!['A','B'].includes(src.week))return;
   const a=address(src.address),n=key(src.name);
   const sourceKey=src.week+'|'+src.day+'|'+src.position;
   let matches=clients.filter(c=>c.zzzSourceKeys&&c.zzzSourceKeys.includes(sourceKey));
   if(matches.length!==1)matches=clients.filter(c=>a&&address(c.address)===a);
   if(matches.length!==1)matches=clients.filter(c=>n&&key(c.name)===n&&a&&address(c.address)===a);
   if(matches.length!==1&&a.length>=7)matches=clients.filter(c=>n&&key(c.name)===n&&address(c.address)&& (address(c.address).startsWith(a)||a.startsWith(address(c.address))));
   // A shared RUT never merges different premises.
   let c=matches.length===1?matches[0]:null;
   if(!c){c={id:uid(),name:src.name,address:src.address||'',rut:'',phone:'',razonSocial:'',comuna:'',observations:'',sendInvoice:false,active:true,routeWeek:src.week,routeDay:src.day,routePosition:Number(src.position)};clients.push(c);added++;if(matches.length>1)uncertain++}else linked++;
   ['rut','phone','razonSocial','comuna','observations'].forEach(k=>{const v=String(src[k]||'').trim();if(!String(c[k]||'').trim()&&v&&!(k==='rut'&&!/^[0-9.]+-[0-9Kk]$/.test(v))&&!(k==='phone'&&!/^\\+?[0-9 ()-]{8,}$/.test(v)))c[k]=v});
   if(/enviar factura|mandar factura/i.test(String(src.observations||'')))c.sendInvoice=true;
   c.zzzSourceKeys=Array.isArray(c.zzzSourceKeys)?c.zzzSourceKeys:[];if(!c.zzzSourceKeys.includes(sourceKey))c.zzzSourceKeys.push(sourceKey);
   setClientRoute(c,src.week,src.day,src.position);
  });
  if(!writeArray('zipperClientes',clients))throw Error('No se guardaron los clientes de prueba');
  localStorage.setItem('zipperZZZRoutesApplied','v2');
  localStorage.setItem('zipperZZZPreviewSummary',JSON.stringify({added,linked,uncertain,visits:routes.length}));
  renderHome();renderInventory();renderClients();renderCash();renderHistory();
 }).catch(e=>{alert('Error en la carga de rutas de prueba: '+e.message)})
 }).catch(e=>{alert('No se pudo incorporar la base del inventario: '+e.message)})}


function latestSalesForClient(id){return getSales().filter(s=>String(s.clienteId)===String(id)).sort((a,b)=>String(b.fecha||'').localeCompare(String(a.fecha||''))||Number(b.folio||0)-Number(a.folio||0))}function renderVisitedSales(id){const rows=latestSalesForClient(id);$('visitedSales').innerHTML=rows.length?'<div class="kicker">VENTAS REGISTRADAS DE ESTE CLIENTE</div>'+rows.map(s=>'<article class="history-row"><div><strong>#'+esc(s.folio)+' · '+esc(s.fecha)+'</strong><span>'+(s.items||[]).map(i=>esc(i.qty)+' × '+esc(i.desc)).join(' · ')+'</span></div><div class="actions-small"><strong>'+money(saleTotal(s))+'</strong>'+(saleDate(s)===localDate()?'<button class="primary edit-visited-sale" data-id="'+esc(s.clienteId)+'" type="button">Modificar venta</button>':'')+'<button class="secondary reprint-visited" data-id="'+esc(s.id)+'" type="button">Reimprimir</button><button class="danger annul-visited" data-id="'+esc(s.id)+'" type="button">Anular venta</button></div></article>').join(''):'<p class="muted">Este cliente aún no tiene ventas registradas.</p>';document.querySelectorAll('.review-visited').forEach(b=>b.onclick=()=>renderReviewForClient(b.dataset.id));document.querySelectorAll('.edit-visited-sale').forEach(b=>b.onclick=()=>openClientSaleForEdit(b.dataset.id));document.querySelectorAll('.annul-visited').forEach(b=>b.onclick=()=>annulSale(b.dataset.id));document.querySelectorAll('.reprint-visited').forEach(b=>b.onclick=()=>{const sale=getSales().find(x=>String(x.id)===String(b.dataset.id));if(sale){renderPrint(sale);openReceiptPreview()}})}// Reimprimir la venta de hoy de un cliente. Si no hay venta o algo falla, se avisa (antes no pasaba nada).
function reprintLastForClient(id){
 try{
  const sale=latestSalesForClient(id).find(s=>saleDate(s)===localDate())||latestSalesForClient(id)[0];
  if(!sale){alert('No encontré ventas de este cliente para reimprimir.');return}
  renderPrint(sale);openReceiptPreview();
  if($('receiptPrintModal')?.classList.contains('hidden'))$('receiptPrintModal').classList.remove('hidden');
 }catch(e){console.error('Reimprimir',e);alert('No se pudo abrir el ticket: '+(e?.message||e)+'\nAvísale a Claude con este mensaje.')}
}
document.addEventListener('click',e=>{const b=e.target.closest?.('.reprint-last');if(!b)return;e.preventDefault();e.stopPropagation();reprintLastForClient(b.dataset.id)},true);
function bindVisitedAnnul(){document.querySelectorAll('.annul-visited').forEach(b=>b.onclick=()=>annulSale(b.dataset.id))}
function renderExtraVisitedRows(ids){return ids.map(id=>{const c=clientById(id),sale=latestSalesForClient(id).find(s=>saleDate(s)===localDate());if(!c)return '';return '<article class="route-client visited-row"><div><strong>'+esc(c.name)+'</strong><span>'+mapLink(c,'Sin dirección')+'</span>'+(c.phone?'<span>'+phoneLink(c)+'</span>':'')+missingDataBadge(c)+'<span>Atención fuera de ruta · '+esc(localDate())+'</span></div><div class="actions-small"><span class="sale-status-badge '+(sale?'has-sale':'no-sale')+'">'+(sale?'VENTA · '+money(saleTotal(sale)):'VISITADO · SIN VENTA')+'</span><button class="primary review-visited" data-id="'+esc(c.id)+'" type="button">Revisar</button><button class="primary edit-visited-sale" data-id="'+esc(c.id)+'" type="button">Agregar / modificar venta</button>' +(sale?'<button class="secondary reprint-last" data-id="'+esc(c.id)+'" type="button">Reimprimir último</button><button class="danger annul-visited" data-id="'+esc(sale.id)+'" type="button">Anular venta</button>':'')+'</div></article>'}).join('')}
function renderHome(){
  repairWednesdayBClientOrder();
  const all=getClients().filter(c=>c.active!==false),session=routeSession(),view=viewedRoute();
  $('routeSetup').classList.toggle('hidden',!!session);
  $('activeRouteBox').classList.toggle('hidden',!session||!!selectedClientId);
  $('routePicker').classList.toggle('hidden',!session||!routePickerOpen);
  if(!session){$('routeClients').innerHTML='';$('dailyRoutes').innerHTML='';$('returnDailyRoute').classList.add('hidden');const ids=[...new Set([...visitedIds().map(String),...ownSales().filter(s=>saleDate(s)===localDate()).map(s=>String(s.clienteId))])];$('visitedButton').textContent='Visitados ('+ids.length+')';$('activeRouteBox').classList.toggle('hidden',!ids.length||!!selectedClientId);if(ids.length){$('activeRouteLabel').textContent='Atenciones de hoy · Sin ruta abierta';$('routeClients').innerHTML=showVisited?renderExtraVisitedRows(ids):'<p class="muted">Puedes buscar y vender a cualquier cliente desde Clientes, sin abrir una ruta.</p>';$('visitedBack').classList.toggle('hidden',!showVisited);$('visitedSales').classList.toggle('hidden',!showVisited);$('visitedButton').onclick=()=>toggleVisitedList(true);document.querySelectorAll('.review-visited').forEach(b=>b.onclick=()=>renderReviewForClient(b.dataset.id));document.querySelectorAll('.edit-visited-sale').forEach(b=>b.onclick=()=>openClientSaleForEdit(b.dataset.id));bindVisitedAnnul();}return}
  $('activeRouteLabel').textContent='Semana '+view.week+' · '+view.day;
  const routes=Array.isArray(session.routes)?session.routes:[{week:session.week,day:session.day}];
  $('dailyRoutes').innerHTML='<p class="daily-route-note">Ruta inicial de hoy: Semana '+esc(session.week)+' · '+esc(session.day)+'</p>'+routes.map(r=>'<button class="secondary daily-route '+(r.week===view.week&&r.day===view.day?'active':'')+'" data-week="'+esc(r.week)+'" data-day="'+esc(r.day)+'" type="button">Semana '+esc(r.week)+' · '+esc(r.day)+'</button>').join('');
  $('returnDailyRoute').classList.toggle('hidden',view.week===session.week&&view.day===session.day);
  document.querySelectorAll('.daily-route').forEach(b=>b.onclick=()=>browseRoute(b.dataset.week,b.dataset.day));
  const visited=visitedIds().map(String),hn=norm($('homeName').value),ha=norm($('homeAddress').value);
  const members=all.filter(c=>{const r=clientRoute(c,view.week);return r&&norm(r.day)===norm(view.day)});const extraIds=[...new Set([...visited,...ownSales().filter(s=>saleDate(s)===localDate()).map(s=>String(s.clienteId))])].filter(id=>!members.some(c=>String(c.id)===id));
  const filtered=members.filter(c=>(!hn||searchMatches(c.name,hn))&&(!ha||searchMatches(c.address,ha)));
  const rows=filtered.filter(c=>showVisited?visited.includes(String(c.id)):!visited.includes(String(c.id))).sort((a,b)=>showVisited?visited.indexOf(String(a.id))-visited.indexOf(String(b.id)):(hn?bestSearchScore([a.name],hn)-bestSearchScore([b.name],hn):0)||(ha?bestSearchScore([a.address],ha)-bestSearchScore([b.address],ha):0)||(clientRoute(a,view.week)?.position??999999)-(clientRoute(b,view.week)?.position??999999)||bestSearchScore([a.name,a.address],hn)-bestSearchScore([b.name,b.address],hn)||bestSearchScore([a.address,a.name],ha)-bestSearchScore([b.address,b.name],ha)||a.name.localeCompare(b.name,'es',{sensitivity:'base'}));
  $('routeClients').innerHTML=rows.length?rows.map(c=>{const sale=latestSalesForClient(c.id).find(s=>saleDate(s)===localDate());return '<article class="route-client '+(showVisited?'visited-row':'')+'"><div><strong>'+esc(c.name)+'</strong><span>'+mapLink(c,'Sin dirección')+'</span>'+(c.phone?'<span>'+phoneLink(c)+'</span>':'')+missingDataBadge(c)+'<span>Semana '+esc(view.week)+' · '+esc(view.day)+'</span></div><div class="actions-small">'+(showVisited?'<span class="sale-status-badge '+(sale?'has-sale':'no-sale')+'">'+(sale?'VENTA · '+money(saleTotal(sale)):'VISITADO · SIN VENTA')+'</span><button class="primary review-visited" data-id="'+esc(c.id)+'" type="button">Revisar</button><button class="primary edit-visited-sale" data-id="'+esc(c.id)+'" type="button">Agregar / modificar venta</button><button class="secondary reprint-last" data-id="'+esc(c.id)+'" type="button">Reimprimir último</button>' +(sale?'<button class="danger annul-visited" data-id="'+esc(sale.id)+'" type="button">Anular venta</button>':'')+'<button class="ghost view-client-sales" data-id="'+esc(c.id)+'" type="button">Ventas anteriores</button>':'<button class="primary select-client" data-id="'+esc(c.id)+'" type="button">Carrito</button><button class="secondary mark-visited" data-id="'+esc(c.id)+'" type="button">Visitado</button>')+'</div></article>'}).join(''):'<p class="muted">'+(showVisited?'Aún no hay clientes visitados.':'No quedan clientes pendientes para esta ruta.')+'</p>';
  if(showVisited&&extraIds.length)$('routeClients').insertAdjacentHTML('beforeend',renderExtraVisitedRows(extraIds));
  // Visitados: el último cliente atendido siempre arriba, aunque sea de otra ruta (antes los de fuera de ruta quedaban al final).
  if(showVisited){const box=$('routeClients'),pos=id=>{const i=visited.indexOf(String(id));return i<0?1e6:i};
    [...box.querySelectorAll(':scope > article.route-client')].map((el,i)=>({el,i,k:pos(el.querySelector('[data-id]')?.dataset.id)})).sort((a,b)=>a.k-b.k||a.i-b.i).forEach(x=>box.appendChild(x.el))}
  $('visitedSales').classList.toggle('hidden',!showVisited);$('visitedBack').classList.toggle('hidden',!showVisited);
  document.querySelectorAll('.review-visited').forEach(b=>b.onclick=()=>renderReviewForClient(b.dataset.id));
  document.querySelectorAll('.edit-visited-sale').forEach(b=>b.onclick=()=>openClientSaleForEdit(b.dataset.id));
  bindVisitedAnnul();
  // 'Reimprimir último' se atiende con un solo escuchador para toda la página (ver reprintLastForClient):
  // así sigue funcionando aunque la lista se vuelva a dibujar.
  document.querySelectorAll('.view-client-sales').forEach(b=>b.onclick=()=>{renderVisitedSales(b.dataset.id);$('visitedSales').scrollIntoView({behavior:'smooth',block:'start'})});
  document.querySelectorAll('.select-client').forEach(b=>b.onclick=()=>openClientCart(b.dataset.id));
  document.querySelectorAll('.mark-visited').forEach(b=>b.onclick=()=>markClientVisited(b.dataset.id));
  $('visitedButton').textContent='Visitados ('+(members.filter(c=>visited.includes(String(c.id))).length+extraIds.length)+')';
  if(selectedClientId)renderCart();
}
function renderReviewForClient(id){const c=clientById(id);const sale=latestSalesForClient(id).find(s=>saleDate(s)===localDate());const box=$('visitedReview');if(!box||!c)return;if(!sale){box.innerHTML='<div class="review-card"><div class="kicker">REVISAR PEDIDO</div><h3>'+esc(c.name)+'</h3><p class="muted">Este cliente no tiene una venta registrada.</p></div>';box.classList.remove('hidden');return}const items=(sale.items||[]).filter(i=>Number(i.qty||0)>0);box.innerHTML='<div class="review-card"><div class="section-title"><div><div class="kicker">REVISAR PEDIDO</div><h3>'+esc(c.name)+'</h3><p class="muted">Venta #'+esc(sale.folio)+' · '+esc(sale.fecha)+'</p></div><button class="secondary close-review" type="button">Cerrar</button></div><div class="review-list">'+(items.length?items.map(i=>'<div class="review-item"><span>'+esc(i.desc||'Producto')+'</span><strong>'+esc(i.qty)+' unidades</strong></div>').join(''):'<p class="muted">La venta no contiene productos.</p>')+'</div></div>';box.classList.remove('hidden');box.scrollIntoView({behavior:'smooth',block:'start'});const close=box.querySelector('.close-review');if(close)close.onclick=()=>{box.classList.add('hidden');box.innerHTML='';showVisited=false;selectedClientId='';showCartTray=false;showView('home')}}function openClientSaleForEdit(id){const c=clientById(id);if(!c)return;const sale=latestSalesForClient(id).find(s=>saleDate(s)===localDate());if(!sale){openClientCart(id);return}selectedClientId=c.id;editingSaleId=sale.id;cart=[];(sale.items||[]).forEach(i=>{const p=productById(i.productId)||productById(i.baseProductId);if(p){const existing=cart.find(x=>String(x.productId)===String(p.id));if(existing)existing.qty+=Number(i.qty||0);else cart.push({productId:p.id,qty:Number(i.qty||0)})}else cart.push({productId:i.productId||i.baseProductId,qty:Number(i.qty||0),archived:true,itemSnapshot:{...i}})});draftProductId='';draftQty='';showCartTray=true;$('cartClientName').textContent=c.name;$('cartClientMeta').innerHTML=mapLink(c,'Sin dirección')+' · '+phoneLink(c,'Sin teléfono')+' · EDITANDO VENTA #'+esc(sale.folio);$('cartSection').classList.remove('hidden');$('cartSearchName').value='';$('cartCategory').value='';$('saleStatus').textContent=(cart.some(i=>i.archived)?'Hay productos históricos que no aparecen en el catálogo. Se conservarán si los dejas en la venta; su inventario no se modificará. ':'')+'Venta existente abierta. Puedes cambiar el pago y agregar o quitar productos.';renderHome();renderCart();setTimeout(()=>$('cartSection').scrollIntoView({behavior:'smooth',block:'start'}),50)}
function openClientCart(id){const c=clientById(id);if(!c)return;const debt=clientDebt(id);if(debt>0)alert('Saldo pendiente de este cliente: '+money(debt)+'. Puedes registrar un abono en Caja diaria.');editingSaleId='';selectedClientId=c.id;cart=[];draftProductId='';draftQty='';showCartTray=false;$('cartClientName').textContent=c.name;$('cartClientMeta').innerHTML=mapLink(c,'Sin dirección')+' · '+phoneLink(c,'Sin teléfono')+' · Semana '+esc(c.routeWeek||'—')+' · '+esc(c.routeDay||'Sin día');$('cartSection').classList.remove('hidden');$('cartSearchName').value='';$('cartCategory').value='';renderHome();renderCart();setTimeout(()=>$('cartSection').scrollIntoView({behavior:'smooth',block:'start'}),50)}
function productSearchText(p){return [p.name,p.color||'',p.flavor||''].join(' ')}
function productSearchScore(p,q){return bestSearchScore([p.name,productSearchText(p)],q)}
function cartProductMatches(p){const q=norm($('cartSearchName').value),cat=$('cartCategory').value;return(!cat||p.category===cat)&&(!q||productSearchScore(p,q)<99)}
function cartStockBadge(p,remaining){const n=Math.max(0,Number(remaining??p?.stock)||0);if(n===0)return '<b class="stock-badge stock-zero">0 · SIN STOCK</b>';if(n<=5)return '<b class="stock-badge stock-low">'+n+' · STOCK BAJO</b>';return '<b class="stock-badge stock-ok">'+n+' · STOCK OK</b>'}
function renderCartRoute(){const box=$('cartActiveRoute');if(!box)return;const c=clientById(selectedClientId);if(!c){box.classList.add('hidden');return}const sale=editingSaleId?getSales().find(s=>String(s.id)===String(editingSaleId)):null;const route=viewedRoute();const week=sale?.routeWeek||(!route?c.routeWeek:route.week)||'';const day=sale?.routeDay||(!route?c.routeDay:route.day)||'';box.classList.remove('hidden');$('cartActiveRouteLabel').textContent=(week?'Semana '+week:'Sin semana')+' · '+(day||'Sin día');}
function renderCart(){
  if(!selectedClientId)return;
  $('annulCartSale').classList.toggle('hidden',!editingSaleId);
  renderCartRoute();
  const selectedCat=$('cartCategory').value;
  const active=getProducts().filter(p=>p.active);
  const cats=[...new Set(active.map(p=>p.category))];
  $('cartCategory').innerHTML='<option value="">Todas las categorías</option>'+cats.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');
  $('cartCategory').value=selectedCat;
  const q=norm($('cartSearchName').value);
  const suggestions=q?active.filter(p=>cartProductMatches(p)).sort((a,b)=>{
    const sa=productSearchScore(a,q),sb=productSearchScore(b,q);
    return sa-sb||norm(a.name).localeCompare(norm(b.name),'es',{sensitivity:'base'})||norm(a.color||'').localeCompare(norm(b.color||''),'es',{sensitivity:'base'});
  }).slice(0,10):[];
  $('productSuggestions').innerHTML=suggestions.map(p=>'<button type="button" class="suggestion" data-id="'+esc(p.id)+'">'+'<span class="color-dot color-'+esc(displayProductColor(p))+'" style="'+(productColorHex(displayProductColor(p))?'background:'+productColorHex(displayProductColor(p))+'!important;':'')+'"></span>'+'<span><strong>'+esc(p.name)+'</strong><small>'+money(p.price)+'</small>'+cartStockBadge(p,p.stock)+'</span></button>').join('');
  const draft=draftProductId?productById(draftProductId):null;
  if(draftProductId&&!draft){draftProductId='';draftQty=''}
  const typing=draft&&document.activeElement&&document.activeElement.id==='draftQty'&&$('productDraft').dataset.draft===String(draft.id);
  if(typing){/* no se redibuja mientras escribes la cantidad (evita que se "quede pegado") */}
  else if(draft){$('productDraft').dataset.draft=String(draft.id);
    $('productDraft').innerHTML='<div class="draft-product"><div class="draft-info"><span class="color-dot color-'+esc(draft.color||'none')+'"></span><div><strong>'+esc(draft.name)+'</strong><small>'+cartStockBadge(draft,draft.stock)+' · '+money(draft.price)+'</small></div></div><div class="draft-controls"><input id="draftQty" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" value="'+esc(draftQty)+'" placeholder="Cantidad"><button id="assignDraft" class="primary" type="button" '+(!draftQty||Number(draftQty)<1?'disabled':'')+'>Asignar</button><button id="cancelDraft" class="secondary" type="button" aria-label="Cancelar este producto">✕</button></div></div>';
  }else{$('productDraft').innerHTML='';$('productDraft').dataset.draft='';}
  const chosen=cart.map(i=>{
    const p=productById(i.productId);
    if(!p&&i.itemSnapshot){const old=i.itemSnapshot;return '<div class="chosen-line"><div class="chosen-product-info"><div><strong>'+esc(old.desc||'Producto de venta anterior')+'</strong><span>'+Number(i.qty||0)+' × '+money(old.price)+' · No está en catálogo; se conserva el registro histórico</span></div></div><div class="chosen-actions"><b>'+Number(i.qty||0)+'</b><button class="delete-line" data-id="'+esc(i.productId)+'" type="button" aria-label="Quitar producto histórico">✕</button></div></div>'}
    if(!p)return '';
    const ep=effectivePrice(p,i.qty);
    return '<div class="chosen-line"><div class="chosen-product-info">'+'<div><strong>'+esc(p.name)+'</strong><span>'+i.qty+' × '+money(ep.price)+(ep.applied?' · OFERTA':'')+' · '+cartStockBadge(p,Math.max(0,p.stock))+'</span></div></div><div class="chosen-actions"><button class="qty-btn chosen-minus" data-id="'+esc(p.id)+'" type="button">−</button><b>'+i.qty+'</b><button class="qty-btn chosen-plus" data-id="'+esc(p.id)+'" type="button">＋</button><button class="delete-line" data-id="'+esc(p.id)+'" type="button" aria-label="Eliminar producto">✕</button></div></div>';
  }).join('');
  $('chosenProducts').innerHTML=chosen||'<p class="muted">La bandeja está vacía.</p>';
  $('chosenProducts').classList.toggle('hidden',!showCartTray);
  $('toggleCartTray').textContent=showCartTray?'Ocultar bandeja':'Ver bandeja ('+cart.reduce((a,i)=>a+Number(i.qty||0),0)+')';
  $('cartItems').innerHTML='';
  document.querySelectorAll('.cart-plus,.chosen-plus').forEach(btn=>btn.onclick=()=>changeCart(btn.dataset.id,1));
  document.querySelectorAll('.cart-minus,.chosen-minus').forEach(btn=>btn.onclick=()=>changeCart(btn.dataset.id,-1));
  document.querySelectorAll('.delete-line').forEach(btn=>btn.onclick=()=>confirmDelete('Eliminar producto del carrito','¿Estás seguro de que deseas eliminar '+(productById(btn.dataset.id)?.name||'este producto')+' del carrito?',()=>{cart=cart.filter(i=>String(i.productId)!==String(btn.dataset.id));renderCart()}));
  document.querySelectorAll('.suggestion').forEach(btn=>btn.onclick=()=>{
    draftProductId=btn.dataset.id;draftQty='';renderCart();
    setTimeout(()=>{const q=$('draftQty');if(q){q.focus();q.select();}},0);
  });
  const draftInput=$('draftQty');
  if(draftInput)draftInput.oninput=e=>{draftQty=String(e.target.value||'').replace(/\D/g,'');e.target.value=draftQty;const assign=$('assignDraft');if(assign)assign.disabled=!(draftQty&&Number(draftQty)>=1);};
  const cancelD=$('cancelDraft');if(cancelD)cancelD.onclick=()=>{draftProductId='';draftQty='';renderCart();$('cartSearchName').focus()};
  const assign=$('assignDraft');
  if(assign)assign.onclick=()=>{
    const currentDraft=productById(draftProductId),qty=Math.floor(Number(draftInput?.value)||0);
    if(!currentDraft||qty<1)return;
    const existing=cart.find(i=>String(i.productId)===String(currentDraft.id));
    const stockKey=currentDraft.baseProductId||currentDraft.id;
    const used=cart.reduce((a,x)=>{const p=productById(x.productId);return a+(p&&(p.baseProductId||p.id)===stockKey?Number(x.qty||0):0);},0);
    const current=existing?Number(existing.qty||0):0;
    if(qty+used>availableCartStock(currentDraft)){const msg='Stock insuficiente: quedan '+Math.max(0,availableCartStock(currentDraft)-used)+' de '+currentDraft.name+'.';$('saleStatus').textContent=msg;const box=$('productDraft');box.querySelector('.draft-warn')?.remove();box.insertAdjacentHTML('beforeend','<p class="draft-warn" style="color:#b91c1c;font-weight:800;margin:6px 0 0">⚠️ '+esc(msg)+'</p>');return;}
    if(existing)existing.qty+=qty;else cart.push({productId:currentDraft.id,qty});
    draftProductId='';draftQty='';$('cartSearchName').value='';$('saleStatus').textContent='';renderCart();$('cartSearchName').focus();
  };
  $('cartTotal').textContent=money(cartData().total);
}
function availableCartStock(p){const k=String(p.baseProductId||p.id);const old=editingSaleId?getSales().find(s=>String(s.id)===String(editingSaleId)):null;return Number(p.stock||0)+(old?.items||[]).reduce((sum,i)=>sum+(String(saleItemStockId(i))===k?Number(i.qty||0):0),0)}
function changeCart(id,delta){const p=productById(id);if(!p)return;let i=cart.find(x=>String(x.productId)===String(id));const next=(i?i.qty:0)+delta;const stockKey=p.baseProductId||p.id;const used=cart.reduce((a,x)=>{const q=productById(x.productId);return a+(q&&(q.baseProductId||q.id)===stockKey?Number(x.qty||0):0)},0);if(next<=0){confirmDelete('Eliminar producto del carrito','¿Estás seguro de que deseas eliminar '+p.name+' del carrito?',()=>{cart=cart.filter(x=>String(x.productId)!==String(id));$('saleStatus').textContent='';renderCart()});return}else if(used+delta<=availableCartStock(p)){if(i)i.qty=next;else cart.push({productId:p.id,qty:next})}else{return}$('saleStatus').textContent='';renderCart()}
function showPromos(id){const p=productById(id);if(!p)return;const lines=(p.promotions||[]).map(x=>'Desde '+x.minQty+' unidades → '+money(x.price)).join('\n');alert((p.name||'Producto')+'\n\n'+(lines||'No hay promociones programadas.')+'\n\nLa promoción se aplica automáticamente al alcanzar la cantidad.')}
function cartData(){const items=cart.map(i=>{const p=productById(i.productId);if(!p&&i.itemSnapshot)return{...i.itemSnapshot,qty:Number(i.qty||0),catalogMissing:true};if(!p)return null;const ep=effectivePrice(p,i.qty);return{productId:p.id,baseProductId:p.baseProductId||p.id,desc:p.name,flavor:p.flavor||'',qty:i.qty,price:ep.price,purchasePrice:p.pricePurchase,promotion:ep.applied||null}}).filter(Boolean);return{items,total:items.reduce((a,i)=>a+Math.round(i.qty*i.price),0),cost:items.reduce((a,i)=>a+Math.round(i.qty*i.purchasePrice),0)}}
function updatePartialFields(){const visible=$('salePaymentMethod')?.value==='partial';$('salePartialFields')?.classList.toggle('hidden',!visible);if(visible&&$('salePartialBalance'))$('salePartialBalance').textContent='Saldo de esta venta: '+money(Math.max(0,cartData().total-(Number($('salePartialAmount')?.value)||0)))}
function openSaveOptions(){if(cart.some(i=>!productById(i.productId)&&!i.itemSnapshot)){$('saleStatus').textContent='Hay productos no reconocidos en el carrito. No se puede guardar hasta resolverlos.';return}if(!cartData().items.length){$('saleStatus').textContent='Agrega productos al carrito.';return}$('saveOptions').classList.remove('hidden');updatePartialFields()}
function closeSaveOptions(){$('saveOptions').classList.add('hidden')}
function finalizeSale(printAfter,sendWhatsApp){if(window.zipperStorageRecoveryFailed||localStorage.getItem('zipperStorageRecoveryFailed')==='1'||sessionStorage.getItem('zipperStorageRecoveryFailed')==='1'){alert('Guardado bloqueado: hubo un fallo de recuperación. Restaura un respaldo verificado antes de registrar nuevas ventas.');return}const paymentMethod=$('salePaymentMethod')?.value||'cash';const invoiceState=clientById(selectedClientId)?.sendInvoice?'send':'normal';const partialAmount=Number($('salePartialAmount')?.value);const partialMethod=$('salePartialMethod')?.value||'cash';if(paymentMethod==='partial'&&(!Number.isSafeInteger(partialAmount)||partialAmount<=0||partialAmount>=cartData().total)){alert('El abono debe ser mayor a cero y menor al total de la venta.');return}const c=clientById(selectedClientId);if(!c)return;const d=cartData();if(cart.some(i=>!productById(i.productId)&&!i.itemSnapshot)){closeSaveOptions();$('saleStatus').textContent='Hay productos no reconocidos en el carrito. La venta no fue guardada.';return}if(!d.items.length){closeSaveOptions();return}const ps=getRawProducts();const sales=getSales();const activeRoute=viewedRoute();const clientWeek=c.routeWeek||(['A','B'].find(w=>clientRoute(c,w))||'');const clientDay=clientRoute(c,clientWeek)?.day||c.routeDay||'';const oldSale=editingSaleId?sales.find(s=>String(s.id)===String(editingSaleId)):null;if(editingSaleId&&!oldSale){closeSaveOptions();$('saleStatus').textContent='No se encontró la venta original. No se guardó ningún cambio.';return}if(oldSale&&getPayments().some(p=>String(p.saleId)===String(oldSale.id))){closeSaveOptions();alert('Esta venta tiene un abono registrado. No se puede modificar esta venta con un abono asociado sin conciliar primero el pago en Caja diaria.');return}if(oldSale&&saleDate(oldSale)!==localDate()){closeSaveOptions();$('saleStatus').textContent='Solo puedes modificar ventas del día actual.';return}if(oldSale){(oldSale.items||[]).forEach(i=>{const baseId=saleItemStockId(i);const p=ps.find(x=>String(x.id)===String(baseId));if(p)p.stock=Number(p.stock||0)+Number(i.qty||0)})}const needed={};d.items.filter(i=>!i.catalogMissing).forEach(i=>{const k=String(i.baseProductId||i.productId);needed[k]=(needed[k]||0)+Number(i.qty)});const stockFailures=Object.entries(needed).map(([k,required])=>{const product=ps.find(x=>String(x.id)===k);const item=d.items.find(x=>String(x.baseProductId||x.productId)===k);return{product,required,item}}).filter(x=>!x.product||x.required>Number(x.product.stock||0));if(stockFailures.length){closeSaveOptions();$('saleStatus').textContent=stockFailures.map(x=>x.product?'Stock insuficiente: '+(x.item?.desc||'producto')+' · pedido '+x.required+', disponible '+Number(x.product.stock||0)+'.':'No se encontró en inventario: '+(x.item?.desc||'producto')+'.').join(' ');return}const previousProducts=readArray('zipperProductos');d.items.filter(i=>!i.catalogMissing).forEach(i=>{const baseId=saleItemStockId(i);const p=ps.find(x=>String(x.id)===String(baseId));if(p)p.stock=Math.max(0,Number(p.stock||0)-Number(i.qty||0))});if(!writeArray('zipperProductos',ps)){closeSaveOptions();return}const saleItems=d.items.map(i=>{const {catalogMissing,...savedItem}=i;return savedItem});let sale,folio;if(oldSale){folio=oldSale.folio;sale={...oldSale,fecha:oldSale.fecha,clienteId:c.id,cliente:c.name,ruta:c.route||'',routeWeek:oldSale.routeWeek||clientWeek||activeRoute?.week||'',routeDay:oldSale.routeDay||clientDay||activeRoute?.day||'',items:saleItems,total:d.total,cost:d.cost,profit:d.total-d.cost,invoiceState,invoiceRut:c.rut||c.RUT||'',invoiceBusinessName:c.razonSocial||c.businessName||'',paymentMethod:paymentMethod==='partial'?'pending':paymentMethod,paymentStatus:['pending','partial'].includes(paymentMethod)?'pending':'paid'};const ix=sales.findIndex(s=>String(s.id)===String(oldSale.id));if(ix>=0)sales[ix]=sale}else{folio=Math.max(0,...sales.map(s=>Number(s.folio)||0))+1;sale={id:uid(),folio,fecha:localDate(),clienteId:c.id,cliente:c.name,ruta:c.route||'',routeWeek:clientWeek||activeRoute?.week||'',routeDay:clientDay||activeRoute?.day||'',items:saleItems,total:d.total,cost:d.cost,profit:d.total-d.cost,invoiceState,invoiceRut:c.rut||c.RUT||'',invoiceBusinessName:c.razonSocial||c.businessName||'',paymentMethod:paymentMethod==='partial'?'pending':paymentMethod,paymentStatus:['pending','partial'].includes(paymentMethod)?'pending':'paid'};sales.push(sale)}const previousSales=localStorage.getItem('zipperComprobantes'),previousPayments=localStorage.getItem('zipperPagos');
const payments=getPayments().filter(p=>String(p.saleId)!==String(sale.id));
if(paymentMethod==='partial')payments.push({id:uid(),saleId:sale.id,clienteId:c.id,cliente:c.name,date:localDate(),amount:partialAmount,paymentMethod:partialMethod});
let saved=false;
try{
 if(paymentMethod==='partial'){
  localStorage.setItem('zipperPagos',JSON.stringify(payments));
 }
 localStorage.setItem('zipperComprobantes',JSON.stringify(sales));
 saved=true;
}catch(e){
 let restored=true;
 const originals=[['zipperProductos',JSON.stringify(previousProducts)],['zipperComprobantes',previousSales],['zipperPagos',previousPayments]];
 for(const [key,value] of originals){
  try{
   if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);
   if(localStorage.getItem(key)!==value)restored=false;
  }catch(rollbackError){restored=false}
 }
 if(!restored){window.zipperStorageRecoveryFailed=true;document.body.dataset.storageRecoveryFailed='true';try{localStorage.setItem('zipperStorageRecoveryFailed','1')}catch(flagError){}try{sessionStorage.setItem('zipperStorageRecoveryFailed','1')}catch(sessionFlagError){}}
 alert(restored?'No se pudo guardar la venta completa. Se restauraron los datos anteriores.':'ATENCIÓN: Falló el guardado y la recuperación. No continúes vendiendo hasta restaurar un respaldo verificado.');
}
if(saved){markVisited(c.id);closeSaveOptions();cart=[];draftProductId='';draftQty='';showCartTray=false;editingSaleId='';renderInventory();$('saleStatus').textContent=(oldSale?(printAfter?'Venta modificada. Vista previa de impresión abierta. ':'Venta modificada correctamente. '):(printAfter?'Venta guardada. Vista previa de impresión abierta. ':'Venta guardada correctamente. '))+'Folio #'+folio;renderPrint(sale);if(printAfter)sendReceiptToSystem();selectedClientId='';$('cartSection').classList.add('hidden');renderHome();if(sendWhatsApp){window.zipperWhatsApp?.sendSale(sale);$('saleStatus').textContent='Venta guardada y enviada a WhatsApp. Folio #'+folio}}else{closeSaveOptions();}}
function saveSale(){openSaveOptions()}
function printSale(){openSaveOptions()}
function saleRouteWeek(s){const c=s&&s.clienteId?clientById(s.clienteId):null;const v=s?.routeWeek||c?.routeWeek||'';return String(v)==='1'?'A':String(v)==='2'?'B':String(v).toUpperCase()||'Sin ruta'}
function saleRouteDay(s){const c=s&&s.clienteId?clientById(s.clienteId):null;return String(s?.routeDay||c?.routeDay||'Sin día')}
function isoWeekInfo(dateStr){const d=dateStr instanceof Date?new Date(dateStr):new Date(String(dateStr||'')+'T12:00:00');if(Number.isNaN(d.getTime()))return null;const day=(d.getDay()+6)%7;d.setDate(d.getDate()-day+3);const year=d.getFullYear(),first=new Date(year,0,4,12),week=1+Math.round(((d-first)/86400000-3+((first.getDay()+6)%7))/7);return{year,week}}
function cashFilteredSales(){const rf=$('statRouteFilter')?.value||'',df=$('statDayFilter')?.value||'';return ownSales().filter(s=>(!rf||saleRouteWeek(s)===rf)&&(!df||saleRouteDay(s)===df))}
function statsPeriodRows(){return cashFilteredSales().filter(s=>periodMatch(saleDate(s),statPeriod))}
function getPayments(){return readArray('zipperPagos')}
function clientDebt(id){return debtMap().get(String(id))||0}
function debtClients(){const sales=salesRO(),cs=new Map(readArrayRO('zipperClientes').filter(c=>c&&!c.deleted).map(c=>[String(c?.id),c]));const ids=[...new Set(sales.filter(s=>paymentMethodOf(s)==='pending'||s.paymentStatus==='pending').map(s=>String(s.clienteId)))];return ids.map(id=>{const c=cs.get(id);return{id,name:c?.name||sales.find(s=>String(s.clienteId)===id)?.cliente||'Cliente',debt:clientDebt(id)}}).filter(x=>x.debt>0).sort((a,b)=>b.debt-a.debt||a.name.localeCompare(b.name,'es'))}
let pendingDebtPayment=null;
function addDebtPayment(clientId){
 const debt=clientDebt(clientId);if(debt<=0)return;
 const c=clientById(clientId),dialog=$('debtPaymentDialog');
 if(!dialog){alert('No se pudo abrir el formulario de abono.');return}
 pendingDebtPayment={clientId,debt};
 $('debtPaymentClient').textContent=(c?.name||'Cliente')+' · Saldo '+money(debt);
 $('debtPaymentAmount').value='';
 $('debtPaymentMethod').value='cash';
 $('debtPaymentError').textContent='';
 dialog.classList.remove('hidden');
 const amountInput=$('debtPaymentAmount');
 amountInput?.focus({preventScroll:true});
 requestAnimationFrame(()=>{if(!dialog.classList.contains('hidden'))amountInput?.focus({preventScroll:true})});
}
function closeDebtPayment(){pendingDebtPayment=null;$('debtPaymentDialog')?.classList.add('hidden');$('cashPendingList')?.scrollIntoView({behavior:'smooth',block:'start'})}
function parsePesoAmount(value){
 const raw=String(value??'').trim().replace(/[\s$]/g,'');
 if(!raw||! /^(?:\d+|\d{1,3}(?:[.,]\d{3})+)$/.test(raw))return NaN;
 return Number(raw.replace(/[.,]/g,''));
}
function confirmDebtPayment(){
 if(!pendingDebtPayment)return;
 const {clientId}=pendingDebtPayment,debt=clientDebt(clientId),amount=parsePesoAmount($('debtPaymentAmount').value),paymentMethod=$('debtPaymentMethod').value;
 const error=$('debtPaymentError');
 if(debt<=0){error.textContent='Esta deuda ya no tiene saldo pendiente.';return}
 if(!Number.isSafeInteger(amount)||amount<=0){error.textContent='Ingresa un monto válido en pesos (por ejemplo, 100000 o 100.000).';return}
 if(amount>debt){error.textContent='El abono supera el saldo pendiente de '+money(debt)+'.';return}
 if(!['cash','transfer'].includes(paymentMethod)){error.textContent='Selecciona efectivo o transferencia.';return}
 const c=clientById(clientId),rows=getPayments();
 rows.push({id:uid(),clienteId:clientId,cliente:c?.name||'Cliente',date:localDate(),amount,paymentMethod});
 if(writeArray('zipperPagos',rows)){closeDebtPayment();renderCash();renderHistory();const target=$('cashPaymentsToday');if(target){let notice=$('cashPaymentSuccessNotice');if(!notice){notice=document.createElement('p');notice.id='cashPaymentSuccessNotice';notice.setAttribute('role','status');notice.style.cssText='padding:12px;border:2px solid #16a34a;border-radius:10px;background:#f0fdf4;color:#166534;font-weight:700';target.parentNode.insertBefore(notice,target)}notice.textContent='Abono de '+(c?.name||'cliente')+' por '+money(amount)+' guardado correctamente. Saldo actualizado: '+money(Math.max(0,debt-amount))+'.';notice.scrollIntoView({behavior:'smooth',block:'center'})}}
}

function clientCreditTotal(clientId){return getSales().filter(s=>String(s.clienteId)===String(clientId)&&(paymentMethodOf(s)==='pending'||s.paymentStatus==='pending')).reduce((sum,s)=>sum+saleTotal(s),0)}
function openPaymentHistory(clientId){
 currentPaymentHistoryClientId=String(clientId);editingDebtPaymentId='';
 const dialog=$('paymentHistoryDialog');if(!dialog){alert('No se pudo abrir el historial de abonos.');return}
 dialog.classList.remove('hidden');renderPaymentHistory();
}
function closePaymentHistory(){
 currentPaymentHistoryClientId='';editingDebtPaymentId='';
 $('paymentHistoryDialog')?.classList.add('hidden');
}
function currentDebtLedger(clientId){
 const events=[],creditSales=salesRO().filter(s=>String(s.clienteId)===String(clientId)&&(paymentMethodOf(s)==='pending'||s.paymentStatus==='pending'));
 creditSales.forEach((sale,index)=>events.push({kind:'sale',date:saleDate(sale),amount:saleTotal(sale),saleId:String(sale.id),order:index}));
 paymentsRO().filter(p=>String(p.clienteId)===String(clientId)).forEach((payment,index)=>events.push({kind:'payment',date:String(payment.date||''),amount:Number(payment.amount||0),paymentId:String(payment.id),paymentMethod:payment.paymentMethod,order:creditSales.length+index}));
 events.sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||(a.kind===b.kind?a.order-b.order:(a.kind==='sale'?-1:1)));
 let balance=0,openEvents=[];
 for(const event of events){
  balance=event.kind==='sale'?balance+event.amount:Math.max(0,balance-event.amount);
  openEvents.push({...event,balanceAfter:balance});
  if(balance===0)openEvents=[];
 }
 return openEvents;
}
function renderPaymentHistory(){
 const clientId=currentPaymentHistoryClientId;if(!clientId)return;
 const client=clientById(clientId),name=client?.name||getSales().find(s=>String(s.clienteId)===clientId)?.cliente||'Cliente';
 const ledger=currentDebtLedger(clientId),balance=clientDebt(clientId);
 $('paymentHistoryTitle').textContent='Historial del saldo pendiente actual';
 $('paymentHistoryClient').textContent=name;
 $('paymentHistorySummary').innerHTML='<div><span>Saldo pendiente actual</span><strong>'+money(balance)+'</strong></div>';
 $('paymentHistoryList').innerHTML=ledger.length?ledger.map(event=>{
  const heading=event.kind==='sale'?'Venta a crédito':(event.paymentMethod==='transfer'?'Abono · Transferencia':event.paymentMethod==='cash'?'Abono · Efectivo':'Abono');
  const correction=event.kind==='payment'?'<button class="secondary edit-debt-payment" data-id="'+esc(event.paymentId)+'" type="button">Corregir</button>':'';
  return '<article class="history-row"><div><strong>'+heading+' · '+money(event.amount)+'</strong><span>'+esc(event.date||'Fecha no registrada')+' · Saldo después: '+money(event.balanceAfter)+'</span></div>'+correction+'</article>';
 }).join(''):'<p class="muted">No hay movimientos del saldo pendiente actual.</p>';
 const edit=$('paymentHistoryEdit');
 if(edit)edit.classList.toggle('hidden',!editingDebtPaymentId);
 if(editingDebtPaymentId){
  const payment=getPayments().find(p=>String(p.id)===String(editingDebtPaymentId));
  if(payment){$('paymentEditAmount').value=Number(payment.amount||0);$('paymentEditDate').value=String(payment.date||localDate()).slice(0,10);$('paymentEditMethod').value=payment.paymentMethod==='transfer'?'transfer':'cash'}
  else editingDebtPaymentId='';
  if(edit&&!editingDebtPaymentId)edit.classList.add('hidden');
 }
}

function beginEditDebtPayment(paymentId){
 const p=getPayments().find(x=>String(x.id)===String(paymentId));
 if(!p||String(p.clienteId)!==currentPaymentHistoryClientId)return;
 editingDebtPaymentId=String(paymentId);renderPaymentHistory();$('paymentEditAmount')?.focus();
}
function saveDebtPaymentEdit(){
 if(!editingDebtPaymentId)return;
 const rows=getPayments(),index=rows.findIndex(p=>String(p.id)===editingDebtPaymentId);
 if(index<0){alert('No se encontró ese abono.');return}
 const payment=rows[index],amount=Number($('paymentEditAmount').value),date=String($('paymentEditDate').value||''),method=$('paymentEditMethod').value;
 if(!Number.isSafeInteger(amount)||amount<=0){alert('Ingresa un monto válido en pesos.');return}
 const parsedDate=new Date(date+'T12:00:00');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(parsedDate.getTime())||parsedDate.toISOString().slice(0,10)!==date){alert('Selecciona una fecha válida.');return}
 if(!['cash','transfer'].includes(method)){alert('Selecciona efectivo o transferencia.');return}
 const ledger=currentDebtLedger(currentPaymentHistoryClientId),cycleCredit=ledger.filter(event=>event.kind==='sale').reduce((sum,event)=>sum+event.amount,0),otherPayments=ledger.filter(event=>event.kind==='payment'&&event.paymentId!==editingDebtPaymentId).reduce((sum,event)=>sum+event.amount,0);
 const maxAmount=Math.max(Number(payment.amount||0),cycleCredit-otherPayments);
 if(amount>maxAmount){alert('El monto supera el crédito disponible para este abono ('+money(maxAmount)+').');return}
 rows[index]={...payment,amount,date,paymentMethod:method};
 if(writeArray('zipperPagos',rows)){
  editingDebtPaymentId='';renderCash();renderHistory();if(clientDebt(currentPaymentHistoryClientId)<=0)closePaymentHistory();else renderPaymentHistory();
 }
}

let cashRange='day'
function cashSelectedDate(){return $('cashDate')?.value||localDate()}
function cashRangeDates(){const d=new Date(cashSelectedDate()+'T12:00:00'),a=new Date(d),b=new Date(d);if(cashRange==='week'){const n=(d.getDay()+6)%7;a.setDate(d.getDate()-n);b.setDate(a.getDate()+6)}else if(cashRange==='fortnight'){a.setDate(d.getDate()<=15?1:16);b.setMonth(d.getMonth()+1,0);if(d.getDate()<=15)b.setDate(15)}else if(cashRange==='month'){a.setDate(1);b.setMonth(d.getMonth()+1,0)}const f=x=>x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');return{start:f(a),end:f(b)}}
function cashRangeLabel(){const r=cashRangeDates(),f=x=>new Date(x+'T12:00:00').toLocaleDateString('es-CL',{day:'numeric',month:'long',year:'numeric'});if(cashRange==='day')return cashSelectedDate()===localDate()?'Resumen de hoy':'Caja · '+f(r.start);if(cashRange==='week')return 'Caja semanal · '+f(r.start)+' al '+f(r.end);if(cashRange==='fortnight')return 'Caja quincenal · '+f(r.start)+' al '+f(r.end);return 'Caja mensual · '+new Date(r.start+'T12:00:00').toLocaleDateString('es-CL',{month:'long',year:'numeric'})}
function getCashExpenses(){return readArray('zipperGastosCaja')}
// Tipos de salida de dinero:
//  gasto   = gasto del día (comida, bebida…): resta de la ganancia.
//  negocio = gasto del negocio (bencina, contador, IVA, impuestos…): resta de la ganancia.
//  compra  = compra de mercadería: es inversión, NO resta de la ganancia (el costo se cuenta al vender).
//  retiro  = retiro / sueldo del dueño: no es gasto del negocio; se muestra aparte.
// paidFrom: 'caja' (sale del efectivo de la caja), 'transferencia' (sale del banco: se descuenta de las transferencias)
// o 'bolsillo' (plata propia: no toca la caja ni el banco del negocio).
const EXPENSE_KINDS={gasto:'🍔 Gasto del día',negocio:'🧾 Gasto del negocio',compra:'📦 Compra de mercadería',retiro:'👤 Retiro / mi sueldo'};
function expenseKind(x){return EXPENSE_KINDS[x?.kind]?x.kind:'gasto'}
function expenseFromCash(x){return x?.paidFrom!=='bolsillo'&&x?.paidFrom!=='transferencia'}
function expenseByTransfer(x){return x?.paidFrom==='transferencia'}
const PAID_FROM_LABEL={caja:'💵 efectivo de la caja',transferencia:'🏦 transferencia',bolsillo:'👛 tu bolsillo'};
function expenseReducesProfit(x){const k=expenseKind(x);return k==='gasto'||k==='negocio'}
function updateCashExpenseHelp(){
 const k=$('cashExpenseKind')?.value||'gasto',help=$('cashExpenseKindHelp'),reason=$('cashExpenseReason'),from=$('cashExpensePaidFrom');
 const texts={gasto:'Resta de la ganancia y, si sale de la caja, del efectivo.',negocio:'Bencina, contador, IVA, impuestos, patente… Resta de la ganancia para ver tu ganancia real.',compra:'Mercadería que compras con plata de la venta. NO resta de la ganancia: solo baja el efectivo en mano.',retiro:'Plata que sacas para ti. No es gasto del negocio: se muestra aparte de la ganancia.'};
 const holders={gasto:'Comida, bebida, emergencia…',negocio:'Bencina, contador, IVA, impuestos…',compra:'Proveedor o productos comprados',retiro:'Mi sueldo, retiro personal…'};
 if(help)help.textContent=texts[k]||'';if(reason)reason.placeholder=holders[k]||'';
}
function addCashExpense(){
 const input=$('cashExpenseAmount'),reason=$('cashExpenseReason'),dateInput=$('cashExpenseDate');
 const amount=Number(input?.value),description=String(reason?.value||'').trim();
 const kind=EXPENSE_KINDS[$('cashExpenseKind')?.value]?$('cashExpenseKind').value:'gasto';
 const pf=$('cashExpensePaidFrom')?.value,paidFrom=pf==='bolsillo'||pf==='transferencia'?pf:'caja';
 const date=/^\d{4}-\d{2}-\d{2}$/.test(dateInput?.value||'')?dateInput.value:localDate();
 if(!Number.isSafeInteger(amount)||amount<=0){alert('Ingresa un monto válido en pesos.');return}
 if(!description){alert('Indica el motivo.');return}
 if(date>localDate()){alert('La fecha no puede ser futura.');return}
 const rows=getCashExpenses();rows.push({id:uid(),date,amount,reason:description,kind,paidFrom});
 if(writeArray('zipperGastosCaja',rows)){input.value='';reason.value='';if(dateInput)dateInput.value=localDate();renderCash()}
}
// Corregir con qué se pagó un gasto ya ingresado (efectivo, transferencia o bolsillo).
function changeExpensePaidFrom(id,value){
 const v=['caja','transferencia','bolsillo'].includes(value)?value:'caja',rows=getCashExpenses(),x=rows.find(r=>String(r.id)===String(id));if(!x)return;
 if(!confirm('¿Cambiar "'+(x.reason||'Gasto')+'" ('+money(x.amount)+') a pagado con '+PAID_FROM_LABEL[v]+'?')){renderCash();return}
 x.paidFrom=v;if(writeArray('zipperGastosCaja',rows))renderCash();
}
document.addEventListener('change',e=>{const sel=e.target.closest?.('.expense-paid-from');if(sel)changeExpensePaidFrom(sel.dataset.id,sel.value)});
function deleteCashExpense(id){
 if(!confirm('¿Estás seguro que deseas borrar este movimiento?'))return;
 const rows=getCashExpenses();if(writeArray('zipperGastosCaja',rows.filter(x=>String(x.id)!==String(id))))renderCash();
}
function paymentMethodOf(s){return s?.paymentMethod||'cash'}
function markDeliverySaleCollected(id,chosen){
 const sales=getSales(),sale=sales.find(s=>String(s.id)===String(id));
 if(!sale||sale.collectionStatus!=='awaiting_delivery')return;
 const pay=chosen==='transfer'||chosen==='cash'?chosen:paymentMethodOf(sale),method=pay==='transfer'?'TRANSFERENCIA':'EFECTIVO';
 if(!confirm('Cliente: '+(sale.cliente||'Cliente')+'\nMonto: '+money(saleTotal(sale))+'\nPagó con: '+method+'\n\n¿Confirmas que se entregó y se recibió el pago?'))return;
 if(pay!==paymentMethodOf(sale)){sale.paymentMethodOriginal=paymentMethodOf(sale);sale.paymentMethod=pay}
 sale.collectionStatus='collected';
 sale.collectedAt=new Date().toISOString();
 if(writeArray('zipperComprobantes',sales)){renderCash();renderHistory();alert('Cobro de entrega marcado como recibido.')}
}
function renderCash(){
 // Las estadísticas se actualizan independientemente de los cobros y deudas.
 try{renderStats();renderGeneralTotal()}catch(e){console.error('Estadísticas Zipper:',e);if($('statsOutput')&&!$('statsOutput').innerHTML.trim())$('statsOutput').textContent='No se pudieron calcular las estadísticas. Revisa los datos de ventas.'}
 const selected=cashSelectedDate(),range=cashRangeDates(),inRange=x=>x>=range.start&&x<=range.end,rows=ownSales().filter(s=>inRange(saleDate(s))),payments=getPayments().filter(p=>inRange(String(p.date||'').slice(0,10)));
 const sales=rows.reduce((a,s)=>a+saleTotal(s),0),cost=rows.reduce((a,s)=>a+saleCost(s),0),profit=sales-cost;
 const paidSales=rows.filter(s=>paymentMethodOf(s)!=='pending'&&s.paymentStatus!=='pending'&&s.collectionStatus!=='awaiting_delivery');
 const cashSales=paidSales.filter(s=>paymentMethodOf(s)==='cash').reduce((a,s)=>a+saleTotal(s),0),transferSales=paidSales.filter(s=>paymentMethodOf(s)==='transfer').reduce((a,s)=>a+saleTotal(s),0);
 const expenses=getCashExpenses().filter(x=>inRange(String(x.date||'').slice(0,10)));
 const sumBy=f=>expenses.filter(f).reduce((a,x)=>a+Number(x.amount||0),0);
 const dayExpenses=sumBy(x=>expenseKind(x)==='gasto'),businessExpenses=sumBy(x=>expenseKind(x)==='negocio'),purchases=sumBy(x=>expenseKind(x)==='compra'),withdrawals=sumBy(x=>expenseKind(x)==='retiro');
 const expensesTotal=dayExpenses+businessExpenses,cashOut=sumBy(expenseFromCash),transferOut=sumBy(expenseByTransfer),purchasesFromCash=sumBy(x=>expenseKind(x)==='compra'&&expenseFromCash(x));
 const realProfit=profit-expensesTotal;
 const cashAbonos=payments.filter(p=>p.paymentMethod==='cash').reduce((a,p)=>a+Number(p.amount||0),0),transferAbonos=payments.filter(p=>p.paymentMethod==='transfer').reduce((a,p)=>a+Number(p.amount||0),0);
 $('cashSales').textContent=money(sales);$('cashCost').textContent=money(cost);$('cashExpensesTop').textContent=money(expensesTotal);$('cashProfit').textContent=money(realProfit);if($('cashProfitBreakdown'))$('cashProfitBreakdown').textContent='Ganancia antes de gastos '+money(profit)+' − gastos '+money(expensesTotal)+' = '+money(realProfit);
 if($('cashRealProfit'))$('cashRealProfit').innerHTML='<div class="kicker" style="margin-top:14px">📊 GANANCIA REAL DEL PERÍODO</div><div class="real-profit-box">'+
  '<div><span>Ganancia antes de gastos</span><strong>'+money(profit)+'</strong></div>'+
  '<div><span>− Gastos del día</span><strong>− '+money(dayExpenses)+'</strong></div>'+
  '<div><span>− Gastos del negocio</span><strong>− '+money(businessExpenses)+'</strong><small>Bencina, contador, IVA, impuestos…</small></div>'+
  '<div class="real-profit-total"><span>= Ganancia real</span><strong>'+money(realProfit)+'</strong></div>'+
  '<div><span>− Retiros / tu sueldo</span><strong>− '+money(withdrawals)+'</strong></div>'+
  '<div class="real-profit-total"><span>= Queda en el negocio</span><strong>'+money(realProfit-withdrawals)+'</strong></div>'+
  '<div class="real-profit-note"><span>📦 Compras de mercadería</span><strong>'+money(purchases)+'</strong><small>No es gasto: es inversión en stock. Su costo ya se descuenta cuando vendes esos productos.</small></div>'+
  '</div>';
 if($('cashDayTitle'))$('cashDayTitle').textContent=cashRangeLabel();
 const creditSales=rows.filter(s=>paymentMethodOf(s)==='pending'||s.paymentStatus==='pending').reduce((a,s)=>a+saleTotal(s),0);
 const cashReceived=cashSales+cashAbonos,transferReceived=transferSales+transferAbonos;
 if($('cashPaymentSummary'))$('cashPaymentSummary').innerHTML=
  '<div style="grid-column:1/-1;padding:14px;border:2px solid #16a34a;border-radius:12px;background:rgba(22,163,74,.08)"><span style="font-weight:700">EFECTIVO ESPERADO EN MANO</span><strong style="display:block;font-size:clamp(26px,6vw,38px);color:#15803d;margin:8px 0">'+money(cashReceived-cashOut)+'</strong><small>Efectivo recibido menos todo lo que salió de la caja. Caja inicial: $0.</small></div>'+
  '<div><span>Salidas pagadas con la caja</span><strong>− '+money(cashOut)+'</strong><small>Gastos, compras de mercadería y retiros pagados con plata de la caja</small></div>'+
  '<div><span>Compras de mercadería con la caja</span><strong>− '+money(purchasesFromCash)+'</strong><small>Ya incluidas en las salidas; no restan de la ganancia</small></div>'+ 
  '<div><span>Ventas pagadas en efectivo</span><strong>'+money(cashSales)+'</strong><small>Dinero de ventas de esta fecha</small></div>'+
  '<div><span>Abonos recibidos en efectivo</span><strong>+ '+money(cashAbonos)+'</strong><small>Pagos parciales y cobros de deudas</small></div>'+
  '<div><span>Total transferido al banco</span><strong>'+money(transferReceived)+'</strong><small>Ventas '+money(transferSales)+' + abonos '+money(transferAbonos)+'; no es efectivo en mano</small></div>'+
  (transferOut?'<div><span>Pagos hechos por transferencia</span><strong>− '+money(transferOut)+'</strong><small>Gastos y compras pagados desde el banco (no tocan el efectivo)</small></div><div><span>Saldo de transferencias</span><strong>'+money(transferReceived-transferOut)+'</strong><small>Transferido al banco menos lo pagado por transferencia</small></div>':'')+
  '<div><span>Ventas a crédito del período</span><strong>'+money(creditSales)+'</strong><small>Importe original vendido como pendiente o con abono parcial; los abonos se muestran aparte</small></div>'+
  '<div><span>Total recibido (todos los medios)</span><strong>'+money(cashReceived+transferReceived)+'</strong><small>Efectivo + transferencias, incluidos abonos. No confundir con efectivo físico.</small></div>'+
  '<div style="grid-column:1/-1"><small><strong>Cómo cuadrar:</strong> efectivo de ventas '+money(cashSales)+' + abonos en efectivo '+money(cashAbonos)+' − salidas de la caja '+money(cashOut)+' = <strong>'+money(cashReceived-cashOut)+'</strong>. Caja inicial $0. Registra todas las salidas de efectivo.</small></div>';
 const detailRows=(salesList,paymentList)=>'<div style="grid-column:1/-1;display:grid;gap:8px">'+salesList.map(x=>'<article class="history-row"><div><strong>'+esc(x.cliente||clientById(x.clienteId)?.name||'Cliente')+'</strong><span>Venta · '+esc(saleDate(x))+'</span></div><div class="actions-small"><strong>'+money(saleTotal(x))+'</strong><button class="secondary zipper-fix-payment" data-id="'+esc(String(x.id))+'" type="button">Corregir pago</button></div></article>').join('')+paymentList.map(p=>'<article class="history-row"><div><strong>'+esc(p.cliente||clientById(p.clienteId)?.name||'Cliente')+'</strong><span>ABONO · '+esc(String(p.date||''))+'</span></div><strong>'+money(p.amount)+'</strong></article>').join('')+(salesList.length+paymentList.length===0?'<p class="muted" style="margin:8px 0">No hay movimientos de esta categoría en el período seleccionado.</p>':'')+'</div>';
 const details=(name,salesList,paymentList)=>'<details style="grid-column:1/-1;border:1px solid #d1d5db;border-radius:12px;padding:12px"><summary style="cursor:pointer;font-weight:800">'+name+' · '+(salesList.length+paymentList.length)+' movimientos</summary>'+detailRows(salesList,paymentList)+'</details>';
 if($('cashPaymentSummary'))$('cashPaymentSummary').insertAdjacentHTML('beforeend',details('💵 Efectivo: clientes',paidSales.filter(s=>paymentMethodOf(s)==='cash'),payments.filter(p=>p.paymentMethod==='cash'))+details('🏦 Transferencias: clientes',paidSales.filter(s=>paymentMethodOf(s)==='transfer'),payments.filter(p=>p.paymentMethod==='transfer'))+details('💰 Abonos: clientes (no son ventas)',[],payments));
 document.querySelectorAll('.zipper-fix-payment').forEach(b=>b.onclick=()=>{const sales=getSales(),ix=sales.findIndex(x=>String(x.id)===b.dataset.id);if(ix<0)return;const old=sales[ix],current=paymentMethodOf(old);if(!['cash','transfer'].includes(current)||old.paymentStatus==='pending'||getPayments().some(p=>String(p.saleId||'')===String(old.id))){alert('Esta venta tiene pagos o abonos asociados. Para proteger el saldo pendiente, no se permite corregirla desde este botón.');return}const next=current==='cash'?'transfer':'cash';if(!confirm('Cliente: '+(old.cliente||'Cliente')+'\nMonto: '+money(saleTotal(old))+'\n\n¿Cambiar de '+(current==='cash'?'EFECTIVO':'TRANSFERENCIA')+' a '+(next==='cash'?'EFECTIVO':'TRANSFERENCIA')+'?\n\nNo se modificará el stock, el total vendido ni la ganancia.'))return;sales[ix].paymentMethod=next;if(writeArray('zipperComprobantes',sales)){renderCash();renderHistory();alert('Forma de pago corregida. Caja actualizada.')}});
 if($('cashExpenseTotal'))$('cashExpenseTotal').textContent=money(expensesTotal);
 if($('cashPurchaseTotal'))$('cashPurchaseTotal').textContent=money(purchases);
 if($('cashWithdrawTotal'))$('cashWithdrawTotal').textContent=money(withdrawals);
 if($('cashExpenseList'))$('cashExpenseList').innerHTML=expenses.length?expenses.slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))).map(x=>'<article class="history-row"><div><strong>'+esc(x.reason||'Gasto')+'</strong><span>'+esc(EXPENSE_KINDS[expenseKind(x)])+' · '+'pagado con '+(PAID_FROM_LABEL[x.paidFrom]||PAID_FROM_LABEL.caja)+' · '+esc(x.date||'')+'</span></div><div class="actions-small"><strong>− '+money(x.amount)+'</strong><select class="expense-paid-from" data-id="'+esc(x.id)+'" aria-label="Medio de pago" style="min-height:42px">'+Object.entries({caja:'💵 Efectivo',transferencia:'🏦 Transferencia',bolsillo:'👛 Bolsillo'}).map(([v,l])=>'<option value="'+v+'"'+((x.paidFrom||'caja')===v?' selected':'')+'>'+l+'</option>').join('')+'</select><button class="secondary delete-cash-expense" data-id="'+esc(x.id)+'" type="button" style="background:#b91c1c;color:white;min-height:42px">Borrar</button></div></article>').join(''):'<p class="muted">No hay salidas registradas en este período.</p>';
 document.querySelectorAll('.delete-cash-expense').forEach(b=>b.onclick=()=>deleteCashExpense(b.dataset.id));
 const debts=debtClients();
 if($('cashPendingList'))$('cashPendingList').innerHTML=debts.length?debts.map(x=>'<article class="history-row"><div><strong>'+esc(x.name)+'</strong><span>'+(x.debt>0?'Saldo pendiente actual':'Cuenta pagada · saldo $0')+'</span></div><div class="actions-small"><strong>'+money(x.debt)+'</strong>'+(x.debt>0?'<button class="primary debt-payment" data-id="'+esc(x.id)+'" type="button">Agregar abono</button>':'')+'<button class="secondary debt-payment-history" data-id="'+esc(x.id)+'" type="button">Historial</button></div></article>').join(''):'<p class="muted">No hay cuentas con ventas pendientes registradas.</p>';
 document.querySelectorAll('.debt-payment').forEach(b=>b.onclick=()=>addDebtPayment(b.dataset.id));
 if($('cashPaymentsToday'))$('cashPaymentsToday').innerHTML=payments.length?payments.slice().reverse().map(p=>'<article class="history-row"><div><strong>'+esc(p.cliente||'Cliente')+'</strong><span>'+esc(p.paymentMethod==='transfer'?'Transferencia':'Efectivo')+' · '+esc(p.date)+'</span></div><strong>Abono '+money(p.amount)+'</strong></article>').join(''):'<p class="muted">No hay abonos registrados en esta fecha.</p>';
}
function periodLabel(){return({day:'Hoy',week:'Esta semana',month:'Este mes',year:'Este año'})[statPeriod]||'Período seleccionado'}
function renderStats(){
  const rows=statsPeriodRows(),total=rows.reduce((a,s)=>a+saleTotal(s),0),cost=rows.reduce((a,s)=>a+saleCost(s),0),grossProfit=total-cost,tickets=rows.length,avg=tickets?total/tickets:0;
  const periodExpenses=getCashExpenses().filter(x=>expenseReducesProfit(x)&&periodMatch(String(x.date||'').slice(0,10),statPeriod)).reduce((a,x)=>a+Number(x.amount||0),0);
  const profit=grossProfit-periodExpenses;
  let previous=0;
  if(statPeriod==='day'){const d=new Date(localDate()+'T12:00:00');d.setDate(d.getDate()-1);const key=d.toISOString().slice(0,10);previous=cashFilteredSales().filter(s=>saleDate(s)===key).reduce((a,s)=>a+saleTotal(s),0)}
  else if(statPeriod==='week'){const end=new Date(localDate()+'T12:00:00');end.setDate(end.getDate()-((end.getDay()+6)%7)-1);const start=new Date(end);start.setDate(start.getDate()-6);previous=cashFilteredSales().filter(s=>{const d=new Date(saleDate(s)+'T12:00:00');return d>=start&&d<=end}).reduce((a,s)=>a+saleTotal(s),0)}
  else if(statPeriod==='month'){const d=new Date(localDate()+'T12:00:00');d.setDate(1);d.setMonth(d.getMonth()-1);const key=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');previous=cashFilteredSales().filter(s=>saleDate(s).slice(0,7)===key).reduce((a,s)=>a+saleTotal(s),0)}
  else if(statPeriod==='year'){const key=String(Number(localDate().slice(0,4))-1);previous=cashFilteredSales().filter(s=>saleDate(s).slice(0,4)===key).reduce((a,s)=>a+saleTotal(s),0)}
  const growth=previous?((total-previous)/previous*100):null;
  $('statsOutput').innerHTML='<div class="stats-kpis"><div><span>Vendido</span><strong>'+money(total)+'</strong><small>'+periodLabel()+'</small></div><div><span>Invertido</span><strong>'+money(cost)+'</strong></div><div><span>Ganancia</span><strong>'+money(profit)+'</strong></div><div><span>Comprobantes</span><strong>'+tickets+'</strong></div><div><span>Ticket promedio</span><strong>'+money(avg)+'</strong></div><div><span>Variación</span><strong>'+ (growth===null?'—':(growth>=0?'+':'')+growth.toFixed(1)+'%')+'</strong><small>vs. período anterior</small></div></div>';

  const out={};
  const keyFor=s=>statType==='client'?(s.cliente||'Sin cliente'):statType==='route'?saleRouteWeek(s):statType==='product'?null:saleRouteDay(s);
  if(statType==='product')rows.forEach(s=>(s.items||[]).forEach(i=>{const k=i.desc||'Producto';if(!out[k])out[k]={qty:0,total:0,cost:0,tickets:0};out[k].qty+=Number(i.qty||0);out[k].total+=Number(i.qty||0)*Number(i.price||0);out[k].cost+=Number(i.qty||0)*Number(i.purchasePrice||0)}));
  else rows.forEach(s=>{const k=keyFor(s);if(!out[k])out[k]={qty:0,total:0,cost:0,tickets:0};out[k].qty+=1;out[k].tickets+=1;out[k].total+=saleTotal(s);out[k].cost+=saleCost(s)});
  const arr=Object.entries(out).map(([k,v])=>({...v,name:k,profit:v.total-v.cost,margin:v.total?(v.total-v.cost)/v.total*100:0})).sort((a,b)=>b.total-a.total);
  const heading=statType==='day'?'Comparación por día de reparto':statType==='route'?'Comparación Ruta A vs Ruta B':statType==='client'?'Ranking de clientes':'Ranking de productos';
  $('statsOutput').innerHTML+='<div class="stats-subtitle">'+heading+'</div>'+(arr.length?arr.slice(0,20).map((v,i)=>'<div class="stat-line"><div><strong>'+(i+1)+'. '+esc(v.name)+'</strong><small>'+ (statType==='product'?v.qty+' unidades':' '+v.tickets+' comprobantes')+' · Ganancia bruta '+money(v.profit)+' · Margen '+v.margin.toFixed(1)+'%</small></div><strong>'+money(v.total)+'</strong></div>').join(''):'<p class="muted">No hay datos para esta selección.</p>');
  try{renderStatsChart()}catch(e){console.error('Gráfico comparativo:',e);if($('statsChart'))$('statsChart').textContent='No se pudo mostrar el gráfico comparativo.'}
  try{renderTrendChart()}catch(e){console.error('Gráfico de tendencia:',e);if($('statsTrendChart'))$('statsTrendChart').textContent='No se pudo mostrar el gráfico de tendencia.'}
}
function chartData(){
  const rows=cashFilteredSales(),mode=$('chartMode')?.value||'weekly',out={};
  const add=(k,s)=>{if(!k)return;out[k]=(out[k]||0)+saleTotal(s)};
  if(mode==='route')rows.forEach(s=>add(saleRouteWeek(s),s));
  else if(mode==='day')rows.forEach(s=>add(saleRouteDay(s),s));
  else if(mode==='client')rows.forEach(s=>add(s.cliente||'Sin cliente',s));
  else if(mode==='product')rows.forEach(s=>(s.items||[]).forEach(i=>{const k=i.desc||'Producto';out[k]=(out[k]||0)+Number(i.qty||0)*Number(i.price||0)}));
  else if(mode==='weekByYear'){const info=isoWeekInfo($('statsCompareDate')?.value||localDate());rows.forEach(s=>{const x=isoWeekInfo(saleDate(s));if(x&&info&&x.week===info.week)add(String(x.year),s)})}
  else if(mode==='annual')rows.forEach(s=>add(saleDate(s).slice(0,4)||'Sin año',s));
  else{const keys=[];const now=new Date(localDate()+'T12:00:00');for(let i=11;i>=0;i--){const d=new Date(now);d.setDate(now.getDate()-i*7);const inf=isoWeekInfo(d);keys.push(inf.year+'-S'+String(inf.week).padStart(2,'0'))}rows.forEach(s=>{const x=isoWeekInfo(saleDate(s));if(x){const k=x.year+'-S'+String(x.week).padStart(2,'0');if(keys.includes(k))add(k,s)}});return keys.map(k=>({label:k,value:out[k]||0}))}
  return Object.entries(out).sort((a,b)=>b[1]-a[1]).map(([label,value])=>({label,value}));
}
function renderStatsChart(){
  const el=$('statsChart');if(!el)return;const data=chartData();if(!data.length){el.innerHTML='<p class="muted">No hay ventas suficientes para graficar.</p>';return}
  const max=Math.max(...data.map(x=>x.value),1),sum=data.reduce((a,x)=>a+x.value,0),w=820,h=300,pad=48,bw=Math.max(16,Math.min(62,(w-pad*2)/data.length-12));
  const bars=data.map((x,i)=>{const slot=(w-pad*2)/data.length,x0=pad+i*slot+(slot-bw)/2,y=235-(x.value/max)*175,hh=235-y,pct=sum?x.value/sum*100:0;return '<g><rect x="'+x0.toFixed(1)+'" y="'+y.toFixed(1)+'" width="'+bw.toFixed(1)+'" height="'+hh.toFixed(1)+'" rx="6" class="chart-bar"><title>'+esc(String(x.label))+' · Ventas '+money(x.value)+' · '+pct.toFixed(1)+'% del total</title></rect><text x="'+(x0+bw/2).toFixed(1)+'" y="'+Math.max(16,y-22).toFixed(1)+'" text-anchor="middle" class="chart-value">'+esc(money(x.value))+'</text><text x="'+(x0+bw/2).toFixed(1)+'" y="'+Math.max(28,y-7).toFixed(1)+'" text-anchor="middle" class="chart-value">'+pct.toFixed(1)+'%</text><text x="'+(x0+bw/2).toFixed(1)+'" y="258" text-anchor="middle" class="chart-label">'+esc(String(x.label).slice(0,14))+'</text></g>'}).join('');
  el.innerHTML='<div class="chart-title">'+esc(($('chartMode')?.selectedOptions[0]?.textContent)||'Comparación')+'</div><div class="chart-mini-summary"><span>Total: <strong>'+money(sum)+'</strong></span><span>Máximo: <strong>'+esc(String(data.slice().sort((a,b)=>b.value-a.value)[0].label))+'</strong></span></div><svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="Gráfico comparativo de ventas">'+bars+'<line x1="'+pad+'" y1="235" x2="'+(w-pad)+'" y2="235" class="chart-axis"></line></svg><p class="muted chart-footnote">Cada barra muestra monto y participación del total. Toca una barra para ver el detalle.</p>';
}
function renderTrendChart(){
  const el=$('statsTrendChart');
  if(!el)return;
  const rows=cashFilteredSales();
  const now=new Date(localDate()+'T12:00:00');
  let start=new Date(now), end=new Date(now);
  if(statPeriod==='week'){start.setDate(now.getDate()-((now.getDay()+6)%7));}
  else if(statPeriod==='month'){start=new Date(now.getFullYear(),now.getMonth(),1,12);}
  else if(statPeriod==='year'){start=new Date(now.getFullYear(),0,1,12);}
  const points=[];
  for(let d=new Date(start);d<=end;d.setDate(d.getDate()+1)){
    const key=d.toISOString().slice(0,10);
    const total=rows.filter(s=>saleDate(s)===key).reduce((a,s)=>a+saleTotal(s),0);
    points.push({date:key,total});
  }
  if(!points.length){el.innerHTML='<p class="muted">No hay datos suficientes para mostrar la tendencia.</p>';return}
  const w=820,h=300,padL=48,padR=24,padT=34,padB=48;
  const max=Math.max(...points.map(p=>p.total),1);
  const x=i=>points.length===1?(w-padL-padR)/2+padL:padL+i*(w-padL-padR)/(points.length-1);
  const y=v=>padT+(h-padT-padB)-(v/max)*(h-padT-padB);
  const path=points.map((p,i)=>(i?'L':'M')+x(i).toFixed(1)+' '+y(p.total).toFixed(1)).join(' ');
  const dots=points.map((p,i)=>{
    const show=points.length<=14||i===0||i===points.length-1||i%Math.ceil(points.length/8)===0;
    const label=p.date.slice(8,10)+'/'+p.date.slice(5,7);
    return '<g><circle cx="'+x(i).toFixed(1)+'" cy="'+y(p.total).toFixed(1)+'" r="4" class="trend-dot"><title>'+label+' · Ventas '+money(p.total)+'</title></circle>'+(show?'<text x="'+x(i).toFixed(1)+'" y="'+(h-18)+'" text-anchor="middle" class="chart-label">'+label+'</text>':'')+'</g>'
  }).join('');
  const total=points.reduce((a,p)=>a+p.total,0),peak=points.reduce((a,b)=>a.total>b.total?a:b);
  el.innerHTML='<div class="chart-title">Evolución diaria · '+esc(periodLabel())+'</div><div class="chart-mini-summary"><span>Total: <strong>'+money(total)+'</strong></span><span>Mejor día: <strong>'+esc(peak.date.slice(8,10)+'/'+peak.date.slice(5,7))+' · '+money(peak.total)+'</strong></span></div><svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="Evolución diaria de ventas"><line x1="'+padL+'" y1="'+(h-padB)+'" x2="'+(w-padR)+'" y2="'+(h-padB)+'" class="chart-axis"></line><path d="'+path+'" fill="none" class="trend-line"></path>'+dots+'</svg><p class="muted chart-footnote">La línea muestra las ventas de cada día del período seleccionado. Toca un punto para ver el monto exacto.</p>';
}
function renderGeneralTotal(){const rows=cashFilteredSales().filter(s=>periodMatch(saleDate(s),totalPeriod)),t=rows.reduce((a,s)=>a+saleTotal(s),0);$('generalTotal').textContent=money(t);$('generalTotalMeta').textContent=rows.length+' comprobantes · filtros de ruta/día aplicados.'}function focusProductSearch(){const search=$('productSearch');search.value='';renderInventory();search.scrollIntoView({behavior:'smooth',block:'start'});setTimeout(()=>search.focus({preventScroll:true}),250)}
function resetProductForm(){editingProductId=null;editingProductVariant='';currentPromos=[];selectedBarColor='';renderBarColorPicker();$('productFormTitle').textContent='Ingreso de producto nuevo';$('productStock').closest('label').classList.remove('hidden');$('productStockLabel').textContent='Stock inicial';$('productStockHelp').textContent='Cantidad disponible al ingresar el producto.';$('productName').value='';$('productBuy').value='';$('productSell').value='';$('productStock').value='';$('productStock').disabled=false;setProductBuyUnit('unidad',1);$('productStatus').textContent='';if($('deleteProduct'))$('deleteProduct').classList.add('hidden');renderPromoRows();setTimeout(updateMarginLive,0);updateAllFlavorsRow(null)}
function setProductBuyUnit(unit,pack){const sel=$('productBuyUnit');if(!sel)return;sel.value=[...sel.options].some(o=>o.value===unit)?unit:'unidad';$('productBuyPack').value=sel.value==='unidad'?1:Math.max(1,Math.round(Number(pack)||1));syncProductBuyUnit()}
function syncProductBuyUnit(){const u=$('productBuyUnit')?.value||'unidad',row=$('productBuyPackRow');if(!row)return;row.classList.toggle('hidden',u==='unidad');row.firstChild.textContent='Unidades que trae cada '+u;const n=Math.max(1,Math.round(Number($('productBuyPack').value)||1));$('productBuyPackHelp').textContent='Pedir 1 '+u+' suma '+n+' unidades al stock al recibir.'}
function renderProductForm(){renderCategoriesOptions();$('productStockLabel').textContent=editingProductId?'Agregar unidades al stock':'Stock inicial';$('productStockHelp').textContent=editingProductId?'Stock actual: '+(getRawProducts().find(x=>String(x.id)===String(editingProductId))?.stock??0)+'. Las unidades ingresadas se sumarán automáticamente.':'Cantidad disponible al ingresar el producto.';}
function renderCategoriesOptions(){const cats=getCategories();$('productCategory').innerHTML=cats.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('')}
function renderPromoRows(){$('promoRows').innerHTML=currentPromos.map((p,i)=>'<div class="promo-row"><input aria-label="Cantidad" type="number" min="1" step="1" value="'+esc(p.minQty)+'" data-promo-min="'+i+'" placeholder="Cantidad"><input aria-label="Precio oferta" type="number" min="0" step="1" value="'+esc(p.price)+'" data-promo-price="'+i+'" placeholder="Precio oferta"><span class="promo-tag">OFERTA</span><button data-promo-del="'+i+'" type="button">Eliminar</button></div>').join('');document.querySelectorAll('[data-promo-min]').forEach(e=>e.oninput=()=>currentPromos[Number(e.dataset.promoMin)].minQty=Number(e.value));document.querySelectorAll('[data-promo-price]').forEach(e=>e.oninput=()=>currentPromos[Number(e.dataset.promoPrice)].price=Number(e.value));document.querySelectorAll('[data-promo-del]').forEach(e=>e.onclick=()=>confirmDelete('Borrar oferta','¿Estás seguro que quieres borrar esta oferta?',()=>{currentPromos.splice(Number(e.dataset.promoDel),1);renderPromoRows()}))}
function saveProduct(){const name=$('productName').value.trim(),buy=Number($('productBuy').value),sell=Number($('productSell').value),stockMin=Number($('productStockMin').value),enteredStock=editingProductId?0:Math.max(0,Number($('productStock').value)||0),category=$('productCategory').value;if(!Number.isInteger(stockMin)||stockMin<0){$('productStatus').textContent='El stock mínimo debe ser un número entero desde cero.';return}if(!Number.isInteger(enteredStock)){ $('productStatus').textContent='El stock debe ser una cantidad entera de unidades.';return}const required=[['productName','Ingresa el nombre o descripción del producto.'],['productBuy','Ingresa el precio de compra.'],['productSell','Ingresa el precio de venta.']];for(const [id,message] of required){if(!$(id).value.trim()){$('productStatus').textContent=message;$(id).scrollIntoView({behavior:'smooth',block:'center'});$(id).focus();return}}if(!name||!Number.isFinite(buy)||buy<=0||!Number.isFinite(sell)||sell<=0||!category){$('productStatus').textContent='Revisa los datos: nombre, categoría y precios de compra y venta mayores que cero.';const bad=(!name?'productName':!Number.isFinite(buy)||buy<=0?'productBuy':!Number.isFinite(sell)||sell<=0?'productSell':'productCategory');$(bad).focus();return}const buyUnit=$('productBuyUnit')?.value||'unidad',buyPack=buyUnit==='unidad'?1:Math.round(Number($('productBuyPack')?.value));if(!Number.isInteger(buyPack)||buyPack<1){$('productStatus').textContent='Indica cuántas unidades trae la '+buyUnit+' (1 o más).';$('productBuyPack').focus();return}const ps=getRawProducts();if(!editingProductId){const duplicates=ps.filter(p=>norm(p.name)===norm(name)&&norm(p.category||'')===norm(category));if(duplicates.length){$('productStatus').textContent='Producto ya registrado '+duplicates.length+' vez/veces en '+category+'. Revisa los registros y su stock antes de crear otro; no se modificó ningún dato.';return}}const clean=currentPromos.filter(p=>Number(p.minQty)>0&&Number.isFinite(Number(p.price))).map(p=>({minQty:Number(p.minQty),price:Number(p.price),label:'Desde '+p.minQty+' unidades: '+money(p.price)}));let flavorCount=0;if(editingProductId){const p=ps.find(x=>String(x.id)===String(editingProductId));if(p){if($('productAllFlavors')?.checked&&!$('productAllFlavorsRow')?.classList.contains('hidden')){flavorSiblings(p,ps).forEach(x=>{x.pricePurchase=buy;x.price=sell;flavorCount++})}Object.assign(p,{name,pricePurchase:buy,price:sell,category,promotions:clean,stockMin,buyUnit,buyPack});if(editingProductVariant){p.variantBarColors={...(p.variantBarColors||{})};if(selectedBarColor)p.variantBarColors[editingProductVariant]=selectedBarColor;else delete p.variantBarColors[editingProductVariant]}else if(selectedBarColor)p.barColor=selectedBarColor;else delete p.barColor}}else ps.push({id:uid(),name,pricePurchase:buy,price:sell,stock:enteredStock,stockMin,category,active:true,promotions:clean,buyUnit,buyPack,...(selectedBarColor?{barColor:selectedBarColor}:{})});if(writeArray('zipperProductos',ps)){const saved=getRawProducts().find(p=>String(p.id)===String(editingProductId||ps[ps.length-1]?.id));if(!saved||saved.name!==name||saved.category!==category||Number(saved.price)!==sell||Number(saved.pricePurchase)!==buy){$('productStatus').textContent='Error: no se pudo verificar el producto guardado. Conservamos los datos para reintentar.';return}resetProductForm();$('productSearch').value='';if($('lowStockCategory'))$('lowStockCategory').value='';renderInventory();$('productStatus').textContent='Producto guardado correctamente en '+category+'.'+(flavorCount?' Precio de compra y venta aplicado también a '+flavorCount+' sabor'+(flavorCount===1?'':'es')+'.':'');const search=$('productSearch');search.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>{search.focus({preventScroll:true});search.select()},350)}else{$('productStatus').textContent='Error al guardar en el dispositivo. Los datos permanecen en el formulario.'}}
// ===== Margen de ganancia (sobre el precio de venta, como la app de referencia: (venta-compra)/venta) =====
function marginInfo(sell,buy){sell=Number(sell)||0;buy=Number(buy)||0;if(!(sell>0)||!(buy>0))return null;const gain=sell-buy;return{gain,pct:gain/sell*100}}
function marginClass(pct){return pct<10?'margin-bad':pct<20?'margin-mid':'margin-good'}
function fmtPct(n){return n.toLocaleString('es-CL',{minimumFractionDigits:1,maximumFractionDigits:1})+'%'}
function marginLine(p){const m=marginInfo(p.price,p.pricePurchase);return m?'<span class="margin-tag '+marginClass(m.pct)+'">Margen '+fmtPct(m.pct)+' · Ganas '+money(m.gain)+' c/u</span>':'<span class="margin-tag margin-none">Margen: falta precio de compra</span>'}
// Totales del inventario de la lista que se está viendo (respeta la categoría y la búsqueda).
function inventoryTotalsHtml(ps){
 let units=0,cost=0,sale=0,saleWithCost=0,noCost=0;
 ps.forEach(p=>{const st=Math.max(0,Number(p.stock)||0),v=st*(Number(p.price)||0);units+=st;sale+=v;if(Number(p.pricePurchase)>0){cost+=st*Number(p.pricePurchase);saleWithCost+=v}else if(st>0)noCost++});
 const gain=saleWithCost-cost,pct=saleWithCost>0&&cost>0?gain/saleWithCost*100:null;
 return '<div class="inv-totals"><div><small>Productos</small><strong>'+ps.length.toLocaleString('es-CL')+'</strong></div><div><small>Unidades en stock</small><strong>'+units.toLocaleString('es-CL')+'</strong></div><div><small>Inventario a costo</small><strong>'+money(cost)+'</strong></div><div><small>Inventario a precio venta</small><strong>'+money(sale)+'</strong></div><div class="inv-gain"><small>Ganancia si vendes todo</small><strong>'+money(gain)+(pct!=null?' · '+fmtPct(pct):'')+'</strong></div>'+(noCost?'<p class="inv-note">⚠️ '+noCost+' producto'+(noCost===1?'':'s')+' con stock sin precio de compra: no entran al costo ni a la ganancia.</p>':'')+'</div>'}
// Margen en vivo en el formulario de producto (al escribir compra, venta o stock).
function updateMarginLive(){const box=$('productMarginLive');if(!box)return;const sell=Number($('productSell').value)||0,buy=Number($('productBuy').value)||0,st=Number($('productStock').value)||0,m=marginInfo(sell,buy);
 if(!m){box.innerHTML=sell>0&&!(buy>0)?'<span class="muted-inline">Ingresa el precio de compra para ver el margen.</span>':'';box.className='margin-live';return}
 box.className='margin-live '+marginClass(m.pct);box.innerHTML='<div><span>Margen de ganancia</span><strong>'+fmtPct(m.pct)+'</strong></div><div><span>Ganancia unitaria</span><strong>'+money(m.gain)+'</strong></div>'+(st>0?'<div><span>Ganancia total ('+st.toLocaleString('es-CL')+' und)</span><strong>'+money(m.gain*st)+'</strong></div>':'')+(m.gain<0?'<p>⚠️ Estás vendiendo bajo el precio de compra.</p>':'')}
document.addEventListener('input',e=>{if(['productSell','productBuy','productStock'].includes(e.target?.id))updateMarginLive()});
// Sabores de un mismo producto (ej. Tabaco Bristol): mismo grupo (variantKey) o mismo nombre antes del "·".
function flavorBaseName(n){n=String(n||'');return n.includes('·')?n.split('·')[0].trim():''}
function flavorSiblings(raw,ps){ps=ps||getRawProducts();if(!raw)return[];const id=String(raw.id),off=x=>x.disabledVariants&&x.disabledVariants[norm(x.flavor||x.color||'')];if(raw.variantKey)return ps.filter(x=>String(x.id)!==id&&x.variantKey===raw.variantKey&&!off(x));const base=norm(flavorBaseName(raw.name));if(!base)return[];return ps.filter(x=>String(x.id)!==id&&norm(flavorBaseName(x.name))===base)}
function updateAllFlavorsRow(raw){const row=$('productAllFlavorsRow');if(!row)return;const sib=raw?flavorSiblings(raw):[];row.classList.toggle('hidden',!sib.length);if(!sib.length)return;$('productAllFlavors').checked=true;const base=flavorBaseName(raw.name)||raw.name;$('productAllFlavorsText').innerHTML='<b>Aplicar precio de compra y venta a todos los sabores</b><small>Se cambian también los otros '+sib.length+' sabor'+(sib.length===1?'':'es')+' de '+esc(base)+'. El stock de cada sabor no se toca.</small>'}
function editProduct(id){const p=productById(id);if(!p)return;const rawId=p.baseProductId||p.id;const raw=getRawProducts().find(x=>String(x.id)===String(rawId));if(!raw)return;editingProductId=raw.id;editingProductVariant=p.baseProductId?norm(p.flavor||p.color||''):'';currentPromos=(raw.promotions||[]).map(x=>({...x}));selectedBarColor=(editingProductVariant?raw.variantBarColors?.[editingProductVariant]:raw.barColor)||'';renderBarColorPicker();$('productFormTitle').textContent='Editar producto'+(editingProductVariant?' · '+p.name:'');$('productName').value=raw.name;$('productBuy').value=raw.pricePurchase;$('productSell').value=raw.price;$('productStockMin').value=Number.isInteger(Number(raw.stockMin))&&raw.stockMin!=null?raw.stockMin:5;setProductBuyUnit(raw.buyUnit,raw.buyPack);$('productStock').value='';$('productStock').disabled=true;$('productStock').closest('label').classList.add('hidden');renderCategoriesOptions();$('productCategory').value=raw.category;renderPromoRows();$('cancelProduct').classList.remove('hidden');$('deleteProduct').classList.remove('hidden');$('productEditor').scrollIntoView({behavior:'smooth',block:'start'});setTimeout(updateMarginLive,0);updateAllFlavorsRow(raw)}
function deleteProduct(id){const p=productById(id);if(!p)return;const rawId=p.baseProductId||p.id;const raw=getRawProducts().find(x=>String(x.id)===String(rawId));if(!raw)return;if(p.baseProductId){const key=norm(p.flavor||p.color||'');if(!key)return;confirmDelete('Borrar producto','¿Estás seguro que quieres borrar este producto del catálogo? Esta variante se quitará y el resto quedará intacto.',()=>{raw.disabledVariants={...(raw.disabledVariants||{}),[key]:true};if(writeArray('zipperProductos',getRawProducts().map(x=>String(x.id)===String(rawId)?raw:x))){resetProductForm();focusProductSearch();$('productStatus').textContent='Producto borrado del catálogo.'}});return}confirmDelete('Borrar producto','¿Estás seguro que quieres borrar el producto "'+p.name+'"? Esta acción no se puede deshacer.',()=>{const ps=getRawProducts().filter(x=>String(x.id)!==String(rawId));if(writeArray('zipperProductos',ps)){resetProductForm();renderInventory();$('productStatus').textContent='Producto borrado.'}})}
// Buscador único (igual en la app del dueño y la de vendedores):
// 0 = igual · 1 = empieza igual · 2 = alguna palabra empieza igual (o todas las palabras buscadas) ·
// 3 = contenido dentro de una palabra (solo desde 4 letras, para que "tra" no traiga "ul-tra") · 99 = no coincide.
function searchScore(text,q){const t=norm(text),x=norm(q).trim();if(!x)return 99;if(t===x)return 0;if(t.startsWith(x))return 1;const words=t.split(/[^a-z0-9]+/).filter(Boolean),toks=x.split(/[^a-z0-9]+/).filter(Boolean);if(!toks.length)return 99;let sc=2;for(const k of toks){if(words.some(w=>w.startsWith(k)))continue;if(k.length>=4&&t.includes(k)){sc=3;continue}return 99}if(toks.length>1&&!t.includes(x))sc+=.5;return sc}
function searchMatches(text,q){const x=norm(q);return !x||searchScore(text,x)<99}
function bestSearchScore(texts,q){const x=norm(q);if(!x)return 99;return Math.min(...texts.map(t=>searchScore(t,x)))}
let inventoryLowOnly=false;
function refreshLowStockCategories(){const sel=$('lowStockCategory'),wrap=$('lowStockCategoryWrap');if(!sel||!wrap)return;wrap.style.display='block';const selected=sel.value;const categories=[...new Set(getProducts().map(p=>String(p.category||'Otros').trim()))].sort((a,b)=>a.localeCompare(b,'es'));// No rehacer la lista si no cambió o si la estás usando (antes parpadeaba y se quedaba pegada al llegar datos de la nube).
const sig=categories.join('\u0001');if(sel.__sig===sig||document.activeElement===sel)return;sel.__sig=sig;
sel.innerHTML='<option value="">Todas las categorías</option>'+categories.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('');sel.value=categories.includes(selected)?selected:'';}

function productMinimum(p){const raw=getRawProducts().find(x=>String(x.id)===String(p.baseProductId||p.id));const n=Number(raw?.stockMin);return Number.isInteger(n)&&n>=0?n:5}
const BAR_COLORS=[['rojo','Rojo'],['naranja','Naranja'],['amarillo','Amarillo'],['verde','Verde'],['menta','Menta'],['celeste','Celeste'],['azul','Azul'],['morado','Morado'],['rosado','Rosado'],['cafe','Café'],['gris','Gris'],['negro','Negro']];
let barColorCache={raw:null,map:new Map()},selectedBarColor='';
function rawProductMap(){const raw=localStorage.getItem('zipperProductos')||'[]';if(barColorCache.raw!==raw){barColorCache={raw,map:new Map(readArray('zipperProductos').map(x=>[String(x.id),x]))}}return barColorCache.map}
// Color elegido por el usuario para la barra; si no hay, se usa el automático.
function chosenProductColor(p){if(!p)return '';const map=rawProductMap();if(p.baseProductId){const base=map.get(String(p.baseProductId));return base?.variantBarColors?.[norm(p.flavor||p.color||'')]||''}return map.get(String(p.id))?.barColor||p.barColor||''}
function displayProductColor(p){return chosenProductColor(p)||autoProductColor(p)}
function renderBarColorPicker(){const box=$('productBarColors');if(!box)return;box.innerHTML='<button type="button" class="auto'+(selectedBarColor?'':' selected')+'" data-color="">Automático</button>'+BAR_COLORS.map(([k,l])=>'<button type="button" class="'+(selectedBarColor===k?'selected':'')+'" data-color="'+k+'" title="'+l+'" aria-label="'+l+'" style="background:'+productColorHex(k)+'"></button>').join('');box.querySelectorAll('button').forEach(b=>b.onclick=()=>{selectedBarColor=b.dataset.color;renderBarColorPicker()});const label=$('productBarColorLabel');if(label)label.textContent=selectedBarColor?'Color elegido: '+(BAR_COLORS.find(x=>x[0]===selectedBarColor)||[,''])[1]:'Automático: la app elige el color según el nombre.'}
function autoProductColor(p){const n=norm([p.name,p.flavor,p.variant,p.variantName].filter(Boolean).join(' '));if(/\b(?:raw|rau)\b/.test(n))return 'cafe';if(/cono/.test(n)&&/rosa|rosado/.test(n))return 'rosado';if(/roglet|rocklet|rogl[e]?t/.test(n)){if(/chocolate|negro/.test(n))return 'negro';if(/naranja|naranjo|mani/.test(n))return 'naranja'}if(/\bocb\b/.test(n)){if(/organico|organic|cafe/.test(n))return 'cafe';if(/gris|expert/.test(n))return 'gris';return 'negro'}if(/\bverso\b/.test(n)){if(/mentol|menta/.test(n))return 'menta';if(/organico|cafe/.test(n))return 'cafe';if(/rojo|clasico/.test(n))return 'rojo';if(/azul|grueso/.test(n))return 'azul'}if(/free\s*[- ]?\s*gels?/.test(n)){if(/amarillo/.test(n))return 'amarillo';if(/rojo/.test(n))return 'rojo';if(/azul/.test(n))return 'azul'}return p.color?norm(p.color):({'tabaqueria':'azul','caramelos':'naranja','arcor':'verde','nestle':'rosado','remedios':'celeste'}[norm(p.category)]||'aqua')}
function productColorHex(c){return ({verde:'#22c55e',celeste:'#38bdf8',morado:'#7c3aed',menta:'#9ae6b4',cafe:'#8b5e3c',gris:'#808080',negro:'#111827',rosado:'#ec4899',naranja:'#f97316',amarillo:'#facc15',azul:'#2563eb',rojo:'#ef4444'})[c]||''}
function renderInventory(){refreshLowStockCategories();const q=norm($('productSearch').value);const selectedCategory=$('lowStockCategory')?.value||'';const ps=getProducts().filter(p=>(!q||productSearchScore(p,q)<99)&&(!selectedCategory||String(p.category||'Otros').trim()===selectedCategory)).sort((a,b)=>{return q?(productSearchScore(a,q)-productSearchScore(b,q)||String(a.name).localeCompare(String(b.name),'es')):(Number(a.stock)-Number(b.stock)||String(a.name).localeCompare(String(b.name),'es'))});{const tb=$('inventoryTotals');if(tb)tb.innerHTML=ps.length?inventoryTotalsHtml(ps):''}$('inventoryList').innerHTML=ps.length?ps.map(p=>{const cls=p.stock<=0?'stock-zero':p.stock<=productMinimum(p)?'stock-low':'stock-ok';const color=displayProductColor(p);return'<article class="inventory-row product-card-row">'+'<div class="product-ident inventory-main"><span class="color-dot color-'+esc(color)+'" style="'+(productColorHex(color)?'background:'+productColorHex(color)+'!important;':'')+'" aria-hidden="true"></span><div><strong>'+esc(p.name)+'</strong><span>'+esc(p.category)+' · Venta '+money(p.price)+' · Compra '+money(p.pricePurchase)+'</span>'+marginLine(p)+'<span>Promociones: '+((p.promotions||[]).length?'Sí':'No')+'</span></div></div><span class="stock-badge '+cls+'">'+(p.stock<=0?'0 · SIN STOCK':p.stock<=productMinimum(p)?p.stock+' · POCO STOCK':p.stock+' · STOCK DISPONIBLE')+'</span><div class="inventory-actions"><button class="secondary edit-product" data-id="'+esc(p.id)+'" type="button">Editar</button><button class="secondary adjust-stock" data-id="'+esc(p.id)+'" type="button">Stock</button></div></article>'}).join(''):'<p class="muted">No hay productos.</p>';document.querySelectorAll('.edit-product').forEach(b=>b.onclick=()=>editProduct(b.dataset.id));document.querySelectorAll('.adjust-stock').forEach(b=>b.onclick=()=>adjustStock(b.dataset.id))}
$('lowStockCategory')?.addEventListener('change',renderInventory);
function adjustStock(id){const p=productById(id);if(!p)return;const rawId=p.baseProductId||p.id;const modal=document.createElement('div');modal.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.72);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px';modal.innerHTML='<div style="width:min(420px,100%);background:#18201d;border:1px solid #39443f;border-radius:18px;padding:20px"><h3 style="margin-top:0">Ajustar stock · '+esc(p.name)+'</h3><p class="muted">Stock actual: <strong>'+p.stock+'</strong></p><label>Cantidad<input id="stockAdjustQty" type="number" min="1" step="1" inputmode="numeric" placeholder="Ej: 5"></label><div class="actions" style="margin-top:16px"><button id="stockAddBtn" class="primary" type="button">＋ Sumar</button><button id="stockSubtractBtn" class="danger" type="button">− Restar</button><button id="stockCancelBtn" class="secondary" type="button">Cancelar</button></div><p id="stockAdjustError" class="status"></p></div>';document.body.appendChild(modal);const qty=modal.querySelector('#stockAdjustQty'),err=modal.querySelector('#stockAdjustError');const close=()=>modal.remove();const apply=sign=>{const n=Number(qty.value);if(!Number.isInteger(n)||n<=0){err.textContent='Ingresa una cantidad válida de unidades.';qty.focus();return}const ps=getRawProducts();const x=ps.find(z=>String(z.id)===String(rawId));if(!x){close();return}const current=Math.max(0,Number(x.stock||0));if(sign==='-'&&n>current){err.textContent='No puedes restar '+n+' unidades porque el stock actual es '+current+'.';qty.focus();return}x.stock=sign==='+'?current+n:current-n;if(writeArray('zipperProductos',ps)){close();renderInventory();$('productStatus').textContent=(sign==='+'?'Se agregaron ':'Se restaron ')+n+' unidades de '+p.name+'. Stock actualizado: '+x.stock+'.';$('productSearch').value='';window.scrollTo({top:0,behavior:'smooth'});setTimeout(()=>$('productSearch').focus(),250)}};modal.querySelector('#stockAddBtn').onclick=()=>apply('+');modal.querySelector('#stockSubtractBtn').onclick=()=>apply('-');modal.querySelector('#stockCancelBtn').onclick=close;setTimeout(()=>qty.focus(),50)}

function resetClientForm(){editingClientId=null;$('clientFormTitle').textContent='Nuevo cliente';$('clientName').value='';$('clientRut').value='';$('clientPhone').value='569 ';$('clientAddress').value='';$('clientBusinessName').value='';$('clientComuna').value='';$('clientObservations').value='';$('clientSendInvoice').checked=false;hoursFormFill('client',null);if(window.fillClientRouteEditor)fillClientRouteEditor(null);$('clientValidation').textContent='';$('clientValidation').className='validation';if($('deleteClient'))$('deleteClient').classList.add('hidden');if(window.renderClientRoutePreview)renderClientRoutePreview()}
function formatRut(r){const s=String(r||'').toUpperCase().replace(/[^0-9K]/g,'');if(s.length<2)return s;return s.slice(0,-1).replace(/\B(?=(\d{3})+(?!\d))/g,'.')+'-'+s.slice(-1)}
function formatPhone(v){const s=String(v||'').replace(/\D/g,'').replace(/^569/,'').slice(0,8);return '569 '+(s?s.slice(0,4)+(s.length>4?' '+s.slice(4):''):'')}
function validateRut(r){const s=String(r||'').toUpperCase().replace(/[^0-9K]/g,'');if(!s||s.length<2)return false;const body=s.slice(0,-1),dv=s.slice(-1);let sum=0,m=2;for(let i=body.length-1;i>=0;i--){sum+=Number(body[i])*m;m=m===7?2:m+1}const d=11-(sum%11),want=d===11?'0':d===10?'K':String(d);return want===dv}
function validateClientField(show=true){
  const rut=String($('clientRut').value||'').trim();
  const digits=String($('clientPhone').value||'').replace(/\D/g,'');
  const phoneBody=digits.replace(/^569/,'');
  let msg='';
  if(rut&&!validateRut(rut))msg='RUT mal ingresado. Revisa el número y su dígito verificador.';
  else if(phoneBody.length>0&&phoneBody.length<8)msg='Teléfono incompleto. Debe ingresar los 8 números después de 569.';
  else if(phoneBody.length>8)msg='Teléfono mal ingresado. Debe tener 8 números después de 569.';
  if(show){
    $('clientValidation').textContent=msg;
    $('clientValidation').className='validation'+(msg?'':' ok')
  }
  return !msg
}
function validateClientInput(id,announce=true){
  if(id==='clientRut'){
    const value=String($(id).value||'').trim();
    $(id).value=formatRut(value);
    if(value&&!validateRut(value)){
      if(announce){const now=Date.now();if(lastClientAlertId!==id||now-lastClientAlertAt>900){lastClientAlertId=id;lastClientAlertAt=now;alert('RUT mal ingresado. Revisa el número y su dígito verificador antes de continuar.')}}
      $(id).focus();
      return false
    }
    return true
  }
  if(id==='clientPhone'){
    const digits=String($(id).value||'').replace(/\D/g,'');
    const body=digits.replace(/^569/,'');
    $(id).value=formatPhone(digits);
    if(body.length>0&&body.length<8){
      if(announce){const now=Date.now();if(lastClientAlertId!==id||now-lastClientAlertAt>900){lastClientAlertId=id;lastClientAlertAt=now;alert('Teléfono incompleto. Debes ingresar los 8 números después de 569 antes de continuar.')}}
      $(id).focus();
      return false
    }
    if(body.length>8){
      if(announce){const now=Date.now();if(lastClientAlertId!==id||now-lastClientAlertAt>900){lastClientAlertId=id;lastClientAlertAt=now;alert('Teléfono mal ingresado. Debe tener 8 números después de 569.')}}
      $(id).focus();
      return false
    }
    return true
  }
  return true
}
function bindImmediateValidation(id){
  $(id).addEventListener('blur',()=>{
    const ok=validateClientInput(id,true);
    validateClientField(true);
    if(!ok)setTimeout(()=>$(id).focus(),0)
  });
  $(id).addEventListener('keydown',e=>{
    if(e.key==='Enter'){
      e.preventDefault();
      const ok=validateClientInput(id,true);
      if(!ok)return;
      $(id).blur()
    }
  })
}
// Si algo falla al guardar, se avisa (antes el botón no hacía nada).
function saveClient(){try{return saveClientInner.apply(this,arguments)}catch(e){console.error('Guardar cliente',e);alert('No se pudo guardar el cliente: '+(e&&e.message||e)+'\nAvísale a Claude con este mensaje.')}}
function saveClientInner(){
  normalizeClientFields();
  if(!validateClientField(true))return;
  const name=$('clientName').value.trim(),address=$('clientAddress').value.trim();
  if(!name||!address){$('clientValidation').textContent='Nombre y dirección son obligatorios.';return}
  const rut=$('clientRut').value.trim().toUpperCase(),cs=getClients();
  const id=editingClientId||uid();
  let current=cs.find(c=>String(c.id)===String(id));
  const before={A:current?clientRoute(current,'A'):null,B:current?clientRoute(current,'B'):null};
  const rankBefore={};
  // Clientes sin día de ruta no cuentan (antes hacían fallar el guardado sin aviso).
  const pos=(c,week)=>clientRoute(c,week)?.position??999999,sameDay=(c,week,day)=>{const rr=clientRoute(c,week);return !!(rr&&rr.day&&norm(rr.day)===norm(day))};
  ['A','B'].forEach(week=>{const r=before[week];if(!r||!r.day)return;const g=cs.filter(c=>sameDay(c,week,r.day));g.sort((x,y)=>pos(x,week)-pos(y,week)||cs.indexOf(x)-cs.indexOf(y));rankBefore[week]=g.findIndex(c=>String(c.id)===String(id))+1});
  const data={name,rut,razonSocial:$('clientBusinessName').value.trim(),comuna:$('clientComuna').value.trim(),observations:$('clientObservations').value.trim(),sendInvoice:$('clientSendInvoice').checked,...hoursFormRead('client'),phone:($('clientPhone').value.replace(/\D/g,'')==='569'?'':$('clientPhone').value.replace(/\D/g,'')),address,route:'',active:true};
  if(current)Object.assign(current,data);else{current={id,...data};cs.push(current)}
  const renumber=(week,day)=>{const g=cs.filter(c=>String(c.id)!==String(id)&&sameDay(c,week,day));g.sort((x,y)=>pos(x,week)-pos(y,week)||cs.indexOf(x)-cs.indexOf(y));return g};
  // Cada semana (A y B) se guarda por separado: con día se ubica en su lugar; sin día se quita la visita.
  ['A','B'].forEach(week=>{
    const day=$('clientDay'+week).value,old=before[week];
    if(day){
      const raw=String($('clientPos'+week).value||'').trim();
      let wanted=raw?Math.max(1,parseInt(raw,10)||1):null;
      if(wanted===null&&old&&norm(old.day)===norm(day))wanted=rankBefore[week]||null;
      const group=renumber(week,day);
      const insertAt=Math.min(group.length,Math.max(0,(wanted??group.length+1)-1));
      group.splice(insertAt,0,current);
      group.forEach((c,index)=>setClientRoute(c,week,day,index+1));
    }else if(old){clearClientRoute(current,week)}
    // Si cambió de día o se quitó la visita, se cierran los huecos de la ruta anterior.
    if(old&&norm(old.day)!==norm(day))renumber(week,old.day).forEach((c,index)=>setClientRoute(c,week,old.day,index+1));
  });
  if(writeArray('zipperClientes',cs)){resetClientForm();$('clientSearchName').value='';$('clientSearchAddress').value='';renderClients();renderHome();window.scrollTo({top:0,behavior:'smooth'});setTimeout(()=>$('clientSearchName').focus(),250)}
}
function deleteClient(id){const c=clientById(id);if(!c)return;const nSales=readArray('zipperComprobantes').filter(s=>String(s.clienteId||s.clientId||'')===String(id)).length;confirmDelete('Borrar cliente','¿Estás seguro que quieres borrar el cliente "'+c.name+'"? Desaparece de clientes, rutas, cobranza y búsquedas.'+(nSales===1?' Su venta antigua se mantiene en el historial, marcada como cliente borrado.':nSales?' Sus '+nSales+' ventas antiguas se mantienen en el historial, marcadas como cliente borrado.':''),()=>{const raw=readArray('zipperClientes');const row=raw.find(x=>String(x.id)===String(id));if(!row)return;Object.assign(row,{deleted:true,deletedAt:new Date().toISOString(),active:false});if(writeArray('zipperClientes',raw)){resetClientForm();$('clientSearchName').value='';$('clientSearchAddress').value='';renderClients();renderHome();window.scrollTo({top:0,behavior:'smooth'});setTimeout(()=>$('clientSearchName').focus(),250);$('clientValidation').textContent='Cliente borrado correctamente.';$('clientValidation').className='validation ok'}})}
function editClient(id){const c=clientById(id);if(!c)return;editingClientId=c.id;$('clientFormTitle').textContent='Editar cliente';$('clientName').value=c.name;$('clientRut').value=c.rut;$('clientPhone').value=formatPhone(c.phone);$('clientAddress').value=c.address;$('clientBusinessName').value=c.razonSocial||'';$('clientComuna').value=c.comuna||'';$('clientObservations').value=c.observations||'';$('clientSendInvoice').checked=!!c.sendInvoice;hoursFormFill('client',c);if(window.fillClientRouteEditor)fillClientRouteEditor(c);$('cancelClient').classList.remove('hidden');if($('deleteClient'))$('deleteClient').classList.remove('hidden');validateClientField(false);$('clientEditor').scrollIntoView({behavior:'smooth',block:'start'});if(window.renderClientRoutePreview)renderClientRoutePreview()}
function syncClientRouteEditor(){if(!editingClientId)return;const c=clientById(editingClientId),r=clientRoute(c,$('clientWeek').value);$('clientDay').value=r?.day||'';$('clientPosition').value=r&&r.position<999999?r.position:''}
function repairWednesdayBClientOrder(){
  const flag='zipperWednesdayBOrderFix20261012';
  if(localStorage.getItem(flag)==='done')return;
  const cs=getClients(),week='B',day='miercoles';
  const group=cs.filter(c=>norm(clientRoute(c,week)?.day)===day);
  const find=(pattern)=>group.find(c=>pattern.test(norm(c.name)));
  const mileidis=find(/^mileidis\b/),cecilia=find(/^(cecy|cecilia)\b/),barbara=find(/^barbara\b/),antonio=find(/^antonio\b/);
  if(!mileidis||!cecilia||!barbara||!antonio)return;
  group.sort((a,b)=>(clientRoute(a,week)?.position??999999)-(clientRoute(b,week)?.position??999999)||cs.indexOf(a)-cs.indexOf(b));
  const chosen=[mileidis,cecilia,barbara,antonio];
  const remaining=group.filter(c=>!chosen.some(x=>String(x.id)===String(c.id)));
  const anchor=remaining.filter(c=>(clientRoute(c,week)?.position??999999)<(clientRoute(mileidis,week)?.position??999999)).length;
  remaining.splice(anchor,0,...chosen);
  const needsChange=remaining.some((c,i)=>(clientRoute(c,week)?.position??999999)!==i+1);
  if(needsChange){
    remaining.forEach((c,i)=>setClientRoute(c,week,clientRoute(c,week).day,i+1));
    if(!writeArray('zipperClientes',cs))return;
  }
  localStorage.setItem(flag,'done');
}
function renderClients(){repairWednesdayBClientOrder();if(window.renderRouteCounts)renderRouteCounts();const all=getClients();const qn=norm($('clientSearchName').value),q=norm($('clientSearchAddress').value),w=$('filterWeek').value,d=$('filterDay').value;let rows=all.filter(c=>{const r=w?clientRoute(c,w):null;return c.active!==false&&(!qn||searchMatches(c.name,qn))&&(!q||searchMatches(c.address,q))&&(!w||!!r)&&(!d||(w?r&&norm(r.day)===norm(d):['A','B'].some(week=>norm(clientRoute(c,week)?.day)===norm(d))))});rows.sort((a,b)=>w&&d?((clientRoute(a,w)?.position??999999)-(clientRoute(b,w)?.position??999999)):bestSearchScore([a.name,a.address,a.phone,a.rut],qn)-bestSearchScore([b.name,b.address,b.phone,b.rut],qn)||bestSearchScore([a.address,a.name,a.phone,a.rut],q)-bestSearchScore([b.address,b.name,b.phone,b.rut],q)||((w?(clientRoute(a,w)?.position||999999):999999)-(w?(clientRoute(b,w)?.position||999999):999999))||a.name.localeCompare(b.name,'es',{sensitivity:'base'}));$('clientList').innerHTML=rows.length?rows.map((c,index)=>'<article class="client-row'+(w&&d?'':' no-number')+'">'+(w&&d?'<span class="client-number number-'+(index%5)+'" title="Orden de visita en este día">'+(window.routeRankOf?routeRankOf(c,w):index+1)+'</span>':'')+'<div class="client-details"><strong>'+esc(c.name)+'</strong>'+(window.routeChips?routeChips(c,w):'')+(c.sendInvoice?'<span style="display:inline-flex;align-items:center;gap:6px;color:#b91c1c;font-size:12px;font-weight:800"><span style="display:inline-block;width:11px;height:11px;border-radius:50%;background:#dc2626;flex-shrink:0" aria-hidden="true"></span>Enviar factura</span>':'')+'<span>'+mapLink(c)+'</span><span>Tel: '+phoneLink(c,'Sin teléfono')+' · RUT: '+esc(c.rut||'Sin RUT')+'</span></div><div class="actions-small"><button class="secondary edit-client" data-id="'+esc(c.id)+'" type="button">Editar</button><button class="primary client-sale" data-id="'+esc(c.id)+'" type="button">Vender</button></div></article>').join(''):'<p class="muted">No hay clientes para esta selección.</p>';document.querySelectorAll('.edit-client').forEach(b=>b.onclick=()=>editClient(b.dataset.id));document.querySelectorAll('.client-sale').forEach(b=>b.onclick=()=>{showView('home');if(currentView==='home')openClientCart(b.dataset.id)})}

function paymentLabel(s){if(s.collectionStatus==='awaiting_delivery')return 'Cobro al entregar · '+(s.paymentMethod==='transfer'?'Transferencia':'Efectivo');return s.paymentMethod==='transfer'?'Transferencia':s.paymentMethod==='pending'?'Pendiente':'Efectivo'}
function markPendingPaid(id){const sale=getSales().find(s=>String(s.id)===String(id));if(!sale)return;addDebtPayment(sale.clienteId);renderHistory()}

function openInvoiceDetail(id){
 const s=getSales().find(x=>String(x.id)===String(id));if(!s)return;
 const c=clientById(s.clienteId),rut=c?.rut||s.invoiceRut||'Sin RUT',business=c?.razonSocial||s.invoiceBusinessName||'Sin razón social registrada';
 renderInvoiceBody('Datos para facturar','<p><strong>'+esc(s.cliente)+'</strong></p><p>RUT: <strong>'+esc(rut)+'</strong></p><p>Razón social: '+esc(business)+'</p><p>Fecha: '+esc(s.fecha)+' · Ticket #'+esc(s.folio)+'</p>',{rut,business,ref:'Fecha: '+(s.fecha||'')+' · Ticket #'+(s.folio||'')},s.items);
 showInvoiceDetail();
}
// Al cerrar "Datos para facturar" se vuelve exactamente al cliente/venta que se estaba revisando.
let invoiceReturn=null;
function showInvoiceDetail(){
 const opener=document.activeElement&&document.activeElement!==document.body?document.activeElement:null;
 invoiceReturn={y:window.scrollY,opener};
 $('invoiceDetailDialog').classList.remove('hidden');
}
function closeInvoiceDetail(){
 $('invoiceDetailDialog')?.classList.add('hidden');
 const back=invoiceReturn;invoiceReturn=null;if(!back)return;
 window.scrollTo({top:back.y,behavior:'auto'});
 const row=back.opener&&back.opener.isConnected?back.opener.closest('.history-row'):null;
 if(row){row.classList.add('history-row-focus');setTimeout(()=>row.classList.remove('history-row-focus'),1600);back.opener.focus({preventScroll:true})}
}
function annulSale(saleId){
 const sale=getSales().find(x=>String(x.id)===String(saleId));
 if(!sale){alert('No se encontró la venta.');return}
 // Solo bloquea si hay un abono ligado a ESTA venta, o si la venta era fiada y al quitarla
 // los abonos generales del cliente quedarían mayores que su deuda.
 const payments=getPayments();
 if(payments.some(p=>String(p.saleId||'')===String(sale.id))){
  alert('No se puede anular la venta #'+sale.folio+': tiene un abono registrado. Primero elimina ese abono en Caja diaria.');return;
 }
 const onCredit=paymentMethodOf(sale)==='pending'||sale.paymentStatus==='pending';
 if(onCredit){
  const sameClient=x=>String(x.clienteId||'')===String(sale.clienteId);
  const creditAfter=getSales().filter(x=>sameClient(x)&&String(x.id)!==String(sale.id)&&(paymentMethodOf(x)==='pending'||x.paymentStatus==='pending')).reduce((a,x)=>a+saleTotal(x),0);
  const paidGeneral=payments.filter(p=>sameClient(p)).reduce((a,p)=>a+Number(p.amount||0),0);
  if(paidGeneral>creditAfter){alert('No se puede anular la venta #'+sale.folio+': el cliente ya abonó '+money(paidGeneral)+' a su deuda y sin esta venta los abonos superarían lo que debe. Revisa los abonos en Caja diaria.');return}
 }
 const products=getRawProducts();
 if((sale.items||[]).some(i=>!products.some(p=>String(p.id)===String(saleItemStockId(i))))){
  alert('No se puede anular: un producto de esta venta ya no está en Productos ('+(sale.items||[]).filter(i=>!products.some(p=>String(p.id)===String(saleItemStockId(i)))).map(i=>i.desc).join(', ')+'). Vuelve a crearlo para devolverle el stock.');return;
 }
 confirmDelete('Anular venta','¿Anular completamente la venta #'+sale.folio+' por '+money(saleTotal(sale))+'? Se devolverá el stock y se descontará de caja.',()=>{
  const previousProducts=readArray('zipperProductos');
  const currentSales=getSales();
  if(!currentSales.some(x=>String(x.id)===String(sale.id))){alert('La venta ya no existe.');return}
  (sale.items||[]).forEach(i=>{const p=products.find(x=>String(x.id)===String(saleItemStockId(i)));p.stock=Number(p.stock||0)+Number(i.qty||0)});
  if(!writeArray('zipperProductos',products))return;
  if(!writeArray('zipperComprobantes',currentSales.filter(x=>String(x.id)!==String(sale.id)))){
   writeArray('zipperProductos',previousProducts);return;
  }
  // El cliente permanece visitado sin venta; la visita ya ocurrió.
  renderInventory();renderHistory();renderHome();
  $('visitedSales').innerHTML='';
  alert('Venta anulada. Stock y caja actualizados. Cliente visitado sin venta.');
 });
}
function annulCurrentCartSale(){if(!editingSaleId)return;annulSale(editingSaleId)}
// ===== Historial para facturar: filtros por día/semana, búsqueda y clientes atendidos =====
let historyQuick='week';
const HISTORY_DAYS=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
function plural(n,one,many){return n+' '+(n===1?one:many)}
function historyParse(value){const [y,m,d]=String(value||'').split('-').map(Number);return y?new Date(y,(m||1)-1,d||1,12):null}
function historyIso(date){return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0')}
function historyAddDays(value,days){const d=historyParse(value);d.setDate(d.getDate()+days);return historyIso(d)}
function historyWeekStart(value){const d=historyParse(value);const offset=(d.getDay()+6)%7;d.setDate(d.getDate()-offset);return historyIso(d)}
function historyNiceDate(value,withYear){const d=historyParse(value);if(!d)return value||'';return HISTORY_DAYS[d.getDay()]+' '+d.getDate()+' '+d.toLocaleDateString('es-CL',{month:'short'}).replace('.','')+(withYear?' '+d.getFullYear():'')}
function historyRangeLabel(from,to){
 if(!from&&!to)return 'Todo el historial';
 if(from&&from===to)return historyNiceDate(from,true);
 if(from&&to&&historyWeekStart(from)===from&&historyAddDays(from,6)===to)return 'Semana del '+historyNiceDate(from)+' al '+historyNiceDate(to);
 return (from?historyNiceDate(from):'Inicio')+' → '+(to?historyNiceDate(to,true):'Hoy');
}
function setHistoryQuick(kind){
 const today=localDate();let from='',to='';
 if(kind==='today'){from=to=today}
 else if(kind==='yesterday'){from=to=historyAddDays(today,-1)}
 else if(kind==='week'){from=historyWeekStart(today);to=historyAddDays(from,6)}
 else if(kind==='lastweek'){from=historyAddDays(historyWeekStart(today),-7);to=historyAddDays(from,6)}
 else if(kind==='month'){from=today.slice(0,8)+'01';const d=historyParse(from);d.setMonth(d.getMonth()+1);d.setDate(0);to=historyIso(d)}
 historyQuick=kind;$('historyFrom').value=from;$('historyTo').value=to;renderHistory();
}
function shiftHistoryRange(direction){
 const from=$('historyFrom').value,to=$('historyTo').value;
 if(!from||!to){setHistoryQuick('week');return}
 const days=Math.round((historyParse(to)-historyParse(from))/86400000)+1;
 $('historyFrom').value=historyAddDays(from,direction*days);$('historyTo').value=historyAddDays(to,direction*days);
 historyQuick='';renderHistory();
}
// "Hecho": factura ya hecha para ese cliente (independiente de 'Enviar factura'). Se guarda en cada venta.
function clientRowMade(e){return !!(e&&e.sales&&e.sales.length&&e.sales.every(s=>s.invoiceMade))}
function setClientInvoiceMade(e,on){const ids=new Set((e?.sales||[]).map(s=>String(s.id)));if(!ids.size)return false;const now=new Date().toISOString();const all=readArray('zipperComprobantes').map(s=>{if(!ids.has(String(s.id)))return s;const n={...s};if(on)n.invoiceMade=now;else delete n.invoiceMade;return n});return writeArray('zipperComprobantes',all)}
function invoiceMadeButton(e,i){return clientRowMade(e)?'<button class="secondary invoice-made-toggle" data-index="'+i+'" data-on="0" type="button">↩️ Desmarcar hecho</button>':'<button class="invoice-made-toggle invoice-made-btn" data-index="'+i+'" data-on="1" type="button">✅ Marcar como hecho</button>'}
function saleInvoiceState(s){return s.invoiceState||(clientById(s.clienteId)?.sendInvoice?'send':'normal')}
function invoiceBadge(state){return state==='send'?'<span class="badge badge-red">Enviar factura</span>':state==='done'?'<span class="badge badge-green">Factura enviada</span>':''}
function historyMatches(s,text){
 if(!text)return true;
 const c=clientById(s.clienteId);
 return [s.cliente,s.folio,c?.rut,c?.razonSocial,c?.name,s.ruta].some(v=>String(v??'').toLowerCase().includes(text));
}
function historySalesInRange(){
 const from=$('historyFrom').value,to=$('historyTo').value,text=String($('historySearch')?.value||'').trim().toLowerCase(),invoiceOnly=!!$('historyInvoiceOnly')?.checked;
 return ownSales().filter(s=>(!from||saleDate(s)>=from)&&(!to||saleDate(s)<=to)&&historyMatches(s,text)&&(!invoiceOnly||saleInvoiceState(s)==='send'));
}
function historyVisitsInRange(){
 const from=$('historyFrom').value,to=$('historyTo').value,visits=[];
 Object.keys(localStorage).filter(k=>k.startsWith('zipperVisitados-')).forEach(k=>{
  const date=k.slice('zipperVisitados-'.length);
  if((from&&date<from)||(to&&date>to))return;
  readArray(k).forEach(id=>visits.push({clientId:String(id),date}));
 });
 return visits;
}
function attendedClients(){
 const text=String($('historySearch')?.value||'').trim().toLowerCase(),invoiceOnly=!!$('historyInvoiceOnly')?.checked,map=new Map();
 const entry=(key,name,clientId)=>{if(!map.has(key))map.set(key,{key,name,clientId,client:clientById(clientId),sales:[],dates:new Set(),visitedOnly:new Set()});return map.get(key)};
 historySalesInRange().forEach(s=>{const e=entry(String(s.clienteId||s.cliente||'sin-cliente'),s.cliente||'Sin cliente',s.clienteId);e.sales.push(s);e.dates.add(saleDate(s))});
 if(!invoiceOnly)historyVisitsInRange().forEach(v=>{
  const c=clientById(v.clientId);if(!c)return;
  if(text&&![c.name,c.rut,c.razonSocial].some(x=>String(x??'').toLowerCase().includes(text)))return;
  const e=entry(String(c.id),c.name,c.id);if(!e.dates.has(v.date))e.visitedOnly.add(v.date);
 });
 return [...map.values()].map(e=>({...e,total:e.sales.reduce((a,s)=>a+saleTotal(s),0),pending:e.sales.filter(s=>saleInvoiceState(s)==='send').length,done:e.sales.filter(s=>saleInvoiceState(s)==='done').length})).sort((a,b)=>(clientRowMade(a)-clientRowMade(b))||b.total-a.total||a.name.localeCompare(b.name));
}
function renderHistorySummary(){
 const box=$('historySummary');if(!box)return;
 const sales=historySalesInRange(),clients=attendedClients(),total=sales.reduce((a,s)=>a+saleTotal(s),0),net=Math.round(total/1.19),toInvoice=sales.filter(s=>saleInvoiceState(s)==='send'&&!s.invoiceMade);
 $('historyRangeLabel').textContent=historyRangeLabel($('historyFrom').value,$('historyTo').value);
 document.querySelectorAll('#historyQuick button').forEach(b=>b.classList.toggle('active',b.dataset.quick===historyQuick));
 box.innerHTML='<div class="summary-tile tile-blue"><strong>'+sales.length+'</strong><span>Ventas</span></div><div class="summary-tile tile-violet"><strong>'+clients.length+'</strong><span>Clientes atendidos</span></div><div class="summary-tile tile-green"><strong>'+money(total)+'</strong><span>Total con IVA</span></div><div class="summary-tile tile-amber"><strong>'+money(net)+'</strong><span>Neto ref. · IVA '+money(total-net)+'</span></div><div class="summary-tile tile-red"><strong>'+toInvoice.length+'</strong><span>Facturas por enviar · '+money(toInvoice.reduce((a,s)=>a+saleTotal(s),0))+'</span></div>';
}
function bindHistoryReprint(){
 document.querySelectorAll('.sale-made-toggle').forEach(b=>b.onclick=()=>toggleSaleMade(b.dataset.saleId,b.dataset.on==='1'));
 document.querySelectorAll('.invoice-detail').forEach(b=>b.onclick=()=>openInvoiceDetail(b.dataset.saleId));
 document.querySelectorAll('.history-reprint').forEach(b=>b.onclick=()=>{const sale=getSales().find(x=>String(x.id)===String(b.dataset.saleId));if(!sale){alert('No se encontró esta venta.');return}renderPrint(sale);openReceiptPreview()});
}
function saleMadeLabel(s){try{const d=new Date(s.invoiceMade);return d.toLocaleDateString('es-CL',{day:'2-digit',month:'2-digit'})+' '+d.toLocaleTimeString('es-CL',{hour:'2-digit',minute:'2-digit'})}catch(_){return ''}}
function historySaleRow(s){
 const state=saleInvoiceState(s),made=!!s.invoiceMade;
 return '<article class="history-row'+(made?' sale-made':'')+'" data-sale-row="'+esc(s.id)+'"><div><strong>#'+esc(s.folio)+' · '+esc(s.cliente)+' '+(made?'<span class="badge badge-green">✔ Factura hecha '+esc(saleMadeLabel(s))+'</span>':invoiceBadge(state))+'</strong><span>'+esc(s.ruta||'Sin ruta')+' · '+plural((s.items||[]).length,'línea','líneas')+' · '+esc(paymentLabel(s))+'</span></div><div class="actions-small"><strong>'+money(saleTotal(s))+'</strong><button class="secondary history-reprint" data-sale-id="'+esc(s.id)+'" type="button">🧾 Ver ticket</button><button class="secondary invoice-detail" data-sale-id="'+esc(s.id)+'" type="button">📄 Datos para facturar</button>'+(made?'<button class="secondary sale-made-toggle" data-sale-id="'+esc(s.id)+'" data-on="0" type="button">↩️ Desmarcar hecho</button>':'<button class="invoice-made-btn sale-made-toggle" data-sale-id="'+esc(s.id)+'" data-on="1" type="button">✅ Hecho</button>')+'</div></article>';
}
// Marca/desmarca UNA venta como factura hecha y la actualiza en su mismo lugar (no cambia el orden).
function toggleSaleMade(id,on){const all=readArray('zipperComprobantes');const i=all.findIndex(x=>String(x.id)===String(id));if(i<0)return;const n={...all[i]};if(on)n.invoiceMade=new Date().toISOString();else delete n.invoiceMade;all[i]=n;if(!writeArray('zipperComprobantes',all))return;const row=document.querySelector('[data-sale-row="'+CSS.escape(String(id))+'"]');if(row){const sale=getSales().find(x=>String(x.id)===String(id))||n;row.outerHTML=historySaleRow(sale);bindHistoryReprint()}try{renderHistorySummary()}catch(_){}}
function renderHistory(){
 renderHistorySummary();
 const from=$('historyFrom').value,to=$('historyTo').value,out=$('historyOutput');
 if(historyType==='sales'){
  const rows=historySalesInRange().sort((a,b)=>saleDate(b).localeCompare(saleDate(a))||Number(b.folio||0)-Number(a.folio||0));
  const groups=new Map();rows.forEach(s=>{const d=saleDate(s);if(!groups.has(d))groups.set(d,[]);groups.get(d).push(s)});
  out.innerHTML=rows.length?[...groups].map(([date,list])=>'<div class="history-day"><div class="history-day-head"><strong>📅 '+esc(historyNiceDate(date,true))+'</strong><span>'+plural(list.length,'venta','ventas')+' · '+plural(new Set(list.map(s=>s.clienteId||s.cliente)).size,'cliente','clientes')+' · '+money(list.reduce((a,s)=>a+saleTotal(s),0))+'</span></div>'+list.map(historySaleRow).join('')+'</div>').join(''):'<p class="muted empty-state">🔍 No hay ventas en este período.</p>';
  bindHistoryReprint();
 }else if(historyType==='clients'){
  const rows=attendedClients(),remIds=remedyProductIds();
  const withSales=rows.filter(e=>e.sales.length),madeN=withSales.filter(clientRowMade).length;
  out.innerHTML=rows.length?'<div class="actions history-tools"><button id="historyCopyClients" class="secondary" type="button">📋 Copiar lista para facturar</button></div><p class="invoice-made-count">✅ Hechos: <b>'+madeN+'</b> de '+withSales.length+' clientes'+(madeN&&madeN<withSales.length?' · faltan '+(withSales.length-madeN):madeN&&madeN===withSales.length?' · ¡todos listos!':'')+'</p>'+rows.map((e,i)=>{
   const c=e.client,dates=[...e.dates].sort().map(d=>historyNiceDate(d)),visits=[...e.visitedOnly].sort().map(d=>historyNiceDate(d));
   const made=clientRowMade(e);
   return '<article class="history-row client-attended'+(e.pending&&!made?' needs-invoice':'')+(made?' invoice-made':'')+'"><div><strong>'+esc(e.name)+' '+(made?'<span class="badge badge-green">✔ Hecho</span> ':'')+(e.pending&&!made?'<span class="badge badge-red">Enviar factura'+(e.pending>1?' ('+e.pending+')':'')+'</span>':e.done&&e.done===e.sales.length?'<span class="badge badge-green">Factura enviada</span>':'')+(e.sales.length?'':'<span class="badge badge-gray">Visitado sin venta</span>')+'</strong><span>RUT: '+esc(c?.rut||'Sin RUT')+(c?.razonSocial?' · '+esc(c.razonSocial):'')+'</span><span>'+(dates.length?'🛒 '+esc(dates.join(', ')):'')+(visits.length?(dates.length?' · ':'')+'👣 Visitado: '+esc(visits.join(', ')):'')+'</span></div><div class="actions-small">'+(e.sales.length?'<strong>'+money(e.total)+'</strong><span class="muted">'+plural(e.sales.length,'venta','ventas')+' · Neto a facturar '+money(Math.round(e.sales.reduce((a,s)=>a+invoiceSaleTotal(s,remIds),0)/1.19))+'</span>':'<span class="muted">Sin venta en este período</span>')+(e.sales.length?'<button class="secondary client-invoice" data-index="'+i+'" type="button">📄 Resumen para facturar</button><button class="secondary client-sales" data-index="'+i+'" type="button">Ver ventas</button>'+invoiceMadeButton(e,i):'')+'</div></article>';
  }).join(''):'<p class="muted empty-state">👥 No se atendieron clientes en este período.</p>';
  document.querySelectorAll('.client-invoice').forEach(b=>b.onclick=()=>openClientInvoiceSummary(rows[Number(b.dataset.index)]));
  document.querySelectorAll('.client-sales').forEach(b=>b.onclick=()=>{const e=rows[Number(b.dataset.index)];$('historySearch').value=e.client?.rut||e.name;setHistoryType('sales')});
  const copy=$('historyCopyClients');if(copy)copy.onclick=()=>copyAttendedClients(rows);
  document.querySelectorAll('#historyOutput .invoice-made-toggle').forEach(b=>b.onclick=()=>{const e=rows[Number(b.dataset.index)];if(e&&setClientInvoiceMade(e,b.dataset.on==='1')){renderHistory();try{window.zipperFacturacion&&zipperFacturacion.render()}catch(_){}}});
 }else if(historyType==='pending'){
  const rows=getSales().filter(s=>s.paymentStatus==='pending'||s.paymentMethod==='pending').filter(s=>(!from||saleDate(s)>=from)&&(!to||saleDate(s)<=to)&&historyMatches(s,String($('historySearch')?.value||'').trim().toLowerCase())).sort((a,b)=>saleDate(a).localeCompare(saleDate(b)));
  const total=debtClients().reduce((a,s)=>a+s.debt,0);
  out.innerHTML=rows.length?'<div class="pending-total">Total pendiente: <strong>'+money(total)+'</strong></div>'+rows.map(s=>'<article class="history-row pending-row"><div><strong>'+esc(s.cliente)+'</strong><span>Venta #'+esc(s.folio)+' · '+esc(historyNiceDate(saleDate(s),true))+'</span></div><div class="actions-small"><strong>'+money(clientDebt(s.clienteId))+'</strong><button class="secondary history-reprint" data-sale-id="'+esc(s.id)+'" type="button">🧾 Ver ticket</button><button class="primary mark-paid" data-id="'+esc(s.id)+'" type="button">✅ Marcar pagado</button></div></article>').join(''):'<p class="muted empty-state">🎉 No hay pagos pendientes.</p>';
  document.querySelectorAll('.mark-paid').forEach(b=>b.onclick=()=>markPendingPaid(b.dataset.id));
  bindHistoryReprint();
 }else{
  const sums={};
  historySalesInRange().forEach(s=>(s.items||[]).forEach(i=>{const k=i.desc||'Producto';if(!sums[k])sums[k]={qty:0,total:0,profit:0};sums[k].qty+=Number(i.qty||0);sums[k].total+=Number(i.qty||0)*Number(i.price||0);sums[k].profit+=Number(i.qty||0)*(Number(i.price||0)-Number(i.purchasePrice||0))}));
  const rows=Object.entries(sums).sort((a,b)=>b[1].qty-a[1].qty);
  out.innerHTML=rows.length?rows.map(x=>'<article class="history-row"><div><strong>'+esc(x[0])+'</strong><span>'+x[1].qty+' unidades · Ganancia '+money(x[1].profit)+'</span></div><strong>'+money(x[1].total)+'</strong></article>').join(''):'<p class="muted empty-state">📦 No hay movimientos de productos.</p>';
 }
}
function setHistoryType(type){historyType=type;document.querySelectorAll('#historyType button').forEach(x=>x.classList.toggle('active',x.dataset.history===type));renderHistory()}
function openClientInvoiceSummary(e){
 if(!e||!e.sales.length)return;
 const c=e.client,rut=c?.rut||'Sin RUT',business=c?.razonSocial||'Sin razón social registrada',period=historyRangeLabel($('historyFrom').value,$('historyTo').value),tickets=e.sales.map(s=>'#'+s.folio+' ('+historyNiceDate(saleDate(s))+')').join(', ');
 renderInvoiceBody('Resumen para facturar','<p><strong>'+esc(e.name)+'</strong></p><p>RUT: <strong>'+esc(rut)+'</strong></p><p>Razón social: '+esc(business)+'</p><p>Período: '+esc(period)+'</p><p>Tickets: '+esc(tickets)+'</p>',{rut,business,ref:'Período: '+period+' · Tickets: '+tickets},e.sales.flatMap(s=>s.items||[]));
 showInvoiceDetail();
}
function copyAttendedClients(rows){
 const ids=remedyProductIds(),fact=e=>e.sales.reduce((a,s)=>a+invoiceSaleTotal(s,ids),0),part=(e,k)=>e.sales.reduce((a,s)=>a+itemsTotal(splitInvoiceItems(s.items,ids)[k]),0);
 const text='Clientes atendidos · '+historyRangeLabel($('historyFrom').value,$('historyTo').value)+' (montos a facturar, sin remedios)\n\n'+rows.filter(e=>e.sales.length).map(e=>'• '+e.name+' · RUT '+(e.client?.rut||'sin RUT')+(e.client?.razonSocial?' · '+e.client.razonSocial:'')+'\n  '+plural(e.sales.length,'venta','ventas')+' · Factura normal '+money(part(e,'afecta'))+(part(e,'exenta')?' · Factura exenta (tabacos) '+money(part(e,'exenta')):'')+(e.pending?' · ENVIAR FACTURA':'')).join('\n');
 const done=()=>alert('Lista copiada. Puedes pegarla en WhatsApp, correo o el sistema de facturación.');
 if(navigator.clipboard?.writeText)navigator.clipboard.writeText(text).then(done).catch(()=>prompt('Copia la lista:',text));else prompt('Copia la lista:',text);
}
function initHistoryFilters(){
 document.querySelectorAll('#historyQuick button').forEach(b=>b.onclick=()=>setHistoryQuick(b.dataset.quick));
 if($('historyPrev'))$('historyPrev').onclick=()=>shiftHistoryRange(-1);
 if($('historyNext'))$('historyNext').onclick=()=>shiftHistoryRange(1);
 if($('historySearch'))$('historySearch').oninput=renderHistory;
 if($('historyInvoiceOnly'))$('historyInvoiceOnly').onchange=renderHistory;
 $('historyFrom').addEventListener('change',()=>{historyQuick=''});
 $('historyTo').addEventListener('change',()=>{historyQuick=''});
 if(!$('historyFrom').value&&!$('historyTo').value){const from=historyWeekStart(localDate());$('historyFrom').value=from;$('historyTo').value=historyAddDays(from,6)}
}

let preparedReceipt=null;
// Clientes con datos importantes incompletos (RUT, teléfono, dirección, comuna): aviso rojo en Inicio.
// Al tocarlo se abre la ficha del cliente; cuando se completan los datos el aviso desaparece solo.
function missingClientData(c){const f=[];if(!String(c?.rut||'').trim())f.push('RUT');if(String(c?.phone||'').replace(/\D/g,'').length<8)f.push('teléfono');if(!String(c?.address||'').trim())f.push('dirección');if(!String(c?.comuna||'').trim())f.push('comuna');return f}
function missingDataBadge(c){const f=missingClientData(c);return f.length?'<button type="button" class="missing-data" data-id="'+esc(c.id)+'">⚠️ Faltan datos: '+esc(f.join(', '))+' · tocar para completar</button>':''}
document.addEventListener('click',e=>{const b=e.target.closest('.missing-data');if(!b)return;e.preventDefault();showView('clients');setTimeout(()=>editClient(b.dataset.id),60)});
// Dirección tocable: abre Google Maps con la dirección del cliente (y su comuna).
function phoneLink(c,fallback){let d=String(c?.phone||'').replace(/\D/g,'');if(d.length===8)d='569'+d;if(d.length===9&&d.startsWith('9'))d='56'+d;const raw=String(c?.phone||'').trim();if(!/^569\d{8}$/.test(d))return esc(raw||fallback||'');return '<a class="wa-link" href="https://wa.me/'+d+'" target="_blank" rel="noopener">📱 +56 9 '+d.slice(3,7)+' '+d.slice(7)+'</a>'}
function mapLink(c,fallback){return mapLinkBase(c,fallback)+clientHoursHtml(c)}
// Horario del local (abre, cierra y si cierra a almorzar). Muestra "🔴 cerrado ahora" fuera de horario.
function clientHoursHtml(c){
 const ok=v=>/^\d{2}:\d{2}$/.test(String(v||''))?String(v):'';
 const o=ok(c?.openTime),cl=ok(c?.closeTime),lf=ok(c?.lunchFrom),lt=ok(c?.lunchTo),lunch=!!(c?.lunchClose&&lf&&lt);
 if(!o&&!cl&&!lunch)return '';
 if(!document.getElementById('clientHoursCss')){const st=document.createElement('style');st.id='clientHoursCss';st.textContent='.client-hours{display:block;font-size:12.5px;color:#475569;margin-top:2px}.client-hours.closed{color:#b91c1c;font-weight:700}';document.head.appendChild(st)}
 const n=new Date(),hm=String(n.getHours()).padStart(2,'0')+':'+String(n.getMinutes()).padStart(2,'0');
 let open=true;
 if(o&&cl)open=cl>o?(hm>=o&&hm<cl):(hm>=o||hm<cl);else if(o)open=hm>=o;else if(cl)open=hm<cl;
 if(lunch&&hm>=lf&&hm<lt)open=false;
 let t='🕘 '+(o?'Abre '+o:'')+(o&&cl?' · ':'')+(cl?'Cierra '+cl:'');
 t+=lunch?' · Almuerzo '+lf+'–'+lt:(c?.lunchClose===false?' · No cierra a almorzar':'');
 return '<span class="client-hours'+(open?'':' closed')+'">'+t+(open?'':' · 🔴 cerrado ahora')+'</span>';
}
function hoursFormRead(p){const v=id=>($(p+id)?.value||'').trim(),lc=!!$(p+'LunchClose')?.checked;return {openTime:v('OpenTime'),closeTime:v('CloseTime'),lunchClose:lc,lunchFrom:lc?v('LunchFrom'):'',lunchTo:lc?v('LunchTo'):''}}
function hoursFormFill(p,c){if(!$(p+'OpenTime'))return;$(p+'OpenTime').value=c?.openTime||'';$(p+'CloseTime').value=c?.closeTime||'';$(p+'LunchClose').checked=!!c?.lunchClose;$(p+'LunchFrom').value=c?.lunchFrom||'';$(p+'LunchTo').value=c?.lunchTo||'';$(p+'LunchBox').classList.toggle('hidden',!c?.lunchClose);$(p+'LunchClose').onchange=()=>$(p+'LunchBox').classList.toggle('hidden',!$(p+'LunchClose').checked)}
function mapLinkBase(c,fallback){const a=String(c?.address||'').trim();if(!a)return esc(fallback||'');const q=encodeURIComponent([a,c?.comuna,'Chile'].filter(Boolean).join(', '));return '<a class="map-link" href="https://www.google.com/maps/search/?api=1&query='+q+'" target="_blank" rel="noopener">📍 '+esc(a)+'</a>'}
// Saldo pendiente ANTERIOR del cliente (sin contar esta misma venta si quedó pendiente), para cobrar todo junto.
function previousDebtForSale(s){try{if(!s||!s.clienteId||typeof clientDebt!=='function')return 0;let d=Number(clientDebt(s.clienteId))||0;const saved=getSales().some(x=>String(x.id)===String(s.id));if(saved&&(paymentMethodOf(s)==='pending'||s.paymentStatus==='pending'))d-=saleTotal(s);return Math.max(0,Math.round(d))}catch(_){return 0}}
// Línea de control del ticket: si la impresora bota un pedazo, los productos impresos no calzan con este número.
function ticketControlText(s){const n=(s?.items||[]).length;return n+(n===1?' producto':' productos')}
function renderPrint(s){preparedReceipt=s;$('printArea').innerHTML='<div class="receipt"><h2>DISTRIBUIDORA ZIPPER</h2><div>Comprobante #'+esc(s.folio)+' · '+esc(s.fecha)+'</div><div style="margin:6px 0"><strong>'+esc(s.cliente)+'</strong></div>'+(s.items||[]).map(i=>'<div class="line ticket-product-line"><span class="ticket-product">'+esc(i.desc)+(i.promotion?' · OFERTA':'')+'</span><span class="ticket-calculation">'+esc(i.qty)+' × '+money(i.price)+' = <strong>'+money(Math.round(Number(i.qty)*Number(i.price)))+'</strong></span></div>').join('')+'<div class="ticket-control">'+esc(ticketControlText(s))+'</div><div class="total"><span>TOTAL</span><strong>'+money(saleTotal(s))+'</strong></div>'+(()=>{const d=previousDebtForSale(s);return d>0?'<div class="total ticket-debt"><span>SALDO PENDIENTE</span><strong>'+money(d)+'</strong></div><div class="total ticket-grand"><span>TOTAL A PAGAR</span><strong>'+money(saleTotal(s)+d)+'</strong></div>':''})()+'</div>'}
function receiptFormat(){return '80'}
function applyReceiptFormat(){const f='80';$('receiptFormat').value=f;localStorage.setItem('zipperPrintFormat',f);const width=f==='58'?'48mm':f==='80'?'72mm':'190mm';const receipt=$('printArea').querySelector('.receipt');if(receipt)receipt.style.width=width;$('receiptPreview').innerHTML=$('printArea').innerHTML;const preview=$('receiptPreview').querySelector('.receipt');if(preview){preview.style.maxWidth='100%';preview.style.margin='0 auto'}let style=$('receiptPageStyle');if(!style){style=document.createElement('style');style.id='receiptPageStyle';document.head.appendChild(style)}const chars=f==='58'?16:28;const lines=(preparedReceipt?.items||[]).reduce((sum,i)=>sum+Math.ceil((String(i.desc||'')+(i.promotion?' · OFERTA':'')).length/chars)+1,0);let height=Math.max(65,50+lines*5);if(f!=='letter'&&receipt){const measure=document.createElement('div');measure.className='print-area';measure.style.cssText='position:fixed;left:-10000px;top:0;visibility:hidden;display:block;pointer-events:none';const copy=receipt.cloneNode(true);copy.style.cssText='width:'+width+';max-width:none;margin:0;font-size:11px;overflow-wrap:anywhere';measure.appendChild(copy);document.body.appendChild(measure);try{const actual=copy.getBoundingClientRect().height;if(actual>0)height=Math.max(65,Math.ceil(actual*25.4/96)+10)}finally{measure.remove()}}style.textContent='@media print{@page{size:'+(f==='letter'?'letter':f+'mm '+height+'mm')+';margin:3mm}.print-area .receipt{width:'+width+';max-width:100%;margin:0;font-size:11px;overflow-wrap:anywhere}.receipt .line{gap:6px}.receipt .line strong{white-space:nowrap;flex:none}}';$('receiptFormatNote').textContent=f==='letter'?'Papel carta. Selecciona también carta en el diálogo de impresión.':'Rollo de '+f+' mm. En el diálogo de Android, selecciona el servicio de impresión y el mismo ancho de papel. Desactiva encabezados y pies del navegador si aparecen.'}
// El ticket se arma apenas se abre la vista previa: así, al tocar Imprimir, se comparte al instante a Fun Print.
// Si se arma recién al tocar, a veces el teléfono vence el permiso de compartir y caía a la impresión normal (hoja carta).
let receiptFileFor=null,receiptFilePromise=null;
function prepareReceiptFile(){if(!preparedReceipt)return null;if(receiptFileFor===preparedReceipt&&receiptFilePromise)return receiptFilePromise;receiptFileFor=preparedReceipt;
 // Se envía el PDF de texto (el que funcionaba bien hasta el 20-11): sale nítido en la térmica y se arma al instante.
 // (La versión del ticket como imagen se retiró: salía más difusa y demoraba el envío.)
 receiptFilePromise=createReceiptPdfFile();
 receiptFilePromise.catch(()=>{receiptFilePromise=null;receiptFileFor=null});return receiptFilePromise}
function openReceiptPreview(){if(!preparedReceipt)return;try{$('receiptFormat').value=receiptFormat();applyReceiptFormat()}catch(e){console.warn('Formato del ticket',e)}$('receiptPrintModal').classList.remove('hidden');
 // Primero se muestra la ventana; el archivo para la impresora se arma justo después (en teléfonos lentos se demoraba en abrir).
 const sale=preparedReceipt;setTimeout(()=>{if(preparedReceipt!==sale)return;try{if(typeof File!=='undefined'&&navigator.share){prepareReceiptFile();setTimeout(()=>{try{prepareReceiptImages()}catch(_){}},80)}}catch(e){console.warn('No se pudo preparar el archivo del ticket',e)}},30)}
function closeReceiptPreview(){$('receiptPrintModal').classList.add('hidden')}
async function createReceiptPdfFile(){
 if(!preparedReceipt){alert('Primero selecciona un comprobante.');return}
 {
  const sale=preparedReceipt, pt=72/25.4, width=58, pageW=width*pt, margin=3*pt, usable=pageW-2*margin;
  // Anchos reales de Helvetica-Bold (1/1000 em) para que ninguna línea se salga del papel.
  const HB=[278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
  const clean=t=>String(t??'').replace(/[×]/g,'x').replace(/[·•]/g,'-').normalize('NFKD').replace(/[̀-ͯ]/g,'').replace(/[^\x20-\x7e]/g,'-');
  const esc=t=>t.replace(/([\\()])/g,'\\$1');
  const textWidth=(t,size)=>[...t].reduce((sum,ch)=>sum+(HB[ch.charCodeAt(0)-32]||556),0)/1000*size*1.03;
  const rows=[];
  const fit=(text,max,min)=>{let size=max;while(size>min&&textWidth(text,size)>usable)size-=.5;return size};
  const wrap=(value,size,align='left')=>{
   const words=clean(value).split(/\s+/).filter(Boolean);let line='';
   const push=t=>rows.push({text:t,size,align});
   for(const word of words){
    const next=line?line+' '+word:word;
    if(textWidth(next,size)<=usable){line=next;continue}
    if(line)push(line);
    line=word;
    while(textWidth(line,size)>usable){let cut=line.length;while(cut>1&&textWidth(line.slice(0,cut),size)>usable)cut--;push(line.slice(0,cut));line=line.slice(cut)}
   }
   if(line)push(line);
  };
  const title='DISTRIBUIDORA ZIPPER';
  rows.push({text:title,size:fit(title,15,9),align:'center'});
  wrap('Comprobante #'+sale.folio+' - '+sale.fecha,11);
  wrap(sale.cliente,12);
  rows.push({rule:'solid'});
  (sale.items||[]).forEach(item=>{
   wrap(item.desc+(item.promotion?' - OFERTA':''),12);
   const calc=clean(item.qty+' x '+money(item.price)+' = '+money(Math.round(Number(item.qty)*Number(item.price))));
   rows.push({text:calc,size:fit(calc,12,8),align:'right'});
   rows.push({rule:'dotted'});
  });
  const ctrl=clean(ticketControlText(sale));rows.push({text:ctrl,size:fit(ctrl,11,8),align:'center'});
  const totalText=clean(money(saleTotal(sale)));
  rows.push({total:true,label:'TOTAL',text:totalText,size:fit('TOTAL  '+totalText,14,9)});
  // Saldo pendiente anterior del cliente y total a cobrar (destacado en negro).
  const prevDebt=previousDebtForSale(sale);
  if(prevDebt>0){
   const dText=clean(money(prevDebt)),gText=clean(money(saleTotal(sale)+prevDebt));
   rows.push({rule:'solid'});
   rows.push({total:true,label:'SALDO PENDIENTE',text:dText,size:fit('SALDO PENDIENTE  '+dText,12,8)});
   rows.push({total:true,highlight:true,label:'TOTAL A PAGAR',text:gText,size:fit('TOTAL A PAGAR  '+gText,14,9)});
  }
  const lineH=r=>r.rule?4.5:r.size*1.32;
  // Tickets largos: Fun Print rasteriza en tramos una página muy alta y a veces monta un tramo sobre otro
  // (líneas encimadas). Por eso el ticket se divide en páginas de ~140 mm, cortando solo entre productos.
  const maxH=140*pt-2*margin,pages=[];let cur=[],curH=0,block=[],blockH=0;
  const flush=()=>{if(!block.length)return;if(cur.length&&curH+blockH>maxH){pages.push(cur);cur=[];curH=0}cur.push(...block);curH+=blockH;block=[];blockH=0};
  for(const r of rows){block.push(r);blockH+=lineH(r);if(r.rule)flush()}
  flush();if(cur.length)pages.push(cur);
  const pageStreams=pages.map(pageRows=>{
   const pageH=margin+pageRows.reduce((sum,r)=>sum+lineH(r),0)+margin;
   let y=margin, commands=['0.35 w'];
   const draw=(t,size,x)=>commands.push('BT /F2 '+size.toFixed(2)+' Tf 2 Tr 1 0 0 1 '+x.toFixed(2)+' '+(pageH-y-size).toFixed(2)+' Tm ('+esc(t)+') Tj ET');
   for(const row of pageRows){
    if(row.rule){
     const yy=(pageH-y-2.2).toFixed(2);
     commands.push((row.rule==='dotted'?'0.7 w [1 1.8] 0 d ':'0.9 w [] 0 d ')+margin.toFixed(2)+' '+yy+' m '+(margin+usable).toFixed(2)+' '+yy+' l S [] 0 d 0.35 w');
    }else if(row.total){
     if(row.highlight)commands.push('0 g 0 G '+(margin-1.5).toFixed(2)+' '+(pageH-y-lineH(row)).toFixed(2)+' '+(usable+3).toFixed(2)+' '+(lineH(row)+1).toFixed(2)+' re f 1 g 1 G');
     draw(row.label,row.size,margin);
     draw(row.text,row.size,margin+usable-textWidth(row.text,row.size));
     if(row.highlight)commands.push('0 g 0 G');
    }else{
     const w=textWidth(row.text,row.size);
     const x=row.align==='right'?margin+usable-w:row.align==='center'?margin+(usable-w)/2:margin;
     draw(row.text,row.size,Math.max(margin,x));
    }
    y+=lineH(row);
   }
   return {pageH,stream:commands.join('\n')+'\n'};
  });
  // Objetos: 1 catálogo, 2 páginas, 3 y 4 fuentes, y luego página + contenido por cada tramo.
  const objects=[
   '<< /Type /Catalog /Pages 2 0 R >>',
   '<< /Type /Pages /Kids ['+pageStreams.map((_,i)=>(5+i*2)+' 0 R').join(' ')+'] /Count '+pageStreams.length+' >>',
   '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
   '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'
  ];
  pageStreams.forEach((pg,i)=>{
   objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pageW.toFixed(2)+' '+pg.pageH.toFixed(2)+'] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents '+(6+i*2)+' 0 R >>');
   objects.push('<< /Length '+pg.stream.length+' >>\nstream\n'+pg.stream+'endstream');
  });
  let pdf='%PDF-1.4\n', offsets=[0];
  for(let i=0;i<objects.length;i++){offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+objects[i]+'\nendobj\n'}
  const xref=pdf.length;pdf+='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n';
  for(let i=1;i<offsets.length;i++)pdf+=String(offsets[i]).padStart(10,'0')+' 00000 n \n';
  pdf+='trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
  const bytes=new Uint8Array(pdf.length);for(let i=0;i<pdf.length;i++)bytes[i]=pdf.charCodeAt(i)&255;
  return new File([bytes],'Zipper-ticket-'+String(sale.folio||'venta').replace(/[^a-zA-Z0-9_-]/g,'')+'.pdf',{type:'application/pdf'});
 }
}
let receiptSharing=false;
// ===== Ticket como IMAGEN (para imprimir sin señal) =====
// Fun Print necesita internet para abrir los PDF; las imágenes las imprime directo. Mismo contenido y tamaño
// que el PDF (58 mm = 384 puntos de la impresora). Tickets largos se cortan en varias imágenes entre productos.
async function createReceiptImageFiles(){
 const sale=preparedReceipt;if(!sale)return [];
 const W=384,M=8,U=W-2*M,k=W/164.4;
 const cv=document.createElement('canvas'),ctx=cv.getContext('2d');
 const font=sz=>'bold '+Math.round(sz)+'px Arial, Helvetica, sans-serif';
 const tw=(t,sz)=>{ctx.font=font(sz);return ctx.measureText(t).width};
 const fit=(t,max,min)=>{let s=max*k;while(s>min*k&&tw(t,s)>U)s-=1;return s};
 const rows=[];
 const wrap=(value,size,align='left')=>{size*=k;const words=String(value??'').split(/\s+/).filter(Boolean);let line='';
  const push=t=>rows.push({text:t,size,align});
  for(const w of words){const next=line?line+' '+w:w;if(tw(next,size)<=U){line=next;continue}if(line)push(line);line=w;while(tw(line,size)>U&&line.length>1){let cut=line.length;while(cut>1&&tw(line.slice(0,cut),size)>U)cut--;push(line.slice(0,cut));line=line.slice(cut)}}
  if(line)push(line)};
 const title='DISTRIBUIDORA ZIPPER';rows.push({text:title,size:fit(title,15,9),align:'center'});
 wrap('Comprobante #'+sale.folio+' · '+sale.fecha,11);wrap(sale.cliente,12);rows.push({rule:'solid'});
 (sale.items||[]).forEach(item=>{wrap(item.desc+(item.promotion?' · OFERTA':''),12);const calc=item.qty+' × '+money(item.price)+' = '+money(Math.round(Number(item.qty)*Number(item.price)));rows.push({text:calc,size:fit(calc,12,8),align:'right'});rows.push({rule:'dotted'})});
 const ctrl=ticketControlText(sale);rows.push({text:ctrl,size:fit(ctrl,11,8),align:'center'});const totalText=money(saleTotal(sale));rows.push({total:true,label:'TOTAL',text:totalText,size:fit('TOTAL  '+totalText,14,9)});
 const prevDebt=previousDebtForSale(sale);
 if(prevDebt>0){const d=money(prevDebt),g=money(saleTotal(sale)+prevDebt);rows.push({rule:'solid'});rows.push({total:true,label:'SALDO PENDIENTE',text:d,size:fit('SALDO PENDIENTE  '+d,12,8)});rows.push({total:true,highlight:true,label:'TOTAL A PAGAR',text:g,size:fit('TOTAL A PAGAR  '+g,14,9)})}
 const lineH=r=>r.rule?12:Math.round(r.size*1.32);
 const maxH=1300,pages=[];let cur=[],curH=0,block=[],blockH=0;
 const flush=()=>{if(!block.length)return;if(cur.length&&curH+blockH>maxH){pages.push(cur);cur=[];curH=0}cur.push(...block);curH+=blockH;block=[];blockH=0};
 for(const r of rows){block.push(r);blockH+=lineH(r);if(r.rule)flush()}flush();if(cur.length)pages.push(cur);
 const files=[];
 for(let p=0;p<pages.length;p++){
  const pr=pages[p],H=M*2+pr.reduce((n,r)=>n+lineH(r),0);
  const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');
  g.fillStyle='#fff';g.fillRect(0,0,W,H);g.textBaseline='top';let y=M;
  for(const r of pr){
   if(r.rule){g.strokeStyle='#000';g.lineWidth=r.rule==='dotted'?2:3;g.setLineDash(r.rule==='dotted'?[3,5]:[]);g.beginPath();g.moveTo(M,y+6);g.lineTo(W-M,y+6);g.stroke();g.setLineDash([])}
   else{g.font=font(r.size);
    if(r.total){if(r.highlight){g.fillStyle='#000';g.fillRect(M-3,y-1,U+6,lineH(r)+2)}g.fillStyle=r.highlight?'#fff':'#000';g.textAlign='left';g.fillText(r.label,M,y+2);g.textAlign='right';g.fillText(r.text,W-M,y+2)}
    else{g.fillStyle='#000';g.textAlign=r.align==='right'?'right':r.align==='center'?'center':'left';g.fillText(r.text,r.align==='right'?W-M:r.align==='center'?W/2:M,y+2)}
    g.textAlign='left'}
   y+=lineH(r);
  }
  const blob=await new Promise(res=>c.toBlob(res,'image/jpeg',0.95));
  files.push(new File([blob],'Zipper-ticket-'+String(sale.folio||'venta').replace(/[^a-zA-Z0-9_-]/g,'')+(pages.length>1?'-parte'+(p+1):'')+'.jpg',{type:'image/jpeg'}));
 }
 return files;
}
let receiptImageFor=null,receiptImagePromise=null;
function prepareReceiptImages(){if(!preparedReceipt)return null;if(receiptImageFor===preparedReceipt&&receiptImagePromise)return receiptImagePromise;receiptImageFor=preparedReceipt;receiptImagePromise=createReceiptImageFiles();receiptImagePromise.catch(()=>{receiptImagePromise=null;receiptImageFor=null});return receiptImagePromise}
async function sendReceiptAsImage(){
 if(!preparedReceipt){alert('Primero selecciona un comprobante.');return}
 if(receiptSharing)return;
 try{
  const files=await prepareReceiptImages();if(!files||!files.length)throw new Error('sin ticket');
  receiptSharing=true;
  try{await navigator.share({files})}finally{receiptSharing=false}
  closeReceiptPreview();
 }catch(error){if(error?.name==='AbortError')return;console.warn('No se pudo compartir la imagen del ticket',error);receiptImagePromise=null;receiptImageFor=null;alert('No se pudo enviar la imagen. Vuelve a tocar "Sin señal: imprimir como imagen".')}
}
async function saveReceiptImages(){
 if(!preparedReceipt){alert('Primero selecciona un comprobante.');return}
 try{const files=await prepareReceiptImages();if(!files||!files.length)throw new Error('sin ticket');
  files.forEach((f,i)=>setTimeout(()=>{const url=URL.createObjectURL(f),a=document.createElement('a');a.href=url;a.download=f.name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(url);a.remove()},4000)},i*700));
  alert('Ticket guardado como foto en Descargas'+(files.length>1?' ('+files.length+' partes)':'')+'.\n\nAbre Fun Print → imprimir Foto/Imagen → elige "'+files[0].name+'".');
 }catch(e){receiptImagePromise=null;receiptImageFor=null;alert('No se pudo guardar la imagen del ticket.')}
}
async function sendReceiptToSystem(){
 if(!preparedReceipt){alert('Primero selecciona un comprobante.');return}
 // Un segundo toque mientras se abre Fun Print hacía fallar el envío: se ignora hasta que termine el primero.
 if(receiptSharing)return;
 if(typeof File!=='undefined'&&navigator.share){
  try{
   const file=await prepareReceiptFile();
   if(!file)throw new Error('sin ticket');
   receiptSharing=true;
   try{await navigator.share({files:[file]})}finally{receiptSharing=false}
   closeReceiptPreview();
   return;
  }catch(error){
   if(error?.name==='AbortError')return;
   console.warn('No se pudo compartir el ticket con Fun Print',error);
   // Ya no se manda a la impresión normal (salía hoja carta): se abre la vista previa con el ticket listo
   // para tocar "Imprimir" una vez más, sin tener que buscar al cliente en Visitados.
   receiptFilePromise=null;receiptFileFor=null;openReceiptPreview();
   alert('La impresora no alcanzó a abrirse. Toca "Imprimir" en la vista previa.');
   return;
  }
 }
 applyReceiptFormat();closeReceiptPreview();requestAnimationFrame(()=>window.print());
}
function addCategory(){const n=$('newCategory').value.trim();if(!n)return;const cs=getCategories();if(cs.some(x=>norm(x)===norm(n))){$('categoryStatus').textContent='Esa categoría ya existe.';return}const saved=readArray('zipperCategorias').filter(x=>String(x).trim());const removed=readArray('zipperCategoriasEliminadas').filter(x=>norm(x)!==norm(n));saved.push(n);writeArray('zipperCategorias',saved);writeArray('zipperCategoriasEliminadas',removed);$('newCategory').value='';$('categoryStatus').textContent='Categoría creada.';renderCategories()}
function renameCategory(oldName,next){if(!next||norm(next)===norm(oldName))return;const cs=getCategories();if(cs.some(x=>norm(x)===norm(next))){alert('Ya existe una categoría con ese nombre.');return}const saved=readArray('zipperCategorias').filter(x=>String(x).trim());const removed=readArray('zipperCategoriasEliminadas').filter(x=>norm(x)!==norm(next));const si=saved.findIndex(x=>norm(x)===norm(oldName));if(si>=0)saved[si]=next;else saved.push(next);if(!removed.some(x=>norm(x)===norm(oldName)))removed.push(oldName);const ps=getRawProducts();ps.forEach(p=>{if(norm(p.category)===norm(oldName))p.category=next});writeArray('zipperCategorias',saved);writeArray('zipperCategoriasEliminadas',removed);writeArray('zipperProductos',ps);renderCategories();renderInventory();renderCategoriesOptions();$('categoryStatus').textContent='Categoría modificada.'}
function editCategory(oldName){const n=prompt('Nuevo nombre para la categoría:',oldName);if(n!==null)renameCategory(oldName,n.trim())}
function deleteCategory(name){if(norm(name)==='otros'){alert('La categoría Otros no se puede eliminar porque funciona como respaldo.');return}const used=getRawProducts().some(p=>norm(p.category)===norm(name));confirmDelete('Borrar categoría','¿Estás seguro que quieres borrar la categoría "'+name+'"?'+(used?' Los productos que la usan pasarán a "Otros".':''),()=>{const saved=getCategories().filter(x=>norm(x)!==norm(name));const removed=readArray('zipperCategoriasEliminadas').filter(x=>norm(x)!==norm(name));removed.push(name);const ps=getRawProducts();ps.forEach(p=>{if(norm(p.category)===norm(name))p.category='Otros'});writeArray('zipperCategorias',saved);writeArray('zipperCategoriasEliminadas',removed);writeArray('zipperProductos',ps);renderCategories();renderInventory();renderCategoriesOptions();$('categoryStatus').textContent='Categoría eliminada.'})}
function renderCategories(){renderCategoriesOptions();const cs=getCategories();$('categoryList').innerHTML=cs.length?cs.map(c=>'<div class="category-admin-row"><input value="'+esc(c)+'" data-category-input="'+esc(c)+'"><div class="category-admin-actions"><button class="secondary edit-category" data-category="'+esc(c)+'" type="button">Modificar</button><button class="danger delete-category" data-category="'+esc(c)+'" type="button">Eliminar</button></div></div>').join(''):'<p class="muted">No hay categorías.</p>';document.querySelectorAll('.edit-category').forEach(b=>b.onclick=()=>{const n=document.querySelector('[data-category-input="'+CSS.escape(b.dataset.category)+'"]')?.value.trim();renameCategory(b.dataset.category,n||b.dataset.category)});document.querySelectorAll('.delete-category').forEach(b=>b.onclick=()=>deleteCategory(b.dataset.category))}


// Bloqueo definitivo de navegación cuando Clientes tiene datos inválidos.
function guardClientNavigation(e){
  const tab=e.target.closest&&e.target.closest('.tab');
  if(!tab)return;
  const map={homeTab:'home',cashTab:'cash',productsTab:'products',clientsTab:'clients',historyTab:'history'};
  const v=map[tab.id];
  if(v&&v!=='clients'&&$('clientsView')&&!$('clientsView').classList.contains('hidden')){
    normalizeClientFields();
    if(!validateClientField(true)){
      e.preventDefault();e.stopImmediatePropagation();
      $('clientValidation').scrollIntoView({behavior:'smooth',block:'center'});
    }
  }
}
document.addEventListener('click',guardClientNavigation,true);function bind(){bindNav();$('clientWeek').addEventListener('change',syncClientRouteEditor);$('resetRoute').onclick=clearRouteSession;$('receiptFormat').onchange=applyReceiptFormat;$('receiptPrintNow').onclick=sendReceiptToSystem;if($('receiptPrintImage'))$('receiptPrintImage').onclick=sendReceiptAsImage;if($('receiptSaveImage'))$('receiptSaveImage').onclick=saveReceiptImages;$('receiptPrintClose').onclick=closeReceiptPreview;$('productBuyUnit').onchange=syncProductBuyUnit;$('productBuyPack').oninput=syncProductBuyUnit;$('newProduct').onclick=()=>{resetProductForm();renderProductForm();$('productEditor').scrollIntoView({behavior:'smooth',block:'start'});$('productName').focus()};$('routeStart').onclick=()=>setRouteSession($('homeWeek').value,$('homeDay').value);$('visitedButton').onclick=()=>toggleVisitedList(true);$('visitedBack').onclick=()=>toggleVisitedList(false);$('otherRoute').onclick=()=>{routePickerOpen=!routePickerOpen;const view=viewedRoute();if(view){$('browseWeek').value=view.week;$('browseDay').value=view.day}renderHome()};$('incorporateRoute').onclick=()=>browseRoute($('browseWeek').value,$('browseDay').value);$('closeRoutePicker').onclick=()=>{routePickerOpen=false;renderHome()};$('returnDailyRoute').onclick=returnDailyRoute;$('homeWeek').onchange=renderHome;$('homeDay').onchange=renderHome;$('homeName').oninput=renderHome;$('homeAddress').oninput=renderHome;$('closeCart').onclick=()=>{$('cartSection').classList.add('hidden');selectedClientId='';cart=[];draftProductId='';draftQty='';showCartTray=false;renderHome()};$('annulCartSale').onclick=annulCurrentCartSale;$('saveSale').onclick=saveSale;$('saveOnly').onclick=()=>finalizeSale(false);$('saveAndPrint').onclick=()=>finalizeSale(true);$('saveAndWhatsApp').onclick=()=>finalizeSale(false,true);$('cancelSave').onclick=closeSaveOptions;$('cartSearchName').oninput=()=>{if(draftProductId&&!draftQty)draftProductId='';renderCart()};$('cartCategory').onchange=()=>{if(draftProductId&&!draftQty)draftProductId='';renderCart()};$('toggleCartTray').onclick=()=>{showCartTray=!showCartTray;renderCart()};
if($('statsCompareDate'))$('statsCompareDate').value=localDate();if($('cashDate')){$('cashDate').value=localDate();$('cashDate').onchange=renderCash;document.querySelectorAll('#cashRange button').forEach(b=>b.onclick=()=>{cashRange=b.dataset.range;document.querySelectorAll('#cashRange button').forEach(x=>x.classList.toggle('active',x===b));renderCash()})}document.querySelectorAll('#statType button').forEach(b=>b.onclick=()=>{statType=b.dataset.type;document.querySelectorAll('#statType button').forEach(x=>x.classList.toggle('active',x===b));renderStats()});document.querySelectorAll('#statPeriod button').forEach(b=>b.onclick=()=>{statPeriod=b.dataset.period;if(statPeriod==='day'){if($('statRouteFilter'))$('statRouteFilter').value='';if($('statDayFilter'))$('statDayFilter').value=''}document.querySelectorAll('#statPeriod button').forEach(x=>x.classList.toggle('active',x===b));renderStats();renderGeneralTotal()});document.querySelectorAll('#totalPeriod button').forEach(b=>b.onclick=()=>{totalPeriod=b.dataset.period;document.querySelectorAll('#totalPeriod button').forEach(x=>x.classList.toggle('active',x===b));renderGeneralTotal()});if($('statRouteFilter'))$('statRouteFilter').onchange=()=>{renderStats();renderGeneralTotal()};if($('statDayFilter'))$('statDayFilter').onchange=()=>{renderStats();renderGeneralTotal()};if($('chartMode'))$('chartMode').onchange=renderStatsChart;if($('statsCompareDate'))$('statsCompareDate').onchange=renderStatsChart;
$('addPromo').onclick=()=>{currentPromos.push({minQty:1,price:0});renderPromoRows()};$('saveProduct').onclick=saveProduct;$('deleteProduct').onclick=()=>{if(editingProductId)deleteProduct(editingProductId)};$('cancelProduct').onclick=()=>{resetProductForm();renderProductForm();document.activeElement?.blur?.();window.scrollTo(0,0)};$('saveCategory').onclick=addCategory;$('closeCategoryAdmin').onclick=()=>{$('categoryAdminPanel').classList.add('hidden')};$('openCategoryAdmin').onclick=()=>{$('categoryAdminPanel').classList.toggle('hidden');renderCategories();};
$('newClient').onclick=()=>{resetClientForm();$('clientEditor').scrollIntoView({behavior:'smooth',block:'start'});$('clientName').focus()};$('saveClient').onclick=saveClient;$('cancelClient').onclick=()=>{resetClientForm();$('clientSearchName').value='';$('clientSearchAddress').value='';renderClients();document.activeElement?.blur?.();window.scrollTo(0,0)};$('deleteClient').onclick=()=>{if(editingClientId)deleteClient(editingClientId)};$('clientSearchName').oninput=renderClients;$('clientSearchAddress').oninput=renderClients;$('productSearch').oninput=renderInventory;$('clientWeek').onchange=()=>{if(!editingClientId)return;const r=clientRoute(clientById(editingClientId),$('clientWeek').value);$('clientDay').value=r?.day||'';$('clientPosition').value=r&&r.position<999999?r.position:'';};$('filterWeek').onchange=renderClients;$('filterDay').onchange=renderClients;bindImmediateValidation('clientRut');bindImmediateValidation('clientPhone');$('clientRut').oninput=e=>{e.target.value=e.target.value.toUpperCase().replace(/[^0-9K]/g,'').slice(0,9)};$('clientPhone').oninput=e=>{e.target.value=formatPhone(e.target.value)};
document.querySelectorAll('#historyType button').forEach(b=>b.onclick=()=>{historyType=b.dataset.history;document.querySelectorAll('#historyType button').forEach(x=>x.classList.toggle('active',x===b));renderHistory()});$('historyFrom').onchange=renderHistory;$('historyTo').onchange=renderHistory;initHistoryFilters();if($('cartVisitedNoSale'))$('cartVisitedNoSale').onclick=cartVisitedNoSale;document.querySelectorAll('.feature-tile').forEach(b=>b.onclick=()=>{const go=b.dataset.go;if(go==='sellers'){location.href='./seller-admin.html';return}if(go==='invoice'){showView('history');setHistoryType('clients');return}if(go==='route'){const target=[$('cartSection'),$('activeRouteBox'),$('routeSetup')].find(x=>x&&!x.classList.contains('hidden'));target?.scrollIntoView({behavior:'smooth',block:'start'});return}$(go)?.click()})}
try{bind()}catch(error){console.error('Zipper: error al conectar botones',error);alert('Error al iniciar botones: '+error.message)}
if($('cashExpenseSave'))$('cashExpenseSave').onclick=addCashExpense;if($('cashExpenseKind'))$('cashExpenseKind').onchange=updateCashExpenseHelp;if($('cashExpenseDate')){$('cashExpenseDate').value=localDate();$('cashExpenseDate').max=localDate()}updateCashExpenseHelp();
document.addEventListener('click',e=>{const history=e.target.closest('.debt-payment-history');if(history){openPaymentHistory(history.dataset.id);return}const edit=e.target.closest('.edit-debt-payment');if(edit){beginEditDebtPayment(edit.dataset.id);return}if(e.target.closest('#paymentHistoryClose')){closePaymentHistory();return}if(e.target.closest('#paymentEditSave')){saveDebtPaymentEdit();return}if(e.target.closest('#paymentEditCancel')){editingDebtPaymentId='';renderPaymentHistory();return}});
document.addEventListener('click',e=>{const button=e.target.closest('#debtPaymentConfirm,#debtPaymentCancel');if(!button)return;e.preventDefault();if(button.id==='debtPaymentConfirm')confirmDebtPayment();else closeDebtPayment()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('debtPaymentDialog')?.classList.contains('hidden'))closeDebtPayment()});
migrateVariantInventory();
repairUltraVariants();
applyInventoryUpdate();
resetProductForm();resetClientForm();renderHome();renderCash();renderInventory();renderClients();renderHistory();
loadSeed();

$('salePaymentMethod')?.addEventListener('change',updatePartialFields);
$('salePartialAmount')?.addEventListener('input',updatePartialFields);

// Actualización al llegar datos de la nube: si estás usando una lista desplegable (ej. categorías),
// espera a que la cierres (o 5 segundos) para no redibujar la pantalla debajo de tu dedo.
(function(){
 const renderAll=()=>['renderHome','renderCash','renderInventory','renderClients','renderHistory'].forEach(n=>{try{if(typeof window[n]==='function')window[n]()}catch(e){console.error(e)}});
 let waiting=false,timer=null;
 window.zipperRefreshAfterCloud=function(){
  const a=document.activeElement;
  if(a&&a.tagName==='SELECT'){
   if(waiting)return;waiting=true;
   const go=()=>{if(!waiting)return;waiting=false;clearTimeout(timer);a.removeEventListener('blur',go);renderAll()};
   a.addEventListener('blur',go,{once:true});timer=setTimeout(go,5000);return;
  }
  renderAll();
 };
})();
