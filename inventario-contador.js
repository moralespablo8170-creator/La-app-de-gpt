// ===== Resumen de inventario para el contador =====
// Valoriza el stock a COSTO DE COMPRA y SIN IVA (los precios de compra en la app están con IVA).
// Tabacos: exentos → se informan a su costo de compra, sin descontar IVA.
// Remedios: no se facturan → no se incluyen en el resumen.
(function(){
  const IVA=1.19;
  const fmtN=n=>Math.round(Number(n)||0).toLocaleString('es-CL');
  const hoyISO=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
  const fechaTxt=iso=>{const [y,m,d]=String(iso||'').split('-');return d&&m&&y?d+'-'+m+'-'+y:iso};
  const esRemedio=p=>norm(p.category).includes('remedio');
  const esTabaco=p=>/\btabaco\b/.test(norm(p.name)); // igual que la factura exenta

  function calcular(){
    const afectos=[],exentos=[],sinCosto=[];let remediosOmitidos=0;
    getProducts().forEach(p=>{
      const stock=Math.max(0,Math.round(Number(p.stock)||0));
      if(!stock)return;
      if(esRemedio(p)){remediosOmitidos++;return}
      const conIva=Number(p.pricePurchase)||0;
      if(!(conIva>0)){sinCosto.push({name:p.name,category:p.category||'Otros',stock});return}
      const ex=esTabaco(p);
      const unitNeto=ex?conIva:conIva/IVA;
      const fila={name:String(p.name||'').trim(),category:String(p.category||'Otros').trim(),stock,conIva,unitNeto,totalNeto:Math.round(stock*unitNeto)};
      (ex?exentos:afectos).push(fila);
    });
    const orden=(a,b)=>a.category.localeCompare(b.category,'es')||a.name.localeCompare(b.name,'es');
    afectos.sort(orden);exentos.sort(orden);
    const suma=l=>l.reduce((a,f)=>a+f.totalNeto,0),unid=l=>l.reduce((a,f)=>a+f.stock,0);
    const totAfecto=suma(afectos),totExento=suma(exentos);
    return{afectos,exentos,sinCosto,remediosOmitidos,totAfecto,totExento,total:totAfecto+totExento,unidades:unid(afectos)+unid(exentos),productos:afectos.length+exentos.length};
  }

  function tablaHtml(titulo,filas,total){
    if(!filas.length)return '';
    return '<h3>'+esc(titulo)+'</h3><table><thead><tr><th>Producto</th><th>Cant.</th><th>Costo unit.</th><th>Total</th></tr></thead><tbody>'+
      filas.map(f=>'<tr><td>'+esc(f.name)+'<small>'+esc(f.category)+'</small></td><td class="n">'+fmtN(f.stock)+'</td><td class="n">'+money(f.unitNeto)+'</td><td class="n">'+money(f.totalNeto)+'</td></tr>').join('')+
      '</tbody><tfoot><tr><td colspan="3">Subtotal</td><td class="n">'+money(total)+'</td></tr></tfoot></table>';
  }

  function resumenHtml(r,fecha){
    return '<div class="ic-head"><strong>Distribuidora Zipper</strong><span>Inventario valorizado al '+esc(fechaTxt(fecha))+'</span></div>'+
      '<div class="ic-totals"><div><small>Productos con stock</small><b>'+fmtN(r.productos)+'</b></div><div><small>Unidades</small><b>'+fmtN(r.unidades)+'</b></div>'+
      '<div><small>Afecto a IVA (neto)</small><b>'+money(r.totAfecto)+'</b></div><div><small>Tabacos (exento)</small><b>'+money(r.totExento)+'</b></div>'+
      '<div class="ic-grand"><small>Total inventario a costo, sin IVA</small><b>'+money(r.total)+'</b></div></div>'+
      '<p class="ic-note">Valorizado a precio de compra sin IVA. Los tabacos van a su costo de compra (exentos). No incluye remedios.</p>'+
      tablaHtml('Productos afectos a IVA (costo neto)',r.afectos,r.totAfecto)+
      tablaHtml('Tabacos · exentos (costo de compra)',r.exentos,r.totExento);
  }

  function avisosHtml(r){
    let h='';
    if(r.sinCosto.length)h+='<div class="ic-warn">⚠️ <b>'+r.sinCosto.length+' producto'+(r.sinCosto.length===1?'':'s')+' con stock no tiene'+(r.sinCosto.length===1?'':'n')+' precio de compra</b> y no entra'+(r.sinCosto.length===1?'':'n')+' al total. Corrígelos en Productos antes de enviar:<br>'+r.sinCosto.slice(0,12).map(x=>'• '+esc(x.name)+' ('+fmtN(x.stock)+' und)').join('<br>')+(r.sinCosto.length>12?'<br>…y '+(r.sinCosto.length-12)+' más':'')+'</div>';
    if(r.remediosOmitidos)h+='<p class="ic-note">'+r.remediosOmitidos+' producto'+(r.remediosOmitidos===1?'':'s')+' de Remedios no se incluye'+(r.remediosOmitidos===1?'':'n')+' (no se facturan).</p>';
    h+='<p class="ic-note">💡 Antes de enviarlo, revisa que el stock de la app coincida con lo que hay físicamente en bodega.</p>';
    return h;
  }

  function csv(r,fecha){
    const q=v=>{const s=String(v??'');return /[;"\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
    const L=[];
    L.push(['Distribuidora Zipper - Inventario valorizado al '+fechaTxt(fecha)]);
    L.push(['Valorizado a precio de compra sin IVA. Tabacos exentos a costo de compra. No incluye remedios.']);
    L.push([]);
    L.push(['Tipo','Categoria','Producto','Cantidad','Costo unitario con IVA','Costo unitario neto','Total neto']);
    r.afectos.forEach(f=>L.push(['Afecto',f.category,f.name,f.stock,Math.round(f.conIva),Math.round(f.unitNeto),f.totalNeto]));
    r.exentos.forEach(f=>L.push(['Exento (tabaco)',f.category,f.name,f.stock,Math.round(f.conIva),Math.round(f.unitNeto),f.totalNeto]));
    L.push([]);
    L.push(['','','Total afecto (neto)','','','',r.totAfecto]);
    L.push(['','','Total exento (tabacos)','','','',r.totExento]);
    L.push(['','','TOTAL INVENTARIO','',r.unidades,'',r.total]);
    if(r.sinCosto.length){L.push([]);L.push(['Productos con stock SIN precio de compra (no incluidos):']);r.sinCosto.forEach(x=>L.push(['',x.category,x.name,x.stock]))}
    return '﻿'+L.map(row=>row.map(q).join(';')).join('\r\n');
  }

  function textoWhatsApp(r,fecha){
    return '*Inventario Distribuidora Zipper al '+fechaTxt(fecha)+'*\n'+
      'Valorizado a precio de compra, sin IVA (no incluye remedios).\n\n'+
      '• Afecto a IVA (neto): '+money(r.totAfecto)+'\n'+
      '• Tabacos (exento): '+money(r.totExento)+'\n'+
      '*Total inventario: '+money(r.total)+'*\n'+
      '('+fmtN(r.productos)+' productos · '+fmtN(r.unidades)+' unidades)\n\n'+
      'Te envío el detalle por producto en archivo aparte.';
  }

  async function compartirArchivo(contenido,nombre,tipo){
    const blob=new Blob([contenido],{type:tipo});
    try{
      const file=new File([blob],nombre,{type:tipo});
      if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title:nombre});return 'compartido'}
    }catch(e){if(e&&e.name==='AbortError')return 'cancelado'}
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=nombre;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},2000);
    return 'descargado';
  }

  function abrirPdf(r,fecha){
    const w=window.open('','_blank');
    if(!w){return false}
    w.document.write('<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Inventario Zipper '+esc(fechaTxt(fecha))+'</title><style>'+
      'body{font-family:Arial,sans-serif;color:#111;margin:18px;font-size:12px}.ic-head strong{font-size:18px;display:block}.ic-head span{font-size:14px;color:#333}'+
      '.ic-totals{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:12px 0}.ic-totals div{border:1px solid #ccc;border-radius:8px;padding:6px 8px}.ic-totals small{display:block;color:#555}.ic-totals b{font-size:14px}.ic-grand{grid-column:1/-1;background:#eef6ff}'+
      '.ic-note{color:#444;font-size:11px}h3{margin:16px 0 6px;font-size:14px}table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #ddd;padding:4px;text-align:left;vertical-align:top}th{background:#f2f2f2;font-size:11px}td small{display:block;color:#777;font-size:10px}.n{text-align:right;white-space:nowrap}tfoot td{font-weight:bold;border-top:2px solid #333}tr{break-inside:avoid}'+
      '.firma{margin-top:40px;display:flex;justify-content:space-between;gap:20px}.firma div{flex:1;border-top:1px solid #333;text-align:center;padding-top:4px;font-size:11px}'+
      '.barra{position:sticky;top:0;background:#111827;color:#fff;padding:10px;border-radius:10px;margin-bottom:12px;font-size:13px}.barra button{margin-top:6px;width:100%;padding:10px;border:0;border-radius:8px;font-weight:bold;font-size:14px}@media print{.barra{display:none}body{margin:0}}'+
      '</style></head><body><div class="barra">Para guardar el PDF: toca el botón, y en la impresora elige <b>"Guardar como PDF"</b>.<button onclick="window.print()">🖨️ Guardar como PDF</button></div>'+
      resumenHtml(r,fecha)+'<div class="firma"><div>Responsable del conteo</div><div>Fecha</div></div></body></html>');
    w.document.close();
    setTimeout(()=>{try{w.print()}catch(e){}},600);
    return true;
  }

  function abrir(){
    let fecha=hoyISO();
    const modal=document.createElement('div');
    modal.className='ic-modal';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');
    modal.innerHTML='<div class="ic-panel"><div class="ic-top"><h2>📋 Inventario para el contador</h2><button type="button" class="secondary ic-close" aria-label="Cerrar">✕</button></div>'+
      '<label>Fecha del inventario<input type="date" class="ic-fecha" value="'+fecha+'"></label><small class="muted-inline">Para el cierre de año usa el 31-12. El stock que se valoriza es el que la app tiene ahora.</small>'+
      '<div class="ic-avisos"></div><div class="ic-body"></div>'+
      '<div class="ic-actions"><button type="button" class="primary ic-excel">📊 Enviar Excel con el detalle</button><button type="button" class="primary ic-pdf">📄 Ver y guardar PDF</button><button type="button" class="secondary ic-wsp">💬 Enviar totales por WhatsApp</button><button type="button" class="secondary ic-cancel">Cancelar · volver sin cambiar nada</button></div>'+
      '<p class="status ic-status"></p></div>';
    document.body.appendChild(modal);
    const $m=s=>modal.querySelector(s);
    const pintar=()=>{const r=calcular();$m('.ic-avisos').innerHTML=avisosHtml(r);$m('.ic-body').innerHTML=r.productos?resumenHtml(r,fecha):'<p class="muted">No hay productos con stock y precio de compra.</p>';return r};
    let r=pintar();
    const cerrar=()=>modal.remove();
    $m('.ic-close').onclick=cerrar;$m('.ic-cancel').onclick=cerrar;
    modal.addEventListener('click',e=>{if(e.target===modal)cerrar()});
    $m('.ic-fecha').onchange=e=>{fecha=e.target.value||hoyISO();r=pintar()};
    const estado=t=>{$m('.ic-status').textContent=t};
    $m('.ic-excel').onclick=async()=>{r=calcular();if(!r.productos){estado('No hay productos para exportar.');return}
      const res=await compartirArchivo(csv(r,fecha),'Inventario-Zipper-'+fechaTxt(fecha)+'.csv','text/csv');
      estado(res==='compartido'?'Archivo listo para enviar.':res==='descargado'?'Archivo descargado en tu teléfono (carpeta Descargas). Se abre con Excel.':'')};
    $m('.ic-pdf').onclick=()=>{r=calcular();if(!r.productos){estado('No hay productos para mostrar.');return}
      if(!abrirPdf(r,fecha))estado('El navegador bloqueó la ventana. Permite ventanas emergentes e inténtalo de nuevo.');};
    $m('.ic-wsp').onclick=()=>{r=calcular();window.open('https://wa.me/?text='+encodeURIComponent(textoWhatsApp(r,fecha)),'_blank')};
  }

  function ponerBoton(){
    const totals=document.getElementById('inventoryTotals');
    if(!totals||document.getElementById('inventarioContadorBtn'))return;
    const b=document.createElement('button');
    b.id='inventarioContadorBtn';b.type='button';b.className='secondary wide ic-launch';
    b.innerHTML='📋 Resumen de inventario para el contador';
    b.onclick=abrir;
    totals.parentNode.insertBefore(b,totals);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ponerBoton);else ponerBoton();
  window.abrirInventarioContador=abrir;
})();
