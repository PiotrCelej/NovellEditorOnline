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
  async snapshot(id,folderId){
    const path=`/files/${encodeURIComponent(id)}`,response=await this.drive.request(`${path}?fields=${fields}&supportsAllDrives=true`,{raw:'response'}),meta=await response.json();
    if(meta.trashed||!meta.parents?.includes(folderId)||meta.mimeType?.startsWith('application/vnd.google-apps.')||Number(meta.size)>10*1024*1024)throw new Error(t('scrivener.remoteChanged'));
    const bytes=await this.drive.request(`${path}?alt=media&supportsAllDrives=true`,{raw:'bytes'});
    const after=await this.drive.request(`${path}?fields=${fields}&supportsAllDrives=true`);
    if(String(meta.version)!==String(after.version)||meta.modifiedTime!==after.modifiedTime||meta.name!==after.name||!after.parents?.includes(folderId)||after.trashed)throw new Error(t('scrivener.remoteChanged'));
    const [file]=await decodeFiles([{name:meta.name,base64:toBase64(bytes),modifiedTime:Date.parse(meta.modifiedTime)}]);
    return {...file,id:meta.id,version:String(meta.version),etag:response.headers.get('ETag'),canEdit:meta.capabilities?.canEdit!==false};
  }
  async files(folderId,names){
    const folder=await this.drive.request(`/files/${encodeURIComponent(folderId)}?fields=id,mimeType,trashed&supportsAllDrives=true`);
    if(folder.trashed||folder.mimeType!=='application/vnd.google-apps.folder')throw new Error(t('scrivener.folderInvalid'));
    const entries=await this.drive.list(`'${quoted(folderId)}' in parents`,fields),result=[];let size=0;
    for(const file of entries){if(!names.has(file.name))continue;size+=Number(file.size)||0;if(result.length>=2000||size>100*1024*1024)throw new Error(t('scrivener.limits'));result.push(await this.snapshot(file.id,folderId));}return result;
  }
  async verify(file,folderId){const current=await this.snapshot(file.id,folderId);if(current.hash!==file.hash||current.version!==file.version||current.modifiedTime!==file.modifiedTime||current.name!==file.name)throw new Error(t('scrivener.remoteChanged'));return current;}
  async upload(file,bytes){
    // Updating an existing ID cannot create or rename a Scrivener file.
    if(!file.etag||!file.canEdit)throw new Error(t('scrivener.noConditionalWrite'));
    return this.drive.request(`/files/${encodeURIComponent(file.id)}?uploadType=media&supportsAllDrives=true&fields=id,name,modifiedTime,version`,{method:'PATCH',headers:{'Content-Type':'application/octet-stream','If-Match':file.etag},body:new Blob([bytes])},true);
  }
}
function toBase64(bytes){let binary='';for(let offset=0;offset<bytes.length;offset+=32768)binary+=String.fromCharCode(...bytes.subarray(offset,offset+32768));return btoa(binary);}
