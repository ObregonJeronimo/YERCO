# YERCO — Pendientes

## ▶ LEER PRIMERO — estado al 11/12/2026 y pendientes en orden

Árbol: `main`, todo commiteado y pusheado (ver `git log -1`), salvo `publicaciones/` (el reel,
fuera del repo a propósito). Producción (yerco.ar) = lo último de `main`.

**HECHO (07/12, mejoras 11/12, en producción): APP DE REPARTOS** (`/repartos`: repartos.html + repartos.js +
sw-repartos.js + repartos.webmanifest + img/repartos-*.png; acceso en el menú del panel).
Pedidos web con envío en "pendiente"/"confirmado" en un mapa (Leaflet + OpenStreetMap), elegir
los del viaje, "Armar ruta" (tiempos reales de OSRM, prueba todos los órdenes hasta 8 paradas;
sin OSRM, línea recta con aviso), "Navegar en Google Maps" (link sin clave de API, de a 4
paradas) y por parada: Ir / Mensaje (WhatsApp con plantillas de config/repartos, editables
desde la app) / Llamar / Entregado (con Deshacer; dispara los puntos igual que el panel).
Ubicación: Nominatim desde el navegador, se guarda en el pedido (`geo`, `geoNoEncontrada`);
si no aparece, "Ubicar a mano" tocando el mapa. Salida = GPS del teléfono, NUNCA se guarda.
Probado en local con pedidos inventados (Nominatim y OSRM reales) y en producción (11/12).

**▶ PENDIENTES (11/12):**
1. Prueba real con teléfonos: Joaco hace un pedido con envío desde Android y desde iPhone
   (mapa del checkout), y lo ve en /repartos con "Punto marcado por el cliente".
2. Mensajes automáticos desde el número de atención de YERCO: necesita WhatsApp Cloud API
   (coexistencia con la app WhatsApp Business, plantillas aprobadas por Meta, ~USD 0,03 por
   mensaje de utilidad fuera de la ventana de 24 h). Falta que el dueño diga si el número está
   en WhatsApp Business o en WhatsApp común.
3. APK de /repartos (opcional, la PWA ya se instala desde el navegador): PWABuilder o
   Bubblewrap; para pantalla completa hay que publicar /.well-known/assetlinks.json con la
   huella de la firma.
4. Panel (lo hace el dueño): precios viejos sin redondear, usar una vez "Redondear".

**HECHO 11/12 (pusheado y verificado en yerco.ar): DIRECCIÓN CON GOOGLE MAPS EN EL CHECKOUT** (`mapa-direccion.js`).
Con envío, la dirección se elige SIEMPRE en un mapa de Google (búsqueda Places limitada a la zona
de api/envio.js + pin fijo al centro que se ajusta moviendo el mapa + "Usar mi ubicación" +
piso/depto). El pedido lleva `geo {lat,lng,dir,fuente:'cliente',placeId}`: /api/envio cobra por
ese punto (sin Nominatim) y /repartos lo usa directo. Las direcciones guardadas también llevan
lat/lng; las viejas sin punto piden marcarlo una vez (checkout y Mi cuenta). Si Google Maps no
carga, deja escribir la dirección y el envío queda "a confirmar" como antes (nunca frena la venta).
Clave de navegador en el proyecto yerco-bb620 ("YERCO tienda - Maps checkout"), limitada a
yerco.ar, www.yerco.ar y localhost:5173 y solo a Maps JavaScript + Places (New); topes diarios
en Google Cloud: 2000 autocompletados, 500 detalles de lugar, 1000 cargas de mapa; búsquedas de
texto, cercanas y fotos en 0. Para probar en otro puerto hay que agregarlo a la clave.
Repartos además guarda quién entregó (`entregadoPor`) y recalcula solas las horas de llegada.

**HECHO (30/11, verificado 07/12): REINICIO DE PUNTOS** (corte 30/11 18:46; al 07/12 ninguna cuenta sumó todavía) (pedido del dueño: todos a 0, suman solo las
compras desde hoy; sin regalo de bienvenida). Orden:
1. `firebase deploy --only functions:puntosVenta,functions:puntosEstadoPedido` (corte en
   `config/puntosCorte.desde`: ventas creadas antes no dan ni sacan puntos) + `git push`.
2. Recien despues: `node functions/reinicio-puntos.js --ejecutar` (local, sin commitear; sin
   `--ejecutar` solo muestra). Copia en `respaldos/` (ignorado por git), pone el corte, regalo a 0
   y borra puntos/{uid} con sus movs. En seco (30/11): 52 cuentas, 6.361 pts, 60 movs.
3. Verificar en el panel que Puntos quede en 0 y que Joaco use "Marcar entregado".
El permiso de la sesión bloquea `firebase deploy` y `git push`: darle el comando al usuario (▶).
La sección Puntos del panel se rehízo (Resumen "De dónde salen esos puntos"; tabla Tiene / Por
compras / Regalados / Usó / Vence).

### ▶ EN CURSO (30/11) — Lista de Joaco + "no funcionan los puntos"

**Lista de Joaco (30/11), hecha en código y probada en local / emulador:**
1. Sellos sobre la foto (`sellos` en el producto, chips en el formulario, `admin-sellos.js`;
   `config/sellos` para los nuevos). Etiquetas PROPIAS, no logos oficiales (decisión del dueño:
   el Sin TACC de ANMAT y Kosher solo para certificados).
2. Regalo de bienvenida: `bonoBienvenida` en config/puntos (Puntos → Configuración → paso 4);
   cuentas nuevas: Cloud Function `bonoBienvenidaAlta`; las ya registradas: botón "Dárselo ahora
   a los N clientes". Mov `bono_bienvenida` (nunca dos veces). Cartel con el texto exacto de
   Joaco (una vez por cuenta y dispositivo). Pedido mínimo $30.000 = freno a cuentas truchas.
3. "Copiar todo" en Pendientes: productos de todos los pedidos pendientes sumados por id.
4. Subcategoría "Otros" calculada (sin tocar productos) en categorías que ya tienen subcategorías:
   eran 155 productos que solo se veían en "Todo".
5. Filtro por subcategoría al lado de la categoría en Productos del panel.
6. Precios siempre redondeados (roundPrice) en todos los caminos que guardan precio.
**En producción (30/11):** todo lo de la lista + funciones (`bonoBienvenidaAlta`) desplegadas.
**Falta (panel, lo hace el dueño):** Puntos → Configuración → paso 4: poner 100, Guardar y tocar
"Dárselo ahora a los N clientes". Precios viejos sin redondear: usar una vez "Redondear".
**"No funcionan los puntos" — RESUELTO (30/11):** funcionaban; los pedidos web no sumaban porque
quedan en "Confirmado" al pasarlos a venta y nadie los marcaba "Entregado" (la regla que pidió el
dueño). Se agregó en cada tarjeta de pedido web ya convertido el aviso + botón "Marcar entregado"
(commit 81e7d5b, pusheado). Pedido #75: se le restaron los 34 puntos manuales
de Joaco y se marcó entregado -> la función le acreditó 34 automáticos (saldo igual, sin doble).
Diagnóstico de solo lectura: `node functions/diag-puntos.js` (local, no se commitea ni despliega).
Prueba completa: `functions/test/prueba-puntos.js` (37 casos en el emulador, ver cabecera).

### (05/11) — Programa de puntos + "Mi cuenta" nueva

Pedido del dueño: perfil del cliente más lindo, puntos por compra que se usan como descuento en la
siguiente (toggle "Usar mis puntos" PRENDIDO por defecto en el checkout, mostrando el % que
representa; botón al lado a una tienda de canjes; apagándolo no gasta puntos), y una sección
"Puntos" en el panel con configuración y tienda de canjes (productos con valor en puntos).

**Decisiones (05/11):** cada punto vale $ fijo (no % escalonado) · se acreditan cuando la VENTA
está "Pagó" Y su pedido web está "Entregado" (pedido del dueño: si no, el cliente pedía, Joaco lo
pasaba a venta —que viene "Pagó" por defecto— y usaba los puntos en otra compra sin haber
recibido ni pagado la primera; si el pedido vuelve atrás, se borra sin entregar, la venta pasa a
"No pagó", se edita o se borra, se ajustan solos; ventas de mostrador: alcanza con "Pagó") · no son
retroactivos (todos arrancan en 0; ajuste manual desde el panel) · vencen si pasan X meses sin
comprar (configurable).

**Diseño:**
- El saldo NO lo escribe nunca el navegador (el pedido y su total los arma el cliente y se pueden
  tocar desde la consola). `puntos/{uid}` (saldo, ultimaCompra, canjes por premio) + subcolección
  `movs` (gano/uso/devolucion/ajuste/vencimiento). Lee el dueño y el admin; escriben las Cloud
  Functions (Admin SDK) y el panel.
- Config en `config/puntos` (activo, probadores, pesosPorPunto, valorPunto, minimoParaUsar,
  topePorcentaje, mesesVencimiento, combinarConCupon). Premios en `puntosPremios` (producto,
  puntos, activo, límite por cliente).
- Pedido: el cliente manda `puntosUsar`, `puntosDescuento` y los canjes (items a $0 con
  `canje:true`); la función `procesarPuntosPedido` revalida en transacción contra el saldo y la
  config y descuenta, o marca `puntosEstado:'rechazado'` + `revisarPuntos`. Pedido borrado sin
  venta → devuelve. Venta (onWritten) → acredita / ajusta / devuelve. Vencimiento: función
  programada.
- El envío gratis se calcula ANTES de los puntos (si no, usar puntos te puede sacar del envío
  gratis). Productos canjeados a $0: arreglar `descontarStockPedido` (los marcaría "bajo costo")
  y la conversión a venta (los cobraría a precio de lista).
- Arranca APAGADO con modo "solo probadores"; se prende recién después de probarlo en yerco.ar.
- Términos del programa en politicas.html.

**Orden:** 1) reglas + funciones · 2) panel (sección Puntos, pedidos y ventas) · 3) tienda
(checkout, "Mi cuenta" con pestañas, términos) · 4) prueba en producción en modo probador.
Avisar antes de cada push y de cada deploy de reglas/funciones.

**Estado (05/11):** 1-3 HECHOS en código y probados en local con datos simulados (PC y 360 px).
Archivos: `functions/puntos.js` (+ arreglos de canjes a $0 y Telegram en `functions/index.js`),
`firestore.rules`, `admin-puntos.js` + sección/modales/estilos en `admin.html` (también pedidos,
conversión a venta, totales de venta y comprobantes), bloque "PROGRAMA DE PUNTOS" y "MI CUENTA" en
`app.js`, modal `modalCuenta` + `ptTiendaModal` en `index.html`, estilos al final de `huerta.css`,
sección 10 en `politicas.html`. Pedido del dueño: NO recomendar un premio puntual; la tienda de
canjes muestra todos los premios que carga el admin.
**En producción (05/11):** reglas, las 5 funciones de puntos (incl. `puntosEstadoPedido`), tienda
y panel. Programa APAGADO, sin probadores ni premios cargados. También: el carrito dice cuántos
puntos suma, pantalla de "pedido confirmado" con camioncito, seguimiento animado en Mis pedidos.
Probado de punta a punta en el EMULADOR (35/35; script en el scratchpad de la sesión,
prueba-puntos.js; ojo: el emulador necesita `require('firebase-admin/firestore').FieldValue`
en index.js para que descontarStockPedido ande ahí, en producción anda como está).
Los deploys de funciones los corre el dueño (el permiso de la sesión bloquea `firebase deploy`).
**Falta:** prueba visual en yerco.ar con la cuenta del dueño como probador (Puntos →
Configuración → Agregarme): cargar premios, regalarse puntos, pedido con toggle y canje, pasarlo
a venta y a "Entregado", ver que acredite; borrar y ver que devuelva. Después prender el programa.

**HECHO (27/10): mejora visual de descripción e info nutricional en la ficha.** Viñetas "• " →
lista, "Conservar…" en recuadro, info nutricional → tabla (una columna por cada "POR …", así las
40 con porción y 100 g quedan en una sola tabla), ingredientes y alérgenos en recuadros, nota
chica. Lógica en `api/_lib/ficha-texto.js` (servidor) y su gemela `fichaDescHtml`/`fichaVnHtml`
en `app.js` (ventana del producto): si se cambia una, cambiar la otra. Estilos `.ft-*` en
`huerta.css`. Lo que no sigue el formato sale como antes, con saltos de línea.
**Siguiente:** punto 00, "Siguiente en SEO" (reseñas en Google cuando la ficha esté verificada).

### 00. EN CURSO (26/10) — SEO básico (como la landing de Deft)
Reglas del dueño: avisar antes de cada push; Search Console, GA4 y Google Business **a nombre del
dueño** (su cuenta de Google), con deftinternal@gmail.com agregado como administrador. La dirección
personal del dueño es PRIVADA: no va en ningún archivo, commit ni memoria.
- **HECHO y en producción:** `5e9dc5c` robots.txt + `/sitemap.xml` dinámico (780 URLs, 777 fichas),
  canonical y JSON-LD GroceryStore (Tablada 16, tel. 351 531 4675 = el teléfono de YERCO, confirmado
  26/10), fichas con canonical/descripción propios, `analytics.js` (GA4 inactivo sin ID);
  `7a52ef1` título "Yerco Dietética en Villa Allende | Productos naturales con envío" y descripción
  A (elegidos por el dueño). **IndexNow avisado 26/10: 780 URLs → 200** (la 1ª vez da 403
  "SiteVerificationNotCompleted": normal, reintentar al minuto). Clave
  `9cc5edb2986bf2a105f8c1b671da84bc.txt`; aviso = POST api.indexnow.org/indexnow con las URLs del sitemap.
- Vercel SÍ despliega (equipo Pro de Joaco): no avisa a GitHub, y `curl` puede leer copias viejas
  del CDN (`X-Vercel-Cache: HIT`, `Age` grande): verificar con `?v=<random>`.
- **HECHO 26/10 (con la cuenta de Google de Joaco):** Search Console verificada por meta tag
  (`b372f53`), sitemap enviado (al principio dice "No se ha podido obtener": normal en propiedad
  nueva, el sitemap da 200 a Googlebot; mirar en unos días), indexación de la portada pedida,
  deftinternal = Propietario. GA4: ya existía la propiedad "YERCO Web" (cuenta yerco-bb620, creada
  por Firebase): `G-X7BBER2RD3` puesto en `analytics.js` (`58d66d0`), deftinternal = Administrador.
  Google Business: ficha "Yerco Dietética" creada (Tienda de alimentos naturales, Tablada 16,
  351 531 4675, yerco.ar, zona Villa Allende y Mendiolaza); deftinternal invitado como
  Administrador (tiene que aceptar desde su correo).
- **Yerco NO tiene local:** Tablada 16 es el kiosco del padre de Joaco, solo punto de retiro. La ficha
  quedó como negocio de zona de servicio ("sin ubicación, solo envíos"); la dirección de verificación
  la cargó el usuario y no es pública. La web (`a2420c3`) declara OnlineStore sin dirección ni horario
  y el pie dice "Retiro: Tablada 16". No volver a poner Tablada 16 como dirección del negocio.
- **Falta:** terminar la verificación de la ficha (video donde se arman los pedidos); fotos en la ficha.
- **Posicionamiento (`5261745`, 26/10):** `/producto/:slug` ahora trae el contenido de la ficha en el
  HTML (antes era la portada con otro título) + Product/BreadcrumbList, y 404 noindex si no existe;
  `/categoria/:slug` nuevo (17 categorías, textos en `api/_lib/seo.js` → CATEGORIAS; si se crea una
  categoría nueva tiene página sola con texto genérico); portada con texto + preguntas frecuentes
  (entre `<!--HOME_ONLY_START/END-->`, las otras páginas lo sacan); sitemap con categorías.
  El dominio de las previews de Vercel no carga el catálogo (App Check solo permite yerco.ar): ahí
  solo se puede ver lo que arma el servidor.
- **Descripciones e info nutricional (26-27/10, cargado directo en Firestore con la CLI de Firebase
  de jeroobregon03, queda en Historial):** investigado y después corroborado producto por producto
  contra fabricantes, rótulos en Open Food Facts y USDA. Visibles: 774/777 con descripción, 477 con
  info nutricional, todo en el formato de la tienda y SIN emojis (viñetas "• "). Info nutricional
  siempre "PORCIÓN: / INFORMACIÓN NUTRICIONAL POR PORCIÓN: / 10 líneas / [INGREDIENTES] /
  [ALÉRGENOS]"; la tienda agrega sola "Valores aproximados de referencia". Se sacaron sellos sin
  respaldo (sin TACC, vegano, sin azúcar), promesas de salud y datos de infusión preparada en tés.
  Trabajo y fuentes en el scratchpad de la sesión (desc/rev/rres*.json, campo `fuentes`).
  **Decisiones del dueño (27/10):**
  - NO sacar los sellos "sin TACC" que trae el proveedor: se repusieron ("• Sin TACC." primera
    viñeta) en 14 productos (Kony, Quinoa Pop arándano, bombones Pizarro, fideos de arroz morrón,
    galletas de arroz bañadas, Silk chocolate, Mula equilli, Trever, Reishi, Melena de león, yerba
    Kalena tradicional). Papas en tubo no: el texto decía que CONTIENE gluten.
  - Mermeladas La Tranquilina (14) y maca Kallpa (2): SIN descripción ni info nutricional (ANMAT
    prohibió en 2020 las La Tranquilina con RNPA 16006087 y en 2016 la maca Kallpa); se siguen
    vendiendo. Copia de lo que tenían: scratchpad de la sesión, desc/rev/copia-tranquilina-kallpa.json.
  - Sin descripción (no se encontró qué son): Suplemento nutritivo 0.44, Calcio cubano, Galletas
    Molinos del Bosque integrales.
  - Stevia líquida Trever (el rótulo publicado no tiene sucralosa), Edulkony (sí tiene sucralosa),
    té rojo (pu-erh o rooibos), psyllium (semilla o cáscara), suplementos Incaico/Salutaris
    (cápsulas o comprimidos).
- **▶ PRÓXIMO PASO (27/10, después del clear):** la mejora visual de abajo.
- **PENDIENTE (pedido 26/10, después de la revisión de descripciones):** mejorar visualmente cómo se
  ven la descripción y la información nutricional en la ficha del cliente (modal de app.js
  `pdm-section`/`pdm-nutritional` y la ficha del servidor `.seo-desc`/`.seo-vn`). Sin emojis: las
  viñetas quedan como líneas que empiezan con "• " y la info nutricional en formato "PORCIÓN: /
  INFORMACIÓN NUTRICIONAL POR PORCIÓN: / 10 líneas / INGREDIENTES / ALÉRGENOS" → se pueden
  dibujar como lista y tabla.
- **Siguiente en SEO:** con la ficha verificada, botón "Dejanos tu reseña en Google" en resena.html
  (necesita el link de reseñas de la ficha); pedir reseñas a los clientes; misma info y link a
  yerco.ar en Instagram/WhatsApp Business; mirar Search Console en 1-2 semanas.

### 00b. HECHO (26/10) — pedidos de Joaco (WhatsApp)
`ccae78a` descuento por producto en $ o %; `f4d3e9c` pagó / no pagó en todas las ventas y la
campana avisa de las impagas de más de 7 días; `bf4688c` envío por distancia (`api/envio.js`,
OpenStreetMap, línea recta; hasta 5 km $2.000 y +$500 por km empezado; se configura en
Configuración > Costo del envío; si no encuentra la dirección cobra el base y marca "Envío a
confirmar").
- El punto de salida de los envíos va SOLO en la variable `ENVIO_ORIGEN` ("lat,lng") de Vercel,
  nunca en archivos. Sin la variable, todo sigue con el costo fijo.

### 0. HECHO (13-14/10) — pedidos del socio (WhatsApp)
| Commit | Qué |
|---|---|
| `8483c5a` | **bug**: abrir o guardar un producto le sacaba el redondeo al precio (openModal y saveProduct recalculaban costo×% sin redondear). Ahora se respeta el guardado; si se toca costo o %, recalcula y redondea con `roundPrice` |
| `c250f47` | Agrupar: **sugerencias automáticas** (nombre igual salvo cantidad y envase PET/VIDR/BIDO…; familias de "Asociar gramajes" primero), texto del botón hasta **14** caracteres (antes 6), y el botón de fila "Asociar gramajes" pasa a ser **Agrupar** (`openAgruparDesde`). Crear grupo borra `gramajePadreId` |
| `c0ec977` | tienda: precio/cantidad alineados en todas las tarjetas (nombre con alto fijo de 3 renglones); "Base" → cantidad del nombre |
| `9499c56` | "Costo %" → **Cambiar %**: muestra el % de hoy, opción "Fijar en", % editable por producto en la vista previa |
| `393aa05` | barra de Productos: lo ocasional (Importar/Exportar Costos, PDF M, huérfanos) en un menú **Más** |
| `785be32` | **carrito rediseñado**: metas mínimo/envío gratis, línea con presentación, c/u, descuento y subtotal, Deshacer al quitar, "Te puede interesar", resumen con ahorro/envío/total (igual al checkout) |

- **Falta (necesita sesión de admin):** mirar las sugerencias de Agrupar con los ~894
  productos reales (cuántas salen, si hay alguna mal) y, si el dueño quiere, saber qué
  botones de "Más" no se usan nunca (el Historial lo dice; no hay credencial de servidor).
- **Banco del panel:** `gen-banco-admin.py` (scratchpad de la sesión del 13/10) = `admin.html`
  actual + el Firebase falso de las líneas 778-1108 del `_test-admin.html` viejo + productos de
  prueba (Del Olivo, Seis Marías, familia de gramajes del coco, precio redondeado). El falso
  ANOTA las escrituras en `window.__writes` pero no las aplica (al recargar vuelve todo).
- **Banco de la tienda:** el carrito vive en UNA línea de `index.html` (`id="cartSidebar"`);
  si se cambia, copiar esa línea igual a `_test-huerta.html`.

### 1. HECHO (08/10) — verificación integral "¿está todo bien en yerco, ecommerce y admin?"
Medido en producción (yerco.ar) con sesión de admin y de cliente, PC y 360 px. Resultado: todo
funciona; se encontraron y arreglaron 4 cosas (en producción y verificadas en yerco.ar):

| Commit | Qué |
|---|---|
| `4796291` | la cinta verde dejaba un hueco vacío en pantallas > ~1290 px (solo 2 copias del texto); ahora repite el texto hasta cubrir el ancho |
| `c1faaf1` | orden A-Z comparaba el nombre interno ("-Del Olivo- AC OLIVA…") y no `nombreMostrado`; y botón **Vaciar** del carrito rediseñado (pastilla + confirmación dentro del carrito en vez del `confirm()` del navegador; oculto con carrito vacío) |
| `ba5e1b7` | la confirmación de vaciar contaba unidades ("9 productos") y el checkout productos ("2 productos") |

- **Tienda sin sesión:** /politicas, /mayoristas, /resena OK en PC y 360 (sin errores ni desborde;
  /resena sin token muestra "Link inválido", correcto). 360 px sin desborde. Ficha, buscador (y
  "No se encontraron productos"), precio ↑/↓, A-Z/Z-A, paginación, subcategorías en celular: OK.
  Sin sesión "Agregar" manda al login de Google (esperado).
- **Tienda con sesión (cliente):** agregar, +/−, contador, carrito, Vaciar (cancelar y vaciar),
  checkout con datos precargados, envío $2.000 / retiro sin cargo, totales correctos, 360 px OK.
  No se confirmó ningún pedido; el carrito de la cuenta quedó vacío como estaba.
- **Panel (admin):** las 15 secciones cargan sin errores de JS. Ventas oct = 7 / $323.417 y
  Estadísticas coincide (local $154.144 + web $169.273). Factura abre bien; `_fcCargada===true`,
  `termicaAncho=100`, `termicaAlto=150`. El botón de la Térmica en el modal se llama **"Pedido web"**.
- **Queda:** probar en un celular REAL — el dueño dijo (08/10) que ya probó y está todo bien.
- **OJO para próximas verificaciones:** con el panel del navegador integrado oculto, las
  transiciones/animaciones de CSS quedan congeladas en el tiempo 0 (medir con
  `getAnimations().forEach(a=>a.finish())` antes de leer alturas, si no dan valores falsos).
  Y `localhost:5173/` (sin `_test-`) es la tienda con el Firebase REAL y comparte localStorage
  (carrito) con el banco.

### 2. HECHO (08/10) — decisiones del dueño
| Commit | Qué |
|---|---|
| `ef0e17b` | sacado el control "velo blanco del hero" (panel: campo, vista previa y default; tienda: ya no lo aplica). El `heroVelo` viejo queda en `config/siteContent` sin uso (guardar usa merge) |
| `e11d042` | el Instagram escrito en el código era `@yerco.diet`; la cuenta es **@yerco.va** (link del pie, respaldo de factura y del Editor Web) |
| `0ca86c6` | respaldos de textos (`SC_DEFAULTS` del panel e `index.html`) iguales al contenido real: tildes y "800 productos" |

- **Textos del Editor Web corregidos y GUARDADOS desde el panel** (Firestore `config/siteContent`):
  dietética, ¿Quiénes somos?, más, Selección, Amplio (sin tilde), Más, Mejorá, Comenzá, más,
  Córdoba, Sáb. Verificado en yerco.ar.
- Sección **Clientes**: el dueño pidió DEJARLA (por las dudas), aunque hoy esté vacía.
- **Lienzo vacío** "YERCO — Propuestas visuales" (claude.ai): BORRADO a pedido del dueño. Queda
  el de las maquetas, "Propuestas visuales YERCO".
- **Factura**: no hay datos escritos a mano que pisen la config (solo el respaldo, ya alineado).

### 3. Reel publicitario — NUEVA DIRECCIÓN (08/10): v3 motion graphics, esperando elección de sonidos
La versión con personaje 2D **no le gustó**. Pidió: **solo Three.js + interfaces, motion graphics,
SIN personajes**; objetos 3D sí, todo **minimalista, estilo caricatura, natural**. Y para los SFX:
**más de 5 opciones por sonido**, en un **HTML local** para elegir y mandar un mensaje con lo elegido.
- **Hecho:** `publicaciones/reel-yerco/fuente3/` (index.html + reel.js, nuevo de cero; `fuente/` = la
  versión del personaje, intacta). Render → `reel-v3-mudo.mp4`, con voz → `reel-v3-voz.mp4` (38 s).
  Se mantienen la voz (`voz_final.wav`) y los tiempos/subtítulos del guion.
- **Sonidos:** `sfx/generar.py` sintetiza (numpy/scipy, sin bancos externos) 21 sonidos × 6
  variantes + 5 músicas → `sfx/<cue>/`, `sfx/musica/`, `sfx/catalogo.js(.json)` (con los tiempos de
  cada sonido en el video). **`elegir-sonidos.html`** (abrir con doble clic): pasa el video y suena
  lo elegido en su tiempo, música sincronizada, volúmenes, notas, subtítulo con/sin "boludo", y
  arma el mensaje para pegar. **Esperando ese mensaje del dueño.**
- **Siguiente:** con el mensaje, mezclar (voz + SFX elegidos en sus tiempos + música con
  ducking bajo la voz) → `reel-v3.mp4`; aplicar comentarios del video si los hay. El "ierco" de la
  línea 3 sigue en la voz (no se tocó).

## Sesión 08/10/2026 — diseño "Huerta" + factura térmica (HECHO, en producción)

| Commit | Qué |
|---|---|
| `a939edb` | diseño "Huerta" de la tienda (PC y celular), elegido entre 3 maquetas |
| `9294558` | en el celular las tarjetas con muchas presentaciones desbordaban la pantalla |
| `40100bc` | la factura Térmica salía 80 mm en vez de 100×150 cuando no se leía la config |

**Huerta:** capa visual en `huerta.css` (→ `huerta.min.css`, ya en `npm run build`), cargada
DESPUÉS de styles/toolbar/footer-dev. Repunta los tokens viejos (`--color-primary`, etc.), así
que carrito/checkout/ficha/modales cambian solos. En `app.js`: íconos de categoría por palabra del
nombre (`huIconoCategoria`), subcategorías en `#subFiltersHost`, `huPlatos()` (2 populares con foto
en la portada), `huCinta()` (cinta armada con textos del panel + envío gratis de la Configuración,
para no meter datos a mano), contador del carrito que salta. Fuentes: Bricolage Grotesque + Figtree.
- El control "velo blanco del hero" del Editor Web no hacía nada con Huerta: sacado el 08/10 (`ef0e17b`).
- **OJO al poner overflow:visible en un item de grilla:** sin `min-width:0` el item no se achica por
  debajo de su contenido. Con datos reales (6 presentaciones) desbordaba el celular; el banco no lo
  mostraba porque sus productos tienen pocas. Probar SIEMPRE el layout también contra yerco.ar.
- Banco de la tienda nueva: `_test-huerta.html` (lo regenera `gen-banco-huerta.py` del scratchpad:
  index.html + el Firebase falso de `_test-tienda.html` + productos/fotos reales públicos).
- Maquetas de las 3 propuestas: artifact "Propuestas visuales YERCO" (claude.ai). Quedó además un
  lienzo de diseño vacío creado por error ("YERCO — Propuestas visuales"); el dueño puede borrarlo.
- Playwright para renders está en el Python del SISTEMA (`python`), no en los venvs del reel.

**Factura más chica (reporte del socio):** `loadFacturaConfig()` leía `config/factura` una sola vez
al entrar y se tragaba el error; si App Check estaba caído en ese momento, toda la sesión usaba los
valores de respaldo del código, que eran los de Brotes (80 mm, alto libre). Ahora el respaldo es
100×150, reintenta 3 veces y `showFactura` vuelve a probar. Medido en el banco forzando el fallo.
En Firestore, `config/factura` tiene termicaAncho=100 / termicaAlto=150 (sin cambios desde 05/2026).

## Reel publicitario de YERCO (05/10/2026) — HISTORIA; el estado actual (v3, 08/10) está en "LEER PRIMERO", punto 3

Anuncio para Instagram (9:16) que cuenta una compra en YERCO con un personaje. Hubo una
primera versión ARMADA y entregada (`reel-yerco.mp4`, 38s, con voz), pero el dueño pidió
**REHACER el video** con otro enfoque (ver abajo). **Todo vive en
`C:\Users\Usuario\Documents\YERCO\publicaciones\reel-yerco\` (NO commiteado, a propósito).**

### ⚠ NUEVA DIRECCIÓN (05/10) — REHACER con personaje 2D (lo que hay que hacer AHORA)
El personaje en **2D** (más fácil de dibujar y de **controlar emociones y movimiento**, bien
**frame por frame**), NO 3D. La **caja 3D voladora de la entrega le gustó** → mantenerla pero mejorarla.
Historia (dictada por el dueño):
- Personaje **sentado en el sillón con el celular en la mano**. **Toma cinematográfica de la mano
  agarrando el celu y mirando la hora**. Habla solo (líneas 1-2): "no, qué tarde que es… encima tengo
  que ir a la dietética, se me hizo tarde y encima hay mucho tráfico".
- **Cambio a close-up cinematográfico de su cara** (como triste) al decir eso.
- Aparece el **NARRADOR = una bola/círculo de luz voladora**, semi-transparente (opacidad alta, que NO
  sea tan luminosa), que **mueve la boca al hablar**. El personaje y la bola **se miran** (eye contact).
  La bola es pj2 (voz femenina ya hecha).
- Conversación **vívida**: el personaje habla solo y después con el narrador; **emociones marcadas**,
  cada movimiento/emoción pensado y **detallado frame por frame**.
- Entrega: **mantener la caja 3D voladora** pero MEJORAR: (a) la **puerta se veía tosca** → prolijarla;
  (b) la caja tenía una **"Y"** → ponerle el **logo de YERCO**; (c) **más margen/encuadre** para que se
  vea bien cómo llega el pedido y cómo el personaje se **impresiona**; ahí dice (línea 7) "gracias,
  gracias Yerco, me salvaste la vida".
- **Subtítulos muy bien escritos y BIEN TIMEADOS**, con el guion exacto (el de más abajo, el que el dueño
  reemplazó al original). Reusar la **voz ya hecha** (pj1 = su voz limpia; pj2 = Seed-VC femenina) y las
  **capturas reales de la UI** (`img/`). Resultado **terminado, limpio y revisado**.
- Técnica sugerida: 2D con canvas/SVG para personaje+narrador (fácil de controlar), + Three.js solo para la
  caja/entrega; o todo en canvas 2D + un cacho 3D. Mantener el pipeline de render frame-por-frame (abajo).

#### ✅ Rehecho el 05/10 (primera versión nueva, entregada para revisar) → `reel-yerco.mp4` (38s)
`fuente/index.html` + `fuente/reel.js` **reescritos de cero** con el nuevo enfoque. Lo que hay:
- **Personaje 2D** dibujado a mano en canvas (`persona()`), expresión 100% por parámetros (ceja, párpado,
  pupila con mirada, boca por "viseme"): enojado→triste→escéptico→esperanzado→impresionado→feliz.
  Lip-sync y subtítulos salen de la MISMA tabla `LINES` (mismos tiempos que la voz), así calzan solos.
- **Escenas**: (1) living, plano general→**inserto cine de la mano con el celu "19:48 / se te hace tarde"**
  →plano medio (línea 1); (2) **primer plano triste** (línea 2); (3) **dos-tomas con el narrador**
  (línea 3); (4) **teléfono 2D con las capturas reales** adentro, scroll/agregar/confirmar (líneas 4-5);
  (5) **cielo, la caja 3D vuela** (línea 6a); (6) **casa: la caja aterriza en el umbral y el pj se
  impresiona + agradece** (línea 6b-7); (7) **cierre de marca** con el wordmark real (línea 8).
- **Narrador = bola de luz** (`bola()`): orbe verde semi-transparente (opacidad alta, glow bajo), carita
  con **boca que se abre al hablar**, ojos que miran al pj (eye-contact). Chispitas orbitando.
- **Caja 3D mejorada** (Three.js en un 2º canvas `#gl` transparente ENCIMA del 2D): etiqueta con el
  **logo real** (`img/logo-badge.png`, recortado de `img/logo-yerco-light.png` del repo), puerta
  2D prolija (franja escorzada, no tosca), **encuadre amplio** para ver llegar el pedido y la reacción.
  La caja se calza con el dibujo 2D vía `screenToWorld()` (unproject al plano z=0).
- **Logos** copiados a `fuente/img/`: `logo-badge.png` (lima s/verde, para la caja) y
  `wordmark-dark.png` (para el cierre). El cierre quedó sobre crema con el wordmark real.

**OJO / gotchas medidos esta sesión:**
- **Playwright NO está en los venvs**, está en el **Python del sistema** (`python` a secas = Python312).
  Correr el render con `python render.py ...`, NO con `../.venv/Scripts/python`.
- **`render.py` ya antepone el directorio padre a `--salida`.** Pasar `--salida reel-yerco-mudo.mp4`
  (sin `../`) o nada. Si le pasás `../reel-yerco-mudo.mp4` el archivo cae en `publicaciones/` y el mux
  toma el viejo (me pasó). Verificado con el timestamp del mp4.
- La `voz_final.wav` final quedó en `reel-yerco/voz_final.wav` (raíz), es la que usa el mux.
- El render completo (sub 6, grano 1.5) tarda ~5,5 min; una pasada rápida de chequeo es `--sub 1 --grano 0`.

**Falta (para cuando el dueño revise):** su visto bueno al corte; posibles ajustes de actuación/tiempos
(si cambian tiempos, reajustar `LINES` en `reel.js` **y** `TL` en `montar.py` para que la voz siga calzando);
música/SFX de cama es opcional. La 1ª versión 3D vieja (reel.js/index.html + sus mp4) **quedó pisada** al
reescribir; como `publicaciones/` no está en git, no se recupera — pero era la versión que el dueño pidió
descartar, así que está bien.

### El pipeline (copiado del reel de DEFT, ver sesión "Deft control" en redesDEFT)
Render **frame por frame a MP4**, NO grabación de pantalla. En `reel-yerco/fuente/`:
- `index.html` + `reel.js` — Three.js (módulos ESM desde cdn.jsdelivr `three@0.170`, addons:
  RoundedBoxGeometry, RoomEnvironment, EffectComposer/UnrealBloomPass/OutputPass). ACES tone
  mapping, bloom, sombras. Personaje **con cápsulas** (`makeChar`), cara por CanvasTexture
  (ojos/cejas/boca + parpadeo). Teléfono 3D con **las pantallas REALES de YERCO** como textura
  (anisotropía + mipmaps = sin "serruchos"). Expone `window.renderAt(t)`, `window.DUR`, `window.__listo`.
- `render.py` — Chrome headless llama `renderAt(t)` por cuadro (subcuadros = **motion blur 180°**,
  viñeta, grano) → ffmpeg H.264. **Necesita el server**: `python -m http.server 5270 --bind 127.0.0.1`
  en `fuente/`. Correr: `../.venv/Scripts/python render.py --salida reel-yerco-mudo.mp4` (desde fuente/).
- Salidas en `reel-yerco/`: `reel-yerco-mudo.mp4` (sin voz) y `reel-yerco.mp4` (final con voz).

**Re-timeo por "time-warp"** (en `reel.js`): el visual se diseñó a ~29s y se estira a **38s** con
`remap(nt)` (tablas `OLDB`/`NEWB`), así cada escena ocupa su nueva ventana sin reescribir las
animaciones internas. Los overlays (subtítulos `LINES`, badge `#pop`, cierre `#fin`, `trans`) van en
tiempo NUEVO. `DUR=38`. Si se tocan tiempos: cambiar `NEWB` + los tiempos de `LINES`/`popYerco`/`trans`/`final`.

### Interfaces reales de YERCO (no rehacer, capturar)
- `cap_yerco.py` / `cap_carrito.py` — Playwright con **Chrome headful + anti-detección**
  (`--disable-blink-features=AutomationControlled`, borrar `navigator.webdriver`) porque **App Check
  (reCAPTCHA) ENFORCED** rechaza a headless/automatizado y no cargan los productos. Guardan en
  `fuente/img/`: `inicio.png`, `grid.png`, `tira.png`, `producto.png`, `carrito.png` (cajón real vacío;
  los ítems + total + "Confirmar" se dibujan encima). El carrito CON items lleva a login de Google → NO ir ahí.

### Voz (lo más laborioso; enfoque final = el del otro chat)
- **2 voces**: **pj1 = cliente** (líneas 1,2,7, la voz propia del dueño) y **pj2 = narrador**
  (líneas 3,4,5,6,8, convertida a **femenina**). Archivos `voz/grab/linea_N_{p,n}.wav` (grabados por el
  dueño con `fuente/grabador.html`, un grabador guiado que exporta ZIP; su voz es **cordobesa/rioplatense**).
- **Denoise**: `bin/deep-filter.exe` (DeepFilterNet standalone v0.5.6, el pip falla por Rust) → `voz/clean_df/`.
  Mucho mejor que noisereduce.
- **Femenina = Seed-VC** (conversión neuronal, NO cambio de tono): repo en `reel-yerco/seed-vc/`, venv
  aislado `.venv-vc` (torch **2.6.0** CPU; 2.4.0 no carga en Windows por `fbgemm.dll`). Config elegida:
  **v1, `--diffusion-steps 75 --inference-cfg-rate 1.0 --fp16 False`**, target `voz/target_fem.mp3`
  (edge-tts es-AR Elena). Salidas en `voz/narr_fem/`. Comando: desde `seed-vc/`,
  `../.venv-vc/Scripts/python inference.py --source ../voz/clean_df/linea_N_n.wav --target ../voz/target_fem.mp3 --output ../voz/narr_fem --diffusion-steps 75 --inference-cfg-rate 1.0 --fp16 False`.
- `fuente/montar.py` — recorta/normaliza/ubica las 8 líneas en sus tiempos (`TL`) → `voz_final.wav` (48k, 38s).
- Muxeo: `ffmpeg -i reel-yerco-mudo.mp4 -i voz_final.wav -c:v copy -c:a aac -b:a 192k -shortest reel-yerco.mp4`.

**Lo que NO sirvió (no reintentar):** Piper (robótico), Chatterbox default (acento España + ruido),
edge-tts/Azure (genérico + no open-source), pitch-shift PSOLA/WORLD/Praat (suena ELÉCTRICO).
**Seed-VC v2 falla en CPU** (`mat1 and mat2 ... Half and Float`, fp16; habría que parchear el código).

### Guion (texto hablado, cordobés) y tiempos (segundos)
pj1=1,2,7 · pj2(fem)=3,4,5,6,8. Inicios `TL`: 1→0.6, 2→5.9, 3→10.7, 4→16.3, 5→18.9, 6→22.6, 7→28.9, 8→32.0.
1. "Nooo! mirá qué hora es! encima tengo que ir a la dietética todavía"
2. "nooo y encima con el tráfico que hay... qué vagancia boludo"
3. "vos tranquiloo! si total con yerco, no hace falta ni salir de tu casa"
4. "entrás, elegís tus productos"
5. "los agregas al carrito y confirmas! así de fácil!"
6. "y adivina que! apenas pedís, el pedido, sale volando hasta tu casa"
7. "gracias yerco! me salvaste la vida!"
8. "compra en la mejor dietética de Córdoba! rápido, barato y cómodo"

### PENDIENTE del reel
- El dueño notó que en la línea 3 se escucha "**ierco**" en vez de "Yerco" (artefacto de Seed-VC con la Y).
  Opciones: regrabar la línea 3 más clara/marcando "Yerco", o patchear Seed-VC v2 para fp16→fp32 en CPU.
- Opcional: cama de **música/SFX** suave (hoy va solo voz). Revisar mezcla/volúmenes.
- Confirmar con el dueño el corte final; si ok, decidir si se commitea o queda fuera del repo.

### Entornos Python (en `reel-yerco/`)
- `.venv` (principal): edge-tts, piper-tts, chatterbox-tts, coqui-tts, pyworld, praat-parselmouth,
  noisereduce, soundfile, scipy, librosa, datasets. (numpy terminó en 2.x; funciona igual.)
- `.venv-vc` (aislado, solo Seed-VC): torch 2.6.0 CPU + deps de seed-vc instaladas a mano
  (dac/audiotools con `--no-deps`, matplotlib, tensorboard, etc.; se esquivó `webrtcvad`/funasr por falta de compilador).

### 📼 Idea de video 2 — "El adolescente y la mamá" (PENDIENTE — va DESPUÉS de la Idea 1)
Segundo spot (9:16, objetivo ~40s). **Mismo estilo que la Idea 1**: personajes **2D** fáciles de
animar, emociones vívidas **frame por frame**, + la **caja/entrega 3D con logo YERCO**. Reusar el
pipeline de render frame-por-frame y las **capturas reales de la UI** (`fuente/img/`).

**Logline:** un adolescente vago, al que la mamá manda a la dietética, descubre que un asistente IA
de YERCO le hace la compra desde el celular y se la entregan en minutos; queda como el héroe de la casa.

**Personajes:** (1) **ADOLESCENTE** (protagonista: vago/cansado → curioso → sorprendido → feliz).
(2) **MAMÁ** (solo se la ve de espaldas cocinando; habla en off). (3) **ASISTENTE IA de YERCO** = un
**círculo con carita** dentro del celular (bot simpático) que "toma el control" del celu y muestra la app.

**Escaleta (toma / emoción / VO / SFX):**
1. Living. La cámara **se acerca** al adolescente tirado en el sillón, **mirada cansada**, mirando la
   tele. Al fondo la **mamá cocinando (de espaldas)**. SFX: tele de fondo + cocina.
2. **Insert cinematográfico ~2s: POV de la TELE** (lo que está viendo). Vuelve al pibe.
3. Desde atrás se escucha a la **MAMÁ** (de espaldas): «Hijo, andá a comprar a la dietética que
   necesito harina de almendras.»
4. **Primer plano de la cabeza** del pibe mirando para arriba, **fastidiado**. Pensando (VO pibe):
   «Uf… tengo que ir de nuevo a la dietética. ¡Qué vagancia! No tengo ni ganas de ir.»
5. Le **VIBRA el celular**. En la pantalla aparece el **ASISTENTE IA (círculo con carita)**. VO bot:
   «¡Ey! Yo te puedo ayudar: YERCO tiene envíos, y productos baratos y de calidad.»
6. **Toma del celular**: el bot "toma el control" y **abre la app de YERCO** (UI real, `img/`).
7. **Cara del pibe**, se ilumina (curioso/contento). VO pibe: «¡Ah, buenísimo! Le pido a esta
   dietética y ni me muevo.»
8. **Toma del celular**: agrega rápido la **harina de almendras** (lo que pidió la mamá), **confirma**. Listo.
9. Sigue en el pibe/celu; pasan unos segundos → **SFX TIMBRE**.
10. **Corte a la PUERTA.** El pibe se levanta del sillón, abre, y hay una **CAJA 3D en el piso con el
    LOGO de YERCO** (puerta prolija, buen encuadre, que se vea la **impresión** del pibe). Dentro, la
    harina de almendras en bolsa cerrada.
11. VO pibe: «¡Mamá, ya hice las compras!» VO mamá (off): «¡Qué rápido, hijo! Sos el mejor del mundo.»
12. **Cierre**: toma del pibe sonriendo. VO pibe: «Gracias, YERCO. Esta te la debo.» → logo/cierre YERCO.

**Voces (3):** pibe = voz masculina joven (tipo pj1). mamá = voz femenina (en off). bot IA = voz
femenina/juguetona (puede ser la narradora Seed-VC u otra). Grabar con `fuente/grabador.html` y procesar
igual (DeepFilterNet + Seed-VC si hay que convertir género). **Subtítulos bien escritos y bien timeados.**
Resultado **terminado, limpio y revisado.**

---


Estado del repo al escribir esto: `main`, todo commiteado y pusheado, árbol limpio.
Último commit: `0d24b0b` (había pedidos que se perdían sin que nadie se enterara).

Las tareas están ordenadas por riesgo: las dos primeras son bugs que se ven hoy en
producción, la tercera es rediseño, la cuarta es auditoría.

---

## Contexto del proyecto que hay que saber SÍ O SÍ

Esto no es opcional. Saltearlo rompe cosas.

**`index.html` carga `app.min.js`, NO `app.js`.** Todo cambio en la tienda necesita:

```bash
npm run build
```

Ese build corre `check-admin.js` primero, que detecta errores que `node --check` no ve
(una palabra clave colgada rompe el bloque entero de `admin.html` al ejecutar aunque la
sintaxis sea válida). Si falla, el deploy se cae y producción se queda con la versión
anterior, que funciona. Vercel corre el build en cada push.

**`admin.html` tiene DOS `</body>`**: uno real y otro dentro de una plantilla de
impresión de tickets. Cualquier reemplazo con `str.replace` sin contador rompe el bloque
JS entero. Usar siempre la última ocurrencia.

**Finales de línea (medido el 27/08; lo que decía antes estaba mal):** `index.html`
y `firestore.rules` en CRLF; **`admin.html` está en LF** (le quedan 19 líneas CRLF
sueltas) y `app.js` en LF. Preservarlos al escribir con scripts, o el diff queda
inservible. Y ojo: contar CRLF con `grep` **miente** en este entorno (el harness se
come el retorno de carro del patrón y termina contando todas las líneas). Medirlo
con Python: `io.open(f, newline='').read().count(chr(13)+chr(10))`.

**Firebase CLI está autenticado** (`jeroobregon03@gmail.com`, proyecto `yerco-bb620`
fijado en `.firebaserc`). Reglas, índices, Storage y las 10 Cloud Functions ya están
desplegadas al día. Si se tocan reglas: desplegar ANTES de pushear el código, si no el
panel falla con `permission-denied` y el error se lo come un `try/catch`.

**Para ver el panel sin loguearse**, generar un banco de pruebas: copia de `admin.html`
con Firebase stubbeado (auth que devuelve un admin, Firestore falso con datos de
ejemplo), guardada como `_test-admin.html`. El repo ignora `_test-*.html` en `.gitignore`
y `.vercelignore` a propósito. Servirlo con `npm run dev` (puerto 5173). Es la única
forma de medir la geometría real de las vistas y los modales.

**Los chequeos de sintaxis no alcanzan.** Los bugs de layout no dan error de consola ni
los agarra `check-admin.js`. Hay que medir el DOM: comparar la profundidad de anidado de
cada sección contra un commit anterior, cruzar cada `getElementById` contra los `id` que
existen, y medir anchos/altos reales de labels, inputs y botones.

---

## 1. ~~Presentaciones duplicadas en las tarjetas de la tienda~~ HECHO

**Síntoma:** algunos productos muestran su cantidad/presentación dos veces — una arriba
en el selector segmentado (bien) y otra abajo del botón "Agregar", escrita mucho más
larga. Pasa poco.

**Diagnóstico (confirmado, no hace falta re-investigar):** conviven dos sistemas de
presentaciones y la tarjeta renderiza los dos concatenados, sin `else`.

| Sistema | Dónde | Campo | Etiqueta |
|---|---|---|---|
| Nuevo (grupos) | `app.js:286-296`, var `grupoHTML` | `p.grupoId` | `grupoMascara \|\| gramaje \|\| nombre` |
| Viejo (gramajes) | `app.js:280-284`, var `gramajeHTML` | `h.gramajePadreId === p.id` | `h.gramaje \|\| h.nombre` |

En la plantilla de la tarjeta, `grupoHTML` va antes del botón Agregar y `gramajeHTML`
justo después. Si el producto tiene las dos cosas, salen los dos.

El texto largo sale del fallback `|| h.nombre` en `app.js:283`: cuando el hijo no tiene
`gramaje` cargado, el botón imprime el **nombre interno completo**.

Lo mismo en el modal de detalle: `app.js:645` (`pdmGramajeHtml`) y `app.js:651`
(`pdmGrupoHtml`) se concatenan y salen **dos secciones "Presentaciones"** seguidas.

Solo afecta a productos con `grupoId` **y además** hijos con `gramajePadreId`: migrados a
medias. Por eso pasa poco.

**Decisión tomada — hacer esto:**

1. **El sistema de grupos gana.** Si el producto tiene `grupoId` y el grupo tiene más de
   un miembro, NO renderizar `gramajeHTML`. Aplicar igual en la tarjeta y en el modal.
   Motivo: el sistema nuevo tiene `grupoMascara`, un campo hecho justamente para mostrar
   una etiqueta corta y limpia; el viejo no tiene con qué, y por eso cae al nombre
   interno. Mostrar los dos es siempre redundante, nunca aporta.
2. **Sacar el fallback `|| h.nombre`.** Si un hijo del sistema viejo no tiene `gramaje`,
   que muestre algo corto y previsible en vez del nombre interno entero. Elegir el
   reemplazo mirando qué datos hay realmente cargados.
3. **Revisar el lado del admin**: si los modales "Agrupar" y "Gramajes" permiten seguir
   creando esa combinación, evaluar avisar en pantalla o migrar los que ya están así.
4. Verificar renderizando con datos que tengan las dos cosas a la vez, no leyendo código.

---

## 2. ~~En móvil, el botón "Agregar al carrito" del modal de producto queda cortado~~ HECHO

**Síntoma:** en Android (verificar también en iPhone), al abrir el modal de detalle de un
producto, el botón de agregar al carrito se ve apenas un 10%. Se lo come la pantalla.

**Lo que ya se sabe:**

- La estructura es correcta: `.pdm-header` + `.pdm-body` (`flex:1; overflow-y:auto;
  min-height:0`) + `.pdm-footer` (`flex-shrink:0`, con `env(safe-area-inset-bottom)`).
  El markup está en `index.html:171-177`.
- **Sospecha principal:** `.product-detail-modal` usa `max-height: 92vh` con
  `top:50%; transform: translate(-50%,-50%)`. En los navegadores móviles `vh` NO
  descuenta la barra de URL, así que el alto real visible es menor que `100vh` y el
  modal centrado se sale por abajo. Es exactamente el patrón de "se lo come la pantalla".
  `styles.css` ya usa `dvh` en 3 lugares, pero no acá: hay 2 reglas con `max-height:92vh`
  sin fallback a `dvh`.
- El carrusel ocupa `380px` en escritorio y `300px` en móvil (media query a 600px), que
  es mucho del alto disponible y agrava el recorte.
- **Falta investigar:** hay una media query para `.product-detail-modal` que todavía no
  revisé (mi búsqueda anterior filtraba por `productDetail` y la clase es
  `product-detail-modal`, con guiones). Puede que en móvil el modal cambie a otra
  disposición y ahí esté la causa real. **Revisar eso primero.**

**Qué hacer:** reproducir en el navegador con viewport móvil, encontrar la causa real,
arreglarla, y verificar midiendo qué porcentaje del botón queda visible — que sea 100%.
Probar en Android y en iPhone (Safari tiene su propio comportamiento con la barra y con
`env(safe-area-inset-*)`).

---

## 3. ~~Hero: carga lentísima, rediseño y animaciones~~ HECHO

### 3a. La lentitud (diagnóstico confirmado)

La imagen de fondo del hero no aparece hasta que terminan **tres esperas encadenadas**:

1. Cargar e inicializar el bundle de Firebase (+ App Check).
2. `await db.collection('config').doc('siteContent').get()` — ida y vuelta a Firestore.
3. Recién ahí lee `d.heroImg`, crea un `new Image()` y espera a que baje **la imagen a
   tamaño completo**.

El código está en `loadSiteContent()`, `app.js:1098`.

**El agravante:** `optImg(url, w)` es un **stub que ignora el ancho y devuelve la URL
original** (`app.js:7`). O sea que `optImg(d.heroImg, 1600)` no reduce nada: se sirve la
imagen original de Firebase Storage, al tamaño que se subió. Lo mismo vale para TODAS las
imágenes de productos del sitio.

Además no hay `<link rel="preload">` del hero, ni placeholder, ni imagen de baja calidad
mientras carga: el hero queda vacío todo ese tiempo.

**Direcciones a evaluar** (elegir según lo que convenga, no hace falta todo):
- Que `optImg` haga algo de verdad: extensión Resize Images de Firebase Storage, o
  guardar variantes ya redimensionadas al subir desde el admin.
- Sacar el hero del camino crítico de Firestore: precargarlo, cachear la URL de la visita
  anterior, o dejar un fondo/gradiente de arranque para que nunca se vea vacío.
- `<link rel="preload" as="image">` con la URL del hero.
- Formatos modernos (WebP/AVIF) y `fetchpriority="high"` (ya está, pero llega tarde).
- Medir antes y después: LCP y tiempo hasta que el hero es visible, en escritorio y móvil.

### 3b. Rediseño y animaciones

Mejorar el diseño del hero y sumar **varias animaciones distintas**, optimizadas pero que
se noten al entrar a la página.

Criterios:
- Que no compitan con el LCP ni bloqueen el render.
- Animar solo `transform` y `opacity` (no `top`, `left`, `width`, ni cosas que disparen
  layout).
- Respetar `prefers-reduced-motion`.
- Que funcionen bien en móvil, que es donde más se nota el costo.
- Varias animaciones distintas, no la misma repetida.

Ojo: `app.js` ya tiene `initScrollAnimations()`, que hoy se apaga entero si el ancho es
menor a 768px. Revisar si conviene mantener esa exclusión.

---

## 4. ~~Datos hardcodeados en `index.html` vs el Editor Web~~ HECHO

**Sospecha del usuario:** hay datos en `index.html` que están escritos a mano y deberían
salir del Editor Web del admin.

**Qué hay que auditar:**

`loadSiteContent()` (`app.js:1098`) hidrata el DOM desde `config/siteContent` de
Firestore. Hidrata estos campos: `heroBadge`, `heroTitle1`, `heroTitle2`, `heroSubtitle`,
`stat1Num`, `stat1Label`, `stat2Num`, `stat2Label`, `nosotrosTag`, `nosotrosTitulo`,
`nosotrosTexto`, `badge1`, `badge2`, `card1t`…`card4p`, `ctaTitulo`, `ctaTexto`,
`footerDesc`, `instagram`, `whatsapp`, `email`, `heroImg`, `ctaImg`, `logoIcon`,
`logoText`, `logoFooter`.

Hay que cruzar tres cosas y ver dónde no coinciden:

1. Lo que está escrito a mano en `index.html`.
2. Lo que `loadSiteContent()` sabe hidratar.
3. Los campos que el Editor Web del admin ofrece editar (sección `sec-editor` en
   `admin.html`, y el objeto `SC_DEFAULTS`).

Buscar los tres casos:
- Texto en `index.html` que **no** se puede editar desde el panel.
- Campos que el panel ofrece pero que `loadSiteContent()` **no** aplica (se guardan y no
  hacen nada).
- Selectores de `loadSiteContent()` que ya no existen en `index.html` (hidratan la nada).

Ojo con `config-negocio.js`: **no** hidrata la tienda a propósito. Los datos del negocio
que ve el cliente salen de `config/siteContent`; `config-negocio.js` es solo para el
panel. No mezclar los dos, se pisan.

Revisar también `politicas.html` y `mayoristas.html`, que pueden tener los mismos datos
escritos a mano.

---

## Al terminar

- `npm run build` y verificar que `check-admin.js` pase.
- Verificar midiendo/ejecutando, no leyendo código.
- Commitear con mensajes que expliquen la causa, no solo el síntoma.
- Pushear y confirmar en `https://www.yerco.ar` que lo desplegado es lo nuevo.
- Ir tachando de este archivo lo que quede hecho.

---

# Estado al 27/08/2026

Las 4 tareas de arriba estan HECHAS, verificadas midiendo y confirmadas en
produccion. Despues salieron estos pedidos, todos hechos y desplegados:

| Commit | Que |
|---|---|
| `a238145` | una sola lista de presentaciones por producto |
| `0d15c9a` | modal de producto al viewport visible (dvh) en movil |
| `000b3af` | hero fuera del camino critico de Firestore + rediseno y animaciones |
| `a546acf` | datos de contacto del footer desde el panel |
| `b440ecd` | la X de los modales largos quedaba fuera de pantalla + copiar productos en Pedidos |
| `8b27436` | control deslizante para el velo blanco del hero |
| `cae1967` | a los 10 s sin actividad la pagina baja sola al catalogo |
| `51e3f84` | etiqueta de ejemplo con envio gratis + alta de cliente guarda el nombre de Google |
| `4b912b0` | la tienda lee `config/pedidos`: minimo, envios y envio gratis salen del panel |
| `46c2086` | el perfil del cliente se completa al restaurar la sesion y al confirmar un pedido |
| `55fabc7` | reglas: las visitas y el ultimo acceso de los clientes web se rechazaban en silencio |
| `0d24b0b` | pedidos que se perdian: total 0 por cupon, +100 items, y el fallo era invisible |

## Bancos de prueba (no se commitean, los ignora .gitignore)

Se regeneran con los scripts del scratchpad de la sesion. Si no estan, hay que
volver a escribirlos: son una copia de `index.html` / `admin.html` con los
`<script>` de Firebase reemplazados por un stub inline (auth que devuelve un
admin, Firestore falso con datos de ejemplo), guardadas como `_test-tienda.html`
y `_test-admin.html`. Se sirven con `npm run dev` (puerto 5173).

`_test-tienda.html` ademas sabe pisar `config/pedidos` desde la URL, que es
como se midio el PENDIENTE 1: `?neg=none` (el documento no existe, o sea
produccion hoy), `?neg=off` (envios apagados), `?neg=nogratis`, y los montos
sueltos `?min=50000&envio=3500&gratis=80000`.

Y sabe simular un cliente logueado con la sesion restaurada, que es la unica
forma de medir lo que se escribe en `clientesAuth`: `?user=viejo` (documento ya
creado con el nombre en blanco), `?user=sintel` (con nombre y sin telefono),
`?user=nuevo` (primer login). Toda escritura a Firestore queda registrada en
`window.__writes`. Ojo al armar un carrito a mano para probar el checkout: si el
precio no coincide con el del producto, `reconciliarCarrito()` corta
`confirmCheckout()` antes de escribir nada y parece que el arreglo no anda.

**Para probar reglas de Firestore ejecutandolas, no leyendolas.** El emulador NO
sirve en esta maquina: `firebase emulators:exec` exige Java 21 y hay Java 8. La via
que si funciona es la API oficial `firebaserules projects.test`, que corre el motor
de reglas de Google sobre un archivo sin desplegarlo. Hay un script armado en
`<scratchpad de la sesion>/test-reglas.js` (sobrevive al /clear, se borra al cerrar
la sesion). Lo esencial para rehacerlo:

- `POST https://firebaserules.googleapis.com/v1/projects/yerco-bb620:test`
- Token: `gcloud auth print-access-token` (gcloud esta autenticado como el duenio).
- **Hace falta el header `x-goog-user-project: yerco-bb620`**, si no da 403 pidiendo
  un "quota project". Es el error que mas tiempo hace perder.
- Body: `{source:{files:[{name,content}]}, testSuite:{testCases:[...]}}`.
- Cada caso: `{expectation:'ALLOW'|'DENY', request:{path,method,auth,time,resource:{data}},
  resource:{data}, functionMocks:[...], pathEncoding:'URL_ENCODED'}`. `resource.data` es
  el documento ANTES; `request.resource.data` es como queda DESPUES (documento
  completo, no solo los campos que cambian).
- `isAdmin()` hace `exists(/admins/<mail>)`: sin un `functionMock` de `exists` el motor
  no sabe que contestar. Para probar un cliente comun se moquea en `false`.
- Truco que vale oro: correr la MISMA bateria contra `git show HEAD:firestore.rules`.
  Si el caso que se quiere arreglar falla ahi y pasa con el archivo nuevo, eso es la
  prueba de que el bug existia y de que el cambio lo arregla.

Dos cosas del entorno que conviene saber antes de medir:
- Con el panel del navegador oculto NO corren `requestAnimationFrame` ni las
  animaciones/transiciones CSS, y los `setTimeout` se estrangulan a ~1 s. Cualquier
  sondeo por tiempo da numeros inventados: usar `MutationObserver` o espiar la
  llamada (por ejemplo pisar `Element.prototype.scrollIntoView`).
- Ahi mismo el scroll queda inerte (`scrollTop=500` devuelve 0) y `document.hidden`
  es `true`.
- `vh` y `dvh` valen lo mismo en ese navegador, asi que un bug de `vh` en movil no
  se reproduce solo: hay que forzar el alto que daria el telefono y medir.

---

## ~~PENDIENTE 1 — La tienda ignora la Configuracion del panel~~ HECHO

Commit `4b912b0`. Tres cosas que estaban mal anotadas acá y conviene no volver a
creer:

- **El documento es `config/pedidos`, no `config/negocio`.** `config/negocio` no
  existe ni existió nunca. El panel guarda en `config/pedidos` (`savePedidosCfg`).
- **No hacía falta tocar reglas.** `match /config/{doc}` ya da lectura pública a
  todo salvo el doc `telegram`, así que la tienda podía leerlo desde siempre.
  Verificado ejecutando el `get()` desde la propia página de producción.
- **No era un bug activo, era uno latente.** `config/pedidos` todavía **no existe**
  en producción: el comercio nunca guardó ese formulario, así que el panel venía
  mostrando sus `PC_DEFAULTS`, que son exactamente los números que la tienda tenía
  escritos a mano (30000 / 2000 / 100000, envíos activos). Nadie estaba viendo un
  dato falso; el desfasaje empezaba el día que se guardara por primera vez.

Los números estaban en cinco lugares, no en uno: el botón Confirmar, la barra del
carrito, los marcadores `30k`/`100k` del HTML, el resumen del checkout y el total
que se guarda en el pedido y se manda por WhatsApp.

Cómo quedó:

- `loadNegocioCfg()` lee `config/pedidos` sin bloquear el render: pinta con lo
  cacheado de la visita anterior (`localStorage`, `yerco_negocio_v1`) y repinta
  cuando responde Firestore, igual que `config/siteContent`.
- Si el documento no existe o la lectura falla, quedan los valores de antes, que
  son los mismos defaults del panel. O sea que **no cambia nada hasta que el
  comercio guarde esa Configuración por primera vez.**
- Con `haceEnvios` en false se esconden la pregunta y los dos botones de entrega
  (no la dirección de retiro, que ahí es lo único útil), el pedido se registra
  como retiro aunque alguien fuerce `setCheckoutEntrega('envio')`, y la barra del
  carrito pasa a medir el mínimo. Sin mínimo y sin envío gratis se esconde entera.

Lo que **no** entró, por si aparece la duda: `descontarStock` sigue siendo solo
del panel. La tienda no toca el stock en ningún momento, así que ese interruptor
no tiene nada que aplicar del lado del cliente. El comentario de `admin.html` que
decía lo contrario quedó corregido en el mismo commit.

## ~~PENDIENTE 2 — Los 3 clientes que ya existen siguen sin nombre~~ HECHO
## ~~PENDIENTE 3 — El modal "Completa tus datos" solo aparece en el login activo~~ HECHO

Los dos en `46c2086`, porque eran el mismo problema visto de dos lados:
`clientesAuth` solo se completaba en el alta o en ese modal, y entre esas dos
puertas no había ninguna otra.

- Al **restaurar la sesión** se completan nombre y apellido con lo que dice Google,
  que lo dice en cada login y no solo en el primero. Eso alcanza a los tres que
  estaban en blanco, sin script de migración ni credenciales: se arreglan solos la
  próxima vez que entren a la tienda.
- Al **confirmar un pedido** se guardan en el perfil los campos que estén vacíos con
  lo que la persona acaba de escribir en el checkout, que ya se los exigía. Nunca
  pisa lo que ya esté cargado.

No hizo falta tocar reglas: `clientesAuth` ya deja al cliente escribir `nombre`,
`apellido`, `telefono` y `direcciones` de su propio documento.

Lo que **no** se hizo, por si vuelve la duda: no se fuerza el modal cuando faltan
datos. Con el arreglo de arriba deja de hacer falta para el caso que preocupaba
(comprar sin teléfono cargado): el checkout ya lo pide y ahora además lo guarda.
El modal sigue apareciendo solo en el login activo y sigue sin botón de cerrar.

---

## ~~PENDIENTE 4 — Las visitas y el último acceso de los clientes web no se guardan~~ HECHO

Commit `55fabc7`, reglas desplegadas (ruleset `5accacc2`) **antes** de pushear.

`_onUserLogin()` escribía `ultimoAcceso` y `visitas` en el primer acceso de cada
día, y la regla de `clientesAuth` solo dejaba pasar los cuatro campos de perfil, así
que se rechazaba siempre y el error se lo comía el `.catch()` de al lado. En el
panel, todo cliente web quedaba con `visitas: 1` y el último acceso clavado en la
fecha del alta.

Se agregó una rama aparte para esos dos campos, con el mismo criterio que ya usaba
`pedidosCount`: no se permite cualquier valor, se permite **exactamente** el paso
que hace la tienda. El timestamp tiene que ser `request.time`, así que nadie
antedata su último acceso; `visitas` solo puede ser el anterior más uno, así que
nadie se inventa el número. Y al ser rama separada, un mismo write no puede mezclar
perfil con métricas.

Verificado ejecutando (9 casos contra el motor de Google, ver la sección de
herramientas de arriba). La misma batería contra las reglas anteriores da 8/9:
falla justo el caso que este commit arregla.

No hubo cambio de código: la tienda ya hacía el write correcto.

**Ojo:** el histórico no se recupera. Las visitas empiezan a contar desde ahora.

---

# Auditoría de huecos de lógica — primera pasada HECHA

El pedido del dueño: *"no quiero que haya huecos de lógica en ningún lado, quiero
que la experiencia del admin como del usuario común sean excepcionales"*.

Hay que decirlo derecho: **"cero huecos" no se puede garantizar ni verificar**. Lo
que sí se hizo es pasar un método sistemático, y encontró cosas. El método, con lo
que rindió cada paso:

### 1. Cada opción del panel contra quien la obedece — SIN HALLAZGOS NUEVOS

Por cada documento de `config/` que escribe `admin.html`, quién lo lee:

| Documento | Lo lee | ¿Hueco? |
|---|---|---|
| `config/pedidos` | panel + tienda (`loadNegocioCfg`) | no, desde `4b912b0` |
| `config/siteContent` | panel + tienda (`loadSiteContent`) | no |
| `config/resenasConfig` | panel + **`resena.html`** (línea 205) | no — ojo, el lector no es `app.js` |
| `config/factura` | panel (tickets) | no, es del panel a propósito |
| `config/storage` | panel | no |
| `config/telegram` | Cloud Function | no |
| contadores | panel + tienda | no |

`descontarStock` sigue siendo del panel a propósito: la tienda no toca el stock.

### 2. Cada write de la tienda contra la regla que lo deja pasar — DOS HALLAZGOS

Este paso es el que rinde, y ahora **se mide** con `test-reglas.js` /
`test-pedidos.js` / `test-resto.js` (ver la sección de herramientas). Resultado:

- **Pedidos que se perdían** (`0d24b0b`). La regla pedía `total > 0` y ≤100 items, y
  `confirmCheckout()` se come el error del `add()` a propósito. Juntas: el cliente ve
  "Pedido confirmado", el mensaje sale por WhatsApp, el número ya quedó consumido, y
  en el panel no hay nada. Alcanzable con un cupón (son de monto **fijo**) que cubra
  el carrito entero + retiro, o con 100 líneas de carrito (no hay tope y sobrevive en
  `localStorage`). Arreglado: `total >= 0`, tope 300, y si no se pudo guardar **el
  aviso viaja en el propio mensaje de WhatsApp**.
- **Visitas y último acceso** (`55fabc7`), ya descrito arriba.

Lo demás quedó verificado ejecutando y **pasa**: `cuponesUsos` del cliente logueado
(si esto se rechazara, el cupón se reusaría para siempre), el alta de cliente, el
paso del contador de pedidos, guardar una dirección, y los rechazos que sí queremos
(saltear números de pedido, más de 5 direcciones, tocar el documento de otro).

### 3–5. Lo que falta de la pasada

- Recorrer los flujos del cliente de punta a punta en el banco (`?user=` / `?neg=`):
  hecho para comprar con sesión restaurada, datos incompletos, envíos apagados y
  guardado fallido. **Falta**: con cupón real, con stock justo, y el flujo de reseña.
- **Falta entero el lado del admin** con `_test-admin.html` (paso 4).
- Barrido de `catch` mudos: hay **8 catch vacíos y 16 que solo loguean** en `app.js`.
  Se revisaron los que envuelven escrituras a Firestore, que eran los peligrosos. Los
  demás no se miraron uno por uno.

---

# Segunda pasada de auditoría — 27/08/2026

Se cerró lo que faltaba del método: el lado del admin entero y los tres flujos de
cliente que quedaban. Todo medido ejecutando.

## Lo que se pasó, y con qué

| Paso | Cómo se midió | Resultado |
|---|---|---|
| Las 18 secciones del panel | banco nuevo, `switchSection` una por una | renderizan, 0 errores |
| 389 `getElementById` vs el DOM | cruce contra los `id` que existen | 0 colgados (los 11 que faltaban se crean en runtime) |
| 32 modales del panel | geometría real en 1280x720 y 375x812 | 0 desbordan, la X siempre visible |
| **41 escrituras del panel vs las reglas** | motor de reglas de Google | **3 rechazos reales**, arreglados |
| Flujo de cupón, 9 variantes | banco de tienda con `?cupon=` | correcto, incluido el tope a total 0 |
| Stock justo | producto agotado con el carrito ya armado | correcto, `reconciliarCarrito()` corta |
| Flujo de reseña, 14 casos | motor de reglas | correcto salvo la moderación del admin |

## Lo que encontró (commit `af04760`)

- **Pedidos > Nuevo Pedido no guardó nunca nada.** La regla `create` de `pedidos`
  exigía `origen == 'web'` y la lista completa de campos de un pedido web, sin rama
  de admin; el modal arma un pedido de mostrador, sin `origen` ni `telefono`. Y el
  número sale de una transacción que commitea **antes** del `add`, así que cada
  intento quemaba un número que después faltaba en la numeración de la web.
- Al destrabarlo aparecieron dos errores tapados por el camino muerto: el selector
  devuelve `auth:<uid>` y ese valor crudo iba a `clienteId` (el pedido no le
  aparecía al cliente, porque la regla de lectura mira `clienteAuthUid`), y
  `pickPedCliente` tiraba el teléfono del cliente elegido.
- **El dueño no podía ocultar una reseña.** `allow update` de `resenas` solo
  contemplaba al cliente completando su token (`usado: false -> true`); el botón
  Ocultar/Mostrar hace un update sobre una reseña ya usada. Como `resena.html`
  publica con `visible:true` y la tienda muestra todo lo que tenga `visible==true`,
  la única salida era borrarla. La rama nueva deja al admin tocar **únicamente**
  `visible`.
- La tarjeta de un pedido web imprimía un `#` suelto delante del mail.

## Dos sustos que no eran

Anotados para no volver a investigarlos:

- **El contador `usos` de los cupones sí funciona.** Nada en `app.js` lo escribe,
  pero lo incrementa la Cloud Function `procesarUsoCupon`, que además pone el cupón
  en `activo:false` al llegar a `maxUsos`. El "límite de usos totales" del panel no
  es un control muerto.
- **La sección Reseñas del panel no está inflada.** En la colección hay 88
  documentos pero solo 12 son reseñas: los otros 76 son tokens que nadie completó.
  No ensucian la lista porque no tienen campo `fecha` y la consulta usa
  `orderBy('fecha')`, que los excluye sola. El panel muestra 12 y promedio 5,0, que
  es lo correcto.

---

# El checkout de invitado — DECIDIDO (commit `b4b0d74`)

**Comprar exige sesión, y el código ahora lo dice en un solo idioma.** No es
preferencia de diseño: era lo único coherente con las reglas ya desplegadas.

- `/pedidos` `create` exige `isAuthUser()`: un pedido de invitado lo rechaza
  Firestore, y `confirmCheckout()` se come el error del `add()`. El invitado vería
  "Pedido confirmado", el mensaje saldría por WhatsApp y en el panel no habría nada:
  exactamente el bug que arregló `0d24b0b`.
- `/cuponesUsos` exige sesión a propósito (sin eso alcanzaba con omitir el `uid`
  para escribir usos en loop y matar una promoción).

Sostener el invitado significaba aflojar las dos reglas justo por donde se
endurecieron. Se sacó el aviso inalcanzable de `index.html`, la rama de invitado de
`openCheckoutModal()`, el `yerco_checkout_data` que solo leía esa rama, y la rama de
invitado del canje de cupón. Se agregó una puerta explícita: sin sesión se pide
login en vez de abrir un formulario que no se va a poder confirmar, y si la sesión
se cierra con el checkout abierto ahora se cierra y se avisa.

---

# `optImg()` — CERRADO (commit `998f3b9`)

El pendiente decía "ignora el ancho, todo se sirve al tamaño que se subió". Se
midieron las 778 imágenes del catálogo en producción y **el diagnóstico era otro:
el ancho estaba bien, el formato no.**

| | n | peso | promedio |
|---|---|---|---|
| JPG | 594 | 11,7 MB | 20 KB, 600x600 |
| **PNG** | **127** | **73,9 MB** | **595 KB, hasta 1,5 MB** |
| WebP | 57 | 3,1 MB | 55 KB |

El 16% de las imágenes era el 83% del peso. No era un bug del código actual:
`uploadImage()` ya pasa todo por `compressImage()` (WebP, 1200 de ancho máximo,
`cacheControl` de un año) en las tres puertas de subida del panel. Los PNG eran
legado, de antes de que eso existiera.

Se migraron con la misma receta del panel: **142 imágenes, 78,5 MB → 2,2 MB (97%
menos)**. El catálogo completo pasó de 88,6 MB a **19,1 MB** y no queda ni un PNG.

Cómo se cuidó que no se rompiera ninguna:

- Cada imagen se baja de su **URL definitiva** y se comprueba que abre y que mide lo
  esperado **antes** de tocar el producto. Si eso falla, el producto se queda con su
  PNG.
- Después se revisaron las **900 imágenes de los 879 productos**: todas responden y
  abren.
- En una muestra se comprobó que no quedaran transparentes ni planas (PSNR 38–45 dB
  contra el original: invisible a 400 px).
- Los PNG originales **siguen en Storage** de respaldo, y el manifiesto guarda la URL
  vieja y la nueva de cada una: volver atrás es cambiar solo Firestore.

**Queda pendiente, si se quiere:** borrar los 142 PNG viejos de Storage para liberar
los 78 MB de cuota. Es irreversible, por eso no se hizo.

`optImg()` sigue devolviendo la URL tal cual, y ahora está bien que así sea: lo que
llega ya viene comprimido de la subida. Si algún día se instala la extensión Resize
Images, ese es el lugar.

---

# Sesión 14/09/2026 — cambio de producto padre + App Check

**Bug: "Missing or insufficient permissions" al reemplazar/desconectar el producto padre
de un envasado propio.** No era la regla (verificado contra el ruleset desplegado: el
admin puede escribir productos). La causa es que **App Check está ENFORCED en Firestore**
(confirmado via la API: `firestore.googleapis.com -> ENFORCED`; Storage está UNENFORCED).
El token se cae por ratos —reCAPTCHA que no responde, PC suspendida, una extensión— y el
write sale sin token válido: el servidor lo rechaza con **el mismo mensaje que una regla
denegada**. Los reads viejos ya estaban en pantalla, por eso parecía que la sesión andaba.
Métricas de App Check (14/09): 22 rechazos por token inválido entre 14:05 y 14:15 UTC y
cero en las 2 h alrededor; rechazos así en 17 de 25 días (21/08–14/09). `tokenTtl` 24 h,
`minValidScore` 0.5.

**Cómo quedó (dos commits del mismo bug, unificados):**
- `c71a869` (`firebase-config.js`): **el arreglo que manda**. Envuelve globalmente las
  ops de Firestore (`DocumentReference.set/update/delete/get`, `CollectionReference.add`,
  `Query.get`, `WriteBatch.commit`): ante `permission-denied` pide un token nuevo a App
  Check (`getToken(true)`) y reintenta UNA vez; el batch no se reintenta (Firestore lo
  marca usado), solo renueva token y avisa. Idempotente (`__reintentoAppCheck`). Cubre
  **tienda Y panel**, todas las ops comunes. Verificado 25/25.
- `f350f28` + limpieza posterior (`admin.html`): quedó SOLO la UX del cambio de padre —el
  botón Desconectar explica las dos salidas (cambiar el padre / volverlo normal) y el
  botón verde dice "Cambiar padre a X" cuando ya hay un padre. El `_writeConReintento`
  por-write y el refresco por `visibilitychange` **se sacaron por redundantes**: el
  wrapper global ya cubre esos writes.

> Nota: `c71a869` lo commiteó por error la sesión de **brotesdietetica** (otro proyecto,
> misma máquina) sobre este repo, y quedó bajo `f350f28`. Es correcto y ya está unificado.

**OJO para el futuro (contexto que rompe cosas):**
- App Check ENFORCED en Firestore: un `permission-denied` en el panel puede NO ser la
  regla, sino el token de App Check caído. Antes de tocar reglas por un "permisos
  insuficientes", descartar esto (recargar la página trae un token nuevo).
- El reintento de App Check ya es **global** (`firebase-config.js`). Un write nuevo **no**
  necesita envolverse en nada: hereda el reintento. Lo que el wrapper NO cubre:
  `db.runTransaction` (la Transaction tiene sus propios get/set) y `onSnapshot`.
- En el banco `firebase.appCheck` es `undefined` y el wrapper se saltea solo (no reproduce
  el bug): la config real se mide con la API de App Check, no en el banco.

---

# Sesión 03/09/2026 — pedidos del dueño + cierre de la lista abierta

Todo medido, desplegado y confirmado en producción.

| Commit | Qué |
|---|---|
| `11b284f` | un admin recién agregado no podía entrar si nunca había usado la tienda |
| `0a6a575` + `99f9efb` | la "f" de "confianza" se montaba sobre la "i" en el hero |
| `1b4856b` | el aviso de stock bajo ahora entiende gramajes, no solo unidades |
| `8fb4e7a` | generar e imprimir código de barras de un producto |
| `5a4c11a` | tres frenos del checkout que quedaban en la lista abierta |

**Login de admin (`11b284f`).** Un mail recién habilitado desde Configuración no
podía entrar a /admin hasta pasar por la tienda, loguearse y volver. `isAllowedEmail`
lee `/admins/{mail}`; en un navegador nuevo esa primera lectura falla por App Check en
frío o token sin propagar, y el `catch` devolvía `false`, que el login trataba como
"no sos admin" (signOut + rechazo). Ahora distingue "no existe el doc" de "no se pudo
leer" (reintenta 4 veces; ante error deja la sesión y ofrece Reintentar, no expulsa) y
fuerza `getIdToken(true)` para traer el claim de admin y destrabar App Check.

**Hero "fi" (`0a6a575`, ajustado en `99f9efb`).** Medido en canvas: el terminal de la
"f" de Playfair sobresale ~5,5px y esta versión de la fuente no trae ligadura `fi`.
`letter-spacing: 0.07em` en `.hero-title` despega el par (solape medido → 0). Confirmado
visualmente en prod.

**Alertas de gramaje (`1b4856b`).** Los gramajes son productos sueltos (grupoId); la
campana los listaba por nombre interno largo y en baldes separados. Ahora agrupa por
producto y muestra cada presentación con su máscara limpia. El gramaje no es campo
aparte: se recorta el " x <cantidad><unidad>" del nombre.

**Código de barras (`8fb4e7a`).** Previsualización en vivo, "Generar" (EAN-13 interno
prefijo 200 + verificador) e "Imprimir etiqueta". Usa JsBarcode desde cdnjs.

**Tres frenos del checkout (`5a4c11a`).** El modal "Completá tus datos" ahora cierra
(X, click afuera, Escape) y es opcional; un producto agotado se quita solo del checkout
en vez de trabar; el cupón mayor al carrito muestra el descuento efectivo, no el monto
entero.

---

# Lo que queda abierto

## Huecos revisados esta sesión y dejados a propósito

- **El `create` del contador en la regla**: se re-verificó y el DENY del test es
  artefacto del harness (no pasa `resource` para un create; con `{count:1}` la regla
  lo permite). En producción los contadores ya existen (54/40), así que es inalcanzable.
  Tocar una regla viva por un escenario que nunca ocurre es riesgo sin beneficio.
- **`catch` mudos de `app.js`**: se barrieron los 6 vacíos y son todos benignos
  (sessionStorage, scrollIntoView, updateCartUI, cache de localStorage, y la lectura no
  crítica del cupón fresco). El único peligroso —guardar el pedido— ya lleva su fallo
  en el propio mensaje de WhatsApp desde `0d24b0b`. Nada accionable.

## Rechazos que SÍ queremos (no tocar)

De las 41 escrituras del panel, dos siguen rechazadas a propósito: un admin no puede
borrar al dueño, ni borrarse a sí mismo.

## Para que la experiencia sea "excepcional"

Sigue siendo criterio del dueño: **qué le molesta HOY al usarlo**, del panel y de la
tienda. Con esa lista, el método de arriba sirve para verificar cada cambio midiendo.

---

## Herramientas de esta sesión (scratchpad, se borran al cerrarla)

- `gen-banco-admin.py` — regenera `_test-admin.html`. El stub nuevo **filtra de
  verdad** en `where`/`orderBy`/`limit` (el viejo devolvía la colección entera),
  anota **toda** escritura en `window.__writes`, tiene las colecciones con sus
  nombres reales (`ventasMayoristas`, no `ventasMay`; `config/resenasConfig`, no
  `config/resenas`), y guarda los errores en `window.__errores` porque **el lector de
  consola de este entorno devuelve un buffer viejo** y no sirve para medir.
- `_test-tienda.html` ahora también filtra de verdad, y acepta `?cupon=` (ok, cubre,
  usado, agotado, minimo, inactivo, cero) y `?stock=justo`.
- `test-admin-writes.js` — las 41 escrituras del panel contra el motor de reglas.
- `test-resenas.js` — los 14 casos del flujo de reseña.
- `migrar-pngs.py` — la migración de imágenes, con `--solo=N` y verificación.
- `verificar-imagenes.py` — revisa que las 900 imágenes de producto respondan.

Al armar datos de prueba, **usar los nombres de campo reales**: las reseñas son
`comentario`/`visible` (no `texto`/`aprobada`), los cupones `monto`/`limiteCompra`
(no `descuento`/`minimoCompra`), y los contadores usan `count` (no `n`). Con nombres
inventados el banco "encuentra" bugs que no existen: pasó dos veces en esta sesión.
