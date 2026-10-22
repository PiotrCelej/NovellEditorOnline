'use strict';
const {app,BrowserWindow,protocol,ipcMain,dialog,shell,clipboard,net,safeStorage}=require('electron');
const path=require('node:path'),fs=require('node:fs/promises');
const {pathToFileURL}=require('node:url');
const {NativeStore,atomic}=require('./native-store.cjs');
const {authorize}=require('./oauth.cjs');
const {OAuthSession}=require('./oauth-session.cjs');
const {ScrivenerStore}=require('./scrivener-store.cjs');
const {readScrivenerProject}=require('./scrivener-project.cjs');
protocol.registerSchemesAsPrivileged([{scheme:'atrament',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}]);
app.setName('Atrament');
app.setPath('userData',path.join(app.getPath('appData'),'Atrament'));
let window,store,scrivenerStore,credentials,oauthSession,authPending=false,closing=false;
const smoke=process.env.ATRAMENT_SMOKE_DIR;
if(smoke)app.disableHardwareAcceleration();
if(smoke)app.setPath('userData',path.resolve(smoke,'data'));
if(!app.requestSingleInstanceLock())app.quit();
function trusted(event){return event.senderFrame?.url?.startsWith('atrament://app/')&&event.senderFrame===window.webContents.mainFrame;}
async function configure(){
  const result=await dialog.showOpenDialog(window,{title:'Google OAuth — Desktop client JSON',properties:['openFile'],filters:[{name:'OAuth JSON',extensions:['json']}]});
  if(result.canceled)return null;
  const input=JSON.parse(await fs.readFile(result.filePaths[0],'utf8'));
  if(!input.installed?.client_id?.endsWith('.apps.googleusercontent.com')||!input.installed?.client_secret)throw Error('Wymagany plik JSON klienta typu Desktop app.');
  await oauthSession.clear();
  credentials={installed:{client_id:input.installed.client_id,client_secret:input.installed.client_secret}};
  await atomic(path.join(app.getPath('userData'),'desktop-oauth.json'),JSON.stringify(credentials));
  return {clientId:credentials.installed.client_id};
}
app.whenReady().then(async()=>{
  const root=path.join(__dirname,'web');
  protocol.handle('atrament',request=>{
    const url=new URL(request.url),route=decodeURIComponent(url.pathname);
    if(url.hostname!=='app')return new Response('Not found',{status:404});
    const relative=route==='/'||route==='/index.html'?'templates/index.html':route.startsWith('/static/')?route.slice(1):'';
    const file=path.resolve(root,relative);
    if(!relative||!file.startsWith(root+path.sep)||route.includes('..'))return new Response('Not found',{status:404});
    return net.fetch(pathToFileURL(file).href).then(response=>{
      const headers=new Headers(response.headers);headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' https://www.googleapis.com; object-src 'none'; base-uri 'self'; form-action 'self'");
      headers.set('X-Content-Type-Options','nosniff');return new Response(response.body,{status:response.status,headers});
    });
  });
  store=new NativeStore(app.getPath('userData'),smoke?path.resolve(smoke,'projects'):path.join(app.getPath('documents'),'Atrament','Projects'));
  credentials=await store.read(path.join(app.getPath('userData'),'desktop-oauth.json'));
  oauthSession=new OAuthSession(app.getPath('userData'),safeStorage);
  scrivenerStore=new ScrivenerStore(app.getPath('userData'));
  window=new BrowserWindow({width:1440,height:960,minWidth:900,minHeight:600,title:'Atrament',icon:path.join(root,'static/icon-192.png'),show:!smoke,
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,webviewTag:false,offscreen:!!smoke}});
  window.setMenuBarVisibility(false);
  window.webContents.setWindowOpenHandler(({url})=>{if(/^https:\/\//.test(url))shell.openExternal(url);return {action:'deny'};});
  window.webContents.on('will-navigate',(event,url)=>{if(!url.startsWith('atrament://app/'))event.preventDefault();});
  window.webContents.on('will-attach-webview',event=>event.preventDefault());
  window.webContents.session.setPermissionRequestHandler((_contents,permission,callback)=>callback(['clipboard-read','clipboard-sanitized-write','fullscreen'].includes(permission)));
  ipcMain.handle('atrament:request',async(event,method,payload={})=>{
    if(!trusted(event))throw Error('Untrusted native request');
    if(method==='scrivenerProjectChoose'){
      const result=await dialog.showOpenDialog(window,{title:'Scrivener (.scriv)',properties:['openDirectory']});
      if(result.canceled)return null;return readScrivenerProject(result.filePaths[0]);
    }
    if(method==='scrivenerChoose'){
      const result=await dialog.showOpenDialog(window,{title:payload.title||'Scrivener',properties:['openDirectory']});
      if(result.canceled)return null;return scrivenerStore.bind(payload.bindingId,result.filePaths[0]);
    }
    if(method==='scrivenerRead'||method==='scrivenerWrite')return scrivenerStore.dispatch(method==='scrivenerRead'?'read':'write',payload);
    if(['getState','putState','backup','listBackups','saveProject','projectsLocation'].includes(method))return store.dispatch(method,payload);
    if(method==='chooseProjectsRoot'){
      const location=await store.dispatch('projectsLocation',{});
      const result=await dialog.showOpenDialog(window,{title:payload.title||'Projects location',defaultPath:location.path,properties:['openDirectory','createDirectory']});
      if(result.canceled)return null;
      return store.dispatch('setProjectsRoot',{folder:result.filePaths[0]});
    }
    if(method==='clipboardRead')return clipboard.readText();
    if(method==='chooseFolder'){
      const result=await dialog.showOpenDialog(window,{properties:['openDirectory','createDirectory']});
      if(result.canceled)return null;return {path:await store.setFolder(payload.projectId,result.filePaths[0])};
    }
    if(method==='download'){
      const result=await dialog.showSaveDialog(window,{defaultPath:path.join(app.getPath('downloads'),path.basename(payload.name))});
      if(result.canceled)return null;await atomic(result.filePath,Buffer.from(payload.base64,'base64'));return true;
    }
    if(method==='oauthConfigure')return configure();
    if(method==='oauthConnect'){
      if(authPending)throw Error('Google authorization is already in progress');authPending=true;
      try{if(!credentials||payload.clientId&&payload.clientId!==credentials.installed.client_id){if(!await configure())throw Error('Anulowano konfigurację OAuth');}
        await oauthSession.clear();
        return await oauthSession.remember(credentials,await authorize(credentials,url=>shell.openExternal(url),payload.scope));
      }finally{authPending=false;}
    }
    if(method==='oauthRestore'){
      if(authPending)return null;authPending=true;
      try{if(payload.clientId&&payload.clientId!==credentials?.installed?.client_id)return null;return await oauthSession.restore(credentials);}finally{authPending=false;}
    }
    if(method==='oauthDisconnect'){
      if(authPending)throw Error('Google authorization is already in progress');
      const token=await oauthSession.clear()||payload.token;
      if(token)await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',signal:AbortSignal.timeout(30000),body:new URLSearchParams({token})});return true;
    }
    throw Error('Unsupported native operation');
  });
  window.on('close',event=>{
    if(closing)return;event.preventDefault();
    window.webContents.executeJavaScript('window.atramentFlush ? window.atramentFlush() : null').then(()=>{closing=true;window.close();}).catch(error=>{
      dialog.showMessageBox(window,{type:'error',message:'Nie udało się zapisać pracy. Okno pozostaje otwarte.',detail:String(error)});
    });
  });
  if(smoke)window.webContents.once('did-finish-load',()=>require('./smoke.cjs').run(window,store,smoke).then(()=>{closing=true;app.exit(0);}).catch(async error=>{
    await fs.mkdir(smoke,{recursive:true});await fs.writeFile(path.join(smoke,'failure.txt'),String(error.stack));app.exit(1);
  }));
  await window.loadURL('atrament://app/');
});
app.on('second-instance',()=>{if(window){window.show();window.focus();}});
app.on('window-all-closed',()=>app.quit());
