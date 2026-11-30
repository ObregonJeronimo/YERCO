/* =============================================================================
   SELLOS DE PRODUCTO  —  "Sin TACC", "Apto vegano", etc. sobre la foto en la tienda
   =============================================================================
   Pedido de Joaco (30/11). En el formulario del producto se marcan con chips; se
   guardan en el producto como `sellos: ['sinTacc', ...]` y la tienda los dibuja
   sobre la foto (app.js, sellosHtml).

   Son sellos PROPIOS de Yerco, no los logos oficiales: el de "Sin TACC" de ANMAT y
   el sello Kosher solo pueden usarse en productos certificados. Quien marca un
   sello es responsable de que el producto lo cumpla.

   Los cinco de SELLOS_BASE estan siempre. Los que se agregan con "+ Nuevo sello"
   se guardan en config/sellos (lista) y la tienda los lee de ahi. SELLOS_BASE es
   gemela de la de app.js: si se cambia una, cambiar la otra.
   ============================================================================= */
const SELLOS_BASE = [
  { id: 'sinTacc', nombre: 'Sin TACC', color: '#B7791F' },
  { id: 'vegano', nombre: 'Apto vegano', color: '#2C7342' },
  { id: 'sinAzucar', nombre: 'Sin azúcar', color: '#2F6FA6' },
  { id: 'keto', nombre: 'Apto keto', color: '#7A5BA6' },
  { id: 'kosher', nombre: 'Kosher', color: '#1F3A5F' },
];
const SELLOS_COLORES = ['#B5441C', '#0F766E', '#9D174D', '#4D7C0F', '#6B4E16', '#475569'];
let _sellosExtra = [];
let _sellosCargados = false;
let _pSellos = new Set();

function sellosLista() { return SELLOS_BASE.concat(_sellosExtra.filter(x => !SELLOS_BASE.some(b => b.id === x.id))); }

async function cargarSellos() {
  if (_sellosCargados) return;
  try {
    const s = await db.collection('config').doc('sellos').get();
    _sellosExtra = s.exists && Array.isArray(s.data().lista) ? s.data().lista.filter(x => x && x.id && x.nombre) : [];
    _sellosCargados = true;
  } catch (e) { console.warn('sellos:', e.message); }
}

/* Lo llaman openModal (con los del producto) y el alta de producto (vacio) */
function setSellosProducto(lista) {
  _pSellos = new Set(Array.isArray(lista) ? lista : []);
  renderSellosPick();
  if (!_sellosCargados) cargarSellos().then(renderSellosPick);
}
function sellosDelForm() { return sellosLista().map(s => s.id).filter(id => _pSellos.has(id)); }

function renderSellosPick() {
  const c = document.getElementById('pSellos');
  if (!c) return;
  c.innerHTML = sellosLista().map(s => {
    const on = _pSellos.has(s.id);
    return '<button type="button" class="sello-chip' + (on ? ' on' : '') + '" style="--sc:' + esc(s.color || '#475569') + '" aria-pressed="' + on + '" onclick="toggleSelloProd(\'' + esc(s.id) + '\')">' +
      '<i class="bi ' + (on ? 'bi-check-circle-fill' : 'bi-circle') + '"></i> ' + esc(s.nombre) + '</button>';
  }).join('') + '<button type="button" class="sello-chip sello-nuevo" onclick="mostrarNuevoSello()"><i class="bi bi-plus-lg"></i> Nuevo sello</button>';
}
function toggleSelloProd(id) {
  if (_pSellos.has(id)) _pSellos.delete(id); else _pSellos.add(id);
  renderSellosPick();
}
function mostrarNuevoSello() {
  const w = document.getElementById('pSelloNuevoWrap');
  if (!w) return;
  w.style.display = 'flex';
  document.getElementById('pSelloNuevo').value = '';
  document.getElementById('pSelloNuevo').focus();
}
async function crearSello() {
  const inp = document.getElementById('pSelloNuevo');
  const nombre = (inp.value || '').trim().replace(/\s+/g, ' ').slice(0, 24);
  if (!nombre) { showAdminToast('Escribí el nombre del sello', 'error'); return; }
  const id = nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!id) { showAdminToast('Ese nombre no sirve', 'error'); return; }
  if (sellosLista().some(s => s.id === id || s.nombre.toLowerCase() === nombre.toLowerCase())) { showAdminToast('Ese sello ya existe', 'error'); return; }
  await cargarSellos();
  const nuevo = { id, nombre, color: SELLOS_COLORES[_sellosExtra.length % SELLOS_COLORES.length] };
  try {
    await db.collection('config').doc('sellos').set({ lista: _sellosExtra.concat([nuevo]), actualizadoEn: firebase.firestore.FieldValue.serverTimestamp() });
    _sellosExtra.push(nuevo);
    _pSellos.add(id);
    document.getElementById('pSelloNuevoWrap').style.display = 'none';
    renderSellosPick();
    if (typeof logAction === 'function') logAction('crear', 'Sello de producto: ' + nombre, '');
    showAdminToast('Sello "' + nombre + '" creado', 'success');
  } catch (e) { showAdminToast('No se pudo crear: ' + e.message, 'error'); }
}
