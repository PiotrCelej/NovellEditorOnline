// Only packaged hosts expose these bridges. The browser edition uses IndexedDB.
export const nativePlatform=window.atramentHost?.platform||(window.AtramentAndroid?'android':'');
export const isNative=!!nativePlatform;
if(isNative)document.documentElement.dataset.runtime=nativePlatform;
let serial=0;
const pending=new Map();
window.__atramentNativeReply=(id,response)=>{
  const request=pending.get(id);if(!request)return;pending.delete(id);
  if(response.ok)request.resolve(response.result);else request.reject(new Error(response.error||'Native operation failed'));
};
export function nativeRequest(method,payload={}){
  if(window.atramentHost)return window.atramentHost.request(method,payload);
  if(window.AtramentAndroid){
    return new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});
      try{window.AtramentAndroid.postMessage(JSON.stringify({id,method,payload}));}catch(error){pending.delete(id);reject(error);}
    });
  }
  return Promise.reject(new Error('Native host unavailable'));
}
