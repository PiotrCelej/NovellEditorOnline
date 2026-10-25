"""Whole-export imports and writes. Real examples are read only; writes use fixtures."""
import base64
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import parse_qs, urlparse

from scrivener_checks import HOST

ROOT = Path(__file__).resolve().parents[1]


def rtf(text):
    units = text.encode('utf-16le')
    body = ''
    for i in range(0, len(units), 2):
        code = int.from_bytes(units[i:i+2], 'little')
        char = chr(code)
        if char in '\\{}': body += '\\' + char
        elif char == '\n': body += '\\par\n'
        elif char == '\t': body += '\\tab '
        elif 32 <= code < 127: body += char
        else: body += '\\u' + str(code if code <= 32767 else code-65536) + '?'
    return ('{\\rtf1\\ansi\\ansicpg1252\\uc1 ' + body + '}').encode('ascii')


def fixture():
    entries = [
        ('Draft/1 Część [1].txt', b''), ('Draft/2 Rozdział [2].txt', b''),
        ('Draft/3 Scena [3].txt', b'\xef\xbb\xbfScena\r\n'), ('Draft/4 Pusta [4].txt', b''),
        ('Notes/1 Postacie [5].rtf', b''), ('Notes/2 Helena [6].rtf', rtf('Helena\nOpis 🪶 {nawiasy} \\ *tekst*')),
        ('Notes/3 Pusta postać [7].rtf', b''), ('Notes/4 Miejsca [8].rtf', b''),
        ('Notes/5 Miasto [9].rtf', rtf('Miasto\nOpis miejsca')),
        ('Notes/6 Plan [10].rtf', rtf('Notatka\nDalszy plan')),
        ('Notes/7 Katalog [11].txt', b''), ('Notes/8 Pomiń [12].txt', b'Untouched'),
    ]
    return [{'name': name, 'base64': base64.b64encode(data).decode(), 'modifiedTime':1792497600000} for name, data in entries]


class ExportCloud:
    def __init__(self, files):
        self.folders = {
            'export-root': {'id':'export-root','name':'Przykładowy eksport','parents':['root']},
            'draft-folder': {'id':'draft-folder','name':'Draft','parents':['export-root']},
            'notes-folder': {'id':'notes-folder','name':'Notes','parents':['export-root']},
            'trash-folder': {'id':'trash-folder','name':'Trashed Files','parents':['export-root']},
        }
        for folder in self.folders.values(): folder.update(mimeType='application/vnd.google-apps.folder', trashed=False)
        self.files = {}
        for i, source in enumerate(files):
            directory, name = source['name'].split('/')
            self.files['file-'+str(i)] = {'id':'file-'+str(i), 'name':name, 'path':source['name'],
                'parents':['draft-folder' if directory=='Draft' else 'notes-folder'],
                'mimeType':'application/rtf' if name.endswith('.rtf') else 'text/plain',
                'bytes':base64.b64decode(source['base64']), 'modifiedTime':'2026-10-19T12:00:00Z',
                'version':'1','trashed':False,'capabilities':{'canEdit':True}}
        self.writes = []
        self.account = 'scrivener-user'

    def meta(self, file):
        return {**{k:v for k,v in file.items() if k not in ['bytes','path']}, 'size':str(len(file.get('bytes', b'')))}

    def route(self, route):
        request=route.request;url=urlparse(request.url);identifier=url.path.rsplit('/',1)[-1];query=parse_qs(url.query)
        headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Expose-Headers':'ETag'}
        def reply(value,status=200,etag=None):
            route.fulfill(status=status,headers={**headers,**({'ETag':etag} if etag else {})},content_type='application/json',body=json.dumps(value))
        if request.method=='OPTIONS': reply({});return
        if identifier=='about': reply({'user':{'permissionId':self.account,'displayName':'Test'}});return
        assert request.method not in ['POST','DELETE'], 'Export save cannot create or remove Drive files'
        if identifier=='files':
            q=query.get('q',[''])[0];parent=re.search(r"'([^']+)' in parents",q)
            values=[*self.folders.values(),*self.files.values()]
            values=[value for value in values if not parent or parent[1] in value['parents']]
            if "mimeType = 'application/vnd.google-apps.folder'" in q: values=[value for value in values if value['mimeType']=='application/vnd.google-apps.folder']
            reply({'files':[self.meta(value) for value in values]});return
        if identifier in self.folders: reply(self.folders[identifier]);return
        file=self.files[identifier];etag='"'+file['version']+'"'
        if request.method=='PATCH':
            assert query.get('uploadType')==['media']
            if request.headers.get('if-match')!=etag:reply({'error':{'message':'Stale'}},412);return
            file['bytes']=request.post_data_buffer;file['version']=str(int(file['version'])+1)
            file['modifiedTime']='2026-10-25T12:00:00Z';self.writes.append(file['path']);reply(self.meta(file),etag=etag);return
        if query.get('alt')==['media']:route.fulfill(status=200,headers=headers,body=file['bytes']);return
        reply(self.meta(file),etag=etag)


def classify(page):
    roles=['part','chapter','scene','scene','characterFolder','character','character','placeFolder','place','note','folder','ignore']
    page.wait_for_selector('[data-source-index="11"]')
    for i, role in enumerate(roles): page.locator(f'[data-source-index="{i}"] .scrivener-role').select_option(role)
    for i, parent in enumerate(['','0','10','1','','4','4','','7','','0','']):
        page.locator(f'[data-source-index="{i}"] .scrivener-parent').select_option(parent)
    page.locator('#dialog button[type="submit"]').click()
    page.wait_for_function("()=>!document.querySelector('#dialog').open")


def edit_card(page, kind, title, description):
    page.locator(f'[data-kind="{kind}"][data-action="entity"]').filter(has_text=title).first.click()
    page.locator('textarea[name="description"]').fill(description)
    page.locator('#dialog button[type="submit"]').click()
    page.wait_for_function("()=>!document.querySelector('#dialog').open")


def run_scrivener_export_checks(browser, url):
    files=fixture();context=browser.new_context(viewport={'width':1440,'height':1100})
    context.add_init_script('('+HOST+')('+json.dumps(files)+')')
    page=context.new_page();errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    try:
        page.goto(url);page.wait_for_selector('#app[aria-busy="false"]')
        result=page.evaluate(r'''async()=>{
            const s=await import('/static/scrivener.js'),r=await import('/static/scrivener-format.js'),m=await import('/static/model.js');let count=0;
            const check=value=>{if(!value)throw Error('Export model '+count);count++;};
            for(const text of ['', 'Zażółć gęślą jaźń 🪶\n\n{a} \\ *b*\tend', 'końcowy\n'])check(r.readRTF(r.writeRTF(text)).text===text);
            const older=Uint8Array.from([...'{\\rtf1\\ansi{\\fonttbl{\\f0\\fcharset238 Arial;}}\\f0 Za\\\'bf\\\'f3\\\'b3\\\'e6}'].map(c=>c.charCodeAt(0)));
            check(r.readRTF(older).text==='Zażółć');
            for(const path of ['../x.txt','Draft/../x.txt','Notes/deep/x.rtf','/Draft/a.txt','Other/a.txt','Notes/CON.rtf']){let failed=false;try{await s.decodeFiles([{name:path,base64:''}]);}catch{failed=true;}check(failed);}
            let failed=false;try{r.readRTF(new TextEncoder().encode('{\\rtf1 broken'));}catch{failed=true;}check(failed);
            const decoded=await s.decodeFiles(sourceFiles);
            const roles=['part','chapter','scene','scene','characterFolder','character','character','placeFolder','place','note','folder','ignore'];
            const parents=['','0','10','1','','4','4','','7','','0',''];
            const rows=decoded.map((file,i)=>({role:roles[i],parent:parents[i],title:s.sourceTitle(file.name)}));
            const p=s.importScrivener(decoded,rows,'Eksport');check(p.scrivener.version===2);check(p.characters.length===2&&p.places.length===1&&p.whiteboard.length===1&&p.researchFolders.length===2);
            check(m.fromEntries(m.projectEntries(p)).characters[0].folderId===p.researchFolders[0].id);
            check(p.nodes.find(n=>n.type==='scene').parent===p.nodes.find(n=>n.type==='folder').id);
            const bad=structuredClone(rows);bad[0].parent='1';failed=false;try{s.importScrivener(decoded,bad,'Cycle');}catch{failed=true;}check(failed);
            const entries=p.scrivener.entries;check(s.sourceText(p,entries.find(e=>e.role==='character'))===decoded[5].text);
            const rtfScene=s.importScrivener([decoded[5]],[{role:'scene',title:'RTF scene',parent:''}],'RTF');
            check(s.sourceText(rtfScene,rtfScene.scrivener.entries[0])===decoded[5].text);
            check(!new TextDecoder().decode(s.encodeSource('new',decoded[2])).startsWith('{\\rtf'));check(new TextDecoder().decode(s.encodeSource('nowy 🪶',decoded[5])).startsWith('{\\rtf'));
            const object={...decoded[5],ignoredObjects:true};failed=false;try{s.encodeSource('changed',object);}catch{failed=true;}check(failed);
            return count;
        }''')
        page.locator('[data-action="scrivener-menu"]').click();page.locator('[data-action="scrivener-import"]').click()
        page.locator('[data-action="scrivener-import-local"]').click();classify(page)
        project=page.evaluate('testState.project');assert project['scrivener']['version']==2
        assert len(project['characters'])==2 and len(project['researchFolders'])==2
        assert page.locator('.research-folder').count()>=2
        edit_card(page,'characters','Helena','Nowa charakterystyka 🪶\nDrugi akapit')
        edit_card(page,'characters','Pusta postać','Już niepusta')
        edit_card(page,'places','Miasto','Nowy opis miejsca')
        page.locator('#editor').fill('Zmieniona scena')
        page.locator('[data-action="add-characters"]').click()
        page.locator('[name="name"]').fill('Nowa postać bez źródła')
        page.locator('#dialog button[type="submit"]').click();page.wait_for_function("()=>!document.querySelector('#dialog').open")
        page.locator('[data-action="save"]').click();page.wait_for_selector('input[name="file"]')
        assert page.locator('input[name="file"]').count()==4
        for checkbox in page.locator('input[name="file"]').all():checkbox.check()
        page.locator('#dialog button[type="submit"]').click();page.wait_for_function("()=>!document.querySelector('#dialog').open")
        written=page.evaluate('sourceWrites');assert len(written)==4 and all(path in [file['name'] for file in files] for path in written)
        originals=page.evaluate('sourceFiles');assert len(originals)==len(files)
        for i in [5,6,8]: assert base64.b64decode(originals[i]['base64']).startswith(b'{\\rtf')
        assert base64.b64decode(originals[2]['base64']).startswith(b'\xef\xbb\xbf')
        for i in [0,1,4,7,9,10,11]:assert originals[i]['base64']==files[i]['base64']
        page.reload();page.wait_for_selector('#app[aria-busy="false"]');assert len(page.evaluate('testState.project.characters'))==3
        assert not errors, errors
        print(f'PASS export Draft/Notes, {result} model/RTF checks, empty cards, forward parents, groups, source formats, main Save and no new source files',flush=True)
    finally:context.close()

    cloud=ExportCloud(files);context=browser.new_context(viewport={'width':1440,'height':1100})
    context.add_init_script('('+HOST+')('+json.dumps([])+')');context.route('https://www.googleapis.com/**',cloud.route)
    page=context.new_page();errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    try:
        page.goto(url);page.wait_for_selector('#app[aria-busy="false"]')
        page.locator('[data-action="scrivener-menu"]').click();page.locator('[data-action="scrivener-import"]').click()
        page.locator('[data-action="scrivener-import-drive"]').click();page.locator('[data-action="scrivener-import-connect"]').click()
        page.wait_for_selector('[data-action="scrivener-pick-drive"][data-id="export-root"]')
        page.locator('[data-action="scrivener-pick-drive"][data-id="export-root"]').click();classify(page)
        assert not cloud.writes
        binding=page.evaluate('testState["scrivener-binding:"+testState.project.id]');assert binding['type']=='drive' and binding['folderId']=='export-root'
        edit_card(page,'characters','Helena','Opis zapisany do Drive 🪶')
        page.locator('[data-action="save"]').click();page.wait_for_selector('input[name="file"]')
        # An intervening remote write must fail before any PATCH.
        cloud.files['file-5']['version']='2'
        page.locator('input[name="file"]').check();page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function("()=>document.querySelector('#form-error').textContent.includes('zmienił')")
        assert not cloud.writes;page.locator('#dialog-close').click()
        page.locator('[data-action="save"]').click();page.wait_for_selector('input[name="file"]')
        page.locator('input[name="file"]').check();page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function("()=>!document.querySelector('#dialog').open")
        assert cloud.writes==[files[5]['name']] and cloud.files['file-5']['bytes'].startswith(b'{\\rtf')
        assert len(cloud.files)==len(files)
        assert page.evaluate('testState["scrivener-drive:"+testState.project.id].writeBackups[0].files[0].base64')==files[5]['base64']
        page.locator('#editor').fill('Offline scena')
        context.set_offline(True);page.locator('[data-action="save"]').click()
        page.wait_for_function("()=>document.querySelector('#notice').textContent.includes('internet')")
        assert len(cloud.writes)==1
        assert any('Offline scena' in file['text'] for file in page.evaluate('testState.project.files').values())
        context.set_offline(False)
        edit_card(page,'characters','Helena','Próba po wymianie pliku')
        replacement=cloud.files.pop('file-5');replacement['id']='replacement-id';cloud.files['replacement-id']=replacement
        page.locator('[data-action="save"]').click();page.wait_for_selector('input[name="file"]')
        assert page.locator('[name="file"][value="5"]').count()==0
        assert files[5]['name'] in page.locator('#dialog-body').inner_text()
        assert len(cloud.writes)==1
        assert not errors,errors
        print('PASS Drive export picker, download before editing, conditional existing-ID RTF writes, stale preview rejection, original-byte backups, offline local save',flush=True)
    finally:context.close()

    # Exercise the Android JSON transport with nested paths and actual RTF payloads.
    context=browser.new_context(viewport={'width':800,'height':1100})
    context.add_init_script('(()=>{('+HOST+')('+json.dumps(files)+''');
      const request=window.atramentHost.request;delete window.atramentHost;
      window.AtramentAndroid={postMessage:json=>{const call=JSON.parse(json);
        Promise.resolve().then(()=>request(call.method,call.payload)).then(result=>window.__atramentNativeReply(call.id,{ok:true,result}),error=>window.__atramentNativeReply(call.id,{ok:false,error:error.message}));
      }};
    })()''')
    page=context.new_page()
    try:
        page.goto(url);page.wait_for_selector('#app[aria-busy="false"]')
        page.locator('[data-action="scrivener-menu"]').click();page.locator('[data-action="scrivener-import"]').click()
        page.locator('[data-action="scrivener-import-local"]').click();classify(page)
        assert page.locator('html').get_attribute('data-runtime')=='android'
        edit_card(page,'characters','Helena','Android RTF 🪶')
        page.locator('[data-action="save"]').click();page.wait_for_selector('input[name="file"]')
        page.locator('input[name="file"]').check();page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function("()=>!document.querySelector('#dialog').open")
        assert page.evaluate('sourceWrites')==[files[5]['name']]
        assert base64.b64decode(page.evaluate('sourceFiles[5].base64')).startswith(b'{\\rtf')
        print('PASS Android JSON bridge/tablet: whole export import and source RTF write',flush=True)
    finally:context.close()

    # Check both user-supplied local exports without writing to them or copying prose into tests.
    examples=[Path(r'C:\use\stories_sync\Jak to się zaczęło'),Path(r'C:\use\stories_sync\Szkieletorek')]
    for directory in examples:
        if not directory.is_dir():continue
        paths=[file for sub in ['Draft','Notes'] for file in (directory/sub).glob('*') if file.is_file() and file.suffix.lower() in ['.txt','.rtf']]
        hashes={file:hashlib.sha256(file.read_bytes()).digest() for file in paths}
        data=[{'name':file.relative_to(directory).as_posix(),'base64':base64.b64encode(file.read_bytes()).decode()} for file in paths]
        context=browser.new_context();page=context.new_page()
        try:
            page.goto(url);page.wait_for_selector('#app[aria-busy="false"]')
            count=page.evaluate('''async input=>{const s=await import('/static/scrivener.js'),m=await import('/static/model.js');const files=await s.decodeFiles(input);const rows=files.map(file=>({role:file.name.startsWith('Draft/')?'scene':'note',title:s.sourceTitle(file.name),parent:''}));const p=s.importScrivener(files,rows,'Read-only export');return m.fromEntries(m.projectEntries(p)).scrivener.entries.length;}''',data)
            assert count==len(paths)
            assert all(hashlib.sha256(file.read_bytes()).digest()==digest for file,digest in hashes.items())
            print(f'PASS supplied local export read-only: {directory.name}, {count} files',flush=True)
        finally:context.close()


if __name__=='__main__':
    import sys,threading
    sys.path.insert(0,str(ROOT))
    from http.server import ThreadingHTTPServer
    from app import AppHandler
    from generate_icons import launch
    from playwright.sync_api import sync_playwright
    server=ThreadingHTTPServer(('127.0.0.1',0),AppHandler);threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as p:
            browser=launch(p)
            try:run_scrivener_export_checks(browser,f'http://localhost:{server.server_port}')
            finally:browser.close()
    finally:server.shutdown()
