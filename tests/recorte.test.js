// node tests/recorte.test.js · escenarios sintéticos, sin archivos ni red
const assert=require('node:assert/strict');
const recorte=require('../admin-recorte.js');
const width=220,height=280;
function foto(fondo){
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const luz=Math.round((x-y)/20);
    data.set([...fondo.map(v=>v+luz),255],(y*width+x)*4);
  }
  return {data,width,height};
}
function rect(img,x,y,w,h,rgb){
  for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)
    img.data.set([...rgb,255],(j*width+i)*4);
}
for(const color of [[240,240,240],[90,122,147],[44,44,44],[193,166,122]]){
  const test=foto(color);
  assert.equal(recorte(test),null);
  rect(test,42,29,136,220,[175,66,23]);
  rect(test,50,58,120,120,color);
  rect(test,51,83,104,10,[15,33,22]);
  rect(test,196,180,6,6,[114,30,14]);
  const m=recorte(test);
  assert.ok(m&&m.confianza);
  assert.equal(m.mask[100*width+110],255,'Conserva etiqueta del mismo color que el fondo');
  assert.equal(m.mask[181*width+198],0,'Descarta objetos aislados');
  assert.equal(m.left,42);
  assert.equal(m.right,177);
}
const frasco=foto([248,248,248]);
rect(frasco,59,38,102,18,[20,31,22]);
rect(frasco,48,72,124,155,[155,82,31]);
const f=recorte(frasco);
assert.equal(f.top,38);
assert.equal(f.mask[63*width+115],255,'No separar tapa y frasco');
const bolsa=foto([245,245,245]);
rect(bolsa,47,50,126,194,[105,73,41]);
rect(bolsa,49,34,122,4,[230,230,230]);
rect(bolsa,46,101,8,72,[240,240,240]);
const b=recorte(bolsa,12,true);
assert.ok(b.mask[35*width+101]>100,'Conserva el sello semitransparente');
assert.equal(b.mask[125*width+108],255);
assert.equal(b.mask[12*width+11],0);
assert.equal(b.mask.length,width*height);
console.log('OK · fondos claros, oscuros y de color, etiqueta, tapa y bolsa transparente');
