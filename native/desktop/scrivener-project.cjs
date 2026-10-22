'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
// A one-time read. No write binding is created for the internal Scrivener project.
async function readScrivenerProject(directory){
  const root=await fs.realpath(directory),files=[];let total=0;
  async function add(file,name){
    const stat=await fs.lstat(file);if(!stat.isFile()||stat.isSymbolicLink())throw Error('Unsafe Scrivener project file');
    if(stat.size>10*1024*1024||files.length>=2000)throw Error('Scrivener project exceeds limits');
    const real=await fs.realpath(file);if(!real.startsWith(root+path.sep))throw Error('Unsafe Scrivener project path');
    const bytes=await fs.readFile(real);total+=bytes.length;if(bytes.length>10*1024*1024||total>100*1024*1024)throw Error('Scrivener project exceeds limits');files.push({name,base64:bytes.toString('base64')});
  }
  const manifests=(await fs.readdir(root,{withFileTypes:true})).filter(entry=>entry.isFile()&&/\.scrivx$/i.test(entry.name));
  if(manifests.length!==1)throw Error('Select a .scriv folder containing exactly one .scrivx file');
  await add(path.join(root,manifests[0].name),manifests[0].name);
  const data=path.join(root,'Files','Data');
  for(const folder of [path.join(root,'Files'),data]){const stat=await fs.lstat(folder);if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Unsafe Scrivener data folder');}
  for(const entry of await fs.readdir(data,{withFileTypes:true})){
    if(!entry.isDirectory()||!UUID.test(entry.name))continue;
    for(const file of await fs.readdir(path.join(data,entry.name),{withFileTypes:true}))if(file.isFile()&&/^(content\.rtf|synopsis\.txt|notes\.rtf)$/i.test(file.name))await add(path.join(data,entry.name,file.name),`Files/Data/${entry.name}/${file.name}`);
  }
  return {label:path.basename(root),files};
}
module.exports={readScrivenerProject};
