"""Install and exercise Atrament on an isolated Android 15 emulator at 600 dp.

Requires an English Android image, the bundled SDK and a signed test APK.
Only emulator-5586 is accepted. Test documents use a fresh, unique directory.
"""
import argparse
import json
import re
import subprocess
import tempfile
import time
import uuid
import xml.etree.ElementTree as ET
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
APK = ROOT / 'installers/android/Atrament-Android-tablet.apk'
ADB = ROOT / '.build-tools/android-sdk/platform-tools/adb.exe'
ARTIFACTS = ROOT / '.test-artifacts'
APP = 'pl.atrament.editor'
SERIAL = 'emulator-5586'


def adb(*args):
    return subprocess.run([ADB, '-s', SERIAL, *args], check=True, stdout=subprocess.PIPE, timeout=90).stdout


def shell(*args):
    return adb('shell', *map(str, args)).decode('utf-8').strip()


def snapshot(name):
    (ARTIFACTS / f'android-{name}.png').write_bytes(adb('exec-out', 'screencap', '-p'))


def screen():
    xml = adb('exec-out', 'uiautomator', 'dump', '/dev/tty').decode('utf-8')
    if '</hierarchy>' not in xml:
        return []
    return [node.attrib for node in ET.fromstring(xml[:xml.index('</hierarchy>') + 12]).iter('node')]


def labels(nodes):
    return [(node['text'] or node['content-desc'], node['bounds'])
            for node in nodes if node['text'] or node['content-desc']]


def find(nodes, text):
    return next((node for node in nodes if text.casefold() in
                 (node['text'].casefold(), node['content-desc'].casefold())), None)


def wait_for(*texts):
    deadline = time.monotonic() + 25
    while time.monotonic() < deadline:
        nodes = screen()
        error = next((node['text'] for node in nodes if 'Could not open app storage' in node['text']), None)
        if error:
            raise AssertionError(error)
        if any(find(nodes, text) for text in texts):
            return nodes
    raise AssertionError(f'Could not find {texts} on screen {labels(nodes)}')


def bounds(node):
    return tuple(map(int, re.findall(r'\d+', node['bounds'])))


def tap(nodes, text, *, breadcrumb=False):
    node = find(nodes, text)
    # DocumentsUI marks the breadcrumb's text child disabled. Its parent handles taps.
    assert node and (breadcrumb or node['enabled'] == 'true'), (text, labels(nodes))
    left, top, right, bottom = bounds(node)
    assert left < right and top < bottom, node
    shell('input', 'tap', (left + right) // 2, (top + bottom) // 2)


def require_test_emulator():
    if (shell('getprop', 'ro.kernel.qemu') != '1' or
            adb('emu', 'avd', 'name').decode().splitlines()[0] != 'Atrament_Api35'):
        raise RuntimeError(f'{SERIAL} must be the Atrament_Api35 test emulator')


def setup(apk):
    require_test_emulator()
    ARTIFACTS.mkdir(exist_ok=True)
    if not apk.is_file():
        raise FileNotFoundError(apk)
    print(adb('install', '-r', apk).decode('utf-8'))
    shell('am', 'start', '-W', '-n', APP + '/.MainActivity')
    # Wait until WebView has applied the restored sidebar layout before tapping it.
    return wait_for('Open Scrivener folder…', 'Local Scrivener files')


def create_project():
    name = '00Atrament' + uuid.uuid4().hex[:6]
    with tempfile.TemporaryDirectory() as work:
        folder = Path(work) / name
        (folder / 'Draft').mkdir(parents=True)
        (folder / 'Notes').mkdir()
        (folder / 'Draft/1 Act [1].txt').write_bytes(b'')
        (folder / 'Draft/2 Chapter [2].txt').write_bytes(b'')
        (folder / 'Draft/3 Alpha [3].txt').write_bytes(b'First text')
        (folder / 'Draft/4 Beta [4].txt').write_bytes(b'Second text')
        (folder / 'Draft/5 Gamma [5].rtf').write_bytes(br'{\rtf1\ansi\uc1 \u379?uraw}')
        (folder / 'Notes/6 Info [6].txt').write_bytes(b'Extra information')
        adb('push', folder, '/sdcard/')
    print(f'Test folder /sdcard/{name}', flush=True)
    return name


def choose_folder(nodes, name):
    open_action = 'Open Scrivener folder…'
    if not find(nodes, open_action):
        tap(nodes, 'Scrivener')
        nodes = wait_for(open_action)
    tap(nodes, open_action)
    nodes = wait_for('Use this folder')
    if not find(nodes, name):
        # A previous test run can leave the picker in its own project directory.
        tap(nodes, shell('getprop', 'ro.product.model'), breadcrumb=True)
        nodes = wait_for(name)
    tap(nodes, name)
    nodes = wait_for('Draft')
    assert find(nodes, 'Notes') and find(nodes, name), labels(nodes)
    tap(nodes, 'Use this folder')
    tap(wait_for('Allow'), 'Allow')


def open_folder(nodes, name):
    choose_folder(nodes, name)
    tap(wait_for('Suggest file types'), 'Suggest file types')
    nodes = wait_for('Create new project')
    snapshot('mapping')
    tap(nodes, 'Create new project')
    nodes = wait_for('First text')
    snapshot('editor')
    return nodes


def check_edit(nodes, name):
    full_bottom = bounds(find(nodes, 'Story elements'))[3]
    tap(nodes, 'First text')
    wait_for('Project materials')
    shell('input', 'keyevent', 'KEYCODE_MOVE_END')
    # Finish the word so Android has no in-progress composition when switching.
    shell('input', 'text', 'Edited.')
    keyboard = wait_for('First textEdited.')
    snapshot('keyboard-visible')
    assert bounds(find(keyboard, 'Story elements'))[3] < full_bottom, 'Expected a visible software keyboard'
    tree = bounds(find(keyboard, 'Project materials'))
    for title in ('Alpha', 'Beta'):
        left, top, right, bottom = bounds(find(keyboard, title))
        assert tree[0] <= left < right <= tree[2] and tree[1] <= top < bottom <= tree[3], (title, tree, top, bottom)
    print(f'Tree and next scene while typing: {tree}, {bounds(find(keyboard, "Beta"))}', flush=True)
    # One direct tap, without hiding the keyboard or scrolling the sidebar.
    tap(keyboard, 'Beta')
    second = wait_for('Second text')
    snapshot('keyboard-switched')
    assert bounds(find(second, 'Story elements'))[3] < full_bottom, 'Touch switch hid the keyboard'
    assert find(second, 'Second text')['focused'] == 'true', 'Touch switch lost editor focus'
    folder = f'/sdcard/{name}'
    assert shell('cat', f"'{folder}/Draft/3 Alpha [3].txt'") == 'First textEdited.'
    assert shell('cat', f"'{folder}/Draft/4 Beta [4].txt'") == 'Second text'
    assert shell('cat', f"'{folder}/Notes/6 Info [6].txt'") == 'Extra information'
    project = json.loads(shell('cat', folder + '/Notes/atrament.json'))['project']
    entries = project['scrivener']['entries']
    nodes = {node['id']: node for node in project['nodes']}
    assert [entry['role'] for entry in entries] == ['part', 'chapter', 'scene', 'scene', 'scene', 'note']
    assert nodes[entries[1]['nodeId']]['parent'] == entries[0]['nodeId']
    for scene in entries[2:5]:
        assert nodes[scene['nodeId']]['parent'] == entries[1]['nodeId']
    assert project['activeFile'] == entries[3]['fileId']
    shell('am', 'force-stop', APP)
    shell('am', 'start', '-W', '-n', APP + '/.MainActivity')
    reopened = wait_for('Second text')
    tap(reopened, 'Alpha')
    reopened = wait_for('First textEdited.')
    snapshot('reopened')
    tap(reopened, 'Gamma')
    tap(wait_for('Żuraw'), 'Żuraw')
    wait_for('Project materials')
    shell('input', 'keyevent', 'KEYCODE_MOVE_END')
    shell('input', 'text', 'Edited')
    tap(wait_for('ŻurawEdited'), 'Save')
    time.sleep(1)
    rtf = shell('cat', f"'{folder}/Draft/5 Gamma [5].rtf'")
    assert rtf.startswith(r'{\rtf1') and rtf.endswith(r'\u379?urawEdited}'), rtf
    shell('am', 'force-stop', APP)
    shell('am', 'start', '-W', '-n', APP + '/.MainActivity')
    wait_for('ŻurawEdited')
    snapshot('rtf')
    print('PASS APK, Android folder picker, mapping, IME, TXT, Unicode RTF, metadata, restart', flush=True)


def check_unrelated_note(name):
    """A later large note cannot prevent a targeted save in Draft."""
    require_test_emulator()
    if not re.fullmatch(r'00Atrament[a-f0-9]{6}', name):
        raise ValueError('Expected a new synthetic project directory')
    folder = f'/sdcard/{name}'
    extra = folder + '/Notes/ExternalLarge.txt'
    other = folder + '/Draft/ExternalLarge.txt'
    for path in (extra, other):
        shell('test', '!', '-e', path)
    gamma = wait_for('ŻurawEdited')
    created = []
    try:
        shell('dd', 'if=/dev/zero', 'of=' + extra, 'bs=1048576', 'count=11')
        created.append(extra)
        assert shell('stat', '-c', '%s', extra) == str(11 * 1024 * 1024)
        tap(gamma, 'ŻurawEdited')
        wait_for('Project materials')
        shell('input', 'keyevent', 'KEYCODE_MOVE_END')
        shell('input', 'text', 'Again')
        tap(wait_for('ŻurawEditedAgain'), 'Save')
        gamma = wait_for('ŻurawEditedAgain')
        rtf = shell('cat', f"'{folder}/Draft/5 Gamma [5].rtf'")
        assert rtf.endswith(r'\u379?urawEditedAgain}'), (rtf, [t for t, _ in labels(gamma) if 'file' in t])
        shell('cp', extra, other)
        created.append(other)
        # A fresh external edit proves the selective read did not return just the cached copy.
        with tempfile.TemporaryDirectory() as work:
            changed = Path(work) / '3 Alpha [3].txt'
            changed.write_bytes(b'External Alpha')
            adb('push', changed, folder + '/Draft/')
        tap(gamma, 'Alpha')
        alpha = wait_for('External Alpha')
        if find(alpha, 'External Alpha')['focused'] != 'true':
            tap(alpha, 'External Alpha')
            wait_for('Project materials')
        shell('input', 'keyevent', 'KEYCODE_MOVE_END')
        shell('input', 'text', 'Again')
        tap(wait_for('External AlphaAgain'), 'Save')
        alpha = wait_for('External AlphaAgain')
        assert shell('cat', f"'{folder}/Draft/3 Alpha [3].txt'") == 'External AlphaAgain'
        tap(alpha, 'Scrivener')
        tap(wait_for('Reload from disk'), 'Reload from disk')
        result = screen()
        if find(result, 'Reload from disk'):
            shell('input', 'keyevent', 'BACK')
            result = screen()
        notices = [text.lower() for text, _ in labels(result)]
        assert any('oversized' in message or '10 mb' in message for message in notices), notices
        print('PASS selective Draft reads/writes ignore other oversized files, full scans enforce the limit', flush=True)
    finally:
        for path in created:
            shell('rm', path)


def check_external_changes(name):
    """Keep title and position after a rename. Reject overwriting a newer source."""
    require_test_emulator()
    if not re.fullmatch(r'00Atrament[a-f0-9]{6}', name):
        raise ValueError('Expected a new synthetic project directory')
    folder = f'/sdcard/{name}'
    old = 'Draft/4 Beta [4].txt'
    new = 'Draft/8 Renamed [4].txt'
    metadata = folder + '/Notes/atrament.json'
    original = json.loads(shell('cat', metadata))['project']
    entry = next(e for e in original['scrivener']['entries'] if e['name'] == old)
    node = next(n for n in original['nodes'] if n['id'] == entry['nodeId'])
    shell('am', 'force-stop', APP)
    shell('mv', '-n', f"'{folder}/{old}'", f"'{folder}/{new}'")
    shell('am', 'start', '-W', '-n', APP + '/.MainActivity')
    tap(wait_for('External AlphaAgain'), 'Beta')
    beta = wait_for('Second text')
    restored = json.loads(shell('cat', metadata))['project']
    moved = next(e for e in restored['scrivener']['entries'] if e['name'] == new)
    assert moved['nodeId'] == entry['nodeId'] and moved['fileId'] == entry['fileId']
    assert next(n for n in restored['nodes'] if n['id'] == moved['nodeId']) == node
    with tempfile.TemporaryDirectory() as work:
        changed = Path(work) / '8 Renamed [4].txt'
        changed.write_bytes(b'External Beta')
        adb('push', changed, folder + '/Draft/')
    tap(beta, 'Second text')
    wait_for('Project materials')
    shell('input', 'keyevent', 'KEYCODE_MOVE_END')
    shell('input', 'text', 'Local.')
    tap(wait_for('Second textLocal.'), 'Save')
    conflict = wait_for('Second textLocal.')
    assert any('file changed' in text.lower() for text, _ in labels(conflict)), labels(conflict)
    assert shell('cat', f"'{folder}/{new}'") == 'External Beta'
    tap(conflict, 'Scrivener')
    tap(wait_for('Reload from disk'), 'Reload from disk')
    wait_for('External Beta')
    print('PASS Scrivener ID after rename, external write conflict and manual recovery')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apk', nargs='?', type=Path, default=APK)
    try:
        app_nodes = setup(parser.parse_args().apk)
        project_name = create_project()
        app_nodes = open_folder(app_nodes, project_name)
        check_edit(app_nodes, project_name)
        check_unrelated_note(project_name)
        check_external_changes(project_name)
    except AssertionError:
        snapshot('failure')
        raise
