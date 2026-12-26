import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {once} from "node:events";
import {createStudentAuthRouter} from "../server/studentAuth.js";
test("mock deadline, section locks, isolation and idempotent scoring",async()=>{
 let data=Object.fromEntries(["users","sessions","settings","quizHistory","questionProgress","bookmarks","wrongQuestions","revision","activeExams","dailyActivity","sync"].map(k=>[k,{}]));
 const db={read:async()=>structuredClone(data),transact:async fn=>{const draft=structuredClone(data);const result=await fn(draft);data=draft;return result;}};
 const lookupQuestions=async(ids,images=false)=>{const questions=ids.map(questionId=>({questionId,options:["A","B"],answer:0,question:"Test",subject:"Math",topic:"Numbers",level:0}));return images?{questions,fileImageMap:{}}:questions;};
 const app=express();app.use(express.json());app.use("/auth",createStudentAuthRouter(db,{lookupQuestions}));
 const server=app.listen(0,"127.0.0.1");await once(server,"listening");
 const base="http://127.0.0.1:"+server.address().port+"/auth/";
 const request=(path,body,token)=>fetch(base+path,{method:body===undefined?"GET":"POST",headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 try{
  const register=async email=>{const r=await request("register",{name:"Student",email,password:"long-test-password"});assert.equal(r.status,201);return r.json();};
  const a=await register("a@example.com"),b=await register("b@example.com");
  const config={questionIds:["q1","q2"],optionOrders:[[0,1],[0,1]],duration:2,marks:1,penalty:.25,pattern:"Custom",review:true,sections:[{count:1,minutes:1},{count:1,minutes:1}]};
  assert.equal((await request("mock-start",{...config,sections:[{count:2,minutes:1}]},a.token)).status,400);
  // Custom card values must be accepted and validated by the scoring server.
  for(const invalid of [{marks:0},{marks:1001},{marks:.1},{penalty:-.25},{penalty:10.25},{marks:"1"}]){
   assert.equal((await request("mock-start",{...config,...invalid},a.token)).status,400);
  }
  const c=await register("c@example.com");
  const custom=await request("mock-start",{...config,marks:1.75,penalty:.75},c.token);
  assert.equal(custom.status,200);
  const customProgress=(await custom.json()).progress;
  assert.equal(customProgress.mock.marks,1.75);assert.equal(customProgress.mock.penalty,.75);
  const customResult=await request("mock-progress",{attemptId:customProgress.attemptId,version:0,answers:[0,null],reviewFlags:[false,false],currentIndex:0,submit:true},c.token);
  assert.equal(customResult.status,200);
  const customRecord=(await customResult.json()).record;
  assert.equal(customRecord.maxMarks,3.5);assert.equal(customRecord.marks,1.75);
  const start=await request("mock-start",config,a.token);assert.equal(start.status,200);
  const {progress}=await start.json();assert.equal(progress.answerKey,undefined);
  const attemptId=progress.attemptId;
  const snapshot={attemptId,version:0,answers:[0,0],reviewFlags:[true,true],currentIndex:0,submit:false};
  assert.equal((await request("mock-progress",snapshot,b.token)).status,409);
  const first=await request("mock-progress",snapshot,a.token);assert.equal(first.status,200);
  assert.deepEqual((await first.json()).progress.answers,[0,null]);
  assert.equal((await request("mock-progress",snapshot,a.token)).status,409);
  assert.equal((await request("mock-resume/"+attemptId,undefined,b.token)).status,404);
  const resumed=await (await request("mock-resume/"+attemptId,undefined,a.token)).json();
  assert.deepEqual(resumed.progress.answers,[0,null]);assert.equal(resumed.progress.version,1);
  assert.equal(resumed.progress.deadline,progress.deadline);assert.equal(resumed.progress.answerKey,undefined);
  const owner=a.user.id;
  data.activeExams[owner][attemptId].startedAt=Date.now()-65000;
  data.activeExams[owner][attemptId].deadline=data.activeExams[owner][attemptId].startedAt+120000;
  const section=await (await request("mock-resume/"+attemptId,undefined,a.token)).json();assert.equal(section.progress.currentIndex,1);
  const finished=await request("mock-progress",{...snapshot,version:1,answers:[1,1],currentIndex:1,submit:true},a.token);assert.equal(finished.status,200);
  const {record}=await finished.json();assert.deepEqual(record.answers,[0,1]);assert.equal(record.marks,.75);assert.equal(record.scorePercent,37.5);assert.deepEqual(record.breakdown,[{subject:"Math",topic:"Numbers",total:2,correct:1,wrong:1,skipped:0}]);assert.deepEqual(record.difficulty,[{level:"Easy",total:2,correct:1,wrong:1,skipped:0}]);
  assert.equal((await request("mock-progress",{...snapshot,version:1,submit:true},a.token)).status,200);
  const practice=await request("weak-topic-practice",{topics:[{subject:"Math",topic:"Numbers"}],mode:"mock",days:7},a.token);assert.equal(practice.status,200);assert.equal((await practice.json()).questions.length,2);
  assert.equal((await request("weak-topic-practice",{topics:[{subject:"Math",topic:"Numbers"}],mode:"mock",days:7},b.token)).status,404);
  const second=(await (await request("mock-start",config,a.token)).json()).progress;
  data.activeExams[owner][second.attemptId].startedAt=Date.now()-121000;
  data.activeExams[owner][second.attemptId].deadline=data.activeExams[owner][second.attemptId].startedAt+120000;
  const expired=await (await request("mock-resume/"+second.attemptId,undefined,a.token)).json();assert.equal(expired.record.skipped,2);assert.equal(expired.progress,undefined);
  const study=await (await request("study",undefined,a.token)).json();
  assert.equal(study.activeExams.length,0);assert.equal(study.history.length,2);
  assert.equal(study.history.find(r=>r.attemptId===second.attemptId).skipped,2);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
