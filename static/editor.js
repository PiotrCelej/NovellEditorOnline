import {escapeHTML,wordCount} from './model.js';

// Deliberately small Markdown dialect: paragraphs, H1–H6, bold, italic and escapes.
// Raw HTML is always text. Line breaks inside a paragraph remain line breaks.
function inline(text){
  if(!/[\\*_]/.test(text))return escapeHTML(text).replace(/\n/g,'<br>');
  const tokens=[];
  for(let i=0;i<text.length;){
    const literal=text.slice(i).match(/^[^\\*_]+/);
    if(literal){tokens.push({text:escapeHTML(literal[0]).replace(/\n/g,'<br>')});i+=literal[0].length;continue;}
    if(text[i]==='\\' && i+1<text.length){tokens.push({text:escapeHTML(text[i+1])});i+=2;continue;}
    const run=text.slice(i).match(/^(\*+|_+)/);
    if(run){
      const marker=run[0][0],length=run[0].length,before=text[i-1]||'',after=text[i+length]||'';
      const inWord=marker==='_' && /[\p{L}\p{N}]/u.test(before) && /[\p{L}\p{N}]/u.test(after);
      tokens.push({marker,length,open:!!after&&!/\s/.test(after)&&!inWord,close:!!before&&!/\s/.test(before)&&!inWord,opening:[],closing:[]});i+=length;continue;
    }
    tokens.push({text:text[i]==='\n'?'<br>':escapeHTML(text[i])});i++;
  }
  const stack=[];
  for(const token of tokens){
    if(!token.marker)continue;
    if(token.close){
      while(token.length){
        let index=stack.length-1;while(index>=0 && stack[index].marker!==token.marker)index--;
        if(index<0)break;
        const opener=stack[index],count=Math.min(opener.length,token.length)>=2?2:1,tag=count===2?'strong':'em';
        opener.length-=count;token.length-=count;opener.opening.unshift(`<${tag}>`);token.closing.push(`</${tag}>`);
        stack.splice(index+1);if(!opener.length)stack.splice(index,1);
      }
    }
    if(token.open&&token.length)stack.push(token);
  }
  return tokens.map(t=>t.text??(t.closing.join('')+t.marker.repeat(t.length)+t.opening.join(''))).join('');
}
export function markdownToHTML(markdown){
  if(!markdown)return '';
  const blocks=markdown.replace(/\r\n?/g,'\n').split('\n\n');
  return blocks.map(block=>{
    const heading=block.match(/^(#{1,6}) (.*)$/s);
    const text=heading?heading[2]:block;
    // The final BR is the browser's empty-line placeholder. Keep a second BR
    // for a real trailing newline so serialization can discard only the placeholder.
    const content=inline(text)+(text.endsWith('\n')?'<br>':'')||'<br>';
    return heading?`<h${heading[1].length}>${content}</h${heading[1].length}>`:`<p>${content}</p>`;
  }).join('');
}
const escapeMarkdown=text=>text.replace(/\\/g,'\\\\').replace(/([*_])/g,'\\$1').replace(/^(#{1,6}) /gm,'\\$1 ');
export function htmlToMarkdown(root){
  const blocks=new Set(['P','DIV','H1','H2','H3','H4','H5','H6']);
  function finalBreak(node){
    let last=node.lastChild;
    while(last?.lastChild)last=last.lastChild;
    if(last?.nodeName==='BR')return last;
    // With pre-wrap Chromium uses a separate LF text node for the placeholder.
    // Ordinary imported text is rendered with BRs, and a text-only paste remains
    // one node, so neither should lose its final newline here.
    if(last?.nodeType===Node.TEXT_NODE&&last.textContent==='\n'){
      let previous=last;
      while(previous!==node&&!previous.previousSibling)previous=previous.parentNode;
      previous=previous===node?null:previous.previousSibling;
      while(previous?.lastChild)previous=previous.lastChild;
      if(node!==root||previous?.nodeName==='BR'||previous?.textContent.endsWith('\n'))return last;
    }
    return null;
  }
  function formatted(content,marker){
    // Whitespace around a selection belongs outside Markdown delimiters.
    // In particular, a line break after bold text must remain a source newline.
    return content.replace(/^(\s*)(\S[\s\S]*?)(\s*)$/,(_,before,text,after)=>before+marker+text+marker+after);
  }
  function walk(node,placeholder){
    if(node.nodeType===Node.TEXT_NODE)return node===placeholder?'':escapeMarkdown(node.textContent.replace(/\u00a0/g,' '));
    if(node.nodeType!==Node.ELEMENT_NODE)return '';
    if(node.tagName==='BR')return node===placeholder?'':'\n';
    const block=blocks.has(node.tagName);
    if(block)placeholder=finalBreak(node);
    let content=Array.from(node.childNodes,child=>walk(child,placeholder)).join('');
    if(/^(STRONG|B)$/.test(node.tagName) || Number.parseInt(node.style.fontWeight)>=600)return formatted(content,'**');
    if(/^(EM|I)$/.test(node.tagName) || node.style.fontStyle==='italic')return formatted(content,'*');
    if(block){
      const heading=node.tagName.match(/^H([1-6])$/);
      const separator=node.tagName==='DIV'?'\n':'\n\n';
      return `${heading?'#'.repeat(Number(heading[1]))+' ':''}${content}${separator}`;
    }
    return content;
  }
  let result='',inlineContent='',lastSeparator='';
  const placeholder=finalBreak(root);
  for(const node of root.childNodes){
    if(node.nodeType===Node.ELEMENT_NODE && blocks.has(node.tagName)){
      lastSeparator=node.tagName==='DIV'?'\n':'\n\n';
      if(inlineContent){
        result+=inlineContent+'\n';
        inlineContent='';
      }
      result+=walk(node,placeholder);
    }else inlineContent+=walk(node,placeholder);
  }
  if(inlineContent)return result+inlineContent;
  return lastSeparator&&result.endsWith(lastSeparator)?result.slice(0,-lastSeparator.length):result;
}
// Use the same paragraph breaks and offsets for a disk snapshot and the live editor.
function mapDocument(root){
  let text='';
  const positions=[],boundaries=new WeakMap();
  function visit(node){
    if(node.nodeType===Node.TEXT_NODE){
      positions.push({node,start:text.length,end:text.length+node.length});
      text+=node.textContent.replace(/\u00a0/g,' ');
      return;
    }
    if(node.nodeType!==Node.ELEMENT_NODE)return;
    const block=node!==root&&/^(P|DIV|H[1-6])$/.test(node.tagName);
    if(block&&text&&!text.endsWith('\n'))text+='\n';
    const offsets=[text.length];
    if(node.tagName==='BR')text+='\n';
    for(const child of node.childNodes){visit(child);offsets.push(text.length);}
    boundaries.set(node,offsets);
    if(block&&!text.endsWith('\n'))text+='\n';
  }
  visit(root);
  return {text,positions,boundaries};
}

export function plainText(markdown){
  const root=document.createElement('div');
  root.innerHTML=markdownToHTML(markdown);
  return mapDocument(root).text;
}

export function findMentions(text,characters,places){
  const candidates=[];
  for(const [kind,list] of [['character',characters],['place',places]]){
    for(const entity of list){
      for(const alias of new Set([entity.name,...entity.aliases].map(v=>v.trim()).filter(Boolean))){
        const pattern=alias.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        const regex=new RegExp(pattern,'giu');let match;
        while((match=regex.exec(text))){
          // A neighbouring Unicode code point occupies at most two UTF-16 units.
          const before=Array.from(text.slice(Math.max(0,match.index-2),match.index)).at(-1)||'';
          const after=Array.from(text.slice(regex.lastIndex,regex.lastIndex+2))[0]||'';
          if(/[\p{L}\p{N}\p{M}_]/u.test(before)||/[\p{L}\p{N}\p{M}_]/u.test(after))continue;
          candidates.push({start:match.index,end:match.index+match[0].length,kind,id:entity.id});
        }
      }
    }
  }
  // Longer names win when aliases overlap; a range receives just one colour.
  candidates.sort((a,b)=>a.start-b.start || (b.end-b.start)-(a.end-a.start) || a.kind.localeCompare(b.kind));
  const result=[];let end=-1;for(const candidate of candidates)if(candidate.start>=end){result.push(candidate);end=candidate.end;}
  return result;
}

export class WritingEditor{
  constructor(element,onChange){
    this.element=element;this.onChange=onChange;this.composing=false;this.characters=[];this.places=[];this.enabled=true;
    element.addEventListener('input',event=>{this.activateTarget(event.target);if(!this.composing)this.changed();});
    element.addEventListener('focusin',event=>this.activateTarget(event.target));
    element.addEventListener('beforeinput',event=>{
      this.activateTarget(event.target);
      if(this.documents&&!this.selectionInDocument()){event.preventDefault();return;}
      // Android may finish an IME word only after the paragraph request.
      // A non-composing beforeinput already requests a real source newline.
      if(event.inputType==='insertParagraph'&&event.cancelable&&!event.isComposing)this.insertParagraph(event);
    });
    element.addEventListener('compositionstart',()=>this.composing=true);
    element.addEventListener('compositionend',()=>{this.composing=false;this.changed();});
    element.addEventListener('paste',event=>{event.preventDefault();if(this.documents&&!this.selectionInDocument())return;this.insertPlainText(event.clipboardData.getData('text/plain'));});
    element.addEventListener('drop',event=>{event.preventDefault();});
    element.addEventListener('keydown',event=>{if(this.moveBetweenDocuments(event))return;if(event.key==='Tab'){event.preventDefault();if(!this.documents||this.selectionInDocument())document.execCommand('insertText',false,'    ');}});
  }
  get root(){return this.activeDocument||this.element;}
  insertParagraph(event){
    const selection=getSelection();
    if(!this.root.isContentEditable||!this.selectionInDocument())return;
    const range=selection.getRangeAt(0);
    let previousBreak=null,breakOffset=null,block=this.root;
    if(range.collapsed){
      let node=range.startContainer;
      const element=node.nodeType===Node.ELEMENT_NODE?node:node.parentElement;
      const candidate=element.closest('p,div,h1,h2,h3,h4,h5,h6');
      block=candidate&&this.root.contains(candidate)?candidate:this.root;
      // Only an empty line in the same paragraph can start a new paragraph.
      if(node.nodeType===Node.TEXT_NODE&&range.startOffset){
        if(node.textContent[range.startOffset-1]==='\n'){previousBreak=node;breakOffset=range.startOffset-1;}
      }else{
        if(node.nodeType===Node.ELEMENT_NODE&&range.startOffset)node=node.childNodes[range.startOffset-1];
        else{
          while(node!==block&&!node.previousSibling)node=node.parentNode;
          node=node===block?null:node.previousSibling;
        }
        if(node){
          while(node.lastChild)node=node.lastChild;
          if(node.nodeName==='BR')previousBreak=node;
          else if(node.nodeType===Node.TEXT_NODE&&node.textContent.endsWith('\n')){previousBreak=node;breakOffset=node.length-1;}
        }
      }
    }
    event.preventDefault();
    // One Enter is one source newline. A second Enter replaces the preceding
    // line break with a paragraph boundary, keeping formatting and native undo.
    if(previousBreak){
      if(breakOffset===null)range.setStartBefore(previousBreak);else range.setStart(previousBreak,breakOffset);
      selection.removeAllRanges();selection.addRange(range);
    }
    if(document.execCommand(previousBreak?'insertParagraph':'insertLineBreak')){
      // Native pasted lines use DIVs with a single newline. When an empty line
      // becomes an explicit paragraph, only its preceding boundary becomes two.
      if(previousBreak&&block!==this.root&&block.nodeName==='DIV'&&block.isConnected){
        const after=selection.getRangeAt(0).cloneRange(),before=document.createRange();
        before.selectNodeContents(block);before.collapse(true);
        selection.removeAllRanges();selection.addRange(before);
        document.execCommand('formatBlock',false,'p');
        selection.removeAllRanges();selection.addRange(after);
      }
      this.changed();
    }
  }
  load(text){this.documents=null;this.activeDocument=null;this.onActivate=null;this.savedRange=null;this.clearHighlights();this.element.classList.remove('manuscript-editor');this.element.innerHTML=markdownToHTML(text);this.refreshHighlights();}
  loadDocuments(files,activeId,canEdit,onActivate){
    this.savedRange=null;this.clearHighlights();this.element.contentEditable='false';this.element.classList.add('manuscript-editor');
    this.element.innerHTML=files.map((file,index)=>{
      const editable=canEdit(file.id),divider=index?'<hr class="manuscript-divider" contenteditable="false" aria-hidden="true">':'';
      return `${divider}<section class="manuscript-file" data-file-id="${escapeHTML(file.id)}" contenteditable="${editable}" role="textbox" aria-label="${escapeHTML(file.title)}" aria-multiline="true" aria-readonly="${!editable}" tabindex="0">${markdownToHTML(file.text)||'<p><br></p>'}</section>`;
    }).join('');
    this.documents=[...this.element.querySelectorAll('.manuscript-file')];this.onActivate=onActivate;
    this.activeDocument=this.documents.find(element=>element.dataset.fileId===activeId)||this.documents[0]||null;
    this.refreshHighlights();
  }
  activateTarget(target){
    if(!this.documents)return;
    const element=(target?.nodeType===Node.ELEMENT_NODE?target:target?.parentElement)?.closest('.manuscript-file');
    if(element&&this.documents.includes(element)&&element!==this.activeDocument){this.activeDocument=element;this.savedRange=null;this.onActivate?.(element.dataset.fileId);}
  }
  activateSelection(){this.activateTarget(getSelection().anchorNode);}
  selectionInDocument(){const selection=getSelection();return selection.rangeCount&&this.root.contains(selection.anchorNode)&&this.root.contains(selection.focusNode);}
  focusDocument(id,end=false){
    const element=this.documents?.find(element=>element.dataset.fileId===id);if(!element)return;
    this.activateTarget(element);element.focus({preventScroll:true});
    const range=document.createRange();range.selectNodeContents(element);range.collapse(!end);getSelection().removeAllRanges();getSelection().addRange(range);
    element.scrollIntoView({block:'nearest'});
  }
  moveBetweenDocuments(event){
    if(!this.documents||event.shiftKey||event.ctrlKey||event.metaKey||event.altKey||this.composing)return false;
    const selection=getSelection();if(!selection.isCollapsed||!this.selectionInDocument())return false;
    const range=selection.getRangeAt(0),before=range.cloneRange(),after=range.cloneRange();
    before.selectNodeContents(this.root);before.setEnd(range.startContainer,range.startOffset);
    after.selectNodeContents(this.root);after.setStart(range.endContainer,range.endOffset);
    const start=!before.toString().length,end=!after.toString().length;
    if(event.key==='Backspace'&&start||event.key==='Delete'&&end){event.preventDefault();return true;}
    let direction=0;
    if(event.key==='ArrowLeft'&&start||event.key==='ArrowUp'&&start)direction=-1;
    if(event.key==='ArrowRight'&&end||event.key==='ArrowDown'&&end)direction=1;
    if(!direction&&['ArrowUp','ArrowDown'].includes(event.key)){
      const caret=range.getBoundingClientRect(),edge=document.createRange(),walker=document.createTreeWalker(this.root,NodeFilter.SHOW_TEXT),nodes=[];
      while(walker.nextNode())if(walker.currentNode.length)nodes.push(walker.currentNode);
      const node=event.key==='ArrowUp'?nodes[0]:nodes.at(-1);
      if(node){edge.setStart(node,event.key==='ArrowUp'?0:node.length-1);edge.setEnd(node,event.key==='ArrowUp'?1:node.length);const rect=edge.getBoundingClientRect();if(caret.height&&Math.abs(caret.top-rect.top)<caret.height/2)direction=event.key==='ArrowUp'?-1:1;}
    }
    const next=this.documents[this.documents.indexOf(this.activeDocument)+direction];
    if(direction&&next){event.preventDefault();this.focusDocument(next.dataset.fileId,direction<0);return true;}
    return false;
  }
  markdown(){return htmlToMarkdown(this.root);}
  captureRange(){
    const selection=getSelection();
    if(selection.rangeCount){const range=selection.getRangeAt(0);if(this.root.contains(range.startContainer)&&this.root.contains(range.endContainer))this.savedRange=range.cloneRange();}
    const range=this.savedRange;
    return range&&range.startContainer.isConnected&&range.endContainer.isConnected&&this.root.contains(range.startContainer)&&this.root.contains(range.endContainer)?range.cloneRange():null;
  }
  insertPlainText(text,range=this.captureRange()){
    if(!this.root.isContentEditable)return false;
    if(range&&(!range.startContainer.isConnected||!range.endContainer.isConnected||!this.root.contains(range.startContainer)||!this.root.contains(range.endContainer)))return false;
    if(!range){range=document.createRange();range.selectNodeContents(this.root);range.collapse(false);}
    this.root.focus({preventScroll:true});const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
    text=text.replace(/\r\n?/g,'\n');
    let inserted;
    if(text.includes('\n')){
      // Native insertText creates paragraph elements for pasted newlines.
      // BRs preserve the exact plain-text line endings in one undo operation.
      const tail=range.cloneRange(),remaining=document.createElement('div');
      tail.selectNodeContents(this.root);tail.setStart(range.endContainer,range.endOffset);
      remaining.append(tail.cloneContents());
      const placeholder=text.endsWith('\n')&&!htmlToMarkdown(remaining);
      const html=escapeHTML(text).replace(/\n/g,'<br>')+(placeholder?'<br>':'');
      inserted=document.execCommand('insertHTML',false,html);
      if(inserted&&placeholder){
        let last=this.root.lastChild;while(last?.lastChild)last=last.lastChild;
        if(last?.nodeName==='BR'){const caret=document.createRange();caret.setStartBefore(last);caret.collapse(true);selection.removeAllRanges();selection.addRange(caret);}
      }
    }else inserted=document.execCommand('insertText',false,text);
    if(inserted){this.captureRange();this.changed();}
    return inserted;
  }
  // Stable, visible-text offsets for annotations, independent of Markdown markers.
  documentMap(){return mapDocument(this.root);}
  documentText(){return this.documentMap().text;}
  selectedAnchor(){
    const selection=getSelection();if(!selection.rangeCount||selection.isCollapsed)return null;
    const range=selection.getRangeAt(0);if(!this.root.contains(range.startContainer)||!this.root.contains(range.endContainer))return null;
    const map=this.documentMap();
    const offset=(node,index)=>node.nodeType===Node.TEXT_NODE?map.positions.find(p=>p.node===node).start+index:map.boundaries.get(node)?.[index];
    const start=offset(range.startContainer,range.startOffset),end=offset(range.endContainer,range.endOffset);
    if(!Number.isInteger(start)||!Number.isInteger(end)||end<=start)return null;
    const quote=map.text.slice(start,end);if(!quote.trim())return null;
    return {start,end,quote,prefix:map.text.slice(Math.max(0,start-40),start),suffix:map.text.slice(end,end+40),orphaned:false};
  }
  selectAnchor(anchor){
    if(!anchor||anchor.orphaned)return false;
    const map=this.documentMap();if(map.text.slice(anchor.start,anchor.end)!==anchor.quote)return false;
    const first=map.positions.find(p=>p.end>anchor.start),last=map.positions.findLast(p=>p.start<anchor.end);
    if(!first||!last)return false;
    const range=document.createRange();range.setStart(first.node,Math.max(0,anchor.start-first.start));range.setEnd(last.node,Math.min(last.node.length,anchor.end-last.start));
    this.root.focus({preventScroll:true});getSelection().removeAllRanges();getSelection().addRange(range);
    first.node.parentElement.scrollIntoView({block:'center',inline:'nearest'});return true;
  }
  changed(){this.onChange(this.markdown());cancelAnimationFrame(this.frame);this.frame=requestAnimationFrame(()=>this.refreshHighlights());}
  command(command,value){if(this.documents&&!this.selectionInDocument())return;this.root.focus();document.execCommand(command,false,value||null);this.changed();}
  setEntities(characters,places,enabled){this.characters=characters;this.places=places;this.enabled=enabled;this.refreshHighlights();}
  clearHighlights(){if(CSS.highlights){CSS.highlights.delete('characters');CSS.highlights.delete('places');}}
  textNodes(){const walker=document.createTreeWalker(this.element,NodeFilter.SHOW_TEXT);const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);return nodes;}
  mentionGroups(){
    const groups=[];let current=[],offset=0;
    const flush=()=>{if(current.length)groups.push(current);current=[];offset=0;};
    const visit=node=>{
      if(node.nodeType===Node.TEXT_NODE){current.push({node,start:offset,end:offset+node.length});offset+=node.length;return;}
      if(node.nodeType!==Node.ELEMENT_NODE)return;
      const boundary=/^(P|DIV|H[1-6]|BR)$/.test(node.tagName);
      if(boundary)flush();for(const child of node.childNodes)visit(child);if(boundary)flush();
    };
    for(const child of this.element.childNodes)visit(child);flush();return groups;
  }
  refreshHighlights(){
    if(this.composing)return;
    this.clearHighlights();
    if(!this.enabled||!this.characters.length&&!this.places.length){this.removeFallback();return;}
    if(CSS.highlights && window.Highlight){
      this.removeFallback();
      const highlights={character:new Highlight(),place:new Highlight()};
      // Search across inline formatting, but never across paragraph boundaries.
      for(const positions of this.mentionGroups()){
        const text=positions.map(p=>p.node.textContent).join('');
        for(const mention of findMentions(text,this.characters,this.places)){
          const start=positions.find(p=>p.start<=mention.start && p.end>mention.start),end=positions.find(p=>p.start<mention.end && p.end>=mention.end);
          if(start&&end){const range=new Range();range.setStart(start.node,mention.start-start.start);range.setEnd(end.node,mention.end-end.start);highlights[mention.kind].add(range);}
        }
      }
      CSS.highlights.set('characters',highlights.character);CSS.highlights.set('places',highlights.place);
    }else this.fallbackHighlights();
  }
  selectionOffsets(){
    const selection=getSelection();if(!selection.rangeCount || !this.element.contains(selection.anchorNode) || !this.element.contains(selection.focusNode))return null;
    const offset=(node,pos)=>{const r=document.createRange();r.selectNodeContents(this.element);r.setEnd(node,pos);return r.toString().length;};
    return {anchor:offset(selection.anchorNode,selection.anchorOffset),focus:offset(selection.focusNode,selection.focusOffset)};
  }
  restoreOffsets(saved){
    if(!saved)return;
    const nodes=this.textNodes();const point=offset=>{for(const node of nodes){if(offset<=node.length)return [node,offset];offset-=node.length;}return [this.element,this.element.childNodes.length];};
    const a=point(saved.anchor),f=point(saved.focus);getSelection().setBaseAndExtent(...a,...f);
  }
  removeFallback(){
    if(!this.element.querySelector('mark[data-mention]'))return;
    const saved=this.selectionOffsets();for(const mark of this.element.querySelectorAll('mark[data-mention]'))mark.replaceWith(...mark.childNodes);this.restoreOffsets(saved);
  }
  fallbackHighlights(){
    const saved=this.selectionOffsets();this.removeFallback();
    const byNode=new Map();
    for(const positions of this.mentionGroups()){
      const text=positions.map(p=>p.node.textContent).join('');
      for(const mention of findMentions(text,this.characters,this.places)){
        for(const position of positions){
          const start=Math.max(mention.start,position.start),end=Math.min(mention.end,position.end);
          if(start<end){if(!byNode.has(position.node))byNode.set(position.node,[]);byNode.get(position.node).push({...mention,start:start-position.start,end:end-position.start});}
        }
      }
    }
    for(const [node,matches] of byNode){
      const fragment=document.createDocumentFragment();let end=0;
      for(const m of matches){fragment.append(node.textContent.slice(end,m.start));const mark=document.createElement('mark');mark.dataset.mention=m.id;mark.className=m.kind;mark.textContent=node.textContent.slice(m.start,m.end);fragment.append(mark);end=m.end;}
      fragment.append(node.textContent.slice(end));node.replaceWith(fragment);
    }
    this.restoreOffsets(saved);
  }
  counts(){const text=this.element.innerText;return {words:wordCount(text),characters:Array.from(text.replace(/\n/g,'')).length};}
}


