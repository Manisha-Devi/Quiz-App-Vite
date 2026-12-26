import React,{useEffect,useState} from "react";
import {Link,useNavigate} from "react-router-dom";
import {loadStudy,discardPractice,studentToken,sessionFingerprint,studyRequest,readPendingPractice} from "../services/studentStudyApi";
import dataManager from "../utils/dataManager";
import "./StudentAccount.css";
export default function ResumeQuizPage(){
 const [records,setRecords]=useState([]),[message,setMessage]=useState(""),[busy,setBusy]=useState(true);
 const navigate=useNavigate();
 useEffect(()=>{let active=true;if(!studentToken()){navigate("/login",{replace:true});return;}loadStudy().then(d=>{if(active)setRecords(d.activeExams||[]);}).catch(e=>{if(active)setMessage(e.message);}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[navigate]);
 async function resume(record){
 setBusy(true);setMessage("");
 try{
 const token=studentToken();
 const fingerprint=await sessionFingerprint(token);
 if(record.mode==="mock"){
   if(!window.confirm("Resume server-saved mock answers? The timer continues from the original start. Unsynced local answers may be replaced."))return;
   const recovered=await studyRequest("mock-resume/"+encodeURIComponent(record.attemptId),undefined,token);
   if(studentToken()!==token||!fingerprint)throw new Error("Student session changed");
   if(recovered.record){navigate("/history");return;}
   const p=recovered.progress,questions=recovered.questions;
   const answers=Object.fromEntries(p.answers.flatMap((a,i)=>a===null?[]:[[i,a]]));
   const review=Object.fromEntries((p.reviewFlags||[]).flatMap((v,i)=>v?[[i,true]]:[]));
   for(const [k,v] of [["practiceMode",false],["retryMode",false],["enableDrawing",false],["quizTime",p.mock.duration]])if(!await dataManager.setUserSetting(k,v))throw new Error("Could not save mock settings");
   if(!await dataManager.setExamData("finalQuiz",questions)||!await dataManager.setFileImageMap(recovered.fileImageMap||{})||!await dataManager.setExamData("examState",{answers,review,current:p.currentIndex,fiftyFiftyUsed:{}})||!await dataManager.setExamData("examMeta",{startedAt:Date.now()-(recovered.serverNow-p.startedAt),mock:{...p.mock,attemptId:p.attemptId,session:fingerprint,serverVersion:p.version,deadline:p.deadline,serverOffset:recovered.serverNow-Date.now()}}))throw new Error("Could not recover mock test locally");
   navigate("/exam");return;
 }
 const quiz=await dataManager.getExamData("finalQuiz"),meta=await dataManager.getExamData("examMeta");
 const local=await dataManager.getExamData("examState");
 const same=Array.isArray(quiz)&&meta?.studentAttemptId===record.attemptId&&meta.studentSession===fingerprint&&JSON.stringify(quiz.map(q=>q.questionId))===JSON.stringify(record.questionIds);
 if(!window.confirm(same?"Resume saved cloud progress? Unsynced local answers may be replaced.":"Recover this quiz from your account? Current local quiz may be replaced."))return;
 const recovered=await studyRequest("practice-resume/"+encodeURIComponent(record.attemptId),undefined,token);
 let progress=recovered.progress;
 const questions=recovered.questions;
 const pending=await readPendingPractice(record.attemptId);
 if(pending){
   const compatible=JSON.stringify(pending.questionIds)===JSON.stringify(progress.questionIds)&&JSON.stringify(pending.optionOrders)===JSON.stringify(progress.optionOrders);
   if(!compatible||pending.version!==progress.version){
     throw new Error("Local pending progress conflicts with cloud progress. Local answers retained; automatic resume blocked.");
   }
   if(!window.confirm("Unsynced local answers found. Upload and resume these answers? Cancel keeps both copies unchanged."))return;
   const result=await studyRequest("practice-progress",{attemptId:pending.attemptId,questionIds:pending.questionIds,answers:pending.answers,currentIndex:pending.currentIndex,version:pending.version,optionOrders:pending.optionOrders,reviewFlags:pending.reviewFlags,fiftyFiftyFlags:pending.fiftyFiftyFlags,hiddenOptions:pending.hiddenOptions},token);
   progress=result.progress;
   // Retain pending record until local restore succeeds.
 }

 if(studentToken()!==token)throw new Error("Student session changed");
 const matchingOrder=same&&JSON.stringify(quiz.map(q=>q.originalOptionIndices??q.options.map((_,i)=>i)))===JSON.stringify(progress.optionOrders);
 const answers=Object.fromEntries(progress.answers.flatMap((a,i)=>a===null?[]:[[i,a]]));
 await dataManager.setUserSetting("practiceMode",true);
 await dataManager.setUserSetting("quizTime",questions.length);
 await dataManager.setUserSetting("retryMode",false);
 await dataManager.setUserSetting("enableDrawing",false);
 if(!matchingOrder){
   if(!await dataManager.setExamData("finalQuiz",questions))throw new Error("Could not recover quiz");
   await dataManager.setFileImageMap(recovered.fileImageMap||{});
 }
 if(!await dataManager.setExamData("examState",{answers,current:progress.currentIndex,review:Array.isArray(progress.reviewFlags)?Object.fromEntries(progress.reviewFlags.flatMap((v,i)=>v?[[i,true]]:[])):matchingOrder?local?.review||{}:{},fiftyFiftyUsed:Array.isArray(progress.hiddenOptions)?Object.fromEntries(progress.hiddenOptions.flatMap((v,i)=>Array.isArray(v)?[[i,v]]:[])):matchingOrder?Object.fromEntries(Object.entries(local?.fiftyFiftyUsed||{}).filter(([,v])=>Array.isArray(v))):{}}))throw new Error("Local state save failed");
 if(!await dataManager.setExamData("examMeta",{startedAt:matchingOrder?meta.startedAt||Date.now():Date.now(),studentAttemptId:progress.attemptId,studentVersion:progress.version,studentSession:fingerprint}))throw new Error("Local metadata save failed");
 if(pending)await dataManager.deleteExamData("studentPending:"+fingerprint+":"+record.attemptId);
 navigate("/exam");
 }catch(e){setMessage(e.message);}finally{setBusy(false);}
 }
 async function discard(id){if(!window.confirm("Discard this saved quiz?"))return;setBusy(true);try{await discardPractice(id);setRecords(old=>old.filter(r=>r.attemptId!==id));}catch(e){setMessage(e.message);}finally{setBusy(false);}}
 return <main className="vn-account"><header><Link to="/profile">‹ Profile</Link><strong>Resume Quiz</strong></header><section className="vn-panel"><h2>Incomplete Quizzes</h2>{busy&&<p role="status">Loading…</p>}{message&&<p role="alert">{message}</p>}{!busy&&!records.length&&<p>No saved incomplete quizzes.</p>}{records.map(r=>{const answered=r.answers.filter(a=>a!==null).length;return <article key={r.attemptId}><h3>{r.mode==="mock"?"Mock Test":"Practice Quiz"}</h3><p>{answered} / {r.questionIds.length} answered</p><progress max={r.questionIds.length} value={answered}/><p>Saved: {new Date(r.updatedAt).toLocaleString()}</p><button disabled={busy} onClick={()=>discard(r.attemptId)}>Discard</button><button disabled={busy} className="vn-primary" onClick={()=>resume(r)}>Resume</button>{r.mode==="mock"&&<p>Deadline: {new Date(r.deadline).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST · Timer continues while closed.</p>}</article>;})}<Link className="vn-quick" to="/">New Practice →</Link></section></main>;
}
