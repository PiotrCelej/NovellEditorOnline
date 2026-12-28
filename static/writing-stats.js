import {wordCount} from './model.js';
import {markdownToHTML} from './editor.js';
import {manuscriptFiles} from './manuscript.js';

// Use the device's calendar day, including its time zone and daylight saving time.
export function localDay(date=new Date()){
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
export function untilMidnight(now=new Date()){
  const next=new Date(now);next.setHours(24,0,0,0);
  return next-now;
}
export function sceneFileIds(project){
  const other=new Set((project.scrivener?.entries||[]).filter(entry=>entry.role==='other').map(entry=>entry.fileId));
  return new Set(project.nodes.filter(node=>node.type==='scene'&&project.files[node.fileId]&&!other.has(node.fileId)).map(node=>node.fileId));
}
// Count displayed text: inline formatting joins fragments, paragraphs and BR separate words.
export function sceneWordCount(markdown){
  // Headings and line breaks already delimit words. Only inline syntax can join them.
  if(!/[\\*_]/.test(markdown))return wordCount(markdown);
  const root=document.createElement('div');root.innerHTML=markdownToHTML(markdown);
  const text=node=>node.nodeType===Node.TEXT_NODE?node.textContent:node.nodeName==='BR'?'\n':[...node.childNodes].map(text).join('');
  return wordCount([...root.childNodes].map(text).join('\n'));
}
export function createWritingStats(){
  let cachedProject=null;
  const cache=new Map();
  function count(project,id,text){
    if(cachedProject!==project){cache.clear();cachedProject=project;}
    const entry=cache.get(id);
    if(entry?.text===text)return entry.count;
    const count=sceneWordCount(text);cache.set(id,{text,count});return count;
  }
  return {
    total(project){
      const ids=new Set(manuscriptFiles(project).map(file=>file.id));
      if(cachedProject===project)for(const id of cache.keys())if(!ids.has(id))cache.delete(id);
      let total=0;for(const id of ids)total+=count(project,id,project.files[id].text);
      return total;
    },
    recordEdit(project,fileId,before,after,date=new Date()){
      if(!manuscriptFiles(project).some(file=>file.id===fileId))return;
      const previous=count(project,fileId,before),next=count(project,fileId,after),delta=next-previous;
      if(!delta)return;
      project.writingStats??={goal:null,days:{}};
      const day=localDay(date);
      project.writingStats.days[day]=(project.writingStats.days[day]||0)+delta;
    }
  };
}
