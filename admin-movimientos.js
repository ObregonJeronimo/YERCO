/* Vista mensual. Los filtros y la paginación solo recorren los datos en memoria. */
const Movimientos=(()=>{
  const {pesos,cent,hoy}=Finanzas;
  const el=id=>document.getElementById(id);
  const texto=s=>esc(String(s??''));
  const fecha=d=>d.split('-').reverse().join('/');
  const canal=v=>(v._online?'Web':'Mostrador')+(v._tipo==='mayorista'?' · Mayorista':'');
  const tono=n=>n==null?'pend':n<0?'neg':'pos';
  const fila=(titulo,valor,clase='')=>`<div class="fin-row"><span>${titulo}</span><b class="${clase}">${valor}</b></div>`;
  const tabs=['Ventas','Gastos','Gastos fijos','Análisis'];
  let datos,mes,t,tab,pagina,consulta,tipo;
  function abrir(d,m,indice=0){
    datos=d;mes=m;tab=indice;pagina=0;consulta=tipo='';
    pintar();
  }
  function balance(){
    const n=t.ventas.length, faltan=t.incompletas;
    const conFaltantes=t.ventas.filter(x=>x.falta.length).length;
    const pendientes=t.ventas.filter(x=>x.v.pagado===false).length;
    const cobrado=t.total?Math.round(t.cobrado/t.total*100):0;
    const gastos=t.unicos+t.fijos;
    const resta=v=>v?'− '+pesos(v):pesos(0);
    const titulo=faltan?'Ganancia por calcular':(t.resultado<0?'Pérdida':'Ganancia')+(t.estimadas?' estimada':' del mes');
    return `<div class="fin-main">
      <section class="fin-card fin-balance">
        <header><div><h4>${titulo}</h4>
          ${faltan?`<div class="fin-warning">${conFaltantes===faltan?'Faltan costos en':'Revisá'} ${faltan} de ${n} ventas</div>`:`<strong class="${tono(t.resultado)}">${pesos(t.resultado)}</strong>`}</div>
          ${conFaltantes?'<button id="finFalta" type="button">Completar costos →</button>':''}
        </header>
        ${t.estimadas?`<small>${t.estimadas===1?'1 venta incluye':t.estimadas+' ventas incluyen'} costos estimados.</small>`:''}
        <div class="fin-equation">
          ${fila('Ventas con envío incluido',pesos(t.total))}
          ${fila(faltan?'Costos registrados hasta ahora':'Costo de ventas',resta(t.costo))}
          ${fila('Gastos del mes',resta(gastos))}
        </div>
        <details class="fin-breakdown"><summary>Ver desglose de importes</summary>
          ${fila('Productos con descuentos',pesos(t.total-t.flete))}
          ${fila('Envíos facturados',pesos(t.flete))}
          <hr>
          ${fila('Mercadería',pesos(t.mercaderia))}
          ${fila('Insumos',pesos(t.insumos))}
          ${fila('Reparto a cargo de YERCO',pesos(t.reparto))}
          ${fila(t.estimadas?'Ganancia estimada antes de gastos':'Ganancia antes de gastos',faltan?'Faltan costos':pesos(t.total-t.costo))}
          <hr>
          ${fila('Gastos únicos',pesos(t.unicos))}
          ${fila('Gastos fijos',pesos(t.fijos))}
          ${fila('Programados para este mes',pesos(t.previstos))}
          <small>Se incluyen las ventas por cobrar. Los gastos se descuentan al llegar su fecha.</small>
        </details>
      </section>
      <section class="fin-card fin-cobros">
        <h4>Cobros de las ventas del mes</h4>
        <strong>${pesos(t.cobrado)} <small>de ${pesos(t.total)}</small></strong>
        <div class="fin-bar" aria-hidden="true"><div style="width:${cobrado}%"></div></div>
        ${fila('Cobrado',cobrado+' %','pos')}
        ${fila('Por cobrar',pesos(t.total-t.cobrado),pendientes?'pend':'')}
        ${pendientes?`<button id="finDeuda">Ver ${pendientes} venta${pendientes===1?'':'s'} por cobrar →</button>`:`<small>${n?'Todas las ventas están cobradas.':'Todavía no hay ventas.'}</small>`}
      </section>
    </div>`;
  }
  function pintar(){
    t=Finanzas.resumen(datos,mes);
    el('finPanel').innerHTML=balance()+`
      <div class="fin-head fin-nav"><div class="fin-actions">${tabs.map((s,i)=>`<button type="button" aria-pressed="${tab===i}" data-tab="${i}">${s}${i===0?' ('+t.ventas.length+')':''}</button>`).join('')}</div>
        <button type="button" class="btn btn-primary" id="finNuevo">+ Registrar gasto</button></div>
      <div id="finForm"></div>
      <div id="finFiltros" class="fin-actions">
        <input class="form-input" type="search" placeholder="Buscar por cliente o número" aria-label="Buscar venta" id="finBuscar">
        <select class="form-input" aria-label="Filtrar ventas" id="finTipo">
          <option value="">Todas las ventas</option><option value="web">Web</option><option value="local">Mostrador</option>
          <option value="may">Mayoristas</option><option value="deuda">Por cobrar</option><option value="falta">Faltan costos</option><option value="estimado">Costos estimados</option>
        </select>
        <button id="finLimpiar" hidden>Limpiar filtros</button>
      </div>
      <div id="finLista"></div>`;
    el('finPanel').querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>seleccionar(+b.dataset.tab));
    el('finNuevo').onclick=()=>{if(!tab||tab===3)seleccionar(1);formulario();el('finAlta').elements.concepto.focus();};
    el('finFiltros').hidden=tab!==0;
    el('statsBody').hidden=el('statsComparativa').hidden=tab!==3;
    el('finBuscar').value=consulta;
    el('finTipo').value=tipo;
    el('finBuscar').oninput=e=>{consulta=e.target.value;pagina=0;listar();};
    el('finTipo').onchange=e=>{tipo=e.target.value;pagina=0;listar();};
    el('finLimpiar').onclick=()=>seleccionar(0);
    if(el('finFalta'))el('finFalta').onclick=()=>seleccionar(0,'falta');
    if(el('finDeuda'))el('finDeuda').onclick=()=>seleccionar(0,'deuda');
    if(tab!==3)listar();
  }
  function seleccionar(indice,filtro=''){
    window.RutasAdmin?.mes(mes,indice);
    tab=indice;pagina=0;consulta='';tipo=filtro;pintar();
    if(!filtro)return;
    const fila=el('finLista').querySelector('details');
    if(fila&&filtro==='falta')fila.open=true;
    el('finFiltros').scrollIntoView({block:'nearest'});
    if(fila)fila.scrollIntoView({block:'nearest'});
  }
  function listar(){
    const q=consulta.trim().toLowerCase().replace(/^#/,'');
    const filas=tab===2?datos.gastos.filter(g=>g.fijo).sort((a,b)=>b.fecha.localeCompare(a.fecha)):
      tab===1?t.gastos:t.ventas.filter(({v,falta,estimada})=>{
        if(!String([v.numero,v.cliente].join(' ')).toLowerCase().includes(q))return false;
        return !tipo||({web:v._online,local:!v._online,may:v._tipo==='mayorista',deuda:v.pagado===false,falta:!!falta.length,estimado:estimada})[tipo];
      });
    const n=15;
    pagina=Math.min(pagina,Math.max(0,Math.ceil(filas.length/n)-1));
    const visibles=filas.slice(pagina*n,(pagina+1)*n);
    el('finLimpiar').hidden=!tipo&&!consulta;
    el('finLista').innerHTML=`<div class="fin-meta" ${tab===0&&filas.length<=n&&!tipo&&!consulta?'hidden':''}><small>${filas.length} ${['ventas','gastos del mes','series de todos los meses'][tab]}</small>
      ${filas.length>n?`<div class="fin-actions"><button id="finAnt" ${pagina?'':'disabled'}>Anterior</button> ${pagina+1} / ${Math.ceil(filas.length/n)} <button id="finSig" ${(pagina+1)*n>=filas.length?'disabled':''}>Siguiente</button></div>`:''}</div>
      ${!tab&&visibles.length?'<div class="fin-columns"><span>Venta</span><span>Cliente y canal</span><span>Cobro</span><span>Total</span><span>Ganancia</span></div>':''}
      ${!visibles.length?'<p class="fin-card">Sin movimientos para mostrar.</p>':visibles.map([detalle,gasto,serie][tab]).join('')}`;
    if(el('finAnt')){
      el('finAnt').onclick=()=>{pagina--;listar();};
      el('finSig').onclick=()=>{pagina++;listar();};
    }
    el('finLista').querySelectorAll('[data-frenar]').forEach(b=>b.onclick=()=>frenar(b,visibles[+b.dataset.frenar]));
    el('finLista').querySelectorAll('[data-anular]').forEach(b=>b.onclick=()=>frenar(b,visibles[+b.dataset.anular].g));
    el('finLista').querySelectorAll('[data-insumos]').forEach(btn=>btn.onclick=()=>switchSection('insumos'));
    el('finLista').querySelectorAll('[data-revisar]').forEach(btn=>btn.onclick=()=>{
      const form=btn.parentElement.nextElementSibling;
      form.hidden=!form.hidden;
      btn.setAttribute('aria-expanded',String(!form.hidden));
      btn.textContent=form.hidden?'Cargar costos reales':'Cerrar';
    });
    el('finLista').querySelectorAll('[data-costos]').forEach(f=>f.onsubmit=e=>{e.preventDefault();completar(f,visibles[+f.dataset.costos]);});
  }
  function detalle(x,i){
    const {v}=x;
    const producto=(p,insumo)=>{
      const falta=Finanzas.sinCosto(p,insumo);
      const valor=!(+p.cantidad>0)?'Revisar cantidad':falta?'Falta registrar':pesos(cent(p.costo*p.cantidad));
      const estimado=!insumo&&!falta&&p.costoEstimado===true;
      return fila(texto(p.nombre)+' × '+texto(p.cantidad),estimado?'Estimado · '+valor:valor,falta?'pend':estimado?'fin-est':'');
    };
    const entrega=Finanzas.envio(v)?(x.flete?'Envío facturado':'Envío gratis'):'Retiro';
    const unico=x.falta.length===1?x.falta[0].campo:null;
    const motivo=unico==='costoReparto'?'Falta costo de envío':unico==='insumosUsados'?'Falta costo de insumo':x.falta.length?'Falta costo':'Revisar venta';
    return `<details class="fin-card fin-sale"><summary>
      <span class="fin-id">#${texto(v.numero)}<small>${fecha(v._dia)}</small>${x.estimada?'<span class="fin-est">Con estimación</span>':''}</span>
      <span class="fin-customer">${texto(v.cliente||'Consumidor final')}<small>${canal(v)}</small></span>
      <span class="fin-paid"><em class="${v.pagado===false?'pend':'pos'}">${v.pagado===false?'Por cobrar':'Cobrado'}</em><small>${texto(v.medioPago||'Sin medio')}</small></span>
      <span class="fin-amount"><small>Total</small>${pesos(x.total)}</span>
      <span class="fin-profit ${tono(x.ganancia)}"><small>Ganancia</small>${x.incompleta?motivo:pesos(x.ganancia)}</span></summary>
      <div class="fin-grid fin-split">
        <div><h4>Costos unitarios × cantidad</h4>${(v.items||[]).map(p=>producto(p,false)).join('')}
          ${(v.insumosUsados||[]).map(p=>producto(p,true)).join('')}
          ${fila('Costo de reparto',x.falta.some(p=>p.campo==='costoReparto')?'Falta registrar':pesos(x.reparto))}
          ${fila((x.incompleta?'Costo parcial':'Costo total')+(x.estimada?' estimado':''),pesos(x.costo))}</div>
        <div><h4>Resultado de la venta</h4>
          ${fila('Productos con descuentos',pesos(x.total-x.flete))}
          ${fila(entrega,pesos(x.flete))}
          ${fila('Total de venta',pesos(x.total))}
          ${fila(x.estimada?'Ganancia estimada antes de gastos':'Ganancia antes de gastos',pesos(x.ganancia),tono(x.ganancia))}</div>
      </div>
      ${x.estimada?`<div class="fin-est-info">Se usó el costo del catálogo${v.items[x.estimados[0].index].fechaEstimacion?' del '+texto(fecha(v.items[x.estimados[0].index].fechaEstimacion)):''} para los productos marcados.
        <button type="button" class="btn btn-secondary btn-sm" data-revisar aria-expanded="false">Cargar costos reales</button></div>
        <form hidden data-costos="${i}" data-reales><p>Ingresá solo los costos unitarios que puedas confirmar. Los demás siguen estimados.</p>
          ${x.estimados.map((p,j)=>`<label>${texto(p.nombre)}<input class="form-input" name="c${j}" inputmode="numeric" maxlength="10" pattern="[0-9]+" oninput="limpiarMonto(this)"></label>`).join('')}
          <button class="btn btn-primary">Guardar costos reales</button></form>`:''}
      ${x.falta.some(p=>p.campo==='insumosUsados')?'<div class="fin-est-info">Si el insumo siempre costó lo mismo, cargalo una vez para todas las ventas pendientes.<button class="btn btn-secondary btn-sm" type="button" data-insumos>Ir a Insumos</button></div>':''}
      ${x.falta.length?`<form data-costos="${i}"><p>Ingresá el costo por unidad al momento de la venta. Dejá en blanco lo que no sepas. Usá 0 solo si fue gratis.</p>
        ${x.falta.map((p,j)=>`<label>${texto(p.nombre)}<input class="form-input" name="c${j}" inputmode="numeric" maxlength="10" pattern="[0-9]+" oninput="limpiarMonto(this)"></label>`).join('')}
        <button class="btn btn-primary">Guardar costos</button></form>`:x.incompleta?'<p>Revisá los productos y cantidades en Ventas.</p>':''}
      </details>`;
  }
  function gasto({g,dia},i){
    return `<div class="fin-card fin-row"><span>${texto(g.nombre)}<small>${fecha(dia)} · ${g.fijo?'Mensual':'Único'}${dia>hoy()?' · Programado':''}</small></span>
      <b>${pesos(cent(g.monto))}</b>${g.fijo?'':`<button data-anular="${i}">Anular</button>`}</div>`;
  }
  function serie(g,i){
    const ahora=hoy().slice(0,7);
    const estado=g.freno?(g.freno>ahora?'Se frena en ':'Frenado desde ')+fecha(g.freno):g.fin<ahora?'Finalizado':g.fecha.slice(0,7)>ahora?'Programado':'Activo';
    return `<div class="fin-card"><div class="fin-row"><span>${texto(g.nombre)}<small>${fecha(g.fecha)} hasta ${fecha(g.fin)} · ${estado}</small></span><b>${pesos(cent(g.monto))} / mes</b></div>
      ${g.freno?'':`<div class="fin-actions"><label>Frenar desde <input type="month" class="form-input" min="${g.fecha.slice(0,7)}" max="${g.fin}" value="${[g.fecha.slice(0,7),mes,g.fin].sort()[1]}"></label><button data-frenar="${i}">Frenar serie</button></div>`}</div>`;
  }
  function formulario(){
    const dia=mes===hoy().slice(0,7)?hoy():mes+'-01';
    el('finForm').innerHTML=`<form class="fin-card" id="finAlta">
      <h4>Nuevo gasto</h4><p>Registrá gastos adicionales. No repitas la mercadería, los insumos o el reparto incluidos en las ventas.</p>
      <label>Concepto<input name="concepto" class="form-input" required maxlength="100" placeholder="Ej. Alquiler" pattern=".*\\S.*"></label>
      <label>Importe en pesos<input name="monto" class="form-input" required inputmode="numeric" maxlength="10" pattern="[0-9]+" oninput="limpiarMonto(this)"></label>
      <label>Fecha inicial<input type="date" class="form-input" name="inicio" required min="2000-01-01" max="${hoy()}" value="${dia}"></label>
      <label>Frecuencia<select name="modo" class="form-input"><option value="unico">Una vez</option><option value="fijo" ${tab===2?'selected':''}>Mensual</option></select></label>
      <label>Duración en meses<input name="meses" class="form-input" required type="number" min="1" max="600" value="12"></label>
      <div class="fin-actions"><button class="btn btn-primary">Guardar gasto</button><button type="button" id="finCancelar">Cancelar</button></div></form>`;
    const f=el('finAlta'), c=f.elements;
    c.modo.onchange=()=>{
      c.meses.disabled=c.meses.parentElement.hidden=c.modo.value!=='fijo';
      c.inicio.max=c.meses.disabled?hoy():'2099-12-31';
    };
    c.modo.onchange();
    el('finCancelar').onclick=()=>el('finForm').replaceChildren();
    f.onsubmit=e=>{
      e.preventDefault();
      const monto=+c.monto.value, nombre=c.concepto.value.trim(), fijo=c.modo.value==='fijo';
      const fecha=c.inicio.value, periodo=fecha.slice(0,7);
      const fin=fijo?_mesSumar(periodo,+c.meses.value-1):periodo;
      if(!nombre||monto<=0||fin>'2099-12')return showAdminToast('Revisá concepto, importe y duración','error');
      const g={monto,nombre,fecha,fijo,fin,periodo:fijo?'fijo':periodo};
      guardar(f.querySelector('button'),async()=>{
        const ref=await db.collection('egresos').add({...g,creadoEn:ahora(),autor:auth.currentUser.uid});
        g.docId=ref.id;
        if(fijo){
          if(fijosStats)(await fijosStats).push(g);
          for(const p of mesesStats.values())p.then(d=>{if(!d.gastos.includes(g))d.gastos.push(g);},()=>{});
        }else if(mesesStats.has(periodo)){
          (await mesesStats.get(periodo)).gastos.push(g);
        }
        tab=fijo?2:1;pagina=0;
        if(!fijo&&mes!==periodo)statsElegir(periodo);
        else if(datos===_statsDatos)window.RutasAdmin?.mes(mes,tab);
      });
    };
  }
  const ahora=()=>firebase.firestore.FieldValue.serverTimestamp();
  async function guardar(btn,accion){
    if(btn.disabled)return;
    const base=datos;
    btn.disabled=true;
    try{
      await accion();
      if(base===_statsDatos&&base===datos)pintar();
      showAdminToast('Movimiento guardado','success');
    }catch(e){
      showAdminToast('No se pudo guardar. Actualizá para revisar antes de reintentar.','error');
      console.warn('Movimiento',e.code||e.name);
    }finally{btn.disabled=false;}
  }
  async function frenar(btn,g){
    const campo=btn.parentElement.querySelector('input');
    if(campo&&!campo.reportValidity())return;
    const desde=campo?.value;
    if(g.fijo&&!desde)return;
    const cambio=g.fijo?{freno:desde}:{anulado:true};
    const aviso=g.fijo?'Se excluirá desde '+fecha(desde)+' inclusive. Los meses previos se conservan.':'Se quitará del resultado del mes.';
    if(!await pedirConfirmacion(g.nombre+' · '+aviso,{titulo:g.fijo?'Frenar gasto fijo':'Anular gasto',peligro:true}))return;
    guardar(btn,async()=>{
      await db.collection('egresos').doc(g.docId).update({...cambio,modificadoPor:auth.currentUser.uid,modificadoEn:ahora()});
      Object.assign(g,cambio);
    });
  }
  async function completar(form,x){
    const v=x.v, may=v._tipo==='mayorista';
    const ref=db.collection(may?'ventasMayoristas':'ventas').doc(v.docId);
    const campos=form.dataset?.reales!=null?x.estimados:x.falta;
    const importes=campos.map((_,j)=>{
      const valor=form.elements['c'+j].value.trim();
      return valor===''?null:Number(valor);
    });
    if(!importes.some(n=>n!==null)||importes.some(n=>n!==null&&(!Number.isSafeInteger(n)||n<0))){
      showAdminToast('Ingresá al menos un costo válido.','error');
      return;
    }
    if(!await pedirConfirmacion('Se guardarán los costos en esta venta. El total cobrado no cambia.',{titulo:'Confirmar costos históricos'}))return;
    guardar(form.querySelector('button'),async()=>{
      const cambios=await db.runTransaction(async tx=>{
        const actual=(await tx.get(ref)).data();
        if(!actual||Finanzas.firmaCostos(actual)!==Finanzas.firmaCostos(v))throw Error('Venta modificada');
        const patch={costosActualizadosEn:ahora(),costosActualizadosPor:auth.currentUser.uid};
        campos.forEach(({campo,index},j)=>{
          if(importes[j]===null)return;
          if(campo==='costoReparto')patch.costoReparto=importes[j];
          else{
            patch[campo]=actual[campo];
            const linea=patch[campo][index];
            Object.assign(linea,{costo:importes[j],costoConfirmado:true});
            delete linea.costoEstimado;
            delete linea.fechaEstimacion;
          }
        });
        if(patch.insumosUsados)patch.insumosSinCosto=Finanzas.pendientesInsumos(patch.insumosUsados);
        tx.update(ref,patch);
        return patch;
      });
      Object.assign(v,cambios);
      const local=may?ventasMayData.find(r=>r.id===v.docId):ventasData.find(r=>r.docId===v.docId);
      if(local)Object.assign(local,cambios);
    });
  }
  return {abrir};
})();
