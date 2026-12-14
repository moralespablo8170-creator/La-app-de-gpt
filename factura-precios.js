// ===== Revisar precios con foto de la factura del proveedor =====
// 1) Se saca (o elige) una foto de la factura.
// 2) Se lee el texto en el mismo teléfono (Tesseract, gratis; la primera vez descarga ~3 MB).
// 3) Cada línea se compara con el precio de compra guardado en la app y avisa qué subió o bajó.
// 4) "Cambiar precio" abre el producto con el cursor en el precio de compra. NADA se cambia solo.
(function(){
  const IVA=1.19;
  const TESS='https://unpkg.com/tesseract.js@5.1.1/dist/tesseract.min.js';
  const TESS_OPT={workerPath:'https://unpkg.com/tesseract.js@5.1.1/dist/worker.min.js',corePath:'https://unpkg.com/tesseract.js-core@5.1.1',langPath:'https://unpkg.com/@tesseract.js-data/spa@1.0.0/4.0.0_best_int'};
  const ALIAS_KEY='zipperFacturaAlias';
  const nrm=v=>String(v??'').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
  const pesos=n=>new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0}).format(Math.round(Number(n)||0));
  const escH=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));

  // ---------- Lectura de números y líneas ----------
  function parseNum(tok){
    let t=String(tok).replace(/^\$/,'').replace(/[^\d.,]/g,'').replace(/[.,]+$/,'');
    if(!t||!/\d/.test(t))return null;
    if(/^\d{1,3}(\.\d{3})+[.,]\d{1,2}$/.test(t))t=t.replace(/[.,]\d{1,2}$/,''); // 6.562,0 / 6.562.4 (error de lectura)
    if(/^\d{1,3}(\.\d{3})+$/.test(t))return Number(t.replace(/\./g,''));
    if(/^\d{1,3}(,\d{3})+$/.test(t))return Number(t.replace(/,/g,''));
    if(/^\d+,\d{1,2}$/.test(t))return Number(t.replace(',','.'));
    if(/^\d+\.\d{1,2}$/.test(t))return Number(t);
    if(/^\d+$/.test(t))return Number(t);
    return null;
  }
  const SKIP=/\b(total|subtotal|sub total|neto|iva|exento|rut|r\.u\.t|fecha|factura|giro|direccion|comuna|ciudad|telefono|fono|vendedor|condicion|pago|vencimiento|timbre|resolucion|sii|folio|pagina|descuento global|monto|son|forma de pago|cliente|senor|senores|razon social|observacion|codigo|descripcion|patente|chofer|transport|salida|llegada|verifique|electronic[oa]|occ|cond|giro|juntos|limitada|ventas)\b/;
  const UNITS=/^(dp|bu|cj|un|und|unid|disp|display|caja|pq|pqt|pk|pack|bl|bls|bolsa|tira|fardo)$/i;
  const esNumTok=t=>/^\$?[\d.,]+[a-z|)]?$/i.test(t)&&(t.match(/\d/g)||[]).length>=1&&!/^\d+[a-z]$/i.test(t)||/^\$?[\d.,]+$/.test(t);
  // Separa la línea en descripción y números.
  function tokenizar(raw){
    const line=String(raw||'').replace(/[|_\[\]{}]/g,' ').replace(/\s+/g,' ').trim();
    const n=nrm(line);
    const toks=line.split(' ').filter(Boolean);const nums=[];const words=[];let unit='';
    toks.forEach((t,i)=>{
      if(esNumTok(t)){
        const clean=t.replace(/[^\d]/g,'');
        if(/^\d{6,}$/.test(t.replace(/^\$/,'')))return; // códigos de producto
        if(i===0&&toks[1]&&/[a-z]{2,}/i.test(toks[1])&&/^\d+$/.test(t))return; // código al inicio
        const v=parseNum(t);if(v!=null&&clean.length)nums.push(v);return;
      }
      const u=t.replace(/[.:]/g,'');
      if(nums.length&&UNITS.test(u)){unit=u.toUpperCase();return}
      if(/[a-zñáéíóú]{2,}/i.test(t)||(/\d/.test(t)&&/[a-z]/i.test(t)))words.push(t);
    });
    const desc=words.join(' ').trim();
    const letras=desc.replace(/[^a-zñ]/gi,'');
    const pm=desc.match(/(\d+)\s*x\s*(\d+)\s*x\s*\d/i);
    return{line,n,desc,nums,unit,pack:pm?Number(pm[2]):null,bonus:/\bbonif/.test(n),
      esDesc:letras.length>=6&&desc.split(' ').some(w=>w.replace(/[^a-zñ]/gi,'').length>=4)&&!SKIP.test(nrm(desc))};
  }
  // Busca en los números: CANT × P.UNIT − DESCTO$ ≈ VALOR (si la cantidad no se leyó, se deduce).
  function cuadrar(nums){
    let best=null;const N=nums.length;
    const take=c=>{if(!best||c.score>best.score||(c.score===best.score&&c.c>best.c))best=c};
    for(let b=0;b<N;b++)for(let c=b+1;c<N;c++){
      const pr=nums[b],t=nums[c];if(!(pr>=1&&t>0))continue;const tol=Math.max(3,t*0.01);
      for(let a=0;a<b;a++){const q=nums[a];if(!(Number.isInteger(q)&&q>0&&q<=5000))continue;
        if(Math.abs(q*pr-t)<=tol)take({q,pr,t,d:0,c,score:3});
        else for(let e=b+1;e<N;e++){if(e===c)continue;const d=nums[e];if(d>0&&Math.abs(q*pr-d-t)<=tol){take({q,pr,t,d,c,score:2});break}}}
      // Cantidad no leída: se deduce
      if(pr>=50){const q0=t/pr;if(q0>=2&&Math.abs(q0-Math.round(q0))<0.01)take({q:Math.round(q0),pr,t,d:0,c,score:1});
        for(let e=b+1;e<N;e++){if(e===c)continue;const d=nums[e];if(!(d>0&&d<t*3))continue;const q1=(t+d)/pr;if(q1>=1&&q1<=5000&&Math.abs(q1-Math.round(q1))<0.01){take({q:Math.round(q1),pr,t,d,c,score:1});break}}}
    }
    return best;
  }
  function armar(dl,m){
    if(m)return{line:dl.line,desc:dl.desc,unit:dl.unit||m.unit||'',pack:dl.pack,bonus:dl.bonus,qty:m.q,list:Math.round(m.pr),disc:Math.round(m.d),value:Math.round(m.t),price:Math.round(m.t/m.q),sure:true};
    const ns=dl.nums.filter(v=>v>=1);
    const qi=ns.findIndex(v=>Number.isInteger(v)&&v>0&&v<=500),q=qi>=0?ns[qi]:null,pr=ns.slice(qi+1).find(v=>v>=50)||ns.find(v=>v>=50)||0;
    return{line:dl.line,desc:dl.desc,unit:dl.unit,pack:dl.pack,bonus:dl.bonus,qty:q,list:pr,disc:0,value:q&&pr?q*pr:null,price:pr,sure:false};
  }
  // Lee solo la tabla de productos (entre el encabezado CÓDIGO/DESCRIPCIÓN y "SON:"/"Monto Neto").
  function parseText(text){
    const lines=String(text||'').split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
    let ini=lines.findIndex(l=>/(descrip|p\.?\s*unitario|precio\s*unit|\bcant\b)/.test(nrm(l)));
    let fin=lines.findIndex((l,i)=>i>ini&&/(\bson\s*:|\bson\b.*\bpesos\b|monto\s*neto|monto\s*total|descto\.?\s*global|sub\s*total|\btotal\b)/.test(nrm(l)));
    const netoLine=lines.find(l=>/monto\s*neto/.test(nrm(l)));
    let neto=null;if(netoLine){const m=nrm(netoLine).split(/monto\s*neto/)[1].match(/\d[\d.,\s]*\d/);if(m){const v=Number(m[0].replace(/,\d{1,2}$/,'').replace(/[^\d]/g,''));if(v>=100)neto=v}}
    if(fin<0)fin=lines.length;
    const zona=lines.slice(ini>=0?ini+1:0,fin).map(tokenizar);
    // Una fila de producto siempre trae cantidad y precios: se descartan títulos, dirección, RUT, etc.
    const descs=zona.filter(z=>z.esDesc&&(z.bonus||z.nums.length>=2));
    if(!descs.length)return{items:[],neto};
    // a) cada descripción con los números de su misma línea
    const mismos=descs.map(d=>cuadrar(d.nums));
    const okMismos=mismos.filter(Boolean).length;
    // b) por orden: la factura a veces imprime los números medio renglón corrido
    const filasNum=zona.map(z=>({z,m:cuadrar(z.nums)})).filter(x=>x.m);
    let items;
    if(filasNum.length===descs.length&&filasNum.length>okMismos)items=descs.map((d,i)=>armar(d,{...filasNum[i].m,unit:filasNum[i].z.unit}));
    else items=descs.map((d,i)=>armar(d,mismos[i]));
    return{items,neto};
  }
  function parseLine(raw){const z=tokenizar(raw);return z.esDesc?armar(z,cuadrar(z.nums)):null}

  // ---------- Parecido de nombres ----------
  const STOP=new Set(['de','la','el','los','las','con','sin','y','en','x','un','una','por','und','un.','unid','unidad','unidades','caja','cj','display','dp','pack','paq','bolsa','c/u']);
  function words(s){return nrm(s).replace(/(\d)\s*(gr|grs|g|kg|ml|cc|lt|l|un|u)\b/g,'$1$2').split(/[^a-z0-9ñ]+/).filter(w=>w&&!STOP.has(w))}
  function sim(a,b){
    const A=words(a),B=words(b);if(!A.length||!B.length)return 0;
    const used=new Set();let hit=0;
    A.forEach(w=>{let k=-1;B.forEach((x,j)=>{if(used.has(j)||k>=0)return;if(w===x||(w.length>=3&&x.length>=3&&(w.startsWith(x)||x.startsWith(w))))k=j});
      if(k<0&&w.length>=4)B.forEach((x,j)=>{if(used.has(j)||k>=0)return;if(x.length>=4&&lev(w,x)<=1)k=j});
      if(k>=0){used.add(k);hit+=/\d/.test(w)?1.3:1}});
    return Math.min(1,2*hit/(A.length+B.length));
  }
  function lev(a,b){if(Math.abs(a.length-b.length)>1)return 2;const m=[...Array(a.length+1)].map((_,i)=>[i]);for(let j=1;j<=b.length;j++)m[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)m[i][j]=Math.min(m[i-1][j]+1,m[i][j-1]+1,m[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return m[a.length][b.length]}
  function readAlias(){try{return JSON.parse(localStorage.getItem(ALIAS_KEY)||'{}')||{}}catch(_){return{}}}
  function saveAlias(desc,id){try{const a=readAlias();a[nrm(desc)]=String(id);localStorage.setItem(ALIAS_KEY,JSON.stringify(a))}catch(_){}}
  function catalogo(){return getRawProducts().filter(p=>p.active!==false&&!nrm(p.category).includes('remedio'))}
  function candidatos(desc,ps){
    return ps.map(p=>({p,s:sim(desc,p.name)})).filter(x=>x.s>0).sort((a,b)=>b.s-a.s).slice(0,6);
  }
  function emparejar(item,ps){
    const alias=readAlias()[nrm(item.desc)];
    if(alias){const p=ps.find(x=>String(x.id)===alias);if(p)return{id:p.id,score:1,learned:true}}
    const c=candidatos(item.desc,ps);
    return c.length&&c[0].s>=0.4?{id:c[0].p.id,score:c[0].s}:{id:null,score:c[0]?.s||0};
  }

  // ---------- Cálculo del costo nuevo ----------
  const esTabaco=p=>/\btabaco\b/.test(nrm(p.name));
  function costoNuevo(item,p,modo){
    const ivaF=(modo==='neto'&&!esTabaco(p))?IVA:1;
    const base=item._eff!=null?item._eff:item.price;
    const unit=base*ivaF;
    const appPack=p.buyUnit&&p.buyUnit!=='unidad'?Math.max(1,Number(p.buyPack)||1):1;
    const pack=appPack>1?appPack:(item.pack>1?item.pack:1);
    const etiqueta=appPack>1?p.buyUnit:(item.unit||'bulto');
    if(item.porCaja===true&&pack>1)return{costo:Math.round(unit/pack),pack,porCaja:true,ivaF,etiqueta,base};
    if(item.porCaja===false||pack===1)return{costo:Math.round(unit),pack,porCaja:false,ivaF,etiqueta,base};
    const actual=Number(p.pricePurchase)||0,u=Math.round(unit),c=Math.round(unit/pack);
    const porCaja=actual>0?Math.abs(c-actual)<Math.abs(u-actual):true;
    return{costo:porCaja?c:u,pack,porCaja,ivaF,etiqueta,base};
  }
  // ---------- Bonificaciones: se reparten entre todos los productos de la misma familia ----------
  const valorDe=x=>x.value!=null?x.value:Math.round((x.price||0)*(x.qty||0));
  function claveDe(desc){const w=words(desc).filter(x=>!/^bonif/.test(x)&&!/\d/.test(x)&&x.length>=4);return w[0]||''}
  function enFamilia(desc,key){if(!key)return false;return words(desc).some(w=>w.length>=4&&(w===key||w.startsWith(key)||key.startsWith(w)||lev(w,key)<=1))}
  function calcularGrupos(){
    S.items.forEach(it=>{it._eff=null;it._grupo=null});
    const grupos=[];
    S.items.filter(b=>b.bonus&&!b.omitir).forEach(b=>{
      const key=b.key||claveDe(b.desc);
      let g=grupos.find(x=>x.key===key);
      if(!g){g={key,bonos:[],miembros:S.items.filter(it=>!it.bonus&&!it.omitir&&it.qty>0&&enFamilia(it.desc,key))};grupos.push(g)}
      g.bonos.push(b);
    });
    grupos.forEach(g=>{
      g.qtyPag=g.miembros.reduce((a,x)=>a+x.qty,0);g.qtyBon=g.bonos.reduce((a,x)=>a+(x.qty||0),0);
      g.valPag=g.miembros.reduce((a,x)=>a+valorDe(x),0);g.valBon=g.bonos.reduce((a,x)=>a+(x.value||0),0);
      g.sinBon=g.qtyPag>0?g.valPag/g.qtyPag:0;
      g.prom=(g.qtyPag+g.qtyBon)>0?(g.valPag+g.valBon)/(g.qtyPag+g.qtyBon):0;
      g.off=!!S.off[g.key];
      if(!g.off&&g.miembros.length)g.miembros.forEach(x=>{x._eff=Math.round(g.prom);x._grupo=g});
    });
    S.grupos=grupos;
  }
  function estado(actual,nuevo){
    if(!(actual>0))return{k:'nuevo',txt:'Sin precio de compra en la app'};
    const d=nuevo-actual;if(Math.abs(d)<=Math.max(1,actual*0.005))return{k:'igual',txt:'Igual'};
    const pct=(d/actual*100);
    return{k:d>0?'sube':'baja',txt:(d>0?'⬆️ Subió ':'⬇️ Bajó ')+pesos(Math.abs(d))+' ('+(d>0?'+':'')+pct.toLocaleString('es-CL',{maximumFractionDigits:1})+'%)'};
  }

  // ---------- Lectura de la imagen ----------
  let tessPromise=null;
  function cargarTesseract(){
    if(window.Tesseract)return Promise.resolve(window.Tesseract);
    if(tessPromise)return tessPromise;
    tessPromise=new Promise((ok,fail)=>{const s=document.createElement('script');s.src=TESS;s.onload=()=>window.Tesseract?ok(window.Tesseract):fail(new Error('no cargó'));s.onerror=()=>{tessPromise=null;fail(new Error('Sin conexión para cargar el lector'))};document.head.appendChild(s)});
    return tessPromise;
  }
  async function prepararImagen(file){
    let bmp;
    try{bmp=await createImageBitmap(file,{imageOrientation:'from-image'})}catch(_){bmp=await new Promise((ok,fail)=>{const im=new Image();im.onload=()=>ok(im);im.onerror=fail;im.src=URL.createObjectURL(file)})}
    const W=bmp.width,H=bmp.height,target=Math.min(2400,Math.max(1600,W)),k=target/W;
    const cv=document.createElement('canvas');cv.width=Math.round(W*k);cv.height=Math.round(H*k);
    const cx=cv.getContext('2d',{willReadFrequently:true});cx.drawImage(bmp,0,0,cv.width,cv.height);
    const img=cx.getImageData(0,0,cv.width,cv.height),d=img.data;
    // Blanco y negro con umbral local (aguanta sombras y papel arrugado)
    const w=cv.width,h=cv.height,gray=new Uint8Array(w*h);
    for(let i=0,j=0;j<gray.length;i+=4,j++)gray[j]=(0.299*d[i]+0.587*d[i+1]+0.114*d[i+2])|0;
    const W1=w+1,ii=new Float64Array(W1*(h+1));
    for(let y=0;y<h;y++){let row=0;for(let x=0;x<w;x++){row+=gray[y*w+x];ii[(y+1)*W1+x+1]=ii[y*W1+x+1]+row}}
    const r=Math.round(25*w/2400)||12,C=20;
    for(let y=0;y<h;y++){const y0=Math.max(0,y-r),y1=Math.min(h,y+r+1);for(let x=0;x<w;x++){const x0=Math.max(0,x-r),x1=Math.min(w,x+r+1);
      const sum=ii[y1*W1+x1]-ii[y0*W1+x1]-ii[y1*W1+x0]+ii[y0*W1+x0],mean=sum/((y1-y0)*(x1-x0));
      const v=gray[y*w+x]>mean-C?255:0,k=(y*w+x)*4;d[k]=d[k+1]=d[k+2]=v}}
    cx.putImageData(img,0,0);
    return cv;
  }

  // ---------- Pantalla ----------
  const S={items:[],modo:'neto',modal:null,worker:null,cancelado:false,volverBar:null,grupos:[],off:{}};

  function cerrarTodo(){
    S.cancelado=true;
    try{S.abort&&S.abort.abort('cancelado')}catch(_){}
    try{S.worker&&S.worker.terminate()}catch(_){}
    S.worker=null;
    if(S.modal){S.modal.remove();S.modal=null}
    quitarBarra();
  }
  // Al salir de la revisión, deja el cursor en "Buscar producto", arriba de Productos.
  function irABuscar(){
    try{showView('products')}catch(_){}
    setTimeout(()=>{const q=document.getElementById('productSearch');if(!q)return;window.scrollTo({top:0,behavior:'smooth'});setTimeout(()=>{q.focus({preventScroll:true});try{q.select()}catch(_){}},350)},80);
  }
  function quitarBarra(){if(S.volverBar){S.volverBar.remove();S.volverBar=null}}

  function abrir(){
    if(S.modal){S.modal.classList.remove('hidden');quitarBarra();if(S.items.length)pintarResultados();return}
    S.cancelado=false;
    const m=document.createElement('div');m.className='fp-modal';m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');
    m.innerHTML='<div class="fp-panel"><div class="fp-top"><h2>📷 Revisar precios con la factura</h2></div><div class="fp-body"></div><div class="fp-foot"><button type="button" class="secondary fp-cancel">Salir</button><small class="fp-foot-note">Salir no deshace los precios que ya guardaste.</small></div></div>';
    document.body.appendChild(m);S.modal=m;
    m.querySelector('.fp-cancel').onclick=()=>{const pend=pendientes();if(pend&&!confirm('Quedan '+pend+' precio'+(pend>1?'s':'')+' con cambio sin revisar. ¿Salir igual? Los precios que ya guardaste quedan guardados.'))return;S.items=[];cerrarTodo();irABuscar()};
    pintarInicio();
  }

  // ---------- Gemini (lectura con inteligencia artificial de Google) ----------
  // La clave se guarda SOLO en este teléfono (no empieza con "zipper", así que no va a la nube ni a los respaldos).
  const GEM_KEY='claveGeminiLocal',LECTOR_KEY='lectorFacturaLocal';
  // Primero el modelo rápido (razonamiento mínimo); si falla o tarda, el siguiente.
  const GEM_MODELS=[{m:'gemini-3.5-flash-lite',think:'minimal',seg:45},{m:'gemini-3.8-flash',think:'low',seg:60},{m:'gemini-flash-latest',think:null,seg:60}];
  const leerLS=k=>{try{return localStorage.getItem(k)||''}catch(_){return ''}};
  const ponerLS=(k,v)=>{try{v?localStorage.setItem(k,v):localStorage.removeItem(k)}catch(_){}};
  const GEM_PROMPT='Eres un lector de facturas chilenas de proveedores. Extrae SOLO las líneas de productos de la tabla de detalle. '+
    'No incluyas encabezado, dirección, RUT, giro, observaciones, códigos sueltos, "SON:", totales ni pie de página. '+
    'Para cada línea entrega: descripcion (tal como aparece), cantidad (CANT.), unidad (UNID., ej. DP, BU, CJ, UN), precio_unitario (P.UNITARIO), '+
    'descuento_pesos (DESCTO $, 0 si no hay), valor (columna VALOR o TOTAL de la línea) y es_bonificacion (true si la línea dice BONIF, bonificación o es regalo). '+
    'Números chilenos: el punto separa miles (11.023 = 11023) y la coma separa decimales (6.562,0 = 6562). '+
    'Ojo: en algunas facturas los números están impresos medio renglón más abajo que la descripción; asigna cada fila de números a la descripción correcta, '+
    'comprobando que cantidad × precio_unitario − descuento_pesos = valor. Entrega también monto_neto (Monto Neto de la factura).';
  const GEM_SCHEMA={type:'OBJECT',properties:{lineas:{type:'ARRAY',items:{type:'OBJECT',properties:{descripcion:{type:'STRING'},cantidad:{type:'NUMBER'},unidad:{type:'STRING'},precio_unitario:{type:'NUMBER'},descuento_pesos:{type:'NUMBER'},valor:{type:'NUMBER'},es_bonificacion:{type:'BOOLEAN'}},required:['descripcion','cantidad','precio_unitario','valor']}},monto_neto:{type:'NUMBER'}},required:['lineas']};
  async function fotoJpeg(file){
    let bmp;try{bmp=await createImageBitmap(file,{imageOrientation:'from-image'})}catch(_){bmp=await new Promise((ok,fail)=>{const im=new Image();im.onload=()=>ok(im);im.onerror=fail;im.src=URL.createObjectURL(file)})}
    const k=Math.min(1,2000/Math.max(bmp.width,bmp.height)),cv=document.createElement('canvas');cv.width=Math.round(bmp.width*k);cv.height=Math.round(bmp.height*k);
    cv.getContext('2d').drawImage(bmp,0,0,cv.width,cv.height);return cv.toDataURL('image/jpeg',0.88).split(',')[1];
  }
  async function leerConGemini(file,set){
    const key=leerLS(GEM_KEY);if(!key)throw new Error('Falta la clave de Gemini');
    set('Preparando la foto…',0.1);const b64=await fotoJpeg(file);
    const cuerpo=think=>JSON.stringify({contents:[{parts:[{text:GEM_PROMPT},{inlineData:{mimeType:'image/jpeg',data:b64}}]}],generationConfig:{responseMimeType:'application/json',responseSchema:GEM_SCHEMA,temperature:0,...(think?{thinkingConfig:{thinkingLevel:think}}:{})}});
    let ultimo='';
    for(let n=0;n<GEM_MODELS.length;n++){
      const {m,think,seg}=GEM_MODELS[n];
      if(S.cancelado)return null;
      const ctrl=new AbortController();S.abort=ctrl;
      const t0=Date.now(),tick=setInterval(()=>{const s=Math.round((Date.now()-t0)/1000);set('Gemini está leyendo la factura… '+s+' s'+(n?' (segundo intento)':''),Math.min(0.9,0.2+s/seg*0.7))},1000);
      const corte=setTimeout(()=>ctrl.abort('tiempo'),seg*1000);
      let r;
      try{r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+m+':generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},body:cuerpo(think),signal:ctrl.signal})}
      catch(e){clearInterval(tick);clearTimeout(corte);if(S.cancelado)return null;
        if(ctrl.signal.aborted){ultimo='Gemini tardó demasiado en responder';continue}
        throw new Error('Sin conexión a internet o Google no respondió')}
      clearInterval(tick);clearTimeout(corte);
      if(r.ok){let j,txt='';try{j=await r.json();txt=(j.candidates?.[0]?.content?.parts||[]).filter(x=>!x.thought).map(x=>x.text||'').join('');set('Ordenando las líneas…',0.95);return{json:JSON.parse(txt),texto:txt,modelo:m}}catch(e){ultimo='Gemini respondió algo que no se pudo leer';continue}}
      let msg='';try{msg=(await r.json()).error?.message||''}catch(_){}
      if(r.status===400&&/api key|API_KEY/i.test(msg))throw new Error('La clave de Gemini no es válida. Revísala en ⚙️ Clave de Gemini');
      if(r.status===403)throw new Error('La clave de Gemini no tiene permiso. Crea una nueva en Google AI Studio');
      if(r.status===429){ultimo='Se alcanzó el límite gratis de Gemini por ahora. Espera un rato o usa el lector básico';continue}
      ultimo='Gemini respondió con error '+r.status+(msg?': '+msg:'');
    }
    throw new Error(ultimo||'Gemini no respondió');
  }
  function itemsDeGemini(j){
    const items=(j.lineas||[]).map(l=>{
      const desc=String(l.descripcion||'').trim(),q=Number(l.cantidad)||0,pr=Number(l.precio_unitario)||0,d=Number(l.descuento_pesos)||0;
      let v=Number(l.valor);if(!(v>0)&&q>0&&pr>0)v=q*pr-d;
      const bonus=!!l.es_bonificacion||/\bbonif/.test(nrm(desc));
      const pm=desc.match(/(\d+)\s*x\s*(\d+)\s*x\s*\d/i);
      const sure=q>0&&v>0&&Math.abs(q*pr-d-v)<=Math.max(3,v*0.01);
      return{line:desc,desc,unit:String(l.unidad||'').toUpperCase().replace(/[^A-Z]/g,''),pack:pm?Number(pm[2]):null,bonus,qty:q||null,list:Math.round(pr),disc:Math.round(d),value:v>0?Math.round(v):null,price:q>0&&v>0?Math.round(v/q):Math.round(pr),sure};
    }).filter(x=>x.desc&&(x.qty||x.price));
    return{items,neto:Number(j.monto_neto)>0?Math.round(j.monto_neto):null};
  }

  function pintarInicio(){
    const b=S.modal.querySelector('.fp-body'),key=leerLS(GEM_KEY);
    let lector=leerLS(LECTOR_KEY)||(key?'gemini':'basico');if(lector==='gemini'&&!key)lector='basico';
    b.innerHTML='<p class="fp-note">Saca una foto de la factura que te llegó, <b>derecha, con buena luz y encuadrando la tabla de productos y el Monto Neto</b>. La app la lee y te avisa qué precios cambiaron. <b>No se modifica nada sin que tú lo confirmes.</b></p>'+
      '<label class="fp-modo">Cómo leer la factura:<select class="fp-lector"><option value="gemini"'+(key?'':' disabled')+'>✨ Gemini (más preciso)'+(key?'':' · falta la clave')+'</option><option value="basico">Lector básico (sin clave, menos preciso)</option></select></label>'+
      '<label class="fp-modo">Los precios de la factura vienen:<select class="fp-sel-modo"><option value="neto">Netos (sin IVA) — lo normal en facturas</option><option value="iva">Con IVA incluido</option></select></label>'+
      '<div class="fp-pick"><label class="primary fp-btn">📷 Tomar foto<input type="file" accept="image/*" capture="environment" class="fp-cam" hidden></label><label class="secondary fp-btn">🖼️ Elegir de la galería<input type="file" accept="image/*" class="fp-gal" hidden></label></div>'+
      '<details class="fp-gem"'+(key?'':' open')+'><summary>⚙️ Clave de Gemini '+(key?'<span class="fp-ok">· guardada ✅</span>':'<span class="fp-dudoso">· no configurada</span>')+'</summary>'+
      '<ol class="fp-steps"><li>Abre <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> e inicia sesión con tu cuenta de Google.</li><li>Toca <b>"Create API key"</b> (crear clave) y cópiala.</li><li>Pégala aquí abajo y toca <b>Guardar</b>.</li></ol>'+
      '<input type="password" class="fp-key" placeholder="Pega aquí tu clave (empieza con AIza…)" autocomplete="off" value="'+escH(key)+'">'+
      '<div class="fp-keybtns"><button type="button" class="primary fp-keysave">Guardar clave</button>'+(key?'<button type="button" class="secondary fp-keydel">Borrar clave</button>':'')+'</div>'+
      '<p class="fp-note">La clave queda guardada solo en este teléfono. El plan gratis de Gemini tiene un límite diario que alcanza para tus facturas; Google puede usar las fotos enviadas en el plan gratis para mejorar sus productos.</p></details>';
    const lec=b.querySelector('.fp-lector');lec.value=lector;lec.onchange=()=>ponerLS(LECTOR_KEY,lec.value);
    const sel=b.querySelector('.fp-sel-modo');sel.value=S.modo;sel.onchange=()=>{S.modo=sel.value};
    const go=e=>{const f=e.target.files&&e.target.files[0];e.target.value='';if(f)leer(f,lec.value)};
    b.querySelector('.fp-cam').onchange=go;b.querySelector('.fp-gal').onchange=go;
    b.querySelector('.fp-keysave').onclick=()=>{const v=b.querySelector('.fp-key').value.trim();if(!v){alert('Pega la clave primero.');return}ponerLS(GEM_KEY,v);ponerLS(LECTOR_KEY,'gemini');pintarInicio()};
    const del=b.querySelector('.fp-keydel');if(del)del.onclick=()=>{if(confirm('¿Estás seguro que quieres borrar la clave de Gemini de este teléfono?')){ponerLS(GEM_KEY,'');ponerLS(LECTOR_KEY,'basico');pintarInicio()}};
  }

  async function leer(file,lector){
    const b=S.modal.querySelector('.fp-body');S.cancelado=false;
    b.innerHTML='<div class="fp-progress"><p class="fp-ptxt">Preparando la foto…</p><div class="fp-bar"><i style="width:3%"></i></div></div>';
    const set=(t,p)=>{if(!S.modal)return;const x=S.modal.querySelector('.fp-ptxt'),bar=S.modal.querySelector('.fp-bar i');if(x)x.textContent=t;if(bar&&p!=null)bar.style.width=Math.max(3,Math.round(p*100))+'%'};
    const terminar=(leido,texto)=>{S.inicial={};S.orden=null;const ps=catalogo();S.neto=leido.neto;S.items=leido.items.map(it=>{if(it.bonus)return{...it,id:null,porCaja:null};const m=emparejar(it,ps);return{...it,id:m.id,score:m.score,learned:!!m.learned,porCaja:null}});const usados=new Set(S.items.filter(x=>x.id!=null).map(x=>String(x.id)));S.items.forEach(it=>{if(it.bonus||it.id!=null)return;const c=candidatos(it.desc,ps).find(c=>!usados.has(String(c.p.id))&&c.s>=0.25);if(c){it.id=c.p.id;it.score=c.s;usados.add(String(c.p.id))}});S.texto=texto;S.off={};catalogo().forEach(p=>{S.inicial[String(p.id)]=Number(p.pricePurchase)||0});pintarResultados()};
    try{
      if(lector==='gemini'&&leerLS(GEM_KEY)){
        const r=await leerConGemini(file,set);if(!r||S.cancelado)return;
        S.lectorUsado='Gemini';terminar(itemsDeGemini(r.json),r.texto);return;
      }
      const cv=await prepararImagen(file);if(S.cancelado)return;
      set('Cargando el lector de texto…',0.08);
      const T=await cargarTesseract();if(S.cancelado)return;
      S.worker=await T.createWorker('spa',1,{...TESS_OPT,logger:m=>{if(m.status==='recognizing text')set('Leyendo la factura… '+Math.round(m.progress*100)+'%',0.15+m.progress*0.85);else if(/load|initializ/.test(m.status))set('Preparando el lector… (solo la primera vez tarda más)',0.1)}});
      if(S.cancelado)return;
      await S.worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'});
      const r=await S.worker.recognize(cv);
      try{await S.worker.terminate()}catch(_){}S.worker=null;
      if(S.cancelado)return;
      S.lectorUsado='básico';terminar(parseText(r.data.text),r.data.text);
    }catch(err){
      try{S.worker&&S.worker.terminate()}catch(_){}S.worker=null;
      if(S.cancelado)return;
      b.innerHTML='<div class="fp-warn">No se pudo leer la factura: '+escH(err&&err.message||err)+'.</div><button type="button" class="primary wide fp-retry">Volver a intentar</button>';
      b.querySelector('.fp-retry').onclick=pintarInicio;
    }
  }

  function filaHtml(it,i,ps){
    const p=it.id!=null?ps.find(x=>String(x.id)===String(it.id)):null;
    let calc='',st={k:'sin',txt:'Sin producto asociado'},btn='';
    const u=it.unit||'und';
    const linea=(it.disc?'Lista '+pesos(it.list)+' − descuento = <b>'+pesos(it.price)+'</b> por '+escH(u):'<b>'+pesos(it.price)+'</b> por '+escH(u))+(it._grupo?' · con bonificación <b>'+pesos(it._eff)+'</b>':'');
    if(p){
      const c=costoNuevo(it,p,S.modo);it._nuevo=c.costo;st=estado(Number(p.pricePurchase)||0,c.costo);
      calc='<div class="fp-calc">'+linea+'<br>'+pesos(c.base)+(c.ivaF>1?' + IVA':'')+(c.porCaja?' ÷ '+c.pack+' und':'')+' = <b>'+pesos(c.costo)+'</b> c/u · En la app: <b>'+pesos(p.pricePurchase)+'</b></div>'+
        (c.pack>1?'<label class="fp-mini"><input type="checkbox" class="fp-caja" data-i="'+i+'"'+(c.porCaja?' checked':'')+'> El precio es por '+escH(c.etiqueta)+' de '+c.pack+' und</label>':'');
      const ini=S.inicial&&S.inicial[String(p.id)],ahora=Number(p.pricePurchase)||0;
      if(ini!=null&&ini!==ahora){st={k:'hecho',txt:'✅ Actualizado: '+pesos(ini)+' → '+pesos(ahora)+(st.k==='igual'?'':' (sugerido '+pesos(c.costo)+')')};btn='<button type="button" class="ghost fp-edit" data-i="'+i+'">✏️ Volver a cambiar</button>'}
      else if(it.dejar&&st.k!=='igual'){st={k:'dejado',txt:'👍 Lo dejaste en '+pesos(ahora)+' (la factura sugiere '+pesos(c.costo)+')'};btn='<button type="button" class="ghost fp-undo" data-i="'+i+'">↺ Deshacer</button>'}
      else if(st.k==='sube'||st.k==='baja'||st.k==='nuevo')btn='<div class="fp-acc"><button type="button" class="primary fp-edit" data-i="'+i+'">✏️ Cambiar</button><button type="button" class="secondary fp-keep" data-i="'+i+'">👍 Dejar igual</button></div>';
    }else calc='<div class="fp-calc">'+linea+'</div>';
    const cand=candidatos(it.desc,ps);
    const opts='<option value="">— Elegir producto —</option>'+(p&&!cand.some(c=>String(c.p.id)===String(p.id))?'<option value="'+escH(p.id)+'" selected>'+escH(p.name)+'</option>':'')+cand.map(c=>'<option value="'+escH(c.p.id)+'"'+(p&&String(c.p.id)===String(p.id)?' selected':'')+'>'+escH(c.p.name)+'</option>').join('')+'<option value="__buscar">🔎 Buscar otro…</option><option value="__omitir">No es un producto (ocultar)</option>';
    return '<article class="fp-row fp-'+st.k+'"><div class="fp-desc">🧾 '+escH(it.desc)+(it.qty?' <small>· '+it.qty+' '+escH(u)+'</small>':'')+(it.sure?'':' <small class="fp-dudoso">· no pude leer bien los números: corrige el valor real (VALOR ÷ CANT)</small>')+'</div>'+
      '<div class="fp-match"><select class="fp-prod" data-i="'+i+'">'+opts+'</select><label class="fp-price">'+(it.sure?'Valor real c/':'Precio c/')+escH(u)+'<input type="number" inputmode="numeric" min="0" step="1" class="fp-pin" data-i="'+i+'" value="'+escH(it.price)+'"></label></div>'+
      calc+'<div class="fp-st">'+escH(st.txt)+'</div>'+btn+
      '<div class="fp-rowbtns">'+(it._grupo?'':'<button type="button" class="ghost fp-addbon" data-i="'+i+'">🎁 Falta bonificación</button>')+'<button type="button" class="ghost fp-del" data-i="'+i+'">🗑️ Quitar línea</button></div></article>';
  }

  function grupoHtml(g){
    const u=(g.miembros[0]&&g.miembros[0].unit)||(g.bonos[0]&&g.bonos[0].unit)||'und';
    const manual=g.bonos.filter(b=>b.manual);
    const fam=g.key.charAt(0).toUpperCase()+g.key.slice(1);
    if(!g.miembros.length)return '<div class="fp-grupo fp-grupo-warn">🎁 <b>Bonificación '+escH(fam)+'</b>: '+g.qtyBon+' '+escH(u)+'. No encontré en esta factura los productos que bonifica; no se usa en el cálculo.'+(manual.length?' <button type="button" class="ghost fp-delbon" data-k="'+escH(g.key)+'">Quitar</button>':'')+'</div>';
    return '<div class="fp-grupo'+(g.off?' fp-grupo-off':'')+'"><div>🎁 <b>Bonificación '+escH(fam)+'</b>: '+g.qtyBon+' '+escH(u)+' de regalo'+(manual.length?' ('+manual.reduce((a,b)=>a+b.qty,0)+' agregada'+(manual.length>1?'s':'')+' a mano)':'')+'</div>'+
      '<div class="fp-gcalc">'+g.miembros.map(m=>escH(m.desc)+' · '+m.qty+' '+escH(m.unit||u)).join('<br>')+'</div>'+
      '<div class="fp-gcalc">('+pesos(g.valPag)+(g.valBon?' + '+pesos(g.valBon):'')+') ÷ '+(g.qtyPag+g.qtyBon)+' '+escH(u)+' = <b>'+pesos(g.prom)+'</b> neto por '+escH(u)+' para todos <small>(sin bonificación: '+pesos(g.sinBon)+')</small></div>'+
      '<label class="fp-mini"><input type="checkbox" class="fp-gon" data-k="'+escH(g.key)+'"'+(g.off?'':' checked')+'> Usar esta bonificación en el precio</label>'+
      (manual.length?'<button type="button" class="ghost fp-delbon" data-k="'+escH(g.key)+'">Quitar bonificación agregada a mano</button>':'')+'</div>';
  }

  function cuadreHtml(){
    const suma=S.items.filter(x=>!x.omitir&&!x.manual).reduce((a,x)=>a+(valorDe(x)||0),0);
    if(!S.neto)return '<div class="fp-check fp-check-warn">Suma de las líneas: <b>'+pesos(suma)+'</b>. No pude leer el Monto Neto para comprobar; compáralo con la factura.</div>';
    const ok=Math.abs(suma-S.neto)<=Math.max(5,S.neto*0.002);
    return ok?'<div class="fp-check fp-check-ok">✅ La suma de las líneas ('+pesos(suma)+') cuadra con el Monto Neto de la factura.</div>':
      '<div class="fp-check fp-check-warn">⚠️ La suma de las líneas da <b>'+pesos(suma)+'</b> y el Monto Neto de la factura es <b>'+pesos(S.neto)+'</b>. Corrige las líneas marcadas en naranja con el VALOR ÷ CANT de la factura.</div>';
  }
  function estadoFila(it,ps){
    ps=ps||catalogo();const p=it.id!=null&&ps.find(z=>String(z.id)===String(it.id));if(!p)return 'sin';
    const ini=S.inicial&&S.inicial[String(p.id)],ahora=Number(p.pricePurchase)||0;
    if(ini!=null&&ini!==ahora)return 'hecho';
    const k=estado(ahora,costoNuevo(it,p,S.modo).costo).k;if(k==='igual')return 'igual';
    return it.dejar?'dejado':'pend';
  }
  function pendientes(){if(!S.items||!S.items.length)return 0;calcularGrupos();const ps=catalogo();return S.items.filter(x=>!x.omitir&&!x.bonus&&estadoFila(x,ps)==='pend').length}
  function pintarResultados(){
    if(!S.modal)return;
    calcularGrupos();
    const b=S.modal.querySelector('.fp-body'),ps=catalogo();
    const vis=S.items.map((it,i)=>({it,i})).filter(x=>!x.it.omitir&&!x.it.bonus);
    const rank=x=>{const p=x.it.id!=null&&ps.find(z=>String(z.id)===String(x.it.id));if(!p)return 1;const s=estado(Number(p.pricePurchase)||0,costoNuevo(x.it,p,S.modo).costo).k;return s==='igual'?2:0};
    if(!S.orden)S.orden={};let nextPos=Object.keys(S.orden).length;
    vis.slice().sort((a,b)=>rank(a)-rank(b)).forEach(x=>{if(S.orden[x.i]==null)S.orden[x.i]=nextPos++});
    vis.sort((a,b)=>S.orden[a.i]-S.orden[b.i]); // el orden no cambia mientras revisas
    let cambios=0,iguales=0,sin=0,hechos=0,dejados=0;
    vis.forEach(x=>{const k=estadoFila(x.it,ps);if(k==='pend')cambios++;else if(k==='sin')sin++;else if(k==='hecho')hechos++;else if(k==='dejado')dejados++;else iguales++});
    b.innerHTML=(vis.length?'<div class="fp-sum"><span class="fp-s-cambio">'+cambios+' por revisar</span>'+(hechos?'<span class="fp-s-igual">✅ '+hechos+' actualizado'+(hechos>1?'s':'')+'</span>':'')+(dejados?'<span class="fp-s-sin">👍 '+dejados+' sin cambiar</span>':'')+'<span class="fp-s-igual">'+iguales+' iguales</span><span class="fp-s-sin">'+sin+' sin asociar</span>'+(S.grupos.length?'<span class="fp-s-bon">🎁 '+S.grupos.length+' bonificación'+(S.grupos.length>1?'es':'')+'</span>':'')+'</div>'+
      '<label class="fp-modo">Precios de la factura:<select class="fp-sel-modo"><option value="neto">Netos (sin IVA)</option><option value="iva">Con IVA incluido</option></select></label>'+
      '<p class="fp-note">Leído con: <b>'+escH(S.lectorUsado||'')+'</b></p>'+cuadreHtml()+S.grupos.map(grupoHtml).join('')+
      '<p class="fp-note">El costo real sale del <b>VALOR</b> de cada línea (ya trae el descuento). Las bonificaciones se reparten entre todos los sabores de esa familia. Revisa que cada línea esté asociada al producto correcto; la app recuerda tus asociaciones.</p>'+
      vis.map(x=>filaHtml(x.it,x.i,ps)).join(''):'<div class="fp-warn">No encontré líneas de productos con precio en la foto. Prueba con una foto más cerca, derecha y con buena luz.</div>')+
      '<button type="button" class="secondary wide fp-otra">📷 Leer otra foto</button>'+
      (S.texto?'<details class="fp-raw"><summary>Ver texto leído de la foto</summary><pre>'+escH(S.texto)+'</pre></details>':'');
    const sel=b.querySelector('.fp-sel-modo');if(sel){sel.value=S.modo;sel.onchange=()=>{S.modo=sel.value;pintarResultados()}}
    b.querySelector('.fp-otra').onclick=()=>{S.items=[];S.texto='';S.off={};pintarInicio()};
    b.querySelectorAll('.fp-prod').forEach(s=>s.onchange=()=>{const it=S.items[s.dataset.i];
      if(s.value==='__omitir'){it.omitir=true;pintarResultados();return}
      if(s.value==='__buscar'){buscarProducto(it);return}
      it.id=s.value||null;it.porCaja=null;if(it.id)saveAlias(it.desc,it.id);pintarResultados()});
    b.querySelectorAll('.fp-pin').forEach(inp=>inp.onchange=()=>{const v=Math.round(Number(inp.value));const it=S.items[inp.dataset.i];if(v>0){it.price=v;it.value=it.qty?v*it.qty:null;it.disc=0;it.sure=true;pintarResultados()}});
    b.querySelectorAll('.fp-caja').forEach(c=>c.onchange=()=>{S.items[c.dataset.i].porCaja=c.checked;pintarResultados()});
    b.querySelectorAll('.fp-edit').forEach(btn=>btn.onclick=()=>irAEditar(S.items[btn.dataset.i]));
    b.querySelectorAll('.fp-keep').forEach(btn=>btn.onclick=()=>{S.items[btn.dataset.i].dejar=true;pintarResultados()});
    b.querySelectorAll('.fp-undo').forEach(btn=>btn.onclick=()=>{S.items[btn.dataset.i].dejar=false;pintarResultados()});
    const foot=S.modal.querySelector('.fp-cancel');if(foot)foot.textContent=cambios?'Salir ('+(cambios>1?'quedan ':'queda ')+cambios+' por revisar)':'✔️ Terminar revisión';
    b.querySelectorAll('.fp-del').forEach(btn=>btn.onclick=()=>{S.items[btn.dataset.i].omitir=true;pintarResultados()});
    b.querySelectorAll('.fp-gon').forEach(c=>c.onchange=()=>{S.off[c.dataset.k]=!c.checked;pintarResultados()});
    b.querySelectorAll('.fp-delbon').forEach(btn=>btn.onclick=()=>{S.items=S.items.filter(x=>!(x.manual&&(x.key===btn.dataset.k)));pintarResultados()});
    b.querySelectorAll('.fp-addbon').forEach(btn=>btn.onclick=()=>{const it=S.items[btn.dataset.i];const key=claveDe(it.desc);
      const n=Math.round(Number(prompt('¿Cuántos '+(it.unit||'und')+' de bonificación corresponden a '+(key||it.desc)+'? (por ejemplo, los que llegan en otra factura)','')));
      if(!(n>0))return;S.items.push({desc:'BONIF. agregada a mano · '+(key||it.desc),bonus:true,manual:true,key:key||nrm(it.desc),qty:n,value:0,price:0,unit:it.unit});pintarResultados()});
  }

  function buscarProducto(it){
    const q=prompt('Escribe parte del nombre del producto:',it.desc.split(' ').slice(0,2).join(' '));
    if(!q){pintarResultados();return}
    const ps=catalogo(),found=ps.map(p=>({p,s:sim(q,p.name)+(nrm(p.name).includes(nrm(q))?1:0)})).filter(x=>x.s>0).sort((a,b)=>b.s-a.s);
    if(!found.length){alert('No encontré productos con "'+q+'".');pintarResultados();return}
    it.id=found[0].p.id;it.porCaja=null;saveAlias(it.desc,it.id);pintarResultados();
  }

  function idVisible(rawId){
    const ps=getProducts();
    const v=ps.find(p=>String(p.id)===String(rawId))||ps.find(p=>String(p.baseProductId)===String(rawId));
    return v?v.id:rawId;
  }

  function irAEditar(it){
    const p=catalogo().find(x=>String(x.id)===String(it.id));if(!p)return;
    saveAlias(it.desc,p.id);
    const nuevo=costoNuevo(it,p,S.modo).costo;
    S.modal.classList.add('hidden');
    try{showView('products')}catch(_){}
    editProduct(idVisible(p.id));
    // Barra para volver a la factura, con el precio sugerido a la vista
    quitarBarra();
    const bar=document.createElement('div');bar.className='fp-volver';
    bar.innerHTML='<div><small>Factura · '+escH(p.name)+'</small><b>Nuevo costo: '+pesos(nuevo)+'</b> <span>(antes '+pesos(p.pricePurchase)+')</span><small>Al tocar Guardar vuelves solo a la factura</small></div><div class="fp-vbtns"><button type="button" class="primary fp-vback">↩ Volver a la factura</button><button type="button" class="secondary fp-vx">Terminar</button></div>';
    document.body.appendChild(bar);S.volverBar=bar;
    const volver=()=>{const sv=document.getElementById('saveProduct');if(sv&&S.onSave)sv.removeEventListener('click',S.onSave);S.onSave=null;try{if(typeof resetProductForm==='function')resetProductForm();const c=document.getElementById('cancelProduct');if(c)c.classList.add('hidden')}catch(_){}abrir();setTimeout(()=>{const row=S.modal&&S.modal.querySelector('.fp-edit[data-i="'+S.items.indexOf(it)+'"],.fp-undo[data-i="'+S.items.indexOf(it)+'"]');const art=row&&row.closest('.fp-row');if(art){art.scrollIntoView({block:'center'});art.classList.add('fp-flash')}},150)};
    bar.querySelector('.fp-vback').onclick=volver;
    bar.querySelector('.fp-vx').onclick=()=>{const pend=pendientes();if(pend&&!confirm('Quedan '+pend+' precio'+(pend>1?'s':'')+' de la factura sin revisar. ¿Terminar igual? Los precios que ya guardaste quedan guardados.'))return;const sv=document.getElementById('saveProduct');if(sv&&S.onSave)sv.removeEventListener('click',S.onSave);S.items=[];cerrarTodo();irABuscar()};
    // Al guardar el producto, vuelve solo a la factura con la línea marcada ✅
    const sv=document.getElementById('saveProduct');if(sv){if(S.onSave)sv.removeEventListener('click',S.onSave);
      S.onSave=()=>setTimeout(()=>{const st=(document.getElementById('productStatus')||{}).textContent||'';if(/guardado/i.test(st))volver()},350);
      sv.addEventListener('click',S.onSave)}
    setTimeout(()=>{const inp=document.getElementById('productBuy');if(!inp)return;inp.scrollIntoView({behavior:'smooth',block:'center'});inp.focus({preventScroll:true});try{inp.select()}catch(_){}},450);
  }

  function ponerBoton(){
    const ref=document.getElementById('inventarioContadorBtn')||document.getElementById('inventoryTotals');
    if(!ref||document.getElementById('facturaPreciosBtn'))return;
    const b=document.createElement('button');b.id='facturaPreciosBtn';b.type='button';b.className='secondary wide fp-launch';
    b.textContent='📷 Revisar precios con foto de factura';b.onclick=abrir;
    ref.parentNode.insertBefore(b,ref);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(ponerBoton,0));else setTimeout(ponerBoton,0);
  window.FacturaPrecios={abrir,_test:{parseNum,parseLine,parseText,sim,costoNuevo,estado,S,calcularGrupos,prepararImagen}};
})();
