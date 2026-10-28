import {t} from './i18n.js';
import {projectEntries,fromEntries,uid,clone} from './model.js';
import {isNative,nativeRequest} from './native.js';
const API='https://www.googleapis.com/drive/v3',UPLOAD='https://www.googleapis.com/upload/drive/v3';
const SCOPE='https://www.googleapis.com/auth/drive.file';
export const SCRIVENER_SCOPE='https://www.googleapis.com/auth/drive';
const quote=value=>String(value).replace(/\\/g,'\\\\').replace(/'/g,"\\'");
export class DriveError extends Error{constructor(message,code){super(message);this.code=code;}}
export class Drive{
  constructor(){this.token=null;this.expires=0;this.user=null;this.loading=null;this.session=0;}
  get connected(){return !!this.token && Date.now()<this.expires;}
  loadIdentity(){
    if(isNative)return Promise.resolve();
    if(window.google?.accounts?.oauth2)return Promise.resolve();
    if(this.loading)return this.loading;
    this.loading=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;
      const timer=setTimeout(()=>{script.remove();this.loading=null;reject(new DriveError(t('drive.identityFailed'),'offline'));},15000);
      script.onload=()=>{clearTimeout(timer);resolve();};script.onerror=()=>{clearTimeout(timer);script.remove();this.loading=null;reject(new DriveError(t('drive.identityOffline'),'offline'));};document.head.append(script);
    });return this.loading;
  }
  async connect(clientId,{scope=SCOPE}={}){
    this.session++;this.token=null;this.user=null;
    if(!navigator.onLine)throw new DriveError(t('drive.offlineConnect'),'offline');
    if(isNative){
      const response=await nativeRequest('oauthConnect',{clientId,scope});this.scope=response.scope||scope;
      this.persistent=response.persistent;
      this.token=response.access_token;this.expires=Date.now()+(Number(response.expires_in||3600)-60)*1000;
      return this.identify();
    }
    if(!clientId.trim().endsWith('.apps.googleusercontent.com'))throw new Error(t('drive.invalidClient'));
    await this.loadIdentity();
    await new Promise((resolve,reject)=>{
      const client=google.accounts.oauth2.initTokenClient({client_id:clientId.trim(),scope,include_granted_scopes:false,
        callback:response=>{if(response.error || !google.accounts.oauth2.hasGrantedAllScopes(response,scope)){reject(new DriveError(t('drive.denied'),'auth'));return;}this.scope=scope;this.token=response.access_token;this.expires=Date.now()+(Number(response.expires_in)-60)*1000;resolve();},
        error_callback:()=>reject(new DriveError(t('drive.popupClosed'),'auth'))});
      client.requestAccessToken({prompt:'select_account'});
    });
    return this.identify();
  }
  async identify(){try{this.user=(await this.request('/about?fields=user(permissionId,displayName,emailAddress)')).user;return this.user;}catch(error){this.token=null;this.user=null;throw error;}}
  async restore(clientId,account,scope=SCOPE){
    if(this.connected)return true;
    if(!isNative||!navigator.onLine)return false;
    const response=await nativeRequest('oauthRestore',{clientId,scope});
    if(!response?.access_token)return false;
    this.session++;this.scope=response.scope||SCOPE;this.token=response.access_token;this.expires=Date.now()+(Number(response.expires_in||3600)-60)*1000;
    await this.identify();
    if(account&&this.user.permissionId!==account){this.token=null;this.user=null;throw new DriveError(t('drive.wrongAccount'),'account');}
    return true;
  }
  async disconnect(){const token=this.token;this.session++;this.token=null;this.expires=0;this.user=null;if(isNative)await nativeRequest('oauthDisconnect',{token});else if(token && window.google?.accounts?.oauth2)google.accounts.oauth2.revoke(token,()=>{});}
  async request(path,options={},upload=false){
    if(!navigator.onLine)throw new DriveError(t('drive.offlineRequest'),'offline');
    if(!this.connected)throw new DriveError(t('drive.reconnect'),'auth');
    let response;
    try{response=await fetch((upload?UPLOAD:API)+path,{...options,headers:{Authorization:`Bearer ${this.token}`,...options.headers},signal:AbortSignal.timeout(45000)});}catch{throw new DriveError(t('drive.requestFailed'),'offline');}
    if(!response.ok){const detail=await response.json().catch(()=>({}));if(response.status===401){this.token=null;throw new DriveError(t('drive.expired'),'auth');}throw new DriveError(t('drive.apiError',{status:response.status,message:detail.error?.message||t('drive.apiFailed')}),response.status);}
    if(options.raw==='response')return response;
    if(options.raw==='bytes')return new Uint8Array(await response.arrayBuffer());
    if(options.raw)return response.text();return response.status===204?null:response.json();
  }
  async list(query,fields='id,name,appProperties,createdTime'){
    const files=[];let token='';do{const params=new URLSearchParams({q:`trashed = false and (${query})`,pageSize:'1000',fields:`nextPageToken,files(${fields})`,...(token?{pageToken:token}:{})});const page=await this.request(`/files?${params}`);files.push(...page.files);token=page.nextPageToken;}while(token);return files;
  }
  projects(){return this.list("mimeType = 'application/vnd.google-apps.folder' and appProperties has { key='atramentProject' and value='1' }");}
  async folder(name,parent,properties){return this.request('/files?fields=id,name',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,mimeType:'application/vnd.google-apps.folder',...(parent?{parents:[parent]}:{}),appProperties:properties})});}
  async heads(folderId){
    const revisions=await this.list(`'${quote(folderId)}' in parents and mimeType = 'application/vnd.google-apps.folder' and appProperties has { key='complete' and value='1' }`);
    const parents=new Set(revisions.flatMap(r=>Object.entries(r.appProperties||{}).filter(([key])=>key==='parent'||/^merge\d+$/.test(key)).map(([,value])=>value)).filter(Boolean));return revisions.filter(r=>!parents.has(r.id)).sort((a,b)=>b.createdTime.localeCompare(a.createdTime));
  }
  async readRevision(rootId,revision,onProgress=()=>{}){
    onProgress('progress.downloading');
    const files=(await this.list(`'${quote(revision.id)}' in parents`)).filter(file=>file.appProperties?.path);
    const entries=[];
    onProgress('progress.downloading',0,files.length);
    for(const file of files){entries.push({name:file.appProperties.path,bytes:await this.request(`/files/${encodeURIComponent(file.id)}?alt=media`,{raw:'bytes'})});onProgress('progress.downloading',entries.length,files.length);}
    onProgress('progress.finalizing');
    const project=fromEntries(entries);
    project.drive={folderId:rootId,headId:revision.id,savedRevision:project.revision,account:this.user.permissionId};return project;
  }
  async uploadEntry(folderId,entry){
    const boundary=`atrament_${uid()}`;
    const metadata={name:entry.name.split('/').at(-1),parents:[folderId],appProperties:{path:entry.name}};
    const type=entry.bytes?'application/octet-stream':entry.name.endsWith('.json')?'application/json; charset=UTF-8':'text/plain; charset=UTF-8';
    const body=new Blob([`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,JSON.stringify(metadata),`\r\n--${boundary}\r\nContent-Type: ${type}\r\n\r\n`,entry.bytes??entry.text,`\r\n--${boundary}--`]);
    return this.request('/files?uploadType=multipart&fields=id',{method:'POST',headers:{'Content-Type':`multipart/related; boundary=${boundary}`},body},true);
  }
  async sync(input,{onBinding=async()=>{},onProgress=()=>{}}={}){
    onProgress('progress.driveSync');
    const project=clone(input);
    if(project.drive?.account && project.drive.account!==this.user?.permissionId)throw new DriveError(t('drive.wrongAccount'),'account');
    let folderId=project.drive?.folderId;
    if(!folderId){const folder=await this.folder(`Atrament · ${project.title}`,null,{atramentProject:'1',projectId:project.id});folderId=folder.id;project.drive={folderId,headId:null,savedRevision:-1,account:this.user.permissionId};await onBinding(clone(project.drive));}
    const heads=await this.heads(folderId);
    const resolving=heads.length>1&&Array.isArray(project.drive.resolveHeads)&&heads.length===project.drive.resolveHeads.length&&heads.every(head=>project.drive.resolveHeads.includes(head.id));
    if(!resolving&&(heads.length>1 || (heads.length===1 && heads[0].id!==project.drive.headId))){
      if(heads.length===1 && project.revision===project.drive.savedRevision)return {kind:'download',project:await this.readRevision(folderId,heads[0],onProgress)};
      return {kind:'conflict',heads,folderId};
    }
    if(heads.length===0 && project.drive.headId)throw new DriveError(t('drive.missingRevision'),'missing');
    if(project.revision===project.drive.savedRevision&&!resolving)return {kind:'unchanged',binding:project.drive};
    // Immutable snapshots: upload all files, then publish the complete marker.
    // Concurrent saves become separate retained branches, never an overwritten file.
    if(resolving&&heads.length>29)throw new DriveError(t('drive.tooManyBranches'),'conflict');
    const parents={parent:project.drive.headId||'',...(resolving?Object.fromEntries(heads.filter(head=>head.id!==project.drive.headId).map((head,index)=>['merge'+index,head.id])):{})};
    const revision=await this.folder(new Date().toISOString().replace(/[:.]/g,'-'),folderId,{...parents,complete:'0'});
    const entries=projectEntries(project);let completed=0;
    onProgress('progress.uploading',0,entries.length);
    for(const entry of entries){await this.uploadEntry(revision.id,entry);onProgress('progress.uploading',++completed,entries.length);}
    onProgress('progress.finalizing');
    await this.request(`/files/${revision.id}?fields=id`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({appProperties:{...parents,complete:'1'}})});
    return {kind:'upload',binding:{folderId,headId:revision.id,savedRevision:project.revision,account:this.user.permissionId}};
  }
}
