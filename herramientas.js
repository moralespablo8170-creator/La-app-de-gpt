/* Herramientas locales: vista previa sin venta y respaldo validado. */
function zipperDataKeys(storage){return Object.keys(storage).filter(k=>k.startsWith('zipper')&&!k.startsWith('zipperRespaldo')&&k!=='zipperStorageRecoveryFailed')}
function validateZipperBackup(file){
 if(!file||file.app!=='Distribuidora zipper'||file.schemaVersion!==1||!file.data||typeof file.data!=='object'||Array.isArray(file.data))throw Error('Este archivo no es un respaldo válido de Zipper.');
 for(const [key,value]of Object.entries(file.data)){if(!key.startsWith('zipper')||key.startsWith('zipperRespaldo')||key==='zipperStorageRecoveryFailed'||typeof value!=='string')throw Error('El respaldo contiene datos no permitidos.')}
 const parsed={};
 for(const key of ['zipperProductos','zipperClientes','zipperComprobantes']){
  const rows=JSON.parse(file.data[key]||'null');if(!Array.isArray(rows))throw Error('Falta '+key+' en el respaldo.');
  const ids=new Set();
  for(const row of rows){
   if(!row||row.id==null||String(row.id).trim()===''||ids.has(String(row.id)))throw Error('Registro inválido o duplicado en '+key);
   ids.add(String(row.id));
   if(key==='zipperProductos'&&(!String(row.name||'').trim()||!Number.isInteger(Number(row.stock))||Number(row.stock)<0))throw Error('Stock o nombre inválido.');
   if(key==='zipperComprobantes'&&(!Array.isArray(row.items)||row.items.some(i=>!Number.isInteger(Number(i.qty))||Number(i.qty)<=0||!Number.isFinite(Number(i.price))||Number(i.price)<0)))throw Error('Detalle de venta inválido.');
  }
  parsed[key]=rows;
 }
 const clientIds=new Set(parsed.zipperClientes.map(x=>String(x.id)));
 // Ventas de clientes borrados: ya no bloquean el respaldo; se avisan para arreglarlas.
 const warnings={orphanSales:parsed.zipperComprobantes.filter(s=>(s.clienteId||s.clientId)&&!clientIds.has(String(s.clienteId||s.clientId))).length,orphanPayments:0};
 if(Object.prototype.hasOwnProperty.call(file.data,'zipperPagos')){
  const rows=JSON.parse(file.data.zipperPagos);if(!Array.isArray(rows))throw Error('Los abonos no son una lista válida.');
  const saleIds=new Set(parsed.zipperComprobantes.map(s=>String(s.id))),paymentIds=new Set();
  rows.forEach((p,i)=>{
   if(!p||typeof p!=='object'||Array.isArray(p)||!p.id||paymentIds.has(String(p.id)))throw Error('Abono '+(i+1)+' sin identificador único.');
   paymentIds.add(String(p.id));
   if(!clientIds.has(String(p.clienteId)))warnings.orphanPayments++;
   if(!Number.isSafeInteger(Number(p.amount))||Number(p.amount)<=0)throw Error('Abono '+(i+1)+' con monto inválido.');
   if(p.saleId&&!saleIds.has(String(p.saleId)))throw Error('Abono '+(i+1)+' asociado a una venta inexistente.');
   if(p.saleId){const sale=parsed.zipperComprobantes.find(x=>String(x.id)===String(p.saleId));if(String(sale.clienteId)!==String(p.clienteId))throw Error('Abono '+(i+1)+' asociado a una venta de otro cliente.')}
   if(!['cash','transfer'].includes(p.paymentMethod))throw Error('Abono '+(i+1)+' con medio de pago inválido.');
  });
 }
 Object.defineProperty(file,'zipperWarnings',{value:warnings,enumerable:false,configurable:true});
 return file
}
// ---- Ventas de clientes que ya no existen (por ejemplo, un cliente borrado) ----
function orphanGroups(){
 const rd=k=>{try{const a=JSON.parse(localStorage.getItem(k)||'[]');return Array.isArray(a)?a:[]}catch(_){return []}};
 const ids=new Set(rd('zipperClientes').map(c=>String(c.id)));const g=new Map();
 rd('zipperComprobantes').forEach(s=>{const cid=s.clienteId||s.clientId;if(!cid||ids.has(String(cid)))return;const k=String(cid);if(!g.has(k))g.set(k,{id:k,name:'',sales:[],total:0,last:''});const o=g.get(k);o.sales.push(s);o.name=o.name||s.cliente||s.clientName||'';o.total+=typeof saleTotal==='function'?saleTotal(s):Number(s.total||0);const d=String(s.fecha||s.date||'').slice(0,10);if(d>o.last)o.last=d});
 rd('zipperPagos').forEach(p=>{const k=String(p.clienteId||'');if(k&&!ids.has(k)&&!g.has(k))g.set(k,{id:k,name:p.cliente||'',sales:[],total:0,last:'',paymentsOnly:true})});
 return [...g.values()].sort((a,b)=>b.last.localeCompare(a.last));
}
function renderOrphanPanel(scroll){
 let box=$('orphanPanel');const groups=orphanGroups();
 if(!groups.length){if(box)box.remove();return}
 if(!box){box=document.createElement('div');box.id='orphanPanel';box.style.cssText='margin-top:12px;border:2px solid #dc2626;border-radius:14px;padding:12px;background:#fef2f2';const st=$('backupStatus');(st||document.body).insertAdjacentElement('afterend',box)}
 const e=v=>typeof esc==='function'?esc(v):String(v??'');const m=n=>typeof money==='function'?money(n):'$'+Math.round(n);
 const opts=(typeof getClients==='function'?getClients():[]).slice().sort((a,b)=>String(a.name).localeCompare(String(b.name),'es')).map(c=>'<option value="'+e(c.id)+'">'+e(c.name)+(c.address?' · '+e(c.address):'')+'</option>').join('');
 box.innerHTML='<h3 style="margin:0 0 4px;color:#991b1b">⚠️ Ventas de clientes que ya no existen</h3><p class="muted" style="margin:0 0 8px">Estos clientes se borraron, pero sus ventas siguen guardadas. Elige qué hacer con cada uno: <b>recrearlo</b> (vuelve con su mismo historial) o <b>pasar sus ventas</b> a un cliente que ya existe.</p>'+
  groups.map(o=>'<div class="orphan-row" style="background:#fff;border-radius:12px;padding:10px;margin:8px 0"><strong>'+e(o.name||'Cliente sin nombre')+'</strong><span style="display:block;color:#6b7280;font-size:12.5px">'+(o.paymentsOnly?'Solo abonos':o.sales.length+(o.sales.length===1?' venta':' ventas')+' · '+m(o.total)+' · última '+e(o.last))+(o.sales.length?' · tickets #'+o.sales.slice(0,6).map(s=>e(s.folio)).join(', #')+(o.sales.length>6?'…':''):'')+'</span>'+
   '<div style="display:grid;gap:6px;margin-top:8px"><button type="button" class="primary orphan-recreate" data-id="'+e(o.id)+'">♻️ Recrear cliente "'+e(o.name||'sin nombre')+'"</button>'+
   '<label style="font-size:12.5px">o pasar sus ventas a:<select class="orphan-target" data-id="'+e(o.id)+'"><option value="">Elegir cliente…</option>'+opts+'</select></label><button type="button" class="secondary orphan-move" data-id="'+e(o.id)+'">🔀 Pasar ventas al cliente elegido</button></div></div>').join('');
 box.querySelectorAll('.orphan-recreate').forEach(b=>b.onclick=()=>{const o=groups.find(x=>x.id===b.dataset.id);if(!o)return;confirmDelete('Recrear cliente','Se va a crear de nuevo "'+(o.name||'Cliente recuperado')+'" con sus '+o.sales.length+' ventas. Después completa sus datos (RUT, teléfono, dirección). ¿Recrear?',()=>{const cs=readArray('zipperClientes');if(cs.some(c=>String(c.id)===o.id))return renderOrphanPanel();cs.push({id:/^\d+$/.test(o.id)?Number(o.id):o.id,name:o.name||'Cliente recuperado',rut:'',phone:'',address:'',comuna:'',razonSocial:'',observations:'Recuperado: estaba borrado pero tenía ventas.',sendInvoice:false,route:'',active:true});if(writeArray('zipperClientes',cs)){afterOrphanFix('Cliente "'+(o.name||'recuperado')+'" recreado con su historial. Completa sus datos en Clientes.')}},'Recrear')});
 box.querySelectorAll('.orphan-move').forEach(b=>b.onclick=()=>{const sel=box.querySelector('.orphan-target[data-id="'+CSS.escape(b.dataset.id)+'"]');const to=sel&&sel.value;if(!to){alert('Primero elige el cliente al que pasarás las ventas.');sel&&sel.focus();return}const target=getClients().find(c=>String(c.id)===String(to));const o=groups.find(x=>x.id===b.dataset.id);if(!target||!o)return;confirmDelete('Pasar ventas','Las '+o.sales.length+' ventas de "'+(o.name||'cliente borrado')+'" quedarán a nombre de "'+target.name+'". ¿Continuar?',()=>{const ss=readArray('zipperComprobantes').map(s=>String(s.clienteId||s.clientId||'')===o.id?{...s,clienteId:target.id,cliente:target.name}:s);const ps=readArray('zipperPagos').map(p=>String(p.clienteId||'')===o.id?{...p,clienteId:target.id,cliente:target.name}:p);if(writeArray('zipperComprobantes',ss)&&writeArray('zipperPagos',ps))afterOrphanFix('Ventas pasadas a "'+target.name+'".')},'Pasar ventas')});
 if(scroll)setTimeout(()=>box.scrollIntoView({behavior:'smooth',block:'start'}),100);
}
function afterOrphanFix(msg){const st=$('backupStatus');if(st)st.textContent='✅ '+msg+(orphanGroups().length?'':' Ya puedes guardar el respaldo sin avisos.');try{renderClients&&renderClients()}catch(_){}try{renderHome&&renderHome()}catch(_){}renderOrphanPanel(false)}
if(typeof document!=='undefined'&&typeof document.addEventListener==='function')document.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('#historyTab'))setTimeout(()=>renderOrphanPanel(false),150)});
function exportZipperBackup(){
 const status=$('backupStatus');
 try{
  status.textContent='Preparando respaldo…';
  const data={};zipperDataKeys(localStorage).forEach(k=>data[k]=localStorage.getItem(k));
  for(const k of ['zipperProductos','zipperClientes','zipperComprobantes','zipperPagos','zipperGastosCaja'])if(!data[k])data[k]='[]';
  const backup={app:'Distribuidora zipper',schemaVersion:1,createdAt:new Date().toISOString(),data};const checked=validateZipperBackup(backup);const warn=checked.zipperWarnings||{};
  const name='Zipper-respaldo-'+localDate()+'.json';
  const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);
  a.click();
  setTimeout(()=>{a.remove();URL.revokeObjectURL(url)},30000);
  status.textContent='Respaldo solicitado: '+name+' · '+JSON.parse(data.zipperComprobantes).length+' ventas · '+JSON.parse(data.zipperPagos).length+' abonos · '+JSON.parse(data.zipperGastosCaja).length+' gastos. Revisa Descargas.';
  if(warn.orphanSales||warn.orphanPayments){
   const n=orphanGroups().length;
   status.textContent+=' ⚠️ Hay ventas de '+n+(n===1?' cliente borrado':' clientes borrados')+': revísalas abajo.';
   alert('Respaldo guardado en Descargas: '+name+'.\n\nOjo: hay ventas de '+n+(n===1?' cliente que ya no existe':' clientes que ya no existen')+' (se borraron). Al aceptar te llevo a arreglarlo.');
   renderOrphanPanel(true);
  }else alert('Respaldo preparado. Revisa Descargas: '+name);
 }catch(e){
  status.textContent='ERROR DE RESPALDO: '+(e&&e.message?e.message:e);
  alert(status.textContent);
 }
}
async function restoreZipperBackup(input){
 const selected=input.files?.[0];if(!selected)return;
 try{
  if(selected.size>20*1024*1024)throw Error('El archivo supera los 20 MB.');
  const file=validateZipperBackup(JSON.parse(await selected.text()));
  const sales=JSON.parse(file.data.zipperComprobantes||'[]');
  const clients=JSON.parse(file.data.zipperClientes||'[]');
  const products=JSON.parse(file.data.zipperProductos||'[]');
  const financialKeys=['zipperPagos','zipperGastosCaja'];
  const missing=financialKeys.filter(k=>!Object.prototype.hasOwnProperty.call(file.data,k));
  if(missing.length)throw Error('El respaldo no incluye '+missing.join(' y ')+'. No se reemplazará la información actual. Busca el respaldo completo del teléfono original.');
  const expected={};
  for(const k of ['zipperProductos','zipperClientes','zipperComprobantes',...financialKeys]){
   const a=JSON.parse(file.data[k]);if(!Array.isArray(a))throw Error('Datos inválidos en '+k);
   expected[k]=a.length;
  }
  confirmDelete('Restaurar respaldo','El archivo contiene '+products.length+' productos, '+clients.length+' clientes, '+sales.length+' ventas, '+expected.zipperPagos+' abonos y '+expected.zipperGastosCaja+' gastos. Reemplazará los datos de este navegador. ¿Restaurar?',()=>{
   const before={};zipperDataKeys(localStorage).forEach(k=>before[k]=localStorage.getItem(k));
   const priorLock=localStorage.getItem('zipperStorageRecoveryFailed')==='1'||sessionStorage.getItem('zipperStorageRecoveryFailed')==='1';
   let transactionStarted=false;
   try{
    localStorage.setItem('zipperRespaldoAntesRestauracion',JSON.stringify({createdAt:new Date().toISOString(),data:before}));
    localStorage.setItem('zipperStorageRecoveryFailed','1');
    transactionStarted=true;
    sessionStorage.setItem('zipperStorageRecoveryFailed','1');
    window.zipperStorageRecoveryFailed=true;document.body.dataset.storageRecoveryFailed='true';
    window.zipperRestoringBackup=true;
    for(const [k,v] of Object.entries(file.data))localStorage.setItem(k,v);
    for(const [k,v] of Object.entries(file.data))if(localStorage.getItem(k)!==v)throw Error('Falló la restauración de '+k);
    for(const [k,n] of Object.entries(expected)){
     const restored=JSON.parse(localStorage.getItem(k)||'null');
     if(!Array.isArray(restored)||restored.length!==n||localStorage.getItem(k)!==file.data[k])throw Error('Falló la comprobación de '+k);
    }
    for(const k of zipperDataKeys(localStorage))if(!Object.prototype.hasOwnProperty.call(file.data,k))localStorage.removeItem(k);
    for(const [k,v] of Object.entries(file.data))if(localStorage.getItem(k)!==v)throw Error('Verificación final fallida: '+k);
    for(const k of zipperDataKeys(localStorage))if(!Object.prototype.hasOwnProperty.call(file.data,k))throw Error('Quedó una clave ajena al respaldo: '+k);
    window.zipperRestoringBackup=false;
    localStorage.removeItem('zipperStorageRecoveryFailed');sessionStorage.removeItem('zipperStorageRecoveryFailed');
    window.zipperStorageRecoveryFailed=false;delete document.body.dataset.storageRecoveryFailed;
    $('backupStatus').textContent='RESTAURACIÓN VERIFICADA: '+sales.length+' ventas, '+expected.zipperPagos+' abonos y '+expected.zipperGastosCaja+' gastos. Recargando…';
    alert('Restauración completa verificada, incluidos abonos y gastos de caja.');
    setTimeout(()=>window.location.reload(),500);
   }catch(e){
    window.zipperRestoringBackup=false;
    let rollbackOk=!transactionStarted;
    if(transactionStarted){
     rollbackOk=true;
     try{
      for(const k of zipperDataKeys(localStorage))if(!Object.prototype.hasOwnProperty.call(before,k))localStorage.removeItem(k);
      for(const [k,v] of Object.entries(before))localStorage.setItem(k,v);
      const current=zipperDataKeys(localStorage);
      if(current.length!==Object.keys(before).length)throw Error('No se recuperó el conjunto de claves anterior.');
      for(const [k,v] of Object.entries(before))if(localStorage.getItem(k)!==v)throw Error('No se recuperó '+k);
     }catch(rollbackError){rollbackOk=false}
    }
    if(rollbackOk){
     try{
      if(priorLock){localStorage.setItem('zipperStorageRecoveryFailed','1');sessionStorage.setItem('zipperStorageRecoveryFailed','1')}
      else{localStorage.removeItem('zipperStorageRecoveryFailed');sessionStorage.removeItem('zipperStorageRecoveryFailed')}
      window.zipperStorageRecoveryFailed=priorLock;
      if(priorLock)document.body.dataset.storageRecoveryFailed='true';else delete document.body.dataset.storageRecoveryFailed;
     }catch(lockError){rollbackOk=false}
    }
    if(!rollbackOk){
     window.zipperStorageRecoveryFailed=true;document.body.dataset.storageRecoveryFailed='true';
     try{localStorage.setItem('zipperStorageRecoveryFailed','1')}catch(lockError){}
     try{sessionStorage.setItem('zipperStorageRecoveryFailed','1')}catch(lockError){}
     alert('No se pudo recuperar automáticamente el estado anterior. Las ventas quedaron bloqueadas; conserva el respaldo y no borres la aplicación.');
    }
    $('backupStatus').textContent='ERROR AL RESTAURAR: '+(e&&e.message?e.message:e);
    alert($('backupStatus').textContent);
   }
  });
 }catch(e){
  $('backupStatus').textContent='No se restauró ningún dato: '+e.message;
  alert($('backupStatus').textContent);
 }finally{input.value=''}
}
function previewExampleReceipt(){
 renderPrint({folio:'EJEMPLO',fecha:localDate(),cliente:'Cliente de ejemplo · NO ES UNA VENTA',items:[{desc:'Amsterdam papelillo con boquilla',qty:2,price:600},{desc:'Pañuelo Elite',qty:1,price:3100},{desc:'Nombre largo de producto para revisar el ancho del ticket',qty:3,price:1200}]});openReceiptPreview()
}
const previewBtn=$('previewExampleReceipt');if(previewBtn)previewBtn.onclick=previewExampleReceipt;
const exportBtn=$('exportBackup');if(exportBtn)exportBtn.onclick=exportZipperBackup;
window.zipperBackupDirect=exportZipperBackup;
window.zipperRestoreDirect=restoreZipperBackup;
/* El selector se enlaza aquí y también desde index como respaldo; ninguno debe impedir el arranque. */
const backupInput=$('backupFile');if(backupInput)backupInput.onchange=e=>restoreZipperBackup(e.target);
