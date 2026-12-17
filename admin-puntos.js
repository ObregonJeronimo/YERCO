/* =============================================================================
   PROGRAMA DE PUNTOS  —  sección "Puntos" del panel
   =============================================================================
   Cuatro pestañas:
     Resumen        puntos en manos de los clientes y lo que valen en $ (es plata que
                    el negocio debe en descuentos), ganados, usados y vencidos.
     Configuración  config/puntos: prendido / solo probadores, cuánto se gana, cuánto
                    vale un punto, mínimo, tope por compra, vencimiento, cupones.
     Tienda         puntosPremios: productos del catálogo que se canjean por puntos.
     Clientes       saldo de cada uno (puntos/{uid}), sus movimientos y ajuste a mano.

   Quién mueve los saldos: las Cloud Functions (functions/puntos.js) al confirmar un
   pedido y al quedar una venta "Pagó", y este panel solo con el ajuste manual, que
   deja su movimiento y queda en Historial. La tienda solo los lee.

   ptNorm es la gemela de normalizarConfig de functions/puntos.js y de la de app.js:
   si se cambia una, cambiar las otras.
   ============================================================================= */

const PT_DEFECTO = { activo: false, probadores: [], pesosPorPunto: 1000, valorPunto: 20, minimoParaUsar: 50, topePorcentaje: 30, mesesVencimiento: 12, combinarConCupon: true, bonoBienvenida: 0 };
let _ptCfg = null;          /* config normalizada, la que está guardada */
let _ptPremios = [];
let _ptSaldos = [];         /* [{uid, saldo, ...}] */
let _ptClientes = {};       /* uid -> {nombre, apellido, email} de clientesAuth */
let _ptTab = 'resumen';
let _ptPremioEdit = null;   /* id del premio que se edita, o null si es nuevo */
let _ptPremioProd = null;   /* producto elegido en el modal de premio */
let _ptClienteUid = null;

function ptNum(v, def, min, max) { const n = Number(v); return isFinite(n) ? Math.min(max, Math.max(min, n)) : def; }
function ptNorm(c) {
  c = c || {};
  return {
    activo: c.activo === true,
    probadores: Array.isArray(c.probadores) ? c.probadores.filter(x => typeof x === 'string') : [],
    pesosPorPunto: Math.round(ptNum(c.pesosPorPunto, PT_DEFECTO.pesosPorPunto, 1, 10000000)),
    valorPunto: ptNum(c.valorPunto, PT_DEFECTO.valorPunto, 0, 1000000),
    minimoParaUsar: Math.round(ptNum(c.minimoParaUsar, PT_DEFECTO.minimoParaUsar, 0, 1000000)),
    topePorcentaje: ptNum(c.topePorcentaje, PT_DEFECTO.topePorcentaje, 0, 100),
    mesesVencimiento: Math.round(ptNum(c.mesesVencimiento, PT_DEFECTO.mesesVencimiento, 0, 120)),
    combinarConCupon: c.combinarConCupon !== false,
    bonoBienvenida: Math.round(ptNum(c.bonoBienvenida, PT_DEFECTO.bonoBienvenida, 0, 100000)),
  };
}
const ptPesos = n => '$' + Math.round(Number(n) || 0).toLocaleString('es-AR');
const ptPts = n => (Math.round(Number(n) || 0)).toLocaleString('es-AR');
const ptFecha = f => { const d = f && f.toDate ? f.toDate() : (f ? new Date(f) : null); return d && !isNaN(d) ? d.toLocaleDateString('es-AR') : '-'; };
function ptNombreCliente(uid) {
  const c = _ptClientes[uid];
  if (!c) return 'Cliente sin datos';
  return ((c.nombre || '') + ' ' + (c.apellido || '')).trim() || c.email || 'Cliente sin nombre';
}
function ptPrecioFinal(p) { return Math.round((Number(p.precio) || 0) * (1 - (Number(p.descuento) || 0) / 100)); }

async function loadPuntos() {
  const cont = document.getElementById('ptPanelResumen');
  if (cont) cont.innerHTML = '<div class="empty-state" style="padding:2rem"><p>Cargando...</p></div>';
  try {
    const [cfgS, premS, salS, cliS] = await Promise.all([
      db.collection('config').doc('puntos').get(),
      db.collection('puntosPremios').get(),
      db.collection('puntos').get(),
      db.collection('clientesAuth').get(),
    ]);
    _ptCfg = ptNorm(cfgS.exists ? cfgS.data() : null);
    _ptPremios = premS.docs.map(d => Object.assign({ id: d.id }, d.data()))
      .sort((a, b) => (a.puntos || 0) - (b.puntos || 0));
    _ptSaldos = salS.docs.map(d => Object.assign({ uid: d.id }, d.data()));
    await ptCargarBonos(_ptSaldos);
    _ptClientes = {};
    cliS.docs.forEach(d => { _ptClientes[d.id] = d.data(); });
    if (typeof allProducts !== 'undefined' && !allProducts.length && typeof loadProducts === 'function') {
      try { await loadProducts(); } catch (e) { /* sin catalogo la tienda de canjes muestra lo guardado */ }
    }
  } catch (e) {
    if (cont) cont.innerHTML = '<div class="empty-state"><p>Error: ' + esc(e.message) + '</p></div>';
    return;
  }
  ptRenderEstado();
  ptRenderResumen();
  ptRenderConfig();
  ptRenderPremios();
  ptRenderClientes();
  ptTab(_ptTab);
}

/* ganadoTotal suma compras Y el regalo de bienvenida: para separarlos se lee el movimiento fijo
   bono_bienvenida de cada cuenta (una lectura por cuenta, en paralelo) */
async function ptCargarBonos(lista) {
  await Promise.all(lista.map(s => db.collection('puntos').doc(s.uid).collection('movs').doc('bono_bienvenida').get()
    .then(m => { s.bono = m.exists ? (Number(m.data().puntos) || 0) : 0; })
    .catch(() => { s.bono = 0; })));
}

/* De donde salen los puntos de una cuenta: saldo = compras + regalos - usados - vencidos */
function ptDesglose(s) {
  const bono = Number(s.bono) || 0;
  const aMano = Number(s.ajustadoTotal) || 0;
  return {
    compras: (Number(s.ganadoTotal) || 0) - bono,
    bono, aMano,
    regalos: bono + aMano,
    usado: Number(s.usadoTotal) || 0,
    vencido: Number(s.vencidoTotal) || 0,
  };
}

function ptTab(t) {
  _ptTab = t;
  document.querySelectorAll('#sec-puntos .pt-tab').forEach(b => b.classList.toggle('active', b.getAttribute('data-tab') === t));
  ['resumen', 'config', 'premios', 'clientes'].forEach(x => {
    const el = document.getElementById('ptPanel' + x.charAt(0).toUpperCase() + x.slice(1));
    if (el) el.style.display = x === t ? '' : 'none';
  });
}

function ptRenderEstado() {
  const el = document.getElementById('ptEstadoChip');
  if (!el || !_ptCfg) return;
  if (_ptCfg.activo) { el.className = 'pt-chip on'; el.textContent = 'Prendido para todos'; }
  else if (_ptCfg.probadores.length) { el.className = 'pt-chip prueba'; el.textContent = 'Solo para probar (' + _ptCfg.probadores.length + ')'; }
  else { el.className = 'pt-chip off'; el.textContent = 'Apagado'; }
}

/* ------------------------------------------------------------------ Resumen */
function ptRenderResumen() {
  const cont = document.getElementById('ptPanelResumen');
  if (!cont) return;
  const cfg = _ptCfg;
  let saldo = 0, conSaldo = 0;
  const t = { compras: 0, bono: 0, aMano: 0, usado: 0, vencido: 0 };
  _ptSaldos.forEach(s => {
    const sal = Number(s.saldo) || 0;
    saldo += sal;
    if (sal > 0) conSaldo++;
    const d = ptDesglose(s);
    Object.keys(t).forEach(k => { t[k] += d[k]; });
  });
  const tile = (tit, val, sub, color) => '<div class="pt-tile"><div class="pt-tile-tit">' + tit + '</div><strong style="color:' + (color || 'var(--accent-light)') + '">' + val + '</strong>' + (sub ? '<div class="pt-tile-sub">' + sub + '</div>' : '') + '</div>';
  const fila = (signo, txt, pts, ayuda, cls) => '<div class="pt-cuenta-fila' + (cls ? ' ' + cls : '') + '"><span class="pt-cuenta-signo">' + signo + '</span><span class="pt-cuenta-txt">' + txt + (ayuda ? '<small>' + ayuda + '</small>' : '') + '</span><span class="pt-cuenta-num">' + ptPts(pts) + '</span></div>';
  const top = _ptSaldos.filter(s => (Number(s.saldo) || 0) > 0).sort((a, b) => b.saldo - a.saldo).slice(0, 8);
  cont.innerHTML =
    '<div class="pt-tiles">' +
      tile('Puntos que tienen los clientes', ptPts(saldo) + ' pts', conSaldo + ' cliente' + (conSaldo === 1 ? '' : 's') + ' con puntos') +
      tile('Si los usaran todos', ptPesos(saldo * cfg.valorPunto), 'de descuento en total (cada punto vale ' + ptPesos(cfg.valorPunto) + ')', 'var(--warning)') +
    '</div>' +
    '<div class="card pt-cuenta"><h4 class="pt-h4" style="margin-top:0">De dónde salen esos puntos</h4>' +
      fila('+', 'Por compras', t.compras, 'ventas en "Pagó" (y el pedido web "Entregado")') +
      (t.bono || cfg.bonoBienvenida ? fila('+', 'Regalo de bienvenida', t.bono, cfg.bonoBienvenida ? ptPts(cfg.bonoBienvenida) + ' por cuenta, una sola vez' : 'apagado') : '') +
      (t.aMano ? fila(t.aMano > 0 ? '+' : '−', 'Cargados a mano', Math.abs(t.aMano), 'desde la ficha de cada cliente') : '') +
      fila('−', 'Usados', t.usado, 'en descuentos y canjes') +
      fila('−', 'Vencidos', t.vencido, cfg.mesesVencimiento ? 'por pasar ' + cfg.mesesVencimiento + ' meses sin comprar' : 'no vencen') +
      fila('=', 'Tienen hoy', saldo, '', 'total') +
    '</div>' +
    '<div class="card pt-explica"><h4 class="pt-h4" style="margin-top:0">Cómo funciona</h4>' + ptTextoReglas(cfg) + '</div>' +
    (top.length
      ? '<h4 class="pt-h4">Más puntos acumulados</h4><div class="hist-list">' + top.map(s =>
          '<div class="pt-fila" onclick="ptAbrirCliente(\'' + esc(s.uid) + '\')"><span>' + esc(ptNombreCliente(s.uid)) + '</span><span class="pt-fila-num">' + ptPts(s.saldo) + ' pts <small>' + ptPesos(s.saldo * cfg.valorPunto) + '</small></span></div>').join('') + '</div>'
      : '<p class="pt-vacio">Todavía nadie tiene puntos. Se acreditan cuando una venta de un cliente con cuenta en la web está en "Pagó" y, si vino de un pedido web, ese pedido está "Entregado".</p>');
}

function ptTextoReglas(cfg) {
  const pct = cfg.pesosPorPunto > 0 ? (cfg.valorPunto / cfg.pesosPorPunto * 100) : 0;
  const ej = 100000;
  const ejPts = Math.floor(ej / cfg.pesosPorPunto);
  return '<div class="pt-reglas">' +
    '<div><b>Ganan</b> 1 punto cada ' + ptPesos(cfg.pesosPorPunto) + ' que pagan en productos (sin el envío).</div>' +
    '<div><b>Cada punto</b> vale ' + ptPesos(cfg.valorPunto) + ' de descuento. Equivale a devolver un <b>' + pct.toLocaleString('es-AR', { maximumFractionDigits: 2 }) + '%</b> de lo que compran.</div>' +
    '<div><b>Ejemplo:</b> una compra de ' + ptPesos(ej) + ' suma ' + ptPts(ejPts) + ' puntos = ' + ptPesos(ejPts * cfg.valorPunto) + ' de descuento en la próxima.</div>' +
    '<div><b>Para usarlos</b> necesitan ' + ptPts(cfg.minimoParaUsar) + ' puntos como mínimo, y cubren hasta el ' + cfg.topePorcentaje + '% de los productos de una compra' + (cfg.combinarConCupon ? '' : ' (no se combinan con cupones)') + '.</div>' +
    '<div><b>Vencen</b> ' + (cfg.mesesVencimiento ? 'si pasan ' + cfg.mesesVencimiento + ' meses sin comprar.' : 'nunca.') + '</div>' +
    (cfg.bonoBienvenida ? '<div><b>De regalo</b> reciben ' + ptPts(cfg.bonoBienvenida) + ' puntos (' + ptPesos(cfg.bonoBienvenida * cfg.valorPunto) + ') al crear la cuenta.</div>' : '') +
  '</div>';
}

/* ------------------------------------------------------------- Configuración */
function ptRenderConfig() {
  const c = _ptCfg;
  if (!c) return;
  const set = (id, v) => { const el = document.getElementById(id); if (el) { if (el.type === 'checkbox') el.checked = !!v; else el.value = v; } };
  set('ptActivo', c.activo);
  set('ptPesosPorPunto', c.pesosPorPunto.toLocaleString('es-AR'));
  set('ptValorPunto', c.valorPunto.toLocaleString('es-AR'));
  set('ptMinimo', c.minimoParaUsar);
  set('ptTope', c.topePorcentaje);
  set('ptMeses', c.mesesVencimiento);
  set('ptCupon', c.combinarConCupon);
  set('ptBono', c.bonoBienvenida);
  ptRenderProbadores(c.probadores);
  _ptModo = c.activo ? 'todos' : (c.probadores.length ? 'prueba' : 'apagado');
  _ptEjMonto = _ptEjMonto || 100000;
  ptPreview();
}

/* Quien ve el programa: tres opciones en vez de un interruptor + una lista de "probadores".
   'prueba' = apagado para todos menos las cuentas elegidas. Al guardar en 'apagado' se vacia
   la lista, asi "apagado" quiere decir que no lo ve nadie. */
let _ptModo = 'apagado';
let _ptEjMonto = 100000;
function ptElegirModo(m) {
  _ptModo = m;
  if (m === 'prueba' && !_ptProbadoresForm.length && auth.currentUser && _ptClientes[auth.currentUser.uid]) {
    _ptProbadoresForm.push(auth.currentUser.uid);
    ptRenderProbadores(_ptProbadoresForm);
  }
  ptPreview();
}
/* Botones de % a devolver: ajustan el valor del punto con los $ por punto que hay */
function ptDevolver(pct) {
  const ppp = montoAR(document.getElementById('ptPesosPorPunto').value) || PT_DEFECTO.pesosPorPunto;
  document.getElementById('ptValorPunto').value = Math.max(1, Math.round(ppp * pct / 100)).toLocaleString('es-AR');
  ptPreview();
}
function ptEjemplo(c) {
  const el = document.getElementById('ptEjemplo');
  if (!el) return;
  const pts = Math.floor(_ptEjMonto / c.pesosPorPunto);
  const pct = c.pesosPorPunto > 0 ? c.valorPunto / c.pesosPorPunto * 100 : 0;
  const inp = document.getElementById('ptEjMonto');
  const conFoco = inp && document.activeElement === inp;
  if (!inp) {
    el.innerHTML = '<span class="pt-ej-paso"><small>Si alguien compra</small><span>$<input type="text" inputmode="numeric" id="ptEjMonto" oninput="limpiarMonto(this);_ptEjMonto=montoAR(this.value)||0;ptPreview()"></span></span>' +
      '<i class="bi bi-arrow-right"></i><span class="pt-ej-paso"><small>gana</small><b id="ptEjPts"></b></span>' +
      '<i class="bi bi-arrow-right"></i><span class="pt-ej-paso"><small>que valen</small><b id="ptEjVale"></b></span>' +
      '<span class="pt-ej-pct" id="ptEjPct"></span>';
    document.getElementById('ptEjMonto').value = _ptEjMonto.toLocaleString('es-AR');
  } else if (!conFoco) inp.value = _ptEjMonto.toLocaleString('es-AR');
  document.getElementById('ptEjPts').textContent = ptPts(pts) + ' puntos';
  document.getElementById('ptEjVale').textContent = ptPesos(pts * c.valorPunto) + ' de descuento';
  document.getElementById('ptEjPct').textContent = 'Devolvés el ' + pct.toLocaleString('es-AR', { maximumFractionDigits: 2 }) + '%';
  document.querySelectorAll('.pt-rapidos button').forEach(b => b.classList.toggle('activo', Math.abs(parseFloat(b.textContent) - pct) < 0.01));
}

function ptLeerForm() {
  const v = id => document.getElementById(id);
  return ptNorm({
    activo: _ptModo === 'todos',
    probadores: _ptModo === 'apagado' ? [] : _ptProbadoresForm.slice(),
    pesosPorPunto: montoAR(v('ptPesosPorPunto').value),
    valorPunto: montoAR(v('ptValorPunto').value),
    minimoParaUsar: parseInt(v('ptMinimo').value, 10),
    topePorcentaje: parseFloat(String(v('ptTope').value).replace(',', '.')),
    mesesVencimiento: parseInt(v('ptMeses').value, 10),
    combinarConCupon: v('ptCupon').checked,
    bonoBienvenida: parseInt(v('ptBono').value, 10),
  });
}

function ptPreview() {
  const el = document.getElementById('ptPreview');
  if (!el || !_ptCfg) return;
  let c;
  try { c = ptLeerForm(); } catch (e) { return; }
  let aviso = '';
  if (c.valorPunto < _ptCfg.valorPunto && _ptSaldos.some(s => (Number(s.saldo) || 0) > 0)) {
    aviso = '<div class="pt-aviso"><i class="bi bi-exclamation-triangle"></i> Bajar el valor del punto achica lo que ya juntaron los clientes (de ' + ptPesos(_ptCfg.valorPunto) + ' a ' + ptPesos(c.valorPunto) + ' cada uno). Conviene avisarles antes.</div>';
  }
  const pct = c.pesosPorPunto > 0 ? c.valorPunto / c.pesosPorPunto * 100 : 0;
  if (pct > 10) aviso += '<div class="pt-aviso"><i class="bi bi-exclamation-triangle"></i> Estás devolviendo más del 10% de cada compra. Revisá que el margen lo aguante.</div>';
  if (_ptModo === 'prueba' && !c.probadores.length) aviso += '<div class="pt-aviso"><i class="bi bi-exclamation-triangle"></i> Elegiste "Solo para probar" pero no agregaste a nadie: así no lo ve nadie.</div>';
  el.innerHTML = ptTextoReglas(c) + aviso;
  document.querySelectorAll('#ptPanelConfig .pt-modo').forEach(b => { const on = b.getAttribute('data-modo') === _ptModo; b.classList.toggle('activo', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
  const bp = document.getElementById('ptBloqueProbadores');
  if (bp) bp.style.display = _ptModo === 'prueba' ? '' : 'none';
  ptEjemplo(c);
  const bt = document.getElementById('ptBonoTodosTxt');
  if (bt) {
    const n = Object.keys(_ptClientes).length;
    bt.textContent = c.bonoBienvenida ? 'Dárselo ahora a los ' + n + ' clientes que ya tienen cuenta' : 'Poné cuántos puntos para poder regalarlos';
    document.getElementById('ptBonoTodos').disabled = !c.bonoBienvenida || c.bonoBienvenida !== _ptCfg.bonoBienvenida;
    document.getElementById('ptBonoNota').textContent = c.bonoBienvenida !== _ptCfg.bonoBienvenida ? 'Guardá primero los cambios.' : (c.bonoBienvenida ? 'Equivale a ' + ptPesos(c.bonoBienvenida * c.valorPunto) + ' de descuento por cliente. Al que ya lo recibió no se le vuelve a dar.' : '');
  }
  /* Cambios sin guardar */
  const bar = document.getElementById('ptGuardarBar');
  const sucio = JSON.stringify(c) !== JSON.stringify(_ptCfg);
  if (bar) { bar.classList.toggle('sucio', sucio); document.getElementById('ptGuardarEstado').textContent = sucio ? 'Tenés cambios sin guardar' : 'Todo guardado'; }
}

let _ptProbadoresForm = [];
function ptRenderProbadores(lista) {
  _ptProbadoresForm = (lista || []).slice();
  const el = document.getElementById('ptProbadores');
  if (!el) return;
  el.innerHTML = _ptProbadoresForm.length
    ? _ptProbadoresForm.map((uid, i) => '<span class="pt-probador">' + esc(ptNombreCliente(uid)) + (_ptClientes[uid] && _ptClientes[uid].email ? ' <small>' + esc(_ptClientes[uid].email) + '</small>' : '') + ' <button type="button" title="Quitar" onclick="ptQuitarProbador(' + i + ')"><i class="bi bi-x"></i></button></span>').join('')
    : '<span class="pt-vacio" style="margin:0">Todavía nadie. Agregate a vos para verlo en yerco.ar con tu cuenta.</span>';
  if (_ptCfg) ptPreview();
}
function ptQuitarProbador(i) { _ptProbadoresForm.splice(i, 1); ptRenderProbadores(_ptProbadoresForm); }
function ptAgregarProbador() {
  const inp = document.getElementById('ptProbadorMail');
  const mail = (inp.value || '').trim().toLowerCase();
  if (!mail) return;
  const uid = Object.keys(_ptClientes).find(u => (_ptClientes[u].email || '').toLowerCase() === mail);
  if (!uid) { showAdminToast('Ese mail no tiene cuenta en la tienda: tiene que iniciar sesión en yerco.ar al menos una vez', 'error'); return; }
  if (!_ptProbadoresForm.includes(uid)) _ptProbadoresForm.push(uid);
  inp.value = '';
  ptRenderProbadores(_ptProbadoresForm);
}
function ptAgregarmeProbador() {
  const u = auth.currentUser;
  if (!u) return;
  if (!_ptClientes[u.uid]) { showAdminToast('Primero iniciá sesión una vez en yerco.ar con esta cuenta, así existe como cliente', 'error'); return; }
  if (!_ptProbadoresForm.includes(u.uid)) _ptProbadoresForm.push(u.uid);
  ptRenderProbadores(_ptProbadoresForm);
}

async function ptGuardarConfig() {
  const c = ptLeerForm();
  if (!(c.valorPunto > 0)) { showAdminToast('El valor del punto tiene que ser mayor a $0', 'error'); return; }
  if (c.valorPunto < _ptCfg.valorPunto && _ptSaldos.some(s => (Number(s.saldo) || 0) > 0)) {
    if (!await pedirConfirmacion('Vas a bajar el valor del punto de ' + ptPesos(_ptCfg.valorPunto) + ' a ' + ptPesos(c.valorPunto) + '. Los puntos que ya juntaron los clientes pasan a valer menos. ¿Seguro?', { titulo: 'Bajar el valor del punto', peligro: true })) return;
  }
  if (c.activo && !_ptCfg.activo) {
    if (!await pedirConfirmacion('Desde ahora TODOS los clientes con cuenta van a ver y sumar puntos en yerco.ar. ¿Prendemos el programa?', { titulo: 'Prender el programa para todos' })) return;
  }
  if (!c.activo && _ptCfg.activo) {
    if (!await pedirConfirmacion('Los clientes dejan de ver sus puntos y no suman más hasta que lo vuelvas a prender. Lo que ya tienen no se borra. ¿Apagamos el programa?', { titulo: 'Apagar el programa', peligro: true })) return;
  }
  const btn = document.getElementById('ptGuardarBtn');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="bi bi-arrow-repeat spin"></i> Guardando...'; }
  try {
    const data = Object.assign({}, c, { actualizadoEn: firebase.firestore.FieldValue.serverTimestamp(), actualizadoPor: (auth.currentUser && auth.currentUser.email) || '-' });
    await db.collection('config').doc('puntos').set(data);
    const antes = _ptCfg;
    _ptCfg = c;
    ptPreview();
    const cambios = Object.keys(c).filter(k => JSON.stringify(c[k]) !== JSON.stringify(antes[k]));
    if (typeof logAction === 'function') logAction('editar', 'Configuración de puntos', cambios.length ? cambios.map(k => k + ': ' + JSON.stringify(antes[k]) + ' → ' + JSON.stringify(c[k])).join(' | ') : 'sin cambios');
    showAdminToast('Configuración de puntos guardada', 'success');
    ptRenderEstado();
    ptRenderResumen();
    ptRenderPremios();
  } catch (e) {
    showAdminToast('No se pudo guardar: ' + e.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="bi bi-check-lg"></i> Guardar'; }
  }
}

/* ------------------------------------------------------------ Tienda de canjes */
function ptProducto(id) { return (typeof allProducts !== 'undefined' ? allProducts : []).find(p => p.id === id) || null; }

function ptRenderPremios() {
  const cont = document.getElementById('ptPremiosList');
  if (!cont || !_ptCfg) return;
  const q = (document.getElementById('ptPremioBuscar')?.value || '').toLowerCase().trim();
  const lista = q ? _ptPremios.filter(p => (p.nombre || '').toLowerCase().includes(q)) : _ptPremios;
  if (!lista.length) {
    cont.innerHTML = '<div class="empty-state" style="padding:2rem"><i class="bi bi-gift"></i><p>' + (q ? 'Sin resultados' : 'Todavía no hay premios. Agregá productos que los clientes puedan canjear con puntos.') + '</p></div>';
    return;
  }
  cont.innerHTML = lista.map(pr => {
    const prod = ptProducto(pr.productoId);
    const precio = prod ? ptPrecioFinal(prod) : 0;
    const valePesos = (Number(pr.puntos) || 0) * _ptCfg.valorPunto;
    const activo = pr.activo !== false;
    const problemas = [];
    if (!prod) problemas.push('el producto ya no está en el catálogo');
    else {
      if (prod.oculto === true) problemas.push('el producto está oculto');
      if (Number(prod.stock) <= 0) problemas.push('sin stock');
    }
    return '<div class="pt-premio' + (activo ? '' : ' inactivo') + '">' +
      '<img src="' + esc((prod && prod.imagen) || pr.imagen || 'img/default-product.jpg') + '" alt="" onerror="this.src=\'img/default-product.jpg\'">' +
      '<div class="pt-premio-info">' +
        '<div class="pt-premio-nombre">' + esc((prod && (prod.nombreMostrado || prod.nombre)) || pr.nombre || '-') + '</div>' +
        '<div class="pt-premio-meta"><b>' + ptPts(pr.puntos) + ' pts</b> = ' + ptPesos(valePesos) + ' en descuentos' + (precio ? ' · precio ' + ptPesos(precio) : '') + (pr.limitePorCliente ? ' · máx. ' + pr.limitePorCliente + ' por cliente' : '') + '</div>' +
        (problemas.length ? '<div class="pt-premio-alerta"><i class="bi bi-exclamation-triangle"></i> No se muestra en la tienda: ' + problemas.join(', ') + '</div>' : '') +
      '</div>' +
      '<div class="pt-premio-acc">' +
        '<label class="toggle-switch" title="' + (activo ? 'Activo' : 'Inactivo') + '"><input type="checkbox"' + (activo ? ' checked' : '') + ' onchange="ptTogglePremio(\'' + esc(pr.id) + '\',this.checked)"><span class="toggle-slider"></span></label>' +
        '<button class="btn btn-sm btn-secondary" style="width:auto" title="Editar" onclick="ptAbrirPremio(\'' + esc(pr.id) + '\')"><i class="bi bi-pencil"></i></button>' +
        '<button class="btn btn-sm" style="width:auto;background:#f56c6c;border-color:#f56c6c;color:#fff" title="Eliminar" onclick="ptBorrarPremio(\'' + esc(pr.id) + '\')"><i class="bi bi-trash"></i></button>' +
      '</div></div>';
  }).join('');
}

function ptAbrirPremio(id) {
  _ptPremioEdit = id || null;
  const pr = id ? _ptPremios.find(x => x.id === id) : null;
  _ptPremioProd = pr ? (ptProducto(pr.productoId) || { id: pr.productoId, nombre: pr.nombre, imagen: pr.imagen, precio: 0 }) : null;
  document.getElementById('ptPremioTitulo').textContent = pr ? 'Editar premio' : 'Nuevo premio';
  document.getElementById('ptPremioBusca').value = '';
  document.getElementById('ptPremioResultados').innerHTML = '';
  document.getElementById('ptPremioPuntos').value = pr ? pr.puntos : '';
  document.getElementById('ptPremioLimite').value = pr && pr.limitePorCliente ? pr.limitePorCliente : '';
  document.getElementById('ptPremioActivo').checked = pr ? pr.activo !== false : true;
  ptPintarProdElegido();
  document.getElementById('ptPremioModal').classList.add('show');
  if (!pr) setTimeout(() => document.getElementById('ptPremioBusca').focus(), 60);
}
function ptCerrarPremio() { document.getElementById('ptPremioModal').classList.remove('show'); _ptPremioEdit = null; _ptPremioProd = null; }

function ptBuscarProd() {
  const q = (document.getElementById('ptPremioBusca').value || '').toLowerCase().trim();
  const cont = document.getElementById('ptPremioResultados');
  if (q.length < 2) { cont.innerHTML = ''; return; }
  const usados = new Set(_ptPremios.filter(p => p.id !== _ptPremioEdit).map(p => p.productoId));
  const res = (typeof allProducts !== 'undefined' ? allProducts : [])
    .filter(p => ((p.nombreMostrado || p.nombre || '') + ' ' + (p.categoria || '')).toLowerCase().includes(q))
    .slice(0, 12);
  cont.innerHTML = res.length ? res.map(p => '<button type="button" class="pt-res" ' + (usados.has(p.id) ? 'disabled title="Ya es un premio"' : 'onclick="ptElegirProd(\'' + esc(p.id) + '\')"') + '>' +
      '<span>' + esc(p.nombreMostrado || p.nombre) + (usados.has(p.id) ? ' <small>(ya es premio)</small>' : '') + '</span><small>' + ptPesos(ptPrecioFinal(p)) + ' · stock ' + (Number(p.stock) || 0) + '</small></button>').join('')
    : '<div class="pt-vacio">Sin resultados</div>';
}
function ptElegirProd(id) {
  _ptPremioProd = ptProducto(id);
  document.getElementById('ptPremioResultados').innerHTML = '';
  document.getElementById('ptPremioBusca').value = '';
  if (!document.getElementById('ptPremioPuntos').value) ptSugerirPuntos();
  ptPintarProdElegido();
}
function ptSugerirPuntos() {
  if (!_ptPremioProd || !(_ptCfg.valorPunto > 0)) return;
  document.getElementById('ptPremioPuntos').value = Math.ceil(ptPrecioFinal(_ptPremioProd) / _ptCfg.valorPunto);
  ptPintarProdElegido();
}
function ptPintarProdElegido() {
  const el = document.getElementById('ptPremioElegido');
  const p = _ptPremioProd;
  if (!p) { el.innerHTML = '<div class="pt-vacio" style="margin:0">Buscá y elegí un producto del catálogo.</div>'; return; }
  const pts = parseInt(document.getElementById('ptPremioPuntos').value, 10) || 0;
  const precio = ptPrecioFinal(p);
  const vale = pts * _ptCfg.valorPunto;
  const comp = precio && pts ? ' Con ' + ptPts(pts) + ' puntos el cliente "paga" ' + ptPesos(vale) + ' (' + Math.round(vale / precio * 100) + '% del precio).' : '';
  const compra = pts && _ptCfg.pesosPorPunto ? ' Para juntarlos tiene que comprar unos ' + ptPesos(pts * _ptCfg.pesosPorPunto) + '.' : '';
  el.innerHTML = '<div class="pt-elegido"><img src="' + esc(p.imagen || 'img/default-product.jpg') + '" alt="" onerror="this.src=\'img/default-product.jpg\'"><div><b>' + esc(p.nombreMostrado || p.nombre || '') + '</b><br><small>Precio ' + ptPesos(precio) + ' · stock ' + (Number(p.stock) || 0) + '</small></div></div>' +
    '<div class="pt-elegido-nota">' + (comp + compra).trim() + '</div>';
}

async function ptGuardarPremio() {
  const p = _ptPremioProd;
  const puntos = parseInt(document.getElementById('ptPremioPuntos').value, 10);
  const lim = parseInt(document.getElementById('ptPremioLimite').value, 10);
  const activo = document.getElementById('ptPremioActivo').checked;
  if (!p || !p.id) { showAdminToast('Elegí un producto', 'error'); return; }
  if (!(puntos > 0)) { showAdminToast('Poné cuántos puntos cuesta', 'error'); return; }
  const data = {
    productoId: p.id, nombre: p.nombreMostrado || p.nombre || '', imagen: p.imagen || '',
    puntos, limitePorCliente: lim > 0 ? lim : null, activo,
    actualizadoEn: firebase.firestore.FieldValue.serverTimestamp(),
  };
  try {
    if (_ptPremioEdit) {
      await db.collection('puntosPremios').doc(_ptPremioEdit).update(data);
    } else {
      data.creadoEn = firebase.firestore.FieldValue.serverTimestamp();
      await db.collection('puntosPremios').add(data);
    }
    if (typeof logAction === 'function') logAction(_ptPremioEdit ? 'editar' : 'crear', 'Premio de puntos: ' + data.nombre, puntos + ' pts' + (data.limitePorCliente ? ' | máx ' + data.limitePorCliente : '') + (activo ? '' : ' | inactivo'));
    showAdminToast(_ptPremioEdit ? 'Premio actualizado' : 'Premio agregado a la tienda de canjes', 'success');
    ptCerrarPremio();
    const s = await db.collection('puntosPremios').get();
    _ptPremios = s.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => (a.puntos || 0) - (b.puntos || 0));
    ptRenderPremios();
  } catch (e) { showAdminToast('No se pudo guardar: ' + e.message, 'error'); }
}

async function ptTogglePremio(id, on) {
  const pr = _ptPremios.find(x => x.id === id);
  try {
    await db.collection('puntosPremios').doc(id).update({ activo: !!on, actualizadoEn: firebase.firestore.FieldValue.serverTimestamp() });
    if (pr) pr.activo = !!on;
    if (typeof logAction === 'function') logAction('editar', 'Premio de puntos: ' + ((pr && pr.nombre) || id), on ? 'activado' : 'desactivado');
    ptRenderPremios();
  } catch (e) { showAdminToast('No se pudo cambiar: ' + e.message, 'error'); ptRenderPremios(); }
}

async function ptBorrarPremio(id) {
  const pr = _ptPremios.find(x => x.id === id);
  if (!pr) return;
  if (!await pedirConfirmacion('¿Sacar "' + (pr.nombre || '') + '" de la tienda de canjes? Los canjes ya hechos no se tocan.', { titulo: 'Eliminar premio', peligro: true })) return;
  try {
    await db.collection('puntosPremios').doc(id).delete();
    _ptPremios = _ptPremios.filter(x => x.id !== id);
    if (typeof logAction === 'function') logAction('eliminar', 'Premio de puntos: ' + (pr.nombre || id), pr.puntos + ' pts');
    ptRenderPremios();
  } catch (e) { showAdminToast('No se pudo eliminar: ' + e.message, 'error'); }
}

/* ------------------------------------------------------------------- Clientes */
function ptVence(s) {
  if (!_ptCfg.mesesVencimiento || !(Number(s.saldo) > 0) || !s.ultimaCompra) return null;
  const d = s.ultimaCompra.toDate ? s.ultimaCompra.toDate() : new Date(s.ultimaCompra);
  d.setMonth(d.getMonth() + _ptCfg.mesesVencimiento);
  return d;
}

function ptRenderClientes() {
  const cont = document.getElementById('ptClientesList');
  if (!cont || !_ptCfg) return;
  const q = (document.getElementById('ptCliBuscar')?.value || '').toLowerCase().trim();
  const orden = document.getElementById('ptCliOrden')?.value || 'saldo';
  const porUid = {};
  _ptSaldos.forEach(s => { porUid[s.uid] = s; });
  let lista = _ptSaldos.slice();
  /* Buscando, aparecen tambien los clientes sin puntos: asi se le pueden regalar a cualquiera */
  if (q) {
    Object.keys(_ptClientes).forEach(uid => { if (!porUid[uid]) lista.push({ uid, saldo: 0 }); });
    lista = lista.filter(s => {
      const c = _ptClientes[s.uid] || {};
      return ((c.nombre || '') + ' ' + (c.apellido || '') + ' ' + (c.email || '') + ' ' + (c.telefono || '')).toLowerCase().includes(q);
    });
  }
  lista.sort(orden === 'nombre' ? (a, b) => ptNombreCliente(a.uid).localeCompare(ptNombreCliente(b.uid), 'es')
    : orden === 'ganado' ? (a, b) => ptDesglose(b).compras - ptDesglose(a).compras
    : (a, b) => (b.saldo || 0) - (a.saldo || 0));
  if (!lista.length) {
    cont.innerHTML = '<div class="empty-state" style="padding:2rem"><p>' + (q ? 'Sin resultados' : 'Todavía nadie tiene puntos. Buscá un cliente para regalarle puntos a mano.') + '</p></div>';
    return;
  }
  cont.innerHTML = '<div class="pt-tabla-wrap"><table class="pt-tabla"><thead><tr><th>Cliente</th><th class="pt-num">Tiene</th><th class="pt-num">Por compras</th><th class="pt-num">Regalados</th><th class="pt-num">Usó</th><th class="pt-num">Vence</th></tr></thead><tbody>' +
    lista.slice(0, 300).map(s => {
      const c = _ptClientes[s.uid] || {};
      const v = ptVence(s);
      const d = ptDesglose(s);
      const pronto = v && (v - Date.now()) < 30 * 86400000;
      const cero = n => n ? ptPts(n) : '<span class="pt-cero">-</span>';
      return '<tr onclick="ptAbrirCliente(\'' + esc(s.uid) + '\')"><td><b>' + esc(ptNombreCliente(s.uid)) + '</b>' + (c.email ? '<small>' + esc(c.email) + '</small>' : '') + '</td>' +
        '<td class="pt-num"><b>' + ptPts(s.saldo) + '</b><small>' + ptPesos((s.saldo || 0) * _ptCfg.valorPunto) + '</small></td>' +
        '<td class="pt-num">' + cero(d.compras) + '</td><td class="pt-num">' + cero(d.regalos) + '</td><td class="pt-num">' + cero(d.usado) + '</td>' +
        '<td class="pt-num"' + (pronto ? ' style="color:var(--warning);font-weight:700"' : '') + '>' + (v ? v.toLocaleDateString('es-AR') : '-') + '</td></tr>';
    }).join('') + '</tbody></table></div>' +
    '<p class="pt-vacio">"Regalados" suma el regalo de bienvenida y los puntos cargados a mano. Tiene = por compras + regalados - usó - vencidos.</p>';
}

const PT_TIPOS = {
  gano: ['bi-plus-circle', 'Ganó'], uso: ['bi-bag-check', 'Usó'], devolucion: ['bi-arrow-counterclockwise', 'Devuelto'],
  ajuste: ['bi-pencil-square', 'Ajuste'], vencimiento: ['bi-hourglass-bottom', 'Venció'],
};
function ptDetalleMov(m) {
  const partes = [];
  if (m.tipo === 'gano') partes.push('Venta #' + (m.ventaNum || '-') + ' (' + ptPesos(m.monto) + ')');
  if (m.pedidoNum) partes.push('Pedido #' + m.pedidoNum);
  if (m.puntosDescuento) partes.push(ptPts(m.puntosDescuento) + ' pts de descuento (' + ptPesos(m.descuento) + ')');
  (m.canjes || []).forEach(c => partes.push('canje: ' + (c.nombre || '') + (c.cantidad > 1 ? ' x' + c.cantidad : '') + ' (' + ptPts(c.puntos) + ' pts)'));
  if (m.motivo) partes.push(m.motivo);
  if (m.por) partes.push('por ' + m.por);
  return partes.join(' · ');
}

async function ptAbrirCliente(uid) {
  _ptClienteUid = uid;
  const c = _ptClientes[uid] || {};
  const s = _ptSaldos.find(x => x.uid === uid) || { saldo: 0 };
  document.getElementById('ptCliNombre').textContent = ptNombreCliente(uid);
  document.getElementById('ptCliMail').textContent = [c.email, c.telefono].filter(Boolean).join(' · ');
  const v = ptVence(s);
  document.getElementById('ptCliSaldo').innerHTML = '<div class="pt-tiles" style="margin:0">' +
    '<div class="pt-tile"><div class="pt-tile-tit">Saldo</div><strong>' + ptPts(s.saldo) + '</strong><div class="pt-tile-sub">' + ptPesos((s.saldo || 0) * _ptCfg.valorPunto) + '</div></div>' +
    '<div class="pt-tile"><div class="pt-tile-tit">Por compras</div><strong style="color:#67c23a">' + ptPts(ptDesglose(s).compras) + '</strong></div>' +
    '<div class="pt-tile"><div class="pt-tile-tit">Regalados</div><strong>' + ptPts(ptDesglose(s).regalos) + '</strong></div>' +
    '<div class="pt-tile"><div class="pt-tile-tit">Usó</div><strong>' + ptPts(s.usadoTotal) + '</strong></div>' +
    '<div class="pt-tile"><div class="pt-tile-tit">Vence</div><strong style="font-size:1rem">' + (v ? v.toLocaleDateString('es-AR') : '-') + '</strong></div></div>';
  document.getElementById('ptAjPuntos').value = '';
  document.getElementById('ptAjMotivo').value = '';
  const lista = document.getElementById('ptCliMovs');
  lista.innerHTML = '<p class="pt-vacio">Cargando movimientos...</p>';
  document.getElementById('ptClienteModal').classList.add('show');
  try {
    const snap = await db.collection('puntos').doc(uid).collection('movs').orderBy('fecha', 'desc').limit(100).get();
    if (_ptClienteUid !== uid) return;
    lista.innerHTML = snap.empty ? '<p class="pt-vacio">Sin movimientos.</p>' : snap.docs.map(d => {
      const m = d.data();
      const t = PT_TIPOS[m.tipo] || ['bi-dot', m.tipo || '-'];
      const pts = Number(m.puntos) || 0;
      const anulado = m.tipo === 'gano' && pts === 0;
      return '<div class="pt-mov"><i class="bi ' + t[0] + '"></i><div class="pt-mov-txt"><b>' + t[1] + (anulado ? ' (anulado)' : '') + '</b><small>' + ptFecha(m.fecha) + ' · ' + esc(ptDetalleMov(m)) + '</small></div>' +
        '<span class="pt-mov-pts ' + (m.tipo === 'gano' ? (anulado ? '' : 'mas') : (pts >= 0 ? 'mas' : 'menos')) + '">' + (m.tipo === 'gano' ? (anulado ? '0' : '+' + ptPts(pts)) : (pts > 0 ? '+' : '') + ptPts(pts)) + '</span></div>';
    }).join('');
  } catch (e) {
    lista.innerHTML = '<p class="pt-vacio">No se pudieron cargar: ' + esc(e.message) + '</p>';
  }
}
function ptCerrarCliente() { document.getElementById('ptClienteModal').classList.remove('show'); _ptClienteUid = null; }

async function ptAjustar(signo) {
  const uid = _ptClienteUid;
  if (!uid) return;
  const n = Math.abs(parseInt(document.getElementById('ptAjPuntos').value, 10) || 0) * (signo < 0 ? -1 : 1);
  const motivo = (document.getElementById('ptAjMotivo').value || '').trim().slice(0, 200);
  if (!n) { showAdminToast('Poné cuántos puntos', 'error'); return; }
  if (!motivo) { showAdminToast('Escribí el motivo: queda en los movimientos del cliente', 'error'); document.getElementById('ptAjMotivo').focus(); return; }
  const nombre = ptNombreCliente(uid);
  if (!await pedirConfirmacion((n > 0 ? 'Sumarle ' : 'Restarle ') + ptPts(Math.abs(n)) + ' puntos a ' + nombre + '?', { titulo: 'Ajuste de puntos', peligro: n < 0 })) return;
  const por = (auth.currentUser && auth.currentUser.email) || '-';
  try {
    const ref = db.collection('puntos').doc(uid);
    await db.runTransaction(async t => {
      const s = await t.get(ref);
      const d = s.exists ? s.data() : {};
      const upd = { saldo: (Number(d.saldo) || 0) + n, ajustadoTotal: firebase.firestore.FieldValue.increment(n), actualizadoEn: firebase.firestore.FieldValue.serverTimestamp() };
      /* Sin compras todavia, el regalo arranca la cuenta del vencimiento */
      if (!d.ultimaCompra) upd.ultimaCompra = firebase.firestore.FieldValue.serverTimestamp();
      t.set(ref, upd, { merge: true });
      t.set(ref.collection('movs').doc(), { tipo: 'ajuste', puntos: n, motivo, por, fecha: firebase.firestore.FieldValue.serverTimestamp() });
    });
    if (typeof logAction === 'function') logAction('editar', 'Puntos de ' + nombre + ': ' + (n > 0 ? '+' : '') + n, motivo);
    showAdminToast('Puntos ajustados', 'success');
    const s = await db.collection('puntos').doc(uid).get();
    const antes = _ptSaldos.find(x => x.uid === uid);
    _ptSaldos = _ptSaldos.filter(x => x.uid !== uid).concat(s.exists ? [Object.assign({ uid, bono: antes ? antes.bono : 0 }, s.data())] : []);
    ptRenderClientes();
    ptRenderResumen();
    ptAbrirCliente(uid);
  } catch (e) { showAdminToast('No se pudo ajustar: ' + e.message, 'error'); }
}

/* Descuento por puntos que tiene que respetar el panel al editar el pedido o pasarlo a venta.
   Mientras procesarPuntosPedido todavia no corrio (unos segundos despues de confirmar) el pedido
   no tiene puntosEstado: se respeta igual, porque si no, guardar el pedido en ese momento le
   subia el total al cliente. Rechazado, con error o devuelto: no hay descuento. */
function ptDescuentoDePedido(p) {
  if (!p) return null;
  const est = p.puntosEstado;
  if (est && est !== 'aplicado') return null;
  const d = Number(p.puntosDescuento) || 0;
  return d > 0 ? { usar: Number(p.puntosUsar) || 0, descuento: d } : null;
}

/* Renglon "Puntos" en el modal de venta, como el del cupon */
function _pintarPuntosVenta() {
  const old = document.getElementById('ventaPuntosRow');
  if (old) old.remove();
  const pv = window._pedidoPuntosVenta;
  if (!pv || !(Number(pv.descuento) > 0)) return;
  const totalRow = document.querySelector('#ventaModal .venta-total-row');
  if (!totalRow) return;
  const row = document.createElement('div');
  row.id = 'ventaPuntosRow';
  row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:4px 0;color:#a78bfa;font-size:0.85rem;border-top:1px solid var(--border);margin-top:4px';
  row.innerHTML = '<span><i class="bi bi-stars"></i> Puntos' + (pv.usar ? ' (' + ptPts(pv.usar) + ')' : '') + '</span><span style="font-weight:700">-' + ptPesos(pv.descuento) + '</span>';
  totalRow.parentNode.insertBefore(row, totalRow);
}

/* Regalo de bienvenida a los que YA tenian cuenta (pedido de Joaco, 30/11). Las cuentas nuevas lo
   reciben solas (bonoBienvenidaAlta en functions/puntos.js). Mismo id de movimiento
   (bono_bienvenida) que la funcion: si alguien ya lo tiene, se saltea. */
async function ptDarBonoATodos() {
  const pts = _ptCfg && _ptCfg.bonoBienvenida;
  if (!pts) return;
  const uids = Object.keys(_ptClientes);
  if (!uids.length) { showAdminToast('No hay clientes con cuenta', 'info'); return; }
  if (!await pedirConfirmacion('Se le suman ' + ptPts(pts) + ' puntos de regalo a cada uno de los ' + uids.length + ' clientes con cuenta (' + ptPesos(pts * _ptCfg.valorPunto) + ' de descuento cada uno). Al que ya lo recibió no se le vuelve a dar. ¿Seguimos?', { titulo: 'Regalo de bienvenida' })) return;
  const btn = document.getElementById('ptBonoTodos');
  const txt = document.getElementById('ptBonoTodosTxt');
  btn.disabled = true;
  let dados = 0, ya = 0, errores = 0;
  for (let i = 0; i < uids.length; i++) {
    txt.textContent = 'Regalando... ' + (i + 1) + ' de ' + uids.length;
    const ref = db.collection('puntos').doc(uids[i]);
    const movRef = ref.collection('movs').doc('bono_bienvenida');
    try {
      const dio = await db.runTransaction(async t => {
        const m = await t.get(movRef);
        if (m.exists) return false;
        const s = await t.get(ref);
        const upd = { saldo: firebase.firestore.FieldValue.increment(pts), ganadoTotal: firebase.firestore.FieldValue.increment(pts), actualizadoEn: firebase.firestore.FieldValue.serverTimestamp() };
        if (!s.exists || !s.data().ultimaCompra) upd.ultimaCompra = firebase.firestore.FieldValue.serverTimestamp();
        t.set(ref, upd, { merge: true });
        t.set(movRef, { tipo: 'ajuste', bono: true, puntos: pts, motivo: 'Regalo de bienvenida', por: (auth.currentUser && auth.currentUser.email) || '-', fecha: firebase.firestore.FieldValue.serverTimestamp() });
        return true;
      });
      if (dio) dados++; else ya++;
    } catch (e) { errores++; console.warn('bono', uids[i], e.message); }
  }
  if (typeof logAction === 'function') logAction('editar', 'Regalo de bienvenida de ' + pts + ' puntos', dados + ' clientes nuevos, ' + ya + ' ya lo tenían' + (errores ? ', ' + errores + ' con error' : ''));
  showAdminToast('Listo: ' + dados + ' recibieron el regalo' + (ya ? ', ' + ya + ' ya lo tenían' : '') + (errores ? '. ' + errores + ' fallaron: volvé a tocar el botón' : ''), errores ? 'error' : 'success');
  btn.disabled = false;
  await loadPuntos();
}

/* Para los pedidos y las ventas: qué usó de puntos y si hay algo para revisar */
function ptResumenPedidoHtml(p) {
  if (!p) return '';
  const canjes = (p.items || []).filter(i => i && i.canje === true);
  const usar = Number(p.puntosUsar) || 0;
  if (!usar && !canjes.length && !p.puntosEstado) return '';
  const est = p.puntosEstado || 'pendiente';
  const color = { aplicado: '#67c23a', rechazado: 'var(--danger)', error: 'var(--danger)', devuelto: 'var(--text-dim)', pendiente: 'var(--warning)' }[est] || 'var(--text-dim)';
  const txtEst = { aplicado: 'descontados del saldo', rechazado: 'NO se aplicaron', error: 'error al procesar', devuelto: 'devueltos al cliente', pendiente: 'procesando...' }[est] || est;
  return '<div class="pt-ped" style="border-color:' + color + '"><i class="bi bi-stars"></i> <b>Puntos</b>: ' +
    (usar ? ptPts(usar) + ' pts = -' + ptPesos(p.puntosDescuento) : '') +
    (canjes.length ? (usar ? ' · ' : '') + 'canje: ' + canjes.map(i => esc(i.nombre) + (i.cantidad > 1 ? ' x' + i.cantidad : '')).join(', ') : '') +
    ' <span style="color:' + color + ';font-weight:700">(' + txtEst + ')</span>' +
    (p.puntosMotivo && (est === 'rechazado' || est === 'error') ? '<div class="pt-ped-motivo">' + esc(p.puntosMotivo) + ' Cobrale el total sin el descuento' + (canjes.length ? ' y el producto canjeado' : '') + ', o ajustá los puntos a mano en Puntos → Clientes.</div>' : '') +
    '</div>';
}

/* La ficha numérica de la tienda no identifica una cuenta de puntos. */
function ptClientePedido(p) {
  return p.clienteAuthUid ? 'auth:' + p.clienteAuthUid : (p.clienteId || '');
}
function ptTieneUso(p) {
  return Number(p.puntosUsar)>0 || Number(p.puntosDescuento)>0 ||
    (p.items||[]).some(i=>i.canje===true);
}
function ptValidarConversion(p) {
  if(!p)throw Error('El pedido ya no existe.');
  if(p.ventaId)throw Error('El pedido ya se convirtió en venta.');
  if(!ptTieneUso(p))return;
  if(!p.puntosEstado||p.puntosEstado==='pendiente')throw Error('Todavía se están procesando los puntos. Volvé a intentar en unos segundos.');
  if(p.puntosEstado==='error')throw Error('Falló la validación de puntos. Revisá el pedido antes de cobrar.');
  if(!['aplicado','rechazado','devuelto'].includes(p.puntosEstado))throw Error('Revisá el estado de los puntos antes de cobrar.');
  if(p.puntosEstado!=='aplicado'&&(p.items||[]).some(i=>i.canje===true&&!allProducts.some(pr=>pr.id===i.id&&pr.precio>0)))
    throw Error('Hay un canje sin aplicar y sin precio de catálogo. Revisá el pedido antes de cobrar.');
}
// No reenviar la identidad de una cuenta desde un formulario con el selector oculto.
function ptDatosEdicion(p,data) {
  if(!p)throw Error('Actualizá la lista antes de editar este pedido.');
  delete data.origen;
  if(p.clienteAuthUid&&p.origen==='web'){
    for(const k of ['cliente','clienteId','clienteAuthUid','clienteEmail','telefono'])delete data[k];
  }
  if(p.clienteAuthUid&&data.clienteAuthUid===p.clienteAuthUid){
    delete data.clienteId;
    delete data.clienteEmail;
    delete data.telefono;
  }
  if(ptTieneUso(p)&&'clienteAuthUid' in data&&data.clienteAuthUid!==p.clienteAuthUid)
    throw Error('No se puede cambiar la cuenta de un pedido con puntos.');
  return data;
}
async function ptCrearVenta(venta,pedido,descontado) {
  const nueva=db.collection('ventas').doc();
  if(!venta.pedidoId){await nueva.set(venta);return;}
  const ref=db.collection('pedidos').doc(venta.pedidoId);
  const estado=await db.runTransaction(async tx=>{
    const actual=(await tx.get(ref)).data();
    ptValidarConversion(actual);
    if(!pedido||!!actual.stockDescontado!==descontado||actual.puntosEstado!==pedido.puntosEstado||
       actual.clienteAuthUid!==pedido.clienteAuthUid||actual.clienteId!==pedido.clienteId||
       (actual.clienteAuthUid&&actual.clienteAuthUid!==venta.clienteAuthUid))
      throw Error('Cambió el pedido. Volvé a abrirlo para confirmar la venta.');
    const estado=actual.estado==='entregado'?'entregado':'confirmado';
    tx.set(nueva,venta);
    tx.update(ref,{estado,ventaId:nueva.id,stockDescontado:false,confirmedAt:firebase.firestore.FieldValue.serverTimestamp()});
    return estado;
  });
  Object.assign(pedido,{estado,ventaId:nueva.id,stockDescontado:false});
}
