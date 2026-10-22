import {uid,clone,uniqueFilename,escapeHTML as esc,bytesToBase64} from './model.js';
import {ScrivenerFolder,sourceTitle,importScrivener,encodeText,normalText,compareFiles,diffHTML,mappingNodes,suggestScrivenerMapping,createScrivenerMapping} from './scrivener.js';
import {ScrivenerDrive,driveFolderId} from './scrivener-drive.js';
import {SCRIVENER_SCOPE} from './drive.js';
import {getState,putState,backup} from './storage.js';
import {t,locale} from './i18n.js';
import {plainText} from './editor.js';
import {rebaseNotes} from './notes.js';
import {chooseScrivenerProject,inspectScrivenerProject,importScrivenerProject} from './scrivener-project.js';

export function createScrivener({getProject,getSettings,saveSettings,drive,isSyncing,persist,replaceProject,change,renderAll,showDialog,formShell,field,input,toast}){
  const folder=new ScrivenerFolder(),cloud=new ScrivenerDrive(drive),$=selector=>document.querySelector(selector);let busy=false;
  const bindingKey=id=>'scrivener-binding:'+id,remoteKey=id=>'scrivener-drive:'+id;
  async function run(action){if(busy||isSyncing())throw new Error(t('sync.alreadyBusy'));busy=true;try{return await action();}catch(error){if(error.name!=='AbortError')throw error;}finally{busy=false;}}
  function wide(){ $('#dialog').classList.add('scrivener-dialog');}
  function ensure(source,revision){if(getProject()!==source||source.revision!==revision)throw new Error(t('scrivener.stale'));}
  async function binding(project){const id=await getState(bindingKey(project.id));if(!id)throw new Error(t('scrivener.chooseAgain'));return id;}
  function menu(){
    const project=getProject(),mapped=!!project.scrivener?.entries.length,available=mapped||mappingNodes(project).length>0;
    showDialog(t('scrivener.title'),`<p>${t('scrivener.menuHint')}</p><div class="scrivener-menu"><button class="primary-button" data-action="scrivener-project-import">${t('scrivenerProject.import')}</button><button class="secondary-button" data-action="scrivener-import">${t('scrivener.import')}</button><button class="secondary-button" data-action="scrivener-map" ${available?'':'disabled'}>${t(mapped?'scrivener.mappingEdit':'scrivener.mappingStart')}</button><button class="secondary-button" data-action="scrivener-rebind" ${mapped?'':'disabled'}>${t('scrivener.rebind')}</button><button class="secondary-button" data-action="scrivener-save" ${available?'':'disabled'}>${t('scrivener.save')}</button><button class="secondary-button" data-action="scrivener-drive" ${available?'':'disabled'}>${t('scrivener.drive')}</button></div>`);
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
        for(const entry of mapping.entries)if(current.get(entry.name)?.hash!==byFile.get(entry.name).hash)throw new Error(t('scrivener.stale'));
        await backup(clone(project));ensure(project,revision);await putState(bindingKey(project.id),id);ensure(project,revision);
        project.scrivener=mapping;change();renderAll();await persist();$('#dialog').close();toast(t('scrivener.mappingSaved'));return true;
      });
      if(committed)await (after||menu)();
    });wide();
    for(const row of $('#dialog').querySelectorAll('[data-mapping-index]')){
      const index=Number(row.dataset.mappingIndex),input=row.querySelector('input'),details=row.querySelector('details');
      input.oninput=input.onchange=()=>{const file=byFile.get(input.value);details.hidden=!file;details.querySelector('div').innerHTML='';details.ontoggle=null;
        if(file){details.ontoggle=()=>{if(details.open)details.querySelector('div').innerHTML=diffHTML(file.text,project.files[nodes[index].fileId]?.text||'');};if(details.open)details.ontoggle();}
      };input.onchange();
    }
  });}
  async function importProject(){return run(async()=>{
    const previous=getProject(),source=inspectScrivenerProject(await chooseScrivenerProject()),depths=new Map();
    if(getProject()!==previous)throw new Error(t('scrivener.stale'));
    const counts={scenes:source.nodes.filter(node=>node.type==='scene').length,characters:source.characters.length,places:source.places.length};
    const rows=source.nodes.map(node=>{
      const depth=node.parent?(depths.get(node.parent)||0)+1:0;depths.set(node.sourceId,depth);
      return `<tr><td>${'&nbsp;'.repeat(Math.min(depth,10)*3)}${depth?'↳ ':''}${esc(node.title)}</td><td>${node.type==='scene'?t('scrivener.scene'):`<select name="role-${node.sourceId}" aria-label="${esc(t('scrivener.roleFor',{name:node.title}))}">${['part','chapter','folder'].map(type=>`<option value="${type}" ${type===node.type?'selected':''}>${t(type==='folder'?'node.folder':'scrivener.'+type)}</option>`).join('')}</select>`}</td></tr>`;
    }).join('');
    showDialog(t('scrivenerProject.import'),formShell(field(t('project.title'),input('scrivenerProjectTitle',source.title,'required maxlength="200"'))+`<p>${t('scrivenerProject.hint')}</p><p>${t('scrivenerProject.counts',counts)}</p><div class="scrivener-table"><table><thead><tr><th>${t('title')}</th><th>${t('scrivener.role')}</th></tr></thead><tbody>${rows}</tbody></table></div><details><summary>${t('scrivenerProject.cards')}</summary><p>${t('characters.label')}: ${source.characters.map(card=>esc(card.name)).join(', ')||'—'}</p><p>${t('places.label')}: ${source.places.map(card=>esc(card.name)).join(', ')||'—'}</p></details>${source.warnings.length?`<details open><summary>${t('scrivenerProject.warnings',{count:source.warnings.length})}</summary><ul>${source.warnings.map(warning=>`<li>${esc(t('scrivenerProject.'+warning.key,{title:warning.title}))}</li>`).join('')}</ul></details>`:''}`,t('scrivener.create')),async data=>run(async()=>{
      if(getProject()!==previous)throw new Error(t('scrivener.stale'));
      const roles=Object.fromEntries(source.nodes.filter(node=>node.type!=='scene').map(node=>[node.sourceId,data.get('role-'+node.sourceId)]));
      await replaceProject(importScrivenerProject(source,data.get('scrivenerProjectTitle'),roles));toast(t('scrivenerProject.imported'));
    }));wide();
  });}
  async function importFolder(){return run(async()=>{
    const id=uid(),selection=await folder.choose(id),files=selection.files;if(!files.length)throw new Error(t('scrivener.empty'));
    showDialog(t('scrivener.import'),formShell(field(t('project.title'),input('scrivenerTitle',selection.label,'required maxlength="200"'))+`<p>${t('scrivener.importHint')}</p><button type="button" class="secondary-button" id="scrivener-suggest">${t('scrivener.suggest')}</button><div class="scrivener-table"><table><thead><tr><th>${t('scrivener.source')}</th><th>${t('scrivener.role')}</th><th>${t('title')}</th><th>${t('node.parent')}</th></tr></thead><tbody>${files.map((file,index)=>`<tr data-source-index="${index}"><td>${esc(file.name)}<small>${file.text.length?t('scrivener.characters',{count:file.text.length}):t('scrivener.emptyFile')}</small></td><td><select class="scrivener-role" aria-label="${esc(t('scrivener.roleFor',{name:file.name}))}"><option value="">${t('scrivener.chooseRole')}</option>${['part','chapter','scene','ignore'].map(role=>`<option value="${role}">${t('scrivener.'+role)}</option>`).join('')}</select></td><td><input class="scrivener-title" value="${esc(sourceTitle(file.name))}" required maxlength="150" aria-label="${esc(t('title'))}"></td><td><select class="scrivener-parent" aria-label="${esc(t('node.parent'))}"><option value="">${t('scrivener.root')}</option></select></td></tr>`).join('')}</tbody></table></div>`,t('scrivener.create')),async(data,form)=>run(async()=>{
      const rows=[...form.querySelectorAll('[data-source-index]')].map(row=>({role:row.querySelector('.scrivener-role').value,title:row.querySelector('.scrivener-title').value,parent:row.querySelector('.scrivener-parent').value}));
      const next=importScrivener(files,rows,data.get('scrivenerTitle').trim());await putState(bindingKey(next.id),id);await replaceProject(next);toast(t('scrivener.imported'));
    }));wide();
    const rows=[...$('#dialog').querySelectorAll('[data-source-index]')];
    function updateParents(){
      let part='',chapter='';
      rows.forEach((row,index)=>{
        const role=row.querySelector('.scrivener-role').value,parent=row.querySelector('.scrivener-parent'),previous=parent.value;
        parent.innerHTML=`<option value="">${t('scrivener.root')}</option>`+rows.slice(0,index).map((candidate,i)=>['part','chapter'].includes(candidate.querySelector('.scrivener-role').value)?`<option value="${i}">${esc(candidate.querySelector('.scrivener-title').value)}</option>`:'').join('');
        const desired=parent.dataset.manual?previous:role==='part'?'':role==='chapter'?part:chapter||part;
        parent.value=[...parent.options].some(option=>option.value===desired)?desired:'';
        if(role==='part'){part=String(index);chapter='';}else if(role==='chapter')chapter=String(index);
      });
    }
    rows.forEach(row=>{row.querySelector('.scrivener-role').onchange=updateParents;row.querySelector('.scrivener-title').onchange=updateParents;row.querySelector('.scrivener-parent').onchange=event=>event.target.dataset.manual='1';});
    $('#scrivener-suggest').onclick=()=>{rows.forEach((row,index)=>{if(!row.querySelector('.scrivener-role').value)row.querySelector('.scrivener-role').value=files[index].text.length?'scene':/^(akt|act|część|part)\b/i.test(sourceTitle(files[index].name))?'part':'chapter';});updateParents();};
  });}
  async function rebind(){return run(async()=>{const project=getProject(),id=uid(),selection=await folder.choose(id);if(getProject()!==project)throw new Error(t('scrivener.stale'));const names=new Set(selection.files.map(file=>file.name));if(!project.scrivener.entries.some(entry=>names.has(entry.name)))throw new Error(t('scrivener.noMatching'));await putState(bindingKey(project.id),id);toast(t('scrivener.bound'));menu();});}
  async function previewSave(){if(!getProject().scrivener?.entries.length)return mapFolder(previewSave);return run(async()=>{
    const project=getProject(),revision=project.revision;await persist();const id=await binding(project),selection=await folder.read(id);ensure(project,revision);
    const files=new Map(selection.files.map(file=>[file.name,file])),rows=project.scrivener.entries.map(entry=>{
      const local=files.get(entry.name),working=entry.fileId?project.files[entry.fileId]:null;if(!local||entry.fileId&&!working)return {entry,local,blocked:!local?'missingLocal':'deleted'};
      const text=working?normalText(working.text):'';return {entry,local,text,equal:text===local.text};
    });
    showDialog(t('scrivener.save'),formShell(`<p>${t('scrivener.saveHint')}</p>${rows.map((row,index)=>row.blocked?`<p>${esc(row.entry.name)} — ${t('scrivener.'+row.blocked)}</p>`:row.equal?'':`<section class="scrivener-comparison"><label><input type="checkbox" name="file" value="${index}"> ${esc(row.entry.name)}</label><details open><summary>${t('scrivener.showDiff')}</summary>${diffHTML(row.local.text,row.text)}</details></section>`).join('')}${rows.every(row=>row.equal||row.blocked)?`<p>${t('scrivener.noChanges')}</p>`:''}`,t('scrivener.approveSave')),async data=>run(async()=>{
      ensure(project,revision);const selected=data.getAll('file').map(index=>rows[Number(index)]);if(!selected.length)throw new Error(t('scrivener.selectFiles'));
      await backup(clone(project));await folder.write(id,selected.map(row=>({name:row.entry.name,expectedHash:row.local.hash,base64:bytesToBase64(encodeText(row.text,row.local))})));$('#dialog').close();toast(t('scrivener.saved',{count:selected.length}));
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
    const id=await binding(project),selection=await folder.read(id),remote=await cloud.files(folderId,new Set(project.scrivener.entries.map(entry=>entry.name)));ensure(project,revision);
    const rows=compareFiles(project,selection.files,remote);await putState(remoteKey(project.id),{folderId,account});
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
      for(const {row,direction} of chosen){if(direction!=='upload')continue;hasRemoteBackup=true;let file=remoteBackup.files[row.entry.fileId];
        if(!file){const fileId=uid();file={id:fileId,name:uniqueFilename(remoteBackup,sourceTitle(row.entry.name)),title:sourceTitle(row.entry.name),text:''};remoteBackup.files[fileId]=file;}file.text=row.remote.text;
      }
      if(hasRemoteBackup){remoteBackup.title=(remoteBackup.title.slice(0,165)+' · Scrivener Drive').slice(0,200);remoteBackup.nodes.find(node=>node.type==='root').title=remoteBackup.title;await backup(remoteBackup);}
      let count=0;
      try{
        for(const {row,direction} of chosen){ensure(project,revision);
          const latest=new Map((await folder.read(id)).files.map(file=>[file.name,file])).get(row.entry.name);if(!latest||latest.hash!==row.local.hash)throw new Error(t('scrivener.stale'));
          await cloud.verify(row.remote,folderId);ensure(project,revision);
          if(direction==='upload')await cloud.upload(row.remote,row.local.bytes);
          else{
            await folder.write(id,[{name:row.entry.name,expectedHash:row.local.hash,base64:bytesToBase64(row.remote.bytes),modifiedTime:row.remote.modifiedTime}]);
            let file=project.files[row.entry.fileId];
            if(!file&&row.remote.text.length){const node=project.nodes.find(node=>node.id===row.entry.nodeId);if(node){const fileId=uid();file={id:fileId,name:uniqueFilename(project,node.title),title:node.title,text:''};project.files[fileId]=file;row.entry.fileId=fileId;node.fileId=fileId;project.activeFile??=fileId;}}
            if(file){rebaseNotes(project.notes,file.id,plainText(file.text),plainText(row.remote.text));file.text=row.remote.text;}
          }
          count++;
        }
      }catch(error){if(count){change();renderAll();await persist();}throw new Error(t('scrivener.partial',{count,message:error.message}));}
      change();renderAll();await persist();$('#dialog').close();toast(t('scrivener.synced',{count}));
    }));wide();
  });}
  return {get busy(){return busy;},get canSync(){const project=getProject();return !!project.scrivener?.entries.length||mappingNodes(project).length>0;},actions:{'scrivener-menu':menu,'scrivener-project-import':importProject,'scrivener-import':importFolder,'scrivener-map':()=>mapFolder(),'scrivener-rebind':rebind,'scrivener-save':previewSave,'scrivener-drive':driveMenu,'scrivener-connect':connect}};
}
