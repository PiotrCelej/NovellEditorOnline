"""Capture the English guide from the signed APK on the isolated test emulator.

Only emulator-5586 / Atrament_Api35 is accepted. All example files are synthetic.
Run with the Android SDK environment described in native/README.md.
"""
import argparse
import json
import re
import subprocess
import sys
import threading
import time
import uuid
import xml.etree.ElementTree as ET
from http.server import ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app import AppHandler
from playwright.sync_api import sync_playwright

ADB = ROOT / '.build-tools/android-sdk/platform-tools/adb.exe'
WORK = ROOT / '.build-work/android-guide'
IMAGES = ROOT / 'docs/android-guide/screenshots'
SERIAL = 'emulator-5586'
APP = 'pl.atrament.editor'


def adb(*args):
    return subprocess.run([str(ADB), '-s', SERIAL, *map(str, args)],
                          check=True, stdout=subprocess.PIPE, timeout=90).stdout


def shell(*args):
    return adb('shell', *args).decode('utf-8').strip()


def nodes():
    raw = adb('exec-out', 'uiautomator', 'dump', '/dev/tty').decode('utf-8')
    return [n.attrib for n in ET.fromstring(raw[:raw.index('</hierarchy>') + 12]).iter('node')]


def inspect():
    rows = [(n.get('text') or n.get('content-desc'), n['bounds']) for n in nodes()
            if n.get('text') or n.get('content-desc')]
    print(json.dumps(rows, ensure_ascii=True, indent=2), flush=True)


def tap(label):
    for attempt in range(3):
        matches = [n for n in nodes() if label.casefold() in
                   (n.get('text', '').casefold(), n.get('content-desc', '').casefold())]
        for node in matches:
            left, top, right, bottom = map(int, re.findall(r'\d+', node['bounds']))
            if right > left and bottom > top:
                shell('input', 'tap', (left + right) // 2, (top + bottom) // 2)
                time.sleep(.6)
                return
        time.sleep(.6)
    raise ValueError('No visible element: ' + label)


def capture(name):
    if not re.fullmatch(r'[a-z0-9-]+', name):
        raise ValueError('Use a lowercase screenshot name')
    IMAGES.mkdir(parents=True, exist_ok=True)
    time.sleep(2)
    path = IMAGES / (name + '.png')
    path.write_bytes(adb('exec-out', 'screencap', '-p'))
    print('Saved ' + str(path.relative_to(ROOT)), flush=True)


def prepare():
    WORK.mkdir(parents=True, exist_ok=True)
    folder_name = '00AtramentGuide' + uuid.uuid4().hex[:6]
    folder = WORK / folder_name
    (folder / 'Draft').mkdir(parents=True)
    (folder / 'Notes').mkdir()
    letter = (
        'Eleanor Vale reached Old Harbour just before the rain. The town clock had stopped '
        'at seven, and every window along the quay reflected the same pale sky.\n\n'
        'In her coat pocket lay a letter addressed in her father\'s handwriting. '
        'He had been missing for twelve years.\n\n'
        'At the end of the pier, a small bookshop still kept its light on. Eleanor '
        'paused beneath the awning and read the last line again: Come before the tide turns.\n\n'
        'She had planned to stay for one night. Now she wondered whether she had ever '
        'really left. Somewhere behind the locked door, a telephone began to ring.\n\n'
        'Eleanor folded the letter carefully. Then she knocked.'
    )
    station = (
        'The last train arrived without a sound. Eleanor watched a single passenger '
        'step onto the platform, carrying a blue suitcase.\n\n'
        'He looked at the clock, then at the road to Old Harbour. For a moment she '
        'thought she recognised him.\n\n'
        'The station lights flickered. When they returned, the passenger had gone.'
    )
    specs = [
        ('Draft/01 Act I [1].txt', '', 'part', 'Act I', ''),
        ('Draft/02 Chapter One [2].txt', '', 'chapter', 'Chapter One', '0'),
        ('Draft/03 The letter [3].txt', letter, 'scene', 'The letter', '1'),
        ('Draft/04 At the station [4].rtf', station, 'scene', 'At the station', '1'),
        ('Notes/05 Eleanor Vale [5].txt', 'A book restorer returning to her coastal hometown. '
         'She wants to understand why her father disappeared. She keeps every letter she receives.',
         'character', 'Eleanor Vale', ''),
        ('Notes/06 Old Harbour [6].txt', 'A small coastal town with a working quay, a quiet '
         'railway station and a bookshop that never seems to close.', 'place', 'Old Harbour', ''),
        ('Notes/07 Research plan [7].txt', 'Check the tide timetable.\nVisit the harbour archive.\n'
         'Establish who sent the first letter.\nCollect details about the old railway line.',
         'note', 'Research plan', ''),
        ('Notes/08 Timeline [8].txt', 'Monday: Eleanor arrives.\nTuesday: the archive opens.\n'
         'Wednesday: the last ferry leaves.', 'other', 'Timeline', ''),
    ]
    for name, text, *_ in specs:
        if name.endswith('.rtf'):
            data = ('{\\rtf1\\ansi ' + text.replace('\n', '\\par ') + '}').encode('ascii')
        else:
            data = text.encode('utf-8')
        (folder / name).write_bytes(data)

    class Quiet(AppHandler):
        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(('127.0.0.1', 0), Quiet)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with sync_playwright() as p:
            edge = Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
            browser = p.chromium.launch(headless=True, **({'executable_path': str(edge)} if edge.exists() else {}))
            page = browser.new_page()
            page.goto(f'http://localhost:{server.server_port}')
            project = page.evaluate('''async specs => {
                const {importScrivener} = await import('/static/scrivener.js');
                const {uid, validateProject} = await import('/static/model.js');
                const {setLanguage} = await import('/static/i18n.js');
                setLanguage('en');
                const files = specs.map(([name,text]) => ({name,text,format:name.endsWith('.rtf')?'rtf':'txt'}));
                const rows = specs.map(([, ,role,title,parent]) => ({role,title,parent}));
                const project = importScrivener(files, rows, 'The Harbour Letters');
                project.settings = {language:'en'};
                project.activeFile = project.scrivener.entries[2].fileId;
                project.characters[0].aliases = ['Eleanor'];
                project.characters[0].group = 'main';
                project.places[0].aliases = ['the harbour'];
                project.writingStats.goal = 500;
                const file = project.files[project.activeFile], quote = 'Come before the tide turns.';
                const start = file.text.indexOf(quote), now = new Date().toISOString();
                project.notes = [{id:uid(),fileId:file.id,text:'Foreshadow the tide deadline in the next scene.',
                    anchor:{start,end:start+quote.length,quote,prefix:file.text.slice(Math.max(0,start-40),start),
                        suffix:file.text.slice(start+quote.length,start+quote.length+40),orphaned:false},
                    createdAt:now,updatedAt:now}];
                return validateProject(project);
            }''', specs)
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join()
    (WORK / 'metadata.json').write_text(json.dumps({'version': 1, 'project': project}, ensure_ascii=False), encoding='utf-8')
    (WORK / 'session.json').write_text(json.dumps({'folder': folder_name}), encoding='utf-8')
    adb('push', folder, '/sdcard/')
    print('Created synthetic project /sdcard/' + folder_name, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['prepare', 'activate', 'inspect', 'tap', 'type', 'key',
                                           'swipe', 'capture', 'layout', 'install', 'xy', 'sequence', 'restart'])
    parser.add_argument('value', nargs='*')
    args = parser.parse_args()
    if shell('getprop', 'ro.kernel.qemu') != '1' or adb('emu', 'avd', 'name').decode().splitlines()[0] != 'Atrament_Api35':
        raise RuntimeError('Only the isolated Atrament_Api35 emulator is accepted')
    value = ' '.join(args.value)
    if args.action == 'sequence':
        steps = json.loads((ROOT / value).read_text(encoding='utf-8'))
        for action, *values in steps:
            if action == 'tap':
                tap(values[0])
            elif action == 'xy':
                shell('input', 'tap', *values)
                time.sleep(.8)
            elif action == 'key':
                shell('input', 'keyevent', *values)
                time.sleep(.8)
            elif action == 'type':
                shell('input', 'text', values[0].replace(' ', '%s'))
                time.sleep(.6)
            elif action == 'selectall':
                shell('input', 'keycombination', '113', '29')
            elif action == 'hidekeyboard':
                if 'mInputShown=true' in shell('dumpsys', 'input_method'):
                    shell('input', 'keyevent', 'KEYCODE_BACK')
                    time.sleep(1)
            elif action == 'swipe':
                shell('input', 'swipe', *values)
                time.sleep(.8)
            elif action == 'capture':
                capture(values[0])
            elif action == 'inspect':
                inspect()
            else:
                raise ValueError('Unsupported sequence action ' + action)
    elif args.action == 'prepare':
        prepare()
    elif args.action == 'activate':
        name = json.loads((WORK / 'session.json').read_text())['folder']
        adb('push', WORK / 'metadata.json', '/sdcard/' + name + '/Notes/atrament.json')
        print('Pushed portable example metadata')
    elif args.action == 'install':
        print(adb('install', '-r', ROOT / 'installers/android/Atrament-Android-tablet.apk').decode())
        shell('am', 'start', '-W', '-n', APP + '/.MainActivity')
    elif args.action == 'restart':
        shell('am', 'force-stop', APP)
        shell('am', 'start', '-W', '-n', APP + '/.MainActivity')
        time.sleep(3)
    elif args.action == 'inspect':
        inspect()
    elif args.action == 'tap':
        tap(value)
    elif args.action == 'type':
        shell('input', 'text', value.replace(' ', '%s'))
    elif args.action == 'key':
        shell('input', 'keyevent', value)
    elif args.action == 'swipe':
        shell('input', 'swipe', *args.value)
    elif args.action == 'xy':
        shell('input', 'tap', *args.value)
    elif args.action == 'capture':
        capture(value)
    elif args.action == 'layout':
        rotation = '0' if value == 'portrait' else '1'
        shell('settings', 'put', 'system', 'accelerometer_rotation', '0')
        shell('settings', 'put', 'system', 'user_rotation', rotation)
        time.sleep(2)


if __name__ == '__main__':
    main()
