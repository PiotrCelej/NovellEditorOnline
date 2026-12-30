"""Verify Android HOME → external SAF edit → resume without reopening a scene.

Run on the isolated English Atrament_Api35 emulator used by android_emulator_checks.
"""
import argparse
import re
import tempfile
import time
from pathlib import Path

from android_emulator_checks import (
    APK, APP, adb, create_project, find, labels, open_folder, require_test_emulator,
    screen, setup, shell, snapshot, tap, wait_for,
)
from android_writing_emulator import RTF, TXT, source


def activity():
    record = re.search(r'ActivityRecord\{(\w+)\s+u\d+\s+' + re.escape(APP) + r'/\.MainActivity',
                       shell('dumpsys', 'activity', 'activities'))
    assert record, 'MainActivity is missing'
    return shell('pidof', APP), record[1]


def replace_while_backgrounded(folder, name, data):
    require_test_emulator()
    assert re.fullmatch(r'00Atrament[a-f0-9]{6}', folder) and name in (TXT, RTF)
    original = activity()
    shell('input', 'keyevent', 'KEYCODE_HOME')
    home = screen()
    assert home and all(node['package'] != APP for node in home), 'Activity did not go into the background'
    with tempfile.TemporaryDirectory() as work:
        path = Path(work) / Path(name).name
        path.write_bytes(data)
        adb('push', path, f'/sdcard/{folder}/Draft/')
    assert source(folder, name) == data
    shell('am', 'start', '-W', '-n', APP + '/.MainActivity')
    assert activity() == original, 'The Android process or Activity was restarted'
    print(f'Resumed {original} after replacing {name}', flush=True)


def check_resume(apk):
    nodes = setup(apk)
    folder = create_project()
    nodes = open_folder(nodes, folder)
    failures = []

    def refresh(case, name, data, text, readonly=False):
        replace_while_backgrounded(folder, name, data)
        deadline = time.monotonic() + 7
        while True:
            nodes = wait_for('Project materials')
            visible = bool(find(nodes, text))
            blocked = any('Read-only' in label for label, _ in labels(nodes))
            paste = find(nodes, 'Paste')
            ready = visible and blocked == readonly and paste and (paste['enabled'] == 'false') == readonly
            if ready or time.monotonic() >= deadline:
                break
        assert source(folder, name) == data, 'Resuming overwrote the external edit'
        print(case, repr(text), 'visible:', visible, 'read-only:', blocked,
              'paste enabled:', paste and paste['enabled'], flush=True)
        snapshot('resume-' + case)
        if not ready:
            failures.append(case)
        return nodes

    nodes = refresh('txt', TXT, b'New Alpha', 'New Alpha')
    tap(nodes, 'Gamma')
    wait_for('Żuraw')
    refresh('rtf-locked', RTF, br'{\rtf1\ansi\uc1 \u379?uraw{\footnote Extra}}', 'Żuraw', True)
    refresh('rtf-unlocked', RTF, br'{\rtf1\ansi\uc1 \u379?uraw}', 'Żuraw')
    nodes = refresh('rtf', RTF, br'{\rtf1\ansi New Gamma}', 'New Gamma')
    assert not failures, f'Stale editor or permissions after HOME: {failures}'
    assert any('Net words today 0.' in label for label, _ in labels(nodes)), labels(nodes)
    tap(nodes, 'New Gamma')
    wait_for('Project materials')
    shell('input', 'keyevent', 'KEYCODE_MOVE_END')
    shell('input', 'text', 'Edited.')
    tap(wait_for('New GammaEdited.'), 'Save')
    wait_for('New GammaEdited.')
    assert source(folder, RTF).endswith(b'New GammaEdited.}')
    assert source(folder, TXT) == b'New Alpha'
    print('PASS same Activity after HOME, TXT/RTF refresh, RTF protection and editing the new version')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apk', nargs='?', type=Path, default=APK)
    try:
        check_resume(parser.parse_args().apk)
    except AssertionError:
        snapshot('resume-failure')
        raise
