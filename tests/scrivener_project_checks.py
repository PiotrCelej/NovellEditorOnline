"""Project import through the browser picker, Android bridge and real sample (read-only)."""
import base64
import hashlib
import json
from pathlib import Path
import re
import sys
import threading
import uuid
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]


def encoded(name, data):
    return {'name': name, 'base64': base64.b64encode(data).decode()}


def fixture():
    ids = {name: str(uuid.uuid5(uuid.NAMESPACE_URL, 'atrament-test/' + name)).upper()
           for name in ['draft', 'part', 'chapter', 'scene', 'empty', 'chapter2', 'scene2',
                        'characters', 'child-folder', 'character', 'places', 'place', 'trash', 'discarded']}

    def node(key, title, kind='Folder', children=''):
        return f'<BinderItem UUID="{ids[key]}" Type="{kind}"><Title>{title}</Title><Children>{children}</Children></BinderItem>'

    xml = '<ScrivenerProject><Binder>' + node('draft', 'Manuscript', 'DraftFolder',
        node('part', 'Część I', children=node('chapter', 'Rozdział 1', children=
            node('scene', 'Powrót', 'Text') + node('empty', 'Pusta scena', 'Text')) +
            node('chapter2', 'Rozdział 2', children=node('scene2', 'Powrót', 'Text')))) + \
        node('characters', 'Characters', children=node('child-folder', 'Dzieciaki', children=node('character', 'Zuri - świetlista', 'Text'))) + \
        node('places', 'Places', children=node('place', 'Dolina Wiatru', 'Text')) + \
        node('trash', 'Trash', 'TrashFolder', node('discarded', 'Nie importuj', 'Text')) + '</Binder></ScrivenerProject>'
    files = [encoded('Test.scrivx', xml.encode())]

    def add(key, text, filename='content.rtf'):
        files.append(encoded(f'Files/Data/{ids[key]}/{filename}', text.encode('ascii') if filename.endswith('.rtf') else text.encode()))

    add('part', r'{\rtf1\ansi Tekst cz\u281?sci}')
    add('scene', r'{\rtf1\ansi\ansicpg1252{\fonttbl{\f0\fcharset238 Arial;}}\f0 Za\u380?\u243?\u322?\u263? g\u281?\u347?l\u261? ja\u378?\u324? \u-10178?\u-8522?\par Dos\'b3ownie *tekst* i \\ \{nawiasy\}.}')
    add('scene', 'Krótki opis sceny.', 'synopsis.txt')
    add('scene', r'{\rtf1\ansi Notatka autora}', 'notes.rtf')
    add('empty', r'{\rtf1\ansi }')
    add('scene2', r'{\rtf1\ansi Druga scena. {\pict\pngblip 012345}}')
    add('character', r'{\rtf1\ansi Character Name\par Age \bullet  Location\par Role in Story:\par Goal:\par Notes:}')
    add('character', 'Niska blondynka. Lata na promieniach światła.', 'synopsis.txt')
    add('place', r'{\rtf1\ansi Dolina Wiatru\par Location\par Role in Story:\par Description:\par Notes:}')
    return {'label': 'Test.scriv', 'files': files}, ids


PICKER = r'''selection=>{
    window.projectPickerCalls=[];
    function directory(name){
        const entries=new Map();return {kind:'directory',name,entries:async function*(){yield* entries;},
            getDirectoryHandle:async name=>{if(!entries.has(name)||entries.get(name).kind!=='directory')throw new DOMException('Missing','NotFoundError');return entries.get(name);},
            entriesMap:entries};
    }
    const root=directory(selection.label);
    for(const file of selection.files){
        const path=file.name.split('/');let parent=root;
        for(const name of path.slice(0,-1)){if(!parent.entriesMap.has(name))parent.entriesMap.set(name,directory(name));parent=parent.entriesMap.get(name);}
        const name=path.at(-1);parent.entriesMap.set(name,{kind:'file',name,getFile:async()=>new File([Uint8Array.from(atob(file.base64),c=>c.charCodeAt(0))],name),createWritable:()=>{throw Error('Source must remain read-only');}});
    }
    window.showDirectoryPicker=async options=>{projectPickerCalls.push(options);return root;};
}'''


def run_scrivener_project_checks(browser, url, sample=None):
    selection, ids = fixture()
    context = browser.new_context(viewport={'width': 1350, 'height': 1000})
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    try:
        page.goto(url)
        page.wait_for_selector('#app[aria-busy="false"]')
        page.evaluate(PICKER, selection)
        page.locator('[data-action="scrivener-menu"]').click()
        page.locator('[data-action="scrivener-project-import"]').click()
        page.wait_for_selector('[name="scrivenerProjectTitle"]')
        assert 'Sceny: 3' in page.locator('#dialog-body').inner_text()
        assert 'Bohaterowie: 1' in page.locator('#dialog-body').inner_text()
        assert page.locator('[name="role-' + ids['part'] + '"]').input_value() == 'part'
        page.locator('[name="role-' + ids['chapter2'] + '"]').select_option('folder')
        previous = page.evaluate("async()=>(await (await import('/static/storage.js')).getState('project')).id")
        page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function("()=>!document.querySelector('#dialog').open")
        project = page.evaluate("async()=>(await import('/static/storage.js')).getState('project')")
        assert len(project['nodes']) == 7
        assert len(project['files']) == 4  # part has its own text
        assert len(project['notes']) == 1
        assert project['notes'][0]['text'] == 'Krótki opis sceny.\n\nNotatka autora'
        assert project['characters'][0]['name'] == 'Zuri'
        assert project['characters'][0]['description'] == 'Niska blondynka. Lata na promieniach światła.'
        assert project['places'][0]['description'] == ''
        assert any(n['type'] == 'folder' and n['title'] == 'Rozdział 2' for n in project['nodes'])
        assert len({f['name'] for f in project['files'].values()}) == 4
        text = next(f['text'] for f in project['files'].values() if f['title'] == 'Powrót' and 'Zażółć' in f['text'])
        assert 'Zażółć gęślą jaźń 🪶' in text, repr(text)
        assert r'\*tekst\*' in text
        assert 'Dosłownie' in text
        assert 'scrivener' not in project  # internal RTF is never a TXT write target
        assert page.evaluate('projectPickerCalls[0].mode') == 'read'
        assert page.evaluate("async previous=>(await (await import('/static/storage.js')).listBackups()).some(b=>b.project.id===previous)", previous)
        page.reload()
        page.wait_for_selector('#app[aria-busy="false"]')
        assert page.locator('.scrivener-controls [data-action="scrivener-save"]').is_enabled()

        result = page.evaluate(r'''async selection=>{
            const s=await import('/static/scrivener-project.js'),m=await import('/static/model.js');let count=0;
            const assert=value=>{if(!value)throw Error('Project import check '+count);count++;};
            const rtf=text=>s.readRTF(new TextEncoder().encode(text)).text;
            assert(rtf(String.raw`{\rtf1\ansi Before {\*\unknown hidden} after}`)==='Before  after');
            assert(rtf(String.raw`{\rtf1\ansi\uc2 \u261??x}`)==='ąx');
            assert(rtf(String.raw`{\rtf1\ansi\uc0 \u261x}`)==='ąx');
            assert(rtf(String.raw`{\rtf1\ansi {\field{\*\fldinst HYPERLINK "bad"}{\fldrslt visible}}}`)==='visible');
            assert(rtf(String.raw`{\rtf1\ansi literal \{x\} \\}`)==='literal {x} \\');
            assert(rtf(String.raw`{\rtf1\ansi{\fonttbl{\f0\fcharset238 Arial;}{\f1\fcharset0 Arial;}}\f0 \'b9{\f1 \'e9}\'b9}`)==='ąéą');
            for(const text of [String.raw`{\rtf1 unclosed`,String.raw`{\rtf1 extra}}`,String.raw`{\rtf1 \bin999 x}`,'not rtf']){let failed=false;try{rtf(text);}catch{failed=true;}assert(failed);}
            const source=s.inspectScrivenerProject(selection),p=s.importScrivenerProject(source,'Test');
            assert(source.warnings.some(w=>w.key==='objects'));
            assert(JSON.stringify(m.fromEntries(m.projectEntries(p)).characters)===JSON.stringify(p.characters));
            for(const mutation of [files=>files.push(files[0]),files=>files.push({name:'../escape.scrivx',base64:''}),files=>files[0].base64=btoa('<!DOCTYPE x><ScrivenerProject/>'),files=>files[0].base64=btoa('<ScrivenerProject>')]){
                const broken=structuredClone(selection);mutation(broken.files);let failed=false;try{s.inspectScrivenerProject(broken);}catch{failed=true;}assert(failed);
            }
            return count;
        }''', selection)

        # The real user's novel stays external and is only read when explicitly supplied.
        if sample:
            source = Path(sample)
            paths = list(source.glob('*.scrivx')) + [f for f in (source/'Files/Data').glob('*/*') if f.name in ['content.rtf', 'synopsis.txt', 'notes.rtf']]
            hashes = {f: hashlib.sha256(f.read_bytes()).hexdigest() for f in paths}
            actual = {'label': source.name, 'files': [encoded(f.relative_to(source).as_posix(), f.read_bytes()) for f in paths],
                      'exports': [encoded(f.name, f.read_bytes()) for f in (ROOT/'installers/Scrivener_files').glob('*.txt')]}
            summary = page.evaluate('''async selection=>{
                const s=await import('/static/scrivener-project.js'),txt=await import('/static/scrivener.js'),source=s.inspectScrivenerProject(selection),project=s.importScrivenerProject(source,'Sample');
                const suggestions=txt.suggestScrivenerMapping(project,await txt.decodeFiles(selection.exports));
                return {types:source.nodes.reduce((a,n)=>(a[n.type]=(a[n.type]||0)+1,a),{}),characters:project.characters,places:project.places,
                    proposals:suggestions.filter(c=>c.name!==null).length,unresolved:suggestions.filter(c=>c.name===null).map(c=>project.nodes.find(n=>n.id===c.nodeId).title),
                    nodes:project.nodes.length,files:Object.keys(project.files).length,warnings:source.warnings,
                    scenes:source.nodes.filter(n=>n.type==='scene').map(n=>({id:n.sourceId,text:n.text}))};
            }''', actual)
            assert len(summary['characters']) == 10
            assert len(summary['places']) == 2
            assert summary['nodes'] == 50
            assert summary['types'] == {'part': 3, 'chapter': 12, 'scene': 34}, summary['types']
            assert 'ciemna cera' in next(c['description'] for c in summary['characters'] if c['name'] == 'Mortimer').lower()
            assert all(not p['description'] for p in summary['places'])
            if len(actual['exports']) == 48:
                assert summary['proposals'] == 44, summary['proposals']
                assert sorted(summary['unresolved']) == sorted(['Prolog', 'Prolog', 'Epilog', 'Epilog', 'Zmiana'])
            index = {n.get('ID'): n.findtext('Text', '') for n in ET.parse(source/'Files/search.indexes').getroot().findall('.//Document')}
            for scene in summary['scenes']:
                normal = lambda value: re.sub(r'\s+', '', value)
                assert normal(scene['text']) == normal(index.get(scene['id'], '')), 'RTF/index text mismatch: ' + scene['id']
            assert all(hashlib.sha256(f.read_bytes()).hexdigest() == digest for f, digest in hashes.items())
            print('PASS external sample read-only: 3 parts, 12 chapters, 34 scenes, 10 characters, 2 places; all scene text matches Scrivener index; ambiguous TXT matches require a choice', flush=True)
        assert not errors, errors
        print(f'PASS project picker/UI, hierarchy overrides, Unicode/RTF, synopses, notes, history, restart, archive and {result} parser checks', flush=True)
    finally:
        context.close()

    # Exercise the actual Android JSON transport, without IndexedDB or source write bindings.
    context = browser.new_context()
    context.add_init_script('''selection=>{
        const state={};window.nativeMethods=[];
        window.AtramentAndroid={postMessage:message=>{
            const {id,method,payload:p}=JSON.parse(message);nativeMethods.push(method);let result=null;
            switch(method){
                case 'getState':result=state[p.key]??null;break;
                case 'putState':state[p.key]=p.value;result=true;break;
                case 'saveProject':case 'backup':result=true;break;
                case 'scrivenerProjectChoose':result=selection;break;
                default:throw Error('Unexpected native method '+method);
            }
            queueMicrotask(()=>window.__atramentNativeReply(id,{ok:true,result}));
        }};
        indexedDB.open=()=>{throw Error('Unexpected IndexedDB access');};
    }''' .replace('selection=>{', '(' + 'selection=>{', 1) + ')(' + json.dumps(selection) + ')')
    page = context.new_page()
    try:
        page.goto(url)
        page.wait_for_selector('#app[aria-busy="false"]')
        page.locator('[data-action="scrivener-menu"]').click()
        page.locator('[data-action="scrivener-project-import"]').click()
        page.wait_for_selector('[name="scrivenerProjectTitle"]')
        page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function("()=>!document.querySelector('#dialog').open")
        project = page.evaluate("async()=>(await import('/static/storage.js')).getState('project')")
        assert len(project['characters']) == 1
        assert 'scrivenerProjectChoose' in page.evaluate('nativeMethods')
        assert not any(m in ['scrivenerWrite', 'scrivenerChoose', 'scrivenerRead'] for m in page.evaluate('nativeMethods'))
        print('PASS Android project import through JSON bridge, native storage and no write binding', flush=True)
    finally:
        context.close()


if __name__ == '__main__':
    sys.path.insert(0, str(ROOT))
    from app import AppHandler
    from http.server import ThreadingHTTPServer
    from generate_icons import launch
    from playwright.sync_api import sync_playwright
    server = ThreadingHTTPServer(('127.0.0.1', 0), AppHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            browser = launch(p)
            try:
                run_scrivener_project_checks(browser, f'http://localhost:{server.server_port}', sys.argv[1] if len(sys.argv)>1 else None)
            finally:
                browser.close()
    finally:
        server.shutdown()
