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
    assert not errors,errors
    context.close()
    print('PASS blocked write: responsive navigation/search/input, newer edits retained, ordered/coalesced saves, flush waits, selective reads and UTF-16/BOM/CRLF')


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
            browser=launch(p);check_background_save(browser,f'http://localhost:{server.server_port}');check_android_bridge(browser,f'http://localhost:{server.server_port}');browser.close()
    finally:
        server.shutdown();server.server_close();thread.join()
