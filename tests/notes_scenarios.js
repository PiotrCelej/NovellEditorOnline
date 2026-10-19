async () => {
  const {rebaseNotes}=await import('/static/notes.js');
  const {WritingEditor}=await import('/static/editor.js');
  const {newProject,validateProject,projectEntries,fromEntries,uid}=await import('/static/model.js');
  const {createZip,readZip}=await import('/static/archive.js');
  let checks=0;const assert=(condition,message)=>{if(!condition)throw Error(message);checks++;};
  const makeAnchor=(text,quote,index=text.indexOf(quote))=>({start:index,end:index+quote.length,quote,prefix:text.slice(Math.max(0,index-40),index),suffix:text.slice(index+quote.length,index+quote.length+40),orphaned:false});
  const before='Pierwszy ważny fragment.\nDrugi akapit.\n',quote='ważny fragment';
  const note={fileId:'scene',anchor:makeAnchor(before,quote)},other={fileId:'other',anchor:makeAnchor(before,quote)};
  const after='Nowy wstęp. '+before;
  rebaseNotes([note,other],'scene',before,after);
  assert(note.anchor.start===after.indexOf(quote),'Offset did not move after insertion before quote');
  assert(other.anchor.start===before.indexOf(quote),'Another scene was modified');
  const inside=after.replace('ważny fragment','ważny nowy fragment');
  rebaseNotes([note],'scene',after,inside);
  assert(note.anchor.quote==='ważny nowy fragment','Insertion inside passage not included');
  const deleted=inside.replace('ważny nowy fragment','');
  rebaseNotes([note],'scene',inside,deleted);
  assert(note.anchor.orphaned,'Deleted passage silently attached elsewhere');
  assert(note.anchor.quote==='ważny nowy fragment','Original quote was lost');
  rebaseNotes([note],'scene',deleted,inside);
  assert(!note.anchor.orphaned && note.anchor.start===inside.indexOf('ważny nowy fragment'),'Undo did not restore passage');
  const duplicate='ważny / ważny',second={fileId:'scene',anchor:makeAnchor(duplicate,'ważny',duplicate.lastIndexOf('ważny'))};
  rebaseNotes([second],'scene',duplicate,'ważny');
  assert(second.anchor.orphaned,'An ambiguous duplicate was silently reassigned');

  const element=document.createElement('div');element.contentEditable='true';document.body.append(element);
  try{
    const editor=new WritingEditor(element,()=>{});editor.load('Pierwszy **ważny** fragment.\n\nDrugi akapit.');
    assert(editor.documentText()===before,'Visible text mapping changed paragraphs or Markdown');
    const range=document.createRange(),text=element.querySelector('strong').firstChild;range.setStart(text,0);range.setEnd(text,5);getSelection().removeAllRanges();getSelection().addRange(range);
    const anchor=editor.selectedAnchor();assert(anchor.quote==='ważny'&&anchor.start===before.indexOf('ważny'),'Selection offset includes formatting markers');
    assert(editor.selectAnchor(anchor)&&getSelection().toString()==='ważny','Jump did not select the passage');
    range.setEnd(element.querySelectorAll('p')[1].firstChild,5);getSelection().removeAllRanges();getSelection().addRange(range);
    const multi=editor.selectedAnchor();assert(multi.quote.includes('\nDrugi'),'Multiline selection lost paragraph boundary');
    assert(editor.selectAnchor(multi)&&editor.selectedAnchor().quote===multi.quote,'Multiline anchor round trip');
    editor.load('🦉 **Helena**\npatrzy.');
    const unicode=makeAnchor(editor.documentText(),'Helena');assert(editor.selectAnchor(unicode)&&editor.selectedAnchor().start===3,'Unicode selection offsets');
  }finally{element.remove();getSelection().removeAllRanges();}

  const project=newProject('Notatki',true),now=new Date().toISOString();
  project.notes=[{id:uid(),fileId:project.activeFile,text:'Notatka do sceny',anchor:null,createdAt:now,updatedAt:now},{id:uid(),fileId:project.activeFile,text:'Notatka do fragmentu',anchor:makeAnchor(before,quote),createdAt:now,updatedAt:now}];
  const restored=fromEntries(await readZip(new File([createZip(projectEntries(project))],'notes.zip')));
  assert(JSON.stringify(restored.notes)===JSON.stringify(project.notes),'Notes/anchors were lost in ZIP');
  const legacy=fromEntries(projectEntries(project).filter(e=>e.name!=='notatki.txt'));assert(legacy.notes.length===0,'Old archive requires a notes file');
  const invalid=structuredClone(project);invalid.notes[0].fileId='missing';let rejected=false;try{validateProject(invalid);}catch{rejected=true;}assert(rejected,'Missing scene reference accepted');
  const invalidAnchor=structuredClone(project);invalidAnchor.notes[1].anchor.start=-1;rejected=false;try{validateProject(invalidAnchor);}catch{rejected=true;}assert(rejected,'Invalid passage offsets accepted');
  return {checks};
}
