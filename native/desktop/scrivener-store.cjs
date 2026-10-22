'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {atomic,validId}=require('./native-store.cjs');
const validName=name=>typeof name==='string'&&name.length<=255&&/\.txt$/i.test(name)&&!/[\\/\x00-\x1f<>:"|?*]/.test(name)&&name!=='.'&&name!=='..';
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
class ScrivenerStore{
  constructor(directory){this.directory=directory;this.bindingsFile=path.join(directory,'scrivener-folders.json');this.queue=Promise.resolve();}
  async bindings(){try{return JSON.parse(await fs.readFile(this.bindingsFile,'utf8'));}catch(error){if(error.code==='ENOENT')return {};throw error;}}
  async bind(id,folder){if(!validId(id))throw Error('Invalid binding');const bindings=await this.bindings();bindings[id]=await fs.realpath(folder);await atomic(this.bindingsFile,JSON.stringify(bindings));return this.read(id);}
  async root(id){if(!validId(id))throw Error('Invalid binding');const folder=(await this.bindings())[id];if(!folder)throw Error('Select the Scrivener folder on this device');const root=await fs.realpath(folder);if(root!==folder)throw Error('The Scrivener folder has moved');return root;}
  async read(id){
    const root=await this.root(id),files=[];let size=0;
    for(const entry of await fs.readdir(root,{withFileTypes:true})){
      if(!entry.isFile()||!validName(entry.name))continue;
      const file=await fs.open(path.join(root,entry.name),'r');
      try{const stat=await file.stat();if(stat.size>10*1024*1024)throw Error('Scrivener file exceeds 10 MB');size+=stat.size;if(size>100*1024*1024||files.length>=2000)throw Error('Scrivener folder exceeds limits');const bytes=await file.readFile();files.push({name:entry.name,base64:bytes.toString('base64'),modifiedTime:stat.mtimeMs});}finally{await file.close();}
    }
    return {bindingId:id,label:path.basename(root),files};
  }
  async write(id,operations){
    if(!Array.isArray(operations)||operations.length>2000)throw Error('Invalid Scrivener write');
    const root=await this.root(id),seen=new Set(),prepared=[];let size=0;
    // Check every destination before writing any file. Never create or rename a source file.
    for(const operation of operations){
      if(!validName(operation.name)||seen.has(operation.name)||! /^[a-f0-9]{64}$/.test(operation.expectedHash)||typeof operation.base64!=='string')throw Error('Invalid Scrivener file');seen.add(operation.name);
      const file=path.join(root,operation.name),stat=await fs.lstat(file);if(!stat.isFile()||stat.isSymbolicLink())throw Error('Scrivener file is missing or unsafe');
      const original=await fs.readFile(file),bytes=Buffer.from(operation.base64,'base64');size+=original.length+bytes.length;if(size>200*1024*1024||bytes.length>10*1024*1024)throw Error('Scrivener write exceeds limits');
      if(hash(original)!==operation.expectedHash)throw Error('Scrivener file changed; compare again: '+operation.name);
      prepared.push({...operation,file,original,bytes});
    }
    const backup=path.join(this.directory,'scrivener-backups',crypto.randomUUID());await fs.mkdir(backup,{recursive:true});
    for(const entry of prepared)await atomic(path.join(backup,entry.name),entry.original);
    const written=[];
    try{
      for(const entry of prepared){
        const stat=await fs.lstat(entry.file);if(!stat.isFile()||stat.isSymbolicLink()||hash(await fs.readFile(entry.file))!==entry.expectedHash)throw Error('Scrivener file changed; compare again: '+entry.name);
        // Opening r+ guarantees that a missing target is never recreated.
        const handle=await fs.open(entry.file,'r+');
        try{if(hash(await handle.readFile())!==entry.expectedHash)throw Error('Scrivener file changed');await handle.write(entry.bytes,0,entry.bytes.length,0);await handle.truncate(entry.bytes.length);await handle.sync();}finally{await handle.close();}
        if(Number.isFinite(entry.modifiedTime))await fs.utimes(entry.file,new Date(),new Date(entry.modifiedTime));written.push(entry.name);
      }
      return {written};
    }catch(error){return {written,error:error.message};}
  }
  dispatch(method,payload){const operation=this.queue.catch(()=>{}).then(()=>method==='read'?this.read(payload.bindingId):this.write(payload.bindingId,payload.operations));this.queue=operation;return operation;}
}
module.exports={ScrivenerStore,validName};
