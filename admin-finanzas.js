/* Importes en pesos en Firestore, centavos enteros durante el cálculo.
   Nunca reconstruir una venta con costos del catálogo actual. */
const Finanzas = (() => {
  const hoy = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Buenos_Aires'}).format(new Date());
  const dinero = new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:0,maximumFractionDigits:2});
  const pesos = n => n == null ? 'Pendiente' : dinero.format(n/100);
  const cent = n => Math.round(Number(n)*100);
  const valido = n => n != null && String(n).trim()!=='' && Number.isFinite(+n) && +n>=0;
  const envio = v => v.tipoEntrega==='envio'||(!v.tipoEntrega && (v.envio>0||v.envioGratis===true));
  const sinCosto = (i,insumo) => !valido(i.costo) || (!insumo && +i.costo===0 && !i.costoConfirmado);
  function venta(v) {
    const falta=[];
    function lineas(lista,insumo) {
      return (lista||[]).reduce((s,i,index)=>{
        if(sinCosto(i,insumo)||!(Number(i.cantidad)>0)){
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
    const incompleta=!!falta.length||!v.items?.length||!valido(v.total)||v.items.some(i=>!(+i.cantidad>0));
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

  function anticipo(items,insumosUsados,tipoEntrega,t,id){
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
  return {venta,resumen,fechaGasto,pesos,cent,hoy,envio,anticipo,leerPesos,iniciarReparto};
})();
