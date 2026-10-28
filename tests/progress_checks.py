"""Feedback placement and progress during real, deliberately paused operations."""
import json

from scrivener_checks import HOST
from scrivener_export_checks import fixture, classify
from sync_checks import HOST as DRIVE_HOST, Cloud


GATES = '''()=>{
    window.heldMethods=new Set();window.heldCalls=[];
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
        page.locator('#editor').fill('Saving progress')
        page.wait_for_function('()=>heldCalls.length===1')
        active(page, 'Zapisywanie projektu')
        assert page.locator('#operation-progress progress').get_attribute('value') is None
        above_document(page, '#operation-progress')
        # A second queued save must survive completion of the first save.
        page.evaluate('()=>{window.queuedSave=window.atramentFlush();heldCalls.shift().resolve();}')
        page.wait_for_function('()=>heldCalls.length===1')
        active(page, 'Zapisywanie projektu')
        page.evaluate('releaseCalls()')
        idle(page)

        page.locator('[data-action="save"]').click()
        page.wait_for_selector('#toast')
        above_document(page, '#toast')
        for width in [390, 1440]:
            page.set_viewport_size({'width': width, 'height': 1000})
            above_document(page, '#toast')
            assert page.locator('body').evaluate('el=>el.scrollWidth<=innerWidth')
        page.screenshot(path=str(artifacts/'feedback-top.png'))

        # The feedback remains visible in focus mode without covering the manuscript.
        page.locator('#focus-button').click()
        page.evaluate("heldMethods.add('saveProject')")
        page.locator('#editor').fill('Saving in focus mode')
        page.wait_for_function('()=>heldCalls.length===1')
        active(page, 'Zapisywanie projektu')
        above_document(page, '#operation-progress')
        page.evaluate('releaseCalls()')
        idle(page)
        page.locator('#focus-reveal').click()
        page.locator('#focus-exit-button').click()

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
    finally:
        context.close()
    print('PASS top feedback on desktop/mobile/focus, queued saves, modal Scrivener progress, errors and Drive file counts', flush=True)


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
