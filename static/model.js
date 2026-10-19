import {t} from './i18n.js';
export const uid = () => crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
export const clone = value => structuredClone(value);
export const escapeHTML = text => String(text).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export const GROUPS = {main:'group.main', secondary:'group.secondary', minor:'group.minor'};
export const NODE_TYPES = {part:'node.part', chapter:'node.chapter', scene:'node.scene', folder:'node.folder'};
export const wordCount = text => (text.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu) || []).length;
export const safeName = name => name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/[. ]+$/,'').slice(0,100) || 'bez-nazwy';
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
    characters:[],places:[],notes:[],activeFile:file,drive:null};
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
  p.drive=null; // Device-specific account bindings and remote IDs are never trusted on import.
  return p;
}
export function projectEntries(project) {
  const {drive,files,characters,places,notes=[],activeFile,...metadata}=project;
  return [{name:'projekt.json',text:JSON.stringify({...metadata,activeFile,files:Object.fromEntries(Object.entries(files).map(([id,f])=>[id,{...f,text:undefined}]))},null,2)},
    {name:'bohaterowie.txt',text:JSON.stringify(characters,null,2)},
    {name:'miejsca.txt',text:JSON.stringify(places,null,2)},
    {name:'notatki.txt',text:JSON.stringify(notes,null,2)},
    ...Object.values(files).map(f=>({name:`teksty/${f.name}`,text:f.text}))];
}
export function fromEntries(entries){
  const map=new Map(entries.map(e=>[e.name,e.text]));
  if(!map.has('projekt.json'))throw new Error(t('archive.noManifest'));
  const p=JSON.parse(map.get('projekt.json'));
  p.characters=JSON.parse(map.get('bohaterowie.txt'));p.places=JSON.parse(map.get('miejsca.txt'));
  p.notes=map.has('notatki.txt')?JSON.parse(map.get('notatki.txt')):p.notes||[];
  for(const f of Object.values(p.files||{})){if(!map.has(`teksty/${f.name}`))throw new Error(t('archive.missingFile',{name:f.name}));f.text=map.get(`teksty/${f.name}`);}
  return validateProject(p);
}
