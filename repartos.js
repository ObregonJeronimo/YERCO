/* YERCO Repartos (repartos.html): los pedidos web con envio que faltan entregar, en un mapa,
   con la mejor ruta para el viaje y un boton que abre Google Maps con las paradas en orden.

   - Solo para admins (misma lista que el panel: el dueño o admins/{mail}).
   - Pedidos: estado "pendiente" o "confirmado" y tipoEntrega "envio", en tiempo real.
   - Ubicacion de cada pedido: OpenStreetMap (Nominatim), con la misma busqueda que
     api/envio.js. Se guarda en el pedido (`geo`) para buscarla una sola vez; si la direccion
     cambia, se vuelve a buscar. Si no aparece, se ubica a mano tocando el mapa.
   - Punto de partida: el GPS del telefono en ese momento. NUNCA se guarda: la casa de Joaco
     es privada (ver api/envio.js). Sin GPS se sale desde el local.
   - Ruta: tiempos de manejo reales de OSRM (servidor publico de OpenStreetMap) y se prueban
     todos los ordenes posibles (hasta 8 paradas; con mas, vecino mas cercano + 2-opt). Si
     OSRM no responde, se estima en linea recta y se avisa.
   - La navegacion la hace Google Maps (link sin clave de API): origen = ubicacion actual.
   - Mensajes de WhatsApp ya escritos por cliente; las plantillas viven en config/repartos. */

const RP_LOCAL = { lat: -31.2923064, lng: -64.2974642 };   /* Tablada 16, publico */
const RP_VIEWBOX = '-64.45,-31.12,-64.10,-31.45';
const RP_LOCALIDADES = /allende|mendiolaza|unquillo|sald[aá]n|arg[uü]ello|c[oó]rdoba|r[ií]o ceballos|villa rivera|la calera|cerro norte|el talar|valle escondido|lomas de la carolina/i;
const RP_MIN_POR_PARADA = 3;          /* minutos que se pierden en cada entrega */
const RP_MAX_GMAPS = 4;               /* paradas por link de Google Maps (3 intermedias + destino en celular) */
const RP_MAIL_DUENIO = ((typeof NEGOCIO !== 'undefined' && NEGOCIO.mailDuenio) || 'jeroobregon03@gmail.com').toLowerCase();

const RP_MENSAJES_DEFECTO = [
  { titulo: 'Ya salí', texto: 'Hola {nombre}! Soy Joaco de YERCO. Ya salí con tu pedido #{numero}, llego más o menos a las {hora}.' },
  { titulo: 'Estoy llegando', texto: 'Hola {nombre}, estoy llegando con tu pedido de YERCO, en unos 5 minutos estoy ahí.' },
  { titulo: 'Estoy en la puerta', texto: 'Hola {nombre}, estoy en la puerta con tu pedido de YERCO.' },
  { titulo: 'No te encuentro', texto: 'Hola {nombre}, estoy en {direccion} con tu pedido de YERCO y no me atiende nadie. ¿Me avisás si estás?' },
  { titulo: 'Me demoro', texto: 'Hola {nombre}, te aviso que me estoy demorando un poco con tu pedido de YERCO. Llego en un rato, perdón.' },
  { titulo: 'Gracias', texto: 'Gracias por tu compra, {nombre}! Cualquier cosa nos escribís. Que lo disfrutes.' },
];

let rpAuth = null;
let rpPedidos = [];                  /* pedidos con envio sin entregar */
let rpSel = new Set();               /* ids elegidos para este viaje */
let rpRuta = null;                   /* {orden:[ids], llegadas:{id:Date}, km, min, aproximada, geometria} */
let rpVolver = false;
let rpYo = null;                     /* {lat,lng} del GPS, solo en memoria */
let rpMensajes = RP_MENSAJES_DEFECTO;
let rpMapa = null, rpCapa = null, rpLinea = null, rpMarcaYo = null;
let rpUbicandoId = null;             /* pedido que se esta ubicando a mano */
let rpVistaActual = 'elegir';
let rpDesuscribir = null;
const rpBuscando = new Set();

/* ------------------------------------------------------------------ utilidades */
const $ = id => document.getElementById(id);
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
const pesos = n => '$' + Math.round(Number(n) || 0).toLocaleString('es-AR');
const hora = d => d ? d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
const nro = n => '#' + String(n || '').padStart(4, '0');
let _toastT = null;
function toast(txt, err, ms) {
  const t = $('toast');
  t.innerHTML = txt;
  t.className = err ? 'err' : '';
  clearTimeout(_toastT);
  _toastT = setTimeout(() => t.classList.add('oculto'), ms || 3500);
}
function guardarLocal(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } }
function leerLocal(k, def) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
function distKm(a, b) {
  const R = 6371, rad = x => x * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
async function fetchJson(url, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms || 8000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'Accept-Language': 'es' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

/* Telefono argentino para wa.me: 549 + area + numero, sin 0 ni 15. */
function rpTelWa(tel) {
  let d = String(tel || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('549')) return d.length >= 12 ? d : '';
  if (d.startsWith('54')) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  if (d.length === 12) {
    /* area (2 a 4 cifras) + 15 + numero: se saca el 15 */
    for (const a of [4, 3, 2]) if (d.substr(a, 2) === '15') { d = d.slice(0, a) + d.slice(a + 2); break; }
  }
  return d.length === 10 ? '549' + d : '';
}
function rpTelLlamar(tel) { const w = rpTelWa(tel); return w ? '+54' + w.slice(3) : String(tel || '').replace(/[^\d+]/g, ''); }

/* ------------------------------------------------------------------ login */
async function rpEsAdmin(mail) {
  mail = (mail || '').trim().toLowerCase();
  if (!mail) return false;
  if (mail === RP_MAIL_DUENIO) return true;
  let ultimo = null;
  for (let i = 0; i < 4; i++) {
    try { return (await db.collection('admins').doc(mail).get()).exists; }
    catch (e) { ultimo = e; await new Promise(r => setTimeout(r, 400 * (i + 1))); }
  }
  throw ultimo || new Error('No se pudo verificar el acceso');
}

async function rpLogin() {
  const p = new firebase.auth.GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  /* Instalada como app (o dentro del APK) el popup suele no abrir: se va por redireccion */
  const instalada = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  try {
    if (instalada) await rpAuth.signInWithRedirect(p);
    else await rpAuth.signInWithPopup(p);
  } catch (e) {
    if (/popup/i.test(e.code || '')) { try { await rpAuth.signInWithRedirect(p); return; } catch (e2) { e = e2; } }
    rpErrorLogin('No se pudo entrar: ' + (e.message || e.code));
  }
}
function rpErrorLogin(txt) { const el = $('loginError'); el.textContent = txt; el.classList.remove('oculto'); }
function rpSalir() { if (rpDesuscribir) rpDesuscribir(); rpAuth.signOut(); }

function rpIniciar() {
  rpAuth = firebase.auth();
  rpAuth.getRedirectResult().catch(e => rpErrorLogin('No se pudo entrar: ' + (e.message || e.code)));
  rpAuth.onAuthStateChanged(async u => {
    if (!u) { $('app').classList.add('oculto'); $('login').classList.remove('oculto'); return; }
    try { await u.getIdToken(true); } catch (e) { /* no es fatal */ }
    let ok;
    try { ok = await rpEsAdmin(u.email); }
    catch (e) { rpErrorLogin('No pudimos verificar tu acceso (puede ser la conexión). Recargá la página.'); $('login').classList.remove('oculto'); return; }
    if (!ok) { await rpAuth.signOut(); rpErrorLogin('Tu cuenta no tiene permisos para acceder.'); return; }
    $('login').classList.add('oculto');
    $('app').classList.remove('oculto');
    rpArrancarApp();
  });
}

/* ------------------------------------------------------------------ arranque */
function rpArrancarApp() {
  rpSel = new Set(leerLocal('rp-sel', []));
  rpVolver = !!leerLocal('rp-volver', false);
  if (!rpMapa) {
    rpMapa = L.map('mapa', { zoomControl: false, attributionControl: true }).setView([RP_LOCAL.lat, RP_LOCAL.lng], 14);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(rpMapa);
    L.control.zoom({ position: 'topright' }).addTo(rpMapa);
    rpCapa = L.layerGroup().addTo(rpMapa);
    rpMapa.on('click', rpClickMapa);
  }
  rpSeguirGps();
  db.collection('config').doc('repartos').get().then(s => {
    const m = s.exists && Array.isArray(s.data().mensajes) ? s.data().mensajes.filter(x => x && x.titulo && x.texto) : null;
    if (m && m.length) rpMensajes = m;
  }).catch(() => {});
  if (rpDesuscribir) rpDesuscribir();
  rpDesuscribir = db.collection('pedidos').where('estado', 'in', ['pendiente', 'confirmado']).onSnapshot(snap => {
    rpPedidos = snap.docs.map(d => Object.assign({ id: d.id }, d.data()))
      .filter(p => p.tipoEntrega === 'envio')
      .sort((a, b) => (a.numero || 0) - (b.numero || 0));
    const ids = new Set(rpPedidos.map(p => p.id));
    rpSel.forEach(id => { if (!ids.has(id)) rpSel.delete(id); });
    if (rpRuta) {
      const antes = rpRuta.orden.join(',');
      rpRuta.orden = rpRuta.orden.filter(id => ids.has(id));
      if (!rpRuta.orden.length) rpRuta = null;
      else if (rpRuta.orden.join(',') !== antes) setTimeout(() => rpRecalcularHoras(true), 0);
    }
    rpRender();
    rpGeocodificarFaltantes();
  }, e => toast('No se pudieron leer los pedidos: ' + esc(e.message), true, 6000));
}

function rpSeguirGps() {
  if (!navigator.geolocation) return;
  navigator.geolocation.watchPosition(pos => {
    rpYo = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    if (!rpMarcaYo) rpMarcaYo = L.marker([rpYo.lat, rpYo.lng], { icon: L.divIcon({ className: '', html: '<div class="yo"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), zIndexOffset: 1000 }).addTo(rpMapa);
    else rpMarcaYo.setLatLng([rpYo.lat, rpYo.lng]);
    if (rpRuta && _rpRecalc.desde && distKm(_rpRecalc.desde, rpYo) > 0.15) rpRecalcularHoras(false);
  }, () => { /* sin permiso: se usa el local */ }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 20000 });
}
function rpPosicionAhora() {
  return new Promise(res => {
    if (!navigator.geolocation) return res(rpYo);
    navigator.geolocation.getCurrentPosition(
      pos => { rpYo = { lat: pos.coords.latitude, lng: pos.coords.longitude }; res(rpYo); },
      () => res(rpYo), { enableHighAccuracy: true, maximumAge: 60000, timeout: 10000 });
  });
}

/* ------------------------------------------------------------------ ubicar direcciones */
let _colaNom = Promise.resolve(), _ultNom = 0;
function enColaNom(fn) {
  const p = _colaNom.then(async () => {
    const espera = _ultNom + 1100 - Date.now();
    if (espera > 0) await new Promise(r => setTimeout(r, espera));
    try { return await fn(); } finally { _ultNom = Date.now(); }
  });
  _colaNom = p.catch(() => {});
  return p;
}
async function rpNominatim(q) {
  const j = await fetchJson('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=ar&bounded=1&viewbox=' + RP_VIEWBOX + '&q=' + encodeURIComponent(q), 6000);
  return j && j[0] ? { lat: Number(j[0].lat), lng: Number(j[0].lon) } : null;
}
async function rpUbicarDireccion(dir) {
  const intentos = RP_LOCALIDADES.test(dir) ? [dir + ', Córdoba'] : [dir + ', Villa Allende, Córdoba', dir + ', Mendiolaza, Córdoba'];
  for (const q of intentos) { const r = await enColaNom(() => rpNominatim(q)); if (r) return r; }
  return null;
}
function rpGeoVigente(p) { return p.geo && p.geo.lat && p.geo.dir === (p.direccion || ''); }

async function rpGeocodificarFaltantes() {
  for (const p of rpPedidos) {
    if (rpGeoVigente(p) || !p.direccion || rpBuscando.has(p.id) || (p.geoNoEncontrada === p.direccion)) continue;
    rpBuscando.add(p.id);
    rpRender();
    try {
      const r = await rpUbicarDireccion(p.direccion);
      if (r) await db.collection('pedidos').doc(p.id).update({ geo: { lat: r.lat, lng: r.lng, dir: p.direccion, fuente: 'mapa' } });
      else await db.collection('pedidos').doc(p.id).update({ geoNoEncontrada: p.direccion });
    } catch (e) {
      console.warn('ubicar', p.id, e.message);
    } finally {
      rpBuscando.delete(p.id);
      rpRender();
    }
  }
}

function rpUbicarAMano(id) {
  const p = rpPedidos.find(x => x.id === id);
  if (!p) return;
  rpUbicandoId = id;
  rpMapa.getContainer().style.cursor = 'crosshair';
  $('mapa').scrollIntoView({ behavior: 'smooth' });
  toast('Tocá el mapa donde queda ' + esc(p.direccion || 'la entrega') + ' (' + esc(p.cliente || '') + ')', false, 8000);
}
async function rpClickMapa(e) {
  if (!rpUbicandoId) return;
  const id = rpUbicandoId;
  rpUbicandoId = null;
  rpMapa.getContainer().style.cursor = '';
  const p = rpPedidos.find(x => x.id === id);
  if (!p) return;
  try {
    await db.collection('pedidos').doc(id).update({ geo: { lat: e.latlng.lat, lng: e.latlng.lng, dir: p.direccion || '', fuente: 'manual' } });
    rpRuta = null;
    toast('Ubicación guardada');
  } catch (err) { toast('No se pudo guardar: ' + esc(err.message), true); }
}

/* ------------------------------------------------------------------ ruta */
async function rpMatriz(puntos) {
  /* Tiempos (s) y distancias (m) de manejo entre todos los puntos. */
  try {
    const coords = puntos.map(p => p.lng.toFixed(6) + ',' + p.lat.toFixed(6)).join(';');
    const j = await fetchJson('https://router.project-osrm.org/table/v1/driving/' + coords + '?annotations=duration,distance', 9000);
    if (j.code === 'Ok' && j.durations) return { dur: j.durations, dist: j.distances, aproximada: false };
  } catch (e) { console.warn('OSRM table', e.message); }
  /* En linea recta: x1,35 por las calles y 25 km/h de promedio en el pueblo */
  const dist = puntos.map(a => puntos.map(b => distKm(a, b) * 1350));
  return { dur: dist.map(f => f.map(m => m / (25000 / 3600))), dist, aproximada: true };
}

function rpMejorOrden(dur, n, volver) {
  /* 0 = salida; 1..n = paradas. Devuelve el orden de las paradas con menor tiempo total. */
  const costo = orden => {
    let t = 0, prev = 0;
    for (const i of orden) { t += dur[prev][i]; prev = i; }
    return volver ? t + dur[prev][0] : t;
  };
  const paradas = Array.from({ length: n }, (_, i) => i + 1);
  if (n <= 8) {
    let mejor = null, mejorC = Infinity;
    const permutar = (resto, armado) => {
      if (!resto.length) { const c = costo(armado); if (c < mejorC) { mejorC = c; mejor = armado.slice(); } return; }
      for (let k = 0; k < resto.length; k++) {
        armado.push(resto[k]);
        permutar(resto.slice(0, k).concat(resto.slice(k + 1)), armado);
        armado.pop();
      }
    };
    permutar(paradas, []);
    return mejor;
  }
  /* Muchas paradas: vecino mas cercano y despues 2-opt */
  let orden = [], quedan = new Set(paradas), prev = 0;
  while (quedan.size) {
    let mejor = null;
    quedan.forEach(i => { if (mejor === null || dur[prev][i] < dur[prev][mejor]) mejor = i; });
    orden.push(mejor); quedan.delete(mejor); prev = mejor;
  }
  let mejoro = true;
  while (mejoro) {
    mejoro = false;
    for (let i = 0; i < orden.length - 1; i++) for (let k = i + 1; k < orden.length; k++) {
      const prueba = orden.slice(0, i).concat(orden.slice(i, k + 1).reverse(), orden.slice(k + 1));
      if (costo(prueba) < costo(orden) - 1) { orden = prueba; mejoro = true; }
    }
  }
  return orden;
}

async function rpArmarRuta() {
  const elegidos = rpPedidos.filter(p => rpSel.has(p.id));
  if (!elegidos.length) { toast('Elegí al menos un pedido', true); return; }
  const sinUbicar = elegidos.filter(p => !rpGeoVigente(p));
  if (sinUbicar.length) {
    toast('Falta ubicar en el mapa: ' + sinUbicar.map(p => esc(p.cliente || nro(p.numero))).join(', ') + '. Tocá "Ubicar a mano" en su tarjeta.', true, 7000);
    return;
  }
  rpBarra('<button class="btn pri" disabled><i class="bi bi-arrow-repeat"></i> Calculando la mejor ruta...</button>');
  const yo = await rpPosicionAhora();
  const salida = yo || RP_LOCAL;
  const puntos = [salida].concat(elegidos.map(p => ({ lat: p.geo.lat, lng: p.geo.lng })));
  const m = await rpMatriz(puntos);
  const orden = rpMejorOrden(m.dur, elegidos.length, rpVolver);
  /* Recorrido por calles para dibujarlo (si OSRM anda) */
  const secuencia = [0].concat(orden, rpVolver ? [0] : []);
  let geometria = null, tramos = null;
  if (!m.aproximada) {
    try {
      const coords = secuencia.map(i => puntos[i].lng.toFixed(6) + ',' + puntos[i].lat.toFixed(6)).join(';');
      const j = await fetchJson('https://router.project-osrm.org/route/v1/driving/' + coords + '?overview=full&geometries=geojson', 9000);
      if (j.code === 'Ok') { geometria = j.routes[0].geometry.coordinates.map(c => [c[1], c[0]]); tramos = j.routes[0].legs.map(l => ({ s: l.duration, m: l.distance })); }
    } catch (e) { console.warn('OSRM route', e.message); }
  }
  if (!tramos) tramos = secuencia.slice(1).map((b, k) => ({ s: m.dur[secuencia[k]][b], m: m.dist[secuencia[k]][b] }));
  const llegadas = {};
  let t = Date.now(), metros = 0;
  orden.forEach((i, k) => {
    t += tramos[k].s * 1000;
    metros += tramos[k].m;
    llegadas[elegidos[i - 1].id] = new Date(t);
    t += RP_MIN_POR_PARADA * 60000;
  });
  if (rpVolver) metros += tramos[tramos.length - 1].m;
  rpRuta = {
    orden: orden.map(i => elegidos[i - 1].id), llegadas, km: metros / 1000,
    min: Math.round((t - Date.now()) / 60000), aproximada: m.aproximada, sinGps: !yo,
    geometria: geometria || secuencia.map(i => [puntos[i].lat, puntos[i].lng]),
    encuadrar: true, actualizada: new Date(), manual: false,
  };
  _rpRecalc.en = Date.now();
  _rpRecalc.desde = yo ? { lat: yo.lat, lng: yo.lng } : null;
  rpVista('ruta');
}

/* Horas de llegada siempre al dia: desde donde esta el telefono AHORA hasta las paradas que
   quedan, en el MISMO orden (no se reordena sola: eso lo decide quien maneja con "Armar ruta"
   o arrastrando las paradas).
   Se recalcula al entregar, cada 1 minuto con la ruta en pantalla y cuando el telefono se movio
   mas de 150 m, como mucho una vez cada 20 s. */
let _rpRecalc = { en: 0, desde: null, corriendo: false, pendiente: false };
async function rpRecalcularHoras(forzar) {
  if (!rpRuta || !rpRuta.orden.length) return;
  if (_rpRecalc.corriendo) { _rpRecalc.pendiente = true; return; }
  if (!forzar && Date.now() - _rpRecalc.en < 20000) return;
  const paradas = rpRuta.orden.map(id => rpPedidos.find(p => p.id === id)).filter(p => p && rpGeoVigente(p));
  if (!paradas.length) return;
  _rpRecalc.corriendo = true;
  const ruta = rpRuta;
  try {
    const salida = rpYo || RP_LOCAL;
    const puntos = [salida].concat(paradas.map(p => ({ lat: p.geo.lat, lng: p.geo.lng })));
    if (rpVolver) puntos.push(salida);
    let tramos = null, geometria = null;
    try {
      const coords = puntos.map(x => x.lng.toFixed(6) + ',' + x.lat.toFixed(6)).join(';');
      const j = await fetchJson('https://router.project-osrm.org/route/v1/driving/' + coords + '?overview=full&geometries=geojson', 9000);
      if (j.code === 'Ok') { tramos = j.routes[0].legs.map(l => ({ s: l.duration, m: l.distance })); geometria = j.routes[0].geometry.coordinates.map(c => [c[1], c[0]]); }
    } catch (e) { console.warn('OSRM recalculo', e.message); }
    if (!tramos) tramos = puntos.slice(1).map((b, k) => { const m = distKm(puntos[k], b) * 1350; return { s: m / (25000 / 3600), m }; });
    if (ruta !== rpRuta) return;               /* se armo otra ruta mientras tanto */
    let t = Date.now(), metros = 0;
    paradas.forEach((p, k) => {
      t += tramos[k].s * 1000;
      metros += tramos[k].m;
      ruta.llegadas[p.id] = new Date(t);
      t += RP_MIN_POR_PARADA * 60000;
    });
    if (rpVolver && tramos[paradas.length]) { t += tramos[paradas.length].s * 1000; metros += tramos[paradas.length].m; }
    ruta.km = metros / 1000;
    ruta.min = Math.round((t - Date.now()) / 60000);
    ruta.sinGps = !rpYo;
    if (geometria) { ruta.geometria = geometria; ruta.aproximada = false; }
    ruta.actualizada = new Date();
    _rpRecalc.en = Date.now();
    _rpRecalc.desde = rpYo ? { lat: rpYo.lat, lng: rpYo.lng } : null;
    rpRender();
  } finally {
    _rpRecalc.corriendo = false;
    if (_rpRecalc.pendiente) { _rpRecalc.pendiente = false; setTimeout(() => rpRecalcularHoras(true), 500); }
  }
}
setInterval(() => { if (rpRuta && rpVistaActual === 'ruta' && !document.hidden) rpRecalcularHoras(false); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && rpRuta) rpRecalcularHoras(true); });

/* ===== Cambiar el orden a mano =====
   Se arrastra desde la manija (no desde toda la tarjeta: asi se puede seguir scrolleando y
   tocando los botones). Pointer events: igual con dedo y con mouse. Al soltar, el orden nuevo
   queda fijo (no se reordena solo) y se recalculan horas, km y el recorrido en el mapa. */
let _rpArr = null;
function rpArrastreInicio(e) {
  if (_rpArr || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const card = e.currentTarget.closest('.parada');
  const lista = card && card.parentElement;
  if (!card || !lista) return;
  e.preventDefault();
  const scroller = $('panel');
  const r = card.getBoundingClientRect();
  _rpArr = { card, lista, scroller, id: e.pointerId, offY: e.clientY - r.top, y: e.clientY, antes: rpOrdenDom(lista).join(','), raf: 0, pendiente: false };
  /* Hueco del mismo alto donde va a caer, y la tarjeta flotando bajo el dedo */
  const hueco = document.createElement('div');
  hueco.className = 'parada-hueco';
  hueco.style.height = r.height + 'px';
  lista.insertBefore(hueco, card);
  _rpArr.hueco = hueco;
  card.classList.add('arrastrando');
  card.style.width = r.width + 'px';
  card.style.left = r.left + 'px';
  card.style.top = r.top + 'px';
  document.body.appendChild(card);
  if (navigator.vibrate) try { navigator.vibrate(15); } catch (_) {}
  document.addEventListener('pointermove', rpArrastreMover, { passive: false });
  document.addEventListener('pointerup', rpArrastreFin);
  document.addEventListener('pointercancel', rpArrastreFin);
  _rpArr.raf = setInterval(rpArrastreAutoScroll, 16);
}
function rpOrdenDom(lista) { return [...lista.querySelectorAll('.parada')].map(el => el.dataset.id); }
function rpArrastreMover(e) {
  const a = _rpArr;
  if (!a || e.pointerId !== a.id) return;
  e.preventDefault();
  a.y = e.clientY;
  a.card.style.top = (e.clientY - a.offY) + 'px';
  rpArrastreUbicarHueco();
}
function rpArrastreUbicarHueco() {
  const a = _rpArr;
  const centro = a.y - a.offY + a.card.offsetHeight / 2;
  const otras = [...a.lista.querySelectorAll('.parada')];
  let antesDe = null;
  for (const el of otras) {
    const r = el.getBoundingClientRect();
    if (centro < r.top + r.height / 2) { antesDe = el; break; }
  }
  if (antesDe) { if (a.hueco.nextSibling !== antesDe) a.lista.insertBefore(a.hueco, antesDe); }
  else if (a.lista.lastElementChild !== a.hueco) a.lista.appendChild(a.hueco);
  /* Numeros en vivo, para ver en que lugar va a quedar */
  let n = 0;
  [...a.lista.children].forEach(el => {
    if (el === a.hueco) { n++; a.card.querySelector('.num').textContent = n; }
    else if (el.classList.contains('parada')) { n++; el.querySelector('.num').textContent = n; }
  });
}
function rpArrastreAutoScroll() {
  const a = _rpArr;
  if (!a) return;
  const r = a.scroller.getBoundingClientRect();
  const borde = 70;
  let v = 0;
  if (a.y < r.top + borde) v = -Math.ceil((r.top + borde - a.y) / 6);
  else if (a.y > r.bottom - borde - 60) v = Math.ceil((a.y - (r.bottom - borde - 60)) / 6);
  if (v) { a.scroller.scrollTop += v; rpArrastreUbicarHueco(); }
}
function rpArrastreFin(e) {
  const a = _rpArr;
  if (!a || (e && e.pointerId !== a.id)) return;
  document.removeEventListener('pointermove', rpArrastreMover);
  document.removeEventListener('pointerup', rpArrastreFin);
  document.removeEventListener('pointercancel', rpArrastreFin);
  clearInterval(a.raf);
  a.card.classList.remove('arrastrando');
  a.card.style.width = a.card.style.left = a.card.style.top = '';
  a.lista.insertBefore(a.card, a.hueco);
  a.hueco.remove();
  _rpArr = null;
  const nuevo = rpOrdenDom(a.lista);
  if (rpRuta && nuevo.join(',') !== a.antes) {
    /* Se respetan paradas que hayan entrado o salido mientras se arrastraba */
    const vigentes = new Set(rpRuta.orden);
    const orden = nuevo.filter(id => vigentes.has(id));
    rpRuta.orden.forEach(id => { if (!orden.includes(id)) orden.push(id); });
    rpRuta.orden = orden;
    rpRuta.manual = true;
    rpRender();
    rpRecalcularHoras(true);
  } else rpRender();
}

function rpUrlGoogleMaps(destinos) {
  /* Sin origen: Google Maps arranca desde donde esta el telefono */
  const ll = p => p.geo.lat.toFixed(6) + ',' + p.geo.lng.toFixed(6);
  const dest = destinos[destinos.length - 1];
  let url = 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(ll(dest));
  if (destinos.length > 1) url += '&waypoints=' + encodeURIComponent(destinos.slice(0, -1).map(ll).join('|'));
  return url;
}
function rpNavegarTodo() {
  if (!rpRuta) return;
  const prox = rpRuta.orden.map(id => rpPedidos.find(p => p.id === id)).filter(Boolean).slice(0, RP_MAX_GMAPS);
  if (!prox.length) return;
  window.open(rpUrlGoogleMaps(prox), '_blank');
  if (rpRuta.orden.length > RP_MAX_GMAPS) toast('Google Maps lleva las primeras ' + RP_MAX_GMAPS + ' paradas. Cuando las entregues, tocá Navegar de nuevo.', false, 6000);
}
function rpIr(id) {
  const p = rpPedidos.find(x => x.id === id);
  if (!p) return;
  const url = rpGeoVigente(p) ? rpUrlGoogleMaps([p])
    : 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(p.direccion + (RP_LOCALIDADES.test(p.direccion) ? '' : ', Villa Allende') + ', Córdoba');
  window.open(url, '_blank');
}

/* ------------------------------------------------------------------ entregar */
async function rpEntregado(id) {
  const p = rpPedidos.find(x => x.id === id);
  if (!p) return;
  if (!confirm('¿Marcar ' + nro(p.numero) + ' de ' + (p.cliente || '') + ' como ENTREGADO?')) return;
  const antes = p.estado || 'pendiente';
  /* Antes del update: el listener lo saca de la ruta apenas se escribe */
  const deshacer = { id, antes, enRuta: rpRuta ? rpRuta.orden.indexOf(id) : -1, ruta: rpRuta };
  try {
    const FV = firebase.firestore.FieldValue;
    await db.collection('pedidos').doc(id).update({ estado: 'entregado', actualizadoEn: FV.serverTimestamp(), entregadoEn: FV.serverTimestamp(), entregadoPor: (rpAuth.currentUser && rpAuth.currentUser.email) || '-', entregadoApp: true });
    window._rpDeshacer = deshacer;
    rpSel.delete(id);
    guardarLocal('rp-sel', [...rpSel]);
    toast('Entregado ' + nro(p.numero) + ' &middot; <u onclick="rpDeshacer()">Deshacer</u>', false, 7000);
  } catch (e) { toast('No se pudo marcar: ' + esc(e.message), true); }
}
async function rpDeshacer() {
  const d = window._rpDeshacer;
  if (!d) return;
  window._rpDeshacer = null;
  try {
    /* Vuelve a su lugar en el viaje y en la ruta (el listener lo saco al entregarlo) */
    rpSel.add(d.id);
    guardarLocal('rp-sel', [...rpSel]);
    if (d.enRuta >= 0 && d.ruta) {
      if (!rpRuta) { rpRuta = d.ruta; rpRuta.orden = []; }
      if (!rpRuta.orden.includes(d.id)) rpRuta.orden.splice(Math.min(d.enRuta, rpRuta.orden.length), 0, d.id);
      setTimeout(() => rpRecalcularHoras(true), 300);
    }
    const FV = firebase.firestore.FieldValue;
    await db.collection('pedidos').doc(d.id).update({ estado: d.antes, actualizadoEn: FV.serverTimestamp(), entregadoEn: FV.delete(), entregadoPor: FV.delete(), entregadoApp: FV.delete() });
    toast('Listo, volvió a "' + d.antes + '"');
  } catch (e) { toast('No se pudo deshacer: ' + esc(e.message), true); }
}

/* ------------------------------------------------------------------ mensajes */
function rpTextoMensaje(plantilla, p) {
  const llegada = rpRuta && rpRuta.llegadas[p.id];
  const nombre = String(p.cliente || '').trim().split(/\s+/)[0] || '';
  const nombreLindo = nombre ? nombre.charAt(0).toUpperCase() + nombre.slice(1).toLowerCase() : '';
  const vars = {
    nombre: nombreLindo, numero: String(p.numero || ''), total: pesos(p.total), direccion: p.direccion || '',
    hora: llegada ? hora(llegada) : 'en un rato',
    minutos: llegada ? String(Math.max(1, Math.round((llegada - Date.now()) / 60000))) : 'unos',
  };
  return plantilla.replace(/\{(\w+)\}/g, (m, k) => vars[k] != null ? vars[k] : m).replace(/\s+([!,.?])/g, '$1').replace(/ {2,}/g, ' ').trim();
}
function rpMensajes_(id) {
  const p = rpPedidos.find(x => x.id === id);
  if (!p) return;
  const tel = rpTelWa(p.telefono);
  rpHoja('<h3>Mensaje a ' + esc(p.cliente || '') + '</h3><div class="sub">' + nro(p.numero) + (tel ? ' &middot; +' + tel : ' &middot; <b style="color:var(--danger)">sin teléfono válido</b>') + '</div>' +
    rpMensajes.map((m, i) => '<button class="msg" ' + (tel ? 'onclick="rpEnviarMensaje(\'' + id + '\',' + i + ')"' : 'disabled') + '><b><i class="bi bi-whatsapp"></i> ' + esc(m.titulo) + '</b><span>' + esc(rpTextoMensaje(m.texto, p)) + '</span></button>').join('') +
    '<button class="btn" style="width:100%;margin-top:.3rem" onclick="rpCerrarHoja()">Cerrar</button>');
}
function rpEnviarMensaje(id, i) {
  const p = rpPedidos.find(x => x.id === id);
  const m = rpMensajes[i];
  if (!p || !m) return;
  const tel = rpTelWa(p.telefono);
  if (!tel) return;
  rpCerrarHoja();
  window.open('https://wa.me/' + tel + '?text=' + encodeURIComponent(rpTextoMensaje(m.texto, p)), '_blank');
}

function rpEditarMensajes() {
  window._rpEdit = rpMensajes.map(m => ({ titulo: m.titulo, texto: m.texto }));
  rpPintarEditor();
}
function rpPintarEditor() {
  const lista = window._rpEdit;
  rpHoja('<h3>Mensajes de WhatsApp</h3>' +
    '<div class="ayuda">Se completan solos con: <b>{nombre}</b> (primer nombre), <b>{numero}</b> del pedido, <b>{hora}</b> de llegada estimada y <b>{minutos}</b> que faltan (salen de la ruta armada), <b>{direccion}</b> y <b>{total}</b>.</div>' +
    lista.map((m, i) => '<div class="msg-edit"><input value="' + esc(m.titulo) + '" maxlength="40" placeholder="Título del botón" oninput="window._rpEdit[' + i + '].titulo=this.value"><textarea maxlength="600" placeholder="Texto del mensaje" oninput="window._rpEdit[' + i + '].texto=this.value">' + esc(m.texto) + '</textarea><div class="fila"><button class="link" style="color:var(--danger)" onclick="window._rpEdit.splice(' + i + ',1);rpPintarEditor()"><i class="bi bi-trash"></i> Quitar</button></div></div>').join('') +
    '<button class="link" onclick="window._rpEdit.push({titulo:\'\',texto:\'Hola {nombre}, \'});rpPintarEditor()"><i class="bi bi-plus-circle"></i> Agregar mensaje</button>' +
    '<div style="display:flex;gap:.5rem;margin-top:.9rem"><button class="btn" onclick="rpCerrarHoja()">Cancelar</button><button class="btn pri" onclick="rpGuardarMensajes()">Guardar</button></div>' +
    '<div style="text-align:center;margin-top:.7rem"><button class="link" style="color:var(--dim)" onclick="window._rpEdit=RP_MENSAJES_DEFECTO.map(m=>Object.assign({},m));rpPintarEditor()">Volver a los mensajes de fábrica</button></div>');
}
async function rpGuardarMensajes() {
  const lista = window._rpEdit.map(m => ({ titulo: String(m.titulo || '').trim().slice(0, 40), texto: String(m.texto || '').trim().slice(0, 600) })).filter(m => m.titulo && m.texto);
  if (!lista.length) { toast('Dejá al menos un mensaje', true); return; }
  try {
    await db.collection('config').doc('repartos').set({ mensajes: lista, actualizadoEn: firebase.firestore.FieldValue.serverTimestamp(), actualizadoPor: (rpAuth.currentUser && rpAuth.currentUser.email) || '-' }, { merge: true });
    rpMensajes = lista;
    rpCerrarHoja();
    toast('Mensajes guardados');
  } catch (e) { toast('No se pudo guardar: ' + esc(e.message), true); }
}

function rpHoja(html) {
  rpCerrarHoja();
  const v = document.createElement('div');
  v.className = 'velo';
  v.id = 'rpVelo';
  v.innerHTML = '<div class="hoja">' + html + '</div>';
  v.addEventListener('click', e => { if (e.target === v) rpCerrarHoja(); });
  document.body.appendChild(v);
}
function rpCerrarHoja() { const v = $('rpVelo'); if (v) v.remove(); }

/* ------------------------------------------------------------------ pantalla */
function rpVista(v) {
  rpVistaActual = v;
  $('segElegir').classList.toggle('on', v === 'elegir');
  $('segRuta').classList.toggle('on', v === 'ruta');
  $('vistaElegir').classList.toggle('oculto', v !== 'elegir');
  $('vistaRuta').classList.toggle('oculto', v !== 'ruta');
  rpRender();
}
function rpToggle(id) {
  if (rpSel.has(id)) rpSel.delete(id); else rpSel.add(id);
  guardarLocal('rp-sel', [...rpSel]);
  rpRuta = null;
  rpRender();
}
function rpTodos() {
  const todos = rpPedidos.every(p => rpSel.has(p.id));
  rpSel = todos ? new Set() : new Set(rpPedidos.map(p => p.id));
  guardarLocal('rp-sel', [...rpSel]);
  rpRuta = null;
  rpRender();
}
function rpToggleVolver() { rpVolver = !rpVolver; guardarLocal('rp-volver', rpVolver); rpRuta = null; rpRender(); }
function rpBarra(html) { $('barra').innerHTML = html; }

function rpTarjetaInfo(p) {
  const nItems = (p.items || []).reduce((s, i) => s + (Number(i.cantidad) || 0), 0);
  const tags = [];
  if ((p.estado || 'pendiente') === 'pendiente') tags.push('<span class="tag warn">Sin confirmar</span>');
  if (p.ventaId) tags.push('<span class="tag ok">Pasado a venta</span>');
  if (p.envioAConfirmar) tags.push('<span class="tag warn">Envío a confirmar</span>');
  let ubic = '';
  if (rpBuscando.has(p.id)) ubic = '<span><i class="bi bi-hourglass-split"></i> Buscando en el mapa...</span>';
  else if (!p.direccion) ubic = '<span style="color:var(--danger)"><i class="bi bi-geo-alt"></i> Sin dirección</span>';
  else if (!rpGeoVigente(p)) ubic = '<span style="color:var(--danger)"><i class="bi bi-geo-alt"></i> No apareció en el mapa</span> <button class="link" onclick="event.stopPropagation();rpUbicarAMano(\'' + p.id + '\')">Ubicar a mano</button>';
  else if (p.geo.fuente === 'cliente') ubic = '<span style="color:var(--ok,#2d6b4a)"><i class="bi bi-geo-alt-fill"></i> Punto marcado por el cliente</span> <button class="link" onclick="event.stopPropagation();rpUbicarAMano(\'' + p.id + '\')">Mover</button>';
  else if (p.geo.fuente === 'manual') ubic = '<span><i class="bi bi-pin-map"></i> Ubicado a mano</span> <button class="link" onclick="event.stopPropagation();rpUbicarAMano(\'' + p.id + '\')">Mover</button>';
  return '<div class="ped-top"><span class="ped-cli">' + esc(p.cliente || 'Sin nombre') + '</span><span class="ped-total">' + pesos(p.total) + '</span></div>' +
    '<div class="ped-dir">' + esc(p.direccion || '-') + '</div>' +
    '<div class="ped-meta"><span>' + nro(p.numero) + '</span><span>' + nItems + ' producto' + (nItems === 1 ? '' : 's') + '</span>' + tags.join('') + ubic + '</div>' +
    (p.notas ? '<div class="ped-nota"><i class="bi bi-sticky"></i> ' + esc(p.notas) + '</div>' : '');
}
function rpAcciones(p) {
  return '<div class="acciones">' +
    '<button class="acc" onclick="rpIr(\'' + p.id + '\')"><i class="bi bi-sign-turn-right"></i>Ir</button>' +
    '<button class="acc wa" onclick="rpMensajes_(\'' + p.id + '\')"><i class="bi bi-whatsapp"></i>Mensaje</button>' +
    '<a class="acc" href="tel:' + esc(rpTelLlamar(p.telefono)) + '" style="text-decoration:none"><i class="bi bi-telephone"></i>Llamar</a>' +
    '<button class="acc ok" onclick="rpEntregado(\'' + p.id + '\')"><i class="bi bi-bag-check"></i>Entregado</button>' +
  '</div>';
}

function rpRender() {
  if (_rpArr) { _rpArr.pendiente = true; return; }
  $('hdrCount').textContent = rpPedidos.length ? '(' + rpPedidos.length + ')' : '';
  /* --- Elegir --- */
  const elegir = $('vistaElegir');
  if (!rpPedidos.length) {
    elegir.innerHTML = '<div class="vacio"><i class="bi bi-check2-circle"></i>No hay envíos pendientes.</div>';
  } else {
    const nSel = rpPedidos.filter(p => rpSel.has(p.id)).length;
    elegir.innerHTML =
      '<div class="resumen"><span style="flex:1"><b>' + rpPedidos.length + '</b> envío' + (rpPedidos.length === 1 ? '' : 's') + ' sin entregar &middot; <b>' + nSel + '</b> en este viaje</span><button class="link" onclick="rpTodos()">' + (rpPedidos.every(p => rpSel.has(p.id)) ? 'Ninguno' : 'Todos') + '</button></div>' +
      rpPedidos.map(p => '<div class="ped' + (rpSel.has(p.id) ? ' sel' : '') + '" onclick="rpToggle(\'' + p.id + '\')"><span class="chk">' + (rpSel.has(p.id) ? '<i class="bi bi-check-lg"></i>' : '') + '</span><div class="ped-info">' + rpTarjetaInfo(p) + '</div></div>').join('') +
      '<div class="opciones"><button class="switch' + (rpVolver ? ' on' : '') + '" onclick="rpToggleVolver()" aria-label="Volver al punto de partida"></button><span>Volver al punto de partida al terminar</span></div>';
  }
  /* --- Ruta --- */
  const ruta = $('vistaRuta');
  if (!rpRuta) {
    ruta.innerHTML = '<div class="vacio"><i class="bi bi-signpost-split"></i>Elegí los pedidos de este viaje en "Para enviar" y tocá "Armar ruta".</div>';
  } else {
    const paradas = rpRuta.orden.map(id => rpPedidos.find(p => p.id === id)).filter(Boolean);
    ruta.innerHTML =
      '<div class="ruta-info"><i class="bi bi-signpost-split"></i><div><b>' + paradas.length + ' parada' + (paradas.length === 1 ? '' : 's') + '</b> &middot; ' + rpRuta.km.toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' km &middot; unos ' + rpRuta.min + ' min' + (rpVolver ? ' (con la vuelta)' : '') +
        '<div style="font-size:.75rem;color:var(--dim)">Horas actualizadas ' + hora(rpRuta.actualizada) + ' desde donde estás <button class="link" style="font-size:.75rem" onclick="rpRecalcularHoras(true)">Actualizar</button></div></div></div>' +
      (rpRuta.aproximada ? '<div class="ruta-aviso">El servidor de rutas no respondió: el orden se calculó en línea recta. Google Maps igual te lleva por las calles.</div>' : '') +
      (rpRuta.sinGps ? '<div class="ruta-aviso">Sin ubicación del teléfono: se calculó saliendo desde el local.</div>' : '') +
      (paradas.length > 1 ? '<div class="ruta-ayuda"><i class="bi bi-grip-vertical"></i> ' + (rpRuta.manual ? 'Orden cambiado a mano. <button class="link" onclick="rpArmarRuta()">Volver al más rápido</button>' : 'Para cambiar el orden, arrastrá cada parada desde la manija.') + '</div>' : '') +
      paradas.map((p, k) => '<div class="ped parada" data-id="' + esc(p.id) + '"><div class="parada-izq"><span class="num">' + (k + 1) + '</span>' +
        (paradas.length > 1 ? '<button class="manija" type="button" aria-label="Arrastrar para cambiar el orden" onpointerdown="rpArrastreInicio(event)"><i class="bi bi-grip-vertical"></i></button>' : '') +
        '</div><div class="ped-info">' + rpTarjetaInfo(p) +
        '<div class="ped-meta" style="margin-top:4px"><span><i class="bi bi-clock"></i> Llegás ~' + hora(rpRuta.llegadas[p.id]) + '</span></div>' + rpAcciones(p) + '</div></div>').join('');
  }
  /* --- Barra --- */
  if (rpVistaActual === 'ruta' && rpRuta) {
    rpBarra('<button class="btn" onclick="rpVista(\'elegir\')" style="flex:0 0 auto"><i class="bi bi-list-check"></i></button><button class="btn gm" onclick="rpNavegarTodo()"><i class="bi bi-google"></i> Navegar en Google Maps</button>');
  } else {
    const n = rpPedidos.filter(p => rpSel.has(p.id)).length;
    rpBarra('<button class="btn pri" ' + (n ? '' : 'disabled') + ' onclick="rpArmarRuta()"><i class="bi bi-signpost-split"></i> Armar ruta' + (n ? ' con ' + n : '') + '</button>');
  }
  rpPintarMapa();
}

let _rpPrimerEncuadre = true;
function rpPintarMapa() {
  if (!rpMapa) return;
  rpCapa.clearLayers();
  if (rpLinea) { rpLinea.remove(); rpLinea = null; }
  const enRuta = rpVistaActual === 'ruta' && rpRuta;
  let hayPines = false;
  rpPedidos.forEach(p => {
    if (!rpGeoVigente(p)) return;
    hayPines = true;
    let etiqueta = '', gris = false;
    if (enRuta) { const k = rpRuta.orden.indexOf(p.id); if (k < 0) gris = true; else etiqueta = String(k + 1); }
    else gris = !rpSel.has(p.id);
    const m = L.marker([p.geo.lat, p.geo.lng], { icon: L.divIcon({ className: '', html: '<div class="pin' + (gris ? ' gris' : '') + '"><span>' + etiqueta + '</span></div>', iconSize: [30, 30], iconAnchor: [15, 30] }) });
    m.bindPopup('<b>' + esc(p.cliente || '') + '</b><br>' + esc(p.direccion || '') + '<br>' + nro(p.numero) + ' &middot; ' + pesos(p.total));
    if (!enRuta) m.on('dblclick', () => rpToggle(p.id));
    m.addTo(rpCapa);
  });
  if (enRuta && rpRuta.geometria) {
    rpLinea = L.polyline(rpRuta.geometria, { color: '#2d6b4a', weight: 5, opacity: .8, dashArray: rpRuta.aproximada ? '8 8' : null }).addTo(rpMapa);
  }
  if (_rpPrimerEncuadre && hayPines) { _rpPrimerEncuadre = false; rpCentrar(); }
  /* Ruta nueva: encuadrar el recorrido */
  if (enRuta && rpRuta.encuadrar) { rpRuta.encuadrar = false; rpCentrar(); }
}
function rpCentrar() {
  const pts = [];
  rpCapa.eachLayer(l => pts.push(l.getLatLng()));
  if (rpYo) pts.push(L.latLng(rpYo.lat, rpYo.lng));
  if (rpLinea) rpLinea.getLatLngs().forEach(x => pts.push(x));
  if (pts.length === 1) rpMapa.setView(pts[0], 15);
  else if (pts.length) rpMapa.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 16 });
}

/* ------------------------------------------------------------------ PWA */
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  /* Alcance SOLO /repartos*: nunca toca la tienda ni el panel */
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw-repartos.js', { scope: '/repartos' }).catch(() => {}));
}
window.addEventListener('DOMContentLoaded', rpIniciar);
/* Girar el telefono o cambiar el tamaño de la ventana: el mapa tiene que volver a medir */
window.addEventListener('resize', () => { if (rpMapa) rpMapa.invalidateSize(); });
