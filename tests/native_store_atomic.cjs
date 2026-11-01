'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {atomic}=require('../native/desktop/native-store.cjs');

(async()=>{
  const artifacts=path.resolve(__dirname,'../.test-artifacts');await fs.mkdir(artifacts,{recursive:true});
  const directory=await fs.mkdtemp(path.join(artifacts,'atomic-save-')),file=path.join(directory,'state.json');
  await atomic(file,'previous');
  const rename=fs.rename;
  try{
    let attempts=0;
    fs.rename=async(source,target)=>{attempts++;if(attempts<3)throw Object.assign(Error('Temporary lock'),{code:'EPERM'});return rename(source,target);};
    await atomic(file,'updated');assert.equal(attempts,3);assert.equal(await fs.readFile(file,'utf8'),'updated');
    attempts=0;fs.rename=async()=>{attempts++;throw Object.assign(Error('Persistent lock'),{code:'EPERM'});};
    await assert.rejects(atomic(file,'not committed'),{code:'EPERM'});assert.equal(attempts,7);
    assert.equal(await fs.readFile(file,'utf8'),'updated');assert.deepEqual(await fs.readdir(directory),['state.json']);
    attempts=0;fs.rename=async()=>{attempts++;throw Object.assign(Error('Invalid target'),{code:'ENOENT'});};
    await assert.rejects(atomic(file,'not committed'),{code:'ENOENT'});assert.equal(attempts,1);
    assert.equal(await fs.readFile(file,'utf8'),'updated');assert.deepEqual(await fs.readdir(directory),['state.json']);
  }finally{fs.rename=rename;}
  console.log('PASS atomic Windows save: transient lock recovery, bounded retries, original state retained on failure, temporary files cleaned up');
})().catch(error=>{console.error(error);process.exitCode=1;});
