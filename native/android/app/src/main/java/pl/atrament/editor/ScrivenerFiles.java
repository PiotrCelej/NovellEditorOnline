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
    private boolean validName(String name){if(name.length()>255||!name.toLowerCase(Locale.ROOT).endsWith(".txt")||name.indexOf('/')>=0||name.indexOf('\\')>=0)return false;for(int i=0;i<name.length();i++)if(name.charAt(i)<32)return false;return true;}
    void bind(String id,Uri uri,int flags)throws Exception{
        validId(id);activity.getContentResolver().takePersistableUriPermission(uri,flags&(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION));
        activity.getSharedPreferences("scrivener",0).edit().putString(id,uri.toString()).commit();
    }
    private Uri root(String id)throws Exception{validId(id);String value=activity.getSharedPreferences("scrivener",0).getString(id,null);if(value==null)throw new IOException("Select the Scrivener folder on this device");Uri tree=Uri.parse(value);return DocumentsContract.buildDocumentUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree));}
    private LinkedHashMap<String,JSONObject> entries(String id)throws Exception{
        Uri root=root(id),children=DocumentsContract.buildChildDocumentsUriUsingTree(root,DocumentsContract.getDocumentId(root));LinkedHashMap<String,JSONObject> files=new LinkedHashMap<>();
        String[] columns={DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME,DocumentsContract.Document.COLUMN_MIME_TYPE,DocumentsContract.Document.COLUMN_LAST_MODIFIED,DocumentsContract.Document.COLUMN_SIZE};
        try(Cursor cursor=activity.getContentResolver().query(children,columns,null,null,null)){
            if(cursor==null)throw new IOException("Cannot read Scrivener folder");
            while(cursor.moveToNext()){
                String name=cursor.getString(1);if(DocumentsContract.Document.MIME_TYPE_DIR.equals(cursor.getString(2))||!validName(name))continue;
                if(files.size()>=2000||cursor.getLong(4)>10L*1024*1024||files.containsKey(name))throw new IOException("Duplicate or oversized Scrivener files");
                files.put(name,new JSONObject().put("name",name).put("uri",DocumentsContract.buildDocumentUriUsingTree(root,cursor.getString(0)).toString()).put("modifiedTime",cursor.isNull(3)?JSONObject.NULL:cursor.getLong(3)));
            }
        }
        return files;
    }
    private byte[] bytes(Uri uri)throws Exception{
        try(InputStream input=activity.getContentResolver().openInputStream(uri);ByteArrayOutputStream output=new ByteArrayOutputStream()){
            if(input==null)throw new IOException("Missing Scrivener file");byte[] buffer=new byte[65536];int count;
            while((count=input.read(buffer))!=-1){output.write(buffer,0,count);if(output.size()>10*1024*1024)throw new IOException("Scrivener file exceeds 10 MB");}return output.toByteArray();
        }
    }
    private String hash(byte[] bytes)throws Exception{StringBuilder value=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(bytes))value.append(String.format(Locale.ROOT,"%02x",b&255));return value.toString();}
    JSONObject read(String id)throws Exception{
        JSONArray files=new JSONArray();long total=0;
        for(JSONObject entry:entries(id).values()){byte[] data=bytes(Uri.parse(entry.getString("uri")));total+=data.length;if(total>100L*1024*1024)throw new IOException("Scrivener folder exceeds 100 MB");files.put(new JSONObject().put("name",entry.getString("name")).put("modifiedTime",entry.get("modifiedTime")).put("base64",Base64.encodeToString(data,Base64.NO_WRAP)));}
        return new JSONObject().put("bindingId",id).put("label","Scrivener").put("files",files);
    }
    private LinkedHashMap<String,JSONObject> projectChildren(Uri parent)throws Exception{
        Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(parent,DocumentsContract.getDocumentId(parent));LinkedHashMap<String,JSONObject> result=new LinkedHashMap<>();
        String[] columns={DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME,DocumentsContract.Document.COLUMN_MIME_TYPE,DocumentsContract.Document.COLUMN_SIZE};
        try(Cursor cursor=activity.getContentResolver().query(children,columns,null,null,null)){
            if(cursor==null)throw new IOException("Cannot read Scrivener project");
            while(cursor.moveToNext()){
                String name=cursor.getString(1);if(name==null||name.indexOf('/')>=0||name.indexOf('\\')>=0||result.containsKey(name)||result.size()>=10000)throw new IOException("Invalid Scrivener project entries");
                result.put(name,new JSONObject().put("uri",DocumentsContract.buildDocumentUriUsingTree(parent,cursor.getString(0)).toString()).put("directory",DocumentsContract.Document.MIME_TYPE_DIR.equals(cursor.getString(2))).put("size",cursor.getLong(3)));
            }
        }
        return result;
    }
    private Uri projectDirectory(LinkedHashMap<String,JSONObject> entries,String name)throws Exception{
        JSONObject entry=entries.get(name);if(entry==null||!entry.getBoolean("directory"))throw new IOException("Select a .scriv folder with Files/Data and a .scrivx file");return Uri.parse(entry.getString("uri"));
    }
    private void projectFile(JSONArray files,JSONObject entry,String name,long[] total)throws Exception{
        if(entry.getLong("size")>10L*1024*1024||files.length()>=2000)throw new IOException("Scrivener project exceeds limits");
        byte[] data=bytes(Uri.parse(entry.getString("uri")));total[0]+=data.length;if(total[0]>100L*1024*1024)throw new IOException("Scrivener project exceeds 100 MB");
        files.put(new JSONObject().put("name",name).put("base64",Base64.encodeToString(data,Base64.NO_WRAP)));
    }
    JSONObject readProject(Uri tree)throws Exception{
        if(tree==null)throw new IOException("Missing Scrivener folder");
        Uri root=DocumentsContract.buildDocumentUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree));LinkedHashMap<String,JSONObject> entries=projectChildren(root);JSONArray files=new JSONArray();long[] total={0};String label=null;
        for(Map.Entry<String,JSONObject> entry:entries.entrySet())if(!entry.getValue().getBoolean("directory")&&entry.getKey().toLowerCase(Locale.ROOT).endsWith(".scrivx")){
            if(label!=null)throw new IOException("Select a folder containing exactly one .scrivx file");label=entry.getKey();projectFile(files,entry.getValue(),entry.getKey(),total);
        }
        if(label==null)throw new IOException("Select a .scriv folder containing a .scrivx file");
        Uri data=projectDirectory(projectChildren(projectDirectory(entries,"Files")),"Data");
        for(Map.Entry<String,JSONObject> directory:projectChildren(data).entrySet()){
            String id=directory.getKey();if(!directory.getValue().getBoolean("directory")||!id.matches("(?i)[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}"))continue;
            for(Map.Entry<String,JSONObject> file:projectChildren(Uri.parse(directory.getValue().getString("uri"))).entrySet())if(!file.getValue().getBoolean("directory")&&file.getKey().matches("(?i)(content\\.rtf|synopsis\\.txt|notes\\.rtf)"))projectFile(files,file.getValue(),"Files/Data/"+id+"/"+file.getKey(),total);
        }
        return new JSONObject().put("label",label).put("files",files);
    }
    JSONObject write(String id,JSONArray operations)throws Exception{
        if(operations.length()>2000)throw new IOException("Too many files");LinkedHashMap<String,JSONObject> files=entries(id);HashSet<String> seen=new HashSet<>();ArrayList<byte[]> outputs=new ArrayList<>(),originals=new ArrayList<>();ArrayList<Uri> uris=new ArrayList<>();long total=0;
        for(int i=0;i<operations.length();i++){
            JSONObject operation=operations.getJSONObject(i);String name=operation.getString("name");JSONObject entry=files.get(name);
            if(!validName(name)||!seen.add(name)||entry==null)throw new IOException("Missing or invalid Scrivener file");Uri uri=Uri.parse(entry.getString("uri"));byte[] original=bytes(uri),data=Base64.decode(operation.getString("base64"),Base64.DEFAULT);
            total+=data.length+original.length;if(data.length>10*1024*1024||total>200L*1024*1024)throw new IOException("Scrivener write exceeds limits");if(!hash(original).equals(operation.getString("expectedHash")))throw new IOException("Scrivener file changed; compare again: "+name);uris.add(uri);outputs.add(data);originals.add(original);
        }
        File backup=new File(activity.getFilesDir(),"scrivener-backups/"+UUID.randomUUID());if(!backup.mkdirs())throw new IOException("Cannot back up Scrivener files");
        for(int i=0;i<operations.length();i++)try(FileOutputStream output=new FileOutputStream(new File(backup,operations.getJSONObject(i).getString("name")))){output.write(originals.get(i));}
        JSONArray written=new JSONArray();JSONObject result=new JSONObject().put("written",written);
        try{for(int i=0;i<operations.length();i++){
            JSONObject operation=operations.getJSONObject(i);if(!hash(bytes(uris.get(i))).equals(operation.getString("expectedHash")))throw new IOException("Scrivener file changed; compare again");
            try(OutputStream output=activity.getContentResolver().openOutputStream(uris.get(i),"rwt")){if(output==null)throw new IOException("Cannot write Scrivener file");output.write(outputs.get(i));}written.put(operation.getString("name"));
        }}catch(Exception error){result.put("error",error.getMessage());}return result;
    }
}
