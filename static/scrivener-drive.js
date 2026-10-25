import {validScrivenerPath} from './scrivener-paths.js';
import {decodeFiles} from './scrivener.js';
import {t} from './i18n.js';
const fields='id,name,mimeType,modifiedTime,version,size,parents,trashed,capabilities(canEdit)';
const quoted=value=>String(value).replace(/\\/g,'\\\\').replace(/'/g,"\\'");
export function driveFolderId(value){
  const id=value.trim().match(/\/folders\/([\w-]+)/)?.[1]||value.trim();
  if(!/^[\w-]{1,200}$/.test(id))throw new Error(t('scrivener.folderInvalid'));return id;
}
export class ScrivenerDrive{
  constructor(drive){this.drive=drive;}
  async snapshot(id,folderId,sourcePath=null){
    const path=`/files/${encodeURIComponent(id)}`,response=await this.drive.request(`${path}?fields=${fields}&supportsAllDrives=true`,{raw:'response'}),meta=await response.json();
    if(sourcePath&&sourcePath.split('/').at(-1)!==meta.name)throw new Error(t('scrivener.remoteChanged'));
    if(meta.trashed||!meta.parents?.includes(folderId)||meta.mimeType?.startsWith('application/vnd.google-apps.')||Number(meta.size)>10*1024*1024)throw new Error(t('scrivener.remoteChanged'));
    const bytes=await this.drive.request(`${path}?alt=media&supportsAllDrives=true`,{raw:'bytes'});
    const after=await this.drive.request(`${path}?fields=${fields}&supportsAllDrives=true`);
    if(String(meta.version)!==String(after.version)||meta.modifiedTime!==after.modifiedTime||meta.name!==after.name||!after.parents?.includes(folderId)||after.trashed)throw new Error(t('scrivener.remoteChanged'));
    const [file]=await decodeFiles([{name:sourcePath||meta.name,base64:toBase64(bytes),modifiedTime:Date.parse(meta.modifiedTime)}]);
    return {...file,id:meta.id,leafName:meta.name,folderId,mimeType:meta.mimeType,version:String(meta.version),etag:response.headers.get('ETag'),canEdit:meta.capabilities?.canEdit!==false};
  }
  async folders(parent='root'){
    return this.drive.list(`'${quoted(parent)}' in parents and mimeType = 'application/vnd.google-apps.folder'`,'id,name,mimeType');
  }
  async files(folderId,names=null){
    const folder=await this.drive.request(`/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType,trashed&supportsAllDrives=true`);
    if(folder.trashed||folder.mimeType!=='application/vnd.google-apps.folder')throw new Error(t('scrivener.folderInvalid'));
    const children=await this.drive.list(`'${quoted(folderId)}' in parents`,fields),directories=children.filter(file=>file.mimeType==='application/vnd.google-apps.folder'&&['Draft','Notes'].includes(file.name));
    if(new Set(directories.map(file=>file.name)).size!==directories.length)throw new Error(t('scrivener.invalid'));
    const groups=directories.length?await Promise.all(directories.map(async directory=>({prefix:directory.name+'/',id:directory.id,files:await this.drive.list(`'${quoted(directory.id)}' in parents`,fields)}))):[{prefix:'',id:folderId,files:children}];
    const result=[];let size=0;
    for(const group of groups)for(const file of group.files){
      const path=group.prefix+file.name;
      if(!validScrivenerPath(path)||names&&!names.has(path)||file.mimeType?.startsWith('application/vnd.google-apps.'))continue;
      if(result.length>=2000)throw new Error(t('scrivener.limits'));
      const snapshot=await this.snapshot(file.id,group.id,path);size+=snapshot.bytes.length;
      if(size>100*1024*1024)throw new Error(t('scrivener.limits'));result.push(snapshot);
    }
    result.sort((a,b)=>a.name.localeCompare(b.name,'pl',{numeric:true}));
    if(new Set(result.map(file=>file.id)).size!==result.length)throw new Error(t('scrivener.invalid'));
    if(new Set(result.map(file=>file.name.toLocaleLowerCase('pl'))).size!==result.length)throw new Error(t('scrivener.invalid'));
    result.label=folder.name||'Scrivener';return result;
  }
  async verify(file,folderId){const current=await this.snapshot(file.id,file.folderId||folderId,file.name);if(current.hash!==file.hash||current.version!==file.version||current.modifiedTime!==file.modifiedTime||current.name!==file.name)throw new Error(t('scrivener.remoteChanged'));return current;}
  async upload(file,bytes){
    // Updating an existing ID cannot create or rename a Scrivener file.
    if(!file.etag||!file.canEdit)throw new Error(t('scrivener.noConditionalWrite'));
    return this.drive.request(`/files/${encodeURIComponent(file.id)}?uploadType=media&supportsAllDrives=true&fields=id,name,modifiedTime,version`,{method:'PATCH',headers:{'Content-Type':file.mimeType||(file.format==='rtf'?'application/rtf':'text/plain'),'If-Match':file.etag},body:new Blob([bytes])},true);
  }
}
function toBase64(bytes){let binary='';for(let offset=0;offset<bytes.length;offset+=32768)binary+=String.fromCharCode(...bytes.subarray(offset,offset+32768));return btoa(binary);}
