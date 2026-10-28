"""External source changes: startup, manual review, incremental imports and races."""
import base64
import json

from scrivener_checks import HOST
from scrivener_export_checks import ExportCloud, classify, fixture, rtf


def manual_sync(page):
    page.locator('[data-action="scrivener-menu"]').click()
    page.locator('[data-action="scrivener-sync"]').click()


def approve(page):
    page.locator('#dialog button[type="submit"]').click()
    page.wait_for_function("()=>!document.querySelector('#dialog').open")


def changed_file(page, name):
    return page.locator('.scrivener-comparison').filter(has_text=name).locator('[name="file"]')


def run_scrivener_sync_checks(browser, url):
    files = fixture()
    context = browser.new_context(viewport={'width': 1440, 'height': 1100})
    context.add_init_script('('+HOST+')('+json.dumps(files)+')')
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    try:
        page.goto(url)
        page.wait_for_selector('#app[aria-busy="false"]')
        page.locator('[data-action="scrivener-menu"]').click()
        assert page.locator('[data-action="scrivener-sync"]').is_disabled()
        page.locator('[data-action="scrivener-import"]').click()
        page.locator('[data-action="scrivener-import-local"]').click()
        classify(page)
        original = page.evaluate('testState.project')
        # Editing only the project must never be mistaken for an external edit.
        page.locator('#editor').fill('Local unsaved source text')
        manual_sync(page)
        page.wait_for_function("()=>document.querySelector('#toast').textContent.includes('Brak nowych')")
        assert page.locator('[name="file"]').count() == 0
        page.locator('#dialog-close').click()
        page.evaluate('''()=>{
            const editor=document.querySelector('#editor'),text=editor.querySelector('p')?.firstChild||editor.firstChild;
            const range=document.createRange();range.setStart(text,0);range.setEnd(text,5);
            editor.focus();getSelection().removeAllRanges();getSelection().addRange(range);
        }''')
        page.locator('#note-add-button').click()
        page.locator('[name="noteText"]').fill('Keep this note across import')
        approve(page)

        added = [
            {'name': 'Draft/9 New scene [20].txt', 'base64': base64.b64encode(b'New scene').decode()},
            {'name': 'Notes/9 New character [21].rtf', 'base64': base64.b64encode(rtf('New character 🪶')).decode()},
            {'name': 'Notes/10 New folder [22].txt', 'base64': ''},
            {'name': 'Notes/11 Skip [23].txt', 'base64': base64.b64encode(b'Skip').decode()},
        ]
        page.evaluate('''({added,note})=>{
            sourceFiles[2].base64=btoa('External scene');
            sourceFiles[5].base64=added[1].base64;
            sourceFiles[9].base64=note;
            sourceFiles.push(...added);
            sessionStorage.setItem('scrivener-source',JSON.stringify(sourceFiles));
        }''', {'added': added, 'note': base64.b64encode(rtf('Changed note')).decode()})
        page.reload()
        page.wait_for_selector('#app[aria-busy="false"]')
        page.wait_for_selector('[data-source-index="3"]')
        assert page.locator('[name="file"]').count() == 3
        assert 'Local unsaved source text' in page.locator('.diff-remove').all_text_contents()[0]
        assert 'External scene' in page.locator('.diff-add').all_text_contents()[0]
        assert page.evaluate('sourceWrites') == []
        assert len(page.evaluate('testState.project.scrivener.entries')) == 11
        page.locator('#dialog-close').click()
        manual_sync(page)
        page.wait_for_selector('[data-source-index="3"]')
        page.locator('#dialog button[type="submit"]').click()
        assert page.locator('#form-error').inner_text()  # Classify every new file.
        for index, role in enumerate(['scene', 'character', 'characterFolder', 'ignore']):
            page.locator(f'[data-source-index="{index}"] .scrivener-role').select_option(role)
        chapter = original['nodes'][2]['id']
        page.locator('[data-source-index="0"] .scrivener-parent').select_option('existing:'+chapter)
        page.locator('[data-source-index="1"] .scrivener-parent').select_option('2')
        changed_file(page, files[2]['name']).check()
        changed_file(page, files[5]['name']).check()
        # The source changes after review: reject the entire incremental import.
        page.evaluate("sourceFiles[2].base64=btoa('Concurrent source edit')")
        page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function("()=>document.querySelector('#form-error').textContent.includes('zmienił')")
        assert len(page.evaluate('testState.project.scrivener.entries')) == 11
        assert page.evaluate('sourceWrites') == []
        page.locator('#dialog-close').click()
        manual_sync(page)
        page.wait_for_selector('[data-source-index="3"]')
        for index, role in enumerate(['scene', 'character', 'characterFolder', 'ignore']):
            page.locator(f'[data-source-index="{index}"] .scrivener-role').select_option(role)
        page.locator('[data-source-index="0"] .scrivener-parent').select_option('existing:'+chapter)
        page.locator('[data-source-index="1"] .scrivener-parent').select_option('2')
        changed_file(page, files[2]['name']).check()
        changed_file(page, files[5]['name']).check()
        approve(page)
        project = page.evaluate('testState.project')
        assert project['id'] == original['id']
        assert project['scrivener']['entries'][:11] == original['scrivener']['entries']
        assert len(project['scrivener']['entries']) == 14
        assert page.evaluate('copies.length') >= 2
        scene = next(entry for entry in project['scrivener']['entries'] if entry['name'] == added[0]['name'])
        assert next(node for node in project['nodes'] if node['id'] == scene['nodeId'])['parent'] == chapter
        character = next(card for card in project['characters'] if card['name'] == 'New character')
        group = next(group for group in project['researchFolders'] if group['title'] == 'New folder')
        assert character['folderId'] == group['id'] and character['description'] == 'New character 🪶'
        assert project['files'][original['scrivener']['entries'][2]['fileId']]['text'] == 'Concurrent source edit'
        assert project['notes'][0]['text'] == 'Keep this note across import'
        assert project['notes'][0]['anchor']['orphaned']
        assert page.evaluate('sourceWrites') == []
        # Unselected changes remain pending; imported and ignored files do not recur.
        page.evaluate("sessionStorage.setItem('scrivener-source',JSON.stringify(sourceFiles))")
        page.reload()
        page.wait_for_selector('#app[aria-busy="false"]')
        page.wait_for_selector('[name="file"]')
        assert page.locator('[name="file"]').count() == 1
        assert page.locator('[data-source-index]').count() == 0
        changed_file(page, files[9]['name']).check()
        approve(page)
        page.reload()
        page.wait_for_selector('#app[aria-busy="false"]')
        assert not page.locator('#dialog').is_visible()
        # Own source writes establish a baseline even if local text is then edited again.
        page.locator('#editor').fill('Own save')
        page.locator('[data-action="save"]').click()
        page.wait_for_selector('[name="file"]')
        page.locator('[name="file"]').check()
        approve(page)
        page.locator('#editor').fill('Next local edit')
        page.evaluate('window.atramentFlush()')
        page.reload()
        page.wait_for_selector('#app[aria-busy="false"]')
        assert not page.locator('#dialog').is_visible()
        assert 'Next local edit' in page.locator('#editor').inner_text()

        # Migration of older projects and invalid incremental hierarchy choices.
        result = page.evaluate('''async()=>{
            const s=await import('/static/scrivener.js'),m=await import('/static/model.js');
            const files=await s.decodeFiles([{name:'one.txt',base64:btoa('One')}]);
            const p=s.importScrivener(files,[{role:'scene',title:'One',parent:''}],'Legacy');
            const base=s.sourceSnapshot(files);p.files[p.activeFile].text='Local only';
            if(s.compareSourceChanges(p,files,base).changed.length)throw Error('Local edit detected as external');
            const changed=await s.decodeFiles([{name:'one.txt',base64:btoa('External')}]);
            if(s.compareSourceChanges(p,changed).changed.length!==1)throw Error('Legacy comparison');
            const rtf=await s.decodeFiles([{name:'one.txt',base64:btoa('{\\\\rtf1\\\\ansi One}')}]);
            if(s.compareSourceChanges(p,rtf,base).changed.length!==1)throw Error('Source format change');
            p.drive={folderId:'existing-drive',savedRevision:1};
            const extra=await s.decodeFiles([{name:'Notes/two.txt',base64:btoa('Two')}]);
            const next=s.appendScrivenerFiles(p,extra,[{role:'note',title:'Two',parent:''}]);
            if(next.id!==p.id||next.drive.folderId!==p.drive.folderId||next.scrivener.version!==2||next.scrivener.entries[0].format!=='txt')throw Error('Incremental migration');
            if(m.fromEntries(m.projectEntries(next)).scrivener.entries.length!==2)throw Error('Archive roundtrip');
            let rejected=false;
            try{s.appendScrivenerFiles(p,extra,[{role:'scene',title:'Two',parent:'existing:'+p.nodes.at(-1).id}]);}catch{rejected=true;}
            if(!rejected)throw Error('Scene used as parent');
            return true;
        }''')
        assert result and not errors, errors
        print('PASS external Scrivener sync: startup, manual review, cancellation, conflicts, incremental roles/parents, stale rejection, selective import, baselines and legacy migration', flush=True)
    finally:
        context.close()

    cloud = ExportCloud(files)
    context = browser.new_context(viewport={'width': 1440, 'height': 1100})
    context.add_init_script('('+HOST+')([])')
    context.add_init_script('''(()=>{
        const request=window.atramentHost.request;
        window.atramentHost.request=(method,p)=>method==='oauthRestore'
            ?Promise.resolve({access_token:'restored-token',expires_in:3600,scope:p.scope})
            :request(method,p);
    })()''')
    context.route('https://www.googleapis.com/**', cloud.route)
    page = context.new_page()
    try:
        page.goto(url)
        page.wait_for_selector('#app[aria-busy="false"]')
        page.locator('[data-action="scrivener-menu"]').click()
        page.locator('[data-action="scrivener-import"]').click()
        page.locator('[data-action="scrivener-import-drive"]').click()
        page.locator('[data-action="scrivener-import-connect"]').click()
        page.wait_for_selector('[data-action="scrivener-pick-drive"][data-id="export-root"]')
        page.locator('[data-action="scrivener-pick-drive"][data-id="export-root"]').click()
        classify(page)
        cloud.files['file-2'].update(bytes=b'Changed on Drive', version='2')
        cloud.files['new-id'] = {**cloud.files['file-2'], 'id': 'new-id', 'name': '9 New [99].txt',
                                 'path': 'Draft/9 New [99].txt', 'bytes': b'New on Drive'}
        page.reload()
        page.wait_for_selector('#app[aria-busy="false"]')
        page.wait_for_selector('[data-source-index="0"]')
        assert page.locator('[name="file"]').count() == 1
        page.locator('[data-source-index="0"] .scrivener-role').select_option('scene')
        page.locator('[name="file"]').check()
        cloud.files['new-id']['version'] = '3'
        page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function("()=>document.querySelector('#form-error').textContent.includes('zmienił')")
        assert len(page.evaluate('testState.project.scrivener.entries')) == 11
        page.locator('#dialog-close').click()
        manual_sync(page)
        page.wait_for_selector('[data-source-index="0"]')
        page.locator('[data-source-index="0"] .scrivener-role').select_option('scene')
        page.locator('[name="file"]').check()
        approve(page)
        assert len(page.evaluate('testState.project.scrivener.entries')) == 12
        assert page.evaluate('testState["scrivener-binding:"+testState.project.id].identities["Draft/9 New [99].txt"]') == 'new-id'
        assert not cloud.writes
        page.reload()
        page.wait_for_selector('#app[aria-busy="false"]')
        assert not page.locator('#dialog').is_visible()
        # Offline startup leaves project editing available and a retry message.
        context.add_init_script("Object.defineProperty(navigator,'onLine',{get:()=>false})")
        page.reload()
        page.wait_for_selector('#app[aria-busy="false"]')
        assert page.locator('#editor').get_attribute('contenteditable') == 'true'
        assert 'Scrivener' in page.locator('#notice').inner_text()
        print('PASS Drive source sync: restored account, new-file discovery, version recheck, identity binding, read-only import and offline startup', flush=True)
    finally:
        context.close()


if __name__ == '__main__':
    import sys
    import threading
    from pathlib import Path
    from http.server import ThreadingHTTPServer
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from app import AppHandler
    from generate_icons import launch
    from playwright.sync_api import sync_playwright
    server = ThreadingHTTPServer(('127.0.0.1', 0), AppHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            browser = launch(p)
            try:
                run_scrivener_sync_checks(browser, f'http://localhost:{server.server_port}')
            finally:
                browser.close()
    finally:
        server.shutdown()
