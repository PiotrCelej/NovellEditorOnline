"""Local Scrivener browser tests with real filesystem handles and synthetic files."""
import json
import sys
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from app import AppHandler
from generate_icons import launch
from playwright.sync_api import sync_playwright
from manuscript_checks import check_manuscript
from background_save_checks import check_rtf_refresh_permissions,check_background_save,check_android_bridge


class QuietHandler(AppHandler):
    def log_message(self,*args):pass


def check_mapping_defaults(browser,url):
    context=browser.new_context(viewport={'width':1440,'height':1000})
    page=context.new_page()
    page.add_init_script("window.showDirectoryPicker=async()=> (await navigator.storage.getDirectory()).getDirectoryHandle('Mapping defaults',{create:true});")
    page.goto(url);page.wait_for_selector('#app[aria-busy="false"]')
    page.evaluate('''async()=>{
        const root=await showDirectoryPicker(),draft=await root.getDirectoryHandle('Draft',{create:true});
        for(let i=0;i<10;i++){const file=await draft.getFileHandle(`${i+1} Item.txt`,{create:true}),stream=await file.createWritable();await stream.write('Text '+i);await stream.close();}
    }''')
    page.locator('[data-action=scrivener-import]').click();page.wait_for_selector('[data-source-index]')
    roles=page.locator('.scrivener-role');parents=page.locator('.scrivener-parent')
    for index,role in enumerate(['part','chapter','scene','scene','part','chapter','scene','scene','character']):
        roles.nth(index).select_option(role)
    assert [parents.nth(i).input_value() for i in range(9)]==['','0','1','1','','4','5','5','']
    parents.nth(2).select_option('')
    parents.nth(6).select_option('1')
    assert parents.nth(7).input_value()=='1'
    page.locator('.scrivener-title').nth(1).fill('Renamed chapter');page.locator('.scrivener-title').nth(1).dispatch_event('change')
    assert parents.nth(2).input_value()=='' and parents.nth(6).input_value()=='1'
    assert parents.nth(7).locator('option:checked').inner_text()=='Renamed chapter'
    roles.nth(1).select_option('note')
    assert parents.nth(3).input_value()=='0' and parents.nth(6).input_value()=='5' and parents.nth(7).input_value()=='5'
    roles.nth(1).select_option('chapter')
    assert parents.nth(2).input_value()=='' and parents.nth(3).input_value()=='1'
    page.locator('#dialog form').evaluate('form=>form.requestSubmit()');page.wait_for_selector('#dialog',state='hidden')
    page.evaluate('window.atramentFlush()')
    state=page.evaluate("async()=> (await (await import('/static/storage.js')).getState('project'))")
    entries=state['scrivener']['entries'];nodes={node['id']:node for node in state['nodes']}
    assert nodes[entries[3]['nodeId']]['parent']==entries[1]['nodeId']
    assert nodes[entries[5]['nodeId']]['parent']==entries[4]['nodeId']
    assert nodes[entries[2]['nodeId']]['parent']==next(node['id'] for node in state['nodes'] if node['type']=='root')
    # An old stored Other folder is displayed as a top-level sidebar section after reopening too.
    page.reload();page.wait_for_selector('#app[aria-busy="false"]')
    sections=page.locator('#sidebar-content > section')
    assert sections.locator('[data-action=section][data-key=other]').count()==1
    other=page.locator('section').filter(has=page.locator('[data-action=section][data-key=other]'))
    tree=page.locator('section').filter(has=page.locator('[data-action=section][data-key=tree]'))
    files=page.locator('section').filter(has=page.locator('[data-action=section][data-key=files]'))
    other_id=entries[9]['fileId'];other_node=entries[9]['nodeId']
    assert other.locator(f'[data-action=file-open][data-id="{other_id}"]').count()==1
    assert other.locator('[data-action=add-other],[data-action=file-edit],[data-action=node-edit]').count()==0
    assert tree.locator(f'[data-id="{other_node}"],[data-id="{state["scrivener"]["otherFolderId"]}"]').count()==0
    assert files.locator(f'[data-id="{other_id}"]').count()==0
    other.locator('[data-action=file-open]').click();page.wait_for_function("()=>document.querySelector('#editor').contentEditable==='false'")
    page.locator('#search').fill('10 Item');assert other.locator('[data-action=file-open]').is_visible()
    page.locator('#search').fill('');other.locator('[data-action=section]').click()
    assert other.locator('[data-action=file-open]').is_hidden()
    print('PASS inherited mapping parents, manual overrides, role changes, persisted mapping and top-level read-only Other')
    context.close()


def check_remapping(browser,url):
    context=browser.new_context(viewport={'width':1440,'height':1000})
    page=context.new_page();errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    page.add_init_script("window.showDirectoryPicker=async()=> (await navigator.storage.getDirectory()).getDirectoryHandle('Remapping',{create:true});")
    page.goto(url);page.wait_for_selector('#app[aria-busy="false"]')
    page.evaluate('''async()=>{
        const {decodeFiles,importScrivener}=await import('/static/scrivener.js'),{bytesToBase64,uid}=await import('/static/model.js');
        const roles=['part','chapter','folder','scene','other','characterFolder','character','placeFolder','place','note'],parents=['','0','1','2','','','5','','7',''];
        const root=await showDirectoryPicker();
        window.writeRemappingFile=async(name,text)=>{const [dir,leaf]=name.split('/'),folder=await root.getDirectoryHandle(dir,{create:true}),file=await folder.getFileHandle(leaf,{create:true}),stream=await file.createWritable();await stream.write(text);await stream.close();};
        const files=await decodeFiles(roles.map((role,i)=>({name:`${i<5?'Draft':'Notes'}/${i+1} ${role}.txt`,base64:bytesToBase64(new TextEncoder().encode('Text '+i))})));
        for(const file of files)await writeRemappingFile(file.name,file.text);
        const project=importScrivener(files,roles.map((role,i)=>({role,title:'Custom '+role,parent:parents[i]})),'Remapping');
        project.characters[0].aliases=['Alias'];project.characters[0].group='main';
        const now=new Date().toISOString();project.notes.push({id:uid(),fileId:project.scrivener.entries[2].fileId,text:'Keep this comment',anchor:null,createdAt:now,updatedAt:now});
        project.writingStats={goal:500,days:{'2026-10-31':23}};
        await writeRemappingFile('Notes/atrament.json',JSON.stringify({version:1,project}));
    }''')
    page.locator('[data-action=scrivener-import]').click();page.wait_for_selector('#dialog',state='hidden')

    def state():
        page.evaluate('window.atramentFlush()')
        return page.evaluate("async()=> (await (await import('/static/storage.js')).getState('project'))")

    def remap():
        page.locator('[data-action=scrivener-menu]').click()
        assert page.locator('[data-action=scrivener-map]').inner_text()=='Change file mapping…'
        page.locator('[data-action=scrivener-map]').click();page.wait_for_selector('.scrivener-role')
        assert page.locator('[data-source-index]').count()==10

    def submit():
        page.locator('#dialog form').evaluate('form=>form.requestSubmit()');page.wait_for_selector('#dialog',state='hidden')

    before=state();remap()
    expected_roles=['part','chapter','folder','scene','','characterFolder','character','placeFolder','place','note']
    assert page.locator('.scrivener-role').evaluate_all('els=>els.map(el=>el.value)')==expected_roles
    assert page.locator('.scrivener-parent').evaluate_all('els=>els.map(el=>el.value)')==['','0','1','2','','','5','','7','']
    assert page.locator('.scrivener-title').nth(3).input_value()=='Custom scene'
    # Existing mapped parents appear once, using their dialog row instead of an obsolete identity.
    assert page.locator('.scrivener-parent').nth(3).locator('option[value^="existing:"]').count()==0
    submit();unchanged=state()
    for key in ['files','nodes','characters','places','researchFolders','whiteboard','notes','scrivener','writingStats','activeFile']:
        assert unchanged[key]==before[key],key
    remap();page.locator('.scrivener-role').nth(0).select_option('note');page.locator('#dialog-close').click()
    assert state()['scrivener']==before['scrivener']

    folder_entry=before['scrivener']['entries'][2]
    page.locator(f'[data-action=node-open][data-id="{folder_entry["nodeId"]}"]').click(force=True)
    page.wait_for_function("()=>document.querySelector('#editor').textContent==='Text 2'")
    page.locator('#editor').fill('Folder edits before remapping')
    remap();roles=page.locator('.scrivener-role');parents=page.locator('.scrivener-parent')
    roles.nth(3).select_option('note');page.locator('.scrivener-title').nth(3).fill('Scene as note')
    roles.nth(2).select_option('')
    roles.nth(4).select_option('scene');parents.nth(4).select_option('1')
    roles.nth(6).select_option('place');parents.nth(6).select_option('7')
    roles.nth(9).select_option('character');parents.nth(9).select_option('5')
    submit();after=state();entries=after['scrivener']['entries']
    assert [entry['role'] for entry in entries]==['part','chapter','other','note','scene','characterFolder','place','placeFolder','place','character']
    assert [entry['nodeId'] for entry in entries]==[entry['nodeId'] for entry in before['scrivener']['entries']]
    assert after['notes']==before['notes']
    assert after['files'][entries[2]['fileId']]['text']=='Folder edits before remapping'
    assert page.evaluate("async()=>{const root=await showDirectoryPicker(),draft=await root.getDirectoryHandle('Draft');return (await (await draft.getFileHandle('3 folder.txt')).getFile()).text();}")=='Folder edits before remapping'
    assert next(node for node in after['nodes'] if node['id']==entries[4]['nodeId'])['parent']==entries[1]['nodeId']
    assert len(after['whiteboard'])==1 and after['whiteboard'][0]['text']=='Text 3' and after['whiteboard'][0]['title']=='Scene as note'
    assert len(after['characters'])==1 and after['characters'][0]['description']=='Text 9'
    assert len(after['places'])==2 and next(card for card in after['places'] if card['id']==entries[6]['nodeId'])['aliases']==['Alias']
    remap();roles=page.locator('.scrivener-role');assert roles.nth(2).input_value()==''
    roles.nth(2).select_option('folder');page.locator('.scrivener-parent').nth(2).select_option('1');submit();after=state()
    assert all(entry['role']!='other' for entry in after['scrivener']['entries'])
    page.reload();page.wait_for_selector('#app[aria-busy="false"]');remap()
    assert page.locator('.scrivener-role').nth(3).input_value()=='note'
    assert page.locator('.scrivener-title').nth(3).input_value()=='Scene as note'
    assert page.locator('.scrivener-parent').nth(6).input_value()=='7'
    page.locator('#dialog-close').click()
    # A source edited while the dialog is open invalidates the pending mapping.
    remap();page.evaluate("async()=>{const root=await showDirectoryPicker(),draft=await root.getDirectoryHandle('Draft'),file=await draft.getFileHandle('5 other.txt'),stream=await file.createWritable();await stream.write('External text');await stream.close();}")
    page.locator('#dialog form').evaluate('form=>form.requestSubmit()')
    page.wait_for_function("()=>!!document.querySelector('#form-error')?.textContent")
    assert page.locator('#dialog').is_visible();page.locator('#dialog-close').click()
    remap();submit();refreshed=state()
    assert refreshed['files'][entries[4]['fileId']]['text']=='External text'
    assert not errors,json.dumps(errors)
    print('PASS remapping all roles, prefilled values, unchanged identities/comments/cards, cancellation, role conversion, persistence and stale sources')
    print('PASS remapping model:',page.evaluate((ROOT/'tests/scrivener_remapping_scenarios.js').read_text(encoding='utf-8')))
    context.close()


def check_source_reconciliation(browser,url):
    context=browser.new_context(viewport={'width':1440,'height':1000})
    page=context.new_page();errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    page.add_init_script("window.showDirectoryPicker=async()=> (await navigator.storage.getDirectory()).getDirectoryHandle('Source reconciliation',{create:true});")
    page.goto(url);page.wait_for_selector('#app[aria-busy="false"]')
    page.evaluate('''async()=>{
        const {decodeFiles,importScrivener}=await import('/static/scrivener.js'),{bytesToBase64,uid}=await import('/static/model.js');
        window.writeSource=async(name,text)=>{const root=await showDirectoryPicker(),[dir,leaf]=name.split('/'),folder=await root.getDirectoryHandle(dir,{create:true}),file=await folder.getFileHandle(leaf,{create:true}),stream=await file.createWritable();await stream.write(text);await stream.close();};
        window.renameSource=async(before,after,text)=>{await writeSource(after,text);const root=await showDirectoryPicker(),[dir,leaf]=before.split('/');await (await root.getDirectoryHandle(dir)).removeEntry(leaf);};
        const names=['Draft/1 Part [10].txt','Draft/2 Chapter [20].txt','Draft/3 Scene [30].txt','Draft/4 Plain.txt','Notes/5 Characters [50].txt','Notes/6 Person [60].txt','Notes/7 Note [70].txt'];
        const texts=['','','Scene text','Unique plain text','','Person text','Note text'];
        const roles=['part','chapter','scene','scene','characterFolder','character','note'],parents=['','0','1','1','','4',''];
        const files=await decodeFiles(names.map((name,i)=>({name,base64:bytesToBase64(new TextEncoder().encode(texts[i]))})));
        for(const file of files)await writeSource(file.name,file.text);
        const project=importScrivener(files,roles.map((role,i)=>({role,title:'Custom '+role,parent:parents[i]})),'Reconciliation');
        project.characters[0].aliases=['Alias'];project.characters[0].group='main';
        const now=new Date().toISOString();project.notes.push({id:uid(),fileId:project.scrivener.entries[2].fileId,text:'Keep comment',anchor:null,createdAt:now,updatedAt:now});
        await writeSource('Notes/atrament.json',JSON.stringify({version:1,project}));
    }''')
    page.locator('[data-action=scrivener-import]').click();page.wait_for_selector('#dialog',state='hidden')

    def state():
        page.evaluate('window.atramentFlush()')
        return page.evaluate("async()=> (await (await import('/static/storage.js')).getState('project'))")

    def action(name):
        page.locator('[data-action=scrivener-menu]').click();page.locator(f'[data-action=scrivener-{name}]').click()

    def submit():
        page.locator('#dialog form').evaluate('form=>form.requestSubmit()');page.wait_for_selector('#dialog',state='hidden')

    before=state();chapter=before['scrivener']['entries'][1];scene=before['scrivener']['entries'][2]
    page.evaluate("async()=>{await renameSource('Draft/2 Chapter [20].txt','Draft/8 Renamed chapter [20].txt','');await writeSource('Draft/9 Added [90].txt','Added text');}")
    action('sync');page.wait_for_selector('[data-source-index]')
    assert page.locator('[data-source-index]').count()==1,'A renamed source was offered as a new file'
    page.locator('.scrivener-role').select_option('scene')
    page.locator('.scrivener-parent').select_option('existing:'+chapter['nodeId']);submit()
    after=state();entries=after['scrivener']['entries']
    assert len(entries)==8 and all(entry['name']!='Draft/2 Chapter [20].txt' for entry in entries)
    assert next(entry for entry in entries if '[20]' in entry['name'])['nodeId']==chapter['nodeId']
    assert next(node for node in after['nodes'] if node['id']==scene['nodeId'])['parent']==chapter['nodeId']
    assert sum(node['title']=='Custom chapter' for node in after['nodes'])==1
    assert next(node for node in after['nodes'] if node['title']=='Added')['parent']==chapter['nodeId']
    assert after['notes']==before['notes']
    # Remapping in the same session must reconcile paths before prefilling its rows.
    page.evaluate("async()=>{await renameSource('Draft/3 Scene [30].txt','Draft/3 Renamed scene [30].txt','Updated scene text');await renameSource('Draft/4 Plain.txt','Draft/4 Renamed plain.txt','Unique plain text');await renameSource('Notes/5 Characters [50].txt','Notes/5 Renamed group [50].txt','');await renameSource('Notes/6 Person [60].txt','Notes/6 Renamed person [60].txt','Updated person');await renameSource('Notes/7 Note [70].txt','Notes/7 Renamed note [70].txt','Updated note');}")
    action('map');page.wait_for_selector('[data-source-index]')
    assert page.locator('[data-source-index]').count()==8
    assert page.locator('.scrivener-parent option[value^="existing:"]').count()==0,'Obsolete mapped parents remain available'
    assert page.locator('.scrivener-title').nth(1).input_value()=='Custom scene'
    assert page.locator('.scrivener-role').nth(6).input_value()=='character'
    page.locator('#dialog-close').click()
    # Cancelling the dialog must not mutate persisted identities.
    assert state()['scrivener']==after['scrivener']
    action('map');page.wait_for_selector('[data-source-index]');submit();mapped=state()
    by_id={entry['nodeId']:entry for entry in mapped['scrivener']['entries']}
    for entry in before['scrivener']['entries']:
        assert by_id[entry['nodeId']]['fileId']==entry['fileId']
    assert mapped['files'][scene['fileId']]['text']=='Updated scene text'
    assert mapped['characters'][0]['aliases']==['Alias'] and mapped['characters'][0]['description']=='Updated person'
    assert mapped['characters'][0]['folderId']==before['characters'][0]['folderId']
    assert mapped['whiteboard'][0]['text']=='Updated note'
    assert mapped['notes']==before['notes']
    # Missing containers are removed; surviving children keep a valid ancestor.
    page.evaluate("async()=>{const root=await showDirectoryPicker();await (await root.getDirectoryHandle('Draft')).removeEntry('8 Renamed chapter [20].txt');await (await root.getDirectoryHandle('Notes')).removeEntry('5 Renamed group [50].txt');}")
    action('sync');page.wait_for_selector('#dialog',state='hidden');clean=state()
    assert len(clean['scrivener']['entries'])==6
    assert all(node['id']!=chapter['nodeId'] for node in clean['nodes']) and chapter['fileId'] not in clean['files']
    assert next(node for node in clean['nodes'] if node['id']==scene['nodeId'])['parent']==before['scrivener']['entries'][0]['nodeId']
    assert not clean['researchFolders'] and 'folderId' not in clean['characters'][0]
    assert clean['notes']==before['notes']
    page.reload();page.wait_for_selector('#app[aria-busy="false"]')
    assert state()['scrivener']==clean['scrivener']
    action('sync');page.wait_for_selector('#dialog',state='hidden')
    assert state()['scrivener']==clean['scrivener'] and not errors,json.dumps(errors)
    backups=page.evaluate("async()=> (await (await import('/static/storage.js')).listBackups())")
    assert any(chapter['fileId'] in item['project']['files'] for item in backups)
    print('PASS renamed and added sources, remapping cancellation, stable identities/comments/cards, removed containers, persistence and recovery backup')
    context.close()


def check_language_preferences(browser,url):
    picker="window.fixtureFolder='Language A';window.showDirectoryPicker=async()=> (await navigator.storage.getDirectory()).getDirectoryHandle(fixtureFolder,{create:true});"
    context=browser.new_context(viewport={'width':1440,'height':1000},locale='pl-PL')
    page=context.new_page();page.add_init_script(picker);errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto(url);page.wait_for_selector('#app[aria-busy="false"]')
    assert page.locator('html').get_attribute('lang')=='en'

    def choose_language(value):
        if page.locator('#dialog').is_visible():page.locator('#dialog-close').click()
        page.locator('#sidebar [data-action=settings]').click();page.locator('#setting-language').select_option(value)
        page.wait_for_function("value=>document.documentElement.lang===value&&document.querySelector('#setting-language')?.value===value",arg=value)
        page.wait_for_function("async value=>(await (await import('/static/storage.js')).getState('settings'))?.language===value",arg=value)

    def seed(target,name,text,metadata=None):
        target.evaluate('''async({name,text,metadata})=>{
            const root=await navigator.storage.getDirectory(),folder=await root.getDirectoryHandle(name,{create:true}),draft=await folder.getDirectoryHandle('Draft',{create:true}),file=await draft.getFileHandle('1 Scene.txt',{create:true}),stream=await file.createWritable();await stream.write(text);await stream.close();
            if(metadata){const notes=await folder.getDirectoryHandle('Notes',{create:true}),file=await notes.getFileHandle('atrament.json',{create:true}),stream=await file.createWritable();await stream.write(metadata);await stream.close();}
        }''',{'name':name,'text':text,'metadata':metadata})

    def open_folder(target,name,new=False):
        target.evaluate('window.atramentFlush()');target.evaluate('name=>window.fixtureFolder=name',name)
        if target.locator('#dialog').is_visible():target.locator('#dialog-close').click()
        target.locator('[data-action=scrivener-menu]').click();target.locator('[data-action=scrivener-import]').click()
        if new:
            target.wait_for_selector('.scrivener-role');target.locator('.scrivener-role').select_option('scene')
            target.locator('#dialog form').evaluate('form=>form.requestSubmit()')
        target.wait_for_selector('#dialog',state='hidden');target.evaluate('window.atramentFlush()')

    def config(name):
        return page.evaluate('''async name=>{
            const root=await navigator.storage.getDirectory(),folder=await root.getDirectoryHandle(name),notes=await folder.getDirectoryHandle('Notes');return (await (await notes.getFileHandle('atrament.json')).getFile()).text();
        }''',name)

    choose_language('pl')
    page.reload();page.wait_for_selector('#app[aria-busy="false"]')
    assert page.locator('html').get_attribute('lang')=='pl'
    seed(page,'Language A','A text');open_folder(page,'Language A',new=True)
    choose_language('de')
    page.wait_for_function('''async()=>{
        const root=await showDirectoryPicker(),notes=await root.getDirectoryHandle('Notes'),file=await (await notes.getFileHandle('atrament.json')).getFile();return JSON.parse(await file.text()).project.settings.language==='de';
    }''')
    original=json.loads(config('Language A'))
    assert original['project']['settings']['language']=='de'
    seed(page,'Language B','B text');open_folder(page,'Language B',new=True)
    choose_language('es');page.evaluate('window.atramentFlush()')
    assert json.loads(config('Language B'))['project']['settings']['language']=='es'
    open_folder(page,'Language A');assert page.locator('html').get_attribute('lang')=='de'
    open_folder(page,'Language B');assert page.locator('html').get_attribute('lang')=='es'
    page.reload();page.wait_for_selector('#app[aria-busy="false"]')
    assert page.locator('html').get_attribute('lang')=='es'
    # A fresh device has no language preference or private project cache.
    other_context=browser.new_context(viewport={'width':1440,'height':1000},locale='pl-PL')
    other=other_context.new_page();other.add_init_script(picker);other.goto(url);other.wait_for_selector('#app[aria-busy="false"]')
    assert other.locator('html').get_attribute('lang')=='en'
    seed(other,'Language A','A text',metadata=config('Language A'))
    # Native hosts return the UTF-8 BOM as part of the metadata string.
    other.evaluate('''async()=>{
        const {ScrivenerFolder}=await import('/static/scrivener.js'),choose=ScrivenerFolder.prototype.choose;
        ScrivenerFolder.prototype.choose=async function(id){const selection=await choose.call(this,id);if(selection.metadata!=null)selection.metadata='\uFEFF'+selection.metadata;return selection;};
    }''')
    open_folder(other,'Language A');assert other.locator('html').get_attribute('lang')=='de'
    restored=other.evaluate("async()=> (await (await import('/static/storage.js')).getState('project'))")
    for key in ['id','title','nodes','scrivener','settings']:
        assert restored[key]==original['project'][key],key
    result=other.evaluate('''async()=>{
        const {getState}=await import('/static/storage.js'),{projectEntries,fromEntries,validateProject}=await import('/static/model.js');
        const p=await getState('project'),restored=fromEntries(projectEntries(p));
        return {archived:restored.settings.language,invalid:validateProject({...p,settings:{language:'unknown'}}).settings.language,text:p.files[p.activeFile].text};
    }''')
    assert result=={'archived':'de','invalid':'en','text':'A text'}
    assert not errors,json.dumps(errors)
    other_context.close();context.close()
    print('PASS English default, remembered device choice, independent project languages, reopening, portable configuration and ZIP')


def check_invalid_configuration(browser,url):
    context=browser.new_context()
    page=context.new_page();page.add_init_script("window.showDirectoryPicker=async()=> (await navigator.storage.getDirectory()).getDirectoryHandle('Invalid configuration',{create:true});")
    page.goto(url);page.wait_for_selector('#app[aria-busy="false"]')
    page.evaluate('''async()=>{
        const root=await showDirectoryPicker(),draft=await root.getDirectoryHandle('Draft',{create:true}),file=await draft.getFileHandle('Scene.txt',{create:true}),stream=await file.createWritable();await stream.write('Source text');await stream.close();
    }''')
    before=page.evaluate("async()=> (await (await import('/static/storage.js')).getState('project'))")
    for metadata in ['', '{broken', '{"version":1,"project":{}}']:
        page.evaluate('''async metadata=>{
            const root=await showDirectoryPicker(),notes=await root.getDirectoryHandle('Notes',{create:true}),file=await notes.getFileHandle('atrament.json',{create:true}),stream=await file.createWritable();await stream.write(metadata);await stream.close();
        }''',metadata)
        page.locator('[data-action=scrivener-import]').click()
        page.wait_for_selector('#notice.error',state='visible')
        assert page.locator('.scrivener-role').count()==0
        assert page.evaluate("async()=> (await (await import('/static/storage.js')).getState('project'))")==before
        assert page.evaluate('''async()=>{const root=await showDirectoryPicker(),notes=await root.getDirectoryHandle('Notes');return (await (await notes.getFileHandle('atrament.json')).getFile()).text();}''')==metadata
    context.close()
    print('PASS empty and invalid configuration preserved without remapping or replacing the project')


def main():
    server=ThreadingHTTPServer(('127.0.0.1',0),QuietHandler)
    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    try:
        with sync_playwright() as p:
            browser=launch(p)
            check_manuscript(browser,f'http://localhost:{server.server_port}')
            check_rtf_refresh_permissions(browser,f'http://localhost:{server.server_port}')
            check_background_save(browser,f'http://localhost:{server.server_port}')
            check_android_bridge(browser,f'http://localhost:{server.server_port}')
            check_language_preferences(browser,f'http://localhost:{server.server_port}')
            check_invalid_configuration(browser,f'http://localhost:{server.server_port}')
            check_mapping_defaults(browser,f'http://localhost:{server.server_port}')
            check_remapping(browser,f'http://localhost:{server.server_port}')
            check_source_reconciliation(browser,f'http://localhost:{server.server_port}')
            context=browser.new_context(viewport={'width':1440,'height':1000})
            page=context.new_page();errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
            page.add_init_script("window.showDirectoryPicker=async()=> (await navigator.storage.getDirectory()).getDirectoryHandle('Browser Scrivener',{create:true});")
            page.goto(f'http://localhost:{server.server_port}');page.wait_for_selector('#app[aria-busy="false"]')
            assert page.locator('#editor').get_attribute('contenteditable')=='false'
            page.evaluate(r'''async()=>{
                const root=await showDirectoryPicker();await root.getDirectoryHandle('Draft',{create:true});await root.getDirectoryHandle('Notes',{create:true});
                window.writeFixture=async(name,bytes)=>{const parts=name.split('/'),directory=await root.getDirectoryHandle(parts[0]),file=await directory.getFileHandle(parts[1],{create:true}),stream=await file.createWritable();await stream.write(bytes);await stream.close();};
                await writeFixture('Draft/1 Scene [1].txt','Initial scene');
                const {writeRTF}=await import('/static/scrivener-format.js');await writeFixture('Notes/2 Person [2].rtf',writeRTF('Person description'));
                await writeFixture('Notes/3 Other [3].txt','Unmapped reference');
            }''')
            page.locator('[data-action=scrivener-import]').click();page.wait_for_selector('[data-source-index]')
            assert page.locator('option[value=ignore]').count()==0
            page.locator('.scrivener-role').nth(0).select_option('scene');page.locator('.scrivener-role').nth(1).select_option('character')
            page.locator('#dialog form').evaluate('form=>form.requestSubmit()');page.wait_for_selector('#dialog',state='hidden')
            page.wait_for_function("()=>document.querySelector('#editor').contentEditable==='true'")
            page.locator('#editor').fill('Browser saved text');page.locator('#editor').press('Control+s')
            page.wait_for_function(r'''async()=>{
                const root=await showDirectoryPicker(),draft=await root.getDirectoryHandle('Draft');
                // Ctrl+S can replace this snapshot between getFile() and text().
                try{return await (await (await draft.getFileHandle('1 Scene [1].txt')).getFile()).text()==='Browser saved text';}
                catch(error){if(error.name==='NotReadableError')return false;throw error;}
            }''')
            assert not page.locator('#dialog').is_visible()
            page.locator('#operation-progress').wait_for(state='hidden')
            page.locator('[data-action=section][data-key=files]').click()
            state=page.evaluate("async()=> (await (await import('/static/storage.js')).getState('project'))")
            other=next(entry for entry in state['scrivener']['entries'] if entry['role']=='other')
            page.locator(f'[data-action=file-open][data-id="{other["fileId"]}"]').click(force=True)
            page.wait_for_function("()=>document.querySelector('#editor').contentEditable==='false'")
            scene=next(entry for entry in state['scrivener']['entries'] if entry['role']=='scene')
            page.evaluate("writeFixture('Draft/1 Scene [1].txt','External browser change')")
            page.locator(f'[data-action=file-open][data-id="{scene["fileId"]}"]').click(force=True)
            page.wait_for_function("()=>document.querySelector('#editor').textContent.includes('External browser change')")
            assert not page.locator('#dialog').is_visible()
            person=state['characters'][0]['id']
            page.evaluate(r'''async()=>{const {writeRTF}=await import('/static/scrivener-format.js');await writeFixture('Notes/2 Person [2].rtf',writeRTF('Updated externally'));}''')
            page.locator(f'[data-action=entity][data-id="{person}"]').click();page.wait_for_selector('textarea[name=description]')
            assert page.locator('textarea[name=description]').input_value()=='Updated externally'
            page.locator('textarea[name=description]').fill('Updated card');page.locator('#dialog form').evaluate('form=>form.requestSubmit()');page.wait_for_selector('#dialog',state='hidden')
            page.evaluate('window.atramentFlush()')
            page.reload();page.wait_for_selector('#app[aria-busy="false"]');page.wait_for_function("()=>document.querySelector('#editor').contentEditable==='true'")
            assert not page.locator('#dialog').is_visible()
            checks=page.evaluate(r'''async()=>{
                const {decodeText,encodeText,decodeFiles,importScrivener,appendScrivenerFiles,encodeSource}=await import('/static/scrivener.js');
                const {writeRTF,readRTF}=await import('/static/scrivener-format.js');
                const {bytesToBase64,projectEntries,fromEntries}=await import('/static/model.js');
                const {sceneFileIds}=await import('/static/writing-stats.js');
                const {createZip,readZip}=await import('/static/archive.js');
                let count=0;const assert=(value,message)=>{if(!value)throw Error(message);count++;};
                for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const bom of [false,true]){
                    if(encoding!=='utf-8'&&!bom)continue;
                    const bytes=encodeText('Zażółć 🪶\nNext',{encoding,bom,newline:'\r\n'}),decoded=decodeText(bytes);
                    assert(decoded.text==='Zażółć 🪶\nNext'&&decoded.encoding===encoding&&decoded.bom===bom,'Text encoding');
                    assert(bytesToBase64(encodeText(decoded.text,decoded))===bytesToBase64(bytes),'BOM and newline');
                }
                const rich='RTF łóż 🪶\n{braces} \\backslash';assert(readRTF(writeRTF(rich)).text===rich,'Unicode RTF');
                const files=await decodeFiles(['Draft/1 Part.txt','Draft/2 Scene.txt','Notes/3 Person.rtf','Notes/4 Place.txt','Notes/5 Note.txt','Notes/6 Other.txt'].map((name,i)=>({name,base64:bytesToBase64(i===2?writeRTF('Person'):new TextEncoder().encode(i===0?'':'Text '+i))}))),rows=[{role:'part',title:'Part',parent:''},{role:'scene',title:'Scene',parent:'0'},{role:'character',title:'Person',parent:''},{role:'place',title:'Place',parent:''},{role:'note',title:'Note',parent:''},{role:'',title:'Other',parent:''}];
                const project=importScrivener(files,rows,'Test');assert(project.scrivener.entries.length===6,'All files included');assert(project.scrivener.entries[5].role==='other','Other role');assert(sceneFileIds(project).size===1,'Other excluded from stats');
                assert(project.characters[0].description==='Person'&&project.places[0].description==='Text 3'&&project.whiteboard[0].text==='Text 4','Research roles');
                assert(!!project.files[project.scrivener.entries[0].fileId],'Empty structure can be edited');
                const restored=fromEntries(await readZip(createZip(projectEntries(project))));assert(restored.scrivener.otherFolderId===project.scrivener.otherFolderId&&restored.scrivener.entries.length===6,'Archive mappings');
                try{appendScrivenerFiles(project,files,rows);throw Error('Duplicate accepted');}catch(error){assert(error.message!=='Duplicate accepted','Duplicate blocked');}
                try{importScrivener(files,[...rows.slice(0,5),{...rows[5],role:'ignore'}],'Invalid');throw Error('Ignore accepted');}catch(error){assert(error.message!=='Ignore accepted','Skip rejected');}
                const objects=await decodeFiles([{name:'Notes/Objects.rtf',base64:bytesToBase64(new TextEncoder().encode('{\\rtf1\\ansi text {\\object hidden}}'))}]);
                try{encodeSource('Changed',objects[0]);throw Error('Object removed');}catch(error){assert(error.message!=='Object removed','RTF objects');}
                return count;
            }''')
            print('PASS browser filesystem, direct TXT/RTF save, read-only Other, external changes, persisted handles; model checks:',checks)
            print('PASS notes and ZIP:',page.evaluate((ROOT/'tests/notes_scenarios.js').read_text(encoding='utf-8')))
            page.locator('#sidebar [data-action=settings]').click();assert page.locator('#setting-language option').count()==5
            assert page.locator('#dialog [data-action=export],#dialog [data-action=import-project]').count()==0
            assert page.locator('#dialog [data-action=backups]').count()==1
            assert page.locator('#setting-size option').evaluate_all('els=>els.map(el=>Number(el.value))')==list(range(8,33,2))
            assert 'Google' not in page.locator('#dialog-body').inner_text()
            page.locator('#setting-language').select_option('en');page.wait_for_selector('#setting-language');page.locator('#setting-language').select_option('pl');page.wait_for_selector('#setting-language')
            page.locator('#dialog-close').click();page.locator('#zoom-in').click();assert page.locator('#zoom-label').inner_text()=='110%'
            page.locator('#notes-toggle').click();page.wait_for_selector('#notes-panel',state='visible');page.locator('#notes-toggle').click()
            page.screenshot(path=str(ROOT/'.test-artifacts/local-scrivener-browser.png'),full_page=True)
            page.set_viewport_size({'width':800,'height':1100});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            assert not errors,json.dumps(errors)
            print('PASS appearance, languages, zoom, notes layout; no uncaught errors')
            context.close();browser.close()
    finally:
        server.shutdown();server.server_close();thread.join()


if __name__=='__main__':main()
