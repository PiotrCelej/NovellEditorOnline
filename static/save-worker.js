import {decodeFiles,encodeSource} from './scrivener-codec.js';
import {bytesToBase64} from './model.js';
import {setLanguage} from './i18n.js';

self.onmessage=async({data:{id,method,value,language}})=>{
  try{
    setLanguage(language);
    let result;
    if(method==='decode'){
      const files=[];
      for(const file of value){
        if(file.blob)files.push({name:file.name,modifiedTime:file.modifiedTime,base64:bytesToBase64(new Uint8Array(await file.blob.arrayBuffer()))});
        else files.push(file);
      }
      result=await decodeFiles(files);
    }
    else if(method==='encode'){
      const operations=value.map(({name,text,source})=>({name,expectedHash:source.hash,base64:bytesToBase64(encodeSource(text,source))}));
      const files=await decodeFiles(operations),sources=new Map(value.map(change=>[change.name,change.source]));
      // A version with no line breaks cannot reveal its newline convention.
      for(const file of files)if(file.format==='txt')file.newline=sources.get(file.name).newline;
      result={operations,files};
    }else if(method==='metadata')result=JSON.stringify({version:1,project:value});
    else if(method==='json')result=JSON.stringify(value);
    else throw new Error('Unsupported background operation');
    const files=method==='decode'?result:method==='encode'?result.files:[];
    self.postMessage({id,value:result},files.map(file=>file.bytes.buffer));
  }catch(error){self.postMessage({id,error:error.message});}
};
