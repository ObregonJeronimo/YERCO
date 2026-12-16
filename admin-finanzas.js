/* Importes en pesos en Firestore, centavos enteros durante el cálculo.
   Nunca reconstruir una venta con costos del catálogo actual. */
const Finanzas = (() => {
  const hoy = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Buenos_Aires'}).format(new Date());
  const dinero = new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:0,maximumFractionDigits:2});
  const pesos = n => n == null ? 'Pendiente' : dinero.format(n/100);
  const cent = n => Math.round(Number(n)*100);
  const valido = n => (typeof n==='number'||typeof n==='string') && String(n).trim()!=='' && Number.isFinite(+n) && +n>=0;
  const envio = v => v.tipoEntrega==='envio'||(!v.tipoEntrega && (v.envio>0||v.envioGratis===true));
  const sinCosto = (i,insumo) => !valido(i.costo) || (!insumo && +i.costo===0 && i.costoConfirmado!==true);
  function venta(v) {
    const falta=[];
    let cantidadInvalida=false;
    function lineas(lista,insumo) {
      return (lista||[]).reduce((s,i,index)=>{
        if(!valido(i.cantidad)||+i.cantidad===0){cantidadInvalida=true;return s;}
        if(sinCosto(i,insumo)){
          falta.push({campo:insumo?'insumosUsados':'items',index,nombre:i.nombre});
          return s;
        }
        return s+cent(i.costo*i.cantidad);
      },0);
    }
    const mercaderia=lineas(v.items,false);
    const insumos=lineas(v.insumosUsados,true);
    const reparto=envio(v)&&valido(v.costoReparto)?cent(v.costoReparto):0;
    if(envio(v)&&!valido(v.costoReparto))falta.push({campo:'costoReparto',nombre:'Reparto'});
    const incompleta=!!falta.length||!v.items?.length||!valido(v.total)||cantidadInvalida;
    const total=cent(v.total||0), flete=cent(v.envio||0);
    const costo=mercaderia+insumos+reparto;
    return {v,total,flete,mercaderia,insumos,reparto,costo,falta,incompleta,
      cobrado:v.pagado!==false?total:0, ganancia:incompleta?null:total-costo};
  }
  function fechaGasto(g,mes){
    if(g.anulado)return null;
    if(!g.fijo)return g.fecha.slice(0,7)===mes?g.fecha:null;
    if(mes<g.fecha.slice(0,7)||mes>g.fin||(g.freno&&mes>=g.freno))return null;
    const [y,m]=mes.split('-').map(Number);
    return mes+'-'+String(Math.min(+g.fecha.slice(8),new Date(y,m,0).getDate())).padStart(2,'0');
  }
  function resumen(d,mes,fecha=hoy()){
    const ventas=d.ventas.map(venta).sort((a,b)=>String(b.v._dia||'').localeCompare(a.v._dia||'')||b.v.numero-a.v.numero);
    const gastos=d.gastos.map(g=>({g,dia:fechaGasto(g,mes)})).filter(x=>x.dia).sort((a,b)=>b.dia.localeCompare(a.dia));
    const t={ventas,gastos,incompletas:ventas.filter(x=>x.incompleta).length,fijos:0,unicos:0,previstos:0};
    for(const k of ['total','flete','cobrado','mercaderia','insumos','reparto','costo'])t[k]=ventas.reduce((s,x)=>s+x[k],0);
    for(const {g,dia} of gastos)t[dia>fecha?'previstos':g.fijo?'fijos':'unicos']+=cent(g.monto);
    t.resultado=t.incompletas?null:t.total-t.costo-t.fijos-t.unicos;
    return t;
  }

  // El pedido sólo aporta precios de venta. El costo de compra se toma al cerrar.
  // Al editar, cada línea existente conserva su valor histórico, incluso si falta.
  async function prepararLineas(items,insumosUsados,fecha,original){
    if(!fecha)throw Error('Elegí la fecha de la venta.');
    const diaActual=fecha===hoy();
    const grupos=[['items','productos',items],['insumosUsados','insumos',insumosUsados]];
    const resultado={};
    for(const [campo,col,lista] of grupos){
      const insumo=campo==='insumosUsados';
      const anteriores=[...(original?.[campo]||[])];
      const ids=new Set(), catalogo=new Map();
      const lineas=lista.map(i=>{
        let j=anteriores.findIndex(p=>p.id===i.id&&p.nombre===i.nombre);
        if(j<0&&i.id)j=anteriores.findIndex(p=>p.id===i.id);
        const previa=j<0?null:anteriores.splice(j,1)[0];
        if(!previa&&diaActual&&typeof i.id==='string'&&i.id&&!i.id.includes('/'))ids.add(i.id);
        return {i:{...i},previa};
      });
      // Sólo IDs nuevos, una vez por cierre. Una falla de red debe cancelar el guardado.
      const unicos=[...ids];
      for(let k=0;k<unicos.length;k+=10){
        const snap=await db.collection(col).where(firebase.firestore.FieldPath.documentId(),'in',unicos.slice(k,k+10)).get({source:'server'});
        for(const d of snap.docs)catalogo.set(d.id,d.data());
      }
      resultado[campo]=lineas.map(({i,previa})=>{
        const origen=previa||catalogo.get(i.id);
        const costo=origen&&!sinCosto(origen,insumo)?Number(origen.costo):null;
        const linea={id:i.id,nombre:i.nombre,cantidad:i.cantidad,costo};
        if(origen?.costoConfirmado===true&&costo!=null)linea.costoConfirmado=true;
        if(!insumo)Object.assign(linea,{precio:i.precio,descuento:i.descuento||0,descuentoMonto:i.descuentoMonto||0,
          subtotal:Math.round(i.precio*(1-(i.descuento||0)/100))*i.cantidad});
        return linea;
      });
    }
    return resultado;
  }
  function firmaCostos(v){
    const lineas=lista=>(lista||[]).map(i=>[i.id,i.nombre,i.cantidad,i.costo,i.costoConfirmado]);
    return JSON.stringify([v.tipoEntrega,v.envio,v.envioGratis,v.costoReparto,lineas(v.items),lineas(v.insumosUsados)]);
  }
  async function actualizarVenta(ref,original,cambios){
    await db.runTransaction(async tx=>{
      const actual=(await tx.get(ref)).data();
      if(!actual||firmaCostos(actual)!==firmaCostos(original))
        throw Error('La venta cambió. Actualizá y volvé a abrirla antes de editar.');
      tx.update(ref,cambios);
    });
  }

  function anticipo(items,insumosUsados,tipoEntrega,t,id,fecha,original){
    if(fecha&&fecha!==hoy()){
      const nuevas=(lista,previas)=>lista.some(i=>!previas?.some(p=>p.id===i.id));
      if(nuevas(items,original?.items)||nuevas(insumosUsados,original?.insumosUsados)){
        return '<p>Para esta fecha faltan los costos de los artículos nuevos. Podés completarlos en Estadísticas después de guardar.</p>';
      }
    }
    const x=venta({items,insumosUsados,tipoEntrega,total:t.total,envio:t.envio,costoReparto:leerPesos(id)});
    return '<div class="venta-subtotal-row"><span>Costo con insumos y reparto</span><b>'+pesos(x.incompleta?null:x.costo)+'</b></div>'+
      '<div class="venta-subtotal-row"><span>Ganancia de la venta</span><b>'+pesos(x.ganancia)+'</b></div>';
  }
  function leerPesos(id){
    const input=document.getElementById(id);
    return input.value===''?null:montoAR(input.value);
  }
  function iniciarReparto(id,v){
    document.getElementById(id).value=v&&envio(v)?(v.costoReparto??''):2000;
  }
  return {sinCosto,prepararLineas,firmaCostos,actualizarVenta,venta,resumen,fechaGasto,pesos,cent,hoy,envio,anticipo,leerPesos,iniciarReparto};
})();
