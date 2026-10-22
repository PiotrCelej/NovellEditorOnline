'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {atomic}=require('./native-store.cjs');
const {refresh}=require('./oauth.cjs');
// Refresh credentials never cross IPC or enter project files, settings or backups.
class OAuthSession{
  constructor(directory,storage,platform=process.platform){this.file=path.join(directory,'drive-session.enc');this.storage=storage;this.platform=platform;this.saved=null;this.access=null;this.expires=0;}
  canRemember(){return this.storage.isEncryptionAvailable()&&(this.platform!=='linux'||this.storage.getSelectedStorageBackend()!=='basic_text');}
  async remember(credentials,token){
    this.saved={clientId:credentials.installed.client_id,refreshToken:token.refresh_token||this.saved?.refreshToken,scope:token.scope||this.saved?.scope||'https://www.googleapis.com/auth/drive.file'};
    this.access=token.access_token;this.expires=Date.now()+(Number(token.expires_in||3600)-60)*1000;
    const persistent=!!this.saved.refreshToken&&this.canRemember();
    if(persistent)await atomic(this.file,this.storage.encryptString(JSON.stringify(this.saved)));
    else await fs.rm(this.file,{force:true});
    return {access_token:this.access,expires_in:token.expires_in||3600,persistent,scope:this.saved.scope};
  }
  async restore(credentials){
    if(!credentials)return null;
    if(!this.saved){
      let encrypted;try{encrypted=await fs.readFile(this.file);}catch(error){if(error.code==='ENOENT')return null;throw error;}
      if(!this.canRemember())return null;
      try{this.saved=JSON.parse(this.storage.decryptString(encrypted));}catch{await this.clear();return null;}
    }
    if(this.saved.clientId!==credentials.installed.client_id)return null;
    if(this.access&&Date.now()<this.expires)return {access_token:this.access,expires_in:Math.floor((this.expires-Date.now())/1000)+60,scope:this.saved.scope};
    if(!this.saved.refreshToken)return null;
    try{return await this.remember(credentials,await refresh(credentials,this.saved.refreshToken));}
    catch(error){if(['invalid_grant','invalid_client','unauthorized_client'].includes(error.code)){await this.clear();return null;}throw error;}
  }
  async clear(){const token=this.saved?.refreshToken||this.access;this.saved=null;this.access=null;this.expires=0;await fs.rm(this.file,{force:true});return token;}
}
module.exports={OAuthSession};
