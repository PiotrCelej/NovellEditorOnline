"""Feedback placement and progress during real, deliberately paused operations."""
import json

from scrivener_checks import HOST
from scrivener_export_checks import fixture, classify
from sync_checks import HOST as DRIVE_HOST, Cloud


GATES = '''()=>{
    window.heldMethods=new Set(JSON.parse(sessionStorage.getItem('held-methods')||'[]'));window.heldCalls=[];
    const request=atramentHost.request;
    atramentHost.request=async(method,params)=>{
        if(heldMethods.has(method))await new Promise((resolve,reject)=>heldCalls.push({resolve,reject,method}));
        return request(method,params);
    };
    window.releaseCalls=(fail=false)=>{
        heldMethods.clear();
        for(const call of heldCalls.splice(0))fail?call.reject(Error('Test operation failed')):call.resolve();
    };
}'''


def idle(page):
    page.wait_for_selector('#operation-progress', state='hidden')


def active(page, label, dialog=False):
    target = '#dialog-operation-progress' if dialog else '#operation-progress'
    page.wait_for_function('({target,label})=>{const el=document.querySelector(target);return !el.hidden&&el.textContent.includes(label);}',
                           arg={'target': target, 'label': label})
    assert page.locator(target).is_visible()
    assert page.locator(target+' progress').get_attribute('aria-label')


def above_document(page, selector):
    feedback = page.locator(selector).bounding_box()
    document = page.locator('#document-scroll').bounding_box()
    assert feedback['y'] >= 0
    assert feedback['y']+feedback['height'] <= document['y']+1


def layout(page):
    return page.evaluate("""()=>{
        const rect=selector=>{const r=document.querySelector(selector).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};};
        return {document:rect('#document-scroll'),editor:rect('#editor'),scroll:document.querySelector('#document-scroll').scrollTop};
    }""")


def in_header(page, selector):
    feedback = page.locator(selector).bounding_box()
    frame = page.locator('.system-feedback').bounding_box()
    title = page.locator('.breadcrumb').bounding_box()
    count = page.locator('#writing-progress').bounding_box()
    assert title['x']+title['width'] <= frame['x']
    assert frame['x']+frame['width'] <= count['x']
    assert feedback['y'] >= frame['y']
    assert feedback['y']+feedback['height'] <= frame['y']+frame['height']+1
    above_document(page, selector)


def background(page):
    assert page.locator('#operation-progress').get_attribute('hidden') is not None
    assert page.locator('#dialog-operation-progress').get_attribute('hidden') is not None


def run_progress_checks(browser, url, artifacts):
    context = browser.new_context(viewport={'width': 1440, 'height': 1000})
    context.add_init_script('('+HOST+')('+json.dumps(fixture())+');('+GATES+')()')
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    try:
        page.goto(url)
        page.wait_for_selector('#app[aria-busy="false"]')
        idle(page)
        page.evaluate("heldMethods.add('saveProject')")
        page.locator('#editor').fill('Saving progress\n\n'*60)
        page.evaluate("""()=>{
            const text=document.createTreeWalker(document.querySelector('#editor'),NodeFilter.SHOW_TEXT).nextNode();
            const range=document.createRange();range.setStart(text,3);range.setEnd(text,5);
            getSelection().removeAllRanges();getSelection().addRange(range);
            document.querySelector('#document-scroll').scrollTop=240;
        }""")
        before = layout(page)
        page.wait_for_function('()=>heldCalls.length===1')
        background(page)
        assert layout(page) == before
        assert page.evaluate("()=>{const s=getSelection();return [s.anchorOffset,s.focusOffset,s.toString()];}") == [3, 5, 'in']
        # A manual save queued behind autosave has its own visible lifetime.
        page.locator('[data-action="save"]').click()
        active(page, 'Zapisywanie projektu')
        in_header(page, '#operation-progress')
        assert layout(page) == before
        assert page.locator('#operation-progress progress').get_attribute('value') is None
        page.evaluate('heldCalls.shift().resolve()')
        page.wait_for_function('()=>heldCalls.length===1')
        active(page, 'Zapisywanie projektu')
        page.evaluate('releaseCalls()')
        idle(page)
        page.wait_for_selector('#toast')
        assert layout(page) == before
        for width in [390, 600, 900, 1440]:
            page.set_viewport_size({'width': width, 'height': 1000})
            in_header(page, '#toast')
            assert page.locator('body').evaluate('el=>el.scrollWidth<=innerWidth')
            before = layout(page)
            page.locator('[data-action="save"]').click()
            idle(page)
            assert layout(page) == before
        page.screenshot(path=str(artifacts/'feedback-top.png'))
        before = layout(page)
        page.wait_for_selector('#toast', state='hidden')
        assert layout(page) == before

        # Long errors stay within the same frame and remain readable by scrolling.
        page.evaluate("window.dispatchEvent(new CustomEvent('native-error',{detail:Error('Long error message '.repeat(80))}))")
        in_header(page, '#notice')
        assert layout(page) == before
        assert page.locator('#notice').evaluate('el=>el.scrollHeight>el.clientHeight')
        page.evaluate("document.querySelector('#notice').hidden=true")

        # Autosave and its errors must never reveal chrome over text in focus mode.
        page.locator('#focus-button').click()
        page.evaluate("heldMethods.add('saveProject')")
        page.locator('#editor').fill('Saving in focus mode')
        page.wait_for_function('()=>heldCalls.length===1')
        page.wait_for_timeout(300)
        before = layout(page)
        background(page)
        assert not page.locator('#app').evaluate("el=>el.classList.contains('focus-tools-visible')")
        page.evaluate('releaseCalls(true)')
        page.wait_for_function("()=>document.querySelector('#notice').textContent.includes('Test operation failed')")
        assert layout(page) == before
        assert not page.locator('#app').evaluate("el=>el.classList.contains('focus-tools-visible')")
        page.locator('#focus-reveal').click()
        page.locator('#focus-exit-button').click()
        page.evaluate("document.querySelector('#notice').hidden=true")

        page.locator('[data-action="scrivener-menu"]').click()
        page.locator('[data-action="scrivener-import"]').click()
        page.locator('[data-action="scrivener-import-local"]').click()
        classify(page)
        idle(page)
        page.evaluate("heldMethods.add('scrivenerRead')")
        page.locator('[data-action="scrivener-menu"]').click()
        page.locator('[data-action="scrivener-sync"]').click()
        page.wait_for_function('()=>heldCalls.length===1')
        active(page, 'Synchronizacja ze źródłami Scrivenera', dialog=True)
        page.evaluate('releaseCalls()')
        idle(page)
        page.locator('#dialog-close').click()

        page.locator('#editor').fill('Scrivener save progress')
        page.locator('[data-action="save"]').click()
        page.wait_for_selector('input[name="file"]')
        page.locator('input[name="file"]').check()
        page.evaluate("heldMethods.add('scrivenerWrite')")
        page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function('()=>heldCalls.length===1')
        active(page, 'Zapisywanie do Scrivenera', dialog=True)
        page.screenshot(path=str(artifacts/'scrivener-save-progress.png'))
        page.evaluate('releaseCalls()')
        page.wait_for_function("()=>!document.querySelector('#dialog').open")
        idle(page)
        above_document(page, '#toast')

        # Pause the source check during the next application startup.
        page.evaluate("sessionStorage.setItem('held-methods',JSON.stringify(['scrivenerRead']))")
        page.reload()
        page.wait_for_function("()=>heldCalls.some(call=>call.method==='scrivenerRead')")
        background(page)
        before = layout(page)
        page.evaluate('releaseCalls()')
        page.wait_for_selector('#app[aria-busy="false"]')
        assert layout(page) == before
        page.evaluate("sessionStorage.removeItem('held-methods')")

        # Rejected operations must clear the bar and leave the error visible.
        page.evaluate("heldMethods.add('scrivenerRead')")
        page.locator('[data-action="scrivener-menu"]').click()
        page.locator('[data-action="scrivener-sync"]').click()
        page.wait_for_function('()=>heldCalls.length===1')
        page.evaluate('releaseCalls(true)')
        page.wait_for_function("()=>document.querySelector('#notice').textContent.includes('Test operation failed')")
        idle(page)
        page.locator('#dialog-close').click()
        above_document(page, '#notice')
        assert not errors, errors
    finally:
        context.close()

    # Exercise the app's real Drive sync, pausing individual REST transfers.
    cloud = Cloud()
    held = []
    pause = {'upload': True, 'download': False}
    def route(request):
        is_upload = '/upload/' in request.request.url
        is_download = 'alt=media' in request.request.url
        if pause['upload'] and is_upload or pause['download'] and is_download:
            held.append(request)
        else:
            cloud.route(request)
    context = browser.new_context(viewport={'width': 1440, 'height': 1000})
    settings = {'destination': 'drive', 'clientId': 'test.apps.googleusercontent.com', 'driveAccount': 'sync-account'}
    context.add_init_script('('+DRIVE_HOST+')('+json.dumps({'platform': 'win32', 'state': {'settings': settings}})+')')
    context.route('https://www.googleapis.com/**', route)
    page = context.new_page()
    try:
        page.goto(url)
        page.wait_for_selector('#app[aria-busy="false"]')
        idle(page)
        page.locator('[data-action="save"]').click()
        page.wait_for_function("()=>document.querySelector('#operation-progress progress').hasAttribute('value')")
        active(page, 'Wysyłanie plików')
        bar = page.locator('#operation-progress progress')
        assert bar.evaluate('el=>el.value===0&&el.max>1')
        cloud.route(held.pop(0))
        page.wait_for_function("()=>document.querySelector('#operation-progress progress').value===1")
        assert '1 z ' in page.locator('#operation-progress .operation-count').inner_text()
        pause['upload'] = False
        # Process network messages until the next paused request reaches Python.
        page.wait_for_timeout(50)
        for request in held[:]:
            cloud.route(request)
            held.remove(request)
        idle(page)
        page.screenshot(path=str(artifacts/'drive-sync-complete.png'))
        # The same Drive transfers started by the edit timer stay silent.
        pause['upload'] = True
        page.locator('#editor').fill('Background Drive upload')
        before = layout(page)
        page.wait_for_function("()=>document.querySelector('#sync-status').textContent.includes('Synchronizacja')")
        page.wait_for_timeout(100)
        assert held
        background(page)
        assert layout(page) == before
        pause['upload'] = False
        for request in held[:]:
            cloud.route(request)
            held.remove(request)
        page.wait_for_function("()=>document.querySelector('#sync-status').textContent.includes('Zsynchronizowano')")
        background(page)
        assert layout(page) == before
    finally:
        context.close()
    print('PASS stable header feedback, silent autosave/startup/Drive sync, manual queued saves, focus, errors and file counts', flush=True)


if __name__ == '__main__':
    import sys
    import threading
    from http.server import ThreadingHTTPServer
    from pathlib import Path
    ROOT = Path(__file__).resolve().parents[1]
    sys.path.insert(0, str(ROOT))
    from app import AppHandler
    from generate_icons import launch
    from playwright.sync_api import sync_playwright
    artifacts = ROOT / '.test-artifacts'
    artifacts.mkdir(exist_ok=True)
    server = ThreadingHTTPServer(('127.0.0.1', 0), AppHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            browser = launch(p)
            try:
                run_progress_checks(browser, f'http://localhost:{server.server_port}', artifacts)
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
