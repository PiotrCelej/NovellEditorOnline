import pl from './locales/pl.js';
import en from './locales/en.js';
import de from './locales/de.js';
import fr from './locales/fr.js';
import es from './locales/es.js';

const catalogs={pl,en,de,fr,es};
const locales={pl:'pl-PL',en:'en-GB',de:'de-DE',fr:'fr-FR',es:'es-ES'};
export const DEFAULT_LANGUAGE='en';
export const normalizeLanguage=value=>typeof value==='string'&&Object.hasOwn(catalogs,value)?value:DEFAULT_LANGUAGE;
let language=DEFAULT_LANGUAGE;
const rendered=new Map();
export const getLanguage=()=>language;
export const locale=()=>locales[language];
export function setLanguage(value){language=normalizeLanguage(value);if(typeof document!=='undefined')document.documentElement.lang=language;}
export function t(key,parameters={}){
  const template=Object.hasOwn(catalogs[language],key)?catalogs[language][key]:Object.hasOwn(en,key)?en[key]:String(key);
  const result=template.replace(/\{(\w+)\}/g,(match,name)=>Object.hasOwn(parameters,name)?String(parameters[name]):match);
  if(template!==key){if(rendered.size>1000)rendered.delete(rendered.keys().next().value);rendered.set(result,{key,parameters});}
  return result;
}
export function retranslate(text){const message=rendered.get(text);return message?t(message.key,message.parameters):text;}
export function applyTranslations(root=document){
  for(const element of root.querySelectorAll('[data-i18n]'))element.textContent=t(element.dataset.i18n);
  for(const attribute of ['title','aria-label','placeholder','data-placeholder','content']){
    for(const element of root.querySelectorAll(`[data-i18n-${attribute}]`))element.setAttribute(attribute,t(element.getAttribute(`data-i18n-${attribute}`)));
  }
}
