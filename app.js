/**
 * YERCO DIETÉTICA - SCRIPT PRINCIPAL
 * Firebase Firestore + Filtros jerárquicos + Búsqueda + Orden + Paginación
 */
const WHATSAPP_NUMBER = '5493515314675';
const PRODUCTS_PER_PAGE = 10;
/* optImg devuelve la URL tal cual, a proposito. Redimensionar del lado del servidor
   necesitaria la extension Resize Images de Firebase (no hay ninguna instalada en el
   proyecto) o guardar variantes al subir. Se evaluo y no da: el hero pesa 146 KB y
   mide 886x665, o sea que ya es MAS CHICO que el ancho que se le pedia (1600) y que
   la pantalla donde se muestra a pantalla completa; achicarlo empeoraria la calidad
   sin ahorrar casi nada. Lo que si dolia era otra cosa: Storage lo servia con
   "private, max-age=0" y el navegador se lo bajaba entero en cada visita. Eso ya
   esta arreglado (metadata del objeto + cacheControl al subir desde el panel).

   Las imagenes de PRODUCTO se midieron aparte, las 778 del catalogo: 88,6 MB en
   total, y el problema no era el ancho sino el formato. Los JPG pesaban 20 KB de
   promedio a 600x600, que para una tarjeta de 400 esta bien; los 127 PNG pesaban
   595 KB de promedio y sumaban 73,9 MB, o sea el 16% de las imagenes era el 83%
   del peso, con casos de 1,5 MB para una tarjeta de 400 px. Eran de antes de que
   el panel comprimiera al subir: hoy uploadImage() las pasa por compressImage()
   a WebP y 1200 de ancho maximo, asi que el goteo estaba cortado y lo que quedaba
   era el legado. Se migraron a WebP con la misma receta del panel (78,7 MB -> 2,2 MB)
   y los PNG originales quedaron en Storage de respaldo.

   O sea que aca ya no hay nada que redimensionar: lo que llega esta comprimido al
   subir. Si algun dia se instala la extension Resize Images, este es el lugar. */
function optImg(url,w){return url||'';}
/* Etiqueta corta para un botón del sistema viejo de gramajes.
   Antes el fallback era `h.nombre`, o sea el nombre interno entero: al lado de una
   máscara de grupo de 5 caracteres ("250gr") salía un botón de 25 o más.
   Orden elegido mirando los datos que hay cargados de verdad: los hijos que no
   tienen `gramaje` SÍ tienen `grupoMascara` (los dos casos que existen hoy en la
   base), asi que esa es la primera alternativa. Si tampoco está, se saca el
   peso/volumen del nombre, que es lo único corto y previsible que queda. */
function gramajeLabel(h){
    if(!h)return 'Otra presentación';
    if(h.gramaje)return h.gramaje;
    if(h.grupoMascara)return h.grupoMascara;
    const m=/(\d+(?:[.,]\d+)?)\s*(kilos|kilo|kg|gramos|gramo|grs|gr|g|litros|litro|lts|lt|ml|cc|unidades|unidad|un)\b/i.exec(h.nombre||'');
    if(m)return m[1]+' '+m[2].toLowerCase();
    return 'Otra presentación';
}
/* Boton del producto base en el sistema viejo de gramajes: decia "Base" cuando no tenia
   `gramaje` cargado. Se usa la cantidad del nombre ("200 cc") y "Base" solo si no hay. */
function gramajeBase(p){const l=gramajeLabel(p);return l==='Otra presentación'?'Base':l;}
/* El año del copyright estaba escrito a mano en index.html y habia quedado en 2024.
   No merece un campo en el panel: se saca del reloj y no vuelve a envejecer. */
function initFooterAnio(){const el=document.getElementById('footerAnio');if(el)el.textContent=new Date().getFullYear();}
let productos = [];
let _gruposMeta = {}; // estructura de grupos incluyendo ocultos: { grupoId: { principalOrden, miembros:[{id,orden,oculto,principal}] } }
let carrito = [];
let categoriaActual = 'Todos';
let subcategoriaActual = null;
let ordenPrecio = null;
let ordenAlfa = null;
let busquedaTexto = '';
let paginaActual = 1;

document.addEventListener('DOMContentLoaded', () => {
    initNavbar(); initParticles(); initContactForm(); initCart(); initFooterAnio(); huCinta();
    loadProductsFromFirebase(); cargarSellosTienda(); initScrollAnimations(); initAutoScrollProductos();
    /* Botón atrás/adelante del navegador: abrir o cerrar el producto según la URL */
    window.addEventListener('popstate', () => {
        const path=window.location.pathname;
        const modalAbierto=document.getElementById('productDetailModal')?.classList.contains('show');
        if(path.startsWith('/producto/')){
            const slug=decodeURIComponent(path.replace('/producto/','').replace(/\/$/,''));
            const p=productos.find(x=>x.slug===slug);
            if(p)openProductDetailModal(p.id);
        }else if(modalAbierto){
            /* Cerrar sin volver a tocar el history (ya cambió por el botón atrás) */
            document.getElementById('productDetailModal')?.classList.remove('show');
            document.getElementById('productDetailOverlay')?.classList.remove('show');
            document.body.style.overflow='';
        }
    });
});

function initNavbar() {
    const navbar = document.getElementById('mainNavbar');
    window.addEventListener('scroll', () => { navbar.classList.toggle('scrolled', window.scrollY > 50); updateActiveNavLink(); });
    document.querySelectorAll('.nav-link').forEach(link => {
        link.addEventListener('click', () => { const c = document.querySelector('.navbar-collapse'); if (c.classList.contains('show')) bootstrap.Collapse.getInstance(c)?.hide(); });
    });
}
function updateActiveNavLink() {
    let cur = '';
    document.querySelectorAll('section[id]').forEach(s => { if (window.scrollY >= s.offsetTop - 100 && window.scrollY < s.offsetTop - 100 + s.offsetHeight) cur = s.id; });
    document.querySelectorAll('.nav-link').forEach(l => l.classList.toggle('active', l.getAttribute('href') === '#' + cur));
}

function initParticles() {
    const c = document.getElementById('particles'); if (!c) return;
    if (window.innerWidth < 768) return;
    const count = window.innerWidth < 1200 ? 6 : 10;
    for (let i = 0; i < count; i++) { const p = document.createElement('div'); p.className='particle'; p.style.left=Math.random()*100+'%'; p.style.top=Math.random()*100+'%'; p.style.animationDelay=Math.random()*15+'s'; p.style.animationDuration=(15+Math.random()*10)+'s'; p.style.width=(5+Math.random()*15)+'px'; p.style.height=p.style.width; c.appendChild(p); }
}

/* Los dos platos chicos de la portada muestran productos reales: los primeros
   marcados como populares en el panel que tengan foto y stock. Tocarlos abre la ficha.
   Mientras no responde Firestore quedan como platos vacios con una hoja dibujada. */
function huPlatos(){
    const slots=[document.getElementById('huPlato1'),document.getElementById('huPlato2')];
    if(!slots[0])return;
    const conFoto=productos.filter(p=>p.imagen&&p.stock>0);
    const pop=conFoto.filter(p=>p.popular);
    const lista=(pop.length>=2?pop:conFoto).slice(0,2);
    slots.forEach((s,i)=>{
        const p=lista[i];if(!s||!p)return;
        const nom=p.nombreMostrado||p.nombre;
        s.innerHTML='<button type="button" class="hu-plato-btn" aria-label="Ver '+esc(nom)+'"><img src="'+esc(optImg(p.imagen,300)||p.imagen)+'" alt="" decoding="async" onload="this.classList.add(\'ok\')" onerror="this.remove()"></button>';
        s.querySelector('button').addEventListener('click',()=>openProductDetailModal(p.id));
    });
}
/* La cinta que corre debajo de la portada se arma con textos que ya se editan desde
   el panel (insignia, los dos numeros del hero, las dos insignias de "Nosotros") y,
   si esta activo, el envio gratis de la Configuracion. Asi no aparece ningun dato
   escrito a mano que despues quede desactualizado. */
function huCinta(){
    const el=document.getElementById('huCinta');if(!el)return;
    const t=s=>(s||'').replace(/\s+/g,' ').trim();
    const items=[t(document.querySelector('.hero-badge span')?.textContent)];
    document.querySelectorAll('.hero-stats .stat-item').forEach(s=>{const n=t(s.querySelector('.stat-number')?.textContent),l=t(s.querySelector('.stat-label')?.textContent);if(n||l)items.push((n+' '+l.toLowerCase()).trim());});
    document.querySelectorAll('.trust-badge span').forEach(s=>items.push(t(s.textContent)));
    try{const g=negEnvioGratisDesde();if(isFinite(g)&&g>0)items.push('Envío gratis desde $'+formatPrice(g));}catch(e){}
    const lista=[...new Set(items.filter(Boolean))];
    if(!lista.length)return;
    const uno=lista.map(x=>'<span>'+esc(x)+'</span>').join('');
    /* Dos mitades iguales: la animacion corre media cinta y vuelve a empezar sin salto.
       Cada mitad tiene que ser al menos tan ancha como la pantalla; si no, en monitores
       anchos se veia el final de la cinta y un hueco vacio. Por eso se repite el texto
       las veces necesarias. Solo la primera copia la lee el lector de pantalla. */
    el.innerHTML='<div class="hu-cinta-track">'+uno+'</div>';
    const ancho=el.firstElementChild.getBoundingClientRect().width;
    const veces=ancho>0?Math.min(12,Math.ceil((el.clientWidth+1)/ancho)):1;
    const oculto=s=>s?'<span class="hu-cinta-copia" aria-hidden="true">'+s+'</span>':'';
    el.innerHTML='<div class="hu-cinta-track">'+uno+oculto(uno.repeat(veces-1))+oculto(uno.repeat(veces))+'</div>';
    /* Misma velocidad que con una sola copia: 34 s por cada vuelta del texto */
    el.firstElementChild.style.animationDuration=(34*veces)+'s';
    el.classList.add('anim');
    el.dataset.veces=veces;
    if(!huCinta.escucha){
        huCinta.escucha=true;
        let tm;
        window.addEventListener('resize',()=>{clearTimeout(tm);tm=setTimeout(()=>{
            const w=el.firstElementChild.getBoundingClientRect().width/2/(+el.dataset.veces||1);
            if(w>0&&Math.min(12,Math.ceil((el.clientWidth+1)/w))!==+el.dataset.veces)huCinta();
        },250);});
        /* La fuente definitiva puede llegar despues y cambiar el ancho del texto */
        document.fonts?.ready.then(()=>huCinta());
    }
}
function initContactForm() {
    const form = document.getElementById('contactForm'); if (!form) return;
    form.addEventListener('submit', (e) => { e.preventDefault(); const n=document.getElementById('nombre').value.trim(),em=document.getElementById('email').value.trim(),m=document.getElementById('mensaje').value.trim(); const cap=s=>s?s.charAt(0).toUpperCase()+s.slice(1):s; const msg='Hola! Mi nombre es *'+cap(n)+'*, tengo una consulta:\n\n'+cap(m)+'\n\nMi mail es: '+em; window.open('https://wa.me/'+WHATSAPP_NUMBER+'?text='+encodeURIComponent(msg),'_blank'); form.reset(); if(document.getElementById('chatFloatBox'))document.getElementById('chatFloatBox').classList.remove('show'); if(document.getElementById('chatFloatBtn'))document.getElementById('chatFloatBtn').classList.remove('hide'); });
}

/* ===== SELLOS DE PRODUCTO =====
   "Sin TACC", "Apto vegano"... sobre la foto (pedido de Joaco). Se marcan en el panel
   (admin-sellos.js) y quedan en el producto como `sellos`. Son etiquetas propias de Yerco, no
   los logos oficiales. SELLOS_BASE es gemela de la de admin-sellos.js; los que se crean desde
   el panel vienen de config/sellos. */
const SELLOS_BASE=[{id:'sinTacc',nombre:'Sin TACC',color:'#B7791F'},{id:'vegano',nombre:'Apto vegano',color:'#2C7342'},{id:'sinAzucar',nombre:'Sin azúcar',color:'#2F6FA6'},{id:'keto',nombre:'Apto keto',color:'#7A5BA6'},{id:'kosher',nombre:'Kosher',color:'#1F3A5F'}];
let _sellosPorId={};SELLOS_BASE.forEach(x=>{_sellosPorId[x.id]=x;});
function cargarSellosTienda(){
    if(typeof db==='undefined')return;
    db.collection('config').doc('sellos').get().then(s=>{
        const extra=s.exists&&Array.isArray(s.data().lista)?s.data().lista.filter(x=>x&&x.id&&x.nombre):[];
        if(!extra.length)return;
        extra.forEach(x=>{if(!_sellosPorId[x.id])_sellosPorId[x.id]=x;});
        if(productos.some(p=>(p.sellos||[]).some(id=>extra.some(x=>x.id===id))))aplicarFiltros();
    }).catch(()=>{});
}
/* En la tarjeta entran hasta 2 y "+N"; en la ventana del producto, todos */
function sellosHtml(p,todos){
    const ls=(p.sellos||[]).map(id=>_sellosPorId[id]).filter(Boolean);
    if(!ls.length)return '';
    const ver=todos?ls:ls.slice(0,2);
    return '<div class="sellos'+(todos?' sellos-todos':'')+'">'+ver.map(x=>'<span class="sello" style="--sc:'+esc(x.color||'#475569')+'">'+esc(x.nombre)+'</span>').join('')+
        (ls.length>ver.length?'<span class="sello sello-mas" title="'+esc(ls.slice(2).map(x=>x.nombre).join(', '))+'">+'+(ls.length-ver.length)+'</span>':'')+'</div>';
}

async function loadProductsFromFirebase(retries) {
    if (retries === undefined) retries = 2;
    const loading = document.getElementById('productsLoading'); if (loading) loading.classList.add('show');
    try {
        const snap = await db.collection('productos').get();
        const _todos = snap.docs.map(d => { const r=d.data(); return { id:d.id, nombre:r.nombre||'', nombreMostrado:r.nombreMostrado||null, gramaje:r.gramaje||null, gramajePadreId:r.gramajePadreId||null, grupoId:r.grupoId||null, grupoPrincipal:r.grupoPrincipal===true, grupoMascara:r.grupoMascara||null, grupoOrden:(typeof r.grupoOrden==='number'?r.grupoOrden:999), slug:r.slug||null, sellos:Array.isArray(r.sellos)?r.sellos:[], precio:r.precio||0, descuento:Math.min(100,Math.max(0,r.descuento||0)), stock:r.stock||0, categoria:r.categoria||'', subcategoria:r.subcategoria||null, imagen:r.imagen||null, descripcion:r.descripcion||r.nombre||'', popular:r.popular||false, oculto:r.oculto===true, valoresNutricionales:r.valoresNutricionales||'', imagenesExtra:r.imagenesExtra||[] }; });
        /* Capturar la estructura de los grupos ANTES de filtrar ocultos, para saber el orden
           del principal aunque esté oculto (necesario para elegir la cara del grupo). */
        _gruposMeta = {};
        _todos.forEach(p => {
            if (!p.grupoId || p.gramajePadreId) return;
            if (!_gruposMeta[p.grupoId]) _gruposMeta[p.grupoId] = { principalOrden: null, miembros: [] };
            const ord = (typeof p.grupoOrden === 'number' ? p.grupoOrden : 999);
            _gruposMeta[p.grupoId].miembros.push({ id: p.id, orden: ord, oculto: p.oculto, principal: p.grupoPrincipal === true });
            if (p.grupoPrincipal === true) _gruposMeta[p.grupoId].principalOrden = ord;
        });
        productos = _todos.filter(p => !p.oculto);
        renderCategoryFilters(getCategoriasConSub(productos)); aplicarFiltros(); huPlatos();
        _searchCache.clear();
        /* Sincronizar carrito guardado con productos actuales (precio, stock, disponibilidad) */
        const cambiosCarrito=reconciliarCarrito();
        updateCartUI();
        if(cambiosCarrito.length){avisarCambiosCarrito(cambiosCarrito);}
        /* Si la URL es /producto/{slug}, abrir ese producto */
        abrirProductoDesdeURL();
        abrirCategoriaDesdeURL();
        /* Scroll automático a productos si la URL tiene #productos o si es la carga inicial */
        if(!window._autoScrollDone){
            window._autoScrollDone=true;
            /* Las dos ramas del ternario eran iguales ('productos'), asi que la pagina
               SIEMPRE se bajaba sola al cargar y nadie llegaba a ver el hero. Ahora
               solo baja si la URL lo pide. */
            const target=window.location.hash==='#productos'?'productos':null;
            if(target){
                setTimeout(()=>{const s=document.getElementById(target);if(s)s.scrollIntoView({behavior:'smooth',block:'start'});},600);
            }
        }
    } catch(e) { console.error(e); if(retries>0){setTimeout(()=>loadProductsFromFirebase(retries-1),1500);return;} showToast('Error al cargar productos.','error'); }
    finally { if (loading) loading.classList.remove('show'); }
}


/* Subcategoria "Otros" (pedido de Joaco): los productos de una categoria que no tienen
   subcategoria quedaban visibles solo en "Todo". Se agrupan en "Otros", calculado aca, sin
   tocar los productos. Solo en categorias que YA tienen subcategorias (en una sin ninguna,
   "Otros" seria lo mismo que "Todo"). Si existe una subcategoria que se llama "Otros" de
   verdad, se juntan. Va al final de la fila. La misma regla esta en admin.html (filterSub). */
const SUB_OTROS='Otros';
function esSubOtros(p){return !p.subcategoria||_norm(p.subcategoria)==='otros';}
function getCategoriasConSub(prods) {
    const m = {}, sinSub = {};
    prods.forEach(p => { if(!p.categoria)return; if(!m[p.categoria])m[p.categoria]=new Set(); if(p.subcategoria&&!esSubOtros(p))m[p.categoria].add(p.subcategoria); else if(esSubOtros(p))sinSub[p.categoria]=true; });
    Object.keys(m).forEach(c => { if(m[c].size&&sinSub[c])m[c].add(SUB_OTROS); });
    return m;
}

function _norm(s){return(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');}
/* Levenshtein iterativo - sin recursión, mucho más rápido */
function _levenshtein(a,b){const la=a.length,lb=b.length;if(!la)return lb;if(!lb)return la;if(Math.abs(la-lb)>2)return 3;/* atajo: si difieren mucho en largo, no vale la pena */const row=Array.from({length:lb+1},(_,i)=>i);for(let i=1;i<=la;i++){let prev=i;for(let j=1;j<=lb;j++){const val=a[i-1]===b[j-1]?row[j-1]:1+Math.min(prev,row[j],row[j-1]);row[j-1]=prev;prev=val;}row[lb]=prev;}return row[lb];}
const _STOPWORDS=new Set(['de','la','el','los','las','un','una','unos','unas','con','sin','y','o','en','a','al','del','x']);
/* Cache de textos normalizados por producto */
const _searchCache=new Map();
function _getTexto(p){if(_searchCache.has(p.id))return _searchCache.get(p.id);const t=_norm((p.nombreMostrado||p.nombre)+' '+p.categoria+' '+(p.subcategoria||'')+' '+(p.descripcion||''));_searchCache.set(p.id,t);return t;}
/* Quita plurales y sufijos comunes para comparar raíces (nueces→nuez, aceites→aceit) */
function _raiz(w){w=w.replace(/ces$/,'z');w=w.replace(/es$/,'');w=w.replace(/s$/,'');return w;}
function _matchPalabra(pal,texto){const words=texto.split(/\s+/);/* palabras cortas (<=3 letras): solo match al inicio de alguna palabra, evita falsos positivos como 'te' en 'inTEgral' */if(pal.length<=3){return words.some(w=>w.startsWith(pal));}if(texto.includes(pal))return true;const palR=_raiz(pal);for(const w of words){const wR=_raiz(w);if(wR===palR)return true;if(wR.length>=3&&palR.length>=3&&(wR.startsWith(palR)||palR.startsWith(wR)))return true;/* fuzzy solo para typos en palabras largas */if(pal.length>=5&&Math.abs(w.length-pal.length)<=2&&_levenshtein(pal,w)<=1)return true;}return false;}
function _searchScore(q,p){const texto=_getTexto(p);const palabras=_norm(q).split(/\s+/).filter(w=>w.length>1&&!_STOPWORDS.has(w));if(!palabras.length)return 1;return palabras.every(pal=>_matchPalabra(pal,texto))?1:0;}
/* Debounce: espera 200ms desde el último keystroke antes de filtrar */
let _searchTimer=null;
function onSearchInput(v){busquedaTexto=v;clearTimeout(_searchTimer);_searchTimer=setTimeout(()=>{paginaActual=1;aplicarFiltros();},200);}
function _ordenGrupo(p){ return (typeof p.grupoOrden === 'number' ? p.grupoOrden : 999); }
/* Determina qué presentación (visible) es la "cara" de un grupo en el grid:
   - Si el principal está visible → es la cara.
   - Si el principal está oculto → la siguiente cantidad más grande en el orden (entre las visibles).
   - Si el principal era el más grande y se ocultó → la más grande disponible (la más cercana hacia abajo).
   Cuando el principal vuelve a estar visible, automáticamente vuelve a ser la cara (no tocamos Firestore). */
function _caraDelGrupo(gid){
    const visibles = productos.filter(p => p.grupoId === gid && !p.gramajePadreId);
    if (!visibles.length) return null;
    /* Principal visible → es la cara */
    const principalVisible = visibles.find(p => p.grupoPrincipal === true);
    if (principalVisible) return principalVisible.id;
    /* Principal oculto o inexistente: usar el orden del principal (guardado en la metadata) */
    const meta = _gruposMeta[gid];
    const principalOrden = (meta && meta.principalOrden != null) ? meta.principalOrden : -Infinity;
    /* La siguiente cantidad más grande: menor orden que sea mayor al del principal */
    const masGrandes = visibles.filter(p => _ordenGrupo(p) > principalOrden).sort((a,b) => _ordenGrupo(a)-_ordenGrupo(b));
    if (masGrandes.length) return masGrandes[0].id;
    /* No hay ninguna más grande (el principal era el más grande): tomar la más grande disponible */
    const porOrdenDesc = [...visibles].sort((a,b) => _ordenGrupo(b)-_ordenGrupo(a) || String(a.id).localeCompare(String(b.id)));
    return porOrdenDesc[0].id;
}
function aplicarFiltros() {
    let r = [...productos];
    /* Excluir productos hijos de gramaje: solo se muestran como botones dentro del padre de gramaje */
    r = r.filter(p => !p.gramajePadreId);
    /* Grupos de presentación: en el grid se muestra UNA cara por grupo (ver _caraDelGrupo).
       Esto maneja: principal visible, principal oculto (siguiente más grande), y grupos sin principal. */
    const _caraPorGrupo = {};
    const _gruposVistos = new Set();
    productos.forEach(p => { if (p.grupoId && !p.gramajePadreId) _gruposVistos.add(p.grupoId); });
    _gruposVistos.forEach(gid => { _caraPorGrupo[gid] = _caraDelGrupo(gid); });
    r = r.filter(p => {
        if (!p.grupoId) return true;
        return _caraPorGrupo[p.grupoId] === p.id;
    });
    if (categoriaActual === 'Populares') r = r.filter(p => p.popular === true);
    else if (categoriaActual === 'Ofertas') r = r.filter(p => (p.descuento||0) > 0);
    else if (categoriaActual !== 'Todos') r = r.filter(p => p.categoria === categoriaActual);
    if (subcategoriaActual) r = r.filter(p => subcategoriaActual===SUB_OTROS ? esSubOtros(p) : p.subcategoria === subcategoriaActual);
    if (busquedaTexto) { r=r.filter(p=>_searchScore(busquedaTexto,p)>0); }
    r.sort((a,b)=>{
        /* Por el nombre que ve el cliente: el interno ("-Del Olivo- AC OLIVA...") dejaba la lista desordenada a la vista */
        if(ordenAlfa){const cmp=(a.nombreMostrado||a.nombre||'').trim().localeCompare((b.nombreMostrado||b.nombre||'').trim(),'es',{sensitivity:'base',numeric:true});if(cmp!==0)return ordenAlfa==='asc'?cmp:-cmp;}
        if(ordenPrecio){const cmp=precioFinal(a)-precioFinal(b);if(cmp!==0)return ordenPrecio==='asc'?cmp:-cmp;}
        return 0;
    });
    renderProductsPaginated(r); updateSortButtonUI();
}

function filterByCategory(cat) { categoriaActual=cat; subcategoriaActual=null; paginaActual=1; aplicarFiltros(); }
function filterBySubCategory(cat,sub) { categoriaActual=cat; subcategoriaActual=sub; paginaActual=1; aplicarFiltros(); }
function toggleSortPrice() { ordenAlfa=null; if(!ordenPrecio)ordenPrecio='asc';else if(ordenPrecio==='asc')ordenPrecio='desc';else ordenPrecio='asc'; paginaActual=1; aplicarFiltros(); }
function toggleSortAlfa() { ordenPrecio=null; if(!ordenAlfa)ordenAlfa='asc';else if(ordenAlfa==='asc')ordenAlfa='desc';else ordenAlfa='asc'; paginaActual=1; aplicarFiltros(); }
function updateSortButtonUI() { const b=document.getElementById('sortBtn'),a=document.getElementById('sortAlfaBtn'); if(b){b.innerHTML=ordenPrecio==='desc'?'<i class="bi bi-sort-numeric-down-alt"></i> Mayor precio':'<i class="bi bi-sort-numeric-up"></i> Menor precio';b.style.borderColor=ordenPrecio?'var(--color-primary)':'';b.style.opacity=ordenPrecio?'1':'0.5';} if(a){a.innerHTML=ordenAlfa==='desc'?'<i class="bi bi-sort-alpha-up-alt"></i> Z-A':'<i class="bi bi-sort-alpha-down"></i> A-Z';a.style.borderColor=ordenAlfa?'var(--color-primary)':'';a.style.opacity=ordenAlfa?'1':'0.5';} }

/* Iconos de las categorias (trazo SVG en linea, sin pedir nada a la red). Las
   categorias las carga el comercio desde el panel, asi que no hay una lista fija:
   se elige el icono por palabras del nombre y, si no encaja ninguna, va la hoja. */
const HU_ICONOS={
    hoja:'<path d="M5 19c0-8.5 6-14 14.5-14C19.5 13.5 13.5 19 5 19z"/><path d="M5 19l8.5-8.5"/>',
    nuez:'<path d="M12 3c4.2 3.2 6 7.2 6 11a6 6 0 0 1-12 0c0-3.8 1.8-7.8 6-11z"/><path d="M12 8v9"/>',
    taza:'<path d="M5 10h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 11.5h1.5a2.2 2.2 0 0 1 0 4.4H16"/><path d="M9 3.5c-.9 1.7.9 2.5 0 4.3M12.5 3.5c-.9 1.7.9 2.5 0 4.3"/>',
    trigo:'<path d="M12 21V8"/><path d="M12 8c-2.8 0-4-1.8-4-4.8 2.8 0 4 1.8 4 4.8zM12 8c2.8 0 4-1.8 4-4.8-2.8 0-4 1.8-4 4.8zM12 13c-2.8 0-4-1.8-4-4.8 2.8 0 4 1.8 4 4.8zM12 13c2.8 0 4-1.8 4-4.8-2.8 0-4 1.8-4 4.8zM12 18c-2.8 0-4-1.8-4-4.8 2.8 0 4 1.8 4 4.8zM12 18c2.8 0 4-1.8 4-4.8-2.8 0-4 1.8-4 4.8z"/>',
    vaina:'<path d="M3.5 15.5C7 9 14 6 20.5 6c-.8 6.8-6.8 12.5-14 12.5"/><circle cx="8.5" cy="14" r="1.7"/><circle cx="12.5" cy="11.3" r="1.7"/><circle cx="16.3" cy="8.9" r="1.5"/>',
    gota:'<path d="M12 3s6 6.8 6 11a6 6 0 0 1-12 0c0-4.2 6-11 6-11z"/><path d="M9.5 15a2.6 2.6 0 0 0 2.5 2.4"/>',
    galleta:'<circle cx="12" cy="12" r="8.5"/><circle cx="9" cy="9.5" r="1"/><circle cx="14.5" cy="8.8" r="1"/><circle cx="14" cy="14.5" r="1"/><circle cx="9.3" cy="14.8" r="1"/>',
    semilla:'<ellipse cx="7.5" cy="14" rx="2.6" ry="4" transform="rotate(-25 7.5 14)"/><ellipse cx="15.5" cy="15" rx="2.6" ry="4" transform="rotate(20 15.5 15)"/><ellipse cx="12" cy="7" rx="2.4" ry="3.7"/>',
    etiqueta:'<path d="M3.5 12.5V4h8.5l9 9-8.5 8.5z"/><circle cx="8" cy="8.5" r="1.6"/>',
    estrella:'<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
    grilla:'<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
    bowl:'<path d="M3.5 11h17a8.5 8.5 0 0 1-17 0z"/><path d="M8 8c1.5-1.5 3-1.5 4 0s2.5 1.5 4 0"/>',
    fruta:'<path d="M12 7c-4.5-2-8 1-8 5.5S7 21 12 19c5 2 8-2.5 8-6.5S16.5 5 12 7z"/><path d="M12 7c0-2 1-3.5 3-4"/>',
    frasco:'<rect x="6" y="8" width="12" height="12.5" rx="3"/><path d="M7.5 4.5h9V8h-9z"/><path d="M9 13h6"/>',
    fideo:'<path d="M4 8c2.7-2 5.3 2 8 0s5.3-2 8 0M4 12.5c2.7-2 5.3 2 8 0s5.3-2 8 0M4 17c2.7-2 5.3 2 8 0s5.3-2 8 0"/>',
    capsula:'<rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-35 12 12)"/><path d="M9.6 8.6l4.8 6.8"/>',
    torta:'<path d="M4 20h16v-7H4z"/><path d="M4 15.5c2 1.3 4 1.3 6 0s4-1.3 6 0 3 1 4 .5"/><path d="M12 13V9M12 6.5v.1"/>',
    especia:'<path d="M8 21h8l1-11H7z"/><path d="M8.5 10V7h7v3M10 4h4"/>'
};
function huSvg(k){return '<svg viewBox="0 0 24 24" aria-hidden="true">'+(HU_ICONOS[k]||HU_ICONOS.hoja)+'</svg>';}
function huIconoCategoria(nombre){
    const n=_norm(nombre);
    const reglas=[['aceite','gota'],['arroz','bowl'],['cereal','bowl'],['avena','bowl'],['granola','bowl'],['condiment','especia'],['especia','especia'],['fideo','fideo'],['premezcla','fideo'],['pasta','fideo'],['tropical','fruta'],['desecad','fruta'],['frutas secas','nuez'],['frutos secos','nuez'],['mix','nuez'],['almendra','nuez'],['nuez','nuez'],['mani','nuez'],['harina','trigo'],['fecula','trigo'],['legumbre','vaina'],['reposter','torta'],['semilla','semilla'],['snack','galleta'],['galleta','galleta'],['suplement','capsula'],['regional','frasco'],['miel','frasco'],['endulz','frasco'],['yerba','taza'],['cafe','taza'],['infus','taza'],['te ','taza']];
    for(const [pal,ic] of reglas){if((n+' ').includes(pal))return ic;}
    return 'hoja';
}
function huBotonCategoria(btn, texto, icono, i){
    btn.type='button';
    /* Las categorias se cargan en mayusculas ("FRUTAS SECAS"); debajo de un icono se
       leen mejor en oracion ("Frutas secas"). Si alguna ya viene escrita normal, se
       respeta tal cual. */
    if(texto===texto.toUpperCase())texto=texto.charAt(0)+texto.slice(1).toLowerCase();
    btn.innerHTML='<span class="cat-ic t'+(i%6)+'">'+huSvg(icono)+'</span><span class="cat-lb">'+esc(texto)+'</span>';
}
function renderCategoryFilters(mapa) {
    const container = document.getElementById('categoryFilters'); if (!container) return;
    container.innerHTML = '';
    /* Las subcategorias van en su propio renglon, debajo de la fila deslizable: adentro
       de la fila quedarian apretadas entre los botones. */
    const subHost = document.getElementById('subFiltersHost'); if (subHost) subHost.innerHTML = '';
    let nIc = 0;
    const popBtn = document.createElement('button');
    popBtn.className = 'filter-btn'+(categoriaActual==='Populares'?' active':''); huBotonCategoria(popBtn,'Populares','estrella',nIc++);
    popBtn.addEventListener('click', () => { setActiveFilter(popBtn); hideAllSubFilters(); filterByCategory('Populares'); });
    container.appendChild(popBtn);
    const todosBtn = document.createElement('button');
    todosBtn.className = 'filter-btn'+(categoriaActual==='Todos'?' active':''); huBotonCategoria(todosBtn,'Todos','grilla',nIc++);
    todosBtn.addEventListener('click', () => { setActiveFilter(todosBtn); hideAllSubFilters(); filterByCategory('Todos'); });
    container.appendChild(todosBtn);
    if(productos.some(p=>(p.descuento||0)>0)){
        const ofBtn=document.createElement('button');
        ofBtn.className='filter-btn filter-ofertas'+(categoriaActual==='Ofertas'?' active':'');
        huBotonCategoria(ofBtn,'Ofertas','etiqueta',nIc++);
        ofBtn.addEventListener('click',()=>{setActiveFilter(ofBtn);hideAllSubFilters();subcategoriaActual=null;paginaActual=1;filterByCategory('Ofertas');});
        container.appendChild(ofBtn);
    }
    Object.keys(mapa).sort((a,b)=>{const yA=a.toUpperCase().startsWith('YERBA')?1:0;const yB=b.toUpperCase().startsWith('YERBA')?1:0;if(yA!==yB)return yA-yB;return a.localeCompare(b);}).forEach(cat => {
        const subs = [...mapa[cat]].sort((a,b)=>(a===SUB_OTROS)-(b===SUB_OTROS)||a.localeCompare(b,'es'));
        const wrapper = document.createElement('div'); wrapper.className = 'filter-group';
        const catBtn = document.createElement('button'); catBtn.className = 'filter-btn'; huBotonCategoria(catBtn,cat,huIconoCategoria(cat),nIc++); catBtn.dataset.cat = cat;
        const subRow = document.createElement('div'); subRow.className = 'sub-filters-row';
        if (subs.length > 0) {
            const allBtn = document.createElement('button'); allBtn.className = 'sub-btn active'; allBtn.textContent = 'Todo';
            allBtn.addEventListener('click', () => { subRow.querySelectorAll('.sub-btn').forEach(b=>b.classList.remove('active')); allBtn.classList.add('active'); subcategoriaActual=null; paginaActual=1; aplicarFiltros(); });
            subRow.appendChild(allBtn);
            subs.forEach(sub => {
                const subBtn = document.createElement('button'); subBtn.className = 'sub-btn'; subBtn.textContent = sub;
                subBtn.addEventListener('click', () => { subRow.querySelectorAll('.sub-btn').forEach(b=>b.classList.remove('active')); subBtn.classList.add('active'); filterBySubCategory(cat,sub); });
                subRow.appendChild(subBtn);
            });
        }
        catBtn.addEventListener('click', () => { setActiveFilter(catBtn); hideAllSubFilters(); if(subs.length>0)subRow.classList.add('show'); subcategoriaActual=null; paginaActual=1; filterByCategory(cat); });
        wrapper.appendChild(catBtn);
        if (subs.length > 0) (subHost || wrapper).appendChild(subRow);
        container.appendChild(wrapper);
    });
    huCatsFlechas();
}
/* Flechas de la fila de categorias (en la compu no hay dedo para deslizarla). Solo
   se muestran las que sirven: al principio no hay "anterior" y al final no hay
   "siguiente". */
function huCatsScroll(dir){const c=document.getElementById('categoryFilters');if(c)c.scrollBy({left:dir*Math.max(240,c.clientWidth*0.8),behavior:'smooth'});}
function huCatsFlechas(){
    const c=document.getElementById('categoryFilters'),w=c&&c.parentElement;if(!w||!w.classList.contains('hu-cats'))return;
    const max=c.scrollWidth-c.clientWidth;
    w.classList.toggle('hay-prev',c.scrollLeft>4);
    w.classList.toggle('hay-next',c.scrollLeft<max-4);
    if(!c.dataset.huFlechas){c.dataset.huFlechas='1';c.addEventListener('scroll',huCatsFlechas,{passive:true});window.addEventListener('resize',huCatsFlechas,{passive:true});}
}
function setActiveFilter(btn) { document.querySelectorAll('#categoryFilters .filter-btn').forEach(b=>b.classList.remove('active')); btn.classList.add('active'); }
function hideAllSubFilters() { document.querySelectorAll('.sub-filters-row').forEach(r=>r.classList.remove('show')); }

function formatPrice(v) { const n=Number(v)||0; return n.toLocaleString('es-AR',{minimumFractionDigits:0}); }
/* Precio final que paga el cliente (aplica descuento del producto si tiene) */
function precioFinal(p){const dsc=Math.min(100,Math.max(0,p.descuento||0));return dsc>0?Math.round(p.precio*(1-dsc/100)):p.precio;}
function esc(s){const d=document.createElement('div');d.textContent=s;return d.innerHTML;}

function renderProductsPaginated(list) {
    const totalPages = Math.ceil(list.length / PRODUCTS_PER_PAGE);
    if (paginaActual > totalPages) paginaActual = totalPages || 1;
    const start = (paginaActual - 1) * PRODUCTS_PER_PAGE;
    const end = start + PRODUCTS_PER_PAGE;
    const pageItems = list.slice(start, end);
    renderProducts(pageItems);
    renderPagination(totalPages, list.length);
}

function renderPagination(totalPages, totalItems) {
    const container = document.getElementById('paginationContainer'); if(!container) return;
    if (totalPages <= 1) { container.innerHTML = ''; return; }
    let html = '<div class="pagination-container">';
    html += '<button onclick="goToPage('+(paginaActual-1)+')"'+(paginaActual===1?' disabled':'')+'><i class="bi bi-chevron-left"></i></button>';
    for (let i = 1; i <= totalPages; i++) {
        if (totalPages <= 7 || i === 1 || i === totalPages || (i >= paginaActual - 1 && i <= paginaActual + 1)) {
            html += '<button onclick="goToPage('+i+')"'+(i===paginaActual?' class="active"':'')+'>'+i+'</button>';
        } else if (i === paginaActual - 2 || i === paginaActual + 2) {
            html += '<span style="padding:0 0.3rem;color:var(--color-text-light)">...</span>';
        }
    }
    html += '<button onclick="goToPage('+(paginaActual+1)+')"'+(paginaActual===totalPages?' disabled':'')+'><i class="bi bi-chevron-right"></i></button>';
    html += '</div>';
    html += '<p class="pagination-info">Mostrando '+(((paginaActual-1)*PRODUCTS_PER_PAGE)+1)+' - '+Math.min(paginaActual*PRODUCTS_PER_PAGE, totalItems)+' de '+totalItems+' productos</p>';
    container.innerHTML = html;
}

function goToPage(page) {
    paginaActual = page;
    aplicarFiltros();
    const section = document.getElementById('productos');
    if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderProducts(list) {
    const c = document.getElementById('productsGrid'); if(!c)return;
    if (list.length===0) { c.innerHTML='<div class="empty-products"><i class="bi bi-search" style="font-size:2.5rem;color:var(--color-text-light)"></i><p style="color:var(--color-text-light);margin-top:1rem;font-size:1.05rem">No se encontraron productos</p></div>'; return; }
    c.innerHTML = list.map(p => {
        const ci=carrito.find(i=>i.id===p.id),qty=ci?ci.cantidad:0;
        const img=optImg(p.imagen,400)||'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22300%22%3E%3Crect fill=%22%23e8e0d5%22 width=%22400%22 height=%22300%22/%3E%3Ctext x=%22200%22 y=%22155%22 text-anchor=%22middle%22 fill=%22%23999%22 font-size=%2216%22%3ESin imagen%3C/text%3E%3C/svg%3E';
        const noStock = p.stock === 0;
        const maxOut = qty>=p.stock;
        let btnContent;
        if(noStock){
            btnContent='<span class="atc-text"><i class="bi bi-x-circle"></i> Sin stock</span>';
        }else if(qty===0){
            btnContent='<span class="atc-text"><i class="bi bi-cart-plus"></i> Agregar</span>';
        }else{
            btnContent='<span class="atc-qty-wrap"><button class="atc-qty-btn" onclick="event.stopPropagation();updateProductQuantity(\''+p.id+'\',-1)"><i class="bi bi-dash"></i></button><span class="atc-qty-num">'+qty+'</span><button class="atc-qty-btn" onclick="event.stopPropagation();updateProductQuantity(\''+p.id+'\',1)"'+(maxOut?' disabled':'')+'><i class="bi bi-plus"></i></button></span>';
        }
        const atcTag=qty>0?'div':'button';
        const atcAttrs=qty>0
            ?'class="add-to-cart-btn added"'
            :'class="add-to-cart-btn"'+(noStock?' disabled':'')+' onclick="'+(qty===0?'addToCart(\''+p.id+'\')':'event.stopPropagation()')+'"';
        /* Grupos de presentación (sistema nuevo): miembros del mismo grupoId.
           Se resuelve ANTES que los gramajes porque decide si el sistema viejo se
           dibuja o no (ver el comentario de `hijos`). */
        const miembros=p.grupoId?productos.filter(m=>m.grupoId===p.grupoId).sort((a,b)=>(a.grupoOrden??999)-(b.grupoOrden??999)):[];
        const usaSelectorGrupo=miembros.length>1;
        /* Gramajes asociados (sistema viejo): hijos de este producto.
           Los dos sistemas de presentaciones convivían y la tarjeta los concatenaba
           sin `else`, asi que un producto con grupoId Y ADEMAS hijos gramajePadreId
           mostraba su presentación dos veces: arriba la máscara corta del grupo y
           abajo, debajo del botón Agregar, el nombre interno entero.
           Gana el sistema de grupos: tiene `grupoMascara`, un campo hecho para dar
           una etiqueta corta; el viejo no tiene con qué y por eso caía al nombre. */
        const hijos=usaSelectorGrupo?[]:productos.filter(h=>h.gramajePadreId===p.id);
        const gramajeHTML=hijos.length>0?'<div class="gramaje-btns">'+
            '<button class="gramaje-btn active" onclick="event.stopPropagation();addToCart(\''+p.id+'\')" data-id="'+p.id+'">'+esc(gramajeBase(p))+'</button>'+
            hijos.map(h=>'<button class="gramaje-btn" onclick="event.stopPropagation();addToCart(\''+h.id+'\')" data-id="'+h.id+'">'+esc(gramajeLabel(h))+'</button>').join('')+
            '</div>':'';
        let grupoHTML='';
        if(usaSelectorGrupo){
            grupoHTML='<div class="presentacion-wrap pres-pushdown"><button class="pres-arrow pres-arrow-left" onclick="event.stopPropagation();presScroll(this,-1)" aria-label="Anterior" tabindex="-1"><i class="bi bi-chevron-left"></i></button><div class="presentacion-selector" data-grupo="'+p.grupoId+'" onscroll="presUpdateArrows(this)">'+
                miembros.map(m=>{
                    const lbl=m.grupoMascara||m.gramaje||m.nombre;
                    const act=m.id===p.id?' active':'';
                    return '<button class="presentacion-seg'+act+'" onclick="event.stopPropagation();selectGrupoMiembro(\''+p.id+'\',\''+m.id+'\')" data-id="'+m.id+'">'+esc(lbl)+'</button>';
                }).join('')+
                '</div><button class="pres-arrow pres-arrow-right" onclick="event.stopPropagation();presScroll(this,1)" aria-label="Siguiente" tabindex="-1"><i class="bi bi-chevron-right"></i></button></div>';
            /* Precargar imágenes de las otras presentaciones (diferido) para que el cambio sea instantáneo */
            if('requestIdleCallback' in window){
                requestIdleCallback(()=>{miembros.forEach(m=>{if(m.id!==p.id&&m.imagen){const im=new Image();im.src=optImg(m.imagen,500)||m.imagen;}});});
            }else{
                setTimeout(()=>{miembros.forEach(m=>{if(m.id!==p.id&&m.imagen){const im=new Image();im.src=optImg(m.imagen,500)||m.imagen;}});},1500);
            }
        }
        const dscPct=Math.min(100,Math.max(0,p.descuento||0));
        const nombreDisplay=p.nombreMostrado||p.nombre;
        const badgeDesc=dscPct>0?'<span class="product-discount-ribbon">-'+(p.descuento||0)+'%</span>':'';
        const precioConDesc=dscPct>0?Math.round(p.precio*(1-dscPct/100)):p.precio;
        const precioHtml=dscPct>0
            ?'<span class="product-price product-price-off" onclick="openProductDetailModal(\''+p.id+'\')" style="cursor:pointer"><span class="price-original">$'+formatPrice(p.precio)+'</span> $'+formatPrice(precioConDesc)+'</span>'
            :'<span class="product-price" onclick="openProductDetailModal(\''+p.id+'\')" style="cursor:pointer">$'+formatPrice(p.precio)+'</span>';
        return '<article class="product-card" data-id="'+p.id+'"'+(p.grupoId?' data-grupo="'+p.grupoId+'" data-selected="'+p.id+'"':'')+'>' +
            '<div class="product-image" onclick="openProductDetailModal(\''+p.id+'\')" style="cursor:pointer">' +
            badgeDesc +
            sellosHtml(p) +
            '<div class="img-skeleton"></div>' +
            '<img src="'+esc(img)+'" alt="'+esc(nombreDisplay)+'" loading="lazy" decoding="async" onload="this.style.opacity=1;this.previousElementSibling.style.display=\'none\'" onerror="if(this.dataset.orig&&this.src!==this.dataset.orig){this.src=this.dataset.orig;}else{this.src=\'img/default-product.jpg\';}this.style.opacity=1;this.previousElementSibling.style.display=\'none\'" data-orig="'+esc(p.imagen||'')+'" style="opacity:0;transition:opacity 0.3s">' +
            (noStock?'<span class="product-stock out">Sin stock</span>':'') +
            '</div>' +
            '<div class="product-info">' +
            '<h3 class="product-name" onclick="openProductDetailModal(\''+p.id+'\')" style="cursor:pointer">'+esc(nombreDisplay)+'</h3>' +
            '<div class="product-footer">' +
            precioHtml +
            '</div>' +
            grupoHTML+
            '<'+atcTag+' '+atcAttrs+'>' +
            btnContent +
            '</'+atcTag+'>' +
            gramajeHTML+
            '</div></article>';
    }).join('');
    /* Inicializar las flechas de scroll de los selectores de presentación */
    requestAnimationFrame(presInitArrows);
    scrollAnimProductos();
}

// === CARRITO ===
function initCart() {
    try{const saved=localStorage.getItem('yercoCart'); if(saved){carrito=JSON.parse(saved);updateCartUI();}}catch(e){carrito=[];console.warn('No se pudo cargar el carrito:',e);}
    document.getElementById('cartToggle')?.addEventListener('click',openCart);
    document.getElementById('cartClose')?.addEventListener('click',closeCart);
    document.getElementById('cartOverlay')?.addEventListener('click',closeCart);
    document.getElementById('browseProductsBtn')?.addEventListener('click',()=>closeCart());
    document.getElementById('goToCartBtn')?.addEventListener('click',()=>openCart());
    document.getElementById('checkoutBtn')?.addEventListener('click',checkout);
    document.addEventListener('keydown',e=>{if(e.key==='Escape')closeCart();});
}
function openCart(){document.getElementById('cartSidebar')?.classList.add('show');document.getElementById('cartOverlay')?.classList.add('show');document.body.style.overflow='hidden';}
function closeCart(){cancelClearCart();document.getElementById('cartSidebar')?.classList.remove('show');document.getElementById('cartOverlay')?.classList.remove('show');document.body.style.overflow='';}

function updateProductQuantity(id,ch) {
    if(!clienteAuth&&ch>0){requireLoginToBuy();return;}
    const p=productos.find(x=>x.id===id); if(!p)return;
    let idx=carrito.findIndex(i=>i.id===id);
    if(idx===-1&&ch>0){carrito.push({id:p.id,nombre:p.nombreMostrado||p.nombre,precio:precioFinal(p),precioOriginal:p.precio||0,descuento:Math.min(100,Math.max(0,p.descuento||0)),imagen:p.imagen,cantidad:1});showToast((p.nombreMostrado||p.nombre)+' agregado','success');}
    else if(idx!==-1){const nq=carrito[idx].cantidad+ch;if(nq<=0){carrito.splice(idx,1);showToast((p.nombreMostrado||p.nombre)+' eliminado','info');}else if(nq<=p.stock){carrito[idx].cantidad=nq;}else{showToast('Stock máximo','error');return;}}
    saveCart();updateCartUI();updateProductCard(id);
}
function requireLoginToBuy(){
    showToast('Iniciá sesión para agregar productos','info');
    /* Marcar que venía a comprar - al volver del login (redirect en móvil) se abre el carrito */
    try{sessionStorage.setItem('_intentoCompra','1');}catch(e){}
    /* Abrir el login directamente */
    if(typeof authLogin==='function')authLogin();
}
/* Cambia la card del grupo para mostrar el producto (presentación) seleccionado: título, imagen, precio y botón Agregar */
/* Desplaza el selector de presentaciones al tocar una flecha */
function presScroll(btn, dir){
    const wrap=btn.closest('.presentacion-wrap');
    if(!wrap)return;
    const sel=wrap.querySelector('.presentacion-selector');
    if(!sel)return;
    sel.scrollBy({left:dir*Math.max(120,sel.clientWidth*0.6),behavior:'smooth'});
}
/* Muestra/oculta las flechas según haya contenido para scrollear a cada lado */
function presUpdateArrows(sel){
    const wrap=sel.closest('.presentacion-wrap');
    if(!wrap)return;
    const izq=wrap.querySelector('.pres-arrow-left');
    const der=wrap.querySelector('.pres-arrow-right');
    /* Medir overflow de forma robusta: primero quitar has-overflow para medir en modo "reparto",
       luego decidir. Umbral de 8px para evitar falsos positivos por redondeo. */
    wrap.classList.remove('has-overflow');
    const hayOverflow=sel.scrollWidth>sel.clientWidth+8;
    if(!hayOverflow){
        if(izq)izq.classList.remove('visible');
        if(der)der.classList.remove('visible');
        return;
    }
    wrap.classList.add('has-overflow');
    const atStart=sel.scrollLeft<=2;
    const atEnd=sel.scrollLeft>=sel.scrollWidth-sel.clientWidth-2;
    if(izq)izq.classList.toggle('visible',!atStart);
    if(der)der.classList.toggle('visible',!atEnd);
}
/* Inicializa las flechas de todos los selectores visibles (tras render) */
function presInitArrows(){
    document.querySelectorAll('.presentacion-selector').forEach(sel=>presUpdateArrows(sel));
}
/* Construye el HTML interno del botón Agregar / stepper de cantidad para un producto.
   Unifica la lógica usada en el render inicial y en las actualizaciones. */
function _buildAtcInner(prodId, qty, noStock, maxOut){
    if(noStock){
        return '<span class="atc-text"><i class="bi bi-x-circle"></i> Sin stock</span>';
    }
    if(qty===0){
        return '<span class="atc-text"><i class="bi bi-cart-plus"></i> Agregar</span>';
    }
    return '<span class="atc-qty-wrap"><button class="atc-qty-btn" onclick="event.stopPropagation();updateProductQuantity(\''+prodId+'\',-1)"><i class="bi bi-dash"></i></button><span class="atc-qty-num">'+qty+'</span><button class="atc-qty-btn" onclick="event.stopPropagation();updateProductQuantity(\''+prodId+'\',1)"'+(maxOut?' disabled':'')+'><i class="bi bi-plus"></i></button></span>';
}
/* Reemplaza el botón Agregar de una card por el estado correcto (Agregar o stepper)
   para el producto/presentación indicado. Devuelve el nuevo elemento. */
function _setAtcButton(card, prodId, qty, noStock, maxOut){
    const oldEl=card.querySelector('.add-to-cart-btn');
    if(!oldEl)return null;
    const newTag=qty>0?'div':'button';
    const newEl=document.createElement(newTag);
    newEl.className='add-to-cart-btn'+(qty>0?' added':'');
    if(newTag==='button'){
        newEl.disabled=noStock;
        newEl.setAttribute('onclick', noStock?'event.stopPropagation()':(qty===0?'addToCart(\''+prodId+'\')':'event.stopPropagation()'));
    }
    newEl.innerHTML=_buildAtcInner(prodId, qty, noStock, maxOut);
    oldEl.parentNode.replaceChild(newEl, oldEl);
    return newEl;
}
function selectGrupoMiembro(cardId, miembroId){
    const card=document.querySelector('.product-card[data-id="'+cardId+'"]');
    if(!card)return;
    const m=productos.find(x=>x.id===miembroId);
    if(!m)return;
    /* Actualizar botones activos */
    card.querySelectorAll('.presentacion-seg').forEach(b=>{
        b.classList.toggle('active', b.getAttribute('data-id')===miembroId);
    });
    /* Título */
    const h3=card.querySelector('.product-name');
    if(h3)h3.textContent=m.nombreMostrado||m.nombre;
    /* Imagen: precargar y cambiar con fade suave para evitar el parpadeo */
    const imgEl=card.querySelector('.product-image img');
    if(imgEl){
        const nuevaImg=optImg(m.imagen,500)||m.imagen||'img/default-product.jpg';
        imgEl.alt=m.nombreMostrado||m.nombre;
        imgEl.setAttribute('data-orig',m.imagen||'');
        /* Si es la misma imagen, no hacer nada */
        if(imgEl.src!==nuevaImg && !imgEl.src.endsWith(nuevaImg)){
            const skel=card.querySelector('.img-skeleton');
            if(skel)skel.style.display='none';
            const pre=new Image();
            pre.onload=()=>{imgEl.style.opacity='0';setTimeout(()=>{imgEl.src=nuevaImg;imgEl.style.opacity='1';},120);};
            pre.onerror=()=>{imgEl.src=m.imagen||'img/default-product.jpg';imgEl.style.opacity='1';};
            pre.src=nuevaImg;
        }
    }
    /* Cinta de descuento */
    const imgWrap=card.querySelector('.product-image');
    let ribbon=imgWrap?imgWrap.querySelector('.product-discount-ribbon'):null;
    const dsc=Math.min(100,Math.max(0,m.descuento||0));
    if(imgWrap){
        if(dsc>0){
            if(!ribbon){ribbon=document.createElement('span');ribbon.className='product-discount-ribbon';imgWrap.insertBefore(ribbon,imgWrap.firstChild);}
            ribbon.textContent='-'+dsc+'%';
        }else if(ribbon){ribbon.remove();}
    }
    /* Categoría */
    const catEl=card.querySelector('.product-category');
    if(catEl)catEl.textContent=m.categoria+(m.subcategoria?' - '+m.subcategoria:'');
    /* Precio */
    const footer=card.querySelector('.product-footer');
    if(footer){
        const precioConDesc=dsc>0?Math.round(m.precio*(1-dsc/100)):m.precio;
        footer.innerHTML=dsc>0
            ?'<span class="product-price product-price-off" style="cursor:pointer"><span class="price-original">$'+formatPrice(m.precio)+'</span> $'+formatPrice(precioConDesc)+'</span>'
            :'<span class="product-price" style="cursor:pointer">$'+formatPrice(m.precio)+'</span>';
    }
    /* Botón Agregar / stepper: reflejar el estado del MIEMBRO seleccionado en el carrito */
    const ciMiembro=carrito.find(i=>i.id===miembroId);
    const qtyMiembro=ciMiembro?ciMiembro.cantidad:0;
    const noStockM=m.stock===0;
    const maxOutM=qtyMiembro>=m.stock;
    _setAtcButton(card, miembroId, qtyMiembro, noStockM, maxOutM);
    /* Que el click en imagen/título/precio abra el detalle del miembro seleccionado */
    if(imgWrap)imgWrap.onclick=()=>openProductDetailModal(miembroId);
    if(h3)h3.onclick=()=>openProductDetailModal(miembroId);
    /* Guardar el miembro seleccionado en la card para referencia */
    card.setAttribute('data-selected', miembroId);
    /* Asegurar que el botón seleccionado quede visible en el scroll y actualizar flechas */
    const segActivo=card.querySelector('.presentacion-seg.active');
    if(segActivo&&segActivo.scrollIntoView){
        try{segActivo.scrollIntoView({inline:'nearest',block:'nearest',behavior:'smooth'});}catch(e){}
    }
    const selEl=card.querySelector('.presentacion-selector');
    if(selEl)setTimeout(()=>presUpdateArrows(selEl),350);
}
function addToCart(id) {
    if(!clienteAuth){requireLoginToBuy();return;}
    const p=productos.find(x=>x.id===id); if(!p||p.stock===0)return;
    const existing=carrito.find(i=>i.id===id);
    if(existing){
        if(existing.cantidad<p.stock){existing.cantidad++;}else{showToast('Stock máximo','error');return;}
    }else{
        carrito.push({id:p.id,nombre:p.nombreMostrado||p.nombre,precio:precioFinal(p),precioOriginal:p.precio||0,descuento:Math.min(100,Math.max(0,p.descuento||0)),imagen:p.imagen,cantidad:1});
        showToast((p.nombreMostrado||p.nombre)+' agregado','success');
    }
    saveCart();updateCartUI();updateProductCard(id);
}
function updateProductCard(id) {
    const p=productos.find(x=>x.id===id);if(!p)return;
    /* Buscar la card directamente por su id (caso producto suelto o principal de grupo) */
    let card=document.querySelector('.product-card[data-id="'+id+'"]');
    /* Si no se encontró, el producto puede ser un MIEMBRO de un grupo: la card tiene
       el data-id del principal. Buscar la card cuyo principal comparta el grupoId. */
    if(!card && p.grupoId){
        const cards=document.querySelectorAll('.product-card[data-grupo="'+p.grupoId+'"]');
        if(cards.length)card=cards[0];
    }
    if(!card)return;
    /* Solo actualizar el botón si la presentación actualmente mostrada en la card es este id.
       Si la card muestra otra presentación del grupo, no tocamos su botón. */
    const mostrado=card.getAttribute('data-selected')||card.getAttribute('data-id');
    if(mostrado!==id)return;
    const ci=carrito.find(i=>i.id===id),qty=ci?ci.cantidad:0;
    const noStock=p.stock===0;
    const maxOut=qty>=p.stock;
    _setAtcButton(card, id, qty, noStock, maxOut);
}
function updateCartItemQuantity(id,ch){const p=productos.find(x=>x.id===id),idx=carrito.findIndex(i=>i.id===id);if(idx===-1)return;const stock=p?p.stock:carrito[idx].cantidad;const nq=carrito[idx].cantidad+ch;if(nq<=0)removeFromCart(id);else if(nq<=stock){carrito[idx].cantidad=nq;saveCart();updateCartUI();updateProductCard(id);}else showToast('Stock máximo: '+stock,'error');}
function saveCart(){try{localStorage.setItem('yercoCart',JSON.stringify(carrito));}catch(e){console.warn('No se pudo guardar el carrito:',e);}}

/* Sincroniza el carrito guardado con los productos actuales:
   - actualiza precio, nombre, imagen, descuento al valor actual
   - marca productos que ya no están disponibles (ocultos, eliminados o sin stock)
   - ajusta cantidades que superan el stock disponible
   Devuelve un array con los cambios detectados para avisar al usuario. */
function reconciliarCarrito(){
    if(!carrito.length||!productos.length)return [];
    const cambios=[];
    carrito.forEach(item=>{
        const p=productos.find(x=>x.id===item.id);
        if(!p){
            /* Producto eliminado u oculto (productos solo tiene los visibles) */
            item._noDisponible=true;
            item._motivo='no_disponible';
            cambios.push({nombre:item.nombre,tipo:'no_disponible'});
            return;
        }
        item._noDisponible=false;
        item._motivo=null;
        /* Actualizar datos al valor actual */
        const precioActual=precioFinal(p);
        if(item.precio!==precioActual){cambios.push({nombre:p.nombreMostrado||p.nombre,tipo:'precio',anterior:item.precio,nuevo:precioActual});}
        item.nombre=p.nombreMostrado||p.nombre;
        item.precio=precioActual;
        item.precioOriginal=p.precio||0;
        item.descuento=Math.min(100,Math.max(0,p.descuento||0));
        item.imagen=p.imagen;
        /* Stock */
        if(p.stock<=0){
            item._sinStock=true;
            cambios.push({nombre:item.nombre,tipo:'sin_stock'});
        }else{
            item._sinStock=false;
            if(item.cantidad>p.stock){
                cambios.push({nombre:item.nombre,tipo:'stock_ajustado',nuevo:p.stock});
                item.cantidad=p.stock;
            }
        }
    });
    saveCart();
    return cambios;
}

/* Muestra un aviso al usuario sobre los cambios detectados en su carrito al volver */
function avisarCambiosCarrito(cambios){
    const noDisp=cambios.filter(c=>c.tipo==='no_disponible').length;
    const sinStock=cambios.filter(c=>c.tipo==='sin_stock').length;
    const precios=cambios.filter(c=>c.tipo==='precio').length;
    const stockAjust=cambios.filter(c=>c.tipo==='stock_ajustado').length;
    let msgs=[];
    if(noDisp)msgs.push(noDisp+' producto'+(noDisp>1?'s no disponibles':' no disponible')+' temporalmente');
    if(sinStock)msgs.push(sinStock+' producto'+(sinStock>1?'s sin':' sin')+' stock');
    if(stockAjust)msgs.push('cantidades ajustadas por stock');
    if(precios)msgs.push('precios actualizados');
    if(msgs.length){
        showToast('Tu carrito se actualizó: '+msgs.join(', '),'info');
    }
}
/* Vaciar pide confirmacion dentro del mismo carrito (antes era la ventanita gris del
   navegador, que no se parecia en nada a la tienda). */
function clearCart(){
    if(carrito.length===0)return;
    let bar=document.getElementById('huVaciar');
    if(bar&&bar.classList.contains('show')){cancelClearCart();return;}
    if(!bar){
        bar=document.createElement('div');bar.id='huVaciar';bar.className='hu-vaciar';bar.setAttribute('role','alertdialog');bar.setAttribute('aria-labelledby','huVaciarTxt');
        bar.innerHTML='<div class="hu-vaciar-in"><p id="huVaciarTxt"></p><div class="hu-vaciar-btns"><button type="button" class="hu-vaciar-no" onclick="cancelClearCart()">Cancelar</button><button type="button" class="hu-vaciar-si" onclick="confirmClearCart()"><i class="bi bi-trash3"></i> Sí, vaciar</button></div></div>';
        document.querySelector('#cartSidebar .cart-header')?.after(bar);
    }
    /* Productos distintos, igual que "Subtotal (N productos)" del checkout */
    const n=carrito.length;
    bar.querySelector('p').innerHTML='<strong>¿Vaciar el carrito?</strong> Se van a quitar '+n+(n===1?' producto.':' productos.');
    bar.classList.add('show');document.getElementById('clearCartBtn')?.setAttribute('aria-expanded','true');
    bar.querySelector('.hu-vaciar-no').focus();
}
function cancelClearCart(){document.getElementById('huVaciar')?.classList.remove('show');const b=document.getElementById('clearCartBtn');b?.setAttribute('aria-expanded','false');}
function confirmClearCart(){cancelClearCart();if(carrito.length===0)return;const ids=carrito.map(i=>i.id);carrito=[];saveCart();updateCartUI();ids.forEach(id=>updateProductCard(id));showToast('Carrito vaciado','info');}

let _pdmCurrentImgIdx=0;
let _pdmImages=[];
/* /categoria/xxx: el servidor escribe arriba la pagina de la categoria (para los buscadores)
   con data-categoria = el nombre tal cual esta en los productos. Aca se filtra el catalogo por
   esa categoria tocando su boton, asi queda igual que si el cliente la hubiera elegido. */
function abrirCategoriaDesdeURL(){
    const sec=document.getElementById('seoCategoria');
    if(!sec||!window.location.pathname.startsWith('/categoria/'))return;
    const btn=[...document.querySelectorAll('#categoryFilters .filter-btn')].find(b=>b.dataset.cat===sec.dataset.categoria);
    if(!btn)return;
    btn.click();
    const s=document.getElementById('productos');
    if(s)s.scrollIntoView({behavior:'instant',block:'start'});
}
/* Abre el producto correspondiente al slug de la URL (al entrar directo por /producto/xxx) */
function abrirProductoDesdeURL(){
    const path=window.location.pathname;
    if(!path.startsWith('/producto/'))return;
    const slug=decodeURIComponent(path.replace('/producto/','').replace(/\/$/,''));
    if(!slug)return;
    const p=productos.find(x=>x.slug===slug);
    if(!p){
        showToast('Producto no encontrado','error');
        history.replaceState({},'','/');
        return;
    }
    /* Esperar a que el grid esté renderizado, luego abrir */
    setTimeout(()=>{
        openProductDetailModal(p.id);
        /* Scroll a la sección de productos */
        const s=document.getElementById('productos');
        if(s)s.scrollIntoView({behavior:'instant',block:'start'});
    },300);
}
/* Descripción e info nutricional de la ventana del producto: viñetas "• " como lista, filas
   "Dato: valor" como tabla (una columna por cada "POR ..."), ingredientes y alérgenos en
   recuadros; lo que no sigue el formato sale como antes. Gemela de api/_lib/ficha-texto.js
   (ficha del servidor): si se cambia una, cambiar la otra. */
const FT_SUB=/^(Azúcares totales|Azúcares añadidos|Grasas saturadas|Grasas trans)$/i;
function fichaDescHtml(texto){
    const bloques=String(texto).replace(/\r/g,'').trim().split(/\n\s*\n/);
    let html='',items=[];
    const cerrar=()=>{if(items.length)html+='<ul class="ft-lista">'+items.map(i=>'<li>'+esc(i)+'</li>').join('')+'</ul>';items=[];};
    for(const b of bloques){
        const ls=b.split('\n').map(l=>l.trim()).filter(Boolean);
        if(!ls.length)continue;
        if(ls.every(l=>/^•\s/.test(l))){items.push(...ls.map(l=>l.replace(/^•\s+/,'')));continue;}
        cerrar();
        html+='<p'+(/^Conservar/i.test(ls[0])?' class="ft-conservar"':'')+'>'+ls.map(esc).join('<br>')+'</p>';
    }
    cerrar();
    return html;
}
function fichaVnHtml(texto){
    const ls=String(texto).replace(/\r/g,'').split('\n').map(l=>l.trim());
    let porcion='',modo='';
    const cols=[],secs=[],extra=[];
    for(const l of ls){
        let m;
        if(!l){if(modo!=='tabla')modo='';continue;}
        if(/^PORCI[ÓO]N:$/i.test(l)){modo='porcion';continue;}
        if((m=l.match(/^INFORMACI[ÓO]N NUTRICIONAL POR (.+):$/i))){cols.push({titulo:m[1],filas:[]});modo='tabla';continue;}
        if((m=l.match(/^(INGREDIENTES|AL[ÉE]RGENOS):$/i))){secs.push({alerg:/^AL/i.test(m[1]),txt:[]});modo='sec';continue;}
        if(modo==='porcion'){porcion=porcion?porcion+' '+l:l;continue;}
        if(modo==='sec'){secs[secs.length-1].txt.push(l);continue;}
        if(modo==='tabla'&&(m=l.match(/^([^:]{2,80}):\s*(.+)$/))){cols[cols.length-1].filas.push([m[1],m[2]]);continue;}
        extra.push(l);
    }
    if(!cols.length&&!secs.length)return String(texto).trim().split(/\r?\n/).map(esc).join('<br>');
    let html=porcion?'<p class="ft-porcion">Porción: <strong>'+esc(porcion)+'</strong></p>':'';
    if(cols.length){
        const nombres=[];
        cols.forEach(c=>c.filas.forEach(f=>{if(!nombres.includes(f[0]))nombres.push(f[0]);}));
        const titulo=c=>/^porci[óo]n$/i.test(c.titulo)?'Por porción':'Por '+c.titulo;
        const valor=v=>/^no especificad/i.test(v)?'<span class="ft-nd">No especificado</span>':esc(v).replace(/\s*\(([^)]*kJ)\)/,'<small>$1</small>');
        html+='<table class="ft-tabla"><thead><tr><td></td>'+cols.map(c=>'<th scope="col">'+esc(titulo(c))+'</th>').join('')+'</tr></thead><tbody>'+
            nombres.map(n=>'<tr'+(FT_SUB.test(n)?' class="ft-sub"':'')+'><th scope="row">'+esc(n)+'</th>'+
                cols.map(c=>{const f=c.filas.find(x=>x[0]===n);return '<td>'+(f?valor(f[1]):'')+'</td>';}).join('')+'</tr>').join('')+
            '</tbody></table>';
    }
    if(extra.length)html+='<p class="ft-extra">'+extra.map(esc).join('<br>')+'</p>';
    secs.forEach(s=>{html+='<div class="ft-caja'+(s.alerg?' ft-alergenos':'')+'"><span class="ft-caja-tit">'+(s.alerg?'Alérgenos':'Ingredientes')+'</span><p>'+s.txt.map(esc).join('<br>')+'</p></div>';});
    return html;
}
function openProductDetailModal(id){
    const p=productos.find(x=>x.id===id);if(!p)return;
    /* Actualizar la URL del navegador a /producto/{slug} (sin recargar) */
    if(p.slug){
        const nuevaUrl='/producto/'+p.slug;
        if(window.location.pathname!==nuevaUrl){
            history.pushState({productId:id},'',nuevaUrl);
        }
    }
    /* Construir lista de imagenes: imagen principal + imagenesExtra (del admin) */
    const imgsArr=[];
    if(p.imagen)imgsArr.push(p.imagen);
    if(Array.isArray(p.imagenesExtra))p.imagenesExtra.forEach(u=>{if(u&&!imgsArr.includes(u))imgsArr.push(u);});
    /* Compat con campo viejo "imagenes" si existiera */
    if(Array.isArray(p.imagenes))p.imagenes.forEach(u=>{if(u&&!imgsArr.includes(u))imgsArr.push(u);});
    _pdmImages=imgsArr;
    _pdmCurrentImgIdx=0;
    const ci=carrito.find(i=>i.id===id),qty=ci?ci.cantidad:0;
    const noStock=p.stock===0;
    const maxOut=qty>=p.stock;
    const imgsHtml=_pdmImages.length?_pdmImages.map((url,i)=>'<img src="'+esc(optImg(url,800)||url)+'" class="pdm-img'+(i===0?' active':'')+'" data-idx="'+i+'" alt="'+esc(p.nombre)+'" data-orig="'+esc(url||'')+'" onerror="if(this.dataset.orig&&this.src!==this.dataset.orig){this.src=this.dataset.orig;}else{this.src=\'img/default-product.jpg\';}">').join(''):'<div class="pdm-img-placeholder"><i class="bi bi-image"></i> Sin imagen</div>';
    const carouselNav=_pdmImages.length>1?'<button class="pdm-carousel-btn pdm-prev" onclick="pdmCarouselNav(-1)"><i class="bi bi-chevron-left"></i></button><button class="pdm-carousel-btn pdm-next" onclick="pdmCarouselNav(1)"><i class="bi bi-chevron-right"></i></button><div class="pdm-carousel-dots">'+_pdmImages.map((_,i)=>'<span class="pdm-dot'+(i===0?' active':'')+'" onclick="pdmCarouselGoTo('+i+')"></span>').join('')+'</div>':'';
    let btnContent;
    if(noStock){btnContent='<i class="bi bi-x-circle"></i> Sin stock';}
    else if(qty===0){btnContent='<i class="bi bi-cart-plus"></i> Agregar al carrito';}
    else{btnContent='<span class="pdm-qty-wrap"><button class="pdm-qty-btn" onclick="event.stopPropagation();updateProductQuantity(\''+id+'\',-1);refreshProductDetailModal(\''+id+'\')"><i class="bi bi-dash"></i></button><span class="pdm-qty-num">'+qty+'</span><button class="pdm-qty-btn" onclick="event.stopPropagation();updateProductQuantity(\''+id+'\',1);refreshProductDetailModal(\''+id+'\')"'+(maxOut?' disabled':'')+'><i class="bi bi-plus"></i></button></span>';}
    const desc=p.descripcion||'';
    const vn=p.valoresNutricionales||p.infoNutricional||p.tablaNutricional||'';
    const nombreDisplay=p.nombreMostrado||p.nombre;
    const dscPct=Math.min(100,Math.max(0,p.descuento||0));
    const precioRowHtml=dscPct>0
        ?'<div class="pdm-price-row"><span class="pdm-price product-price-off">$'+formatPrice(Math.round(p.precio*(1-dscPct/100)))+'</span><span class="price-original" style="font-size:1rem">$'+formatPrice(p.precio)+'</span><span style="background:linear-gradient(135deg,#e6a23c,#d97706);color:#fff;font-size:0.72rem;font-weight:800;padding:2px 8px;border-radius:6px;margin-left:6px">-'+(p.descuento||0)+'% OFF</span>'+(noStock?'<span class="pdm-stock-tag">Sin stock</span>':'')+'</div>'
        :'<div class="pdm-price-row"><span class="pdm-price">$'+formatPrice(p.precio)+'</span>'+(noStock?'<span class="pdm-stock-tag">Sin stock</span>':'')+'</div>';
    /* Grupos de presentación: botones que cambian de producto en el modal.
       Igual que en la tarjeta, se resuelve primero porque decide si el sistema
       viejo de gramajes se dibuja. Antes se concatenaban los dos y salían DOS
       secciones "Presentaciones" seguidas. */
    const pdmMiembros=p.grupoId?productos.filter(m=>m.grupoId===p.grupoId).sort((a,b)=>(a.grupoOrden??999)-(b.grupoOrden??999)):[];
    const pdmUsaGrupo=pdmMiembros.length>1;
    let pdmGrupoHtml='';
    if(pdmUsaGrupo){
        pdmGrupoHtml='<div class="pdm-section"><h4>Presentaciones</h4><div class="presentacion-selector">'+
            pdmMiembros.map(m=>{
                const lbl=m.grupoMascara||m.gramaje||m.nombre;
                const act=m.id===p.id?' active':'';
                return '<button class="presentacion-seg'+act+'" onclick="openProductDetailModal(\''+m.id+'\')">'+esc(lbl)+'</button>';
            }).join('')+
            '</div></div>';
    }
    /* Gramajes asociados (sistema viejo): solo si el grupo no se hizo cargo */
    const pdmHijos=pdmUsaGrupo?[]:productos.filter(h=>h.gramajePadreId===p.id);
    const pdmGramajeHtml=pdmHijos.length>0?'<div class="pdm-section"><h4>Presentaciones</h4><div class="gramaje-btns">'+
        '<button class="gramaje-btn active" onclick="addToCart(\''+p.id+'\');showToast(\''+esc((p.nombreMostrado||p.nombre)).replace(/'/g,"")+'\'+\' agregado\',\'success\')">'+esc(gramajeBase(p))+'</button>'+
        pdmHijos.map(h=>'<button class="gramaje-btn" onclick="addToCart(\''+h.id+'\');showToast(\'Agregado\',\'success\')">'+esc(gramajeLabel(h))+'</button>').join('')+
        '</div></div>':'';
    document.getElementById('productDetailBody').innerHTML=
        '<div class="pdm-carousel">'+imgsHtml+carouselNav+'</div>'+
        '<div class="pdm-info">'+
        '<div class="pdm-cat">'+esc(p.categoria||'')+(p.subcategoria?' &middot; '+esc(p.subcategoria):'')+'</div>'+
        '<h2 class="pdm-name">'+esc(nombreDisplay)+'</h2>'+sellosHtml(p,true)+
        precioRowHtml+
        pdmGramajeHtml+
        pdmGrupoHtml+
        (desc?'<div class="pdm-section"><h4>Descripción</h4><div class="ft-desc">'+fichaDescHtml(desc)+'</div></div>':'')+
        (vn?'<div class="pdm-section"><h4>Información nutricional</h4><div class="ft-vn">'+fichaVnHtml(vn)+(/aproximad|orientativ/i.test(vn)?'':'<small class="ft-nota">Valores aproximados de referencia; pueden variar según el lote y la marca.</small>')+'</div></div>':'')+
        (!desc&&!vn?'<div class="pdm-section pdm-no-info"><i class="bi bi-info-circle"></i> Próximamente más información sobre este producto</div>':'')+
        (qty===0||noStock?'<button class="pdm-add-btn'+(noStock?' disabled':'')+'" id="pdmAddBtn-'+id+'" onclick="'+(qty===0&&!noStock?'addToCart(\''+id+'\');refreshProductDetailModal(\''+id+'\')'  :'event.stopPropagation()')+'"'+(noStock?' disabled':'')+'>'+btnContent+'</button>':'<div class="pdm-add-btn added" id="pdmAddBtn-'+id+'">'+btnContent+'</div>')+
        '</div>';
    const footerEl=document.getElementById('productDetailFooter');
    const btnEl=document.getElementById('productDetailBody').querySelector('.pdm-add-btn');
    if(btnEl&&footerEl){footerEl.innerHTML='';footerEl.appendChild(btnEl);}
    document.getElementById('productDetailModal').classList.add('show');
    document.getElementById('productDetailOverlay').classList.add('show');
    document.body.style.overflow='hidden';
}
function refreshProductDetailModal(id){
    /* Solo actualizar el boton (no re-renderizar todo el modal para evitar bugs y perder handlers) */
    const p=productos.find(x=>x.id===id);if(!p)return;
    const btnEl=document.getElementById('pdmAddBtn-'+id)||(document.getElementById('productDetailFooter')&&document.getElementById('productDetailFooter').querySelector('#pdmAddBtn-'+id));
    if(!btnEl)return;
    const ci=carrito.find(i=>i.id===id),qty=ci?ci.cantidad:0;
    const noStock=p.stock===0;
    const maxOut=qty>=p.stock;
    let btnContent,newEl;
    if(noStock){
        btnContent='<i class="bi bi-x-circle"></i> Sin stock';
        newEl='<button class="pdm-add-btn" id="pdmAddBtn-'+id+'" onclick="event.stopPropagation()" disabled>'+btnContent+'</button>';
    }else if(qty===0){
        btnContent='<i class="bi bi-cart-plus"></i> Agregar al carrito';
        newEl='<button class="pdm-add-btn" id="pdmAddBtn-'+id+'" onclick="addToCart(\''+id+'\');refreshProductDetailModal(\''+id+'\')">' +btnContent+'</button>';
    }else{
        btnContent='<span class="pdm-qty-wrap"><button class="pdm-qty-btn" onclick="event.stopPropagation();updateProductQuantity(\''+id+'\',-1);refreshProductDetailModal(\''+id+'\')"><i class="bi bi-dash"></i></button><span class="pdm-qty-num">'+qty+'</span><button class="pdm-qty-btn" onclick="event.stopPropagation();updateProductQuantity(\''+id+'\',1);refreshProductDetailModal(\''+id+'\')"'+(maxOut?' disabled':'')+'><i class="bi bi-plus"></i></button></span>';
        newEl='<div class="pdm-add-btn added" id="pdmAddBtn-'+id+'">'+btnContent+'</div>';
    }
    btnEl.outerHTML=newEl;
}
function closeProductDetailModal(){
    document.getElementById('productDetailModal')?.classList.remove('show');
    document.getElementById('productDetailOverlay')?.classList.remove('show');
    document.body.style.overflow='';
    /* Volver la URL a la raíz si estábamos en una URL de producto */
    if(window.location.pathname.startsWith('/producto/')){
        history.pushState({},'','/');
    }
}
function pdmCarouselNav(delta){
    if(!_pdmImages.length)return;
    _pdmCurrentImgIdx=(_pdmCurrentImgIdx+delta+_pdmImages.length)%_pdmImages.length;
    pdmCarouselGoTo(_pdmCurrentImgIdx);
}
function pdmCarouselGoTo(idx){
    if(!_pdmImages.length)return;
    _pdmCurrentImgIdx=idx;
    document.querySelectorAll('.pdm-img').forEach((el,i)=>el.classList.toggle('active',i===idx));
    document.querySelectorAll('.pdm-dot').forEach((el,i)=>el.classList.toggle('active',i===idx));
}
document.addEventListener('keydown',e=>{
    if(!document.getElementById('productDetailModal')?.classList.contains('show'))return;
    if(e.key==='Escape')closeProductDetailModal();
    else if(e.key==='ArrowLeft')pdmCarouselNav(-1);
    else if(e.key==='ArrowRight')pdmCarouselNav(1);
});

var _huConteo=null; /* var y no let: updateCartUI puede correr antes de llegar a esta linea */
/* ===== CARRITO =====
   Pensado como los carritos de las tiendas que mas venden: cuanto falta para cada meta
   (minimo y envio gratis), cada linea con su presentacion, precio por unidad, descuento y
   subtotal, quitar con "Deshacer", sugerencias para sumar con un toque y un resumen con
   envio y ahorro antes de confirmar. */
function cartLineaOk(i){return !(i._noDisponible||i._sinStock);}
function cartTotales(){
    const ok=carrito.filter(cartLineaOk);
    const unidades=ok.reduce((s,i)=>s+i.cantidad,0);
    const subtotal=ok.reduce((s,i)=>s+i.precio*i.cantidad,0);
    const lista=ok.reduce((s,i)=>s+Math.max(i.precio,i.precioOriginal||i.precio)*i.cantidad,0);
    const envioGratis=negEnvioGratisDesde();
    const envio=!NEGOCIO.haceEnvios?0:(subtotal>=envioGratis?0:negEnvioPrecio());
    return {unidades,subtotal,ahorro:Math.max(0,lista-subtotal),envio,total:subtotal+envio};
}
function updateCartUI() {
    const body=document.getElementById('cartBody'),empty=document.getElementById('cartEmpty'),footer=document.getElementById('cartFooter'),count=document.getElementById('cartCount'),total=document.getElementById('cartTotal'),cta=document.getElementById('ctaCartCount'),ckBtn=document.getElementById('checkoutBtn');
    const T=cartTotales(),ti=T.unidades,tp=T.subtotal;
    if(count)count.textContent=ti;if(cta)cta.textContent=ti;if(total)total.textContent='$'+formatPrice(T.total);
    /* El contador del carrito "salta" cuando sube: confirma que se agrego sin abrir
       nada. No en la primera pasada (carrito guardado de la visita anterior). */
    if(_huConteo!==null&&ti>_huConteo){const cb=document.getElementById('cartToggle');if(cb){cb.classList.remove('hu-bump');void cb.offsetWidth;cb.classList.add('hu-bump');}}
    _huConteo=ti;
    const cuenta=document.getElementById('hcCuenta');
    if(cuenta){const n=carrito.length;cuenta.textContent=n?n+(n===1?' producto':' productos')+(ti!==n?' · '+ti+' unidades':''):'';}
    /* Sin productos no hay nada que vaciar: el boton no aparece */
    document.getElementById('clearCartBtn')?.classList.toggle('d-none',carrito.length===0);
    if(carrito.length===0){cancelClearCart();if(empty)empty.style.display='';if(footer)footer.style.display='none';const it=document.getElementById('hcItems');if(it)it.innerHTML='';}
    else{if(empty)empty.style.display='none';if(footer){footer.style.removeProperty('display');}renderCartItems();}
    if(ckBtn){const min=negMinimo();ckBtn.disabled=carrito.length===0||tp<min;if(min>0&&tp>0&&tp<min){ckBtn.innerHTML='<i class="bi bi-lock"></i> Mínimo $'+formatPrice(min);}else{ckBtn.innerHTML='<i class="bi bi-whatsapp"></i> Confirmar pedido <i class="bi bi-arrow-right hc-flecha"></i>';}}
    cartResumen(T);
    updateShippingBar(tp);
    cartSugerencias();
}
let _hcToque=null; /* ultima linea tocada: su subtotal hace un saltito */
function cartPresentacion(p){if(!p)return '';if(p.grupoId&&p.grupoMascara)return p.grupoMascara;if(p.gramajePadreId||productos.some(h=>h.gramajePadreId===p.id))return gramajeLabel(p)==='Otra presentación'?'':gramajeLabel(p);return '';}
function renderCartItems() {
    const cont=document.getElementById('hcItems');if(!cont)return;
    cont.innerHTML=carrito.map((item,idx)=>{
        const p=productos.find(x=>x.id===item.id);
        const ms=p?p.stock:0;
        const noDisp=item._noDisponible||!p;
        const sinStock=item._sinStock||(p&&p.stock<=0);
        const img=esc(optImg(item.imagen,200)||'img/default-product.jpg');
        const nom=esc(item.nombre);
        const quitar='<button type="button" class="hc-quitar" onclick="removeFromCart(\''+item.id+'\')" aria-label="Quitar '+nom+'"><i class="bi bi-x-lg"></i></button>';
        if(noDisp||sinStock){
            return '<article class="cart-item hc-item cart-item-problema" style="--i:'+idx+'"><span class="hc-thumb"><img src="'+img+'" alt="" style="opacity:.45"></span><div class="hc-info"><div class="hc-top"><h4 class="cart-item-name">'+nom+'</h4>'+quitar+'</div><span class="cart-item-warning">'+(noDisp?'No disponible temporalmente':'Sin stock')+'</span><p class="hc-nota">No se suma al total. Quitalo para seguir.</p></div></article>';
        }
        const pres=cartPresentacion(p);
        const dsc=Math.min(100,Math.max(0,item.descuento||0));
        const bump=_hcToque&&_hcToque.id===item.id&&Date.now()-_hcToque.t<600?' hc-bump':'';
        const menos=item.cantidad<=1
            ?'<button type="button" class="hc-paso" onclick="removeFromCart(\''+item.id+'\')" aria-label="Quitar '+nom+'"><i class="bi bi-trash3"></i></button>'
            :'<button type="button" class="hc-paso" onclick="cartPaso(\''+item.id+'\',-1)" aria-label="Uno menos"><i class="bi bi-dash-lg"></i></button>';
        const mas='<button type="button" class="hc-paso" onclick="cartPaso(\''+item.id+'\',1)" aria-label="Uno más"'+(item.cantidad>=ms?' disabled':'')+'><i class="bi bi-plus-lg"></i></button>';
        const quedan=ms>0&&ms<=5?'<span class="hc-quedan">'+(item.cantidad>=ms?'No hay más stock':'Quedan '+ms)+'</span>':'';
        return '<article class="cart-item hc-item" data-id="'+item.id+'" style="--i:'+idx+'">'+
            '<button type="button" class="hc-thumb" onclick="closeCart();openProductDetailModal(\''+item.id+'\')" aria-label="Ver '+nom+'"><img src="'+img+'" alt="" onerror="this.src=\'img/default-product.jpg\'"></button>'+
            '<div class="hc-info"><div class="hc-top"><h4 class="cart-item-name">'+nom+'</h4>'+quitar+'</div>'+
            '<div class="hc-meta">'+(pres?'<span class="hc-chip">'+esc(pres)+'</span>':'')+(dsc>0?'<span class="hc-chip hc-off">-'+dsc+'%</span>':'')+
            '<span class="hc-unit">$'+formatPrice(item.precio)+' c/u</span>'+(dsc>0&&item.precioOriginal>item.precio?'<s>$'+formatPrice(item.precioOriginal)+'</s>':'')+'</div>'+
            '<div class="hc-bottom"><div class="hc-step">'+menos+'<span class="hc-cant" aria-live="polite">'+item.cantidad+'</span>'+mas+'</div>'+quedan+
            '<span class="hc-sub'+bump+'">$'+formatPrice(item.precio*item.cantidad)+'</span></div></div></article>';
    }).join('');
}
function cartPaso(id,ch){_hcToque={id,t:Date.now()};updateCartItemQuantity(id,ch);}
/* Quitar con "Deshacer" (6 s), en vez de un aviso que no se puede revertir */
let _hcQuitado=null,_hcUndoTO=null;
function removeFromCart(id){
    const idx=carrito.findIndex(i=>i.id===id);if(idx===-1)return;
    _hcQuitado={item:carrito[idx],idx};carrito.splice(idx,1);saveCart();updateCartUI();updateProductCard(id);
    const u=document.getElementById('hcUndo');
    if(u){u.innerHTML='<span>Quitaste <b>'+esc(_hcQuitado.item.nombre)+'</b></span><button type="button" onclick="deshacerQuitar()">Deshacer</button>';u.hidden=false;u.classList.remove('hc-undo-in');void u.offsetWidth;u.classList.add('hc-undo-in');clearTimeout(_hcUndoTO);_hcUndoTO=setTimeout(()=>{u.hidden=true;_hcQuitado=null;},6000);}
    else showToast(_hcQuitado.item.nombre+' eliminado','info');
}
function deshacerQuitar(){
    if(!_hcQuitado)return;const {item,idx}=_hcQuitado;_hcQuitado=null;clearTimeout(_hcUndoTO);
    if(!carrito.some(i=>i.id===item.id))carrito.splice(Math.min(idx,carrito.length),0,item);
    const u=document.getElementById('hcUndo');if(u)u.hidden=true;
    _hcToque={id:item.id,t:Date.now()};saveCart();updateCartUI();updateProductCard(item.id);
}
function cartResumen(T){
    const r=document.getElementById('hcResumen');if(!r)return;
    const free=negEnvioGratisDesde();
    let envio;
    if(!NEGOCIO.haceEnvios)envio='<dd>Retiro en el local</dd>';
    else if(T.envio===0)envio='<dd class="hc-gratis">Gratis</dd>';
    else envio='<dd>$'+formatPrice(T.envio)+'<small>o retirás sin cargo</small></dd>';
    r.innerHTML='<div><dt>Productos</dt><dd>$'+formatPrice(T.subtotal+T.ahorro)+'</dd></div>'+
        (T.ahorro>0?'<div class="hc-ahorro"><dt><i class="bi bi-tag-fill"></i> Ahorrás</dt><dd>-$'+formatPrice(T.ahorro)+'</dd></div>':'')+
        '<div><dt>Envío'+(NEGOCIO.haceEnvios&&isFinite(free)&&T.envio>0?' <small>gratis desde $'+formatPrice(free)+'</small>':'')+'</dt>'+envio+'</div>'+
        ptCarritoHtml(T.subtotal);
}
/* Puntos en el carrito: cuanto suma esta compra y, si ya tiene, que se aplican al confirmar.
   Sin sesion y con el programa prendido, la invitacion a iniciar sesion. La config se pide una
   sola vez aunque no haya sesion (ptIniciar solo corre al loguearse). */
let _ptCfgPedida=false;
function ptCarritoHtml(subtotal){
    if(!_ptCfg){
        if(!_ptCfgPedida&&typeof db!=='undefined'){_ptCfgPedida=true;db.collection('config').doc('puntos').get().then(s=>{if(!_ptCfg)_ptCfg=ptNorm(s.exists?s.data():null);if(carrito.length)updateCartUI();}).catch(()=>{});}
        return '';
    }
    const gana=ptGanaria(subtotal);
    if(!clienteAuth){
        return _ptCfg.activo&&gana>0?'<div class="hc-pts"><dt><i class="bi bi-stars"></i> <a href="#" onclick="authLogin();return false">Iniciá sesión</a> y sumá <b>'+ptFmt(gana)+' puntos</b> con esta compra</dt></div>':'';
    }
    if(!ptHabilitado())return '';
    const saldo=ptSaldo();
    return (gana>0?'<div class="hc-pts"><dt><i class="bi bi-stars"></i> Con esta compra sumás <b>'+ptFmt(gana)+' puntos</b></dt></div>':'')+
        (saldo>0?'<div class="hc-pts"><dt><i class="bi bi-wallet2"></i> Tenés '+ptFmt(saldo)+' puntos ($'+formatPrice(saldo*_ptCfg.valorPunto)+'): los usás al confirmar</dt></div>':'');
}
/* Sugerencias: primero lo de las mismas categorias que ya tiene el carrito, despues los
   populares y las ofertas. Una sola cara por grupo de presentaciones, solo con stock. */
function cartSugerencias(){
    const sec=document.getElementById('hcSug'),row=document.getElementById('hcSugRow');if(!sec||!row)return;
    const enCarrito=new Set(carrito.map(i=>i.id));
    const grupoEn=new Set(carrito.map(i=>productos.find(p=>p.id===i.id)?.grupoId).filter(Boolean));
    const cats=new Set(carrito.map(i=>productos.find(p=>p.id===i.id)?.categoria).filter(Boolean));
    const cand=productos.filter(p=>!enCarrito.has(p.id)&&p.stock>0&&!p.gramajePadreId&&(!p.grupoId||(p.grupoPrincipal&&!grupoEn.has(p.grupoId))));
    const puntaje=p=>(cats.has(p.categoria)?3:0)+(p.popular?2:0)+((p.descuento||0)>0?1:0)+(p.imagen?1:0);
    const lista=cand.map(p=>({p,s:puntaje(p)})).filter(x=>x.s>=2).sort((a,b)=>b.s-a.s||String(a.p.id).localeCompare(String(b.p.id))).slice(0,8).map(x=>x.p);
    if(!lista.length){sec.hidden=true;return;}
    sec.hidden=false;
    document.getElementById('hcSugTit').textContent=carrito.length?'Te puede interesar':'Los más pedidos';
    row.innerHTML=lista.map(p=>{
        const nom=esc(p.nombreMostrado||p.nombre),dsc=Math.min(100,Math.max(0,p.descuento||0));
        return '<div class="hc-sug-card"><button type="button" class="hc-sug-img" onclick="closeCart();openProductDetailModal(\''+p.id+'\')" aria-label="Ver '+nom+'"><img src="'+esc(optImg(p.imagen,200)||'img/default-product.jpg')+'" alt="" loading="lazy" onerror="this.src=\'img/default-product.jpg\'">'+(dsc>0?'<span>-'+dsc+'%</span>':'')+'</button>'+
            '<p>'+nom+'</p><div class="hc-sug-pie"><b>$'+formatPrice(precioFinal(p))+'</b><button type="button" class="hc-sug-add" onclick="cartSumarSug(\''+p.id+'\')" aria-label="Agregar '+nom+'"><i class="bi bi-plus-lg"></i></button></div></div>';
    }).join('');
}
function cartSumarSug(id){_hcToque={id,t:Date.now()};addToCart(id);}

/* ===== CONFIGURACION DEL NEGOCIO (config/pedidos) =====
   El panel guarda ahi haceEnvios / minimoPedido / envioPrecio / envioGratisActivo /
   envioGratisDesde, y hasta ahora la tienda no lo leia: tenia esos mismos numeros
   escritos a mano. Coincidian con los defaults del panel, asi que no se notaba; el
   desfasaje empezaba el dia que el comercio guardara ese formulario, porque el
   cliente iba a seguir viendo el minimo y el envio viejos, y podia pedir envio a
   domicilio con los envios apagados.
   Se lee sin bloquear el render: se pinta con lo cacheado de la visita anterior (o
   con los defaults) y se repinta cuando responde Firestore, igual que siteContent. */
const NEG_DEFAULTS={haceEnvios:true,minimoPedido:30000,envioPrecio:2000,envioGratisActivo:true,envioGratisDesde:100000,envioDistanciaActivo:true};
const NEG_CACHE_KEY='yerco_negocio_v1';
let NEGOCIO=Object.assign({},NEG_DEFAULTS);
function negMinimo(){return Math.max(0,Number(NEGOCIO.minimoPedido)||0);}
function negEnvioPrecio(){if(!NEGOCIO.haceEnvios)return 0;const d=_envioDistVigente();return d?d.precio:Math.max(0,Number(NEGOCIO.envioPrecio)||0);}
/* ===== ENVIO SEGUN LA DISTANCIA =====
   Joaco cobra el envio segun lo lejos que quede la direccion (api/envio.js). La API
   devuelve solo el precio; aca se guarda para la direccion escrita en el checkout. Si la
   persona cambia la direccion, el precio calculado deja de valer hasta recalcular. Si no
   se puede calcular, se cobra el precio fijo de siempre: nunca se frena un pedido. */
let _envioDist={dir:'',estado:'nada',precio:null};   /* estado: nada|calculando|ok|noEncontrada|sinCalculo|error */
let _envioDistTimer=null;
/* mismo limpiado que sanitizeText, para que la direccion que se calcula y la que se guarda sean la misma */
function _normDir(d){return String(d||'').replace(/[<>"'`\x00-\x1F\x7F]/g,'').replace(/\s+/g,' ').trim().toLowerCase();}
function _dirCheckout(){const el=document.getElementById('chkDireccion');return el?el.value:'';}
/* Punto exacto elegido en el mapa (mapa-direccion.js) para la direccion del checkout */
let _chkGeo=null;
/* El precio vale para ESE texto y ESE punto: si cambia cualquiera de los dos, se recalcula */
function _envioClave(dirRaw){return _normDir(dirRaw)+(_chkGeo?'|'+_chkGeo.lat.toFixed(5)+','+_chkGeo.lng.toFixed(5):'');}
function _envioDistVigente(){return (_envioDist.estado==='ok'&&_envioDist.dir===_envioClave(_dirCheckout()))?_envioDist:null;}
function _checkoutAbierto(){const m=document.getElementById('checkoutModal');return !!(m&&m.classList.contains('show'));}
function calcularEnvioDistancia(dirRaw){
    const dir=_normDir(dirRaw);
    const clave=_envioClave(dirRaw);
    if(!NEGOCIO.haceEnvios||NEGOCIO.envioDistanciaActivo===false||dir.length<4){_envioDist={dir:clave,estado:'nada',precio:null};return Promise.resolve(_envioDist);}
    if(_envioDist.dir===clave&&_envioDist.estado!=='error')return _envioDist.promesa||Promise.resolve(_envioDist);
    const st={dir:clave,estado:'calculando',precio:null};
    const _cuerpo=_chkGeo?{dir:dir,lat:_chkGeo.lat,lng:_chkGeo.lng}:{dir:dir};
    _envioDist=st;
    st.promesa=(async()=>{
        try{
            const ctl=new AbortController();const t=setTimeout(()=>ctl.abort(),8000);
            const r=await fetch('/api/envio',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(_cuerpo),signal:ctl.signal});
            clearTimeout(t);
            const j=await r.json().catch(()=>({}));
            if(!r.ok)st.estado='error';
            else if(!j.calculo)st.estado='sinCalculo';
            else if(j.encontrado){st.estado='ok';st.precio=Math.max(0,Number(j.precio)||0);}
            else st.estado='noEncontrada';
        }catch(e){st.estado='error';}
        if(_envioDist===st&&_checkoutAbierto())updateCheckoutResumen();
        return st;
    })();
    if(_checkoutAbierto())updateCheckoutResumen();
    return st.promesa;
}
/* Mientras se escribe se espera a que la persona pare; al salir del campo, ya. */
document.addEventListener('input',e=>{if(e.target&&e.target.id==='chkDireccion'){clearTimeout(_envioDistTimer);_envioDistTimer=setTimeout(()=>{_envioDistTimer=null;calcularEnvioDistancia(e.target.value);},900);updateCheckoutResumen();}});
document.addEventListener('focusout',e=>{if(e.target&&e.target.id==='chkDireccion'){clearTimeout(_envioDistTimer);_envioDistTimer=null;calcularEnvioDistancia(e.target.value);}});
/* Infinity = no hay meta de envio gratis que perseguir (envios apagados o promo apagada) */
function negEnvioGratisDesde(){return (NEGOCIO.haceEnvios&&NEGOCIO.envioGratisActivo)?Math.max(0,Number(NEGOCIO.envioGratisDesde)||0):Infinity;}
function negTipoEntrega(){return NEGOCIO.haceEnvios?(window._chkTipoEntrega==='retiro'?'retiro':'envio'):'retiro';}
function negCostoEnvio(subtotal){return negTipoEntrega()==='retiro'?0:(subtotal>=negEnvioGratisDesde()?0:negEnvioPrecio());}
/* Abrevia un monto para los marcadores de la barra: 30000 -> "30k" */
function negMontoCorto(n){n=Math.round(Number(n)||0);return n>=1000?String(Math.round(n/100)/10).replace('.',',')+'k':String(n);}
function negNormalizar(d){
    if(!d||typeof d!=='object')return null;
    const b=k=>typeof d[k]==='boolean'?d[k]:NEG_DEFAULTS[k];
    const n=k=>{const v=Number(d[k]);return isFinite(v)&&v>=0?v:NEG_DEFAULTS[k];};
    return {haceEnvios:b('haceEnvios'),minimoPedido:n('minimoPedido'),envioPrecio:n('envioPrecio'),envioGratisActivo:b('envioGratisActivo'),envioGratisDesde:n('envioGratisDesde'),envioDistanciaActivo:b('envioDistanciaActivo')};
}
function negAplicar(d){
    const cfg=negNormalizar(d);
    if(!cfg)return;
    NEGOCIO=cfg;
    aplicarModoEnviosTienda();
    huCinta();
    try{updateCartUI();}catch(e){}
    if(document.getElementById('checkoutModal')?.classList.contains('show'))updateCheckoutResumen();
}
/* Con los envios apagados no hay nada que elegir: se esconden la pregunta y los dos
   botones, pero NO la direccion de retiro, que ahi pasa a ser el unico dato util. */
function aplicarModoEnviosTienda(){
    const lbl=document.getElementById('chkEntregaLabel'),tog=document.getElementById('chkEntregaToggle');
    if(lbl)lbl.style.display=NEGOCIO.haceEnvios?'':'none';
    if(tog)tog.style.display=NEGOCIO.haceEnvios?'':'none';
    if(!NEGOCIO.haceEnvios)window._chkTipoEntrega='retiro';
}
async function loadNegocioCfg(){
    try{const raw=localStorage.getItem(NEG_CACHE_KEY);if(raw)negAplicar(JSON.parse(raw));}catch(e){}
    try{
        const snap=await db.collection('config').doc('pedidos').get();
        if(!snap.exists)return;
        negAplicar(snap.data());
        try{localStorage.setItem(NEG_CACHE_KEY,JSON.stringify(NEGOCIO));}catch(e){}
    }catch(e){console.log('Config del negocio no cargada:',e);}
}
loadNegocioCfg();

function updateShippingBar(total) {
    const prog=document.getElementById('shippingProgress');if(!prog)return;
    const min=negMinimo(),free=negEnvioGratisDesde();
    /* Sin minimo y sin envio gratis no queda ninguna meta que mostrar; con el carrito vacio tampoco */
    if((!min&&!isFinite(free))||!carrito.length){prog.hidden=true;return;}
    prog.hidden=false;
    /* La barra se escala contra la meta mas lejana */
    const escala=Math.max(min,isFinite(free)?free:0)||1;
    const pct=v=>Math.max(0,Math.min(100,v/escala*100));
    let icono,txt,estado;
    if(min>0&&total<min){icono='bi-bag';estado='min';txt='Te faltan <b>$'+formatPrice(min-total)+'</b> para el pedido mínimo';}
    else if(isFinite(free)&&total<free){icono='bi-truck';estado='envio';txt='Te faltan <b>$'+formatPrice(free-total)+'</b> para el <b>envío gratis</b>';}
    else if(isFinite(free)){icono='bi-truck';estado='ok';txt='<b>¡Tenés envío gratis!</b>';}
    else{icono='bi-check2-circle';estado='ok';txt='<b>¡Listo para confirmar!</b>';}
    const marca=(v,lbl,hecho)=>'<span class="hc-hito'+(hecho?' hecho':'')+(pct(v)>80?' fin':'')+'" style="left:'+pct(v)+'%"><i class="bi '+(hecho?'bi-check-lg':'bi-circle')+'"></i><small>'+lbl+'</small></span>';
    prog.className='hc-metas hc-'+estado;
    prog.innerHTML='<p><i class="bi '+icono+'"></i><span>'+txt+'</span></p><div class="hc-barra"><div class="hc-relleno" style="width:'+pct(total)+'%"></div>'+
        (min>0&&min<escala?marca(min,'Mínimo $'+negMontoCorto(min),total>=min):'')+
        (isFinite(free)?marca(free,'Envío gratis',total>=free):(min>0?marca(min,'Mínimo $'+negMontoCorto(min),total>=min):''))+'</div>';
}

function checkout() {
    if(carrito.length===0){showToast('Carrito vacío','error');return;}
    if(!clienteAuth){requireLoginToBuy();return;}
    openCheckoutModal();
}

function openCheckoutModal(){
    /* Comprar exige sesión. Las tres puertas que llegan acá ya lo piden, pero la
       invariante se deja escrita: si alguien entra sin sesión, se pide login en
       vez de mostrar un formulario que Firestore no va a dejar guardar. */
    if (!clienteAuth) { requireLoginToBuy(); return; }
    const datosSection = document.getElementById('chkDatosSection');
    const confirmBtn = document.getElementById('chkConfirmBtn');

    if (datosSection) datosSection.style.display = 'block';
    if (confirmBtn) confirmBtn.style.display = '';

    const wrap = document.getElementById('chkDirGuardadasWrap');
    const sel = document.getElementById('chkDirSelect');
    const nuevaDirWrap = document.getElementById('chkNuevaDirWrap');
    const nomDirWrap = document.getElementById('chkNombreDirWrap');

    {
        const nEl=document.getElementById('chkNombre'),aEl=document.getElementById('chkApellido'),tEl=document.getElementById('chkTelefono');
        if(nEl&&!nEl.value)nEl.value = clienteAuth.nombre || '';
        if(aEl&&!aEl.value)aEl.value = clienteAuth.apellido || '';
        if(tEl&&!tEl.value)tEl.value = clienteAuth.telefono || '';
        /* Cargar direcciones guardadas */
        const dirs = clienteAuth.direcciones || [];
        if (dirs.length) {
            _chkLlenarSelect(0);
            if (wrap) wrap.style.display = 'block';
            if (nuevaDirWrap) nuevaDirWrap.style.display = 'none';
            _chkUsarGuardada(0);
        } else {
            if (wrap) wrap.style.display = 'none';
            if (nuevaDirWrap) nuevaDirWrap.style.display = 'block';
            if (nomDirWrap) nomDirWrap.style.display = 'block';
            /* Sin guardadas: se conserva lo elegido antes en esta visita (si cerro y volvio) */
            chkRenderDirCard();
        }
    }
    aplicarModoEnviosTienda();
    setCheckoutEntrega(NEGOCIO.haceEnvios?'envio':'retiro');
    /* Limpiar cupón al abrir nuevo checkout */
    quitarCupon();
    /* Puntos: el toggle arranca PRENDIDO cada vez (pedido del dueño); los premios se cargan para
       el boton Canjear */
    _ptUsar=true;
    if(ptHabilitado())_ptCargarPremios();
    updateCheckoutResumen();
    document.getElementById('checkoutOverlay').classList.add('show');
    document.getElementById('checkoutModal').classList.add('show');
    document.body.style.overflow = 'hidden';
    setTimeout(() => document.getElementById('chkNombre')?.focus(), 150);
}

function onSelectDireccion(val) {
    const dirs = clienteAuth?.direcciones || [];
    const input = document.getElementById('chkDireccion');
    const nuevaDirWrap = document.getElementById('chkNuevaDirWrap');
    const nomDirWrap = document.getElementById('chkNombreDirWrap');
    if (val === 'nueva') {
        if (input) input.value = '';
        _chkGeo = null; window._chkDirTexto = ''; window._chkDirDetalle = ''; window._chkSinMapa = false;
        chkRenderDirCard();
        if (nuevaDirWrap) nuevaDirWrap.style.display = 'block';
        if (nomDirWrap) nomDirWrap.style.display = dirs.length < 5 ? 'block' : 'none';
        const nomDirInput = document.getElementById('chkNombreDir');
        if (nomDirInput) nomDirInput.value = '';
    } else {
        _chkUsarGuardada(parseInt(val, 10));
        if (nuevaDirWrap) nuevaDirWrap.style.display = 'none';
    }
}

/* ===== DIRECCION DEL CHECKOUT CON EL MAPA =====
   La direccion de envio se elige SIEMPRE en el mapa (mapa-direccion.js): texto + punto
   exacto. El texto va en #chkDireccion (oculto) como antes; el punto en _chkGeo y viaja en
   el pedido (geo), asi la app de repartos no tiene que adivinar donde queda. */
function _chkDirSel(){const sel=document.getElementById('chkDirSelect');const w=document.getElementById('chkDirGuardadasWrap');return (sel&&w&&w.style.display!=='none'&&sel.value!=='nueva')?parseInt(sel.value,10):-1;}
function _geoDeDir(d){return d&&typeof d.lat==='number'&&typeof d.lng==='number'?{lat:d.lat,lng:d.lng,placeId:d.placeId||null}:null;}
function chkRenderDirCard(){
    const card=document.getElementById('chkDirCard');if(!card)return;
    const texto=_dirCheckout();
    if(!texto){card.innerHTML='<button type="button" class="chk-dir-elegir" onclick="chkElegirDireccion()"><i class="bi bi-geo-alt-fill"></i> Elegí tu dirección en el mapa</button>';return;}
    if(!_chkGeo&&window._chkSinMapa){card.innerHTML='<div class="chk-dir-elegida"><i class="bi bi-geo-alt"></i><div><b>'+esc(texto)+'</b><small>El envío te lo confirmamos por WhatsApp</small></div><button type="button" onclick="chkElegirDireccion()">Cambiar</button></div>';return;}
    card.innerHTML='<div class="chk-dir-elegida'+(_chkGeo?'':' falta')+'"><i class="bi '+(_chkGeo?'bi-geo-alt-fill':'bi-exclamation-triangle-fill')+'"></i><div><b>'+esc(texto)+'</b><small>'+(_chkGeo||(typeof DirMapa==='undefined')?'Ubicación marcada en el mapa':'Falta marcar el punto exacto en el mapa')+'</small></div><button type="button" onclick="chkElegirDireccion()">'+(_chkGeo?'Cambiar':'Marcar')+'</button></div>';
}
async function chkElegirDireccion(){
    if(typeof DirMapa==='undefined'){showToast('No se pudo abrir el mapa. Recargá la página.','error');return;}
    const idx=_chkDirSel();
    const dirs=clienteAuth?.direcciones||[];
    const guardada=idx>=0?dirs[idx]:null;
    const ini=guardada?{texto:guardada.texto,detalle:guardada.detalle||'',lat:guardada.lat,lng:guardada.lng,placeId:guardada.placeId}:Object.assign({texto:window._chkDirTexto||'',detalle:window._chkDirDetalle||''},_chkGeo||{});
    const r=await DirMapa.abrir(ini);
    if(!r)return;
    const completo=sanitizeText(DirMapa.textoCompleto(r),200);
    document.getElementById('chkDireccion').value=completo;
    window._chkDirTexto=r.texto;window._chkDirDetalle=r.detalle||'';
    _chkGeo=r.sinMapa?null:{lat:r.lat,lng:r.lng,placeId:r.placeId||null};
    window._chkSinMapa=!!r.sinMapa;
    /* Si era una direccion guardada, queda actualizada para la proxima compra */
    if(guardada&&!r.sinMapa&&clienteAuth){
        const nuevo=Object.assign({},guardada,{texto:sanitizeText(r.texto,150),detalle:sanitizeText(r.detalle||'',60),lat:r.lat,lng:r.lng,placeId:r.placeId||null});
        dirs[idx]=nuevo;
        try{await db.collection('clientesAuth').doc(clienteAuth.uid).update({direcciones:dirs});clienteAuth.direcciones=dirs;_chkLlenarSelect(idx);}catch(e){console.warn('No se pudo actualizar la direccion guardada:',e.message);}
    }
    chkRenderDirCard();
    calcularEnvioDistancia(completo);
    updateCheckoutResumen();
}
function _chkLlenarSelect(elegido){
    const sel=document.getElementById('chkDirSelect');const dirs=clienteAuth?.direcciones||[];if(!sel)return;
    sel.innerHTML=dirs.map((d,i)=>'<option value="'+i+'">'+esc(d.nombre)+' — '+esc(d.texto+(d.detalle?' - '+d.detalle:''))+'</option>').join('')+'<option value="nueva">+ Nueva dirección...</option>';
    if(elegido!=null)sel.value=String(elegido);
}
function _chkUsarGuardada(i){
    const d=(clienteAuth?.direcciones||[])[i];
    document.getElementById('chkDireccion').value=d?(d.texto+(d.detalle?' - '+d.detalle:'')):'';
    window._chkDirTexto=d?d.texto:'';window._chkDirDetalle=d?(d.detalle||''):'';
    _chkGeo=_geoDeDir(d);window._chkSinMapa=false;
    chkRenderDirCard();
}

function closeCheckoutModal(){
    document.getElementById('checkoutOverlay')?.classList.remove('show');
    document.getElementById('checkoutModal')?.classList.remove('show');
    document.body.style.overflow='';_cuponAplicado=null;const ci=document.getElementById('chkCuponInput');if(ci)ci.value='';const cm=document.getElementById('chkCuponMsg');if(cm)cm.innerHTML='';
    const btn=document.getElementById('chkConfirmBtn');
    if(btn){btn.disabled=false;btn.innerHTML='<i class="bi bi-whatsapp"></i> Confirmar pedido';}
}

function setCheckoutEntrega(tipo){
    if(!NEGOCIO.haceEnvios)tipo='retiro';
    window._chkTipoEntrega=tipo==='retiro'?'retiro':'envio';
    document.querySelectorAll('.chk-entrega-btn').forEach(b=>{
        b.classList.toggle('active',b.getAttribute('data-tipo')===window._chkTipoEntrega);
    });
    /* Mostrar/ocultar campo direccion segun tipo */
    const dirGroup=document.getElementById('chkDireccionGroup');
    const dirInput=document.getElementById('chkDireccion');
    if(window._chkTipoEntrega==='retiro'){
        if(dirGroup)dirGroup.style.display='none';
        if(dirInput)dirInput.removeAttribute('required');
    }else{
        if(dirGroup)dirGroup.style.display='';
        if(dirInput)dirInput.setAttribute('required','required');
    }
    updateCheckoutResumen();
}

function updateCheckoutResumen(){
    const subtotal=carrito.reduce((s,i)=>s+i.precio*i.cantidad,0);
    const tipoEntrega=negTipoEntrega();
    const dcMonto=_cuponAplicado?Math.min(_cuponAplicado.monto||0,subtotal):0;
    const subtotalConDesc=subtotal-dcMonto;
    const envio=negCostoEnvio(subtotalConDesc);
    /* Los puntos van DESPUES del envio gratis: usarlos no puede hacer perder el envio gratis */
    const _pt=ptCalcular(subtotalConDesc);
    const total=subtotalConDesc-_pt.descuento+envio;
    _ptRenderCheckout(_pt,subtotalConDesc-_pt.descuento);
    const el=document.getElementById('chkResumen');
    if(!el)return;
    /* Direccion ya escrita (o precargada de la vez anterior) sin precio calculado: se pide. */
    const _dirAct=_envioClave(_dirCheckout());
    if(tipoEntrega==='envio'&&_normDir(_dirCheckout()).length>=4&&_envioDist.dir!==_dirAct&&!_envioDistTimer)calcularEnvioDistancia(_dirCheckout());
    const _ed=(tipoEntrega==='envio'&&envio>0&&_envioDist.dir===_dirAct)?_envioDist.estado:'';
    const envioNota=_ed==='calculando'?'<div class="chk-resumen-row" style="font-size:0.78rem;color:#777"><span><i class="bi bi-geo-alt"></i> Calculando el envío según tu dirección…</span></div>'
        :(_ed==='noEncontrada'||_ed==='error')?'<div class="chk-resumen-row" style="font-size:0.78rem;color:#8a5a00"><span><i class="bi bi-info-circle"></i> No pudimos ubicar la dirección en el mapa: el envío puede variar según la distancia y te lo confirmamos por WhatsApp.</span></div>'
        :_ed==='ok'?'<div class="chk-resumen-row" style="font-size:0.78rem;color:#777"><span><i class="bi bi-geo-alt"></i> Envío según la distancia a tu dirección</span></div>':'';
    const envioRow=tipoEntrega==='retiro'
        ?'<div class="chk-resumen-row"><span><i class="bi bi-shop"></i> Retiro en local</span><span style="color:#2d4a22">sin cargo</span></div>'
        :('<div class="chk-resumen-row"><span><i class="bi bi-truck"></i> Envío</span><span'+(envio===0?' style="color:#2d4a22;font-weight:600"':'')+'>'+(envio===0?'GRATIS':'$'+formatPrice(envio))+'</span></div>');
    const cuponRow=(_cuponAplicado?'<div class="chk-resumen-row" style="color:#2d6b4a"><span><i class="bi bi-ticket-perforated"></i> Cupón '+_cuponAplicado.codigo+'</span><span>-$'+formatPrice(dcMonto)+'</span></div>':'')+
        (_pt.descuento?'<div class="chk-resumen-row pt-row"><span><i class="bi bi-stars"></i> '+ptFmt(_pt.usar)+' puntos</span><span>-$'+formatPrice(_pt.descuento)+'</span></div>':'')+
        (_pt.habilitado?_canjes.map(c=>'<div class="chk-resumen-row pt-row"><span><i class="bi bi-gift"></i> '+esc(c.nombre)+'</span><span>GRATIS</span></div>').join(''):'');
    /* Lista de productos */
    const itemsList = carrito.map(i => {
        const cant = i.cantidad > 1 ? '<span style="background:#e8f5e9;color:#2d4a22;border-radius:10px;padding:1px 7px;font-size:0.75rem;font-weight:700">x'+i.cantidad+'</span> ' : '';
        return '<div class="chk-resumen-item">'+cant+'<span class="chk-resumen-item-name">'+i.nombre+'</span><span>$'+formatPrice(i.precio*i.cantidad)+'</span></div>';
    }).join('');
    el.innerHTML=
        '<div style="margin-bottom:0.5rem;padding-bottom:0.5rem;border-bottom:1px solid #eee">'+itemsList+'</div>'+
        '<div class="chk-resumen-row"><span>Subtotal ('+carrito.length+' '+(carrito.length===1?'producto':'productos')+')</span><span>$'+formatPrice(subtotal)+'</span></div>'+
        envioRow+envioNota+cuponRow+
        '<div class="chk-resumen-total"><span>TOTAL</span><span>$'+formatPrice(total)+'</span></div>';
}


/* ===== SEGURIDAD - SANITIZACIÓN ===== */
function sanitizeText(val, maxLen) {
    if (!val) return '';
    /* Eliminar caracteres de control y HTML */
    return String(val)
        .replace(/[<>"'`]/g, '')
        .replace(/[\x00-\x1F\x7F]/g, '')
        .trim()
        .slice(0, maxLen || 500);
}
function sanitizePhone(val) {
    if (!val) return '';
    return String(val).replace(/[^0-9+\-\s()]/g, '').trim().slice(0, 30);
}

async function confirmCheckout(){
    /* Validar disponibilidad y stock con datos actuales antes de confirmar */
    const cambiosPrev=reconciliarCarrito();
    const conProblema=carrito.filter(i=>i._noDisponible||i._sinStock);
    if(conProblema.length){
        /* Se quitan solos. Son productos que ya no se pueden comprar (agotados o dados de
           baja), asi que el mensaje anterior —"quitalos del carrito"— dejaba al cliente
           trabado buscando cual sacar, sin ninguna otra salida que confirmar. Ahora se
           sacan, se avisa que paso y confirma de nuevo con lo que queda. */
        const nombres=conProblema.map(i=>i.nombre).join(', ');
        const idsFuera=conProblema.map(i=>i.id);
        const plural=conProblema.length>1;
        carrito=carrito.filter(i=>!(i._noDisponible||i._sinStock));
        saveCart();
        updateCartUI();
        idsFuera.forEach(id=>updateProductCard(id));
        if(document.getElementById('checkoutModal')?.classList.contains('show'))updateCheckoutResumen();
        if(!carrito.length){
            closeCheckoutModal();
            showToast('Quitamos '+nombres+': se quedó sin stock. Tu carrito quedó vacío.','info');
        }else{
            showToast('Quitamos '+nombres+': '+(plural?'se quedaron':'se quedó')+' sin stock. Revisá y confirmá de nuevo.','info');
        }
        return;
    }
    /* Si hubo cambios de precio/stock, avisar y dejar que revise antes de seguir */
    if(cambiosPrev.some(c=>c.tipo==='precio'||c.tipo==='stock_ajustado')){
        updateCartUI();
        showToast('Algunos precios o cantidades cambiaron. Revisá tu carrito antes de confirmar.','info');
        return;
    }
    /* Capturar el cupón AHORA, porque closeCheckoutModal() más abajo limpia _cuponAplicado */
    const cuponParaRegistrar = _cuponAplicado ? {..._cuponAplicado} : null;
    /* Si ingresó una nueva dirección con nombre, guardarla en el perfil */
    const nomDirInput = document.getElementById('chkNombreDir');
    const nomDir = sanitizeText(nomDirInput?.value, 60);
    const selDir = document.getElementById('chkDirSelect');
    /* Guardar si: hay nombre, y (no hay select visible O eligió "nueva") */
    const selVisible = selDir && selDir.offsetParent !== null;
    const esNueva = !selVisible || selDir.value === 'nueva';
    if (clienteAuth && nomDir && esNueva) {
        const dirs = clienteAuth.direcciones || [];
        const dirTexto = sanitizeText(window._chkDirTexto || document.getElementById('chkDireccion').value, 150);
        if (dirs.length < 5 && dirTexto && (_chkGeo || window._chkSinMapa)) {
            const nueva = { nombre: nomDir, texto: dirTexto };
            if (window._chkDirDetalle) nueva.detalle = sanitizeText(window._chkDirDetalle, 60);
            if (_chkGeo) { nueva.lat = _chkGeo.lat; nueva.lng = _chkGeo.lng; nueva.placeId = _chkGeo.placeId || null; }
            dirs.push(nueva);
            try {
                await db.collection('clientesAuth').doc(clienteAuth.uid).update({ direcciones: dirs });
                clienteAuth.direcciones = dirs;
                console.log('Dirección guardada:', nomDir, dirTexto);
            } catch(e) { console.warn('Error guardando dirección:', e); }
        }
    }
    const nombre=sanitizeText(document.getElementById('chkNombre').value, 80);
    const apellido=sanitizeText(document.getElementById('chkApellido').value, 80);
    const telefono=sanitizePhone(document.getElementById('chkTelefono').value);
    const direccion=sanitizeText(document.getElementById('chkDireccion').value, 200);
    const notas=sanitizeText(document.getElementById('chkNotas').value, 500);
    const tipoEntrega=negTipoEntrega();
    /* Validaciones */
    if(!nombre){showToast('Ingresá tu nombre','error');document.getElementById('chkNombre').focus();return;}
    if(!apellido){showToast('Ingresá tu apellido','error');document.getElementById('chkApellido').focus();return;}
    if(!telefono){showToast('Ingresá tu teléfono','error');document.getElementById('chkTelefono').focus();return;}
    const telefonoLimpio=telefono.replace(/\D/g,'');
    if(telefonoLimpio.length<8){showToast('El teléfono debe tener al menos 8 dígitos','error');document.getElementById('chkTelefono').focus();return;}
    if(tipoEntrega==='envio'&&!direccion){showToast('Elegí tu dirección de entrega en el mapa','error');chkElegirDireccion();return;}
    /* Siempre con el punto exacto. Solo se acepta sin punto si el mapa de Google no cargo
       (nunca se frena un pedido por el mapa: queda como antes, con el envio a confirmar). */
    if(tipoEntrega==='envio'&&!_chkGeo&&!window._chkSinMapa){showToast('Marcá el punto exacto de tu dirección en el mapa','error');chkElegirDireccion();return;}
    /* Guardar datos en localStorage para próxima vez */
    /* El checkout ya exige nombre, apellido y telefono, pero eso solo iba a
       localStorage: en clientesAuth el cliente seguia figurando "incompleto" en el
       panel por mas pedidos que hiciera. El unico lugar que completaba esos campos
       era el modal "Completa tus datos", que solo aparece justo despues de apretar
       "Iniciar sesion" y nunca al restaurar la sesion. Se completa con lo que la
       persona acaba de escribir, sin pisar lo que ya tenga cargado, y sin frenar el
       pedido si la escritura falla. */
    if(clienteAuth){
        const _faltan={};
        if(!clienteAuth.nombre&&nombre)_faltan.nombre=nombre;
        if(!clienteAuth.apellido&&apellido)_faltan.apellido=apellido;
        if(!clienteAuth.telefono&&telefono)_faltan.telefono=telefono;
        if(Object.keys(_faltan).length){
            try{
                await db.collection('clientesAuth').doc(clienteAuth.uid).update(_faltan);
                Object.assign(clienteAuth,_faltan);
                if(typeof authClient!=='undefined'&&authClient.currentUser)_updateNavAuth(authClient.currentUser);
            }catch(e){console.warn('No se pudieron completar los datos del cliente:',e.message);}
        }
    }
    const btn=document.getElementById('chkConfirmBtn');
    btn.disabled=true;btn.innerHTML='<i class="bi bi-arrow-repeat spin"></i> Confirmando...';
    try{
        if(!firebase||!firebase.firestore){throw new Error('Firebase no inicializado');}
        const db=firebase.firestore();
        const subtotal=carrito.reduce((s,i)=>s+i.precio*i.cantidad,0);
        const dcMonto=cuponParaRegistrar?Math.min(cuponParaRegistrar.monto||0,subtotal):0;
        const subtotalConDesc=subtotal-dcMonto;
        /* Puntos: se relee el saldo justo antes de confirmar (pudo cambiar con otro pedido en otra
           pestaña). La Cloud Function lo vuelve a validar igual; esto es para no mandar algo que
           ya sabemos que no alcanza. */
        let _pt={habilitado:false,usar:0,descuento:0};
        const _canjesPedido=ptHabilitado()?_canjes.slice():[];
        if(ptHabilitado()){
            try{const _s=await db.collection('puntos').doc(clienteAuth.uid).get();_ptDoc=_s.exists?_s.data():null;}catch(e){}
            if(ptEnCanjes()>ptSaldo()){
                btn.disabled=false;btn.innerHTML='Confirmar pedido';
                showToast('Tus puntos no alcanzan para los canjes elegidos. Revisalos y confirmá de nuevo.','error');
                updateCheckoutResumen();
                return;
            }
            _pt=ptCalcular(subtotalConDesc);
        }
        /* El precio del envio tiene que ser el de ESTA direccion: si todavia se estaba
           calculando (o no se llego a pedir), se espera aca, como mucho 8 s. */
        const _ed=tipoEntrega==='envio'?await calcularEnvioDistancia(direccion):{estado:'nada'};
        const envio=negCostoEnvio(subtotalConDesc);
        const total=subtotalConDesc-_pt.descuento+envio;
        /* No se pudo ubicar la direccion (o la API fallo): se cobra el precio fijo y el
           pedido queda marcado para que el panel avise que hay que confirmar el envio. */
        const envioAConfirmar=tipoEntrega==='envio'&&envio>0&&(_ed.estado==='noEncontrada'||_ed.estado==='error');
        const clienteNombreCompleto=nombre+' '+apellido;
        /* Obtener numero de pedido secuencial con transaction atomica */
        let pedidoNum=1;
        const cntRef=db.collection('config').doc('pedidosCount');
        try{
            pedidoNum=await db.runTransaction(async t=>{
                const snap=await t.get(cntRef);
                const next=(snap.exists?(parseInt(snap.data().count)||0):0)+1;
                t.set(cntRef,{count:next});
                return next;
            });
        }catch(e){console.warn('Transaction pedidosCount falló:',e);}
        /* Crear pedido en BDD (NO se toca la coleccion clientes desde la web) */
        const pedido={
            numero:pedidoNum,
            estado:'pendiente',
            cliente:clienteNombreCompleto,
            clienteAuthUid:clienteAuth?clienteAuth.uid:null,
            clienteEmail:clienteAuth?clienteAuth.email:null,
            clienteId:clienteAuth?clienteAuth.clienteId:null,
            telefono:telefonoLimpio,
            direccion:tipoEntrega==='envio'?direccion:null,
            /* Punto exacto elegido por el cliente; dir = el mismo texto de direccion (si el panel
               edita la direccion, la app de repartos sabe que el punto ya no corresponde) */
            geo:tipoEntrega==='envio'&&_chkGeo?{lat:_chkGeo.lat,lng:_chkGeo.lng,dir:direccion,fuente:'cliente',placeId:_chkGeo.placeId||null}:null,
            notas:notas||null,
            tipoEntrega:tipoEntrega,
            items:carrito.map(i=>({id:i.id,nombre:i.nombre,precio:i.precio,precioOriginal:i.precioOriginal||i.precio,descuento:i.descuento||0,cantidad:i.cantidad,subtotal:i.precio*i.cantidad}))
                /* Canjes con puntos: lineas a $0 marcadas; procesarPuntosPedido valida que cada una sea un premio activo */
                .concat(_canjesPedido.map(c=>({id:c.productoId,nombre:c.nombre,precio:0,precioOriginal:0,descuento:0,cantidad:c.cantidad,subtotal:0,canje:true,premioId:c.premioId}))),
            subtotalProductos:subtotal,
            envio:envio,
            envioGratis:tipoEntrega==='envio'&&envio===0,
            /* precio del envio a esa direccion ANTES del envio gratis: el panel lo usa si
               el pedido se edita o se pasa a venta, para no volver al precio fijo */
            envioBase:tipoEntrega==='envio'?negEnvioPrecio():0,
            envioCalculo:tipoEntrega==='envio'?_ed.estado:null,
            envioAConfirmar:envioAConfirmar,
            total:total,
            cupon:cuponParaRegistrar?{codigo:cuponParaRegistrar.codigo,monto:dcMonto}:null,
            puntosUsar:_pt.usar||0,
            puntosDescuento:_pt.descuento||0,
            origen:'web',
            creadoEn:firebase.firestore.FieldValue.serverTimestamp()
        };
        let _pedidoGuardado=true;
        try{
            await db.collection('pedidos').add(pedido);
        }catch(e){
            /* Si falla el guardado (billing, red, reglas), NO frenar: el pedido por WhatsApp
               es lo importante. Pero fallaba EN SILENCIO, y ese es el problema de verdad: el
               cliente veia "Pedido confirmado", el mensaje salia por WhatsApp igual, y en el
               panel no aparecia nada, con el numero de pedido ya consumido por la transaccion
               de arriba. El comercio se enteraba cuando el cliente venia a buscar algo que no
               existia. Y no pasaba solo con la red caida: pasaba con CUALQUIER rechazo de las
               reglas. El aviso viaja ahora en el propio mensaje, que es lo unico que el
               comercio mira seguro. */
            _pedidoGuardado=false;
            console.warn('No se pudo guardar el pedido en BDD, se continua con WhatsApp:',e);
        }
        /* Construir mensaje de WhatsApp con el numero de pedido */
        const numeroFmt=String(pedidoNum).padStart(3,'0');
        let msg='Hola! *Pedido confirmado N°'+numeroFmt+'*\n\n';
        msg+='*Cliente:* '+clienteNombreCompleto+'\n';
        msg+='*Tel:* '+telefonoLimpio+'\n';
        msg+='*Entrega:* '+(tipoEntrega==='retiro'?'Retiro en local':'Envío a domicilio')+'\n';
        if(tipoEntrega==='envio'&&direccion)msg+='*Dirección:* '+direccion+'\n';
        if(envioAConfirmar)msg+='*Envío:* a confirmar (no se pudo calcular por distancia)\n';
        if(cuponParaRegistrar)msg+='*Cupón:* '+cuponParaRegistrar.codigo+' (-$'+dcMonto.toLocaleString('es-AR')+')\n';
        if(_pt.usar)msg+='*Puntos:* '+_pt.usar+' (-$'+_pt.descuento.toLocaleString('es-AR')+')\n';
        if(_canjesPedido.length)msg+='*Canje con puntos:* '+_canjesPedido.map(c=>c.nombre+(c.cantidad>1?' x'+c.cantidad:'')).join(', ')+'\n';
        if(notas)msg+='*Notas:* '+notas+'\n';
        if(!_pedidoGuardado)msg+='\n*(Este pedido no se registro automaticamente en el sistema: hay que cargarlo a mano)*\n';
        msg+='\nGracias!';
        /* Limpiar carrito y resetear las cards de productos */
        const idsAResetear=carrito.map(i=>i.id);
        if(_canjesPedido.length){_canjes=[];_ptGuardarCanjes();}
        carrito=[];saveCart();updateCartUI();
        idsAResetear.forEach(id=>updateProductCard(id));
        closeCheckoutModal();closeCart();
        /* Registrar uso del cupón ANTES de abrir WhatsApp (en móvil location.href corta la ejecución del código que sigue) */
        if (cuponParaRegistrar) {
            try {
                const cuponId = cuponParaRegistrar.id || (await db.collection('cupones').where('codigo','==',cuponParaRegistrar.codigo).get()).docs[0]?.id;
                if (cuponId) {
                    /* Verificaciones finales con datos frescos de la BDD */
                    let puedeUsar = true;
                    /* 1. Máximo de usos global (lee el cupón actualizado) */
                    try {
                        const cupFresh = await db.collection('cupones').doc(cuponId).get();
                        if (cupFresh.exists) {
                            const cd = cupFresh.data();
                            if (cd.activo === false) puedeUsar = false;
                            if (cd.maxUsos && (parseInt(cd.usos||0) >= parseInt(cd.maxUsos))) puedeUsar = false;
                        }
                    } catch(e) {}
                    /* 2. Que este cliente no lo haya usado ya (por cuponId, no por código) */
                    if (puedeUsar && clienteAuth) {
                        const chk = await db.collection('cuponesUsos').where('cuponId','==',cuponId).where('uid','==',clienteAuth.uid).get();
                        if (!chk.empty) puedeUsar = false;
                    }
                    if (puedeUsar) {
                        const usoData = {
                            cuponId: cuponId,
                            codigo: cuponParaRegistrar.codigo,
                            fecha: firebase.firestore.FieldValue.serverTimestamp(),
                            pedidoNum: pedidoNum
                        };
                        /* Siempre hay sesión: comprar la exige. La rama de invitado que
                           estaba acá escribía cuponesUsos sin uid, que la regla rechaza. */
                        usoData.uid = clienteAuth.uid; usoData.email = clienteAuth.email;
                        await db.collection('cuponesUsos').doc().set(usoData);
                    }
                }
            } catch(e) { console.warn('Error registrando uso de cupón:', e); }
        }
        /* Abrir WhatsApp - en móvil location.href, en desktop nueva pestaña */
        const waUrl='https://wa.me/'+WHATSAPP_NUMBER+'?text='+encodeURIComponent(msg);
        const esMovil=/iPad|iPhone|iPod|Android|webOS|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
        /* Pantalla de confirmacion con los puntos que suma. En el celular se espera un poco antes
           de ir a WhatsApp para que se vea; en la PC WhatsApp abre en otra pestaña y la pantalla
           queda en la tienda (abrirlo tarde lo bloquearia el navegador como popup). */
        const _gana=ptHabilitado()?ptGanaria(subtotalConDesc-_pt.descuento):0;
        const _usados=[_pt.usar?'Usaste '+ptFmt(_pt.usar)+' puntos (-$'+formatPrice(_pt.descuento)+')':'',_canjesPedido.length?'Canjeaste '+_canjesPedido.map(c=>c.nombre).join(', '):''].filter(Boolean).join(' y ');
        mostrarPedidoOk(numeroFmt,_gana,_usados,waUrl,esMovil);
        if(esMovil){setTimeout(()=>{window.location.href=waUrl;},2800);}else{window.open(waUrl,'_blank');}
    }catch(e){
        console.error('Error en checkout:',e);
        showToast('Error: '+(e.message||'No se pudo confirmar'),'error');
        btn.disabled=false;btn.innerHTML='<i class="bi bi-whatsapp"></i> Confirmar pedido y enviar por WhatsApp';
    }
}

function showToast(message,type){type=type||'info';const c=document.getElementById('toastContainer');if(!c)return;const icons={success:'bi-check-circle-fill',error:'bi-exclamation-circle-fill',info:'bi-info-circle-fill'};const t=document.createElement('div');t.className='toast '+type;t.innerHTML='<i class="toast-icon bi '+(icons[type]||icons.info)+'"></i><span class="toast-message">'+message+'</span>';c.appendChild(t);setTimeout(()=>{t.classList.add('removing');setTimeout(()=>t.remove(),300);},3000);}

/* Observador unico y reutilizable, para poder enganchar tambien lo que se dibuja
   despues (las tarjetas de producto llegan recien cuando responde Firestore). */
let _scrollAnimObserver=null;
function scrollAnimObserve(nodos){
    if(!_scrollAnimObserver||!nodos||!nodos.length)return;
    nodos.forEach(el=>{
        if(el.dataset.animObs)return;
        el.dataset.animObs='1';
        el.style.opacity='0';el.style.transform='translateY(30px)';
        el.style.transition='opacity 0.6s ease, transform 0.6s ease';
        _scrollAnimObserver.observe(el);
    });
}
/* ------------------------------------------------- empujon hacia los productos
   Si pasan 10 segundos sin que el visitante toque NADA, la pagina baja sola hasta
   el catalogo. Mover la pagina sin que la pidan puede sentirse como que se escapa,
   asi que esta acotado a lo que de verdad parece "llegue y me quede mirando":
     - una sola vez por visita, y despues se desarma del todo;
     - solo si sigue arriba de todo (si ya scrolleo, se respeta donde esta);
     - nunca con el carrito, el checkout o la ficha de un producto abiertos;
     - nunca si la pestania esta en segundo plano, para que no se encuentre la
       pagina movida al volver;
     - nunca con "reducir movimiento" activado.

   Sobre el costo: no hay sondeo ni requestAnimationFrame. Los oyentes hacen UNA
   asignacion (guardar la hora) y son todos pasivos, asi que no tocan el hilo del
   scroll. El temporizador es uno solo: cuando salta mira cuanto falta y, si falta,
   se vuelve a agendar por ese resto. En una visita normal son dos o tres
   setTimeout en total, no uno por cada movimiento del mouse. */
const AUTOSCROLL_MS = 10000;
let _ultimaActividad = Date.now();
let _autoScrollVivo = false;
const _EVENTOS_ACTIVIDAD = ['pointerdown','pointermove','keydown','wheel','touchstart','scroll','click'];
function _marcarActividad(){ _ultimaActividad = Date.now(); }
function _hayAlgoAbierto(){
    return !!document.querySelector('.product-detail-modal.show, .checkout-modal.show, .cart-sidebar.show');
}
function initAutoScrollProductos(){
    if(window.matchMedia('(prefers-reduced-motion:reduce)').matches)return;
    /* Si la URL ya apunta a una seccion, el visitante dijo a donde queria ir. */
    if(location.hash)return;
    const destino=document.getElementById('productos');
    if(!destino)return;
    _autoScrollVivo=true;
    _EVENTOS_ACTIVIDAD.forEach(ev=>window.addEventListener(ev,_marcarActividad,{passive:true}));
    /* Al volver de otra pestania se reinicia la cuenta: si no, el rato que estuvo
       afuera contaria como inactividad y se encontraria la pagina ya movida. */
    document.addEventListener('visibilitychange',_marcarActividad,{passive:true});
    const desarmar=()=>{
        _autoScrollVivo=false;
        _EVENTOS_ACTIVIDAD.forEach(ev=>window.removeEventListener(ev,_marcarActividad));
        document.removeEventListener('visibilitychange',_marcarActividad);
    };
    const revisar=()=>{
        if(!_autoScrollVivo)return;
        /* Si se fue de la pagina, si abrio algo, o si ya bajo por su cuenta, no se
           insiste ahora: se vuelve a mirar mas tarde. */
        if(document.hidden||_hayAlgoAbierto()||window.scrollY>10){
            setTimeout(revisar,AUTOSCROLL_MS);
            return;
        }
        const inactivo=Date.now()-_ultimaActividad;
        if(inactivo<AUTOSCROLL_MS){ setTimeout(revisar,AUTOSCROLL_MS-inactivo); return; }
        desarmar();
        destino.scrollIntoView({behavior:'smooth',block:'start'});
    };
    setTimeout(revisar,AUTOSCROLL_MS);
}
function initScrollAnimations(){
    /* Antes esto se apagaba entero debajo de 768px, asi que en el telefono no se
       animaba nada. Ahora si: las tarjetas de contenido son pocas y solo mueven
       opacity y transform. Las de producto siguen quedando afuera en pantallas
       chicas, que ahi pueden ser decenas y styles.css les saca las transiciones
       a proposito. */
    if(window.matchMedia('(prefers-reduced-motion:reduce)').matches)return;
    _scrollAnimObserver=new IntersectionObserver(entries=>{entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('animate-in');_scrollAnimObserver.unobserve(e.target);}});},{threshold:0.1,rootMargin:'0px 0px -50px 0px'});
    const s=document.createElement('style');
    s.textContent='.animate-in{opacity:1!important;transform:translateY(0)!important;}';
    document.head.appendChild(s);
    scrollAnimObserve(document.querySelectorAll('.service-card,.feature-card'));
}
/* Las .product-card no existian todavia cuando corria initScrollAnimations (se crean
   al responder Firestore), asi que el selector no enganchaba ninguna y esa parte de
   la animacion nunca se ejecuto. Ahora se enganchan despues de cada dibujado. */
function scrollAnimProductos(){
    /* Donde el navegador sabe animar por scroll (animation-timeline), la aparicion de
       las tarjetas la hace huerta.css sin JavaScript y sin estilos en linea, que ademas
       pisaban con !important el levantado al pasar el mouse. */
    if(window.CSS&&CSS.supports&&CSS.supports('animation-timeline: view()'))return;
    if(!_scrollAnimObserver||window.innerWidth<768)return;
    scrollAnimObserve(document.querySelectorAll('.product-card'));
}

function toggleCategoryFilters(){const f=document.getElementById('categoryFilters');const btn=document.getElementById('toggleCatsBtn');f.classList.toggle('cat-hidden');if(f.classList.contains('cat-hidden')){btn.innerHTML='<i class="bi bi-funnel"></i> Categorias';}else{btn.innerHTML='<i class="bi bi-funnel-fill"></i> Categorias';}}

window.filterByCategory=filterByCategory;window.filterBySubCategory=filterBySubCategory;window.updateProductQuantity=updateProductQuantity;window.addToCart=addToCart;window.updateCartItemQuantity=updateCartItemQuantity;window.removeFromCart=removeFromCart;window.onSearchInput=onSearchInput;window.toggleSortPrice=toggleSortPrice;window.toggleSortAlfa=toggleSortAlfa;window.goToPage=goToPage;window.toggleCategoryFilters=toggleCategoryFilters;window.openProductDetailModal=openProductDetailModal;window.closeProductDetailModal=closeProductDetailModal;window.pdmCarouselNav=pdmCarouselNav;window.pdmCarouselGoTo=pdmCarouselGoTo;window.refreshProductDetailModal=refreshProductDetailModal;window.clearCart=clearCart;window.openCheckoutModal=openCheckoutModal;window.closeCheckoutModal=closeCheckoutModal;window.setCheckoutEntrega=setCheckoutEntrega;window.confirmCheckout=confirmCheckout;window.onSelectDireccion=onSelectDireccion;window.aplicarCupon=aplicarCupon;window.quitarCupon=quitarCupon;window.authLogin=authLogin;window.onMobilePersonaClick=onMobilePersonaClick;window.authLogout=authLogout;window.toggleUserMenu=toggleUserMenu;window.closeUserMenu=closeUserMenu;window.guardarDatosCliente=guardarDatosCliente;window.openPerfilModal=openPerfilModal;window.closePerfilModal=closePerfilModal;window.switchPerfilTab=switchPerfilTab;window.guardarPerfil=guardarPerfil;window.mostrarFormDir=mostrarFormDir;window.cancelarFormDir=cancelarFormDir;window.guardarDireccion=guardarDireccion;window.chkElegirDireccion=chkElegirDireccion;window.elegirDirNuevaMapa=elegirDirNuevaMapa;window.marcarDireccionMapa=marcarDireccionMapa;window.eliminarDireccion=eliminarDireccion;window.openHistorialModal=openHistorialModal;window.closeHistorialModal=closeHistorialModal;window.openCuenta=openCuenta;window.closeCuenta=closeCuenta;window.cuentaTab=cuentaTab;window.ptAbrirTienda=ptAbrirTienda;window.ptCerrarTienda=ptCerrarTienda;window.ptCanjear=ptCanjear;window.ptQuitarCanje=ptQuitarCanje;window.ptToggleUsar=ptToggleUsar;window.cerrarPedidoOk=cerrarPedidoOk;window.cerrarBono=cerrarBono;window.filterHistPedidos=filterHistPedidos;window.repetirPedido=repetirPedido;

// Cargar contenido editable desde Firestore
/* Clave del cache local del contenido del sitio. Si alguna vez cambia la forma del
   documento, subir el numero y el cache viejo se ignora solo. */
const SC_CACHE_KEY='yerco_siteContent_v1';
function scCacheLeer(){try{const raw=localStorage.getItem(SC_CACHE_KEY);return raw?JSON.parse(raw):null;}catch(e){return null;}}
function scCacheGuardar(d){try{localStorage.setItem(SC_CACHE_KEY,JSON.stringify(d));}catch(e){/* modo privado o cuota llena: el sitio funciona igual, solo pierde el arranque rapido */}}
/* Reparte el documento config/siteContent sobre el DOM. Estaba adentro de
   loadSiteContent(); se separo para poder aplicarlo dos veces: primero con lo que
   quedo cacheado de la visita anterior, y despues con lo que responde Firestore. */
function applySiteContent(d){
    if(!d)return;
    const s=(id,val)=>{const el=document.querySelector(id);if(el&&val)el.textContent=val;};
    s('.hero-badge span',d.heroBadge);
    const tl=document.querySelectorAll('.title-line');if(tl[0]&&d.heroTitle1)tl[0].textContent=d.heroTitle1;
    const th=document.querySelectorAll('.title-highlight');if(th[0]&&d.heroTitle2)th[0].textContent=d.heroTitle2;
    s('.hero-subtitle',d.heroSubtitle);
    const stats=document.querySelectorAll('.stat-item');
    if(stats[0]&&d.stat1Num){stats[0].querySelector('.stat-number').textContent=d.stat1Num;stats[0].querySelector('.stat-label').textContent=d.stat1Label||'';}
    if(stats[1]&&d.stat2Num){stats[1].querySelector('.stat-number').textContent=d.stat2Num;stats[1].querySelector('.stat-label').textContent=d.stat2Label||'';}
    s('.why-us-section .section-tag',d.nosotrosTag);s('.why-us-section .section-title',d.nosotrosTitulo);s('.why-us-text',d.nosotrosTexto);
    const badges=document.querySelectorAll('.trust-badge span');if(badges[0]&&d.badge1)badges[0].textContent=d.badge1;if(badges[1]&&d.badge2)badges[1].textContent=d.badge2;
    const cards=document.querySelectorAll('.feature-card');
    if(cards[0]){if(d.card1t)cards[0].querySelector('h4').textContent=d.card1t;if(d.card1p)cards[0].querySelector('p').textContent=d.card1p;}
    if(cards[1]){if(d.card2t)cards[1].querySelector('h4').textContent=d.card2t;if(d.card2p)cards[1].querySelector('p').textContent=d.card2p;}
    if(cards[2]){if(d.card3t)cards[2].querySelector('h4').textContent=d.card3t;if(d.card3p)cards[2].querySelector('p').textContent=d.card3p;}
    if(cards[3]){if(d.card4t)cards[3].querySelector('h4').textContent=d.card4t;if(d.card4p)cards[3].querySelector('p').textContent=d.card4p;}
    s('.cta-title',d.ctaTitulo);s('.cta-text',d.ctaTexto);s('.footer-description',d.footerDesc);
    if(d.instagram){const ig=document.querySelector('.social-links a[aria-label="Instagram"]');if(ig)ig.href=d.instagram;}
    if(d.whatsapp){const wa=document.querySelectorAll('a[href*="wa.me"]:not(.wa-dev)');wa.forEach(a=>{a.href=a.href.replace(/wa\.me\/[0-9]+/,'wa.me/'+d.whatsapp);});}
    if(d.email){const em=document.querySelector('.social-links a[aria-label="Email"]');if(em)em.href='mailto:'+d.email;}
    /* Bloque de contacto del footer. Estaba escrito a mano en index.html y no habia
       forma de cambiarlo desde el panel: cambiar de local, de telefono o de horario
       obligaba a tocar el HTML. El caso mas raro era el telefono, que TENIA campo
       (telefonoDisplay, en SC_FIELDS y en SC_DEFAULTS) pero no tenia ni control en
       el Editor Web ni una sola linea que lo aplicara, asi que no hacia nada. */
    if(d.telefonoDisplay){const tel=document.getElementById('footerTelefono');if(tel){tel.textContent=d.telefonoDisplay;tel.href='tel:'+d.telefonoDisplay.replace(/[^0-9+]/g,'');}}
    if(d.direccion){const dir=document.getElementById('footerDireccion');if(dir){dir.textContent=d.direccion;dir.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(d.direccion);}}
    if(d.horario){const hor=document.getElementById('footerHorario');if(hor)hor.textContent=d.horario;}
    /* El mail salia en dos lugares y el campo solo actualizaba el icono de arriba. */
    if(d.email){const fe=document.getElementById('footerEmail');if(fe){fe.textContent=d.email;fe.href='mailto:'+d.email;}}
    const ho=document.querySelector('.hero-overlay');
    if(ho){
        if(d.heroImg&&d.heroImg.startsWith('http')){
            const heroOptim=optImg(d.heroImg,1600);
            /* El arranque temprano de index.html ya pudo poner esta misma imagen con
               la URL cacheada. Volver a asignarla reiniciaria la transicion y haria
               parpadear el hero, asi que solo se toca si cambio. */
            if(ho.dataset.heroSrc!==heroOptim&&window.__heroPre!==heroOptim){
                const poner=(u)=>{ho.style.backgroundImage='url('+u+')';ho.style.backgroundSize='cover';ho.style.backgroundPosition='center';ho.style.opacity='0.35';ho.dataset.heroSrc=heroOptim;};
                const pre=new Image();pre.fetchPriority='high';
                pre.onload=()=>poner(heroOptim);
                pre.onerror=()=>poner(d.heroImg);
                pre.src=heroOptim;
            }
        }else{
            ho.style.opacity='0.35';
        }
    }
    /* Un solo <style> reutilizado: applySiteContent corre dos veces (cache y red) y
       antes cada pasada agregaba otra etiqueta al head. */
    if(d.ctaImg&&d.ctaImg.startsWith('http')&&document.querySelector('.cta-background')){
        let st=document.getElementById('ctaImgStyle');
        if(!st){st=document.createElement('style');st.id='ctaImgStyle';document.head.appendChild(st);}
        st.textContent='.cta-background::before{background-image:url('+d.ctaImg+')!important}';
    }
    if(d.logoIcon&&d.logoIcon.startsWith('http')){const li=document.querySelector('.logo-img');if(li)li.src=d.logoIcon;}
    if(d.logoText&&d.logoText.startsWith('http')){const lt=document.querySelector('.brand-text-img');if(lt)lt.src=d.logoText;}
    if(d.logoFooter&&d.logoFooter.startsWith('http')){const lf=document.querySelector('.footer-brand img');if(lf)lf.src=d.logoFooter;}
    huCinta();
}
/* La imagen del hero no aparecia hasta que terminaban TRES esperas encadenadas:
   cargar el bundle de Firebase, la ida y vuelta a Firestore por config/siteContent,
   y recien ahi bajar la imagen. Medido en produccion: la peticion de la imagen no
   arrancaba hasta los 1225 ms y el hero se veia a los ~2070 ms.
   Ahora el contenido de la visita anterior queda en localStorage y se pinta al
   instante -index.html ademas precarga la imagen desde el <head> con esa misma URL-,
   mientras Firestore revalida por atras y corrige si algo cambio. */
async function loadSiteContent(){
    const cache=scCacheLeer();
    if(cache)applySiteContent(cache);
    try{
        const snap=await db.collection('config').doc('siteContent').get();
        if(!snap.exists)return;
        const d=snap.data();
        applySiteContent(d);
        scCacheGuardar(d);
    }catch(e){console.log('Site content not loaded:',e);}
}
loadSiteContent();

// === REVIEWS ===
let allReviewsIndex=[];let rvFilter='all';let rvPage=0;
async function loadReviews(){
    const grid=document.getElementById('reviewsGrid');if(!grid)return;
    try{
        const snap=await db.collection('resenas').orderBy('fecha','desc').limit(50).get();
        allReviewsIndex=snap.docs.filter(d=>{const r=d.data();return r.visible===true&&r.usado===true;}).map(d=>{const r=d.data();return{...r,fecha:r.fecha&&r.fecha.toDate?r.fecha.toDate():new Date()};});
        const filtersEl=document.getElementById('reviewsFilters');
        if(filtersEl)filtersEl.style.display=allReviewsIndex.length>0?'flex':'none';
        rvPage=0;renderReviewsIndex();
    }catch(e){console.error('Reviews error:',e);grid.innerHTML='';}
}
function filterReviews(f){
    rvFilter=f;rvPage=0;
    document.querySelectorAll('.rv-filter-btn').forEach(b=>b.classList.remove('active'));
    event.target.classList.add('active');
    renderReviewsIndex();
}
window.filterReviews=filterReviews;
function rvGoPage(p){rvPage=p;renderReviewsIndex();document.getElementById('resenas').scrollIntoView({behavior:'smooth'});}
window.rvGoPage=rvGoPage;
function renderReviewsIndex(){
    const grid=document.getElementById('reviewsGrid');if(!grid)return;
    let items=allReviewsIndex;
    if(rvFilter==='positive')items=items.filter(r=>(r.estrellas||0)>=3);
    else if(rvFilter==='negative')items=items.filter(r=>(r.estrellas||0)<=2);
    else if(typeof rvFilter==='number')items=items.filter(r=>(r.estrellas||0)===rvFilter);
    const isMobile=window.innerWidth<=768;
    const perPage=isMobile?4:10;
    const pages=Math.ceil(items.length/perPage)||1;
    if(rvPage>=pages)rvPage=pages-1;
    const shown=items.slice(rvPage*perPage,(rvPage+1)*perPage);
    if(!shown.length){grid.innerHTML='<div style="text-align:center;padding:2rem;color:#999;grid-column:1/-1"><p>'+(rvFilter==='all'?'Aun no hay opiniones.':'No hay opiniones con este filtro.')+'</p></div>';document.getElementById('reviewsPager').innerHTML='';return;}
    grid.innerHTML=shown.map(r=>{
        const stars='&#9733;'.repeat(r.estrellas||0)+'&#9734;'.repeat(5-(r.estrellas||0));
        const fecha=r.fecha.toLocaleDateString('es-AR');
        const hora=r.fecha.toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'});
        return '<div class="review-card"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.3rem"><div class="review-stars">'+stars+'</div><span class="review-date">'+fecha+' '+hora+'</span></div><div class="review-text">"'+esc(r.comentario||'')+'"</div><div class="review-author">'+esc(r.nombre||'')+'</div></div>';
    }).join('');
    const pg=document.getElementById('reviewsPager');
    if(pages>1){pg.innerHTML='<button onclick="rvGoPage('+(rvPage-1)+')" style="padding:0.4rem 1rem;border:1px solid #ccc;border-radius:8px;background:white;cursor:pointer"'+(rvPage===0?' disabled':'')+'>Ant</button><span style="padding:0.4rem 0.5rem;font-size:0.85rem;color:#666">'+(rvPage+1)+'/'+pages+'</span><button onclick="rvGoPage('+(rvPage+1)+')" style="padding:0.4rem 1rem;border:1px solid #ccc;border-radius:8px;background:white;cursor:pointer"'+(rvPage>=pages-1?' disabled':'')+'>Sig</button>';}else{pg.innerHTML='';}
}
loadReviews();


/* ===== AUTH CLIENTES ===== */
const authClient = firebase.auth();

/* La fuente de verdad del estado de login es onAuthStateChanged (más abajo).
   No llamamos _onUserLogin desde acá para evitar ejecuciones duplicadas. */
let clienteAuth = null; // datos del cliente en Firestore
let _pedidosListener = null;

/* Detectar mobile (iOS, Android, cualquier browser móvil) */
const _isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
const _isMobileAuth = _isIOS || /Android|webOS|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

/* Inicializar auth */
let _loginActivo = sessionStorage.getItem('_authLoginActivo') === '1';
let _authProcesando = false; /* evita ejecuciones concurrentes de _onUserLogin */
let _ultimoUidProcesado = null; /* evita reprocesar el mismo usuario */

/* 1) Persistencia LOCAL primero: la sesión sobrevive a recargas y cierres del navegador */
authClient.setPersistence(firebase.auth.Auth.Persistence.LOCAL)
    .catch(e => console.error('setPersistence error:', e));

/* 2) onAuthStateChanged es la ÚNICA fuente de verdad del login.
   Se dispara al cargar (si hay sesión), tras popup, y tras volver de un redirect. */
authClient.onAuthStateChanged(async user => {
    if (user) {
        /* Evitar reprocesar el mismo usuario o ejecuciones concurrentes */
        if (_authProcesando) return;
        if (_ultimoUidProcesado === user.uid && clienteAuth) {
            _updateNavAuth(user);
            return;
        }
        _authProcesando = true;
        const wasActive = _loginActivo;
        _loginActivo = false;
        sessionStorage.removeItem('_authLoginActivo');
        try {
            await _onUserLogin(user, wasActive);
            _ultimoUidProcesado = user.uid;
        } catch (e) {
            console.error('_onUserLogin error:', e);
        } finally {
            _authProcesando = false;
        }
    } else {
        _ultimoUidProcesado = null;
        _onUserLogout();
    }
});

/* 3) getRedirectResult: solo para detectar el retorno de un login por redirect (fallback)
   y manejar acciones post-login (ej. abrir el carrito). El login en sí lo hace onAuthStateChanged. */
authClient.getRedirectResult().then(result => {
    if (result && result.user) {
        /* El usuario volvió de un redirect exitoso. onAuthStateChanged ya lo procesa.
           Acá solo manejamos la intención de compra previa. */
        if (sessionStorage.getItem('_intentoCompra') === '1') {
            sessionStorage.removeItem('_intentoCompra');
            setTimeout(() => { if (carrito.length > 0 && typeof openCart === 'function') openCart(); }, 1000);
        }
    }
}).catch(e => { console.error('getRedirectResult error:', e); });

async function _onUserLogin(user, showModal=false) {
    /* Mostrar avatar inmediatamente mientras carga Firestore */
    _updateNavAuth(user);
    /* checkout se refresca al final de _onUserLogin, después de cargar Firestore */
    /* Cargar o crear doc en clientesAuth */
    const ref = db.collection('clientesAuth').doc(user.uid);
    const snap = await ref.get();
    if (!snap.exists) {
        /* Asignar ID de cliente incremental */
        let clienteId = 1;
        try {
            const cntRef = db.collection('config').doc('clientesAuthCount');
            await db.runTransaction(async t => {
                const s = await t.get(cntRef);
                clienteId = (s.exists ? (parseInt(s.data().count) || 0) : 0) + 1;
                t.set(cntRef, { count: clienteId });
            });
        } catch(e) { console.warn('clienteId error:', e); }
        /* Nuevo cliente — crear doc básico */
        /* Google ya nos dice como se llama la persona: displayName viene en el mismo
           objeto `user` y de hecho se usa mas abajo para las iniciales del avatar. Pero
           el alta lo guardaba en blanco, asi que en el panel el cliente quedaba como
           "Sin nombre / datos incompletos" para siempre si nunca completaba el modal
           -que solo aparece en el login activo, no al restaurar la sesion-.
           Se parte por el primer espacio: lo que sigue es apellido. El telefono no lo
           da Google, asi que "datos incompletos" se mantiene hasta que lo carguen. */
        const _dn = (user.displayName || '').trim();
        const _corte = _dn.indexOf(' ');
        const _nombre = _corte > 0 ? _dn.slice(0, _corte) : _dn;
        const _apellido = _corte > 0 ? _dn.slice(_corte + 1).trim() : '';
        await ref.set({
            email: user.email,
            nombre: _nombre,
            apellido: _apellido,
            telefono: '',
            direcciones: [],
            clienteId: clienteId,
            creadoEn: firebase.firestore.FieldValue.serverTimestamp(),
            ultimoAcceso: firebase.firestore.FieldValue.serverTimestamp(),
            visitas: 1
        });
        clienteAuth = { uid: user.uid, email: user.email, nombre: _nombre, apellido: _apellido, telefono: '', direcciones: [], clienteId };
    } else {
        clienteAuth = { uid: user.uid, ...snap.data(), clienteId: snap.data().clienteId || null };
        /* Registrar ultimo acceso para las metricas del admin.
           Throttle diario: si ya se registro una visita hoy, no se vuelve a escribir. Sin esto
           cada recarga de la pagina seria una escritura a Firestore. */
        try {
            const prev = snap.data().ultimoAcceso;
            const prevDate = prev && prev.toDate ? prev.toDate() : (prev ? new Date(prev) : null);
            const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
            if (!prevDate || prevDate < hoy) {
                ref.update({
                    ultimoAcceso: firebase.firestore.FieldValue.serverTimestamp(),
                    visitas: firebase.firestore.FieldValue.increment(1)
                }).catch(e => console.warn('ultimoAcceso:', e.message));
            }
        } catch (e) { console.warn('ultimoAcceso error:', e.message); }
        /* Los clientes dados de alta antes de 51e3f84 tienen el documento creado con el
           nombre en blanco, asi que arreglar el alta no los alcanza: en el panel siguen
           como "Sin nombre" para siempre. Google sigue diciendo como se llaman en cada
           login, no solo en el primero, asi que se completa lo que falta la proxima vez
           que entran. Solo si los DOS campos estan vacios, para no pisar lo que la
           persona haya editado despues a mano. */
        try {
            const _dn = (user.displayName || '').trim();
            if (_dn && !clienteAuth.nombre && !clienteAuth.apellido) {
                const _corte = _dn.indexOf(' ');
                const _nombre = _corte > 0 ? _dn.slice(0, _corte) : _dn;
                const _apellido = _corte > 0 ? _dn.slice(_corte + 1).trim() : '';
                await ref.update({ nombre: _nombre, apellido: _apellido });
                clienteAuth.nombre = _nombre;
                clienteAuth.apellido = _apellido;
            }
        } catch (e) { console.warn('No se pudo completar el nombre:', e.message); }
    }
    _updateNavAuth(user);
    ptIniciar();
    /* Si faltan datos obligatorios Y fue un login activo, mostrar modal */
    if (showModal && (!clienteAuth.nombre || !clienteAuth.apellido || !clienteAuth.telefono)) {
        _showModalDatos();
    }
    /* Si el checkout estaba abierto, refrescar solo la parte de auth sin resetear el formulario */
    if (document.getElementById('checkoutModal')?.classList.contains('show')) {
        _refreshCheckoutAuth();
    }
}

function _refreshCheckoutAuth() {
    /* Se cerró la sesión con el checkout abierto: no queda un formulario que no
       se puede confirmar, se cierra y se avisa. */
    if (!clienteAuth) { closeCheckoutModal(); showToast('Cerraste la sesión: iniciá sesión para comprar','info'); return; }
    const datosSection = document.getElementById('chkDatosSection');
    const confirmBtn = document.getElementById('chkConfirmBtn');
    if (datosSection) datosSection.style.display = 'block';
    if (confirmBtn) confirmBtn.style.display = '';
    /* Pre-llenar solo si el campo está vacío (no pisar lo que el usuario escribió) */
    const n = document.getElementById('chkNombre');
    const a = document.getElementById('chkApellido');
    const t = document.getElementById('chkTelefono');
    if (n && !n.value) n.value = clienteAuth.nombre || '';
    if (a && !a.value) a.value = clienteAuth.apellido || '';
    if (t && !t.value) t.value = clienteAuth.telefono || '';
    /* Cargar direcciones guardadas */
    const dirs = clienteAuth.direcciones || [];
    const wrap = document.getElementById('chkDirGuardadasWrap');
    const sel = document.getElementById('chkDirSelect');
    const nuevaDirWrap = document.getElementById('chkNuevaDirWrap');
    const nomDirWrap = document.getElementById('chkNombreDirWrap');
    if (dirs.length) {
        _chkLlenarSelect();
        if (wrap) wrap.style.display = 'block';
        if (nuevaDirWrap) nuevaDirWrap.style.display = 'none';
        /* Solo pre-seleccionar si no hay dirección ya elegida */
        if (!document.getElementById('chkDireccion').value) {
            sel.value = '0';
            _chkUsarGuardada(0);
        } else sel.value = 'nueva';
    } else {
        if (wrap) wrap.style.display = 'none';
        if (nuevaDirWrap) nuevaDirWrap.style.display = 'block';
        if (nomDirWrap) nomDirWrap.style.display = 'block';
    }
    updateCheckoutResumen();
}

function _onUserLogout() {
    clienteAuth = null;
    _ultimoUidProcesado = null;
    _authProcesando = false;
    _updateNavAuth(null);
    if (_pedidosListener) { _pedidosListener(); _pedidosListener = null; }
    ptDetener();
    closeCuenta();
}

function _updateNavAuth(user) {
    const authBtn = document.getElementById('authNavBtn');
    const loginBtn = document.getElementById('loginNavBtn');
    const loginBtnMobile = document.getElementById('loginNavBtnMobile');
    const userBtn = document.getElementById('userNavBtn');
    const initials = document.getElementById('avatarInitials');
    const udNombre = document.getElementById('udNombre');
    const udEmail = document.getElementById('udEmail');
    if (!authBtn) return;
    authBtn.style.display = 'flex';
    if (user) {
        loginBtn.style.display = 'none';
        if (loginBtnMobile){loginBtnMobile.style.display='none';loginBtnMobile.style.visibility='hidden';}
        userBtn.style.display = 'flex';
        const nombre = (clienteAuth && clienteAuth.nombre) || user.displayName || '';
        const apellido = (clienteAuth && clienteAuth.apellido) || '';
        initials.textContent = ((nombre[0] || '') + (apellido[0] || '')).toUpperCase() || user.email[0].toUpperCase();
        udNombre.textContent = (nombre + (apellido ? ' ' + apellido : '')) || user.email;
        udEmail.textContent = user.email;
    } else {
        loginBtn.style.display = 'flex';
        if (loginBtnMobile){loginBtnMobile.style.display='flex';loginBtnMobile.style.visibility='visible';}
        userBtn.style.display = 'none';
    }
}

function onMobilePersonaClick() {
    if (clienteAuth) { toggleUserMenu(); } else { authLogin(); }
}
function authLogin() {
    try {
        _loginActivo = true;
        sessionStorage.setItem('_authLoginActivo', '1');
        const provider = new firebase.auth.GoogleAuthProvider();
        provider.addScope('email');
        provider.addScope('profile');
        provider.setCustomParameters({ prompt: 'select_account' });
        /* POPUP-FIRST en TODOS los dispositivos (desktop y móvil).
           Es lo recomendado por Firebase desde 2024: no depende de cookies de terceros
           (que Safari/Firefox/Chrome bloquean) y es más confiable que redirect en móvil/iOS.
           El redirect queda solo como fallback automático cuando el popup falla. */
        firebase.auth().signInWithPopup(provider)
            .then(result => {
                /* No llamamos _onUserLogin acá: onAuthStateChanged ya lo procesa
                   automáticamente cuando el popup tiene éxito. Solo marcamos el flag
                   para que onAuthStateChanged sepa que fue un login activo (mostrar modal). */
                if (result && result.user) {
                    _loginActivo = true;
                }
                sessionStorage.removeItem('_authLoginActivo');
            })
            .catch(e => {
                console.error('popup error:', e.code, e.message);
                /* Errores donde el popup no es viable → caer a redirect */
                const necesitaRedirect = [
                    'auth/popup-blocked',
                    'auth/cancelled-popup-request',
                    'auth/popup-closed-by-user',
                    'auth/operation-not-supported-in-this-environment',
                    'auth/web-storage-unsupported',
                    'auth/network-request-failed'
                ].includes(e.code);
                /* popup-closed-by-user en móvil suele ser el navegador bloqueando el popup,
                   no el usuario cerrándolo: en móvil siempre intentamos redirect como fallback. */
                const esCierreEnMovil = e.code === 'auth/popup-closed-by-user' && _isMobileAuth;
                if (necesitaRedirect || esCierreEnMovil) {
                    firebase.auth().signInWithRedirect(provider).catch(er => {
                        console.error('redirect fallback error:', er.code, er.message);
                        showToast('No se pudo iniciar sesión. Probá de nuevo o usá otro navegador.', 'error');
                        _loginActivo = false;
                        sessionStorage.removeItem('_authLoginActivo');
                    });
                    return;
                }
                /* En desktop, si el usuario cerró el popup a propósito, no mostramos error */
                if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/user-cancelled') {
                    showToast('Error al iniciar sesión: ' + (e.message || e.code), 'error');
                }
                _loginActivo = false;
                sessionStorage.removeItem('_authLoginActivo');
            });
    } catch(e) {
        console.error('authLogin error:', e);
        showToast('Error al iniciar sesión: ' + e.message, 'error');
        _loginActivo = false;
        sessionStorage.removeItem('_authLoginActivo');
    }
}

function authLogout() {
    authClient.signOut();
    closeUserMenu();
}

function toggleUserMenu() {
    document.getElementById('userDropdown').classList.toggle('open');
}

function closeUserMenu() {
    document.getElementById('userDropdown')?.classList.remove('open');
}

/* Cerrar dropdown al clickear fuera */
document.addEventListener('click', function(e) {
    const btn = document.getElementById('avatarNavBtn');
    const dd = document.getElementById('userDropdown');
    if (dd && btn && !btn.contains(e.target) && !dd.contains(e.target)) {
        dd.classList.remove('open');
    }
});

/* === MODAL COMPLETAR DATOS === */
function _showModalDatos() {
    const m = document.getElementById('modalCompletarDatos');
    if (!m) return;
    m.style.display = 'flex';
    if (clienteAuth) {
        document.getElementById('cdNombre').value = clienteAuth.nombre || '';
        document.getElementById('cdApellido').value = clienteAuth.apellido || '';
        document.getElementById('cdTelefono').value = clienteAuth.telefono || '';
    }
}
/* El modal no tenia forma de cerrarse: solo se salia recargando. Ahora tiene X,
   cierra al clickear afuera y con Escape. Completar los datos dejo de ser obligatorio
   (el checkout ya los pide y los guarda, y el nombre se completa solo desde Google),
   asi que dejar cerrar no rompe ningun flujo. */
function cerrarCompletarDatos() {
    const m = document.getElementById('modalCompletarDatos');
    if (m) m.style.display = 'none';
}
document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    const m = document.getElementById('modalCompletarDatos');
    if (m && m.style.display !== 'none') cerrarCompletarDatos();
});

async function guardarDatosCliente() {
    const nombre = document.getElementById('cdNombre').value.trim();
    const apellido = document.getElementById('cdApellido').value.trim();
    const telefono = document.getElementById('cdTelefono').value.trim();
    const err = document.getElementById('cdError');
    if (!nombre || !apellido || !telefono) {
        err.textContent = 'Completá todos los campos obligatorios.';
        err.style.display = 'block';
        return;
    }
    err.style.display = 'none';
    try {
        const user = authClient.currentUser;
        await db.collection('clientesAuth').doc(user.uid).update({ nombre, apellido, telefono });
        clienteAuth.nombre = nombre;
        clienteAuth.apellido = apellido;
        clienteAuth.telefono = telefono;
        document.getElementById('modalCompletarDatos').style.display = 'none';
        _updateNavAuth(user);
    } catch (e) {
        err.textContent = 'Error al guardar: ' + e.message;
        err.style.display = 'block';
    }
}

/* === MODAL PERFIL === */
/* Perfil e historial ahora son pestañas de "Mi cuenta" (openCuenta, en el bloque de puntos).
   Los nombres viejos quedan para no romper nada que los llame. */
function openPerfilModal() { openCuenta('datos'); }
function closePerfilModal() { closeCuenta(); }
function switchPerfilTab(tab) { cuentaTab(tab); }

async function guardarPerfil() {
    const nombre = document.getElementById('pfNombre').value.trim();
    const apellido = document.getElementById('pfApellido').value.trim();
    const telefono = document.getElementById('pfTelefono').value.trim();
    if (!nombre || !apellido || !telefono) { showToast('Completá todos los campos', 'error'); return; }
    try {
        await db.collection('clientesAuth').doc(clienteAuth.uid).update({ nombre, apellido, telefono });
        clienteAuth.nombre = nombre; clienteAuth.apellido = apellido; clienteAuth.telefono = telefono;
        _updateNavAuth(authClient.currentUser);
        showToast('Datos guardados', 'success');
        _renderCuentaHead();
    } catch (e) { showToast('Error: ' + e.message, 'error'); }
}

/* === DIRECCIONES === */
function renderDirecciones() {
    const dirs = clienteAuth?.direcciones || [];
    const c = document.getElementById('listaDirecciones');
    if (!c) return;
    const addBtn = document.getElementById('btnAgregarDir');
    if (addBtn) addBtn.style.display = dirs.length >= 5 ? 'none' : 'block';
    if (!dirs.length) { c.innerHTML = '<p style="color:#999;font-size:0.88rem">No tenés direcciones guardadas.</p>'; return; }
    c.innerHTML = dirs.map((d, i) => `
        <div class="dir-card">
            <div><div class="dir-card-name">${esc(d.nombre)}</div><div class="dir-card-text">${esc(d.texto + (d.detalle ? ' - ' + d.detalle : ''))}</div>
            ${_geoDeDir(d) ? '<div class="dir-card-ok"><i class="bi bi-geo-alt-fill"></i> Marcada en el mapa · <button type="button" onclick="marcarDireccionMapa(' + i + ')">Cambiar</button></div>'
              : '<div class="dir-card-falta"><i class="bi bi-exclamation-triangle-fill"></i> Falta marcar el punto en el mapa · <button type="button" onclick="marcarDireccionMapa(' + i + ')">Marcar</button></div>'}</div>
            <button class="dir-card-del" onclick="eliminarDireccion(${i})" aria-label="Eliminar"><i class="bi bi-trash"></i></button>
        </div>`).join('');
}

let _dirNuevaGeo = null;
function mostrarFormDir() {
    document.getElementById('formDireccion').style.display = 'block';
    document.getElementById('dirNombre').value = '';
    _dirNuevaGeo = null;
    _renderDirNuevaGeo();
}
function _renderDirNuevaGeo() {
    const el = document.getElementById('dirElegida');
    if (!el) return;
    el.innerHTML = _dirNuevaGeo
        ? '<div class="chk-dir-elegida"><i class="bi bi-geo-alt-fill"></i><div><b>' + esc(DirMapa.textoCompleto(_dirNuevaGeo)) + '</b><small>' + (_dirNuevaGeo.sinMapa ? 'Sin ubicación en el mapa' : 'Ubicación marcada en el mapa') + '</small></div><button type="button" onclick="elegirDirNuevaMapa()">Cambiar</button></div>'
        : '<button type="button" class="chk-dir-elegir" onclick="elegirDirNuevaMapa()"><i class="bi bi-geo-alt-fill"></i> Elegir en el mapa</button>';
}
async function elegirDirNuevaMapa() {
    if (typeof DirMapa === 'undefined') { showToast('No se pudo abrir el mapa. Recargá la página.', 'error'); return; }
    const r = await DirMapa.abrir(_dirNuevaGeo || {});
    if (r) { _dirNuevaGeo = r; _renderDirNuevaGeo(); }
}

function cancelarFormDir() {
    document.getElementById('formDireccion').style.display = 'none';
    _dirNuevaGeo = null;
}

async function guardarDireccion() {
    /* sanitizeText ademas de escapar al mostrar: estos valores los lee tambien
       el panel /admin, asi que no queremos guardar HTML en la base. */
    const nombre = sanitizeText(document.getElementById('dirNombre').value, 60);
    if (!nombre) { showToast('Poné un nombre para la dirección (ej: Mi casa)', 'error'); document.getElementById('dirNombre').focus(); return; }
    if (!_dirNuevaGeo) { showToast('Elegí la dirección en el mapa', 'error'); elegirDirNuevaMapa(); return; }
    const dirs = clienteAuth.direcciones || [];
    if (dirs.length >= 5) { showToast('Máximo 5 direcciones', 'error'); return; }
    const nueva = { nombre, texto: sanitizeText(_dirNuevaGeo.texto, 150) };
    if (_dirNuevaGeo.detalle) nueva.detalle = sanitizeText(_dirNuevaGeo.detalle, 60);
    if (!_dirNuevaGeo.sinMapa) { nueva.lat = _dirNuevaGeo.lat; nueva.lng = _dirNuevaGeo.lng; nueva.placeId = _dirNuevaGeo.placeId || null; }
    dirs.push(nueva);
    try {
        await db.collection('clientesAuth').doc(clienteAuth.uid).update({ direcciones: dirs });
        clienteAuth.direcciones = dirs;
        cancelarFormDir();
        renderDirecciones();
        showToast('Dirección guardada', 'success');
    } catch (e) { dirs.pop(); showToast('Error: ' + e.message, 'error'); }
}

/* Direccion guardada sin punto (de antes del mapa) o para corregirla */
async function marcarDireccionMapa(idx) {
    if (typeof DirMapa === 'undefined') { showToast('No se pudo abrir el mapa. Recargá la página.', 'error'); return; }
    const dirs = clienteAuth.direcciones || [];
    const d = dirs[idx];
    if (!d) return;
    const r = await DirMapa.abrir({ texto: d.texto, detalle: d.detalle || '', lat: d.lat, lng: d.lng, placeId: d.placeId });
    if (!r || r.sinMapa) return;
    dirs[idx] = Object.assign({}, d, { texto: sanitizeText(r.texto, 150), detalle: sanitizeText(r.detalle || '', 60), lat: r.lat, lng: r.lng, placeId: r.placeId || null });
    try {
        await db.collection('clientesAuth').doc(clienteAuth.uid).update({ direcciones: dirs });
        clienteAuth.direcciones = dirs;
        renderDirecciones();
        showToast('Ubicación guardada', 'success');
    } catch (e) { dirs[idx] = d; showToast('Error: ' + e.message, 'error'); }
}

async function eliminarDireccion(idx) {
    const dirs = clienteAuth.direcciones || [];
    dirs.splice(idx, 1);
    try {
        await db.collection('clientesAuth').doc(clienteAuth.uid).update({ direcciones: dirs });
        clienteAuth.direcciones = dirs;
        renderDirecciones();
    } catch (e) { showToast('Error: ' + e.message, 'error'); }
}

/* === HISTORIAL PEDIDOS === */
let _todosPedidosCliente = [];
let _filtroHistPedidos = 'todos';

function openHistorialModal() { openCuenta('pedidos'); }
function closeHistorialModal() { closeCuenta(); }

function _cargarPedidosCliente() {
    if (!clienteAuth) return;
    const c = document.getElementById('listaPedidosCliente');
    c.innerHTML = '<div style="text-align:center;padding:2rem;color:#999">Cargando...</div>';
    if (_pedidosListener) { _pedidosListener(); }
    _pedidosListener = db.collection('pedidos')
        .where('clienteAuthUid', '==', clienteAuth.uid)
        .orderBy('creadoEn', 'desc')
        .onSnapshot(snap => {
            _todosPedidosCliente = snap.docs.map(d => ({ id: d.id, ...d.data(), creadoEn: d.data().creadoEn?.toDate?.() || new Date() }));
            _renderPedidosCliente();
        }, err => {
            console.warn('pedidos listener error:', err);
            /* Fallback sin orderBy si falta el índice */
            db.collection('pedidos').where('clienteAuthUid', '==', clienteAuth.uid).get()
                .then(snap => {
                    _todosPedidosCliente = snap.docs.map(d => ({ id: d.id, ...d.data(), creadoEn: d.data().creadoEn?.toDate?.() || new Date() })).sort((a,b)=>b.creadoEn-a.creadoEn);
                    _renderPedidosCliente();
                })
                .catch(() => { c.innerHTML = '<div style="text-align:center;padding:2rem;color:#999">Sin pedidos aún.</div>'; });
        });
}

function filterHistPedidos(estado) {
    _filtroHistPedidos = estado;
    document.querySelectorAll('.hist-tab').forEach(b => b.classList.remove('active'));
    const tabs = { todos: 0, pendiente: 1, confirmado: 2, entregado: 3 };
    document.querySelectorAll('.hist-tab')[tabs[estado]]?.classList.add('active');
    _renderPedidosCliente();
}

function _renderPedidosCliente() {
    const c = document.getElementById('listaPedidosCliente');
    let pedidos = _todosPedidosCliente;
    if (_filtroHistPedidos !== 'todos') pedidos = pedidos.filter(p => p.estado === _filtroHistPedidos);
    if (!pedidos.length) {
        c.innerHTML = '<div style="text-align:center;padding:2rem;color:#999">Sin pedidos.</div>';
        return;
    }
    /* Puntos ganados por venta, para decir en cada pedido cuanto sumo */
    const ganadoPorVenta = {};
    _ptMovs.forEach(m => { if (m.tipo === 'gano' && m.ventaId) ganadoPorVenta[m.ventaId] = Number(m.puntos) || 0; });
    const hab = ptHabilitado();
    c.innerHTML = pedidos.map(p => {
        const num = 'N°' + String(p.numero || 0).padStart(3, '0');
        const fecha = p.creadoEn.toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });
        const its = p.items || [];
        const items = its.slice(0, 4).map(i => '<li>' + esc(i.nombre) + ' <span>x' + i.cantidad + '</span>' + (i.canje ? ' <em>canje</em>' : '') + '</li>').join('') + (its.length > 4 ? '<li class="mas">y ' + (its.length - 4) + ' más</li>' : '');
        const estadoClass = 'estado-' + (p.estado || 'pendiente');
        const estadoLabel = { pendiente: 'Pendiente', confirmado: 'Confirmado', entregado: 'Entregado' }[p.estado] || esc(p.estado || '');
        /* Linea de puntos del pedido: lo que uso y lo que sumo (o va a sumar) */
        let pts = '';
        if (hab || p.puntosUsar || its.some(i => i.canje)) {
            const partes = [];
            const mal = p.puntosEstado === 'rechazado' || p.puntosEstado === 'error';
            if (Number(p.puntosUsar) > 0 || its.some(i => i.canje)) {
                if (mal) partes.push('<span class="mal"><i class="bi bi-exclamation-circle"></i> No pudimos aplicar tus puntos en este pedido; te escribimos para resolverlo.</span>');
                else if (p.puntosEstado === 'devuelto') partes.push('<span><i class="bi bi-arrow-counterclockwise"></i> Te devolvimos los puntos de este pedido.</span>');
                else {
                    const usados = Number(p.puntosUsar) > 0 ? 'Usaste ' + ptFmt(p.puntosUsar) + ' puntos (-$' + formatPrice(p.puntosDescuento || 0) + ')' : '';
                    const canjeados = its.filter(i => i.canje).map(i => esc(i.nombre)).join(', ');
                    partes.push('<span><i class="bi bi-stars"></i> ' + usados + (canjeados ? (usados ? ' y canjeaste ' : 'Canjeaste ') + canjeados : '') + '</span>');
                }
            }
            if (hab) {
                if (p.ventaId && ganadoPorVenta[p.ventaId]) partes.push('<span class="gano"><i class="bi bi-plus-circle"></i> Sumaste ' + ptFmt(ganadoPorVenta[p.ventaId]) + ' puntos</span>');
                else if (!p.ventaId || !(p.ventaId in ganadoPorVenta)) {
                    const g = ptGanaria((Number(p.total) || 0) - (Number(p.envio) || 0));
                    if (g > 0) partes.push('<span class="gana"><i class="bi bi-hourglass-split"></i> Vas a sumar ~' + ptFmt(g) + ' puntos cuando recibas el pedido y esté pago</span>');
                }
            }
            if (partes.length) pts = '<div class="pedido-hist-pts">' + partes.join('') + '</div>';
        }
        return `<div class="pedido-hist-card">
            <div class="pedido-hist-top">
                <span class="pedido-hist-num">${num}</span>
                <span class="pedido-hist-estado ${estadoClass}">${estadoLabel}</span>
                <span class="pedido-hist-total">$${(p.total||0).toLocaleString('es-AR')}</span>
            </div>
            <div class="pedido-hist-fecha">${fecha} · ${p.tipoEntrega==='envio'?'Envío a domicilio':'Retiro'}</div>
            ${seguimientoPedidoHtml(p.estado||'pendiente')}
            <ul class="pedido-hist-items">${items}</ul>
            ${pts}
            <button class="btn-repetir" onclick="repetirPedido('${p.id}')"><i class="bi bi-arrow-repeat"></i> Repetir pedido</button>
        </div>`;
    }).join('');
}

async function repetirPedido(pedidoId) {
    const pedido = _todosPedidosCliente.find(p => p.id === pedidoId);
    if (!pedido) return;
    let agregados = 0, omitidos = [];
    carrito = [];
    for (const item of (pedido.items || [])) {
        /* Los canjes con puntos no se repiten: se vuelven a canjear desde la tienda de puntos */
        if (item.canje) continue;
        const prod = productos.find(p => p.id === item.id);
        if (!prod) { omitidos.push(item.nombre + ' (ya no existe)'); continue; }
        if ((prod.stock || 0) <= 0) { omitidos.push(item.nombre + ' (sin stock)'); continue; }
        carrito.push({ id: prod.id, nombre: prod.nombre, precio: prod.precio, imagen: prod.imagen, cantidad: item.cantidad });
        agregados++;
    }
    saveCart(); updateCartUI();
    closeHistorialModal();
    if (omitidos.length) showToast('Omitidos: ' + omitidos.join(', '), 'error');
    if (agregados) { showToast('Pedido cargado en tu carrito', 'success'); openCart(); }
}

/* ===== PROGRAMA DE PUNTOS =====
   El saldo se LEE de puntos/{uid} (en vivo) y nunca se escribe desde aca: lo mueven las Cloud
   Functions (functions/puntos.js) y el panel. Lo que hace la tienda es pedir: el pedido sale con
   puntosUsar / puntosDescuento y los canjes como items a $0 (canje:true), y procesarPuntosPedido
   lo revalida contra el saldo antes de descontar. Si algo no cierra, el pedido queda marcado
   para el comercio y no se descuenta nada.
   ptNorm, ptMaxDescuento y ptUsables son gemelas de functions/puntos.js (normalizarConfig,
   maxDescuentoPesos, puntosUsables): si se cambia una, cambiar la otra. */
const PT_DEFECTO={activo:false,probadores:[],pesosPorPunto:1000,valorPunto:20,minimoParaUsar:50,topePorcentaje:30,mesesVencimiento:12,combinarConCupon:true};
let _ptCfg=null;          /* config normalizada */
let _ptDoc=null;          /* puntos/{uid} del cliente (o null si todavia no tiene) */
let _ptMovs=[];           /* ultimos movimientos */
let _ptPremios=null;      /* puntosPremios activos (se cargan al abrir la tienda o la cuenta) */
let _ptUnsub=null,_ptUnsubMovs=null;
let _ptUsar=true;         /* toggle del checkout: PRENDIDO por defecto cada vez que se abre */
let _canjes=[];           /* [{premioId,productoId,nombre,imagen,puntos,cantidad}] para el proximo pedido */
function ptNum(v,d,mn,mx){const n=Number(v);return isFinite(n)?Math.min(mx,Math.max(mn,n)):d;}
function ptNorm(c){c=c||{};return{activo:c.activo===true,probadores:Array.isArray(c.probadores)?c.probadores.filter(x=>typeof x==='string'):[],pesosPorPunto:Math.round(ptNum(c.pesosPorPunto,PT_DEFECTO.pesosPorPunto,1,10000000)),valorPunto:ptNum(c.valorPunto,PT_DEFECTO.valorPunto,0,1000000),minimoParaUsar:Math.round(ptNum(c.minimoParaUsar,PT_DEFECTO.minimoParaUsar,0,1000000)),topePorcentaje:ptNum(c.topePorcentaje,PT_DEFECTO.topePorcentaje,0,100),mesesVencimiento:Math.round(ptNum(c.mesesVencimiento,PT_DEFECTO.mesesVencimiento,0,120)),combinarConCupon:c.combinarConCupon!==false};}
function ptMaxDescuento(base){return Math.max(0,Math.floor(base*_ptCfg.topePorcentaje/100));}
function ptUsables(saldo,base){if(!(_ptCfg.valorPunto>0))return 0;const n=Math.min(Math.max(0,Math.floor(saldo)),Math.floor(ptMaxDescuento(base)/_ptCfg.valorPunto));return n>=Math.max(1,_ptCfg.minimoParaUsar)?n:0;}
function ptHabilitado(){return !!(clienteAuth&&_ptCfg&&(_ptCfg.activo||_ptCfg.probadores.includes(clienteAuth.uid)));}
function ptSaldo(){return Math.max(0,Math.floor(Number(_ptDoc&&_ptDoc.saldo)||0));}
function ptEnCanjes(){return _canjes.reduce((s,c)=>s+c.puntos*c.cantidad,0);}
const ptFmt=n=>Math.round(Number(n)||0).toLocaleString('es-AR');
function ptGanaria(montoProductos){return _ptCfg&&_ptCfg.pesosPorPunto>0?Math.floor(Math.max(0,montoProductos)/_ptCfg.pesosPorPunto):0;}

/* Cuenta del checkout: base = productos ya sin el cupon. Devuelve lo que se usa y por que no. */
function ptCalcular(base){
    const r={habilitado:ptHabilitado(),saldo:ptSaldo(),enCanjes:ptEnCanjes(),usar:0,descuento:0,motivo:''};
    if(!r.habilitado)return r;
    r.libres=Math.max(0,r.saldo-r.enCanjes);
    if(_cuponAplicado&&!_ptCfg.combinarConCupon){r.motivo='Los puntos no se combinan con cupones.';return r;}
    const n=ptUsables(r.libres,base);
    if(!n){
        if(r.libres<_ptCfg.minimoParaUsar)r.motivo=r.saldo>=_ptCfg.minimoParaUsar&&r.enCanjes?'El resto de tus puntos está en los canjes.':'Te faltan '+ptFmt(_ptCfg.minimoParaUsar-r.libres)+' puntos para usarlos como descuento (mínimo '+ptFmt(_ptCfg.minimoParaUsar)+').';
        return r;
    }
    r.disponibles=n;
    if(_ptUsar){r.usar=n;r.descuento=n*_ptCfg.valorPunto;}
    return r;
}

function ptIniciar(){
    if(!clienteAuth||typeof db==='undefined')return;
    const uid=clienteAuth.uid;
    try{_canjes=JSON.parse(localStorage.getItem('yercoCanjes_'+uid)||'[]');if(!Array.isArray(_canjes))_canjes=[];}catch(e){_canjes=[];}
    db.collection('config').doc('puntos').get().then(s=>{
        _ptCfg=ptNorm(s.exists?s.data():null);
        if(!ptHabilitado()){_ptPintarTodo();return;}
        if(_ptUnsub)_ptUnsub();
        _ptUnsub=db.collection('puntos').doc(uid).onSnapshot(d=>{_ptDoc=d.exists?d.data():null;_ptPintarTodo();},e=>console.warn('puntos:',e.message));
        if(_ptUnsubMovs)_ptUnsubMovs();
        _ptUnsubMovs=db.collection('puntos').doc(uid).collection('movs').orderBy('fecha','desc').limit(60).onSnapshot(q=>{_ptMovs=q.docs.map(d=>Object.assign({id:d.id},d.data()));ptCartelBono();if(_cuentaTab==='puntos')_renderCuentaPuntos();if(_cuentaTab==='pedidos')_renderPedidosCliente();},e=>console.warn('movs:',e.message));
    }).catch(e=>console.warn('config puntos:',e.message));
}
/* Cartel del regalo de bienvenida (pedido de Joaco, 30/11): una vez por cuenta en cada
   dispositivo, cuando aparece el movimiento bono_bienvenida (lo da la Cloud Function al crear la
   cuenta, o el panel a los que ya la tenian). Texto exacto que pidio el dueño. */
function ptCartelBono(){
    if(!clienteAuth||!ptHabilitado())return;
    const m=_ptMovs.find(x=>x.id==='bono_bienvenida');
    if(!m)return;
    const k='yercoBonoVisto_'+clienteAuth.uid;
    try{if(localStorage.getItem(k))return;localStorage.setItem(k,'1');}catch(e){}
    const el=document.getElementById('bonoOk');if(!el)return;
    document.getElementById('bonoOkTxt').textContent='Te damos '+ptFmt(m.puntos)+' puntos de regalo para que puedas reclamar en productos o en descuentos para tu primer pedido.';
    el.style.display='flex';
    requestAnimationFrame(()=>el.classList.add('show'));
}
function cerrarBono(){const el=document.getElementById('bonoOk');if(el){el.classList.remove('show');el.style.display='none';}}
function ptDetener(){
    if(_ptUnsub){_ptUnsub();_ptUnsub=null;}
    if(_ptUnsubMovs){_ptUnsubMovs();_ptUnsubMovs=null;}
    _ptDoc=null;_ptMovs=[];_canjes=[];_ptPintarTodo();
}
function _ptGuardarCanjes(){if(clienteAuth){try{localStorage.setItem('yercoCanjes_'+clienteAuth.uid,JSON.stringify(_canjes));}catch(e){}}}
function _ptPintarTodo(){
    const hab=ptHabilitado();
    const it=document.getElementById('udPuntos');
    if(it){it.style.display=hab?'':'none';const b=document.getElementById('udPuntosNum');if(b)b.textContent=ptFmt(ptSaldo());}
    document.querySelectorAll('.cuenta-tab-pt').forEach(b=>{b.style.display=hab?'':'none';});
    if(document.getElementById('modalCuenta')?.style.display==='flex'){_renderCuentaHead();if(_cuentaTab==='puntos')_renderCuentaPuntos();if(_cuentaTab==='canjear')_renderPremios('cuentaPremios');}
    if(_checkoutAbierto())updateCheckoutResumen();
    if(carrito.length)updateCartUI();
    if(document.getElementById('ptTiendaModal')?.classList.contains('show'))_renderPremios('ptTiendaLista');
}

/* --- Premios --- */
async function _ptCargarPremios(){
    if(_ptPremios)return _ptPremios;
    try{const s=await db.collection('puntosPremios').where('activo','==',true).get();_ptPremios=s.docs.map(d=>Object.assign({id:d.id},d.data())).sort((a,b)=>(a.puntos||0)-(b.puntos||0));}
    catch(e){console.warn('premios:',e.message);_ptPremios=[];}
    return _ptPremios;
}
/* Un premio se muestra si el producto existe, esta visible y le queda stock despues del carrito */
function _ptPremioEstado(pr){
    const p=productos.find(x=>x.id===pr.productoId);
    if(!p||p.oculto===true)return null;
    const enCarrito=(carrito.find(i=>i.id===p.id)||{}).cantidad||0;
    const yaCanje=_canjes.filter(c=>c.premioId===pr.id).reduce((s,c)=>s+c.cantidad,0);
    const previos=Number(((_ptDoc&&_ptDoc.canjesPorPremio)||{})[pr.id])||0;
    const libres=ptSaldo()-ptEnCanjes();
    let no='';
    if((Number(p.stock)||0)-enCarrito-yaCanje<=0)no='Sin stock';
    else if(pr.limitePorCliente&&previos+yaCanje>=pr.limitePorCliente)no='Ya lo canjeaste';
    else if(libres<pr.puntos)no='Te faltan '+ptFmt(pr.puntos-libres)+' pts';
    return{p,yaCanje,no};
}
function _renderPremios(contId){
    const c=document.getElementById(contId);if(!c)return;
    if(!_ptPremios){c.innerHTML='<p class="pt-vacio">Cargando premios...</p>';_ptCargarPremios().then(()=>_renderPremios(contId));return;}
    const lista=_ptPremios.map(pr=>({pr,e:_ptPremioEstado(pr)})).filter(x=>x.e);
    if(!lista.length){c.innerHTML='<p class="pt-vacio">Todavía no hay premios para canjear. ¡Seguí sumando puntos!</p>';return;}
    c.innerHTML=lista.map(({pr,e})=>{
        const img=optImg(e.p.imagen,200)||e.p.imagen||'img/default-product.jpg';
        const btn=e.yaCanje
            ?'<button class="pt-premio-btn quitar" onclick="ptQuitarCanje(\''+pr.id+'\')"><i class="bi bi-check-lg"></i> Agregado · quitar</button>'
            :(e.no?'<button class="pt-premio-btn" disabled>'+esc(e.no)+'</button>':'<button class="pt-premio-btn" onclick="ptCanjear(\''+pr.id+'\')"><i class="bi bi-gift"></i> Canjear</button>');
        return '<div class="pt-premio'+(e.no&&!e.yaCanje?' lejos':'')+'"><img src="'+esc(img)+'" alt="" loading="lazy" onerror="this.src=\'img/default-product.jpg\'"><div class="pt-premio-nombre">'+esc(e.p.nombreMostrado||e.p.nombre)+'</div><div class="pt-premio-pts">'+ptFmt(pr.puntos)+' puntos</div>'+btn+'</div>';
    }).join('');
}
function ptCanjear(premioId){
    const pr=(_ptPremios||[]).find(x=>x.id===premioId);if(!pr)return;
    const e=_ptPremioEstado(pr);
    if(!e||e.no){showToast(e?e.no:'Este premio ya no está disponible','error');return;}
    _canjes.push({premioId:pr.id,productoId:e.p.id,nombre:e.p.nombreMostrado||e.p.nombre,imagen:e.p.imagen||'',puntos:Number(pr.puntos)||0,cantidad:1});
    _ptGuardarCanjes();
    showToast(_checkoutAbierto()?'Canje agregado a tu pedido':'Listo: se suma gratis a tu próximo pedido','success');
    _ptPintarTodo();
}
function ptQuitarCanje(premioId){
    const i=_canjes.findIndex(c=>c.premioId===premioId);
    if(i>=0){_canjes.splice(i,1);_ptGuardarCanjes();_ptPintarTodo();}
}
function ptAbrirTienda(){
    document.getElementById('ptTiendaSaldo').textContent=ptFmt(Math.max(0,ptSaldo()-ptEnCanjes()));
    document.getElementById('ptTiendaModal').classList.add('show');
    document.getElementById('ptTiendaOverlay').classList.add('show');
    _renderPremios('ptTiendaLista');
}
function ptCerrarTienda(){
    document.getElementById('ptTiendaModal').classList.remove('show');
    document.getElementById('ptTiendaOverlay').classList.remove('show');
}
function ptToggleUsar(on){_ptUsar=!!on;updateCheckoutResumen();}

/* Bloque de puntos del checkout. Recibe la cuenta ya hecha por updateCheckoutResumen. */
function _ptRenderCheckout(r,montoProductos){
    const el=document.getElementById('chkPuntosSection');if(!el)return;
    if(!r.habilitado){el.style.display='none';el.innerHTML='';return;}
    el.style.display='';
    const gana=ptGanaria(montoProductos);
    const pct=montoProductos+r.descuento>0?Math.round(r.descuento/(montoProductos+r.descuento)*100):0;
    let h='<div class="pt-chk"><div class="pt-chk-top"><span class="pt-chk-ico"><i class="bi bi-stars"></i></span><div class="pt-chk-saldo"><b>Tenés '+ptFmt(r.saldo)+' puntos</b><small>valen $'+formatPrice(r.saldo*_ptCfg.valorPunto)+' en descuentos</small></div>'+
        '<button type="button" class="pt-chk-tienda" onclick="ptAbrirTienda()"><i class="bi bi-gift"></i> Canjear</button></div>';
    if(r.disponibles){
        h+='<label class="pt-switch-row"><span><b>Usar mis puntos</b><small>'+(r.usar?ptFmt(r.usar)+' puntos = -$'+formatPrice(r.descuento)+' ('+pct+'% de esta compra)':'Los guardás para más adelante')+'</small></span>'+
           '<input type="checkbox" role="switch" '+(_ptUsar?'checked ':'')+'onchange="ptToggleUsar(this.checked)" aria-label="Usar mis puntos en esta compra"><span class="pt-switch" aria-hidden="true"></span></label>';
    }else if(r.motivo&&r.saldo>0){
        h+='<p class="pt-chk-nota">'+esc(r.motivo)+'</p>';
    }
    if(_canjes.length){
        h+='<div class="pt-chk-canjes">'+_canjes.map(c=>'<div class="pt-canje"><img src="'+esc(optImg(c.imagen,80)||c.imagen||'img/default-product.jpg')+'" alt="" onerror="this.src=\'img/default-product.jpg\'"><span><b>'+esc(c.nombre)+'</b><small>Gratis con '+ptFmt(c.puntos*c.cantidad)+' puntos</small></span><button type="button" onclick="ptQuitarCanje(\''+c.premioId+'\')" aria-label="Quitar canje"><i class="bi bi-x-lg"></i></button></div>').join('')+'</div>';
    }
    if(gana>0)h+='<p class="pt-chk-gana"><i class="bi bi-plus-circle"></i> Con esta compra sumás <b>'+ptFmt(gana)+' puntos</b> cuando recibas tu pedido y esté pago.</p>';
    el.innerHTML=h+'</div>';
}

/* ===== MI CUENTA =====
   Una sola ventana con pestañas (antes "Mi perfil" y "Mis pedidos" eran dos). En el celular
   ocupa la pantalla entera. Los ids de los formularios de datos y direcciones son los de antes,
   asi que guardarPerfil, guardarDireccion, etc. siguen igual. */
let _cuentaTab='pedidos';
function openCuenta(tab){
    if(!clienteAuth)return;
    const m=document.getElementById('modalCuenta');if(!m)return;
    m.style.display='flex';document.body.style.overflow='hidden';
    document.getElementById('pfNombre').value=clienteAuth.nombre||'';
    document.getElementById('pfApellido').value=clienteAuth.apellido||'';
    document.getElementById('pfTelefono').value=clienteAuth.telefono||'';
    document.getElementById('pfEmail').value=clienteAuth.email||'';
    renderDirecciones();
    _renderCuentaHead();
    _ptPintarTodo();
    cuentaTab(tab||'pedidos');
}
function closeCuenta(){
    const m=document.getElementById('modalCuenta');if(m)m.style.display='none';
    document.body.style.overflow='';
    if(_pedidosListener){_pedidosListener();_pedidosListener=null;}
}
function cuentaTab(tab){
    if((tab==='puntos'||tab==='canjear')&&!ptHabilitado())tab='pedidos';
    _cuentaTab=tab;
    document.querySelectorAll('.cuenta-tab').forEach(b=>{const on=b.getAttribute('data-tab')===tab;b.classList.toggle('active',on);b.setAttribute('aria-selected',on?'true':'false');});
    document.querySelectorAll('.cuenta-panel').forEach(p=>{p.style.display=p.getAttribute('data-tab')===tab?'':'none';});
    if(tab==='pedidos'){if(!_pedidosListener)_cargarPedidosCliente();else _renderPedidosCliente();}
    if(tab==='puntos')_renderCuentaPuntos();
    if(tab==='canjear')_renderPremios('cuentaPremios');
}
function _renderCuentaHead(){
    const n=((clienteAuth.nombre||'')+' '+(clienteAuth.apellido||'')).trim()||clienteAuth.email;
    document.getElementById('cuentaAvatar').textContent=(((clienteAuth.nombre||'')[0]||'')+((clienteAuth.apellido||'')[0]||'')).toUpperCase()||(clienteAuth.email||'?')[0].toUpperCase();
    document.getElementById('cuentaNombre').textContent=n;
    const desde=clienteAuth.creadoEn&&clienteAuth.creadoEn.toDate?clienteAuth.creadoEn.toDate():null;
    document.getElementById('cuentaSub').textContent=clienteAuth.email+(desde?' · cliente desde '+desde.toLocaleDateString('es-AR',{month:'long',year:'numeric'}):'');
    const card=document.getElementById('cuentaPuntosCard');
    if(!ptHabilitado()){card.style.display='none';return;}
    card.style.display='';
    const saldo=ptSaldo();
    const vence=_ptVence();
    /* Sin recomendar un premio puntual (pedido del dueño): el boton lleva a la tienda completa */
    card.innerHTML='<div class="cuenta-pts-top"><div><div class="cuenta-pts-num">'+ptFmt(saldo)+'</div><div class="cuenta-pts-lbl">puntos · valen $'+formatPrice(saldo*_ptCfg.valorPunto)+'</div></div>'+
        '<button type="button" class="cuenta-pts-btn" onclick="cuentaTab(\'canjear\')"><i class="bi bi-gift"></i> Tienda de canjes</button></div>'+
        (vence?'<div class="cuenta-pts-vence"><i class="bi bi-hourglass-split"></i> Vencen el '+vence.toLocaleDateString('es-AR')+' si no comprás antes</div>':'');
}
function _ptVence(){
    if(!_ptCfg||!_ptCfg.mesesVencimiento||!(ptSaldo()>0)||!_ptDoc||!_ptDoc.ultimaCompra||!_ptDoc.ultimaCompra.toDate)return null;
    const d=_ptDoc.ultimaCompra.toDate();d.setMonth(d.getMonth()+_ptCfg.mesesVencimiento);return d;
}
const _PT_MOV={gano:['bi-plus-circle','Sumaste'],uso:['bi-bag-check','Usaste'],devolucion:['bi-arrow-counterclockwise','Te devolvimos'],ajuste:['bi-gift','Ajuste de Yerco'],vencimiento:['bi-hourglass-bottom','Vencieron']};
function _renderCuentaPuntos(){
    const c=document.getElementById('cuentaMovs');if(!c||!_ptCfg)return;
    const cfg=_ptCfg;
    document.getElementById('cuentaComoFunciona').innerHTML=
        '<li>Sumás <b>1 punto cada $'+formatPrice(cfg.pesosPorPunto)+'</b> en productos, cuando recibís tu compra y está paga.</li>'+
        '<li>Cada punto vale <b>$'+formatPrice(cfg.valorPunto)+'</b> de descuento en tus próximas compras'+(cfg.minimoParaUsar?', a partir de '+ptFmt(cfg.minimoParaUsar)+' puntos':'')+'. Cubren hasta el '+cfg.topePorcentaje+'% de cada compra.</li>'+
        '<li>También los podés <b>canjear por productos gratis</b>.</li>'+
        '<li>Al confirmar un pedido se usan solos; si preferís guardarlos, apagá "Usar mis puntos".</li>'+
        (cfg.mesesVencimiento?'<li>Vencen si pasan '+cfg.mesesVencimiento+' meses sin comprar.</li>':'');
    const movs=_ptMovs.filter(m=>!(m.tipo==='gano'&&!Number(m.puntos)));
    if(!movs.length){c.innerHTML='<p class="pt-vacio">Todavía no tenés movimientos. Tus puntos aparecen acá cuando recibís una compra y está paga.</p>';return;}
    c.innerHTML=movs.map(m=>{
        const t=m.bono?['bi-gift','Regalo de bienvenida']:(_PT_MOV[m.tipo]||['bi-dot','']);const pts=Number(m.puntos)||0;
        const f=m.fecha&&m.fecha.toDate?m.fecha.toDate().toLocaleDateString('es-AR'):'';
        let det='';
        if(m.tipo==='gano')det='Compra'+(m.ventaNum?' N°'+String(m.ventaNum).padStart(3,'0'):'');
        else if(m.tipo==='uso'){const p=[];if(m.puntosDescuento)p.push('descuento de $'+formatPrice(m.descuento));(m.canjes||[]).forEach(x=>p.push(x.nombre));det=(m.pedidoNum?'Pedido N°'+String(m.pedidoNum).padStart(3,'0')+': ':'')+p.join(', ');}
        else det=m.bono?'':(m.motivo||'');
        return '<div class="pt-mov"><i class="bi '+t[0]+'"></i><span class="pt-mov-txt"><b>'+t[1]+'</b><small>'+esc(f+(det?' · '+det:''))+'</small></span><span class="pt-mov-pts '+(pts>=0?'mas':'menos')+'">'+(pts>0?'+':'')+ptFmt(pts)+'</span></div>';
    }).join('');
}

/* ===== ANIMACIONES DE PEDIDO =====
   Dibujos propios en SVG (sin emojis): el camioncito de la confirmacion y el seguimiento de
   cada pedido en Mi cuenta. Se mueven solo con transform/opacity y se apagan con "reducir
   movimiento" (huerta.css). */
const SVG_CAMION='<svg class="cam" viewBox="0 0 140 64" aria-hidden="true">'+
    '<g class="cam-cuerpo">'+
    '<rect x="10" y="12" width="66" height="36" rx="7" fill="#C6E57A" stroke="#163020" stroke-width="2.5"/>'+
    '<path d="M36 38c0-9 6-16 16-17 1 10-6 17-16 17z" fill="#2C7342"/><path d="M36 38l9-9" stroke="#C6E57A" stroke-width="1.6" stroke-linecap="round"/>'+
    '<path d="M76 22h22c3 0 5 1 7 4l9 12c1 2 2 3 2 5v5H76z" fill="#2C7342" stroke="#163020" stroke-width="2.5" stroke-linejoin="round"/>'+
    '<path d="M82 27h14c1.5 0 2.6.6 3.4 1.8l5 7.2H82z" fill="#E9EEDC"/>'+
    '<rect x="112" y="40" width="5" height="4" rx="1.5" fill="#F4E27A"/>'+
    '</g>'+
    '<g class="cam-rueda" style="transform-origin:32px 50px"><circle cx="32" cy="50" r="8.5" fill="#163020"/><circle cx="32" cy="50" r="3.5" fill="#F4F6EC"/><path d="M32 42.5v4M32 53.5v4M24.5 50h4M35.5 50h4" stroke="#F4F6EC" stroke-width="1.6"/></g>'+
    '<g class="cam-rueda" style="transform-origin:98px 50px"><circle cx="98" cy="50" r="8.5" fill="#163020"/><circle cx="98" cy="50" r="3.5" fill="#F4F6EC"/><path d="M98 42.5v4M98 53.5v4M90.5 50h4M101.5 50h4" stroke="#F4F6EC" stroke-width="1.6"/></g>'+
    '</svg>';
const SVG_ESCENA='<div class="cam-escena" aria-hidden="true">'+
    '<svg class="cam-fondo" viewBox="0 0 600 120" preserveAspectRatio="none"><g fill="#DCE8C4"><path d="M0 120V80c60-30 120-30 180 0s120 30 180 0 120-30 180 0 60 20 60 20v40z"/></g>'+
    '<g fill="#B4D85E"><circle cx="70" cy="62" r="16"/><circle cx="250" cy="58" r="20"/><circle cx="430" cy="64" r="15"/><circle cx="560" cy="60" r="18"/></g>'+
    '<g stroke="#2C7342" stroke-width="4"><path d="M70 78v18M250 78v18M430 79v17M560 78v18"/></g></svg>'+
    '<div class="cam-ruta"></div>'+SVG_CAMION+'</div>';
const _ICO={
    recibido:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8h12l-1 12H7L6 8z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/></svg>',
    prepara:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5.5" y="4.5" width="13" height="16" rx="2"/><path d="M9 3.5h6v3H9zM8.5 11l1.5 1.5 2.5-2.5M14 11.5h2M8.5 16h7"/></svg>',
    entregado:'<svg class="ico-entregado" viewBox="0 0 32 32" aria-hidden="true"><path class="caja" d="M4 11l11-6 11 6v10l-11 6-11-6z"/><path class="caja" d="M4 11l11 6 11-6M15 17v10"/><circle class="sello" cx="24" cy="23.5" r="8"/><path class="tilde" d="M20.3 23.7l2.6 2.6 4.8-5"/></svg>'
};
/* Seguimiento de 3 pasos de un pedido de la web */
function seguimientoPedidoHtml(estado){
    const n={pendiente:0,confirmado:1,entregado:2}[estado];
    if(n===undefined)return '';
    const pasos=[['recibido','Recibido'],['prepara','En preparación'],['entregado','Entregado']];
    const msg=['Recibimos tu pedido. Te confirmamos todo por WhatsApp.','Lo estamos preparando para entregártelo.','Entregado. ¡Gracias por tu compra!'][n];
    return '<div class="seg seg-'+estado+'" role="img" aria-label="Estado: '+pasos[n][1]+'">'+
        '<div class="seg-pasos">'+pasos.map((p,i)=>
            (i?'<span class="seg-linea'+(i<=n?' llena':'')+'">'+(n===1&&i===2?'<span class="seg-cam">'+SVG_CAMION+'</span>':'')+'</span>':'')+
            '<span class="seg-paso'+(i<n?' hecho':'')+(i===n?' actual':'')+'"><span class="seg-ico">'+_ICO[p[0]]+'</span><small>'+p[1]+'</small></span>').join('')+
        '</div><p class="seg-msg">'+msg+'</p></div>';
}

/* Pantalla de pedido confirmado: el camioncito, el numero, y los puntos que va a sumar */
function mostrarPedidoOk(numero,ganaPts,usados,waUrl,esMovil){
    const el=document.getElementById('pedidoOk');if(!el)return;
    document.getElementById('pedidoOkEscena').innerHTML=SVG_ESCENA;
    document.getElementById('pedidoOkTit').textContent='¡Pedido N°'+numero+' confirmado!';
    document.getElementById('pedidoOkTxt').textContent=esMovil?'Te llevamos a WhatsApp para que nos envíes el pedido...':'Abrimos WhatsApp en otra pestaña para que nos envíes el pedido.';
    const pts=document.getElementById('pedidoOkPts');
    if(ganaPts>0||usados){
        pts.style.display='';
        pts.innerHTML=(ganaPts>0?'<div class="ok-pts-num">+'+ptFmt(ganaPts)+' <span>puntos</span></div><div class="ok-pts-txt">Se suman a tu cuenta cuando recibas el pedido y esté pago.</div>':'')+
            (usados?'<div class="ok-pts-usados"><i class="bi bi-check2-circle"></i> '+esc(usados)+'</div>':'');
    }else{pts.style.display='none';pts.innerHTML='';}
    document.getElementById('pedidoOkWa').href=waUrl;
    el.style.display='flex';
    requestAnimationFrame(()=>el.classList.add('show'));
}
function cerrarPedidoOk(){const el=document.getElementById('pedidoOk');if(el){el.classList.remove('show');el.style.display='none';}}

/* ===== CUPONES ===== */
let _cuponAplicado = null;

async function aplicarCupon() {
    /* Si ya hay un cupón aplicado, no hacer nada */
    if (_cuponAplicado) return;
    const input = document.getElementById('chkCuponInput');
    const msg = document.getElementById('chkCuponMsg');
    const btn = input?.nextElementSibling;
    /* Sanitizar: solo letras mayúsculas, números y guiones */
    let codigo = (input?.value || '').trim().toUpperCase().replace(/[^A-Z0-9\-]/g, '');
    if (input) input.value = codigo;
    if (!codigo) { if(msg) msg.innerHTML=''; return; }
    /* Limitar longitud para evitar abusos */
    if (codigo.length > 30) { if(msg) msg.innerHTML='<span style="color:#e53e3e">Código inválido.</span>'; return; }
    if (btn) { btn.disabled=true; btn.textContent='Verificando...'; }
    try {
        const snap = await db.collection('cupones').where('codigo', '==', codigo).where('activo', '==', true).get();
        if (snap.empty) {
            if(msg) msg.innerHTML='<span style="color:#e53e3e">Cupón no válido o inactivo.</span>';
            if(btn){btn.disabled=false;btn.textContent='Aplicar';}
            return;
        }
        const cupDoc = snap.docs[0];
        const cup = cupDoc.data();
        const monto = parseInt(cup.monto || 0);
        if (isNaN(monto) || monto < 1) {
            if(msg) msg.innerHTML='<span style="color:#e53e3e">Cupón inválido.</span>';
            if(btn){btn.disabled=false;btn.textContent='Aplicar';}
            return;
        }
        /* Verificar máximo de usos global */
        const usos = parseInt(cup.usos || 0);
        if (cup.maxUsos && usos >= parseInt(cup.maxUsos)) {
            if(msg) msg.innerHTML='<span style="color:#e53e3e">Este cupón ya alcanzó el máximo de usos.</span>';
            if(btn){btn.disabled=false;btn.textContent='Aplicar';}
            return;
        }
        /* Verificar uso por cliente (una vez por usuario) */
        if (clienteAuth) {
            const yaUsado = await db.collection('cuponesUsos')
                .where('cuponId', '==', cupDoc.id)
                .where('uid', '==', clienteAuth.uid)
                .get();
            if (!yaUsado.empty) {
                if(msg) msg.innerHTML='<span style="color:#e53e3e">Ya usaste este cupón anteriormente.</span>';
                if(btn){btn.disabled=false;btn.textContent='Aplicar';}
                return;
            }
        }
        /* Verificar límite de compra */
        const subtotal = carrito.reduce((s,i) => s + i.precio * i.cantidad, 0);
        if (cup.limiteCompra && subtotal < Number(cup.limiteCompra)) {
            if(msg) msg.innerHTML='<span style="color:#e53e3e">Este cupón requiere una compra mínima de $'+Number(cup.limiteCompra).toLocaleString('es-AR')+'.</span>';
            if(btn){btn.disabled=false;btn.textContent='Aplicar';}
            return;
        }
        /* Aplicar — deshabilitar input y botón para evitar doble aplicación */
        _cuponAplicado = { codigo, monto: monto, id: cupDoc.id };
        if(input){input.disabled=true;input.style.opacity='0.6';}
        if(btn){btn.disabled=true;btn.textContent='Aplicado ✓';btn.style.background='#2d6b4a';}
        /* El descuento que se muestra es el EFECTIVO: un cupón de monto fijo mayor que el
           carrito no puede descontar más que el subtotal (el total se topea en 0). Antes el
           mensaje anunciaba el monto entero del cupón —"$200.000 de descuento" sobre un
           carrito de $36.000— y el resumen de abajo mostraba otro número. */
        const _descEfectivo = Math.min(monto, subtotal);
        if(msg) msg.innerHTML='<span style="color:#2d6b4a;font-weight:600">✓ $'+_descEfectivo.toLocaleString('es-AR')+' de descuento aplicado.</span> <button onclick="quitarCupon()" style="background:none;border:none;color:#888;cursor:pointer;font-size:0.8rem;text-decoration:underline">Quitar</button>';
        updateCheckoutResumen();
    } catch(e) {
        if(msg) msg.innerHTML='<span style="color:#e53e3e">Error al verificar el cupón.</span>';
        if(btn){btn.disabled=false;btn.textContent='Aplicar';}
    }
}

function quitarCupon() {
    _cuponAplicado = null;
    const input = document.getElementById('chkCuponInput');
    const btn = input?.nextElementSibling;
    const msg = document.getElementById('chkCuponMsg');
    if(input){input.disabled=false;input.value='';input.style.opacity='1';}
    if(btn){btn.disabled=false;btn.textContent='Aplicar';btn.style.background='';}
    if(msg) msg.innerHTML='';
    updateCheckoutResumen();
}
