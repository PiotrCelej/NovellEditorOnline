package pl.atrament.editor;

import android.app.Activity;
import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.*;
import android.provider.DocumentsContract;
import android.util.AtomicFile;
import android.util.Base64;
import android.webkit.*;
import android.widget.Toast;
import com.google.android.gms.auth.api.identity.*;
import com.google.android.gms.common.api.Scope;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;

public final class MainActivity extends Activity {
    private static final String ORIGIN="https://appassets.androidplatform.net/";
    private static final String DRIVE="https://www.googleapis.com/auth/drive.file";
    private String authScope=DRIVE;
    private static final int PICK_FILES=10,PICK_FOLDER=11,DOWNLOAD=12,AUTHORIZE=13,PICK_SCRIVENER=14;
    private Integer scrivenerRequest;
    private String scrivenerBinding;
    private boolean scrivenerProjectImport;
    private WebView web;
    private android.widget.FrameLayout layout;
    private final ExecutorService io=Executors.newSingleThreadExecutor();
    private ValueCallback<Uri[]> fileChooser;
    private Integer folderRequest,downloadRequest,authRequest;
    private String folderProject;
    private byte[] downloadBytes;
    private ViewFullscreen fullscreen;

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        web=new WebView(this);layout=new android.widget.FrameLayout(this);
        layout.addView(web,new android.widget.FrameLayout.LayoutParams(-1,-1));setContentView(layout);
        if(Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            layout.setOnApplyWindowInsetsListener((view,insets)->{android.graphics.Insets safe=insets.getInsets(android.view.WindowInsets.Type.systemBars()|android.view.WindowInsets.Type.ime());view.setPadding(safe.left,safe.top,safe.right,safe.bottom);return insets;});
        }else layout.setFitsSystemWindows(true);
        if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::onBackPressed);
        WebSettings settings=web.getSettings();settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(true);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);settings.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(),"AtramentAndroid");
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                Uri uri=request.getUrl();if(!"appassets.androidplatform.net".equals(uri.getHost())||!"https".equals(uri.getScheme()))return null;
                String route=uri.getPath(),asset;
                if("/".equals(route)||"/index.html".equals(route))asset="web/templates/index.html";
                else if(route!=null&&route.startsWith("/static/")&&!route.contains(".."))asset="web"+route;
                else return response(404,"text/plain",new ByteArrayInputStream(new byte[0]));
                try{return response(200,mime(asset),getAssets().open(asset));}catch(IOException error){return response(404,"text/plain",new ByteArrayInputStream(new byte[0]));}
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){
                if(request.getUrl().toString().startsWith(ORIGIN))return false;
                if("https".equals(request.getUrl().getScheme()))try{startActivity(new Intent(Intent.ACTION_VIEW,request.getUrl()));}catch(ActivityNotFoundException ignored){}
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams parameters){
                if(fileChooser!=null)fileChooser.onReceiveValue(null);fileChooser=callback;
                Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE);
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,parameters.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                try{startActivityForResult(intent,PICK_FILES);}catch(ActivityNotFoundException error){fileChooser.onReceiveValue(null);fileChooser=null;}
                return true;
            }
            @Override public void onShowCustomView(android.view.View view,CustomViewCallback callback){
                if(fullscreen!=null){callback.onCustomViewHidden();return;}
                fullscreen=new ViewFullscreen(view,callback);setContentView(view);getWindow().getDecorView().setSystemUiVisibility(5894);
            }
            @Override public void onHideCustomView(){if(fullscreen!=null){setContentView(layout);fullscreen.callback.onCustomViewHidden();fullscreen=null;getWindow().getDecorView().setSystemUiVisibility(0);}}
        });
        web.loadUrl(ORIGIN);
    }
    private static class ViewFullscreen{final android.view.View view;final WebChromeClient.CustomViewCallback callback;ViewFullscreen(android.view.View v,WebChromeClient.CustomViewCallback c){view=v;callback=c;}}
    private WebResourceResponse response(int code,String type,InputStream input){
        Map<String,String> headers=new HashMap<>();headers.put("Cache-Control","no-store");headers.put("X-Content-Type-Options","nosniff");
        headers.put("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' https://www.googleapis.com; frame-src 'none'; object-src 'none'; base-uri 'self'");
        return new WebResourceResponse(type,"UTF-8",code,code==200?"OK":"Not Found",headers,input);
    }
    private String mime(String name){if(name.endsWith(".js"))return "text/javascript";if(name.endsWith(".css"))return "text/css";if(name.endsWith(".html"))return "text/html";if(name.endsWith(".svg"))return "image/svg+xml";if(name.endsWith(".png"))return "image/png";return "application/json";}
    private void reply(int id,Object value,Exception error){
        JSONObject response=new JSONObject();try{response.put("ok",error==null);if(error==null)response.put("result",value==null?JSONObject.NULL:value);else response.put("error",error.getMessage()==null?error.toString():error.getMessage());}catch(JSONException ignored){}
        runOnUiThread(()->{if(!isDestroyed())web.evaluateJavascript("window.__atramentNativeReply&&window.__atramentNativeReply("+id+","+response+")",null);});
    }
    public final class Bridge{
        @JavascriptInterface public void postMessage(String message){
            io.execute(()->{int id=0;try{
                JSONObject request=new JSONObject(message);id=request.getInt("id");String method=request.getString("method");JSONObject payload=request.getJSONObject("payload");
                final int requestId=id;
                switch(method){
                    case "scrivenerChoose":case "scrivenerProjectChoose":runOnUiThread(()->{if(scrivenerRequest!=null){reply(requestId,null,new IOException("Folder picker is already open"));return;}scrivenerRequest=requestId;scrivenerProjectImport=method.equals("scrivenerProjectChoose");scrivenerBinding=payload.optString("bindingId");int flags=Intent.FLAG_GRANT_READ_URI_PERMISSION;if(!scrivenerProjectImport)flags|=Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION;startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(flags),PICK_SCRIVENER);});break;
                    case "scrivenerRead":reply(id,new ScrivenerFiles(MainActivity.this).read(payload.getString("bindingId")),null);break;
                    case "scrivenerWrite":reply(id,new ScrivenerFiles(MainActivity.this).write(payload.getString("bindingId"),payload.getJSONArray("operations")),null);break;
                    case "close":runOnUiThread(()->finish());break;
                    case "getState":reply(id,readJson(stateFile(payload.getString("key")),null),null);break;
                    case "putState":writeAtomic(stateFile(payload.getString("key")),payload.get("value").toString().getBytes(StandardCharsets.UTF_8));reply(id,true,null);break;
                    case "backup":backup(payload.getJSONObject("project"));reply(id,true,null);break;
                    case "listBackups":reply(id,readJson(new File(getFilesDir(),"backups.json"),new JSONArray()),null);break;
                    case "saveProject":saveProject(payload);reply(id,true,null);break;
                    case "chooseFolder":validateId(payload.getString("projectId"));runOnUiThread(()->chooseFolder(requestId,payload.optString("projectId")));break;
                    case "download":byte[] data=Base64.decode(payload.getString("base64"),Base64.DEFAULT);String name=payload.getString("name");runOnUiThread(()->download(requestId,name,data));break;
                    case "clipboardRead":runOnUiThread(()->{ClipboardManager clipboard=(ClipboardManager)getSystemService(CLIPBOARD_SERVICE);reply(requestId,clipboard.hasPrimaryClip()?clipboard.getPrimaryClip().getItemAt(0).coerceToText(MainActivity.this).toString():"",null);});break;
                    case "oauthConnect":runOnUiThread(()->authorize(requestId,true,payload.optString("scope",DRIVE)));break;
                    case "oauthRestore":runOnUiThread(()->authorize(requestId,false,payload.optString("scope",DRIVE)));break;
                    case "oauthDisconnect":runOnUiThread(()->Identity.getAuthorizationClient(MainActivity.this).revokeAccess(RevokeAccessRequest.builder().build()).addOnSuccessListener(result->reply(requestId,true,null)).addOnFailureListener(error->reply(requestId,null,error)));break;
                    default:throw new IOException("Unsupported native operation");
                }
            }catch(Exception error){reply(id,null,error);}});
        }
    }
    private File stateFile(String key)throws IOException{if(!key.equals("project")&&!key.equals("settings")&&!key.matches("scrivener-(binding|drive):[A-Za-z0-9_-]{1,100}"))throw new IOException("Unsupported state key");return new File(getFilesDir(),key.replace(':','-')+".json");}
    private Object readJson(File file,Object fallback)throws Exception{if(!file.exists())return fallback;try(InputStream input=new AtomicFile(file).openRead();ByteArrayOutputStream output=new ByteArrayOutputStream()){byte[] buffer=new byte[65536];int count;while((count=input.read(buffer))!=-1)output.write(buffer,0,count);return new JSONTokener(output.toString("UTF-8")).nextValue();}}
    private void writeAtomic(File file,byte[] data)throws IOException{
        File parent=file.getParentFile();if(!parent.isDirectory()&&!parent.mkdirs())throw new IOException("Cannot create directory");
        AtomicFile atomic=new AtomicFile(file);FileOutputStream output=null;
        try{output=atomic.startWrite();output.write(data);atomic.finishWrite(output);}catch(IOException error){if(output!=null)atomic.failWrite(output);throw error;}
    }
    private void validateId(String id)throws IOException{if(!id.matches("[A-Za-z0-9_-]{1,100}")||id.equals("__proto__")||id.equals("constructor")||id.equals("prototype"))throw new IOException("Invalid project ID");}
    private void backup(JSONObject project)throws Exception{
        JSONArray old=(JSONArray)readJson(new File(getFilesDir(),"backups.json"),new JSONArray()),rows=new JSONArray();
        String date=java.time.Instant.now().toString();rows.put(new JSONObject().put("id",UUID.randomUUID().toString()).put("date",date).put("title",project.getString("title")).put("project",project));
        for(int i=0;i<Math.min(19,old.length());i++)rows.put(old.get(i));writeAtomic(new File(getFilesDir(),"backups.json"),rows.toString().getBytes(StandardCharsets.UTF_8));
    }
    private void saveProject(JSONObject payload)throws Exception{
        String id=payload.getString("projectId");validateId(id);JSONArray entries=payload.getJSONArray("entries");
        if(entries.length()>20004)throw new IOException("Too many project files");
        ArrayList<String> paths=new ArrayList<>();ArrayList<byte[]> contents=new ArrayList<>();HashSet<String> seen=new HashSet<>();long total=0;
        for(int i=0;i<entries.length();i++){
            JSONObject entry=entries.getJSONObject(i);String name=entry.getString("name");
            if(!name.matches("(projekt\\.json|bohaterowie\\.txt|miejsca\\.txt|notatki\\.txt|(teksty|whiteboard)/[^/\\\\<>:\"|?*\\x00-\\x1f]{1,100})")||name.contains("..")||name.endsWith(".")||name.endsWith(" ")||!seen.add(name))throw new IOException("Invalid project path");
            byte[] data=entry.has("base64")?Base64.decode(entry.getString("base64"),Base64.DEFAULT):entry.getString("text").getBytes(StandardCharsets.UTF_8);
            total+=data.length;if(total>100L*1024*1024)throw new IOException("Project exceeds 100 MB");
            if(name.equals("projekt.json")){paths.add(name);contents.add(data);}else{paths.add(0,name);contents.add(0,data);}
        }
        if(!seen.contains("projekt.json"))throw new IOException("Missing project manifest");
        String selected=getPreferences(0).getString("folder:"+id,null);
        if(selected==null){
            File external=getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS);if(external==null)external=getFilesDir();
            File root=new File(external,"Atrament/Projects/"+id);if(!root.isDirectory()&&!root.mkdirs())throw new IOException("Cannot create project folder");
            for(int i=0;i<paths.size();i++){File file=new File(root,paths.get(i));if(!file.getCanonicalPath().startsWith(root.getCanonicalPath()+File.separator))throw new IOException("Unsafe project path");writeAtomic(file,contents.get(i));}
        }else{
            Uri root=document(Uri.parse(selected),id,true);
            for(int i=0;i<paths.size();i++){
                String[] parts=paths.get(i).split("/");Uri parent=root;if(parts.length==2)parent=document(root,parts[0],true);
                Uri file=document(parent,parts[parts.length-1],false);
                try(OutputStream output=getContentResolver().openOutputStream(file,"wt")){if(output==null)throw new IOException("Cannot write project file");output.write(contents.get(i));}
            }
        }
    }
    private Uri document(Uri parent,String name,boolean directory)throws Exception{
        Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(parent,DocumentsContract.getDocumentId(parent));
        try(Cursor cursor=getContentResolver().query(children,new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME,DocumentsContract.Document.COLUMN_MIME_TYPE},null,null,null)){
            if(cursor!=null)while(cursor.moveToNext())if(name.equals(cursor.getString(1))){if(directory!=DocumentsContract.Document.MIME_TYPE_DIR.equals(cursor.getString(2)))throw new IOException("Conflicting project path");return DocumentsContract.buildDocumentUriUsingTree(parent,cursor.getString(0));}
        }
        Uri result=DocumentsContract.createDocument(getContentResolver(),parent,directory?DocumentsContract.Document.MIME_TYPE_DIR:"application/octet-stream",name);
        if(result==null)throw new IOException("Cannot create project file");return result;
    }
    private void chooseFolder(int id,String project){
        if(folderRequest!=null){reply(id,null,new IOException("Folder picker is already open"));return;}
        folderRequest=id;folderProject=project;startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION),PICK_FOLDER);
    }
    private void download(int id,String name,byte[] data){
        if(downloadRequest!=null){reply(id,null,new IOException("Save dialog is already open"));return;}
        downloadRequest=id;downloadBytes=data;startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE,name),DOWNLOAD);
    }
    private void authorize(int id,boolean interactive,String scope){
        if(!scope.equals(DRIVE)&&!scope.equals("https://www.googleapis.com/auth/drive")){reply(id,null,new IOException("Unsupported Google scope"));return;}
        if(authRequest!=null){reply(id,null,new IOException("Google authorization is already in progress"));return;}authRequest=id;
        authScope=scope;AuthorizationRequest request=AuthorizationRequest.builder().setRequestedScopes(Collections.singletonList(new Scope(scope))).build();
        Identity.getAuthorizationClient(this).authorize(request).addOnSuccessListener(result->{
            if(result.hasResolution()&&!interactive){authRequest=null;reply(id,null,null);}
            else if(result.hasResolution())try{startIntentSenderForResult(result.getPendingIntent().getIntentSender(),AUTHORIZE,null,0,0,0);}catch(Exception error){reply(id,null,error);authRequest=null;}
            else finishAuthorization(result);
        }).addOnFailureListener(error->{reply(id,null,error);authRequest=null;});
    }
    private void finishAuthorization(AuthorizationResult result){
        Integer id=authRequest;authRequest=null;if(id==null)return;
        try{if(result.getAccessToken()==null||!result.getGrantedScopes().contains(authScope))throw new IOException("Google Drive authorization was not granted");reply(id,new JSONObject().put("access_token",result.getAccessToken()).put("expires_in",3600).put("scope",authScope),null);}catch(Exception error){reply(id,null,error);}
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==PICK_SCRIVENER&&scrivenerRequest!=null){int id=scrivenerRequest;String binding=scrivenerBinding;boolean projectImport=scrivenerProjectImport;scrivenerRequest=null;
            if(result!=RESULT_OK||data==null){reply(id,null,null);return;}
            Uri uri=data.getData();int flags=data.getFlags();io.execute(()->{try{ScrivenerFiles files=new ScrivenerFiles(this);if(projectImport)reply(id,files.readProject(uri),null);else{files.bind(binding,uri,flags);reply(id,files.read(binding),null);}}catch(Exception error){reply(id,null,error);}});return;
        }
        if(request==PICK_FILES&&fileChooser!=null){
            ArrayList<Uri> uris=new ArrayList<>();if(result==RESULT_OK&&data!=null){if(data.getClipData()!=null)for(int i=0;i<data.getClipData().getItemCount();i++)uris.add(data.getClipData().getItemAt(i).getUri());else if(data.getData()!=null)uris.add(data.getData());}
            fileChooser.onReceiveValue(uris.isEmpty()?null:uris.toArray(new Uri[0]));fileChooser=null;
        }else if(request==PICK_FOLDER&&folderRequest!=null){
            int id=folderRequest;folderRequest=null;
            try{if(result==RESULT_OK&&data!=null){Uri uri=data.getData();getContentResolver().takePersistableUriPermission(uri,data.getFlags()&(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION));
                Uri document=DocumentsContract.buildDocumentUriUsingTree(uri,DocumentsContract.getTreeDocumentId(uri));getPreferences(0).edit().putString("folder:"+folderProject,document.toString()).apply();reply(id,true,null);
            }else reply(id,null,null);}catch(Exception error){reply(id,null,error);}
        }else if(request==DOWNLOAD&&downloadRequest!=null){
            int id=downloadRequest;byte[] bytes=downloadBytes;downloadRequest=null;downloadBytes=null;
            if(result==RESULT_OK&&data!=null){Uri uri=data.getData();io.execute(()->{try(OutputStream output=getContentResolver().openOutputStream(uri,"wt")){if(output==null)throw new IOException("Cannot save file");output.write(bytes);reply(id,true,null);}catch(Exception error){reply(id,null,error);}});}else reply(id,null,null);
        }else if(request==AUTHORIZE&&authRequest!=null){try{finishAuthorization(Identity.getAuthorizationClient(this).getAuthorizationResultFromIntent(data));}catch(Exception error){reply(authRequest,null,error);authRequest=null;}}
    }
    @Override protected void onPause(){if(web!=null)web.evaluateJavascript("window.atramentFlush&&window.atramentFlush()",null);super.onPause();}
    @Override public void onBackPressed(){if(fullscreen!=null){web.getWebChromeClient().onHideCustomView();return;}web.evaluateJavascript("(()=>{const d=document.querySelector('#dialog');if(d.open){d.close();return true;}return false;})()",value->{if(!"true".equals(value))new android.app.AlertDialog.Builder(this).setMessage("Zamknąć Atrament?").setNegativeButton("Wróć",null).setPositiveButton("Zapisz i zamknij",(dialog,which)->web.evaluateJavascript("(window.atramentFlush?window.atramentFlush():Promise.resolve()).then(()=>window.AtramentAndroid.postMessage(JSON.stringify({id:0,method:'close',payload:{}})))",null)).show();});}
    @Override protected void onDestroy(){if(web!=null){web.removeJavascriptInterface("AtramentAndroid");web.destroy();}io.shutdown();super.onDestroy();}
}
