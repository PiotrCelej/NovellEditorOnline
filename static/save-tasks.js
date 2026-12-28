import {decodeFiles,encodeSource} from './scrivener-codec.js';
import {bytesToBase64} from './model.js';

// Pure conversions shared by the module worker and WebViews without worker support.
export async function runSaveTask(method,value){
  if(method==='decode'){
    const files=[];
    for(const file of value){
      if(file.blob)files.push({name:file.name,modifiedTime:file.modifiedTime,base64:bytesToBase64(new Uint8Array(await file.blob.arrayBuffer()))});
      else files.push(file);
    }
    return decodeFiles(files);
  }
  if(method==='encode'){
    const operations=value.map(({name,text,source})=>({name,expectedHash:source.hash,base64:bytesToBase64(encodeSource(text,source))}));
    const files=await decodeFiles(operations),sources=new Map(value.map(change=>[change.name,change.source]));
    // A version with no line breaks cannot reveal its newline convention.
    for(const file of files)if(file.format==='txt')file.newline=sources.get(file.name).newline;
    return {operations,files};
  }
  if(method==='metadata')return JSON.stringify({version:1,project:value});
  if(method==='json')return JSON.stringify(value);
  throw new Error('Unsupported background operation');
}
