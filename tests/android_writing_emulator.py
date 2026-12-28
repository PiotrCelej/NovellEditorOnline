"""Daily goals and Enter on the isolated 1200x1920, 320 dpi Android 15 AVD.

Use the English AOSP LatinIME keyboard. UI Automator cannot inspect its keys
or the WebView's native SELECT popup, so those taps use the AVD's coordinates.
"""
import argparse
import json
import re
import time
from pathlib import Path

from android_emulator_checks import (
    APK, APP, adb, bounds, choose_folder, create_project, find, labels, open_folder,
    require_test_emulator, setup, shell, snapshot, tap, wait_for,
)


TXT = 'Draft/3 Alpha [3].txt'
RTF = 'Draft/5 Gamma [5].rtf'
GROUP = 'Draft/1 Act [1].txt'
CHAPTER = 'Draft/2 Chapter [2].txt'
EMPTY = 'Your story begins here…'
IME_TEXT = 'A dog\nLine. Dog.'


def source(folder, name):
    # exec-out passes arguments literally and preserves every trailing LF.
    return adb('exec-out', 'cat', f'/sdcard/{folder}/{name}')


def stats(nodes, daily, goal):
    label = next(text for text, _ in labels(nodes) if text.startswith('Net words today'))
    print(label, flush=True)
    expected = [daily, goal, 5 + daily] if goal else [daily, 5 + daily]
    assert [int(number) for number in re.findall(r'-?\d+', label)] == expected, (label, expected)
    return label


def check_history(folder, goal, daily):
    project = json.loads(source(folder, 'Notes/atrament.json'))['project']
    history = project['writingStats']
    print(folder, history, flush=True)
    assert history['goal'] == goal and list(history['days'].values()) == [daily], history
    return project


def set_goal(nodes, goal):
    tap(nodes, stats(nodes, 0, None))
    dialog = wait_for('Daily writing goal')
    field = next(node for node in dialog if node['class'].endswith('.EditText'))
    tap(dialog, field['text'])
    shell('input', 'text', goal)
    tap(wait_for('Save'), 'Save')
    nodes = wait_for('First text')
    stats(nodes, 0, goal)
    return nodes


def focus(nodes, text):
    if find(nodes, text)['focused'] != 'true':
        tap(nodes, text)
        nodes = wait_for('Project materials')
    assert bounds(find(nodes, 'Story elements'))[3] < 1300, 'Keyboard is hidden'
    shell('input', 'keycombination', 'KEYCODE_CTRL_LEFT', 'KEYCODE_MOVE_END')


def restart():
    shell('am', 'force-stop', APP)
    shell('am', 'start', '-W', '-n', APP + '/.MainActivity')
    return wait_for('Project materials')


def editor_text(nodes):
    return next(node['text'] for node in nodes
                if node['class'].endswith('.EditText') and bounds(node)[0] > 520)


def check_file(folder, name, text):
    if name == RTF:
        body = text.replace('Ż', r'\u379?').replace('\n', '\\par\n')
        expected = (r'{\rtf1\ansi\ansicpg1252\uc1\fromtext ' + body + '}').encode('ascii')
    else:
        expected = text.encode('utf-8')
    deadline = time.monotonic() + 8
    while True:
        actual = source(folder, name)
        if actual == expected or time.monotonic() >= deadline:
            break
        time.sleep(0.25)
    print(name, actual, flush=True)
    assert actual == expected, (actual, expected)


def enter_lines(folder, name, initial):
    text = initial
    for count, following in [(1, 'Line.'), (2, 'Next.')]:
        for _ in range(count):
            shell('input', 'keyevent', 'KEYCODE_ENTER')
        text += '\n' * count
        check_file(folder, name, text)
        shell('input', 'text', following)
        text += following
        check_file(folder, name, text)
    return text


def check_first(nodes, folder):
    nodes = set_goal(nodes, 500)
    focus(nodes, 'First text')
    shell('input', 'text', '%sone%stwo.')
    stats(wait_for('First text one two.'), 2, 500)
    alpha = enter_lines(folder, TXT, 'First text one two.')
    nodes = wait_for('Project materials')
    stats(nodes, 4, 500)
    snapshot('writing-txt')
    tap(nodes, 'Chapter')
    focus(wait_for(EMPTY), EMPTY)
    shell('input', 'text', 'chapter%stext.')
    nodes = wait_for('chapter text.')
    check_file(folder, CHAPTER, 'chapter text.')
    stats(nodes, 6, 500)
    tap(nodes, 'Gamma')
    focus(wait_for('Żuraw'), 'Żuraw')
    gamma = enter_lines(folder, RTF, 'Żuraw')
    stats(wait_for('Project materials'), 8, 500)
    check_history(folder, 500, 8)
    snapshot('writing-rtf')
    nodes = restart()
    stats(nodes, 8, 500)
    print('RTF after restart', repr(editor_text(nodes)), flush=True)
    focus(nodes, editor_text(nodes))
    shell('input', 'text', '!')
    check_file(folder, RTF, gamma + '!')
    tap(wait_for('Project materials'), 'Alpha')
    nodes = wait_for('Project materials')
    print('TXT after restart', repr(editor_text(nodes)), flush=True)
    focus(nodes, editor_text(nodes))
    shell('input', 'text', '!')
    check_file(folder, TXT, alpha + '!')
    nodes = wait_for('Project materials')
    stats(nodes, 8, 500)
    return nodes, alpha + '!'


def check_second(nodes, folder):
    choose_folder(nodes, folder)
    tap(wait_for('Suggest file types'), 'Suggest file types')
    tap(wait_for('Create new project'), 'Type of ' + GROUP)
    # Group is the third visible option below the popup's top edge.
    time.sleep(0.5)
    shell('input', 'tap', 221, 1180)
    tap(wait_for('Type Group'), 'Create new project')
    nodes = set_goal(wait_for('First text'), 100)
    tap(nodes, 'Act')
    focus(wait_for(EMPTY), EMPTY)
    # Tap A, space, d, o, g, then Enter while LatinIME may still compose "dog".
    for x, y in ((108, 1440), (600, 1745), (322, 1440), (917, 1300), (541, 1440)):
        shell('input', 'tap', x, y)
    wait_for('A dog')
    snapshot('writing-ime')
    shell('input', 'tap', 1113, 1443)
    check_file(folder, GROUP, 'A dog\n')
    shell('input', 'text', 'Line.')
    check_file(folder, GROUP, 'A dog\nLine.')
    stats(wait_for('Project materials'), 3, 100)
    # Commit another composed word with a period on the same IME.
    for x, y in ((600, 1745), (322, 1440), (917, 1300), (541, 1440), (1039, 1740)):
        shell('input', 'tap', x, y)
    check_file(folder, GROUP, IME_TEXT)
    stats(wait_for('Project materials'), 4, 100)
    project = check_history(folder, 100, 4)
    assert project['scrivener']['entries'][0]['role'] == 'folder'
    snapshot('writing-ime-enter')
    nodes = restart()
    print('IME text after restart', repr(editor_text(nodes)), flush=True)
    assert editor_text(nodes) == IME_TEXT
    stats(nodes, 4, 100)
    return nodes


def check_writing(apk):
    require_test_emulator()
    assert shell('wm', 'size').endswith('1200x1920')
    assert shell('wm', 'density').endswith('320')
    assert shell('settings', 'get', 'secure', 'default_input_method') == 'com.android.inputmethod.latin/.LatinIME'
    nodes = setup(apk)
    first = create_project()
    nodes, alpha = check_first(open_folder(nodes, first), first)
    second = create_project()
    nodes = check_second(nodes, second)
    choose_folder(nodes, first)
    nodes = wait_for('Project materials')
    stats(nodes, 8, 500)
    check_history(first, 500, 8)
    check_history(second, 100, 4)
    check_file(first, TXT, alpha)
    check_file(second, GROUP, IME_TEXT)
    print('PASS native goals, TXT/RTF, KEYCODE_ENTER, LatinIME, project switching and restart')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apk', nargs='?', type=Path, default=APK)
    try:
        check_writing(parser.parse_args().apk)
    except AssertionError:
        snapshot('writing-failure')
        raise
