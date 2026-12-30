import {t,getLanguage,setLanguage,locale,applyTranslations,retranslate,DEFAULT_LANGUAGE} from './i18n.js';
import {uid,clone,escapeHTML as esc,GROUPS,NODE_TYPES,newProject,uniqueFilename,descendants,validateProject,projectEntries,fromEntries,safeName} from './model.js';
import {WritingEditor} from './editor.js';
import {getState,putState,backup,listBackups} from './storage.js';
import {createZip,readZip,download} from './archive.js';
import {createFocusMode} from './focus.js';
import {NotesPanel,rebaseNotes} from './notes.js';
import {createWhiteboard} from './whiteboard.js';
import {isNative,nativePlatform,nativeRequest} from './native.js';
import {createScrivener} from './scrivener-ui.js';
import {createWritingStats,localDay,untilMidnight} from './writing-stats.js';
import {createOperationProgress} from './operation-progress.js';
import {structureNodes,childrenByParent,manuscriptFiles} from './manuscript.js';

const $=selector=>document.querySelector(selector);
const operationProgress=createOperationProgress([$('#operation-progress'),$('#dialog-operation-progress')]);
let project,settings={font:'serif',size:20,zoom:100,highlights:true,highContrast:false,sidebarWidth:null,language:DEFAULT_LANGUAGE,notesOpen:false,notesWidth:300},ui={closed:new Set(['files']),collapsed:new Set(),query:''};
let sourceSaveTimer,saveTimer,toastTimer,writeQueue=Promise.resolve(),persistedRevision=-1,persistedId='',saveFailed=false,locked=false,installPrompt;
let lastSnapshot=null,flushTask=null;
let resumeTask=null,resumeGeneration=0,appSuspended=false,resumeAfterComposition=false;
let lastDocumentText='',noteSelection=null,pastePending=false,midnightTimer;
const writingStats=createWritingStats();
let composing=false;
let sidebar,wholeManuscript=false,fileSaveQueue=Promise.resolve(),navigationQueue=Promise.resolve(),fileSavePending=false;
const editor=new WritingEditor($('#editor'),text=>{
  if(!project||locked||!scrivener.canEdit(project.activeFile))return;
  const file=project.files[project.activeFile];
  if(!file||file.text===text)return;
  const next=editor.documentText(),hasAnchors=project.notes.some(note=>note.fileId===file.id&&note.anchor);
  if(hasAnchors)rebaseNotes(project.notes,file.id,lastDocumentText,next);
  lastDocumentText=next;noteSelection=null;
  writingStats.recordEdit(project,file.id,file.text,text);file.text=text;change(false);
  if(hasAnchors)notesPanel.render();
});
const notesPanel=new NotesPanel({app:$('#app'),workspace:$('.workspace'),panel:$('#notes-panel'),list:$('#notes-list'),separator:$('#notes-resizer'),toggle:$('#notes-toggle'),getProject:()=>project,getSettings:()=>settings,savePreferences:()=>saveSettings(),isLocked:()=>locked,report});
const focusMode=createFocusMode({app:$('#app'),editor:editor.element,button:$('#focus-button'),chrome:$('#editor-chrome'),edge:$('#focus-reveal'),notify:toast});
applyTranslations();
const kindLabel=value=>t(({'Powieść':'kind.novel','Opowiadanie':'kind.story','Zbiór opowiadań':'kind.collection'})[value]||value);
const time=()=>new Date().toLocaleTimeString(locale(),{hour:'2-digit',minute:'2-digit'});
const options=(values,selected)=>Object.entries(values).map(([value,label])=>`<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(t(label))}</option>`).join('');
const field=(label,control,hint='')=>`<label class="field">${label}${control}${hint?`<small>${hint}</small>`:''}</label>`;
const input=(name,value='',extra='')=>`<input name="${name}" value="${esc(value)}" ${extra}>`;
const empty=text=>`<p class="empty-hint">${text}</p>`;
const whiteboard=createWhiteboard({getProject:()=>project,readSource:id=>scrivener.readEntity(id),change:()=>{ui.closed.delete('whiteboard');change();},persist,backup,showDialog,formShell,field,input,confirmDialog,toast,report});
const scrivener=createScrivener({getProject:()=>project,persist,replaceProject,change,scheduleLocalSave,renderAll,showDialog,formShell,field,input,toast,operationProgress});

function toast(message){$('#toast').textContent=message;$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,4500);}
function notice(message='',error=false){$('#notice').textContent=message;$('#notice').classList.toggle('error',error);$('#notice').hidden=!message;}
function report(error){console.error(error);notice(error.message||t('error.generic'),true);const target=$('#form-error');if(target)target.textContent=error.message;}
window.addEventListener('native-error',event=>report(event.detail));
function recoverJournal(){try{localStorage.setItem('atrament-recovery',JSON.stringify(project));}catch{ /* IndexedDB remains the primary store; quota errors are reported by persist(). */ }}
function scheduleSourceSave(){clearTimeout(sourceSaveTimer);sourceSaveTimer=setTimeout(()=>{if(scrivener.busy){scheduleSourceSave();return;}if(scrivener.ready)scrivener.save({automatic:true}).catch(report);},800);}
function change(render=true){scheduleSourceSave();project.revision++;project.updatedAt=new Date().toISOString();$('#save-status').textContent=t('status.saving');scheduleLocalSave();if(render)renderSidebar();renderCounts();renderSync();}
// Navigation and disk refreshes can change the portable snapshot without a user edit.
function matchesSnapshot(){
  return lastSnapshot&&lastSnapshot.project===project&&lastSnapshot.revision===project.revision
    &&lastSnapshot.activeFile===project.activeFile&&lastSnapshot.sourceVersion===scrivener.sourceVersion;
}
async function persist(){
  clearTimeout(saveTimer);
  // Share the last queued write, including its result. A failure invalidates its stamp.
  if(matchesSnapshot())return writeQueue;
  const snapshot=clone(project);
  const stamp={project,revision:snapshot.revision,activeFile:snapshot.activeFile,sourceVersion:scrivener.sourceVersion};
  lastSnapshot=stamp;
  writeQueue=writeQueue.catch(()=>{}).then(async()=>{
    try{await putState('project',snapshot);}
    catch{
      if(lastSnapshot===stamp)lastSnapshot=null;
      saveFailed=true;recoverJournal();$('#save-status').textContent=t('status.failed');throw new Error(t('storage.failed'));
    }
    persistedRevision=snapshot.revision;persistedId=snapshot.id;
    try{await scrivener.persistMetadata(snapshot);}
    catch(error){
      if(lastSnapshot===stamp)lastSnapshot=null;
      saveFailed=true;notice(t('folder.failed',{message:error.message}),true);$('#save-status').textContent=t('status.failed');
      return error;
    }
    saveFailed=false;stamp.saved=true;
    if(lastSnapshot===stamp&&matchesSnapshot()){$('#save-status').textContent=t('status.saved',{time:time()});try{localStorage.removeItem('atrament-recovery');}catch{}}
    return null;
  });
  return writeQueue;
}
// Android can request a pause and a close before the same write finishes.
window.atramentFlush=()=>flushTask??=flush().finally(()=>{flushTask=null;});
async function flush(){
  clearTimeout(sourceSaveTimer);clearTimeout(saveTimer);
  await fileSaveQueue.catch(()=>{});await scrivener.idle();
  if(!project||locked)return;
  // Input can continue while a source write is in flight.
  do{
    if(scrivener.needsSave)await scrivener.save({automatic:true});
    const error=await persist();if(error)throw error;
  }while(scrivener.needsSave||!matchesSnapshot());
}
function saveOnFileChange(){
  clearTimeout(sourceSaveTimer);
  if(!scrivener.needsSave)return Promise.resolve();
  // Coalesce rapid navigation. Read the latest model when the queued save starts.
  if(fileSavePending)return fileSaveQueue;
  fileSavePending=true;
  const source=project;
  const operation=fileSaveQueue.catch(()=>{}).then(async()=>{
    await scrivener.idle();fileSavePending=false;if(project!==source)throw new Error(t('scrivener.stale'));
    if(scrivener.ready)await scrivener.save({automatic:true});else{const error=await persist();if(error)throw error;}
  });
  fileSaveQueue=operation;return operation;
}
function activateManuscriptFile(id){
  if(!wholeManuscript||project.activeFile===id)return;
  saveOnFileChange().catch(report);
  project.activeFile=id;lastDocumentText=editor.documentText();noteSelection=null;
  renderDocument({loadText:false,navigating:true});scheduleLocalSave();
}
function navigate(action){const operation=navigationQueue.catch(()=>{}).then(action);navigationQueue=operation;return operation;}
async function editManuscript(){return navigate(async()=>{
  saveOnFileChange().catch(report);
  if(!wholeManuscript){
    const files=sidebar.manuscript;if(!files.length)return;
    if(!files.some(file=>file.id===project.activeFile))project.activeFile=files[0].id;
  }
  wholeManuscript=!wholeManuscript;renderDocument({navigating:true});
  $('#app').classList.remove('sidebar-open');
  if(wholeManuscript)editor.focusDocument(project.activeFile);else editor.element.focus({preventScroll:true});
  if(wholeManuscript)refreshOpenFiles(sidebar.manuscript.map(file=>file.id));
  scheduleLocalSave();
});}
function scheduleLocalSave(){clearTimeout(saveTimer);saveTimer=setTimeout(()=>persist().catch(report),300);}
function refreshOpenFiles(ids,{resumed=false}={}){
  const source=project,active=project.activeFile,whole=wholeManuscript,revision=project.revision,generation=resumeGeneration;
  const sameWorkspace=()=>project===source&&wholeManuscript===whole&&project.revision===revision;
  const mayApply=()=>{
    if(!sameWorkspace())return false;
    if(resumed&&(composing||editor.composing)){resumeAfterComposition=true;return false;}
    return !resumed||(!appSuspended&&!document.hidden&&resumeGeneration===generation);
  };
  return scrivener.readFiles(ids,mayApply).then(result=>{
    if(!result||!sameWorkspace())return;
    if(result.textChanged&&(whole||project.activeFile===active))renderDocument();
    else if(result.permissionsChanged&&(whole||project.activeFile===active))renderDocument({loadText:false});
  }).catch(error=>{if(mayApply()&&(whole||project.activeFile===active))renderDocument();report(error);});
}
window.atramentSuspend=()=>{if(!appSuspended){appSuspended=true;resumeGeneration++;}};
function canResumeFiles(){return project&&!locked&&!appSuspended&&!document.hidden&&$('#app').getAttribute('aria-busy')==='false'&&scrivener.ready;}
window.atramentResume=()=>{
  refreshWritingDay();appSuspended=false;
  if(resumeTask)return resumeTask;
  // Initial loading already reads the project. A lifecycle signal can arrive before it is ready.
  if(!canResumeFiles())return Promise.resolve();
  resumeTask=refreshResumedFiles(project).catch(report).finally(()=>{resumeTask=null;});
  return resumeTask;
};
async function refreshResumedFiles(source){
  let generation;
  do{
    generation=resumeGeneration;
    // Activity resume, window focus and visibility often describe the same return.
    await new Promise(resolve=>setTimeout(resolve,50));
    let pause,files,writes,navigation;
    do{
      [pause,files,writes,navigation]=[flushTask,fileSaveQueue,writeQueue,navigationQueue];
      await Promise.all([pause,files,writes,navigation].map(task=>task?.catch(()=>{})));
      await scrivener.idle();
    }while((flushTask&&flushTask!==pause)||fileSaveQueue!==files||writeQueue!==writes||navigationQueue!==navigation);
    if(project!==source||!canResumeFiles())return;
    if(composing||editor.composing){resumeAfterComposition=true;return;}
    const ids=wholeManuscript?sidebar.manuscript.map(file=>file.id):[project.activeFile];
    await refreshOpenFiles(ids,{resumed:true});
    // A second trip to another app while the read was pending needs a new read.
  }while(generation!==resumeGeneration&&!appSuspended&&!document.hidden);
}
window.atramentCloseLabels=()=>({question:t('native.confirmClose'),cancel:t('cancel'),save:t('native.saveAndClose'),saveFailed:t('native.saveFailed')});
async function saveSettings(){await putState('settings',settings);applySettings();renderSync();}
function applyProjectLanguage(){
  setLanguage(project.settings?.language??settings.language);settings.language=getLanguage();
  project.settings={...project.settings,language:settings.language};
  applyTranslations();$('#notice').textContent=retranslate($('#notice').textContent);$('#toast').textContent=retranslate($('#toast').textContent);
}
function applyContrast(){
  const enabled=!!settings.highContrast,button=$('#contrast-toggle');
  document.documentElement.classList.toggle('high-contrast',enabled);
  button.setAttribute('aria-pressed',String(enabled));
  button.title=t(enabled?'contrast.disable':'contrast.enable');button.setAttribute('aria-label',button.title);
}
function applySettings(){applyContrast();applyTextZoom();operationProgress.refresh();editor.element.style.fontFamily={serif:'Georgia, "Times New Roman", serif',sans:'Arial, "Segoe UI", sans-serif',mono:'Consolas, monospace'}[settings.font]||'Georgia,serif';editor.setEntities(project.characters,project.places,settings.highlights);$('#highlight-toggle').setAttribute('aria-pressed',String(settings.highlights));$('#highlight-toggle').title=t(settings.highlights?'highlights.disable':'highlights.enable');$('#highlight-state').textContent=settings.highlights?t('highlights.on'):t('highlights.off');applySidebarWidth();focusMode.updateLabels();updateDocumentControls();}
function updateDocumentControls(){
  notesPanel.render();
  $('#note-add-button').disabled=!project.files[project.activeFile];
  $('#paste-button').disabled=pastePending||!project.files[project.activeFile]||!scrivener.canEdit(project.activeFile);
}


function applyTextZoom(){
  settings.zoom=Number.isFinite(settings.zoom)?Math.max(50,Math.min(250,Math.round(settings.zoom/10)*10)):100;
  document.documentElement.style.setProperty('--editor-size',`${Number((settings.size*settings.zoom/100).toFixed(2))}px`);
  $('#zoom-label').textContent=`${settings.zoom}%`;$('#zoom-label').setAttribute('aria-label',t('zoom.current',{percent:settings.zoom}));
  $('#zoom-out').disabled=settings.zoom<=50;$('#zoom-in').disabled=settings.zoom>=250;
}
async function setTextZoom(value){settings.zoom=value;applyTextZoom();await putState('settings',settings);}
async function pasteAtCursor(){
  if(!project.files[project.activeFile]||!scrivener.canEdit(project.activeFile)||pastePending)return;
  if(!isNative&&(!window.isSecureContext||!navigator.clipboard?.readText)){toast(t('clipboard.pasteHint'));return;}
  const source=project,fileId=project.activeFile,range=editor.captureRange(),button=$('#paste-button');
  pastePending=true;button.disabled=true;
  try{
    const text=isNative?await nativeRequest('clipboardRead'):await navigator.clipboard.readText();
    if(project!==source||project.activeFile!==fileId){toast(t('clipboard.sceneChanged'));return;}
    if(!text){toast(t('clipboard.empty'));return;}
    if(!editor.insertPlainText(text,range))toast(t('clipboard.pasteHint'));
  }catch{toast(t('clipboard.pasteHint'));}
  finally{pastePending=false;button.disabled=!project.files[project.activeFile]||!scrivener.canEdit(project.activeFile);}
}

function sidebarLimits(){const width=$('#app').clientWidth;return {min:260,max:Math.max(260,Math.min(Math.round(width*.65),width-380))};}
function applySidebarWidth(){
  const {min,max}=sidebarLimits(),preferred=Number.isFinite(settings.sidebarWidth)?settings.sidebarWidth:$('#app').clientWidth/3;
  const width=Math.round(Math.max(min,Math.min(max,preferred)));
  $('#app').style.setProperty('--sidebar-width',`${width}px`);
  const separator=$('#sidebar-resizer');separator.setAttribute('aria-valuemin',min);separator.setAttribute('aria-valuemax',max);separator.setAttribute('aria-valuenow',width);separator.setAttribute('aria-valuetext',t('sidebar.pixels',{count:width}));
}
function resizeSidebar(width){const {min,max}=sidebarLimits();settings.sidebarWidth=Math.round(Math.max(min,Math.min(max,width)));applySidebarWidth();}
const separator=$('#sidebar-resizer');let panelDrag=null;
separator.addEventListener('pointerdown',event=>{
  if(locked || event.button!==0 || !matchMedia('(min-width:761px)').matches || $('#app').classList.contains('focus-mode'))return;
  event.preventDefault();panelDrag={pointerId:event.pointerId,startX:event.clientX,startWidth:$('#sidebar').getBoundingClientRect().width};separator.setPointerCapture(event.pointerId);$('#app').classList.add('sidebar-resizing');
});
separator.addEventListener('pointermove',event=>{if(panelDrag?.pointerId===event.pointerId)resizeSidebar(panelDrag.startWidth+event.clientX-panelDrag.startX);});
function finishPanelDrag(event){
  if(panelDrag?.pointerId!==event.pointerId)return;
  panelDrag=null;$('#app').classList.remove('sidebar-resizing');if(separator.hasPointerCapture(event.pointerId))separator.releasePointerCapture(event.pointerId);saveSettings().catch(report);
}
for(const name of ['pointerup','pointercancel','lostpointercapture'])separator.addEventListener(name,finishPanelDrag);
separator.addEventListener('keydown',event=>{
  if(locked || !['ArrowLeft','ArrowRight','Home','End','Enter'].includes(event.key))return;
  event.preventDefault();const {min,max}=sidebarLimits(),step=event.shiftKey?48:16;
  if(event.key==='Enter'){settings.sidebarWidth=null;applySidebarWidth();}
  else resizeSidebar(event.key==='Home'?min:event.key==='End'?max:Number(separator.getAttribute('aria-valuenow'))+(event.key==='ArrowLeft'?-step:step));
  saveSettings().catch(report);
});
separator.addEventListener('dblclick',()=>{if(!locked){settings.sidebarWidth=null;applySidebarWidth();saveSettings().catch(report);}});
window.addEventListener('resize',applySidebarWidth);

function section(key,title,count,body,add=true){return `<section class="section ${ui.closed.has(key)&&!ui.query?'closed':''}"><div class="section-heading"><button class="section-toggle" data-action="section" data-key="${key}" aria-expanded="${!ui.closed.has(key)||!!ui.query}"><span class="caret">⌄</span>${title}<span class="section-count">${count}</span></button>${add?`<button class="icon-button" data-action="add-${key}" aria-label="${esc(t('section.add',{title}))}" title="${esc(t('section.add',{title}))}">+</button>`:''}</div><div class="section-body">${body}</div></section>`;}
function researchGroups(kind,items,row,showEmpty=true){
  const folders=(project.researchFolders||[]).filter(folder=>folder.kind===kind);
  function group(parent,depth=0){
    if(depth>100)return '';
    return items.filter(item=>(item.folderId||null)===parent).map(row).join('')+folders.filter(folder=>folder.parent===parent).map(folder=>{const content=group(folder.id,depth+1);return content||showEmpty?`<details class="research-folder" open><summary><button class="quiet-button" data-action="research-folder" data-id="${folder.id}">${esc(folder.title)}</button></summary>${content}</details>`:'';}).join('');
  }
  return group(null);
}
async function researchFolderDialog(id){
  await scrivener.readEntity(id);
  const source=project,folder=project.researchFolders?.find(item=>item.id===id);if(!folder)return;
  showDialog(t('scrivener.groupTitle'),formShell(field(t('title'),input('title',folder.title,'required maxlength="150"'))+field(t('entity.description'),`<textarea name="description" rows="8">${esc(folder.description)}</textarea>`)),async data=>{
    if(project!==source)throw new Error(t('scrivener.stale'));
    const title=data.get('title').trim();if(!title)throw new Error(t('title.required'));
    folder.title=title;folder.description=data.get('description');change();await persist();$('#dialog').close();
  });
}
// Keep the actual row buttons mounted when only the active file changes. A file can
// appear in both the tree and Files, or under several nodes in a custom hierarchy.
function updateActiveRows(){
  if(sidebar.active===project.activeFile)return;
  for(const id of [sidebar.active,project.activeFile]){
    const active=id===project.activeFile;
    for(const button of sidebar.rows.get(id)||[]){
      button.parentElement.classList.toggle('active',active);
      if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
    }
  }
  sidebar.active=project.activeFile;
}
function renderSidebar(){
  $('#project-name').textContent=project.title;$('#project-subtitle').textContent=kindLabel(project.kind);
  const query=ui.query.toLocaleLowerCase('pl');const matches=text=>text.toLocaleLowerCase('pl').includes(query);
  const otherEntries=(project.scrivener?.entries||[]).filter(entry=>entry.role==='other');
  const otherFiles=new Set(otherEntries.map(entry=>entry.fileId));
  const structure=structureNodes(project),childrenById=childrenByParent(structure);
  const nodes=new Map(),byFile=new Map(),sceneNumbers=new Map(),noteCounts=new Map();
  for(const node of project.nodes){
    nodes.set(node.id,node);
    if(node.fileId&&!byFile.has(node.fileId))byFile.set(node.fileId,node);
    if(node.type==='scene'&&!otherFiles.has(node.fileId))sceneNumbers.set(node.id,sceneNumbers.size+1);
  }
  for(const note of project.notes)noteCounts.set(note.fileId,(noteCounts.get(note.fileId)||0)+1);
  function noteCounter(fileId){
    const count=noteCounts.get(fileId);
    return count?`<button class="row-note-count" data-action="notes-for-file" data-id="${fileId}" title="${esc(t('notes.title'))}" aria-label="${esc(t('notes.title'))}: ${count}">▤ ${count}</button>`:'';
  }
  const relevant=new Set();
  if(query)for(const n of structure)if(matches(n.title)){let current=n;while(current&&!relevant.has(current.id)){relevant.add(current.id);current=nodes.get(current.parent);}}
  function tree(parent,depth=0){return (childrenById.get(parent)||[]).filter(n=>!query||relevant.has(n.id)).map(node=>{
    const children=childrenById.has(node.id);
    return `<div class="tree-row depth-${Math.min(depth,12)} ${node.type==='root'?'root':''}"><button class="tree-toggle" ${children?`data-action="collapse" data-id="${node.id}" aria-label="${t(ui.collapsed.has(node.id)?'section.expand':'section.collapse')}: ${esc(node.title)}" aria-expanded="${!ui.collapsed.has(node.id)}"`:'disabled aria-hidden="true" tabindex="-1"'}>${children?(ui.collapsed.has(node.id)&&!query?'›':'⌄'):''}</button><span class="tree-icon" aria-hidden="true">${({root:'▤',part:'◫',chapter:'▱',scene:'≡',folder:'▹'})[node.type]}</span><button class="row-label tree-label" data-action="node-open" data-id="${node.id}" title="${esc(node.title)}">${esc(node.title)}</button>${node.fileId?noteCounter(node.fileId):''}<button class="row-more" data-action="node-edit" data-id="${node.id}" aria-label="${esc(t('section.edit',{title:node.title}))}">•••</button></div>${children && (!ui.collapsed.has(node.id)||query)?tree(node.id,depth+1):''}`;
  }).join('');}
  const regularFiles=Object.values(project.files).filter(file=>!otherFiles.has(file.id));
  const fileList=regularFiles.filter(f=>matches(f.name)||matches(f.title));
  const other=otherEntries.filter(entry=>matches(entry.name)||matches(project.files[entry.fileId]?.title||'')).map(entry=>{
    const file=project.files[entry.fileId];if(!file)return '';
    return `<div class="file-row"><span class="tree-icon">▧</span><button class="row-label" data-action="file-open" data-id="${file.id}" title="${esc(entry.name)} · ${esc(t('scrivener.readOnly'))}">${esc(file.title)}</button>${noteCounter(file.id)}</div>`;
  }).join('');
  const files=fileList.map(f=>`<div class="file-row"><span class="tree-icon">▧</span><button class="row-label" data-action="file-open" data-id="${f.id}" title="${esc(f.name)}">${esc(f.name)}</button>${noteCounter(f.id)}<button class="row-more" data-action="file-edit" data-id="${f.id}" aria-label="${esc(t('file.propertiesName',{name:f.name}))}">•••</button></div>`).join('')+
    [['characters','bohaterowie.txt'],['places','miejsca.txt']].filter(([,name])=>matches(name)).map(([kind,name])=>`<div class="file-row"><span class="tree-icon">▧</span><button class="row-label" data-action="registry" data-kind="${kind}">${name}</button></div>`).join('');
  const characterRow=c=>`<div class="entity-row"><span class="entity-avatar">${esc(c.name.split(' ').map(n=>n[0]).slice(0,2).join(''))}</span><button class="row-label" data-action="entity" data-kind="characters" data-id="${c.id}">${esc(c.name)}</button></div>`;
  const characters=Object.entries(GROUPS).map(([group,title])=>{
    const entities=project.characters.filter(c=>c.group===group&&matches([c.name,...c.aliases,c.description].join(' ')));
    return `<div class="group-label">${esc(t(title))} <span>· ${entities.length}</span></div>`+researchGroups('characters',entities,characterRow,group==='secondary')+(entities.length||query?'':empty(t('empty.people')));
  }).join('');
  const placeRow=p=>`<div class="entity-row"><span class="entity-avatar place">⌖</span><button class="row-label" data-action="entity" data-kind="places" data-id="${p.id}">${esc(p.name)}</button></div>`;
  const places=researchGroups('places',project.places.filter(p=>matches([p.name,...p.aliases,p.description].join(' '))),placeRow);
  const content=$('#sidebar-content');
  content.innerHTML=section('tree',t('section.tree'),sceneNumbers.size,tree(null)||empty(t('empty.tree')))+
    section('files',t('section.files'),regularFiles.length+2,(files||empty(t('empty.files')))+`<button class="section-action" data-action="import-text">${t('file.import')}</button>`)+
    section('characters',t('section.characters'),project.characters.length,characters)+section('places',t('section.places'),project.places.length,places||empty(t('empty.places')))+
    section('whiteboard',t('whiteboard.title'),project.whiteboard.length,whiteboard.render(matches))+
    section('other',t('scrivener.other'),otherEntries.length,other||empty(t('empty.files')),false);
  const rows=new Map();
  for(const button of content.querySelectorAll('[data-action="node-open"],[data-action="file-open"]')){
    const {action,id}=button.dataset,fileId=action==='node-open'?nodes.get(id)?.fileId:id;
    if(!fileId)continue;
    if(!rows.has(fileId))rows.set(fileId,[]);
    rows.get(fileId).push(button);
  }
  sidebar={nodes,byFile,sceneNumbers,rows,manuscript:manuscriptFiles(project,childrenById)};
  updateActiveRows();
}
function currentNode(){return sidebar.byFile.get(project.activeFile);}
function renderDocument({loadText=true,navigating=false}={}){
  const files=sidebar.manuscript;
  if(wholeManuscript){if(!files.length)wholeManuscript=false;else if(!files.some(file=>file.id===project.activeFile))project.activeFile=files[0].id;}
  updateActiveRows();
  const file=project.files[project.activeFile],node=currentNode(),parents=[];let parent=node;
  while(parent){parents.unshift(parent);parent=sidebar.nodes.get(parent.parent);}
  $('#breadcrumb').innerHTML=parents.length?parents.filter(n=>n.type!=='root').slice(-2).map(n=>`<span>${esc(n.title)}</span>`).join(` <span aria-hidden="true">/</span> `):`${t('section.files')} / ${t('manuscript')}`;
  $('#breadcrumb').title=$('#breadcrumb').textContent;
  $('#document-title').textContent=wholeManuscript?project.title:file?.title||t('scene.emptyTitle');
  const number=sidebar.sceneNumbers.get(node?.id);
  $('#scene-label').textContent=wholeManuscript?t('manuscript.editAll'):number?t('scene.label',{number:String(number).padStart(2,'0')}):t('scene.manuscript');
  $('#document-meta').textContent=file?`${file.name} · ${scrivener.canEdit(file.id)?t('scene.linked'):t('scrivener.readOnly')}`:t('scrivener.localHint');
  const canEdit=id=>!locked&&scrivener.canEdit(id);
  const editable=!!file&&canEdit(file.id);
  editor.element.contentEditable=String(!wholeManuscript&&editable);
  if(wholeManuscript)editor.element.removeAttribute('aria-readonly');
  else editor.element.setAttribute('aria-readonly',String(!editable));
  if(loadText){
    if(wholeManuscript)editor.loadDocuments(files,project.activeFile,canEdit,activateManuscriptFile);else editor.load(file?.text||'');
    lastDocumentText=editor.documentText();noteSelection=null;
  }else if(wholeManuscript&&!navigating){
    for(const element of editor.documents||[]){
      const editable=canEdit(element.dataset.fileId);
      element.contentEditable=String(editable);
      element.setAttribute('aria-readonly',String(!editable));
    }
  }
  $('#edit-manuscript').setAttribute('aria-pressed',String(wholeManuscript));$('#edit-manuscript').disabled=!scrivener.ready||!files.length;
  if(navigating)updateDocumentControls();else applySettings();
  if(loadText||!navigating)renderCounts();
  document.title=`${wholeManuscript?project.title:file?.title||project.title} — Atrament`;
}
function renderCounts(){const counts=editor.counts();$('#word-count').textContent=`${counts.words.toLocaleString(locale())} ${t('count.words.'+new Intl.PluralRules(getLanguage()).select(counts.words))}`;$('#char-count').textContent=t('count.characters',{count:counts.characters.toLocaleString(locale())});renderWritingStats();}
function renderWritingStats(){
  if(!project)return;
  const stats=project.writingStats,format=value=>value.toLocaleString(locale());
  const daily=format(stats?.days[localDay()]||0),goal=stats?.goal==null?'N':format(stats.goal),total=format(writingStats.total(project));
  $('#writing-daily').textContent=`${daily}/${goal}`;$('#writing-total').textContent=`(${total})`;
  const label=t('writing.progress',{daily,goal:stats?.goal==null?t('writing.noGoal'):goal,total});
  $('#writing-progress').title=label;$('#writing-progress').setAttribute('aria-label',label);
}
function refreshWritingDay(){
  renderWritingStats();clearTimeout(midnightTimer);
  midnightTimer=setTimeout(refreshWritingDay,untilMidnight()+50);
}
function writingGoalDialog(){
  const source=project;
  showDialog(t('writing.goalTitle'),formShell(field(t('writing.goalLabel'),input('goal',source.writingStats?.goal??'','type="number" min="1" max="9007199254740991" step="1" inputmode="numeric"'),t('writing.goalHint'))+`<p class="dialog-description">${t('writing.explanation')}</p>`),async data=>{
    if(project!==source)throw new Error(t('whiteboard.projectChanged'));
    const value=data.get('goal').trim(),goal=value===''?null:Number(value);
    if(goal!==null&&(!Number.isSafeInteger(goal)||goal<1))throw new Error(t('writing.invalidGoal'));
    project.writingStats??={goal:null,days:{}};project.writingStats.goal=goal;change(false);await persist();$('#dialog').close();
  });
}
function renderSync(){
  $('#sync-status').textContent=t('sync.local');$('#sync-status').title=t('sync.local');
  $('#network-badge').textContent=t('scrivener.localFiles');
}
function renderAll(){renderSidebar();renderDocument();renderSync();}
function canContinueTyping(id){
  return nativePlatform==='android'&&!composing&&!editor.composing&&document.activeElement===editor.element
    &&editor.element.isContentEditable&&!!project.files[id]&&scrivener.canEdit(id);
}
// Leave the IME attached to the editor on a touch switch. A composition in
// progress must be allowed to finish normally before the old document unloads.
$('#sidebar-content').addEventListener('pointerdown',event=>{
  if(event.pointerType!=='touch')return;
  const button=event.target.closest('[data-action="node-open"],[data-action="file-open"]');
  if(!button)return;
  const {action,id}=button.dataset;
  if(canContinueTyping(action==='node-open'?sidebar.nodes.get(id)?.fileId:id))event.preventDefault();
});
async function openFile(id){return navigate(()=>{
  if(!project.files[id])return;
  const keepTyping=canContinueTyping(id);
  saveOnFileChange().catch(report);
  wholeManuscript=false;project.activeFile=id;renderDocument({navigating:true});
  $('#app').classList.remove('sidebar-open');
  if(keepTyping){
    editor.element.focus({preventScroll:true});
    getSelection().collapse(editor.element.firstElementChild||editor.element,0);
    $('#document-scroll').scrollTop=0;
  }
  refreshOpenFiles([id]);scheduleLocalSave();
});}

function showDialog(title,body,submit){
  const dialog=$('#dialog');if(dialog.open)dialog.close();dialog.classList.remove('scrivener-dialog');$('#dialog-title').textContent=title;$('#dialog-body').innerHTML=body;dialog.showModal();
  const form=$('#dialog-body form');if(form)form.addEventListener('submit',async event=>{event.preventDefault();const button=form.querySelector('[type=submit]');if(button)button.disabled=true;try{await submit(new FormData(form),form);}catch(error){report(error);}finally{if(button?.isConnected)button.disabled=false;}});
}
function formShell(body,submit=t('save'),extra=''){return `<form class="form-stack">${body}<div id="form-error" class="form-error" role="alert"></div><div class="dialog-actions">${extra}<button type="button" class="secondary-button" data-action="close-dialog">${t('cancel')}</button><button type="submit" class="primary-button">${submit}</button></div></form>`;}
function confirmDialog(title,message,action,label=t('confirm')){showDialog(title,formShell(`<p class="dialog-description">${esc(message)}</p>`,label),async()=>{await action();$('#dialog').close();});}

function noteDialog(id){
  const source=project,fileId=project.activeFile,file=project.files[fileId];if(!file)return;
  const note=project.notes.find(item=>item.id===id);
  let selected=editor.selectedAnchor()||(noteSelection?.fileId===fileId?noteSelection.anchor:null);
  if(selected&&editor.documentText().slice(selected.start,selected.end)!==selected.quote)selected=null;
  const anchor=note?clone(note.anchor):selected?clone(selected):null;
  settings.notesOpen=true;notesPanel.layout();saveSettings().catch(report);
  showDialog(t(note?'notes.edit':'notes.new'),formShell(
    '<p class="dialog-description">'+esc(file.title)+'</p>'+
    (anchor?`<blockquote class="note-anchor-preview">${esc(anchor.quote)}</blockquote>${anchor.orphaned?`<p class="note-orphaned">${t('notes.orphaned')}</p>`:''}<label class="checkbox-field"><input type="checkbox" name="attach" checked>${t('notes.attach')}</label>`:'')+
    field(t('notes.text'),`<textarea name="noteText" rows="6" maxlength="10000" required placeholder="${esc(t('notes.placeholder'))}">${esc(note?.text||'')}</textarea>`),
    t('notes.save')),async data=>{
      if(project!==source||!project.files[fileId])throw new Error(t('notes.sceneChanged'));
      const text=data.get('noteText').trim();if(!text)throw new Error(t('notes.required'));
      const now=new Date().toISOString(),value={id:note?.id||uid(),fileId,text,anchor:anchor&&data.has('attach')?clone(anchor):null,createdAt:note?.createdAt||now,updatedAt:now};
      if(note)Object.assign(note,value);else project.notes.push(value);
      change();notesPanel.render();await persist();$('#dialog').close();toast(t('notes.saved'));noteSelection=null;
    });
}

function entityDialog(kind,id){
  if(!scrivener.ready)return scrivener.openFolder();
  const entity=project[kind].find(e=>e.id===id),isCharacter=kind==='characters';
  showDialog(entity?(isCharacter?t('entity.character'):t('entity.place')):(isCharacter?t('entity.newCharacter'):t('entity.newPlace')),formShell(
    field(isCharacter?t('entity.name'):t('entity.placeName'),input('name',entity?.name||'','required maxlength="150" autocomplete="off"'))+
    (isCharacter?field(t('entity.role'),`<select name="group">${options(GROUPS,entity?.group||'main')}</select>`):'')+
    field(t('entity.aliases'),`<textarea name="aliases" rows="2" placeholder="${t(isCharacter?'entity.aliasCharacterExample':'entity.aliasPlaceExample')}">${esc(entity?.aliases.join(', ')||'')}</textarea>`,t('entity.aliasHint'))+
    field(t('entity.description'),`<textarea name="description" rows="6" placeholder="${t(isCharacter?'entity.characterPrompt':'entity.placePrompt')}">${esc(entity?.description||'')}</textarea>`), t('entity.save'),entity?`<button type="button" class="danger-button" data-action="entity-delete" data-kind="${kind}" data-id="${entity.id}">${t('remove')}</button>`:''),async data=>{
      const name=data.get('name').trim();if(!name)throw new Error(t('name.required'));
      const values={id:entity?.id||uid(),name,aliases:[...new Set(data.get('aliases').split(/[,\n]/).map(a=>a.trim()).filter(Boolean))],description:data.get('description').trim(),...(isCharacter?{group:data.get('group')}:{})};
      if(entity)Object.assign(entity,values);else project[kind].push(values);change();applySettings();await persist();$('#dialog').close();toast(isCharacter?t('entity.savedCharacter'):t('entity.savedPlace'));
    });
}
function registryDialog(kind){
  const characters=kind==='characters';showDialog(characters?'bohaterowie.txt':'miejsca.txt',`<p class="dialog-description">${t(characters?'registry.characters':'registry.places')}</p>`+project[kind].map(e=>`<div class="entity-preview"><span class="entity-avatar ${characters?'':'place'}">${characters?esc(e.name[0]):'⌖'}</span><button class="row-label" data-action="entity" data-kind="${kind}" data-id="${e.id}"><strong>${esc(e.name)}</strong><p>${esc(e.description.slice(0,130))}</p></button></div>`).join('')+`<div class="dialog-actions"><button class="secondary-button" data-action="registry-download" data-kind="${kind}">${t('download.txt')}</button><button class="primary-button" data-action="entity" data-kind="${kind}">${t(characters?'characters.add':'places.add')}</button></div>`);
}
function nodeDialog(id){
  if(!scrivener.ready)return scrivener.openFolder();
  const target=project.nodes.find(node=>node.id===id);if(target?.fileId&&!scrivener.canEdit(target.fileId))return;
  const node=project.nodes.find(n=>n.id===id);if(node?.type==='root'){projectDialog();return;}
  const excluded=node?descendants(project,node.id):new Set();excluded.add(project.scrivener?.otherFolderId);for(const entry of project.scrivener?.entries||[])if(entry.role==='other')excluded.add(entry.nodeId);
  const parents=Object.fromEntries(project.nodes.filter(n=>!excluded.has(n.id)).map(n=>[n.id,`${n.type==='root'?t('kind.novel'):t(NODE_TYPES[n.type])} · ${n.title}`]));
  const files=Object.fromEntries(Object.values(project.files).map(f=>[f.id,f.name]));
  showDialog(node?t('node.edit'):t('node.new'),formShell(field(t('title'),input('title',node?.title||'','required maxlength="150"'))+
    `<div class="form-row">${field(t('node.type'),`<select name="type">${options(NODE_TYPES,node?.type||'scene')}</select>`)}${field(t('node.parent'),`<select name="parent">${options(parents,node?.parent||currentNode()?.parent||project.nodes[0].id)}</select>`)}</div>`+
    field(t('node.file'),`<select name="fileId"><option value="">${node?t('node.noFile'):t('node.createFile')}</option>${options(files,node?.fileId)}</select>`,t('node.fileHint'))+
    (node?field(t('node.position'),`<select name="position">${project.nodes.filter(n=>n.parent===node.parent).map((n,i)=>`<option value="${i}" ${n.id===node.id?'selected':''}>${i+1}</option>`).join('')}</select>`):''),t('node.save'),node?`<button type="button" class="danger-button" data-action="node-delete" data-id="${node.id}">${t('node.delete')}</button>`:''),async data=>{
    const title=data.get('title').trim();if(!title)throw new Error(t('title.required'));
    const values={id:node?.id||uid(),title,type:data.get('type'),parent:data.get('parent')};const fileId=data.get('fileId');
    if(fileId)values.fileId=fileId;
    else if(!node && values.type==='scene'){const id=uid();project.files[id]={id,name:uniqueFilename(project,title),title,text:''};values.fileId=id;}
    if(node){project.nodes=project.nodes.filter(n=>n.id!==node.id);const siblings=project.nodes.filter(n=>n.parent===values.parent);const position=Math.min(Number(data.get('position')),siblings.length),before=siblings[position];const index=before?project.nodes.findIndex(n=>n.id===before.id):project.nodes.length;project.nodes.splice(index,0,values);}else project.nodes.push(values);
    ui.collapsed.delete(values.parent);change();if(values.fileId)project.activeFile=values.fileId;renderAll();await persist();$('#dialog').close();
  });
}
function fileDialog(id){
  if(!scrivener.ready)return scrivener.openFolder();
  if(id&&!scrivener.canEdit(id))return;
  const file=project.files[id];showDialog(file?t('file.edit'):t('file.new'),formShell(field(t('title'),input('title',file?.title||'','required maxlength="150"'))+field(t('file.name'),input('name',file?.name||'','maxlength="100" placeholder="notatki.txt"'),t('file.formatHint')),t('file.save'),file?`<button type="button" class="danger-button" data-action="file-delete" data-id="${file.id}">${t('file.delete')}</button>`:''),async data=>{
    const title=data.get('title').trim();if(!title)throw new Error(t('title.required'));
    const name=uniqueFilename(project,data.get('name').trim()||title,file?.id),newId=file?.id||uid();
    project.files[newId]={id:newId,title,name,text:file?.text||''};project.activeFile=newId;change();renderAll();await persist();$('#dialog').close();
  });
}
function projectDialog(){
  if(!scrivener.ready)return scrivener.openFolder();
  showDialog(t('project.dialog'),formShell(field(t('project.title'),input('title',project.title,'required maxlength="200"'))+field(t('project.kind'),`<select name="kind">${options({'Powieść':t('kind.novel'),'Opowiadanie':t('kind.story'),'Zbiór opowiadań':t('kind.collection')},project.kind)}</select>`)+`<div class="settings-buttons"><button type="button" class="secondary-button" data-action="new-project">${t('project.new')}</button><button type="button" class="secondary-button" data-action="import-project">${t('project.import')}</button><button type="button" class="secondary-button" data-action="export">${t('project.export')}</button></div>`,t('project.save')),async data=>{const title=data.get('title').trim();if(!title)throw new Error(t('title.required'));project.title=title;project.kind=data.get('kind');project.nodes.find(n=>n.type==='root').title=title;change();renderAll();await persist();$('#dialog').close();});
}
function settingsDialog(){
  showDialog(t('settings.title'),`<section class="settings-section"><h3>${t('settings.appearance')}</h3>${field(t('settings.language'),`<select id="setting-language">${options({pl:'Polski',en:'English',de:'Deutsch',fr:'Français',es:'Español'},settings.language)}</select>`)}<div class="form-row">${field(t('settings.font'),`<select id="setting-font">${options({serif:t('settings.fontSerif'),sans:t('settings.fontSans'),mono:t('settings.fontMono')},settings.font)}</select>`)}${field(t('settings.size'),`<select id="setting-size">${options(Object.fromEntries(Array.from({length:13},(_,i)=>{const size=8+i*2;return [size,`${size} px`];})),String(settings.size))}</select>`)}</div><label class="checkbox-field"><input type="checkbox" id="setting-highlights" ${settings.highlights?'checked':''}>${t('highlights.setting')}</label></section>
  <section class="settings-section"><h3>${t('settings.backup')}</h3><p>${t('settings.backupHint')}</p><div class="settings-buttons"><button class="secondary-button" data-action="backups">${t('settings.history')}</button></div></section><div id="form-error" class="form-error" role="alert"></div>`);
  $('#setting-language').onchange=async event=>{
    project.settings={...project.settings,language:event.target.value};applyProjectLanguage();
    const bound=!!project.scrivener?.entries.length;if(bound)change(false);
    renderSidebar();renderDocument({loadText:false});renderSync();
    $('#save-status').textContent=t(persistedRevision===project.revision?'status.saved':'status.saving',{time:time()});
    try{await saveSettings();if(bound){const error=await persist();if(error)throw error;}settingsDialog();$('#setting-language').focus();}catch(error){report(error);}
  };
  $('#setting-font').onchange=async event=>{settings.font=event.target.value;try{await saveSettings();}catch(e){report(e);}};
  $('#setting-size').onchange=async event=>{settings.size=Number(event.target.value);try{await saveSettings();}catch(e){report(e);}};
  $('#setting-highlights').onchange=async event=>{settings.highlights=event.target.checked;try{await saveSettings();}catch(e){report(e);}};
}
async function replaceProject(next,{background=false,activate}={}){
  const previous=project,revision=project.revision;
  if(scrivener.ready){const error=await persist();if(error)throw error;}
  if(previous.scrivener?.entries.length)await backup(clone(previous));
  if(project!==previous||project.revision!==revision||background&&($('#dialog').open||composing))throw new Error(t('project.changedDuringDownload'));
  if(next.id!==project.id)wholeManuscript=false;
  project=next;activate?.();applyProjectLanguage();persistedId='';persistedRevision=-1;ui.collapsed.clear();renderAll();
  const error=await persist();
  if(!background)$('#dialog').close();
  if(error)throw error;
  notice();
}
async function exportProject(){const entries=projectEntries(project);download(createZip(entries),`${safeName(project.title)}.zip`);toast(t('project.exported'));}
async function saveCurrent(){clearTimeout(sourceSaveTimer);await fileSaveQueue.catch(()=>{});await scrivener.idle();return scrivener.save();}
async function backupsDialog(){const backups=await listBackups();showDialog(t('history.title'),`<p class="dialog-description">${t('history.hint')}</p>${backups.map(b=>`<div class="backup-row"><span>${esc(b.title)}<br><small>${new Date(b.date).toLocaleString(locale())}</small></span><button class="secondary-button" data-action="backup-download" data-id="${esc(b.id)}">ZIP</button><button class="secondary-button" data-action="backup-restore" data-id="${esc(b.id)}" ${b.project?.id===project.id&&scrivener.ready?'':'disabled'}>${t('history.restore')}</button></div>`).join('')||empty(t('history.empty'))}`);}

const actions={
  'writing-goal':()=>writingGoalDialog(),
  'edit-manuscript':()=>editManuscript(),
  ...scrivener.actions,
  ...whiteboard.actions,
  'sidebar':async()=>{if($('#app').classList.contains('focus-mode'))await focusMode.exit();$('#app').classList.toggle('sidebar-open');},
  'section':el=>{ui.closed.has(el.dataset.key)?ui.closed.delete(el.dataset.key):ui.closed.add(el.dataset.key);renderSidebar();},
  'collapse':el=>{ui.collapsed.has(el.dataset.id)?ui.collapsed.delete(el.dataset.id):ui.collapsed.add(el.dataset.id);renderSidebar();},
  'node-open':async el=>{const node=sidebar.nodes.get(el.dataset.id);if(node.fileId)await openFile(node.fileId);else if(project.nodes.some(n=>n.parent===node.id)){ui.collapsed.has(node.id)?ui.collapsed.delete(node.id):ui.collapsed.add(node.id);renderSidebar();}else nodeDialog(node.id);},
  'node-edit':el=>nodeDialog(el.dataset.id),'add-tree':()=>nodeDialog(),'add-files':()=>fileDialog(),
  'node-delete':el=>{const id=el.dataset.id;confirmDialog(t('node.deleteTitle'),t('node.deleteHint'),async()=>{const ids=descendants(project,id);project.nodes=project.nodes.filter(n=>!ids.has(n.id));change();renderAll();await persist();},t('node.delete'));},
  'file-open':el=>openFile(el.dataset.id),'file-edit':el=>fileDialog(el.dataset.id),'file-settings':()=>project.activeFile?fileDialog(project.activeFile):fileDialog(),
  'file-delete':el=>confirmDialog(t('file.deleteTitle'),t('file.deleteHint'),async()=>{await backup(clone(project));const file=project.files[el.dataset.id];if(file)writingStats.recordEdit(project,file.id,file.text,'');delete project.files[el.dataset.id];project.notes=project.notes.filter(note=>note.fileId!==el.dataset.id);for(const node of project.nodes)if(node.fileId===el.dataset.id)delete node.fileId;project.activeFile=Object.keys(project.files)[0]||null;change();renderAll();await persist();},t('file.delete')),
  'entity':async el=>{await scrivener.readEntity(el.dataset.id);entityDialog(el.dataset.kind,el.dataset.id);},'add-characters':()=>entityDialog('characters'),'add-places':()=>entityDialog('places'),
  'entity-delete':el=>confirmDialog(t('entity.deleteTitle'),t('entity.deleteHint'),async()=>{await backup(clone(project));project[el.dataset.kind]=project[el.dataset.kind].filter(e=>e.id!==el.dataset.id);change();applySettings();await persist();},t('remove')),
  'registry':el=>registryDialog(el.dataset.kind),
  'registry-download':el=>download(new Blob([JSON.stringify(project[el.dataset.kind],null,2)],{type:'text/plain;charset=utf-8'}),el.dataset.kind==='characters'?'bohaterowie.txt':'miejsca.txt'),
  'project':()=>projectDialog(),'settings':()=>settingsDialog(),'close-dialog':()=>$('#dialog').close(),
  'new-project':()=>scrivener.openFolder(),
  'export':()=>exportProject(),'import-project':()=>$('#import-project').click(),'import-text':()=>$('#import-text').click(),
  'download':()=>{const file=project.files[project.activeFile];if(file)download(new Blob([file.text],{type:'text/plain;charset=utf-8'}),file.name);},
  'notes-toggle':async()=>{settings.notesOpen=!settings.notesOpen;notesPanel.layout();await saveSettings();},
  'notes-for-file':async el=>{await openFile(el.dataset.id);settings.notesOpen=true;await saveSettings();},
  'note-add':()=>noteDialog(),'note-edit':el=>noteDialog(el.dataset.id),
  'note-delete':el=>confirmDialog(t('notes.deleteTitle'),t('notes.deleteHint'),async()=>{await backup(clone(project));project.notes=project.notes.filter(note=>note.id!==el.dataset.id);change();notesPanel.render();await persist();},t('notes.delete')),
  'note-jump':async el=>{const note=project.notes.find(note=>note.id===el.dataset.id);if(!note?.anchor)return;if(!editor.selectAnchor(note.anchor)){note.anchor.orphaned=true;change(false);notesPanel.render();await persist();toast(t('notes.orphaned'));}},
  'contrast':async()=>{settings.highContrast=!settings.highContrast;applyContrast();await putState('settings',settings);},
  'save':()=>saveCurrent(), 'research-folder':button=>researchFolderDialog(button.dataset.id),'highlights':async()=>{settings.highlights=!settings.highlights;await saveSettings();},
  'focus':async()=>{await focusMode.toggle();editor.root.focus({preventScroll:true});},
  'focus-exit':async()=>{await focusMode.exit();editor.root.focus({preventScroll:true});},
  'copy':()=>clipboard(false),'cut':()=>clipboard(true),'paste':()=>pasteAtCursor(),
  'zoom-in':()=>setTextZoom(settings.zoom+10),'zoom-out':()=>setTextZoom(settings.zoom-10),'zoom-reset':()=>setTextZoom(100),
  'backup-download':async el=>{const entry=(await listBackups()).find(b=>b.id===el.dataset.id);if(entry)download(createZip(projectEntries(entry.project)),safeName(entry.title)+'.zip');},
  'backups':()=>backupsDialog(),'backup-restore':async el=>{const entry=(await listBackups()).find(b=>b.id===el.dataset.id);if(!entry)throw new Error(t('history.notFound'));const next=validateProject(entry.project);if(!next.scrivener?.entries.length||next.id!==project.id||!scrivener.ready)throw new Error(t('scrivener.restoreBound'));await replaceProject(next);toast(t('history.restored'));},
  'install':async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$('#install-button').hidden=true;}else toast(t('install.hint'));}
};
async function clipboard(cut){
  if(cut&&!scrivener.canEdit(project.activeFile))return;
  const selection=getSelection();if(!selection.rangeCount || !editor.element.contains(selection.anchorNode) || !editor.element.contains(selection.focusNode) || selection.isCollapsed||cut&&!editor.selectionInDocument()){toast(t('clipboard.select'));return;}
  if(!document.execCommand(cut?'cut':'copy')){toast(cut?t('clipboard.cutHint'):t('clipboard.copyHint'));return;}
  if(cut)editor.changed();else toast(t('clipboard.copied'));
}
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-action],[data-command]');if(!button || button.disabled || locked)return;
  try{if(scrivener.blocking||scrivener.busy&&['scrivener-import','scrivener-import-local','scrivener-rebind','scrivener-sync','scrivener-map','scrivener-save','backup-restore'].includes(button.dataset.action))await scrivener.idle();if(!scrivener.ready&&!['scrivener-menu','scrivener-import','scrivener-import-local','scrivener-rebind','project','new-project','settings','backups','backup-download','close-dialog','sidebar','contrast','install','focus','focus-exit','zoom-in','zoom-out','zoom-reset','highlights'].includes(button.dataset.action)){await scrivener.openFolder();return;}if(button.dataset.command){if(scrivener.canEdit(project.activeFile))editor.command(button.dataset.command);}else if(actions[button.dataset.action])await actions[button.dataset.action](button);}catch(error){report(error);}
});
$('.toolbar').addEventListener('mousedown',event=>{if(event.target.closest('button'))event.preventDefault();});
$('#notes-panel').addEventListener('mousedown',event=>{if(event.target.closest('[data-action="note-add"]'))event.preventDefault();});
$('#block-format').addEventListener('change',event=>{if(scrivener.canEdit(project.activeFile))editor.command('formatBlock',event.target.value);});
document.addEventListener('selectionchange',()=>{
  editor.activateSelection();
  const selection=getSelection();if(!editor.element.contains(selection.anchorNode))return;editor.captureRange();
  const anchor=editor.selectedAnchor();noteSelection=anchor&&project?{fileId:project.activeFile,anchor}:null;
  $('#note-add-button').title=t(anchor?'notes.addSelection':'notes.add');$('#note-add-button').setAttribute('aria-label',t(anchor?'notes.addSelection':'notes.add'));
  for(const command of ['bold','italic'])$(`#${command}-button`).setAttribute('aria-pressed',String(document.queryCommandState(command)));
  let node=selection.anchorNode?.parentElement;while(node && node!==editor.element){if(/^H[1-3]$|^P$|^DIV$/.test(node.tagName))break;node=node.parentElement;}
  $('#block-format').value=/^H[1-3]$/.test(node?.tagName||'')?node.tagName.toLowerCase():'p';
});
$('#search').addEventListener('input',event=>{ui.query=event.target.value;renderSidebar();});
$('#dialog-close').onclick=()=>$('#dialog').close();
$('#dialog').addEventListener('click',event=>{if(event.target===$('#dialog')){const rect=$('#dialog').getBoundingClientRect();if(event.clientX<rect.left || event.clientX>rect.right || event.clientY<rect.top || event.clientY>rect.bottom)$('#dialog').close();}});
document.addEventListener('keydown',event=>{
  if((event.ctrlKey||event.metaKey)&&!event.altKey&&event.target.closest?.('#editor')&&['+','=','-','_','0'].includes(event.key)){
    event.preventDefault();if(!locked)setTextZoom(event.key==='0'?100:settings.zoom+(['+','='].includes(event.key)?10:-10)).catch(report);return;
  }
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();if(project&&!locked)saveCurrent().catch(report);}
  if(event.key==='/' && !event.ctrlKey&&!event.metaKey&&!$('#dialog').open&&!event.target.closest('input,textarea,select,[contenteditable=true]')){event.preventDefault();$('#app').classList.add('sidebar-open');$('#search').focus();}
  if(event.key==='Escape'){$('#app').classList.remove('sidebar-open');if(!$('#dialog').open)focusMode.exit().catch(report);}
});
$('#import-project').addEventListener('change',async event=>{
  const file=event.target.files[0];event.target.value='';if(!file)return;
  try{const next=fromEntries(await readZip(file));if(!next.scrivener?.entries.length||next.id!==project.id||!scrivener.ready)throw new Error(t('scrivener.restoreBound'));confirmDialog(t('import.confirm'),t('import.hint',{title:next.title}),()=>replaceProject(next),t('import.open'));}catch(error){report(error);}
});
$('#import-text').addEventListener('change',async event=>{
  if(!scrivener.ready){event.target.value='';await scrivener.openFolder();return;}
  const files=[...event.target.files];event.target.value='';if(!files.length)return;
  try{
    const imported=[];
    for(const file of files){if(file.size>10*1024*1024)throw new Error(t('import.largeFile',{name:file.name}));const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());imported.push({file,text});}
    for(const {file,text} of imported){const id=uid(),title=file.name.replace(/\.(txt|md)$/i,'');project.files[id]={id,name:uniqueFilename(project,title),title,text};project.activeFile=id;}
    ui.closed.delete('files');change();renderAll();await persist();toast(t('import.done',{count:files.length}));
  }catch(error){report(error);}
});
window.addEventListener('beforeunload',event=>{if(project&&!locked&&(saveFailed || persistedId!==project.id || persistedRevision!==project.revision)){recoverJournal();event.preventDefault();event.returnValue='';}});
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden){window.atramentResume();return;}
  window.atramentSuspend();
  if(project&&!locked&&!(matchesSnapshot()&&lastSnapshot.saved)){recoverJournal();persist().catch(report);}
});
window.addEventListener('focus',()=>window.atramentResume());
window.addEventListener('blur',()=>window.atramentSuspend());
editor.element.addEventListener('compositionstart',()=>composing=true);
editor.element.addEventListener('compositionend',()=>{composing=false;if(resumeAfterComposition){resumeAfterComposition=false;if(!appSuspended&&!document.hidden)window.atramentResume();}});
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;$('#install-button').hidden=false;});

async function start(){
  try{
    const [saved,preferences]=await Promise.all([getState('project'),getState('settings')]);if(preferences)settings={...settings,...preferences};setLanguage(settings.language);settings.language=getLanguage();applyTranslations();
    // Archive legacy work before replacing the old standalone workspace.
    if(saved&&!saved.scrivener?.entries.length&&!(await listBackups()).some(entry=>entry.project?.id===saved.id&&entry.project?.revision===saved.revision))await backup(clone(saved));
    project=saved?.scrivener?.entries.length?saved:newProject(t('scrivener.openFolder'));
    if(!project.scrivener){project.files={};project.activeFile=null;project.nodes=project.nodes.filter(node=>node.type==='root');}
    project.notes??=[];project.whiteboard??=[];project.researchFolders??=[];project.writingStats??={goal:null,days:{}};
    applyProjectLanguage();
    renderAll();refreshWritingDay();
    if(project.scrivener?.entries.length){try{await scrivener.sync({automatic:true});}catch(error){renderAll();report(new Error(t('scrivener.checkFailed',{message:error.message})));}}
    else scrivener.actions['scrivener-menu']();
    $('#app').setAttribute('aria-busy','false');
    let lastBackup=project.revision;
    setInterval(async()=>{if(project.revision!==lastBackup&&!locked){try{await backup(clone(project));lastBackup=project.revision;}catch(error){report(error);}}},300000);
    if(isNative){$('#install-button').hidden=true;}
    else if('serviceWorker' in navigator && window.isSecureContext){try{const registration=await navigator.serviceWorker.register('/sw.js');watchUpdates(registration);}catch(error){notice(t('offline.failed'),true);}}
    else notice(t('offline.insecure'));
    if(navigator.storage?.persist)navigator.storage.persist().catch(()=>{});
  }catch(error){$('#app').setAttribute('aria-busy','false');notice(t('storage.openFailed')+error.message,true);editor.element.contentEditable='false';}
}
if(navigator.locks){navigator.locks.request('atrament-writer',{ifAvailable:true},async lock=>{if(!lock){locked=true;$('#editor').contentEditable='false';$('#app').setAttribute('aria-busy','false');notice(t('storage.locked'),true);return;}await start();await new Promise(()=>{});}).catch(report);}else{start();}

function watchUpdates(registration){
  const notifyUpdate=()=>{if(registration.waiting&&navigator.serviceWorker.controller)notice(t('update.ready'));};
  notifyUpdate();registration.addEventListener('updatefound',()=>{const worker=registration.installing;if(worker)worker.addEventListener('statechange',()=>{if(worker.state==='installed')notifyUpdate();});});
}
