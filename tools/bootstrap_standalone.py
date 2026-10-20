"""Fetch verified upstream runtimes/build tools into the workspace only."""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / '.build-tools'


def fetch(url, target, checksum=None):
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists() and (not checksum or hashlib.sha256(target.read_bytes()).hexdigest() == checksum):
        return target
    print('Downloading ' + target.name, flush=True)
    request = urllib.request.Request(url, headers={'User-Agent': 'Atrament-build/1.0'})
    with urllib.request.urlopen(request, timeout=120) as response, target.with_suffix('.part').open('wb') as output:
        while chunk := response.read(1024 * 1024):
            output.write(chunk)
    partial = target.with_suffix('.part')
    if checksum and hashlib.sha256(partial.read_bytes()).hexdigest() != checksum:
        raise RuntimeError('Checksum mismatch: ' + target.name)
    partial.replace(target)
    print('Downloaded ' + target.name, flush=True)
    return target


def read_url(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'Atrament-build/1.0'})
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.read()


def main():
    TOOLS.mkdir(exist_ok=True)
    release = json.loads(read_url('https://api.github.com/repos/electron/electron/releases/latest'))
    version = release['tag_name'].lstrip('v')
    base = 'https://github.com/electron/electron/releases/download/v' + version + '/'
    sums = read_url(base + 'SHASUMS256.txt').decode()
    checksums = {line.split()[1].lstrip('*'): line.split()[0] for line in sums.splitlines() if line.strip()}
    java = json.loads(read_url('https://api.adoptium.net/v3/assets/latest/21/hotspot?architecture=x64&image_type=jdk&os=windows&vendor=eclipse'))[0]['binary']['package']
    gradle = 'https://services.gradle.org/distributions/gradle-8.14.3-bin.zip'
    downloads = [
        (base + f'electron-v{version}-win32-x64.zip', TOOLS / 'electron-windows.zip', checksums[f'electron-v{version}-win32-x64.zip']),
        (base + f'electron-v{version}-linux-x64.zip', TOOLS / 'electron-linux.zip', checksums[f'electron-v{version}-linux-x64.zip']),
        (java['link'], TOOLS / 'jdk.zip', java['checksum']),
        (gradle, TOOLS / 'gradle.zip', read_url(gradle + '.sha256').decode().strip()),
        ('https://dl.google.com/android/repository/commandlinetools-win-13114758_latest.zip', TOOLS / 'android-commandline.zip', '98b565cb657b012dae6794cefc0f66ae1efb4690c699b78a614b4a6a3505b003'),
    ]
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        futures = [pool.submit(fetch, *args) for args in downloads]
        for future in futures:
            future.result()
    for archive, directory, marker in [
        ('jdk.zip', 'jdk', 'bin/java.exe'), ('gradle.zip', 'gradle-8.14.3', 'bin/gradle.bat'),
        ('android-commandline.zip', 'android-sdk/cmdline-tools/latest', 'bin/sdkmanager.bat'),
    ]:
        target = TOOLS / directory
        if (target / marker).exists():
            continue
        target.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(TOOLS / archive) as bundle:
            prefix = bundle.namelist()[0].split('/')[0] + '/'
            for item in bundle.infolist():
                if item.is_dir() or not item.filename.startswith(prefix):
                    continue
                relative = Path(item.filename[len(prefix):])
                if '..' in relative.parts or relative.is_absolute():
                    raise ValueError('Unsafe upstream ZIP path')
                destination = target / relative
                destination.parent.mkdir(parents=True, exist_ok=True)
                destination.write_bytes(bundle.read(item))
    metadata = {'electron': version, 'gradle': '8.14.3', 'java': 21,
                'downloads': [{'url': url, 'sha256': checksum, 'file': target.name} for url, target, checksum in downloads]}
    (TOOLS / 'versions.json').write_text(json.dumps(metadata, indent=2), encoding='utf-8')
    print('Toolchain ready. Electron ' + version, flush=True)


if __name__ == '__main__':
    main()
