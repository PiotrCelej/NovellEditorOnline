package pl.atrament.editor;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;
import org.json.*;
import java.io.*;
import java.security.MessageDigest;
import java.util.*;

final class ScrivenerFiles {
    private final Activity activity;
    ScrivenerFiles(Activity activity){this.activity=activity;}
    private void validId(String id)throws IOException{if(!id.matches("[A-Za-z0-9_-]{1,100}"))throw new IOException("Invalid Scrivener binding");}
    private boolean validName(String name){
        if(name==null)return false;String[] parts=name.split("/",-1);if(parts.length>2||parts.length==2&&!parts[0].equals("Draft")&&!parts[0].equals("Notes"))return false;
        String leaf=parts[parts.length-1];if(leaf.length()>255||!leaf.matches("(?i).+\\.(txt|rtf)")||leaf.matches("(?i)(con|prn|aux|nul|com[1-9]|lpt[1-9])\\..*")||leaf.endsWith(".")||leaf.endsWith(" "))return false;
        for(int i=0;i<leaf.length();i++)if(leaf.charAt(i)<32||"\\<>:\"|?*".indexOf(leaf.charAt(i))>=0)return false;return true;
    }
    void bind(String id,Uri uri,int flags)throws Exception{
        validId(id);activity.getContentResolver().takePersistableUriPermission(uri,flags&(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION));
        activity.getSharedPreferences("scrivener",0).edit().putString(id,uri.toString()).commit();
    }
    private Uri root(String id)throws Exception{validId(id);String value=activity.getSharedPreferences("scrivener",0).getString(id,null);if(value==null)throw new IOException("Select the Scrivener folder on this device");Uri tree=Uri.parse(value);return DocumentsContract.buildDocumentUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree));}
    private Map<String,JSONObject> children(Uri root,Set<String> requested)throws Exception{
        Map<String,JSONObject> files=new LinkedHashMap<>();
        Set<String> wanted=new HashSet<>(),matched=new HashSet<>();
        if(requested!=null){
            if(requested.isEmpty())return files;
            for(String name:requested)wanted.add(name.toLowerCase(Locale.ROOT));
        }
        Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(root,DocumentsContract.getDocumentId(root));
        String[] columns={DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME,DocumentsContract.Document.COLUMN_MIME_TYPE,DocumentsContract.Document.COLUMN_LAST_MODIFIED,DocumentsContract.Document.COLUMN_SIZE};
        try(Cursor cursor=activity.getContentResolver().query(children,columns,null,null,null)){
            if(cursor==null)throw new IOException("Cannot read Scrivener folder");
            while(cursor.moveToNext()){
                String name=cursor.getString(1);
                if(requested!=null){
                    // SAF providers need not support name filters. Check the entire cursor
                    // for ambiguous names, but only resolve exact requested documents.
                    if(name==null)continue;
                    String folded=name.toLowerCase(Locale.ROOT);
                    if(!wanted.contains(folded))continue;
                    if(!matched.add(folded))throw new IOException("Duplicate Scrivener path: "+name);
                    if(!requested.contains(name))continue;
                }
                if(name==null||files.containsKey(name)||files.size()>10000)throw new IOException("Invalid export folder");
                files.put(name,new JSONObject().put("name",name).put("directory",DocumentsContract.Document.MIME_TYPE_DIR.equals(cursor.getString(2))).put("size",cursor.getLong(4)).put("uri",DocumentsContract.buildDocumentUriUsingTree(root,cursor.getString(0)).toString()).put("modifiedTime",cursor.isNull(3)?JSONObject.NULL:cursor.getLong(3)));
            }
        }
        return files;
    }
    private JSONObject child(Uri parent,String name)throws Exception{
        return children(parent,Collections.singleton(name)).get(name);
    }
    private void addSources(Map<String,JSONObject> files,Set<String> seen,String prefix,Map<String,JSONObject> children)throws Exception{
        for(Map.Entry<String,JSONObject> child:children.entrySet()){
            String path=prefix+child.getKey();JSONObject value=child.getValue();
            if(value.getBoolean("directory")||!validName(path))continue;
            if(files.size()>=2000||value.getLong("size")>10L*1024*1024||!seen.add(path.toLowerCase(Locale.ROOT)))throw new IOException("Duplicate or oversized export file");
            value.put("name",path);files.put(path,value);
        }
    }
    private Map<String,JSONObject> entries(String id,Set<String> requested)throws Exception{
        // null requests the complete export. Otherwise visit only the required branches,
        // resolving fresh provider IDs once per directory for this operation.
        Set<String> topLevel=null;
        Map<String,Set<String>> nested=new HashMap<>();
        if(requested!=null){
            topLevel=new HashSet<>();
            for(String path:requested){
                int slash=path.indexOf('/');
                if(slash<0){topLevel.add(path);continue;}
                String directory=path.substring(0,slash);
                topLevel.add(directory);
                nested.computeIfAbsent(directory,key->new HashSet<>()).add(path.substring(slash+1));
            }
        }
        Map<String,JSONObject> root=children(root(id),topLevel),files=new LinkedHashMap<>();
        Set<String> seen=new HashSet<>();
        for(String name:Arrays.asList("Draft","Notes")){
            JSONObject directory=root.get(name);if(directory==null)continue;
            if(!directory.getBoolean("directory"))throw new IOException("Export path must be a folder");
            Uri uri=Uri.parse(directory.getString("uri"));
            addSources(files,seen,name+"/",children(uri,nested.get(name)));
        }
        addSources(files,seen,"",root);
        return files;
    }
    private byte[] bytes(Uri uri)throws Exception{return bytes(uri,10*1024*1024);}
    private byte[] bytes(Uri uri,int limit)throws Exception{
        try(InputStream input=activity.getContentResolver().openInputStream(uri);ByteArrayOutputStream output=new ByteArrayOutputStream()){
            if(input==null)throw new IOException("Missing Scrivener file");byte[] buffer=new byte[65536];int count;
            while((count=input.read(buffer))!=-1){output.write(buffer,0,count);if(output.size()>limit)throw new IOException("Scrivener file exceeds 10 MB");}return output.toByteArray();
        }
    }
    private String hash(byte[] bytes)throws Exception{StringBuilder value=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(bytes))value.append(String.format(Locale.ROOT,"%02x",b&255));return value.toString();}
    JSONObject read(String id)throws Exception{
        return read(id,null);
    }
    JSONObject read(String id,JSONArray names)throws Exception{
        HashSet<String> requested=null;
        if(names!=null){
            if(names.length()>2000)throw new IOException("Too many files");requested=new HashSet<>();
            for(int i=0;i<names.length();i++){String name=names.getString(i);if(!validName(name))throw new IOException("Invalid Scrivener path");requested.add(name);}
        }
        JSONArray files=new JSONArray();long total=0;
        for(JSONObject entry:entries(id,requested).values()){
            byte[] data=bytes(Uri.parse(entry.getString("uri")));total+=data.length;
            if(total>100L*1024*1024)throw new IOException("Scrivener folder exceeds 100 MB");
            files.put(new JSONObject().put("name",entry.getString("name")).put("modifiedTime",entry.get("modifiedTime")).put("base64",Base64.encodeToString(data,Base64.NO_WRAP)));
        }
        JSONObject result=new JSONObject().put("bindingId",id).put("label","Scrivener").put("files",files);
        if(requested!=null)return result;
        Uri meta=metadataFile(id,false);
        result.put("metadata",meta==null?JSONObject.NULL:new String(bytes(meta,100*1024*1024),java.nio.charset.StandardCharsets.UTF_8));return result;
    }
    private Uri metadataFile(String id,boolean create)throws Exception{
        Uri parent=root(id);JSONObject notes=child(parent,"Notes");
        if(notes==null){if(!create)return null;parent=DocumentsContract.createDocument(activity.getContentResolver(),parent,DocumentsContract.Document.MIME_TYPE_DIR,"Notes");}
        else{if(!notes.getBoolean("directory"))throw new IOException("Notes must be a directory");parent=Uri.parse(notes.getString("uri"));}
        if(parent==null)throw new IOException("Cannot create Notes directory");
        JSONObject file=child(parent,"atrament.json");
        if(file!=null){if(file.getBoolean("directory"))throw new IOException("Invalid Atrament metadata");return Uri.parse(file.getString("uri"));}
        if(!create)return null;
        Uri target=DocumentsContract.createDocument(activity.getContentResolver(),parent,"application/json","atrament.json");if(target==null)throw new IOException("Cannot create Atrament metadata");return target;
    }
    void writeMetadata(String id,String metadata)throws Exception{
        byte[] data=metadata.getBytes(java.nio.charset.StandardCharsets.UTF_8);if(data.length>100*1024*1024)throw new IOException("Atrament metadata exceeds 100 MB");
        JSONObject value=new JSONObject(metadata);if(value.getInt("version")!=1||value.getJSONObject("project").getJSONObject("scrivener").getJSONArray("entries").length()==0)throw new IOException("Missing Scrivener mapping");
        Uri target=metadataFile(id,true);
        // Keep the previous metadata in private storage before SAF truncates it.
        try(FileOutputStream backup=new FileOutputStream(new File(activity.getFilesDir(),"atrament-metadata-backup.json"))){backup.write(bytes(target,100*1024*1024));}
        try(OutputStream output=activity.getContentResolver().openOutputStream(target,"rwt")){if(output==null)throw new IOException("Cannot write Atrament metadata");output.write(data);}
    }
    void create(String id,String name)throws Exception{
        if(!validName(name)||!name.contains("/")||!name.endsWith(".txt"))throw new IOException("Invalid new Scrivener file");
        String[] parts=name.split("/");Uri parent=root(id);JSONObject directory=child(parent,parts[0]);
        if(directory==null)parent=DocumentsContract.createDocument(activity.getContentResolver(),parent,DocumentsContract.Document.MIME_TYPE_DIR,parts[0]);
        else{if(!directory.getBoolean("directory"))throw new IOException("Invalid source directory");parent=Uri.parse(directory.getString("uri"));}
        if(parent==null||child(parent,parts[1])!=null)throw new IOException("Source file already exists or directory unavailable");
        Uri created=DocumentsContract.createDocument(activity.getContentResolver(),parent,"text/plain",parts[1]);if(created==null)throw new IOException("Cannot create Scrivener file");
        if(child(parent,parts[1])==null)throw new IOException("Document provider renamed the new file");
    }
    JSONObject write(String id,JSONArray operations)throws Exception{
        if(operations.length()>2000)throw new IOException("Too many files");
        Set<String> requested=new HashSet<>();
        for(int i=0;i<operations.length();i++){
            String name=operations.getJSONObject(i).getString("name");
            if(!validName(name)||!requested.add(name))throw new IOException("Missing or invalid Scrivener file");
        }
        Map<String,JSONObject> files=entries(id,requested);
        ArrayList<byte[]> outputs=new ArrayList<>(),originals=new ArrayList<>();ArrayList<Uri> uris=new ArrayList<>();long total=0;
        for(int i=0;i<operations.length();i++){
            JSONObject operation=operations.getJSONObject(i);String name=operation.getString("name");JSONObject entry=files.get(name);
            if(entry==null)throw new IOException("Missing or invalid Scrivener file");Uri uri=Uri.parse(entry.getString("uri"));byte[] original=bytes(uri),data=Base64.decode(operation.getString("base64"),Base64.DEFAULT);
            total+=data.length+original.length;if(data.length>10*1024*1024||total>200L*1024*1024)throw new IOException("Scrivener write exceeds limits");if(!hash(original).equals(operation.getString("expectedHash")))throw new IOException("Scrivener file changed; compare again: "+name);boolean originalRTF=name.toLowerCase(Locale.ROOT).endsWith(".rtf")||new String(original,0,Math.min(original.length,6),java.nio.charset.StandardCharsets.US_ASCII).startsWith("{\\rtf");
            boolean outputRTF=new String(data,0,Math.min(data.length,6),java.nio.charset.StandardCharsets.US_ASCII).startsWith("{\\rtf");
            if(originalRTF!=outputRTF)throw new IOException("The source TXT/RTF format must be preserved");uris.add(uri);outputs.add(data);originals.add(original);
        }
        File backup=new File(activity.getFilesDir(),"scrivener-backups/"+UUID.randomUUID());if(!backup.mkdirs())throw new IOException("Cannot back up Scrivener files");
        for(int i=0;i<operations.length();i++){File file=new File(backup,operations.getJSONObject(i).getString("name"));File parent=file.getParentFile();if(!parent.isDirectory()&&!parent.mkdirs())throw new IOException("Cannot create backup folder");try(FileOutputStream output=new FileOutputStream(file)){output.write(originals.get(i));}}
        JSONArray written=new JSONArray();JSONObject result=new JSONObject().put("written",written);
        try{for(int i=0;i<operations.length();i++){
            JSONObject operation=operations.getJSONObject(i);if(!hash(bytes(uris.get(i))).equals(operation.getString("expectedHash")))throw new IOException("Scrivener file changed; compare again");
            try(OutputStream output=activity.getContentResolver().openOutputStream(uris.get(i),"rwt")){if(output==null)throw new IOException("Cannot write Scrivener file");output.write(outputs.get(i));}written.put(operation.getString("name"));
        }}catch(Exception error){result.put("error",error.getMessage());}return result;
    }
}
