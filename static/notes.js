import {escapeHTML as esc} from './model.js';
import {t,locale} from './i18n.js';

function context(anchor,text){anchor.prefix=text.slice(Math.max(0,anchor.start-40),anchor.start);anchor.suffix=text.slice(anchor.end,anchor.end+40);}
export function rebaseNotes(notes,fileId,before,after){
  if(before===after)return;
  let start=0;while(start<before.length&&start<after.length&&before[start]===after[start])start++;
  let oldEnd=before.length,newEnd=after.length;
  while(oldEnd>start&&newEnd>start&&before[oldEnd-1]===after[newEnd-1]){oldEnd--;newEnd--;}
  const delta=newEnd-oldEnd;
  for(const note of notes){
    const a=note.anchor;if(note.fileId!==fileId||!a)continue;
    if(a.orphaned){
      // Reattach only an unambiguous quote with its original surrounding context.
      const candidates=[];let index=after.indexOf(a.quote);
      while(index!==-1){
        if((a.prefix||a.suffix)?after.slice(Math.max(0,index-a.prefix.length),index)===a.prefix&&after.slice(index+a.quote.length,index+a.quote.length+a.suffix.length)===a.suffix:index===a.start)candidates.push(index);
        index=after.indexOf(a.quote,index+1);
      }
      if(candidates.length===1){a.start=candidates[0];a.end=a.start+a.quote.length;a.orphaned=false;context(a,after);}
      continue;
    }
    if(oldEnd<=a.start){a.start+=delta;a.end+=delta;}
    else if(start<a.end){
      if(start<=a.start&&oldEnd>=a.end){a.orphaned=true;continue;}
      a.start=a.start<=start?a.start:start;
      a.end=a.end>=oldEnd?a.end+delta:newEnd;
      if(a.end<=a.start){a.orphaned=true;continue;}
    }
    a.quote=after.slice(a.start,a.end);context(a,after);
  }
}

export class NotesPanel{
  constructor({app,workspace,panel,list,separator,toggle,getProject,getSettings,savePreferences,isLocked,report}){
    Object.assign(this,{app,workspace,panel,list,separator,toggle,getProject,getSettings,savePreferences,isLocked,report});
    let drag=null;
    const finish=event=>{if(drag?.pointerId!==event.pointerId)return;drag=null;app.classList.remove('notes-resizing');if(separator.hasPointerCapture(event.pointerId))separator.releasePointerCapture(event.pointerId);savePreferences().catch(report);};
    separator.addEventListener('pointerdown',event=>{if(isLocked()||event.button!==0)return;event.preventDefault();drag={pointerId:event.pointerId,x:event.clientX,width:panel.getBoundingClientRect().width};separator.setPointerCapture(event.pointerId);app.classList.add('notes-resizing');});
    separator.addEventListener('pointermove',event=>{if(drag?.pointerId===event.pointerId)this.resize(drag.width+drag.x-event.clientX);});
    for(const name of ['pointerup','pointercancel','lostpointercapture'])separator.addEventListener(name,finish);
    separator.addEventListener('keydown',event=>{
      if(isLocked()||!['ArrowLeft','ArrowRight','Home','End','Enter'].includes(event.key))return;
      event.preventDefault();const {min,max}=this.limits(),current=Number(separator.getAttribute('aria-valuenow')),step=event.shiftKey?48:16;
      this.resize(event.key==='Home'?min:event.key==='End'?max:event.key==='Enter'?300:current+(event.key==='ArrowLeft'?step:-step));savePreferences().catch(report);
    });
    separator.addEventListener('dblclick',()=>{if(!isLocked()){this.resize(300);savePreferences().catch(report);}});
    window.addEventListener('resize',()=>this.layout());
    // Focus mode changes available width without necessarily resizing the viewport.
    this.observer=new ResizeObserver(()=>this.layout());this.observer.observe(workspace);
  }
  limits(){const width=this.workspace.clientWidth,min=width<500?140:180;return {min,max:Math.max(min,Math.min(480,Math.round(width*.65),width-(width<500?160:240)))};}
  resize(width){const {min,max}=this.limits();this.getSettings().notesWidth=Math.round(Math.max(min,Math.min(max,width)));this.layout();}
  layout(){
    const settings=this.getSettings(),open=!!settings.notesOpen,{min,max}=this.limits(),width=Math.round(Math.max(min,Math.min(max,Number.isFinite(settings.notesWidth)?settings.notesWidth:300)));
    this.app.classList.toggle('notes-open',open);this.panel.hidden=!open;this.workspace.style.setProperty('--notes-width',`${width}px`);
    this.toggle.setAttribute('aria-pressed',String(open));this.toggle.setAttribute('aria-expanded',String(open));this.toggle.title=t(open?'notes.hide':'notes.show');
    this.separator.setAttribute('aria-valuemin',min);this.separator.setAttribute('aria-valuemax',max);this.separator.setAttribute('aria-valuenow',width);this.separator.setAttribute('aria-valuetext',t('sidebar.pixels',{count:width}));
  }
  render(){
    const project=this.getProject();if(!project)return;
    const file=project.files[project.activeFile],notes=(project.notes||[]).filter(note=>note.fileId===project.activeFile),scroll=this.list.scrollTop;
    document.querySelector('#notes-scene').textContent=file?.title||'';
    document.querySelector('#notes-count').textContent=notes.length;
    document.querySelector('#notes-add').disabled=!file;
    this.list.innerHTML=notes.map(note=>`<article class="note-card" data-note-id="${note.id}"><div class="note-card-heading"><span>${t(note.anchor?'notes.fragment':'notes.scene')}</span><div><button class="icon-button" data-action="note-edit" data-id="${note.id}" aria-label="${esc(t('notes.edit'))}" title="${esc(t('notes.edit'))}">✎</button><button class="icon-button" data-action="note-delete" data-id="${note.id}" aria-label="${esc(t('notes.delete'))}" title="${esc(t('notes.delete'))}">×</button></div></div>${note.anchor?`<button class="note-quote" data-action="note-jump" data-id="${note.id}" ${note.anchor.orphaned?'disabled':''} title="${esc(t('notes.jump'))}">${esc(note.anchor.quote)}</button>${note.anchor.orphaned?`<p class="note-orphaned">${t('notes.orphaned')}</p>`:''}`:''}<p class="note-text">${esc(note.text)}</p><time datetime="${esc(note.updatedAt)}">${esc(new Date(note.updatedAt).toLocaleString(locale(),{dateStyle:'short',timeStyle:'short'}))}</time></article>`).join('');
    this.list.scrollTop=scroll;this.layout();
  }
}
