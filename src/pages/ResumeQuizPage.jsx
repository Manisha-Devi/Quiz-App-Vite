import React,{useEffect,useState} from "react";
import {Link,useNavigate} from "react-router-dom";
import {loadStudy,discardPractice,studentToken,sessionFingerprint,studyRequest} from "../services/studentStudyApi";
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
 const quiz=await dataManager.getExamData("finalQuiz"),meta=await dataManager.getExamData("examMeta");
 const local=await dataManager.getExamData("examState");
 const same=Array.isArray(quiz)&&meta?.studentAttemptId===record.attemptId&&meta.studentSession===fingerprint&&JSON.stringify(quiz.map(q=>q.questionId))===JSON.stringify(record.questionIds);
 if(!window.confirm(same?"Resume saved cloud progress? Unsynced local answers may be replaced.":"Recover this quiz from your account? Current local quiz may be replaced."))return;
 const recovered=await studyRequest("practice-resume/"+encodeURIComponent(record.attemptId),undefined,token);
 const progress=recovered.progress,questions=recovered.questions;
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
 await dataManager.setExamData("examState",{answers,current:progress.currentIndex,review:Array.isArray(progress.reviewFlags)?Object.fromEntries(progress.reviewFlags.flatMap((v,i)=>v?[[i,true]]:[])):matchingOrder?local?.review||{}:{},fiftyFiftyUsed:Array.isArray(progress.hiddenOptions)?Object.fromEntries(progress.hiddenOptions.flatMap((v,i)=>Array.isArray(v)?[[i,v]]:[])):matchingOrder?Object.fromEntries(Object.entries(local?.fiftyFiftyUsed||{}).filter(([,v])=>Array.isArray(v))):{}});
 await dataManager.setExamData("examMeta",{startedAt:matchingOrder?meta.startedAt||Date.now():Date.now(),studentAttemptId:progress.attemptId,studentVersion:progress.version,studentSession:fingerprint});
 navigate("/exam");
 }catch(e){setMessage(e.message);}finally{setBusy(false);}
 }
 async function discard(id){if(!window.confirm("Discard saved practice progress?"))return;setBusy(true);try{await discardPractice(id);setRecords(old=>old.filter(r=>r.attemptId!==id));}catch(e){setMessage(e.message);}finally{setBusy(false);}}
 return <main className="vn-account"><header><Link to="/profile">‹ Profile</Link><strong>Resume Quiz</strong></header><section className="vn-panel"><h2>Incomplete Practice</h2>{busy&&<p role="status">Loading…</p>}{message&&<p role="alert">{message}</p>}{!busy&&!records.length&&<p>No saved practice attempts.</p>}{records.map(r=>{const answered=r.answers.filter(a=>a!==null).length;return <article key={r.attemptId}><h3>Practice Quiz</h3><p>{answered} / {r.questionIds.length} answered</p><progress max={r.questionIds.length} value={answered}/><p>Saved: {new Date(r.updatedAt).toLocaleString()}</p><button disabled={busy} onClick={()=>discard(r.attemptId)}>Discard</button><button disabled={busy} className="vn-primary" onClick={()=>resume(r)}>Resume</button></article>;})}<Link className="vn-quick" to="/">New Practice →</Link></section></main>;
}
