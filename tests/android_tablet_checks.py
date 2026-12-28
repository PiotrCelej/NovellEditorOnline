"""Touch regressions for the Android UI. The bridge simulates SAF in memory."""
import sys
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import AppHandler
from generate_icons import launch


ANDROID_BRIDGE = r"""
const restored = JSON.parse(sessionStorage.getItem('mock-android') || '{}');
const state = new Map(restored.state);
window.sources = new Map(restored.sources);
window.encode = text => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
window.calls = [];
window.metadata = restored.metadata ?? null;
const folders = new Map();
window.persistAndroid = () => sessionStorage.setItem('mock-android',
    JSON.stringify({state:[...state], sources:[...sources], metadata}));
function respond(method, payload) {
    calls.push({method, key: payload.key, names: payload.names});
    if (method === 'scrivenerChoose' && window.nextFolder) {
        folders.set(payload.bindingId, window.nextFolder);
        window.nextFolder = null;
    }
    const folder = folders.get(payload.bindingId) || window;
    switch(method) {
        case 'getState': return state.get(payload.key) ?? null;
        case 'putState': state.set(payload.key, payload.value); return true;
        case 'backup': return true;
        case 'listBackups': return [];
        case 'scrivenerChoose':
        case 'scrivenerRead': {
            const files = [...folder.sources].filter(([name]) => !payload.names || payload.names.includes(name))
                .map(([name, base64]) => ({name, base64, modifiedTime: 123}));
            return {bindingId: payload.bindingId, label: 'Scrivener', files,
                metadata: payload.names ? null : folder.metadata};
        }
        case 'scrivenerMetadata': folder.metadata = payload.metadata; return true;
        case 'scrivenerWrite':
            for(const op of payload.operations) {
                if (!folder.sources.has(op.name)) throw Error('Missing source ' + op.name);
                folder.sources.set(op.name, op.base64);
            }
            return {written: payload.operations.map(op => op.name)};
        default: throw Error('Unsupported request ' + method);
    }
}
window.AtramentAndroid = {postMessage(message) {
    const {id, method, payload} = JSON.parse(message);
    const result = respond(method, payload);
    queueMicrotask(() => window.__atramentNativeReply(id, {ok:true, result:structuredClone(result)}));
}};
"""


def check_worker_failure(browser, profile, url):
    """Some Android WebViews cannot load a module worker from the local app origin."""
    context = browser.new_context(**profile)
    page = context.new_page()
    errors = []
    blocked = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script(ANDROID_BRIDGE)

    def deny_worker(route):
        blocked.append(route.request.url)
        route.abort()

    context.route('**/save-worker.js', deny_worker)
    page.goto(url)
    page.wait_for_selector('#app[aria-busy="false"]')
    assert page.locator('[data-action=scrivener-import]').is_visible(), page.locator('#notice').inner_text()
    page.evaluate("""() => {
        sources.set('Draft/1 Test.txt', encode('Zażółć'));
        sources.set('Draft/2 Test.txt', encode('Drugi'));
    }""")
    page.locator('[data-action=scrivener-import]').tap()
    page.locator('#scrivener-suggest').tap()
    page.locator('#dialog button[type=submit]').tap()
    page.wait_for_selector('#dialog', state='hidden')
    page.wait_for_function('()=>document.querySelector("#editor").isContentEditable')
    assert page.locator('#editor').inner_text() == 'Zażółć'
    page.locator('#editor').fill('Późna noc')
    page.evaluate('window.atramentFlush()')
    assert page.evaluate("sources.get('Draft/1 Test.txt') === encode('Późna noc')")
    assert page.evaluate("sources.get('Draft/2 Test.txt') === encode('Drugi')")
    assert page.evaluate('JSON.parse(metadata).project.scrivener.entries.length') == 2
    assert len(blocked) == 1, 'A broken worker must not be reloaded for every bridge request'
    assert not errors, errors
    context.close()
    print('PASS Android startup, mapping, source read/write and metadata with failed worker load')


def check_folder_switch(browser, profile, url):
    context = browser.new_context(**profile)
    page = context.new_page()
    page.add_init_script(ANDROID_BRIDGE)
    # Do not let the 800 ms autosave hide a failure to save when switching projects.
    page.add_init_script("""
        const timer = window.setTimeout.bind(window);
        window.setTimeout = (fn, delay, ...args) => timer(fn, delay === 800 ? 60000 : delay, ...args);
    """)
    page.goto(url)
    page.wait_for_selector('#app[aria-busy="false"]')
    page.evaluate("""async() => {
        const {importScrivener} = await import('/static/scrivener.js');
        const name = 'Draft/1 Scene.txt';
        function project(text) {
            const project = importScrivener([{name, text, format:'txt'}],
                [{role:'scene', title:text, parent:''}], text);
            return {sources:new Map([[name, encode(text)]]), metadata:JSON.stringify({version:1, project})};
        }
        Object.assign(window, project('First'));
        window.second = project('Second');
    }""")
    page.locator('[data-action=scrivener-import]').tap()
    page.wait_for_selector('#dialog', state='hidden')
    assert page.locator('#editor').inner_text() == 'First'
    page.evaluate('window.nextFolder = second')
    page.locator('#editor').fill('Edited before switching')
    page.locator('[data-action=scrivener-menu]').tap()
    page.locator('[data-action=scrivener-import]').tap()
    page.wait_for_selector('#dialog', state='hidden')
    assert page.locator('#editor').inner_text() == 'Second'
    assert page.evaluate("sources.get('Draft/1 Scene.txt') === encode('Edited before switching')")
    assert page.evaluate("second.sources.get('Draft/1 Scene.txt') === encode('Second')")
    context.close()
    print('PASS switching projects before autosave writes pending edits to the correct folder')


def check_large_project(browser, profile, url):
    """Unchanged plain TXT without comments needs no temporary HTML during reload."""
    context = browser.new_context(**profile)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script(ANDROID_BRIDGE)
    page.goto(url)
    page.wait_for_selector('#app[aria-busy="false"]')
    entries = page.evaluate("""async() => {
        const {importScrivener} = await import('/static/scrivener.js');
        const files = Array.from({length:200}, (_, i) => ({
            name:'Draft/' + (i + 1) + ' Story [' + i + '].txt', format:'txt',
            text:i % 20 ? 'Dolina. '.repeat(60) + i : ''
        }));
        const rows = files.map((_, i) => ({
            role:i % 20 ? 'scene' : 'chapter', title:'Title ' + i,
            parent:i % 20 ? String(i - i % 20) : ''
        }));
        const project = importScrivener(files, rows, 'Test');
        for(const file of files) sources.set(file.name, encode(file.text));
        metadata = JSON.stringify({version:1, project});
        const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
        window.temporaryParses = 0;
        Object.defineProperty(Element.prototype, 'innerHTML', {...descriptor, set(html) {
            if (this.nodeName === 'DIV' && !this.isConnected && html.startsWith('<p>Dolina.')) {
                ++temporaryParses;
            }
            descriptor.set.call(this, html);
        }});
        return project.scrivener.entries;
    }""")
    page.locator('[data-action=scrivener-import]').tap()
    page.wait_for_selector('#dialog', state='hidden')
    page.evaluate('window.atramentFlush()')
    parses = page.evaluate('temporaryParses')
    print(f'Opening 190 scenes and 10 chapters: {parses} temporary HTML conversions')
    assert parses == 0, 'Unchanged scenes with no comments should not be parsed into detached HTML'
    assert page.locator('[data-action=node-open]').count() == len(entries) + 1
    page.evaluate('window.treeStart = document.querySelector("[data-action=node-open]")')
    page.evaluate('calls.length=0')
    for index in range(2, 12):
        entry = entries[index]
        button = page.locator(f'[data-action=node-open][data-id="{entry["nodeId"]}"]')
        # Activate from the keyboard too. Replacing the list destroys focus and scroll state.
        if index == 2:
            button.focus()
            button.press('Enter')
        else:
            button.tap()
        page.wait_for_function('t => document.querySelector("#document-title").textContent === t',
                               arg=f'Title {index}')
        if index == 2:
            assert button.evaluate('el => document.activeElement === el'), 'Sidebar lost keyboard focus'
        tree = page.locator('.tree-row.active [data-action=node-open][aria-current=page]')
        files = page.locator('.file-row.active [data-action=file-open][aria-current=page]')
        assert tree.count() == 1 and tree.get_attribute('data-id') == entry['nodeId']
        assert files.count() == 1 and files.get_attribute('data-id') == entry['fileId']
        assert page.locator('#editor').inner_text().endswith(f' {index}')
    page.evaluate('window.atramentFlush()')
    assert page.evaluate('treeStart.isConnected'), 'Scene changes must not rebuild the sidebar'
    assert page.evaluate('temporaryParses') == 0
    assert page.evaluate("calls.filter(c => c.method === 'scrivenerRead').map(c => c.names)") == [
        [e['name']] for e in entries[2:12]
    ]
    assert not errors, errors
    context.close()
    print('PASS ten scene switches preserve focus, active tree/file rows and selective source reads')


def check_keyboard_layout(page, entries):
    """Reproduce the 600 x 541 dp WebView left after Android shows its keyboard."""
    page.locator('#editor').tap()
    page.set_viewport_size({'width': 600, 'height': 541})
    page.wait_for_function('()=>innerWidth === 600 && innerHeight === 541')
    geometry = page.evaluate("""ids => {
        const nav = document.querySelector('#sidebar-content').getBoundingClientRect();
        const area = document.querySelector('#document-scroll').getBoundingClientRect();
        const editor = document.querySelector('#editor'), text = editor.getBoundingClientRect();
        const height = Math.min(area.bottom, text.bottom) - Math.max(area.top, text.top);
        const scenes = ids.map(id => {
            const button = document.querySelector('[data-action=node-open][data-id="' + id + '"]');
            const box = button.getBoundingClientRect();
            const hit = document.elementFromPoint(box.x + box.width/2, box.y + box.height/2);
            return box.top >= nav.top && box.bottom <= nav.bottom && button.contains(hit);
        });
        return {scenes, tree: Math.round(nav.height), visibleText: Math.round(height),
                lines: Math.floor(height / parseFloat(getComputedStyle(editor).lineHeight))};
    }""", [entry['nodeId'] for entry in entries[2:4]])
    print(f'Keyboard viewport: {geometry}')
    assert all(geometry['scenes']), 'Active and adjacent scenes should be tappable without hiding the keyboard'
    assert geometry['lines'] >= 6, 'The keyboard must leave room for writing'


def check_tablet(browser, profile, url):
    context = browser.new_context(**profile)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script(ANDROID_BRIDGE)
    page.goto(url)
    page.wait_for_selector('#app[aria-busy="false"]')
    assert page.locator('html').get_attribute('data-runtime') == 'android'
    page.evaluate("""() => {
        sources.set('Draft/1 Akt [1].txt', '');
        sources.set('Draft/2 Rozdział [2].txt', '');
        for(let i=3; i<=200; ++i) sources.set('Draft/' + i + ' Scena [' + i + '].txt', encode('Scena ' + i));
    }""")
    page.locator('[data-action=scrivener-import]').tap()
    page.wait_for_selector('.scrivener-role')
    # Count DOM lookups during the gesture instead of asserting machine-dependent timings.
    page.evaluate("""() => {
        const query = Element.prototype.querySelector;
        window.roleReads=0;
        Element.prototype.querySelector=function(selector) {
            if(selector === '.scrivener-role') ++roleReads;
            return query.call(this,selector);
        };
        window.stopCounting = () => { Element.prototype.querySelector=query; return roleReads; };
    }""")
    page.locator('#scrivener-suggest').tap()
    reads = page.evaluate('stopCounting()')
    parents = page.locator('.scrivener-parent')
    assert parents.nth(1).input_value() == '0'
    assert parents.nth(2).input_value() == '1'
    dimensions = page.locator('.scrivener-table').evaluate("""table => ({
        width: table.clientWidth, content: table.scrollWidth,
        right: table.getBoundingClientRect().right,
        parent: table.querySelector('.scrivener-parent').getBoundingClientRect().right
    })""")
    artifacts = Path(__file__).resolve().parents[1] / '.test-artifacts'
    artifacts.mkdir(exist_ok=True)
    page.screenshot(path=artifacts / 'tablet-mapping.png')
    print(f'Mapping 200 files: {dimensions}, role reads: {reads}')
    assert dimensions['content'] <= dimensions['width'] + 1 and dimensions['parent'] <= dimensions['right'], dimensions
    assert reads < 10 * page.locator('.scrivener-role').count(), 'Suggestions must not query every other row per file'
    parents.nth(3).select_option('0')
    page.locator('.scrivener-title').nth(1).fill('Mój rozdział')
    page.locator('#dialog button[type=submit]').tap()
    page.wait_for_selector('#dialog', state='hidden')
    page.evaluate('window.atramentFlush()')
    project = page.evaluate('JSON.parse(metadata).project')
    entries = project['scrivener']['entries']
    nodes = {node['id']:node for node in project['nodes']}
    assert nodes[entries[2]['nodeId']]['parent'] == entries[1]['nodeId']
    assert nodes[entries[3]['nodeId']]['parent'] == entries[0]['nodeId']
    assert nodes[entries[1]['nodeId']]['title'] == 'Mój rozdział'
    check_keyboard_layout(page, entries)

    def open_scene(index):
        page.locator(f'[data-action=node-open][data-id="{entries[index]["nodeId"]}"]').tap()
        page.wait_for_function('text => document.querySelector("#editor").innerText === text', arg=f'Scena {index+1}')

    page.evaluate('calls.length=0')
    open_scene(3)
    assert page.evaluate("""() => {
        const editor = document.querySelector('#editor'), selection = getSelection();
        return document.activeElement === editor && editor.contains(selection.anchorNode)
            && selection.isCollapsed && selection.anchorOffset === 0;
    }"""), 'Switching by touch while typing must keep the caret in the new scene'
    page.set_viewport_size(profile['viewport'])
    page.evaluate('window.atramentFlush()')
    writes = page.evaluate("""calls.filter(call => call.method === 'scrivenerMetadata' ||
        (call.method === 'putState' && call.key === 'project')).map(call => call.method)""")
    assert page.evaluate("calls.filter(c => c.method === 'scrivenerRead').map(c => c.names)") == [[entries[3]['name']]]
    assert not page.evaluate("calls.some(c => c.method === 'scrivenerWrite')")
    page.evaluate('calls.length=0')
    page.evaluate('window.atramentFlush()')
    duplicates = page.evaluate("""calls.filter(call => call.method === 'scrivenerMetadata' ||
        (call.method === 'putState' && call.key === 'project')).map(call => call.method)""")
    print(f'Project writes on switch and pause: {writes}; repeated pause: {duplicates}')
    assert writes.count('putState') <= 1 and writes.count('scrivenerMetadata') <= 1, writes
    assert not duplicates, duplicates
    page.evaluate('persistAndroid()')
    page.reload()
    page.wait_for_selector('#app[aria-busy="false"]')
    assert page.locator('#editor').inner_text() == 'Scena 4'
    assert page.locator('#editor').is_editable()
    open_scene(2)
    page.locator('#editor').fill('Późna noc')
    open_scene(3)
    page.evaluate('window.atramentFlush()')
    assert page.evaluate("sources.get('Draft/3 Scena [3].txt') === encode('Późna noc')")
    assert page.evaluate("sources.get('Draft/4 Scena [4].txt') === encode('Scena 4')")
    page.evaluate('persistAndroid()')
    page.reload()
    page.wait_for_selector('#app[aria-busy="false"]')
    assert page.locator('#editor').inner_text() == 'Scena 4'
    page.locator(f'[data-action=node-open][data-id="{entries[2]["nodeId"]}"]').tap()
    assert page.locator('#editor').inner_text() == 'Późna noc'
    assert not errors, errors
    print('PASS tablet mapping, user-defined hierarchy, selective TXT save after switching scenes')
    context.close()


if __name__ == '__main__':
    class QuietHandler(AppHandler):
        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(('127.0.0.1', 0), QuietHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with sync_playwright() as p:
            browser = launch(p)
            url = f'http://localhost:{server.server_port}'
            check_worker_failure(browser, p.devices['Nexus 7'], url)
            check_folder_switch(browser, p.devices['Nexus 7'], url)
            check_tablet(browser, p.devices['Nexus 7'], url)
            check_large_project(browser, p.devices['Nexus 7'], url)
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join()
