/* Navegación del panel. Sólo se restaura una ruta después de validar al administrador. */
window.RutasAdmin=(()=>{
  const menu=document.getElementById('adminSidebar');
  const rutas=new Map([...menu.querySelectorAll('a[data-seccion]')].map(a=>[a.dataset.seccion,a.getAttribute('href')]));
  rutas.set('excel','/admin/excel');
  rutas.set('excelNew','/admin/excel-nuevo');
  rutas.set('excelJoaco','/admin/excel-joaco');
  const vistas=['','/gastos','/gastos-fijos','/analisis'];
  const raiz=rutas.get('stats');
  const ganancias=raiz+'/ganancias';
  let habilitado=false,restaurando=false;
  function escribir(url){
    if(!habilitado||!url||location.pathname+location.search===url)return;
    history[restaurando?'replaceState':'pushState'](null,'',url);
  }
  function mes(periodo,tab=0){
    const extra=periodo===_mesActual()?'':'?mes='+periodo;
    escribir(raiz+(vistas[tab]||'')+extra);
  }
  function anual(anio){
    const extra=anio===Number(_mesActual().slice(0,4))?'':'?anio='+anio;
    escribir(ganancias+extra);
  }
  function seccion(sec){
    if(sec!=='stats')escribir(rutas.get(sec));
  }
  function restaurar(){
    if(!habilitado)return;
    const path=location.pathname.replace(/\/+$/,'');
    const query=new URLSearchParams(location.search);
    const tab=vistas.findIndex(v=>raiz+v===path);
    restaurando=true;
    try{
      if(tab>=0||path===ganancias){
        const m=query.get('mes'),hoy=_mesActual(),anio=Number(query.get('anio'));
        _statsMes=/^20\d\d-(0[1-9]|1[012])$/.test(m)&&m<=hoy?m:hoy;
        _statsDiaAbierto=null;
        if(path===ganancias){
          const actual=Number(hoy.slice(0,4));
          switchSection('stats',{anio:Number.isInteger(anio)&&anio>=2000&&anio<=actual?anio:actual});
        }else switchSection('stats',{tab});
        return;
      }
      const entrada=[...rutas].find(([,url])=>url===path);
      switchSection(entrada?entrada[0]:'products');
    }finally{restaurando=false;}
  }
  function iniciar(){
    habilitado=true;
    restaurar();
  }
  function salir(){habilitado=false;}
  menu.addEventListener('click',evento=>{
    const link=evento.target.closest('a[data-seccion]');
    if(!link||evento.defaultPrevented||evento.button!==0||evento.ctrlKey||evento.metaKey||evento.shiftKey||evento.altKey)return;
    evento.preventDefault();
    if(habilitado)switchSection(link.dataset.seccion);
  });
  window.addEventListener('popstate',restaurar);
  return {iniciar,salir,seccion,mes,anual};
})();
