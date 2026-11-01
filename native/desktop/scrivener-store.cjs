'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {atomic,validId}=require('./native-store.cjs');
const validName=name=>{
  if(typeof name!=='string')return false;const parts=name.split('/'),leaf=parts.at(-1);
  return parts.length<=2&&(parts.length===1||['Draft','Notes'].includes(parts[0]))&&leaf.length<=255&&/\.(txt|rtf)$/i.test(leaf)&&!/[\\/\x00-\x1f<>:"|?*]/.test(leaf)&&!/[. ]$/.test(leaf)&&! /^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(leaf);
};
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
class ScrivenerStore{
  constructor(directory){this.directory=directory;this.bindingsFile=path.join(directory,'scrivener-folders.json');this.queue=Promise.resolve();}
  async bindings(){try{return JSON.parse(await fs.readFile(this.bindingsFile,'utf8'));}catch(error){if(error.code==='ENOENT')return {};throw error;}}
  async bind(id,folder){if(!validId(id))throw Error('Invalid binding');const bindings=await this.bindings();bindings[id]=await fs.realpath(folder);await atomic(this.bindingsFile,JSON.stringify(bindings));return this.read(id);}
  async root(id){if(!validId(id))throw Error('Invalid binding');const folder=(await this.bindings())[id];if(!folder)throw Error('Select the Scrivener folder on this device');const root=await fs.realpath(folder);if(root!==folder)throw Error('The Scrivener folder has moved');return root;}
  async read(id,names=null){
    if(names!==null){
      if(!Array.isArray(names)||names.length>2000||names.some(name=>!validName(name)))throw Error('Invalid Scrivener paths');
      const root=await this.root(id),files=[];let size=0;
      for(const name of new Set(names)){
        try{
          const file=await fs.open(await this.safeFile(root,name),'r');
          try{const stat=await file.stat();size+=stat.size;if(stat.size>10*1024*1024||size>100*1024*1024)throw Error('Scrivener read exceeds limits');const bytes=await file.readFile();files.push({name,base64:bytes.toString('base64'),modifiedTime:stat.mtimeMs});}finally{await file.close();}
        }
        catch(error){if(error.code!=='ENOENT')throw error;}
      }
      return {bindingId:id,files};
    }
    const root=await this.root(id),files=[],entries=await fs.readdir(root,{withFileTypes:true}),seenNames=new Set();let size=0;
    const directories=entries.filter(entry=>['Draft','Notes'].includes(entry.name));
    for(const entry of directories)if(entry.isSymbolicLink()||!entry.isDirectory())throw Error('Unsafe Scrivener export directory');
    const groups=directories.map(entry=>({prefix:entry.name+'/',root:path.join(root,entry.name)}));
    groups.unshift({prefix:'',root});
    for(const group of groups)for(const entry of await fs.readdir(group.root,{withFileTypes:true})){
      const name=group.prefix+entry.name;if(!entry.isFile()||!validName(name))continue;
      if(seenNames.has(name.toLowerCase()))throw Error('Duplicate Scrivener path');seenNames.add(name.toLowerCase());
      const file=await fs.open(await this.safeFile(root,name),'r');
      try{const stat=await file.stat();if(stat.size>10*1024*1024)throw Error('Scrivener file exceeds 10 MB');size+=stat.size;if(size>100*1024*1024||files.length>=2000)throw Error('Scrivener folder exceeds limits');const bytes=await file.readFile();files.push({name,base64:bytes.toString('base64'),modifiedTime:stat.mtimeMs});}finally{await file.close();}
    }
    let metadata=null;
    try{metadata=await fs.readFile(await this.metadataFile(root,false),'utf8');if(Buffer.byteLength(metadata)>100*1024*1024)throw Error('Atrament metadata exceeds limits');}catch(error){if(error.code!=='ENOENT')throw error;}
    return {bindingId:id,label:path.basename(root),files,metadata};
  }
  async metadataFile(root,create){
    const notes=path.join(root,'Notes');if(create)await fs.mkdir(notes,{recursive:true});
    const stat=await fs.lstat(notes);if(!stat.isDirectory()||stat.isSymbolicLink()||await fs.realpath(notes)!==notes)throw Error('Unsafe Notes directory');
    const target=path.join(notes,'atrament.json');
    try{const file=await fs.lstat(target);if(!file.isFile()||file.isSymbolicLink())throw Error('Unsafe Atrament metadata');}catch(error){if(error.code!=='ENOENT')throw error;}
    return target;
  }
  async writeMetadata(id,metadata){
    if(typeof metadata!=='string'||Buffer.byteLength(metadata)>100*1024*1024)throw Error('Invalid Atrament metadata');
    const value=JSON.parse(metadata);if(value.version!==1||!value.project?.scrivener?.entries?.length)throw Error('Missing Scrivener mapping');
    await atomic(await this.metadataFile(await this.root(id),true),metadata);return true;
  }
  async create(id,name){
    if(!validName(name)||!name.includes('/')||!name.endsWith('.txt'))throw Error('Invalid new Scrivener file');
    const root=await this.root(id),parent=path.join(root,name.split('/')[0]);await fs.mkdir(parent,{recursive:true});
    const stat=await fs.lstat(parent);if(!stat.isDirectory()||stat.isSymbolicLink()||await fs.realpath(parent)!==parent)throw Error('Unsafe Scrivener directory');
    const handle=await fs.open(path.join(root,...name.split('/')),'wx',0o600);await handle.close();return true;
  }
  async safeFile(root,name){
    if(!validName(name))throw Error('Invalid Scrivener path');const file=path.join(root,...name.split('/')),parent=path.dirname(file);
    if(parent!==root&&await fs.realpath(parent)!==parent)throw Error('Unsafe Scrivener directory');
    const stat=await fs.lstat(file);if(!stat.isFile()||stat.isSymbolicLink()||await fs.realpath(file)!==file)throw Error('Unsafe Scrivener file');return file;
  }
  async write(id,operations){
    if(!Array.isArray(operations)||operations.length>2000)throw Error('Invalid Scrivener write');
    const root=await this.root(id),seen=new Set(),prepared=[];let size=0;
    // Check every destination before writing any file. Never create or rename a source file.
    for(const operation of operations){
      if(!validName(operation.name)||seen.has(operation.name)||! /^[a-f0-9]{64}$/.test(operation.expectedHash)||typeof operation.base64!=='string')throw Error('Invalid Scrivener file');seen.add(operation.name);
      const file=await this.safeFile(root,operation.name);
      const original=await fs.readFile(file),bytes=Buffer.from(operation.base64,'base64');size+=original.length+bytes.length;if(size>200*1024*1024||bytes.length>10*1024*1024)throw Error('Scrivener write exceeds limits');
      if(hash(original)!==operation.expectedHash)throw Error('Scrivener file changed; compare again: '+operation.name);
      const originalRTF=/\.rtf$/i.test(operation.name)||original.subarray(0,6).toString('ascii').startsWith('{\\rtf'),outputRTF=bytes.subarray(0,6).toString('ascii').startsWith('{\\rtf');
      if(originalRTF!==outputRTF)throw Error('The source TXT/RTF format must be preserved');
      prepared.push({...operation,file,original,bytes});
    }
    const backup=path.join(this.directory,'scrivener-backups',crypto.randomUUID());await fs.mkdir(backup,{recursive:true});
    for(const entry of prepared)await atomic(path.join(backup,entry.name),entry.original);
    const written=[];
    try{
      for(const entry of prepared){
        await this.safeFile(root,entry.name);if(hash(await fs.readFile(entry.file))!==entry.expectedHash)throw Error('Scrivener file changed; compare again: '+entry.name);
        // Opening r+ guarantees that a missing target is never recreated.
        const handle=await fs.open(entry.file,'r+');
        try{if(hash(await handle.readFile())!==entry.expectedHash)throw Error('Scrivener file changed');await handle.write(entry.bytes,0,entry.bytes.length,0);await handle.truncate(entry.bytes.length);await handle.sync();}finally{await handle.close();}
        if(Number.isFinite(entry.modifiedTime))await fs.utimes(entry.file,new Date(),new Date(entry.modifiedTime));written.push(entry.name);
      }
      return {written};
    }catch(error){return {written,error:error.message};}
  }
  dispatch(method,payload){const operation=this.queue.catch(()=>{}).then(()=>method==='read'?this.read(payload.bindingId,payload.names??null):method==='metadata'?this.writeMetadata(payload.bindingId,payload.metadata):method==='create'?this.create(payload.bindingId,payload.name):this.write(payload.bindingId,payload.operations));this.queue=operation;return operation;}
}
module.exports={ScrivenerStore,validName};
