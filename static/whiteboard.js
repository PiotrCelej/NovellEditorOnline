import {uid,escapeHTML as esc,uniqueWhiteboardName,bytesToBase64,base64ToBytes,projectEntries,MAX_PROJECT_BYTES} from './model.js';
import {createZip,download} from './archive.js';
import {t,locale} from './i18n.js';

export function createWhiteboard({getProject,change,persist,backup,showDialog,formShell,field,input,confirmDialog,toast,report}){
  const find=id=>getProject().whiteboard.find(item=>item.id===id);
  const size=item=>item.kind==='note'?new TextEncoder().encode(item.text).length:item.data.length/4*3-(item.data.endsWith('==')?2:item.data.endsWith('=')?1:0);
  const sizeLabel=item=>`${(size(item)/1024).toLocaleString(locale(),{maximumFractionDigits:1})} KB`;
  function checkSize(project,items){createZip(projectEntries({...project,whiteboard:items}));}
  function render(matches){
    const items=getProject().whiteboard.filter(item=>matches(`${item.title} ${item.name} ${item.kind==='note'?item.text:''}`));
    return `<p class="whiteboard-hint">${t('whiteboard.hint')}</p>`+items.map(item=>`<div class="file-row whiteboard-row"><span class="tree-icon" aria-hidden="true">${item.kind==='note'?'▤':'↗'}</span><button class="row-label" data-action="whiteboard-open" data-id="${item.id}" title="${esc(item.name)}">${esc(item.kind==='note'?item.title:item.name)}</button><button class="row-more" data-action="whiteboard-download" data-id="${item.id}" aria-label="${esc(t('whiteboard.download',{name:item.name}))}">↓</button></div>`).join('')+
      `<div class="whiteboard-actions"><button class="section-action" data-action="whiteboard-attach">${t('whiteboard.attach')}</button><button class="section-action" data-action="folder-choose">${t('folder.choose')}</button></div>`;
  }
  async function commit(project,items){
    if(getProject()!==project)throw new Error(t('whiteboard.projectChanged'));
    checkSize(project,items);project.whiteboard=items;change();await persist();
  }
  function downloadItem(id){
    const item=find(id);if(!item)return;
    download(new Blob([item.kind==='note'?item.text:base64ToBytes(item.data)],{type:item.kind==='note'?'text/plain;charset=utf-8':'application/octet-stream'}),item.name);
  }
  function open(id){
    const project=getProject(),item=find(id);
    if(item?.kind==='attachment'){
      showDialog(item.name,`<p class="dialog-description">${t('whiteboard.attachment')} · ${sizeLabel(item)}</p><p>${t('whiteboard.attachmentHint')}</p><div class="dialog-actions"><button class="danger-button" data-action="whiteboard-delete" data-id="${item.id}">${t('remove')}</button><button class="primary-button" data-action="whiteboard-download" data-id="${item.id}">${t('download.label')}</button></div>`);return;
    }
    showDialog(t(item?'whiteboard.edit':'whiteboard.new'),formShell(
      `<p class="dialog-description">${t('whiteboard.description')}</p>`+
      field(t('title'),input('title',item?.title||'','required maxlength="200"'))+
      field(t('whiteboard.text'),`<textarea class="whiteboard-text" name="whiteboardText" rows="14" maxlength="1000000" placeholder="${esc(t('whiteboard.placeholder'))}">${esc(item?.text||'')}</textarea>`),
      t('save'),item?`<button type="button" class="danger-button" data-action="whiteboard-delete" data-id="${item.id}">${t('remove')}</button><button type="button" class="secondary-button" data-action="whiteboard-download" data-id="${item.id}">${t('download.txt')}</button>`:''),async data=>{
        const title=data.get('title').trim();if(!title)throw new Error(t('title.required'));
        const name=uniqueWhiteboardName(project.whiteboard,`${title.replace(/\.txt$/i,'')}.txt`,item?.id);
        const value={id:item?.id||uid(),kind:'note',title,name,text:data.get('whiteboardText')};
        await commit(project,item?project.whiteboard.map(row=>row.id===item.id?value:row):[...project.whiteboard,value]);
        document.querySelector('#dialog').close();toast(t('whiteboard.saved'));
      });
  }
  const actions={
    'add-whiteboard':()=>open(),'whiteboard-open':element=>open(element.dataset.id),
    'whiteboard-attach':()=>document.querySelector('#import-attachments').click(),
    'whiteboard-download':element=>downloadItem(element.dataset.id),
    'whiteboard-delete':element=>{
      const project=getProject(),item=find(element.dataset.id);if(!item)return;
      confirmDialog(t('whiteboard.delete'),t('whiteboard.deleteHint',{name:item.name}),async()=>{
        if(getProject()!==project)throw new Error(t('whiteboard.projectChanged'));
        await backup(structuredClone(project));await commit(project,project.whiteboard.filter(row=>row.id!==item.id));
      },t('remove'));
    }
  };
  document.querySelector('#import-attachments').addEventListener('change',async event=>{
    const files=[...event.target.files],project=getProject();event.target.value='';if(!files.length)return;
    try{
      if(files.reduce((total,file)=>total+file.size,0)>MAX_PROJECT_BYTES)throw new Error(t('archive.large'));
      const imported=[];
      for(const file of files)imported.push({id:uid(),kind:'attachment',title:file.name.slice(0,200)||t('whiteboard.attachment'),name:file.name,mime:file.type||'application/octet-stream',data:bytesToBase64(new Uint8Array(await file.arrayBuffer()))});
      const items=[...project.whiteboard];for(const item of imported){item.name=uniqueWhiteboardName(items,item.name);items.push(item);}
      await commit(project,items);toast(t('whiteboard.attached',{count:files.length}));
    }catch(error){report(error);}
  });
  return {render,actions};
}
