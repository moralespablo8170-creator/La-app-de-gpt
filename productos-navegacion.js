// ===== Productos: botón "Subir al inicio" en cada sección =====
// Se agrega al título de cada sección (también a las que se dibujan después, como "Pedidos por recibir"),
// al final de la lista de productos, y como botón flotante cuando bajas mucho en la página.
(function(){
  const vista=()=>document.getElementById('productsView');
  const enProductos=()=>{const v=vista();return !!v&&!v.classList.contains('hidden')};
  function subir(){window.scrollTo({top:0,behavior:'smooth'})}
  function boton(extra){const b=document.createElement('button');b.type='button';b.className='subir-inicio'+(extra?' '+extra:'');b.textContent='⬆️ Subir al inicio';b.onclick=e=>{e.preventDefault();e.stopPropagation();subir()};return b}

  function poner(){
    const v=vista();if(!v)return;
    // Títulos de secciones fijas (formulario de producto, categorías…)
    v.querySelectorAll('.card > .section-title').forEach(st=>{if(!st.querySelector(':scope > .subir-inicio'))st.appendChild(boton())});
    // Secciones que se dibujan después (Pedidos por recibir)
    v.querySelectorAll('.po-panel > h3').forEach(h=>{if(!h.parentNode.querySelector(':scope > .subir-inicio'))h.insertAdjacentElement('afterend',boton('subir-mini'))});
    // Al final de la lista de productos (es larga)
    const inv=document.getElementById('inventoryList');
    if(inv&&!document.getElementById('subirFinLista')){const b=boton('subir-fin');b.id='subirFinLista';inv.insertAdjacentElement('afterend',b)}
  }

  // Botón flotante cuando se baja en Productos
  let flot=null;
  function flotante(){
    if(!flot){flot=document.createElement('button');flot.type='button';flot.id='subirFlotante';flot.className='subir-flotante';flot.setAttribute('aria-label','Subir al inicio');flot.textContent='⬆️';flot.onclick=subir;document.body.appendChild(flot)}
    const ver=enProductos()&&window.scrollY>600&&!document.querySelector('.fp-modal:not(.hidden),.ic-modal');
    flot.classList.toggle('visible',ver);
  }

  function iniciar(){
    poner();flotante();
    const v=vista();
    if(v&&'MutationObserver' in window){let t=null;new MutationObserver(()=>{clearTimeout(t);t=setTimeout(poner,60)}).observe(v,{childList:true,subtree:true})}
    window.addEventListener('scroll',flotante,{passive:true});
    document.addEventListener('click',()=>setTimeout(flotante,50),true);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',iniciar);else iniciar();
  window.subirInicioProductos=subir;
})();
