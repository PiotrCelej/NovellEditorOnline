'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {dialog}=require('electron');
const {ScrivenerStore}=require('./scrivener-store.cjs');
const {readScrivenerProject}=require('./scrivener-project.cjs');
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
    const projectSource=path.join(directory,'Novel.scriv'),ids=Array.from({length:7},()=>crypto.randomUUID().toUpperCase());
    await fs.mkdir(path.join(projectSource,'Files','Data'),{recursive:true});
    const item=(i,title,type,children='')=>`<BinderItem UUID="${ids[i]}" Type="${type}"><Title>${title}</Title><Children>${children}</Children></BinderItem>`;
    const manifest='<ScrivenerProject><Binder>'+item(0,'Manuscript','DraftFolder',item(1,'Część I','Folder',item(2,'Rozdział 1','Folder',item(3,'Scena','Text'))))+item(4,'Characters','Folder',item(5,'Zuri - dziecko','Text'))+item(6,'Places','Folder')+'</Binder></ScrivenerProject>';
    await fs.writeFile(path.join(projectSource,'Novel.scrivx'),manifest);
    for(const [i,text] of [[3,'Scena z projektu'],[5,'Zuri']]){await fs.mkdir(path.join(projectSource,'Files','Data',ids[i]));await fs.writeFile(path.join(projectSource,'Files','Data',ids[i],'content.rtf'),`{\\rtf1\\ansi ${text}}`);}
    await fs.writeFile(path.join(projectSource,'Files','Data',ids[5],'synopsis.txt'),'Bohaterka z krótkiego opisu.');
    const read=await readScrivenerProject(projectSource);assert.equal(read.files.length,4);assert.equal(read.label,'Novel.scriv');
    const sourceHashes=read.files.map(file=>[file.name,hash(Buffer.from(file.base64,'base64'))]);
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[projectSource]});
    await window.webContents.executeJavaScript("document.querySelector('[data-action=scrivener-menu]').click();document.querySelector('[data-action=scrivener-project-import]').click()");
    await wait(window,"document.querySelector('[name=scrivenerProjectTitle]')!==null");
    await window.webContents.executeJavaScript("document.querySelector('#dialog form').requestSubmit()");
    await wait(window,"!document.querySelector('#dialog').open");
    const imported=await store.getState({key:'project'});assert.equal(imported.nodes.length,4);assert.equal(imported.characters[0].name,'Zuri');assert.equal(imported.characters[0].description,'Bohaterka z krótkiego opisu.');assert.equal(Object.hasOwn(imported,'scrivener'),false);
    for(const [name,digest] of sourceHashes)assert.equal(hash(await fs.readFile(path.join(projectSource,...name.split('/')))),digest);
    await window.webContents.reload();await wait(window,"document.querySelector('#app')?.getAttribute('aria-busy')==='false'");
    assert.equal((await store.getState({key:'project'})).characters[0].name,'Zuri');
  }finally{dialog.showOpenDialog=originalPicker;}
}
module.exports={run};
