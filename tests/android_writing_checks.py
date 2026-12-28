"""Android touch and keyboard regressions with the real Scrivener codecs and bridge."""
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from android_tablet_checks import ANDROID_BRIDGE, AppHandler, launch


def check_writing(browser, profile, url):
    context = browser.new_context(**profile)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script(ANDROID_BRIDGE)
    page.goto(url)
    page.wait_for_selector('#app[aria-busy="false"]')
    page.evaluate(r"""() => {
        sources.set('Draft/1 Act [1].txt', encode('Opening'));
        sources.set('Draft/2 Chapter [2].txt', encode('Chapter'));
        sources.set('Draft/3 Folder [3].txt', encode('Folder'));
        sources.set('Draft/4 Alpha [4].txt', encode('Alpha'));
        sources.set('Draft/5 Beta [5].rtf', encode(String.raw`{\rtf1\ansi Beta}`));
        sources.set('Draft/6 Blank [6].txt', encode(''));
        sources.set('Draft/7 Empty [7].rtf', encode(''));
        sources.set('Notes/8 Notes [8].txt', encode('Excluded note'));
        sources.set('Notes/9 Rowan [9].txt', encode('Excluded character description'));
        sources.set('Notes/10 Other [10].txt', encode('Excluded reference'));
    }""")

    def choose_folder():
        if not page.locator('#dialog').is_visible():
            page.locator('[data-action=scrivener-menu]').tap()
        page.locator('[data-action=scrivener-import]').tap()

    def submit():
        page.locator('#dialog button[type=submit]').tap()
        page.wait_for_selector('#dialog', state='hidden')

    def goal(value):
        page.locator('#writing-progress').tap()
        page.locator('[name=goal]').fill(str(value))
        submit()

    def progress(label, daily, total):
        actual = (page.locator('#writing-daily').inner_text(), page.locator('#writing-total').inner_text())
        print(f'{label}: {actual}', flush=True)
        if actual != (daily, f'({total})'):
            errors.append(f'{label}: {actual}, expected {daily} ({total})')

    def open_file(index):
        page.locator(f'[data-action=node-open][data-id="{entries[index]["nodeId"]}"]').tap()
        page.locator('#editor').tap()
        page.keyboard.press('Control+End')

    def check_bytes(label, expected, start=3):
        page.evaluate('atramentFlush()')
        texts = page.evaluate(r"""async start => {
            const {decodeFiles} = await import('/static/scrivener.js');
            const files = await decodeFiles([...sources].map(([name, base64]) => ({name, base64})));
            return files.slice(start, start + 2).map(file => file.text);
        }""", start)
        print(f'{label}: {texts!r}', flush=True)
        if texts != expected:
            errors.append(f'{label}: {texts!r}, expected {expected!r}')

    def restart():
        page.evaluate('persistAndroid()')
        page.reload()
        page.wait_for_selector('#app[aria-busy="false"]')

    choose_folder()
    roles = ['part', 'chapter', 'folder', 'scene', 'scene', 'scene', 'scene', 'note', 'character']
    for index, role in enumerate(roles):
        page.locator('.scrivener-role').nth(index).select_option(role)
    page.locator('.scrivener-parent').nth(3).select_option('2')
    submit()
    page.evaluate('atramentFlush()')
    entries = page.evaluate('JSON.parse(metadata).project.scrivener.entries')
    progress('new project', '0/N', 5)
    goal(500)
    progress('new goal', '0/500', 5)
    for i, index in enumerate([3, 1, 2, 0], 1):
        open_file(index)
        page.keyboard.insert_text(' two words')
        progress(entries[index]['role'], f'{2*i}/500', 5 + 2*i)
    page.evaluate("""() => {
        window.inputs = [];
        document.querySelector('#editor').addEventListener('beforeinput', event => {
            if (event.isTrusted && event.inputType === 'insertParagraph') inputs.push(event.inputType);
        }, true);
    }""")
    expected = ['Alpha two words', 'Beta']
    for count in (1, 2):
        for i in range(2):
            open_file(i + 3)
            for _ in range(count):
                page.keyboard.press('Enter')
            expected[i] += '\n' * count
            check_bytes(f'{count} trailing Enter(s) {("TXT", "RTF")[i]}', expected)
            page.keyboard.insert_text('Line')
            expected[i] += 'Line'
        check_bytes(f'{count} Enter(s), TXT and RTF', expected)
    for i in range(2):
        open_file(i + 3)
        page.keyboard.press('Enter')
        page.keyboard.press('Enter')
        expected[i] += '\n\n'
    check_bytes('trailing line breaks after switching files', expected)
    assert page.evaluate('inputs.length') == 10, 'Expected ten native insertParagraph events'
    progress('after both files', '12/500', 17)
    restart()
    check_bytes('trailing line breaks after restart', expected)
    for i in range(2):
        open_file(i + 3)
        page.keyboard.insert_text('!')
        expected[i] += '!'
    check_bytes('after restart and another edit', expected)
    progress('first project restored', '12/500', 17)
    page.evaluate("""() => {
        window.second = {sources: new Map([['Draft/1 Second.txt', encode('Second')]]), metadata:null};
        window.nextFolder = second;
    }""")
    choose_folder()
    page.locator('#scrivener-suggest').tap()
    submit()
    progress('second project', '0/N', 1)
    goal(100)
    page.locator('#editor').tap()
    page.keyboard.press('Control+End')
    page.keyboard.insert_text(' new')
    page.evaluate('atramentFlush()')
    progress('second project edited', '1/100', 2)
    choose_folder()
    page.wait_for_selector('#dialog', state='hidden')
    progress('first project reopened', '12/500', 17)
    check_bytes('after switching projects', expected)

    for index in (5, 6):
        open_file(index)
        assert page.locator('#editor').inner_text() == ''
        page.keyboard.press('Enter')
    check_bytes('first Enter in initially empty files', ['\n', '\n'], start=5)

    # On Android WebView 124 the LatinIME composition can outlive a physical
    # Enter. beforeinput itself is trusted, cancelable and no longer composing.
    for index, text in [(5, 'Second text'), (6, 'Żuraw')]:
        open_file(index)
        page.locator('#editor').fill(text)
    for index in (5, 6):
        open_file(index)
        page.locator('#editor').evaluate("""editor => {
            window.imeEnter = [];
            editor.addEventListener('beforeinput', event => {
                imeEnter.push([event.inputType, event.isTrusted, event.cancelable, event.isComposing]);
            }, {capture:true, once:true});
            editor.dispatchEvent(new CompositionEvent('compositionstart', {bubbles:true}));
        }""")
        page.keyboard.press('Enter')
        page.locator('#editor').evaluate("""editor => {
            editor.dispatchEvent(new CompositionEvent('compositionend', {bubbles:true}));
        }""")
        assert page.evaluate('imeEnter') == [['insertParagraph', True, True, False]]
    check_bytes('hardware Enter before compositionend', ['Second text\n', 'Żuraw\n'], start=5)

    for i in range(2):
        open_file(i + 3)
        page.keyboard.press('Control+a')
        page.keyboard.press('Backspace')
        page.keyboard.press('Enter')
        expected[i] = '\n'
        check_bytes(f'first Enter after clearing {("TXT", "RTF")[i]}', expected)

    for i in range(2):
        open_file(i + 3)
        page.keyboard.press('Control+a')
        page.keyboard.insert_text('Bold')
        page.keyboard.press('Control+a')
        page.locator('#bold-button').tap()
        page.keyboard.press('Control+End')
        assert page.locator('#editor strong, #editor b').first.inner_text() == 'Bold'
        expected[i] = ('**Bold**', 'Bold')[i]
        for count in (1, 2):
            page.keyboard.press('Enter')
            expected[i] += '\n'
            check_bytes(f'{count} Enter(s) after bold {("TXT", "RTF")[i]}', expected)

    for index in (5, 6):
        open_file(index)
        page.keyboard.press('Control+a')
        page.locator('#editor').evaluate(r"""editor => {
            const data = new DataTransfer();
            data.setData('text/plain', 'A <tag>\r\nB\r\n\r\nC\r\n');
            editor.dispatchEvent(new ClipboardEvent('paste', {clipboardData:data, bubbles:true, cancelable:true}));
        }""")
    pasted = 'A <tag>\nB\n\nC\n'
    check_bytes('paste plain text with a final newline', [pasted, pasted], start=5)

    # Older Android WebViews use mark elements instead of the CSS Highlights API.
    page.evaluate("Object.defineProperty(CSS, 'highlights', {value:undefined})")
    open_file(5)
    page.keyboard.press('Control+a')
    page.keyboard.insert_text('Rowan writes')
    assert page.locator('#editor mark[data-mention]').inner_text() == 'Rowan'
    page.keyboard.press('Control+End')
    page.keyboard.press('Enter')
    page.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')
    check_bytes('Enter after fallback highlighting', ['Rowan writes\n', pasted], start=5)
    page.keyboard.insert_text('Line')
    check_bytes('typing after fallback highlighting', ['Rowan writes\nLine', pasted], start=5)
    context.close()
    assert not errors, errors
    print('PASS project-specific net counts, daily goals, TXT line breaks and RTF paragraphs')


if __name__ == '__main__':
    class QuietHandler(AppHandler):
        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(('127.0.0.1', 0), QuietHandler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with sync_playwright() as p:
                browser = launch(p)
                check_writing(browser, p.devices['Nexus 7'], f'http://localhost:{server.server_port}')
                browser.close()
        finally:
            server.shutdown()
            thread.join()
