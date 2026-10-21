"""Cross-device startup and background sync through the real UI and Drive client.

Only native OS dialogs/token providers and Google's REST server are doubled.
Each device has an independent local state and writes actual project entries.
"""
import json
from email.parser import BytesParser
from email import policy
from urllib.parse import urlparse, parse_qs
from urllib.request import urlopen
import re


class Cloud:
    def __init__(self):
        self.files = {}
        self.serial = 0
        self.fail_upload = False

    def route(self, route):
        request = route.request
        url = urlparse(request.url)
        method = request.method
        query = parse_qs(url.query)
        headers = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
        def reply(value, status=200):
            route.fulfill(status=status, headers=headers, content_type='application/json', body=json.dumps(value))
        if method == 'OPTIONS':
            reply({})
            return
        if url.path.endswith('/about'):
            reply({'user': {'permissionId': 'sync-account', 'emailAddress': 'sync@example.test'}})
            return
        if request.headers.get('authorization') != 'Bearer sync-token':
            reply({'error': {'message': 'Bad token'}}, 401)
            return
        if '/upload/' in url.path:
            if self.fail_upload:
                self.fail_upload = False
                reply({'error': {'message': 'Interrupted upload'}}, 503)
                return
            message = BytesParser(policy=policy.default).parsebytes(
                ('Content-Type: '+request.headers['content-type']+'\r\n\r\n').encode()+request.post_data_buffer)
            parts = list(message.iter_parts())
            item = json.loads(parts[0].get_payload(decode=True))
            item['bytes'] = parts[1].get_payload(decode=True)
        elif url.path.endswith('/files') and method == 'POST':
            item = request.post_data_json
        elif url.path.endswith('/files'):
            q = query['q'][0]
            parent = re.search(r"'([^']+)' in parents", q)
            items = [dict((k, v) for k, v in item.items() if k != 'bytes') for item in self.files.values()
                     if (not parent or parent[1] in item.get('parents', []))
                     and ("key='atramentProject'" not in q or item.get('appProperties', {}).get('atramentProject') == '1')
                     and ("key='complete'" not in q or item.get('appProperties', {}).get('complete') == '1')]
            reply({'files': items})
            return
        else:
            item = self.files[url.path.rsplit('/', 1)[-1]]
            if method == 'PATCH':
                item['appProperties'].update(request.post_data_json['appProperties'])
                reply({'id': item['id']})
            else:
                route.fulfill(body=item['bytes'], headers=headers, content_type='application/octet-stream')
            return
        self.serial += 1
        item.update(id=f'cloud-{self.serial}', createdTime=f'2026-10-21T00:{self.serial//60:02}:{self.serial%60:02}Z')
        self.files[item['id']] = item
        reply({'id': item['id']})

    def complete(self):
        return sum(item.get('appProperties', {}).get('complete') == '1' for item in self.files.values())


HOST = r'''seed=>{
    const stored=sessionStorage.getItem('sync-device');
    window.deviceState=stored?JSON.parse(stored):seed.state;
    window.nativeCalls=[];window.diskEntries=[];window.localBackups=[];window.sessionAvailable=seed.state.testSession!==false;
    window.atramentHost={platform:seed.platform,request:async(method,p={})=>{
        nativeCalls.push(method);
        switch(method){
            case 'getState':return structuredClone(deviceState[p.key]??null);
            case 'putState':deviceState[p.key]=structuredClone(p.value);sessionStorage.setItem('sync-device',JSON.stringify(deviceState));return true;
            case 'saveProject':diskEntries=structuredClone(p.entries);return true;
            case 'backup':localBackups.push(structuredClone(p.project));return true;
            case 'listBackups':return [];
            case 'oauthRestore':return sessionAvailable?{access_token:'sync-token',expires_in:3600}:null;
            case 'oauthConnect':return {access_token:'sync-token',expires_in:3600};
            case 'oauthDisconnect':return true;
            case 'projectsLocation':return {path:'test-projects'};
            default:throw Error('Unexpected sync host method '+method);
        }
    }};
}'''


def run_sync_checks(browser, url):
    cloud = Cloud()
    contexts = []
    errors = []
    def device(platform, state):
        context = browser.new_context(viewport={'width': 1100, 'height': 900})
        contexts.append(context)
        context.add_init_script('('+HOST+')('+json.dumps({'platform': platform, 'state': state})+')')
        context.route('https://www.googleapis.com/**', cloud.route)
        # Packaged assets remain readable when the device has no internet.
        def asset(route):
            with urlopen(route.request.url.replace('://localhost:', '://127.0.0.1:', 1)) as response:
                route.fulfill(body=response.read(), content_type=response.headers.get('Content-Type'), headers=dict(response.headers))
        context.route(url+'/**', asset)
        page = context.new_page()
        page.clock.install()
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(url)
        page.wait_for_selector('#app[aria-busy="false"]')
        return page
    def settled(page):
        page.wait_for_function("()=>deviceState.project.drive?.savedRevision===deviceState.project.revision && document.querySelector('#sync-status').textContent.includes('Zsynchronizowano')")
    def edit(page, text):
        page.locator('#editor').fill(text)
    def text(page):
        return page.evaluate('deviceState.project.files[deviceState.project.activeFile].text')
    def wait_text(page, expected):
        page.wait_for_function('expected=>deviceState.project.files[deviceState.project.activeFile].text===expected', arg=expected)
        settled(page)
    try:
        a = device('win32', {'settings': {'destination': 'drive', 'clientId': 'test.apps.googleusercontent.com', 'driveAccount': 'sync-account'}})
        a.wait_for_function("()=>nativeCalls.includes('oauthRestore')")
        assert cloud.complete() == 0, 'Starter project must not be uploaded automatically'
        a.locator('[data-action="save"]').click()
        settled(a)
        baseline = a.evaluate('structuredClone(deviceState)')
        edit(a, 'Windows: praca automatycznie wysłana 🪶')
        settled(a)
        assert cloud.complete() == 2
        b = device('android', baseline)
        settled(b)
        assert text(b) == text(a), 'Startup downloads a newer remote version'
        assert b.evaluate("diskEntries.some(e=>e.name.startsWith('teksty/')&&e.text.includes('Windows:'))")
        assert b.evaluate('localBackups.length>=2'), 'Before download the local work is backed up'
        linux_state = b.evaluate('structuredClone(deviceState)')
        p = linux_state['project']
        p['revision'] += 1
        p['files'][p['activeFile']]['text'] = 'Linux: nowsza lokalna praca offline'
        c = device('linux', linux_state)
        settled(c)
        assert cloud.complete() == 3, 'Startup uploads newer local work'
        a.reload()
        settled(a)
        assert text(a) == text(c)
        # Polling alone notices changes, without a manual save or restart.
        b.clock.fast_forward(31000)
        wait_text(b, text(c))
        assert text(b) == text(c), 'Periodic polling downloads remote changes'
        b.clock.resume()
        # Local editing auto-uploads; the other device notices on resume/focus.
        edit(b, 'Android: dalszy ciąg')
        settled(b)
        c.evaluate("window.dispatchEvent(new Event('focus'))")
        wait_text(c, text(b))
        assert text(c) == text(b)
        # Offline startup retains local files, then restores the session on reconnection.
        contexts[0].set_offline(True)
        a.reload()
        a.wait_for_selector('#app[aria-busy="false"]')
        assert not a.evaluate("nativeCalls.includes('oauthRestore')")
        contexts[0].set_offline(False)
        wait_text(a, text(b))
        assert text(a) == text(b)
        contexts[1].set_offline(True)
        edit(b, 'Android: zmiana podczas braku internetu')
        b.wait_for_function("()=>deviceState.project.files[deviceState.project.activeFile].text.includes('braku internetu')")
        contexts[1].set_offline(False)
        settled(b)
        a.evaluate("window.dispatchEvent(new Event('focus'))")
        wait_text(a, text(b))
        # Divergent edits are not ordered by clocks or by equal revision counters.
        contexts[1].set_offline(True)
        edit(b, 'Niezależna lokalna wersja Androida')
        b.wait_for_function("()=>deviceState.project.files[deviceState.project.activeFile].text.includes('Niezależna')")
        edit(a, 'Niezależna wersja Windowsa')
        settled(a)
        count = cloud.complete()
        contexts[1].set_offline(False)
        b.wait_for_function("()=>document.querySelector('#dialog-title').textContent.includes('Dwie wersje')")
        assert text(b) == 'Niezależna lokalna wersja Androida'
        assert cloud.complete() == count, 'Conflicts never overwrite a cloud version'
        b.locator('[data-action="conflict-remote"]').click()
        settled(b)
        assert text(b) == text(a)
        assert b.evaluate("localBackups.some(p=>p.files[p.activeFile].text.includes('Niezależna lokalna'))")
        # A fresh device discovers existing projects without uploading its sample.
        d = device('android', {'settings': baseline['settings']})
        d.wait_for_selector('[data-action="drive-open"]')
        assert cloud.complete() == count
        d.locator('[data-action="drive-open"]').first.click()
        settled(d)
        assert text(d) == text(a)
        # No account/expired consent does not stop local editing or upload anything.
        state = a.evaluate('structuredClone(deviceState)')
        state['testSession'] = False
        e = device('win32', state)
        e.wait_for_function("()=>document.querySelector('#notice').textContent.includes('połącz Google Drive')")
        edit(e, 'Praca bez ważnej zgody Google')
        e.wait_for_function("()=>deviceState.project.files[deviceState.project.activeFile].text.includes('ważnej zgody')")
        assert cloud.complete() == count
        state['testSession'] = True
        state['settings']['driveAccount'] = 'different-account'
        wrong = device('android', state)
        wrong.wait_for_function("()=>document.querySelector('#notice').textContent.includes('innego konta')")
        assert text(wrong) == text(a)
        assert cloud.complete() == count
        # An interrupted first upload reuses its saved root on the next attempt.
        fresh = device('linux', {'settings': baseline['settings']})
        fresh.wait_for_selector('[data-action="sync-local-project"]')
        cloud.fail_upload = True
        fresh.locator('[data-action="sync-local-project"]').click()
        fresh.wait_for_function("()=>document.querySelector('#notice').textContent.includes('503')")
        first_root = fresh.evaluate('deviceState.project.drive.folderId')
        assert fresh.evaluate('deviceState.project.drive.savedRevision') == -1
        fresh.locator('[data-action="save"]').click()
        settled(fresh)
        assert fresh.evaluate('deviceState.project.drive.folderId') == first_root
        assert cloud.complete() == count+1
        assert not errors, errors
        print('PASS automatic Drive: Windows/Linux/Android startup, local upload, remote download, disk files, backups, 30s polling, focus, offline/reconnect, conflicts and fresh-device discovery', flush=True)
    finally:
        for context in contexts:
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
                run_sync_checks(browser, f'http://localhost:{server.server_port}')
            finally:
                browser.close()
    finally:
        server.shutdown()
