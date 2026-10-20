"""Exercise the real Android JSON bridge adapter with an isolated host double."""


def run_native_bridge_checks(browser, url, artifacts):
    context=browser.new_context(viewport={'width':800,'height':1100})
    context.add_init_script('''(()=>{
        const state=JSON.parse(sessionStorage.getItem('native-test-state')||'{}');
        window.nativeCalls=[];window.nativeEntries=[];
        window.AtramentAndroid={postMessage:message=>{
            const request=JSON.parse(message),p=request.payload;let result=null;
            window.nativeCalls.push(request.method);
            switch(request.method){
                case 'getState':result=state[p.key]??null;break;
                case 'putState':state[p.key]=p.value;sessionStorage.setItem('native-test-state',JSON.stringify(state));result=true;break;
                case 'saveProject':window.nativeEntries=p.entries;result=true;break;
                case 'backup':result=true;break;
                case 'listBackups':result=[];break;
                case 'clipboardRead':result='Native clipboard';break;
                case 'chooseFolder':result=null;break;
                case 'oauthConnect':result={access_token:'native-test-token',expires_in:3600};break;
                case 'oauthDisconnect':result=true;break;
                default:throw Error('Unexpected native method '+request.method);
            }
            queueMicrotask(()=>window.__atramentNativeReply(request.id,{ok:true,result}));
        }};
        indexedDB.open=()=>{throw Error('Native edition accessed IndexedDB');};
        const originalFetch=window.fetch;
        window.fetch=(url,options)=>String(url).startsWith('https://www.googleapis.com/drive/v3/about')?
            Promise.resolve(new Response(JSON.stringify({user:{permissionId:'native-account',displayName:'Test'}}),{headers:{'Content-Type':'application/json'}})):originalFetch(url,options);
    })()''')
    page=context.new_page();errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    try:
        page.goto(url);page.wait_for_selector('#app[aria-busy="false"]')
        assert page.locator('html').get_attribute('data-runtime')=='android'
        page.wait_for_function("()=>nativeCalls.includes('saveProject')")
        page.locator('[data-action="add-whiteboard"]').click()
        page.locator('[name="title"]').fill('Tablet research')
        page.locator('[name="whiteboardText"]').fill('Natywny zapis 🪶')
        page.locator('#dialog button[type="submit"]').click()
        page.wait_for_function("()=>!document.querySelector('#dialog').open")
        page.locator('#import-attachments').set_input_files({'name':'tablet.bin','mimeType':'application/octet-stream','buffer':bytes([0,255,128,42])})
        page.wait_for_function("()=>nativeEntries.some(e=>e.name==='whiteboard/tablet.bin')")
        assert page.evaluate("nativeEntries.find(e=>e.name==='whiteboard/tablet.bin').base64")=='AP+AKg=='
        assert page.evaluate("nativeEntries.find(e=>e.name==='whiteboard/Tablet research.txt').text")=='Natywny zapis 🪶'
        page.reload();page.wait_for_selector('#app[aria-busy="false"]')
        assert page.locator('[data-action="whiteboard-open"]').count()==2
        page.locator('#sidebar [data-action="settings"]').click()
        assert page.locator('[data-action="projects-root-choose"]').count()==0
        assert page.locator('#setting-client').is_hidden()
        assert 'pl.atrament.editor' in page.locator('#dialog-body').inner_text()
        page.locator('#dialog-close').click()
        result=page.evaluate('''async()=>{const {Drive}=await import('/static/drive.js');const drive=new Drive();await drive.connect('');const result=drive.connected&&drive.user.permissionId==='native-account';drive.disconnect();return result;}''')
        assert result
        page.locator('[data-action="folder-choose"]').click()
        assert not page.locator('#toast').is_visible()
        page.set_viewport_size({'width':600,'height':960})
        assert page.locator('#sidebar').is_visible()
        assert page.locator('#sidebar').bounding_box()['x']==0
        assert page.locator('.menu-button').is_hidden()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.screenshot(path=str(artifacts/'tablet-portrait.png'),full_page=True)
        page.set_viewport_size({'width':1280,'height':800})
        assert page.locator('#sidebar').is_visible()
        page.screenshot(path=str(artifacts/'tablet-landscape.png'),full_page=True)
        assert not errors,errors
        print('PASS Android JSON bridge, native storage without IndexedDB, binary files, restart, native Drive token, canceled folder and tablet layouts',flush=True)
    finally:
        context.close()
