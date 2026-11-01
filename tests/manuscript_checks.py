"""Combined manuscript editing with real filesystem handles and navigation saves."""
import sys
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))


def check_manuscript(browser,url):
    context=browser.new_context(viewport={'width':1440,'height':1000})
    page=context.new_page();errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    # Disable only the delayed source autosave: navigation must save on its own.
    page.add_init_script("""
        const timer=window.setTimeout.bind(window);window.setTimeout=(callback,delay,...args)=>timer(callback,delay===800?60000:delay,...args);
        window.showDirectoryPicker=async()=> (await navigator.storage.getDirectory()).getDirectoryHandle('Whole manuscript',{create:true});
        window.writeManuscriptFile=async(name,bytes)=>{const root=await showDirectoryPicker(),[dir,leaf]=name.split('/'),folder=await root.getDirectoryHandle(dir,{create:true}),file=await folder.getFileHandle(leaf,{create:true}),stream=await file.createWritable();await stream.write(bytes);await stream.close();};
        window.readManuscriptFile=async name=>{const root=await showDirectoryPicker(),[dir,leaf]=name.split('/'),folder=await root.getDirectoryHandle(dir);return new Uint8Array(await (await (await folder.getFileHandle(leaf)).getFile()).arrayBuffer());};
    """)
    page.goto(url);page.wait_for_selector('#app[aria-busy="false"]')
    fixture=page.evaluate('''async()=>{
        const {decodeFiles,importScrivener}=await import('/static/scrivener.js'),{writeRTF}=await import('/static/scrivener-format.js'),{bytesToBase64,uid}=await import('/static/model.js');
        const specs=[['Draft/1 Act.txt','part','',''],['Draft/2 Second.txt','scene','4','Second text'],['Draft/3 First.rtf','scene','3','First **literal** text'],['Draft/4 Folder.txt','folder','4',''],['Draft/5 Chapter.txt','chapter','0','Chapter opening'],['Draft/6 Other.txt','other','','Reference only'],['Notes/7 Person.txt','character','','Person description']];
        const files=await decodeFiles(specs.map(([name,,,text])=>({name,base64:bytesToBase64(name.endsWith('.rtf')?writeRTF(text):new TextEncoder().encode(text))})));
        for(const file of files)await writeManuscriptFile(file.name,file.bytes);
        const project=importScrivener(files,specs.map(([,role,parent],i)=>({role,parent,title:'Custom '+i})),'Whole story');project.settings={language:'pl'};
        const loose=uid();project.files[loose]={id:loose,name:'Loose.txt',title:'Loose',text:'Loose text'};
        await writeManuscriptFile('Notes/atrament.json',JSON.stringify({version:1,project}));
        return {entries:project.scrivener.entries,loose};
    }''')
    page.locator('[data-action=scrivener-import]').click();page.wait_for_selector('#dialog',state='hidden')
    entries=fixture['entries'];expected=[entries[i]['fileId'] for i in [0,4,1,3,2]]
    button=page.locator('#edit-manuscript')
    assert button.inner_text()=='Edytuj całość'
    assert button.locator('xpath=preceding-sibling::button').get_attribute('data-action')=='scrivener-menu'

    def state():
        return page.evaluate("async()=> (await (await import('/static/storage.js')).getState('project'))")

    def source(name):
        return page.evaluate('''async name=>{const bytes=await readManuscriptFile(name);return name.endsWith('.rtf')?(await import('/static/scrivener-format.js')).readRTF(bytes).text:new TextDecoder().decode(bytes);}''',name)

    def wait_saved(name,text):
        page.wait_for_function('''async({name,text})=>{const bytes=await readManuscriptFile(name);return new TextDecoder().decode(bytes)===text;}''',arg={'name':name,'text':text})
        page.locator('#operation-progress').wait_for(state='hidden')

    def open_single(index):
        page.locator(f'[data-action=node-open][data-id="{entries[index]["nodeId"]}"]').click()
        page.wait_for_function('id=>!document.querySelector("#editor").classList.contains("manuscript-editor")&&document.querySelector("#document-title").textContent===id',arg='Custom '+str(index))

    # Switch twice before the idle autosave can run, then reopen the original file.
    open_single(1);page.locator('#editor').fill('Saved on single-file switch')
    open_single(2);wait_saved(entries[1]['name'],'Saved on single-file switch')
    open_single(1);assert page.locator('#editor').inner_text()=='Saved on single-file switch'
    page.locator('#editor').fill('Saved when entering whole mode');button.click()
    page.wait_for_selector('.manuscript-file');wait_saved(entries[1]['name'],'Saved when entering whole mode')
    assert button.get_attribute('aria-pressed')=='true'
    assert page.locator('.manuscript-file').evaluate_all('els=>els.map(el=>el.dataset.fileId)')==expected
    assert page.locator('.manuscript-divider').count()==len(expected)-1
    assert page.locator('.manuscript-file').count()==5
    assert 'Person description' not in page.locator('#editor').inner_text()
    assert 'Reference only' not in page.locator('#editor').inner_text()
    assert 'Loose text' not in page.locator('#editor').inner_text()
    assert page.locator('.manuscript-divider').first.evaluate("el=>getComputedStyle(el).borderTopStyle==='dashed'&&Math.abs(el.getBoundingClientRect().width-el.closest('.paper').clientWidth)<2")
    assert page.locator('.manuscript-file').last.inner_text()=='First **literal** text'

    section=lambda index:page.locator(f'.manuscript-file[data-file-id="{entries[index]["fileId"]}"]')
    section(1).fill('Saved by clicking next file');section(3).click()
    wait_saved(entries[1]['name'],'Saved by clicking next file')
    section(3).fill('Previously empty folder');section(2).click()
    wait_saved(entries[3]['name'],'Previously empty folder')
    # Character-boundary arrows cross protected separators in both directions.
    section(1).fill('Saved by keyboard navigation');section(1).press('Control+End');section(1).press('ArrowRight')
    page.wait_for_function('id=>document.activeElement.dataset.fileId===id',arg=entries[3]['fileId'])
    wait_saved(entries[1]['name'],'Saved by keyboard navigation')
    section(3).press('Control+Home');section(3).press('ArrowLeft')
    page.wait_for_function('id=>document.activeElement.dataset.fileId===id',arg=entries[1]['fileId'])
    page.locator('#operation-progress').wait_for(state='hidden')
    # Deletion at either edge keeps files and separators intact.
    section(1).press('Control+End');section(1).press('Delete')
    assert page.locator('.manuscript-file').count()==5 and page.locator('.manuscript-divider').count()==4
    section(1).press('Control+Home');section(1).press('Backspace')
    assert section(1).inner_text()=='Saved by keyboard navigation'
    # Formatting, paste and undo continue to operate within the active file.
    section(1).press('Control+a');page.locator('#bold-button').click()
    assert section(1).locator('strong,b').count()==1
    section(1).press('Control+End');page.keyboard.insert_text(' appended');section(1).press('Control+z')
    assert section(1).inner_text()=='Saved by keyboard navigation'
    section(1).evaluate('el=>{const data=new DataTransfer();data.setData("text/plain"," pasted");el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}));}')
    assert section(1).inner_text()=='Saved by keyboard navigation pasted'
    # A selection across a separator cannot merge or remove source files.
    page.evaluate('''()=>{const files=document.querySelectorAll('.manuscript-file'),range=document.createRange();range.setStart(files[2].querySelector('p'),0);range.setEnd(files[3].querySelector('p'),0);getSelection().removeAllRanges();getSelection().addRange(range);}''')
    page.keyboard.press('Backspace')
    assert page.locator('.manuscript-file').count()==5 and page.locator('.manuscript-divider').count()==4
    assert section(1).inner_text()=='Saved by keyboard navigation pasted'
    # RTF is saved to its own source; comments use offsets within that file.
    section(2).fill('RTF whole mode edit');section(2).press('Control+a')
    page.locator('[data-action=note-add]').first.click();page.locator('textarea[name=noteText]').fill('Whole mode comment')
    page.locator('#dialog form').evaluate('form=>form.requestSubmit()');page.wait_for_selector('#dialog',state='hidden')
    section(1).click();page.locator('#operation-progress').wait_for(state='hidden')
    page.wait_for_function('''async()=>{const {readRTF}=await import('/static/scrivener-format.js');return readRTF(await readManuscriptFile('Draft/3 First.rtf')).text==='RTF whole mode edit';}''')
    assert source(entries[6]['name'])=='Person description' and source(entries[5]['name'])=='Reference only'
    note=state()['notes'][-1];assert note['fileId']==entries[2]['fileId'] and note['anchor']['start']==0
    assert note['anchor']['quote']=='RTF whole mode edit'
    # Leaving the combined view saves immediately and preserves the active file.
    section(1).fill('Saved when leaving whole mode');button.click()
    page.wait_for_selector('.manuscript-file',state='detached');wait_saved(entries[1]['name'],'Saved when leaving whole mode')
    assert page.locator('#editor').inner_text()=='Saved when leaving whole mode'
    assert button.get_attribute('aria-pressed')=='false'
    button.click();page.wait_for_selector('.manuscript-file')
    page.set_viewport_size({'width':800,'height':1100})
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert page.locator('.manuscript-divider').first.evaluate("el=>Math.abs(el.getBoundingClientRect().width-el.closest('.paper').clientWidth)<2")
    page.set_viewport_size({'width':1440,'height':1000})
    page.locator('#document-scroll').evaluate('el=>el.scrollTop=0')
    page.screenshot(path=str(ROOT/'.test-artifacts/whole-manuscript.png'))
    section(1).fill('Saved by sidebar navigation');open_single(2);wait_saved(entries[1]['name'],'Saved by sidebar navigation')
    assert page.locator('#editor').inner_text()=='RTF whole mode edit'
    page.reload();page.wait_for_selector('#app[aria-busy="false"]')
    assert page.locator('#editor').inner_text()=='RTF whole mode edit'
    # A failed background save allows navigation and retains the pending edit.
    open_single(1);page.locator('#editor').fill('Keep pending edit after conflict')
    page.evaluate("writeManuscriptFile('Draft/2 Second.txt','External change during edit')")
    page.locator(f'[data-action=node-open][data-id="{entries[2]["nodeId"]}"]').click()
    page.wait_for_selector('#notice.error',state='visible')
    assert page.locator('#document-title').inner_text()=='Custom 2'
    open_single(1)
    assert page.locator('#editor').inner_text()=='Keep pending edit after conflict'
    assert source(entries[1]['name'])=='External change during edit'
    page.wait_for_function("async()=>Object.values((await (await import('/static/storage.js')).getState('project')).files).some(file=>file.text==='Keep pending edit after conflict')")
    assert not errors,errors
    context.close()
    print('PASS whole manuscript tree order, separators, excluded files, TXT/RTF editing, file-local comments and immediate click/keyboard/mode/individual-file saves')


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
            browser=launch(p);check_manuscript(browser,f'http://localhost:{server.server_port}');browser.close()
    finally:
        server.shutdown();server.server_close();thread.join()
