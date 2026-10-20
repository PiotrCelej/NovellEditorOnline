"""Project-wide notes, arbitrary attachments and project-folder persistence."""
import json
from zipfile import ZipFile, ZIP_DEFLATED


def run_whiteboard_checks(page, context, artifacts):
    page.set_viewport_size({'width': 1440, 'height': 1000})
    keys = page.locator('.section-toggle').evaluate_all('els=>els.map(el=>el.dataset.key)')
    assert keys[-2:] == ['places', 'whiteboard']
    before = page.evaluate("async()=>await (await import('/static/storage.js')).getState('project')")
    title = 'Plan research'
    text = 'Źródła i pomysły 🪶\nDrugi wiersz.\n<img src=x onerror=alert(1)>'

    def submit_note():
        page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function("()=>!document.querySelector('#dialog').open")

    page.locator('[data-action="add-whiteboard"]').click()
    page.locator('[name="title"]').fill(title)
    page.locator('[name="whiteboardText"]').fill(text)
    submit_note()
    page.reload()
    page.wait_for_selector('#app[aria-busy="false"]')
    note = page.get_by_role('button', name=title, exact=True)
    note.click()
    assert page.locator('[name="whiteboardText"]').input_value() == text
    assert page.locator('#dialog img').count() == 0
    with page.expect_download() as info:
        page.locator('#dialog [data-action="whiteboard-download"]').click()
    info.value.save_as(str(artifacts / 'whiteboard-note.txt'))
    assert (artifacts / 'whiteboard-note.txt').read_text(encoding='utf-8') == text
    page.locator('#dialog-close').click()

    binary = bytes(range(256)) + b'\x00\xff\x80\r\n'
    with page.expect_file_chooser() as chooser:
        page.locator('[data-action="whiteboard-attach"]').click()
    chooser.value.set_files([
        {'name': 'badania.bin', 'mimeType': 'application/octet-stream', 'buffer': binary},
        {'name': title + '.txt', 'mimeType': 'text/plain', 'buffer': b'original attachment'},
        {'name': 'pusty.dat', 'mimeType': 'application/octet-stream', 'buffer': b''},
    ])
    page.wait_for_function("()=>document.querySelectorAll('[data-action=whiteboard-open]').length===4")
    assert page.locator('[data-action="whiteboard-open"]').filter(has_text=title + '-2.txt').count() == 1
    with page.expect_download() as info:
        page.locator('[data-action="whiteboard-open"]').filter(has_text='badania.bin').click()
        page.locator('#dialog [data-action="whiteboard-download"]').click()
    info.value.save_as(str(artifacts / 'badania.bin'))
    assert (artifacts / 'badania.bin').read_bytes() == binary
    page.locator('#dialog-close').click()

    # Exercise real FileSystem handles and writable streams using isolated OPFS.
    # Only the OS directory picker is replaced; no user directory is accessed.
    page.evaluate('''()=>{window.originalDirectoryPicker=window.showDirectoryPicker;
        window.showDirectoryPicker=()=>navigator.storage.getDirectory();}''')
    page.locator('[data-action="folder-choose"]').click()
    page.wait_for_function("()=>document.querySelector('#toast').textContent.includes('Zapisano folder projektu')")
    saved = page.evaluate('''async()=>{
        const {getState}=await import('/static/storage.js'),p=await getState('project');
        const root=await getState('folder:'+p.id),board=await root.getDirectoryHandle('whiteboard');
        return {note:await (await (await board.getFileHandle('Plan research.txt')).getFile()).text(),
            binary:Array.from(new Uint8Array(await (await (await board.getFileHandle('badania.bin')).getFile()).arrayBuffer())),
            empty:(await (await board.getFileHandle('pusty.dat')).getFile()).size,
            manifest:JSON.parse(await (await (await root.getFileHandle('projekt.json')).getFile()).text()),
            scene:await (await (await (await root.getDirectoryHandle('teksty')).getFileHandle(p.files[p.activeFile].name)).getFile()).text()};
    }''')
    assert saved['note'] == text
    assert bytes(saved['binary']) == binary
    assert saved['empty'] == 0
    assert all('data' not in item and 'text' not in item for item in saved['manifest']['whiteboard'])
    assert saved['scene'] == before['files'][before['activeFile']]['text']
    note.click()
    text += '\nZmieniona notatka.'
    page.locator('[name="whiteboardText"]').fill(text)
    submit_note()
    page.wait_for_function('''async()=>{
        const {getState}=await import('/static/storage.js'),p=await getState('project');
        const dir=await (await getState('folder:'+p.id)).getDirectoryHandle('whiteboard');
        return (await (await (await dir.getFileHandle('Plan research.txt')).getFile()).text()).includes('Zmieniona notatka.');
    }''')
    # Failure to write to disk must preserve the browser copy and report it.
    page.evaluate('''()=>{window.originalQueryPermission=FileSystemDirectoryHandle.prototype.queryPermission;
        FileSystemDirectoryHandle.prototype.queryPermission=async()=> 'denied';}''')
    note.click()
    page.locator('[name="whiteboardText"]').fill(text + '\nKopia lokalna.')
    submit_note()
    page.wait_for_function("()=>document.querySelector('#notice').textContent.includes('zapis do folderu projektu nie powiódł się')")
    page.evaluate('()=>{FileSystemDirectoryHandle.prototype.queryPermission=window.originalQueryPermission;}')
    page.keyboard.press('Control+s')

    page.locator('[data-action="project"]').click()
    with page.expect_download() as info:
        page.locator('#dialog [data-action="export"]').click()
    archive = artifacts / 'whiteboard-project.zip'
    info.value.save_as(str(archive))
    page.locator('#dialog-close').click()
    with ZipFile(archive) as bundle:
        assert bundle.read('whiteboard/badania.bin') == binary
        assert bundle.read('whiteboard/pusty.dat') == b''
        assert bundle.read('whiteboard/Plan research-2.txt') == b'original attachment'
        assert bundle.read('whiteboard/Plan research.txt').decode('utf-8') == text + '\nKopia lokalna.'
        metadata = json.loads(bundle.read('projekt.json'))
        assert all('fileId' not in item for item in metadata['whiteboard'])
        contents = {name: bundle.read(name) for name in bundle.namelist()}
    compressed = artifacts / 'whiteboard-deflated.zip'
    with ZipFile(compressed, 'w', compression=ZIP_DEFLATED) as bundle:
        for name, data in contents.items():
            bundle.writestr(name, data)
    page.locator('#import-project').set_input_files(str(compressed))
    page.wait_for_function("()=>document.querySelector('#dialog-title').textContent==='Otworzyć projekt z pliku?'")
    page.locator('#dialog button[type="submit"]').click()
    page.wait_for_function("()=>!document.querySelector('#dialog').open")
    after = page.evaluate("async()=>await (await import('/static/storage.js')).getState('project')")
    for key in ['files', 'nodes', 'characters', 'places', 'notes']:
        assert before[key] == after[key], key
    assert len(after['whiteboard']) == 4
    assert page.evaluate("async()=>{const {getState}=await import('/static/storage.js');const p=await getState('project');return (await getState('folder:'+p.id))===undefined;}")

    context.set_offline(True)
    page.reload()
    page.wait_for_selector('#app[aria-busy="false"]')
    assert page.locator('[data-action="whiteboard-open"]').count() == 4
    note.click()
    assert page.locator('[name="whiteboardText"]').input_value() == text + '\nKopia lokalna.'
    page.locator('#dialog-close').click()
    page.locator('[data-action="whiteboard-open"]').filter(has_text='badania.bin').click()
    page.locator('#dialog [data-action="whiteboard-delete"]').click()
    page.locator('#dialog button[type="submit"]').click()
    page.wait_for_function("()=>!document.querySelector('#dialog').open")
    assert page.locator('[data-action="whiteboard-open"]').count() == 3
    assert page.evaluate("async()=>{const {listBackups}=await import('/static/storage.js');return (await listBackups()).some(b=>b.project.whiteboard?.some(item=>item.name==='badania.bin'));}")
    context.set_offline(False)
    page.screenshot(path=str(artifacts / 'whiteboard.png'), full_page=True)
    page.set_viewport_size({'width': 390, 'height': 844})
    page.locator('.menu-button').click()
    page.locator('[data-action="add-whiteboard"]').click()
    assert page.locator('[name="whiteboardText"]').is_visible()
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.locator('#dialog-close').click()
    page.locator('.mobile-close').click()
    page.set_viewport_size({'width': 1440, 'height': 1000})

    result = page.evaluate('''async()=>{
        const {newProject,validateProject,projectEntries,fromEntries,uniqueWhiteboardName}=await import('/static/model.js');
        const p=newProject('Legacy');delete p.whiteboard;
        if(validateProject(p).whiteboard.length!==0)throw Error('Legacy project migration');
        if(fromEntries(projectEntries(p)).whiteboard.length!==0)throw Error('Legacy archive migration');
        if(!uniqueWhiteboardName([], 'CON.pdf').startsWith('_'))throw Error('Windows device filename');
        if(!uniqueWhiteboardName([], 'a'.repeat(200)+'.pdf').endsWith('.pdf'))throw Error('Lost file extension');
        const invalid=newProject('Invalid');invalid.whiteboard=[{id:'bad',kind:'attachment',name:'../bad.bin',title:'Bad',mime:'',data:''}];
        let rejected=false;try{validateProject(invalid);}catch{rejected=true;}
        if(!rejected)throw Error('Unsafe Whiteboard filename accepted');return true;
    }''')
    assert result
    print('PASS Whiteboard notes, arbitrary binary/empty attachments, duplicate names, folder writes/failure, ZIP/Deflate, legacy projects, history, offline and mobile', flush=True)
