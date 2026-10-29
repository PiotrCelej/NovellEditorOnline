"""Language, exact font sizes and fullscreen/focus integration checks."""


def run_interface_checks(page, context, artifacts):
    # Avoid accessing Google while opening the settings panel in these tests.
    context.route('https://accounts.google.com/gsi/client',
                  lambda route: route.fulfill(status=200, content_type='application/javascript', body='/* test stub */'))
    original_text = page.locator('#editor').inner_text()
    original_html = page.locator('#editor').inner_html()
    original_project = page.evaluate("async()=> (await (await import('/static/storage.js')).getState('project'))")
    page.locator('#sidebar [data-action="settings"]').click()
    assert page.locator('#setting-language option').evaluate_all('els=>els.map(el=>[el.value,el.textContent])') == [
        ['pl', 'Polski'], ['en', 'English'], ['de', 'Deutsch'], ['fr', 'Français'], ['es', 'Español']]
    assert page.locator('#setting-size option').evaluate_all('els=>els.map(el=>Number(el.value))') == list(range(8, 33, 2))
    page.locator('#setting-size').select_option('8')
    page.wait_for_function("()=>getComputedStyle(document.querySelector('#editor')).fontSize==='8px'")
    page.locator('#setting-size').select_option('32')
    page.wait_for_function("()=>getComputedStyle(document.querySelector('#editor')).fontSize==='32px'")
    page.locator('#setting-language').select_option('en')
    page.wait_for_function("()=>document.querySelector('#dialog-title').textContent==='Your studio'")
    page.wait_for_function("async()=> (await (await import('/static/storage.js')).getState('settings')).language==='en'")
    assert page.locator('html').get_attribute('lang') == 'en'
    assert page.locator('#setting-language').input_value() == 'en'
    assert 'Editor appearance' in page.locator('#dialog-body').inner_text()
    assert 'Google OAuth client ID' in page.locator('#dialog-body').inner_text()
    assert page.locator('#setting-destination option').first.inner_text() == 'This device only'
    assert page.locator('#editor').inner_html() == original_html
    assert page.locator('#project-subtitle').inner_text() == 'Novel'
    page.screenshot(path=str(artifacts / 'settings-english.png'))
    page.locator('#dialog-close').click()
    assert 'Save' in page.locator('[data-action="save"]').inner_text()
    assert 'Highlights' in page.locator('#highlight-toggle').inner_text()
    assert page.locator('#block-format option').first.inner_text() == 'Normal text'
    page.reload()
    page.wait_for_selector('#app[aria-busy="false"]')
    assert page.locator('html').get_attribute('lang') == 'en'
    assert page.locator('#editor').inner_text() == original_text
    assert page.locator('#editor').evaluate("el=>getComputedStyle(el).fontSize") == '32px'
    unchanged_project = page.evaluate("async()=> (await (await import('/static/storage.js')).getState('project'))")
    assert unchanged_project['files'] == original_project['files']
    assert unchanged_project['nodes'] == original_project['nodes']

    # Dynamic dialogs and locally generated errors must also be English.
    page.locator('[data-action="add-characters"]').click()
    assert page.locator('#dialog-title').inner_text() == 'New character'
    assert page.locator('textarea[name="description"]').get_attribute('placeholder').startswith('Who are they?')
    assert page.locator('[name="group"] option').first.inner_text() == 'Main'
    page.locator('#dialog-close').click()
    page.locator('[data-action="add-tree"]').click()
    assert page.locator('#dialog-title').inner_text() == 'New story item'
    assert page.locator('[name="type"] option').first.inner_text() == 'Act / part'
    page.locator('#dialog-close').click()
    page.locator('[data-action="project"]').click()
    assert page.locator('#dialog-title').inner_text() == 'Your story'
    page.locator('[data-action="new-project"]').click()
    assert page.locator('[name="title"]').get_attribute('placeholder') == 'Your story title'
    page.locator('#dialog-close').click()
    error = page.evaluate("async()=>{try{(await import('/static/model.js')).validateProject({});}catch(error){return error.message;}}")
    assert error == 'Invalid or unsupported project format.'
    assert page.evaluate("async()=>{const {t}=await import('/static/i18n.js');return t('constructor')==='constructor' && t('missing.message')==='missing.message';}")
    print('PASS sizes 8–32, English dialogs/messages, saved preferences and unchanged manuscript', flush=True)

    # Every dictionary belongs to the offline shell; switching and reloading need no network.
    page.evaluate('async()=>{await navigator.serviceWorker.ready;}')
    context.set_offline(True)
    page.reload()
    page.wait_for_selector('#app[aria-busy="false"]')
    assert page.locator('html').get_attribute('lang') == 'en'
    page.locator('#sidebar [data-action="settings"]').click()
    page.locator('#setting-language').select_option('pl')
    page.wait_for_function("()=>document.querySelector('#dialog-title').textContent==='Twoja pracownia'")
    for language, locale, studio, save, normal, character, invalid in [
        ('de', 'de-DE', 'Dein Atelier', 'Speichern', 'Normaler Text', 'Neue Figur',
         'Ungültiges oder nicht unterstütztes Projektformat.'),
        ('fr', 'fr-FR', 'Votre atelier', 'Enregistrer', 'Texte normal', 'Nouveau personnage',
         'Format de projet invalide ou non pris en charge.'),
        ('es', 'es-ES', 'Tu taller', 'Guardar', 'Texto normal', 'Nuevo personaje',
         'Formato de proyecto no válido o no compatible.'),
    ]:
        page.locator('#setting-language').select_option(language)
        page.wait_for_function("title=>document.querySelector('#dialog-title').textContent===title", arg=studio)
        page.wait_for_function("async language=>(await (await import('/static/storage.js')).getState('settings')).language===language", arg=language)
        assert page.locator('html').get_attribute('lang') == language
        assert page.locator('[data-action="save"] [data-i18n="save"]').inner_text() == save
        assert page.locator('#block-format option').first.inner_text() == normal
        assert page.evaluate("async()=>(await import('/static/i18n.js')).locale()") == locale
        assert page.evaluate("async()=>{try{(await import('/static/model.js')).validateProject({});}catch(error){return error.message;}}") == invalid
        assert page.evaluate("async()=> (await import('/static/i18n.js')).t('import.largeFile',{name:'é.txt'})").count('é.txt') == 1
        assert page.locator('#editor').inner_html() == original_html
        page.screenshot(path=str(artifacts / f'settings-{language}.png'))
        page.locator('#dialog-close').click()
        page.locator('[data-action="add-characters"]').click()
        assert page.locator('#dialog-title').inner_text() == character
        page.locator('#dialog-close').click()
        page.reload()
        page.wait_for_selector('#app[aria-busy="false"]')
        assert page.locator('html').get_attribute('lang') == language
        assert page.locator('#editor').inner_text() == original_text
        current_project = page.evaluate("async()=> (await (await import('/static/storage.js')).getState('project'))")
        assert current_project['files'] == original_project['files']
        assert current_project['nodes'] == original_project['nodes']
        page.locator('#sidebar [data-action="settings"]').click()
        assert page.locator('#setting-language').input_value() == language
    page.locator('#setting-language').select_option('en')
    page.wait_for_function("()=>document.querySelector('#dialog-title').textContent==='Your studio'")
    page.locator('#dialog-close').click()
    context.set_offline(False)
    print('PASS all five languages offline, translated dialogs/errors, saved language and unchanged manuscript', flush=True)

    # Observe the real fullscreen API, while retaining a deterministic failure case.
    page.evaluate('''()=>{
        window.fullscreenCalls=[];
        window.originalRequestFullscreen=document.documentElement.requestFullscreen;
        if(window.originalRequestFullscreen)document.documentElement.requestFullscreen=function(options){
            window.fullscreenCalls.push(options);return window.originalRequestFullscreen.call(this,options);
        };
    }''')
    page.locator('#focus-button').click()
    page.wait_for_function("()=>document.querySelector('#app').classList.contains('focus-mode')")
    page.wait_for_function("()=>document.querySelector('#editor-chrome').getBoundingClientRect().bottom<=1")
    if page.evaluate('document.fullscreenEnabled'):
        assert page.evaluate('window.fullscreenCalls[0]?.navigationUI') == 'hide'
        page.wait_for_function('()=>document.fullscreenElement===document.documentElement')
    # Both scene controls stay reachable while tools are hidden and text scrolls.
    for width in (390, 1440):
        page.set_viewport_size({'width': width, 'height': 600})
        page.evaluate("()=>{document.querySelector('#document-scroll').scrollTop=10000;}")
        assert page.locator('#document-scroll').evaluate('el=>el.scrollTop') > 0
        assert page.locator('#focus-exit-button').get_attribute('aria-label') == 'Exit fullscreen'
        assert page.evaluate('''()=>{
            const exit=document.querySelector('#focus-exit-button');
            const menu=exit.nextElementSibling;
            return [exit,menu].every(el=>{
                const r=el.getBoundingClientRect();
                return r.top>=0 && r.bottom<=innerHeight && r.left>=0 && r.right<=innerWidth
                    && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
            }) && menu.dataset.action==='file-settings';
        }''')
    page.set_viewport_size({'width': 1440, 'height': 1000})
    page.evaluate("()=>{document.querySelector('#document-scroll').scrollTop=0;}")
    page.screenshot(path=str(artifacts / 'focus-hidden.png'))
    page.mouse.move(100, 1)
    page.wait_for_function("()=>document.querySelector('#editor-chrome').getBoundingClientRect().top>=-1")
    assert page.locator('#focus-reveal').get_attribute('aria-expanded') == 'true'
    page.screenshot(path=str(artifacts / 'focus-tools.png'))
    assert page.locator('#focus-exit-button').get_attribute('title') == 'Exit fullscreen'
    page.locator('#focus-exit-button').click()
    page.wait_for_function("()=>!document.querySelector('#app').classList.contains('focus-mode') && !document.fullscreenElement")
    assert page.locator('#sidebar').is_visible()
    assert page.locator('.statusbar').is_visible()
    assert page.locator('#focus-exit-button').is_hidden()
    page.locator('#focus-button').click()
    page.mouse.move(100, 1)
    page.wait_for_function("()=>document.querySelector('#editor-chrome').getBoundingClientRect().top>=-1")
    page.locator('#editor').click()
    page.wait_for_function("()=>document.querySelector('#editor-chrome').getBoundingClientRect().bottom<=1")
    # Keyboard access reveals the hidden tools without needing a mouse.
    page.locator('#bold-button').focus()
    page.wait_for_function("()=>document.querySelector('#editor-chrome').getBoundingClientRect().top>=-1")
    page.locator('#editor').click()
    page.wait_for_function("()=>document.querySelector('#editor-chrome').getBoundingClientRect().bottom<=1")
    page.locator('#focus-exit-button').focus()
    page.keyboard.press('Enter')
    page.wait_for_function("()=>!document.querySelector('#app').classList.contains('focus-mode') && !document.fullscreenElement")

    page.evaluate("()=>{document.documentElement.requestFullscreen=()=>Promise.reject(new Error('Test: fullscreen blocked'));}")
    page.locator('#focus-button').click()
    page.wait_for_function("()=>document.querySelector('#toast').textContent.includes('Fullscreen is unavailable')")
    assert page.locator('#app').evaluate("el=>el.classList.contains('focus-mode')")
    page.locator('#focus-reveal').click()
    page.wait_for_function("()=>document.querySelector('#editor-chrome').getBoundingClientRect().top>=-1")
    assert page.locator('#focus-reveal').get_attribute('aria-expanded') == 'true'
    page.mouse.move(100, 1)
    page.wait_for_function("()=>document.querySelector('#editor-chrome').getBoundingClientRect().top>=-1")
    page.locator('#focus-exit-button').click()
    page.evaluate('()=>{delete document.documentElement.requestFullscreen;}')
    page.wait_for_function("()=>!document.querySelector('#app').classList.contains('focus-mode')")
    # The browser leaving fullscreen must restore the normal application layout.
    if page.evaluate('document.fullscreenEnabled'):
        page.locator('#focus-button').click()
        page.wait_for_function('()=>!!document.fullscreenElement')
        page.evaluate('async()=>{await document.exitFullscreen();}')
        page.wait_for_function("()=>!document.querySelector('#app').classList.contains('focus-mode')")
    assert page.locator('#editor').inner_text() == original_text
    print('PASS native fullscreen, hidden tools, top-edge reveal, keyboard exit and denied-fullscreen fallback', flush=True)

    # Return to the original language and size for the rest of the existing suite.
    page.locator('#sidebar [data-action="settings"]').click()
    page.locator('#setting-language').select_option('pl')
    page.wait_for_function("()=>document.querySelector('#dialog-title').textContent==='Twoja pracownia'")
    page.locator('#setting-size').select_option('20')
    page.wait_for_function("()=>getComputedStyle(document.querySelector('#editor')).fontSize==='20px'")
    page.locator('#dialog-close').click()
    context.unroute('https://accounts.google.com/gsi/client')
