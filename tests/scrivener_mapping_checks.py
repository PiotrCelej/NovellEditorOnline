"""Map an existing Atrament tree to TXT files, then use local/Drive sync."""
import base64
import json
from pathlib import Path

from scrivener_checks import HOST, ScrivenerCloud

ROOT = Path(__file__).resolve().parents[1]


def run_scrivener_mapping_checks(browser, url):
    def source(name, text, encoding='utf-8-sig'):
        return {'name': name, 'base64': base64.b64encode(text.encode(encoding)).decode(), 'modifiedTime': 1792497600000}

    files = [source('1 Część I [0].txt', ''), source('2 Rozdział 1 [1].txt', ''),
             source('3 Powrót [2].txt', 'Starszy eksport pierwszej sceny.\r\n'),
             source('4 Powrót [3].txt', 'Druga scena.', 'utf-16'),
             source('5 Pusta scena [4].txt', ''), source('6 Niepowiązany [5].txt', 'Nie ruszaj'),
             source('7 Rozdział 2 [6].txt', '')]
    cloud = ScrivenerCloud(files)
    context = browser.new_context(viewport={'width': 1350, 'height': 1000})
    context.add_init_script('(' + HOST + ')(' + json.dumps(files) + ')')
    context.route('https://www.googleapis.com/**', cloud.route)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    try:
        page.goto(url)
        page.wait_for_selector('#app[aria-busy="false"]')
        # An ordinary project without TXT links remains eligible for explicit mapping.
        page.evaluate("""async()=>{
            const m=await import('/static/model.js');
            const a=await import('/static/archive.js');
            const p=m.newProject('Projekt do mapowania'),root=p.nodes[0].id;
            p.nodes=p.nodes.slice(0,1);p.files={};
            const add=(type,title,parent,text)=>{
                const node={id:m.uid(),type,title,parent};
                if(text!==undefined){const id=m.uid();node.fileId=id;p.files[id]={id,name:m.uniqueFilename(p,title),title,text};}
                p.nodes.push(node);return node.id;
            };
            const part=add('part','Część I',root,'Tekst części');
            const chapter=add('chapter','Rozdział 1',part);
            add('scene','Powrót',chapter,'Zażółć gęślą jaźń 🪶\\nPierwsza scena.');
            add('scene','Pusta scena',chapter,'');
            const chapter2=add('chapter','Rozdział 2',part);
            add('scene','Powrót',chapter2,'Druga scena.');
            p.activeFile=p.nodes.find(n=>n.type==='scene').fileId;
            p.characters=[{id:m.uid(),name:'Zuri',aliases:[],group:'secondary',description:'Opis bohaterki'}];
            p.places=[{id:m.uid(),name:'Dolina',aliases:[],description:'Opis miejsca'}];
            const transfer=new DataTransfer();
            transfer.items.add(new File([a.createZip(m.projectEntries(m.validateProject(p)))],'projekt.zip'));
            const input=document.querySelector('#import-project');
            input.files=transfer.files;input.dispatchEvent(new Event('change'));
        }""")
        page.wait_for_selector('#dialog button[type="submit"]')
        page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function("()=>!document.querySelector('#dialog').open")
        original = page.evaluate('testState.project')
        assert 'scrivener' not in original

        # Picker cancellation and mapping cancellation cannot establish a binding or write.
        page.evaluate('canceled=true')
        page.locator('[data-action="scrivener-menu"]').click()
        page.locator('#dialog [data-action="scrivener-save"]').click()
        page.wait_for_timeout(100)
        assert 'scrivener' not in page.evaluate('testState.project')
        page.evaluate('canceled=false')
        page.locator('#dialog [data-action="scrivener-save"]').click()
        page.wait_for_selector('[data-mapping-index]')
        assert page.locator('[data-mapping-index]').count() == 6
        assert page.evaluate('sourceWrites') == []
        page.locator('#dialog [data-action="close-dialog"]').click()
        assert 'scrivener' not in page.evaluate('testState.project')

        # Start through Drive this time; it must request the same initial mapping first.
        page.locator('[data-action="scrivener-menu"]').click()
        page.locator('[data-action="scrivener-drive"]').click()
        page.wait_for_selector('[data-mapping-index]')
        for index, name in enumerate([files[0]['name'], files[1]['name'], files[2]['name'], files[4]['name'], files[6]['name'], files[3]['name']]):
            page.locator(f'[name="map-{index}"]').fill(name)
        # A target cannot be used by two scenes, even after a manual correction.
        page.locator('[name="map-5"]').fill(files[2]['name'])
        page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function("()=>document.querySelector('#form-error').textContent.includes('kilku')")
        assert 'scrivener' not in page.evaluate('testState.project')
        page.locator('[name="map-5"]').fill('nie-istnieje.txt')
        page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function("()=>document.querySelector('#form-error').textContent.includes('dokładnie')")
        page.locator('[name="map-5"]').fill(files[3]['name'])
        # Stale mapping previews are rejected before saving links or writing TXT.
        before = page.evaluate('sourceFiles[0].base64')
        page.evaluate("sourceFiles[0].base64=btoa('Changed while mapping')")
        page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function("()=>document.querySelector('#form-error').textContent.includes('zmieniły')")
        assert 'scrivener' not in page.evaluate('testState.project')
        page.evaluate('value=>sourceFiles[0].base64=value', before)
        page.locator('#dialog button[type="submit"]').click()
        page.wait_for_selector('[name="scrivenerRemoteFolder"]')
        linked = page.evaluate('testState.project')
        assert len(linked['scrivener']['entries']) == 6
        assert linked['files'] == original['files']
        assert linked['nodes'] == original['nodes']
        assert linked['characters'] == original['characters']
        assert linked['places'] == original['places']
        assert page.evaluate('sourceWrites') == []
        assert page.evaluate('testState["scrivener-binding:"+testState.project.id]')
        page.locator('#dialog-close').click()

        # Subsequent saves open the familiar diff preview, without another mapping prompt.
        page.locator('[data-action="scrivener-menu"]').click()
        page.locator('#dialog [data-action="scrivener-save"]').click()
        page.wait_for_selector('input[name="file"]')
        assert page.locator('[data-mapping-index]').count() == 0
        page.locator('input[name="file"][value="2"]').check()
        page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function("()=>!document.querySelector('#dialog').open")
        assert page.evaluate('sourceWrites') == [files[2]['name']]
        assert base64.b64decode(page.evaluate('sourceFiles[2].base64')).startswith(b'\xef\xbb\xbf')
        assert page.evaluate('sourceFiles[5].base64') == files[5]['base64']
        page.reload()
        page.wait_for_selector('#app[aria-busy="false"]')
        assert len(page.evaluate('testState.project.scrivener.entries')) == 6

        # Upload and download remote revisions using saved identities and existing Drive code.
        page.locator('[data-action="scrivener-menu"]').click()
        page.locator('[data-action="scrivener-drive"]').click()
        page.wait_for_selector('[name="scrivenerRemoteFolder"]')
        page.locator('[data-action="scrivener-connect"]').click()
        page.wait_for_function("()=>testState.settings?.driveScope==='https://www.googleapis.com/auth/drive'")
        page.locator('[name="scrivenerRemoteFolder"]').fill('scrivener-root')
        page.locator('#dialog button[type="submit"]').click()
        page.wait_for_selector('[name="direction-5"]')
        page.locator('[name="file"][value="2"]').check()
        page.locator('[name="direction-2"]').select_option('upload')
        page.locator('[name="file"][value="5"]').check()
        page.locator('[name="direction-5"]').select_option('download')
        page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function("()=>!document.querySelector('#dialog').open")
        assert page.evaluate('testState.project.files[testState.project.scrivener.entries[5].fileId].text') == 'Nowa scena z chmury 🪶\n'
        assert cloud.writes == [files[2]['name']]
        assert cloud.files['2']['bytes'] == base64.b64decode(page.evaluate('sourceFiles[2].base64'))

        # Re-map explicitly, omit one element, and preserve a generic folder role in ZIP.
        page.locator('[data-action="scrivener-menu"]').click()
        page.locator('[data-action="scrivener-map"]').click()
        page.wait_for_selector('[name="map-5"]')
        assert page.locator('[name="map-2"]').input_value() == files[2]['name']
        page.locator('[name="map-3"]').fill('Pomiń')
        page.locator('#dialog button[type="submit"]').click()
        page.wait_for_selector('[data-action="scrivener-map"]')
        assert len(page.evaluate('testState.project.scrivener.entries')) == 5

        checks = page.evaluate('''async()=>{
            const s=await import('/static/scrivener.js'),m=await import('/static/model.js');let count=0;
            const assert=value=>{if(!value)throw Error('Mapping model check '+count);count++;};
            const project=structuredClone(testState.project),nodes=s.mappingNodes(project);
            const files=await s.decodeFiles(sourceFiles);
            const choices=s.suggestScrivenerMapping(project,files);assert(choices.length===nodes.length);
            const mapping=s.createScrivenerMapping(project,files,choices);
            project.scrivener=mapping;assert(m.fromEntries(m.projectEntries(project)).scrivener.entries.length===mapping.entries.length);
            const folder=nodes.find(n=>n.type==='chapter');folder.type='folder';
            project.scrivener=s.createScrivenerMapping(project,files,choices);
            assert(m.fromEntries(m.projectEntries(project)).scrivener.entries.some(e=>e.role==='folder'));
            delete project.scrivener;
            for(const node of nodes){node.title='Powtórzenie';if(node.fileId)project.files[node.fileId].text='';}
            const ambiguous=[{name:'1 Powtórzenie [1].txt',text:''},{name:'2 Powtórzenie [2].txt',text:''}];
            assert(s.suggestScrivenerMapping(project,ambiguous).every(c=>c.name===null));
            for(const choices of [[],nodes.map(n=>({nodeId:n.id,name:null})),nodes.map(n=>({nodeId:n.id,name:'../bad.txt'}))]){
                let failed=false;try{s.createScrivenerMapping(project,files,choices);}catch{failed=true;}assert(failed);
            }
            return count;
        }''')
        assert not errors, errors
        print(f'PASS existing project to TXT: first-save/Drive mapping, cancellation, duplicate/missing/stale rejection, confirmed write, restart, bidirectional Drive sync, remapping, skip and {checks} model checks', flush=True)
    finally:
        context.close()


if __name__ == '__main__':
    import sys
    import threading
    from http.server import ThreadingHTTPServer
    sys.path.insert(0, str(ROOT))
    from app import AppHandler
    from generate_icons import launch
    from playwright.sync_api import sync_playwright
    server = ThreadingHTTPServer(('127.0.0.1', 0), AppHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            browser = launch(p)
            try:
                run_scrivener_mapping_checks(browser, f'http://localhost:{server.server_port}')
            finally:
                browser.close()
    finally:
        server.shutdown()
