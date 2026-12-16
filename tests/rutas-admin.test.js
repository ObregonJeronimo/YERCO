// node tests/rutas-admin.test.js — navegación aislada sin credenciales ni red.
const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const read=f=>fs.readFileSync(f,'utf8').replace(/\r/g,'');
const html=read('admin.html'),config=JSON.parse(read('vercel.json'));
assert(html.includes('<base href="/">'));
assert(config.rewrites.some(x=>x.source==='/admin/:seccion'&&x.destination==='/admin.html'));
assert(config.rewrites.some(x=>x.source==='/admin/estadisticas/:vista'&&x.destination==='/admin.html'));
assert(config.redirects.some(x=>x.source==='/admin/repartos'&&x.destination==='/repartos'));
const elementos={},nav={},eventos={},acciones=[];
function nodo(){
  const clases=new Set();
  return {style:{},classList:{contains:k=>clases.has(k),toggle(k,si){if(si)clases.add(k);else clases.delete(k);},
    add:k=>clases.add(k),remove:k=>clases.delete(k)},setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];}};
}
for(const [,sec] of html.matchAll(/id="sec-([^"]+)"/g))elementos['sec-'+sec]=nodo();
for(const [,sec,href] of html.matchAll(/data-seccion="([^"]+)" href="([^"]+)"/g)){
  assert(elementos['sec-'+sec]);
  nav[sec]={...nodo(),dataset:{seccion:sec},getAttribute:()=>href,closest(){return this;}};
}
assert.equal(Object.keys(nav).length,16);
assert.equal(nav.products.getAttribute(),'/admin/productos');
assert.equal(nav.stats.getAttribute(),'/admin/estadisticas');
const links=Object.values(nav);
const menu=elementos.adminSidebar={...nodo(),querySelectorAll:()=>links,addEventListener:(k,f)=>eventos[k]=f};
const document={getElementById:id=>elementos[id]??=nodo(),querySelectorAll:q=>q.includes('data-seccion')?links:
  Object.keys(elementos).filter(k=>k.startsWith('sec-')).map(k=>elementos[k])};
const location={},ruta=url=>Object.assign(location,{pathname:url.split('?')[0],search:url.includes('?')?'?'+url.split('?')[1]:''});
const entradas=[];
const history={pushState(_s,_t,url){entradas.push(url);ruta(url);},replaceState(_s,_t,url){ruta(url);}};
const context={document,URLSearchParams,location,history,addEventListener:(k,f)=>eventos[k]=f,
  _statsMes:null,_statsDiaAbierto:null,_mesActual:()=>'2026-12',_pedidosUnsubscribe:null};
context.window=context;
context.loadStats=(tab=0)=>{acciones.push(['mes',context._statsMes,tab]);context.RutasAdmin.mes(context._statsMes||'2026-12',tab);};
context.statsGanancias=anio=>{acciones.push(['anio',anio]);context.RutasAdmin.anual(anio);};
for(const k of ['renderStockList','loadHistorial','_buildMesOptions','loadVentas','loadVentasMay','loadPedidos','loadClientes',
  'loadClientesAuth','loadSiteContent','loadAdminReviews','loadCupones','loadPuntos','loadFceEditor','loadInsumos',
  'loadAdmins','loadPedidosCfgEditor','loadAtajos'])context[k]=()=>acciones.push(k);
vm.createContext(context);
vm.runInContext(read('admin-rutas.js'),context);
vm.runInContext(html.slice(html.indexOf('function switchSection('),html.indexOf('/* Visor de imagen.',html.indexOf('function switchSection('))),context);
const router=context.RutasAdmin;
ruta('/admin/estadisticas/ganancias?anio=2025');
eventos.popstate();
assert.equal(acciones.length,0);
router.iniciar();
assert.deepEqual(acciones.at(-1),['anio',2025]);
for(const link of links){
  const url=link.getAttribute('href');
  ruta(url);
  eventos.popstate();
  assert.equal(location.pathname,url);
  assert.equal(link['aria-current'],'page');
  assert.equal(links.filter(a=>a.classList.contains('active')).length,1);
  assert(elementos['sec-'+link.dataset.seccion].classList.contains('active'));
}
assert.equal(entradas.length,0);
ruta('/admin/estadisticas/gastos-fijos?mes=2026-03');
eventos.popstate();
assert.deepEqual(acciones.at(-1),['mes','2026-03',2]);
let interceptado=0;
const click={button:0,target:nav.insumos,preventDefault:()=>interceptado++};
eventos.click({...click,ctrlKey:true});
assert.equal(interceptado,0);
eventos.click(click);
assert.equal(interceptado,1);
assert.equal(acciones.at(-1),'loadInsumos');
assert.equal(entradas[0],'/admin/insumos');
context.switchSection('products');
assert.equal(entradas[1],'/admin/productos');
context.switchSection('products');
assert.equal(entradas.length,2);
ruta(entradas[0]);eventos.popstate();
assert.equal(nav.insumos['aria-current'],'page');
ruta(entradas[1]);eventos.popstate();
assert.equal(nav.products['aria-current'],'page');
assert.equal(entradas.length,2);
ruta('/admin');eventos.popstate();
assert.equal(location.pathname,'/admin/productos');
ruta('/admin/estadisticas/analisis?mes=2029-01');eventos.popstate();
assert.deepEqual(acciones.at(-1),['mes','2026-12',3]);
assert.equal(location.search,'');
router.salir();
const n=acciones.length;
ruta('/admin/pedidos');eventos.popstate();
assert.equal(acciones.length,n);
console.log('OK · enlaces del menú, rutas directas, pestañas, períodos, historial y sesión');
