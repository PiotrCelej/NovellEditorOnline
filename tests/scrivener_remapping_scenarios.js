async()=>{
  const {decodeFiles,importScrivener,appendScrivenerFiles,reconcileScrivenerFiles,sourceText}=await import('/static/scrivener.js');
  const {SCRIVENER_ROLES}=await import('/static/scrivener-paths.js');
  const {bytesToBase64,clone}=await import('/static/model.js');
  let checks=0;const assert=(condition,message)=>{if(!condition)throw Error(message);checks++;};
  const files=await decodeFiles(SCRIVENER_ROLES.map((role,index)=>({name:`${index+1} ${role}.txt`,base64:bytesToBase64(new TextEncoder().encode('Text '+role))})));
  const rows=SCRIVENER_ROLES.map(role=>({role,title:role,parent:''})),project=importScrivener(files,rows,'All roles');
  project.characters[0].aliases=['Alias'];project.characters[0].group='main';
  const original=JSON.stringify(project);
  for(let index=0;index<rows.length;index++)for(const role of SCRIVENER_ROLES){
    const choices=rows.map(row=>({...row}));choices[index].role=role;
    const next=appendScrivenerFiles(project,files,choices,{remap:true}),entry=next.scrivener.entries[index];
    assert(entry.role===role&&entry.nodeId===project.scrivener.entries[index].nodeId,'Role conversion lost identity');
    assert(sourceText(next,entry)==='Text '+rows[index].role,'Role conversion lost source text');
    assert(next.scrivener.entries.length===files.length,'Role conversion duplicated mapping');
    const count=next.nodes.filter(item=>item.id===entry.nodeId).length+['characters','places','researchFolders','whiteboard'].reduce((sum,key)=>sum+next[key].filter(item=>item.id===entry.nodeId).length,0);
    assert(count===1,'Role conversion left a duplicate element');
    if(role===rows[index].role)assert(JSON.stringify(next.characters)===JSON.stringify(project.characters),'Unchanged character metadata lost');
  }
  assert(JSON.stringify(project)===original,'Remapping mutated the original project');
  const dirty=clone(project),sceneIndex=rows.findIndex(row=>row.role==='scene'),scene=dirty.scrivener.entries[sceneIndex];
  dirty.files[scene.fileId].text='Pending edit';
  const retained=appendScrivenerFiles(dirty,files,rows,{remap:true});
  assert(retained.files[scene.fileId].text==='Pending edit','Remapping replaced pending text with source snapshot');

  const nestedRows=rows.map(row=>({...row}));nestedRows[1].parent='0';nestedRows[3].parent='1';nestedRows[6].parent='4';
  const nested=importScrivener(files,nestedRows,'Children'),chapter=nested.scrivener.entries[1],part=nested.scrivener.entries[0];
  const detached=appendScrivenerFiles(nested,[files[1]],[{role:'note',title:'Chapter note',parent:''}],{remap:true});
  assert(detached.nodes.find(node=>node.id===nested.scrivener.entries[3].nodeId).parent===part.nodeId,'Unlisted child lost compatible ancestor');
  assert(!detached.files[chapter.fileId]&&detached.whiteboard.some(note=>note.id===chapter.nodeId),'Old structure element was not removed');
  const regrouped=appendScrivenerFiles(nested,[files[4]],[{role:'placeFolder',title:'New group',parent:''}],{remap:true});
  assert(!regrouped.characters[0].folderId,'Character retained incompatible folder');
  const cycleRows=nestedRows.map(row=>({...row}));cycleRows[0].parent='1';
  let rejected=false;try{appendScrivenerFiles(nested,files,cycleRows,{remap:true});}catch{rejected=true;}
  assert(rejected,'Remapping accepted a parent cycle');

  const extra=await decodeFiles([{name:'0 Extra.txt',base64:bytesToBase64(new TextEncoder().encode('Extra'))}]);
  const collision=appendScrivenerFiles(project,[...extra,...files],[{role:'scene',title:'scene',parent:''},...rows],{remap:true});
  assert(new Set(Object.values(collision.files).map(file=>file.name)).size===Object.keys(collision.files).length,'New source collided with a retained filename');
  const boardCollision=appendScrivenerFiles(project,[...extra,...files],[{role:'note',title:'note',parent:''},...rows],{remap:true});
  assert(new Set(boardCollision.whiteboard.map(note=>note.name)).size===boardCollision.whiteboard.length,'New note collided with a retained note');
  const {writeRTF}=await import('/static/scrivener-format.js'),richText='Literal **stars** and _underscores_\nNext line';
  const richFiles=await decodeFiles([{name:'Person.rtf',base64:bytesToBase64(writeRTF(richText))}]);
  const richProject=importScrivener(richFiles,[{role:'character',title:'Person',parent:''}],'RTF');
  const richScene=appendScrivenerFiles(richProject,richFiles,[{role:'scene',title:'Scene',parent:''}],{remap:true});
  assert(sourceText(richScene,richScene.scrivener.entries[0])===richText,'RTF conversion interpreted literal markup');
  const richCard=appendScrivenerFiles(richScene,richFiles,[{role:'character',title:'Person',parent:''}],{remap:true});
  assert(richCard.characters[0].description===richText,'RTF conversion back to a card lost text');

  const sources=async items=>decodeFiles(items.map(([name,text])=>({name,base64:bytesToBase64(new TextEncoder().encode(text))})));
  const oldFiles=await sources([['Draft/1 Chapter [10].txt',''],['Draft/2 Scene [20].txt','Scene'],['Draft/3 Plain.txt','Unique'],['Notes/4 Group [40].txt',''],['Notes/5 Person [50].txt','Person']]);
  const oldRows=[{role:'chapter',title:'Chapter',parent:''},{role:'scene',title:'Scene',parent:'0'},{role:'scene',title:'Plain',parent:'0'},{role:'characterFolder',title:'Group',parent:''},{role:'character',title:'Person',parent:'3'}];
  const oldProject=importScrivener(oldFiles,oldRows,'Renames'),snapshot=JSON.stringify(oldProject);
  const renamed=await sources([['Draft/8 New chapter [10].txt',''],['Draft/9 New scene [20].txt','Edited scene'],['Draft/3 New plain.txt','Unique'],['Notes/4 New group [40].txt',''],['Notes/5 New person [50].txt','Edited person']]);
  const reconciled=reconcileScrivenerFiles(oldProject,renamed);
  assert(JSON.stringify(oldProject)===snapshot,'Reconciliation mutated its input');
  assert(JSON.stringify(reconciled.nodes)===JSON.stringify(oldProject.nodes),'Renames changed the tree identities or hierarchy');
  assert(reconciled.scrivener.entries.every(entry=>renamed.some(file=>file.name===entry.name)),'Renames left stale paths');
  assert(JSON.stringify(reconciled.characters)===JSON.stringify(oldProject.characters),'Renames lost character metadata');
  assert(reconciled.scrivener.entries.every((entry,index)=>entry.fileId===oldProject.scrivener.entries[index].fileId),'Renames lost file identities');
  const deleted=reconcileScrivenerFiles(oldProject,[oldFiles[1],oldFiles[4]]),root=deleted.nodes.find(node=>node.type==='root').id;
  assert(deleted.scrivener.entries.length===2&&Object.keys(deleted.files).length===1,'Missing sources left empty files or mappings');
  assert(deleted.nodes.find(node=>node.id===oldProject.scrivener.entries[1].nodeId).parent===root,'Missing container left a dangling child');
  assert(!deleted.characters[0].folderId,'Missing research folder left a dangling card');
  assert(reconcileScrivenerFiles(oldProject,[]).scrivener.entries.length===0,'Empty snapshot left stale mappings');
  const distinct=await sources([['Draft/1 Old [1].txt','Same'],['Draft/2 New [2].txt','Same']]);
  const one=importScrivener([distinct[0]],[{role:'scene',title:'Old',parent:''}],'Distinct documents');
  assert(reconcileScrivenerFiles(one,[distinct[1]]).scrivener.entries.length===0,'Different document numbers were matched by content');
  const ambiguous=await sources([['Draft/1 Old.txt','Same'],['Draft/2 Old.txt','Same']]);
  const two=importScrivener(ambiguous,[{role:'scene',title:'First',parent:''},{role:'scene',title:'Second',parent:''}],'Ambiguous');
  assert(reconcileScrivenerFiles(two,await sources([['Draft/New.txt','Same']])).scrivener.entries.length===0,'Ambiguous content guessed an identity');
  const empty=importScrivener(await sources([['Empty.txt','']]),[{role:'chapter',title:'Empty',parent:''}],'Empty');
  assert(reconcileScrivenerFiles(empty,await sources([['Renamed.txt','']])).scrivener.entries.length===0,'Empty content guessed an identity');
  const legacy=clone(one);legacy.scrivener={version:1,entries:legacy.scrivener.entries.map(({format,...entry})=>({...entry,name:'Old.txt'}))};
  const moved=reconcileScrivenerFiles(legacy,await sources([['Draft/Moved.txt','Same']]));
  assert(moved.scrivener.version===2&&moved.scrivener.entries[0].fileId===one.scrivener.entries[0].fileId,'Legacy flat mapping failed to migrate with a renamed source');
  const duplicate=appendScrivenerFiles(oldProject,[renamed.find(file=>file.name.includes('[10]'))],[{role:'chapter',title:'Chapter',parent:''}]);
  const repaired=reconcileScrivenerFiles(duplicate,renamed);
  assert(repaired.nodes.filter(node=>node.type==='chapter').length===1,'Previously duplicated chapter was retained');
  assert(!repaired.files[oldProject.scrivener.entries[0].fileId],'Previously duplicated empty file was retained');
  return {checks};
}
