'use strict';
const http=require('node:http'),crypto=require('node:crypto');
const SCOPE='https://www.googleapis.com/auth/drive.file';
async function loopback(){
  const state=crypto.randomBytes(32).toString('base64url'),verifier=crypto.randomBytes(48).toString('base64url');
  const challenge=crypto.createHash('sha256').update(verifier).digest('base64url');
  let resolveCode,rejectCode;
  const code=new Promise((resolve,reject)=>{resolveCode=resolve;rejectCode=reject;});
  const server=http.createServer((request,response)=>{
    const url=new URL(request.url,'http://127.0.0.1');
    if(url.pathname!=='/oauth/callback'||url.searchParams.get('state')!==state){response.writeHead(400).end('Invalid OAuth response');return;}
    const authCode=url.searchParams.get('code');
    response.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}).end('Atrament: możesz zamknąć tę kartę i wrócić do aplikacji.');
    if(authCode)resolveCode(authCode);else rejectCode(Error(url.searchParams.get('error')||'Authorization denied'));
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const redirect='http://127.0.0.1:'+server.address().port+'/oauth/callback';
  const timer=setTimeout(()=>rejectCode(Error('Google authorization timed out')),180000);
  return {state,verifier,challenge,redirect,code,close:()=>{clearTimeout(timer);server.close();}};
}
async function authorize(credentials,openExternal,scope=SCOPE){
  if(![SCOPE,'https://www.googleapis.com/auth/drive'].includes(scope))throw Error('Unsupported Google scope');
  const client=credentials.installed;
  if(!client?.client_id?.endsWith('.apps.googleusercontent.com')||!client.client_secret)throw Error('Wybierz plik JSON klienta OAuth typu Desktop app z Google Cloud.');
  const flow=await loopback();
  try{
    const params=new URLSearchParams({client_id:client.client_id,redirect_uri:flow.redirect,response_type:'code',scope,
      state:flow.state,code_challenge:flow.challenge,code_challenge_method:'S256',access_type:'offline',prompt:'consent select_account'});
    await openExternal('https://accounts.google.com/o/oauth2/v2/auth?'+params);
    const code=await flow.code;
    const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',signal:AbortSignal.timeout(45000),
      body:new URLSearchParams({client_id:client.client_id,client_secret:client.client_secret,code,code_verifier:flow.verifier,redirect_uri:flow.redirect,grant_type:'authorization_code'})});
    const token=await response.json();if(!response.ok||!token.access_token)throw Error(token.error_description||token.error||'OAuth token exchange failed');
    if(token.scope&&!token.scope.split(' ').includes(scope))throw Error('Google Drive scope was not granted');
    token.scope=token.scope||scope;
    return token;
  }finally{flow.close();}
}
async function refresh(credentials,refreshToken){
  const client=credentials.installed;
  const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',signal:AbortSignal.timeout(45000),
    body:new URLSearchParams({client_id:client.client_id,client_secret:client.client_secret,refresh_token:refreshToken,grant_type:'refresh_token'})});
  const token=await response.json();
  if(!response.ok||!token.access_token){const error=Error(token.error_description||token.error||'OAuth refresh failed');error.code=token.error;throw error;}
  return token;
}
module.exports={authorize,refresh,loopback};
