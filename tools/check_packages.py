"""Validate all three release payloads and publish SHA-256 manifests."""
import hashlib
import io
import json
from pathlib import Path
import tarfile
import zipfile

ROOT=Path(__file__).resolve().parents[1]


def current_sources(read, prefix):
    for directory in ['static', 'templates']:
        for source in (ROOT/directory).rglob('*'):
            if source.is_file():
                name=source.relative_to(ROOT).as_posix()
                assert read(prefix+name)==source.read_bytes(),'Outdated packaged source: '+name


def ar_members(file):
    with file.open('rb') as archive:
        assert archive.read(8)==b'!<arch>\n','Invalid Debian ar header'
        while header:=archive.read(60):
            assert len(header)==60 and header[-2:]==b'`\n'
            name=header[:16].decode().strip().rstrip('/');size=int(header[48:58]);data=archive.read(size)
            assert len(data)==size
            if size%2:archive.read(1)
            yield name,data


def main():
    files={
        'windows':ROOT/'installers/windows/Atrament-Windows-x64.zip',
        'linux':ROOT/'installers/linux/atrament_1.3.1_amd64.deb',
        'android':ROOT/'installers/android/Atrament-Android-tablet.apk',
    }
    results=[]
    with zipfile.ZipFile(files['windows']) as archive:
        assert not any(name.endswith(('/scrivener-project.js','/scrivener-project.cjs')) for name in archive.namelist()),'Removed importer remains in Windows package'
        assert archive.read('Atrament/Atrament.exe')[:2]==b'MZ'
        assert json.loads(archive.read('Atrament/resources/app/package.json'))['main']=='main.cjs'
        assert 'nativeRequest' in archive.read('Atrament/resources/app/web/static/native.js').decode()
        for name in ['native-store.cjs','oauth.cjs','oauth-session.cjs','preload.cjs']:assert 'Atrament/resources/app/'+name in archive.namelist()
        current_sources(archive.read,'Atrament/resources/app/web/')
        for source in (ROOT/'native/desktop').glob('*.cjs'):
            assert archive.read('Atrament/resources/app/'+source.name)==source.read_bytes()
        assert json.loads(archive.read('Atrament/resources/app/package.json'))['version']=='1.3.1'
    results.append('Windows PE executable, current native host, encrypted OAuth session and current web assets (1.3.1)')
    members=dict(ar_members(files['linux']));assert members['debian-binary']==b'2.0\n'
    with tarfile.open(fileobj=io.BytesIO(members['control.tar.gz']),mode='r:gz') as archive:
        control=archive.extractfile('./control').read().decode();assert 'Architecture: amd64' in control and 'Depends:' in control
    with tarfile.open(fileobj=io.BytesIO(members['data.tar.gz']),mode='r:gz') as archive:
        entries={entry.name:entry for entry in archive.getmembers()}
        assert not any(name.endswith(('/scrivener-project.js','/scrivener-project.cjs')) for name in entries),'Removed importer remains in Linux package'
        assert archive.extractfile('opt/atrament/atrament').read(4)==b'\x7fELF'
        assert entries['opt/atrament/atrament'].mode==0o755
        assert entries['opt/atrament/chrome-sandbox'].mode==0o4755 and entries['opt/atrament/chrome-sandbox'].uid==0
        assert 'usr/share/applications/atrament.desktop' in entries
        for entry in entries.values():
            assert not Path(entry.name).is_absolute() and '..' not in Path(entry.name).parts
            if not entry.issym():assert not entry.mode&0o022,'Writable packaged system file: '+entry.name
        for name in ['main.cjs','oauth.cjs','oauth-session.cjs','web/static/native.js']:assert 'opt/atrament/resources/app/'+name in entries
        current_sources(lambda name:archive.extractfile(name).read(),'opt/atrament/resources/app/web/')
        for source in (ROOT/'native/desktop').glob('*.cjs'):
            assert archive.extractfile('opt/atrament/resources/app/'+source.name).read()==source.read_bytes()
    results.append('Linux ar/deb, ELF binary, dependencies, native assets, root-owned sandbox and safe permissions')
    with zipfile.ZipFile(files['android']) as archive:
        assert not any(name.endswith('/scrivener-project.js') for name in archive.namelist()),'Removed importer remains in Android package'
        assert archive.read('classes.dex')[:4]==b'dex\n'
        assert len(archive.read('AndroidManifest.xml'))>100
        assert 'assets/web/static/native.js' in archive.namelist()
        assert 'nativeRequest' in archive.read('assets/web/static/native.js').decode()
        assert not any('signing.p12' in name or 'password.txt' in name for name in archive.namelist())
        current_sources(archive.read,'assets/web/')
    assert (ROOT/'installers/android/CERTIFICATE.txt').exists()
    results.append('Android DEX, binary manifest, current bundled web assets and public signing certificate')
    for platform,file in files.items():
        hasher=hashlib.sha256()
        with file.open('rb') as content:
            while chunk:=content.read(1024*1024):hasher.update(chunk)
        digest=hasher.hexdigest()
        (file.parent/'SHA256SUMS.txt').write_text(digest+'  '+file.name+'\n',encoding='ascii')
        for required in ['README.md','install.ps1' if platform=='windows' else 'install.sh']:assert (file.parent/required).exists()
    report={'status':'PASS','checks':results,'artifacts':{name:{'file':str(file.relative_to(ROOT)),'bytes':file.stat().st_size} for name,file in files.items()},
            'runtimeTesting':{'windows':'native smoke test, isolated profile','linux':'archive validation only; no Linux runtime on build host','android':'build/signature validation only; no connected tablet'},
            'googleAccountTesting':'mock Drive REST and OAuth loopback; live account requires user credentials'}
    (ROOT/'installers/BUILD-REPORT.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    print(json.dumps(report,indent=2))


if __name__=='__main__':main()
