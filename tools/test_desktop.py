"""Run the packaged Windows application against an isolated native data directory."""
import json
import os
from pathlib import Path
import subprocess
import sys
import uuid

ROOT=Path(__file__).resolve().parents[1]
if hasattr(sys.stdout,'reconfigure'):sys.stdout.reconfigure(encoding='utf-8',errors='replace')


def main():
    directory=ROOT/'.test-artifacts'/('native-'+uuid.uuid4().hex[:8])
    directory.mkdir(parents=True)
    environment=os.environ.copy();environment['ATRAMENT_SMOKE_DIR']=str(directory)
    environment.pop('ELECTRON_RUN_AS_NODE',None)
    startup=subprocess.STARTUPINFO();startup.dwFlags|=subprocess.STARTF_USESHOWWINDOW;startup.wShowWindow=0
    with (directory/'runtime.log').open('w',encoding='utf-8') as log:
        process=subprocess.run([str(ROOT/'installers/windows/payload/Atrament/Atrament.exe'),'--enable-logging=stderr'],env=environment,stdout=log,stderr=subprocess.STDOUT,startupinfo=startup,timeout=120)
    result=directory/'result.json'
    if process.returncode or not result.exists():
        for filename in ['failure.txt','runtime.log']:
            file=directory/filename
            if file.exists():print(file.read_text(encoding='utf-8',errors='replace')[-12000:])
        raise RuntimeError('Native smoke failed (exit '+str(process.returncode)+'): '+str(directory))
    print(json.dumps(json.loads(result.read_text(encoding='utf-8')),ensure_ascii=True,indent=2))


if __name__=='__main__':main()
