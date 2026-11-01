"""Package official Electron runtimes for Windows x64 and Linux amd64."""
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import stat
import tarfile
import time
import zipfile

ROOT=Path(__file__).resolve().parents[1]
TOOLS=ROOT/'.build-tools'
WORK=ROOT/'.build-work'
VERSION='2.0.0'


def sources():
    for file in (ROOT/'native/desktop').rglob('*'):
        if file.is_file():
            yield 'resources/app/'+file.relative_to(ROOT/'native/desktop').as_posix(),file
    for folder in ['static','templates']:
        for file in (ROOT/folder).rglob('*'):
            if file.is_file():
                yield 'resources/app/web/'+file.relative_to(ROOT).as_posix(),file


def windows(stage_only=False):
    output=ROOT/'installers/windows'
    payload=output/'payload/Atrament'
    payload.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(TOOLS/'electron-windows.zip') as archive:
        for info in archive.infolist():
            if info.is_dir():continue
            relative=PurePosixPath(info.filename)
            if relative.is_absolute() or '..' in relative.parts:raise ValueError('Unsafe runtime path')
            target=payload/('Atrament.exe' if info.filename=='electron.exe' else info.filename)
            target.parent.mkdir(parents=True,exist_ok=True)
            target.write_bytes(archive.read(info))
    staged=dict(sources())
    app_root=(payload/'resources/app').resolve()
    if not app_root.is_relative_to((ROOT/'installers/windows/payload').resolve()):
        raise ValueError('Unsafe generated application directory')
    # Overlaying a previous build must not retain modules removed from the sources.
    for previous in app_root.rglob('*'):
        if previous.is_file() and 'resources/app/'+previous.relative_to(app_root).as_posix() not in staged:
            if not previous.resolve().is_relative_to(app_root):raise ValueError('Unsafe generated source path')
            previous.unlink()
    for name,file in staged.items():
        destination=payload/name;destination.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(file,destination)
    (payload/'BUILD.json').write_text(json.dumps({'version':VERSION,**json.loads((TOOLS/'versions.json').read_text())},indent=2),encoding='utf-8')
    if stage_only:return
    target=output/'Atrament-Windows-x64.zip'
    with zipfile.ZipFile(target,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=3) as archive:
        for file in payload.rglob('*'):
            if file.is_file() and file.name!='debug.log':archive.write(file,'Atrament/'+file.relative_to(payload).as_posix())
    print('Windows package: '+str(target),flush=True)


def tar_bytes(archive,name,data,mode=0o644):
    info=tarfile.TarInfo(name);info.size=len(data);info.mode=mode;info.uid=info.gid=0;info.uname=info.gname='root';info.mtime=int(time.time())
    archive.addfile(info,io.BytesIO(data))


def linux():
    output=ROOT/'installers/linux';output.mkdir(parents=True,exist_ok=True);WORK.mkdir(exist_ok=True)
    datafile=WORK/'linux-data.tar.gz'
    installed_size=0
    with tarfile.open(datafile,'w:gz',compresslevel=3) as package,zipfile.ZipFile(TOOLS/'electron-linux.zip') as runtime:
        for source in runtime.infolist():
            if source.is_dir():continue
            relative=PurePosixPath(source.filename)
            if relative.is_absolute() or '..' in relative.parts:raise ValueError('Unsafe runtime path')
            name='opt/atrament/'+('atrament' if source.filename=='electron' else source.filename)
            mode=(source.external_attr>>16)&0o777
            content=runtime.read(source);installed_size+=len(content)
            if stat.S_ISLNK(source.external_attr>>16):
                link=content.decode();linkpath=PurePosixPath(link)
                if linkpath.is_absolute() or '..' in linkpath.parts:raise ValueError('Unsafe upstream symlink')
                info=tarfile.TarInfo(name);info.type=tarfile.SYMTYPE;info.linkname=link;info.mode=0o777;package.addfile(info)
            else:
                if source.filename in ['electron','chrome_crashpad_handler']:mode=0o755
                if source.filename=='chrome-sandbox':mode=0o4755
                tar_bytes(package,name,content,mode or 0o644)
        for name,file in sources():
            content=file.read_bytes();installed_size+=len(content);tar_bytes(package,'opt/atrament/'+name,content)
        tar_bytes(package,'usr/share/applications/atrament.desktop',b'[Desktop Entry]\nType=Application\nName=Atrament\nComment=Pracownia opowiesci\nExec=/opt/atrament/atrament %U\nIcon=atrament\nTerminal=false\nCategories=Office;WordProcessor;\nStartupWMClass=Atrament\n')
        tar_bytes(package,'usr/share/icons/hicolor/192x192/apps/atrament.png',(ROOT/'static/icon-192.png').read_bytes())
        tar_bytes(package,'usr/bin/atrament',b'#!/bin/sh\nexec /opt/atrament/atrament "$@"\n',0o755)
    control=f'Package: atrament\nVersion: {VERSION}\nArchitecture: amd64\nMaintainer: Atrament developers <noreply@localhost>\nSection: editors\nPriority: optional\nInstalled-Size: {installed_size//1024}\nDepends: libc6 (>= 2.31), libgtk-3-0, libnss3, libgbm1, libasound2t64 | libasound2, libxss1, libatk-bridge2.0-0, libdrm2, libxkbcommon0, libx11-xcb1, libnotify4, libatspi2.0-0, libcups2\nDescription: Atrament standalone novel editor\n Local Scrivener text editor with Whiteboard and native files.\n'
    controlfile=WORK/'linux-control.tar.gz'
    with tarfile.open(controlfile,'w:gz') as archive:tar_bytes(archive,'./control',control.encode())
    target=output/f'atrament_{VERSION}_amd64.deb'
    with target.open('wb') as archive:
        archive.write(b'!<arch>\n')
        for name,source in [('debian-binary',b'2.0\n'),('control.tar.gz',controlfile),('data.tar.gz',datafile)]:
            size=len(source) if isinstance(source,bytes) else source.stat().st_size
            header=f'{name+"/":<16}{int(time.time()):<12}{0:<6}{0:<6}{"100644":<8}{size:<10}`\n'
            archive.write(header.encode('ascii'))
            if isinstance(source,bytes):archive.write(source)
            else:
                with source.open('rb') as content:shutil.copyfileobj(content,archive)
            if size%2:archive.write(b'\n')
    print('Linux package: '+str(target),flush=True)


def main():
    import argparse
    parser=argparse.ArgumentParser();parser.add_argument('--platform',choices=['windows','linux','all'],default='all');parser.add_argument('--stage-only',action='store_true');args=parser.parse_args()
    if args.platform in ['windows','all']:windows(args.stage_only)
    if args.platform in ['linux','all']:linux()


if __name__=='__main__':main()
