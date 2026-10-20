import {projectEntries,safeName,bytesToBase64} from './model.js';
import {isNative,nativeRequest} from './native.js';
import {getState,putState} from './storage.js';
import {t} from './i18n.js';

// Handles belong to this device and project, never to exported metadata.
export class ProjectFolder{
  constructor(){this.handles=new Map();this.written=new WeakMap();}
  async handle(id){
    if(!this.handles.has(id))this.handles.set(id,await getState(`folder:${id}`)||null);
    return this.handles.get(id);
  }
  async choose(project){
    if(isNative){const folder=await nativeRequest('chooseFolder',{projectId:project.id});if(!folder)throw new DOMException('Canceled','AbortError');return folder;}
    if(!window.showDirectoryPicker)throw new Error(t('folder.unsupported'));
    const parent=await window.showDirectoryPicker({mode:'readwrite',id:'atrament-project'});
    const name=`Atrament-${safeName(project.title).slice(0,50)}-${project.id.slice(0,8)}`;
    const directory=await parent.getDirectoryHandle(name,{create:true});
    await putState(`folder:${project.id}`,directory);this.handles.set(project.id,directory);
    return directory;
  }
  async save(project){
    if(isNative)return nativeRequest('saveProject',{projectId:project.id,title:project.title,entries:projectEntries(project).map(entry=>entry.bytes?{name:entry.name,base64:bytesToBase64(entry.bytes)}:{name:entry.name,text:entry.text})});
    const directory=await this.handle(project.id);if(!directory)return false;
    if(await directory.queryPermission({mode:'readwrite'})!=='granted')throw new Error(t('folder.permission'));
    const previous=this.written.get(directory)||new Map(),written=new Map();
    const entries=projectEntries(project);
    // Write the manifest last. Never delete unrelated files in the chosen folder.
    for(const entry of [...entries.slice(1),entries[0]]){
      const signature=entry.bytes?project.whiteboard.find(item=>`whiteboard/${item.name}`===entry.name)?.data:entry.text;
      if(previous.get(entry.name)!==signature){
        const parts=entry.name.split('/');let target=directory;
        for(const part of parts.slice(0,-1))target=await target.getDirectoryHandle(part,{create:true});
        const file=await target.getFileHandle(parts.at(-1),{create:true}),stream=await file.createWritable();
        try{await stream.write(entry.bytes??entry.text);await stream.close();}
        catch(error){try{await stream.abort();}catch{}throw error;}
      }
      written.set(entry.name,signature);
    }
    this.written.set(directory,written);return true;
  }
}
