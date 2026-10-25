"""Build and sign the tablet APK. Run bootstrap_standalone/setup_android first."""
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import re

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / '.build-tools'
WORK = ROOT / '.build-work'
OUTPUT = ROOT / 'installers/android'


def recover_completed_transforms(log):
    """Windows may keep a completed Gradle transform open during its rename.

    After Gradle exits, copy only its completed, metadata-bearing workspaces.
    Never replace an existing cache entry or change files outside our cache.
    """
    cache=(TOOLS/'gradle-cache/caches').resolve()
    copied=0
    for source,target in re.findall(r'Could not move temporary workspace \(([^\r\n]+)\) to immutable location \(([^\r\n]+)\)',log):
        source,target=Path(source).resolve(),Path(target).resolve()
        if not source.is_relative_to(cache) or not target.is_relative_to(cache):continue
        if source.parent!=target.parent or not re.fullmatch(r'[a-f0-9]{32}',target.name) or not source.name.startswith(target.name+'-'):continue
        if target.exists() or not (source/'metadata.bin').is_file() or not (source/'results.bin').is_file():continue
        shutil.copytree(source,target);copied+=1
    return copied


def main():
    WORK.mkdir(exist_ok=True)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    assets = ROOT / 'native/android/app/src/main/assets/web'
    for name in ['templates', 'static']:
        target=(assets/name).resolve()
        if not target.is_relative_to((ROOT/'native/android/app/src/main/assets').resolve()):
            raise ValueError('Unsafe generated Android assets directory')
        for previous in target.rglob('*'):
            if previous.is_file() and not (ROOT/name/previous.relative_to(target)).is_file():
                if not previous.resolve().is_relative_to(target):raise ValueError('Unsafe generated asset path')
                previous.unlink()
        shutil.copytree(ROOT / name, assets / name, dirs_exist_ok=True)
    environment = os.environ.copy()
    environment['JAVA_HOME'] = str(TOOLS / 'jdk')
    environment['ANDROID_HOME'] = str(TOOLS / 'android-sdk')
    environment['ANDROID_SDK_ROOT'] = environment['ANDROID_HOME']
    android_user_home = TOOLS / 'android-user'
    android_user_home.mkdir(exist_ok=True)
    environment['ANDROID_USER_HOME'] = str(android_user_home)
    environment['GRADLE_USER_HOME'] = str(TOOLS / 'gradle-cache')
    environment['PATH'] = str(TOOLS / 'jdk/bin') + os.pathsep + environment['PATH']
    log = WORK / 'android-build.log'
    print('Building Android release APK; log: ' + str(log), flush=True)
    # Recover a previous interrupted Windows cache publication before retrying.
    if log.exists():recover_completed_transforms(log.read_text(encoding='utf-8',errors='replace'))
    for attempt in range(5):
        with log.open('w', encoding='utf-8') as output:
            result = subprocess.run([str(TOOLS / 'gradle-8.14.3/bin/gradle.bat'), '--no-daemon', '--console=plain', ':app:assembleRelease'], cwd=ROOT / 'native/android', env=environment, stdout=output, stderr=subprocess.STDOUT)
        if not result.returncode:break
        recovered=recover_completed_transforms(log.read_text(encoding='utf-8',errors='replace'))
        if not recovered:break
        print(f'Recovered {recovered} completed Gradle cache entries; retry {attempt+1}.',flush=True)
    if result.returncode:
        print('\n'.join(log.read_text(encoding='utf-8', errors='replace').splitlines()[-70:]), flush=True)
        result.check_returncode()
    keyfile = TOOLS / 'android-signing.p12'
    passwordfile = TOOLS / 'android-signing-password.txt'
    if not passwordfile.exists():
        passwordfile.write_text(secrets.token_urlsafe(32), encoding='utf-8')
    environment['ATRAMENT_KEY_PASSWORD'] = passwordfile.read_text(encoding='utf-8').strip()
    keytool = str(TOOLS / 'jdk/bin/keytool.exe')
    if not keyfile.exists():
        subprocess.run([keytool, '-genkeypair', '-keystore', str(keyfile), '-storetype', 'PKCS12', '-storepass:env', 'ATRAMENT_KEY_PASSWORD', '-keypass:env', 'ATRAMENT_KEY_PASSWORD', '-alias', 'atrament', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000', '-dname', 'CN=Atrament, O=Atrament'], env=environment, check=True)
    unsigned = ROOT / 'native/android/app/build/outputs/apk/release/app-release-unsigned.apk'
    apk = OUTPUT / 'Atrament-Android-tablet.apk'
    subprocess.run([str(TOOLS / 'jdk/bin/java.exe'), '-jar', str(TOOLS / 'android-sdk/build-tools/35.0.0/lib/apksigner.jar'), 'sign', '--ks', str(keyfile), '--ks-key-alias', 'atrament', '--ks-pass', 'env:ATRAMENT_KEY_PASSWORD', '--key-pass', 'env:ATRAMENT_KEY_PASSWORD', '--out', str(apk), str(unsigned)], env=environment, check=True)
    verification = subprocess.check_output([str(TOOLS / 'jdk/bin/java.exe'), '-jar', str(TOOLS / 'android-sdk/build-tools/35.0.0/lib/apksigner.jar'), 'verify', '--verbose', '--print-certs', str(apk)], env=environment, text=True)
    (OUTPUT / 'CERTIFICATE.txt').write_text(verification, encoding='utf-8')
    print(verification, flush=True)
    print('Signed APK: ' + str(apk), flush=True)


if __name__ == '__main__':
    main()
