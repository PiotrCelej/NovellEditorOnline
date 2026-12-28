// The sidebar and the combined editor share the same tree and sibling order.
export function structureNodes(project){
  const entries=(project.scrivener?.entries||[]).filter(entry=>entry.role==='other');
  const excluded=new Set([project.scrivener?.otherFolderId,...entries.map(entry=>entry.nodeId)]);
  const root=project.nodes.find(node=>node.type==='root')?.id;
  return project.nodes.filter(node=>!excluded.has(node.id)).map(node=>node.parent===project.scrivener?.otherFolderId?{...node,parent:root}:node);
}

export function childrenByParent(nodes){
  const children=new Map();
  for(const node of nodes){const list=children.get(node.parent)||[];list.push(node);children.set(node.parent,list);}
  return children;
}

export function manuscriptFiles(project,children=childrenByParent(structureNodes(project))){
  const seen=new Set(),seenFiles=new Set(),files=[];
  const visit=parent=>{for(const node of children.get(parent)||[]){
    if(seen.has(node.id))continue;seen.add(node.id);
    if(project.files[node.fileId]&&!seenFiles.has(node.fileId)){seenFiles.add(node.fileId);files.push(project.files[node.fileId]);}
    visit(node.id);
  }};
  visit(null);return files;
}
