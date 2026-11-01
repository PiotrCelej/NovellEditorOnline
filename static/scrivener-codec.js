import {t} from './i18n.js';
import {validScrivenerPath} from './scrivener-paths.js';
import {readRTF,writeRTF} from './scrivener-format.js';
import {base64ToBytes,bytesToBase64} from './model.js';

export const normalText=text=>text.replace(/\r\n?/g,'\n');
export const textHash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
export function decodeText(bytes){
  let encoding='utf-8',bom=false;
  if(bytes[0]===255&&bytes[1]===254){encoding='utf-16le';bom=true;}else if(bytes[0]===254&&bytes[1]===255){encoding='utf-16be';bom=true;}else bom=bytes[0]===239&&bytes[1]===187&&bytes[2]===191;
  const text=new TextDecoder(encoding,{fatal:true}).decode(bytes);
  if(text.includes('\0'))throw new Error(t('scrivener.encoding'));
  return {text:normalText(text),encoding,bom,newline:text.includes('\r\n')?'\r\n':text.includes('\r')?'\r':'\n'};
}
export function encodeText(text,source){
  text=normalText(text).replace(/\n/g,source.newline||'\n');
  if(source.encoding==='utf-16le'||source.encoding==='utf-16be'){
    const offset=source.bom?2:0,bytes=new Uint8Array(offset+text.length*2),view=new DataView(bytes.buffer),little=source.encoding==='utf-16le';
    if(offset)view.setUint16(0,0xfeff,little);for(let index=0;index<text.length;index++)view.setUint16(offset+index*2,text.charCodeAt(index),little);return bytes;
  }
  const bytes=new TextEncoder().encode(text);if(!source.bom)return bytes;const result=new Uint8Array(bytes.length+3);result.set([239,187,191]);result.set(bytes,3);return result;
}
export async function decodeFiles(files){
  let size=0;const names=new Set(),result=[];
  if(files.length>2000)throw new Error(t('scrivener.limits'));
  for(const file of files){
    if(!validScrivenerPath(file.name)||names.has(file.name.toLocaleLowerCase('pl')))throw new Error(t('scrivener.invalid'));
    if(typeof file.base64!=='string'||file.base64.length>Math.ceil(10*1024*1024/3)*4)throw new Error(t('scrivener.limits'));
    names.add(file.name.toLocaleLowerCase('pl'));const bytes=base64ToBytes(file.base64);size+=bytes.length;if(bytes.length>10*1024*1024||size>100*1024*1024)throw new Error(t('scrivener.limits'));
    const rtf=/\.rtf$/i.test(file.name)||new TextDecoder('ascii').decode(bytes.subarray(0,6)).startsWith('{\\rtf');
    const decoded=rtf?(bytes.length?readRTF(bytes):{text:'',ignoredObjects:false}):decodeText(bytes);
    result.push({...file,...decoded,format:rtf?'rtf':'txt',hash:await textHash(bytes),bytes});
  }
  return result.sort((a,b)=>a.name.localeCompare(b.name,'pl',{numeric:true}));
}
export function encodeSource(text,source){
  if(source.format!=='rtf')return encodeText(text,source);
  if(source.ignoredObjects)throw new Error(t('scrivener.rtfObjects'));
  return writeRTF(normalText(text));
}
