"""Build and check the illustrated English Android user guide.

Dependencies: playwright, pymupdf, pillow; Chromium or Microsoft Edge.
PDF review images and the verification report go to .test-artifacts/android-guide.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / '.build-tools/doc-python'))
import pymupdf
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

SOURCE = ROOT / 'docs/android-guide/index.html'
OUTPUT = ROOT / 'docs/Atrament-Android-User-Guide-EN.pdf'
REVIEW = ROOT / '.test-artifacts/android-guide'
WORK = ROOT / '.build-work/android-guide'


def build():
    REVIEW.mkdir(parents=True, exist_ok=True)
    WORK.mkdir(parents=True, exist_ok=True)
    raw_pdf = WORK / 'guide-raw.pdf'
    with sync_playwright() as p:
        edge = Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
        browser = p.chromium.launch(headless=True, **({'executable_path': str(edge)} if edge.exists() else {}))
        page = browser.new_page(viewport={'width': 1000, 'height': 1200}, device_scale_factor=1)
        page.goto(SOURCE.as_uri(), wait_until='load')
        page.emulate_media(media='print')
        page.evaluate('document.fonts.ready')
        missing = page.locator('img').evaluate_all('(imgs)=>imgs.filter(i=>!i.complete||!i.naturalWidth).map(i=>i.getAttribute("src"))')
        if missing:
            raise RuntimeError('Missing screenshots: ' + ', '.join(missing))
        layout = page.locator('.page').evaluate_all('''pages => pages.map((p,i) => {
            const box = p.getBoundingClientRect(), content = p.querySelector('.page-content').getBoundingClientRect();
            const footer = p.querySelector('.footer').getBoundingClientRect();
            const overflow = [...p.querySelectorAll('.page-content *')].filter(e => {
                const r=e.getBoundingClientRect();return r.width && (r.left < box.left+50 || r.right > box.right-50);
            }).map(e=>e.tagName+':'+e.textContent.slice(0,50));
            return {page:i+1,id:p.id,title:p.querySelector('h1').innerText.replace(/\\n/g,' '),
                contentBottom:Math.round(content.bottom-box.top), footerTop:Math.round(footer.top-box.top),
                gap:Math.round(footer.top-content.bottom), horizontalOverflow:overflow};
        })''')
        (REVIEW / 'layout.json').write_text(json.dumps(layout, indent=2), encoding='utf-8')
        problems = [r for r in layout if r['gap'] < 10 or r['horizontalOverflow']]
        if problems:
            raise RuntimeError('Page layout needs correction: ' + json.dumps(problems, ensure_ascii=True))
        page.pdf(path=str(raw_pdf), print_background=True, prefer_css_page_size=True,
                 display_header_footer=False, tagged=True, outline=True)
        browser.close()

    with pymupdf.open(raw_pdf) as doc:
        if doc.page_count != len(layout):
            raise RuntimeError(f'Unexpected pagination: {doc.page_count} PDF pages / {len(layout)} source pages')
        doc.set_metadata({'title': 'Atrament - Android User Guide (English)',
                          'author': 'Atrament', 'subject': 'Illustrated user guide for Atrament 2.0.2 on Android tablets',
                          'keywords': 'Atrament, Android, user guide, English, Scrivener, 2.0.2',
                          'creator': 'Atrament documentation', 'producer': 'Chromium / PyMuPDF'})
        # Normalise Chromium named anchors to explicit page-top destinations.
        destinations = {row['id']: row['page']-1 for row in layout}
        for pdf_page in doc:
            for link in pdf_page.get_links():
                target = destinations.get(link.get('nameddest'))
                if target is not None:
                    pdf_page.update_link({'xref': link['xref'], 'kind': pymupdf.LINK_GOTO,
                                          'from': link['from'], 'page': target,
                                          'to': pymupdf.Point(0, 0), 'zoom': 0})
        doc.set_toc([[1, row['title'], row['page']] for row in layout])
        doc.save(OUTPUT, garbage=4, deflate=True)

    checks = []
    thumbnails = []
    with pymupdf.open(OUTPUT) as doc:
        for index, page in enumerate(doc):
            text = page.get_text()
            if '\ufffd' in text or len(text.strip()) < 150:
                raise RuntimeError(f'Unexpected text extraction on page {index+1}')
            out_of_page = [tuple(b[:4]) for b in page.get_text('blocks')
                           if b[0] < -1 or b[1] < -1 or b[2] > page.rect.width+1 or b[3] > page.rect.height+1]
            if out_of_page:
                raise RuntimeError(f'Content outside page {index+1}: {out_of_page}')
            pixmap = page.get_pixmap(matrix=pymupdf.Matrix(1.7, 1.7), alpha=False)
            pixmap.save(REVIEW / f'page-{index+1:02}.png')
            im = Image.frombytes('RGB', [pixmap.width, pixmap.height], pixmap.samples)
            im.thumbnail((397, 562), Image.Resampling.LANCZOS)
            thumbnails.append(im)
            links = page.get_links()
            checks.append({'page': index+1, 'title': layout[index]['title'], 'words': len(text.split()),
                           'images': len(page.get_image_info()), 'links': len(links),
                           'sizePoints': [round(page.rect.width, 2), round(page.rect.height, 2)]})
        toc = doc.get_toc()
        toc_links = doc[1].get_links()
        if len(toc_links) != 14 or not all(link['kind'] == pymupdf.LINK_GOTO for link in toc_links):
            raise RuntimeError('Contents page links are not valid internal PDF links')
        if [link['page'] for link in toc_links] != list(range(2, 16)):
            raise RuntimeError('Contents links do not match the printed page numbers')
        if len(toc) != len(layout):
            raise RuntimeError('Incomplete PDF bookmarks')
        fonts = sorted({font[3] for page in doc for font in page.get_fonts()})
        if any(not doc.extract_font(font[0])[3] for page in doc for font in page.get_fonts()):
            raise RuntimeError('A font was not embedded')
    for batch_start in (0, 8):
        contact = Image.new('RGB', (4*417+20, 2*602+20), '#dfe5df')
        draw = ImageDraw.Draw(contact)
        for offset, im in enumerate(thumbnails[batch_start:batch_start+8]):
            x, y = 20+(offset % 4)*417, 10+(offset // 4)*602
            contact.paste(im, (x, y+23))
            draw.text((x, y+3), f'PAGE {batch_start+offset+1:02}', fill='#233d36')
        contact.save(REVIEW / f'contact-{batch_start//8+1}.png')
    report = {'pdf': str(OUTPUT.relative_to(ROOT)), 'pages': len(checks), 'bytes': OUTPUT.stat().st_size,
              'bookmarks': len(toc), 'contentsLinks': len(toc_links), 'embeddedFonts': fonts,
              'layout': layout, 'pageChecks': checks}
    (REVIEW / 'verification.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps({k:report[k] for k in ('pdf','pages','bytes','bookmarks','contentsLinks','embeddedFonts')}, indent=2))
    print('Rendered all pages for visual review: ' + str(REVIEW))


if __name__ == '__main__':
    build()
