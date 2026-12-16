/* Una sola foto en memoria. El original nunca se envía para calcular el recorte. */
const FotosPDF=(()=>{
  const elegidas=new WeakMap(),procesadas=new WeakSet();
  const lienzo=(w,h)=>{
    const c=document.createElement('canvas');c.width=w;c.height=h;return c;
  };
  function componer(fuente,mascara,rect,sombra){
    const {x,y,w,h}=rect;
    const s=Math.min(1200,Math.max(512,Math.round(Math.max(w,h)/.84)));
    const salida=lienzo(s,s),ctx=salida.getContext('2d');
    const escala=.84*s/Math.max(w,h);
    const corte=lienzo(fuente.width,fuente.height),f=corte.getContext('2d');
    f.drawImage(fuente,0,0);
    f.globalCompositeOperation='destination-in';
    f.imageSmoothingEnabled=true;
    f.imageSmoothingQuality='high';
    if('filter' in f)f.filter='blur('+Math.max(.5,Math.max(fuente.width,fuente.height)*.00085)+'px)';
    f.drawImage(mascara,0,0,fuente.width,fuente.height);
    ctx.fillStyle='#fff';ctx.fillRect(0,0,s,s);
    if(sombra){
      ctx.save();
      ctx.translate(s/2,s/2+h*escala/2);
      ctx.scale((w*escala*.62),s*.044);
      const grad=ctx.createRadialGradient(0,0,0,0,0,1);
      grad.addColorStop(0,'rgba(35,29,19,.21)');grad.addColorStop(1,'rgba(35,29,19,0)');
      ctx.fillStyle=grad;ctx.fillRect(-1,-1,2,2);
      ctx.restore();
    }
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(corte,s/2-(x+w/2)*escala,s/2-(y+h/2)*escala,fuente.width*escala,fuente.height*escala);
    corte.width=1;
    return salida;
  }
  function automatica(src,res,w,h,sombra){
    const mascara=lienzo(w,h),ctx=mascara.getContext('2d'),m=ctx.createImageData(w,h);
    for(let i=0;i<w*h;i++)m.data[4*i+3]=res.mask[i];
    ctx.putImageData(m,0,0);
    const sx=src.width/w,sy=src.height/h;
    let arriba=res.top;
    for(let i=0;i<res.top*w;i++)if(res.mask[i]>95){arriba=Math.floor(i/w);break;}
    return componer(src,mascara,{x:res.left*sx,y:arriba*sy,w:(res.right+1-res.left)*sx,h:(res.bottom+1-arriba)*sy},sombra);
  }
  function manual(src,puntos,sombra){
    const m=lienzo(src.width,src.height),ctx=m.getContext('2d');
    ctx.beginPath();puntos.forEach(([x,y])=>ctx.lineTo(x,y));ctx.closePath();ctx.fill();
    const xs=puntos.map(p=>p[0]),ys=puntos.map(p=>p[1]);
    const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
    if(w<12||h<12)return null;
    return componer(src,m,{x,y,w,h},sombra);
  }
  function etiqueta(input,file,retocada){
    const label=input.parentElement;
    label.querySelector('span').textContent=file?(retocada?'Fondo blanco ✓':'Foto original ✓'):'Elegir foto';
    label.querySelector('img')?.remove();
    const editar=label.nextElementSibling;
    if(editar?.classList.contains('wp-revisar'))editar.hidden=!file;
    if(!file)return;
    const img=new Image(44,44);
    img.alt='Vista previa';img.style.objectFit='contain';
    img.onload=img.onerror=()=>URL.revokeObjectURL(img.src);
    img.src=URL.createObjectURL(file);
    label.appendChild(img);
  }
  function abrir(input,nombre,reeditar=false){
    const original=input.files?.[0];
    if(!original||document.getElementById('fotoPDF'))return;
    const dialog=document.createElement('dialog');
    dialog.id='fotoPDF';
    dialog.setAttribute('aria-labelledby','fotoTitulo');
    dialog.innerHTML=`<header><div><small>PDF SEMANAL · FOTO DE PRODUCTO</small><h3 id="fotoTitulo"></h3></div><button type="button" data-close aria-label="Cerrar">×</button></header>
      <div class="fp-compare">
        <figure><figcaption>Original</figcaption><div><canvas id="fpAntes"></canvas></div></figure>
        <figure><figcaption>Vista previa</figcaption><div id="fpDespues"></div></figure>
      </div>
      <div class="fp-options">
        <label>Recorte<select id="fpModo"><option value="normal">Automático</option><option value="bolsa">Bolsa transparente</option><option value="manual">Marcar contorno</option></select></label>
        <label id="fpNivel">Quitar más fondo<input type="range" id="fpTol" min="5" max="78" value="24"></label>
        <button type="button" id="fpDeshacer" hidden>Deshacer punto</button>
        <label><input type="checkbox" id="fpSombra" checked> Sombra suave</label>
      </div>
      <p role="status" id="fpAviso"></p>
      <footer><button type="button" data-close>Cancelar</button><button type="button" id="fpOriginal">Usar original</button><button type="button" id="fpUsar" disabled>Usar fondo blanco</button></footer>`;
    const q=id=>dialog.querySelector('#'+id);
    const antes=q('fpAntes'),despues=q('fpDespues'),modo=q('fpModo'),aviso=q('fpAviso'),sombra=q('fpSombra'),usar=q('fpUsar'),nivel=q('fpTol');
    q('fotoTitulo').textContent=nombre;
    document.body.appendChild(dialog);
    let worker,fuente,pequena,salida,timer,aceptada=false,secuencia=0;
    const puntos=[];
    const interruptor=document.getElementById('wpAddNewBtn');
    if(interruptor)interruptor.disabled=true;
    dialog.onclose=()=>{
      clearTimeout(timer);worker?.terminate();dialog.remove();
      if(interruptor)interruptor.disabled=false;
      if(!aceptada&&!reeditar){
        elegidas.delete(input);
        input.value='';
        etiqueta(input,null);
      }
    };
    dialog.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>dialog.close());
    dialog.addEventListener('keydown',e=>e.stopPropagation());
    dialog.showModal();
    function confirmar(file,procesada){
      if(!dialog.open||!input.isConnected)return;
      if(procesada)procesadas.add(file);
      elegidas.set(input,file);
      etiqueta(input,file,procesada);
      aceptada=true;dialog.close();
    }
    q('fpOriginal').onclick=()=>confirmar(original,false);
    usar.onclick=()=>{
      if(!salida||usar.disabled)return;
      usar.disabled=true;
      const actual=salida;
      actual.toBlob(blob=>{
        if(!dialog.open||actual!==salida)return;
        if(!blob||blob.size>=6*1024*1024){
          aviso.textContent='No se pudo guardar el recorte. Probá otra foto.';return;
        }
        const webp=blob.type==='image/webp';
        const file=new File([blob],'producto.'+(webp?'webp':'png'),{type:blob.type});
        file._mime=blob.type;file._ext=webp?'webp':'png';
        confirmar(file,true);
      },'image/webp',.91);
    };
    function mostrar(canvas,mensaje){
      salida=canvas;
      despues.replaceChildren(...(canvas?[canvas]:[]));
      aviso.textContent=mensaje;
      usar.disabled=!canvas;
    }
    function redibujar(){
      const ctx=antes.getContext('2d');
      ctx.drawImage(fuente,0,0);
      if(modo.value!=='manual'||!puntos.length)return;
      ctx.lineWidth=Math.max(2,fuente.width/160);ctx.strokeStyle='#64dd93';ctx.fillStyle='#1d5131';
      ctx.beginPath();puntos.forEach(([x,y])=>ctx.lineTo(x,y));ctx.closePath();ctx.stroke();
      puntos.forEach(([x,y])=>{ctx.beginPath();ctx.arc(x,y,ctx.lineWidth*1.35,0,Math.PI*2);ctx.fill();ctx.stroke();});
    }
    function ejecutar(){
      if(!fuente||!dialog.open)return;
      const libre=modo.value==='manual',bolsa=modo.value==='bolsa';
      const id=++secuencia;
      clearTimeout(timer);worker?.terminate();
      redibujar();
      q('fpNivel').hidden=libre;
      q('fpDeshacer').hidden=!libre;
      antes.style.cursor=libre?'crosshair':'default';
      if(libre){
        mostrar(puntos.length>=3?manual(fuente,puntos,sombra.checked):null,
          'Tocá el borde del producto en la foto original, en orden. Agregá puntos hasta rodearlo.');return;
      }
      mostrar(null,'Separando el fondo en este equipo…');
      timer=setTimeout(()=>{
        function error(){if(id===secuencia&&dialog.open)mostrar(null,'No se pudo separar el fondo. Probá Marcar contorno o usá la foto original.');}
        try{
          worker=new Worker('admin-recorte.js');
          worker.onerror=error;
          worker.onmessage=e=>{
            if(!dialog.open||id!==secuencia)return;
            worker.terminate();
            if(!e.data){error();return;}
            const canvas=automatica(fuente,e.data,pequena.width,pequena.height,sombra.checked);
            mostrar(canvas,!e.data.confianza?'Revisá el borde. Si falta una parte o sobra fondo, ajustá el recorte o marcá el contorno.':
              bolsa?'Revisá el plástico y las costuras. Si se pierden, bajá el ajuste o marcá el contorno.':
              'Revisá el envase y la etiqueta. La foto se sube recién al agregar los productos.');
          };
          worker.postMessage({image:pequena,tolerancia:+nivel.value,bolsa});
        }catch{error();}
      },110);
    }
    modo.onchange=()=>{nivel.value=modo.value==='bolsa'?12:24;ejecutar();};
    sombra.onchange=nivel.oninput=ejecutar;
    q('fpDeshacer').onclick=()=>{puntos.pop();ejecutar();};
    antes.onclick=e=>{
      if(!fuente||modo.value!=='manual')return;
      const r=antes.getBoundingClientRect();
      puntos.push([(e.clientX-r.left)*antes.width/r.width,(e.clientY-r.top)*antes.height/r.height]);ejecutar();
    };
    aviso.textContent='Preparando la foto en este equipo…';
    async function leer(){
      if(!/^image\/(jpeg|png|webp)$/.test(original.type)||original.size>16*1024*1024){
        q('fpOriginal').disabled=true;
        aviso.textContent='Elegí una foto JPG, PNG o WebP de hasta 16 MB.';return;
      }
      const img=new Image();
      const url=URL.createObjectURL(original);
      try{
        img.src=url;await img.decode();
        if(!dialog.open)return;
        const w=img.naturalWidth,h=img.naturalHeight;
        if(Math.min(w,h)<32||Math.max(w/h,h/w)>8||w*h>42000000)throw Error('tamaño');
        const factor=Math.min(1,1600/Math.max(w,h));
        fuente=lienzo(Math.round(w*factor),Math.round(h*factor));
        const ctx=fuente.getContext('2d');
        ctx.fillStyle='#fff';ctx.fillRect(0,0,fuente.width,fuente.height);
        ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,fuente.width,fuente.height);
        antes.width=fuente.width;antes.height=fuente.height;
        const escala=Math.min(1,512/Math.max(w,h));
        const mini=lienzo(Math.round(w*escala),Math.round(h*escala));
        const g=mini.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(fuente,0,0,mini.width,mini.height);
        pequena=g.getImageData(0,0,mini.width,mini.height);
        ejecutar();
      }catch{
        q('fpOriginal').disabled=true;aviso.textContent='No se pudo abrir la imagen. Probá con un JPG o PNG de menor tamaño.';
      }finally{URL.revokeObjectURL(url);}
    }
    leer();
  }
  return {abrir,archivo:input=>elegidas.get(input),procesada:file=>procesadas.has(file)};
})();
