"""Foreground refresh and races in Android Chromium with an in-memory SAF bridge."""
import threading
from contextlib import contextmanager
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from android_tablet_checks import ANDROID_BRIDGE, AppHandler, launch


TXT = 'Draft/1 Alpha.txt'
RTF = 'Draft/2 Gamma.rtf'
OTHER = 'Notes/3 Note.txt'
BRIDGE = ANDROID_BRIDGE + r"""
// Hold the next read reply or write request without changing the app's code.
const send = AtramentAndroid.postMessage;
AtramentAndroid.postMessage = message => {
    const {id, method, payload} = JSON.parse(message);
    if (method === window.hold) {
        window.hold = null;
        if (method === 'scrivenerRead') {
            const result = structuredClone(respond(method, payload));
            window.releaseRead = () => __atramentNativeReply(id, {ok:true, result});
            window.rejectRead = () => __atramentNativeReply(id, {ok:false, error:'Synthetic SAF failure'});
        } else {
            window.releaseWrite = () => send(message);
        }
    } else send(message);
};
// Leave typed text pending until the test requests the normal pause flush.
const timer = window.setTimeout.bind(window);
window.setTimeout = (fn, delay, ...args) => timer(fn, delay === 800 ? 60000 : delay, ...args);
window.setHidden = hidden => {
    Object.defineProperty(document, 'hidden', {configurable:true, value:hidden});
    Object.defineProperty(document, 'visibilityState', {configurable:true, value:hidden ? 'hidden' : 'visible'});
    document.dispatchEvent(new Event('visibilitychange'));
};
"""


@contextmanager
def fixture(browser, profile, url):
    context = browser.new_context(**profile)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script(BRIDGE)
    try:
        page.goto(url)
        page.wait_for_selector('#app[aria-busy="false"]')
        page.evaluate(r"""async ([txt, rtf, note]) => {
            const {importScrivener} = await import('/static/scrivener.js');
            const files = [{name:txt, format:'txt', text:'Alpha'},
                           {name:rtf, format:'rtf', text:'Gamma'},
                           {name:note, format:'txt', text:'Outside'}];
            const project = importScrivener(files, files.map((file, i) => ({
                title:file.text, role:i < 2 ? 'scene' : 'note', parent:''
            })), 'Return to writing');
            metadata = JSON.stringify({version:1, project});
            sources.set(txt, encode('Alpha'));
            sources.set(rtf, encode('{\\rtf1\\ansi Gamma}'));
            sources.set(note, encode('Outside'));
        }""", [TXT, RTF, OTHER])
        page.locator('[data-action=scrivener-import]').tap()
        page.wait_for_selector('#dialog', state='hidden')
        page.evaluate('atramentFlush()')
        assert page.locator('#editor').inner_text() == 'Alpha'
        page.evaluate('calls.length = 0')
        yield page
        assert not errors, errors
    finally:
        context.close()


def replace(page, name, text):
    page.evaluate('([name, text]) => sources.set(name, encode(text))', [name, text])


def reads(page):
    return page.evaluate("calls.filter(c => c.method === 'scrivenerRead').map(c => c.names)")


def wait_text(page, text):
    page.wait_for_function('t => document.querySelector("#editor").innerText === t', arg=text, timeout=4000)


def open_rtf(page):
    node = page.evaluate('JSON.parse(metadata).project.scrivener.entries[1].nodeId')
    page.locator(f'[data-action=node-open][data-id="{node}"]').tap()
    wait_text(page, 'Gamma')
    page.wait_for_function("() => calls.some(c => c.method === 'scrivenerRead')")
    page.evaluate('atramentFlush()')
    page.evaluate('calls.length = 0')


def check_signals(page):
    editor = page.locator('#editor')
    replace(page, TXT, 'Focused Alpha')
    page.evaluate("window.dispatchEvent(new Event('focus'))")
    wait_text(page, 'Focused Alpha')
    assert reads(page) == [[TXT]], reads(page)
    page.evaluate('setHidden(true)')
    replace(page, TXT, 'Visible Alpha')
    assert editor.inner_text() == 'Focused Alpha'
    page.evaluate('setHidden(false)')
    wait_text(page, 'Visible Alpha')
    page.evaluate('calls.length = 0')
    replace(page, TXT, 'Resumed Alpha')
    page.evaluate('atramentResume()')
    wait_text(page, 'Resumed Alpha')
    assert reads(page) == [[TXT]], reads(page)
    assert page.locator('#writing-daily').inner_text() == '0/N'

    editor.tap()
    page.keyboard.press('Control+End')
    page.evaluate('window.caret = getSelection().anchorNode')
    page.evaluate("""async() => {
        calls.length = 0;
        setHidden(true);
        setHidden(false);
        window.dispatchEvent(new Event('focus'));
        await atramentResume();
    }""")
    assert reads(page) == [[TXT]], reads(page)
    assert page.evaluate('caret.isConnected && caret === getSelection().anchorNode')
    assert not page.evaluate("calls.some(c => c.method === 'scrivenerWrite')")
    print('PASS focus, visibilitychange, native resume, coalescing, selective reads and unchanged caret')


def check_rtf(page):
    open_rtf(page)
    replace(page, RTF, r'{\rtf1\ansi\uc1 \u379?uraw}')
    page.evaluate('atramentResume()')
    wait_text(page, 'Żuraw')
    assert reads(page) == [[RTF]], reads(page)
    page.evaluate('window.originalLine = document.querySelector("#editor").firstChild')
    for readonly in (True, False):
        extra = r'{\footnote External}' if readonly else ''
        replace(page, RTF, r'{\rtf1\ansi\uc1 \u379?uraw' + extra + '}')
        page.evaluate('atramentResume()')
        assert page.locator('#editor').inner_text() == 'Żuraw'
        assert page.locator('#editor').is_editable() == (not readonly)
        assert page.locator('#paste-button').is_disabled() == readonly
        assert page.evaluate('originalLine.isConnected'), 'Unchanged RTF text was replaced'
    page.locator('#editor').tap()
    page.keyboard.press('Control+End')
    page.keyboard.insert_text(' dalej')
    page.evaluate('atramentFlush()')
    assert page.evaluate("name => atob(sources.get(name))", RTF).endswith(r'\u379?uraw dalej}')
    print('PASS RTF text, permissions with unchanged text and subsequent editing')


def check_manuscript(page):
    page.locator('#edit-manuscript').tap()
    page.wait_for_selector('.manuscript-file')
    page.wait_for_function("() => calls.some(c => c.method === 'scrivenerRead')")
    page.evaluate('calls.length = 0')
    replace(page, TXT, 'Revised Alpha')
    replace(page, RTF, r'{\rtf1\ansi Revised Gamma{\footnote External}}')
    page.evaluate('atramentResume()')
    sections = page.locator('#editor .manuscript-file')
    assert sections.all_inner_texts() == ['Revised Alpha', 'Revised Gamma']
    assert sections.first.is_editable() and not sections.last.is_editable()
    assert reads(page) == [[TXT, RTF]], reads(page)
    assert page.locator('#writing-daily').inner_text() == '0/N'
    print('PASS foreground manuscript refresh includes all open sections and excludes notes')


def check_pending_edit(page):
    page.locator('#editor').fill('Unsaved local text')
    replace(page, TXT, 'Concurrent external edit')
    page.evaluate('atramentResume()')
    assert page.locator('#editor').inner_text() == 'Unsaved local text'
    assert page.evaluate('name => atob(sources.get(name))', TXT) == 'Concurrent external edit'
    assert not page.evaluate("calls.some(c => c.method === 'scrivenerWrite')")
    print('PASS pending local edits and external files remain intact')


def hold_read(page):
    replace(page, TXT, 'External snapshot')
    page.evaluate("""() => {
        window.hold = 'scrivenerRead';
        window.resuming = atramentResume();
    }""")
    page.wait_for_function('() => !!window.releaseRead', timeout=4000)


def check_inflight_read(page):
    hold_read(page)
    page.locator('#editor').fill('Typed during read')
    page.evaluate('() => { releaseRead(); return resuming; }')
    assert page.locator('#editor').inner_text() == 'Typed during read'
    assert page.evaluate('name => atob(sources.get(name))', TXT) == 'External snapshot'
    print('PASS a late SAF read cannot overwrite text typed after resuming')


def composition(page, event):
    page.locator('#editor').evaluate(
        '(editor, name) => editor.dispatchEvent(new CompositionEvent(name, {bubbles:true}))', event)


def check_composition(page):
    page.locator('#editor').tap()
    composition(page, 'compositionstart')
    replace(page, TXT, 'External Alpha')
    page.evaluate('atramentResume()')
    assert page.locator('#editor').inner_text() == 'Alpha'
    composition(page, 'compositionend')
    wait_text(page, 'External Alpha')
    print('PASS the foreground refresh resumes after an unfinished IME composition')


def check_late_composition(page, *, read_error=False):
    hold_read(page)
    page.locator('#editor').tap()
    page.keyboard.press('Control+End')
    composition(page, 'compositionstart')
    page.keyboard.insert_text(' local')
    page.evaluate('failed => { (failed ? rejectRead : releaseRead)(); return resuming; }', read_error)
    assert page.locator('#editor').inner_text() == 'Alpha local'
    composition(page, 'compositionend')
    page.evaluate('atramentResume()')
    assert page.locator('#editor').inner_text() == 'Alpha local'
    print('PASS the current IME composition survives a delayed', 'SAF failure' if read_error else 'SAF read')


def check_failed_read(page):
    check_late_composition(page, read_error=True)


def check_second_resume(page):
    hold_read(page)
    page.evaluate('atramentSuspend()')
    replace(page, TXT, 'Latest snapshot')
    page.evaluate("""() => {
        window.hold = 'scrivenerRead';
        window.secondResume = atramentResume();
        const releaseOld = releaseRead;
        window.releaseRead = null;
        releaseOld();
    }""")
    page.wait_for_function('() => !!window.releaseRead', timeout=4000)
    intermediate = page.locator('#editor').inner_text()
    page.evaluate('() => { releaseRead(); return Promise.all([resuming, secondResume]); }')
    assert page.locator('#editor').inner_text() == 'Latest snapshot'
    assert intermediate != 'External snapshot', 'The previous resume briefly displayed an obsolete version'
    print('PASS returning twice while SAF is busy skips the outdated first response')


def check_pending_flush(page):
    page.locator('#editor').fill('Saved on pause')
    page.evaluate("""() => {
        window.hold = 'scrivenerWrite';
        window.pausing = atramentFlush();
    }""")
    page.wait_for_function('() => !!window.releaseWrite', timeout=4000)
    page.evaluate('() => { window.resuming = atramentResume(); }')
    # Give the short focus/visibility debounce time to expire during the write.
    page.evaluate('() => new Promise(resolve => setTimeout(resolve, 150))')
    assert not reads(page), 'A read started before the pause save finished'
    page.evaluate('() => { releaseWrite(); return Promise.all([pausing, resuming]); }')
    assert page.locator('#editor').inner_text() == 'Saved on pause'
    assert page.evaluate('name => atob(sources.get(name))', TXT) == 'Saved on pause'
    assert reads(page) == [[TXT]], reads(page)
    print('PASS resume waits for the pause save and refreshes the active source')


if __name__ == '__main__':
    class QuietHandler(AppHandler):
        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(('127.0.0.1', 0), QuietHandler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with sync_playwright() as pw:
                browser = launch(pw)
                for check in (check_signals, check_rtf, check_manuscript, check_pending_edit,
                              check_inflight_read, check_pending_flush, check_composition,
                              check_late_composition, check_failed_read, check_second_resume):
                    with fixture(browser, pw.devices['Nexus 7'], f'http://localhost:{server.server_port}') as page:
                        check(page)
                browser.close()
        finally:
            server.shutdown()
            thread.join()
