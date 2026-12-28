import {getLanguage} from './i18n.js';
import {runSaveTask} from './save-tasks.js';

// CPU-heavy TXT/RTF conversion and portable metadata serialization share a worker.
let worker,serial=0;
const pending=new Map();
export async function backgroundTask(method,value){
  if(worker===undefined){
    try{worker=new Worker(new URL('./save-worker.js',import.meta.url),{type:'module'});}
    catch{worker=null;}
    if(worker){
      worker.onmessage=({data})=>{
        const task=pending.get(data.id);if(!task)return;
        pending.delete(data.id);
        if(data.error)task.reject(new Error(data.error));else task.resolve(data.value);
      };
      worker.onerror=event=>{
        // Some Android WebViews cannot load worker modules from packaged assets.
        // Only conversions are retried. File I/O is performed by the caller exactly once.
        event.preventDefault();
        worker.terminate();worker=null;
        for(const task of pending.values())task.resolve(runSaveTask(task.method,task.value));
        pending.clear();
      };
    }
  }
  if(!worker)return runSaveTask(method,value);
  return new Promise((resolve,reject)=>{
    const id=++serial;pending.set(id,{resolve,reject,method,value});
    try{worker.postMessage({id,method,value,language:getLanguage()});}catch(error){pending.delete(id);reject(error);}
  });
}
