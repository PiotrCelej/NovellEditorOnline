'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const MAX=100*1024*1024;
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value)&&!['constructor','prototype','__proto__'].includes(value);
async function atomic(file,data){
  await fs.mkdir(path.dirname(file),{recursive:true});
  const temporary=file+'.'+crypto.randomUUID()+'.tmp';
  try{
    await fs.writeFile(temporary,data,{mode:0o600,flag:'wx'});
    // Windows may briefly lock the destination while it is being read or scanned.
    // Retry the atomic replacement without deleting the previous state.
    for(let attempt=0;;attempt++){
      try{await fs.rename(temporary,file);break;}
      catch(error){if(process.platform!=='win32'||!['EPERM','EACCES','EBUSY'].includes(error.code)||attempt>=6)throw error;await new Promise(resolve=>setTimeout(resolve,25*2**attempt));}
    }
  }
  catch(error){await fs.rm(temporary,{force:true}).catch(()=>{});throw error;}
}
class NativeStore{
  constructor(dataRoot){this.dataRoot=dataRoot;this.queue=Promise.resolve();}
  stateFile(key){if(!['project','settings'].includes(key)&&!/^scrivener-(binding|source-snapshot):[\w-]{1,100}$/.test(key))throw Error('Unsupported state key');return path.join(this.dataRoot,key.replace(':','-')+'.json');}
  async read(file,fallback=null){try{return JSON.parse(await fs.readFile(file,'utf8'));}catch(error){if(error.code==='ENOENT')return fallback;throw error;}}
  async getState({key}){return this.read(this.stateFile(key));}
  async putState({key,value}){const data=JSON.stringify(value);if(Buffer.byteLength(data)>150*1024*1024)throw Error('State too large');await atomic(this.stateFile(key),data);return true;}
  async backup({project}){
    const rows=await this.listBackups(),id=Date.now()+'-'+crypto.randomUUID();
    rows.unshift({id,date:new Date().toISOString(),title:project.title,project});
    await atomic(path.join(this.dataRoot,'backups.json'),JSON.stringify(rows.slice(0,20)));return true;
  }
  async listBackups(){return this.read(path.join(this.dataRoot,'backups.json'),[]);}
  async dispatch(method,payload){
    if(!['getState','putState','backup','listBackups'].includes(method))throw Error('Unsupported native operation');
    const operation=this.queue.catch(()=>{}).then(()=>this[method](payload));this.queue=operation;return operation;
  }
}
module.exports={NativeStore,validId,atomic};
