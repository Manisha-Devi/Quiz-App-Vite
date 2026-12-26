import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import express from "express";
import {once} from "node:events";
import {openStudentDatabase} from "../server/studentDatabase.js";
import {createStudentAuthRouter} from "../server/studentAuth.js";

test("LowDB practice survives process-style reopen, preserves isolation and rejects inherited keys",async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),"vn-persistence-"));
 let server;
 const q={questionId:"q1",question:"Sample",options:["A","B"],answer:0,subject:"Math",topic:"Arithmetic",level:0};
 const lookupQuestions=async(ids,images=false)=>{const questions=ids.map(id=>id==="q1"?q:null);return images?{questions,fileImageMap:{}}:questions;};
 async function boot(){
  const db=await openStudentDatabase(directory);
  const app=express();app.use(express.json());app.use("/auth",createStudentAuthRouter(db,{lookupQuestions}));
  server=app.listen(0,"127.0.0.1");await once(server,"listening");
  const base="http://127.0.0.1:"+server.address().port+"/auth/";
  return {db,request:(route,body,token)=>fetch(base+route,{method:body===undefined?"GET":"POST",headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})})};
 }
 async function stop(){if(server){const current=server;server=null;await new Promise(resolve=>current.close(resolve));}}
 try{
  let {db,request}=await boot();
  const register=async email=>{const response=await request("register",{name:"Test Student",email,password:"long-test-password"});assert.equal(response.status,201);return response.json();};
  const a=await register("first@example.test"),b=await register("second@example.test");
  const progress={attemptId:"attempt-persist",questionIds:["q1"],answers:[1],optionOrders:[[0,1]],currentIndex:0,version:0};
  for(const key of ["__proto__","constructor","prototype","toString","hasOwnProperty","valueOf"]){
   assert.equal((await request("bookmarks",{questionId:key,saved:true},a.token)).status,400);
   assert.equal((await request("practice-progress",{...progress,attemptId:key},a.token)).status,400);
  }
  assert.equal((await request("practice-progress",progress,a.token)).status,200);
  assert.equal((await request("bookmarks",{questionId:"q1",saved:true},a.token)).status,204);
  await stop();
  ({db,request}=await boot());
  assert.equal((await request("practice-resume/attempt-persist",undefined,b.token)).status,404);
  const resume=await (await request("practice-resume/attempt-persist",undefined,a.token)).json();
  assert.deepEqual(resume.progress.answers,[1]);
  const finish=await request("complete-practice",{attemptId:progress.attemptId,version:1},a.token);assert.equal(finish.status,200);
  const {record}=await finish.json();assert.equal(record.wrong,1);assert.equal(record.scoreVerified,true);
  const backup=await db.backup();
  assert.equal((await fs.stat(backup)).mode&0o777,0o600);
  const backupData=JSON.parse(await fs.readFile(backup,"utf8"));
  assert.equal(backupData.quizHistory[a.user.id][progress.attemptId].wrong,1);
  assert.ok(!JSON.stringify(backupData).includes(a.token));
  await stop();
  ({db,request}=await boot());
  const study=await (await request("study",undefined,a.token)).json();
  assert.equal(study.history.length,1);assert.equal(study.activeExams.length,0);assert.equal(study.bookmarks.length,1);
  const other=await (await request("study",undefined,b.token)).json();
  assert.equal(other.history.length,0);assert.equal(other.bookmarks.length,0);
  assert.equal((await (await request("revision",undefined,a.token)).json()).items.length,1);
 }finally{await stop();await fs.rm(directory,{recursive:true,force:true});}
});
