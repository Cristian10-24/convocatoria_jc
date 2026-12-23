// Script inicial de medición (va en <head>, antes que todo). Es pequeño y no bloquea:
// 1. Consent Mode: todo "denied" por defecto; si la persona ya aceptó en este navegador, se actualiza a "granted".
// 2. País y tipo de página según la ruta → evento pagina_vista (y view_content en las landings).
// 3. Un solo escucha de clics: los elementos con data-track (plan de medición) se convierten en eventos.
// 4. En las landings, GTM (~116 KB) se pide con la primera interacción (toque, tecla, desplazamiento) o ESPERA_MS
//    después de la carga, lo que pase primero: así no compite con la imagen principal (LCP). En las páginas del
//    formulario se pide de inmediato, para no perder a quien completa pasos rápido. Los eventos anteriores esperan en
//    el dataLayer y GTM los procesa al llegar.
// Consent Mode v2 en modo básico: todo denegado por defecto; la elección guardada (por categoría y de la versión vigente
// del aviso) lo actualiza.
// En /admin y /fase-2 no corre nada (tienen datos personales, y el enlace de la fase 2 lleva un permiso).
import { VERSION_AVISO } from "./cookies";
import { CLAVE_CONSENTIMIENTO, DIAS_CONSENTIMIENTO, EVENTOS, PAIS_POR_SEGMENTO, PARAMETROS } from "./eventos";

/** Espera tras la carga antes de pedir GTM si la persona no interactúa. */
export const ESPERA_MS = 4000;

/** Atributo del elemento marcado → parámetro del evento. */
const ATRIBUTOS = {
  ubicacion: "data-ubicacion", pais: "data-pais", canal: "data-canal", requisito: "data-requisito",
  otra_ciudad: "data-otra", ciudad: "data-ciudad", direccion: "data-direccion",
} as const;

export function scriptInicial(idGtm: string): string {
  const c = JSON.stringify({ id: idGtm, paises: PAIS_POR_SEGMENTO, params: PARAMETROS, eventos: EVENTOS, attrs: ATRIBUTOS, clave: CLAVE_CONSENTIMIENTO, dias: DIAS_CONSENTIMIENTO, version: VERSION_AVISO });
  return `(function(){try{
var C=${c},w=window,d=document,l=location;
if(/^\\/(admin|fase-2)/.test(l.pathname))return;
var dl=w.dataLayer=w.dataLayer||[];function gtag(){dl.push(arguments)}w.gtag=gtag;
gtag("consent","default",{ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied",analytics_storage:"denied",wait_for_update:500});
gtag("set","ads_data_redaction",true);
var dec=null;try{var g=JSON.parse(localStorage.getItem(C.clave)||"null");if(g&&typeof g.a==="boolean"&&typeof g.p==="boolean"&&g.v===C.version&&Date.now()-g.t<C.dias*864e5)dec={analitica:g.a,publicidad:g.p}}catch(e){}
if(dec&&(dec.analitica||dec.publicidad)){var ad=dec.publicidad?"granted":"denied";gtag("consent","update",{analytics_storage:dec.analitica?"granted":"denied",ad_storage:ad,ad_user_data:ad,ad_personalization:ad})}
w.__jcMedicion=true;w.__jcConsentimiento=dec;
var s=l.pathname.split("/").filter(Boolean),p0=s[0]||"",
tipo=!p0?"principal":C.paises[p0]?"pais":p0==="inscripcion"?(s[1]?"formulario":"selector_pais"):p0==="privacidad"?"legal":"otra",
pais=C.paises[p0]||(p0==="inscripcion"&&C.paises[s[1]])||"sin_definir";w.__jcPais=pais;d.documentElement.setAttribute("data-jc-pagina",tipo);
dl.push({"gtm.start":Date.now(),event:"gtm.js"});
dl.push({event:"pagina_vista",pais:pais,tipo_pagina:tipo});
var ult={};
d.addEventListener("click",function(e){var t=e.target;if(!t||!t.closest)return;var el=t.closest("[data-track]");if(!el)return;
var ev=el.getAttribute("data-track");if(C.eventos.indexOf(ev)<0)return;
var k=ev+"|"+(el.getAttribute("data-ubicacion")||"")+"|"+(el.getAttribute("data-ciudad")||""),n=Date.now();if(ult[k]&&n-ult[k]<400)return;ult[k]=n;
var o={event:ev};for(var a in C.attrs){var v=el.getAttribute(C.attrs[a]);if(v)o[a]=v.slice(0,C.params[a])}
if(!o.pais)o.pais=pais;if(el.type==="checkbox")o.marcado=String(!!el.checked);dl.push(o)},true);
var hecho=false,IN=["pointerdown","keydown","scroll","touchstart"];
function cargar(){if(hecho)return;hecho=true;IN.forEach(function(x){w.removeEventListener(x,ya,true)});var j=d.createElement("script");j.async=true;j.src="https://www.googletagmanager.com/gtm.js?id="+encodeURIComponent(C.id);d.head.appendChild(j)}
function ya(){(w.requestIdleCallback||function(f){w.setTimeout(f,1)})(cargar,{timeout:2000})}
IN.forEach(function(x){w.addEventListener(x,ya,{capture:true,passive:true,once:true})});
function luego(){if(tipo==="principal"||tipo==="pais")dl.push({event:"view_content",pais:pais});w.setTimeout(ya,${ESPERA_MS})}
if(tipo==="formulario"||tipo==="selector_pais")cargar();else if(d.readyState==="complete")luego();else w.addEventListener("load",luego);
}catch(e){}})();`;
}
