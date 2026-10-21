async () => {
  const {Drive}=await import('/static/drive.js');
  const {newProject,clone,uid,bytesToBase64}=await import('/static/model.js');
  const original=window.fetch;
  const files=new Map();let serial=0,failNextUpload=false,checks=0;
  const assert=(condition,message)=>{if(!condition)throw Error(message);checks++;};
  const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
  window.fetch=async (input,options={})=>{
    const url=new URL(input),method=options.method||'GET',id=url.pathname.split('/').at(-1);
    if(options.headers.Authorization!=='Bearer test-token')return json({error:{message:'Bad token'}},401);
    if(url.pathname.includes('/upload/')){
      if(failNextUpload){failNextUpload=false;return json({error:{message:'Network interruption'}},503);}
      const boundary=options.headers['Content-Type'].split('boundary=')[1],body=Array.from(new Uint8Array(await options.body.arrayBuffer()),byte=>String.fromCharCode(byte)).join(''),parts=body.split(`--${boundary}`);
      const toBytes=value=>Uint8Array.from(value,char=>char.charCodeAt(0));
      const metadata=JSON.parse(new TextDecoder().decode(toBytes(parts[1].split('\r\n\r\n')[1].trim())));
      const bytes=toBytes(parts[2].slice(parts[2].indexOf('\r\n\r\n')+4).replace(/\r\n$/,''));
      const file={...metadata,id:`remote-${++serial}`,bytes,createdTime:new Date(serial*1000).toISOString()};files.set(file.id,file);return json({id:file.id});
    }
    if(url.pathname.endsWith('/files')&&method==='POST'){
      const file={...JSON.parse(options.body),id:`remote-${++serial}`,createdTime:new Date(serial*1000).toISOString()};files.set(file.id,file);return json(file);
    }
    if(url.pathname.endsWith('/files')&&method==='GET'){
      const q=url.searchParams.get('q'),parent=q.match(/'([^']+)' in parents/),isProject=q.includes("key='atramentProject'"),complete=q.includes("key='complete'");
      return json({files:[...files.values()].filter(f=>(!parent||f.parents?.includes(parent[1]))&&(!isProject||f.appProperties?.atramentProject==='1')&&(!complete||f.appProperties?.complete==='1'))});
    }
    if(method==='PATCH'){const file=files.get(id),update=JSON.parse(options.body);Object.assign(file,{...update,appProperties:{...file.appProperties,...update.appProperties}});return json(file);}
    if(url.searchParams.get('alt')==='media')return new Response(files.get(id).bytes);
    throw Error('Unexpected Drive request '+input);
  };
  try{
    const drive=new Drive();drive.token='test-token';drive.expires=Date.now()+3600000;drive.user={permissionId:'account-1'};
    const project=newProject('Synchronizacja',true);
    project.whiteboard=[{id:uid(),kind:'note',title:'Źródła',name:'Źródła.txt',text:'Research niezależny od scen.\nZażółć gęślą jaźń 🪶'},
      {id:uid(),kind:'attachment',title:'badania.bin',name:'badania.bin',mime:'application/octet-stream',data:bytesToBase64(new Uint8Array([0,255,128,13,10,42,0,13,10]))}];
    const now=new Date().toISOString();
    project.notes=[{id:uid(),fileId:project.activeFile,text:'Notatka synchronizowana',anchor:{start:0,end:6,quote:'Miasto',prefix:'',suffix:' budziło się powoli.',orphaned:false},createdAt:now,updatedAt:now}];
    const first=await drive.sync(project);
    assert(first.kind==='upload','Initial upload');project.drive=first.binding;
    assert((await drive.projects()).length===1,'Discover projects');
    const heads=await drive.heads(project.drive.folderId);assert(heads.length===1,'Complete snapshot published');
    const downloaded=await drive.readRevision(project.drive.folderId,heads[0]);
    assert(downloaded.files[downloaded.activeFile].text===project.files[project.activeFile].text,'Download before editing');
    assert(downloaded.characters.length===2 && downloaded.places.length===2,'Single registries downloaded');
    assert(JSON.stringify(downloaded.notes)===JSON.stringify(project.notes),'Notes and passage anchors downloaded');
    assert(JSON.stringify(downloaded.whiteboard)===JSON.stringify(project.whiteboard),'Whiteboard notes and binary attachments downloaded byte-for-byte');
    assert([...files.values()].some(file=>file.appProperties?.path==='whiteboard/badania.bin'),'Attachment uploaded as its own project file');
    assert((await drive.sync(project)).kind==='unchanged','No-change save');
    const deviceB=clone(project);deviceB.revision++;deviceB.files[deviceB.activeFile].text+='\n\nUrządzenie B';
    const b=await drive.sync(deviceB);deviceB.drive=b.binding;
    assert((await drive.sync(project)).kind==='download','Clean device downloads newer remote');
    project.revision++;project.files[project.activeFile].text+='\n\nUrządzenie A';
    assert((await drive.sync(project)).kind==='conflict','Dirty device preserves conflict');
    assert(project.files[project.activeFile].text.endsWith('Urządzenie A'),'Local content retained');
    deviceB.revision++;failNextUpload=true;let failed=false;
    try{await drive.sync(deviceB);}catch{failed=true;}
    assert(failed,'Upload failure propagated');
    const afterFailure=await drive.heads(deviceB.drive.folderId);
    assert(afterFailure.length===1 && afterFailure[0].id===deviceB.drive.headId,'Incomplete upload not published');
    const wrong=clone(deviceB);wrong.drive.account='other-account';failed=false;
    try{await drive.sync(wrong);}catch(e){failed=e.code==='account';}assert(failed,'Wrong account rejected');
    // Force simultaneous clients past the same head check, then retain both commits.
    const c=clone(deviceB),d=clone(deviceB);c.revision++;d.revision++;
    const originalHeads=drive.heads.bind(drive);let waiting=[];
    drive.heads=async folder=>{const result=await originalHeads(folder);await new Promise(resolve=>{waiting.push(resolve);if(waiting.length===2)waiting.forEach(r=>r());});return result;};
    await Promise.all([drive.sync(c),drive.sync(d)]);drive.heads=originalHeads;
    assert((await drive.heads(c.drive.folderId)).length===2,'Concurrent commits both retained');
    assert((await drive.sync(deviceB)).kind==='conflict','Divergent heads surfaced');
    const branches=await drive.heads(c.drive.folderId),chosen=await drive.readRevision(c.drive.folderId,branches[0]);
    chosen.drive.resolveHeads=branches.map(head=>head.id);
    const resolved=await drive.sync(chosen);chosen.drive=resolved.binding;
    assert(resolved.kind==='upload','Explicit branch choice publishes a resolution snapshot');
    assert((await drive.heads(chosen.drive.folderId)).length===1,'Resolved branches have one shared head');
    assert((await drive.sync(deviceB)).kind==='conflict','Unresolved local edits on another device stay protected');
    return {checks};
  }finally{window.fetch=original;}
}
