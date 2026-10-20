"""Install the pinned Android SDK packages into the workspace toolchain."""
import os
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / '.build-tools'


def main():
    environment = os.environ.copy()
    environment['JAVA_HOME'] = str(TOOLS / 'jdk')
    environment['ANDROID_SDK_ROOT'] = str(TOOLS / 'android-sdk')
    environment['ANDROID_HOME'] = environment['ANDROID_SDK_ROOT']
    environment['PATH'] = str(TOOLS / 'jdk/bin') + os.pathsep + environment['PATH']
    manager = str(TOOLS / 'android-sdk/cmdline-tools/latest/bin/sdkmanager.bat')
    subprocess.run([manager, '--sdk_root=' + environment['ANDROID_SDK_ROOT'], '--licenses'], input='y\n'*100, text=True, env=environment, check=True)
    subprocess.run([manager, '--sdk_root=' + environment['ANDROID_SDK_ROOT'], 'platforms;android-35', 'build-tools;35.0.0', 'platform-tools'], input='y\n'*100, text=True, env=environment, check=True)


if __name__ == '__main__':
    main()
