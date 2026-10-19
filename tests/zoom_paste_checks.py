"""View-only scene zoom and clipboard insertion without accessing the OS clipboard."""


def run_zoom_paste_checks(page, artifacts):
    state = page.evaluate("async()=> (await (await import('/static/storage.js')).getState('project'))")
    original_file = state['activeFile']
    original_html = page.locator('#editor').inner_html()
    page.locator('#notes-toggle').click()
    page.wait_for_selector('#notes-panel', state='visible')
    left = page.locator('#sidebar').bounding_box()['width']
    right = page.locator('#notes-panel').bounding_box()['width']
    heading_size = page.locator('#notes-heading').evaluate('el=>getComputedStyle(el).fontSize')
    base_size = page.locator('#editor').evaluate('el=>parseFloat(getComputedStyle(el).fontSize)')
    page.locator('#zoom-in').click()
    assert page.locator('#zoom-label').inner_text() == '110%'
    assert page.locator('#editor').evaluate('el=>parseFloat(getComputedStyle(el).fontSize)') == base_size*1.1
    assert page.locator('#sidebar').bounding_box()['width'] == left
    assert page.locator('#notes-panel').bounding_box()['width'] == right
    assert page.locator('#notes-heading').evaluate('el=>getComputedStyle(el).fontSize') == heading_size
    assert page.locator('#editor').inner_html() == original_html
    page.locator('#zoom-out').click()
    assert page.locator('#zoom-label').inner_text() == '100%'
    page.locator('#editor').focus()
    page.keyboard.press('Control+=')
    page.wait_for_function("async()=> (await (await import('/static/storage.js')).getState('settings')).zoom===110")
    page.reload()
    page.wait_for_selector('#app[aria-busy="false"]')
    assert page.locator('#zoom-label').inner_text() == '110%'
    assert page.locator('#editor').evaluate('el=>parseFloat(getComputedStyle(el).fontSize)') == base_size*1.1
    saved = page.evaluate("async()=> (await (await import('/static/storage.js')).getState('project'))")
    assert saved['files'] == state['files']
    assert saved['notes'] == state['notes']
    for _ in range(25):
        if page.locator('#zoom-in').is_enabled():
            page.locator('#zoom-in').click()
    assert page.locator('#zoom-label').inner_text() == '250%'
    assert page.locator('#zoom-in').is_disabled()
    for _ in range(25):
        if page.locator('#zoom-out').is_enabled():
            page.locator('#zoom-out').click()
    assert page.locator('#zoom-label').inner_text() == '50%'
    assert page.locator('#zoom-out').is_disabled()
    page.locator('#zoom-label').click()
    assert page.locator('#zoom-label').inner_text() == '100%'
    page.locator('#notes-toggle').click()
    print('PASS scene-only zoom, fixed sidebars, reset, limits, shortcut and saved preference', flush=True)

    # All clipboard values below are supplied by a browser-local stub.
    page.evaluate('''()=>{
        window.testClipboardValue='dużego ';
        Object.defineProperty(navigator,'clipboard',{configurable:true,value:{readText:async()=>window.testClipboardValue}});
    }''')
    page.locator('[data-action="add-files"]').click()
    page.locator('[name="title"]').fill('Próba schowka')
    page.locator('#dialog button[type="submit"]').click()
    page.wait_for_function("()=>!document.querySelector('#dialog').open")
    page.locator('#editor').fill('Ala ma kota.')
    page.evaluate('''()=>{
        const el=document.querySelector('#editor'),node=el.firstChild,range=document.createRange();
        range.setStart(node,4);range.collapse(true);el.focus();getSelection().removeAllRanges();getSelection().addRange(range);
    }''')
    page.locator('#paste-button').click()
    page.wait_for_function("()=>document.querySelector('#editor').innerText==='Ala dużego ma kota.'")
    assert page.locator('#paste-button').is_enabled()

    page.evaluate('''()=>{
        window.testClipboardValue='widzi';
        const el=document.querySelector('#editor'),node=el.firstChild,index=node.textContent.indexOf('ma'),range=document.createRange();
        range.setStart(node,index);range.setEnd(node,index+2);el.focus();getSelection().removeAllRanges();getSelection().addRange(range);
    }''')
    page.locator('#paste-button').click()
    page.wait_for_function("()=>document.querySelector('#editor').innerText==='Ala dużego widzi kota.'")
    page.keyboard.press('Control+z')
    page.wait_for_function("()=>document.querySelector('#editor').innerText==='Ala dużego ma kota.'")
    page.keyboard.press('Control+y')
    page.wait_for_function("()=>document.querySelector('#editor').innerText==='Ala dużego widzi kota.'")

    # Asynchronous clipboard permission must not move insertion to a later cursor.
    page.evaluate('''()=>{
        navigator.clipboard.readText=()=>new Promise(resolve=>window.resolveTestClipboard=resolve);
        const el=document.querySelector('#editor'),range=document.createRange();range.setStart(el.firstChild,4);range.collapse(true);
        el.focus();getSelection().removeAllRanges();getSelection().addRange(range);
    }''')
    page.locator('#paste-button').click()
    assert page.locator('#paste-button').is_disabled()
    page.evaluate('''()=>{
        const el=document.querySelector('#editor'),range=document.createRange();range.selectNodeContents(el);range.collapse(false);
        getSelection().removeAllRanges();getSelection().addRange(range);window.resolveTestClipboard('bardzo ');
    }''')
    page.wait_for_function("()=>document.querySelector('#editor').innerText==='Ala bardzo dużego widzi kota.'")
    before_payload = page.locator('#editor').inner_text()
    page.evaluate(r'''()=>{
        navigator.clipboard.readText=async()=>'<img src=x onerror=alert(1)>\nNowy wiersz';
        const el=document.querySelector('#editor'),range=document.createRange();range.selectNodeContents(el);range.collapse(false);
        el.focus();getSelection().removeAllRanges();getSelection().addRange(range);
    }''')
    page.locator('#paste-button').click()
    page.wait_for_function("()=>document.querySelector('#editor').innerText.includes('Nowy wiersz')")
    assert page.locator('#editor img').count() == 0
    assert '<img src=x onerror=alert(1)>' in page.locator('#editor').inner_text()
    page.keyboard.press('Control+z')
    page.wait_for_function("()=>!document.querySelector('#editor').innerText.includes('Nowy wiersz')")
    assert page.locator('#editor').inner_text() == before_payload

    # Denied or unavailable API access leaves the text untouched and explains Ctrl+V.
    page.evaluate("()=>{navigator.clipboard.readText=async()=>{throw new DOMException('Denied','NotAllowedError');};}")
    page.locator('#paste-button').click()
    page.wait_for_function("()=>document.querySelector('#toast').textContent.includes('Ctrl+V')")
    assert page.locator('#editor').inner_text() == before_payload
    page.evaluate('()=>{navigator.clipboard.readText=async()=>"";}')
    page.locator('#paste-button').click()
    page.wait_for_function("()=>document.querySelector('#toast').textContent==='Schowek nie zawiera tekstu.'")
    assert page.locator('#editor').inner_text() == before_payload

    page.evaluate('()=>{navigator.clipboard.readText=()=>new Promise(resolve=>window.resolveTestClipboard=resolve);}')
    page.locator('#paste-button').click()
    section = page.locator('[data-action="section"][data-key="files"]')
    if section.get_attribute('aria-expanded') == 'false':
        section.click()
    page.locator(f'[data-action="file-open"][data-id="{original_file}"]').click()
    page.evaluate('()=>window.resolveTestClipboard("Nie wklejaj do innej sceny")')
    page.wait_for_function("()=>document.querySelector('#toast').textContent.includes('Scena zmieniła się')")
    assert 'Nie wklejaj do innej sceny' not in page.locator('#editor').inner_text()
    page.evaluate('()=>{delete navigator.clipboard;}')
    print('PASS paste at cursor, replacement, undo, delayed permission, plain text, denied/empty clipboard and scene switch', flush=True)
