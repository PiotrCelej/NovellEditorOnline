async()=>{
  const {decodeFiles,importScrivener,appendScrivenerFiles,sourceText}=await import('/static/scrivener.js');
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
  return {checks};
}
