import {t} from './i18n.js';

// Fullscreen is optional. The writing layout and edge controls also work without it.
export function createFocusMode({app,editor,button,chrome,edge,notify}){
  let active=false,ownsFullscreen=false,pending=false,hideTimer;
  const visible=()=>chrome.matches(':hover, :focus-within') || document.querySelector('#dialog').open;
  const hide=()=>{clearTimeout(hideTimer);if(active&&!visible()){app.classList.remove('focus-tools-visible');edge.setAttribute('aria-expanded','false');}};
  const hideLater=()=>{clearTimeout(hideTimer);hideTimer=setTimeout(hide,220);};
  function reveal(){if(active){clearTimeout(hideTimer);app.classList.add('focus-tools-visible');edge.setAttribute('aria-expanded','true');}}
  function updateLabels(){button.setAttribute('aria-pressed',String(active));button.setAttribute('aria-label',t(active?'focus.exit':'focus.enter'));button.title=t(active?'focus.exit':'focus.enter');edge.setAttribute('aria-expanded',String(app.classList.contains('focus-tools-visible')));}
  function layout(value){
    active=value;clearTimeout(hideTimer);app.classList.toggle('focus-mode',value);app.classList.remove('focus-tools-visible','sidebar-open');updateLabels();
  }
  async function exit(){
    layout(false);
    if(ownsFullscreen&&document.fullscreenElement){ownsFullscreen=false;try{await document.exitFullscreen();}catch{/* The browser may already have exited. */}}
    editor.focus({preventScroll:true});
  }
  async function enter(){
    layout(true);editor.focus({preventScroll:true});
    if(document.fullscreenElement)return;
    if(!document.documentElement.requestFullscreen || !document.fullscreenEnabled){notify(t('focus.fallback'));return;}
    pending=true;
    try{
      await document.documentElement.requestFullscreen({navigationUI:'hide'});ownsFullscreen=true;
      if(!active){ownsFullscreen=false;if(document.fullscreenElement)await document.exitFullscreen();}
    }catch{if(active)notify(t('focus.fallback'));}
    finally{pending=false;}
  }
  async function toggle(){if(active)await exit();else if(!pending)await enter();}
  document.addEventListener('fullscreenchange',()=>{if(ownsFullscreen&&!document.fullscreenElement){ownsFullscreen=false;layout(false);}});
  edge.addEventListener('pointerenter',reveal);
  edge.addEventListener('pointerleave',event=>{if(event.pointerType==='mouse')hideLater();});
  edge.addEventListener('click',reveal);
  chrome.addEventListener('pointerenter',reveal);
  chrome.addEventListener('pointerleave',hideLater);
  chrome.addEventListener('focusin',reveal);
  chrome.addEventListener('focusout',hideLater);
  editor.addEventListener('focus',hideLater);
  editor.addEventListener('pointerdown',hide);
  editor.addEventListener('keydown',()=>{if(active){app.classList.remove('focus-tools-visible');edge.setAttribute('aria-expanded','false');}});
  document.querySelector('#dialog').addEventListener('close',hideLater);
  return {toggle,exit,reveal,updateLabels};
}
