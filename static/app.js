import {t,getLanguage,setLanguage,locale,applyTranslations,retranslate} from './i18n.js';
import {uid,clone,escapeHTML as esc,GROUPS,NODE_TYPES,newProject,uniqueFilename,descendants,validateProject,projectEntries,fromEntries,safeName} from './model.js';
import {WritingEditor} from './editor.js';
import {getState,putState,backup,listBackups} from './storage.js';
import {createZip,readZip,download} from './archive.js';
import {Drive} from './drive.js';
import {createFocusMode} from './focus.js';
import {NotesPanel,rebaseNotes} from './notes.js';
import {createWhiteboard} from './whiteboard.js';
import {ProjectFolder} from './project-folder.js';
import {isNative,nativePlatform,nativeRequest} from './native.js';
import {createScrivener} from './scrivener-ui.js';
import {createWritingStats,localDay,untilMidnight} from './writing-stats.js';
import {createOperationProgress} from './operation-progress.js';

const $=selector=>document.querySelector(selector),drive=new Drive(),projectFolder=new ProjectFolder();
const operationProgress=createOperationProgress([$('#operation-progress'),$('#dialog-operation-progress')]);
let project,settings={clientId:'',destination:'local',font:'serif',size:20,zoom:100,highlights:true,highContrast:false,sidebarWidth:null,language:'pl',notesOpen:false,notesWidth:300},ui={closed:new Set(['files']),collapsed:new Set(),query:''};
let saveTimer,toastTimer,writeQueue=Promise.resolve(),persistedRevision=-1,persistedId='',saveFailed=false,syncing=false,locked=false,installPrompt;
let lastDocumentText='',noteSelection=null,pastePending=false,midnightTimer;
const writingStats=createWritingStats();
let syncTimer,syncRetryAt=0,syncFailures=0,syncConflict=null,authRequired=false,discoveryShown=false,composing=false;
const editor=new WritingEditor($('#editor'),text=>{if(!project || locked)return;const file=project.files[project.activeFile];if(file && file.text!==text){const next=editor.documentText();rebaseNotes(project.notes,file.id,lastDocumentText,next);lastDocumentText=next;noteSelection=null;writingStats.recordEdit(project,file.id,file.text,text);file.text=text;change(false);notesPanel.render();}});
const notesPanel=new NotesPanel({app:$('#app'),workspace:$('.workspace'),panel:$('#notes-panel'),list:$('#notes-list'),separator:$('#notes-resizer'),toggle:$('#notes-toggle'),getProject:()=>project,getSettings:()=>settings,savePreferences:()=>saveSettings(),isLocked:()=>locked,report});
const focusMode=createFocusMode({app:$('#app'),editor:editor.element,button:$('#focus-button'),chrome:$('#editor-chrome'),edge:$('#focus-reveal'),notify:toast});
applyTranslations();
const kindLabel=value=>t(({'Powieść':'kind.novel','Opowiadanie':'kind.story','Zbiór opowiadań':'kind.collection'})[value]||value);
const time=()=>new Date().toLocaleTimeString(locale(),{hour:'2-digit',minute:'2-digit'});
const options=(values,selected)=>Object.entries(values).map(([value,label])=>`<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(t(label))}</option>`).join('');
const field=(label,control,hint='')=>`<label class="field">${label}${control}${hint?`<small>${hint}</small>`:''}</label>`;
const input=(name,value='',extra='')=>`<input name="${name}" value="${esc(value)}" ${extra}>`;
const empty=text=>`<p class="empty-hint">${text}</p>`;
const whiteboard=createWhiteboard({getProject:()=>project,change:()=>{ui.closed.delete('whiteboard');change();},persist,backup,showDialog,formShell,field,input,confirmDialog,toast,report});
const scrivener=createScrivener({getProject:()=>project,getSettings:()=>settings,saveSettings,drive,isSyncing:()=>syncing,persist,replaceProject,change,renderAll,showDialog,formShell,field,input,toast,operationProgress});

function toast(message){$('#toast').textContent=message;$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,4500);}
function notice(message='',error=false){$('#notice').textContent=message;$('#notice').classList.toggle('error',error);$('#notice').hidden=!message;}
function report(error){console.error(error);notice(error.message||t('error.generic'),true);const target=$('#form-error');if(target)target.textContent=error.message;}
window.addEventListener('native-error',event=>report(event.detail));
function recoverJournal(){try{localStorage.setItem('atrament-recovery',JSON.stringify(project));}catch{ /* IndexedDB remains the primary store; quota errors are reported by persist(). */ }}
function change(render=true){project.revision++;project.updatedAt=new Date().toISOString();$('#save-status').textContent=t('status.saving');clearTimeout(saveTimer);saveTimer=setTimeout(()=>persist().catch(report),300);scheduleSync(5000);if(render)renderSidebar();renderCounts();renderSync();}
async function persist(){
  clearTimeout(saveTimer);
  const snapshot=clone(project);
  const operation=writeQueue.catch(()=>{}).then(async()=>{
    await putState('project',snapshot);
    try{await projectFolder.save(snapshot);return null;}catch(error){return error;}
  });writeQueue=operation;
  try{const folderError=await operation;persistedRevision=snapshot.revision;persistedId=snapshot.id;saveFailed=false;
    if(project.id===snapshot.id && project.revision===snapshot.revision){$('#save-status').textContent=t('status.saved',{time:time()});try{localStorage.removeItem('atrament-recovery');}catch{}}
    if(folderError)notice(t('folder.failed',{message:folderError.message}),true);
    return folderError;
  }catch(error){saveFailed=true;recoverJournal();$('#save-status').textContent=t('status.failed');throw new Error(t('storage.failed'));}
}
window.atramentFlush=()=>project&&!locked?persist():Promise.resolve();
async function saveSettings(){await putState('settings',settings);applySettings();renderSync();}
function applyContrast(){
  const enabled=!!settings.highContrast,button=$('#contrast-toggle');
  document.documentElement.classList.toggle('high-contrast',enabled);
  button.setAttribute('aria-pressed',String(enabled));
  button.title=t(enabled?'contrast.disable':'contrast.enable');button.setAttribute('aria-label',button.title);
}
function applySettings(){applyContrast();applyTextZoom();operationProgress.refresh();editor.element.style.fontFamily={serif:'Georgia, "Times New Roman", serif',sans:'Arial, "Segoe UI", sans-serif',mono:'Consolas, monospace'}[settings.font]||'Georgia,serif';editor.setEntities(project.characters,project.places,settings.highlights);$('#highlight-toggle').setAttribute('aria-pressed',String(settings.highlights));$('#highlight-toggle').title=t(settings.highlights?'highlights.disable':'highlights.enable');$('#highlight-state').textContent=settings.highlights?t('highlights.on'):t('highlights.off');applySidebarWidth();focusMode.updateLabels();notesPanel.render();$('#note-add-button').disabled=!project.files[project.activeFile];$('#paste-button').disabled=pastePending||!project.files[project.activeFile];}


function applyTextZoom(){
  settings.zoom=Number.isFinite(settings.zoom)?Math.max(50,Math.min(250,Math.round(settings.zoom/10)*10)):100;
  document.documentElement.style.setProperty('--editor-size',`${Number((settings.size*settings.zoom/100).toFixed(2))}px`);
  $('#zoom-label').textContent=`${settings.zoom}%`;$('#zoom-label').setAttribute('aria-label',t('zoom.current',{percent:settings.zoom}));
  $('#zoom-out').disabled=settings.zoom<=50;$('#zoom-in').disabled=settings.zoom>=250;
}
async function setTextZoom(value){settings.zoom=value;applyTextZoom();await putState('settings',settings);}
async function pasteAtCursor(){
  if(!project.files[project.activeFile]||pastePending)return;
  if(!isNative&&(!window.isSecureContext||!navigator.clipboard?.readText)){toast(t('clipboard.pasteHint'));return;}
  const source=project,fileId=project.activeFile,range=editor.captureRange(),button=$('#paste-button');
  pastePending=true;button.disabled=true;
  try{
    const text=isNative?await nativeRequest('clipboardRead'):await navigator.clipboard.readText();
    if(project!==source||project.activeFile!==fileId){toast(t('clipboard.sceneChanged'));return;}
    if(!text){toast(t('clipboard.empty'));return;}
    if(!editor.insertPlainText(text,range))toast(t('clipboard.pasteHint'));
  }catch{toast(t('clipboard.pasteHint'));}
  finally{pastePending=false;button.disabled=!project.files[project.activeFile];}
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

function section(key,title,count,body){return `<section class="section ${ui.closed.has(key)&&!ui.query?'closed':''}"><div class="section-heading"><button class="section-toggle" data-action="section" data-key="${key}" aria-expanded="${!ui.closed.has(key)||!!ui.query}"><span class="caret">⌄</span>${title}<span class="section-count">${count}</span></button><button class="icon-button" data-action="add-${key}" aria-label="${esc(t('section.add',{title}))}" title="${esc(t('section.add',{title}))}">+</button></div><div class="section-body">${body}</div></section>`;}
function researchGroups(kind,items,row,showEmpty=true){
  const folders=(project.researchFolders||[]).filter(folder=>folder.kind===kind);
  function group(parent,depth=0){
    if(depth>100)return '';
    return items.filter(item=>(item.folderId||null)===parent).map(row).join('')+folders.filter(folder=>folder.parent===parent).map(folder=>{const content=group(folder.id,depth+1);return content||showEmpty?`<details class="research-folder" open><summary><button class="quiet-button" data-action="research-folder" data-id="${folder.id}">${esc(folder.title)}</button></summary>${content}</details>`:'';}).join('');
  }
  return group(null);
}
function researchFolderDialog(id){
  const source=project,folder=project.researchFolders?.find(item=>item.id===id);if(!folder)return;
  showDialog(t('scrivener.groupTitle'),formShell(field(t('title'),input('title',folder.title,'required maxlength="150"'))+field(t('entity.description'),`<textarea name="description" rows="8">${esc(folder.description)}</textarea>`)),async data=>{
    if(project!==source)throw new Error(t('scrivener.stale'));
    const title=data.get('title').trim();if(!title)throw new Error(t('title.required'));
    folder.title=title;folder.description=data.get('description');change();await persist();$('#dialog').close();
  });
}
function renderSidebar(){
  $('#project-name').textContent=project.title;$('#project-subtitle').textContent=kindLabel(project.kind);
  const query=ui.query.toLocaleLowerCase('pl');const matches=text=>text.toLocaleLowerCase('pl').includes(query);
  const relevant=new Set();
  if(query)for(const n of project.nodes)if(matches(n.title)){let current=n;while(current){relevant.add(current.id);current=project.nodes.find(p=>p.id===current.parent);}}
  function tree(parent,depth=0){return project.nodes.filter(n=>n.parent===parent).filter(n=>!query || relevant.has(n.id)).map(node=>{
    const children=project.nodes.some(n=>n.parent===node.id),active=node.fileId && node.fileId===project.activeFile;
    return `<div class="tree-row depth-${Math.min(depth,12)} ${active?'active':''} ${node.type==='root'?'root':''}"><button class="tree-toggle" ${children?`data-action="collapse" data-id="${node.id}" aria-label="${t(ui.collapsed.has(node.id)?'section.expand':'section.collapse')}: ${esc(node.title)}" aria-expanded="${!ui.collapsed.has(node.id)}"`:'disabled aria-hidden="true" tabindex="-1"'}>${children?(ui.collapsed.has(node.id)&&!query?'›':'⌄'):''}</button><span class="tree-icon" aria-hidden="true">${({root:'▤',part:'◫',chapter:'▱',scene:'≡',folder:'▹'})[node.type]}</span><button class="row-label tree-label" data-action="node-open" data-id="${node.id}" ${active?'aria-current="page"':''} title="${esc(node.title)}">${esc(node.title)}</button>${node.fileId?noteCounter(node.fileId):''}<button class="row-more" data-action="node-edit" data-id="${node.id}" aria-label="${esc(t('section.edit',{title:node.title}))}">•••</button></div>${children && (!ui.collapsed.has(node.id)||query)?tree(node.id,depth+1):''}`;
  }).join('');}
  const fileList=Object.values(project.files).filter(f=>matches(f.name)||matches(f.title));
  const files=fileList.map(f=>`<div class="file-row ${f.id===project.activeFile?'active':''}"><span class="tree-icon">▧</span><button class="row-label" data-action="file-open" data-id="${f.id}" title="${esc(f.name)}">${esc(f.name)}</button>${noteCounter(f.id)}<button class="row-more" data-action="file-edit" data-id="${f.id}" aria-label="${esc(t('file.propertiesName',{name:f.name}))}">•••</button></div>`).join('')+
    [['characters','bohaterowie.txt'],['places','miejsca.txt']].filter(([,name])=>matches(name)).map(([kind,name])=>`<div class="file-row"><span class="tree-icon">▧</span><button class="row-label" data-action="registry" data-kind="${kind}">${name}</button></div>`).join('');
  const characterRow=c=>`<div class="entity-row"><span class="entity-avatar">${esc(c.name.split(' ').map(n=>n[0]).slice(0,2).join(''))}</span><button class="row-label" data-action="entity" data-kind="characters" data-id="${c.id}">${esc(c.name)}</button></div>`;
  const characters=Object.entries(GROUPS).map(([group,title])=>{
    const entities=project.characters.filter(c=>c.group===group&&matches([c.name,...c.aliases,c.description].join(' ')));
    return `<div class="group-label">${esc(t(title))} <span>· ${entities.length}</span></div>`+researchGroups('characters',entities,characterRow,group==='secondary')+(entities.length||query?'':empty(t('empty.people')));
  }).join('');
  const placeRow=p=>`<div class="entity-row"><span class="entity-avatar place">⌖</span><button class="row-label" data-action="entity" data-kind="places" data-id="${p.id}">${esc(p.name)}</button></div>`;
  const places=researchGroups('places',project.places.filter(p=>matches([p.name,...p.aliases,p.description].join(' '))),placeRow);
  $('#sidebar-content').innerHTML=section('tree',t('section.tree'),project.nodes.filter(n=>n.type==='scene').length,tree(null)||empty(t('empty.tree')))+
    section('files',t('section.files'),Object.keys(project.files).length+2,(files||empty(t('empty.files')))+`<button class="section-action" data-action="import-text">${t('file.import')}</button>`)+
    section('characters',t('section.characters'),project.characters.length,characters)+section('places',t('section.places'),project.places.length,places||empty(t('empty.places')))+
    section('whiteboard',t('whiteboard.title'),project.whiteboard.length,whiteboard.render(matches));
}
function noteCounter(fileId){const count=(project.notes||[]).filter(note=>note.fileId===fileId).length;return count?`<button class="row-note-count" data-action="notes-for-file" data-id="${fileId}" title="${esc(t('notes.title'))}" aria-label="${esc(t('notes.title'))}: ${count}">▤ ${count}</button>`:'';}
function currentNode(){return project.nodes.find(n=>n.fileId===project.activeFile);}
function renderDocument({loadText=true}={}){
  const file=project.files[project.activeFile],node=currentNode(),parents=[];let parent=node;
  while(parent){parents.unshift(parent);parent=project.nodes.find(n=>n.id===parent.parent);}
  $('#breadcrumb').innerHTML=parents.length?parents.filter(n=>n.type!=='root').slice(-2).map(n=>`<span>${esc(n.title)}</span>`).join(` <span aria-hidden="true">/</span> `):`${t('section.files')} / ${t('manuscript')}`;
  $('#breadcrumb').title=$('#breadcrumb').textContent;
  $('#document-title').textContent=file?.title||t('scene.emptyTitle');
  const scenes=project.nodes.filter(n=>n.type==='scene');const index=node?scenes.findIndex(n=>n.id===node.id):-1;
  $('#scene-label').textContent=index>=0?t('scene.label',{number:String(index+1).padStart(2,'0')}):t('scene.manuscript');
  $('#document-meta').textContent=file?`${file.name}  ·  ${node?t('scene.linked'):t('scene.note')}`:t('scene.emptyMeta');
  editor.element.contentEditable=String(!!file && !locked);if(loadText){editor.load(file?.text||'');lastDocumentText=editor.documentText();noteSelection=null;}applySettings();renderCounts();document.title=`${file?.title||project.title} — Atrament`;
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
  const enabled=settings.destination==='drive';$('#sync-status').textContent=syncing?t('sync.busy'):!enabled?t('sync.local'):!navigator.onLine?t('sync.offline'):syncConflict===project.id?t('sync.conflict'):!drive.connected?t('sync.connect'):project.drive?.savedRevision===project.revision?t('sync.done'):t('sync.pending');
  $('#sync-status').title=$('#sync-status').textContent;
  $('#network-badge').innerHTML=`<i></i> ${navigator.onLine?t('network.local'):t('network.offline')}`;
}
function renderAll(){renderSidebar();renderDocument();renderSync();}
function openFile(id){if(!project.files[id])return;project.activeFile=id;renderSidebar();renderDocument();$('#app').classList.remove('sidebar-open');persist().catch(report);}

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
  const node=project.nodes.find(n=>n.id===id);if(node?.type==='root'){projectDialog();return;}
  const excluded=node?descendants(project,node.id):new Set();const parents=Object.fromEntries(project.nodes.filter(n=>!excluded.has(n.id)).map(n=>[n.id,`${n.type==='root'?t('kind.novel'):t(NODE_TYPES[n.type])} · ${n.title}`]));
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
  const file=project.files[id];showDialog(file?t('file.edit'):t('file.new'),formShell(field(t('title'),input('title',file?.title||'','required maxlength="150"'))+field(t('file.name'),input('name',file?.name||'','maxlength="100" placeholder="notatki.txt"'),t('file.formatHint')),t('file.save'),file?`<button type="button" class="danger-button" data-action="file-delete" data-id="${file.id}">${t('file.delete')}</button>`:''),async data=>{
    const title=data.get('title').trim();if(!title)throw new Error(t('title.required'));
    const name=uniqueFilename(project,data.get('name').trim()||title,file?.id),newId=file?.id||uid();
    project.files[newId]={id:newId,title,name,text:file?.text||''};project.activeFile=newId;change();renderAll();await persist();$('#dialog').close();
  });
}
function projectDialog(){
  showDialog(t('project.dialog'),formShell(field(t('project.title'),input('title',project.title,'required maxlength="200"'))+field(t('project.kind'),`<select name="kind">${options({'Powieść':t('kind.novel'),'Opowiadanie':t('kind.story'),'Zbiór opowiadań':t('kind.collection')},project.kind)}</select>`)+`<div class="settings-buttons"><button type="button" class="secondary-button" data-action="new-project">${t('project.new')}</button><button type="button" class="secondary-button" data-action="import-project">${t('project.import')}</button><button type="button" class="secondary-button" data-action="export">${t('project.export')}</button></div>`,t('project.save')),async data=>{const title=data.get('title').trim();if(!title)throw new Error(t('title.required'));project.title=title;project.kind=data.get('kind');project.nodes.find(n=>n.type==='root').title=title;change();renderAll();await persist();$('#dialog').close();});
}
function settingsDialog(){
  showDialog(t('settings.title'),`<section class="settings-section"><h3>${t('settings.appearance')}</h3>${field(t('settings.language'),`<select id="setting-language">${options({pl:'Polski',en:'English',de:'Deutsch',fr:'Français',es:'Español'},settings.language)}</select>`)}<div class="form-row">${field(t('settings.font'),`<select id="setting-font">${options({serif:t('settings.fontSerif'),sans:t('settings.fontSans'),mono:t('settings.fontMono')},settings.font)}</select>`)}${field(t('settings.size'),`<select id="setting-size">${options(Object.fromEntries(Array.from({length:13},(_,i)=>{const size=8+i*2;return [size,`${size} px`];})),String(settings.size))}</select>`)}</div><label class="checkbox-field"><input type="checkbox" id="setting-highlights" ${settings.highlights?'checked':''}>${t('highlights.setting')}</label></section>
  <section class="settings-section"><h3>${t('settings.storage')}</h3>${field(t('settings.destination'),`<select id="setting-destination">${options({local:t('settings.local'),drive:t('settings.drive')},settings.destination)}</select>`)}${field(t('settings.client'),`<input id="setting-client" value="${esc(settings.clientId)}" placeholder="…apps.googleusercontent.com" autocomplete="off">`,t('settings.clientHint'))}<p id="drive-user">${drive.connected?t('drive.connected',{account:esc(drive.user?.emailAddress||drive.user?.displayName||t('drive.account'))}):t('drive.connectHint')}</p><div class="settings-buttons"><button class="primary-button" data-action="connect">${drive.connected?t('drive.change'):t('drive.connect')}</button><button class="secondary-button" data-action="drive-projects" ${drive.connected?'':'disabled'}>${t('drive.open')}</button>${drive.connected?`<button class="secondary-button" data-action="disconnect">${t('drive.disconnect')}</button>`:''}</div><p>${t('settings.syncHint')}</p><p><a class="help-link" href="https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid" target="_blank" rel="noopener noreferrer">${t('settings.oauthHelp')}</a> · ${t('settings.readme')}</p></section>
  <section class="settings-section"><h3>${t('settings.backup')}</h3><p>${t('settings.backupHint')}</p><div class="settings-buttons"><button class="secondary-button" data-action="export">${t('project.export')}</button><button class="secondary-button" data-action="import-project">${t('project.import')}</button><button class="secondary-button" data-action="backups">${t('settings.history')}</button></div></section><div id="form-error" class="form-error" role="alert"></div>`);
  $('#setting-language').onchange=async event=>{settings.language=event.target.value;setLanguage(settings.language);applyTranslations();$('#notice').textContent=retranslate($('#notice').textContent);$('#toast').textContent=retranslate($('#toast').textContent);renderSidebar();renderDocument({loadText:false});renderSync();$('#save-status').textContent=t(persistedRevision===project.revision?'status.saved':'status.saving',{time:time()});try{await saveSettings();settingsDialog();$('#setting-language').focus();}catch(error){report(error);}};
  $('#setting-font').onchange=async event=>{settings.font=event.target.value;try{await saveSettings();}catch(e){report(e);}};
  $('#setting-size').onchange=async event=>{settings.size=Number(event.target.value);try{await saveSettings();}catch(e){report(e);}};
  $('#setting-highlights').onchange=async event=>{settings.highlights=event.target.checked;try{await saveSettings();}catch(e){report(e);}};
  $('#setting-destination').onchange=async event=>{settings.destination=event.target.value;try{await saveSettings();scheduleSync(0);}catch(e){report(e);}};
  $('#setting-client').disabled=syncing;
  $('#setting-client').onchange=async event=>{try{if(settings.clientId!==event.target.value.trim()){await drive.disconnect();settings.driveAccount=null;authRequired=false;}settings.clientId=event.target.value.trim();await saveSettings();}catch(e){report(e);}};
  if(navigator.onLine)drive.loadIdentity().catch(()=>{});
  if(isNative){
    const hint=$('#setting-client').closest('label');
    if(nativePlatform==='android'){hint.hidden=true;$('#drive-user').insertAdjacentHTML('beforebegin',`<p>${t('native.androidOAuth')}</p>`);}
    else{
      hint.insertAdjacentHTML('afterend',`<button type="button" class="secondary-button" data-action="oauth-config">${t('native.oauthConfig')}</button><p>${t('native.desktopOAuth')}</p>`);
      $('#dialog-body').insertAdjacentHTML('afterbegin',`<section class="settings-section"><h3>${t('projectsRoot.title')}</h3><p>${t('projectsRoot.description')}</p>${field(t('projectsRoot.current'),`<output id="projects-root-path" class="storage-path">${t('projectsRoot.loading')}</output>`)}<button type="button" class="secondary-button" data-action="projects-root-choose">${t('projectsRoot.choose')}</button></section>`);
      const target=$('#projects-root-path');
      nativeRequest('projectsLocation').then(location=>{if(target.isConnected)target.textContent=location.path;}).catch(error=>{if(target.isConnected){target.textContent=t('error.generic');report(error);}});
    }
  }
}
async function replaceProject(next,{background=false}={}){const previous=project,revision=project.revision;await persist();await backup(clone(project));if(project!==previous || project.revision!==revision || background&&($('#dialog').open||composing))throw new Error(t('project.changedDuringDownload'));project=next;syncConflict=null;persistedId='';persistedRevision=-1;ui.collapsed.clear();renderAll();await persist();if(!background)$('#dialog').close();notice();scheduleSync(5000);}
async function exportProject(){const entries=projectEntries(project);download(createZip(entries),`${safeName(project.title)}.zip`);toast(t('project.exported'));}
function scheduleSync(delay=0){clearTimeout(syncTimer);if(project&&settings.destination==='drive'&&!locked)syncTimer=setTimeout(()=>syncProject({automatic:true}).catch(report),delay);}
async function saveCurrent(){return project.scrivener?.entries.length?scrivener.save():syncProject();}
async function syncProject({automatic=false,discover=false}={}){
  if(!project||locked)return;
  if(scrivener.busy){if(!automatic)toast(t('sync.alreadyBusy'));return;}
  if(syncing){if(!automatic)toast(t('sync.alreadyBusy'));return;}
  if(automatic&&(document.hidden||$('#dialog').open||composing||syncConflict===project.id||Date.now()<syncRetryAt))return;
  syncing=true;renderSync();
  const progress=operationProgress.start(settings.destination==='drive'?'progress.driveSync':'progress.saving',1,{automatic});
  try{
    const folderError=await persist();if(folderError)throw folderError;
    if(settings.destination!=='drive'){if(!automatic)toast(t('saved.local'));return;}
    if(!navigator.onLine){if(!automatic)notice(t('sync.offlineNotice'));return;}
    if(!drive.connected){
      if(authRequired&&automatic)return;
      if(!await drive.restore(settings.clientId,settings.driveAccount||project.drive?.account,settings.driveScope)){authRequired=true;notice(t('sync.connectNotice'));return;}
    }
    authRequired=false;
    if(settings.driveAccount&&settings.driveAccount!==drive.user?.permissionId)throw new Error(t('drive.wrongAccount'));
    const source=project,session=drive.session;
    // An imported/previously uploaded project can be rediscovered by identity.
    // Never silently replace unrelated local work with an arbitrary remote project.
    if(!project.drive?.folderId){
      const remote=await drive.projects();if(project!==source||drive.session!==session||settings.destination!=='drive')return;
      const matches=remote.filter(item=>item.appProperties?.projectId===project.id);
      if(matches.length===1){project.drive={folderId:matches[0].id,headId:null,savedRevision:-1,account:drive.user.permissionId};await persist();}
      else if(remote.length&&(discover||automatic)){
        if(!discoveryShown&&!$('#dialog').open){discoveryShown=true;showDriveProjects(remote,true);}return;
      }else if(automatic&&project.revision===0)return;
    }
    const snapshot=clone(project),result=await drive.sync(snapshot,{onProgress:(key,completed,total)=>progress.update(key,completed,total),onBinding:async binding=>{if(project!==source||drive.session!==session||settings.destination!=='drive')throw new Error(t('project.changedDuringDownload'));project.drive=binding;const error=await persist();if(error)throw error;}});
    if(project!==source||drive.session!==session||settings.destination!=='drive')return;
    syncFailures=0;syncRetryAt=0;
    if(result.kind==='conflict'){syncConflict=project.id;if(!automatic||!$('#dialog').open)conflictDialog(result.folderId,result.heads);return;}
    if(result.kind==='download'){
      if(project.revision!==snapshot.revision||automatic&&($('#dialog').open||composing)){scheduleSync(5000);return;}
      await replaceProject(result.project,{background:automatic});toast(t('sync.downloaded'));
    }else{project.drive=result.binding;await persist();notice();if(result.kind!=='unchanged'||!automatic)toast(project.revision===snapshot.revision?t('sync.uploaded'):t('sync.moreChanges'));if(project.revision!==snapshot.revision)scheduleSync(5000);}
  }catch(error){syncFailures++;syncRetryAt=Date.now()+Math.min(300000,10000*2**Math.min(syncFailures-1,5));if(error.code==='auth'||error.code==='account')authRequired=true;report(error);}finally{progress.finish();syncing=false;renderSync();}
}
function conflictDialog(folderId,heads){
  showDialog(t('conflict.title'),`<p class="dialog-description">${t('conflict.hint')}</p>${heads.map(h=>`<div class="backup-row"><span>${esc(h.name)}</span><button class="secondary-button" data-action="conflict-remote" data-folder="${esc(folderId)}" data-head="${esc(h.id)}">${t('conflict.download')}</button></div>`).join('')}<div class="dialog-actions"><button class="secondary-button" data-action="close-dialog">${t('conflict.back')}</button><button class="primary-button" data-action="conflict-copy">${t('conflict.copy')}</button></div>`);
}
function showDriveProjects(projects,offerLocal=false){showDialog(t('drive.projects'),`<p class="dialog-description">${t('drive.openHint')}</p>${projects.map(p=>`<div class="backup-row"><span>${esc(p.name)}</span><button class="secondary-button" data-action="drive-open" data-id="${esc(p.id)}">${t('open')}</button></div>`).join('')||empty(t('drive.empty'))}${offerLocal?`<div class="dialog-actions"><button class="secondary-button" data-action="sync-local-project">${t('drive.useLocal')}</button></div>`:''}`);}
async function readDriveProject(folderId,revision){
  const progress=operationProgress.start('progress.downloading',1);
  try{return await drive.readRevision(folderId,revision,(key,completed,total)=>progress.update(key,completed,total));}
  finally{progress.finish();}
}
async function driveProjects(){showDriveProjects(await drive.projects());}
async function backupsDialog(){const backups=await listBackups();showDialog(t('history.title'),`<p class="dialog-description">${t('history.hint')}</p>${backups.map(b=>`<div class="backup-row"><span>${esc(b.title)}<br><small>${new Date(b.date).toLocaleString(locale())}</small></span><button class="secondary-button" data-action="backup-restore" data-id="${esc(b.id)}">${t('history.restore')}</button></div>`).join('')||empty(t('history.empty'))}`);}

const actions={
  'writing-goal':()=>writingGoalDialog(),
  ...scrivener.actions,
  'projects-root-choose':async button=>{
    button.disabled=true;
    try{
      const error=await persist();if(error)throw error;
      const location=await nativeRequest('chooseProjectsRoot',{title:t('projectsRoot.title')});
      if(location){const target=$('#projects-root-path');if(target)target.textContent=location.path;toast(t('projectsRoot.saved',{count:location.copied}));}
    }catch(error){throw new Error(t('projectsRoot.failed',{message:error.message}));}
    finally{if(button.isConnected)button.disabled=false;}
  },
  'oauth-config':async()=>{if(syncing)throw new Error(t('sync.alreadyBusy'));const config=await nativeRequest('oauthConfigure');if(config){await drive.disconnect();settings.driveAccount=null;authRequired=false;settings.clientId=config.clientId;await saveSettings();settingsDialog();}},
  ...whiteboard.actions,
  'folder-choose':async()=>{
    const source=project;
    try{
      await projectFolder.choose(source);
      if(project!==source)throw new Error(t('whiteboard.projectChanged'));
      const error=await persist();if(error)throw new Error(t('folder.failed',{message:error.message}));toast(t('folder.saved'));
    }catch(error){if(error.name!=='AbortError')throw error;}
  },
  'sidebar':async()=>{if($('#app').classList.contains('focus-mode'))await focusMode.exit();$('#app').classList.toggle('sidebar-open');},
  'section':el=>{ui.closed.has(el.dataset.key)?ui.closed.delete(el.dataset.key):ui.closed.add(el.dataset.key);renderSidebar();},
  'collapse':el=>{ui.collapsed.has(el.dataset.id)?ui.collapsed.delete(el.dataset.id):ui.collapsed.add(el.dataset.id);renderSidebar();},
  'node-open':el=>{const node=project.nodes.find(n=>n.id===el.dataset.id);if(node.fileId)openFile(node.fileId);else if(project.nodes.some(n=>n.parent===node.id)){ui.collapsed.has(node.id)?ui.collapsed.delete(node.id):ui.collapsed.add(node.id);renderSidebar();}else nodeDialog(node.id);},
  'node-edit':el=>nodeDialog(el.dataset.id),'add-tree':()=>nodeDialog(),'add-files':()=>fileDialog(),
  'node-delete':el=>{const id=el.dataset.id;confirmDialog(t('node.deleteTitle'),t('node.deleteHint'),async()=>{const ids=descendants(project,id);project.nodes=project.nodes.filter(n=>!ids.has(n.id));change();renderAll();await persist();},t('node.delete'));},
  'file-open':el=>openFile(el.dataset.id),'file-edit':el=>fileDialog(el.dataset.id),'file-settings':()=>project.activeFile?fileDialog(project.activeFile):fileDialog(),
  'file-delete':el=>confirmDialog(t('file.deleteTitle'),t('file.deleteHint'),async()=>{await backup(clone(project));const file=project.files[el.dataset.id];if(file)writingStats.recordEdit(project,file.id,file.text,'');delete project.files[el.dataset.id];project.notes=project.notes.filter(note=>note.fileId!==el.dataset.id);for(const node of project.nodes)if(node.fileId===el.dataset.id)delete node.fileId;project.activeFile=Object.keys(project.files)[0]||null;change();renderAll();await persist();},t('file.delete')),
  'entity':el=>entityDialog(el.dataset.kind,el.dataset.id),'add-characters':()=>entityDialog('characters'),'add-places':()=>entityDialog('places'),
  'entity-delete':el=>confirmDialog(t('entity.deleteTitle'),t('entity.deleteHint'),async()=>{await backup(clone(project));project[el.dataset.kind]=project[el.dataset.kind].filter(e=>e.id!==el.dataset.id);change();applySettings();await persist();},t('remove')),
  'registry':el=>registryDialog(el.dataset.kind),
  'registry-download':el=>download(new Blob([JSON.stringify(project[el.dataset.kind],null,2)],{type:'text/plain;charset=utf-8'}),el.dataset.kind==='characters'?'bohaterowie.txt':'miejsca.txt'),
  'project':()=>projectDialog(),'settings':()=>settingsDialog(),'close-dialog':()=>$('#dialog').close(),
  'new-project':()=>showDialog(t('project.newTitle'),formShell(field(t('title'),input('title','',`required maxlength="200" placeholder="${t('project.titlePlaceholder')}"`))+`<p class="dialog-description">${t('project.newHint')}</p>`,t('project.create')),async data=>{if(!data.get('title').trim())throw new Error(t('title.required'));await replaceProject(newProject(data.get('title').trim()));}),
  'export':()=>exportProject(),'import-project':()=>$('#import-project').click(),'import-text':()=>$('#import-text').click(),
  'download':()=>{const file=project.files[project.activeFile];if(file)download(new Blob([file.text],{type:'text/plain;charset=utf-8'}),file.name);},
  'notes-toggle':async()=>{settings.notesOpen=!settings.notesOpen;notesPanel.layout();await saveSettings();},
  'notes-for-file':async el=>{openFile(el.dataset.id);settings.notesOpen=true;await saveSettings();},
  'note-add':()=>noteDialog(),'note-edit':el=>noteDialog(el.dataset.id),
  'note-delete':el=>confirmDialog(t('notes.deleteTitle'),t('notes.deleteHint'),async()=>{await backup(clone(project));project.notes=project.notes.filter(note=>note.id!==el.dataset.id);change();notesPanel.render();await persist();},t('notes.delete')),
  'note-jump':async el=>{const note=project.notes.find(note=>note.id===el.dataset.id);if(!note?.anchor)return;if(!editor.selectAnchor(note.anchor)){note.anchor.orphaned=true;change(false);notesPanel.render();await persist();toast(t('notes.orphaned'));}},
  'contrast':async()=>{settings.highContrast=!settings.highContrast;applyContrast();await putState('settings',settings);},
  'save':()=>saveCurrent(), 'research-folder':button=>researchFolderDialog(button.dataset.id),'highlights':async()=>{settings.highlights=!settings.highlights;await saveSettings();},
  'focus':()=>focusMode.toggle(),
  'focus-exit':()=>focusMode.exit(),
  'copy':()=>clipboard(false),'cut':()=>clipboard(true),'paste':()=>pasteAtCursor(),
  'zoom-in':()=>setTextZoom(settings.zoom+10),'zoom-out':()=>setTextZoom(settings.zoom-10),'zoom-reset':()=>setTextZoom(100),
  'connect':async el=>{if(syncing)throw new Error(t('sync.alreadyBusy'));el.disabled=true;try{settings.clientId=$('#setting-client').value.trim();await saveSettings();await drive.connect(settings.clientId);settings.destination='drive';settings.driveAccount=drive.user.permissionId;settings.driveScope=drive.scope;authRequired=false;syncConflict=null;discoveryShown=false;syncRetryAt=0;await saveSettings();$('#dialog').close();toast(t('drive.connectedToast'));await syncProject({discover:true});if(drive.persistent===false)notice(t('drive.sessionOnly'));}finally{if(el.isConnected)el.disabled=false;}},
  'disconnect':async()=>{if(syncing)throw new Error(t('sync.alreadyBusy'));authRequired=true;settings.destination='local';settings.driveAccount=null;await saveSettings();await drive.disconnect();renderSync();settingsDialog();},'drive-projects':()=>driveProjects(),
  'sync-local-project':async()=>{$('#dialog').close();await syncProject();},
  'drive-open':async el=>{const heads=await drive.heads(el.dataset.id);if(!heads.length)throw new Error(t('drive.incomplete'));if(heads.length>1){conflictDialog(el.dataset.id,heads);return;}await replaceProject(await readDriveProject(el.dataset.id,heads[0]));settings.destination='drive';await saveSettings();toast(t('drive.downloadedToast'));},
  'conflict-remote':async el=>{if(syncing)throw new Error(t('sync.alreadyBusy'));const heads=await drive.heads(el.dataset.folder),next=await readDriveProject(el.dataset.folder,{id:el.dataset.head});if(heads.length>1&&heads.some(head=>head.id===el.dataset.head))next.drive.resolveHeads=heads.map(head=>head.id);await replaceProject(next);settings.destination='drive';await saveSettings();toast(t('conflict.downloaded'));scheduleSync(0);},
  'conflict-copy':async()=>{const next=clone(project);next.id=uid();next.title=next.title.slice(0,180)+t('copy.suffix');next.nodes.find(n=>n.type==='root').title=next.title;next.drive=null;next.revision++;await replaceProject(next);toast(t('conflict.created'));},
  'backups':()=>backupsDialog(),'backup-restore':async el=>{const entry=(await listBackups()).find(b=>b.id===el.dataset.id);if(!entry)throw new Error(t('history.notFound'));const next=validateProject(entry.project);next.id=uid();next.title=next.title.slice(0,180)+t('restore.suffix');next.nodes.find(n=>n.type==='root').title=next.title;await replaceProject(next);toast(t('history.restored'));},
  'install':async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$('#install-button').hidden=true;}else toast(t('install.hint'));}
};
async function clipboard(cut){
  const selection=getSelection();if(!selection.rangeCount || !editor.element.contains(selection.anchorNode) || !editor.element.contains(selection.focusNode) || selection.isCollapsed){toast(t('clipboard.select'));return;}
  if(!document.execCommand(cut?'cut':'copy')){toast(cut?t('clipboard.cutHint'):t('clipboard.copyHint'));return;}
  if(cut)editor.changed();else toast(t('clipboard.copied'));
}
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-action],[data-command]');if(!button || button.disabled || locked || scrivener.busy)return;
  try{if(button.dataset.command)editor.command(button.dataset.command);else if(actions[button.dataset.action])await actions[button.dataset.action](button);}catch(error){report(error);}
});
$('.toolbar').addEventListener('mousedown',event=>{if(event.target.closest('button'))event.preventDefault();});
$('#notes-panel').addEventListener('mousedown',event=>{if(event.target.closest('[data-action="note-add"]'))event.preventDefault();});
$('#block-format').addEventListener('change',event=>editor.command('formatBlock',event.target.value));
document.addEventListener('selectionchange',()=>{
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
  if((event.ctrlKey||event.metaKey)&&!event.altKey&&event.target.closest('#editor')&&['+','=','-','_','0'].includes(event.key)){
    event.preventDefault();if(!locked)setTextZoom(event.key==='0'?100:settings.zoom+(['+','='].includes(event.key)?10:-10)).catch(report);return;
  }
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();if(project&&!locked)saveCurrent().catch(report);}
  if(event.key==='/' && !event.ctrlKey&&!event.metaKey&&!$('#dialog').open&&!event.target.closest('input,textarea,select,[contenteditable=true]')){event.preventDefault();$('#app').classList.add('sidebar-open');$('#search').focus();}
  if(event.key==='Escape'){$('#app').classList.remove('sidebar-open');if(!$('#dialog').open)focusMode.exit().catch(report);}
});
$('#import-project').addEventListener('change',async event=>{
  const file=event.target.files[0];event.target.value='';if(!file)return;
  try{const next=fromEntries(await readZip(file));next.id=uid();confirmDialog(t('import.confirm'),t('import.hint',{title:next.title}),()=>replaceProject(next),t('import.open'));}catch(error){report(error);}
});
$('#import-text').addEventListener('change',async event=>{
  const files=[...event.target.files];event.target.value='';if(!files.length)return;
  try{
    const imported=[];
    for(const file of files){if(file.size>10*1024*1024)throw new Error(t('import.largeFile',{name:file.name}));const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());imported.push({file,text});}
    for(const {file,text} of imported){const id=uid(),title=file.name.replace(/\.(txt|md)$/i,'');project.files[id]={id,name:uniqueFilename(project,title),title,text};project.activeFile=id;}
    ui.closed.delete('files');change();renderAll();await persist();toast(t('import.done',{count:files.length}));
  }catch(error){report(error);}
});
window.addEventListener('offline',()=>{renderSync();if(settings.destination==='drive')notice(t('network.offlineNotice'));});
window.addEventListener('online',()=>{renderSync();syncRetryAt=0;authRequired=false;scheduleSync(0);});
window.addEventListener('focus',()=>scheduleSync(0));
window.addEventListener('beforeunload',event=>{if(project&&!locked&&(saveFailed || persistedId!==project.id || persistedRevision!==project.revision)){recoverJournal();event.preventDefault();event.returnValue='';}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&project&&!locked){recoverJournal();persist().catch(report);}else{refreshWritingDay();scheduleSync(0);}});
window.addEventListener('focus',refreshWritingDay);
editor.element.addEventListener('compositionstart',()=>composing=true);
editor.element.addEventListener('compositionend',()=>{composing=false;scheduleSync(5000);});
$('#dialog').addEventListener('close',()=>scheduleSync(1000));
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;$('#install-button').hidden=false;});

async function start(){
  try{
    const [saved,preferences]=await Promise.all([getState('project'),getState('settings')]);if(preferences)settings={...settings,...preferences};setLanguage(settings.language);settings.language=getLanguage();applyTranslations();
    project=saved||newProject('Zanim obudzi się miasto',true);project.notes??=[];project.whiteboard??=[];project.researchFolders??=[];project.writingStats??={goal:null,days:{}};
    try{const journal=JSON.parse(localStorage.getItem('atrament-recovery')||'null');if(journal&&journal.id===project.id&&journal.revision>project.revision){const recovered=validateProject(journal);recovered.drive=journal.drive;project=recovered;notice(t('recovery.done'));}}catch{notice(t('recovery.failed'),true);}
    renderAll();refreshWritingDay();await persist();if(saved)await backup(clone(project));
    try{await scrivener.sync({automatic:true});}catch(error){report(new Error(t('scrivener.checkFailed',{message:error.message})));}
    $('#app').setAttribute('aria-busy','false');
    scheduleSync(0);setInterval(()=>scheduleSync(0),30000);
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
