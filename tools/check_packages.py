"""Validate Windows and Android 2.0 release packages and publish SHA-256 manifests."""
import hashlib
import json
import subprocess
from pathlib import Path
import zipfile
ROOT=Path(__file__).resolve().parents[1]
REMOVED=('drive.js','scrivener-drive.js','project-folder.js','oauth.cjs','oauth-session.cjs','scrivener-project.js','scrivener-project.cjs','scrivener-smoke.cjs')


def current_sources(archive,prefix):
    for folder in ['static','templates']:
        for source in (ROOT/folder).rglob('*'):
            if source.is_file():
                name=source.relative_to(ROOT).as_posix()
                assert archive.read(prefix+name)==source.read_bytes(),'Outdated packaged source: '+name
    assert not any(name.rsplit('/',1)[-1] in REMOVED for name in archive.namelist()),'Removed integration remains in package'


def main():
    files={'windows':ROOT/'installers/windows/Atrament-Windows-x64.zip','android':ROOT/'installers/android/Atrament-Android-tablet.apk'}
    with zipfile.ZipFile(files['windows']) as archive:
        assert archive.read('Atrament/Atrament.exe')[:2]==b'MZ'
        package=json.loads(archive.read('Atrament/resources/app/package.json'))
        assert package['version']=='2.0.0' and package['main']=='main.cjs'
        assert json.loads(archive.read('Atrament/BUILD.json'))['version']=='2.0.0'
        current_sources(archive,'Atrament/resources/app/web/')
        for source in (ROOT/'native/desktop').glob('*.cjs'):
            assert archive.read('Atrament/resources/app/'+source.name)==source.read_bytes(),source.name
    with zipfile.ZipFile(files['android']) as archive:
        dex=archive.read('classes.dex');assert dex[:4]==b'dex\n'
        assert b'com/google/android/gms' not in dex,'Google Play services remain in APK'
        current_sources(archive,'assets/web/')
        assert not any('signing.p12' in name or 'password.txt' in name for name in archive.namelist())
    tools=ROOT/'.build-tools'
    verification=subprocess.check_output([str(tools/'jdk/bin/java.exe'),'-jar',str(tools/'android-sdk/build-tools/35.0.0/lib/apksigner.jar'),'verify','--verbose','--print-certs',str(files['android'])],text=True)
    assert 'Verified using v2 scheme (APK Signature Scheme v2): true' in verification
    assert 'Verified using v3 scheme (APK Signature Scheme v3): true' in verification
    assert 'a83127f0c7908e5364acdeb92d795a6d57356377bf337fd327621ddb207b9873' in verification,'Unexpected signing certificate'
    badging=subprocess.check_output([str(tools/'android-sdk/build-tools/35.0.0/aapt2.exe'),'dump','badging',str(files['android'])],text=True)
    assert "versionCode='8'" in badging and "versionName='2.0.2'" in badging
    assert 'android.permission.INTERNET' not in badging and 'android.permission.ACCESS_NETWORK_STATE' not in badging
    results=[]
    for platform,file in files.items():
        hasher=hashlib.sha256()
        with file.open('rb') as content:
            while chunk:=content.read(1024*1024):hasher.update(chunk)
        digest=hasher.hexdigest()
        (file.parent/'SHA256SUMS.txt').write_text(digest+'  '+file.name+'\n',encoding='ascii')
        results.append({'platform':platform,'file':str(file.relative_to(ROOT)),'bytes':file.stat().st_size,'sha256':digest})
    report={'status':'PASS','version':'2.0.0','androidVersion':'2.0.2','checks':['Windows PE, current native host and matching web assets','Android DEX, version 2.0.2 (8), current web assets, no Google Play services or network permission','APK v2/v3 signature and original local signing certificate','Removed Drive/OAuth and standalone-project modules absent from both packages'],
            'artifacts':results,'runtimeTesting':{'windows':'native smoke with isolated profile and real synthetic source files','browser':'File System Access API, TXT/RTF, mapping, notes, archive, appearance and languages','android':'build, assets, manifest and signature validation; physical SAF picker not tested'}}
    (ROOT/'installers/BUILD-REPORT.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(report,indent=2))


if __name__=='__main__':main()
