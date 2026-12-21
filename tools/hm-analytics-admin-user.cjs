#!/usr/bin/env node
'use strict';
// Provision an administrator through the local PostgreSQL superuser socket.
// Password is read from standard input, never from argv, environment or source.
const {Pool}=require('../server/node_modules/pg');
const auth=require('../server/accounts/hm-analytics-auth.cjs');
async function main(){
  const login=process.argv[2];
  if(process.argv.length!==3||!/^[a-z0-9_.-]{3,64}$/.test(login||''))throw Error('Usage: admin-user.cjs login (password via stdin)');
  if(process.stdin.isTTY)throw Error('Pipe password through standard input; do not use command arguments');
  let raw='',len=0;
  for await(const chunk of process.stdin){len+=chunk.length;if(len>260)throw Error('Password too long');raw+=chunk.toString('utf8')}
  const password=raw.replace(/\r?\n$/,'');
  if(Buffer.byteLength(password)<16||Buffer.byteLength(password)>256)throw Error('Password must be 16–256 UTF-8 bytes');
  const hash=await auth.hashPassword(password);
  const pool=new Pool({host:'/var/run/postgresql',database:'hm_qa_test',user:'postgres',max:1});
  try{
    const {rowCount}=await pool.query(
      'INSERT INTO hm_analytics.admin_users(login,password_hash,can_manage) VALUES($1,$2,true) ON CONFLICT(login) DO NOTHING',
      [login,hash]);
    if(rowCount!==1)throw Error('Admin login already exists; refusing to overwrite password');
    console.log('Administrator created:',login);
  }finally{await pool.end()}
}
main().catch(e=>{console.error('Admin provisioning failed:',e.message);process.exitCode=1});
