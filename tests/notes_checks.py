"""Scene notes, fragment tracking, layout and persistence in the real browser."""


def run_notes_checks(page, context, artifacts):
    assert page.locator('#notes-panel').is_hidden()
    assert page.locator('#notes-toggle').get_attribute('aria-expanded') == 'false'
    width_before = page.locator('#document-scroll').bounding_box()['width']
    page.locator('#notes-toggle').click()
    page.wait_for_selector('#notes-panel', state='visible')
    assert page.locator('#notes-list').inner_html() == ''
    assert page.locator('#document-scroll').bounding_box()['width'] < width_before - 200
    page.locator('#notes-add').click()
    page.locator('[name="noteText"]').fill('Sprawdzić tempo tej sceny. <img src=x onerror=alert(1)>')
    page.locator('#dialog button[type="submit"]').click()
    page.wait_for_function("()=>!document.querySelector('#dialog').open")
    assert page.locator('.note-card').count() == 1
    assert page.locator('#notes-list img').count() == 0

    # Native selection includes bold and italic text without Markdown offsets.
    page.evaluate('''()=>{
        const editor=document.querySelector('#editor'),walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT);
        let node;while((node=walker.nextNode())){const index=node.textContent.indexOf('tajemnica');if(index>=0){
            const range=document.createRange();range.setStart(node,index);range.setEnd(node,index+9);
            editor.focus();getSelection().removeAllRanges();getSelection().addRange(range);break;
        }}
    }''')
    page.locator('#note-add-button').click()
    assert page.locator('.note-anchor-preview').inner_text() == 'tajemnica'
    page.locator('[name="noteText"]').fill('Rozwinąć ten wątek.')
    page.locator('#dialog button[type="submit"]').click()
    page.wait_for_function("()=>!document.querySelector('#dialog').open")
    assert page.locator('.note-card').count() == 2
    assert page.locator('.note-quote').inner_text() == 'tajemnica'
    page.locator('.note-quote').click()
    assert page.evaluate('getSelection().toString()') == 'tajemnica'

    # Inserting before the selected passage must move the note, not rewrite the scene.
    page.locator('#editor').focus()
    page.keyboard.press('Control+Home')
    page.keyboard.type('Nowy początek. ')
    page.keyboard.press('Control+s')
    page.wait_for_function("()=>document.querySelector('#save-status').textContent.includes('Zapisano')")
    page.locator('.note-quote').click()
    assert page.evaluate('getSelection().toString()') == 'tajemnica'
    page.locator('.note-card [data-action="note-edit"]').last.click()
    page.locator('[name="noteText"]').fill('Rozwinąć tajemnicę w następnym rozdziale.')
    page.locator('#dialog button[type="submit"]').click()
    page.wait_for_function("()=>!document.querySelector('#dialog').open")

    # Notes stay docked and empty when another scene has no notes.
    second_scene = page.locator('.tree-row [data-action="node-open"]').filter(has_text='Nieoczekiwane spotkanie')
    second_scene.click()
    assert page.locator('#notes-panel').is_visible()
    assert page.locator('#notes-list').inner_html() == ''
    page.locator('.tree-row [data-action="node-open"]').filter(has_text='Scena testowa').click()
    assert page.locator('.note-card').count() == 2

    # Moving the left edge of the right panel changes the dock width in both directions.
    edge = page.locator('#notes-resizer')
    box = edge.bounding_box()
    initial_width = page.locator('#notes-panel').bounding_box()['width']
    page.mouse.move(box['x']+box['width']/2, box['y']+150)
    page.mouse.down()
    page.mouse.move(box['x']+box['width']/2-80, box['y']+150, steps=6)
    page.mouse.up()
    assert page.locator('#notes-panel').bounding_box()['width'] > initial_width+70
    box = edge.bounding_box()
    page.mouse.move(box['x']+box['width']/2, box['y']+150)
    page.mouse.down()
    page.mouse.move(box['x']+box['width']/2+40, box['y']+150, steps=6)
    page.mouse.up()
    expected_width = page.locator('#notes-panel').bounding_box()['width']
    page.wait_for_function("async()=> (await (await import('/static/storage.js')).getState('settings')).notesOpen===true")
    page.reload()
    page.wait_for_selector('#app[aria-busy="false"]')
    assert page.locator('#notes-panel').is_visible()
    assert abs(page.locator('#notes-panel').bounding_box()['width']-expected_width) <= 1
    assert page.locator('.note-card').count() == 2
    page.screenshot(path=str(artifacts / 'notes-desktop.png'))

    # Deleting an annotated passage keeps its note and original quote.
    page.locator('.note-quote').click()
    page.keyboard.press('Backspace')
    page.wait_for_selector('.note-orphaned')
    assert page.locator('.note-card').count() == 2
    assert page.locator('.note-quote').inner_text() == 'tajemnica'
    page.keyboard.press('Control+z')
    page.wait_for_function("()=>!document.querySelector('#notes-list .note-orphaned')")
    page.locator('.note-quote').click()
    assert page.evaluate('getSelection().toString()') == 'tajemnica'

    # Physical project exports include notes and are portable to another local project.
    page.locator('[data-action="project"]').click()
    with page.expect_download() as download_info:
        page.locator('#dialog [data-action="export"]').click()
    download_info.value.save_as(str(artifacts / 'notes-project.zip'))
    page.locator('#dialog-close').click()
    page.locator('#import-project').set_input_files(str(artifacts / 'notes-project.zip'))
    page.wait_for_function("()=>document.querySelector('#dialog-title').textContent==='Otworzyć projekt z pliku?'")
    page.locator('#dialog button[type="submit"]').click()
    page.wait_for_function("()=>!document.querySelector('#dialog').open")
    assert page.locator('.note-card').count() == 2

    page.evaluate('async()=>{await navigator.serviceWorker.ready;}')
    context.set_offline(True)
    page.reload()
    page.wait_for_selector('#app[aria-busy="false"]')
    assert page.locator('.note-card').count() == 2
    page.locator('#notes-add').click()
    page.locator('[name="noteText"]').fill('Notatka zapisana bez internetu.')
    page.locator('#dialog button[type="submit"]').click()
    page.wait_for_function("()=>!document.querySelector('#dialog').open")
    page.reload()
    page.wait_for_selector('#app[aria-busy="false"]')
    assert page.locator('.note-card').count() == 3
    context.set_offline(False)

    # Mobile notes remain a dock beside the scene, with an operable boundary.
    page.set_viewport_size({'width':390,'height':844})
    page.wait_for_function("()=>document.querySelector('#sidebar').getBoundingClientRect().right<=0")
    page.wait_for_function("()=>document.querySelector('#notes-panel').getBoundingClientRect().width<=231")
    assert page.locator('#document-scroll').bounding_box()['width'] >= 159
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert edge.is_visible()
    edge.focus()
    page.keyboard.press('Home')
    assert page.locator('#notes-panel').bounding_box()['width'] == 140
    page.screenshot(path=str(artifacts / 'notes-mobile.png'))
    page.set_viewport_size({'width':1440,'height':1000})
    page.locator('#notes-toggle').click()
    assert page.locator('#notes-panel').is_hidden()
    page.wait_for_function("async()=> (await (await import('/static/storage.js')).getState('settings')).notesOpen===false")
    print('PASS scene/selection notes, anchor tracking, editing, dock resize, ZIP, offline and mobile', flush=True)
