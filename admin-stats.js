/* =============================================================================
   ESTADÍSTICAS  —  YERCO
   =============================================================================
   Un mes por vez, con calendario, y separando siempre las ventas cargadas a mano
   de las que entran por la web: son dos canales distintos y promediarlos no dice
   nada útil.

   DOS REGLAS QUE VALE LA PENA TENER PRESENTES:

   1) La facturación se mide en NETO (sin el envío). El flete no es mercadería
      vendida: si entra al total, los meses con muchos envíos parecen mejores de
      lo que fueron.

   2) Qué es "online" no se deduce del campo `origen`: las ventas anteriores a
      que ese campo existiera no lo tienen. Se cruza con los pedidos del mes por
      su `ventaId`, así las viejas también quedan bien clasificadas.
   ============================================================================= */

const STATS_ESTADOS = {
  sin_actividad: { color:'#2d333b', etq:'Sin ventas', desc:'Ese día no se registró ninguna venta.' },
  con_ventas:    { color:'#5FA87A', etq:'Con ventas', desc:'Hubo ventas. La barrita de abajo dice cuánto, comparado con el mejor día del mes.' }
};

let _statsMes = null;          /* 'AAAA-MM' */
let _statsDatos = null;        /* { ventas, pedidos, porDia } */
let _statsDiaAbierto = null;

const _sp = n => '$' + Math.round(Number(n || 0)).toLocaleString('es-AR');

/* ============================ FECHAS ============================ */

function _mesActual() {
  return Finanzas.hoy().slice(0,7);
}
function _mesBounds(mes) {
  const p = mes.split('-');
  const y = Number(p[0]), m = Number(p[1]);
  return { desde: new Date(y, m - 1, 1, 0, 0, 0, 0), hasta: new Date(y, m, 0, 23, 59, 59, 999) };
}
function _mesSumar(mes, n) {
  const p = mes.split('-');
  const d = new Date(Number(p[0]), Number(p[1]) - 1 + n, 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}
function _mesLabel(mes) {
  const b = _mesBounds(mes).desde;
  const s = b.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
/* Firestore devuelve Timestamp, pero un doc recién escrito en la misma sesión
   puede traer todavía un Date. Se contemplan los dos y el {seconds} crudo. */
function _aFecha(f) {
  if (!f) return null;
  if (typeof f.toDate === 'function') return f.toDate();
  if (f instanceof Date) return f;
  if (typeof f.seconds === 'number') return new Date(f.seconds * 1000);
  if (typeof f === 'string') { const d = new Date(f); return isNaN(d) ? null : d; }
  return null;
}
function _diaDe(f) {
  const d = _aFecha(f);
  return d ? new Date(d.getTime()-10800000).toISOString().slice(0,10) : null;
}

/* ============================ CARGA ============================ */

// Una promesa por período, compartida incluso si se navega antes de terminar la carga.
const mesesStats = new Map();
let fijosStats, comparadoStats;
function statsLimpiar(){
  mesesStats.clear();
  fijosStats = comparadoStats = _statsDatos = _statsDiaAbierto = null;
  window._statsReq = (window._statsReq||0)+1;
  for(const id of ['finPanel','statsBody','statsComparativa'])document.getElementById(id)?.replaceChildren();
}
function statsPestana(){
  const boton=document.querySelector('#finPanel [data-tab][aria-pressed="true"]');
  return Number(boton?.dataset.tab)||0;
}
function statsRefrescar(){
  const tab=statsPestana();
  statsLimpiar();
  return loadStats(tab);
}
function statsElegir(mes){
  if(!/^20\d\d-(0[1-9]|1[012])$/.test(mes)||mes>_mesActual()) {
    document.getElementById('statsPeriodo').value=_statsMes;
    return;
  }
  _statsMes=mes;
  _statsDiaAbierto=null;
  return loadStats(statsPestana());
}
async function loadStats(tab=0){
  _statsMes ||= _mesActual();
  window.RutasAdmin?.mes(_statsMes,tab);
  document.getElementById('statsControlesMes').hidden=false;
  document.getElementById('statsVistaMes').setAttribute('aria-pressed','true');
  document.getElementById('statsVistaAnio').setAttribute('aria-pressed','false');
  const mes=_statsMes, req=window._statsReq=(window._statsReq||0)+1;
  const periodo=document.getElementById('statsPeriodo');
  periodo.value=mes;
  periodo.max=_mesActual();
  document.getElementById('statsMesSig').disabled=mes>=periodo.max;
  const panel=document.getElementById('finPanel');
  panel.innerHTML='<p role="status">Cargando movimientos…</p>';
  _statsDatos=null;
  comparadoStats=null;
  document.getElementById('statsBody').replaceChildren();
  document.getElementById('statsComparativa').replaceChildren();
  try{
    const datos=await cargarDatosMes(mes);
    if(req!==window._statsReq)return;
    _statsDatos=datos;
    Movimientos.abrir(datos,mes,tab);
    renderStats();
  }catch(e){
    if(req!==window._statsReq)return;
    console.warn('Estadísticas',e.code||e.name);
    panel.innerHTML='<p role="alert">No se pudo cargar el mes completo. Revisá la conexión y los permisos de egresos. <button class="btn btn-secondary" onclick="statsRefrescar()">Reintentar</button></p>';
  }
}
// Los períodos ya consultados se reutilizan al pasar del año al detalle y viceversa.
// La clasificación de pedidos antiguos sólo se necesita para el detalle mensual.
function cargarPeriodosStats(periodos){
  const pendientes=[];
  for(let i=0;i<periodos.length;){
    const mes=periodos[i];
    if(mesesStats.has(mes)){
      pendientes.push(mesesStats.get(mes));
      i++;
      continue;
    }
    const inicio=i;
    while(i<periodos.length&&!mesesStats.has(periodos[i]))i++;
    const faltan=periodos.slice(inicio,i);
    const carga=consultarPeriodosStats(faltan);
    for(const m of faltan){
      const p=carga.then(datos=>datos.get(m));
      mesesStats.set(m,p);
      p.catch(()=>{if(mesesStats.get(m)===p)mesesStats.delete(m);});
      pendientes.push(p);
    }
  }
  // Máximo dos años. No desalojar los meses que se están mostrando.
  for(const m of mesesStats.keys()){
    if(mesesStats.size<=24)break;
    if(m!==_statsMes&&!periodos.includes(m))mesesStats.delete(m);
  }
  return Promise.all(pendientes);
}
async function cargarDatosMes(mes){
  const [d]=await cargarPeriodosStats([mes]);
  if(d.ventas.some(v=>v._tipo==='minorista'&&!v.origen&&!v.pedidoId))await d.leerPedidos();
  if(!d.porDia){
    const idsWeb=new Set(d.pedidos.map(p=>p.ventaId).filter(Boolean));
    for(const v of d.ventas){
      v._online=v.origen==='web'||idsWeb.has(v.docId)||!!v.pedidoId;
      v._neto=typeof netoVenta==='function'?netoVenta(v):Number(v.total||0)-Number(v.envio||0);
    }
    d.porDia=agruparPorDia(d);
  }
  return d;
}
async function consultarPeriodosStats(periodos){
  const desde=periodos[0],hasta=_mesSumar(periodos[periodos.length-1],1);
  const inicio=m=>new Date(m+'-01T00:00:00-03:00');
  const leer=async(q,tipo)=>{
    const snap=await q.get({source:'server'});
    return snap.docs.map(d=>({...d.data(),docId:d.id,_tipo:tipo}));
  };
  const pedir=(col,campo,tipo,a,b)=>leer(db.collection(col).where(campo,'>=',inicio(a)).where(campo,'<',inicio(b)),tipo);
  const gastos=db.collection('egresos');
  if(!fijosStats){
    const fijos=fijosStats=leer(gastos.where('periodo','==','fijo'),'gasto');
    fijos.catch(()=>{if(fijosStats===fijos)fijosStats=null;});
  }
  const unicos=periodos.length===1?db.collection('egresos').where('periodo','==',desde):
    db.collection('egresos').where('periodo','>=',desde).where('periodo','<',hasta);
  const [min,may,egresos,fijos]=await Promise.all([
    pedir('ventas','fecha','minorista',desde,hasta),pedir('ventasMayoristas','fecha','mayorista',desde,hasta),
    leer(unicos,'gasto'),fijosStats
  ]);
  const porMes=new Map();
  for(const mes of periodos){
    const d={ventas:[],pedidos:[],gastos:[...fijos]};
    d.leerPedidos=()=>{
      if(!d.cargaPedidos){
        d.cargaPedidos=pedir('pedidos','creadoEn','pedido',mes,_mesSumar(mes,1)).then(pedidos=>{
          d.pedidos=pedidos;
          d.conPedidos=true;
        }).catch(e=>{d.cargaPedidos=null;throw e;});
      }
      return d.cargaPedidos;
    };
    porMes.set(mes,d);
  }
  for(const v of min.concat(may)){
    v._dia=_diaDe(v.fecha);
    porMes.get(v._dia.slice(0,7)).ventas.push(v);
  }
  for(const g of egresos)porMes.get(g.periodo).gastos.push(g);
  return porMes;
}

/* Ganancias por mes. El mismo cierre que en la ficha del mes, en centavos. */
async function gananciasDelAnio(anio,hoy=Finanzas.hoy()){
  if(!Number.isInteger(anio)||anio<2000||anio>Number(hoy.slice(0,4)))throw Error('Año inválido');
  const n=anio===Number(hoy.slice(0,4))?Number(hoy.slice(5,7)):12;
  const meses=Array.from({length:n},(_,i)=>anio+'-'+String(i+1).padStart(2,'0'));
  const datos=await cargarPeriodosStats(meses);
  const anual={total:0,costo:0,gastos:0,cantidad:0,incompletas:0,estimadas:0};
  const filas=datos.map((d,i)=>{
    const mes=meses[i],r=Finanzas.resumen(d,mes,hoy);
    const fila={mes,total:r.total,costo:r.costo,gastos:r.unicos+r.fijos,cantidad:r.ventas.length,
      incompletas:r.incompletas,estimadas:r.estimadas,resultado:r.resultado};
    for(const k of Object.keys(anual))anual[k]+=fila[k];
    fila.saldo=fila.total-fila.costo-fila.gastos;
    return fila;
  });
  anual.saldo=anual.total-anual.costo-anual.gastos;
  anual.resultado=anual.incompletas?null:anual.saldo;
  return {anio,filas:filas.reverse(),anual};
}
function tablaGanancias({anio,filas,anual}){
  const {pesos}=Finanzas;
  const tono=r=>r.incompletas?'pend':r.saldo<0?'neg':r.saldo>0?'pos':'';
  const titulo=anual.incompletas?'Saldo parcial':(anual.saldo<0?'Pérdida':'Ganancia')+(anual.estimadas?' estimada':' neta');
  const maximo=Math.max(1,...filas.map(r=>Math.abs(r.saldo)));
  const rotulo=n=>n===1?'1 venta':n+' ventas';
  const cabecera=`<div class="ga-cifras fin-card">
    <div><span>${titulo} · ${anio}</span><strong class="${tono(anual)}">${pesos(anual.saldo)}</strong></div>
    <div><span>Ventas con envío</span><b>${pesos(anual.total)}</b></div>
    <div><span>Costos registrados</span><b>${pesos(anual.costo)}</b></div>
    <div><span>Gastos del año</span><b>${pesos(anual.gastos)}</b></div>
  </div>`;
  const notas=[];
  if(anual.incompletas)notas.push(`<span class="pend">${rotulo(anual.incompletas)} con datos pendientes.</span> Los saldos parciales solo descuentan los costos registrados.`);
  if(anual.estimadas)notas.push(`<span class="fin-est">${rotulo(anual.estimadas)} con costos estimados.</span>`);
  const fila=r=>{
    const mes=_mesBounds(r.mes).desde.toLocaleDateString('es-AR',{month:'long'});
    const etiqueta=mes.charAt(0).toUpperCase()+mes.slice(1);
    const sinDatos=!r.cantidad&&!r.gastos;
    const pendientes=r.incompletas?' · '+r.incompletas+' por completar':'';
    const estado=[r.incompletas?'Parcial':'',r.estimadas?'Estimado':''].filter(Boolean).join(' · ');
    return `<tr class="${sinDatos?'ga-vacio':''}">
      <th scope="row"><button type="button" data-mes="${r.mes}" aria-label="Ver ${etiqueta} de ${anio}">${etiqueta} <span aria-hidden="true">›</span></button>
        <small>${sinDatos?'Sin movimientos':rotulo(r.cantidad)+pendientes}</small></th>
      <td data-label="Ventas">${pesos(r.total)}</td>
      <td data-label="Costos">${pesos(r.costo)}</td>
      <td data-label="Gastos">${pesos(r.gastos)}</td>
      <td class="ga-resultado ${tono(r)}"><b>${pesos(r.saldo)}</b>
        ${estado?`<small class="${r.incompletas?'pend':'fin-est'}">${estado}</small>`:''}
        <div aria-hidden="true"><i style="width:${100*Math.abs(r.saldo)/maximo}%"></i></div>
      </td></tr>`;
  };
  return cabecera+(notas.length?'<p class="ga-notas">'+notas.join(' ')+'</p>':'')+
    `<div class="ga-lista"><table aria-label="Ganancias por mes de ${anio}">
      <thead><tr><th>Mes</th><th>Ventas</th><th>Costos</th><th>Gastos</th><th>Resultado</th></tr></thead>
      <tbody>${filas.map(fila).join('')}</tbody>
    </table></div>
    <p>Las ventas incluyen envíos y saldos por cobrar. Se descuentan mercadería, insumos, reparto y gastos únicos y fijos hasta la fecha.</p>`;
}
async function statsGanancias(anio=Number((_statsMes||_mesActual()).slice(0,4)),refrescar=false){
  window.RutasAdmin?.anual(anio);
  if(refrescar)statsLimpiar();
  _statsDatos=null;
  const req=window._statsReq=(window._statsReq||0)+1;
  const actual=Number(_mesActual().slice(0,4));
  const panel=document.getElementById('finPanel');
  document.getElementById('statsControlesMes').hidden=true;
  document.getElementById('statsVistaMes').setAttribute('aria-pressed','false');
  document.getElementById('statsVistaAnio').setAttribute('aria-pressed','true');
  document.getElementById('statsBody').hidden=document.getElementById('statsComparativa').hidden=true;
  const opciones=Array.from({length:actual-1999},(_,i)=>actual-i);
  panel.innerHTML=`<div class="fin-head ga-head"><h3>Comparación mensual</h3>
    <div class="fin-actions">
      <select class="form-input" id="gaAnio" aria-label="Año de ganancias">${opciones.map(a=>`<option ${a===anio?'selected':''}>${a}</option>`).join('')}</select>
      <button type="button" id="gaActualizar">Actualizar</button>
    </div></div><div id="gaDatos" aria-live="polite">Calculando resultados…</div>`;
  document.getElementById('gaAnio').onchange=e=>statsGanancias(Number(e.target.value));
  document.getElementById('gaActualizar').onclick=()=>statsGanancias(anio,true);
  const cont=document.getElementById('gaDatos');
  try{
    const informe=await gananciasDelAnio(anio);
    if(req!==window._statsReq)return;
    cont.innerHTML=tablaGanancias(informe);
    cont.querySelectorAll('[data-mes]').forEach(b=>b.onclick=()=>{
      statsElegir(b.dataset.mes);
      document.getElementById('sec-stats').scrollIntoView({block:'start'});
    });
  }catch(e){
    if(req!==window._statsReq)return;
    console.warn('Ganancias',e.code||e.name);
    cont.innerHTML='<p role="alert">No se pudo calcular el año completo. <button type="button">Reintentar</button></p>';
    cont.querySelector('button').onclick=()=>statsGanancias(anio);
  }
}

function agruparPorDia(d) {
  const dias = {};
  const tocar = f => (dias[f] = dias[f] || { fecha:f, ventas:0, count:0, local:0, online:0 });
  d.ventas.forEach(v => {
    if (!v._dia) return;
    const x = tocar(v._dia);
    x.ventas += v._neto; x.count++;
    if (v._online) x.online += v._neto; else x.local += v._neto;
  });
  Object.values(dias).forEach(x => { x.estado = estadoDelDia(x); });
  return dias;
}

/* El color del día: si hubo ventas o no. La intensidad real la da la barrita
   de abajo, que compara contra el mejor día del mes. */
function estadoDelDia(x) {
  return x.count ? 'con_ventas' : 'sin_actividad';
}

/* ============================ TOTALES ============================ */

function totalesMes(d) {
  const t = {
    facturado:0, count:0, local:0, localCount:0, online:0, onlineCount:0,
    envios:0, descuentos:0, porMedio:Object.create(null), productos:Object.create(null),
    pedidosRecibidos:d.pedidos.length, pedidosConfirmados:0, pedidosCancelados:0,
    diasConVenta:0
  };
  d.ventas.forEach(v => {
    t.facturado += v._neto; t.count++;
    if (v._online) { t.online += v._neto; t.onlineCount++; } else { t.local += v._neto; t.localCount++; }
    t.envios += Number(v.envio || 0);
    t.descuentos += Number(v.descuentoMonto || 0);
    const k = (typeof medioKeyDeVenta === 'function') ? medioKeyDeVenta(v) : 'otro';
    t.porMedio[k] = (t.porMedio[k] || 0) + v._neto;
    (v.items || []).forEach(i => {
      if (!i || !i.nombre) return;
      const p = (t.productos[i.nombre] = t.productos[i.nombre] || { unidades:0, monto:0 });
      p.unidades += Number(i.cantidad || 0);
      p.monto += Number(i.subtotal || 0);
    });
  });
  d.pedidos.forEach(p => {
    if (p.estado === 'confirmado'||p.estado === 'entregado') t.pedidosConfirmados++;
    else if (p.estado === 'cancelado') t.pedidosCancelados++;
  });
  Object.values(d.porDia).forEach(x => { if (x.count) t.diasConVenta++; });
  t.ticket = t.count ? t.facturado / t.count : 0;
  t.ticketLocal = t.localCount ? t.local / t.localCount : 0;
  t.ticketOnline = t.onlineCount ? t.online / t.onlineCount : 0;
  t.conversion = t.pedidosRecibidos ? (t.pedidosConfirmados / t.pedidosRecibidos) * 100 : 0;
  return t;
}

/* ============================ RENDER ============================ */

function renderStats() {
  const cont = document.getElementById('statsBody');
  if (!cont || !_statsDatos) return;
  const t = totalesMes(_statsDatos);
  const btnSig = document.getElementById('statsMesSig');
  if (btnSig) btnSig.disabled = _statsMes >= _mesActual();

  cont.innerHTML =
    '<h4 style="margin:1rem 0 .5rem">Ventas de productos · sin envíos</h4>'+ renderKpis(t) +
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr));gap:1rem;margin-top:1rem">' +
      renderCalendario(t) + renderDetalleDia() +
    '</div>' +
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr));gap:1rem;margin-top:1rem">' +
      renderMedios(t) + renderOnline(t) + renderTopProductos(t) +
    '</div>';

  if(!comparadoStats)document.getElementById('statsComparativa').innerHTML='<button class="btn btn-secondary" onclick="renderComparativa(totalesMes(_statsDatos))">Comparar con '+_mesLabel(_mesSumar(_statsMes,-1))+'</button>';
}

function _card(titulo, cuerpo, extra) {
  return '<div class="card" style="padding:1.15rem 1.25rem;' + (extra || '') + '">' +
    '<h3 style="font-size:0.92rem;font-weight:700;margin-bottom:0.85rem">' + titulo + '</h3>' + cuerpo + '</div>';
}
function _fila(etq, val, color) {
  return '<div style="display:flex;justify-content:space-between;gap:1rem;padding:0.4rem 0;font-size:0.88rem;border-bottom:1px solid rgba(255,255,255,0.04)">' +
    '<span style="color:var(--text-dim)">' + etq + '</span>' +
    '<span style="font-weight:600;white-space:nowrap' + (color ? ';color:' + color : '') + '">' + val + '</span></div>';
}

function renderKpis(t) {
  const kpi = (etq, val, sub, color) =>
    '<div class="card" style="padding:1.1rem 1.2rem">' +
      '<div style="font-size:0.74rem;color:var(--text-dim);text-transform:uppercase;letter-spacing:0.6px;font-weight:600;margin-bottom:0.35rem">' + etq + '</div>' +
      '<div style="font-size:1.5rem;font-weight:800;line-height:1.1' + (color ? ';color:' + color : '') + '">' + val + '</div>' +
      (sub ? '<div style="font-size:0.78rem;color:var(--text-dim);margin-top:0.25rem">' + sub + '</div>' : '') +
    '</div>';
  return '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:1rem">' +
    kpi('Productos vendidos', _sp(t.facturado), t.count + ' venta' + (t.count === 1 ? '' : 's') + ' · sin contar envíos') +
    kpi('Local (mostrador)', _sp(t.local), t.localCount + ' venta' + (t.localCount === 1 ? '' : 's') + ' · ticket ' + _sp(t.ticketLocal)) +
    kpi('Online (web)', _sp(t.online), t.onlineCount + ' venta' + (t.onlineCount === 1 ? '' : 's') + ' · ticket ' + _sp(t.ticketOnline)) +
    kpi('Ticket promedio', _sp(t.ticket), t.diasConVenta + ' día' + (t.diasConVenta === 1 ? '' : 's') + ' con ventas') +
  '</div>';
}

function renderCalendario(t) {
  const b = _mesBounds(_statsMes);
  const primerDia = (b.desde.getDay() + 6) % 7;   /* lunes = 0 */
  const ultimo = b.hasta.getDate();
  const maxVenta = Math.max(1, ...Object.values(_statsDatos.porDia).map(x => x.ventas));
  const hoy = Finanzas.hoy();

  let celdas = '';
  for (let i = 0; i < primerDia; i++) celdas += '<div></div>';
  for (let n = 1; n <= ultimo; n++) {
    const f = _statsMes + '-' + String(n).padStart(2, '0');
    const x = _statsDatos.porDia[f] || { fecha:f, ventas:0, count:0, estado:'sin_actividad' };
    const est = STATS_ESTADOS[x.estado];
    const pct = x.ventas > 0 ? Math.max(8, Math.round((x.ventas / maxVenta) * 100)) : 0;
    const esHoy = f === hoy;
    const sel = _statsDiaAbierto === f;
    celdas +=
      '<button type="button" onclick="statsVerDia(\'' + f + '\')" ' +
        'title="' + n + ' · ' + est.etq + (x.count ? ' · ' + _sp(x.ventas) + ' en ' + x.count + ' venta' + (x.count === 1 ? '' : 's') : '') + '" ' +
        /* aspect-ratio sin tope hacia celdas de 120px en pantalla ancha: un calendario
       gigante y casi vacio. Con max-height la celda deja de crecer y queda
       apaisada, que es como se ve un mes en cualquier calendario. */
      'style="position:relative;aspect-ratio:1;max-height:58px;min-height:38px;border-radius:7px;cursor:pointer;padding:0;overflow:hidden;' +
        'background:' + est.color + ';border:' + (sel ? '2px solid #fff' : esHoy ? '2px solid var(--accent-light)' : '1px solid rgba(255,255,255,0.07)') + ';' +
        'color:' + (x.estado === 'sin_actividad' ? 'var(--text-dim)' : '#0b1210') + ';font-weight:700;font-size:0.76rem">' +
        '<span style="position:absolute;top:3px;left:5px">' + n + '</span>' +
        (pct ? '<span style="position:absolute;left:0;bottom:0;height:4px;width:' + pct + '%;background:rgba(0,0,0,0.42)"></span>' : '') +
      '</button>';
  }

  const leyenda = Object.keys(STATS_ESTADOS).map(k => {
    const e = STATS_ESTADOS[k];
    return '<div style="display:flex;align-items:flex-start;gap:0.5rem;font-size:0.76rem;line-height:1.45">' +
      '<span style="width:11px;height:11px;border-radius:3px;background:' + e.color + ';flex:0 0 auto;margin-top:3px;border:1px solid rgba(255,255,255,0.1)"></span>' +
      '<span><b style="color:var(--text-main)">' + e.etq + '</b> <span style="color:var(--text-dim)">— ' + e.desc + '</span></span></div>';
  }).join('');

  return _card('Calendario del mes',
    '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:5px;margin-bottom:0.5rem">' +
      ['L','M','M','J','V','S','D'].map(d => '<div style="text-align:center;font-size:0.68rem;color:var(--text-dim);font-weight:700">' + d + '</div>').join('') +
    '</div>' +
    '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:5px">' + celdas + '</div>' +
    '<p style="font-size:0.74rem;color:var(--text-dim);margin:0.9rem 0 0.6rem;line-height:1.5">' +
      'El <b>color</b> dice si ese día hubo ventas. La <b>barrita de abajo</b> es cuánto se vendió, ' +
      'comparado con el mejor día del mes. Haga clic en un día para ver el detalle.</p>' +
    '<div style="display:grid;gap:0.4rem;border-top:1px solid var(--border);padding-top:0.75rem">' + leyenda + '</div>');
}

function renderDetalleDia() {
  if (!_statsDiaAbierto) {
    return _card('Detalle del día',
      '<p style="font-size:0.85rem;color:var(--text-dim);line-height:1.55">Tocá un día del calendario para ver ' +
      'qué se vendió y cómo se cobró.</p>');
  }
  const f = _statsDiaAbierto;
  const x = _statsDatos.porDia[f];
  const est = STATS_ESTADOS[(x && x.estado) || 'sin_actividad'];
  const dd = new Date(f + 'T12:00:00');
  const titulo = dd.toLocaleDateString('es-AR', { weekday:'long', day:'numeric', month:'long' });

  if (!x || !x.count) {
    return _card(titulo.charAt(0).toUpperCase() + titulo.slice(1),
      '<p style="font-size:0.85rem;color:var(--text-dim)">Sin ventas ese día.</p>');
  }
  let cuerpo =
    '<div style="display:inline-flex;align-items:center;gap:0.45rem;background:rgba(255,255,255,0.05);border-radius:20px;padding:0.25rem 0.7rem;margin-bottom:0.85rem;font-size:0.78rem;font-weight:600">' +
      '<span style="width:9px;height:9px;border-radius:50%;background:' + est.color + '"></span>' + est.etq + '</div>' +
    _fila('Facturado (sin envíos)', _sp(x.ventas)) +
    _fila('Ventas', String(x.count)) +
    _fila('Mostrador', _sp(x.local)) +
    _fila('Web', _sp(x.online));

  return _card(titulo.charAt(0).toUpperCase() + titulo.slice(1), cuerpo);
}

function statsVerDia(f) {
  _statsDiaAbierto = (_statsDiaAbierto === f) ? null : f;
  renderStats();
}

function renderMedios(t) {
  const nombres = { efectivo:'Efectivo', tarjeta:'Tarjeta', transferencia:'Transferencia', cuenta_corriente:'Cuenta corriente', otro:'Otro' };
  const keys = Object.keys(t.porMedio).filter(k => t.porMedio[k] > 0).sort((a, b) => t.porMedio[b] - t.porMedio[a]);
  if (!keys.length) return _card('Cómo cobraron', '<p style="font-size:0.85rem;color:var(--text-dim)">Sin ventas este mes.</p>');
  const total = keys.reduce((s, k) => s + t.porMedio[k], 0) || 1;
  const filas = keys.map(k => {
    const pct = Math.round((t.porMedio[k] / total) * 100);
    return '<div style="margin-bottom:0.6rem">' +
      '<div style="display:flex;justify-content:space-between;font-size:0.85rem;margin-bottom:0.2rem">' +
        '<span>' + esc(Object.hasOwn(nombres,k)?nombres[k]:k) + '</span>' +
        '<span style="font-weight:600">' + _sp(t.porMedio[k]) + ' <span style="color:var(--text-dim);font-weight:400">' + pct + '%</span></span></div>' +
      '<div style="height:6px;background:rgba(255,255,255,0.07);border-radius:3px;overflow:hidden">' +
        '<div style="height:100%;width:' + pct + '%;background:var(--accent)"></div></div></div>';
  }).join('');
  return _card('Medio de pago acordado', filas +
    '<p style="font-size:.8rem;color:var(--text-dim)">Sin envío. Incluye ventas por cobrar.</p>');
}

async function statsPedidos(b) {
  const d=_statsDatos;
  b.disabled=true;
  b.textContent='Cargando…';
  try {
    await d.leerPedidos();
    if(_statsDatos===d)renderStats();
  } catch {
    b.disabled=false;
    b.textContent='Reintentar la carga de pedidos';
  }
}
function renderOnline(t) {
  if(!_statsDatos.conPedidos)return _card('Tienda online',
    _fila('Ventas web',String(t.onlineCount))+
    _fila('Facturación web sin envío',_sp(t.online))+
    '<button class="btn btn-secondary" onclick="statsPedidos(this)">Ver pedidos y conversión</button>');
  const pendientes = t.pedidosRecibidos - t.pedidosConfirmados - t.pedidosCancelados;
  return _card('Tienda online',
    _fila('Pedidos recibidos', String(t.pedidosRecibidos)) +
    _fila('Confirmados', String(t.pedidosConfirmados), '#5FA87A') +
    _fila('Sin resolver', String(pendientes > 0 ? pendientes : 0), pendientes > 0 ? '#e6a817' : null) +
    _fila('Cancelados', String(t.pedidosCancelados), t.pedidosCancelados ? '#e54545' : null) +
    _fila('Se convirtieron en venta', t.conversion.toFixed(0) + '%') +
    _fila('Envíos facturados · todos los canales', _sp(t.envios)) +
    _fila('Descuento general · todos los canales', _sp(t.descuentos)) +
    '<p style="font-size:0.76rem;color:var(--text-dim);margin-top:0.6rem;line-height:1.45">' +
      'Los envíos se muestran aparte: no son mercadería vendida, por eso no entran al facturado.</p>');
}

function renderTopProductos(t) {
  const arr = Object.keys(t.productos).map(n => Object.assign({ nombre:n }, t.productos[n]))
    .sort((a, b) => b.monto - a.monto).slice(0, 8);
  if (!arr.length) return _card('Lo que más se vendió', '<p style="font-size:0.85rem;color:var(--text-dim)">Sin ventas este mes.</p>');
  return _card('Lo que más se vendió',
    arr.map((p, i) =>
      '<div style="display:flex;gap:0.6rem;align-items:baseline;padding:0.35rem 0;font-size:0.85rem;border-bottom:1px solid rgba(255,255,255,0.04)">' +
        '<span style="color:var(--text-dim);font-size:0.75rem;width:1.1rem;flex:0 0 auto">' + (i + 1) + '</span>' +
        '<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(p.nombre) + '</span>' +
        '<span style="color:var(--text-dim);font-size:0.76rem;white-space:nowrap">' + p.unidades + 'u</span>' +
        '<span style="font-weight:600;white-space:nowrap">' + _sp(p.monto) + '</span></div>').join(''));
}

/* La comparación con el mes anterior se carga aparte para no demorar la pantalla:
   es un dato de contexto, no el contenido principal. */
async function renderComparativa(t) {
  const cont = document.getElementById('statsComparativa');
  if (!cont) return;
  const mesPrev = _mesSumar(_statsMes, -1);
  const base=_statsDatos;
  const req=window._statsReq;
  comparadoStats=true;
  cont.textContent='Comparando…';
  let prev;
  try { prev=await cargarDatosMes(mesPrev); }
  catch {
    if(req===window._statsReq){
      comparadoStats=false;
      cont.innerHTML='<button class="btn btn-secondary" onclick="renderComparativa(totalesMes(_statsDatos))">Falló la comparación. Reintentar</button>';
    }
    return;
  }
  if(base!==_statsDatos||req!==window._statsReq)return;
  const p = totalesMes(prev);
  const delta = (hoy, antes, etq, fmt) => {
    if (!antes && !hoy) return '';
    const dif = antes ? ((hoy - antes) / antes) * 100 : 100;
    const sube = hoy >= antes;
    const col = sube ? '#5FA87A' : '#e54545';
    const f = fmt || _sp;
    return '<div style="display:flex;align-items:baseline;gap:0.5rem;font-size:0.85rem;padding:0.3rem 0">' +
      '<span style="color:var(--text-dim);flex:1">' + etq + '</span>' +
      '<span style="color:var(--text-dim);font-size:0.78rem">' + f(antes) + ' →</span>' +
      '<span style="font-weight:700">' + f(hoy) + '</span>' +
      '<span style="color:' + col + ';font-weight:700;font-size:0.78rem;white-space:nowrap">' +
        '<i class="bi bi-arrow-' + (sube ? 'up' : 'down') + '-short"></i>' +
        Math.abs(dif).toFixed(0) + '%</span></div>';
  };
  const nDias = Object.values(prev.porDia).filter(x => x.count).length;
  cont.innerHTML = _card('Contra ' + _mesLabel(_mesSumar(_statsMes, -1)),
    delta(t.facturado, p.facturado, 'Facturado') +
    delta(t.local, p.local, 'Local') +
    delta(t.online, p.online, 'Online') +
    delta(t.count, p.count, 'Cantidad de ventas', n => String(n)) +
    delta(t.ticket, p.ticket, 'Ticket promedio') +
    (nDias ? '' : '<p style="font-size:0.78rem;color:var(--text-dim);margin-top:0.5rem">El mes anterior no tiene ventas cargadas, así que la comparación no dice mucho.</p>'));
}

/* ============================ NAVEGACIÓN ============================ */

function statsMesNav(n) {
  const destino = _mesSumar(_statsMes, n);
  if (destino < '2000-01' || destino > _mesActual()) return;      /* el futuro no tiene datos */
  _statsMes = destino;
  _statsDiaAbierto = null;
  loadStats(statsPestana());
}
function statsIrHoy() {
  _statsMes = _mesActual();
  _statsDiaAbierto = Finanzas.hoy();
  loadStats(statsPestana());
}
