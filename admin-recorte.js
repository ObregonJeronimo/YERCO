/* Segmentación local. Aprende la paleta del borde con k-medias y conserva
   la región central conectada. No requiere pesos, modelos remotos ni red. */
function recortarProducto({data,width:w,height:h},tolerancia=26,bolsa=false){
  const size=w*h, borde=[], k=5;
  const color=i=>[data[4*i],data[4*i+1],data[4*i+2]];
  function distancia(i,c){
    const r=data[4*i]-c[0],g=data[4*i+1]-c[1],b=data[4*i+2]-c[2];
    const luz=(r+g+b)/3;
    return luz*luz+((r-g)**2+(g-b)**2+(b-r)**2)*.52;
  }
  const banda=Math.max(2,Math.floor(Math.min(w,h)*.038));
  for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2)
    if(x<banda||x>=w-banda||y<banda||y>=h-banda)borde.push(y*w+x);
  const centros=[color(borde[0])];
  function vecino(i){
    let id=0,min=Infinity;
    for(let j=0;j<centros.length;j++){
      const d=distancia(i,centros[j]);
      if(d<min){min=d;id=j;}
    }
    return id;
  }
  // Inicialización determinista. No entrenar con los colores del centro del envase.
  for(let j=1;j<k;j++){
    let max=0,id=0;
    for(const i of borde){
      const d=distancia(i,centros[vecino(i)]);
      if(d>max){max=d;id=i;}
    }
    if(max<9)break;
    centros.push(color(id));
  }
  for(let paso=0;paso<7;paso++){
    const sum=centros.map(()=>[0,0,0,0]);
    for(const i of borde){
      const s=sum[vecino(i)];
      s[0]+=data[4*i];s[1]+=data[4*i+1];s[2]+=data[4*i+2];s[3]++;
    }
    sum.forEach((s,j)=>{if(s[3])centros[j]=s.slice(0,3).map(n=>n/s[3]);});
  }
  // Si la tapa o la base toca el marco, su color no debe enseñarle al
  // modelo que el producto es parte del fondo. Priorizar los cuatro rincones.
  const total=centros.map(()=>0),rincones=centros.map(()=>0);
  for(const i of borde){
    const j=vecino(i),x=i%w,y=Math.floor(i/w);
    total[j]++;
    if((x<w*.16||x>w*.84)&&(y<h*.16||y>h*.84))rincones[j]++;
  }
  for(let j=centros.length-1;j>=0;j--)
    if(rincones[j]===0&&total[j]<borde.length*.20&&centros.length>1)centros.splice(j,1);
  const valores=borde.map(i=>Math.sqrt(distancia(i,centros[vecino(i)]))).sort((a,b)=>a-b);
  const ruido=valores[Math.floor(.85*valores.length)];
  const umbral=Math.max(4,tolerancia+Math.min(ruido,23)*.65);
  const score=new Uint8Array(size);
  for(let i=0;i<size;i++)score[i]=Math.min(255,Math.sqrt(distancia(i,centros[vecino(i)])));
  const clases=new Int32Array(size), cola=new Int32Array(size);
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x;
    if(score[i]<umbral*.62)continue;
    let n=0;
    for(let p=i-w;p<=i+w;p+=w)n+=(score[p-1]>umbral)+(score[p]>umbral)+(score[p+1]>umbral);
    if(n>=4)clases[i]=-1;
  }
  const regiones=[];
  let id=0,mayor=0,elegida=0;
  const saltos=[-1,1,-w,w,-w-1,-w+1,w-1,w+1];
  for(let i=w;i<size-w;i++){
    if(clases[i]!==-1)continue;
    id++;
    let fin=1,peso=0,x0=w,x1=0,y0=h,y1=0;
    cola[0]=i;clases[i]=id;
    for(let j=0;j<fin;j++){
      const a=cola[j];
      const x=a%w,y=Math.floor(a/w);
      x0=Math.min(x0,x);x1=Math.max(x1,x);
      y0=Math.min(y0,y);y1=Math.max(y1,y);
      peso+=1.1-((a%w)/w-.5)**2*1.8-(a/size-.5)**2*1.8;
      for(const paso of saltos){
        const b=a+paso;
        if(clases[b]===-1){clases[b]=id;cola[fin++]=b;}
      }
    }
    if(peso>12)regiones[id]={id,peso,x0,x1,y0,y1};
    if(peso>mayor){mayor=peso;elegida=id;}
  }
  if(!regiones[elegida]||mayor<size*.007)return null;
  // Una tapa, la etiqueta y el contenido pueden quedar separados por una
  // franja blanca. Reunir las partes alineadas antes de calcular la silueta.
  const originales=regiones[elegida];
  let caja={...originales};
  const usar=new Set([elegida]);
  const cerca=Math.max(4,Math.min(w,h)*.10);
  for(let iter=0;iter<3;iter++){
    for(const zona of regiones){
      if(!zona||usar.has(zona.id)||zona.peso<Math.max(15,mayor*.019))continue;
      const gapX=Math.max(zona.x0-caja.x1,caja.x0-zona.x1);
      const gapY=Math.max(zona.y0-caja.y1,caja.y0-zona.y1);
      if(gapX>cerca||gapY>cerca||Math.min(gapX,gapY)>0)continue;
      if((zona.x0<2||zona.y0<2||zona.x1>=w-3||zona.y1>=h-3)&&zona.peso<mayor*.15)continue;
      usar.add(zona.id);
      caja.x0=Math.min(caja.x0,zona.x0);caja.y0=Math.min(caja.y0,zona.y0);
      caja.x1=Math.max(caja.x1,zona.x1);caja.y1=Math.max(caja.y1,zona.y1);
    }
  }

  // Cerrar huecos de etiquetas y brillos internos. En bolsas conservar el
  // contorno de las costuras aunque se vea el fondo entre los granos.
  const mask=new Uint8ClampedArray(size);
  let left=w,top=h,right=0,bottom=0;
  for(let y=1;y<h-1;y++){
    let a=w,b=-1;
    for(let x=1;x<w-1;x++){
      const i=y*w+x;
      if(!usar.has(clases[i]))continue;
      a=Math.min(a,x);b=x;
      mask[i]=255;
    }
    if(b<0)continue;
    top=Math.min(top,y);bottom=y;left=Math.min(left,a);right=Math.max(right,b);
    if(bolsa||usar.size>1)mask.fill(255,y*w+a,y*w+b+1);
  }
  if(bolsa||usar.size>1){
    for(let x=left;x<=right;x++){
      let a=top,b=bottom;
      while(a<=b&&!mask[a*w+x])a++;
      while(b>=a&&!mask[b*w+x])b--;
      for(let y=a;y<=b;y++)mask[y*w+x]=255;
    }
  }
  let fin=1;
  mask[0]=1;cola[0]=0;
  for(let j=0;j<fin;j++){
    const a=cola[j];
    for(let s=0;s<4;s++){
      const b=a+saltos[s];
      if(mask[b]===0){mask[b]=1;cola[fin++]=b;}
    }
  }
  for(let i=0;i<size;i++)mask[i]=mask[i]===1?0:255;
  // La película transparente suele extenderse un poco más allá del relleno.
  // Conservar el contraste residual y dejar caer el fondo gradualmente.
  if(bolsa){
    const radio=Math.max(3,Math.ceil(Math.min(w,h)*.026));
    const sello=Math.min(top,Math.round((bottom-top)*.14));
    const distanciaBorde=new Uint8Array(size).fill(255);
    fin=0;
    for(let i=0;i<size;i++)if(mask[i]){cola[fin++]=i;distanciaBorde[i]=0;}
    for(let j=0;j<fin;j++){
      const a=cola[j],paso=distanciaBorde[a]+1;
      if(paso>radio)continue;
      for(let n=0;n<4;n++){
        const b=a+saltos[n];
        if(distanciaBorde[b]!==255||Math.abs(a%w-b%w)>1)continue;
        distanciaBorde[b]=paso;cola[fin++]=b;
        const afinidad=Math.max(0,Math.min(1,(score[b]-ruido*.5)/(umbral*1.45)));
        mask[b]=255*afinidad*afinidad*(1-paso/(radio+1));
      }
    }
    // En la parte alta puede quedar una soldadura casi incolora. Sobre un
    // fondo claro recuperar sus pliegues sin oscurecer el blanco puro.
    if(sello>0&&ruido<12&&centros.every(c=>Math.min(...c)>185)){
      const extra=Math.floor((right-left)*.045);
      for(let y=top-sello;y<top;y++)for(let x=Math.max(0,left-extra);x<=Math.min(w-1,right+extra);x++){
        const i=y*w+x;
        const borde=Math.min(1,(y-top+sello)/4,(x-left+extra)/6,(right+extra-x)/6);
        // Una sombra en la base no debe ocultar la soldadura superior. Comparar
        // también contra el fondo de la misma fila con su gradiente de luz.
        const x0=y*w+1,x1=y*w+w-2;
        const ref=color(x0).map((v,k)=>v+(data[4*x1+k]-v)*x/w);
        const contraste=Math.max(score[i],Math.sqrt(distancia(i,ref))*.76);
        const tinta=Math.max(0,Math.min(1,(contraste-ruido*.45)/10));
        // Un gradiente lento de luz no es una costura.
        const delta=Math.max(2,Math.round(h*.016));
        const p0=Math.max(0,y-delta)*w+x,p1=Math.min(h-1,y+delta)*w+x;
        const detalle=Math.max(Math.sqrt(distancia(i,color(p0))),Math.sqrt(distancia(i,color(p1))));
        const relieve=Math.min(1,Math.max(0,(detalle-1)/6));
        mask[i]=Math.max(mask[i],borde*tinta*relieve*222);
      }
    }
  }
  // Velo del plástico en los márgenes: atenuar solo colores afines al fondo
  // cerca del borde. En el centro conservar cada píxel de la etiqueta.
  if(bolsa){
    const a=Math.max(2,Math.round(Math.min(w,h)*.017));
    const copia=mask.slice();
    for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
      const i=y*w+x;
      if(copia[i]!==255||score[i]>umbral*2)continue;
      if(copia[i-a]===255&&copia[i+a]===255&&copia[i-w*a]===255&&copia[i+w*a]===255)continue;
      const alpha=Math.min(1,score[i]/(umbral*2));
      mask[i]=255*(.07+.93*alpha*alpha);
    }
  }
  const confianza=usar.size<6&&ruido<19&&left>2&&top>2&&right<w-3&&bottom<h-3&&mayor>size*.055;
  return {mask,left,top,right,bottom,confianza};
}

if(typeof module!=='undefined'&&module.exports)module.exports=recortarProducto;
else self.onmessage=({data})=>{
  const r=recortarProducto(data.image,data.tolerancia,data.bolsa);
  self.postMessage(r,r?[r.mask.buffer]:[]);
};
