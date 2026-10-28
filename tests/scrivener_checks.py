"""Scrivener UI, text encodings, original names and confirmed Drive writes."""
import base64
import hashlib
import json
from pathlib import Path
from urllib.parse import urlparse, parse_qs

ROOT=Path(__file__).resolve().parents[1]


class ScrivenerCloud:
    def __init__(self, files):
        self.files={str(index):{'id':str(index),'name':file['name'],'bytes':base64.b64decode(file['base64']),
                    'version':'1','modifiedTime':'2026-10-19T12:00:00Z','parents':['scrivener-root'],
                    'mimeType':'text/plain','capabilities':{'canEdit':True}} for index,file in enumerate(files)}
        self.writes=[]
        self.files['3']['bytes']='Nowa scena z chmury 🪶\r\n'.encode('utf-16')
        self.files['3']['modifiedTime']='2026-10-21T12:00:00Z'
        self.files={key:file for key,file in self.files.items() if not file['name'].startswith('6 ')}
    def route(self,route):
        request=route.request;url=urlparse(request.url);identifier=url.path.rsplit('/',1)[-1];query=parse_qs(url.query)
        headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Expose-Headers':'ETag'}
        def reply(value,status=200,etag=None):route.fulfill(status=status,headers={**headers,**({'ETag':etag} if etag else {})},content_type='application/json',body=json.dumps(value))
        def meta(file):return {**{k:v for k,v in file.items() if k!='bytes'},'size':str(len(file['bytes']))}
        if request.method=='OPTIONS':reply({});return
        if identifier=='about':reply({'user':{'permissionId':'scrivener-user'}});return
        if request.method=='POST':raise AssertionError('Scrivener sync tried to create a remote file')
        if identifier=='scrivener-root':reply({'id':identifier,'mimeType':'application/vnd.google-apps.folder'});return
        if identifier=='files':reply({'files':[meta(file) for file in self.files.values()]});return
        file=self.files[identifier];etag='"'+file['version']+'"'
        if request.method=='PATCH':
            assert '/upload/' in url.path
            if request.headers.get('if-match')!=etag:reply({'error':{'message':'Stale version'}},412);return
            file['bytes']=request.post_data_buffer;file['version']=str(int(file['version'])+1);file['modifiedTime']='2026-10-22T15:00:00Z';self.writes.append(file['name']);reply(meta(file));return
        if query.get('alt')==['media']:route.fulfill(body=file['bytes'],headers=headers,content_type='application/octet-stream');return
        reply(meta(file),etag=etag)


HOST=r'''seed=>{
    window.testState=JSON.parse(sessionStorage.getItem('scrivener-test')||'{}');
    window.sourceFiles=JSON.parse(sessionStorage.getItem('scrivener-source')||JSON.stringify(seed));
    window.sourceWrites=[];window.copies=[];window.canceled=false;
    window.atramentHost={platform:'win32',request:async(method,p={})=>{
        switch(method){
            case 'getState':return structuredClone(testState[p.key]??null);
            case 'putState':testState[p.key]=structuredClone(p.value);sessionStorage.setItem('scrivener-test',JSON.stringify(testState));return true;
            case 'backup':copies.push(structuredClone(p.project));return true;
            case 'listBackups':return [];
            case 'saveProject':return true;
            case 'projectsLocation':return {path:'test-projects'};
            case 'oauthConnect':return {access_token:'scrivener-token',expires_in:3600,scope:p.scope};
            case 'oauthRestore':return null;
            case 'scrivenerChoose':return canceled?null:{bindingId:p.bindingId,label:'Scrivener import',files:structuredClone(sourceFiles)};
            case 'scrivenerRead':return {bindingId:p.bindingId,label:'Scrivener import',files:structuredClone(sourceFiles)};
            case 'scrivenerWrite':{
                const {textHash}=await import('/static/scrivener.js');const {base64ToBytes}=await import('/static/model.js');
                for(const operation of p.operations){const file=sourceFiles.find(file=>file.name===operation.name);if(!file||await textHash(base64ToBytes(file.base64))!==operation.expectedHash)throw Error('Stale Scrivener source');}
                for(const operation of p.operations){const file=sourceFiles.find(file=>file.name===operation.name);file.base64=operation.base64;file.modifiedTime=operation.modifiedTime||Date.parse('2026-10-22T14:00:00Z');sourceWrites.push(file.name);}
                sessionStorage.setItem('scrivener-source',JSON.stringify(sourceFiles));return {written:p.operations.map(operation=>operation.name)};
            }
            default:throw Error('Unexpected Scrivener host method '+method);
        }
    }};
}'''


def run_scrivener_checks(browser,url):
    def source(name,text,encoding='utf-8',bom=False):
        data=text.encode(encoding)
        if bom and encoding=='utf-8':data=b'\xef\xbb\xbf'+data
        return {'name':name,'base64':base64.b64encode(data).decode(),'modifiedTime':1792497600000}
    files=[source('1 Akt [1].txt',''),source('2 Rozdział [2].txt',''),
           source('3 Scena [3].txt','Pierwszy tekst\r\nDrugi wiersz\r\n',bom=True),
           source('4 Scena [4].txt','Druga scena 🪶\r\n','utf-16'),source('5 Pusta scena [5].txt',''),source('6 Bez pary [6].txt','Bez pary')]
    cloud=ScrivenerCloud(files);context=browser.new_context(viewport={'width':1350,'height':1000});errors=[]
    context.add_init_script('('+HOST+')('+json.dumps(files)+')');context.route('https://www.googleapis.com/**',cloud.route)
    page=context.new_page();page.on('pageerror',lambda error:errors.append(str(error)))
    try:
        page.goto(url);page.wait_for_selector('#app[aria-busy="false"]')
        assert page.locator('.scrivener-controls [data-action="scrivener-save"]').count()==0
        page.locator('[data-action="scrivener-menu"]').click()
        assert page.locator('[data-action="scrivener-project-import"]').count()==0
        assert page.locator('#dialog-body > p').inner_text()=='Utwórz projekt z plików eksportu Scrivener. Wybierz źródło lokalne lub Google Drive'
        page.locator('[data-action="scrivener-import"]').click();page.locator('[data-action="scrivener-import-local"]').click()
        page.wait_for_selector('[data-source-index="5"]')
        page.locator('#dialog button[type="submit"]').click();assert page.locator('#form-error').inner_text()
        page.locator('#scrivener-suggest').click()
        page.locator('[data-source-index="0"] .scrivener-role').select_option('part')
        page.locator('[data-source-index="4"] .scrivener-role').select_option('scene')
        assert page.locator('[data-source-index="2"] .scrivener-parent').input_value()=='1'
        (ROOT/'.test-artifacts').mkdir(exist_ok=True)
        page.screenshot(path=str(ROOT/'.test-artifacts/scrivener-import.png'))
        page.locator('#dialog button[type="submit"]').click();page.wait_for_function("()=>!document.querySelector('#dialog').open")
        project=page.evaluate('testState.project');assert len(project['scrivener']['entries'])==6
        assert len(project['files'])==4;assert len(project['nodes'])==7
        assert project['nodes'][1]['type']=='part';assert project['nodes'][2]['parent']==project['nodes'][1]['id']
        assert page.evaluate('sourceWrites.length')==0
        page.locator('#editor').fill('Tekst zmieniony w Atramencie\nNowy wiersz\n')
        page.locator('[data-action="scrivener-menu"]').click();page.locator('#dialog [data-action="scrivener-save"]').click();page.wait_for_selector('input[name="file"]')
        assert page.locator('.diff-add').count()>0;assert page.evaluate('sourceWrites.length')==0
        page.locator('input[name="file"]').check();page.locator('#dialog button[type="submit"]').click();page.wait_for_function("()=>!document.querySelector('#dialog').open")
        assert page.evaluate('sourceWrites')==['3 Scena [3].txt']
        saved=base64.b64decode(page.evaluate('sourceFiles[2].base64'))
        assert saved==b'\xef\xbb\xbf'+'Tekst zmieniony w Atramencie\r\n\r\nNowy wiersz\r\n\r\n'.encode(),repr(saved)
        assert page.evaluate('sourceFiles[0].base64')==''
        page.reload();page.wait_for_selector('#app[aria-busy="false"]')
        page.locator('[data-action="scrivener-menu"]').click()
        assert page.locator('#dialog [data-action="scrivener-save"]').is_enabled()
        page.locator('[data-action="scrivener-drive"]').click()
        page.locator('[data-action="scrivener-connect"]').click();page.wait_for_function("()=>testState.settings?.driveScope==='https://www.googleapis.com/auth/drive'&&document.querySelector('#toast').textContent.includes('Połączono')")
        page.locator('[name="scrivenerRemoteFolder"]').fill('https://drive.google.com/drive/folders/scrivener-root')
        page.locator('#dialog button[type="submit"]').click();page.wait_for_function("()=>document.querySelector('#dialog-title').textContent.includes('Podgląd')||document.querySelector('#form-error')?.textContent")
        assert 'Podgląd' in page.locator('#dialog-title').inner_text(),page.locator('#dialog-body').inner_text()
        assert page.locator('[name="direction-2"]').input_value()=='upload'
        assert page.locator('[name="direction-3"]').input_value()=='download'
        assert 'nie tworzymy' in page.locator('#dialog-body').inner_text()
        assert not cloud.writes
        page.screenshot(path=str(ROOT/'.test-artifacts/scrivener-drive-preview.png'))
        page.locator('input[name="file"][value="2"]').check();page.locator('input[name="file"][value="3"]').check()
        page.locator('#dialog button[type="submit"]').click();page.wait_for_function("()=>!document.querySelector('#dialog').open")
        assert cloud.writes==['3 Scena [3].txt'];assert cloud.files['2']['bytes']==saved
        assert base64.b64decode(page.evaluate('sourceFiles[3].base64'))==cloud.files['3']['bytes']
        assert page.evaluate("testState.project.files[testState.project.scrivener.entries[3].fileId].text")=='Nowa scena z chmury 🪶\n'
        # Downloads establish a source baseline before the next local edit.
        baseline=page.evaluate('testState["scrivener-source-snapshot:"+testState.project.id].files')
        assert baseline[files[3]['name']]['hash']==hashlib.sha256(cloud.files['3']['bytes']).hexdigest()
        # A changed local file invalidates an already-approved comparison.
        page.evaluate("sourceFiles[2].base64=btoa('External edit');sourceFiles[2].modifiedTime+=1000")
        page.locator('[data-action="scrivener-menu"]').click();page.locator('#dialog [data-action="scrivener-save"]').click();page.wait_for_selector('input[name="file"]')
        page.evaluate("sourceFiles[2].base64=btoa('Concurrent external edit')")
        page.locator('input[name="file"]').check();page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function("()=>document.querySelector('#form-error').textContent.includes('Stale')")
        assert page.evaluate('sourceWrites.length')==1
        page.locator('#dialog-close').click()
        # Recheck the remote revision after review, before any approved PATCH.
        page.evaluate('sourceFiles[2].base64='+json.dumps(base64.b64encode(saved).decode()))
        cloud.files['2']['bytes']=b'Remote comparison text';cloud.files['2']['version']='7';cloud.files['2']['modifiedTime']='2026-10-19T12:00:00Z'
        page.locator('[data-action="scrivener-menu"]').click();page.locator('[data-action="scrivener-drive"]').click()
        page.locator('#dialog button[type="submit"]').click();page.wait_for_selector('[name="direction-2"]')
        cloud.files['2']['bytes']=b'Remote changed during approval';cloud.files['2']['version']='8'
        page.locator('input[name="file"][value="2"]').check();page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function("()=>document.querySelector('#form-error').textContent.includes('zmienił')")
        assert len(cloud.writes)==1
        page.locator('#dialog-close').click()
        # Override a clock-based suggestion explicitly; download the older-dated file.
        page.locator('[data-action="scrivener-menu"]').click();page.locator('[data-action="scrivener-drive"]').click()
        page.locator('#dialog button[type="submit"]').click();page.wait_for_selector('[name="direction-2"]')
        assert page.locator('[name="direction-2"]').input_value()=='upload'
        page.locator('[name="direction-2"]').select_option('download');page.locator('input[name="file"][value="2"]').check()
        page.locator('#dialog button[type="submit"]').click();page.wait_for_function("()=>!document.querySelector('#dialog').open")
        assert base64.b64decode(page.evaluate('sourceFiles[2].base64'))==b'Remote changed during approval'
        assert len(cloud.writes)==1
        # Pure model checks: equal timestamps, unknown timestamps, deleted/new scenes,
        # duplicate names, exact Unicode and unsafe metadata/encoding rejection.
        result=page.evaluate('''async()=>{
            const m=await import('/static/model.js'),s=await import('/static/scrivener.js');let checks=0;
            const assert=(value)=>{if(!value)throw Error('Scrivener model check '+checks);checks++;};
            const source=await s.decodeFiles([{name:'1 Test [3].txt',base64:btoa('test'),modifiedTime:10}]);
            const p=s.importScrivener(source,[{role:'scene',title:'Test',parent:''}],'Project');
            assert(p.scrivener.entries[0].name==='1 Test [3].txt');
            const remote=[{...source[0],text:'different',modifiedTime:10}];
            assert(s.compareFiles(p,source,remote)[0].direction==='');remote[0].modifiedTime=null;
            assert(s.compareFiles(p,source,remote)[0].direction==='');
            assert(s.compareFiles(p,source,[...remote,...remote])[0].blocked==='duplicate');
            assert(s.compareFiles(p,source,[])[0].blocked==='missingRemote');
            p.files.extra={id:'extra',title:'new',name:'new.txt',text:'new'};assert(s.compareFiles(p,source,remote).length===1);
            const archive=m.fromEntries(m.projectEntries(p));assert(archive.scrivener.entries[0].name==='1 Test [3].txt');
            const bad=m.clone(p);bad.scrivener.entries[0].name='../bad.txt';let failed=false;try{m.validateProject(bad);}catch{failed=true;}assert(failed);
            failed=false;try{s.decodeText(new Uint8Array([255,0,255]));}catch{failed=true;}assert(failed);
            const be=new Uint8Array([254,255,0,65,0,13,0,10]);const decoded=s.decodeText(be);assert(decoded.text==='A\\n');assert(Array.from(s.encodeText(decoded.text,decoded)).join()===Array.from(be).join());
            assert(!s.diffHTML('<script>x</script>','<img src=x>').includes('<script>'));
            const dif=s.lineDiff('one\\ntwo\\nthree','one\\nchanged\\nthree');assert(dif.some(line=>line.kind==='remove'&&line.text==='two'));assert(dif.some(line=>line.kind==='add'&&line.text==='changed'));
            return checks;
        }''')
        # Analyze the supplied files read-only; never edit or publish the manuscript.
        supplied=[{'name':file.name,'base64':base64.b64encode(file.read_bytes()).decode(),'modifiedTime':file.stat().st_mtime*1000} for file in (ROOT/'installers/Scrivener_files').glob('*.txt')]
        if supplied:
            actual=page.evaluate('''async files=>{const s=await import('/static/scrivener.js');const decoded=await s.decodeFiles(files);const rows=decoded.map(file=>({role:file.text?'scene':'chapter',title:s.sourceTitle(file.name),parent:''}));const project=s.importScrivener(decoded,rows,'Read-only sample test');return {count:project.scrivener.entries.length,first:decoded[0].name,last:decoded.at(-1).name};}''',supplied)
            assert actual['count']==len(supplied);assert actual['first'].startswith('1 ');assert actual['last'].startswith('48 ')
        assert not errors,errors
        print(f'PASS Scrivener import/classification/hierarchy, original-name writes, BOM/UTF-16/CRLF, restart, confirmed bidirectional Drive PATCH, stale preview, no remote creation, sample read-only and {result} model checks',flush=True)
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
            try:run_scrivener_checks(browser,f'http://localhost:{server.server_port}')
            finally:browser.close()
    finally:server.shutdown()
