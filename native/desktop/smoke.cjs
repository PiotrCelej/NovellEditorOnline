'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {NativeStore,validEntry}=require('./native-store.cjs');
const {dialog}=require('electron');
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
  // Include another default project and a project with an individual folder.
  const extraEntries=id=>[{name:'projekt.json',text:JSON.stringify({id})},{name:'whiteboard/research.bin',base64:'AP+A'}];
  await store.saveProject({projectId:'another-project',entries:extraEntries('another-project')});
  const custom=path.join(directory,'custom');await fs.mkdir(custom);await store.setFolder('custom-project',custom);
  await store.saveProject({projectId:'custom-project',entries:extraEntries('custom-project')});
  await window.webContents.executeJavaScript("document.querySelector('#sidebar [data-action=settings]').click()");
  await wait(window,"document.querySelector('#projects-root-path')?.textContent.includes('projects')");
  assert.equal(await window.webContents.executeJavaScript("document.querySelector('#projects-root-path').textContent"),store.projectsRoot);
  const originalPicker=dialog.showOpenDialog;
  const selected=path.join(directory,'Wybrana lokalizacja 🪶');await fs.mkdir(selected);
  try{
    let canceled=false;
    dialog.showOpenDialog=async()=>{canceled=true;return {canceled:true,filePaths:[]};};
    await window.webContents.executeJavaScript("document.querySelector('[data-action=projects-root-choose]').click()");
    await wait(window,"!document.querySelector('[data-action=projects-root-choose]').disabled");
    assert.equal(canceled,true);assert.equal((await store.projectsLocation()).path,store.projectsRoot);
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[selected]});
    await window.webContents.executeJavaScript("document.querySelector('[data-action=projects-root-choose]').click()");
    await wait(window,"!document.querySelector('[data-action=projects-root-choose]').disabled");
    assert.equal((await store.projectsLocation()).path,await fs.realpath(selected));
    assert.equal(await window.webContents.executeJavaScript("document.querySelector('#projects-root-path').textContent"),await fs.realpath(selected));
  }finally{dialog.showOpenDialog=originalPicker;}
  const migrated=path.join(selected,after.id);
  assert.equal(await fs.readFile(path.join(migrated,'whiteboard','Native research.txt'),'utf8'),'Zażółć gęślą jaźń 🪶');
  assert.deepEqual(await fs.readFile(path.join(migrated,'whiteboard','native.bin')),Buffer.from([0,255,128,13,10]));
  assert.deepEqual(await fs.readFile(path.join(selected,'custom-project','whiteboard','research.bin')),Buffer.from([0,255,128]));
  assert.ok(await fs.stat(path.join(selected,'another-project','projekt.json')));
  assert.ok(await fs.stat(path.join(root,'projekt.json')));assert.ok(await fs.stat(path.join(custom,'custom-project','projekt.json')));
  const restarted=new NativeStore(store.dataRoot,store.projectsRoot);
  assert.equal((await restarted.projectsLocation()).path,await fs.realpath(selected));
  await restarted.saveProject({projectId:'future-project',entries:extraEntries('future-project')});
  assert.ok(await fs.stat(path.join(selected,'future-project','projekt.json')));
  const conflicting=path.join(directory,'conflicting');await fs.mkdir(path.join(conflicting,after.id),{recursive:true});
  await fs.writeFile(path.join(conflicting,after.id,'marker.txt'),'Keep existing files');
  await assert.rejects(store.dispatch('setProjectsRoot',{folder:conflicting}),error=>error.code==='PROJECTS_ROOT_CONFLICT');
  assert.equal((await store.projectsLocation()).path,await fs.realpath(selected));
  assert.equal(await fs.readFile(path.join(conflicting,after.id,'marker.txt'),'utf8'),'Keep existing files');
  const nested=path.join(migrated,'inside');await fs.mkdir(nested);
  await assert.rejects(store.dispatch('setProjectsRoot',{folder:nested}),error=>error.code==='PROJECTS_ROOT_INSIDE_PROJECT');
  assert.equal((await store.projectsLocation()).path,await fs.realpath(selected));
  await store.saveProject({projectId:'failing-project',entries:[{name:'projekt.json',text:JSON.stringify({id:'failing-project'})}]});
  const failingRoot=path.join(selected,'failing-project');
  await fs.symlink(migrated,path.join(failingRoot,'linked-folder'),process.platform==='win32'?'junction':'dir');
  const failedTarget=path.join(directory,'failed-copy');await fs.mkdir(failedTarget);
  await assert.rejects(store.dispatch('setProjectsRoot',{folder:failedTarget}),/symbolic links/);
  assert.equal((await store.projectsLocation()).path,await fs.realpath(selected));
  assert.deepEqual(await fs.readdir(failedTarget),[]);
  await window.webContents.executeJavaScript("document.querySelector('#dialog-close').click()");
  await window.webContents.reload();
  await wait(window,"document.querySelectorAll('[data-action=whiteboard-open]').length===2 && document.querySelector('#app').getAttribute('aria-busy')==='false'");
  // Validate OAuth state handling on loopback without a real account or network API.
  const flow=await loopback();
  try{
    const rejected=await fetch(flow.redirect+'?state=wrong&code=invalid');assert.equal(rejected.status,400);
    const accepted=await fetch(flow.redirect+'?state='+flow.state+'&code=test-code');assert.equal(accepted.status,200);assert.equal(await flow.code,'test-code');
    assert.equal(flow.challenge.length,43);assert.ok(flow.verifier.length>=43);
  }finally{flow.close();}
  await fs.writeFile(path.join(directory,'result.json'),JSON.stringify({status:'PASS',checks:['native startup','renderer sandbox','native state','separate text files','binary bytes','project manifest','path validation','history','restart','OAuth state and PKCE','projects location settings','canceled directory picker','copy all projects and individual locations','preserve original files','persist selected root across host instances','new projects in selected location','reject conflicts and nested destinations','copy failure keeps original location'],projectPath:migrated},null,2));
}
module.exports={run};
