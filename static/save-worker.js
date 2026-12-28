import {runSaveTask} from './save-tasks.js';
import {setLanguage} from './i18n.js';

self.onmessage=async({data:{id,method,value,language}})=>{
  try{
    setLanguage(language);
    const result=await runSaveTask(method,value);
    const files=method==='decode'?result:method==='encode'?result.files:[];
    self.postMessage({id,value:result},files.map(file=>file.bytes.buffer));
  }catch(error){self.postMessage({id,error:error.message});}
};
