import {getLanguage} from './i18n.js';

// CPU-heavy TXT/RTF conversion and portable metadata serialization share a worker.
let worker,serial=0;
const pending=new Map();
export async function backgroundTask(method,value){
  if(!worker){
    worker=new Worker(new URL('./save-worker.js',import.meta.url),{type:'module'});
    worker.onmessage=({data})=>{const task=pending.get(data.id);if(!task)return;pending.delete(data.id);if(data.error)task.reject(new Error(data.error));else task.resolve(data.value);};
    worker.onerror=event=>{for(const task of pending.values())task.reject(new Error(event.message||'Background save failed'));pending.clear();worker.terminate();worker=null;};
  }
  return new Promise((resolve,reject)=>{
    const id=++serial;pending.set(id,{resolve,reject});
    try{worker.postMessage({id,method,value,language:getLanguage()});}catch(error){pending.delete(id);reject(error);}
  });
}
