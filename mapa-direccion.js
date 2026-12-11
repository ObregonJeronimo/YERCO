/* Selector de direccion con Google Maps (checkout y "Mis direcciones" de Mi cuenta).

   DirMapa.abrir({texto, detalle, lat, lng}) -> Promise de
     {texto, detalle, lat, lng, placeId}   ubicacion confirmada en el mapa
     {texto, detalle, sinMapa:true}        Google Maps no cargo: solo el texto (el pedido
                                           sigue como antes y el envio se confirma a mano)
     null                                  la persona cerro sin confirmar

   - Busqueda: Places API (New) con sugerencias propias (se ven igual en PC, Android y
     iPhone), limitada a la zona de envios.
   - El punto exacto es el CENTRO del mapa (pin fijo): se mueve el mapa, no el pin. Asi
     funciona igual con el dedo y con el mouse, y siempre queda un punto marcado.
   - "Usar mi ubicacion" centra el mapa en el GPS del telefono.
   - Se carga recien al abrirlo: la tienda no paga cargas de mapa de quien no lo usa.
   - Clave de navegador limitada a yerco.ar y localhost:5173 y solo a Maps JavaScript +
     Places, con topes diarios en Google Cloud (proyecto yerco-bb620). */
(function () {
  const CLAVE = 'AIzaSyCrgUWPDz6zatRmVYxll4dAq21zR6TWwV4';
  /* Villa Allende, Mendiolaza, Unquillo, Saldan, Arguello y alrededores (igual que api/envio.js) */
  const ZONA = { west: -64.45, north: -31.12, east: -64.10, south: -31.45 };
  const CENTRO = { lat: -31.2923, lng: -64.2975 };

  let _carga = null, _falloClave = false;
  window.gm_authFailure = function () { _falloClave = true; if (_estado) _sinMapa('No pudimos cargar el mapa.'); };

  function cargarGoogle() {
    if (window.google && google.maps && google.maps.importLibrary) return Promise.resolve();
    if (_carga) return _carga;
    _carga = new Promise((ok, mal) => {
      window.__dirMapaListo = () => ok();
      const s = document.createElement('script');
      s.src = 'https://maps.googleapis.com/maps/api/js?key=' + CLAVE + '&v=weekly&language=es&region=AR&loading=async&callback=__dirMapaListo';
      s.async = true;
      s.onerror = () => { _carga = null; mal(new Error('no cargo')); };
      document.head.appendChild(s);
      setTimeout(() => mal(new Error('tardo demasiado')), 12000);
    });
    return _carga;
  }

  /* ------------------------------------------------------------------ estilos */
  const CSS = `
  .dm-velo{position:fixed;inset:0;z-index:20000;background:rgba(20,24,22,.55);display:flex;align-items:center;justify-content:center;font-family:inherit}
  .dm-caja{background:#fff;color:#1d2420;width:min(560px,94vw);height:min(760px,92vh);height:min(760px,92dvh);border-radius:16px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.3)}
  @media(max-width:640px){.dm-caja{width:100%;height:100%;height:100dvh;border-radius:0}}
  .dm-top{display:flex;align-items:center;gap:.5rem;padding:.75rem .9rem;border-bottom:1px solid #eee;padding-top:calc(.75rem + env(safe-area-inset-top,0px))}
  .dm-top b{flex:1;font-size:1.02rem}
  .dm-x{width:38px;height:38px;border:none;background:#f3f1ec;border-radius:10px;font-size:1.1rem;cursor:pointer;color:#1d2420}
  .dm-buscar{position:relative;padding:.65rem .9rem .5rem}
  .dm-buscar input{width:100%;font-size:16px;padding:.75rem 2.4rem .75rem 2.4rem;border:1.5px solid #d9d4c8;border-radius:12px;outline:none;background:#fff;color:#1d2420;-webkit-appearance:none}
  .dm-buscar input:focus{border-color:#2d6b4a}
  .dm-buscar .bi-search{position:absolute;left:1.7rem;top:50%;transform:translateY(-35%);color:#888}
  .dm-limpiar{position:absolute;right:1.4rem;top:50%;transform:translateY(-35%);border:none;background:none;color:#888;font-size:1.1rem;cursor:pointer;display:none}
  .dm-sugs{position:absolute;left:.9rem;right:.9rem;top:calc(100% - .2rem);background:#fff;border:1px solid #e2ddd2;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.15);z-index:5;max-height:min(320px,45vh);overflow-y:auto;display:none}
  .dm-sug{display:flex;gap:.6rem;align-items:flex-start;width:100%;text-align:left;border:none;background:none;padding:.7rem .85rem;border-bottom:1px solid #f0ede6;cursor:pointer;color:#1d2420;font:inherit}
  .dm-sug:last-child{border-bottom:none}
  .dm-sug:hover,.dm-sug:focus{background:#f4f1ea;outline:none}
  .dm-sug i{color:#2d6b4a;margin-top:2px}
  .dm-sug b{display:block;font-size:.95rem}
  .dm-sug small{color:#777;font-size:.8rem}
  .dm-sug-nada{padding:.8rem .9rem;color:#777;font-size:.88rem}
  .dm-mapa{position:relative;flex:1;min-height:220px;background:#e8ece6}
  .dm-mapa>div:first-child{position:absolute;inset:0}
  .dm-pin{position:absolute;left:50%;top:50%;width:34px;height:46px;margin:-46px 0 0 -17px;pointer-events:none;z-index:3;filter:drop-shadow(0 3px 4px rgba(0,0,0,.35));transition:transform .15s}
  .dm-pin.alzado{transform:translateY(-8px)}
  .dm-sombra{position:absolute;left:50%;top:50%;width:10px;height:4px;margin:-2px 0 0 -5px;background:rgba(0,0,0,.35);border-radius:50%;z-index:2;pointer-events:none}
  .dm-ayuda{position:absolute;left:50%;top:.7rem;transform:translateX(-50%);background:rgba(29,36,32,.88);color:#fff;font-size:.8rem;padding:.4rem .75rem;border-radius:999px;z-index:3;white-space:nowrap;pointer-events:none;max-width:92%;overflow:hidden;text-overflow:ellipsis}
  .dm-gps{position:absolute;right:.7rem;bottom:1.9rem;z-index:3;border:none;background:#fff;color:#1d2420;border-radius:999px;padding:.55rem .85rem;font:inherit;font-size:.85rem;font-weight:700;box-shadow:0 2px 8px rgba(0,0,0,.2);cursor:pointer;display:flex;gap:.35rem;align-items:center}
  .dm-aviso-mapa{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:1.5rem;color:#555;font-size:.92rem;z-index:4;background:#f4f1ea}
  .dm-form{padding:.75rem .9rem calc(.85rem + env(safe-area-inset-bottom,0px));border-top:1px solid #eee;display:flex;flex-direction:column;gap:.45rem}
  .dm-form label{font-size:.78rem;font-weight:700;color:#555}
  .dm-form input{width:100%;font-size:16px;padding:.65rem .75rem;border:1.5px solid #d9d4c8;border-radius:10px;outline:none;color:#1d2420;background:#fff;-webkit-appearance:none}
  .dm-form input:focus{border-color:#2d6b4a}
  .dm-fila{display:flex;gap:.5rem}
  .dm-fila>div{flex:1;min-width:0;display:flex;flex-direction:column;gap:.3rem}
  .dm-fila>div.dm-chico{flex:0 0 38%}
  .dm-error{color:#c0392b;font-size:.82rem;min-height:1em}
  .dm-ok{border:none;background:#2d6b4a;color:#fff;border-radius:12px;padding:.9rem;font:inherit;font-weight:700;font-size:1rem;cursor:pointer;margin-top:.2rem}
  .dm-ok:disabled{opacity:.5}
  @media(max-height:640px){.dm-mapa{min-height:170px}}
  /* Tarjeta de la direccion elegida (checkout y Mi cuenta) */
  .chk-dir-elegir{width:100%;display:flex;align-items:center;justify-content:center;gap:.45rem;border:1.5px dashed #2d6b4a;background:#f1f7f3;color:#2d6b4a;border-radius:12px;padding:.85rem;font:inherit;font-weight:700;font-size:.95rem;cursor:pointer}
  .chk-dir-elegida{display:flex;align-items:center;gap:.6rem;border:1.5px solid #cfe3d6;background:#f6faf7;border-radius:12px;padding:.65rem .75rem}
  .chk-dir-elegida>i{color:#2d6b4a;font-size:1.15rem}
  .chk-dir-elegida.falta{border-color:#f0d49a;background:#fff8ea}
  .chk-dir-elegida.falta>i{color:#b7791f}
  .chk-dir-elegida>div{flex:1;min-width:0}
  .chk-dir-elegida b{display:block;font-size:.92rem;color:#1d2420;word-break:break-word}
  .chk-dir-elegida small{color:#777;font-size:.76rem}
  .chk-dir-elegida button{border:none;background:none;color:#2d6b4a;font:inherit;font-weight:700;font-size:.85rem;cursor:pointer;padding:.3rem}
  .dir-card-ok,.dir-card-falta{font-size:.76rem;margin-top:2px;color:#2d6b4a}
  .dir-card-falta{color:#b7791f}
  .dir-card-ok button,.dir-card-falta button{border:none;background:none;padding:0;font:inherit;font-weight:700;color:inherit;text-decoration:underline;cursor:pointer}
  `;
  function estilos() {
    if (document.getElementById('dmEstilos')) return;
    const st = document.createElement('style');
    st.id = 'dmEstilos';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  const PIN = '<svg class="dm-pin" viewBox="0 0 34 46"><path d="M17 0C7.6 0 0 7.5 0 16.8 0 29.4 17 46 17 46s17-16.6 17-29.2C34 7.5 26.4 0 17 0z" fill="#2d6b4a"/><circle cx="17" cy="16.5" r="6.5" fill="#fff"/></svg>';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ------------------------------------------------------------------ estado de una apertura */
  let _estado = null;

  function dentroZona(p) { return p.lat <= ZONA.north && p.lat >= ZONA.south && p.lng >= ZONA.west && p.lng <= ZONA.east; }

  /* "Rio de Janeiro 1725, Villa Allende" con los componentes de Google */
  function textoCorto(place) {
    const comp = place.addressComponents || [];
    const de = t => { const c = comp.find(x => (x.types || []).includes(t)); return c ? (c.longText || c.shortText || '') : ''; };
    const calle = de('route'), num = de('street_number');
    const loc = de('locality') || de('sublocality') || de('administrative_area_level_2');
    const barrio = de('neighborhood') || de('sublocality_level_1');
    let t = calle ? (calle + (num ? ' ' + num : '')) : '';
    if (!t) t = (place.displayName || '') || String(place.formattedAddress || '').split(',')[0];
    if (barrio && !t.includes(barrio)) t += ', ' + barrio;
    if (loc && !t.includes(loc)) t += ', ' + loc;
    return { texto: t.trim(), tieneNumero: !!num };
  }

  function abrir(inicial) {
    inicial = inicial || {};
    estilos();
    if (_estado) cerrar(null);
    return new Promise(resolve => {
      const velo = document.createElement('div');
      velo.className = 'dm-velo';
      velo.innerHTML =
        '<div class="dm-caja" role="dialog" aria-modal="true" aria-label="Dirección de entrega">' +
          '<div class="dm-top"><b>Tu dirección de entrega</b><button class="dm-x" type="button" aria-label="Cerrar"><i class="bi bi-x-lg"></i></button></div>' +
          '<div class="dm-buscar"><i class="bi bi-search"></i><input type="text" class="dm-q" placeholder="Buscá tu calle y número" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"><button type="button" class="dm-limpiar" aria-label="Borrar"><i class="bi bi-x-circle-fill"></i></button><div class="dm-sugs" role="listbox"></div></div>' +
          '<div class="dm-mapa"><div></div><div class="dm-sombra"></div>' + PIN + '<div class="dm-ayuda">Mové el mapa hasta que el pin quede en tu casa</div><button type="button" class="dm-gps"><i class="bi bi-crosshair"></i> Usar mi ubicación</button></div>' +
          '<div class="dm-form">' +
            '<div class="dm-fila"><div><label>Calle y número *</label><input type="text" class="dm-texto" maxlength="150" placeholder="Ej: Río de Janeiro 1725" autocomplete="off"></div>' +
            '<div class="dm-chico"><label>Piso, depto, lote</label><input type="text" class="dm-detalle" maxlength="60" placeholder="Opcional" autocomplete="off"></div></div>' +
            '<div class="dm-error"></div>' +
            '<button type="button" class="dm-ok">Confirmar esta ubicación</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(velo);
      const $ = sel => velo.querySelector(sel);
      const st = _estado = {
        velo, resolve, mapa: null, marcado: false, sinMapa: false, placeId: null, token: null,
        q: $('.dm-q'), sugs: $('.dm-sugs'), texto: $('.dm-texto'), detalle: $('.dm-detalle'), error: $('.dm-error'), ok: $('.dm-ok'),
        lugares: null, pedido: 0, timer: null, previoOverflow: document.body.style.overflow,
      };
      document.body.style.overflow = 'hidden';
      st.texto.value = inicial.texto ? String(inicial.texto).split(' - ')[0] : '';
      st.detalle.value = inicial.detalle || '';

      $('.dm-x').onclick = () => cerrar(null);
      velo.addEventListener('keydown', e => { if (e.key === 'Escape') { if (st.sugs.style.display === 'block') ocultarSugs(); else cerrar(null); } });
      $('.dm-limpiar').onclick = () => { st.q.value = ''; ocultarSugs(); $('.dm-limpiar').style.display = 'none'; st.q.focus(); };
      st.q.addEventListener('input', () => {
        $('.dm-limpiar').style.display = st.q.value ? 'block' : 'none';
        clearTimeout(st.timer);
        st.timer = setTimeout(buscar, 250);
      });
      st.q.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); const p = st.sugs.querySelector('.dm-sug'); if (p) p.click(); }
        if (e.key === 'ArrowDown') { e.preventDefault(); const p = st.sugs.querySelector('.dm-sug'); if (p) p.focus(); }
      });
      st.sugs.addEventListener('keydown', e => {
        const a = document.activeElement;
        if (e.key === 'ArrowDown' && a.nextElementSibling) { e.preventDefault(); a.nextElementSibling.focus(); }
        if (e.key === 'ArrowUp') { e.preventDefault(); (a.previousElementSibling || st.q).focus(); }
      });
      st.q.addEventListener('focus', () => { if (st.sugs.innerHTML) st.sugs.style.display = 'block'; });
      $('.dm-mapa').addEventListener('pointerdown', ocultarSugs);
      $('.dm-gps').onclick = usarGps;
      st.ok.onclick = confirmar;
      [st.texto, st.detalle].forEach(el => el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); confirmar(); } }));

      if (_falloClave) { _sinMapa('No pudimos cargar el mapa.'); return; }
      cargarGoogle().then(async () => {
        if (_estado !== st) return;
        const { Map } = await google.maps.importLibrary('maps');
        st.lugares = await google.maps.importLibrary('places');
        if (_estado !== st) return;
        const tieneInicial = typeof inicial.lat === 'number' && typeof inicial.lng === 'number';
        st.mapa = new Map($('.dm-mapa>div'), {
          center: tieneInicial ? { lat: inicial.lat, lng: inicial.lng } : CENTRO,
          zoom: tieneInicial ? 18 : 14,
          disableDefaultUI: true, zoomControl: true, gestureHandling: 'greedy', clickableIcons: false,
          restriction: { latLngBounds: { north: ZONA.north + 0.08, south: ZONA.south - 0.08, east: ZONA.east + 0.08, west: ZONA.west - 0.08 }, strictBounds: false },
        });
        st.marcado = tieneInicial;
        st.placeId = inicial.placeId || null;
        const pin = $('.dm-pin');
        st.mapa.addListener('dragstart', () => { pin.classList.add('alzado'); ocultarSugs(); });
        st.mapa.addListener('dragend', () => { pin.classList.remove('alzado'); st.marcado = true; st.error.textContent = ''; });
        st.token = new st.lugares.AutocompleteSessionToken();
        /* Direccion vieja sin punto: se busca sola para arrancar cerca */
        if (!tieneInicial && inicial.texto) { st.q.value = String(inicial.texto).split(' - ')[0]; $('.dm-limpiar').style.display = 'block'; buscar(); }
        else if (!tieneInicial) setTimeout(() => st.q.focus(), 200);
      }).catch(() => { if (_estado === st) _sinMapa('No pudimos cargar el mapa.'); });
    });
  }

  function ocultarSugs() { if (_estado) _estado.sugs.style.display = 'none'; }

  async function buscar() {
    const st = _estado;
    if (!st || !st.lugares) return;
    const q = st.q.value.trim();
    if (q.length < 3) { st.sugs.innerHTML = ''; ocultarSugs(); return; }
    const n = ++st.pedido;
    try {
      const { suggestions } = await st.lugares.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: q, sessionToken: st.token, language: 'es', region: 'ar', includedRegionCodes: ['ar'],
        locationRestriction: ZONA,
      });
      if (st !== _estado || n !== st.pedido) return;
      const preds = (suggestions || []).map(s => s.placePrediction).filter(Boolean).slice(0, 6);
      st.sugs.innerHTML = preds.length
        ? preds.map((p, i) => '<button type="button" class="dm-sug" data-i="' + i + '" role="option"><i class="bi bi-geo-alt-fill"></i><span><b>' + esc(p.mainText ? p.mainText.text : p.text.text) + '</b><small>' + esc(p.secondaryText ? p.secondaryText.text : '') + '</small></span></button>').join('')
        : '<div class="dm-sug-nada">No encontramos esa dirección en la zona de envíos. Probá con otra forma de escribirla, o mové el mapa hasta tu casa y escribila abajo.</div>';
      st.sugs.querySelectorAll('.dm-sug').forEach(b => b.onclick = () => elegir(preds[Number(b.dataset.i)]));
      st.sugs.style.display = 'block';
    } catch (e) {
      if (st !== _estado || n !== st.pedido) return;
      st.sugs.innerHTML = '<div class="dm-sug-nada">No se pudo buscar ahora. Mové el mapa hasta tu casa y escribí la dirección abajo.</div>';
      st.sugs.style.display = 'block';
    }
  }

  async function elegir(pred) {
    const st = _estado;
    if (!st || !pred) return;
    ocultarSugs();
    st.q.blur();
    try {
      const place = pred.toPlace();
      await place.fetchFields({ fields: ['location', 'addressComponents', 'formattedAddress', 'displayName'] });
      if (st !== _estado) return;
      const loc = place.location;
      st.mapa.setCenter(loc);
      st.mapa.setZoom(18);
      st.marcado = true;
      st.placeId = place.id || null;
      const t = textoCorto(place);
      st.texto.value = t.texto;
      st.q.value = pred.text ? pred.text.text : t.texto;
      st.error.textContent = t.tieneNumero ? '' : 'Esa dirección no tiene número: mové el mapa hasta tu casa y agregá el número abajo.';
      st.error.style.color = t.tieneNumero ? '' : '#8a5a00';
      if (!t.tieneNumero) st.texto.focus();
    } catch (e) {
      st.error.textContent = 'No se pudo abrir esa dirección. Mové el mapa hasta tu casa y escribila abajo.';
    }
    /* La sesion de busqueda termina al elegir: la proxima busqueda arranca otra */
    st.token = new st.lugares.AutocompleteSessionToken();
  }

  function usarGps() {
    const st = _estado;
    if (!st) return;
    if (!navigator.geolocation) { st.error.textContent = 'Tu navegador no permite usar la ubicación.'; return; }
    const btn = st.velo.querySelector('.dm-gps');
    btn.disabled = true;
    btn.innerHTML = '<i class="bi bi-arrow-repeat"></i> Buscando...';
    navigator.geolocation.getCurrentPosition(pos => {
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-crosshair"></i> Usar mi ubicación';
      if (st !== _estado || !st.mapa) return;
      const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      if (!dentroZona(p)) { st.error.style.color = ''; st.error.textContent = 'Tu ubicación está fuera de la zona de envíos. Buscá la dirección de entrega arriba.'; return; }
      st.mapa.setCenter(p);
      st.mapa.setZoom(18);
      st.marcado = true;
      st.placeId = null;
      st.error.style.color = '#8a5a00';
      st.error.textContent = st.texto.value ? 'Revisá que el pin esté en tu casa y que la dirección de abajo sea la correcta.' : 'Listo. Ahora escribí tu calle y número abajo.';
      if (!st.texto.value) st.texto.focus();
    }, () => {
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-crosshair"></i> Usar mi ubicación';
      if (st === _estado) { st.error.style.color = ''; st.error.textContent = 'No pudimos obtener tu ubicación. Buscá la dirección arriba o mové el mapa.'; }
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
  }

  function confirmar() {
    const st = _estado;
    if (!st) return;
    const texto = st.texto.value.replace(/\s+/g, ' ').trim();
    const detalle = st.detalle.value.replace(/\s+/g, ' ').trim();
    st.error.style.color = '';
    if (texto.length < 4) { st.error.textContent = 'Escribí la calle y el número.'; st.texto.focus(); return; }
    if (st.sinMapa) { cerrar({ texto, detalle, sinMapa: true }); return; }
    if (!st.mapa) { st.error.textContent = 'Esperá que cargue el mapa.'; return; }
    if (!st.marcado) { st.error.textContent = 'Buscá tu dirección arriba o mové el mapa hasta tu casa.'; return; }
    const c = st.mapa.getCenter();
    const p = { lat: c.lat(), lng: c.lng() };
    if (!dentroZona(p)) { st.error.textContent = 'Ese punto está fuera de la zona de envíos (Villa Allende, Mendiolaza y alrededores).'; return; }
    cerrar({ texto, detalle, lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)), placeId: st.placeId });
  }

  /* Sin mapa (clave rechazada, sin conexion con Google): se deja escribir la direccion y
     el pedido sigue como siempre. Nunca se frena una venta por el mapa. */
  function _sinMapa(motivo) {
    const st = _estado;
    if (!st || st.sinMapa) return;
    st.sinMapa = true;
    const m = st.velo.querySelector('.dm-mapa');
    m.innerHTML = '<div class="dm-aviso-mapa"><div><i class="bi bi-map" style="font-size:1.8rem;display:block;margin-bottom:.4rem"></i>' + esc(motivo) + '<br>Escribí tu dirección abajo y te confirmamos el envío por WhatsApp.</div></div>';
    st.velo.querySelector('.dm-buscar').style.display = 'none';
    st.ok.textContent = 'Usar esta dirección';
    if (!st.texto.value) st.texto.focus();
  }

  function cerrar(res) {
    const st = _estado;
    if (!st) return;
    _estado = null;
    clearTimeout(st.timer);
    document.body.style.overflow = st.previoOverflow;
    st.velo.remove();
    st.resolve(res);
  }

  /* Texto que se guarda en el pedido: "Calle 123 - Depto 4" */
  function textoCompleto(r) { return r ? (r.texto + (r.detalle ? ' - ' + r.detalle : '')) : ''; }

  window.DirMapa = { abrir, textoCompleto, dentroZona, cerrar: () => cerrar(null) };
  estilos();
})();
