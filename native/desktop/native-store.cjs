'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const MAX=100*1024*1024;
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value)&&!['constructor','prototype','__proto__'].includes(value);
function validEntry(name){return typeof name==='string'&&(/^(projekt\.json|bohaterowie\.txt|miejsca\.txt|notatki\.txt)$/.test(name)||/^(teksty|whiteboard)\/[^/\\<>:"|?*\x00-\x1f]{1,100}$/.test(name))&&!name.includes('..')&&!/[. ]$/.test(name);}
async function atomic(file,data){
  await fs.mkdir(path.dirname(file),{recursive:true});
  const temporary=file+'.'+crypto.randomUUID()+'.tmp';
  try{await fs.writeFile(temporary,data,{mode:0o600,flag:'wx'});await fs.rename(temporary,file);}
  catch(error){await fs.rm(temporary,{force:true}).catch(()=>{});throw error;}
}
class NativeStore{
  constructor(dataRoot,projectsRoot){this.dataRoot=dataRoot;this.projectsRoot=projectsRoot;this.queue=Promise.resolve();}
  stateFile(key){if(!['project','settings'].includes(key)&&!/^scrivener-(binding|drive|source-snapshot):[\w-]{1,100}$/.test(key))throw Error('Unsupported state key');return path.join(this.dataRoot,key.replace(':','-')+'.json');}
  async read(file,fallback=null){try{return JSON.parse(await fs.readFile(file,'utf8'));}catch(error){if(error.code==='ENOENT')return fallback;throw error;}}
  async getState({key}){return this.read(this.stateFile(key));}
  async putState({key,value}){const data=JSON.stringify(value);if(Buffer.byteLength(data)>150*1024*1024)throw Error('State too large');await atomic(this.stateFile(key),data);return true;}
  async backup({project}){
    const rows=await this.listBackups(),id=Date.now()+'-'+crypto.randomUUID();
    rows.unshift({id,date:new Date().toISOString(),title:project.title,project});
    await atomic(path.join(this.dataRoot,'backups.json'),JSON.stringify(rows.slice(0,20)));return true;
  }
  async listBackups(){return this.read(path.join(this.dataRoot,'backups.json'),[]);}
  async projectsLocation(){
    const bindings=await this.read(path.join(this.dataRoot,'folders.json'),{});
    return {path:bindings.$projectsRoot||this.projectsRoot,defaultPath:this.projectsRoot};
  }
  async projectDirectories(){
    const bindings=await this.read(path.join(this.dataRoot,'folders.json'),{}),sources=new Map();
    const parent=bindings.$projectsRoot||this.projectsRoot;
    let directories=[];try{directories=await fs.readdir(parent,{withFileTypes:true});}catch(error){if(error.code!=='ENOENT')throw error;}
    for(const entry of directories){
      if(!entry.isDirectory()||!validId(entry.name))continue;
      const root=path.join(parent,entry.name),manifest=await this.read(path.join(root,'projekt.json'));
      if(manifest?.id===entry.name)sources.set(entry.name,root);
    }
    for(const [id,folder] of Object.entries(bindings)){
      if(!validId(id)||typeof folder!=='string')continue;
      const root=path.join(folder,id),manifest=await this.read(path.join(root,'projekt.json'));
      if(manifest?.id===id)sources.set(id,root);
    }
    return sources;
  }
  async setProjectsRoot({folder}){
    const target=await fs.realpath(folder);
    if(!(await fs.stat(target)).isDirectory())throw Error('Choose a directory for projects');
    const sources=await this.projectDirectories(),copies=[];
    for(const [id,source] of sources){
      const realSource=await fs.realpath(source),relative=path.relative(realSource,target);
      if(relative===''||relative!=='..'&&!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative)){
        const error=Error('The projects location cannot be inside a project directory');error.code='PROJECTS_ROOT_INSIDE_PROJECT';throw error;
      }
      const destination=path.join(target,id);
      if(destination===realSource)continue;
      try{await fs.lstat(destination);const error=Error('A project directory already exists at the destination: '+id);error.code='PROJECTS_ROOT_CONFLICT';throw error;}
      catch(error){if(error.code!=='ENOENT')throw error;}
      copies.push({id,source:realSource,destination});
    }
    // Publish the location only after every copy succeeds. Source files stay intact.
    const staging=path.join(target,'.atrament-migrate-'+crypto.randomUUID());
    await fs.mkdir(staging);
    const copy=async(source,destination)=>{
      const entry=await fs.lstat(source);
      if(entry.isSymbolicLink())throw Error('Project directories cannot contain symbolic links');
      if(entry.isDirectory()){
        await fs.mkdir(destination);
        for(const name of await fs.readdir(source))await copy(path.join(source,name),path.join(destination,name));
      }else if(entry.isFile())await fs.copyFile(source,destination,fs.constants.COPYFILE_EXCL);
      else throw Error('Unsupported file in project directory');
    };
    try{
      for(const entry of copies)await copy(entry.source,path.join(staging,entry.id));
      for(const entry of copies){
        // An external process may have created a conflicting folder during copying.
        try{await fs.lstat(entry.destination);throw Error('Destination project directory already exists: '+entry.id);}catch(error){if(error.code!=='ENOENT')throw error;}
        await fs.rename(path.join(staging,entry.id),entry.destination);
      }
      await atomic(path.join(this.dataRoot,'folders.json'),JSON.stringify({$projectsRoot:target}));
      return {path:target,copied:copies.length};
    }finally{
      // Only remove our own staging folder; existing project directories are untouched.
      if(path.dirname(staging)===target&&/^\.atrament-migrate-[a-f0-9-]+$/.test(path.basename(staging)))await fs.rm(staging,{recursive:true,force:true}).catch(()=>{});
    }
  }
  async setFolder(projectId,folder){
    if(!validId(projectId))throw Error('Invalid project ID');
    const bindings=await this.read(path.join(this.dataRoot,'folders.json'),{});
    bindings[projectId]=await fs.realpath(folder);await atomic(path.join(this.dataRoot,'folders.json'),JSON.stringify(bindings));
    return path.join(bindings[projectId],projectId);
  }
  async saveProject({projectId,entries}){
    if(!validId(projectId)||!Array.isArray(entries)||entries.length>20004)throw Error('Invalid project');
    const names=new Set();let size=0;
    const prepared=entries.map(entry=>{
      if(!validEntry(entry.name)||names.has(entry.name))throw Error('Invalid project path');names.add(entry.name);
      if(typeof entry.text!=='string'&&typeof entry.base64!=='string')throw Error('Missing file content');
      const bytes=typeof entry.base64==='string'?Buffer.from(entry.base64,'base64'):Buffer.from(entry.text,'utf8');
      size+=bytes.length;if(size>MAX)throw Error('Project exceeds 100 MB');return {name:entry.name,bytes};
    });
    if(!names.has('projekt.json'))throw Error('Missing project manifest');
    const bindings=await this.read(path.join(this.dataRoot,'folders.json'),{});
    const parent=bindings[projectId]||bindings.$projectsRoot||this.projectsRoot;
    await fs.mkdir(parent,{recursive:true});const realParent=await fs.realpath(parent),root=path.join(realParent,projectId);
    await fs.mkdir(root,{recursive:true});if(await fs.realpath(root)!==root)throw Error('Project folder cannot be a symbolic link');
    for(const entry of [...prepared.filter(e=>e.name!=='projekt.json'),prepared.find(e=>e.name==='projekt.json')]){
      const file=path.join(root,...entry.name.split('/')),directory=path.dirname(file);
      await fs.mkdir(directory,{recursive:true});
      if(await fs.realpath(directory)!==directory)throw Error('Project subfolder cannot be a symbolic link');
      await atomic(file,entry.bytes);
    }
    return {path:root};
  }
  async dispatch(method,payload){
    const allowed=['getState','putState','backup','listBackups','saveProject','projectsLocation','setProjectsRoot'];
    if(!allowed.includes(method))throw Error('Unsupported native operation');
    const operation=this.queue.catch(()=>{}).then(()=>this[method](payload));this.queue=operation;return operation;
  }
}
module.exports={NativeStore,validEntry,validId,atomic};
