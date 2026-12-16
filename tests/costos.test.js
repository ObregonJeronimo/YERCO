// node tests/costos.test.js — catálogo y transacciones simulados, sin conexión.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const leer=archivo=>fs.readFileSync(archivo,'utf8');
const consultas=[],errores=[];
const catalogo={productos:{copos:14245,otro:875,cero:0},insumos:{caja:135,gratis:0}};
let red=true, guardado, actual;
const db={
  collection(col){
    return {
      doc:id=>({col,id}),
      where(campo,op,ids){
        assert.equal(campo,'documentId');
        assert.equal(op,'in');
        assert(ids.length<=10);
        consultas.push([col,...ids]);
        return {async get(opts){
          assert.equal(opts.source,'server');
          if(!red)throw Error('Red');
          return {docs:ids.filter(id=>id in catalogo[col]).map(id=>({id,data:()=>({costo:catalogo[col][id]})}))};
        }};
      }
    };
  },
  async runTransaction(cb){
    return cb({get:async()=>({data:()=>structuredClone(actual)}),update:(_ref,patch)=>{guardado=patch;}});
  }
};
const contexto=vm.createContext({db,auth:{currentUser:{uid:'test'}},firebase:{firestore:{
  FieldPath:{documentId:()=>'documentId'},FieldValue:{serverTimestamp:()=>1}}},
  pedirConfirmacion:async()=>true,showAdminToast:(t,k)=>{if(k==='error')errores.push(t);},
  ventasData:[],ventasMayData:[],_statsDatos:null,esc:s=>s});
vm.runInContext(leer('admin-finanzas.js'),contexto);
vm.runInContext(leer('admin-movimientos.js').replace('return {abrir};','return {abrir,completar,detalle};'),contexto);
const F=vm.runInContext('Finanzas',contexto),M=vm.runInContext('Movimientos',contexto);
const copos={id:'copos',nombre:'Copos',precio:20000,cantidad:1,costo:0};
const caja={id:'caja',nombre:'Caja',cantidad:1};
const base={items:[copos],insumosUsados:[caja],total:20000,tipoEntrega:'envio',envio:0,_dia:'2026-12-11'};
(async()=>{
  const hoy=F.hoy();
  const r=await F.prepararLineas([copos,{...copos,precio:0,costo:999,costoConfirmado:true}],[caja],hoy);
  assert.deepEqual(consultas,[['productos','copos'],['insumos','caja']]);
  assert.equal(r.items[0].costo,14245);
  assert.equal(r.items[1].costo,14245);
  assert.equal(r.insumosUsados[0].costo,135);
  const anterior={...r,items:[{...copos,costoConfirmado:true}]};
  const editada=await F.prepararLineas([copos,{...copos,id:'otro'}],[caja],hoy,anterior);
  assert.equal(editada.items[0].costo,0);
  assert.equal(editada.items[0].costoConfirmado,true);
  assert.equal(editada.items[1].costo,875);
  assert.equal(consultas.length,3);
  const pasada=await F.prepararLineas([{...copos,costo:14245}],[caja],'2020-01-01');
  assert.equal(pasada.items[0].costo,null);
  assert.equal(pasada.insumosUsados[0].costo,null);
  assert.equal(consultas.length,3);
  const edit=await F.prepararLineas([copos],[caja],hoy,{...base,items:[{...copos,costo:9000}]});
  assert.equal(edit.items[0].costo,9000);
  assert.equal(edit.insumosUsados[0].costo,null);
  assert.equal(consultas.length,3);
  const sin=await F.prepararLineas(['ausente','cero'].map(id=>({...copos,id})),[{...caja,id:'gratis'}],hoy);
  assert.equal(sin.items[0].costo,null);
  assert.equal(sin.items[1].costo,null);
  assert.equal(sin.insumosUsados[0].costo,0);
  assert.equal(F.venta({...base,...sin,tipoEntrega:'retiro'}).falta.length,2);
  const mal=F.venta({...base,...r,insumosUsados:[{...caja,costo:1,cantidad:0}],tipoEntrega:'retiro'});
  assert.equal(mal.incompleta,true);
  assert.equal(mal.falta.length,0);
  red=false;
  await assert.rejects(F.prepararLineas([copos],[],hoy),/Red/);
  actual={...base,items:[{...copos,costo:14245}]};
  await assert.rejects(F.actualizarVenta({},base,{}),/cambió/);
  assert.equal(guardado,undefined);
  const x=F.venta(actual),html=M.detalle(x,0);
  assert.equal(x.falta.length,2);
  assert.equal((html.match(/<input /g)||[]).length,2);
  assert(!html.includes('Sin costo'));
  assert(html.includes('14.245'));
  const form={querySelector:()=>({}),elements:{c0:{value:''},c1:{value:''}}};
  await M.completar(form,x);
  assert.equal(errores.length,1);
  assert.equal(guardado,undefined);
  form.elements.c1.value='0';
  await M.completar(form,x);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(guardado.costoReparto,0);
  assert.equal(guardado.items,undefined);
  assert.equal(guardado.insumosUsados,undefined);
  assert.equal(F.venta(actual).falta.length,1);
  form.elements.c0.value='135';
  await M.completar(form,F.venta(actual));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(F.venta(actual).ganancia,562000);
  assert.equal(errores.length,1);
  console.log('OK · costos del servidor, ediciones, datos faltantes, controles de concurrencia y carga parcial');
})().catch(e=>{console.error(e);process.exitCode=1;});
