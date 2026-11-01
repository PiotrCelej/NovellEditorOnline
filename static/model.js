import {t,normalizeLanguage} from './i18n.js';
import {validScrivenerPath,SCRIVENER_ROLES} from './scrivener-paths.js';
export const uid = () => crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
export const clone = value => structuredClone(value);
export const escapeHTML = text => String(text).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export const GROUPS = {main:'group.main', secondary:'group.secondary', minor:'group.minor'};
export const NODE_TYPES = {part:'node.part', chapter:'node.chapter', scene:'node.scene', folder:'node.folder'};
export const wordCount = text => (text.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu) || []).length;
export const safeName = name => name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/[. ]+$/,'').slice(0,100) || 'bez-nazwy';
export const MAX_PROJECT_BYTES = 100*1024*1024;
export function bytesToBase64(bytes){
  let binary='';for(let offset=0;offset<bytes.length;offset+=32768)binary+=String.fromCharCode(...bytes.subarray(offset,offset+32768));
  return btoa(binary);
}
export const base64ToBytes = value => Uint8Array.from(atob(value),char=>char.charCodeAt(0));
export function uniqueWhiteboardName(items,name,excluding=''){
  let clean=name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').replace(/\.{2,}/g,'.').replace(/[. ]+$/,'')||'bez-nazwy';
  if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(clean))clean='_'+clean;
  const dot=clean.lastIndexOf('.'),extension=dot>0?clean.slice(dot).slice(0,20):'',base=(extension?clean.slice(0,dot):clean).slice(0,75);
  let result=base+extension,index=2;
  while(items.some(item=>item.id!==excluding&&item.name.toLocaleLowerCase('pl')===result.toLocaleLowerCase('pl')))result=`${base}-${index++}${extension}`;
  return result;
}
export function uniqueFilename(project, title, excluding = '') {
  const base = safeName(title.replace(/\.(txt|md)$/i,'')).slice(0,90);
  let name = `${base}.txt`, i = 2;
  while (Object.values(project.files).some(file => file.id !== excluding && file.name.toLocaleLowerCase('pl') === name.toLocaleLowerCase('pl'))) name = `${base}-${i++}.txt`;
  return name;
}
export function newProject(title = 'Moja nowa opowieść', sample = false) {
  const file = uid(), second = uid(), root = uid(), part = uid(), chapter = uid(), scene = uid();
  const project = {version:1,id:uid(),title,kind:'Powieść',updatedAt:new Date().toISOString(),revision:0,
    files:{[file]:{id:file,name:sample?'01-poranek.txt':'pierwsza-scena.txt',title:sample?'Miasto jeszcze śpi':'Pierwsza scena',text:sample?'Miasto budziło się powoli. Za oknem kamienicy na Starym Mieście pierwsze promienie słońca kładły się na mokrym bruku. Helena stała przy kuchennym stole, obracając w dłoniach kopertę, której nie powinna była otwierać.\n\nNie było na niej adresu nadawcy. Tylko jej imię, napisane pochyłym pismem, które rozpoznałaby wszędzie.\n\n— **Niektóre historie nie kończą się wtedy, kiedy odkładamy książkę** — powiedział kiedyś Antoni. Wtedy nie rozumiała, co miał na myśli.\n\nTeraz, trzy lata później, wszystko zaczynało nabierać sensu.\n\nHelena podeszła do okna. W dole, przy wejściu do Kawiarni pod Lipą, ktoś rozkładał krzesła. Zwyczajny poranek. Zwyczajne miasto. A jednak coś się zmieniło.\n\n*Jeszcze jeden list*, pomyślała. *I już nic nie będzie takie samo.*':''}},
    nodes:[{id:root,parent:null,type:'root',title},{id:part,parent:root,type:'part',title:sample?'Akt I · Powrót':'Akt I'},{id:chapter,parent:part,type:'chapter',title:sample?'Rozdział 1 · List':'Rozdział 1'},{id:scene,parent:chapter,type:'scene',title:sample?'Miasto jeszcze śpi':'Pierwsza scena',fileId:file}],
    characters:[],places:[],notes:[],whiteboard:[],writingStats:{goal:null,days:{}},activeFile:file};
  if(sample){
    project.files[second]={id:second,name:'02-spotkanie.txt',title:'Nieoczekiwane spotkanie',text:'Helena zatrzymała się przed drzwiami kawiarni.\n\nNapisz dalszy ciąg tej historii…'};
    project.nodes.push({id:uid(),parent:chapter,type:'scene',title:'Nieoczekiwane spotkanie',fileId:second});
    project.nodes.push({id:uid(),parent:root,type:'part',title:'Akt II · Ślady'});
    project.characters=[{id:uid(),name:'Helena Wolska',aliases:['Helena','Heleny','Helenie','Helenę','Heleną','Heleno'],group:'main',description:'Konserwatorka starych książek. Po trzech latach wraca do rodzinnego miasta. Wciąż nosi przy sobie klucz do mieszkania babci.'},{id:uid(),name:'Antoni Lis',aliases:['Antoni','Antoniego','Antoniemu','Antonim'],group:'secondary',description:'Dawny przyjaciel Heleny. Zniknął bez pożegnania, zostawiając po sobie więcej pytań niż odpowiedzi.'}];
    project.places=[{id:uid(),name:'Stare Miasto',aliases:['Starym Mieście','Starego Miasta','Staremu Miastu','Starym Miastem'],description:'Stare kamienice, mokry bruk i wąskie uliczki. Miasto przechowuje historie ludzi, którzy dawno stąd odeszli.'},{id:uid(),name:'Kawiarnia pod Lipą',aliases:['Kawiarni pod Lipą','Kawiarnię pod Lipą','Kawiarnią pod Lipą'],description:'Mała kawiarnia na rogu ulicy. Miejsce spotkań, których nikt nie planował.'}];
  }
  return project;
}
export function descendants(project, id) {
  const result = new Set([id]);
  for(let changed = true; changed;){changed = false;for(const node of project.nodes) if(result.has(node.parent) && !result.has(node.id)){result.add(node.id);changed=true;}}
  return result;
}
export function validateProject(input) {
  const fail = () => {throw new Error(t('archive.invalidProject'));};
  if(!input || input.version !== 1 || typeof input.id !== 'string' || typeof input.title !== 'string' || !input.title.trim() || input.title.length>200 || !Array.isArray(input.nodes) || !Array.isArray(input.characters) || !Array.isArray(input.places) || !input.files || typeof input.files !== 'object' || Array.isArray(input.files)) fail();
  const p = clone(input), nodes = new Map();
  if(p.settings!==undefined){
    if(!p.settings||typeof p.settings!=='object'||Array.isArray(p.settings))fail();
    if(p.settings.language!==undefined)p.settings.language=normalizeLanguage(p.settings.language);
  }
  p.writingStats??={goal:null,days:{}};
  const stats=p.writingStats;
  if(typeof stats!=='object'||Array.isArray(stats)||(stats.goal!==null&&(!Number.isSafeInteger(stats.goal)||stats.goal<1))||!stats.days||typeof stats.days!=='object'||Array.isArray(stats.days)||Object.keys(stats.days).length>100000)fail();
  for(const [day,count] of Object.entries(stats.days)){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isSafeInteger(count))fail();
    const date=new Date(`${day}T00:00:00Z`);
    if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==day)fail();
  }
  const validId = id => typeof id === 'string' && /^[\w-]{1,100}$/.test(id) && !['__proto__','constructor','prototype'].includes(id);
  if(!validId(p.id) || p.nodes.length > 10000 || Object.keys(p.files).length>10000) fail();
  for(const [id,file] of Object.entries(p.files)){
    if(!validId(id) || !file || file.id !== id || typeof file.name !== 'string' || typeof file.title !== 'string' || typeof file.text !== 'string' || !file.name.endsWith('.txt') || file.name !== safeName(file.name) || file.text.length>10000000) fail();
  }
  const filenames = Object.values(p.files).map(f=>f.name.toLocaleLowerCase('pl'));
  if(new Set(filenames).size!==filenames.length)fail();
  for(const n of p.nodes){if(!n || !validId(n.id) || nodes.has(n.id) || typeof n.title!=='string' || !['root',...Object.keys(NODE_TYPES)].includes(n.type) || (n.fileId && !Object.hasOwn(p.files,n.fileId)))fail();nodes.set(n.id,n);}
  if(p.nodes.filter(n=>n.type==='root').length!==1)fail();
  for(const n of p.nodes){
    if(n.type==='root'){if(n.parent!==null)fail();continue;}
    const seen=new Set([n.id]);let next=n;
    while(next.parent!==null){if(!nodes.has(next.parent) || seen.has(next.parent))fail();seen.add(next.parent);next=nodes.get(next.parent);}
    if(next.type!=='root')fail();
  }
  for(const list of [p.characters,p.places]){
    const ids=new Set();for(const entity of list){if(!entity || !validId(entity.id) || ids.has(entity.id) || typeof entity.name!=='string' || !entity.name.trim() || !Array.isArray(entity.aliases) || entity.aliases.some(a=>typeof a!=='string') || typeof entity.description!=='string')fail();ids.add(entity.id);}
  }
  if(p.characters.some(c=>!Object.hasOwn(GROUPS,c.group)))fail();
  p.whiteboard??=[];
  if(!Array.isArray(p.whiteboard)||p.whiteboard.length>10000)fail();
  const boardIds=new Set(),boardNames=new Set();let boardSize=0;
  for(const item of p.whiteboard){
    if(!item||!validId(item.id)||boardIds.has(item.id)||!['note','attachment'].includes(item.kind)||typeof item.name!=='string'||item.name!==safeName(item.name)||item.name.includes('..')||typeof item.title!=='string'||!item.title.trim()||item.title.length>200)fail();
    const name=item.name.toLocaleLowerCase('pl');if(boardNames.has(name))fail();boardIds.add(item.id);boardNames.add(name);
    if(item.kind==='note'){
      if(!item.name.endsWith('.txt')||typeof item.text!=='string'||item.text.length>10000000)fail();
      boardSize+=new TextEncoder().encode(item.text).length;
    }else{
      if(typeof item.data!=='string'||item.data.length>Math.ceil(MAX_PROJECT_BYTES/3)*4||item.data.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(item.data)||typeof item.mime!=='string'||item.mime.length>200)fail();
      boardSize+=item.data.length/4*3-(item.data.endsWith('==')?2:item.data.endsWith('=')?1:0);
    }
    if(boardSize>MAX_PROJECT_BYTES)fail();
  }
  // Version 1 projects created before scene notes remain readable.
  if(p.notes===undefined)p.notes=[];
  if(!Array.isArray(p.notes) || p.notes.length>20000)fail();
  const noteIds=new Set();
  for(const note of p.notes){
    if(!note || !validId(note.id) || noteIds.has(note.id) || !Object.hasOwn(p.files,note.fileId) || typeof note.text!=='string' || !note.text.trim() || note.text.length>10000 || typeof note.createdAt!=='string' || typeof note.updatedAt!=='string' || !Number.isFinite(Date.parse(note.createdAt)) || !Number.isFinite(Date.parse(note.updatedAt)))fail();
    noteIds.add(note.id);
    if(note.anchor!==null){const a=note.anchor;if(!a || !Number.isSafeInteger(a.start) || !Number.isSafeInteger(a.end) || a.start<0 || a.end<a.start || typeof a.quote!=='string' || !a.quote.trim() || a.quote.length>10000000 || typeof a.prefix!=='string' || typeof a.suffix!=='string' || a.prefix.length>40 || a.suffix.length>40 || typeof a.orphaned!=='boolean' || (!a.orphaned&&a.end===a.start))fail();}
  }
  p.activeFile = Object.hasOwn(p.files,p.activeFile) ? p.activeFile : Object.keys(p.files)[0] || null;
  p.revision = Number.isSafeInteger(p.revision) ? p.revision : 0;
  p.kind = typeof p.kind==='string' ? p.kind : t('kind.novel');
  delete p.drive; // Ignore legacy device bindings when reading portable data.
  p.researchFolders??=[];
  if(!Array.isArray(p.researchFolders)||p.researchFolders.length>2000)fail();
  const folders=new Map();
  for(const folder of p.researchFolders){
    if(!folder||!validId(folder.id)||folders.has(folder.id)||!['characters','places'].includes(folder.kind)||typeof folder.title!=='string'||!folder.title.trim()||folder.title.length>150||typeof folder.description!=='string'||folder.description.length>10000000)fail();
    folders.set(folder.id,folder);
  }
  for(const folder of p.researchFolders){const seen=new Set([folder.id]);let current=folder;while(current.parent!==null){current=folders.get(current.parent);if(!current||current.kind!==folder.kind||seen.has(current.id)||seen.size>=100)fail();seen.add(current.id);}}
  for(const kind of ['characters','places'])for(const card of p[kind])if(card.folderId!==undefined&&folders.get(card.folderId)?.kind!==kind)fail();
  if(p.scrivener!==undefined){
    const mapping=p.scrivener;
    if(!mapping||![1,2].includes(mapping.version)||!Array.isArray(mapping.entries)||mapping.entries.length>2000)fail();
    const names=new Set();for(const entry of mapping.entries){
      if(!entry||!validScrivenerPath(entry.name)||names.has(entry.name.toLocaleLowerCase('pl'))||!validId(entry.nodeId)||!SCRIVENER_ROLES.includes(entry.role)||entry.fileId!==null&&!validId(entry.fileId)||mapping.version===1&&(entry.name.includes('/')||!entry.name.toLowerCase().endsWith('.txt')||!['part','chapter','scene','folder'].includes(entry.role))||mapping.version===2&&!['txt','rtf'].includes(entry.format))fail();names.add(entry.name.toLocaleLowerCase('pl'));
    }
    // Export only identities, never device paths or handles.
    if(mapping.otherFolderId!==undefined&&!validId(mapping.otherFolderId))fail();
    p.scrivener={version:mapping.version,...(mapping.otherFolderId?{otherFolderId:mapping.otherFolderId}:{}),entries:mapping.entries.map(({name,nodeId,fileId,role,format})=>({name,nodeId,fileId,role,...(mapping.version===2?{format}:{})}))};
  }
  return p;
}
export function projectEntries(project) {
  const {drive,files,characters,places,notes=[],whiteboard=[],activeFile,...metadata}=project;
  return [{name:'projekt.json',text:JSON.stringify({...metadata,activeFile,whiteboard:whiteboard.map(({text,data,...item})=>item),files:Object.fromEntries(Object.entries(files).map(([id,f])=>[id,{...f,text:undefined}]))},null,2)},
    {name:'bohaterowie.txt',text:JSON.stringify(characters,null,2)},
    {name:'miejsca.txt',text:JSON.stringify(places,null,2)},
    {name:'notatki.txt',text:JSON.stringify(notes,null,2)},
    ...Object.values(files).map(f=>({name:`teksty/${f.name}`,text:f.text})),
    ...whiteboard.map(item=>item.kind==='note'?{name:`whiteboard/${item.name}`,text:item.text}:{name:`whiteboard/${item.name}`,bytes:base64ToBytes(item.data),mime:item.mime})];
}
export function fromEntries(entries){
  const map=new Map();
  for(const entry of entries){if(map.has(entry.name))throw new Error(t('archive.paths'));map.set(entry.name,entry);}
  const text=name=>{const entry=map.get(name);if(!entry)throw new Error(t('archive.missingFile',{name}));return entry.text??new TextDecoder('utf-8',{fatal:true}).decode(entry.bytes);};
  if(!map.has('projekt.json'))throw new Error(t('archive.noManifest'));
  const p=JSON.parse(text('projekt.json'));
  p.characters=JSON.parse(text('bohaterowie.txt'));p.places=JSON.parse(text('miejsca.txt'));
  p.notes=map.has('notatki.txt')?JSON.parse(text('notatki.txt')):p.notes||[];
  for(const f of Object.values(p.files||{}))f.text=text(`teksty/${f.name}`);
  if(p.whiteboard!==undefined&&!Array.isArray(p.whiteboard))throw new Error(t('archive.invalidProject'));
  for(const item of p.whiteboard||[]){
    const path=`whiteboard/${item.name}`,entry=map.get(path);
    if(!entry)throw new Error(t('archive.missingFile',{name:path}));
    if(item.kind==='note')item.text=text(path);
    else item.data=bytesToBase64(entry.bytes??new TextEncoder().encode(entry.text));
  }
  return validateProject(p);
}
