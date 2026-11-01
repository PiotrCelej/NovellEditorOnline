import {ScrivenerFolder,importScrivener,appendScrivenerFiles,sourceTitle,allowedParent,sourceText,updateSourceText} from './scrivener.js';
import {SCRIVENER_ROLES} from './scrivener-paths.js';
import {uid,clone,validateProject,safeName,escapeHTML as esc} from './model.js';
import {getState,putState,backup} from './storage.js';
import {t} from './i18n.js';
import {plainText} from './editor.js';
import {rebaseNotes} from './notes.js';
import {backgroundTask} from './background.js';

export function createScrivener({getProject,persist,replaceProject,change,renderAll,showDialog,formShell,field,input,toast,operationProgress}){
  const folder=new ScrivenerFolder(),sessions=new Map(),$=selector=>document.querySelector(selector);
  const bindingKey=id=>'scrivener-binding:'+id;
  let busy=false,backgroundWork=false;
  async function run(action,{automatic=false,background=false}={}){
    if(busy)throw new Error(t('sync.alreadyBusy'));
    busy=true;backgroundWork=background;const progress=operationProgress.start('progress.scrivenerSave',1,{automatic});
    try{return await action(progress);}catch(error){if(error.name!=='AbortError')throw error;}finally{busy=false;backgroundWork=false;progress.finish();}
  }
  function ensure(project){if(getProject()!==project)throw new Error(t('scrivener.stale'));}
  function wide(){$('#dialog').classList.add('scrivener-dialog');}
  function metadata(selection){
    if(selection.metadata==null)return null;
    try{const value=JSON.parse(selection.metadata.replace(/^\uFEFF/,''));if(value.version!==1||!value.project?.scrivener?.entries?.length)throw Error();return validateProject(value.project);}catch{throw new Error(t('scrivener.metadataInvalid'));}
  }
  function applyFile(project,entry,file){
    const before=project.files[entry.fileId];const previous=before?plainText(before.text):null;
    entry.format=file.format;updateSourceText(project,entry,file.text);
    const after=project.files[entry.fileId];if(after&&previous!==null)rebaseNotes(project.notes,after.id,previous,plainText(after.text));
  }
  function reload(project,files){
    const byName=new Map(files.map(file=>[file.name,file]));
    project.scrivener.version=2;
    for(const entry of project.scrivener.entries){entry.format??='txt';const file=byName.get(entry.name);if(file)applyFile(project,entry,file);else updateSourceText(project,entry,'');}
    return project;
  }
  async function activate(next,selection,id){
    reload(next,selection.files);
    const error=await persist();if(error)throw error;
    sessions.delete(next.id);
    await putState(bindingKey(next.id),id);
    await replaceProject(next);
    sessions.set(next.id,{id,files:new Map(selection.files.map(file=>[file.name,file]))});
    renderAll();
    const failure=await persist();if(failure)throw failure;
  }
  async function persistMetadata(project){
    const session=sessions.get(project.id);
    if(!session||!project.scrivener?.entries.length)return;
    const portable={...project};delete portable.drive;
    await folder.writeMetadata(session.id,portable);
  }
  function canEdit(fileId){
    const project=getProject(),session=sessions.get(project.id);
    if(!session||!project.scrivener?.entries.length)return false;
    const entry=project.scrivener.entries.find(item=>item.fileId===fileId);
    return entry?entry.role!=='other'&&session.files.has(entry.name)&&!session.files.get(entry.name).ignoredObjects:true;
  }
  function menu(){
    showDialog(t('scrivener.title'),`<p>${t('scrivener.localHint')}</p><div class="scrivener-menu"><button class="primary-button" data-action="scrivener-import">${t('scrivener.openFolder')}</button><button class="secondary-button" data-action="scrivener-sync" ${getProject().scrivener?.entries.length?'':'disabled'}>${t('scrivener.reload')}</button><button class="secondary-button" data-action="scrivener-map" ${sessions.has(getProject().id)?'':'disabled'}>${t('scrivener.mapFiles')}</button><button class="secondary-button" data-action="scrivener-save" ${sessions.has(getProject().id)?'':'disabled'}>${t('scrivener.save')}</button></div>`);
  }
  function assignmentTable(files){return `<p>${t('scrivener.assignmentHint')}</p><button type="button" class="secondary-button" id="scrivener-suggest">${t('scrivener.suggest')}</button><div class="scrivener-table"><table><thead><tr><th>${t('scrivener.source')}</th><th>${t('scrivener.role')}</th><th>${t('title')}</th><th>${t('node.parent')}</th></tr></thead><tbody>${files.map((file,index)=>`<tr data-source-index="${index}"><td>${esc(file.name)}<small>${file.format.toUpperCase()} &middot; ${file.text.length?t('scrivener.characters',{count:file.text.length}):t('scrivener.emptyFile')}</small><details><summary>${t('scrivener.textPreview')}</summary><pre class="scrivener-source-preview">${esc(file.text.slice(0,5000))}</pre></details></td><td><select class="scrivener-role" aria-label="${esc(t('scrivener.roleFor',{name:file.name}))}"><option value="">${t('scrivener.other')}</option>${SCRIVENER_ROLES.filter(role=>role!=='other').map(role=>`<option value="${role}">${t(role==='folder'?'node.folder':'scrivener.'+role)}</option>`).join('')}</select></td><td><input class="scrivener-title" value="${esc(sourceTitle(file.name))}" required maxlength="150" aria-label="${esc(t('title'))}"></td><td><select class="scrivener-parent" aria-label="${esc(t('node.parent'))}"><option value="">${t('scrivener.root')}</option></select></td></tr>`).join('')}</tbody></table></div>`;}
  function rows(form){return [...form.querySelectorAll('[data-source-index]')].map(row=>({role:row.querySelector('.scrivener-role').value||'other',title:row.querySelector('.scrivener-title').value,parent:row.querySelector('.scrivener-parent').value}));}
  function wire(files,project,{remap=false}={}){
    const entries=new Map((project?.scrivener?.entries||[]).map(entry=>[entry.name,entry]));
    const indexes=new Map(files.flatMap((file,index)=>entries.has(file.name)?[[entries.get(file.name).nodeId,String(index)]]:[]));
    const existing=project?[...project.nodes,...(project.researchFolders||[]).map(item=>({...item,type:item.kind==='characters'?'characterFolder':'placeFolder'}))].filter(item=>!remap||!indexes.has(item.id)):[];
    const items=[...$('#dialog').querySelectorAll('[data-source-index]')];
    if(remap)items.forEach((row,index)=>{
      const entry=entries.get(files[index].name);if(!entry)return;
      const node=project.nodes.find(item=>item.id===entry.nodeId),card=[...project.characters,...project.places].find(item=>item.id===entry.nodeId),folder=project.researchFolders.find(item=>item.id===entry.nodeId),note=project.whiteboard.find(item=>item.id===entry.nodeId);
      row.querySelector('.scrivener-role').value=entry.role==='other'?'':node?.type||entry.role;
      row.querySelector('.scrivener-title').value=node?.title||card?.name||folder?.title||note?.title||project.files[entry.fileId]?.title||sourceTitle(files[index].name);
      const parentId=node?.parent||card?.folderId||folder?.parent,parent=row.querySelector('.scrivener-parent');
      parent.dataset.initial=entry.role==='other'||!parentId||project.nodes.some(item=>item.id===parentId&&item.type==='root')?'':indexes.get(parentId)??'existing:'+parentId;
      parent.dataset.manual='1';
    });
    const roleOf=value=>value.startsWith('existing:')?existing.find(item=>item.id===value.slice(9))?.type:items[Number(value)]?.querySelector('.scrivener-role').value;
    function partOf(value,seen=new Set()){
      if(!value||seen.has(value))return '';seen.add(value);
      if(roleOf(value)==='part')return value;
      const parent=value.startsWith('existing:')?existing.find(item=>item.id===value.slice(9))?.parent:items[Number(value)]?.querySelector('.scrivener-parent').value;
      return parent?partOf(value.startsWith('existing:')?'existing:'+parent:parent,seen):'';
    }
    function parents(){let lastPart='',lastContainer='';items.forEach((row,index)=>{
      const role=row.querySelector('.scrivener-role').value,parent=row.querySelector('.scrivener-parent'),previous=parent.dataset.initial??parent.value;
      delete parent.dataset.initial;
      parent.disabled=!role;
      parent.innerHTML=`<option value="">${t('scrivener.root')}</option>`+existing.filter(item=>allowedParent(role,item.type)&&item.id!==project?.scrivener?.otherFolderId).map(item=>`<option value="existing:${esc(item.id)}">${esc(item.title)}</option>`).join('')+items.map((candidate,i)=>({candidate,i})).filter(({candidate,i})=>i!==index&&allowedParent(role,candidate.querySelector('.scrivener-role').value)).map(({candidate,i})=>`<option value="${i}">${esc(candidate.querySelector('.scrivener-title').value)}</option>`).join('');
      const valid=value=>[...parent.options].some(option=>option.value===value);
      if(parent.dataset.manual&&!valid(previous))delete parent.dataset.manual;
      const suggested=role==='part'?'':role==='chapter'?lastPart:['scene','folder'].includes(role)?lastContainer:previous;
      parent.value=parent.dataset.manual?previous:valid(suggested)?suggested:'';
      if(role==='part'){lastPart=String(index);lastContainer=String(index);}
      else if(role==='chapter'){lastContainer=String(index);lastPart=partOf(parent.value)||lastPart;}
      else if(parent.dataset.manual&&parent.value){
        if(['part','chapter'].includes(roleOf(parent.value))){lastContainer=parent.value;lastPart=partOf(parent.value);}
      }
    });}
    items.forEach(row=>{row.querySelector('.scrivener-role').onchange=parents;row.querySelector('.scrivener-title').onchange=parents;row.querySelector('.scrivener-parent').onchange=event=>{event.target.dataset.manual='1';parents();};});
    $('#scrivener-suggest').onclick=()=>{let section='';items.forEach((row,index)=>{const select=row.querySelector('.scrivener-role'),name=sourceTitle(files[index].name);if(select.value)return;if(files[index].name.startsWith('Notes/')){if(/^(characters|bohaterowie|postacie)$/i.test(name)){section='character';select.value='characterFolder';}else if(/^(places|locations|miejsca|lokacje)$/i.test(name)){section='place';select.value='placeFolder';}else select.value=section||'note';}else select.value=files[index].text.length?'scene':/^(akt|act|cz\u0119\u015b\u0107|part)\b/i.test(name)?'part':'chapter';});parents();};parents();
  }
  function assignNew(selection,id){
    const previous=getProject();
    showDialog(t('scrivener.openFolder'),formShell(field(t('project.title'),input('scrivenerTitle',selection.label,'required maxlength="200"'))+assignmentTable(selection.files),t('scrivener.create')),async(data,form)=>run(async()=>{
      ensure(previous);
      const latest=await folder.read(id);
      verifyFiles(selection.files,latest.files);
      const next=importScrivener(latest.files,rows(form),data.get('scrivenerTitle').trim());
      await activate(next,latest,id);toast(t('scrivener.imported'));
    }));wide();wire(selection.files);
  }
  function verifyFiles(before,after){const current=new Map(after.map(file=>[file.name,file]));if(before.some(file=>current.get(file.name)?.hash!==file.hash)||before.length!==after.length)throw new Error(t('scrivener.stale'));}
  function assignAdded(project,files,{remap=false}={}){
    showDialog(t(remap?'scrivener.mapFiles':'scrivener.newFiles'),formShell(assignmentTable(files)),async(data,form)=>run(async()=>{
      ensure(project);const session=sessions.get(project.id),latest=await folder.read(session.id),current=new Map(latest.files.map(file=>[file.name,file]));
      if(files.some(file=>current.get(file.name)?.hash!==file.hash))throw new Error(t('scrivener.stale'));
      ensure(project);const base=clone(project),refreshed=new Set();
      if(remap)for(const file of files){
        const entry=base.scrivener.entries.find(entry=>entry.name===file.name),baseline=session.files.get(file.name);
        if(entry&&baseline&&baseline.hash!==file.hash&&sourceText(base,entry)===baseline.text){applyFile(base,entry,current.get(file.name));refreshed.add(file.name);}
      }
      const next=appendScrivenerFiles(base,files,rows(form),{remap});await backup(clone(project));Object.assign(project,next);
      for(const file of files)if(!remap||refreshed.has(file.name)||!session.files.has(file.name))session.files.set(file.name,current.get(file.name));
      change();renderAll();const error=await persist();if(error)throw error;$('#dialog').close();toast(t('scrivener.mappingSaved'));
    }));wide();wire(files,project,{remap});
  }
  async function openFolder(){return run(async()=>{
    const previous=getProject(),id=uid(),selection=await folder.choose(id);ensure(previous);
    if(!selection.files.length)throw new Error(t('scrivener.empty'));
    const saved=metadata(selection);
    if(!saved){assignNew(selection,id);return;}
    await activate(saved,selection,id);
    const known=new Set(saved.scrivener.entries.map(entry=>entry.name)),added=selection.files.filter(file=>!known.has(file.name));
    if(added.length)assignAdded(getProject(),added);
  });}
  async function sync({automatic=false}={}){
    const previous=getProject();if(!previous.scrivener?.entries.length)return;
    return run(async()=>{
      const value=await getState(bindingKey(previous.id)),id=typeof value==='string'?value:value?.type==='local'?value.id:null;
      if(!id)throw new Error(t('scrivener.chooseAgain'));
      const selection=await folder.read(id);ensure(previous);
      const next=metadata(selection)||clone(previous);await activate(next,selection,id);
      const known=new Set(next.scrivener.entries.map(entry=>entry.name)),added=selection.files.filter(file=>!known.has(file.name));
      if(added.length)assignAdded(getProject(),added);else if(!automatic)toast(t('scrivener.loaded'));
    },{automatic});
  }
  function dirty(project,session,entry){
    const original=session.files.get(entry.name);
    return session.writing?.has(entry.name)||original&&sourceText(project,entry)!==original.text;
  }
  async function readFile(fileId){return readFiles([fileId]);}
  async function readFiles(fileIds){
    const project=getProject(),session=sessions.get(project.id),revision=project.revision;
    if(!session)return;
    const ids=new Set(fileIds),entries=project.scrivener.entries.filter(entry=>ids.has(entry.fileId)&&!dirty(project,session,entry));
    if(!entries.length)return;
    const baselines=new Map(entries.map(entry=>[entry.name,session.files.get(entry.name)]));
    const selection=await folder.read(session.id,entries.map(entry=>entry.name));ensure(project);
    if(project.revision!==revision)return;
    const files=new Map(selection.files.map(file=>[file.name,file]));
    for(const entry of entries){
      // An edit or a save may have started while the read was in flight.
      if(dirty(project,session,entry)||session.files.get(entry.name)!==baselines.get(entry.name))continue;
      const file=files.get(entry.name);
      if(file){applyFile(project,entry,file);session.files.set(entry.name,file);}
      else{session.files.delete(entry.name);updateSourceText(project,entry,'');throw new Error(t('scrivener.missing'));}
    }
  }
  async function readEntity(nodeId){
    const project=getProject(),session=sessions.get(project.id),entry=project.scrivener?.entries.find(item=>item.nodeId===nodeId);
    if(!entry)return;
    if(!session)throw new Error(t('scrivener.chooseAgain'));
    if(dirty(project,session,entry))return;
    const baseline=session.files.get(entry.name);
    const selection=await folder.read(session.id,[entry.name]);ensure(project);if(dirty(project,session,entry)||session.files.get(entry.name)!==baseline)return;const file=selection.files.find(file=>file.name===entry.name);
    if(!file){session.files.delete(entry.name);throw new Error(t('scrivener.missing'));}
    applyFile(project,entry,file);session.files.set(entry.name,file);
  }
  async function bindNewTexts(project,session){
    const entries=project.scrivener.entries,candidates=[];
    for(const file of Object.values(project.files))if(!entries.some(entry=>entry.fileId===file.id)){
      const node=project.nodes.find(item=>item.fileId===file.id);candidates.push({nodeId:node?.id||file.id,fileId:file.id,role:node?.type||'scene',title:file.title,directory:'Draft'});
    }
    for(const [key,role,titleKey] of [['characters','character','name'],['places','place','name'],['whiteboard','note','title'],['researchFolders',null,'title']])for(const item of project[key]||[]){
      if(key==='whiteboard'&&item.kind!=='note'||entries.some(entry=>entry.nodeId===item.id))continue;
      candidates.push({nodeId:item.id,fileId:null,role:role||(item.kind==='characters'?'characterFolder':'placeFolder'),title:item[titleKey],directory:'Notes'});
    }
    if(entries.length+candidates.length>2000)throw new Error(t('scrivener.limits'));
    for(const candidate of candidates){
      const name=`${candidate.directory}/${uid()} ${safeName(candidate.title)}.txt`;
      await folder.create(session.id,name);ensure(project);
      entries.push({name,nodeId:candidate.nodeId,fileId:candidate.fileId,role:candidate.role,format:'txt'});
    }
    if(candidates.length){const selection=await folder.read(session.id,entries.filter(entry=>!session.files.has(entry.name)).map(entry=>entry.name));for(const file of selection.files)if(!session.files.has(file.name)&&entries.some(entry=>entry.name===file.name))session.files.set(file.name,file);}
  }
  async function save({automatic=false}={}){
    const project=getProject();if(!project.scrivener?.entries.length){if(!automatic)await openFolder();return;}
    return run(async progress=>{
      const session=sessions.get(project.id);if(!session)throw new Error(t('scrivener.chooseAgain'));
      await bindNewTexts(project,session);
      ensure(project);
      const changes=[];
      for(const entry of project.scrivener.entries){
        if(entry.role==='other')continue;
        const original=session.files.get(entry.name),text=sourceText(project,entry);
        if(!original||text===null||text===original.text)continue;
        // Capture exactly the version being saved, never the model after I/O.
        const {hash,format,encoding,bom,newline,ignoredObjects}=original;
        changes.push({name:entry.name,text,source:{hash,format,encoding,bom,newline,ignoredObjects}});
      }
      progress.update('progress.scrivenerSave',0,Math.max(1,changes.length));
      if(changes.length){
        session.writing=new Set(changes.map(change=>change.name));
        try{
          const {operations,files}=await backgroundTask('encode',changes);
          const result=await folder.write(session.id,operations);ensure(project);
          const written=new Set(result.written);
          for(const file of files)if(written.has(file.name))session.files.set(file.name,file);
          if(result.error)throw new Error(t('scrivener.partial',{count:written.size,message:result.error}));
        }finally{session.writing=null;}
      }
      const error=await persist();if(error)throw error;
      if(!automatic)toast(t('scrivener.savedLocal'));
    },{automatic,background:true});
  }
  async function mapFiles(){
    // Save pending edits before a file can become read-only through a role change.
    await save({automatic:true});
    return run(async()=>{const project=getProject(),session=sessions.get(project.id);if(!session)throw new Error(t('scrivener.chooseAgain'));const selection=await folder.read(session.id);ensure(project);if(selection.files.length)assignAdded(project,selection.files,{remap:true});else toast(t('scrivener.noFilesToMap'));});
  }
  async function idle(){while(busy)await new Promise(resolve=>setTimeout(resolve,20));}
  return {get busy(){return busy;},get blocking(){return busy&&!backgroundWork;},get ready(){return sessions.has(getProject().id);},idle,canEdit,persistMetadata,readFile,readFiles,readEntity,save,sync,openFolder,actions:{'scrivener-menu':menu,'scrivener-import':openFolder,'scrivener-import-local':openFolder,'scrivener-rebind':openFolder,'scrivener-sync':()=>sync(),'scrivener-save':()=>save(),'scrivener-map':mapFiles}};
}
