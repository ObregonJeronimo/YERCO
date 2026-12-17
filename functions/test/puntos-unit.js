// node functions/test/puntos-unit.js — prueba local sin red ni SDK.
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const datos=new Map(),errores=[];
const sello=ms=>({toDate:()=>new Date(ms),toMillis:()=>ms});
const fv={increment:n=>({sumar:n}),serverTimestamp:()=>sello(Date.now())};
function merge(obj,patch){
  for(const [k,v] of Object.entries(patch)){
    if(v?.sumar!==undefined)obj[k]=(obj[k]||0)+v.sumar;
    else if(k==='canjesPorPremio')obj[k]=merge({...obj[k]},v);
    else obj[k]=v;
  }
  return obj;
}
let seq=0;
function ref(key){
  const r={key,id:key.split('/').pop(),collection:col=>collection(key+'/'+col),
    get:async()=>snap(key),set:async data=>datos.set(key,data),
    update:async data=>datos.set(key,merge({...datos.get(key)},data))};
  return r;
}
const snap=(key,data=datos.get(key))=>({id:key.split('/').pop(),ref:ref(key),exists:!!data,data:()=>data});
function collection(col){return {
  doc:(id='new'+(++seq))=>ref(col+'/'+id),
  where:()=>({get:async()=>({docs:[...datos.keys()].filter(k=>k.startsWith(col+'/')&&k.split('/').length===2).map(k=>snap(k))})})
};}
const db={collection,async runTransaction(fn){
  const writes=[];
  const get=r=>{assert.equal(writes.length,0);return snap(r.key);};
  const result=await fn({get,getAll:(...rr)=>rr.map(get),
    set:(r,d,opt)=>writes.push(()=>datos.set(r.key,merge(opt?.merge?{...datos.get(r.key)}:{},d))),
    update:(r,d)=>writes.push(()=>datos.set(r.key,merge({...datos.get(r.key)},d)))});
  writes.forEach(f=>f());return result;
}};
const points={},trigger=(_opts,fn)=>fn;
const sdk={
 'firebase-functions/v2/firestore':{onDocumentCreated:trigger,onDocumentUpdated:trigger,onDocumentWritten:trigger,onDocumentDeleted:trigger},
 'firebase-functions/v2/scheduler':{onSchedule:trigger},
 'firebase-functions':{logger:{error:(s,e)=>errores.push([s,e?.message]),warn(){},info(){}}},
 'firebase-admin':{firestore:()=>db},'firebase-admin/firestore':{FieldValue:fv}
};
vm.runInNewContext(read('functions/puntos.js'),{exports:points,require:key=>sdk[key]});
const admin=vm.createContext({db,firebase:{firestore:{FieldValue:fv}},allProducts:[]});
const panel=read('admin-puntos.js');
vm.runInContext(panel.slice(panel.indexOf('function ptClientePedido(')),admin);
const venta='ventas/v',pedido='pedidos/p',uid='id',cuenta='puntos/id';
const config={activo:true,pesosPorPunto:1000,valorPunto:25,bonoBienvenida:20,mesesVencimiento:6};
datos.set('config/puntos',config);
datos.set('config/puntosCorte',{desde:sello(10)});
const base={clienteAuthUid:uid,pedidoId:'p',pagado:true,total:102900,envio:2000,creadoEn:sello(20)};
const saldo=()=>datos.get(cuenta)?.saldo||0;
async function cambiarVenta(v){
 const before=snap(venta);
 if(v)datos.set(venta,v);else datos.delete(venta);
 const evento={params:{ventaId:'v'},data:{before,after:snap(venta)}};
 await points.puntosVenta(evento);assert.deepEqual(errores,[]);return evento;
}
async function entregar(estado){
 const before=snap(pedido);
 datos.set(pedido,{...before.data(),estado});
 await points.puntosEstadoPedido({params:{pedidoId:'p'},data:{before,after:snap(pedido)}});
 assert.deepEqual(errores,[]);
}
(async()=>{
 const web={clienteAuthUid:uid,clienteId:12,cliente:'Usuario',origen:'web',estado:'confirmado',ventaId:'v'};
 assert.equal(admin.ptClientePedido(web),'auth:id');
 assert.equal(admin.ptClientePedido({...web,clienteId:null}),'auth:id');
 const cambios=admin.ptDatosEdicion(web,{cliente:'',clienteId:'12',clienteAuthUid:null,telefono:'',clienteEmail:null,origen:'mostrador',envio:2000});
 assert.deepEqual(cambios,{envio:2000});
 assert.throws(()=>admin.ptValidarConversion({puntosUsar:1}),/procesando/);
 assert.throws(()=>admin.ptValidarConversion({items:[{canje:true}],puntosEstado:'devuelto'}),/precio/);
 datos.set(pedido,web);
 const vieja=await cambiarVenta({...base,pagado:false});
 await entregar('entregado');assert.equal(saldo(),0);
 const paga=await cambiarVenta(base);assert.equal(saldo(),100);
 await points.puntosVenta(paga);await points.puntosVenta(vieja);assert.equal(saldo(),100);
 await entregar('confirmado');assert.equal(saldo(),0);
 await entregar('entregado');assert.equal(saldo(),100);
 await cambiarVenta({...base,pagado:false});assert.equal(saldo(),0);
 await cambiarVenta({...base,total:111190});assert.equal(saldo(),109);
 await cambiarVenta({...base,clienteAuthUid:'otro'});assert.equal(saldo(),0);
 assert.equal(datos.get('puntos/otro').saldo,100);
 await cambiarVenta(null);assert.equal(datos.get('puntos/otro').saldo,0);
 datos.delete(cuenta+'/movs/venta_v');
 await cambiarVenta({...base,creadoEn:sello(1)});assert.equal(saldo(),0);
 await cambiarVenta({...base,pedidoId:null});assert.equal(saldo(),100);
 await cambiarVenta(null);assert.equal(saldo(),0);
 datos.set(cuenta,{saldo:250});
 datos.set('puntosPremios/pr',{activo:true,puntos:20,productoId:'x',limitePorCliente:2});
 const canje={id:'x',precio:0,cantidad:1,canje:true,premioId:'pr'};
 const uso={...web,estado:'pendiente',ventaId:null,items:[canje,canje]};
 datos.set(pedido,uso);
 const evento={params:{pedidoId:'p'},data:snap(pedido)};
 await points.procesarPuntosPedido(evento);await points.procesarPuntosPedido(evento);
 assert.equal(saldo(),210);
 assert.equal(datos.get(cuenta).canjesPorPremio.pr,2);
 const p=datos.get(pedido);
 assert.equal(p.puntosEstado,'aplicado');
 await admin.ptCrearVenta({...base,pagado:false,puntosUsados:0},{...p},false);
 assert.equal(datos.get(pedido).ventaId,'new1');
 await assert.rejects(admin.ptCrearVenta(base,p,false),/convirtió/);
 const del={params:{ventaId:'new1'},data:{before:snap('ventas/new1'),after:{exists:false}}};
 datos.delete('ventas/new1');
 await points.puntosVenta(del);await points.puntosVenta(del);
 assert.equal(saldo(),250);
 assert.equal(datos.get(cuenta).canjesPorPremio.pr,0);
 assert.equal(datos.get(pedido).puntosEstado,'devuelto');
 for(const [id,descuento] of [['mal',500],['ok',1250]]){
   const key='pedidos/'+id;
   datos.set(key,{...uso,items:[{precio:5000,cantidad:1}],puntosUsar:50,puntosDescuento:descuento});
   await points.procesarPuntosPedido({params:{pedidoId:id},data:snap(key)});
   assert.equal(datos.get(key).puntosEstado,id==='ok'?'aplicado':'rechazado');
 }
 assert.equal(saldo(),200);
 const borrado=snap('pedidos/ok');datos.delete('pedidos/ok');
 await points.devolverPuntosPedido({params:{pedidoId:'ok'},data:borrado});
 assert.equal(saldo(),250);
 const alta={params:{uid:'nuevo'},data:snap('clientesAuth/nuevo',{})};
 await points.bonoBienvenidaAlta(alta);await points.bonoBienvenidaAlta(alta);
 assert.equal(datos.get('puntos/nuevo').saldo,20);
 datos.set('puntos/viejo',{saldo:20,ultimaCompra:sello(1)});
 await points.vencerPuntos();await points.vencerPuntos();
 assert.equal(datos.get('puntos/viejo').saldo,0);
 assert.equal(datos.get('puntos/viejo').vencidoTotal,20);
 assert.equal(datos.get('puntos/nuevo').saldo,20);
 assert.deepEqual(errores,[]);
   // Abrir y guardar desde el panel no debe convertir el número de cliente en UID.
  const html=read('admin.html');
  const elementos={};
  const nodo=()=>({value:'',style:{},classList:{add(){},remove(){},toggle(){}},remove(){},closest:()=>null});
  const control=id=>elementos[id]??=nodo();
  const pedidoPrueba={...web,docId:'prueba',numero:8,clienteEmail:'test@example.invalid',telefono:'123',
    ventaId:null,items:[{id:'art',nombre:'Producto',cantidad:1,precio:100000}],tipoEntrega:'retiro',estado:'entregado',creadoEn:new Date()};
  datos.set('pedidos/prueba',{...pedidoPrueba});
  const totales=()=>({subtotal:100000,total:100000,envio:0,cupon:0});
  const panelErrores=[];
  Object.assign(admin,{
    document:{getElementById:control,querySelector:()=>null,querySelectorAll:()=>[]},console,
    pedidosData:[pedidoPrueba],allProducts:[{id:'art',precio:100000,costo:50000}],insumosData:[{}],allClientes:[{}],
    editingVentaId:null,editingVentaOriginal:null,ventaItems:[],ventaInsumosUsados:[],HACE_ENVIOS:true,DESCONTAR_STOCK:true,
    auth:{currentUser:{email:'admin@example.invalid'}},nroPed:String,esc:String,_envioBaseDe:()=>0,
    _pagoSegunMedio:()=>true,hoyAR:()=>new Date().toISOString().slice(0,10),_ventaDescMonto:null,
    sessionStorage:{removeItem(){}},STOCK_BAJO_VISTOS_KEY:'stock',calcPedTotales:totales,calcularTotalesVenta:totales,
    showAdminToast:(m,t)=>{if(t==='error')panelErrores.push(m);},
    Finanzas:{prepararLineas:async(items,insumosUsados)=>({items,insumosUsados})}
  });
  admin.window=admin;
  for(const k of ['_pintarAvisoEnvioPedido','ptResumenPedidoHtml','refreshPedInsumosSelect','renderPedItems',
    'renderPedInsumosUsados','filterPedProducts','openVentaModal','_pintarPuntosVenta','renderVentaItems','renderVentaInsumosUsados',
    'filterVentaProducts','refreshVentaInsumosSelect','_generarResenaIdUnico','deltasDeItems','deltasDeInsumos',
    'aplicarStockProductos','aplicarStockInsumos','logAction','statsLimpiar','closeVentaModal','loadVentas'])admin[k]=()=>'';
  vm.runInContext(panel.slice(panel.indexOf('function ptDescuentoDePedido('),panel.indexOf('function _pintarPuntosVenta(')),admin);
  for(const name of ['openPedidoModal','closePedidoModal','savePedidoDesdeModal','convertirPedidoEnVentaDesdeModal','saveVenta']){
    const idx=html.indexOf('function '+name+'(');
    const linea=html.lastIndexOf('\n',idx)+1;
    const fin=html.slice(idx+12).search(/\n        (async )?function /)+idx+12;
    vm.runInContext(html.slice(linea,fin),admin);
  }
  admin.openPedidoModal('prueba');
  assert.equal(control('convertirVentaBtn').style.display,'inline-flex');
  assert.equal(control('pedClienteId').value,'auth:id');
  await admin.savePedidoDesdeModal();
  assert.deepEqual(panelErrores,[]);
  const aux=datos.get('pedidos/prueba');
  for(const k of ['clienteAuthUid','clienteId','origen','telefono','clienteEmail'])assert.equal(aux[k],pedidoPrueba[k]);
  assert.equal(aux.clienteAuthUid,uid);
  assert.equal(aux.origen,'web');
  await admin.convertirPedidoEnVentaDesdeModal();
  assert.equal(control('ventaClienteId').value,'auth:id');
  await admin.saveVenta();
  assert.deepEqual(panelErrores,[]);
  const vFinal=datos.get('ventas/'+datos.get('pedidos/prueba').ventaId);
  assert.equal(vFinal.clienteAuthUid,uid);
  assert.equal(vFinal.pedidoId,'prueba');
  assert.equal(datos.get('pedidos/prueba').estado,'entregado');
  console.log('OK · abrir, editar y convertir un pedido web desde el panel');
 console.log('OK · edición, conversión, cobro, entrega, duplicados, eventos atrasados, corte, anulación, canjes, descuento, devolución, bono y vencimiento');
})().catch(e=>{console.error(e);process.exitCode=1;});
