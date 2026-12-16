// Solo claves de navegador. Los archivos generados son publicos.
// En Vercel se usa la misma cuenta que en api/_lib/seo.js. En desarrollo
// se usan las credenciales locales de Google (gcloud auth application-default login).
const fs = require('node:fs');
const path = require('node:path');
const admin = require('firebase-admin');

async function generar() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (process.env.VERCEL && !raw) throw new Error('Falta FIREBASE_SERVICE_ACCOUNT');
  const app = admin.initializeApp({
    projectId: 'yerco-bb620',
    credential: raw ? admin.credential.cert(JSON.parse(raw)) : admin.credential.applicationDefault(),
  });
  try {
    const doc = await app.firestore().doc('_deploy/webKeys').get();
    const { firebase, maps } = doc.data() || {};
    const valida = clave => typeof clave === 'string' && /^AIza[\w-]{35}$/.test(clave);
    if (!valida(firebase) || !valida(maps) || firebase === maps) {
      throw new Error('Claves de navegador invalidas');
    }
    const archivos = [
      ['firebase-config.js', firebase],
      ['mapa-direccion.js', maps],
    ].map(([nombre, clave]) => {
      const plantilla = fs.readFileSync(path.join(__dirname, 'src', nombre), 'utf8');
      if (plantilla.split('__WEB_API_KEY__').length !== 2) throw new Error('Plantilla invalida');
      return [path.join(__dirname, nombre), plantilla.replace('__WEB_API_KEY__', clave)];
    });
    // Una lectura por build. No publicar el resto de la configuración.
    if (process.env.VERCEL) {
      try {
        const foto = (await app.firestore().doc('config/siteContent').get()).get('heroImg');
        if (typeof foto === 'string' && /^https:\/\/firebasestorage\.googleapis\.com\//.test(foto)) {
          const inicio = path.join(__dirname, 'index.html');
          const html = fs.readFileSync(inicio, 'utf8');
          archivos.push([inicio, html.replace('/* hero-publico */ ""', () => JSON.stringify(foto).replace(/</g, '\\u003c'))]);
        }
      } catch { console.warn('Portada sin precarga inicial. Se usará Firestore al abrir.'); }
    }
    for (const [destino, codigo] of archivos) fs.writeFileSync(destino, codigo);
  } finally {
    await app.delete();
  }
}

generar().catch(err => {
  // No imprimir errores que puedan incluir credenciales o el contenido del documento.
  console.error('No se pudo generar la configuracion web. Revisar credenciales y _deploy/webKeys.', err.code || '');
  process.exitCode = 1;
});
