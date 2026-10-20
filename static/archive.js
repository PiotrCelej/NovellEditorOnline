import {t} from './i18n.js';
import {MAX_PROJECT_BYTES,bytesToBase64} from './model.js';
import {isNative,nativeRequest} from './native.js';
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const table=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(bytes){let crc=0xffffffff;for(const byte of bytes)crc=table[(crc^byte)&255]^(crc>>>8);return (crc^0xffffffff)>>>0;}
export function createZip(entries){
  const chunks=[],central=[];let offset=0;
  for(const entry of entries){
    const name=encoder.encode(entry.name),data=entry.bytes??encoder.encode(entry.text),crc=crc32(data);
    const local=new Uint8Array(30+name.length),v=new DataView(local.buffer);
    v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,name.length,true);local.set(name,30);
    chunks.push(local,data);
    const directory=new Uint8Array(46+name.length),d=new DataView(directory.buffer);
    d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);d.setUint32(16,crc,true);d.setUint32(20,data.length,true);d.setUint32(24,data.length,true);d.setUint16(28,name.length,true);d.setUint32(42,offset,true);directory.set(name,46);central.push(directory);offset+=local.length+data.length;
  }
  const size=central.reduce((sum,c)=>sum+c.length,0),end=new Uint8Array(22),v=new DataView(end.buffer);
  if(offset+size+22>MAX_PROJECT_BYTES)throw new Error(t('archive.large'));
  v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,size,true);v.setUint32(16,offset,true);
  return new Blob([...chunks,...central,end],{type:'application/zip'});
}
export async function readZip(file){
  if(file.size>100*1024*1024)throw new Error(t('archive.large'));
  const bytes=new Uint8Array(await file.arrayBuffer()),v=new DataView(bytes.buffer),entries=[],names=new Set();let i=0,total=0;
  while(i+4<=bytes.length && v.getUint32(i,true)===0x04034b50){
    if(i+30>bytes.length)throw new Error(t('archive.corrupt'));
    const flags=v.getUint16(i+6,true),method=v.getUint16(i+8,true),size=v.getUint32(i+18,true),uncompressed=v.getUint32(i+22,true),nameLength=v.getUint16(i+26,true),extra=v.getUint16(i+28,true),start=i+30+nameLength+extra,end=start+size;
    if(flags&9 || ![0,8].includes(method))throw new Error(t('archive.unsupported'));
    if(end>bytes.length || (total+=uncompressed)>MAX_PROJECT_BYTES || entries.length>=20004)throw new Error(t('archive.corruptOrLarge'));
    const name=decoder.decode(bytes.slice(i+30,i+30+nameLength));
    if(name.startsWith('/') || name.includes('..') || name.includes('\\') || names.has(name))throw new Error(t('archive.paths'));names.add(name);
    let data=bytes.slice(start,end);
    if(method===8){if(!window.DecompressionStream)throw new Error(t('archive.noDecompression'));const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));const reader=stream.getReader(),chunks=[];let length=0;while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>uncompressed || length>100*1024*1024){await reader.cancel();throw new Error(t('archive.size'));}chunks.push(value);}data=new Uint8Array(length);let pos=0;for(const chunk of chunks){data.set(chunk,pos);pos+=chunk.length;}}
    if(data.length!==uncompressed || crc32(data)!==v.getUint32(i+14,true))throw new Error(t('archive.checksum'));
    if(!name.endsWith('/')){
      // Attachments can contain arbitrary bytes, including invalid UTF-8.
      const entry={name,bytes:data};
      if(!name.startsWith('whiteboard/'))entry.text=decoder.decode(data);
      entries.push(entry);
    }i=end;
  }
  if(!entries.length || i+4>bytes.length || v.getUint32(i,true)!==0x02014b50)throw new Error(t('archive.invalidZip'));
  return entries;
}
export function download(blob,name){
  if(isNative)return blob.arrayBuffer().then(bytes=>nativeRequest('download',{name,base64:bytesToBase64(new Uint8Array(bytes))})).catch(error=>window.dispatchEvent(new CustomEvent('native-error',{detail:error})));
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
