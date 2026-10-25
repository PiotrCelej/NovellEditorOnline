import {SCRIVENER_ROLES} from './scrivener-paths.js';
import {uid,clone,uniqueFilename,escapeHTML as esc,bytesToBase64} from './model.js';
import {ScrivenerFolder,sourceTitle,importScrivener,encodeSource,sourceText,updateSourceText,allowedParent,normalText,compareFiles,diffHTML,mappingNodes,suggestScrivenerMapping,createScrivenerMapping} from './scrivener.js';
import {ScrivenerDrive,driveFolderId} from './scrivener-drive.js';
import {SCRIVENER_SCOPE} from './drive.js';
import {getState,putState,backup} from './storage.js';
import {t,locale} from './i18n.js';
import {plainText} from './editor.js';
import {rebaseNotes} from './notes.js';

export function createScrivener({getProject,getSettings,saveSettings,drive,isSyncing,persist,replaceProject,change,renderAll,showDialog,formShell,field,input,toast}){
  const folder=new ScrivenerFolder(),cloud=new ScrivenerDrive(drive),$=selector=>document.querySelector(selector);let busy=false;
  const bindingKey=id=>'scrivener-binding:'+id,remoteKey=id=>'scrivener-drive:'+id;
  async function run(action){if(busy||isSyncing())throw new Error(t('sync.alreadyBusy'));busy=true;try{return await action();}catch(error){if(error.name!=='AbortError')throw error;}finally{busy=false;}}
  function wide(){ $('#dialog').classList.add('scrivener-dialog');}
  function ensure(source,revision){if(getProject()!==source||source.revision!==revision)throw new Error(t('scrivener.stale'));}
  async function binding(project){const value=await getState(bindingKey(project.id));if(!value)throw new Error(t('scrivener.chooseAgain'));return typeof value==='string'?{type:'local',id:value}:value;}
  function menu(){
    const project=getProject(),mapped=!!project.scrivener?.entries.length,available=mapped||mappingNodes(project).length>0;
    showDialog(t('scrivener.title'),`<p>${t('scrivener.menuHint')}</p><div class="scrivener-menu"><button class="primary-button" data-action="scrivener-import">${t('scrivener.import')}</button><button class="secondary-button" data-action="scrivener-map" ${available?'':'disabled'}>${t(mapped?'scrivener.mappingEdit':'scrivener.mappingStart')}</button><button class="secondary-button" data-action="scrivener-rebind" ${mapped?'':'disabled'}>${t('scrivener.rebind')}</button><button class="secondary-button" data-action="scrivener-save" ${available?'':'disabled'}>${t('scrivener.save')}</button><button class="secondary-button" data-action="scrivener-drive" ${available?'':'disabled'}>${t('scrivener.drive')}</button></div>`);
  }
  async function mapFolder(after){return run(async()=>{
    const project=getProject(),revision=project.revision,id=uid(),selection=await folder.choose(id);ensure(project,revision);
    if(!selection.files.length)throw new Error(t('scrivener.empty'));
    const nodes=mappingNodes(project),files=selection.files,byFile=new Map(files.map(file=>[file.name,file])),suggestions=new Map(suggestScrivenerMapping(project,files).map(choice=>[choice.nodeId,choice.name]));
    const byNode=new Map(project.nodes.map(node=>[node.id,node]));
    const path=node=>{const parts=[node.title];let parent=byNode.get(node.parent);while(parent&&parent.type!=='root'){parts.unshift(parent.title);parent=byNode.get(parent.parent);}return parts.join(' / ');};
    const skip=t('scrivener.mappingSkip');
    showDialog(t('scrivener.mappingTitle'),formShell(`<p>${t('scrivener.mappingHint')}</p><p>${esc(selection.label)}</p><datalist id="scrivener-target-files"><option value="${esc(skip)}"></option>${files.map(file=>`<option value="${esc(file.name)}"></option>`).join('')}</datalist><div class="scrivener-table"><table><thead><tr><th>${t('scrivener.mappingElement')}</th><th>${t('scrivener.mappingTarget')}</th></tr></thead><tbody>${nodes.map((node,index)=>`<tr data-mapping-index="${index}"><td>${esc(path(node))}<small>${t(node.type==='folder'?'node.folder':'scrivener.'+node.type)}</small></td><td><input class="scrivener-mapping" name="map-${index}" list="scrivener-target-files" value="${esc(suggestions.get(node.id)||'')}" placeholder="${esc(t('scrivener.mappingChoose'))}" aria-label="${esc(t('scrivener.mappingFor',{name:path(node)}))}" autocomplete="off" required><details class="scrivener-mapping-diff" hidden><summary>${t('scrivener.showDiff')}</summary><div></div></details></td></tr>`).join('')}</tbody></table></div>`,t('scrivener.mappingConfirm')),async data=>{
      const committed=await run(async()=>{
        ensure(project,revision);
        const choices=nodes.map((node,index)=>{const value=data.get('map-'+index);return {nodeId:node.id,name:value===skip?null:value||undefined};});
        const mapping=createScrivenerMapping(project,files,choices),current=new Map((await folder.read(id)).files.map(file=>[file.name,file]));ensure(project,revision);
        for(const entry of mapping.entries)if(!current.has(entry.name)||!byFile.has(entry.name)||current.get(entry.name).hash!==byFile.get(entry.name).hash)throw new Error(t('scrivener.stale'));
        await backup(clone(project));ensure(project,revision);await putState(bindingKey(project.id),id);ensure(project,revision);
        project.scrivener=mapping;change();renderAll();await persist();$('#dialog').close();toast(t('scrivener.mappingSaved'));return true;
      });
      if(committed)await (after||menu)();
    });wide();
    for(const row of $('#dialog').querySelectorAll('[data-mapping-index]')){
      const index=Number(row.dataset.mappingIndex),input=row.querySelector('input'),details=row.querySelector('details');
      input.oninput=input.onchange=()=>{const file=byFile.get(input.value);details.hidden=!file;details.querySelector('div').innerHTML='';details.ontoggle=null;
        if(file){details.ontoggle=()=>{if(details.open)details.querySelector('div').innerHTML=diffHTML(file.text,sourceText(project,{...nodes[index],nodeId:nodes[index].id,role:nodes[index].type})||'');};if(details.open)details.ontoggle();}
      };input.onchange();
    }
  });}
  function sourceDialog(mode='import'){
    showDialog(t(mode==='import'?'scrivener.import':'scrivener.rebind'),`<p>${t('scrivener.sourceHint')}</p><div class="scrivener-menu"><button class="primary-button" data-action="scrivener-import-local" data-mode="${mode}">${t('scrivener.fromLocal')}</button><button class="secondary-button" data-action="scrivener-import-drive" data-mode="${mode}">${t('scrivener.fromDrive')}</button></div>`);
  }
  async function requireDrive(account){
    const settings=getSettings();
    if(!navigator.onLine)throw new Error(t('sync.offlineNotice'));
    if(!drive.connected)await drive.restore(settings.clientId,account||settings.driveAccount,settings.driveScope);
    if(!drive.connected||!drive.scope?.split(' ').includes(SCRIVENER_SCOPE))throw new Error(t('scrivener.connectFirst'));
    if(account&&drive.user.permissionId!==account)throw new Error(t('drive.wrongAccount'));
  }
  let driveTrail=[];
  async function drivePicker(parent='root',mode='import',reset=false){return run(async()=>{
    if(reset)driveTrail=[];
    const connected=drive.connected&&drive.scope?.split(' ').includes(SCRIVENER_SCOPE);
    const folders=connected?await cloud.folders(parent):[];
    const previous=driveTrail.at(-1)||'root';
    if(parent!==previous)driveTrail.push(parent);
    showDialog(t('scrivener.fromDrive'),formShell(`<p>${t('scrivener.driveImportHint')}</p><p>${t('scrivener.scopeHint')}</p><button type="button" class="secondary-button" data-action="scrivener-import-connect" data-mode="${mode}">${t('scrivener.connect')}</button>`+field(t('scrivener.remoteFolder'),input('scrivenerImportFolder',parent==='root'?'':parent,'required autocomplete="off"'))+`<div class="scrivener-drive-folders">${parent!=='root'?`<button type="button" class="quiet-button" data-action="scrivener-browse-up" data-mode="${mode}">← ${t('scrivener.up')}</button>`:''}${folders.map(item=>`<div class="backup-row"><button type="button" class="row-label" data-action="scrivener-browse" data-id="${esc(item.id)}" data-mode="${mode}">▹ ${esc(item.name)}</button><button type="button" class="secondary-button" data-action="scrivener-pick-drive" data-id="${esc(item.id)}" data-mode="${mode}">${t('scrivener.chooseFolder')}</button></div>`).join('')}</div>`,t('scrivener.loadExport')),async data=>selectDrive(driveFolderId(data.get('scrivenerImportFolder')),mode));
  });}
  async function selectDrive(root,mode){return run(async()=>{
    const project=getProject();await requireDrive();const files=await cloud.files(root);
    if(getProject()!==project)throw new Error(t('scrivener.stale'));
    await selectedExport({label:files.label,files},{type:'drive',folderId:root,account:drive.user.permissionId,identities:Object.fromEntries(files.map(file=>[file.name,file.id]))},mode);
  });}
  async function importFolder(mode='import'){return run(async()=>{
    const project=getProject(),id=uid(),selection=await folder.choose(id);
    if(getProject()!==project)throw new Error(t('scrivener.stale'));
    await selectedExport(selection,{type:'local',id},mode);
  });}
  async function selectedExport(selection,source,mode){
    if(!selection.files.length)throw new Error(t('scrivener.empty'));
    if(mode==='rebind'){
      const project=getProject(),names=new Set(selection.files.map(file=>file.name));
      if(!project.scrivener.entries.some(entry=>names.has(entry.name)))throw new Error(t('scrivener.noMatching'));
      await putState(bindingKey(project.id),source.type==='local'?source.id:source);toast(t('scrivener.bound'));menu();return;
    }
    assignment(selection,source);
  }
  function assignment(selection,source){
    const project=getProject(),files=selection.files;
    showDialog(t('scrivener.import'),formShell(field(t('project.title'),input('scrivenerTitle',selection.label,'required maxlength="200"'))+`<p>${t('scrivener.importHint')}</p><button type="button" class="secondary-button" id="scrivener-suggest">${t('scrivener.suggest')}</button><div class="scrivener-table"><table><thead><tr><th>${t('scrivener.source')}</th><th>${t('scrivener.role')}</th><th>${t('title')}</th><th>${t('node.parent')}</th></tr></thead><tbody>${files.map((file,index)=>`<tr data-source-index="${index}"><td>${esc(file.name)}<small>${file.format.toUpperCase()} · ${file.text.length?t('scrivener.characters',{count:file.text.length}):t('scrivener.emptyFile')}</small><details><summary>${t('scrivener.textPreview')}</summary><pre class="scrivener-source-preview">${esc(file.text.slice(0,5000))}</pre></details></td><td><select class="scrivener-role" aria-label="${esc(t('scrivener.roleFor',{name:file.name}))}"><option value="">${t('scrivener.chooseRole')}</option>${SCRIVENER_ROLES.map(role=>`<option value="${role}">${t(role==='folder'?'node.folder':'scrivener.'+role)}</option>`).join('')}</select></td><td><input class="scrivener-title" value="${esc(sourceTitle(file.name))}" required maxlength="150" aria-label="${esc(t('title'))}"></td><td><select class="scrivener-parent" aria-label="${esc(t('node.parent'))}"><option value="">${t('scrivener.root')}</option></select></td></tr>`).join('')}</tbody></table></div>`,t('scrivener.create')),async(data,form)=>run(async()=>{
      if(getProject()!==project)throw new Error(t('scrivener.stale'));
      const rows=[...form.querySelectorAll('[data-source-index]')].map(row=>({role:row.querySelector('.scrivener-role').value,title:row.querySelector('.scrivener-title').value,parent:row.querySelector('.scrivener-parent').value}));
      const next=importScrivener(files,rows,data.get('scrivenerTitle').trim());
      await putState(bindingKey(next.id),source.type==='local'?source.id:source);await replaceProject(next);toast(t('scrivener.imported'));
    }));wide();
    const rows=[...$('#dialog').querySelectorAll('[data-source-index]')];
    function updateParents(){
      rows.forEach((row,index)=>{
        const role=row.querySelector('.scrivener-role').value,parent=row.querySelector('.scrivener-parent'),previous=parent.value;
        const candidates=rows.map((candidate,i)=>({candidate,i})).filter(({candidate,i})=>i!==index&&allowedParent(role,candidate.querySelector('.scrivener-role').value));
        parent.innerHTML=`<option value="">${t('scrivener.root')}</option>`+candidates.map(({candidate,i})=>`<option value="${i}">${esc(candidate.querySelector('.scrivener-title').value)}</option>`).join('');
        const prior=candidates.filter(({i})=>i<index),desired=parent.dataset.manual?previous:role==='part'?'':String(prior.at(-1)?.i??'');
        parent.value=[...parent.options].some(option=>option.value===desired)?desired:'';
      });
    }
    rows.forEach(row=>{row.querySelector('.scrivener-role').onchange=updateParents;row.querySelector('.scrivener-title').onchange=updateParents;row.querySelector('.scrivener-parent').onchange=event=>event.target.dataset.manual='1';});
    $('#scrivener-suggest').onclick=()=>{
      let section='';rows.forEach((row,index)=>{
        const select=row.querySelector('.scrivener-role'),name=sourceTitle(files[index].name);
        if(select.value)return;
        if(files[index].name.startsWith('Notes/')){
          if(/^(characters|bohaterowie|postacie)$/i.test(name)){section='character';select.value='characterFolder';}
          else if(/^(places|locations|miejsca|lokacje)$/i.test(name)){section='place';select.value='placeFolder';}
          else select.value=section||'note';
        }else select.value=files[index].text.length?'scene':/^(akt|act|część|part)\b/i.test(name)?'part':'chapter';
      });updateParents();
    };
  }
  async function readSource(project){
    const source=await binding(project);
    if(source.type==='drive'){
      await requireDrive(source.account);const files=await cloud.files(source.folderId,new Set(project.scrivener.entries.map(entry=>entry.name)));
      return {source,files:files.filter(file=>!source.identities||source.identities[file.name]===file.id)};
    }
    return {...await folder.read(source.id),source};
  }
  async function saveDriveBackup(project,files){
    const key=remoteKey(project.id),config=await getState(key)||{},row={date:new Date().toISOString(),files:files.map(file=>({name:file.name,base64:bytesToBase64(file.bytes)}))};
    let size=0;config.writeBackups=[row,...(config.writeBackups||[])].slice(0,3).filter(item=>{size+=item.files.reduce((total,file)=>total+file.base64.length,0);return size<=140*1024*1024;});
    await putState(key,config);
  }
  async function previewSave(){if(!getProject().scrivener?.entries.length)return mapFolder(previewSave);return run(async()=>{
    const project=getProject(),revision=project.revision;const error=await persist();if(error)throw error;
    const selection=await readSource(project);ensure(project,revision);
    const files=new Map(selection.files.map(file=>[file.name,file])),rows=project.scrivener.entries.map(entry=>{
      const local=files.get(entry.name),text=sourceText(project,entry);
      if(!local||text===null)return {entry,local,blocked:!local?'missingLocal':'deleted'};
      if(entry.format&&entry.format!==local.format)throw new Error(t('scrivener.stale'));
      return {entry,local,text,equal:text===local.text};
    });
    showDialog(t('scrivener.save'),formShell(`<p>${t('scrivener.saveHint')}</p><p>${t('scrivener.formatHint')}</p>${rows.map((row,index)=>row.blocked?`<p>${esc(row.entry.name)} — ${t('scrivener.'+row.blocked)}</p>`:row.equal?'':`<section class="scrivener-comparison"><label><input type="checkbox" name="file" value="${index}"> ${esc(row.entry.name)} · ${row.local.format.toUpperCase()}</label><details open><summary>${t('scrivener.showDiff')}</summary>${diffHTML(row.local.text,row.text)}</details></section>`).join('')}${rows.every(row=>row.equal||row.blocked)?`<p>${t('scrivener.noChanges')}</p>`:''}`,t('scrivener.approveSave')),async data=>run(async()=>{
      ensure(project,revision);const selected=data.getAll('file').map(index=>rows[Number(index)]);if(!selected.length||selected.some(row=>!row||row.blocked||row.equal))throw new Error(t('scrivener.selectFiles'));
      const operations=selected.map(row=>({name:row.entry.name,expectedHash:row.local.hash,base64:bytesToBase64(encodeSource(row.text,row.local))}));
      await backup(clone(project));ensure(project,revision);
      if(selection.source.type==='local')await folder.write(selection.source.id,operations);
      else{
        await requireDrive(selection.source.account);
        if(selected.some(row=>!row.local.etag||!row.local.canEdit))throw new Error(t('scrivener.noConditionalWrite'));
        for(const row of selected)await cloud.verify(row.local,selection.source.folderId);
        await saveDriveBackup(project,selected.map(row=>row.local));ensure(project,revision);
        let count=0;
        try{for(let i=0;i<selected.length;i++){ensure(project,revision);await cloud.verify(selected[i].local,selection.source.folderId);await cloud.upload(selected[i].local,Uint8Array.from(atob(operations[i].base64),char=>char.charCodeAt(0)));count++;}}
        catch(error){throw new Error(t('scrivener.partial',{count,message:error.message}));}
      }
      $('#dialog').close();toast(t('scrivener.saved',{count:selected.length}));
    }));wide();
  });}
  async function driveMenu(){
    if(!getProject().scrivener?.entries.length)return mapFolder(driveMenu);
    const project=getProject(),config=await getState(remoteKey(project.id))||{};
    showDialog(t('scrivener.drive'),formShell(`<p>${t('scrivener.driveHint')}</p><p>${t('scrivener.scopeHint')}</p><button type="button" class="secondary-button" data-action="scrivener-connect">${t('scrivener.connect')}</button>`+field(t('scrivener.remoteFolder'),input('scrivenerRemoteFolder',config.folderId||'','required autocomplete="off"'))+`<p>${t('scrivener.saveFirstHint')}</p>`,t('scrivener.compare')),async data=>{
      const id=driveFolderId(data.get('scrivenerRemoteFolder'));await previewDrive(id);
    });
  }
  async function connect(){return run(async()=>{const settings=getSettings();await drive.connect(settings.clientId,{scope:SCRIVENER_SCOPE});settings.driveScope=SCRIVENER_SCOPE;settings.driveAccount=drive.user.permissionId;await saveSettings();toast(t('drive.connectedToast'));});}
  async function previewDrive(folderId){return run(async()=>{
    const project=getProject(),revision=project.revision,settings=getSettings();await persist();
    if(!drive.connected)await drive.restore(settings.clientId,settings.driveAccount,settings.driveScope);
    if(!drive.connected||!drive.scope?.split(' ').includes(SCRIVENER_SCOPE))throw new Error(t('scrivener.connectFirst'));
    const account=drive.user.permissionId,config=await getState(remoteKey(project.id));if(config?.account&&config.account!==account)throw new Error(t('drive.wrongAccount'));
    const source=await binding(project);if(source.type==='drive')throw new Error(t('scrivener.driveBound'));const id=source.id,selection=await folder.read(id),remote=await cloud.files(folderId,new Set(project.scrivener.entries.map(entry=>entry.name)));ensure(project,revision);
    const rows=compareFiles(project,selection.files,remote);await putState(remoteKey(project.id),{...config,folderId,account});
    const date=value=>Number.isFinite(value)?new Date(value).toLocaleString(locale()):t('scrivener.unknownDate');
    showDialog(t('scrivener.preview'),formShell(`<p>${t('scrivener.previewHint')}</p>${rows.map((row,index)=>{
      if(row.blocked)return `<p>${esc(row.entry.name)} — ${t('scrivener.'+row.blocked)}</p>`;
      if(row.equal)return `<p>${esc(row.entry.name)} — ${t('scrivener.identical')}</p>`;
      return `<section class="scrivener-comparison"><label><input type="checkbox" name="file" value="${index}"> ${esc(row.entry.name)}</label><p>${t('scrivener.localDate')}: ${esc(date(row.local.modifiedTime))}<br>${t('scrivener.remoteDate')}: ${esc(date(row.remote.modifiedTime))}</p><label>${t('scrivener.direction')}<select name="direction-${index}"><option value="">${t('scrivener.chooseDirection')}</option><option value="upload" ${row.direction==='upload'?'selected':''} ${row.remote.etag&&row.remote.canEdit?'':'disabled'}>${t('scrivener.upload')}</option><option value="download" ${row.direction==='download'?'selected':''}>${t('scrivener.download')}</option></select></label><details open><summary>${t('scrivener.localVsRemote')}</summary>${diffHTML(row.local.text,row.remote.text)}</details></section>`;
    }).join('')}`,t('scrivener.approveSync')),async data=>run(async()=>{
      ensure(project,revision);if(!drive.connected||drive.user.permissionId!==account)throw new Error(t('drive.wrongAccount'));
      const chosen=data.getAll('file').map(index=>({row:rows[Number(index)],direction:data.get('direction-'+index)}));
      if(!chosen.length||chosen.some(item=>!['upload','download'].includes(item.direction)))throw new Error(t('scrivener.selectFiles'));
      const current=new Map((await folder.read(id)).files.map(file=>[file.name,file]));
      for(const {row} of chosen){const file=current.get(row.entry.name);if(!file||file.hash!==row.local.hash||file.modifiedTime!==row.local.modifiedTime)throw new Error(t('scrivener.stale'));await cloud.verify(row.remote,folderId);}ensure(project,revision);
      await backup(clone(project));
      const remoteBackup=clone(project);let hasRemoteBackup=false;
      for(const {row,direction} of chosen){if(direction!=='upload')continue;hasRemoteBackup=true;updateSourceText(remoteBackup,row.entry,row.remote.text);}
      if(hasRemoteBackup){remoteBackup.title=(remoteBackup.title.slice(0,165)+' · Scrivener Drive').slice(0,200);remoteBackup.nodes.find(node=>node.type==='root').title=remoteBackup.title;await backup(remoteBackup);}
      let count=0;
      try{
        for(const {row,direction} of chosen){ensure(project,revision);
          const latest=new Map((await folder.read(id)).files.map(file=>[file.name,file])).get(row.entry.name);if(!latest||latest.hash!==row.local.hash)throw new Error(t('scrivener.stale'));
          await cloud.verify(row.remote,folderId);ensure(project,revision);
          if(direction==='upload')await cloud.upload(row.remote,row.local.bytes);
          else{
            await folder.write(id,[{name:row.entry.name,expectedHash:row.local.hash,base64:bytesToBase64(row.remote.bytes),modifiedTime:row.remote.modifiedTime}]);
            const before=project.files[row.entry.fileId];const beforeText=before?plainText(before.text):null;
            updateSourceText(project,row.entry,row.remote.text);
            const after=project.files[row.entry.fileId];if(beforeText!==null&&after)rebaseNotes(project.notes,after.id,beforeText,plainText(after.text));
          }
          count++;
        }
      }catch(error){if(count){change();renderAll();await persist();}throw new Error(t('scrivener.partial',{count,message:error.message}));}
      change();renderAll();await persist();$('#dialog').close();toast(t('scrivener.synced',{count}));
    }));wide();
  });}
  return {get busy(){return busy;},save:previewSave,get canSync(){const project=getProject();return !!project.scrivener?.entries.length||mappingNodes(project).length>0;},actions:{'scrivener-menu':menu,'scrivener-import':()=>sourceDialog(),'scrivener-import-local':button=>importFolder(button.dataset.mode),'scrivener-import-drive':button=>drivePicker('root',button.dataset.mode,true),'scrivener-import-connect':async button=>{const mode=button.dataset.mode;await connect();await drivePicker('root',mode,true);},'scrivener-browse':button=>drivePicker(button.dataset.id,button.dataset.mode),'scrivener-pick-drive':button=>selectDrive(button.dataset.id,button.dataset.mode),'scrivener-browse-up':button=>{driveTrail.pop();return drivePicker(driveTrail.pop()||'root',button.dataset.mode);},'scrivener-map':()=>mapFolder(),'scrivener-rebind':()=>sourceDialog('rebind'),'scrivener-save':previewSave,'scrivener-drive':driveMenu,'scrivener-connect':connect}};
}
