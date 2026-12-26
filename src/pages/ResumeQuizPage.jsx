import React,{useEffect,useState} from "react";
import {Link,useNavigate} from "react-router-dom";
import {loadStudy,discardPractice,studentToken,sessionFingerprint} from "../services/studentStudyApi";
import dataManager from "../utils/dataManager";
import "./StudentAccount.css";
export default function ResumeQuizPage(){
 const [records,setRecords]=useState([]),[message,setMessage]=useState(""),[busy,setBusy]=useState(true);
 const navigate=useNavigate();
 useEffect(()=>{let active=true;if(!studentToken()){navigate("/login",{replace:true});return;}loadStudy().then(d=>{if(active)setRecords(d.activeExams||[]);}).catch(e=>{if(active)setMessage(e.message);}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[navigate]);
 async function resume(record){
 setBusy(true);setMessage("");
 try{
 const quiz=await dataManager.getExamData("finalQuiz"),meta=await dataManager.getExamData("examMeta");
 if(!Array.isArray(quiz)||meta?.studentAttemptId!==record.attemptId||JSON.stringify(quiz.map(q=>q.questionId))!==JSON.stringify(record.questionIds))throw new Error("Original quiz snapshot is not available on this device. Cross-device resume is not yet supported.");
 if(meta.studentSession!==await sessionFingerprint())throw new Error("Original student session is not available.");
 const answers=Object.fromEntries(record.answers.flatMap((a,i)=>a===null?[]:[[i,a]]));
 await dataManager.setExamData("examState",{answers,current:record.currentIndex,review:{},fiftyFiftyUsed:{}});
 await dataManager.setExamData("examMeta",{...meta,studentVersion:record.version});
 navigate("/exam");
 }catch(e){setMessage(e.message);}finally{setBusy(false);}
 }
 async function discard(id){if(!window.confirm("Discard saved practice progress?"))return;setBusy(true);try{await discardPractice(id);setRecords(old=>old.filter(r=>r.attemptId!==id));}catch(e){setMessage(e.message);}finally{setBusy(false);}}
 return <main className="vn-account"><header><Link to="/profile">‹ Profile</Link><strong>Resume Quiz</strong></header><section className="vn-panel"><h2>Incomplete Practice</h2>{busy&&<p role="status">Loading…</p>}{message&&<p role="alert">{message}</p>}{!busy&&!records.length&&<p>No saved practice attempts.</p>}{records.map(r=>{const answered=r.answers.filter(a=>a!==null).length;return <article key={r.attemptId}><h3>Practice Quiz</h3><p>{answered} / {r.questionIds.length} answered</p><progress max={r.questionIds.length} value={answered}/><p>Saved: {new Date(r.updatedAt).toLocaleString()}</p><button disabled={busy} onClick={()=>discard(r.attemptId)}>Discard</button><button disabled={busy} className="vn-primary" onClick={()=>resume(r)}>Resume</button></article>;})}<Link className="vn-quick" to="/">New Practice →</Link></section></main>;
}
