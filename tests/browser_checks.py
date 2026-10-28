"""Real-browser checks. Run from the project root: python tests/browser_checks.py."""
import json
import sys
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app import AppHandler
from generate_icons import launch
from interface_scenarios import run_interface_checks
from notes_checks import run_notes_checks
from zoom_paste_checks import run_zoom_paste_checks
from whiteboard_checks import run_whiteboard_checks
from native_bridge_checks import run_native_bridge_checks
from sync_checks import run_sync_checks
from scrivener_checks import run_scrivener_checks
from scrivener_mapping_checks import run_scrivener_mapping_checks
from scrivener_export_checks import run_scrivener_export_checks
from scrivener_sync_checks import run_scrivener_sync_checks
from writing_stats_checks import run_writing_stats_checks
from progress_checks import run_progress_checks
from playwright.sync_api import sync_playwright


def main():
    artifacts = ROOT / '.test-artifacts'
    artifacts.mkdir(exist_ok=True)
    server = ThreadingHTTPServer(('127.0.0.1', 0), AppHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    url = f'http://localhost:{server.server_port}'
    try:
        with sync_playwright() as p:
            browser = launch(p)
            context = browser.new_context(viewport={'width': 1440, 'height': 1000}, accept_downloads=True)
            page = context.new_page()
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('pageerror', lambda error: print('BROWSER ERROR:', error, flush=True))
            page.goto(url)
            if errors:
                print(page.evaluate("async () => Promise.all(['i18n','model','editor','archive','storage','drive','focus'].map(async name=>{try{await import('/static/'+name+'.js');return name+': OK';}catch(error){return name+': '+error.message;}}))"))
                raise AssertionError(errors)
            page.wait_for_selector('#app[aria-busy="false"]')
            page.wait_for_function("() => document.querySelector('#save-status').textContent.includes('Zapisano')")
            assert page.locator('#document-title').inner_text() == 'Miasto jeszcze śpi'
            assert abs(page.locator('#sidebar').bounding_box()['width'] / 1440 - 1/3) < .005
            page.screenshot(path=str(artifacts / 'desktop.png'), full_page=True)
            print('PASS initial render and desktop split')

            # Dragging the shared edge changes both columns and persists across reloads.
            edge = page.locator('#sidebar-resizer')
            boundary = edge.bounding_box()
            page.mouse.move(boundary['x'] + boundary['width']/2, 400)
            page.mouse.down()
            page.mouse.move(620, 400, steps=8)
            page.mouse.up()
            page.wait_for_function("async () => (await (await import('/static/storage.js')).getState('settings'))?.sidebarWidth===620")
            assert abs(page.locator('#sidebar').bounding_box()['width'] - 620) <= 1
            page.reload()
            page.wait_for_selector('#app[aria-busy="false"]')
            assert abs(page.locator('#sidebar').bounding_box()['width'] - 620) <= 1
            page.set_viewport_size({'width': 900, 'height': 1000})
            page.wait_for_function("() => document.querySelector('.workspace').getBoundingClientRect().width>=379")
            assert page.locator('.workspace').bounding_box()['width'] >= 379
            page.set_viewport_size({'width': 1440, 'height': 1000})
            page.wait_for_function("() => Math.abs(document.querySelector('#sidebar').getBoundingClientRect().width-620)<=1")
            assert abs(page.locator('#sidebar').bounding_box()['width'] - 620) <= 1
            boundary = edge.bounding_box()
            page.mouse.move(boundary['x'] + boundary['width']/2, 400)
            page.mouse.down()
            page.mouse.move(320, 400, steps=8)
            page.mouse.up()
            assert abs(page.locator('#sidebar').bounding_box()['width'] - 320) <= 1
            edge.focus()
            page.keyboard.press('Home')
            assert page.locator('#sidebar').bounding_box()['width'] == 260
            page.keyboard.press('End')
            assert page.locator('#sidebar').bounding_box()['width'] == 936
            page.keyboard.press('Enter')
            assert page.locator('#sidebar').bounding_box()['width'] == 480
            print('PASS pointer resize, persistence, viewport limits and keyboard controls')

            result = page.evaluate(r'''async () => {
                const {markdownToHTML,htmlToMarkdown,findMentions,WritingEditor}=await import('/static/editor.js');
                const {newProject,projectEntries,fromEntries,validateProject,uniqueFilename}=await import('/static/model.js');
                const {createZip,readZip}=await import('/static/archive.js');
                let checks=0;
                const assert=(condition,message)=>{if(!condition)throw Error(message);checks++;};
                const root=document.createElement('div');
                const samples=['# Nagłówek\n\nZwykły **mocny** i *pochylony* tekst.',
                    '***Razem***', '**Mocny i *pochylony* fragment**', '**Mocny *koniec***', '*Kursywa **koniec***',
                    'Pierwszy wiersz\ndrugi wiersz\n\nNowy akapit',
                    'A\n\n\n\nB', 'Dosłowne \\*gwiazdki\\* i \\# nagłówek'];
                for(const text of samples){root.innerHTML=markdownToHTML(text);const saved=htmlToMarkdown(root);
                    const second=document.createElement('div');second.innerHTML=markdownToHTML(saved);
                    assert(root.textContent===second.textContent,'Markdown lost text: '+text+' => '+saved);
                    assert(root.querySelectorAll('strong').length===second.querySelectorAll('strong').length,'Bold round trip');
                    assert(root.querySelectorAll('em').length===second.querySelectorAll('em').length,'Italic round trip');
                }
                root.innerHTML='Pierwszy<div>Drugi</div>';
                assert(htmlToMarkdown(root)==='Pierwszy\n\nDrugi','Native contenteditable paragraph boundary');
                root.innerHTML=markdownToHTML('**Mocny *koniec***');
                assert(root.textContent==='Mocny koniec' && root.querySelector('strong em')?.textContent==='koniec','Nested formatting at closing boundary');
                root.innerHTML=markdownToHTML('<img src=x onerror=alert(1)>');
                assert(!root.querySelector('img'),'Raw HTML executed');
                const characters=[{id:'a',name:'Helena',aliases:['Heleną']}],places=[{id:'b',name:'Stare Miasto',aliases:['Starym Mieście']}];
                const mentions=findMentions('Helena Heleną helena xHelena Helenax ŻHelena 🪶Helena Starym Mieście',characters,places);
                assert(mentions.length===5,'Polish boundaries and case: '+JSON.stringify(mentions));
                assert(mentions.filter(m=>m.kind==='place').length===1,'Place colour');
                assert(findMentions('Helena',[],[]).length===0,'Unknown name highlighted');
                assert(findMentions('Helena Wolska',[{id:'c',name:'Helena',aliases:[]},{id:'d',name:'Helena Wolska',aliases:[]}],[])[0].id==='d','Longest name');
                const project=newProject('Test archiwum',true),entries=projectEntries(project),file=new File([createZip(entries)],'projekt.zip');
                const restored=fromEntries(await readZip(file));
                assert(JSON.stringify(restored.files)===JSON.stringify(project.files),'ZIP text round trip');
                assert(JSON.stringify(restored.characters)===JSON.stringify(project.characters),'Single character registry');
                assert(restored.nodes.length===project.nodes.length,'Tree round trip');
                assert(restored.drive===null,'Imported account binding');
                project.files[project.activeFile].name=uniqueFilename(project,'a'.repeat(200));
                validateProject(project);checks++;
                const invalid=structuredClone(project);invalid.nodes[1].parent=invalid.nodes[2].id;
                let rejected=false;try{validateProject(invalid);}catch{rejected=true;}assert(rejected,'Cyclic tree accepted');
                const corrupt=new Uint8Array(await file.arrayBuffer());corrupt[50]^=255;
                rejected=false;try{await readZip(new File([corrupt],'bad.zip'));}catch{rejected=true;}assert(rejected,'Corrupt ZIP accepted');
                const testEditor=document.createElement('div');testEditor.contentEditable='true';document.body.append(testEditor);
                const writing=new WritingEditor(testEditor,()=>{});writing.load('**Helena** w Starym Mieście.');writing.setEntities(characters,places,true);
                assert(CSS.highlights.get('characters').size===1,'CSS character range');
                assert(CSS.highlights.get('places').size===1,'CSS place range');
                writing.setEntities([],[],true);assert(CSS.highlights.get('characters').size===0,'Removed entity still highlighted');
                writing.load('He**le**na');writing.setEntities(characters,[],true);assert(CSS.highlights.get('characters').size===1,'Cross-format name');
                testEditor.innerHTML='He<strong>le</strong>na';writing.refreshHighlights();assert(CSS.highlights.get('characters').size===1,'Native inline-only cross-format name');
                writing.fallbackHighlights();assert(testEditor.querySelectorAll('mark.character').length===3,'Fallback cross-format name');
                assert(writing.markdown()==='He**le**na','Fallback altered formatting or text');
                writing.removeFallback();assert(!testEditor.querySelector('mark'),'Fallback cleanup');
                testEditor.innerHTML='<p>He</p><p>lena</p>';writing.refreshHighlights();assert(CSS.highlights.get('characters').size===0,'Name crossed paragraph boundary');
                testEditor.remove();return {checks};
            }''')
            print('PASS model, Markdown, names, ZIP:', result)

            # A new scene, real browser formatting, paragraphs and persistence.
            page.locator('[data-action="add-tree"]').click()
            page.locator('[name="title"]').fill('Scena testowa')
            page.locator('#dialog button[type="submit"]').click()
            page.wait_for_function("() => !document.querySelector('#dialog').open")
            page.locator('#editor').click()
            page.keyboard.type('Pierwszy akapit')
            page.keyboard.press('Enter')
            page.keyboard.type('Drugi akapit i ')
            page.keyboard.press('Control+b')
            page.keyboard.type('tajemnica')
            page.keyboard.press('Control+b')
            page.keyboard.type(' oraz ')
            page.keyboard.press('Control+i')
            page.keyboard.type('cisza')
            page.keyboard.press('Control+i')
            page.keyboard.press('Control+s')
            page.wait_for_function("() => document.querySelector('#save-status').textContent.includes('Zapisano')")
            saved = page.evaluate('''async()=>{const {getState}=await import('/static/storage.js');const p=await getState('project');return p.files[p.activeFile].text;}''')
            assert 'Pierwszy akapit\n\nDrugi' in saved, repr(saved)
            assert '**tajemnica**' in saved, repr(saved)
            assert '*cisza*' in saved, repr(saved)
            page.reload()
            page.wait_for_selector('#app[aria-busy="false"]')
            assert page.locator('#editor strong,#editor b').inner_text() == 'tajemnica'
            assert page.locator('#editor em,#editor i').inner_text() == 'cisza'
            assert page.locator('#document-title').inner_text() == 'Scena testowa'
            print('PASS real editing, bold, italic, paragraph and IndexedDB reload')

            page.locator('[data-action="add-characters"]').click()
            page.locator('[name="name"]').fill('Lidia')
            page.locator('[name="aliases"]').fill('Lidię, Lidii')
            page.locator('textarea[name="description"]').fill('Bohaterka testowa')
            page.locator('#dialog button[type="submit"]').click()
            page.wait_for_function("() => !document.querySelector('#dialog').open")
            page.locator('[data-action="add-places"]').click()
            page.locator('[name="name"]').fill('Ogród Ciszy')
            page.locator('[name="aliases"]').fill('Ogrodzie Ciszy')
            page.locator('#dialog button[type="submit"]').click()
            page.wait_for_function("() => !document.querySelector('#dialog').open")
            page.locator('#editor').click()
            page.keyboard.press('Control+End')
            page.keyboard.press('Enter')
            page.keyboard.type('Lidia widziała Lidię w Ogrodzie Ciszy.')
            page.wait_for_function("() => CSS.highlights.get('characters')?.size===2 && CSS.highlights.get('places')?.size===1")
            page.locator('#highlight-toggle').click()
            page.wait_for_function("() => !CSS.highlights.has('characters')")
            assert page.locator('#highlight-state').inner_text() == 'wył.'
            page.reload()
            page.wait_for_selector('#app[aria-busy="false"]')
            assert page.locator('#highlight-toggle').get_attribute('aria-pressed') == 'false'
            assert page.evaluate("!CSS.highlights.has('characters') && !CSS.highlights.has('places')")
            page.locator('#highlight-toggle').click()
            page.wait_for_function("() => CSS.highlights.get('characters')?.size===2")
            assert page.locator('#highlight-state').inner_text() == 'wł.'
            print('PASS character/place cards, inflections and highlight toggle')

            with page.expect_download() as download_info:
                page.locator('[data-action="download"]').click()
            download_info.value.save_as(str(artifacts / 'scena.txt'))
            assert 'Lidię' in (artifacts / 'scena.txt').read_text(encoding='utf-8')
            page.locator('[data-action="project"]').click()
            with page.expect_download() as download_info:
                page.locator('#dialog [data-action="export"]').click()
            download_info.value.save_as(str(artifacts / 'projekt.zip'))
            page.locator('#dialog-close').click()
            (artifacts / 'import.txt').write_text('Importowany **tekst**.', encoding='utf-8')
            page.locator('#import-text').set_input_files(str(artifacts / 'import.txt'))
            page.wait_for_function("() => document.querySelector('#document-title').textContent==='import'")
            assert page.locator('#editor strong').inner_text() == 'tekst'
            page.locator('#import-project').set_input_files(str(artifacts / 'projekt.zip'))
            page.wait_for_function("() => document.querySelector('#dialog-title').textContent==='Otworzyć projekt z pliku?'")
            page.locator('#dialog button[type="submit"]').click()
            page.wait_for_function("() => !document.querySelector('#dialog').open")
            assert page.locator('#document-title').inner_text() == 'Scena testowa'
            print('PASS physical TXT/ZIP export, text import and full project import')

            page.evaluate('''async()=>{await navigator.serviceWorker.ready;}''')
            page.reload()
            page.wait_for_selector('#app[aria-busy="false"]')
            page.wait_for_function('() => navigator.serviceWorker.controller!==null')
            context.set_offline(True)
            page.reload()
            page.wait_for_selector('#app[aria-busy="false"]')
            page.locator('#editor').click()
            page.keyboard.press('Control+End')
            page.keyboard.type(' Dalszy ciąg offline.')
            page.keyboard.press('Control+s')
            page.wait_for_function("() => document.querySelector('#save-status').textContent.includes('Zapisano')")
            page.reload()
            page.wait_for_selector('#app[aria-busy="false"]')
            assert 'Dalszy ciąg offline.' in page.locator('#editor').inner_text()
            context.set_offline(False)
            print('PASS offline launch, editing, save and offline reload')

            # Another tab cannot acquire the writer lock.
            second = context.new_page()
            second.goto(url)
            second.wait_for_function("() => document.querySelector('#notice').textContent.includes('innej karcie')")
            assert second.locator('#editor').get_attribute('contenteditable') == 'false'
            second.close()
            print('PASS concurrent tab protection')

            drive_result = page.evaluate((ROOT / 'tests/drive_scenarios.js').read_text(encoding='utf-8'))
            print('PASS Drive protocol with mock REST:', drive_result)
            page.reload()
            page.wait_for_selector('#app[aria-busy="false"]')
            run_interface_checks(page, context, artifacts)
            print('PASS note model, anchors and archive compatibility:', page.evaluate((ROOT / 'tests/notes_scenarios.js').read_text(encoding='utf-8')))
            run_notes_checks(page, context, artifacts)
            run_zoom_paste_checks(page, artifacts)
            run_whiteboard_checks(page, context, artifacts)
            run_native_bridge_checks(browser, url, artifacts)
            run_sync_checks(browser, url)
            run_progress_checks(browser, url, artifacts)
            run_scrivener_checks(browser, url)
            run_scrivener_mapping_checks(browser, url)
            run_scrivener_export_checks(browser, url)
            run_scrivener_sync_checks(browser, url)
            run_writing_stats_checks(browser, url, artifacts)
            # A long project must scroll inside the sidebar, independently of the scene.
            page.evaluate('''async () => {
                const {getState}=await import('/static/storage.js');
                const {projectEntries,uid}=await import('/static/model.js');
                const {createZip}=await import('/static/archive.js');
                const project=await getState('project');
                for(let i=0;i<40;i++){
                    project.characters.push({id:uid(),name:'Bohater '+i,aliases:[],description:'',group:'minor'});
                    project.places.push({id:uid(),name:'Miejsce '+i,aliases:[],description:''});
                }
                const transfer=new DataTransfer();transfer.items.add(new File([createZip(projectEntries(project))],'dlugi-projekt.zip'));
                const input=document.querySelector('#import-project');input.files=transfer.files;input.dispatchEvent(new Event('change'));
            }''')
            page.wait_for_function("() => document.querySelector('#dialog-title').textContent==='Otworzyć projekt z pliku?'")
            page.locator('#dialog button[type="submit"]').click()
            page.wait_for_function("() => !document.querySelector('#dialog').open")
            content = page.locator('#sidebar-content')
            assert content.evaluate("el => el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY==='scroll'")
            original_scene_scroll = page.locator('#document-scroll').evaluate('el => el.scrollTop')
            panel = content.bounding_box()
            page.mouse.move(panel['x']+panel['width']/2, panel['y']+panel['height']/2)
            page.mouse.wheel(0, 100000)
            page.wait_for_function("() => {const el=document.querySelector('#sidebar-content');return el.scrollTop+el.clientHeight>=el.scrollHeight-1;}")
            last_place = page.get_by_role('button', name='Miejsce 39', exact=True).bounding_box()
            assert panel['y'] <= last_place['y'] < panel['y']+panel['height']
            page.mouse.wheel(0, -100000)
            page.wait_for_function("() => document.querySelector('#sidebar-content').scrollTop===0")
            assert page.locator('#document-scroll').evaluate('el => el.scrollTop') == original_scene_scroll
            assert page.locator('.sidebar-bottom').bounding_box()['y'] < 1000
            print('PASS long character/place lists, vertical scroll and fixed sidebar controls')
            page.set_viewport_size({'width': 390, 'height': 844})
            page.wait_for_function("() => document.querySelector('#sidebar').getBoundingClientRect().right <= 0")
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            toggle = page.locator('#highlight-toggle').bounding_box()
            assert toggle['x'] >= 0 and toggle['x']+toggle['width'] <= 390
            assert not edge.is_visible()
            page.screenshot(path=str(artifacts / 'mobile.png'), full_page=True)
            page.locator('.menu-button').click()
            page.wait_for_function("() => document.querySelector('#app').classList.contains('sidebar-open')")
            page.wait_for_function("() => document.querySelector('#sidebar').getBoundingClientRect().x >= -1")
            assert page.locator('.statusbar').bounding_box()['y'] < 844
            page.screenshot(path=str(artifacts / 'mobile-sidebar.png'), full_page=True)
            page.locator('.mobile-close').click()
            assert not errors, json.dumps(errors, ensure_ascii=False)
            print('PASS mobile layout and drawer; no uncaught JavaScript errors')
            context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


if __name__ == '__main__':
    main()
