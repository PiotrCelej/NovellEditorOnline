'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {validEntry}=require('./native-store.cjs');
const {loopback}=require('./oauth.cjs');
async function wait(window,expression){
  const until=Date.now()+30000;
  while(Date.now()<until){if(await window.webContents.executeJavaScript(expression))return;await new Promise(resolve=>setTimeout(resolve,100));}
  throw Error('Desktop smoke timeout: '+expression);
}
async function run(window,store,directory){
  await fs.mkdir(directory,{recursive:true});
  await wait(window,"document.querySelector('#app')?.getAttribute('aria-busy')==='false' && document.querySelector('#save-status').textContent.includes('Zapisano')");
  assert.equal(await window.webContents.executeJavaScript("typeof require==='undefined' && typeof process==='undefined'"),true);
  const before=await store.getState({key:'project'});
  await window.webContents.executeJavaScript(`document.querySelector('[data-action="add-whiteboard"]').click();document.querySelector('[name="title"]').value='Native research';document.querySelector('[name="whiteboardText"]').value='Zażółć gęślą jaźń 🪶';document.querySelector('#dialog form').requestSubmit();`);
  await wait(window,"!document.querySelector('#dialog').open");
  await window.webContents.executeJavaScript(`(()=>{const transfer=new DataTransfer();transfer.items.add(new File([new Uint8Array([0,255,128,13,10])],'native.bin'));const input=document.querySelector('#import-attachments');input.files=transfer.files;input.dispatchEvent(new Event('change'));})()`);
  await wait(window,"document.querySelectorAll('[data-action=whiteboard-open]').length===2");
  await window.webContents.executeJavaScript('window.atramentFlush()');
  const after=await store.getState({key:'project'}),root=path.join(store.projectsRoot,after.id);
  assert.deepEqual(after.files,before.files);assert.deepEqual(after.nodes,before.nodes);
  assert.equal(await fs.readFile(path.join(root,'whiteboard','Native research.txt'),'utf8'),'Zażółć gęślą jaźń 🪶');
  assert.deepEqual(await fs.readFile(path.join(root,'whiteboard','native.bin')),Buffer.from([0,255,128,13,10]));
  assert.equal(JSON.parse(await fs.readFile(path.join(root,'projekt.json'),'utf8')).whiteboard.length,2);
  for(const filename of ['../bad','whiteboard/../../bad','whiteboard/a/b','whiteboard/bad\\file','/absolute'])assert.equal(validEntry(filename),false);
  await assert.rejects(store.saveProject({projectId:'../bad',entries:[]}));
  await assert.rejects(store.saveProject({projectId:after.id,entries:[{name:'../bad',text:'bad'}]}));
  await store.backup({project:after});assert.equal((await store.listBackups())[0].project.whiteboard.length,2);
  await window.webContents.reload();
  await wait(window,"document.querySelectorAll('[data-action=whiteboard-open]').length===2 && document.querySelector('#app').getAttribute('aria-busy')==='false'");
  // Validate OAuth state handling on loopback without a real account or network API.
  const flow=await loopback();
  try{
    const rejected=await fetch(flow.redirect+'?state=wrong&code=invalid');assert.equal(rejected.status,400);
    const accepted=await fetch(flow.redirect+'?state='+flow.state+'&code=test-code');assert.equal(accepted.status,200);assert.equal(await flow.code,'test-code');
    assert.equal(flow.challenge.length,43);assert.ok(flow.verifier.length>=43);
  }finally{flow.close();}
  await fs.writeFile(path.join(directory,'result.json'),JSON.stringify({status:'PASS',checks:['native startup','renderer sandbox','native state','separate text files','binary bytes','project manifest','path validation','history','restart','OAuth state and PKCE'],projectPath:root},null,2));
}
module.exports={run};
