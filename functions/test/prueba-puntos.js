/* Prueba de punta a punta del programa de puntos contra el EMULADOR (Firestore + Functions).
   NO toca produccion: firebase emulators:exec levanta todo local.

   Correr desde la carpeta YERCO:
     firebase emulators:exec --only firestore,functions --project yerco-bb620 "node functions/test/prueba-puntos.js"

   Ojo: en el emulador, descontarStockPedido (index.js) falla porque el emulador reemplaza
   admin.firestore y le saca FieldValue. Para que los casos de stock den bien, cambiar ANTES
   de correr (y volver atras despues) admin.firestore.FieldValue por
   require('firebase-admin/firestore').FieldValue en functions/index.js. En produccion anda
   como esta. */
const path = require('path');
const { createRequire } = require('module');
const RAIZ = path.join(__dirname, '..', '..');
const reqF = createRequire(path.join(RAIZ, 'functions/index.js'));
const reqR = createRequire(path.join(RAIZ, 'app.js'));
const admin = reqF('firebase-admin');
admin.initializeApp({ projectId: 'yerco-bb620' });
const db = admin.firestore();
const { initializeApp } = reqR('firebase/app');
const F = reqR('firebase/firestore');

let ok = 0, mal = 0;
const check = (cond, txt) => { if (cond) { ok++; console.log('  OK  ' + txt); } else { mal++; console.log('  MAL ' + txt); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function esperar(fn, ms = 20000) { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await sleep(400); } return null; }
const saldo = async uid => { const s = await db.doc('puntos/' + uid).get(); return s.exists ? s.data() : {}; };
const ped = id => db.doc('pedidos/' + id).get().then(s => s.exists ? s.data() : null);
const conEstado = id => esperar(async () => { const p = await ped(id); return p && p.puntosEstado ? p : null; });

function cliente(uid, email) {
  const app = initializeApp({ projectId: 'yerco-bb620' }, uid);
  const c = F.getFirestore(app);
  F.connectFirestoreEmulator(c, '127.0.0.1', 8080, { mockUserToken: { sub: uid, user_id: uid, email } });
  return c;
}
const pedidoBase = (uid, extra) => Object.assign({
  cliente: 'Prueba', telefono: '3511234567', origen: 'web', estado: 'pendiente', numero: 900,
  clienteAuthUid: uid, total: 0, tipoEntrega: 'retiro', envio: 0, creadoEn: new Date(),
}, extra);

(async () => {
  console.log('\n== Preparacion');
  await db.doc('config/puntos').set({ activo: false, probadores: ['u1'], pesosPorPunto: 1000, valorPunto: 20, minimoParaUsar: 50, topePorcentaje: 30, mesesVencimiento: 12, combinarConCupon: true });
  await db.doc('productos/pa').set({ nombre: 'Producto A', precio: 10000, costo: 6000, stock: 10 });
  await db.doc('productos/pb').set({ nombre: 'Producto B', precio: 3000, costo: 2000, stock: 5 });
  await db.doc('puntosPremios/pr1').set({ productoId: 'pb', nombre: 'Producto B', puntos: 120, activo: true, limitePorCliente: 1 });
  await db.doc('puntos/u1').set({ saldo: 300 });

  console.log('\n== Reglas');
  const c1 = cliente('u1', 'u1@gmail.com');
  try { await F.getDoc(F.doc(c1, 'puntos/u1')); check(true, 'el cliente lee su saldo'); } catch (e) { check(false, 'el cliente lee su saldo: ' + e.code); }
  try { await F.setDoc(F.doc(c1, 'puntos/u1'), { saldo: 99999 }); check(false, 'el cliente NO puede escribir su saldo'); } catch (e) { check(e.code === 'permission-denied', 'el cliente NO puede escribir su saldo'); }
  try { await F.getDoc(F.doc(c1, 'puntos/u2')); check(false, 'NO lee el saldo de otro'); } catch (e) { check(e.code === 'permission-denied', 'NO lee el saldo de otro'); }
  try { await F.addDoc(F.collection(c1, 'puntos/u1/movs'), { tipo: 'ajuste', puntos: 500 }); check(false, 'NO se inventa movimientos'); } catch (e) { check(e.code === 'permission-denied', 'NO se inventa movimientos'); }
  try { await F.addDoc(F.collection(c1, 'pedidos'), pedidoBase('u1', { items: [{ id: 'pa', nombre: 'A', precio: 10000, cantidad: 1 }], puntosEstado: 'aplicado' })); check(false, 'NO crea un pedido ya "aplicado"'); } catch (e) { check(e.code === 'permission-denied', 'NO crea un pedido ya "aplicado"'); }
  try { const s = await F.getDocs(F.collection(c1, 'puntosPremios')); check(s.size === 1, 'lee la tienda de canjes'); } catch (e) { check(false, 'lee la tienda de canjes: ' + e.code); }

  console.log('\n== Pedido con descuento + canje (saldo 300)');
  /* 2 x $10.000 = $20.000; tope 30% = $6.000. Canje 120 pts -> quedan 180 -> descuento $3.600 */
  const rA = await F.addDoc(F.collection(c1, 'pedidos'), pedidoBase('u1', {
    items: [{ id: 'pa', nombre: 'A', precio: 10000, cantidad: 2 }, { id: 'pb', nombre: 'B', precio: 0, precioOriginal: 0, cantidad: 1, canje: true, premioId: 'pr1' }],
    subtotalProductos: 20000, puntosUsar: 180, puntosDescuento: 3600, total: 16400,
  }));
  const pA = await esperar(async () => { const p = await ped(rA.id); return p && p.puntosEstado && p.stockDescontado !== undefined ? p : null; });
  check(pA && pA.puntosEstado === 'aplicado', 'puntos aplicados (' + (pA && pA.puntosEstado) + (pA && pA.puntosMotivo ? ': ' + pA.puntosMotivo : '') + ')');
  let s = await saldo('u1');
  check(s.saldo === 0, 'saldo 300 -> 0 (' + s.saldo + ')');
  check(s.canjesPorPremio && s.canjesPorPremio.pr1 === 1, 'cuenta 1 canje del premio');
  check(pA && !pA.revisarPrecio, 'el canje a $0 NO se marca como "bajo costo"');
  const pb = (await db.doc('productos/pb').get()).data().stock, pa = (await db.doc('productos/pa').get()).data().stock;
  check(pb === 4 && pa === 8, 'stock descontado (A 10->' + pa + ', B 5->' + pb + (pA && pA.stockError ? ' error: ' + pA.stockError : '') + ')');

  console.log('\n== Trampas');
  const rB = await F.addDoc(F.collection(c1, 'pedidos'), pedidoBase('u1', { items: [{ id: 'pa', nombre: 'A', precio: 10000, cantidad: 2 }], puntosUsar: 100, puntosDescuento: 2000 }));
  const pB = await conEstado(rB.id);
  check(pB && pB.puntosEstado === 'rechazado' && pB.revisarPuntos, 'sin saldo -> rechazado (' + (pB && pB.puntosMotivo) + ')');
  await db.doc('puntos/u1').update({ saldo: 500 });
  const pC = await conEstado((await F.addDoc(F.collection(c1, 'pedidos'), pedidoBase('u1', { items: [{ id: 'pa', nombre: 'A', precio: 0, cantidad: 1, canje: true, premioId: 'inventado' }] }))).id);
  check(pC && pC.puntosEstado === 'rechazado', 'canje inventado -> rechazado (' + (pC && pC.puntosMotivo) + ')');
  const pD = await conEstado((await F.addDoc(F.collection(c1, 'pedidos'), pedidoBase('u1', { items: [{ id: 'pa', nombre: 'A', precio: 10000, cantidad: 2 }], puntosUsar: 60, puntosDescuento: 5000 }))).id);
  check(pD && pD.puntosEstado === 'rechazado', 'descuento inflado -> rechazado (' + (pD && pD.puntosMotivo) + ')');
  const pE = await conEstado((await F.addDoc(F.collection(c1, 'pedidos'), pedidoBase('u1', { items: [{ id: 'pa', nombre: 'A', precio: 10000, cantidad: 1 }], puntosUsar: 400, puntosDescuento: 8000 }))).id);
  check(pE && pE.puntosEstado === 'rechazado', 'pasa el tope del 30% -> rechazado (' + (pE && pE.puntosMotivo) + ')');
  const pF = await conEstado((await F.addDoc(F.collection(c1, 'pedidos'), pedidoBase('u1', { items: [{ id: 'pb', nombre: 'B', precio: 0, cantidad: 1, canje: true, premioId: 'pr1' }] }))).id);
  check(pF && pF.puntosEstado === 'rechazado', 'limite 1 por cliente -> rechazado (' + (pF && pF.puntosMotivo) + ')');
  s = await saldo('u1');
  check(s.saldo === 500, 'las trampas no tocaron el saldo (' + s.saldo + ')');
  const c2 = cliente('u2', 'u2@gmail.com');
  await db.doc('puntos/u2').set({ saldo: 500 });
  const pG = await conEstado((await F.addDoc(F.collection(c2, 'pedidos'), pedidoBase('u2', { items: [{ id: 'pa', nombre: 'A', precio: 10000, cantidad: 2 }], puntosUsar: 100, puntosDescuento: 2000 }))).id);
  check(pG && pG.puntosEstado === 'rechazado', 'programa apagado y no probador -> rechazado');

  console.log('\n== Devolucion al borrar el pedido');
  await db.doc('puntos/u1').update({ saldo: 0 });
  await db.doc('pedidos/' + rA.id).delete();
  const devA = await esperar(async () => { const d = await db.doc('puntos/u1/movs/devol_pedido_' + rA.id).get(); return d.exists ? d.data() : null; });
  check(devA && devA.puntos === 300, 'devuelve los 300 puntos');
  s = await saldo('u1');
  check(s.saldo === 300 && (s.canjesPorPremio || {}).pr1 === 0, 'saldo 300 y el canje se puede volver a hacer (' + s.saldo + ', ' + JSON.stringify(s.canjesPorPremio) + ')');

  console.log('\n== Ganar puntos con ventas (de mostrador: alcanza con "Pago")');
  await db.doc('ventas/v1').set({ numero: 1, clienteAuthUid: 'u1', total: 25500, envio: 500, pagado: true });
  const m = await esperar(async () => { const d = await db.doc('puntos/u1/movs/venta_v1').get(); return d.exists ? d.data() : null; });
  s = await saldo('u1');
  check(m && m.puntos === 25 && s.saldo === 325, 'venta paga $25.000 sin envio -> +25 (saldo ' + s.saldo + ')');
  check(!!s.ultimaCompra, 'guarda la ultima compra (para el vencimiento)');
  await db.doc('ventas/v1').update({ pagado: false });
  await esperar(async () => (await saldo('u1')).saldo === 300);
  check((await saldo('u1')).saldo === 300, 'marcada "No pago" -> se quitan los 25');
  await db.doc('ventas/v1').update({ pagado: true, total: 40500 });
  await esperar(async () => (await saldo('u1')).saldo === 340);
  check((await saldo('u1')).saldo === 340, 'paga de nuevo y editada a $40.000 -> +40');
  await db.doc('ventas/v1').delete();
  await esperar(async () => (await saldo('u1')).saldo === 300);
  check((await saldo('u1')).saldo === 300, 'venta borrada -> se quitan los 40');
  await db.doc('ventas/v2').set({ numero: 2, clienteAuthUid: 'u2', total: 50000, envio: 0, pagado: true });
  await sleep(4000);
  check((await saldo('u2')).saldo === 500, 'no probador con programa apagado -> no suma');

  console.log('\n== Pedido web pasado a venta: suma recien con "Entregado"');
  const rH = await F.addDoc(F.collection(c1, 'pedidos'), pedidoBase('u1', { items: [{ id: 'pa', nombre: 'A', precio: 10000, cantidad: 3 }], puntosUsar: 100, puntosDescuento: 2000 }));
  const pH = await conEstado(rH.id);
  check(pH && pH.puntosEstado === 'aplicado' && (await saldo('u1')).saldo === 200, 'usa 100 -> saldo 200');
  await db.doc('pedidos/' + rH.id).update({ ventaId: 'v3', estado: 'confirmado' });
  await db.doc('ventas/v3').set({ numero: 3, clienteAuthUid: 'u1', total: 28000, envio: 0, pagado: true, pedidoId: rH.id, puntosUsados: 100, puntosDescuento: 2000 });
  await sleep(5000);
  check((await saldo('u1')).saldo === 200, 'venta "Pago" pero pedido SIN entregar -> todavia no suma (200)');
  await db.doc('pedidos/' + rH.id).update({ estado: 'entregado' });
  await esperar(async () => (await saldo('u1')).saldo === 228);
  check((await saldo('u1')).saldo === 228, 'pedido entregado -> suma 28 (228)');
  await db.doc('pedidos/' + rH.id).update({ estado: 'confirmado' });
  await esperar(async () => (await saldo('u1')).saldo === 200);
  check((await saldo('u1')).saldo === 200, 'vuelve a "confirmado" -> se quitan (200)');
  await db.doc('pedidos/' + rH.id).update({ estado: 'entregado' });
  await esperar(async () => (await saldo('u1')).saldo === 228);
  await db.doc('pedidos/' + rH.id).delete();
  await sleep(5000);
  check((await saldo('u1')).saldo === 228, 'borrar el pedido entregado YA convertido no devuelve ni quita (228)');
  await db.doc('ventas/v3').delete();
  await esperar(async () => (await saldo('u1')).saldo === 300);
  check((await saldo('u1')).saldo === 300, 'borrar la venta: -28 ganados +100 usados -> 300');
  /* Trampa: pedido sin entregar, pasado a venta "Pago" y despues borrado */
  await db.doc('puntos/u4').set({ saldo: 0 });
  await db.doc('config/puntos').update({ probadores: ['u1', 'u4'] });
  await db.doc('pedidos/px').set(pedidoBase('u4', { items: [{ id: 'pa', nombre: 'A', precio: 10000, cantidad: 5 }], estado: 'confirmado', ventaId: 'v9', origen: 'panel' }));
  await db.doc('ventas/v9').set({ numero: 9, clienteAuthUid: 'u4', total: 50000, envio: 0, pagado: true, pedidoId: 'px' });
  await sleep(4000);
  await db.doc('pedidos/px').delete();
  await sleep(6000);
  check(((await saldo('u4')).saldo || 0) === 0, 'borrar un pedido SIN entregar no regala los puntos de su venta');

  console.log('\n== Vencimiento');
  const hace2 = new Date(); hace2.setFullYear(hace2.getFullYear() - 2);
  await db.doc('puntos/u3').set({ saldo: 75, ultimaCompra: hace2 });
  process.env.GCLOUD_PROJECT = 'yerco-bb620';
  const P = reqF('./puntos.js');
  await P.vencerPuntos.run({});
  const s3 = await saldo('u3');
  check(s3.saldo === 0 && s3.vencidoTotal === 75, '2 años sin comprar -> vencen los 75');
  check((await saldo('u1')).saldo === 300, 'el que compro hace poco no pierde nada');

  console.log('\n== Regalo de bienvenida');
  await db.doc('config/puntos').update({ activo: true, bonoBienvenida: 100 });
  await db.doc('clientesAuth/n1').set({ email: 'n1@x.com', nombre: 'N', apellido: 'U', telefono: '', direcciones: [], creadoEn: new Date() });
  const sb = await esperar(async () => { const d = await saldo('n1'); return d.saldo ? d : null; });
  check(sb && sb.saldo === 100, 'cuenta nueva recibe 100 puntos (' + (sb && sb.saldo) + ')');
  const mb = await db.doc('puntos/n1/movs/bono_bienvenida').get();
  check(mb.exists && mb.data().bono === true, 'deja el movimiento bono_bienvenida (no se puede dar dos veces)');

  console.log('\n== Reinicio: ventas anteriores al corte no suman');
  await db.doc('config/puntos').update({ bonoBienvenida: 0 });
  await db.doc('puntos/u5').set({ saldo: 0 });
  const ayer = new Date(Date.now() - 86400000);
  await db.doc('config/puntosCorte').set({ desde: new Date() });
  await db.doc('pedidos/pv').set(pedidoBase('u5', { items: [{ id: 'pa', nombre: 'A', precio: 10000, cantidad: 3 }], estado: 'confirmado', ventaId: 'v20', origen: 'panel' }));
  await db.doc('ventas/v20').set({ numero: 20, clienteAuthUid: 'u5', total: 30000, envio: 0, pagado: true, pedidoId: 'pv', creadoEn: ayer });
  await db.doc('ventas/v21').set({ numero: 21, clienteAuthUid: 'u5', total: 15000, envio: 0, pagado: true });
  await sleep(4000);
  await db.doc('pedidos/pv').update({ estado: 'entregado' });
  await db.doc('ventas/v21').update({ total: 18000 });
  await sleep(5000);
  check(((await saldo('u5')).saldo || 0) === 0, 'pedido viejo marcado "Entregado" y venta vieja editada -> no suman (' + ((await saldo('u5')).saldo || 0) + ')');
  await db.doc('ventas/v22').set({ numero: 22, clienteAuthUid: 'u5', total: 12000, envio: 0, pagado: true, creadoEn: admin.firestore.FieldValue.serverTimestamp() });
  await esperar(async () => (await saldo('u5')).saldo === 12);
  check((await saldo('u5')).saldo === 12, 'venta nueva despues del corte -> suma 12');
  await db.doc('ventas/v22').delete();
  await esperar(async () => ((await saldo('u5')).saldo || 0) === 0);
  check(((await saldo('u5')).saldo || 0) === 0, 'y si se borra, se quitan (0)');
  await db.doc('config/puntosCorte').delete();

  console.log('\n' + ok + ' bien, ' + mal + ' mal');
  process.exit(mal ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
