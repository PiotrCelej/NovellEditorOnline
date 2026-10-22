import {uid,newProject,uniqueFilename,validateProject,base64ToBytes,bytesToBase64} from './model.js';
import {decodeText} from './scrivener.js';
import {isNative,nativeRequest} from './native.js';
import {t} from './i18n.js';

const MAX_FILE=10*1024*1024,MAX_TOTAL=100*1024*1024,MAX_FILES=2000;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const dataPath=/^Files\/Data\/[a-f0-9-]{36}\/(?:content\.rtf|synopsis\.txt|notes\.rtf)$/i;
const fail=key=>{throw new Error(t('scrivenerProject.'+key));};
const cleanText=text=>text.replace(/<!?\$Scr_(?:H|Ps|Cs)::\d+>/g,'').replace(/\r\n?/g,'\n').replace(/\n{3,}/g,'\n\n').trim();

// Decode RTF as text, never as HTML. Font charsets matter for older Polish files.
export function readRTF(bytes){
  if(bytes.length>MAX_FILE)fail('limits');
  let source='';for(let i=0;i<bytes.length;i+=32768)source+=String.fromCharCode(...bytes.subarray(i,i+32768));
  if(!/^\{\\rtf1\b/.test(source))fail('invalidRTF');
  const page=Number(source.match(/\\ansicpg(\d+)/)?.[1]||1252),defaultFont=Number(source.match(/\\deff(\d+)/)?.[1]||0);
  const charsets={0:page,1:page,2:1252,77:'macintosh',128:'shift_jis',129:'euc-kr',134:'gbk',136:'big5',161:1253,162:1254,163:1258,177:1255,178:1256,186:1257,204:1251,222:'windows-874',238:1250};
  const fonts=new Map();for(const match of source.matchAll(/\{\\f(\d+)\b([^{}]*)/g)){const charset=match[2].match(/\\fcharset(\d+)/);if(charset)fonts.set(Number(match[1]),charsets[charset[1]]||page);}
  const decoders=new Map(),output=[],stack=[];let state={skip:false,hidden:false,uc:1,font:defaultFont},fallback=0,run=[],ignoredObjects=false,closed=false;
  const decoder=()=>{const code=fonts.get(state.font)||page,key=typeof code==='number'?(code===65001?'utf-8':'windows-'+code):code;if(!decoders.has(key)){try{decoders.set(key,new TextDecoder(key,{fatal:true}));}catch{fail('encoding');}}return decoders.get(key);};
  const flush=()=>{if(run.length){try{output.push(decoder().decode(new Uint8Array(run)));}catch{fail('encoding');}run=[];}};
  const emit=text=>{flush();if(!state.skip&&!state.hidden)output.push(text);};
  const character=byte=>{if(fallback){fallback--;return;}if(!state.skip&&!state.hidden)run.push(byte);};
  const destinations=new Set(['fonttbl','colortbl','stylesheet','info','pict','object','objdata','listtable','listoverridetable','revtbl','rsidtbl','generator','filetbl','datastore','themedata','colorschememapping','header','headerl','headerr','footer','footerl','footerr','fldinst','annotation','footnote','shp','shpinst','xmlnstbl']);
  const symbols={emdash:'—',endash:'–',bullet:'•',lquote:'‘',rquote:'’',ldblquote:'“',rdblquote:'”',tab:'\t',line:'\n',par:'\n\n',cell:'\t',row:'\n\n',page:'\n\n',sect:'\n\n'};
  const control=/([a-z]+)(-?\d+)? ?/iy;
  for(let i=0;i<source.length;){
    const char=source[i++];
    if(closed){if(!/\s/.test(char))fail('invalidRTF');continue;}
    if(char==='{'){flush();if(stack.length>=256)fail('limits');stack.push({...state});continue;}
    if(char==='}'){flush();if(!stack.length)fail('invalidRTF');state=stack.pop();if(!stack.length)closed=true;continue;}
    if(char==='\r'||char==='\n')continue;
    if(char!=='\\'){character(char.charCodeAt(0));continue;}
    const next=source[i++];if(next===undefined)fail('invalidRTF');
    if(next==="'"){const hex=source.slice(i,i+2);if(!/^[a-f0-9]{2}$/i.test(hex))fail('invalidRTF');character(parseInt(hex,16));i+=2;continue;}
    if(!/[a-z]/i.test(next)){
      if(next==='*'){flush();state.skip=true;}
      else if(next==='\\'||next==='{'||next==='}')character(next.charCodeAt(0));
      else if(next==='~'||next==='_'){if(fallback)fallback--;else emit(next==='~'?'\u00a0':'\u2011');}
      continue;
    }
    control.lastIndex=i-1;const match=control.exec(source);if(!match)fail('invalidRTF');i=control.lastIndex;
    const word=match[1].toLowerCase(),value=match[2]===undefined?null:Number(match[2]);flush();
    if(word==='bin'){if(!Number.isSafeInteger(value)||value<0||i+value>source.length)fail('invalidRTF');i+=value;continue;}
    if(destinations.has(word)){if(['pict','object','footnote','annotation','shp'].includes(word))ignoredObjects=true;state.skip=true;continue;}
    if(word==='uc'){if(!Number.isInteger(value)||value<0||value>32)fail('invalidRTF');state.uc=value;}
    else if(word==='u'){if(!Number.isInteger(value)||value< -32768||value>65535)fail('invalidRTF');emit(String.fromCharCode((value+65536)%65536));fallback=state.uc;}
    else if(word==='f'&&value!==null)state.font=value;
    else if(word==='v')state.hidden=value!==0;
    else if(word==='plain'){state.font=defaultFont;state.hidden=false;}
    else if(Object.hasOwn(symbols,word)){if(fallback)fallback--;else emit(symbols[word]);}
  }
  flush();if(stack.length||!closed)fail('invalidRTF');
  return {text:cleanText(output.join('')),ignoredObjects};
}

export async function chooseScrivenerProject(){
  if(isNative){const result=await nativeRequest('scrivenerProjectChoose');if(!result)throw new DOMException('Canceled','AbortError');return result;}
  if(!window.showDirectoryPicker)fail('pickerUnsupported');
  const root=await window.showDirectoryPicker({id:'atrament-scrivener-project',mode:'read'}),files=[];let total=0;
  async function add(handle,name){const file=await handle.getFile();if(file.size>MAX_FILE||files.length>=MAX_FILES||(total+=file.size)>MAX_TOTAL)fail('limits');const bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length>MAX_FILE)fail('limits');files.push({name,base64:bytesToBase64(bytes)});}
  for await(const [name,entry] of root.entries())if(entry.kind==='file'&&/\.scrivx$/i.test(name))await add(entry,name);
  if(files.length!==1)fail('manifest');
  let data;try{data=await (await root.getDirectoryHandle('Files')).getDirectoryHandle('Data');}catch{fail('data');}
  for await(const [id,entry] of data.entries()){
    if(entry.kind!=='directory'||!UUID.test(id))continue;
    for await(const [name,file] of entry.entries())if(file.kind==='file'&&/^(content\.rtf|synopsis\.txt|notes\.rtf)$/i.test(name))await add(file,`Files/Data/${id}/${name}`);
  }
  return {label:root.name,files};
}

function projectFiles(files){
  if(!Array.isArray(files)||files.length>MAX_FILES)fail('limits');
  const result=new Map();let total=0;
  for(const file of files){
    if(typeof file.name!=='string'||(!/^[^/\\\x00-\x1f]+\.scrivx$/i.test(file.name)&&!dataPath.test(file.name))||typeof file.base64!=='string')fail('invalid');
    const key=file.name.toLowerCase();if(result.has(key)||file.base64.length>Math.ceil(MAX_FILE/3)*4)fail('invalid');
    const bytes=base64ToBytes(file.base64);total+=bytes.length;if(bytes.length>MAX_FILE||total>MAX_TOTAL)fail('limits');result.set(key,bytes);
  }
  return result;
}
const children=node=>Array.from(node?.children||[]).filter(child=>child.tagName==='BinderItem');
const direct=(node,tag)=>Array.from(node?.children||[]).find(child=>child.tagName===tag);
const titleOf=node=>direct(node,'Title')?.textContent.trim()||t('scrivenerProject.untitled');
const fields=new Set(['Role in Story:','Goal:','Physical Description:','Personality:','Occupation:','Habits/Mannerisms:','Background:','Internal Conflicts:','External Conflicts:','Notes:','Related Characters:','Season:','Unique Features:','Description:','Sights:','Sounds:','Smell:']);
function cardDescription(text,name){
  const lines=text.split('\n'),kept=[];
  for(let i=0;i<lines.length;i++){
    const line=lines[i].trim();if(/^(Age\s*[•·]\s*Location|Location|Character Name|Name of Setting)$/.test(line)||line===name)continue;
    if(fields.has(line)){let next=i+1;while(next<lines.length&&!lines[next].trim())next++;if(next===lines.length||fields.has(lines[next].trim()))continue;}
    kept.push(lines[i]);
  }
  return cleanText(kept.join('\n'));
}
const markdownText=text=>text.replace(/\\/g,'\\\\').replace(/([*_])/g,'\\$1').replace(/^(#{1,6}) /gm,'\\$1 ');

export function inspectScrivenerProject(selection){
  const files=projectFiles(selection.files),manifests=[...files.keys()].filter(name=>/\.scrivx$/i.test(name));if(manifests.length!==1)fail('manifest');
  const xml=decodeText(files.get(manifests[0])).text;if(/<!DOCTYPE|<!ENTITY/i.test(xml))fail('invalid');
  const document=new DOMParser().parseFromString(xml,'application/xml');if(document.querySelector('parsererror')||document.documentElement.tagName!=='ScrivenerProject')fail('invalid');
  const binder=direct(document.documentElement,'Binder'),roots=children(binder),drafts=roots.filter(node=>node.getAttribute('Type')==='DraftFolder');if(drafts.length!==1)fail('draft');
  const warnings=[],nodes=[],characters=[],places=[],seen=new Set();
  function identity(node){const id=node.getAttribute('UUID');if(!UUID.test(id)||seen.has(id.toLowerCase()))fail('invalid');seen.add(id.toLowerCase());return id;}
  function content(node,id,filename='content.rtf'){
    const bytes=files.get(`files/data/${id}/${filename}`.toLowerCase());if(!bytes){if(filename==='content.rtf'&&node.getAttribute('Type')==='Text')warnings.push({key:'missingContent',title:titleOf(node)});return '';}
    if(filename.endsWith('.txt'))return cleanText(decodeText(bytes).text);
    try{const result=readRTF(bytes);if(result.ignoredObjects)warnings.push({key:'objects',title:titleOf(node)});return result.text;}catch(error){throw new Error(`${titleOf(node)} (${filename}): ${error.message}`);}
  }
  function visitDraft(node,parent,depth){
    if(depth>100||nodes.length>=10000)fail('limits');const id=identity(node),type=node.getAttribute('Type'),nested=children(direct(node,'Children'));
    if(!['Text','Folder'].includes(type)){warnings.push({key:'unsupported',title:titleOf(node)});return;}
    nodes.push({sourceId:id,parent,title:titleOf(node),type:type==='Text'?'scene':nested.some(child=>child.getAttribute('Type')==='Folder')?'part':'chapter',text:content(node,id),synopsis:content(node,id,'synopsis.txt'),notes:content(node,id,'notes.rtf')});
    for(const child of nested)visitDraft(child,id,depth+1);
  }
  for(const node of children(direct(drafts[0],'Children')))visitDraft(node,null,0);
  function visitCards(node,kind,depth){
    if(depth>100)fail('limits');const id=identity(node),type=node.getAttribute('Type');
    if(type==='Text'){
      const title=titleOf(node),text=content(node,id),synopsis=content(node,id,'synopsis.txt'),notes=content(node,id,'notes.rtf');
      const first=text.split('\n')[0].trim(),fromContent=first&&!/^(Character Name|Name of Setting)$/.test(first)&&first.length<=150;
      const names=(fromContent?first:title.split(/\s+[-–—]\s+/)[0]).split(/\s*\/\s*/).map(value=>value.trim()).filter(Boolean),name=names[0]||title;
      const aliases=names.slice(1);if(kind==='characters'&&/^\p{L}+\s+\p{L}+$/u.test(name))aliases.push(name.split(/\s+/)[0]);
      const description=[cardDescription(text,fromContent?first:name),synopsis,notes].filter(Boolean).join('\n\n');
      (kind==='characters'?characters:places).push({sourceId:id,name,aliases:[...new Set(aliases)].filter(alias=>alias!==name),description});
    }
    for(const child of children(direct(node,'Children')))visitCards(child,kind,depth+1);
  }
  for(const root of roots){
    if(root===drafts[0]||['TrashFolder','ResearchFolder'].includes(root.getAttribute('Type')))continue;
    const title=titleOf(root).toLowerCase(),kind=/^(characters|bohaterowie|postacie)$/.test(title)?'characters':/^(places|locations|miejsca|lokacje)$/.test(title)?'places':null;
    if(kind)visitCards(root,kind,0);
  }
  if(!nodes.length)fail('empty');
  return {title:(selection.label||manifests[0]).replace(/\.scrivx?$/i,'').slice(0,200),nodes,characters,places,warnings};
}

export function importScrivenerProject(source,title,roles={}){
  if(typeof title!=='string'||!title.trim()||title.trim().length>200)throw new Error(t('title.required'));
  const project=newProject(title.trim());project.files={};project.nodes=project.nodes.filter(node=>node.type==='root');const root=project.nodes[0].id,ids=new Map(source.nodes.map(node=>[node.sourceId,uid()]));
  for(const item of source.nodes){
    const type=item.type==='scene'?'scene':roles[item.sourceId]||item.type;if(!['part','chapter','scene','folder'].includes(type))fail('invalid');
    const node={id:ids.get(item.sourceId),parent:item.parent?ids.get(item.parent):root,type,title:item.title};
    if(type==='scene'||item.text||item.synopsis||item.notes){const id=uid();node.fileId=id;project.files[id]={id,name:uniqueFilename(project,item.title),title:item.title,text:markdownText(item.text)};
      const text=[item.synopsis,item.notes].filter(Boolean).join('\n\n'),date=new Date().toISOString();
      for(let offset=0;offset<text.length;offset+=10000)project.notes.push({id:uid(),fileId:id,text:text.slice(offset,offset+10000),createdAt:date,updatedAt:date,anchor:null});}
    project.nodes.push(node);
  }
  project.characters=source.characters.map(({name,aliases,description})=>({id:uid(),name,aliases:[...aliases],description,group:'secondary'}));
  project.places=source.places.map(({name,aliases,description})=>({id:uid(),name,aliases:[...aliases],description}));
  project.activeFile=project.nodes.find(node=>node.type==='scene'&&node.fileId)?.fileId||Object.keys(project.files)[0]||null;
  return validateProject(project);
}
