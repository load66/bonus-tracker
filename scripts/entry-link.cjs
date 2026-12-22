#!/usr/bin/env node
'use strict';
// Local delivery only; no network or live storage.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
try{
 const file=path.resolve(process.argv[2]||'');
 if(fs.statSync(file).size>2000000)throw Error('Use the validated JSON file for large offers.');
 const payload=JSON.parse(fs.readFileSync(file,'utf8'));
 const check=cp.spawnSync(process.execPath,[path.join(__dirname,'validate-entry.cjs'),file],{encoding:'utf8'});
 if(check.status!==0)throw Error('Strict validation failed; run validate-entry.cjs for details.');
 const encoded=Buffer.from(JSON.stringify(payload),'utf8').toString('base64url');
 if(encoded.length>24000)throw Error('Offer exceeds transport bound; deliver the validated JSON file.');
 process.chdir(path.resolve(__dirname,'..'));
 const {sandbox}=require('../tests/full-app-smoke.test.js');
 sandbox.atob=atob;sandbox.TextDecoder=TextDecoder;
 sandbox.btVerifiedImportReadLink('v1.'+encoded);
 process.stdout.write('https://load66.github.io/bonus-tracker/#btadd=v1.'+encoded+'\n');
}catch(e){console.error(e.message);process.exitCode=1}
