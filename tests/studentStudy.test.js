import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {once} from "node:events";
import {createStudentAuthRouter} from "../server/studentAuth.js";
test("student practice lifecycle, bookmark isolation and version conflicts",async()=>{
 let data=Object.fromEntries(["users","sessions","settings","quizHistory","questionProgress","bookmarks","wrongQuestions","revision","activeExams","dailyActivity","sync"].map(k=>[k,{}]));
 const db={read:async()=>structuredClone(data),transact:async fn=>{const draft=structuredClone(data);const result=await fn(draft);data=draft;return result;}};
 const question={questionId:"q1",question:"Test",options:["A","B","C","D"],answer:0,section:"Test"};
 const lookupQuestions=async(ids,images=false)=>{const questions=ids.map(id=>id==="q1"?question:null);return images?{questions,fileImageMap:{}}:questions;};
 const app=express();app.use(express.json());app.use("/auth",createStudentAuthRouter(db,{lookupQuestions}));
 const server=app.listen(0,"127.0.0.1");await once(server,"listening");
 const base="http://127.0.0.1:"+server.address().port+"/auth/";
 const request=(path,body,token)=>fetch(base+path,{method:body===undefined?"GET":"POST",headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 try{
  const register=async email=>{const r=await request("register",{name:"Student",email,password:"long-test-password"});assert.equal(r.status,201);return (await r.json()).token;};
  const a=await register("a@example.com"),b=await register("b@example.com");
  assert.equal((await request("bookmarks",{questionId:"q1",saved:true},a)).status,204);
  assert.equal((await (await request("bookmarks",undefined,b)).json()).total,0);
  assert.equal((await (await request("bookmarks",undefined,a)).json()).total,1);
  const snapshot={attemptId:"attempt1",questionIds:["q1"],answers:[0],currentIndex:0,version:0,optionOrders:[[1,0,2,3]],reviewFlags:[true],fiftyFiftyFlags:[true],hiddenOptions:[[2,3]]};
  const saved=await request("practice-progress",snapshot,a);assert.equal(saved.status,200);
  const {progress}=await saved.json();assert.equal(progress.version,1);
  assert.equal((await request("practice-progress",snapshot,a)).status,409);
  assert.equal((await request("practice-resume/attempt1",undefined,b)).status,404);
  const resumed=await request("practice-resume/attempt1",undefined,a);assert.equal(resumed.status,200);
  const recovered=await resumed.json();assert.deepEqual(recovered.questions[0].options,["B","A","C","D"]);assert.equal(recovered.questions[0].answer,1);assert.deepEqual(recovered.progress.hiddenOptions,[[2,3]]);
  const completed=await request("complete-practice",{attemptId:"attempt1",version:1},a);assert.equal(completed.status,200);
  const {record}=await completed.json();assert.equal(record.wrong,1);
  assert.equal((await request("complete-practice",{attemptId:"attempt1",version:1},a)).status,200);
  const study=await (await request("study",undefined,a)).json();assert.equal(study.history.length,1);assert.equal(study.activeExams.length,0);
  const revision=await (await request("revision",undefined,a)).json();assert.equal(revision.items.length,1);assert.equal(revision.items[0].stage,0);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
