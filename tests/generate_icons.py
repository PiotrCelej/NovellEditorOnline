"""Render the code-native SVG app icon to installable PNGs using Edge/Chromium."""
import base64
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
EDGE = Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')


def launch(playwright):
    return playwright.chromium.launch(headless=True, **({'executable_path': str(EDGE)} if EDGE.exists() else {}))


if __name__ == '__main__':
    source = base64.b64encode((ROOT / 'static/icon.svg').read_bytes()).decode()
    with sync_playwright() as p:
        browser = launch(p)
        page = browser.new_page()
        for size in [192, 512]:
            data = page.evaluate('''async ({source,size}) => {
                const image=new Image();image.src='data:image/svg+xml;base64,'+source;
                await image.decode();const canvas=document.createElement('canvas');
                canvas.width=canvas.height=size;canvas.getContext('2d').drawImage(image,0,0,size,size);
                return canvas.toDataURL('image/png').split(',')[1];
            }''', {'source': source, 'size': size})
            (ROOT / f'static/icon-{size}.png').write_bytes(base64.b64decode(data))
        browser.close()
    print('Generated 192px and 512px app icons.')
