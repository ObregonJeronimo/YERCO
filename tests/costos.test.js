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
  assert.equal(consultas.length,4);
  const edit=await F.prepararLineas([copos],[caja],hoy,{...base,items:[{...copos,costo:9000}]});
  assert.equal(edit.items[0].costo,9000);
  assert.equal(edit.insumosUsados[0].costo,null);
  assert.equal(consultas.length,4);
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
  const estimado={...copos,costo:14245,costoEstimado:true,fechaEstimacion:'2026-12-16'};
  actual={...base,items:[estimado],insumosUsados:[],tipoEntrega:'retiro'};
  const previo=F.venta(actual);
  assert.equal(previo.ganancia,575500);
  assert.equal(previo.estimada,true);
  assert.equal(previo.falta.length,0);
  assert.equal(F.resumen({ventas:[actual],gastos:[]},'2026-12').estimadas,1);
  const vista=M.detalle(previo,0);
  assert(vista.includes('Estimado · ')&&vista.includes('16/12/2026')&&vista.includes('hidden data-costos'));
  const editEstimado=await F.prepararLineas([copos],[],hoy,actual);
  assert.equal(editEstimado.items[0].costoEstimado,true);
  assert.equal(editEstimado.items[0].fechaEstimacion,'2026-12-16');
  form.dataset={reales:''};
  form.elements.c0.value='12000';
  await M.completar(form,previo);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(F.venta(actual).estimada,false);
  assert.equal(actual.items[0].costoConfirmado,true);
  assert.equal(actual.items[0].costo,12000);

  // La primera carga aplica a faltantes por ID, aun si cambió el nombre.
  const inicial={id:'caja',stockActual:8};
  const docs={
    'insumos/caja':{stockActual:6},
    'ventas/a':{items:[estimado],total:20000,insumosUsados:[{...caja,nombre:'Viejo',cantidad:2},{id:'cinta',cantidad:1}]},
    'ventas/b':{insumosUsados:[{...caja,costo:0}]},
    'ventasMayoristas/c':{insumosUsados:[caja]}
  };
  let lecturas=0;
  const ref=(col,id)=>({id,parent:{id:col},path:col+'/'+id});
  db.collection=col=>({doc:id=>ref(col,id),where(k,op,id){
    assert.equal(k,'insumosSinCosto');assert.equal(op,'array-contains');assert.equal(id,'caja');
    return {async get(){
      lecturas++;
      const ids=col==='ventas'?['a','b']:['c'];
      return {docs:ids.map(n=>({ref:ref(col,n)}))};
    }};
  }});
  db.runTransaction=fn=>fn({
    get:async r=>({ref:r,id:r.id,data:()=>structuredClone(docs[r.path])}),
    update:(r,v)=>Object.assign(docs[r.path],v)
  });
  const cambios=await F.guardarInsumo(inicial,{costo:200,stockActual:8});
  assert.equal(cambios.length,2);
  assert.equal(docs['insumos/caja'].stockActual,6);
  assert.equal(docs['ventas/a'].insumosUsados[0].costo,200);
  assert.equal(docs['ventas/a'].insumosUsados[0].costoConfirmado,true);
  assert.equal(F.venta(docs['ventas/a']).insumos,40000);
  assert.equal(docs['ventas/a'].insumosSinCosto.join(','),'cinta');
  assert.equal(docs['ventas/b'].insumosUsados[0].costo,0);
  assert.equal(docs['ventasMayoristas/c'].insumosUsados[0].costo,200);
  assert.equal(docs['ventas/a'].total,20000);
  assert.equal(docs['ventas/a'].items[0].costoEstimado,true);
  const actualizacion=await F.guardarInsumo({...docs['insumos/caja'],id:'caja'},{costo:250,stockActual:6});
  assert.equal(actualizacion.length,0);
  assert.equal(lecturas,2);
  assert.equal(docs['ventas/a'].insumosUsados[0].costo,200);
  assert.equal(docs['insumos/caja'].costoInicial,200);
  await assert.rejects(F.guardarInsumo(inicial,{costo:300}),/cambió/);
  console.log('OK · estimaciones, reemplazo manual y primera carga real de insumos');
  console.log('OK · costos del servidor, ediciones, datos faltantes, controles de concurrencia y carga parcial');
})().catch(e=>{console.error(e);process.exitCode=1;});
