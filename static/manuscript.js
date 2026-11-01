// The sidebar and the combined editor share the same tree and sibling order.
export function structureNodes(project){
  const entries=(project.scrivener?.entries||[]).filter(entry=>entry.role==='other');
  const excluded=new Set([project.scrivener?.otherFolderId,...entries.map(entry=>entry.nodeId)]);
  const root=project.nodes.find(node=>node.type==='root')?.id;
  return project.nodes.filter(node=>!excluded.has(node.id)).map(node=>node.parent===project.scrivener?.otherFolderId?{...node,parent:root}:node);
}

export function manuscriptFiles(project){
  const children=new Map(),seen=new Set(),files=[];
  for(const node of structureNodes(project)){const list=children.get(node.parent)||[];list.push(node);children.set(node.parent,list);}
  const visit=parent=>{for(const node of children.get(parent)||[]){
    if(seen.has(node.id))continue;seen.add(node.id);
    if(project.files[node.fileId]&&!files.some(file=>file.id===node.fileId))files.push(project.files[node.fileId]);
    visit(node.id);
  }};
  visit(null);return files;
}
