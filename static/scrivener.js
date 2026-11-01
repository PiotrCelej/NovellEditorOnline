import {validScrivenerPath,SCRIVENER_ROLES,STRUCTURE_ROLES} from './scrivener-paths.js';
import {readRTF,writeRTF} from './scrivener-format.js';
import {markdownToHTML} from './editor.js';
import {uid,newProject,uniqueFilename,uniqueWhiteboardName,validateProject,escapeHTML as esc,base64ToBytes,bytesToBase64,clone} from './model.js';
import {getState,putState} from './storage.js';
import {isNative,nativeRequest} from './native.js';
import {t} from './i18n.js';

export const normalText=text=>text.replace(/\r\n?/g,'\n');
export const textHash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
export function decodeText(bytes){
  let encoding='utf-8',bom=false;
  if(bytes[0]===255&&bytes[1]===254){encoding='utf-16le';bom=true;}else if(bytes[0]===254&&bytes[1]===255){encoding='utf-16be';bom=true;}else bom=bytes[0]===239&&bytes[1]===187&&bytes[2]===191;
  const text=new TextDecoder(encoding,{fatal:true}).decode(bytes);
  if(text.includes('\0'))throw new Error(t('scrivener.encoding'));
  return {text:normalText(text),encoding,bom,newline:text.includes('\r\n')?'\r\n':text.includes('\r')?'\r':'\n'};
}
export function encodeText(text,source){
  text=normalText(text).replace(/\n/g,source.newline||'\n');
  if(source.encoding==='utf-16le'||source.encoding==='utf-16be'){
    const offset=source.bom?2:0,bytes=new Uint8Array(offset+text.length*2),view=new DataView(bytes.buffer),little=source.encoding==='utf-16le';
    if(offset)view.setUint16(0,0xfeff,little);for(let index=0;index<text.length;index++)view.setUint16(offset+index*2,text.charCodeAt(index),little);return bytes;
  }
  const bytes=new TextEncoder().encode(text);if(!source.bom)return bytes;const result=new Uint8Array(bytes.length+3);result.set([239,187,191]);result.set(bytes,3);return result;
}
export async function decodeFiles(files){
  let size=0;const names=new Set(),result=[];
  if(files.length>2000)throw new Error(t('scrivener.limits'));
  for(const file of files){
    if(!validScrivenerPath(file.name)||names.has(file.name.toLocaleLowerCase('pl')))throw new Error(t('scrivener.invalid'));
    if(typeof file.base64!=='string'||file.base64.length>Math.ceil(10*1024*1024/3)*4)throw new Error(t('scrivener.limits'));
    names.add(file.name.toLocaleLowerCase('pl'));const bytes=base64ToBytes(file.base64);size+=bytes.length;if(bytes.length>10*1024*1024||size>100*1024*1024)throw new Error(t('scrivener.limits'));
    const rtf=/\.rtf$/i.test(file.name)||new TextDecoder('ascii').decode(bytes.subarray(0,6)).startsWith('{\\rtf');
    const decoded=rtf?(bytes.length?readRTF(bytes):{text:'',ignoredObjects:false}):decodeText(bytes);
    result.push({...file,...decoded,format:rtf?'rtf':'txt',hash:await textHash(bytes),bytes});
  }
  return result.sort((a,b)=>a.name.localeCompare(b.name,'pl',{numeric:true}));
}
export const sourceTitle=name=>name.split('/').at(-1).replace(/\.(txt|rtf)$/i,'').replace(/^\d+[ ._-]+/,'').replace(/\s*\[\d+\]$/,'').trim().slice(0,150)||name.slice(0,150);
export const mappingNodes=project=>project.nodes.filter(node=>['part','chapter','scene','folder'].includes(node.type));
export function suggestScrivenerMapping(project,files){
  const nodes=mappingNodes(project),chosen=new Map(),used=new Set(),available=new Set(files.map(file=>file.name));
  const titleKey=text=>text.normalize('NFKC').toLocaleLowerCase('pl').replace(/[^\p{L}\p{N}]/gu,'');
  const textKey=text=>normalText(text).replace(/\s+/g,' ').trim();
  const sources=nodes.map(node=>({node,title:titleKey(node.title),text:textKey(project.files[node.fileId]?.text||'')}));
  const targets=files.map(file=>({file,title:titleKey(sourceTitle(file.name)),text:textKey(file.text)}));
  // Retain confirmed identities when changing the mapping. Never infer by order.
  for(const entry of project.scrivener?.entries||[])if(nodes.some(node=>node.id===entry.nodeId)&&available.has(entry.name)&&!used.has(entry.name)){
    chosen.set(entry.nodeId,entry.name);used.add(entry.name);
  }
  function match(key){
    const left=new Map(),right=new Map();
    for(const source of sources){if(chosen.has(source.node.id))continue;const value=key(source);if(value){const group=left.get(value)||[];group.push(source);left.set(value,group);}}
    for(const target of targets){if(used.has(target.file.name))continue;const value=key(target);if(value){const group=right.get(value)||[];group.push(target);right.set(value,group);}}
    for(const [value,group] of left){const candidates=right.get(value);if(group.length===1&&candidates?.length===1){chosen.set(group[0].node.id,candidates[0].file.name);used.add(candidates[0].file.name);}}
  }
  match(item=>item.text?JSON.stringify([item.title,item.text]):null);
  match(item=>item.title);
  match(item=>item.text);
  return nodes.map(node=>({nodeId:node.id,name:chosen.get(node.id)||null}));
}
export function createScrivenerMapping(project,files,choices){
  const nodes=mappingNodes(project),byId=new Map(nodes.map(node=>[node.id,node])),names=new Set(files.map(file=>file.name)),seenNodes=new Set(),seenNames=new Set(),entries=[];
  if(!Array.isArray(choices)||choices.length!==nodes.length)throw new Error(t('scrivener.mappingIncomplete'));
  for(const choice of choices){
    const node=byId.get(choice.nodeId);if(!node||seenNodes.has(node.id))throw new Error(t('scrivener.mappingInvalid'));seenNodes.add(node.id);
    if(choice.name===null)continue;
    if(typeof choice.name!=='string'||!names.has(choice.name))throw new Error(t('scrivener.mappingIncomplete'));
    if(seenNames.has(choice.name))throw new Error(t('scrivener.mappingDuplicate'));seenNames.add(choice.name);
    entries.push({name:choice.name,nodeId:node.id,fileId:node.fileId||null,role:node.type});
  }
  if(!entries.length)throw new Error(t('scrivener.mappingEmpty'));
  const extended=project.scrivener?.version===2||files.some(file=>file.name.includes('/')||file.format==='rtf');
  if(extended){
    for(const entry of project.scrivener?.entries||[])if(!STRUCTURE_ROLES.includes(entry.role)&&entry.role!=='scene'){
      if(seenNames.has(entry.name))throw new Error(t('scrivener.mappingDuplicate'));seenNames.add(entry.name);entries.push({...entry});
    }
    for(const entry of entries)entry.format=files.find(file=>file.name===entry.name)?.format||entry.format||'txt';
  }
  return {version:extended?2:1,entries};
}
export const markdownLiteral=text=>text.replace(/\\/g,'\\\\').replace(/([*_])/g,'\\$1').replace(/^(#{1,6}) /gm,'\\$1 ');
function rtfSceneText(markdown){
  const root=document.createElement('div');root.innerHTML=markdownToHTML(markdown);
  const text=node=>node.nodeType===Node.TEXT_NODE?node.textContent:node.nodeName==='BR'?'\n':[...node.childNodes].map(text).join('');
  return [...root.childNodes].map(text).join('\n\n');
}
export function sourceText(project,entry){
  if(entry.role==='character'||entry.role==='place')return project[entry.role==='character'?'characters':'places'].find(item=>item.id===entry.nodeId)?.description??null;
  if(entry.role==='note')return project.whiteboard.find(item=>item.id===entry.nodeId&&item.kind==='note')?.text??null;
  if(['characterFolder','placeFolder'].includes(entry.role))return project.researchFolders?.find(item=>item.id===entry.nodeId)?.description??null;
  const file=project.files[entry.fileId];
  return file?normalText(entry.format==='rtf'?rtfSceneText(file.text):file.text):entry.fileId?null:project.nodes.some(node=>node.id===entry.nodeId)?'':null;
}
export function updateSourceText(project,entry,text){
  if(entry.role==='character'||entry.role==='place'){const card=project[entry.role==='character'?'characters':'places'].find(item=>item.id===entry.nodeId);if(card)card.description=text;return;}
  if(entry.role==='note'){const note=project.whiteboard.find(item=>item.id===entry.nodeId);if(note)note.text=text;return;}
  if(['characterFolder','placeFolder'].includes(entry.role)){const group=project.researchFolders?.find(item=>item.id===entry.nodeId);if(group)group.description=text;return;}
  let file=project.files[entry.fileId];
  if(!file&&!entry.fileId&&text){const node=project.nodes.find(item=>item.id===entry.nodeId);if(node){const id=uid();file={id,title:node.title,name:uniqueFilename(project,node.title),text:''};project.files[id]=file;entry.fileId=id;node.fileId=id;project.activeFile??=id;}}
  if(file)file.text=entry.format==='rtf'?markdownLiteral(text):text;
}
export function encodeSource(text,source){
  if(source.format!=='rtf')return encodeText(text,source);
  if(source.ignoredObjects)throw new Error(t('scrivener.rtfObjects'));
  return writeRTF(normalText(text));
}
export function allowedParent(role,parentRole){
  if(STRUCTURE_ROLES.includes(role)||role==='scene')return STRUCTURE_ROLES.includes(parentRole);
  if(role==='character'||role==='characterFolder')return parentRole==='characterFolder';
  if(role==='place'||role==='placeFolder')return parentRole==='placeFolder';
  return false;
}
export function importScrivener(files,rows,title){
  if(typeof title!=='string'||!title.trim()||title.trim().length>200)throw new Error(t('title.required'));
  const project=newProject(title.trim());project.files={};project.activeFile=null;project.nodes=project.nodes.filter(node=>node.type==='root');project.researchFolders=[];
  const next=appendScrivenerFiles(project,files,rows);
  if(!next.scrivener.entries.length)throw new Error(t('scrivener.classifyAll'));
  return next;
}
export function appendScrivenerFiles(original,files,rows,{remap=false}={}){
  if(rows.length!==files.length)throw new Error(t('scrivener.classifyAll'));
  rows=rows.map(row=>({...row,role:row.role||'other',parent:row.parent||''}));
  const previous=new Map(remap?(original.scrivener?.entries||[]).filter(entry=>files.some(file=>file.name===entry.name)).map(entry=>[entry.name,entry]):[]);
  const project=clone(original),root=project.nodes.find(node=>node.type==='root').id,ids=files.map(file=>previous.get(file.name)?.nodeId||uid());
  if(remap){
    const removedIds=new Set([...previous.values()].map(entry=>entry.nodeId));
    for(const key of ['nodes','characters','places','researchFolders','whiteboard'])project[key]=project[key].filter(item=>!removedIds.has(item.id));
  }
  const included=(project.scrivener?.entries||[]).filter(entry=>!previous.has(entry.name));
  const extended=true;
  let otherFolderId=project.scrivener?.otherFolderId;
  if(rows.some(row=>row.role==='other')&&!project.nodes.some(node=>node.id===otherFolderId)){
    otherFolderId=uid();project.nodes.push({id:otherFolderId,parent:root,type:'folder',title:t('scrivener.other')});
  }
  const existingParents=new Map([...project.nodes,...(project.researchFolders||[]).map(item=>({...item,type:item.kind==='characters'?'characterFolder':'placeFolder'}))].map(item=>[item.id,item]));
  const names=new Set(included.map(entry=>entry.name.toLocaleLowerCase('pl')));
  for(let index=0;index<files.length;index++){
    const row=rows[index],source=files[index];if(!row||!SCRIVENER_ROLES.includes(row.role))throw new Error(t('scrivener.classifyAll'));
    const key=source.name.toLocaleLowerCase('pl');if(names.has(key))throw new Error(t('scrivener.mappingDuplicate'));names.add(key);
    const title=row.title.trim();if(!title||title.length>150)throw new Error(t('title.required'));
    let parent=row.role==='other'?otherFolderId:root;
    if(row.role==='other'){}else if(row.parent.startsWith('existing:')){
      const candidate=existingParents.get(row.parent.slice(9));
      if(!candidate||!allowedParent(row.role,candidate.type))throw new Error(t('scrivener.parentInvalid'));
      parent=candidate.id;
    }else if(row.parent!==''){
      const parentIndex=Number(row.parent);
      if(!Number.isInteger(parentIndex)||parentIndex<0||parentIndex>=rows.length||parentIndex===index||!allowedParent(row.role,rows[parentIndex]?.role))throw new Error(t('scrivener.parentInvalid'));
      parent=ids[parentIndex];
      const seen=new Set([index]);let next=parentIndex;
      while(rows[next]?.parent!==''&&!rows[next]?.parent?.startsWith('existing:')){if(seen.has(next))throw new Error(t('scrivener.parentInvalid'));seen.add(next);next=Number(rows[next].parent);if(!Number.isInteger(next)||next<0||next>=rows.length)throw new Error(t('scrivener.parentInvalid'));}
    }
    let fileId=null;const id=ids[index],old=previous.get(source.name),text=old?sourceText(original,old)??source.text:source.text;
    if(row.role==='character'||row.role==='place'){
      const before=[...original.characters,...original.places].find(item=>old&&item.id===old.nodeId);
      const card={id,aliases:[],...before,name:title,description:text};delete card.folderId;
      if(parent!==root)card.folderId=parent;
      if(row.role==='character'){card.group??='secondary';project.characters.push(card);}else project.places.push(card);
    }else if(row.role==='note'){
      const before=original.whiteboard.find(item=>old&&item.id===old.nodeId);
      project.whiteboard.push({...before,id,kind:'note',title,name:before?.name||uniqueWhiteboardName([...project.whiteboard,...original.whiteboard],title+'.txt'),text});
    }else if(row.role==='characterFolder'||row.role==='placeFolder')project.researchFolders.push({...original.researchFolders?.find(item=>old&&item.id===old.nodeId),id,title,kind:row.role==='characterFolder'?'characters':'places',parent:parent===root?null:parent,description:text});
    else{
      const before=old&&original.files[old.fileId];
      fileId=old?.fileId||uid();project.files[fileId]={...before,id:fileId,name:before?.name||uniqueFilename(project,title),title,text:before?.text??(source.format==='rtf'?markdownLiteral(text):text)};
      project.nodes.push({...original.nodes.find(item=>old&&item.id===old.nodeId),id,parent,type:row.role==='other'?'scene':row.role,title,fileId});
    }
    included.push({name:source.name,nodeId:id,fileId,role:row.role,...(extended?{format:source.format||'txt'}:{})});
  }
  if(remap){
    const keptFiles=new Set(included.map(entry=>entry.fileId));
    for(const entry of previous.values())if(!keptFiles.has(entry.fileId))delete project.files[entry.fileId];
    // Children outside the dialog retain the closest compatible ancestor if a container changes role.
    const affected=new Set([...previous.values()].map(entry=>entry.nodeId)),nodes=new Map(project.nodes.map(node=>[node.id,node])),oldNodes=new Map(original.nodes.map(node=>[node.id,node]));
    for(const node of project.nodes)if(affected.has(node.parent)){
      while(node.parent!==root&&(!nodes.has(node.parent)||!allowedParent(node.type,nodes.get(node.parent).type)||included.some(entry=>entry.nodeId===node.parent&&entry.role==='other'))&&node.parent!==otherFolderId)node.parent=oldNodes.get(node.parent)?.parent||root;
    }
    const folders=new Map(project.researchFolders.map(item=>[item.id,item])),oldFolders=new Map(original.researchFolders.map(item=>[item.id,item]));
    const parentFor=(parent,kind)=>{while(parent&&folders.get(parent)?.kind!==kind)parent=oldFolders.get(parent)?.parent||null;return parent;};
    for(const folder of project.researchFolders)if(affected.has(folder.parent))folder.parent=parentFor(folder.parent,folder.kind);
    for(const kind of ['characters','places'])for(const card of project[kind])if(affected.has(card.folderId)){const parent=parentFor(card.folderId,kind);if(parent)card.folderId=parent;else delete card.folderId;}
    project.notes=project.notes.filter(note=>project.files[note.fileId]);
    for(const key of ['nodes','characters','places','researchFolders','whiteboard']){
      const order=new Map(original[key].map((item,index)=>[item.id,index]));project[key].sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity));
    }
    const order=new Map(original.scrivener.entries.map((entry,index)=>[entry.name,index]));included.sort((a,b)=>(order.get(a.name)??Infinity)-(order.get(b.name)??Infinity));
  }
  project.activeFile??=project.nodes.find(node=>node.type==='scene'&&node.fileId)?.fileId||Object.keys(project.files)[0]||null;
  if(extended)for(const entry of included)entry.format??='txt';
  project.scrivener={version:2,...(otherFolderId?{otherFolderId}:{}),entries:included};
  return validateProject(project);
}
// Baselines describe source bytes, independently of unsaved edits in Atrament.
export const sourceSnapshot=files=>Object.fromEntries(files.map(file=>[file.name,{hash:file.hash,...(file.id?{id:file.id}:{})}]));
export function compareSourceChanges(project,files,baseline={}){
  const entries=new Map((project.scrivener?.entries||[]).map(entry=>[entry.name,entry])),changed=[],added=[];
  for(const file of files){
    const entry=entries.get(file.name),previous=baseline[file.name];
    if(!entry){if(!Object.hasOwn(baseline,file.name))added.push(file);continue;}
    const text=sourceText(project,entry);if(text===null)continue;
    if((entry.format||'txt')===file.format&&(previous?.hash===file.hash&&(!previous.id||previous.id===file.id)||text===file.text))continue;
    changed.push({entry,file,text});
  }
  return {changed,added};
}
export class ScrivenerFolder{
  constructor(){this.handles=new Map();}
  async choose(id){
    if(isNative){const result=await nativeRequest('scrivenerChoose',{bindingId:id});if(!result)throw new DOMException('Canceled','AbortError');return {...result,files:await decodeFiles(result.files)};}
    if(!window.showDirectoryPicker)throw new Error(t('folder.unsupported'));
    const handle=await window.showDirectoryPicker({id:'atrament-scrivener',mode:'readwrite'});await putState('scrivener-folder:'+id,handle);this.handles.set(id,handle);return this.read(id);
  }
  async handle(id){if(!this.handles.has(id))this.handles.set(id,await getState('scrivener-folder:'+id));const handle=this.handles.get(id);if(!handle||await handle.queryPermission({mode:'readwrite'})!=='granted')throw new Error(t('scrivener.chooseAgain'));return handle;}
  async fileHandle(root,name){
    if(!validScrivenerPath(name))throw new Error(t('scrivener.invalid'));
    const parts=name.split('/');return parts.length===2?(await root.getDirectoryHandle(parts[0])).getFileHandle(parts[1]):root.getFileHandle(name);
  }
  async read(id){
    if(isNative){const result=await nativeRequest('scrivenerRead',{bindingId:id});return {...result,files:await decodeFiles(result.files)};}
    const handle=await this.handle(id),files=[];let total=0;const directories=[];
    for await(const [name,entry] of handle.entries())if(entry.kind==='directory'&&['Draft','Notes'].includes(name))directories.push([name+'/',entry]);
    directories.unshift(['',handle]);
    for(const [prefix,directory] of directories)for await(const [name,entry] of directory.entries()){
      const path=prefix+name;if(entry.kind!=='file'||!validScrivenerPath(path))continue;
      const file=await entry.getFile();total+=file.size;if(file.size>10*1024*1024||files.length>=2000||total>100*1024*1024)throw new Error(t('scrivener.limits'));
      files.push({name:path,modifiedTime:file.lastModified,base64:bytesToBase64(new Uint8Array(await file.arrayBuffer()))});
    }
    let metadata=null;
    try{const file=await (await (await handle.getDirectoryHandle('Notes')).getFileHandle('atrament.json')).getFile();if(file.size>100*1024*1024)throw new Error(t('scrivener.limits'));metadata=await file.text();}catch(error){if(error.name!=='NotFoundError')throw error;}
    return {bindingId:id,label:handle.name,files:await decodeFiles(files),metadata};
  }
  async writeMetadata(id,project){
    const metadata=JSON.stringify({version:1,project});
    if(isNative)return nativeRequest('scrivenerMetadata',{bindingId:id,metadata});
    const root=await this.handle(id),notes=await root.getDirectoryHandle('Notes',{create:true}),file=await notes.getFileHandle('atrament.json',{create:true}),stream=await file.createWritable();
    try{await stream.write(metadata);await stream.close();}catch(error){try{await stream.abort();}catch{}throw error;}
  }
  async create(id,name){
    if(!validScrivenerPath(name)||!name.includes('/')||!name.endsWith('.txt'))throw new Error(t('scrivener.invalid'));
    if(isNative)return nativeRequest('scrivenerCreate',{bindingId:id,name});
    const root=await this.handle(id),parts=name.split('/'),directory=await root.getDirectoryHandle(parts[0],{create:true});
    try{await directory.getFileHandle(parts[1]);throw new Error(t('scrivener.mappingDuplicate'));}catch(error){if(error.name!=='NotFoundError')throw error;}
    await directory.getFileHandle(parts[1],{create:true});
  }
  async write(id,operations){
    if(isNative){const result=await nativeRequest('scrivenerWrite',{bindingId:id,operations});if(result.error)throw new Error(t('scrivener.partial',{count:result.written.length,message:result.error}));return result;}
    const handle=await this.handle(id),prepared=[];
    for(const operation of operations){if(!validScrivenerPath(operation.name))throw new Error(t('scrivener.invalid'));const fileHandle=await this.fileHandle(handle,operation.name),file=await fileHandle.getFile(),bytes=new Uint8Array(await file.arrayBuffer());if(await textHash(bytes)!==operation.expectedHash)throw new Error(t('scrivener.stale'));const [before]=await decodeFiles([{name:operation.name,base64:bytesToBase64(bytes)}]),[after]=await decodeFiles([{name:operation.name,base64:operation.base64}]);if(before.format!==after.format)throw new Error(t('scrivener.invalid'));prepared.push({operation,fileHandle,base64:bytesToBase64(bytes)});}
    const key='scrivener-backup:'+id,backups=await getState(key)||[];await putState(key,[{date:new Date().toISOString(),files:prepared.map(({operation,base64})=>({name:operation.name,base64}))},...backups].slice(0,3));
    for(const {operation,fileHandle} of prepared){const current=await fileHandle.getFile();if(await textHash(await current.arrayBuffer())!==operation.expectedHash)throw new Error(t('scrivener.stale'));const stream=await fileHandle.createWritable();try{await stream.write(base64ToBytes(operation.base64));await stream.close();}catch(error){try{await stream.abort();}catch{}throw error;}}
    return {written:operations.map(operation=>operation.name)};
  }
}
export function lineDiff(before,after){
  const a=normalText(before).split('\n'),b=normalText(after).split('\n');let start=0,end=0;
  while(start<a.length&&start<b.length&&a[start]===b[start])start++;
  while(end<a.length-start&&end<b.length-start&&a[a.length-1-end]===b[b.length-1-end])end++;
  const result=a.slice(0,start).map(text=>({kind:'same',text})),left=a.slice(start,a.length-end),right=b.slice(start,b.length-end);
  if(left.length*right.length<=250000){
    const table=Array.from({length:left.length+1},()=>new Uint32Array(right.length+1));
    for(let i=left.length-1;i>=0;i--)for(let j=right.length-1;j>=0;j--)table[i][j]=left[i]===right[j]?table[i+1][j+1]+1:Math.max(table[i+1][j],table[i][j+1]);
    let i=0,j=0;while(i<left.length||j<right.length){if(i<left.length&&j<right.length&&left[i]===right[j]){result.push({kind:'same',text:left[i++]});j++;}else if(j<right.length&&(i===left.length||table[i][j+1]>=table[i+1][j]))result.push({kind:'add',text:right[j++]});else result.push({kind:'remove',text:left[i++]});}
  }else{for(const text of left)result.push({kind:'remove',text});for(const text of right)result.push({kind:'add',text});}
  for(const text of a.slice(a.length-end))result.push({kind:'same',text});return result;
}
export function diffHTML(before,after){return `<pre class="scrivener-diff">${lineDiff(before,after).map(line=>`<span class="diff-${line.kind}">${line.kind==='add'?'+':line.kind==='remove'?'−':' '} ${esc(line.text)}\n</span>`).join('')}</pre>`;}
