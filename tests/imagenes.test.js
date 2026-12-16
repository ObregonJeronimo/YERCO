// node tests/imagenes.test.js — sin red, Storage ni credenciales
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const read=f=>fs.readFileSync(f,'utf8');
const app=read('app.js'),admin=read('admin.html');
const descargar=[];
const img={src:'a.jpg',dataset:{},style:{},getAttribute(k){return this[k];}};
const card={setAttribute(){},querySelectorAll(){return [];},querySelector:s=>s==='.product-image img'?img:null};
const c=vm.createContext({
  document:{querySelector:()=>card},carrito:[],_setAtcButton(){},
  productos:['a','b','c'].map(id=>({id,imagen:id+'.jpg'})),
  Image:class{constructor(){descargar.push(this);}}
});
vm.runInContext(app.match(/function optImg\(url,w\)[^\n]+/)[0]+'\n'+app.match(/function selectGrupoMiembro\([\s\S]*?\n\}/)[0],c);
c.selectGrupoMiembro('a','b');
c.selectGrupoMiembro('a','c');
descargar[1].onload();
descargar[0].onload();
assert.equal(img.src,'c.jpg');
c.selectGrupoMiembro('a','a');
c.selectGrupoMiembro('a','c');
descargar[2].onload();
assert.equal(img.src,'c.jpg');
assert.ok(!app.slice(app.indexOf('function renderProducts('),app.indexOf('function selectGrupoMiembro(')).includes('new Image()'));
const galeria=app.slice(app.indexOf('const imgsHtml=_pdmImages'),app.indexOf('const carouselNav=_pdmImages'));
const html=vm.runInNewContext(galeria+'imgsHtml',{_pdmImages:['1.jpg','2.jpg','3.jpg'],p:{nombre:'Prueba'},esc:s=>s});
assert.equal(html.match(/ src=/g).length,1);
assert.equal(html.match(/ data-src=/g).length,2);
const fotos=[],docs=[];
const elementos={wpNewStock:{valueAsNumber:0},wpNCat_0:{value:'Frutos'},wpNCat_1:{value:'Frutos'},wpFoto_0:{files:['foto1']},wpFoto_1:{files:['foto2']},wpAddNewBtn:{},wpNewCount:{}};
const fake=vm.createContext({
  document:{getElementById:id=>elementos[id],querySelector:()=>({checked:true})},
  window:{},FotosPDF:{archivo:input=>input?.files[0]},wpNewProds:[{nombre:'A',costo:100},{nombre:'B',costo:200}],
  allProducts:[],generarSlug:n=>n,roundPrice:Math.round,_redondearMayorista:Math.round,
  db:{batch:()=>({set:(_,p)=>docs.push(p),commit:async()=>{}}),collection:()=>({doc:()=>({})})},
  async uploadImage(file){fotos.push(file);return 'url-'+file;},showAdminToast(msg,t){if(t==='error')throw Error(msg);},
  logAction(){},loadProducts(){},renderWpNew(){}
});
const alta=admin.match(/async function wpAddNewProds\(\)[\s\S]*?finally\{btn.disabled=false;[^\n]+/)[0];
vm.runInContext(alta,fake);
fake.wpAddNewProds().then(()=>{
  assert.deepEqual(fotos,['foto1','foto2']);
  assert.deepEqual(docs.map(p=>p.imagen),['url-foto1','url-foto2']);
  assert.equal(docs[0].stock,0);
  console.log('OK · cambio rápido, galería diferida, foto individual y stock inicial cero');
}).catch(e=>{console.error(e);process.exitCode=1;});
