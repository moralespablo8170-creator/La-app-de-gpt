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
    let t=String(tok).replace(/^\$/,'').replace(/[^\d.,]/g,'');
    if(!t||!/\d/.test(t))return null;
    if(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t))return Number(t.replace(/\./g,'').replace(',','.'));
    if(/^\d{1,3}(,\d{3})+$/.test(t))return Number(t.replace(/,/g,''));
    if(/^\d+,\d{1,2}$/.test(t))return Number(t.replace(',','.'));
    if(/^\d+\.\d{1,2}$/.test(t))return Number(t);
    if(/^\d+$/.test(t))return Number(t);
    return null;
  }
  const SKIP=/\b(total|subtotal|sub total|neto|iva|exento|rut|r\.u\.t|fecha|factura|giro|direccion|comuna|ciudad|telefono|fono|vendedor|condicion|pago|vencimiento|timbre|resolucion|sii|folio|pagina|descuento global|monto|son:|forma de pago|cliente|senor|razon social)\b/;
  function parseLine(raw){
    const line=String(raw||'').replace(/[|_]/g,' ').replace(/\s+/g,' ').trim();
    if(line.length<5)return null;
    const n=nrm(line);
    if(SKIP.test(n))return null;
    const toks=line.split(' ');const nums=[];const words=[];
    toks.forEach((t,i)=>{
      const clean=t.replace(/[^\d.,$]/g,'');
      const onlyDigits=/^\$?[\d.,]+$/.test(t);
      if(onlyDigits&&/^\d{7,}$/.test(clean.replace(/^\$/,'')))return; // códigos de barra / códigos largos
      const v=onlyDigits?parseNum(t):null;
      if(v!=null)nums.push({v,i});else if(/[a-zñáéíóú]{2,}/i.test(t))words.push(t);
      else if(/\d/.test(t)&&/[a-z]/i.test(t))words.push(t); // "45gr", "x12"
    });
    const desc=words.join(' ').trim();
    if(desc.replace(/[^a-zñ]/gi,'').length<3||nums.length<1)return null;
    // Busca cantidad × precio ≈ total (lo más confiable)
    let best=null;
    for(let a=0;a<nums.length;a++)for(let b=a+1;b<nums.length;b++)for(let c=b+1;c<nums.length;c++){
      const q=nums[a].v,p=nums[b].v,t=nums[c].v;
      if(!(q>0&&q<=5000&&p>=1&&t>=p))continue;
      const tol=Math.max(3,t*0.03);
      if(Math.abs(q*p-t)<=tol){if(!best||c>best.c)best={q,p,t,c}}
    }
    if(best)return{line,desc,qty:best.q,price:Math.round(best.p),sure:true};
    // Sin total que cuadre: se toma el penúltimo número (o el único) como precio, a revisar.
    const vals=nums.map(x=>x.v).filter(v=>v>=10);
    if(!vals.length)return null;
    const price=vals.length>=2?vals[vals.length-2]:vals[0];
    return{line,desc,qty:null,price:Math.round(price),sure:false};
  }
  function parseText(text){return String(text||'').split(/\r?\n/).map(parseLine).filter(Boolean)}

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
    const unit=item.price*ivaF;
    const pack=p.buyUnit&&p.buyUnit!=='unidad'?Math.max(1,Number(p.buyPack)||1):1;
    if(item.porCaja===true&&pack>1)return{costo:Math.round(unit/pack),pack,porCaja:true,ivaF};
    if(item.porCaja===false||pack===1)return{costo:Math.round(unit),pack,porCaja:false,ivaF};
    // Automático: lo que quede más cerca del costo actual
    const actual=Number(p.pricePurchase)||0,u=Math.round(unit),c=Math.round(unit/pack);
    const porCaja=actual>0?Math.abs(c-actual)<Math.abs(u-actual):false;
    return{costo:porCaja?c:u,pack,porCaja,ivaF};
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
    for(let i=0;i<d.length;i+=4){let g=0.299*d[i]+0.587*d[i+1]+0.114*d[i+2];g=Math.max(0,Math.min(255,(g-128)*1.5+140));d[i]=d[i+1]=d[i+2]=g}
    cx.putImageData(img,0,0);
    return cv;
  }

  // ---------- Pantalla ----------
  const S={items:[],modo:'neto',modal:null,worker:null,cancelado:false,volverBar:null};

  function cerrarTodo(){
    S.cancelado=true;
    try{S.worker&&S.worker.terminate()}catch(_){}
    S.worker=null;
    if(S.modal){S.modal.remove();S.modal=null}
    quitarBarra();
  }
  function quitarBarra(){if(S.volverBar){S.volverBar.remove();S.volverBar=null}}

  function abrir(){
    if(S.modal){S.modal.classList.remove('hidden');quitarBarra();if(S.items.length)pintarResultados();return}
    S.cancelado=false;
    const m=document.createElement('div');m.className='fp-modal';m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');
    m.innerHTML='<div class="fp-panel"><div class="fp-top"><h2>📷 Revisar precios con la factura</h2></div><div class="fp-body"></div><div class="fp-foot"><button type="button" class="secondary fp-cancel">Cancelar · volver sin cambiar nada</button></div></div>';
    document.body.appendChild(m);S.modal=m;
    m.querySelector('.fp-cancel').onclick=()=>{S.items=[];cerrarTodo()};
    pintarInicio();
  }

  function pintarInicio(){
    const b=S.modal.querySelector('.fp-body');
    b.innerHTML='<p class="fp-note">Saca una foto de la factura que te llegó, con buena luz, derecha y que se vean bien las líneas de productos. La app la lee y te avisa qué precios cambiaron. <b>No se modifica nada sin que tú lo confirmes.</b></p>'+
      '<label class="fp-modo">Los precios de la factura vienen:<select class="fp-sel-modo"><option value="neto">Netos (sin IVA) — lo normal en facturas</option><option value="iva">Con IVA incluido</option></select></label>'+
      '<div class="fp-pick"><label class="primary fp-btn">📷 Tomar foto<input type="file" accept="image/*" capture="environment" class="fp-cam" hidden></label><label class="secondary fp-btn">🖼️ Elegir de la galería<input type="file" accept="image/*" class="fp-gal" hidden></label></div>'+
      '<p class="fp-note">La primera vez necesita internet para descargar el lector de texto (unos 3 MB).</p>';
    const sel=b.querySelector('.fp-sel-modo');sel.value=S.modo;sel.onchange=()=>{S.modo=sel.value};
    const go=e=>{const f=e.target.files&&e.target.files[0];e.target.value='';if(f)leer(f)};
    b.querySelector('.fp-cam').onchange=go;b.querySelector('.fp-gal').onchange=go;
  }

  async function leer(file){
    const b=S.modal.querySelector('.fp-body');S.cancelado=false;
    b.innerHTML='<div class="fp-progress"><p class="fp-ptxt">Preparando la foto…</p><div class="fp-bar"><i style="width:3%"></i></div></div>';
    const set=(t,p)=>{if(!S.modal)return;const x=S.modal.querySelector('.fp-ptxt'),bar=S.modal.querySelector('.fp-bar i');if(x)x.textContent=t;if(bar&&p!=null)bar.style.width=Math.max(3,Math.round(p*100))+'%'};
    try{
      const cv=await prepararImagen(file);if(S.cancelado)return;
      set('Cargando el lector de texto…',0.08);
      const T=await cargarTesseract();if(S.cancelado)return;
      S.worker=await T.createWorker('spa',1,{...TESS_OPT,logger:m=>{if(m.status==='recognizing text')set('Leyendo la factura… '+Math.round(m.progress*100)+'%',0.15+m.progress*0.85);else if(/load|initializ/.test(m.status))set('Preparando el lector… (solo la primera vez tarda más)',0.1)}});
      if(S.cancelado)return;
      await S.worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'});
      const r=await S.worker.recognize(cv);
      try{await S.worker.terminate()}catch(_){}S.worker=null;
      if(S.cancelado)return;
      const ps=catalogo();
      S.items=parseText(r.data.text).map(it=>{const m=emparejar(it,ps);return{...it,id:m.id,score:m.score,learned:!!m.learned,porCaja:null}});
      S.texto=r.data.text;
      pintarResultados();
    }catch(err){
      try{S.worker&&S.worker.terminate()}catch(_){}S.worker=null;
      if(S.cancelado)return;
      b.innerHTML='<div class="fp-warn">No se pudo leer la factura: '+escH(err&&err.message||err)+'.<br>Revisa tu conexión a internet e inténtalo de nuevo.</div><button type="button" class="primary wide fp-retry">Intentar con otra foto</button>';
      b.querySelector('.fp-retry').onclick=pintarInicio;
    }
  }

  function filaHtml(it,i,ps){
    const p=it.id!=null?ps.find(x=>String(x.id)===String(it.id)):null;
    let calc='',st={k:'sin',txt:'Sin producto asociado'},btn='';
    if(p){
      const c=costoNuevo(it,p,S.modo);it._nuevo=c.costo;st=estado(Number(p.pricePurchase)||0,c.costo);
      calc='<div class="fp-calc">Factura '+pesos(it.price)+(c.ivaF>1?' + IVA':'')+(c.porCaja?' ÷ '+c.pack+' und ('+escH(p.buyUnit)+')':'')+' = <b>'+pesos(c.costo)+'</b> c/u · En la app: <b>'+pesos(p.pricePurchase)+'</b></div>'+
        (c.pack>1?'<label class="fp-mini"><input type="checkbox" class="fp-caja" data-i="'+i+'"'+(c.porCaja?' checked':'')+'> El precio de la factura es por '+escH(p.buyUnit)+' de '+c.pack+' und</label>':'');
      if(st.k==='sube'||st.k==='baja'||st.k==='nuevo')btn='<button type="button" class="primary fp-edit" data-i="'+i+'">✏️ Cambiar precio</button>';
    }
    const cand=candidatos(it.desc,ps);
    const opts='<option value="">— Elegir producto —</option>'+(p&&!cand.some(c=>String(c.p.id)===String(p.id))?'<option value="'+escH(p.id)+'" selected>'+escH(p.name)+'</option>':'')+cand.map(c=>'<option value="'+escH(c.p.id)+'"'+(p&&String(c.p.id)===String(p.id)?' selected':'')+'>'+escH(c.p.name)+'</option>').join('')+'<option value="__buscar">🔎 Buscar otro…</option><option value="__omitir">No es un producto (ocultar)</option>';
    return '<article class="fp-row fp-'+st.k+'"><div class="fp-desc">🧾 '+escH(it.desc)+(it.qty?' <small>· '+it.qty+' und</small>':'')+(it.sure?'':' <small class="fp-dudoso">· precio a revisar</small>')+'</div>'+
      '<div class="fp-match"><select class="fp-prod" data-i="'+i+'">'+opts+'</select><label class="fp-price">Precio factura<input type="number" inputmode="numeric" min="0" step="1" class="fp-pin" data-i="'+i+'" value="'+escH(it.price)+'"></label></div>'+
      calc+'<div class="fp-st">'+escH(st.txt)+'</div>'+btn+'</article>';
  }

  function pintarResultados(){
    if(!S.modal)return;
    const b=S.modal.querySelector('.fp-body'),ps=catalogo();
    const vis=S.items.map((it,i)=>({it,i})).filter(x=>!x.it.omitir);
    // Primero los que cambiaron, luego sin producto, luego iguales
    const rank=x=>{const p=x.it.id!=null&&ps.find(z=>String(z.id)===String(x.it.id));if(!p)return 1;const s=estado(Number(p.pricePurchase)||0,costoNuevo(x.it,p,S.modo).costo).k;return s==='igual'?2:0};
    vis.sort((a,b)=>rank(a)-rank(b));
    let cambios=0,iguales=0,sin=0;
    vis.forEach(x=>{const r=rank(x);if(r===0)cambios++;else if(r===1)sin++;else iguales++});
    b.innerHTML=(vis.length?'<div class="fp-sum"><span class="fp-s-cambio">'+cambios+' con cambio</span><span class="fp-s-igual">'+iguales+' iguales</span><span class="fp-s-sin">'+sin+' sin asociar</span></div>'+
      '<label class="fp-modo">Precios de la factura:<select class="fp-sel-modo"><option value="neto">Netos (sin IVA)</option><option value="iva">Con IVA incluido</option></select></label>'+
      '<p class="fp-note">Revisa que cada línea esté asociada al producto correcto y que el precio leído sea el de la factura; puedes corregirlo. La app recuerda tus asociaciones para la próxima factura.</p>'+
      vis.map(x=>filaHtml(x.it,x.i,ps)).join(''):'<div class="fp-warn">No encontré líneas de productos con precio en la foto. Prueba con una foto más cerca, derecha y con buena luz.</div>')+
      '<button type="button" class="secondary wide fp-otra">📷 Leer otra foto</button>'+
      (S.texto?'<details class="fp-raw"><summary>Ver texto leído de la foto</summary><pre>'+escH(S.texto)+'</pre></details>':'');
    const sel=b.querySelector('.fp-sel-modo');if(sel){sel.value=S.modo;sel.onchange=()=>{S.modo=sel.value;pintarResultados()}}
    b.querySelector('.fp-otra').onclick=()=>{S.items=[];S.texto='';pintarInicio()};
    b.querySelectorAll('.fp-prod').forEach(s=>s.onchange=()=>{const it=S.items[s.dataset.i];
      if(s.value==='__omitir'){it.omitir=true;pintarResultados();return}
      if(s.value==='__buscar'){buscarProducto(it);return}
      it.id=s.value||null;it.porCaja=null;if(it.id)saveAlias(it.desc,it.id);pintarResultados()});
    b.querySelectorAll('.fp-pin').forEach(inp=>inp.onchange=()=>{const v=Math.round(Number(inp.value));if(v>0){S.items[inp.dataset.i].price=v;S.items[inp.dataset.i].sure=true;pintarResultados()}});
    b.querySelectorAll('.fp-caja').forEach(c=>c.onchange=()=>{S.items[c.dataset.i].porCaja=c.checked;pintarResultados()});
    b.querySelectorAll('.fp-edit').forEach(btn=>btn.onclick=()=>irAEditar(S.items[btn.dataset.i]));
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
    bar.innerHTML='<div><small>Factura · '+escH(p.name)+'</small><b>Nuevo costo: '+pesos(nuevo)+'</b> <span>(antes '+pesos(p.pricePurchase)+')</span></div><div class="fp-vbtns"><button type="button" class="primary fp-vback">↩ Volver a la factura</button><button type="button" class="secondary fp-vx" aria-label="Terminar revisión">✕</button></div>';
    document.body.appendChild(bar);S.volverBar=bar;
    bar.querySelector('.fp-vback').onclick=()=>{try{if(typeof resetProductForm==='function')resetProductForm();const c=document.getElementById('cancelProduct');if(c)c.classList.add('hidden')}catch(_){}abrir()};
    bar.querySelector('.fp-vx').onclick=()=>{S.items=[];cerrarTodo()};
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
  window.FacturaPrecios={abrir,_test:{parseNum,parseLine,parseText,sim,costoNuevo,estado}};
})();
