// node tests/ganancias.test.js — lecturas simuladas, sin Firebase ni credenciales.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const datos={ventas:[],ventasMayoristas:[],pedidos:[],egresos:[]};
const lecturas=[];
let falla='';
const db={collection(col){
 const filtros=[];
 return {where(...args){filtros.push(args);return this;},async get(opts){
   if(opts.source!=='server')throw Error('fuente');
   lecturas.push(col);
   if(falla===col)throw Error('Prueba de corte');
   const docs=datos[col].filter(d=>filtros.every(([k,op,v])=>op==='=='?d[k]===v:op==='>='?d[k]>=v:d[k]<v));
   return {docs:docs.map((d,i)=>({id:col+i,data:()=>({...d})}))};
 }};
}};

const c=vm.createContext({db,Date});
for(const nombre of ['admin-finanzas','admin-stats']){
  vm.runInContext(fs.readFileSync(nombre+'.js','utf8'),c);
}
const F=vm.runInContext('Finanzas',c);
const venta={total:10000,envio:2000,tipoEntrega:'envio',costoReparto:1800,pagado:false,
  items:[{cantidad:2,costo:2000}],insumosUsados:[{cantidad:2,costo:100}]};
datos.ventas.push(
  {...venta,fecha:new Date('2026-01-01T02:59:59.999Z')},
  {...venta,fecha:new Date('2026-02-01T02:59:59.999Z')},
  {...venta,fecha:new Date('2026-02-01T03:00:00Z'),items:[{cantidad:1,costo:5200,costoEstimado:true}]},
  {...venta,fecha:new Date('2026-03-03T12:00:00Z'),costoReparto:null}
);
datos.ventasMayoristas.push({...venta,fecha:new Date('2026-01-01T03:00:00Z')});
datos.egresos.push(
  {monto:1000,fecha:'2026-01-31',fijo:true,fin:'2026-12',freno:'2026-04',periodo:'fijo'},
  {monto:3000,fecha:'2026-02-25',periodo:'2026-02'},
  {monto:4000,fecha:'2026-03-19',periodo:'2026-03'},
  {monto:2000,fecha:'2026-01-05',periodo:'2026-01',anulado:true},
  {monto:900,fecha:'2026-04-01',periodo:'2026-04'}
);
(async()=>{
  const fecha='2026-03-12';
  const [primer,segundo]=await Promise.all([c.gananciasDelAnio(2026,fecha),c.gananciasDelAnio(2026,fecha)]);
  assert.equal(lecturas.length,4);
  assert(!lecturas.includes('pedidos'));
  assert.deepEqual(primer,segundo);
  const [mar,feb,ene]=primer.filas;
  assert.equal(primer.filas.length,3);
  assert.equal(ene.cantidad,2);
  assert.equal(ene.resultado,700000);
  assert.equal(feb.estimadas,1);
  assert.equal(feb.resultado,-120000);
  assert.equal(mar.incompletas,1);
  assert.equal(mar.resultado,null);
  // El fijo del 31 y el gasto del 19 todavía no vencieron el 12 de marzo.
  assert.equal(mar.saldo,580000);
  assert.equal(primer.anual.resultado,null);
  assert.equal(primer.anual.saldo,1160000);
  assert.equal(primer.anual.gastos,500000);
  assert.match(c.tablaGanancias(primer),/Saldo parcial/);
  const detalle=await c.cargarDatosMes('2026-01');
  assert.equal(F.resumen(detalle,ene.mes,fecha).resultado,ene.resultado);
  assert.deepEqual(lecturas.slice(4),['pedidos']);
  const abril=await c.gananciasDelAnio(2026,'2026-04-20');
  assert.equal(lecturas.length,8);
  assert.equal(abril.filas[0].resultado,-90000);
  assert.equal(abril.filas[1].gastos,500000);
  detalle.ventas[0].items=[{cantidad:1,costo:2000}];
  const corregido=await c.gananciasDelAnio(2026,fecha);
  assert.equal(corregido.filas[2].resultado,900000);
  assert.equal(lecturas.length,8);
  falla='ventasMayoristas';
  await assert.rejects(c.gananciasDelAnio(2025,fecha),/corte/);
  falla='';
  const anterior=await c.gananciasDelAnio(2025,fecha);
  assert.equal(anterior.filas.length,12);
  assert.equal(anterior.anual.resultado,400000);
  assert.equal(anterior.filas[0].cantidad,1);
  await assert.rejects(c.gananciasDelAnio(2027,fecha),/inválido/);
  console.log('OK · ganancias mensuales y anuales, costos parciales, estimaciones, gastos, límites de fecha, caché y reintento');
})().catch(e=>{console.error(e);process.exitCode=1;});
