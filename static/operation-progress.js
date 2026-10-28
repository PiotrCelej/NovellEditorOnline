import {t} from './i18n.js';

// Saves may overlap or run inside a sync. Each operation owns its own lifetime.
export function createOperationProgress(elements){
  const active=new Set();let hideTimer;
  function render(){
    clearTimeout(hideTimer);
    const current=[...active].sort((a,b)=>b.priority-a.priority||b.started-a.started)[0];
    if(!current){
      // Keep quick local saves visible for at least one short glance.
      hideTimer=setTimeout(()=>{for(const element of elements)element.hidden=true;},Math.max(0,450-(performance.now()-shownAt)));
      return;
    }
    for(const element of elements){
      element.hidden=false;
      const label=t(current.key),bar=element.querySelector('progress');
      element.querySelector('.operation-label').textContent=label;
      bar.setAttribute('aria-label',label);
      const determinate=Number.isFinite(current.total)&&current.total>0;
      element.querySelector('.operation-count').textContent=determinate?t('progress.files',{completed:current.completed,total:current.total}):'';
      if(determinate){bar.max=current.total;bar.value=current.completed;}
      else bar.removeAttribute('value');
    }
  }
  let shownAt=0;
  function start(key,priority=0,{automatic=false}={}){
    // Background work never changes or prolongs feedback for a manual operation.
    if(automatic)return {update(){},finish(){}};
    if(elements.every(element=>element.hidden))shownAt=performance.now();
    const operation={key,priority,started:performance.now()};active.add(operation);render();
    return {
      update(key,completed,total){if(!active.has(operation))return;Object.assign(operation,{key,completed,total});render();},
      finish(){active.delete(operation);render();}
    };
  }
  return {start,refresh:render};
}
