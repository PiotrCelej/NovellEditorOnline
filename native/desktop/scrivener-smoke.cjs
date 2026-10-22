'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {dialog}=require('electron');
const {ScrivenerStore}=require('./scrivener-store.cjs');
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
async function run(window,store,directory,wait){
  const source=path.join(directory,'Scrivener fixture'),privateRoot=path.join(directory,'scrivener-test-data');await fs.mkdir(source);
  const sceneName='3 Zażółć [88].txt',original=Buffer.from('\ufeffOryginalna scena\r\n');
  for(const [name,bytes] of [['1 Akt [0].txt',Buffer.alloc(0)],['2 Rozdział [1].txt',Buffer.alloc(0)],[sceneName,original]])await fs.writeFile(path.join(source,name),bytes);
  const backend=new ScrivenerStore(privateRoot),first=await backend.bind('test-binding',source);assert.equal(first.files.length,3);
  const operation={name:sceneName,expectedHash:hash(original),base64:Buffer.from('Direct native write').toString('base64')};
  await assert.rejects(backend.write('test-binding',[operation,{name:'does-not-exist.txt',expectedHash:hash(original),base64:''}]));
  assert.deepEqual(await fs.readFile(path.join(source,sceneName)),original);
  await assert.rejects(backend.write('test-binding',[{...operation,name:'../escape.txt'}]));
  const saved=await backend.write('test-binding',[operation]);assert.deepEqual(saved.written,[sceneName]);
  await assert.rejects(backend.write('test-binding',[operation]),/changed/);
  const backups=await fs.readdir(path.join(privateRoot,'scrivener-backups'));assert.deepEqual(await fs.readFile(path.join(privateRoot,'scrivener-backups',backups[0],sceneName)),original);
  await fs.writeFile(path.join(source,sceneName),original);
  const originalPicker=dialog.showOpenDialog;
  try{
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[source]});
    await window.webContents.executeJavaScript("document.querySelector('[data-action=scrivener-menu]').click();document.querySelector('[data-action=scrivener-import]').click()");
    await wait(window,"document.querySelectorAll('[data-source-index]').length===3");
    await window.webContents.executeJavaScript("document.querySelector('#scrivener-suggest').click();const role=document.querySelector('.scrivener-role');role.value='part';role.dispatchEvent(new Event('change'));document.querySelector('#dialog form').requestSubmit()");
    await wait(window,"!document.querySelector('#dialog').open");
    const project=await store.getState({key:'project'});assert.equal(project.scrivener.entries.length,3);assert.equal(project.nodes.length,4);assert.equal(Object.keys(project.files).length,1);
    const binding=await store.getState({key:'scrivener-binding:'+project.id});assert.ok(binding);
    await window.webContents.executeJavaScript("const editor=document.querySelector('#editor');editor.textContent='Edycja natywna';editor.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));document.querySelector('.scrivener-controls [data-action=scrivener-save]').click()");
    await wait(window,"document.querySelector('input[name=file]')!==null");
    await window.webContents.executeJavaScript("document.querySelector('input[name=file]').checked=true;document.querySelector('#dialog form').requestSubmit()");
    await wait(window,"!document.querySelector('#dialog').open");
    assert.equal(await fs.readFile(path.join(source,sceneName),'utf8'),'\ufeffEdycja natywna');
    assert.deepEqual((await fs.readdir(source)).sort(),['1 Akt [0].txt','2 Rozdział [1].txt',sceneName].sort());
    assert.equal((await fs.stat(path.join(source,'1 Akt [0].txt'))).size,0);
    await window.webContents.reload();await wait(window,"document.querySelector('#app')?.getAttribute('aria-busy')==='false' && document.querySelector('.scrivener-controls [data-action=scrivener-save]')?.disabled===false");
    assert.equal((await store.getState({key:'project'})).scrivener.entries[2].name,sceneName);
  }finally{dialog.showOpenDialog=originalPicker;}
}
module.exports={run};
