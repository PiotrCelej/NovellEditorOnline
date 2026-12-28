"""Project writing statistics, persistence and local midnight in a real browser."""
from datetime import datetime, timezone


def run_writing_stats_checks(browser, url, artifacts):
    context = browser.new_context(viewport={'width': 1440, 'height': 1000}, timezone_id='Europe/Warsaw')
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script("""window.showDirectoryPicker=async()=>{
        const root=await navigator.storage.getDirectory();
        const folder=await root.getDirectoryHandle(window.folderName||'Statistics A',{create:true});
        const draft=await folder.getDirectoryHandle('Draft',{create:true});
        await draft.getFileHandle('1 Scene.txt',{create:true});
        await folder.getDirectoryHandle('Notes',{create:true});
        return folder;
    };""")
    page.clock.install(time=datetime(2026, 10, 24, 21, 59, 50, tzinfo=timezone.utc))
    page.clock.pause_at(datetime(2026, 10, 24, 21, 59, 51, tzinfo=timezone.utc))
    page.goto(url)
    page.wait_for_selector('#app[aria-busy="false"]')
    checks = page.evaluate(r'''async()=>{
        const {newProject,validateProject,projectEntries,fromEntries}=await import('/static/model.js');
        const {createWritingStats,sceneWordCount,localDay,untilMidnight}=await import('/static/writing-stats.js');
        const {createZip,readZip}=await import('/static/archive.js');
        let checks=0;
        const assert=(value,message)=>{if(!value)throw Error(message);checks++;};
        const stats=createWritingStats(),p=newProject('Statistics'),id=p.activeFile;
        assert(sceneWordCount('Przy**kład**\ndrugi\n\ntrzeci')===3,'Rendered formatting and line boundaries');
        assert(sceneWordCount('# Tytuł sceny\n\nzażółć gęślą jaźń')===5,'Polish words and heading markup');
        p.files[id].text='jeden dwa';
        const root=p.nodes[0].id;
        p.nodes.push({id:'duplicate',parent:root,type:'scene',title:'Ignored scene title',fileId:id});
        p.files.chapter={id:'chapter',name:'chapter.txt',title:'Ignored file title',text:'chapter text'};
        p.nodes.push({id:'chapter-only',parent:root,type:'chapter',title:'Ignored chapter title',fileId:'chapter'});
        p.files.loose={id:'loose',name:'loose.txt',title:'Loose',text:'outside manuscript'};
        p.characters=[{id:'hero',name:'Ignored name',aliases:[],group:'main',description:'Ignored character description'}];
        p.places=[{id:'place',name:'Ignored place',aliases:[],description:'Ignored place description'}];
        p.whiteboard=[{id:'board',kind:'note',name:'board.txt',title:'Ignored board title',text:'Ignored general notes'}];
        p.notes=[{id:'note',fileId:id,text:'Ignored scene note',anchor:null,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}];
        assert(stats.total(p)===4,'Count each manuscript file once, including chapter text');
        const day=new Date(2026,9,24,23,59,0);
        const chapterEdit=structuredClone(p);
        stats.recordEdit(chapterEdit,'chapter','chapter text','chapter text plus more',day);
        assert(chapterEdit.writingStats.days['2026-10-24']===2,'Count chapter edits');
        stats.recordEdit(p,'loose','outside manuscript','outside manuscript plus more',day);
        assert(Object.keys(p.writingStats.days).length===0,'Ignore edits outside the manuscript');
        stats.recordEdit(p,id,'jeden dwa','jeden',day);p.files[id].text='jeden';
        assert(p.writingStats.days['2026-10-24']===-1,'Deleting older words can be negative');
        assert(stats.total(p)===3,'Total cache invalidated by edits');
        stats.recordEdit(p,id,'jeden','**jeden**',day);
        assert(p.writingStats.days['2026-10-24']===-1,'Formatting does not add words');
        stats.recordEdit(p,id,'jeden','jeden dwa',new Date(2026,9,25,0,0,0));
        assert(p.writingStats.days['2026-10-25']===1,'Separate calendar days');
        assert(localDay(new Date('2026-10-24T22:30:00Z'))==='2026-10-25','Local date rather than UTC');
        assert(untilMidnight(new Date(2026,2,29,0,0,0))===23*3600000,'Spring DST day');
        assert(untilMidnight(new Date(2026,9,25,0,0,0))===25*3600000,'Autumn DST day');
        p.files.second={id:'second',name:'second.txt',title:'Second scene',text:'trzy cztery piec'};
        p.nodes.push({id:'second-scene',parent:root,type:'scene',title:'Not counted',fileId:'second'});
        assert(stats.total(p)===6,'Total includes inactive scenes');
        p.writingStats.goal=500;
        const restored=fromEntries(await readZip(new File([createZip(projectEntries(p))],'stats.zip')));
        assert(JSON.stringify(restored.writingStats)===JSON.stringify(p.writingStats),'Project manifest and ZIP preserve goal/history');
        const old=structuredClone(p);delete old.writingStats;
        assert(validateProject(old).writingStats.goal===null,'Legacy projects have no goal');
        for(const invalid of [{goal:0,days:{}},{goal:1.5,days:{}},{goal:null,days:{'2026-02-30':1}},{goal:null,days:{'2026-10-24':1.2}}]){
            const bad=structuredClone(p);bad.writingStats=invalid;let rejected=false;
            try{validateProject(bad);}catch{rejected=true;}assert(rejected,'Reject malformed statistics');
        }
        assert(newProject('Other').writingStats.days['2026-10-24']===undefined,'Isolated new project');
        return checks;
    }''')

    def open_project():
        page.locator('[data-action="scrivener-import"]').click()
        page.locator('.scrivener-role').first.select_option('scene')
        page.locator('#dialog button[type="submit"]').click()
        page.wait_for_selector('#dialog', state='hidden')

    open_project()
    assert page.locator('#writing-daily').inner_text() == '0/N'
    assert page.locator('#writing-total').inner_text() == '(0)'
    page.locator('#writing-progress').click()
    page.locator('[name="goal"]').fill('500')
    page.locator('#dialog [type="submit"]').click()
    page.wait_for_function("()=>!document.querySelector('#dialog').open")
    assert page.locator('#writing-daily').inner_text() == '0/500'

    words = ' '.join(f'slowo{i}' for i in range(100))
    page.locator('#editor').fill(words)
    assert page.locator('#writing-daily').inner_text() == '100/500'
    assert page.locator('#writing-total').inner_text() == '(100)'
    page.evaluate('''()=>{
        const el=document.querySelector('#editor'),range=document.createRange(),node=el.firstChild;
        range.setStart(node,node.textContent.indexOf(' slowo80'));range.setEnd(node,node.length);
        el.focus();getSelection().removeAllRanges();getSelection().addRange(range);
    }''')
    page.keyboard.press('Backspace')
    assert page.locator('#writing-daily').inner_text() == '80/500'
    assert page.locator('#writing-total').inner_text() == '(80)'
    page.keyboard.press('Control+z')
    assert page.locator('#writing-daily').inner_text() == '100/500'
    page.keyboard.press('Control+y')
    assert page.locator('#writing-daily').inner_text() == '80/500'
    page.evaluate('()=>window.atramentFlush()')
    page.reload()
    page.wait_for_selector('#app[aria-busy="false"]')
    assert page.locator('#writing-daily').inner_text() == '80/500'
    page.clock.run_for(10000)
    assert page.locator('#writing-daily').inner_text() == '0/500'
    assert page.locator('#writing-total').inner_text() == '(80)'
    page.locator('#editor').fill(' '.join(f'slowo{i}' for i in range(60)))
    assert page.locator('#writing-daily').inner_text() == '-20/500'
    page.evaluate('()=>window.atramentFlush()')
    stats = page.evaluate("async()=> (await (await import('/static/storage.js')).getState('project')).writingStats")
    assert stats == {'goal': 500, 'days': {'2026-10-24': 80, '2026-10-25': -20}}, stats
    page.locator('#writing-progress').click()
    page.locator('[name="goal"]').fill('')
    page.locator('#dialog [type="submit"]').click()
    page.wait_for_function("()=>!document.querySelector('#dialog').open")
    assert page.locator('#writing-daily').inner_text() == '-20/N'
    for width in [1440, 900, 390]:
        page.set_viewport_size({'width': width, 'height': 1000})
        page.clock.run_for(300)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), width
        for selector in ['#writing-progress', '#sync-status', '.header-actions [data-action="save"]', '#contrast-toggle']:
            box = page.locator(selector).bounding_box()
            assert 0 <= box['x'] and box['x']+box['width'] <= width+1, (selector, box)
    page.screenshot(path=str(artifacts / 'writing-statistics-mobile.png'), full_page=True, animations='disabled')
    page.set_viewport_size({'width': 1440, 'height': 1000})
    page.clock.run_for(300)
    page.locator('#editor').press('Control+a')
    page.keyboard.press('Backspace')
    assert page.locator('#writing-daily').inner_text() == '-80/N'
    assert page.locator('#writing-total').inner_text() == '(0)'
    page.evaluate("window.folderName='Statistics B'")
    page.locator('[data-action="scrivener-menu"]').click()
    open_project()
    assert page.locator('#writing-daily').inner_text() == '0/N'
    assert page.locator('#writing-total').inner_text() == '(0)'
    assert not errors, errors
    context.close()
    print(f'PASS writing statistics: {checks} model checks, 100 minus 20, undo/redo, persistence, midnight, negative values, goals, project isolation and responsive menu', flush=True)


if __name__ == '__main__':
    import sys
    import threading
    from http.server import ThreadingHTTPServer
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from app import AppHandler
    from generate_icons import launch
    from playwright.sync_api import sync_playwright
    artifacts = Path(__file__).resolve().parents[1] / '.test-artifacts'
    artifacts.mkdir(exist_ok=True)
    server = ThreadingHTTPServer(('127.0.0.1', 0), AppHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with sync_playwright() as p:
            browser = launch(p)
            run_writing_stats_checks(browser, f'http://localhost:{server.server_port}', artifacts)
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join()
