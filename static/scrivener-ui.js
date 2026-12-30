import {ScrivenerFolder,importScrivener,appendScrivenerFiles,reconcileScrivenerFiles,sourceTitle,allowedParent,sourceText,updateSourceText} from './scrivener.js';
import {SCRIVENER_ROLES} from './scrivener-paths.js';
import {uid,clone,validateProject,safeName,escapeHTML as esc} from './model.js';
import {getState,putState,backup} from './storage.js';
import {t} from './i18n.js';
import {plainText} from './editor.js';
import {rebaseNotes} from './notes.js';
import {backgroundTask} from './background.js';

export function createScrivener({getProject,persist,replaceProject,change,scheduleLocalSave,renderAll,showDialog,formShell,field,input,toast,operationProgress}){
  const folder=new ScrivenerFolder(),sessions=new Map(),$=selector=>document.querySelector(selector);
  const bindingKey=id=>'scrivener-binding:'+id;
  let busy=false,backgroundWork=false,sourceVersion=0;
  function needsSave(){
    const project=getProject(),session=sessions.get(project.id);
    return !!session&&!!project.scrivener?.entries.length&&(session.savedProject!==project||session.savedRevision!==project.revision);
  }
  async function run(action,{automatic=false,background=false}={}){
    if(busy)throw new Error(t('sync.alreadyBusy'));
    busy=true;backgroundWork=background;const progress=operationProgress.start('progress.scrivenerSave',1,{automatic});
    try{return await action(progress);}finally{busy=false;backgroundWork=false;progress.finish();}
  }
  function ensure(project){if(getProject()!==project)throw new Error(t('scrivener.stale'));}
  function wide(){$('#dialog').classList.add('scrivener-dialog');}
  function metadata(selection){
    if(selection.metadata==null)return null;
    try{const value=JSON.parse(selection.metadata.replace(/^\uFEFF/,''));if(value.version!==1||!value.project?.scrivener?.entries?.length)throw Error();return validateProject(value.project);}catch{throw new Error(t('scrivener.metadataInvalid'));}
  }
  function applyFile(project,entry,file){
    const previous=project.files[entry.fileId]?.text;
    entry.format=file.format;updateSourceText(project,entry,file.text);
    const after=project.files[entry.fileId];
    if(after&&previous!==undefined&&previous!==after.text&&project.notes.some(note=>note.fileId===after.id&&note.anchor)){
      rebaseNotes(project.notes,after.id,plainText(previous),plainText(after.text));
    }
  }
  function reload(project,files){
    const byName=new Map(files.map(file=>[file.name,file]));
    project.scrivener.version=2;
    for(const entry of project.scrivener.entries){entry.format??='txt';const file=byName.get(entry.name);if(file)applyFile(project,entry,file);else updateSourceText(project,entry,'');}
    return project;
  }
  async function activate(next,selection,id){
    const reconciled=reconcileScrivenerFiles(next,selection.files);
    if(JSON.stringify(next.scrivener)!==JSON.stringify(reconciled.scrivener))await backup(clone(next));
    next=reconciled;
    reload(next,selection.files);
    await putState(bindingKey(next.id),id);
    await replaceProject(next,{activate:()=>{
      sessions.clear();
      sessions.set(next.id,{id,files:new Map(selection.files.map(file=>[file.name,file]))});
    }});
    return next;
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
  function assignmentTable(files){
    const roleLabel=esc(t('scrivener.role')),titleLabel=esc(t('title')),parentLabel=esc(t('node.parent'));
    const roles=SCRIVENER_ROLES.filter(role=>role!=='other').map(role=>`<option value="${role}">${t(role==='folder'?'node.folder':'scrivener.'+role)}</option>`).join('');
    return `<p>${t('scrivener.assignmentHint')}</p><button type="button" class="secondary-button" id="scrivener-suggest">${t('scrivener.suggest')}</button>
      <div class="scrivener-table"><table><thead><tr><th>${t('scrivener.source')}</th><th>${roleLabel}</th><th>${titleLabel}</th><th>${parentLabel}</th></tr></thead><tbody>
      ${files.map((file,index)=>`<tr data-source-index="${index}">
        <td>${esc(file.name)}<small>${file.format.toUpperCase()} &middot; ${file.text.length?t('scrivener.characters',{count:file.text.length}):t('scrivener.emptyFile')}</small><details><summary>${t('scrivener.textPreview')}</summary><pre class="scrivener-source-preview">${esc(file.text.slice(0,5000))}</pre></details></td>
        <td data-label="${roleLabel}"><select class="scrivener-role" aria-label="${esc(t('scrivener.roleFor',{name:file.name}))}"><option value="">${t('scrivener.other')}</option>${roles}</select></td>
        <td data-label="${titleLabel}"><input class="scrivener-title" value="${esc(sourceTitle(file.name))}" required maxlength="150" aria-label="${titleLabel}"></td>
        <td data-label="${parentLabel}"><select class="scrivener-parent" aria-label="${parentLabel}"></select></td>
      </tr>`).join('')}</tbody></table></div>`;
  }
  function rows(form){return [...form.querySelectorAll('[data-source-index]')].map(row=>({role:row.querySelector('.scrivener-role').value||'other',title:row.querySelector('.scrivener-title').value,parent:row.querySelector('.scrivener-parent').value}));}
  function wire(files,project,{remap=false}={}){
    const entries=new Map((project?.scrivener?.entries||[]).map(entry=>[entry.name,entry]));
    const indexes=new Map(files.flatMap((file,index)=>entries.has(file.name)?[[entries.get(file.name).nodeId,String(index)]]:[]));
    const existing=project?[...project.nodes,...(project.researchFolders||[]).map(item=>({...item,type:item.kind==='characters'?'characterFolder':'placeFolder'}))].filter(item=>!remap||!indexes.has(item.id)):[];
    const items=[...$('#dialog').querySelectorAll('[data-source-index]')].map((row,index)=>({
      key:String(index),role:row.querySelector('.scrivener-role'),title:row.querySelector('.scrivener-title'),parent:row.querySelector('.scrivener-parent')
    }));
    const nodes=new Map(project?.nodes.map(node=>[node.id,node]));
    const details=new Map(project?[...project.characters,...project.places,...project.researchFolders,...project.whiteboard].map(item=>[item.id,item]):[]);
    if(remap)items.forEach(({role,title,parent},index)=>{
      const entry=entries.get(files[index].name);if(!entry)return;
      const node=nodes.get(entry.nodeId),detail=details.get(entry.nodeId);
      role.value=entry.role==='other'?'':node?.type||entry.role;
      title.value=node?.title||detail?.title||detail?.name||project.files[entry.fileId]?.title||sourceTitle(files[index].name);
      const parentId=node?.parent||detail?.folderId||detail?.parent;
      parent.dataset.initial=entry.role==='other'||!parentId||nodes.get(parentId)?.type==='root'?'':indexes.get(parentId)??'existing:'+parentId;
      parent.dataset.manual='1';
    });
    const byId=new Map(existing.map(item=>['existing:'+item.id,item]));
    const roleOf=value=>byId.get(value)?.type||items[value]?.role.value;
    function partOf(value,seen=new Set()){
      if(!value||seen.has(value))return '';seen.add(value);
      if(roleOf(value)==='part')return value;
      const parent=byId.has(value)?byId.get(value).parent:items[value]?.parent.value;
      return parent?partOf(value.startsWith('existing:')?'existing:'+parent:parent,seen):'';
    }
    function parents(){
      // Rows of the same type share a list of compatible parents, including later rows.
      const candidates=[...byId].filter(([,item])=>item.id!==project?.scrivener?.otherFolderId)
        .map(([key,item])=>({key,type:item.type,label:item.title}));
      for(const {key,role,title} of items)candidates.push({key,type:role.value,label:title.value});
      const choices=new Map();
      for(const role of new Set(items.map(item=>item.role.value))){
        const options=new Map([['',`<option value="">${t('scrivener.root')}</option>`]]);
        for(const {key,type,label} of candidates)if(allowedParent(role,type))options.set(key,`<option value="${esc(key)}">${esc(label)}</option>`);
        choices.set(role,{options,html:[...options.values()].join('')});
      }
      let lastPart='',lastContainer='';
      for(const item of items){
        const {parent,key}=item,role=item.role.value,previous=parent.dataset.initial??parent.value;
        delete parent.dataset.initial;
        if(parent.disabled!==!role)parent.disabled=!role;
        const {options,html}=choices.get(role),list=options.has(key)?html.replace(options.get(key),''):html;
        if(list!==item.list){parent.innerHTML=list;item.list=list;}
        const valid=value=>value!==key&&options.has(value);
        if(parent.dataset.manual&&!valid(previous))delete parent.dataset.manual;
        const suggested=role==='part'?'':role==='chapter'?lastPart:['scene','folder'].includes(role)?lastContainer:previous;
        const value=parent.dataset.manual?previous:valid(suggested)?suggested:'';
        if(parent.value!==value)parent.value=value;
        if(role==='part'){lastPart=key;lastContainer=key;}
        else if(role==='chapter'){lastContainer=key;lastPart=partOf(value)||lastPart;}
        else if(parent.dataset.manual&&value&&['part','chapter'].includes(roleOf(value))){
          lastContainer=value;lastPart=partOf(value);
        }
      }
    }
    items.forEach(({role,title,parent})=>{
      role.onchange=parents;title.onchange=parents;
      parent.onchange=()=>{parent.dataset.manual='1';parents();};
    });
    $('#scrivener-suggest').onclick=()=>{
      let section='';
      items.forEach(({role},index)=>{
        if(role.value)return;
        const file=files[index],name=sourceTitle(file.name);
        if(file.name.startsWith('Notes/')){
          if(/^(characters|bohaterowie|postacie)$/i.test(name)){section='character';role.value='characterFolder';}
          else if(/^(places|locations|miejsca|lokacje)$/i.test(name)){section='place';role.value='placeFolder';}
          else role.value=section||'note';
        }else role.value=file.text.length?'scene':/^(akt|act|cz\u0119\u015b\u0107|part)\b/i.test(name)?'part':'chapter';
      });
      parents();
    };
    parents();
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
  function assignAdded(project,files,{remap=false,allFiles=files}={}){
    showDialog(t(remap?'scrivener.mapFiles':'scrivener.newFiles'),formShell(assignmentTable(files)),async(data,form)=>run(async()=>{
      ensure(project);const session=sessions.get(project.id),latest=await folder.read(session.id),current=new Map(latest.files.map(file=>[file.name,file]));
      verifyFiles(allFiles,latest.files);
      ensure(project);const base=reconcileScrivenerFiles(project,latest.files),refreshed=new Set(),baselines=new Map();
      if(remap)for(const file of files){
        const entry=base.scrivener.entries.find(entry=>entry.name===file.name),old=project.scrivener.entries.find(item=>item.nodeId===entry?.nodeId),baseline=session.files.get(old?.name||file.name);
        if(baseline)baselines.set(file.name,baseline);
        if(entry&&baseline&&baseline.hash!==file.hash&&sourceText(base,entry)===baseline.text){applyFile(base,entry,current.get(file.name));refreshed.add(file.name);}
      }
      const next=appendScrivenerFiles(base,files,rows(form),{remap});await backup(clone(project));Object.assign(project,next);
      for(const name of session.files.keys())if(!current.has(name))session.files.delete(name);
      for(const file of files)session.files.set(file.name,remap&&!refreshed.has(file.name)&&baselines.has(file.name)?baselines.get(file.name):current.get(file.name));
      change();renderAll();const error=await persist();if(error)throw error;$('#dialog').close();toast(t('scrivener.mappingSaved'));
    }));wide();wire(files,reconcileScrivenerFiles(project,allFiles),{remap});
  }
  async function openFolder(){
    // The chooser can return the very same folder. Finish edits before reading its files.
    while(needsSave())await save({automatic:true});
    return run(async()=>{
      const previous=getProject(),id=uid();
      let selection;
      try{selection=await folder.choose(id);}
      catch(error){if(error.name==='AbortError')return;throw error;}
      ensure(previous);
      if(!selection.files.length)throw new Error(t('scrivener.empty'));
      const saved=metadata(selection);
      if(!saved){assignNew(selection,id);return;}
      const next=await activate(saved,selection,id);
      const known=new Set(next.scrivener.entries.map(entry=>entry.name)),added=selection.files.filter(file=>!known.has(file.name));
      if(added.length)assignAdded(getProject(),added,{allFiles:selection.files});
    });
  }
  async function sync({automatic=false}={}){
    const previous=getProject();if(!previous.scrivener?.entries.length)return;
    return run(async()=>{
      const value=await getState(bindingKey(previous.id)),id=typeof value==='string'?value:value?.type==='local'?value.id:null;
      if(!id)throw new Error(t('scrivener.chooseAgain'));
      const selection=await folder.read(id);ensure(previous);
      const next=await activate(metadata(selection)||clone(previous),selection,id);
      const known=new Set(next.scrivener.entries.map(entry=>entry.name)),added=selection.files.filter(file=>!known.has(file.name));
      if(added.length)assignAdded(getProject(),added,{allFiles:selection.files});else if(!automatic)toast(t('scrivener.loaded'));
    },{automatic});
  }
  function dirty(project,session,entry){
    const original=session.files.get(entry.name);
    return session.writing?.has(entry.name)||original&&sourceText(project,entry)!==original.text;
  }
  async function readFile(fileId){return readFiles([fileId]);}
  async function readFiles(fileIds,mayApply=()=>true){
    const project=getProject(),session=sessions.get(project.id),revision=project.revision;
    if(!session)return;
    const ids=new Set(fileIds),entries=project.scrivener.entries.filter(entry=>ids.has(entry.fileId)&&!dirty(project,session,entry));
    if(!entries.length)return;
    const baselines=new Map(entries.map(entry=>[entry.name,session.files.get(entry.name)]));
    const selection=await folder.read(session.id,entries.map(entry=>entry.name));ensure(project);
    if(project.revision!==revision||!mayApply())return;
    const files=new Map(selection.files.map(file=>[file.name,file]));
    let textChanged=false,permissionsChanged=false;
    for(const entry of entries){
      // An edit or a save may have started while the read was in flight.
      const baseline=baselines.get(entry.name);
      if(dirty(project,session,entry)||session.files.get(entry.name)!==baseline)continue;
      const file=files.get(entry.name);
      if(file){
        if(file.hash!==baseline?.hash){
          const previous=project.files[entry.fileId]?.text;
          const wasEditable=!!baseline&&!baseline.ignoredObjects,isEditable=!file.ignoredObjects;
          applyFile(project,entry,file);
          textChanged ||= project.files[entry.fileId]?.text!==previous;
          permissionsChanged ||= entry.role!=='other'&&wasEditable!==isEditable;
          sourceVersion++;
          scheduleLocalSave();
        }
        session.files.set(entry.name,file);
      }else{
        session.files.delete(entry.name);updateSourceText(project,entry,'');sourceVersion++;scheduleLocalSave();
        throw new Error(t('scrivener.missing'));
      }
    }
    return {textChanged,permissionsChanged};
  }
  async function readEntity(nodeId){
    const project=getProject(),session=sessions.get(project.id),entry=project.scrivener?.entries.find(item=>item.nodeId===nodeId);
    if(!entry)return;
    if(!session)throw new Error(t('scrivener.chooseAgain'));
    if(dirty(project,session,entry))return;
    const baseline=session.files.get(entry.name);
    const selection=await folder.read(session.id,[entry.name]);ensure(project);if(dirty(project,session,entry)||session.files.get(entry.name)!==baseline)return;const file=selection.files.find(file=>file.name===entry.name);
    if(!file){session.files.delete(entry.name);throw new Error(t('scrivener.missing'));}
    if(file.hash!==baseline?.hash){applyFile(project,entry,file);sourceVersion++;scheduleLocalSave();}
    session.files.set(entry.name,file);
  }
  async function bindNewTexts(project,session){
    const entries=project.scrivener.entries,candidates=[];
    const fileIds=new Set(entries.map(entry=>entry.fileId)),nodeIds=new Set(entries.map(entry=>entry.nodeId));
    for(const file of Object.values(project.files))if(!fileIds.has(file.id)){
      const node=project.nodes.find(item=>item.fileId===file.id);candidates.push({nodeId:node?.id||file.id,fileId:file.id,role:node?.type||'scene',title:file.title,directory:'Draft'});
    }
    for(const [key,role,titleKey] of [['characters','character','name'],['places','place','name'],['whiteboard','note','title'],['researchFolders',null,'title']])for(const item of project[key]||[]){
      if(key==='whiteboard'&&item.kind!=='note'||nodeIds.has(item.id))continue;
      candidates.push({nodeId:item.id,fileId:null,role:role||(item.kind==='characters'?'characterFolder':'placeFolder'),title:item[titleKey],directory:'Notes'});
    }
    if(entries.length+candidates.length>2000)throw new Error(t('scrivener.limits'));
    for(const candidate of candidates){
      const name=`${candidate.directory}/${uid()} ${safeName(candidate.title)}.txt`;
      await folder.create(session.id,name);ensure(project);
      entries.push({name,nodeId:candidate.nodeId,fileId:candidate.fileId,role:candidate.role,format:'txt'});
      sourceVersion++;
    }
    if(candidates.length){const selection=await folder.read(session.id,entries.filter(entry=>!session.files.has(entry.name)).map(entry=>entry.name));for(const file of selection.files)if(!session.files.has(file.name)&&entries.some(entry=>entry.name===file.name))session.files.set(file.name,file);}
  }
  async function save({automatic=false}={}){
    const project=getProject();if(!project.scrivener?.entries.length){if(!automatic)await openFolder();return;}
    return run(async progress=>{
      const session=sessions.get(project.id),revision=project.revision;if(!session)throw new Error(t('scrivener.chooseAgain'));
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
      session.savedProject=project;session.savedRevision=revision;
      if(!automatic)toast(t('scrivener.savedLocal'));
    },{automatic,background:true});
  }
  async function mapFiles(){
    // Save pending edits before a file can become read-only through a role change.
    await save({automatic:true});
    return run(async()=>{const project=getProject(),session=sessions.get(project.id);if(!session)throw new Error(t('scrivener.chooseAgain'));const selection=await folder.read(session.id);ensure(project);if(selection.files.length)assignAdded(project,selection.files,{remap:true});else toast(t('scrivener.noFilesToMap'));});
  }
  async function idle(){while(busy)await new Promise(resolve=>setTimeout(resolve,20));}
  return {get busy(){return busy;},get blocking(){return busy&&!backgroundWork;},get ready(){return sessions.has(getProject().id);},get sourceVersion(){return sourceVersion;},get needsSave(){return needsSave();},idle,canEdit,persistMetadata,readFile,readFiles,readEntity,save,sync,openFolder,actions:{'scrivener-menu':menu,'scrivener-import':openFolder,'scrivener-import-local':openFolder,'scrivener-rebind':openFolder,'scrivener-sync':()=>sync(),'scrivener-save':()=>save(),'scrivener-map':mapFiles}};
}
