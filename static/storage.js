import {t} from './i18n.js';
import {isNative,nativeRequest} from './native.js';
let database;
export async function openDatabase(){
  if(database)return database;
  database=await new Promise((resolve,reject)=>{const r=indexedDB.open('atrament',1);r.onupgradeneeded=()=>{r.result.createObjectStore('state');r.result.createObjectStore('backups',{keyPath:'id'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error(t('storage.blocked')));});
  database.onversionchange=()=>{database.close();database=null;};return database;
}
export async function getState(key){if(isNative)return nativeRequest('getState',{key});const db=await openDatabase();return new Promise((resolve,reject)=>{const tx=db.transaction('state');const req=tx.objectStore('state').get(key);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
export async function putState(key,value){if(isNative)return nativeRequest('putState',{key,value});const db=await openDatabase();return new Promise((resolve,reject)=>{const tx=db.transaction('state','readwrite');tx.objectStore('state').put(value,key);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error(t('storage.aborted')));});}
export async function backup(project){
  if(isNative)return nativeRequest('backup',{project});
  const db=await openDatabase();
  return new Promise((resolve,reject)=>{const tx=db.transaction('backups','readwrite'),store=tx.objectStore('backups');store.put({id:`${Date.now()}-${crypto.randomUUID()}`,date:new Date().toISOString(),title:project.title,project});const all=store.getAll();all.onsuccess=()=>{const rows=all.result.sort((a,b)=>b.date.localeCompare(a.date));for(const row of rows.slice(20))store.delete(row.id);};tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
}
export async function listBackups(){if(isNative)return nativeRequest('listBackups');const db=await openDatabase();return new Promise((resolve,reject)=>{const req=db.transaction('backups').objectStore('backups').getAll();req.onsuccess=()=>resolve(req.result.sort((a,b)=>b.date.localeCompare(a.date)));req.onerror=()=>reject(req.error);});}
