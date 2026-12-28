"""Exercise navigation and edits while a real source write is held in flight."""
from pathlib import Path
import sys

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))


def check_background_save(browser,url):
    context=browser.new_context(viewport={'width':1440,'height':1000})
    page=context.new_page();errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    page.add_init_script("window.showDirectoryPicker=async()=> (await navigator.storage.getDirectory()).getDirectoryHandle('Background save',{create:true});")
    page.goto(url);page.wait_for_selector('#app[aria-busy="false"]')
    entries=page.evaluate('''async()=>{
        const {decodeFiles,importScrivener,encodeText}=await import('/static/scrivener.js'),{bytesToBase64}=await import('/static/model.js');
        const root=await showDirectoryPicker(),draft=await root.getDirectoryHandle('Draft',{create:true}),notes=await root.getDirectoryHandle('Notes',{create:true});
        const specs=['A','B','C'].map((name,i)=>({name:`Draft/${name}.txt`,base64:bytesToBase64(encodeText('Original '+name+'\\nLine',{encoding:i===0?'utf-16le':'utf-8',bom:true,newline:'\\r\\n'}))}));
        const files=await decodeFiles(specs);
        for(const file of files){const stream=await (await draft.getFileHandle(file.name.split('/')[1],{create:true})).createWritable();await stream.write(file.bytes);await stream.close();}
        const project=importScrivener(files,specs.map((_,i)=>({role:'scene',parent:'',title:['A','B','C'][i]})),'Background save');
        const stream=await (await notes.getFileHandle('atrament.json',{create:true})).createWritable();await stream.write(JSON.stringify({version:1,project}));await stream.close();return project.scrivener.entries;
    }''')
    page.locator('[data-action=scrivener-import]').click();page.wait_for_selector('#dialog',state='hidden')
    page.evaluate('window.atramentFlush()')
    page.evaluate('''async()=>{
        const {ScrivenerFolder}=await import('/static/scrivener.js');
        const write=ScrivenerFolder.prototype.write,read=ScrivenerFolder.prototype.read;
        window.sourceReads=[];window.sourceWrites=[];
        ScrivenerFolder.prototype.read=function(id,names=null){sourceReads.push(names);return read.call(this,id,names);};
        ScrivenerFolder.prototype.write=async function(id,operations){
            sourceWrites.push(operations.map(op=>op.name));
            if(!window.releaseWrite){await new Promise(resolve=>window.releaseWrite=()=>{window.writeReleased=true;resolve();});}
            return write.call(this,id,operations);
        };
    }''')

    def open_file(index):
        page.locator(f'[data-action=node-open][data-id="{entries[index]["nodeId"]}"]').click()
        page.wait_for_function('title=>document.querySelector("#document-title").textContent===title',arg=['A','B','C'][index],timeout=3000)

    page.locator('#editor').fill('First version A')
    open_file(1)
    page.wait_for_function('()=>!!window.releaseWrite')
    # The source write has not completed; navigation, input and search still work.
    page.locator('#editor').fill('Edited B while saving A')
    open_file(0);assert page.locator('#editor').inner_text()=='First version A'
    page.locator('#editor').fill('Newer A during the first write\nSecond line')
    open_file(2);page.locator('#editor').fill('Edited C while saving A')
    open_file(0);assert page.locator('#editor').inner_text().replace('\n\n','\n')=='Newer A during the first write\nSecond line',repr(page.locator('#editor').inner_text())
    page.locator('#search').fill('B');page.locator('#search').fill('')
    assert page.evaluate('!window.writeReleased && sourceWrites.length===1')
    # Flush must wait for the pending source write, including newer edits.
    page.evaluate('window.flushFinished=false;void(window.flushTask=atramentFlush().then(()=>window.flushFinished=true))')
    assert not page.evaluate('window.flushFinished')
    page.evaluate('window.releaseWrite()');page.evaluate('window.flushTask')
    result=page.evaluate('''async()=>{
        const root=await showDirectoryPicker(),draft=await root.getDirectoryHandle('Draft'),{decodeText}=await import('/static/scrivener.js');
        const result={};for(const name of ['A','B','C']){const bytes=new Uint8Array(await (await (await draft.getFileHandle(name+'.txt')).getFile()).arrayBuffer());result[name]=decodeText(bytes);}
        return result;
    }''')
    assert result['A']['text'].replace('\n\n','\n')=='Newer A during the first write\nSecond line',result['A']
    assert result['A']['encoding']=='utf-16le' and result['A']['bom'] and result['A']['newline']=='\r\n',result['A']
    assert result['B']['text']=='Edited B while saving A'
    assert result['C']['text']=='Edited C while saving A'
    assert page.evaluate('sourceReads.every(names=>Array.isArray(names)&&names.length<=1)')
    assert page.evaluate('sourceWrites.length<=3'), 'Rapid navigation must coalesce queued saves'
    # A delayed refresh must not replace typing that began after opening the file.
    open_file(1);page.evaluate('window.atramentFlush()')
    page.evaluate('''async()=>{
        const {ScrivenerFolder}=await import('/static/scrivener.js'),read=ScrivenerFolder.prototype.read;
        ScrivenerFolder.prototype.read=async function(id,names){
            const result=await read.call(this,id,names);
            if(names?.includes('Draft/A.txt')){ScrivenerFolder.prototype.read=read;await new Promise(resolve=>window.releaseRead=resolve);}
            return result;
        };
    }''')
    open_file(0);page.wait_for_function('()=>!!window.releaseRead')
    page.locator('#editor').fill('Typing before refresh completed')
    page.evaluate('window.releaseRead();window.atramentFlush()')
    assert page.locator('#editor').inner_text()=='Typing before refresh completed'
    # A provider aborting a write must not trigger an unbounded retry on close.
    # Allow a second attempt to complete, so this test also terminates on regression.
    page.evaluate('''async()=>{
        const {ScrivenerFolder}=await import('/static/scrivener.js'),write=ScrivenerFolder.prototype.write;
        window.writeAttempts=0;
        ScrivenerFolder.prototype.write=async function(id,operations){
            if(++writeAttempts===1)throw new DOMException('Write interrupted','AbortError');
            return write.call(this,id,operations);
        };
    }''')
    page.locator('#editor').fill('Keep this edit after interrupted write')
    aborted=page.evaluate('''async()=>{
        try{await atramentFlush();return false;}catch(error){return error.name==='AbortError';}
    }''')
    assert aborted and page.evaluate('writeAttempts===1'), 'An interrupted write should be reported once'
    assert page.locator('#editor').inner_text()=='Keep this edit after interrupted write'
    # Pause and close may request the same pending save at the same time.
    page.evaluate('Promise.all([atramentFlush(),atramentFlush()])')
    assert page.evaluate('writeAttempts===2'), 'Only one retry should reach the source'
    assert page.evaluate('''async()=>{
        const {decodeText}=await import('/static/scrivener.js');
        const draft=await (await showDirectoryPicker()).getDirectoryHandle('Draft');
        const file=await (await draft.getFileHandle('A.txt')).getFile();
        return decodeText(new Uint8Array(await file.arrayBuffer())).text;
    }''')=='Keep this edit after interrupted write'

    def replace_source_b(text):
        page.evaluate('''async text=>{
            const draft=await (await showDirectoryPicker()).getDirectoryHandle('Draft');
            const writer=await (await draft.getFileHandle('B.txt')).createWritable();
            await writer.write(text);
            await writer.close();
        }''', text)

    # A note added in the editor uses visible-text offsets, including paragraph breaks.
    original='First paragraph.\n\nSecond has a useful phrase.'
    replace_source_b(original)
    open_file(1)
    page.wait_for_function("()=>document.querySelector('#editor').lastElementChild?.textContent==='Second has a useful phrase.'")
    page.locator('#editor').evaluate('''el=>{
        const text=el.lastElementChild.firstChild,selection=getSelection();
        const start=text.textContent.indexOf('useful phrase');
        selection.setBaseAndExtent(text,start,text,start+'useful phrase'.length);
    }''')
    page.locator('#note-add-button').click()
    assert page.locator('.note-anchor-preview').inner_text()=='useful phrase'
    page.locator('[name=noteText]').fill('Keep attached after a new paragraph')
    page.locator('#dialog button[type=submit]').click()
    page.wait_for_selector('#dialog',state='hidden')
    page.evaluate('atramentFlush()')
    open_file(2)
    replace_source_b('Prelude\n\n'+original)
    open_file(1)
    page.wait_for_function("()=>document.querySelector('#editor').firstElementChild?.textContent==='Prelude'")
    jump=page.locator('#notes-list [data-action=note-jump]')
    assert jump.inner_text()=='useful phrase', jump.inner_text()
    jump.click()
    assert page.evaluate('getSelection().toString()')=='useful phrase'
    assert not errors,errors
    context.close()
    print('PASS blocked and interrupted writes, responsive navigation/search/input, concurrent flush, selective reads, UTF-16/BOM/CRLF and note anchors after disk refresh')


def check_rtf_refresh_permissions(browser,url):
    context=browser.new_context()
    page=context.new_page()
    page.add_init_script("window.showDirectoryPicker=async()=> (await navigator.storage.getDirectory()).getDirectoryHandle('RTF refresh',{create:true});")
    page.goto(url)
    page.wait_for_selector('#app[aria-busy="false"]')
    page.evaluate(r'''async()=>{
        const {decodeFiles,importScrivener}=await import('/static/scrivener.js');
        const {bytesToBase64}=await import('/static/model.js');
        const root=await showDirectoryPicker(),draft=await root.getDirectoryHandle('Draft',{create:true}),notes=await root.getDirectoryHandle('Notes',{create:true});
        window.writeRtfFixture=async text=>{
            const writer=await (await draft.getFileHandle('B.rtf',{create:true})).createWritable();
            await writer.write(text);
            await writer.close();
        };
        const text=String.raw`{\rtf1\ansi Scene B}`;
        await writeRtfFixture(text);
        const other=await (await draft.getFileHandle('A.txt',{create:true})).createWritable();
        await other.write('Scene A');await other.close();
        const files=await decodeFiles(['Scene A',text].map((value,index)=>({
            name:index?'Draft/B.rtf':'Draft/A.txt',base64:bytesToBase64(new TextEncoder().encode(value))
        })));
        const project=importScrivener(files,['A','B'].map(title=>({role:'scene',title,parent:''})),'RTF refresh');
        const metadata=await (await notes.getFileHandle('atrament.json',{create:true})).createWritable();
        await metadata.write(JSON.stringify({version:1,project}));await metadata.close();
    }''')
    page.locator('[data-action=scrivener-import]').click()
    page.wait_for_selector('#dialog',state='hidden')
    page.get_by_role('button',name='B',exact=True).click()
    page.wait_for_function("()=>document.querySelector('#editor').isContentEditable && document.querySelector('#editor').innerText==='Scene B'")
    page.get_by_role('button',name='A',exact=True).click()
    page.evaluate(r"window.protectedRtf=String.raw`{\rtf1\ansi Scene B{\object hidden}}`;writeRtfFixture(protectedRtf)")
    page.get_by_role('button',name='B',exact=True).click()
    page.wait_for_function("()=>!document.querySelector('#editor').isContentEditable && document.querySelector('#editor').innerText==='Scene B'",timeout=3500)
    assert page.locator('#editor').get_attribute('aria-readonly')=='true'
    assert page.locator('#paste-button').is_disabled()
    # External removal of the object restores editing. A later protection-only
    # refresh in the whole manuscript should keep the existing section mounted.
    page.get_by_role('button',name='A',exact=True).click()
    page.evaluate(r"writeRtfFixture(String.raw`{\rtf1\ansi Scene B}`)")
    page.get_by_role('button',name='B',exact=True).click()
    page.wait_for_function("()=>document.querySelector('#editor').isContentEditable")
    page.evaluate('''async()=>{
        await writeRtfFixture(protectedRtf);
        const {ScrivenerFolder}=await import('/static/scrivener.js'),read=ScrivenerFolder.prototype.read;
        const gate=new Promise(resolve=>window.releaseProtectedRead=resolve);
        ScrivenerFolder.prototype.read=async function(id,names) {
            const result=await read.call(this,id,names);
            if(names?.includes('Draft/B.rtf'))await gate;
            return result;
        };
    }''')
    page.locator('#edit-manuscript').click()
    section=page.locator('.manuscript-file[aria-label="B"]')
    assert section.get_attribute('contenteditable')=='true'
    section.evaluate('element=>window.protectedSection=element')
    page.evaluate('releaseProtectedRead()')
    page.wait_for_selector('.manuscript-file[aria-label="B"][aria-readonly="true"]')
    assert section.evaluate('element=>element===protectedSection && !element.isContentEditable')
    context.close()
    print('PASS RTF object protection refresh with unchanged text in single-scene and whole manuscript editing')


def check_android_bridge(browser,url):
    context=browser.new_context();page=context.new_page()
    page.add_init_script('''
        const state=new Map();
        window.AtramentAndroid={postMessage(message){
            const {id,method,payload}=JSON.parse(message);let response;
            if(method==='getState')response={ok:true,result:state.get(payload.key)??null};
            else if(method==='putState'){state.set(payload.key,payload.value);response={ok:true,result:true};}
            else response={ok:false,error:'Unsupported operation'};
            queueMicrotask(()=>window.__atramentNativeReply(id,response));
        }};
    ''')
    page.goto(url);page.wait_for_selector('#app[aria-busy="false"]')
    assert page.locator('html').get_attribute('data-runtime')=='android'
    page.evaluate('''async()=>{
        const {nativeRequest}=await import('/static/native.js');
        const value={text:'Zażółć 🪶\\n'.repeat(20000)};
        await nativeRequest('putState',{key:'bridge-test',value});
        if((await nativeRequest('getState',{key:'bridge-test'})).text!==value.text)throw Error('Android snapshot changed');
        try{await nativeRequest('unsupported');throw Error('Missing bridge error');}catch(error){if(error.message!=='Unsupported operation')throw error;}
    }''')
    context.close()
    print('PASS Android bridge initialization, large Unicode snapshot round-trip and error propagation with worker serialization')


if __name__=='__main__':
    import threading
    from http.server import ThreadingHTTPServer
    from app import AppHandler
    from generate_icons import launch
    from playwright.sync_api import sync_playwright
    class QuietHandler(AppHandler):
        def log_message(self,*args):pass
    server=ThreadingHTTPServer(('127.0.0.1',0),QuietHandler)
    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    try:
        with sync_playwright() as p:
            browser=launch(p)
            url=f'http://localhost:{server.server_port}'
            check_rtf_refresh_permissions(browser,url)
            check_background_save(browser,url)
            check_android_bridge(browser,url)
            browser.close()
    finally:
        server.shutdown();server.server_close();thread.join()
